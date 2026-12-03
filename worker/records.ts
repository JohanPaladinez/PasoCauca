import { ApiError } from '../shared/api-error';
import { audit, clinicalApi, find, version } from '../shared/clinical';
import { initialState, type ClinicalState } from '../shared/demo-state';
import type { Assessment, AssessmentPhoto, VideoRecord } from '../shared/contracts';
import type { Operation, Snapshot } from '../shared/sync';
import { fingerprint, type Actor } from './accounts';
import type { Database, Env, Execution, Statement } from './bindings';
import { clinicAccessWitness, denied } from './workspaces';

const collections = ['patients', 'assessments', 'articles', 'contacts', 'videos'] as const;
type Collection = (typeof collections)[number] | 'matrix' | 'policy' | 'audit' | 'photos';
interface Row {
  collection: Collection;
  item_id: string;
  document: string;
}
const rowKey = (collection: Collection, id: string) => collection + '/' + id;
const newestFirst = (a: { createdAt: string }, b: { createdAt: string }) =>
  b.createdAt.localeCompare(a.createdAt);

function rowsOf(state: ClinicalState) {
  const rows = new Map<string, Row>();
  function add(collection: Collection, id: string, value: unknown) {
    rows.set(rowKey(collection, id), { collection, item_id: id, document: JSON.stringify(value) });
  }
  for (const collection of collections) {
    for (const record of state[collection]) {
      if (collection === 'assessments') {
        const item = record as Assessment;
        const photos = item.photos?.map((photo) => {
          add('photos', item.id + '/' + photo.id, photo.dataUrl);
          const { dataUrl: _, ...metadata } = photo;
          return metadata;
        });
        add(collection, item.id, { ...item, photos });
      } else {
        add(collection, record.id, record);
      }
    }
  }
  for (const name of ['policy', 'audit', 'matrix'] as const) add(name, 'main', state[name]);
  return rows;
}

function assemble(rows: Row[]): ClinicalState {
  const state = initialState();
  const maps = Object.fromEntries(
    collections.map((name) => [name, new Map(state[name].map((item) => [item.id, item]))]),
  ) as Record<(typeof collections)[number], Map<string, ClinicalState[(typeof collections)[number]][number]>>;
  const photos = new Map<string, string>();
  for (const { collection, item_id, document } of rows) {
    const content = JSON.parse(document);
    if (collection === 'photos') {
      if (typeof content === 'string') photos.set(item_id, content);
    } else if (collection === 'matrix' || collection === 'policy' || collection === 'audit') {
      state[collection] = content;
    } else if (content === null) {
      maps[collection].delete(item_id);
    } else {
      maps[collection].set(item_id, content);
    }
  }
  for (const name of collections) Object.assign(state, { [name]: [...maps[name].values()] });
  for (const item of state.assessments) {
    if (item.photos) {
      item.photos = item.photos.map((photo): AssessmentPhoto => ({
        ...photo,
        dataUrl: photos.get(item.id + '/' + photo.id) ?? photo.dataUrl,
      }));
    }
  }
  state.assessments.sort(newestFirst);
  state.patients.sort(newestFirst);
  return state;
}

type Receipt = { profileId: string; id: string; fingerprint: string };

async function read(db: Database, actor: Actor, receipt?: Receipt) {
  const { workspaceId, profile } = actor;
  const statements = [
    db.prepare(`SELECT revision FROM workspaces WHERE id = ? AND ${clinicAccessWitness}`)
      .bind(workspaceId, profile.id, workspaceId),
    db.prepare('SELECT collection, item_id, document FROM clinical_records WHERE workspace_id = ?').bind(workspaceId),
  ];
  if (receipt) statements.push(db.prepare(`SELECT fingerprint FROM applied_operations
    WHERE workspace_id = ? AND profile_id = ? AND operation_id = ?`).bind(workspaceId, receipt.profileId, receipt.id));
  const [space, records, operation] = await db.batch(statements);
  const record = space.results[0] as { revision: number } | undefined;
  if (!record) throw denied();
  return {
    revision: record.revision,
    rows: records.results as Row[],
    recorded: (operation?.results[0] as { fingerprint: string } | undefined)?.fingerprint,
  };
}

