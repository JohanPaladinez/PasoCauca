import type { Profile, Registration, Role, TeamMember, VideoRecord, Workspace, WorkspaceDirectory } from '@paso/contracts';
import { ApiError } from './api-error';
import { clinicalApi } from '../../shared/clinical';
import { operationSchema, type Operation, type SignedIn, type Snapshot } from '../../shared/sync';
import {
  changeRecords, clearSession, confirmLegacyReview, legacyReviews, migrateLegacyRecords,
  readRecords, readSession, readWorkspaces, removeRecords, saveSession, saveWorkspaces,
} from './device';

export { ApiError };
export const android = location.hostname === 'appassets.androidplatform.net';
export const apkDownloadPath = '/descargar/Paso-Clinico.apk';
const address = android ? 'https://paso-clinico-demo-cauca.anachaque113.chatgpt.site' : '';
export const send = (method: string, data: unknown): RequestInit => ({ method, body: JSON.stringify(data) });

export interface SyncStatus {
  online: boolean;
  pending: number;
  syncing: boolean;
  error: string;
  syncedAt: number | null;
}
const emptyStatus = (): SyncStatus => ({
  online: navigator.onLine, pending: 0, syncing: false, error: '', syncedAt: null,
});
const noWorkspace = () => new ApiError('Selecciona un centro de salud para continuar.', 403);
const connectionRequired = () => new ApiError('Conéctate a internet para consultar los datos de este centro.', 0);
class WorkspaceChanged extends ApiError {
  constructor() { super('Cambiaste de centro. Vuelve a abrir el registro.', 409); }
}
const recordKey = (profile: Profile, workspaceId: string) => profile.id + ':' + workspaceId;
const reviewKey = (profile: Profile, workspaceId: string) => recordKey(profile, workspaceId) + ':reviews';
let status = emptyStatus();
let active: SignedIn | undefined;
let restoring: Promise<Profile | null> | undefined;
let directory: WorkspaceDirectory | undefined;
let selectedId: string | null = null;
let selectionVersion = 0;
let directoryVersion = 0;
let accessVersion = 0;
let medical: { workspaceId: string; snapshot: Snapshot } | undefined;
const inFlight = new Map<string, Promise<void>>();
const medicalReads = new Map<string, Promise<Snapshot>>();
const medicalWrites = new Map<string, Operation>();

function publish(changes: Partial<SyncStatus>) {
  const adminConnectionChanged = active?.profile.role === 'admin' && changes.online !== undefined &&
    changes.online !== status.online;
  status = { ...status, ...changes };
  window.dispatchEvent(new CustomEvent('paso-sync', { detail: status }));
  if (adminConnectionChanged) showWorkspaces();
}
export function syncStatus() { return status; }

export function workspaceState(): { workspace: Workspace | null; workspaces: Workspace[]; homeWorkspaceId: string | null } {
  const workspaces = directory?.workspaces ?? [];
  const offline = !navigator.onLine || !status.online;
  const hidden = (active?.profile.role === 'specialist' &&
    (offline || !medical || medical.workspaceId !== selectedId)) ||
    (active?.profile.role === 'admin' && offline);
  return {
    workspace: hidden ? null : workspaces.find(({ id }) => id === selectedId) ?? null,
    workspaces,
    homeWorkspaceId: directory?.homeWorkspaceId ?? null,
  };
}

function showWorkspaces() {
  window.dispatchEvent(new CustomEvent('paso-workspaces', { detail: workspaceState() }));
}

function isActive(session: SignedIn) { return active?.token === session.token; }
function canUseWorkspace(session: SignedIn, id: string) {
  return isActive(session) && !!directory?.workspaces.some((center) => center.id === id);
}

function persistWorkspaces(session: SignedIn) {
  const current = directory;
  if (current && isActive(session))
    return saveWorkspaces(session.profile.id, { ...current, selectedId });
  return Promise.resolve();
}

async function request(path: string, options: RequestInit = {}, session?: SignedIn, maxWait = 15_000, workspaceId?: string) {
  const headers = new Headers(options.headers);
  if (session) headers.set('Authorization', 'Bearer ' + session.token);
  if (workspaceId) headers.set('X-Workspace-Id', workspaceId);
  if (typeof options.body === 'string') headers.set('Content-Type', 'application/json');
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), maxWait);
  try {
    const response = await fetch(address + '/api' + path, {
      ...options, headers, cache: 'no-store', credentials: 'omit', signal: abort.signal,
    });
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      throw new ApiError(data?.message ?? 'El servidor no pudo completar la solicitud.', response.status);
    }
    if (response.status === 204) return undefined;
    return response.headers.get('Content-Type')?.startsWith('video/') ? await response.blob() : await response.json();
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError('Sin conexión con el servidor. Intenta nuevamente cuando tengas internet.', 0);
  } finally {
    clearTimeout(timer);
  }
}

