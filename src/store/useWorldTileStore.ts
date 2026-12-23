/**
 * World tile layer state: the WorldTiles grid, the chosen asset and rotation, Tile Build mode,
 * undo, and saving to localStorage. Placement itself is decided by engine/worldTiles.
 */
import { LEVEL_COUNT, avatarFloor, emptyLevelLike } from '../engine/worldTiles/levels';
import { create } from 'zustand';
import { WALL_FLAG_OPEN, type PlaceCheck, type PlayerCircle, type Rotation, type TileCoord } from '../types/worldTiles';
import { DEFAULT_TILE_ASSETS, createDefaultTileRegistry } from '../engine/worldTiles/registry';
import { WorldTiles, type WorldTilesSave } from '../engine/worldTiles/worldTiles';
import { TILE_LAB_ACTIVE } from '../engine/tileLab';
import {
  ACTIVE_WORLD_SQUARE,
  ACTIVE_WORLD_SQUARES,
  IS_SQUARE_MODE,
  SQUARE_STREAM_ACTIVE,
  combinedSquareTileBounds,
} from '../world/worldSquare';
import { buildMergedSquaresWorld, getWorldSquareData, listRegisteredSquares } from '../world/squares';
import { streamTileBounds } from '../world/squareStream';
import { DEFAULT_CURSOR_REACH_FT, type AimSource } from '../engine/worldTiles/pointerAim';
import { stepBrushSize as nextBrushSize, type BrushSize } from '../engine/worldTiles/areaTools';

/** How ground (and wall outlines) are laid: a brush stroke, or a press-drag-release rectangle. */
export type FillTool = 'brush' | 'rect';
import { hmrSingleton } from '../utils/hmrSingleton';
import { diagonalCornerJoins } from '../engine/worldTiles/wallPosts';
import { wallMaskReader } from '../engine/worldTiles/tileInstances';

/** v2 = 1 ft tiles at origin (0, 0). The old 2 ft save (…_v1) is dropped on load. */
export const WORLD_TILES_STORAGE_KEY = 'hearth_and_beam_world_tiles_v2';
const LEGACY_STORAGE_KEYS = ['hearth_and_beam_world_tiles_v1'];
const MAX_UNDO = 100;

/** Asset ids in palette order (the HUD and [ / ] cycle through these). */
export const TILE_PALETTE: readonly string[] = DEFAULT_TILE_ASSETS.map((a) => a.id);

export type TileUndoEntry =
  | { kind: 'ground'; ix: number; iz: number; prev: string | null; next: string | null }
  | { kind: 'wall'; ix: number; iz: number; prev: string | null; next: string | null }
  | { kind: 'object'; op: 'place' | 'remove'; id: string; anchor: TileCoord; rotation: Rotation }
  /** Top layer: a prop seated on a surface, or decor on a wall. */
  | { kind: 'top'; op: 'place' | 'remove'; id: string; ix: number; iz: number; rotation: Rotation }
  /** Several edits undone together (a Shift+click line). */
  | { kind: 'batch'; entries: TileUndoEntry[] };

/** Longest Shift+click line, in tiles. */
export const MAX_LINE_TILES = 40;

export interface TilePlaceResult {
  check: PlaceCheck;
  /** Tiles that changed (empty when nothing did). */
  tiles: TileCoord[];
}

interface WorldTileState {
  /** The active floor's world (levels[level]); every edit goes here. */
  world: WorldTiles;
  /** Building floors, ground first (levels.ts). Upper floors are created on first visit. */
  levels: WorldTiles[];
  /** Active floor index (0 = ground). */
  level: number;
  /** Switches the active floor (clamped to 0..LEVEL_COUNT-1); clears undo. */
  setLevel: (level: number) => void;
  /** Mirrors world.version so components re-render after edits. */
  version: number;
  /** Tile Build mode (Builder mode only): shows the ghost and routes clicks / keys to tile placement. */
  active: boolean;
  assetId: string;
  rotation: Rotation;
  history: TileUndoEntry[];
  redoStack: TileUndoEntry[];
  /** Anchor of the last successful placement (start of the next Shift+click line). */
  lastPlaced: TileCoord | null;

