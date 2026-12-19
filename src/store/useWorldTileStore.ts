/**
 * World tile layer state: the WorldTiles grid, the chosen asset and rotation, Tile Build mode,
 * undo, and saving to localStorage. Placement itself is decided by engine/worldTiles.
 */
import { create } from 'zustand';
import type { PlaceCheck, PlayerCircle, Rotation, TileCoord } from '../types/worldTiles';
import { DEFAULT_TILE_ASSETS, createDefaultTileRegistry } from '../engine/worldTiles/registry';
import { WorldTiles, type WorldTilesSave } from '../engine/worldTiles/worldTiles';
import { hmrSingleton } from '../utils/hmrSingleton';

export const WORLD_TILES_STORAGE_KEY = 'hearth_and_beam_world_tiles_v1';
const MAX_UNDO = 100;

/** Asset ids in palette order (the HUD and [ / ] cycle through these). */
export const TILE_PALETTE: readonly string[] = DEFAULT_TILE_ASSETS.map((a) => a.id);

export type TileUndoEntry =
  | { kind: 'ground'; ix: number; iz: number; prev: string | null; next: string | null }
  | { kind: 'wall'; ix: number; iz: number; prev: string | null; next: string | null }
  | { kind: 'object'; op: 'place' | 'remove'; id: string; anchor: TileCoord; rotation: Rotation };

export interface TilePlaceResult {
  check: PlaceCheck;
  /** Tiles that changed (empty when nothing did). */
  tiles: TileCoord[];
}

interface WorldTileState {
  world: WorldTiles;
  /** Mirrors world.version so components re-render after edits. */
  version: number;
  /** Tile Build mode (Builder mode only): shows the ghost and routes clicks / keys to tile placement. */
  active: boolean;
  assetId: string;
  rotation: Rotation;
  history: TileUndoEntry[];

  setActive: (on: boolean) => void;
  toggleActive: () => void;
  selectAsset: (id: string) => void;
  cycleAsset: (dir: 1 | -1) => void;
  rotate: (dir?: 1 | -1) => void;
  canPlace: (tile: TileCoord, player?: PlayerCircle) => PlaceCheck;
  place: (tile: TileCoord, player?: PlayerCircle) => TilePlaceResult;
  /** Removes the object, else the wall, else the ground on a tile. Returns the removed asset id. */
  remove: (tile: TileCoord) => string | null;
  undo: () => boolean;
  /** Replaces the world (tests and future save slots). */
  loadSave: (save: WorldTilesSave | null) => void;
}

const hasStorage = () => typeof localStorage !== 'undefined';

function loadWorld(): WorldTiles {
  const registry = createDefaultTileRegistry();
  if (hasStorage()) {
    try {
      const raw = localStorage.getItem(WORLD_TILES_STORAGE_KEY);
      if (raw) return WorldTiles.deserialize(JSON.parse(raw) as WorldTilesSave, registry).world;
    } catch (err) {
      console.warn('[worldTiles] Could not read the saved tile world; starting empty.', err);
    }
  }
  return new WorldTiles(registry);
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleSave(world: WorldTiles) {
  if (!hasStorage()) return;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      localStorage.setItem(WORLD_TILES_STORAGE_KEY, JSON.stringify(world.serialize()));
    } catch (err) {
      console.warn('[worldTiles] Could not save the tile world.', err);
    }
  }, 250);
}

const idOf = (world: WorldTiles, num: number): string | null => world.registry.byNumber(num)?.id ?? null;

