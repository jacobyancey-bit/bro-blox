import {
  buildTestSaveFixtures,
  getTestSaveFixtureById,
  MANAGED_TEST_SAVE_KEYS,
  TestSaveSnapshot,
} from './testSaveFixtures';
import { useWorldTileStore } from '../store/useWorldTileStore';
import { ACTIVE_WORLD_SQUARE, type WorldSquareCoord } from '../world/worldSquare';
import { exportWorldSquareData, type WorldSquareData } from '../world/squares';

export const REAL_SAVE_BACKUP_KEY = 'hearth_and_beam_real_save_backup_v1';
export const ACTIVE_TEST_SAVE_KEY = 'hearth_and_beam_active_test_save_v1';

export interface RealSaveBackup {
  version: 1;
  savedAt: string;
  entries: Record<string, string | null>;
}

export interface ActiveTestSaveMeta {
  id: string;
  label: string;
  appliedAt: string;
}

export interface TestSaveStatus {
  activeTestSave: ActiveTestSaveMeta | null;
  hasRealSaveBackup: boolean;
  backupSavedAt: string | null;
}

function getDefaultStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/**
 * Safely backs up the player's real save BEFORE any test fixture is loaded.
 * Idempotent: if a backup already exists, it is NEVER overwritten by another test save!
 */
export function backupRealSaveIfNeeded(storage: Storage | null = getDefaultStorage()): boolean {
  if (!storage) return false;
  if (storage.getItem(REAL_SAVE_BACKUP_KEY)) return false;

  const entries: Record<string, string | null> = {};
  for (const key of MANAGED_TEST_SAVE_KEYS) {
    entries[key] = storage.getItem(key);
  }
  const backup: RealSaveBackup = {
    version: 1,
    savedAt: new Date().toISOString(),
    entries,
  };
  storage.setItem(REAL_SAVE_BACKUP_KEY, JSON.stringify(backup));
  return true;
}

/**
 * Applies a TestSaveSnapshot to localStorage safely.
 * Automatically backs up the player's real save first (if not already backed up)
 * and NEVER touches `hearth_and_beam_saved_builds_v1`.
 */
export function applyTestSaveSnapshot(
  snapshot: TestSaveSnapshot,
  storage: Storage | null = getDefaultStorage()
): { ok: boolean; message: string } {
  if (!storage) return { ok: false, message: 'localStorage is unavailable.' };

  backupRealSaveIfNeeded(storage);

  // Clear all managed session keys so no stale fields leak from the previous state
  for (const key of MANAGED_TEST_SAVE_KEYS) {
    storage.removeItem(key);
  }

  // Write only managed keys from the fixture (protecting saved_builds & unrelated keys)
  const allowed = new Set<string>(MANAGED_TEST_SAVE_KEYS);
  for (const [key, value] of Object.entries(snapshot.storage)) {
    if (allowed.has(key) && typeof value === 'string') {
      storage.setItem(key, value);
    }
  }

  const meta: ActiveTestSaveMeta = {
    id: snapshot.id,
    label: snapshot.label,
    appliedAt: new Date().toISOString(),
  };
  storage.setItem(ACTIVE_TEST_SAVE_KEY, JSON.stringify(meta));

  return { ok: true, message: `Loaded test save "${snapshot.label}" (${snapshot.id}).` };
}

/**
 * Restores the player's backed-up real save and clears all test-save markers.
 */
export function restoreRealSave(
  storage: Storage | null = getDefaultStorage()
): { ok: boolean; message: string } {
  if (!storage) return { ok: false, message: 'localStorage is unavailable.' };

  const raw = storage.getItem(REAL_SAVE_BACKUP_KEY);
  if (!raw) {
    storage.removeItem(ACTIVE_TEST_SAVE_KEY);
    return { ok: false, message: 'No backed-up real save found.' };
  }

  try {
    const backup = JSON.parse(raw) as RealSaveBackup;
    for (const key of MANAGED_TEST_SAVE_KEYS) {
      const val = backup.entries?.[key];
      if (typeof val === 'string') {
        storage.setItem(key, val);
      } else {
        storage.removeItem(key);
      }
    }
    storage.removeItem(REAL_SAVE_BACKUP_KEY);
    storage.removeItem(ACTIVE_TEST_SAVE_KEY);
    return { ok: true, message: 'Restored your real save cleanly!' };
  } catch {
    return { ok: false, message: 'Backup data was corrupted and could not be parsed.' };
  }
}