  setActive: (on: boolean) => void;
  toggleActive: () => void;
  selectAsset: (id: string) => void;
  cycleAsset: (dir: 1 | -1) => void;
  rotate: (dir?: 1 | -1) => void;
  canPlace: (tile: TileCoord, player?: PlayerCircle) => PlaceCheck;
  place: (tile: TileCoord, player?: PlayerCircle) => TilePlaceResult;
  /**
   * Ground and walls: fills a straight line (along the longer axis) from lastPlaced to `tile`, skipping
   * blocked tiles, as ONE undo step. Objects (or no lastPlaced) fall back to a single place().
   */
  placeLine: (tile: TileCoord, player?: PlayerCircle) => TilePlaceResult;
  /** Removes the top layer first, then the object, else the wall, else the ground. Returns the removed asset id. */
  remove: (tile: TileCoord) => string | null;
  /** Opens / closes the whole door run through `tile` (saved, not an undo step). Returns the new state, or null. */
  toggleDoor: (tile: TileCoord) => boolean | null;
  undo: () => boolean;
  redo: () => boolean;
  /** Replaces the world (tests and future save slots). */
  loadSave: (save: WorldTilesSave | null) => void;
  /** Swaps in a ready-made world (the Tile Lab's bounded one) and clears undo. */
  setWorld: (world: WorldTiles) => void;
  /** Clears the active square/stream localStorage key and reloads cleanly from the authored baseline. */
  resetToBaseline: () => void;
  /** Avatar-mode targeting: 'ahead' (mouse-look, tile in front) or 'cursor' (free mouse, within reach). */
  aimSource: AimSource;
  setAimSource: (s: AimSource) => void;
  /** Cursor-aim reach in avatar mode, feet. */
  reachFt: number;
  setReachFt: (ft: number) => void;
  /** Tile Build also works in architect mode (cursor aim, no reach limit). The Tile Lab turns it on. */
  architectTiles: boolean;
  setArchitectTiles: (on: boolean) => void;
  /** Ground brush width in tiles (1, 2, 3 or 5). */
  brushSize: BrushSize;
  setBrushSize: (n: BrushSize) => void;
  stepBrushSize: (delta: 1 | -1) => void;
  fillTool: FillTool;
  setFillTool: (t: FillTool) => void;
  /** Demolish mode: clicks, strokes and rectangles remove instead of placing. */
  demolish: boolean;
  setDemolish: (on: boolean) => void;
  /** Places the selected asset on many tiles as ONE undo step (blocked tiles are skipped). */
  placeArea: (tiles: readonly TileCoord[], player?: PlayerCircle) => TilePlaceResult;
  /** Removes the top layer of many tiles as ONE undo step; returns the removed asset ids (one per removal). */
  removeArea: (tiles: readonly TileCoord[]) => { removed: string[]; tiles: TileCoord[] };
  /** Groups every edit until endStroke() into one undo step (a held-down brush stroke). */
  beginStroke: () => void;
  endStroke: () => void;
  /** Asset ids [ and ] cycle through (the Tile Lab narrows it per step). */
  palette: readonly string[];
  /** Narrows the palette; keeps the selected asset if it is in it, else picks the first. */
  setPalette: (ids: readonly string[]) => void;
}

/** The Tile Lab works on an in-memory world: it never reads or writes the player's tile save. */
const hasStorage = () => typeof localStorage !== 'undefined' && !TILE_LAB_ACTIVE;
const TILE_EDIT_SESSION_KEY = 'hb_tile_edit_active_v1';

/** True when `?fresh=1` or `?fresh=true` is present in the URL query string. */
export function isFreshStartParam(search: string): boolean {
  const raw = new URLSearchParams(search).get('fresh');
  return raw === '1' || raw?.toLowerCase() === 'true';
}

