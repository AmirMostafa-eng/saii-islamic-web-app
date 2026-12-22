// Device storage for the offline app: Quran pages, tafsir, the verse→page index
// and the sync record, all in IndexedDB.
//
// Nothing here throws at the caller. A missing database (a browser that refuses
// it, a private window, a test run) or a refused write is a cache miss, never a
// page error: the reader falls back to its own behaviour and the sync reports
// what it managed to store.

const DB_NAME = "saii-offline";
const DB_VERSION = 1;

export const STORE_PAGES = "pages";
export const STORE_TAFSIR = "tafsir";
export const STORE_VERSES = "verses";
export const STORE_META = "meta";

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch {
      resolve(null);
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const store of [STORE_PAGES, STORE_TAFSIR, STORE_VERSES, STORE_META]) {
        if (!db.objectStoreNames.contains(store)) db.createObjectStore(store);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });
  return dbPromise;
}

function run<T>(store: string, mode: IDBTransactionMode, action: (objectStore: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  return openDb().then((db) => {
    if (!db) return null;
    return new Promise<T | null>((resolve) => {
      try {
        const transaction = db.transaction(store, mode);
        const request = action(transaction.objectStore(store));
        request.onsuccess = () => resolve(request.result ?? null);
        request.onerror = () => resolve(null);
        transaction.onabort = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  });
}

export function putRecord(store: string, key: IDBValidKey, value: unknown): Promise<boolean> {
  return run(store, "readwrite", (objectStore) => objectStore.put(value, key)).then((result) => result !== null);
}

// One transaction for a batch: the verse index is thousands of entries, and a
// transaction per entry would take seconds on a phone.
export function putRecords(store: string, entries: [IDBValidKey, unknown][]): Promise<boolean> {
  if (!entries.length) return Promise.resolve(true);
  return openDb().then((db) => {
    if (!db) return false;
    return new Promise<boolean>((resolve) => {
      try {
        const transaction = db.transaction(store, "readwrite");
        const objectStore = transaction.objectStore(store);
        for (const [key, value] of entries) objectStore.put(value, key);
        transaction.oncomplete = () => resolve(true);
        transaction.onerror = () => resolve(false);
        transaction.onabort = () => resolve(false);
      } catch {
        resolve(false);
      }
    });
  });
}

export function putPages(entries: [number, unknown][]): Promise<boolean> {
  return putRecords(STORE_PAGES, entries as [IDBValidKey, unknown][]);
}

export function getRecord<T>(store: string, key: IDBValidKey): Promise<T | null> {
  return run<T>(store, "readonly", (objectStore) => objectStore.get(key) as IDBRequest<T>);
}

export function countRecords(store: string): Promise<number> {
  return run<number>(store, "readonly", (objectStore) => objectStore.count()).then((count) => count ?? 0);
}

export function storeKeys(store: string): Promise<IDBValidKey[]> {
  return run<IDBValidKey[]>(store, "readonly", (objectStore) => objectStore.getAllKeys()).then((keys) => keys ?? []);
}

export function clearStore(store: string): Promise<boolean> {
  return run(store, "readwrite", (objectStore) => objectStore.clear()).then((result) => result !== null);
}

// Only for tests and for a wiped install: drops the whole database.
export function forgetDatabase() {
  dbPromise = null;
  if (typeof indexedDB === "undefined") return;
  try {
    indexedDB.deleteDatabase(DB_NAME);
  } catch {
    /* nothing else to do */
  }
}