export const useWorldTileStore = hmrSingleton('useWorldTileStore', () =>
  create<WorldTileState>((set, get) => {
    const commit = (entry: TileUndoEntry | null) => {
      const { world, history } = get();
      set({
        version: world.version,
        history: entry ? [...history.slice(-(MAX_UNDO - 1)), entry] : history,
      });
      scheduleSave(world);
    };

    return {
      world: loadWorld(),
      version: 0,
      active: false,
      assetId: 'fence_wood',
      rotation: 0,
      history: [],

      setActive: (on) => set({ active: on }),
      toggleActive: () => set({ active: !get().active }),
      selectAsset: (id) => {
        if (get().world.registry.get(id)) set({ assetId: id });
      },
      cycleAsset: (dir) => {
        const i = TILE_PALETTE.indexOf(get().assetId);
        const n = TILE_PALETTE.length;
        set({ assetId: TILE_PALETTE[(i + dir + n) % n] });
      },
      rotate: (dir = 1) => set({ rotation: (((get().rotation + dir) % 4) + 4) % 4 as Rotation }),

      canPlace: (tile, player) => {
        const { world, assetId, rotation } = get();
        const asset = world.registry.get(assetId);
        if (!asset) return { ok: false, reason: 'unknown_asset' };
        if (asset.layer === 'ground') {
          return world.inBounds(tile.ix, tile.iz) ? { ok: true } : { ok: false, reason: 'out_of_bounds', at: tile };
        }
        if (asset.layer === 'wall') return world.canPlaceWall(assetId, tile, { player });
        return world.canPlaceObject(assetId, tile, rotation, { player });
      },

      place: (tile, player) => {
        const { world, assetId, rotation } = get();
        const asset = world.registry.get(assetId);
        if (!asset) return { check: { ok: false, reason: 'unknown_asset' }, tiles: [] };
        const before = world.getTile(tile.ix, tile.iz);

        if (asset.layer === 'ground') {
          const prev = before ? idOf(world, before.groundId) : null;
          const check = world.setGround(tile.ix, tile.iz, assetId);
          if (!check.ok || prev === assetId) return { check, tiles: [] };
          commit({ kind: 'ground', ix: tile.ix, iz: tile.iz, prev, next: assetId });
          return { check, tiles: [tile] };
        }
        if (asset.layer === 'wall') {
          const prev = before ? idOf(world, before.wallId) : null;
          const check = world.setWall(assetId, tile, { player });
          if (!check.ok || prev === assetId) return { check, tiles: [] };
          commit({ kind: 'wall', ix: tile.ix, iz: tile.iz, prev, next: assetId });
          return { check, tiles: [tile] };
        }
        const check = world.placeObject(assetId, tile, rotation, { player });
        if (!check.ok) return { check, tiles: [] };
        commit({ kind: 'object', op: 'place', id: assetId, anchor: tile, rotation });
        return { check, tiles: world.footprintTiles(assetId, tile, rotation) };
      },

      remove: (tile) => {
        const { world } = get();
        const obj = world.removeObject(tile);
        if (obj) {
          commit({ kind: 'object', op: 'remove', id: obj.id, anchor: obj.anchor, rotation: obj.rotation });
          return obj.id;
        }
        const wall = world.removeWall(tile);
        if (wall) {
          commit({ kind: 'wall', ix: tile.ix, iz: tile.iz, prev: wall, next: null });
          return wall;
        }
        const t = world.getTile(tile.ix, tile.iz);
        const ground = t ? idOf(world, t.groundId) : null;
        if (ground) {
          world.setGround(tile.ix, tile.iz, null);
          commit({ kind: 'ground', ix: tile.ix, iz: tile.iz, prev: ground, next: null });
          return ground;
        }
        return null;
      },

      undo: () => {
        const { world, history } = get();
        const entry = history[history.length - 1];
        if (!entry) return false;
        switch (entry.kind) {
          case 'ground':
            world.setGround(entry.ix, entry.iz, entry.prev);
            break;
          case 'wall':
            if (entry.prev) world.setWall(entry.prev, { ix: entry.ix, iz: entry.iz });
            else world.removeWall({ ix: entry.ix, iz: entry.iz });
            break;
          case 'object':
            if (entry.op === 'place') world.removeObject(entry.anchor);
            else world.placeObject(entry.id, entry.anchor, entry.rotation);
            break;
        }
        set({ history: history.slice(0, -1), version: world.version });
        scheduleSave(world);
        return true;
      },

      loadSave: (save) => {
        const registry = createDefaultTileRegistry();
        const world = save ? WorldTiles.deserialize(save, registry).world : new WorldTiles(registry);
        set({ world, version: world.version, history: [] });
        scheduleSave(world);
      },
    };
  })
);
