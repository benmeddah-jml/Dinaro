/*
 * Local-first storage on top of IndexedDB.
 * Data survives app close/reload and works fully offline.
 */

const DB_NAME = 'maliti-db';
const DB_VERSION = 1;

export const STORE_FIXED = 'fixed_expenses';
export const STORE_BILLS = 'bills';
export const STORE_DEBTS = 'debts';
export const STORE_KV = 'kv';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_FIXED)) {
        db.createObjectStore(STORE_FIXED, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_BILLS)) {
        db.createObjectStore(STORE_BILLS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_DEBTS)) {
        db.createObjectStore(STORE_DEBTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_KV)) {
        db.createObjectStore(STORE_KV);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'));
  });
  return dbPromise;
}

function requestAsPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

export async function dbGetAll<T>(storeName: string): Promise<T[]> {
  const db = await openDb();
  return requestAsPromise(db.transaction(storeName, 'readonly').objectStore(storeName).getAll()) as Promise<T[]>;
}

export async function dbPut<T extends { id: string }>(storeName: string, value: T): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(storeName, 'readwrite');
  await requestAsPromise(tx.objectStore(storeName).put(value));
  await txDone(tx);
}

/** Check uniqueness and write in the same transaction to serialize concurrent writers. */
export async function dbPutUnique<T extends { id: string }>(
  storeName: string,
  value: T,
  conflicts: (existing: T, candidate: T) => boolean,
): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(storeName, 'readwrite');
  const store = tx.objectStore(storeName);
  let failure: Error | null = null;

  const completed = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(failure ?? tx.error ?? new Error('IndexedDB write aborted'));
    tx.onerror = () => {
      failure ??= tx.error ?? new Error('IndexedDB write failed');
    };
  });

  const request = store.getAll() as IDBRequest<T[]>;
  request.onsuccess = () => {
    try {
      if (request.result.some((existing) => existing.id !== value.id && conflicts(existing, value))) {
        failure = new Error('duplicate');
        tx.abort();
        return;
      }
      store.put(value);
    } catch (error) {
      failure = error instanceof Error ? error : new Error('IndexedDB unique write failed');
      tx.abort();
    }
  };

  await completed;
}

/** Resolves only after the transaction has fully committed to disk. */
function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB write aborted'));
  });
}

/** Read a single record back after a write to confirm it was truly persisted. */
export async function dbGet<T>(storeName: string, id: string): Promise<T | null> {
  const db = await openDb();
  const value = await requestAsPromise(
    db.transaction(storeName, 'readonly').objectStore(storeName).get(id),
  );
  return (value as T) ?? null;
}

export async function dbDelete(storeName: string, id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(storeName, 'readwrite');
  await requestAsPromise(tx.objectStore(storeName).delete(id));
  await txDone(tx);
}

/** Atomically replace the three application datasets in one IndexedDB transaction. */
export async function dbReplaceAll(
  fixedExpenses: Array<{ id: string }>,
  bills: Array<{ id: string }>,
  debts: Array<{ id: string }>,
): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([STORE_FIXED, STORE_BILLS, STORE_DEBTS], 'readwrite');

  const stores = [
    [tx.objectStore(STORE_FIXED), fixedExpenses],
    [tx.objectStore(STORE_BILLS), bills],
    [tx.objectStore(STORE_DEBTS), debts],
  ] as const;

  for (const [store] of stores) {
    store.clear();
  }
  for (const [store, rows] of stores) {
    for (const row of rows) {
      store.put(row);
    }
  }

  await txDone(tx);
}

export async function kvGet<T>(key: string): Promise<T | null> {
  const db = await openDb();
  const value = await requestAsPromise(db.transaction(STORE_KV, 'readonly').objectStore(STORE_KV).get(key));
  return (value as T) ?? null;
}

export async function kvSet(key: string, value: unknown): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_KV, 'readwrite');
  await requestAsPromise(tx.objectStore(STORE_KV).put(value, key));
  await txDone(tx);
}

export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