function lockMedical() {
  accessVersion++;
  medical = undefined;
  medicalReads.clear();
}

function disconnected() {
  lockMedical();
  publish({ online: false });
  showWorkspaces();
}

async function validSession() {
  if (!active) throw new ApiError('Inicia sesión para continuar.', 401);
  if (active.expiresAt <= Date.now()) {
    await expire(active);
    throw new ApiError('La sesión venció. Vuelve a iniciar sesión con internet.', 401);
  }
  return active;
}

async function expire(session: SignedIn) {
  if (!isActive(session)) return;
  active = undefined;
  directory = undefined;
  selectedId = null;
  restoring = undefined;
  lockMedical();
  medicalWrites.clear();
  try {
    await clearSession(session.token);
  } finally {
    publish(emptyStatus());
    showWorkspaces();
    window.dispatchEvent(new Event('session-expired'));
  }
}

async function applyDirectory(session: SignedIn, next: WorkspaceDirectory) {
  if (!isActive(session)) return;
  const previous = directory;
  directory = next;
  const removed = (previous?.workspaces ?? []).filter(
    (old) => !next.workspaces.some(({ id }) => id === old.id),
  );
  if (selectedId && !next.workspaces.some(({ id }) => id === selectedId)) {
    selectedId = null;
    selectionVersion++;
    lockMedical();
  }
  if (removed.length && session.profile.role === 'specialist') medicalWrites.clear();
  showWorkspaces();
  await persistWorkspaces(session);
  for (const { id } of removed) {
    if (!isActive(session) || canUseWorkspace(session, id)) continue;
    if (session.profile.role === 'specialist') await removeRecords(reviewKey(session.profile, id));
    else await removeRecords(recordKey(session.profile, id));
  }
}

async function refreshDirectory(session: SignedIn) {
  const number = ++directoryVersion;
  const next = await request('/workspaces', {}, session) as WorkspaceDirectory;
  if (!isActive(session) || directoryVersion !== number) return;
  await applyDirectory(session, next);
  if (!isActive(session) || directoryVersion !== number) return;
  const { profile } = session;
  const home = next.homeWorkspaceId;
  if (profile.role === 'specialist') {
    const homeAllowed = next.workspaces.some(({ id }) => id === home);
    await migrateLegacyRecords(profile.id, reviewKey(profile, home), homeAllowed ? 'reviews' : 'remove');
  } else {
    await migrateLegacyRecords(profile.id, recordKey(profile, home), 'retain');
  }
}

async function getSnapshot(session: SignedIn, workspaceId: string, revision?: number): Promise<Snapshot | null> {
  const query = revision === undefined ? '' : '?revision=' + revision;
  return request('/snapshot' + query, {}, session, 45_000, workspaceId);
}

async function activateWorkspace(session: SignedIn, id: string) {
  if (!canUseWorkspace(session, id)) throw noWorkspace();
  const selection = ++selectionVersion;
  const access = accessVersion;
  const { profile } = session;
  let snapshot: Snapshot | undefined;
  if (profile.role === 'specialist') {
    if (!navigator.onLine) throw connectionRequired();
    snapshot = (await getSnapshot(session, id)) ?? undefined;
    if (accessVersion !== access) throw new WorkspaceChanged();
    if (!snapshot || !navigator.onLine) throw connectionRequired();
  } else {
    const key = recordKey(profile, id);
    if (!await readRecords(key)) {
      if (!navigator.onLine) throw connectionRequired();
      const initial = await getSnapshot(session, id);
      if (!initial) throw connectionRequired();
      await changeRecords(key, (current) => {
        if (!canUseWorkspace(session, id)) throw noWorkspace();
        return [current ?? { snapshot: initial, pending: [], generation: 0 }, undefined];
      });
    }
  }
  if (!canUseWorkspace(session, id)) throw noWorkspace();
  if (selectionVersion !== selection) throw new WorkspaceChanged();
  selectedId = id;
  if (snapshot) {
    medical = { workspaceId: id, snapshot };
    publish({ online: true, syncedAt: Date.now() });
  }
  showWorkspaces();
  await persistWorkspaces(session);
}