export async function snapshot(db: Database, actor: Actor, current: number): Promise<Snapshot | null> {
  const data = await read(db, actor);
  if (data.revision === current) return null;
  const state = assemble(data.rows);
  const { role } = actor.profile;
  if (role !== 'admin') state.audit = [];
  if (role === 'admin') state.assessments = [];
  if (role === 'specialist') {
    state.contacts = [];
    state.articles = [];
    state.videos = [];
    state.matrix = { version: 0, sheets: [] };
  }
  // Bucket keys never leave the server.
  state.videos = state.videos.map(({ fileKey: _, ...record }) => record);
  return { revision: data.revision, state };
}

async function commit(
  db: Database,
  actor: Actor,
  revision: number,
  before: Map<string, Row>,
  state: ClinicalState,
  receipt?: Receipt,
) {
  const { workspaceId, profile } = actor;
  const after = rowsOf(state);
  const stamp = crypto.randomUUID();
  const guard = 'EXISTS (SELECT 1 FROM workspaces WHERE id = ? AND change_id = ?)';
  const begin = db.prepare(`UPDATE workspaces SET revision = revision + 1, change_id = ?
    WHERE id = ? AND revision = ? AND ${clinicAccessWitness}`).bind(stamp, workspaceId, revision, profile.id, workspaceId);
  const statements: Statement[] = [begin];
  const removedPhotos: string[] = [];
  for (const [key, row] of before) {
    if (after.has(key)) continue;
    if (row.collection === 'photos') removedPhotos.push(row.item_id);
    else after.set(key, { ...row, document: 'null' });
  }
  if (removedPhotos.length) statements.push(db.prepare(`DELETE FROM clinical_records WHERE
    workspace_id = ? AND collection = 'photos' AND item_id IN (SELECT value FROM json_each(?)) AND ${guard}`)
    .bind(workspaceId, JSON.stringify(removedPhotos), workspaceId, stamp));
  for (const [key, { collection, item_id, document }] of after) {
    if (before.get(key)?.document === document) continue;
    if (new TextEncoder().encode(document).length > 1_800_000)
      throw new ApiError('Este registro supera el tamaño permitido. Reduce su contenido.', 413);
    statements.push(db.prepare(`INSERT INTO clinical_records (workspace_id, collection, item_id, document)
      SELECT ?, ?, ?, ? WHERE ${guard} ON CONFLICT (workspace_id, collection, item_id)
      DO UPDATE SET document = excluded.document`).bind(workspaceId, collection, item_id, document, workspaceId, stamp));
  }
  if (receipt) statements.push(db.prepare(`INSERT INTO applied_operations
    (workspace_id, profile_id, operation_id, fingerprint) SELECT ?, ?, ?, ? WHERE ${guard}`)
    .bind(workspaceId, receipt.profileId, receipt.id, receipt.fingerprint, workspaceId, stamp));
  const [result] = await db.batch(statements);
  return result.meta.changes === 1;
}

export async function mutate(env: Env, context: Execution, actor: Actor, operation: Operation) {
  const db = env.DB;
  const { profile } = actor;
  const receipt = { id: operation.id, profileId: profile.id, fingerprint: await fingerprint(JSON.stringify(operation)) };
  for (let attempt = 0; attempt < 4; attempt++) {
    const current = await read(db, actor, receipt);
    if (current.recorded) {
      if (current.recorded !== receipt.fingerprint) throw new ApiError('La clave pertenece a otro cambio.', 409);
      return { ok: true };
    }
    const state = assemble(current.rows);
    const before = rowsOf(state);
    let obsolete: string | undefined;
    clinicalApi(state, profile, operation, {
      id: operation.id,
      occurredAt: operation.occurredAt,
      deleteVideo: (id) => { obsolete = state.videos.find((record) => record.id === id)?.fileKey
        ?? JSON.parse(before.get(rowKey('videos', id))?.document ?? '{}').fileKey; },
    });
    if (await commit(db, actor, current.revision, before, state, receipt)) {
      if (obsolete) context.waitUntil(env.BUCKET.delete(obsolete).catch(() => undefined));
      return { ok: true };
    }
  }
  throw new ApiError('Hay otros cambios en curso. Vuelve a sincronizar.', 503);
}

