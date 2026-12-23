/**
 * Tile Lab persistence and blueprints (`?tile-lab`).
 *
 * The lab keeps its own save (TILE_LAB_STORAGE_KEY), separate from the player's tile world: every
 * mutation is written (debounced, flushed on unload and HMR), and the lab hydrates from it on boot, on a
 * reload and after a hot update. `Reset lab` and `?fresh=1` start from an empty lab instead.
 *
 * A blueprint is the same data as a save, wrapped with a kind tag: ground, walls, objects and rotation
 * round-trip exactly (wall masks and footprints are recomputed on import, never trusted).
 */
import { createDefaultTileRegistry } from './worldTiles/registry';
import { WorldTiles, type LoadResult, type WorldTilesSave } from './worldTiles/worldTiles';
import { LAB_TILE_BOUNDS } from './tileLab';

export const TILE_LAB_STORAGE_KEY = 'hearth_and_beam_tilelab_v1';
export const TILE_LAB_BLUEPRINT_KIND = 'hearth-beam-tile-lab-blueprint';

export interface TileLabBlueprint {
  kind: typeof TILE_LAB_BLUEPRINT_KIND;
  version: 1;
  tiles: WorldTilesSave;
}

const storage = (): Storage | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
};

export const newEmptyLabWorld = () => new WorldTiles(createDefaultTileRegistry(), { bounds: LAB_TILE_BOUNDS });

/** The world as a blueprint (plain JSON-safe data). */
export function labBlueprintOf(world: WorldTiles): TileLabBlueprint {
  return { kind: TILE_LAB_BLUEPRINT_KIND, version: 1, tiles: world.serialize() };
}

/**
 * Builds a lab world from a blueprint: a TileLabBlueprint, a bare tiles save, or either as a JSON
 * string. Anything outside the lab chunk is skipped (counted in `skipped`). Throws on unreadable input.
 */
export function labWorldFromBlueprint(input: unknown): LoadResult {
  const data = typeof input === 'string' ? (JSON.parse(input) as unknown) : input;
  if (!data || typeof data !== 'object') throw new Error('Blueprint must be an object or a JSON string');
  const d = data as Partial<TileLabBlueprint> & Partial<WorldTilesSave>;
  const tiles = d.kind === TILE_LAB_BLUEPRINT_KIND ? d.tiles : (d as WorldTilesSave);
  if (!tiles || tiles.version !== 2) throw new Error('Not a Tile Lab blueprint (expected tiles save version 2)');
  return WorldTiles.deserialize(tiles, createDefaultTileRegistry(), { bounds: LAB_TILE_BOUNDS });
}

/** True when the URL asks for a fresh start (`?fresh=1` / `?fresh=true`). */
function freshParam(): boolean {
  if (typeof window === 'undefined' || !window.location) return false;
  const raw = new URLSearchParams(window.location.search).get('fresh');
  return raw === '1' || raw?.toLowerCase() === 'true';
}

let freshHandled = false;

/** `?keep=1` reloads the last saved lab; without it the test lot starts empty every time (owner spec). */
function keepParam(): boolean {
  if (typeof window === 'undefined' || !window.location) return false;
  const raw = new URLSearchParams(window.location.search).get('keep');
  return raw === '1' || raw?.toLowerCase() === 'true';
}

/**
 * The lab world to boot with: EMPTY on every load (the test lot is a clean slate), unless `?keep=1` asks for
 * the saved lab. `?fresh=1` also clears the save and drops `fresh` from the URL.
 */
export function loadLabWorld(opts: { keep?: boolean } = {}): WorldTiles {
  const ls = storage();
  if (!(opts.keep ?? keepParam())) {
    if (!freshHandled && freshParam()) { freshHandled = true; ls?.removeItem(TILE_LAB_STORAGE_KEY); }
    return newEmptyLabWorld();
  }
  if (!freshHandled && freshParam()) {
    freshHandled = true;
    ls?.removeItem(TILE_LAB_STORAGE_KEY);
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('fresh');
      window.history.replaceState(null, '', url.pathname + (url.search || '') + url.hash);
    } catch {
      // no history API: the save is cleared anyway
    }
    return newEmptyLabWorld();
  }
  const raw = ls?.getItem(TILE_LAB_STORAGE_KEY);
  if (!raw) return newEmptyLabWorld();
  try {
    return labWorldFromBlueprint(raw).world;
  } catch (err) {
    console.warn('[tile-lab] Could not read the saved lab; starting empty.', err);
    return newEmptyLabWorld();
  }
}

let pending: WorldTiles | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;

/** Writes the lab now (and cancels a pending debounced write). */
export function flushLabSave(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  const w = pending;
  pending = null;
  if (!w) return;
  try {
    storage()?.setItem(TILE_LAB_STORAGE_KEY, JSON.stringify(labBlueprintOf(w)));
  } catch (err) {
    console.warn('[tile-lab] Could not save the lab.', err);
  }
}

/** Queues a write of the lab (coalesces bursts such as a brush stroke into one write). */
export function scheduleLabSave(world: WorldTiles, delayMs = 120): void {
  pending = world;
  if (timer) clearTimeout(timer);
  timer = setTimeout(flushLabSave, delayMs);
}

/** Forgets the saved lab (Reset lab). */
export function clearLabSave(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  pending = null;
  storage()?.removeItem(TILE_LAB_STORAGE_KEY);
}