async function initialize(session: SignedIn) {
  const preferences = await readWorkspaces(session.profile.id);
  active = session;
  directory = session.profile.role === 'admin' ? undefined : preferences;
  selectedId = preferences?.selectedId ?? null;
  lockMedical();
  medicalWrites.clear();
  publish(emptyStatus());
  showWorkspaces();
  if (navigator.onLine) {
    await refreshDirectory(session);
  } else if (session.profile.role === 'specialist' || session.profile.role === 'admin') {
    // A remembered center is only a preference until the server revalidates it.
    return;
  }
  const ids = directory?.workspaces.map(({ id }) => id) ?? [];
  const home = directory?.homeWorkspaceId;
  const selected = selectedId ?? (home && ids.includes(home) ? home : ids[0]);
  if (selected && ids.includes(selected)) await activateWorkspace(session, selected);
}

export function restore() {
  return restoring ??= (async () => {
    const local = await readSession();
    if (!local) return null;
    if (local.expiresAt <= Date.now()) {
      await clearSession(local.token);
      return null;
    }
    try {
      await initialize(local);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        await expire(local);
        return null;
      }
      if (error instanceof ApiError && error.status === 0) disconnected();
      else publish({ error: (error as Error).message });
    }
    await countPending(local);
    if (navigator.onLine) void synchronize();
    return isActive(local) ? local.profile : null;
  })();
}

async function signIn(path: string, data: unknown) {
  const session = await request(path, send('POST', data)) as SignedIn;
  try {
    await initialize(session);
    await saveSession(session);
  } catch (error) {
    await expire(session);
    throw error;
  }
  restoring = Promise.resolve(session.profile);
  await countPending(session);
  void synchronize();
  return session.profile;
}

export const signInWithPassword = (identifier: string, password: string) => signIn('/auth/login', { identifier, password });
export const signUp = (data: Registration) => signIn('/auth/register', data);
export async function signOut() {
  const session = active;
  if (!session) return;
  await expire(session);
  if (navigator.onLine) void request('/auth/logout', send('POST', {}), session).catch(() => undefined);
}

async function countPending(session: SignedIn) {
  const { profile } = session;
  const current = directory?.workspaces ?? [];
  const counts = await Promise.all(current.map(async ({ id }) => profile.role === 'specialist'
    ? (await legacyReviews(reviewKey(profile, id))).length
    : (await readRecords(recordKey(profile, id)))?.pending.length ?? 0));
  if (isActive(session)) publish({ pending: counts.reduce((total, n) => total + n, 0) });
}

async function syncStaff(session: SignedIn, id: string) {
  const key = recordKey(session.profile, id);
  let changed = false;
  while (canUseWorkspace(session, id)) {
    const local = await readRecords(key);
    if (!local) break;
    const op = local.pending[0];
    if (!op) {
      if (id !== selectedId) break;
      const incoming = await getSnapshot(session, id, local.snapshot.revision);
      if (!incoming) break;
      const applied = await changeRecords(key, (current) => {
        if (!canUseWorkspace(session, id) || !current || current.pending.length ||
          current.generation !== local.generation || current.snapshot.revision >= incoming.revision) return [current, false];
        return [{ ...current, snapshot: incoming }, true];
      });
      if (applied && isActive(session) && id === selectedId)
        window.dispatchEvent(new Event('data-changed'));
      changed ||= applied;
      if ((await readRecords(key))?.pending.length) continue;
      break;
    }
    await request('/operations', send('POST', op), session, 90_000, id);
    await changeRecords(key, (current) => {
      if (!current?.pending.some((item) => item.id === op.id)) return [current, undefined];
      const pending = current.pending.filter((item) => item.id !== op.id);
      return [{ ...current, pending, generation: current.generation + 1 }, undefined];
    });
    changed = true;
  }
  return changed;
}

async function medicalSnapshot(session: SignedIn, id: string): Promise<Snapshot> {
  if (!navigator.onLine) {
    disconnected();
    throw connectionRequired();
  }
  const local = medical?.workspaceId === id ? medical.snapshot : undefined;
  const access = accessVersion;
  const selected = selectionVersion;
  const key = [session.token, id, access, selected, local?.revision].join(':');
  let pending = medicalReads.get(key);
  if (!pending) {
    pending = (async () => {
      const snapshot = await getSnapshot(session, id, local?.revision) ?? local;
      if (!snapshot || !canUseWorkspace(session, id) || selectedId !== id || selected !== selectionVersion ||
        access !== accessVersion) throw new WorkspaceChanged();
      if (!navigator.onLine) throw connectionRequired();
      medical = { workspaceId: id, snapshot };
      publish({ online: true });
      showWorkspaces();
      return snapshot;
    })().finally(() => medicalReads.delete(key));
    medicalReads.set(key, pending);
  }
  return pending;
}