export function getTestSaveStatus(storage: Storage | null = getDefaultStorage()): TestSaveStatus {
  if (!storage) {
    return { activeTestSave: null, hasRealSaveBackup: false, backupSavedAt: null };
  }
  let activeTestSave: ActiveTestSaveMeta | null = null;
  let backupSavedAt: string | null = null;

  try {
    const rawActive = storage.getItem(ACTIVE_TEST_SAVE_KEY);
    if (rawActive) activeTestSave = JSON.parse(rawActive) as ActiveTestSaveMeta;
  } catch {
    activeTestSave = null;
  }

  const rawBackup = storage.getItem(REAL_SAVE_BACKUP_KEY);
  if (rawBackup) {
    try {
      const parsed = JSON.parse(rawBackup) as RealSaveBackup;
      backupSavedAt = parsed.savedAt ?? null;
    } catch {
      backupSavedAt = null;
    }
  }

  return {
    activeTestSave,
    hasRealSaveBackup: Boolean(rawBackup),
    backupSavedAt,
  };
}

/**
 * Exports the current localStorage session into a portable JSON TestSaveSnapshot
 * that can be saved into `public/test-saves/<id>.json` and replayed anytime.
 */
export function exportCurrentSaveSnapshot(
  id = 'custom-snapshot',
  label = 'Custom Test Snapshot',
  description = 'Exported directly from Hearth & Beam.',
  storage: Storage | null = getDefaultStorage()
): TestSaveSnapshot {
  const storageMap: Record<string, string> = {};
  if (storage) {
    for (const key of MANAGED_TEST_SAVE_KEYS) {
      const val = storage.getItem(key);
      if (val !== null) storageMap[key] = val;
    }
  }
  return {
    version: 1,
    id: id.trim().toLowerCase().replace(/[^a-z0-9-_]+/g, '-') || 'custom-snapshot',
    label: label.trim() || 'Custom Test Snapshot',
    category: 'Builder Mode',
    description,
    storage: storageMap,
  };
}

/**
 * Validates and parses a JSON string into a TestSaveSnapshot.
 */
export function parseTestSaveJson(rawText: string): { ok: true; snapshot: TestSaveSnapshot } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(rawText) as Partial<TestSaveSnapshot>;
    if (!parsed || typeof parsed !== 'object' || !parsed.storage || typeof parsed.storage !== 'object') {
      return { ok: false, error: 'Invalid test save JSON: missing "storage" object.' };
    }
    const snapshot: TestSaveSnapshot = {
      version: 1,
      id: typeof parsed.id === 'string' && parsed.id.trim() ? parsed.id.trim() : 'imported-test-save',
      label: typeof parsed.label === 'string' && parsed.label.trim() ? parsed.label.trim() : 'Imported Test Save',
      category: parsed.category ?? 'Builder Mode',
      description: typeof parsed.description === 'string' ? parsed.description : 'Imported JSON test save.',
      storage: parsed.storage as Record<string, string>,
    };
    return { ok: true, snapshot };
  } catch (err) {
    return { ok: false, error: `Could not parse JSON: ${err instanceof Error ? err.message : String(err)}` };
  }
}

/**
 * Loads a JSON test save from `/test-saves/<filename>.json` (or an explicit path).
 */
export async function fetchTestSaveFile(fileOrPath: string): Promise<TestSaveSnapshot> {
  const normalized = fileOrPath.startsWith('/')
    ? fileOrPath
    : `/test-saves/${fileOrPath.endsWith('.json') ? fileOrPath : `${fileOrPath}.json`}`;
  const res = await fetch(normalized);
  if (!res.ok) {
    throw new Error(`Could not fetch test save "${normalized}" (HTTP ${res.status}).`);
  }
  const text = await res.text();
  const parsed = parseTestSaveJson(text);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.snapshot;
}

/**
 * Runs in `src/main.tsx` BEFORE React/Zustand mounts.
 * Supports:
 *   - `?testSave=<fixtureId>` (e.g. `?testSave=builder-mode-furnished`)
 *   - `?testSave=/test-saves/my-case.json` (loads a custom JSON file from public/test-saves/)
 *   - `?restoreRealSave=1` (restores the player's real save immediately)
 */
export async function bootstrapTestSaveFromUrl(): Promise<void> {
  if (typeof window === 'undefined') return;
  const params = new URLSearchParams(window.location.search);
  const testSaveParam = params.get('testSave');
  const restoreParam = params.get('restoreRealSave');

  if (!testSaveParam && !restoreParam) return;

  if (restoreParam === '1' || restoreParam === 'true') {
    restoreRealSave();
  } else if (testSaveParam) {
    const builtIn = getTestSaveFixtureById(testSaveParam);
    if (builtIn) {
      applyTestSaveSnapshot(builtIn);
    } else if (testSaveParam.endsWith('.json') || testSaveParam.startsWith('/test-saves/')) {
      try {
        const snap = await fetchTestSaveFile(testSaveParam);
        applyTestSaveSnapshot(snap);
      } catch (err) {
        console.error('[TestSave] Failed to load URL test save:', err);
      }
    } else {
      console.warn(`[TestSave] Unknown fixture "${testSaveParam}". Available:`, buildTestSaveFixtures().map((f) => f.id));
    }
  }

  // Strip testSave / restoreRealSave from URL so subsequent reloads don't re-apply
  params.delete('testSave');
  params.delete('restoreRealSave');
  const nextSearch = params.toString();
  const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
  window.history.replaceState({}, '', nextUrl);
}