export function activeTileStorageKey(): string {
  if (!TILE_LAB_ACTIVE && SQUARE_STREAM_ACTIVE) {
    return 'hearth_and_beam_world_tiles_stream_v2';
  }
  if (!TILE_LAB_ACTIVE && ACTIVE_WORLD_SQUARE) {
    return `hearth_and_beam_world_tiles_sq_${ACTIVE_WORLD_SQUARE.sx}_${ACTIVE_WORLD_SQUARE.sz}_v2`;
  }
  return WORLD_TILES_STORAGE_KEY;
}

/** Tile bounds: the whole streamable area in ?square=stream, the square in ?square=sx,sz, else the default. */
function tileWorldBounds() {
  if (TILE_LAB_ACTIVE || !IS_SQUARE_MODE) return undefined;
  return SQUARE_STREAM_ACTIVE ? streamTileBounds() : combinedSquareTileBounds(ACTIVE_WORLD_SQUARES);
}

function buildBaselineWorld(): WorldTiles {
  const registry = createDefaultTileRegistry();
  const bounds = tileWorldBounds();
  if (!TILE_LAB_ACTIVE && SQUARE_STREAM_ACTIVE) {
    return buildMergedSquaresWorld(listRegisteredSquares(), streamTileBounds());
  }
  if (!TILE_LAB_ACTIVE && ACTIVE_WORLD_SQUARE) {
    const sqData = getWorldSquareData(ACTIVE_WORLD_SQUARE);
    if (sqData?.tiles) {
      return WorldTiles.deserialize(sqData.tiles, registry, { bounds }).world;
    }
  }
  return new WorldTiles(registry, { bounds });
}

function loadWorld(): WorldTiles {
  const registry = createDefaultTileRegistry();
  const bounds = tileWorldBounds();
  const freshStart = typeof window !== 'undefined' && isFreshStartParam(window.location.search);
  if (hasStorage()) {
    try {
      for (const k of LEGACY_STORAGE_KEYS) localStorage.removeItem(k);
      if (freshStart) {
        localStorage.removeItem(activeTileStorageKey());
        // Strip `fresh` from the URL while keeping ?tile-lab / ?square=... intact so subsequent reloads keep new edits
        const url = new URL(window.location.href);
        url.searchParams.delete('fresh');
        window.history.replaceState(null, '', url.pathname + (url.search || '') + url.hash);
      } else {
        const raw = localStorage.getItem(activeTileStorageKey());
        if (raw) return WorldTiles.deserialize(JSON.parse(raw) as WorldTilesSave, registry, { bounds }).world;
      }
    } catch (err) {
      console.warn('[worldTiles] Could not read the saved tile world; starting from baseline.', err);
    }
  }
  return buildBaselineWorld();
}

