import 'fake-indexeddb/auto';
import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { expect, it, vi } from 'vitest';
import worker from '../worker/index';
import { CONSENT_VERSION, emptyAssessment } from '../shared/contracts';

class D1Statement {
  constructor(db, sql, values = []) {
    this.db = db;
    this.sql = sql;
    this.values = values;
  }
  bind(...values) { return new D1Statement(this.db, this.sql, values); }
  async first() { return this.db.prepare(this.sql).get(...this.values) ?? null; }
  execute() {
    const stmt = this.db.prepare(this.sql);
    if (/^\s*SELECT/i.test(this.sql)) return { results: stmt.all(...this.values), meta: { changes: 0 } };
    return { results: [], meta: stmt.run(...this.values) };
  }
  async all() { return this.execute(); }
  run() { return this.all(); }
}

function server() {
  const sqlite = new DatabaseSync(':memory:');
  const migrations = new URL('../drizzle/', import.meta.url);
  for (const name of readdirSync(migrations).filter((name) => name.endsWith('.sql')).sort()) {
    sqlite.exec(readFileSync(new URL(name, migrations), 'utf8'));
  }
  const DB = {
    prepare: (sql) => new D1Statement(sqlite, sql),
    async batch(statements) {
      // D1 executes a batch in one transaction. The test adapter does the same.
      sqlite.exec('BEGIN');
      try {
        const results = statements.map((stmt) => stmt.execute());
        sqlite.exec('COMMIT');
        return results;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  };
  const env = { DB, BUCKET: { delete: async () => {} } };
  const context = { waitUntil() {} };
  const origin = 'https://appassets.androidplatform.net';
  const base = 'https://paso-clinico-demo-cauca.anachaque113.chatgpt.site';
  const password = 'Demo rehearsal pass 2921!';
  const profile = (username, mode = 'nurse', invitation) => ({
    name: 'Perfil ficticio ' + username, username, email: username + '@example.test', password, mode,
    ...(invitation ? { invitation } : {}),
  });
  const call = async (path, method = 'GET', body, token, clinic) => {
    return worker.fetch(new Request(base + '/api' + path, {
      method,
      headers: {
        Origin: origin,
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...(clinic ? { 'X-Workspace-Id': clinic } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    }), env, context);
  };
  return { call, env, context, sqlite, origin, password, profile };
}

it('keeps nursing changes after reopening offline and sends them once to the original center', async () => {
  const { call, env, context, sqlite, origin, password, profile } = server();
  let online = true;
  let droppedResponse = false;
  vi.stubGlobal('location', { hostname: 'appassets.androidplatform.net' });
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('navigator', { get onLine() { return online; } });
  vi.stubGlobal('fetch', async (url, init) => {
    if (!online) throw new TypeError('offline');
    const response = await worker.fetch(new Request(url, init), env, context);
    if (!droppedResponse && url.endsWith('/operations') && response.ok) {
      droppedResponse = true;
      throw new TypeError('connection dropped after the server confirmed the write');
    }
    return response;
  });
  try {
    const health = await call('/status');
    expect(health.status).toBe(200);
    expect(health.headers.get('Access-Control-Allow-Origin')).toBe(origin);
    expect((await call('/snapshot')).status).toBe(401);
    let app = await import('../src/lib/api');
    const nurse = await app.signUp(profile('ana.demo'));
    await app.synchronize();
    expect(nurse).toMatchObject({ username: 'ana.demo', role: 'nurse' });
    expect((await call('/auth/register', 'POST', profile('ana.demo'))).status).toBe(409);
    expect((await call('/auth/login', 'POST', { identifier: 'ANA.DEMO', password: 'incorrecta' })).status).toBe(401);
    online = false;
    const patient = await app.api('/patients', app.send('POST', {
      name: 'Paciente ficticio sin conexión', document: 'DEMO-OFFLINE', birthDate: '1970-01-01',
      municipality: 'Popayán', diabetesType: 'type2', diabetesYears: 4,
    }));
    const input = emptyAssessment(patient.id);
    input.clientRequestId = crypto.randomUUID();
    input.consent = { accepted: true, photosAccepted: true, version: CONSENT_VERSION };
    const photo = {
      id: crypto.randomUUID(), side: 'left', caption: 'Ficticia', dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
    };
    input.photos = [photo];
    const assessment = await app.api('/assessments', app.send('POST', input));
    expect(app.syncStatus()).toMatchObject({ pending: 2, online: false });
    expect(sqlite.prepare('SELECT count(*) AS count FROM applied_operations').get().count).toBe(0);
    vi.resetModules();
    app = await import('../src/lib/api');
    expect((await app.restore()).id).toBe(nurse.id);
    expect(app.syncStatus().pending).toBe(2);
    expect((await app.api('/assessments/' + assessment.id)).photos).toEqual([photo]);
    online = true;
    await app.synchronize();
    expect(droppedResponse).toBe(true);
    expect(app.syncStatus().pending).toBe(2);
    await app.synchronize();
    expect(app.syncStatus()).toMatchObject({ pending: 0, online: true, error: '' });
    expect(sqlite.prepare('SELECT count(*) AS count FROM applied_operations').get().count).toBe(2);
    await app.signOut();
    expect((await app.signInWithPassword('ana.demo', password)).id).toBe(nurse.id);
    const login = await (await call('/auth/login', 'POST', { identifier: 'ANA.DEMO@EXAMPLE.TEST', password })).json();
    const fromWeb = await (await call('/snapshot', 'GET', undefined, login.token)).json();
    expect(fromWeb.state.patients.filter((item) => item.id === patient.id)).toHaveLength(1);
    expect(fromWeb.state.assessments.find((item) => item.id === assessment.id)).toMatchObject({ authorId: nurse.id, photos: [photo] });
    const independent = await (await call('/auth/register', 'POST', profile('enfermeria.independiente'))).json();
    expect(independent.profile.role).toBe('nurse');
    expect((await (await call('/snapshot', 'GET', undefined, independent.token)).json()).state.patients
      .some((item) => item.id === patient.id)).toBe(false);
    const persisted = sqlite.prepare('SELECT password_hash, password_salt FROM profiles WHERE id = ?').get(nurse.id);
    expect(persisted.password_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(persisted.password_hash).not.toContain(password);
    expect(persisted.password_salt).toMatch(/^[a-f0-9]{32}$/);
    await app.synchronize();
    await app.signOut();
  } finally {
    vi.unstubAllGlobals();
    sqlite.close();
  }
});

it('allows only the preconfigured account to use Administration', async () => {
  const { call, env, password, profile, sqlite } = server();
  const login = (identifier, supplied) => call('/auth/login', 'POST', { identifier, password: supplied });
  const salt = randomBytes(16);
  const demoPassword = 'Fixture limited admin password';
  env.PASO_ADMIN_CREDENTIAL = salt.toString('hex') + ':' +
    pbkdf2Sync(demoPassword, salt, 100_000, 32, 'sha256').toString('hex');
  try {
    expect((await call('/auth/register', 'POST', profile('alta.admin', 'admin'))).status).toBe(403);
    expect((await call('/auth/register', 'POST', profile('diego.lopez'))).status).toBe(409);
    expect((await login('Diego Lopez', 'incorrecta')).status).toBe(401);
    const prior = await (await call('/auth/register', 'POST', profile('admin.anterior'))).json();
    // Model a previously registered admin with an already-issued session.
    sqlite.prepare("UPDATE profiles SET role = 'admin' WHERE id = ?").run(prior.profile.id);
    expect((await login('admin.anterior', password)).status).toBe(401);
    expect((await call('/workspaces', 'GET', undefined, prior.token)).status).toBe(401);
    const attempt = await login('Diego Lopez', demoPassword);
    expect(attempt.status).toBe(200);
    const admin = await attempt.json();
    expect(admin.profile).toMatchObject({ name: 'Diego Lopez', username: 'diego.lopez', role: 'admin' });
    const second = await (await login('diego.lopez', demoPassword)).json();
    expect(second.profile.id).toBe(admin.profile.id);
    const spaces = await (await call('/workspaces', 'GET', undefined, admin.token)).json();
    expect(spaces.workspaces).toHaveLength(1);
    const older = sqlite.prepare('SELECT workspace_id FROM profiles WHERE id = ?').get(prior.profile.id);
    expect((await call('/snapshot', 'GET', undefined, admin.token, older.workspace_id)).status).toBe(403);
    expect((await call('/snapshot', 'GET', undefined, admin.token)).status).toBe(200);
  } finally {
    sqlite.close();
  }
});

it('lets one physician redeem two clinic codes after sign-in and keeps both patient lists private', async () => {
  const { call, password, profile, sqlite, env, context } = server();
  const parsed = async (response, status) => {
    expect(response.status).toBe(status);
    return response.json();
  };
  const enroll = (body) => call('/auth/register', 'POST', body).then((response) => parsed(response, 201));
  const directory = (token) => call('/workspaces', 'GET', undefined, token).then((response) => parsed(response, 200));
  const join = (token, code) => call('/workspaces/join', 'POST', { code }, token);
  let online = true;
  vi.stubGlobal('location', { hostname: 'appassets.androidplatform.net' });
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('navigator', { get onLine() { return online; } });
  vi.stubGlobal('fetch', async (url, init) => {
    if (!online) throw new TypeError('offline');
    return worker.fetch(new Request(url, init), env, context);
  });
  try {
    const nurseA = await enroll(profile('enfermeria.a'));
    const nurseB = await enroll(profile('enfermeria.b'));
    const [a] = (await directory(nurseA.token)).workspaces;
    const [b] = (await directory(nurseB.token)).workspaces;
    await parsed(await call('/workspaces/' + a.id, 'PATCH', { name: 'Centro Norte' }, nurseA.token), 200);
    await parsed(await call('/workspaces/' + b.id, 'PATCH', { name: 'Hospital Sur' }, nurseB.token), 200);
    const record = (document) => ({
      id: crypto.randomUUID(), path: '/patients', method: 'POST', occurredAt: new Date().toISOString(),
      body: {
        name: 'Paciente ficticio ' + document, document, birthDate: '1970-01-01',
        municipality: 'Popayán', diabetesType: 'type2', diabetesYears: 4,
      },
    });
    const patientA = record('DEMO-NORTE');
    const patientB = record('DEMO-SUR');
    const hidden = (token, id) => call('/snapshot', 'GET', undefined, token, id);
    await parsed(await call('/operations', 'POST', patientA, nurseA.token, a.id), 200);
    await parsed(await call('/operations', 'POST', patientB, nurseB.token, b.id), 200);
    expect((await hidden(nurseA.token, b.id)).status).toBe(403);

    const credentials = { ...profile('ines.demo', 'specialist'), username: 'Inés  Demo' };
    const doctor = await enroll(credentials);
    expect(doctor.profile.username).toBe('ines.demo');
    const login = await parsed(await call('/auth/login', 'POST', { identifier: ' INÉS Demo ', password }), 200);
    expect(login.profile.id).toBe(doctor.profile.id);
    expect((await directory(doctor.token)).workspaces).toEqual([]);
    expect((await hidden(doctor.token, a.id)).status).toBe(403);
    const outsider = await enroll(profile('otro.medico', 'specialist'));
    const issueA = await parsed(await call('/profiles/invitations', 'POST', {
      role: 'specialist', email: credentials.email,
    }, nurseA.token, a.id), 201);
    const issueB = await parsed(await call('/profiles/invitations', 'POST', {
      role: 'specialist', email: credentials.email,
    }, nurseB.token, b.id), 201);
    expect(issueA.code).toHaveLength(20);
    expect((await join(outsider.token, issueA.code)).status).toBeGreaterThanOrEqual(400);
    expect((await join(nurseA.token, issueA.code)).status).toBeGreaterThanOrEqual(400);
    const joinedA = await join(doctor.token, issueA.code);
    expect(joinedA.ok).toBe(true);
    expect(await joinedA.json()).toMatchObject({ id: a.id, name: 'Centro Norte' });
    expect((await directory(doctor.token)).workspaces.map((center) => center.id)).toEqual([a.id]);
    expect((await hidden(doctor.token, b.id)).status).toBe(403);
    expect((await join(doctor.token, issueA.code)).status).toBeGreaterThanOrEqual(400);
    expect((await join(doctor.token, issueB.code)).ok).toBe(true);
    expect(new Set((await directory(doctor.token)).workspaces.map((center) => center.id))).toEqual(new Set([a.id, b.id]));
    const north = await parsed(await hidden(doctor.token, a.id), 200);
    const south = await parsed(await hidden(doctor.token, b.id), 200);
    expect(north.state.patients.map((patient) => patient.id)).toContain(patientA.id);
    expect(north.state.patients.map((patient) => patient.id)).not.toContain(patientB.id);
    expect(south.state.patients.map((patient) => patient.id)).toContain(patientB.id);
    expect(south.state.patients.map((patient) => patient.id)).not.toContain(patientA.id);
    expect((await call('/operations', 'POST', record('DEMO-NO-PERMITIDO'), doctor.token, a.id)).status).toBe(403);

    const app = await import('../src/lib/api');
    await app.signInWithPassword(doctor.profile.username, password);
    await app.synchronize();
    await app.selectWorkspace(a.id);
    expect((await app.api('/patients')).map((patient) => patient.id)).toContain(patientA.id);
    await app.selectWorkspace(b.id);
    expect((await app.api('/patients')).map((patient) => patient.id)).not.toContain(patientA.id);
    await app.synchronize();
    online = false;
    await app.synchronize();
    expect(app.workspaceState().workspace).toBeNull();
    await expect(app.api('/patients')).rejects.toBeDefined();
    online = true;
    await app.synchronize();
    expect(app.workspaceState().workspace?.id).toBe(b.id);

    expect((await call('/workspaces/' + a.id + '/members/' + doctor.profile.id, 'DELETE', undefined, nurseB.token)).status).toBe(403);
    expect((await call('/workspaces/' + a.id + '/members/' + doctor.profile.id, 'DELETE', undefined, nurseA.token)).ok).toBe(true);
    expect((await hidden(doctor.token, a.id)).status).toBe(403);
    expect((await hidden(doctor.token, b.id)).status).toBe(200);
    expect((await directory(doctor.token)).workspaces.map((center) => center.id)).toEqual([b.id]);
    await app.synchronize();
    expect(app.workspaceState().workspaces.map((center) => center.id)).toEqual([b.id]);
    await app.signOut();
  } finally {
    vi.unstubAllGlobals();
    sqlite.close();
  }
});