export async function fetchVideo(env: Env, actor: Actor, id: string) {
  if (actor.profile.role === 'specialist') throw new ApiError('Este perfil no puede consultar videos.', 403);
  const match = await env.DB.prepare(`SELECT document FROM clinical_records
    WHERE workspace_id = ? AND collection = 'videos' AND item_id = ? AND ${clinicAccessWitness}`)
    .bind(actor.workspaceId, id, actor.profile.id, actor.workspaceId).first<{ document: string }>();
  const record = JSON.parse(match?.document ?? 'null') as VideoRecord | null;
  const file = record?.fileKey ? await env.BUCKET.get(record.fileKey) : null;
  if (!file) throw new ApiError('El video todavía no está disponible.', 404);
  return new Response(file.body, { headers: {
    'Content-Type': file.httpMetadata?.contentType ?? 'application/octet-stream',
  } });
}

export async function storeVideo(env: Env, context: Execution, actor: Actor, id: string, request: Request) {
  if (actor.profile.role !== 'admin') throw new ApiError('Este perfil no puede publicar videos.', 403);
  const mime = request.headers.get('Content-Type') ?? '';
  const limit = 40 * 1024 * 1024;
  if (!['video/mp4', 'video/webm'].includes(mime) || Number(request.headers.get('Content-Length')) > limit)
    throw new ApiError('Usa un video MP4 o WebM de hasta 40 MB.', 400);
  const revision = Number(request.headers.get('X-Record-Version'));
  const content = await request.arrayBuffer();
  if (!content.byteLength || content.byteLength > limit)
    throw new ApiError('Usa un video MP4 o WebM de hasta 40 MB.', 400);
  const bytes = new Uint8Array(content);
  const expected = mime === 'video/webm' ? [0x1a, 0x45, 0xdf, 0xa3] : [0x66, 0x74, 0x79, 0x70];
  if (!expected.every((value, index) => bytes[index + (mime === 'video/mp4' ? 4 : 0)] === value))
    throw new ApiError('El archivo no corresponde al formato seleccionado.', 400);
  const fileKey = actor.workspaceId + '/' + id + '/' + crypto.randomUUID();
  let published = false;
  try {
    for (let attempt = 0; attempt < 4; attempt++) {
      const current = await read(env.DB, actor);
      const state = assemble(current.rows);
      const before = rowsOf(state);
      const record = find(state.videos, id);
      version(record, { version: revision });
      const previousKey = record.fileKey;
      if (!attempt) await env.BUCKET.put(fileKey, content, { httpMetadata: { contentType: mime } });
      record.fileKey = fileKey;
      record.available = true;
      record.version += 1;
      record.updatedAt = new Date().toISOString();
      audit(state, actor.profile, 'video.uploaded', id, record.updatedAt);
      if (await commit(env.DB, actor, current.revision, before, state)) {
        published = true;
        if (previousKey) context.waitUntil(env.BUCKET.delete(previousKey).catch(() => undefined));
        const { fileKey: _, ...visible } = record;
        return visible;
      }
    }
    throw new ApiError('Hay otros cambios en curso. Vuelve a intentar.', 503);
  } finally {
    if (!published) context.waitUntil(env.BUCKET.delete(fileKey).catch(() => undefined));
  }
}