function loadInitialTileEditActive(): boolean {
  if (!IS_SQUARE_MODE || TILE_LAB_ACTIVE || typeof sessionStorage === 'undefined') return false;
  try {
    return sessionStorage.getItem(TILE_EDIT_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

function saveTileEditActive(on: boolean): void {
  if (!IS_SQUARE_MODE || TILE_LAB_ACTIVE || typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.setItem(TILE_EDIT_SESSION_KEY, on ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleSave(world: WorldTiles) {
  if (!hasStorage()) return;
  // Only the ground floor is the player's tile save; upper floors (levels.ts) live in memory for now.
  const ground = useWorldTileStore.getState().levels[0];
  if (ground && world !== ground) return;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      localStorage.setItem(activeTileStorageKey(), JSON.stringify(world.serialize()));
    } catch (err) {
      console.warn('[worldTiles] Could not save the tile world.', err);
    }
  }, 250);
}

const idOf = (world: WorldTiles, num: number): string | null => world.registry.byNumber(num)?.id ?? null;

/**
 * Wall decor faces the side of the wall the builder stands on (else follows R, snapped across the wall):
 * an east–west wall shows it north or south, a north–south wall east or west.
 */
function wallDecorRotation(world: WorldTiles, tile: TileCoord, rotation: Rotation, player?: PlayerCircle): Rotation {
  const alongX = world.wallRunAt(tile).alongX;
  const [cx, cz] = world.tileCenter(tile.ix, tile.iz);
  if (alongX) return (player ? (player.z >= cz ? 0 : 2) : rotation % 2 === 0 ? rotation : 0) as Rotation;
  return (player ? (player.x >= cx ? 1 : 3) : rotation % 2 === 1 ? rotation : 1) as Rotation;
}

/**
 * The tiles a wall opening (a 3 ft door) covers when aimed at `tile`: along the house wall it is set into
 * (east–west neighbours → along X, north–south → along Z), else along R (0/2 → X, 1/3 → Z), centred.
 */
export function openingTilesFor(world: WorldTiles, id: string, tile: TileCoord, rotation: Rotation): TileCoord[] {
  const asset = world.registry.get(id);
  const n = asset?.openingTiles ?? 1;
  if (!asset || n <= 1) return [tile];
  const num = asset.num;
  const joins = (ix: number, iz: number) => world.wallsConnect(world.getTile(ix, iz)?.wallId ?? 0, num);
  const ew = joins(tile.ix - 1, tile.iz) || joins(tile.ix + 1, tile.iz);
  const ns = joins(tile.ix, tile.iz - 1) || joins(tile.ix, tile.iz + 1);
  const alongX = ew || (!ns && rotation % 2 === 0);
  const k0 = -Math.floor((n - 1) / 2);
  return Array.from({ length: n }, (_, k) => (alongX ? { ix: tile.ix + k0 + k, iz: tile.iz } : { ix: tile.ix, iz: tile.iz + k0 + k }));
}

/** Whether a whole opening fits: each tile empty or holding a wall of the same group, nothing standing there. */
function checkOpening(world: WorldTiles, id: string, tiles: TileCoord[], player?: PlayerCircle): PlaceCheck {
  const num = world.registry.numOf(id);
  for (const t of tiles) {
    const check = world.canPlaceWall(id, t, { player });
    if (!check.ok) return check;
    const w = world.getTile(t.ix, t.iz)?.wallId ?? 0;
    if (w && !world.wallsConnect(w, num)) return { ok: false, reason: 'door_blocked', at: t };
  }
  return { ok: true };
}

/**
 * Removes the top layer first: the tabletop prop (or wall decor) on the tile, else a tabletop prop elsewhere
 * on the same furniture, then the object, then a rug under it, else the wall, else the ground. Returns what went and its undo entry.
 */
function removeOne(world: WorldTiles, tile: TileCoord): { id: string; entry: TileUndoEntry } | null {
  const topTile = world.getTile(tile.ix, tile.iz)?.topId ? tile : world.topsOnObjectAt(tile)[0];
  if (topTile) {
    const top = world.removeTop(topTile);
    if (top) return { id: top.id, entry: { kind: 'top', op: 'remove', id: top.id, ix: topTile.ix, iz: topTile.iz, rotation: top.rotation } };
  }
  const obj = world.removeObject(tile);
  if (obj) return { id: obj.id, entry: { kind: 'object', op: 'remove', id: obj.id, anchor: obj.anchor, rotation: obj.rotation } };
  const rug = world.removeCover(tile);
  if (rug) return { id: rug.id, entry: { kind: 'object', op: 'remove', id: rug.id, anchor: rug.anchor, rotation: rug.rotation } };
  const wall = world.removeWall(tile);
  if (wall) return { id: wall, entry: { kind: 'wall', ix: tile.ix, iz: tile.iz, prev: wall, next: null } };
  const t = world.getTile(tile.ix, tile.iz);
  const ground = t ? idOf(world, t.groundId) : null;
  if (!ground) return null;
  world.setGround(tile.ix, tile.iz, null);
  return { id: ground, entry: { kind: 'ground', ix: tile.ix, iz: tile.iz, prev: ground, next: null } };
}

export const useWorldTileStore = hmrSingleton('useWorldTileStore', () =>
  create<WorldTileState>((set, get) => {
    // While a stroke is open, edits collect here and land as one batch undo entry at endStroke().
    let stroke: TileUndoEntry[] | null = null;

    const commit = (entry: TileUndoEntry | null) => {
      const { world, history } = get();
      if (stroke) {
        if (entry) stroke.push(entry);
        set({ version: world.version });
        scheduleSave(world);
        return;
      }
      set({
        version: world.version,
        history: entry ? [...history.slice(-(MAX_UNDO - 1)), entry] : history,
        redoStack: entry ? [] : get().redoStack,
      });
      scheduleSave(world);
    };

    /** Applies one placement to the world; returns what changed and its undo entry (not yet committed). */
    const placeOne = (tile: TileCoord, player?: PlayerCircle): TilePlaceResult & { entry: TileUndoEntry | null } => {
      const { world, assetId, rotation } = get();
      const asset = world.registry.get(assetId);
      if (!asset) return { check: { ok: false, reason: 'unknown_asset' }, tiles: [], entry: null };
      const before = world.getTile(tile.ix, tile.iz);
      if (asset.layer === 'ground') {
        const prev = before ? idOf(world, before.groundId) : null;
        const check = world.setGround(tile.ix, tile.iz, assetId);
        if (!check.ok || prev === assetId) return { check, tiles: [], entry: null };
        return { check, tiles: [tile], entry: { kind: 'ground', ix: tile.ix, iz: tile.iz, prev, next: assetId } };
      }
      if (asset.layer === 'wall' && asset.openingTiles > 1) {
        // A door: the whole 3 ft opening goes in at once (one undo step), replacing house wall there.
        const tiles = openingTilesFor(world, assetId, tile, rotation);
        const check = checkOpening(world, assetId, tiles, player);
        if (!check.ok) return { check, tiles: [], entry: null };
        const entries: TileUndoEntry[] = [];
        for (const t of tiles) {
          const prev = idOf(world, world.getTile(t.ix, t.iz)?.wallId ?? 0);
          if (prev === assetId) continue;
          world.setWall(assetId, t);
          entries.push({ kind: 'wall', ix: t.ix, iz: t.iz, prev, next: assetId });
        }
        if (!entries.length) return { check, tiles: [], entry: null };
        return { check, tiles, entry: entries.length === 1 ? entries[0] : { kind: 'batch', entries } };
      }
      if (asset.layer === 'wall') {
        const prev = before ? idOf(world, before.wallId) : null;
        const check = world.setWall(assetId, tile, { player });
        if (!check.ok || prev === assetId) return { check, tiles: [], entry: null };
        const entry: TileUndoEntry = { kind: 'wall', ix: tile.ix, iz: tile.iz, prev, next: assetId };
        // Two runs that now meet only diagonally get their shared corner tile, so the L has ONE corner
        // post instead of two end posts side by side. Same undo step as the tile that caused it.
        const joins = diagonalCornerJoins(wallMaskReader(world, world.registry.numOf(assetId)!), [
          tile,
          { ix: tile.ix, iz: tile.iz - 1 },
          { ix: tile.ix + 1, iz: tile.iz },
          { ix: tile.ix, iz: tile.iz + 1 },
          { ix: tile.ix - 1, iz: tile.iz },
        ]);
        const extra: TileUndoEntry[] = [];
        const tiles: TileCoord[] = [tile];
        for (const c of joins) {
          if (world.getTile(c.ix, c.iz)?.wallId) continue; // never replace another wall
          if (!world.setWall(assetId, c, { player }).ok) continue;
          extra.push({ kind: 'wall', ix: c.ix, iz: c.iz, prev: null, next: assetId });
          tiles.push(c);
        }
        return { check, tiles, entry: extra.length ? { kind: 'batch', entries: [entry, ...extra] } : entry };
      }
      // Stackable props seat on a surface under them; wall decor hangs on a house wall. Else: the floor.
      const top = world.topPlacementFor(assetId, tile);
      if (top || asset.wallMount) {
        const check = world.canPlaceTop(assetId, tile);
        if (!check.ok) return { check, tiles: [], entry: null };
        const rot = top?.kind === 'wall' ? wallDecorRotation(world, tile, rotation, player) : rotation;
        world.placeTop(assetId, tile, rot);
        return { check, tiles: [tile], entry: { kind: 'top', op: 'place', id: assetId, ix: tile.ix, iz: tile.iz, rotation: rot } };
      }
      const check = world.placeObject(assetId, tile, rotation, { player });
      if (!check.ok) return { check, tiles: [], entry: null };
      return {
        check,
        tiles: world.footprintTiles(assetId, tile, rotation),
        entry: { kind: 'object', op: 'place', id: assetId, anchor: tile, rotation },
      };
    };

    const applyInverse = (world: WorldTiles, entry: TileUndoEntry): void => {
      switch (entry.kind) {
        case 'ground':
          world.setGround(entry.ix, entry.iz, entry.prev);
          break;
        case 'wall':
          if (entry.prev) world.setWall(entry.prev, { ix: entry.ix, iz: entry.iz });
          else world.removeWall({ ix: entry.ix, iz: entry.iz });
          break;
        case 'object':
          if (entry.op === 'place') {
            if (world.registry.get(entry.id)?.floorCover) world.removeCover(entry.anchor);
            else world.removeObject(entry.anchor);
          }
          else world.placeObject(entry.id, entry.anchor, entry.rotation);
          break;
        case 'top':
          if (entry.op === 'place') world.removeTop({ ix: entry.ix, iz: entry.iz });
          else world.placeTop(entry.id, { ix: entry.ix, iz: entry.iz }, entry.rotation);
          break;
        case 'batch':
          for (let i = entry.entries.length - 1; i >= 0; i--) applyInverse(world, entry.entries[i]);
          break;
      }
    };

    const applyForward = (world: WorldTiles, entry: TileUndoEntry): void => {
      switch (entry.kind) {
        case 'ground':
          world.setGround(entry.ix, entry.iz, entry.next);
          break;
        case 'wall':
          if (entry.next) world.setWall(entry.next, { ix: entry.ix, iz: entry.iz });
          else world.removeWall({ ix: entry.ix, iz: entry.iz });
          break;
        case 'object':
          if (entry.op === 'place') world.placeObject(entry.id, entry.anchor, entry.rotation);
          else if (world.registry.get(entry.id)?.floorCover) world.removeCover(entry.anchor);
          else world.removeObject(entry.anchor);
          break;
        case 'top':
          if (entry.op === 'place') world.placeTop(entry.id, { ix: entry.ix, iz: entry.iz }, entry.rotation);
          else world.removeTop({ ix: entry.ix, iz: entry.iz });
          break;
        case 'batch':
          for (let i = 0; i < entry.entries.length; i++) applyForward(world, entry.entries[i]);
          break;
      }
    };

    const initialWorld = loadWorld();
    return {
      world: initialWorld,
      levels: [initialWorld],
      level: 0,
      setLevel: (next) => {
        const { levels, level } = get();
        const target = Math.max(0, Math.min(LEVEL_COUNT - 1, Math.round(next)));
        if (target === level) return;
        const grown = levels.slice();
        for (let i = grown.length; i <= target; i++) grown.push(emptyLevelLike(grown[0]));
        stroke = null;
        const world = grown[target];
        set({ levels: grown, level: target, world, version: world.version + 1, history: [], redoStack: [], lastPlaced: null });
      },
      version: 0,
      active: loadInitialTileEditActive(),
      assetId: 'fence_wood',
      rotation: 0,
      history: [],
      redoStack: [],
      lastPlaced: null,

      setActive: (on) => {
        saveTileEditActive(on);
        set({ active: on });
      },
      toggleActive: () => {
        const next = !get().active;
        saveTileEditActive(next);
        set({ active: next });
      },
      resetToBaseline: () => {
        if (saveTimer) {
          clearTimeout(saveTimer);
          saveTimer = null;
        }
        if (hasStorage()) {
          try {
            localStorage.removeItem(activeTileStorageKey());
          } catch {
            // ignore storage errors
          }
        }
        const fresh = buildBaselineWorld();
        stroke = null;
        set({ world: fresh, levels: [fresh], level: 0, version: fresh.version + 1, history: [], lastPlaced: null });
      },
      selectAsset: (id) => {
        if (get().world.registry.get(id)) set({ assetId: id });
      },
      cycleAsset: (dir) => {
        const { palette } = get();
        if (!palette.length) return;
        const i = palette.indexOf(get().assetId);
        const n = palette.length;
        set({ assetId: palette[i < 0 ? 0 : (i + dir + n) % n] });
      },
      aimSource: 'cursor',
      setAimSource: (aimSource) => set({ aimSource }),
      reachFt: DEFAULT_CURSOR_REACH_FT,
      setReachFt: (ft) => set({ reachFt: Math.max(1, ft) }),
      architectTiles: false,
      setArchitectTiles: (architectTiles) => set({ architectTiles }),
      palette: TILE_PALETTE,
      setPalette: (ids) => {
        const palette = ids.filter((id) => get().world.registry.get(id));
        if (!palette.length) return;
        set({ palette, assetId: palette.includes(get().assetId) ? get().assetId : palette[0] });
      },
      rotate: (dir = 1) => set({ rotation: (((get().rotation + dir) % 4) + 4) % 4 as Rotation }),

      canPlace: (tile, player) => {
        const { world, assetId, rotation } = get();
        const asset = world.registry.get(assetId);
        if (!asset) return { ok: false, reason: 'unknown_asset' };
        if (asset.layer === 'ground') {
          return world.inBounds(tile.ix, tile.iz) ? { ok: true } : { ok: false, reason: 'out_of_bounds', at: tile };
        }
        if (asset.layer === 'wall' && asset.openingTiles > 1) return checkOpening(world, assetId, openingTilesFor(world, assetId, tile, rotation), player);
        if (asset.layer === 'wall') return world.canPlaceWall(assetId, tile, { player });
        if (asset.wallMount || world.topPlacementFor(assetId, tile)) return world.canPlaceTop(assetId, tile);
        return world.canPlaceObject(assetId, tile, rotation, { player });
      },

      place: (tile, player) => {
        // The same verdict the ghost shows: anything canPlace refuses (player_overlap included) never lands.
        const pre = get().canPlace(tile, player);
        if (!pre.ok) return { check: pre, tiles: [] };
        const { check, tiles, entry } = placeOne(tile, player);
        if (check.ok) set({ lastPlaced: tile });
        if (entry) commit(entry);
        return { check, tiles };
      },

      placeLine: (tile, player) => {
        const { world, assetId, lastPlaced } = get();
        const layer = world.registry.get(assetId)?.layer;
        if (!lastPlaced || layer === 'object' || layer === undefined) return get().place(tile, player);
        const dx = tile.ix - lastPlaced.ix;
        const dz = tile.iz - lastPlaced.iz;
        const alongX = Math.abs(dx) >= Math.abs(dz);
        const n = Math.min(MAX_LINE_TILES - 1, Math.abs(alongX ? dx : dz)); // the start tile counts too
        const step = Math.sign(alongX ? dx : dz);
        const entries: TileUndoEntry[] = [];
        const changed: TileCoord[] = [];
        let firstBlock: PlaceCheck | null = null;
        for (let k = 0; k <= n; k++) {
          const t = alongX ? { ix: lastPlaced.ix + step * k, iz: lastPlaced.iz } : { ix: lastPlaced.ix, iz: lastPlaced.iz + step * k };
          const res = placeOne(t, player);
          if (res.entry) entries.push(res.entry);
          changed.push(...res.tiles);
          if (!res.check.ok && !firstBlock && k > 0) firstBlock = res.check;
        }
        const end = alongX ? { ix: lastPlaced.ix + step * n, iz: lastPlaced.iz } : { ix: lastPlaced.ix, iz: lastPlaced.iz + step * n };
        if (entries.length) {
          commit(entries.length === 1 ? entries[0] : { kind: 'batch', entries });
          set({ lastPlaced: end });
        }
        return { check: entries.length || !firstBlock ? { ok: true } : firstBlock, tiles: changed };
      },

      toggleDoor: (tile) => {
        const world = get().world;
        const asset = world.registry.byNumber(world.getTile(tile.ix, tile.iz)?.wallId ?? 0);
        if (!asset || asset.openingTiles <= 1) return null;
        const open = !world.isOpenAt(tile.ix, tile.iz);
        for (const t of world.wallRunAt(tile).tiles) world.setWallFlags(t, open ? WALL_FLAG_OPEN : 0);
        commit(null);
        return open;
      },

      remove: (tile) => {
        const res = removeOne(get().world, tile);
        if (res) commit(res.entry);
        return res?.id ?? null;
      },

      brushSize: 1,
      setBrushSize: (brushSize) => set({ brushSize }),
      stepBrushSize: (delta) => set((s) => ({ brushSize: nextBrushSize(s.brushSize, delta) })),
      fillTool: 'brush',
      setFillTool: (fillTool) => set({ fillTool }),
      demolish: false,
      setDemolish: (demolish) => set({ demolish }),

      placeArea: (tiles, player) => {
        const entries: TileUndoEntry[] = [];
        const changed: TileCoord[] = [];
        let firstBlock: PlaceCheck | null = null;
        let last: TileCoord | null = null;
        for (const t of tiles) {
          const res = placeOne(t, player);
          if (res.entry) entries.push(res.entry);
          changed.push(...res.tiles);
          if (res.check.ok) last = t;
          else if (!firstBlock) firstBlock = res.check;
        }
        if (entries.length) commit(entries.length === 1 ? entries[0] : { kind: 'batch', entries });
        if (last) set({ lastPlaced: last });
        return { check: last || !firstBlock ? { ok: true } : firstBlock, tiles: changed };
      },

      removeArea: (tiles) => {
        const world = get().world;
        const entries: TileUndoEntry[] = [];
        const removed: string[] = [];
        const changed: TileCoord[] = [];
        for (const t of tiles) {
          const res = removeOne(world, t);
          if (!res) continue;
          entries.push(res.entry);
          removed.push(res.id);
          changed.push(t);
        }
        if (entries.length) commit(entries.length === 1 ? entries[0] : { kind: 'batch', entries });
        return { removed, tiles: changed };
      },

      beginStroke: () => {
        if (!stroke) stroke = [];
      },
      endStroke: () => {
        const entries = stroke;
        stroke = null;
        if (entries?.length) {
          const flat = entries.flatMap((e) => (e.kind === 'batch' ? e.entries : [e]));
          commit(flat.length === 1 ? flat[0] : { kind: 'batch', entries: flat });
        }
      },

      undo: () => {
        const { world, history, redoStack } = get();
        const entry = history[history.length - 1];
        if (!entry) return false;
        applyInverse(world, entry);
        set({
          history: history.slice(0, -1),
          redoStack: [...redoStack.slice(-(MAX_UNDO - 1)), entry],
          version: world.version,
        });
        scheduleSave(world);
        return true;
      },

      redo: () => {
        const { world, history, redoStack } = get();
        const entry = redoStack[redoStack.length - 1];
        if (!entry) return false;
        applyForward(world, entry);
        set({
          history: [...history.slice(-(MAX_UNDO - 1)), entry],
          redoStack: redoStack.slice(0, -1),
          version: world.version,
        });
        scheduleSave(world);
        return true;
      },

      loadSave: (save) => {
        const registry = createDefaultTileRegistry();
        const world = save ? WorldTiles.deserialize(save, registry).world : new WorldTiles(registry);
        set({ world, levels: [world], level: 0, version: world.version, history: [], redoStack: [], lastPlaced: null });
        scheduleSave(world);
      },

      setWorld: (world) => set({ world, levels: [world], level: 0, version: world.version, history: [], redoStack: [], lastPlaced: null }),
    };
  })
);

/** The tile world of the floor the avatar stands on (her collisions, seats, doors and footsteps). */
export function avatarTileWorld(): WorldTiles {
  const s = useWorldTileStore.getState();
  return s.levels[Math.min(avatarFloor.level, s.levels.length - 1)] ?? s.world;
}