export interface WindowHbTestApi {
  list: () => Array<{ id: string; label: string; category: string; description: string }>;
  status: () => TestSaveStatus;
  load: (fixtureId: string, reload?: boolean) => { ok: boolean; message: string };
  loadFile: (fileOrPath: string, reload?: boolean) => Promise<{ ok: boolean; message: string }>;
  loadJson: (snapshot: TestSaveSnapshot, reload?: boolean) => { ok: boolean; message: string };
  exportSave: (id?: string, label?: string, description?: string) => TestSaveSnapshot;
  restoreRealSave: (reload?: boolean) => { ok: boolean; message: string };
  /** Installed by the 3D scene once it mounts: one-frame draw call / triangle count from a fixed camera */
  measureView?: (opts?: {
    eye?: [number, number, number];
    target?: [number, number, number];
    /** Also return the rendered frame as a PNG data URL */
    capture?: boolean;
  }) => {
    eye: [number, number, number];
    target: [number, number, number];
    drawCalls: number;
    triangles: number;
    terrainSource: string;
    /** Splat map from the PNG or baked at runtime, and how the layers are drawn */
    terrainSplat: { source: string; shading: string };
    terrainChunks: { inView: number; lod0: number; lod1: number; lod2: number };
    image?: string;
  };
  /** Installed by the 3D scene: jump to a time-of-day preset (clock is a managed test-save key) */
  setTimeOfDay?: (tod: 'day' | 'sunset' | 'night') => { timeOfDay: string; hour: number };
  /**
   * Installed by TileColliders: casts a horizontal Rapier ray from (x0, y, z0) toward (x1, y, z1) and
   * reports the first collider it hits, and whether that collider belongs to the world tile body.
   */
  tileColliderRay?: (
    from: [number, number, number],
    to: [number, number, number]
  ) => { hit: boolean; tileCollider: boolean; distance: number | null; tileBoxes: number };
  /** Installed by the 3D scene: everything a straight-down ray hits at (x, z), top first */
  probeColumn?: (
    x: number,
    z: number
  ) => Array<{ y: number; type: string; names: string; color?: string; visible: boolean }>;
  /** Exports the active (or specified) 128x128 ft square's tiles, props, and edge metadata as committable JSON */
  exportSquare?: (coord?: WorldSquareCoord) => WorldSquareData;
}

declare global {
  interface Window {
    __hbTest?: WindowHbTestApi;
  }
}

/**
 * Installs `window.__hbTest` so automated testing agents and developers can switch
 * fixtures, export snapshots, or restore the real save in a single console call.
 */
export function installWindowTestApi(): void {
  if (typeof window === 'undefined') return;

  window.__hbTest = {
    list: () =>
      buildTestSaveFixtures().map(({ id, label, category, description }) => ({
        id,
        label,
        category,
        description,
      })),
    status: () => getTestSaveStatus(),
    load: (fixtureId, reload = true) => {
      const fixture = getTestSaveFixtureById(fixtureId);
      if (!fixture) {
        return {
          ok: false,
          message: `Unknown fixture "${fixtureId}". Call window.__hbTest.list() to see all fixtures.`,
        };
      }
      const res = applyTestSaveSnapshot(fixture);
      if (res.ok && reload) window.location.reload();
      return res;
    },
    loadFile: async (fileOrPath, reload = true) => {
      try {
        const snap = await fetchTestSaveFile(fileOrPath);
        const res = applyTestSaveSnapshot(snap);
        if (res.ok && reload) window.location.reload();
        return res;
      } catch (err) {
        return { ok: false, message: err instanceof Error ? err.message : String(err) };
      }
    },
    loadJson: (snapshot, reload = true) => {
      const res = applyTestSaveSnapshot(snapshot);
      if (res.ok && reload) window.location.reload();
      return res;
    },
    exportSave: (id, label, description) => exportCurrentSaveSnapshot(id, label, description),
    exportSquare: (coord) => {
      const target = coord ?? ACTIVE_WORLD_SQUARE ?? { sx: 0, sz: 0 };
      const world = useWorldTileStore.getState().world;
      return exportWorldSquareData(target, world);
    },
    restoreRealSave: (reload = true) => {
      const res = restoreRealSave();
      if (res.ok && reload) window.location.reload();
      return res;
    },
  };
}
