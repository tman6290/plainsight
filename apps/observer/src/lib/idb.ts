// A thin promise wrapper over IndexedDB, shared by the page and the service
// worker. No library: the app needs four calls.
//
// What lives here:
// - `device`: the phone's signing key, as non-extractable CryptoKey objects
//   (S1.4, S7.6). Script can use the key and cannot read it.
// - `queue`: reports waiting to send, with their audio. A report leaves this
//   store the moment the server confirms it (S5.3).
// - `acks`: the server's confirmation per report id, with its signed
//   receipt. Ids, hashes and a time; never report text, never audio.
// - `checkpoints`: each signed checkpoint of the server's log that this
//   phone has seen (S4.8).
// - `trust`: the server's public keys, and a note if a checkpoint ever
//   contradicted a kept one.

export const DB_NAME = "plainsight";
export const DB_VERSION = 2;
const STORES = ["device", "queue", "acks", "checkpoints", "trust"] as const;
export type StoreName = (typeof STORES)[number];

let opening: Promise<IDBDatabase> | null = null;

export function openDb(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      // Version 2 adds two stores and leaves the others as they are.
      for (const name of STORES) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      // Another tab holds a newer version: let it upgrade.
      db.onversionchange = () => {
        db.close();
        opening = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      opening = null;
      reject(request.error ?? new Error("IndexedDB did not open"));
    };
    request.onblocked = () => {
      opening = null;
      reject(new Error("IndexedDB is blocked by another tab"));
    };
  });
  return opening;
}

function run<T>(
  store: StoreName,
  mode: IDBTransactionMode,
  work: (objectStore: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(store, mode);
        const request = work(tx.objectStore(store));
        // Resolve when the transaction commits, so a write is on disk.
        tx.oncomplete = () => resolve(request.result);
        tx.onerror = () => reject(tx.error ?? new Error("IndexedDB failed"));
        tx.onabort = () => reject(tx.error ?? new Error("IndexedDB aborted"));
      }),
  );
}

export const idbGet = <T>(store: StoreName, key: string) =>
  run<T | undefined>(
    store,
    "readonly",
    (s) => s.get(key) as IDBRequest<T | undefined>,
  );

export const idbGetAll = <T>(store: StoreName) =>
  run<T[]>(store, "readonly", (s) => s.getAll() as IDBRequest<T[]>);

export const idbPut = (store: StoreName, key: string, value: unknown) =>
  run(store, "readwrite", (s) => s.put(value, key)).then(() => undefined);

export const idbDelete = (store: StoreName, key: string) =>
  run(store, "readwrite", (s) => s.delete(key)).then(() => undefined);