async function syncMedical(session: SignedIn) {
  let changed = false;
  for (const { id } of directory?.workspaces ?? []) {
    const key = reviewKey(session.profile, id);
    for (const op of await legacyReviews(key)) {
      if (!canUseWorkspace(session, id)) break;
      await request('/operations', send('POST', op), session, 90_000, id);
      await confirmLegacyReview(key, op.id);
      changed = true;
    }
  }
  const id = selectedId;
  if (id) {
    const before = medical?.snapshot.revision;
    const snapshot = await medicalSnapshot(session, id);
    if (before !== snapshot.revision && isActive(session) && selectedId === id) {
      window.dispatchEvent(new Event('data-changed'));
      changed = true;
    }
  }
  return changed;
}

async function handleRequestError(error: unknown, session: SignedIn, id?: string) {
  if (!isActive(session) || !(error instanceof ApiError)) return;
  if (error.status === 401) await expire(session);
  else if (error.status === 0) disconnected();
  else if (error.status >= 500 && session.profile.role === 'specialist') disconnected();
  else if (error.status === 403 && id) {
    if (session.profile.role === 'specialist' && selectedId === id) {
      lockMedical();
      showWorkspaces();
    }
    // A role-based denial need not imply that clinic access was revoked.
    await refreshDirectory(session).catch(() => undefined);
  }
}

async function performSync(session: SignedIn) {
  publish({ syncing: true, error: '' });
  try {
    await refreshDirectory(session);
    if (!isActive(session)) return;
    let changed = false;
    let scopeError: unknown;
    if (session.profile.role === 'specialist') {
      try {
        changed = await syncMedical(session);
      } catch (error) {
        await handleRequestError(error, session, selectedId ?? undefined);
        throw error;
      }
    } else {
      const preferred = selectedId ?? directory?.homeWorkspaceId;
      if (!selectedId && preferred && directory?.workspaces.some(({ id }) => id === preferred))
        await activateWorkspace(session, preferred);
      for (const { id } of directory?.workspaces ?? []) {
        try {
          changed = await syncStaff(session, id) || changed;
        } catch (error) {
          await handleRequestError(error, session, id);
          if (!isActive(session) || (error instanceof ApiError && error.status === 0)) throw error;
          scopeError ??= error;
        }
      }
    }
    if (isActive(session)) publish({
      online: true,
      syncedAt: changed || !status.syncedAt ? Date.now() : status.syncedAt,
      error: scopeError instanceof Error ? scopeError.message : '',
    });
  } catch (error) {
    await handleRequestError(error, session);
    if (isActive(session) && !(error instanceof WorkspaceChanged) &&
      !(error instanceof ApiError && error.status === 0)) publish({ error: (error as Error).message });
  } finally {
    if (isActive(session)) {
      await countPending(session).catch(() => undefined);
      publish({ syncing: false });
    }
  }
}

export function synchronize() {
  const session = active;
  if (!session) return Promise.resolve();
  if (!navigator.onLine) {
    disconnected();
    return countPending(session).catch(() => undefined);
  }
  const existing = inFlight.get(session.token);
  if (existing) return existing;
  const running = performSync(session).finally(() => inFlight.delete(session.token));
  inFlight.set(session.token, running);
  return running;
}

export async function selectWorkspace(id: string) {
  const session = await validSession();
  try {
    await activateWorkspace(session, id);
    void synchronize();
  } catch (error) {
    await handleRequestError(error, session, id);
    throw error;
  }
}

