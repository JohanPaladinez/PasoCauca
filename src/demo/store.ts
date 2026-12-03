import seed from "../../shared/fixtures/seed.json";
import { initialState as clinicalSeed, type ClinicalState } from "../../shared/demo-state";
import type { User } from "@paso/contracts";
export type { Matrix } from "../../shared/demo-state";
export interface State extends ClinicalState {
  users: User[];
}
export function initialState(): State {
  return { ...clinicalSeed(), users: structuredClone(seed.users) as User[] };
}
let connection: Promise<IDBDatabase> | undefined;
function database() {
  return (connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("paso-clinico-demo-v1", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("state");
      request.result.createObjectStore("files");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(
        Error(
          "No se puede abrir el almacenamiento local. Habilita los datos del sitio en el navegador.",
        ),
      );
  }));
}
// One transaction serializes concurrent tabs and commits metadata and video files together.
export async function transact<T>(
  action: (state: State, files: IDBObjectStore) => T,
): Promise<T> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(["state", "files"], "readwrite");
    const store = tx.objectStore("state");
    let result: T;
    let failure: unknown;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () =>
      reject(
        failure ??
          Error(
            tx.error?.name === "QuotaExceededError"
              ? "No hay espacio disponible. Elimina videos de prueba o libera almacenamiento."
              : "No se pudo guardar. No cierres esta pantalla y vuelve a intentarlo.",
          ),
      );
    const req = store.get("main");
    req.onsuccess = () => {
      try {
        const state: State = req.result ?? initialState();
        result = action(state, tx.objectStore("files"));
        store.put(state, "main");
      } catch (e) {
        failure = e;
        tx.abort();
      }
    };
  });
}
export async function readVideo(id: string): Promise<Blob> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const req = db.transaction("files").objectStore("files").get(id);
    req.onsuccess = () =>
      req.result
        ? resolve(req.result)
        : reject(Error("El video no está disponible en este dispositivo."));
    req.onerror = () => reject(req.error);
  });
}
export async function resetDemo() {
  await transact((s, files) => {
    Object.assign(s, initialState());
    files.clear();
  });
  for (const storage of [localStorage, sessionStorage])
    for (const key of Object.keys(storage))
      if (key.startsWith("paso:")) storage.removeItem(key);
}
