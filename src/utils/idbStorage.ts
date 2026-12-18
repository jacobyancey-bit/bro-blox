/**
 * Native IndexedDB persistence for Hearth & Beam town saves (no external DB).
 *
 * Stores, per saved build:
 *  - the full HouseBlueprint
 *  - the driveway transform and unlockedStreets town state
 *  - every painted wall's canvas as a PNG data URL (+ its paint-coverage grid)
 *
 * IndexedDB (unlike localStorage's ~5 MB string quota) comfortably holds the
 * PNG snapshots of every hand-painted wall.
 */
import type { HouseBlueprint } from '../types/architecture';

export interface WallPaintSnapshot {
  /** canvas.toDataURL('image/png') of the wall's live paint canvas */
  dataUrl: string;
  /** 16x8 painted-coverage grid (0/1), flattened */
  cells: number[];
  baseColor: string;
}

export interface DrivewayState {
  x: number;
  z: number;
  widthFt: number;
  lengthFt: number;
  rotationY: number;
}

export interface UnlockedStreetsState {
  west: boolean;
  east: boolean;
  south: boolean;
  farm: boolean;
}

export interface StoredBuildRecord {
  id: string;
  name: string;
  savedAt: string;
  /** ms epoch used for newest-first ordering */
  savedAtMs: number;
  blueprint: HouseBlueprint;
  driveway?: DrivewayState;
  unlockedStreets?: UnlockedStreetsState;
  wallPaint?: Record<string, WallPaintSnapshot>;
}

const DB_NAME = 'hearth_and_beam';
const DB_VERSION = 1;
const BUILDS_STORE = 'builds';

let dbPromise: Promise<IDBDatabase> | null = null;

export function isIdbAvailable(): boolean {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  } catch {
    return false;
  }
}

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (!isIdbAvailable()) {
      reject(new Error('IndexedDB is not available in this browser'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(BUILDS_STORE)) {
        db.createObjectStore(BUILDS_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
    req.onblocked = () => reject(new Error('IndexedDB open blocked by another tab'));
  }).catch((err) => {
    // Allow a later retry instead of caching the failure forever
    dbPromise = null;
    throw err;
  });
  return dbPromise;
}

function requestToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

export async function idbPutBuild(record: StoredBuildRecord): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(BUILDS_STORE, 'readwrite');
  tx.objectStore(BUILDS_STORE).put(record);
  await txDone(tx);
}

export async function idbPutBuilds(records: StoredBuildRecord[]): Promise<void> {
  if (records.length === 0) return;
  const db = await openDb();
  const tx = db.transaction(BUILDS_STORE, 'readwrite');
  const store = tx.objectStore(BUILDS_STORE);
  for (const r of records) store.put(r);
  await txDone(tx);
}

export async function idbGetBuild(id: string): Promise<StoredBuildRecord | undefined> {
  const db = await openDb();
  const tx = db.transaction(BUILDS_STORE, 'readonly');
  return requestToPromise(tx.objectStore(BUILDS_STORE).get(id) as IDBRequest<StoredBuildRecord | undefined>);
}

/** All saved builds, newest first */
export async function idbGetAllBuilds(): Promise<StoredBuildRecord[]> {
  const db = await openDb();
  const tx = db.transaction(BUILDS_STORE, 'readonly');
  const all = await requestToPromise(tx.objectStore(BUILDS_STORE).getAll() as IDBRequest<StoredBuildRecord[]>);
  return all.sort((a, b) => (b.savedAtMs ?? 0) - (a.savedAtMs ?? 0));
}

export async function idbDeleteBuild(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(BUILDS_STORE, 'readwrite');
  tx.objectStore(BUILDS_STORE).delete(id);
  await txDone(tx);
}
