import type { Operation, SignedIn, Snapshot } from '../../shared/sync';
import type { WorkspaceDirectory } from '@paso/contracts';

export interface DeviceRecords {
  snapshot: Snapshot;
  pending: Operation[];
  generation: number;
}
export interface DeviceWorkspaces extends WorkspaceDirectory {
  selectedId: string | null;
}

let connection: Promise<IDBDatabase> | undefined;
function database() {
  return connection ??= new Promise((resolve, reject) => {
    const opening = indexedDB.open('paso-clinico-cuentas', 1);
    opening.onupgradeneeded = () => {
      opening.result.createObjectStore('session');
      opening.result.createObjectStore('records');
    };
    opening.onsuccess = () => resolve(opening.result);
    opening.onerror = () => {
      connection = undefined;
      reject(new Error('No se pudo abrir la base de datos de este dispositivo.'));
    };
  });
}

async function access<T, R>(
  table: 'session' | 'records',
  key: string,
  action: (value: T | undefined, store: IDBObjectStore) => R,
  write = false,
): Promise<R> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(table, write ? 'readwrite' : 'readonly');
    const store = transaction.objectStore(table);
    let result: R;
    let failure: unknown;
    const request = store.get(key);
    request.onsuccess = () => {
      try {
        result = action(request.result as T | undefined, store);
      } catch (error) {
        failure = error;
        transaction.abort();
      }
    };
    transaction.oncomplete = () => resolve(result);
    transaction.onabort = () => reject(failure ?? new Error(
      'No se pudo guardar en este dispositivo. Intenta de nuevo o revisa el espacio disponible.',
    ));
  });
}

export function readSession() {
  return access<SignedIn, SignedIn | undefined>('session', 'current', (session) => session);
}
export function saveSession(session: SignedIn) {
  return access('session', 'current', (_, store) => { store.put(session, 'current'); }, true);
}
export function clearSession(token: string) {
  return access<SignedIn, void>('session', 'current', (session, store) => {
    if (session?.token === token) store.delete('current');
  }, true);
}
export function readWorkspaces(profileId: string) {
  return access<DeviceWorkspaces, DeviceWorkspaces | undefined>(
    'session', 'centers:' + profileId, (value) => value,
  );
}
export function saveWorkspaces(profileId: string, value: DeviceWorkspaces) {
  return access('session', 'centers:' + profileId, (_, store) => {
    store.put(value, 'centers:' + profileId);
  }, true);
}
export function readRecords(id: string) {
  return access<DeviceRecords, DeviceRecords | undefined>('records', id, (data) => data);
}
export function changeRecords<R>(id: string, action: (data: DeviceRecords | undefined) => [DeviceRecords | undefined, R]) {
  return access<DeviceRecords, R>('records', id, (data, store) => {
    const [updated, result] = action(data);
    if (updated) store.put(updated, id);
    return result;
  }, true);
}

export function removeRecords(id: string) {
  return access('records', id, (_, store) => { store.delete(id); }, true);
}

export async function migrateLegacyRecords(profileId: string, key: string, mode: 'retain' | 'reviews' | 'remove') {
  const db = await database();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction('records', 'readwrite');
    const store = tx.objectStore('records');
    const old = store.get(profileId);
    const scoped = store.get(key);
    scoped.onsuccess = () => {
      const record = old.result as DeviceRecords | undefined;
      if (!record) return;
      if (mode === 'retain' && !scoped.result) store.put(record, key);
      if (mode === 'reviews' && record.pending.length && !scoped.result)
        store.put(record.pending, key);
      store.delete(profileId);
    };
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(new Error('No se pudo actualizar el almacenamiento de este dispositivo.'));
  });
}

export function legacyReviews(id: string) {
  return access<Operation[], Operation[]>('records', id, (records) => records ?? []);
}
export function confirmLegacyReview(id: string, operationId: string) {
  return access<Operation[], void>('records', id, (records, store) => {
    const remaining = records?.filter((op) => op.id !== operationId) ?? [];
    if (remaining.length) store.put(remaining, id);
    else store.delete(id);
  }, true);
}