async function scopedSession(id: string | null | undefined) {
  const session = await validSession();
  if (session.profile.role === 'admin' && (!navigator.onLine || !status.online))
    throw connectionRequired();
  if (!id || !canUseWorkspace(session, id)) throw noWorkspace();
  return { session, id };
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const { session, id } = await scopedSession(selectedId);
  const { profile } = session;
  const method = options.method ?? 'GET';
  const body: unknown = typeof options.body === 'string' ? JSON.parse(options.body) : {};
  const reading = method === 'GET' || path === '/assessments/preview';
  if (profile.role === 'specialist') {
    try {
      const snapshot = await medicalSnapshot(session, id);
      if (reading) return clinicalApi<T>(snapshot.state, profile, { path, method, body });
      const keys = JSON.stringify([id, path, method, body]);
      const op = medicalWrites.get(keys) ?? operationSchema.parse({
        id: crypto.randomUUID(), occurredAt: new Date().toISOString(), path, method, body,
      });
      const value = clinicalApi<T>(structuredClone(snapshot.state), profile, op, {
        id: op.id, occurredAt: op.occurredAt,
      });
      medicalWrites.set(keys, op);
      try {
        await request('/operations', send('POST', op), session, 90_000, id);
        medicalWrites.delete(keys);
      } catch (error) {
        if (error instanceof ApiError && error.status > 0 && error.status < 500) medicalWrites.delete(keys);
        throw error;
      }
      return value;
    } catch (error) {
      await handleRequestError(error, session, id);
      throw error;
    }
  }

  const key = recordKey(profile, id);
  if (reading) {
    const local = await readRecords(key);
    if (!canUseWorkspace(session, id)) throw noWorkspace();
    if (!local) throw connectionRequired();
    return clinicalApi<T>(local.snapshot.state, profile, { path, method, body });
  }
  const change = operationSchema.parse({ id: crypto.randomUUID(), occurredAt: new Date().toISOString(), path, method, body });
  const value = await changeRecords(key, (records) => {
    if (!canUseWorkspace(session, id)) throw noWorkspace();
    if (!records) throw connectionRequired();
    const result = clinicalApi<T>(records.snapshot.state, profile, change, {
      id: change.id, occurredAt: change.occurredAt,
    });
    records.pending.push(change);
    records.generation++;
    return [records, result];
  });
  if (isActive(session)) {
    await countPending(session);
    void synchronize();
  }
  return value;
}

async function scopedRequest<T>(session: SignedIn, id: string, path: string, options?: RequestInit, maxWait?: number): Promise<T> {
  try {
    return await request(path, options, session, maxWait, id);
  } catch (error) {
    await handleRequestError(error, session, id);
    throw error;
  }
}

export async function joinWorkspace(code: string) {
  const session = await validSession();
  try {
    if (!directory) await refreshDirectory(session);
    const added = await request('/workspaces/join', send('POST', { code }), session) as Workspace;
    if (!isActive(session) || !directory) throw noWorkspace();
    directoryVersion++;
    await applyDirectory(session, {
      ...directory,
      workspaces: [...directory.workspaces.filter(({ id }) => id !== added.id), added],
    });
    await selectWorkspace(added.id);
  } catch (error) {
    await handleRequestError(error, session);
    throw error;
  }
}

export async function renameWorkspace(id: string, name: string) {
  const { session } = await scopedSession(id);
  const updated = await scopedRequest<Workspace>(session, id, '/workspaces/' + id, send('PATCH', { name }));
  if (isActive(session) && directory) {
    directoryVersion++;
    await applyDirectory(session, {
      ...directory,
      workspaces: directory.workspaces.map((center) => center.id === id ? updated : center),
    });
  }
  return updated;
}
export async function revokeWorkspaceMember(id: string, profileId: string) {
  const { session } = await scopedSession(id);
  await scopedRequest(session, id, '/workspaces/' + id + '/members/' + profileId, { method: 'DELETE' });
}
export async function listProfiles() {
  const { session, id } = await scopedSession(selectedId);
  return scopedRequest<TeamMember[]>(session, id, '/profiles');
}
export async function createInvitation(role: Role, email: string) {
  const { session, id } = await scopedSession(selectedId);
  return scopedRequest<{ code: string; expiresAt: number }>(
    session, id, '/profiles/invitations', send('POST', { role, email }),
  );
}
export async function readVideo(videoId: string) {
  const { session, id } = await scopedSession(selectedId);
  return scopedRequest<Blob>(session, id, '/videos/' + videoId, {}, 90_000);
}
export async function uploadVideo(videoId: string, file: File, version: number) {
  const { session, id } = await scopedSession(selectedId);
  await synchronize();
  if (!status.online) throw new ApiError('Conéctate a internet para subir el video.', 0);
  if ((await readRecords(recordKey(session.profile, id)))?.pending.length)
    throw new ApiError('Sincroniza los cambios pendientes antes de subir el video.', 409);
  const updated = await scopedRequest<VideoRecord>(session, id, '/videos/' + videoId, {
    method: 'PUT',
    headers: { 'Content-Type': file.type, 'X-Record-Version': String(version) },
    body: file,
  }, 180_000);
  await synchronize();
  return updated;
}
