/**
 * Live Tile Build aim (written every frame by the ghost preview) and the place / remove actions that
 * clicks and keys call. Kept outside React state so aiming never re-renders anything.
 */
import type { PlaceBlockReason, TileCoord } from '../types/worldTiles';
import type { AimSource } from '../engine/worldTiles/pointerAim';
import { cameraHandoff } from '../engine/cameraHandoff';
import { gameEvents, type StrokeSound } from '../engine/gameEvents';
import { PlacementStreak } from '../engine/juice/placementStreak';
import { PLAYER_RADIUS_FT } from '../engine/worldTiles/worldTiles';
import { AHEAD_AIM_LEFT_FT, PLACE_REACH_FT, targetTileAhead } from '../engine/worldTiles/placement';
import { brushTiles, rectBounds, rectCorners, rectOutline, rectTiles } from '../engine/worldTiles/areaTools';
import { useWorldTileStore, type TilePlaceResult } from './useWorldTileStore';
import { useGameStore } from './useGameStore';
import { interactivePointerGuard } from './useInteractiveAssetsStore';

/** How the current aim was picked: avatar 'ahead' / 'cursor', or the architect camera's cursor. */
export type AimKind = AimSource | 'architect';

export interface TileAimState {
  /** Targeted tile, or null when nothing is aimed at (Tile Build off, or the cursor is off the canvas). */
  tile: TileCoord | null;
  kind: AimKind | null;
  /** Ground point under the cursor (cursor and architect aim only). */
  point: { x: number; z: number } | null;
  /** Avatar centre → target tile centre in feet (avatar cursor aim only). */
  distance: number | null;
  /** Set when the aim itself rules placement out (the tile is beyond the avatar's reach). */
  blocked: PlaceBlockReason | null;
}

export const tileAim: TileAimState = { tile: null, kind: null, point: null, distance: null, blocked: null };

export const BLOCK_REASON_TEXT: Record<PlaceBlockReason, string> = {
  player_overlap: 'Too close to you — step back a little',
  occupied: 'Something is already there',
  out_of_bounds: "That's past the edge of the world",
  unknown_asset: 'Unknown item',
  wrong_layer: "That item can't go there",
  out_of_reach: 'Too far away — walk closer',
  top_occupied: 'Something is already sitting there',
  needs_wall: 'Hang it on a house wall',
  door_blocked: "The doorway doesn't fit there",
};

/**
 * The aimed tile right now. Ahead aim falls back to computing it if the ghost hasn't run yet; cursor aim
 * returns null when the cursor is not over the ground.
 */
export function currentAimTile(): TileCoord | null {
  if (tileAim.tile) return tileAim.tile;
  if (tileAim.kind === 'cursor' || tileAim.kind === 'architect') return null;
  if (useWorldTileStore.getState().aimSource === 'cursor') return null;
  const p = cameraHandoff.playerPos;
  return targetTileAhead(
    useWorldTileStore.getState().world,
    p.x,
    p.z,
    cameraHandoff.avatarYaw,
    PLACE_REACH_FT,
    AHEAD_AIM_LEFT_FT
  );
}

/** Refuses (with a toast) when the aim itself is blocked, e.g. out of reach. */
function aimBlocked(): boolean {
  if (!tileAim.blocked) return false;
  useGameStore.getState().showToast(BLOCK_REASON_TEXT[tileAim.blocked], 1600);
  return true;
}

export function currentPlayerCircle() {
  const p = cameraHandoff.playerPos;
  return { x: p.x, z: p.z, radius: PLAYER_RADIUS_FT };
}

/** Consecutive placements within 1.5 s extend the streak (pitch-escalating SFX listen for it). */
export const placementStreak = new PlacementStreak();

function afterPlace(res: TilePlaceResult): boolean {
  if (!res.check.ok) {
    useGameStore.getState().showToast(BLOCK_REASON_TEXT[res.check.reason], 1600);
    return false;
  }
  if (!res.tiles.length) return true; // same thing was already there
  const st = useWorldTileStore.getState();
  const layer = st.world.registry.get(st.assetId)?.layer ?? 'object';
  const streak = placementStreak.register(performance.now());
  const [x, z] = st.world.tileCenter(res.tiles[0].ix, res.tiles[0].iz);
  // tiles = pieces placed: an object counts once however many tiles its footprint covers.
  const pieces = layer === 'object' ? 1 : res.tiles.length;
  gameEvents.emit('tilePlaced', { assetId: st.assetId, layer, tiles: pieces, streak, x, z });
  buildGesture(x, z);
  return true;
}

/** Tells the avatar it just built at (x, z): a tool swing, and a turn toward it for cursor aim. */
function buildGesture(x: number, z: number) {
  cameraHandoff.buildGesture = { x, z, seq: cameraHandoff.buildGesture.seq + 1, face: tileAim.kind === 'cursor' };
}

/** One tileRemoved event per asset id (with its count) after removing one or many tiles. */
function emitRemoved(ids: readonly string[], at: TileCoord) {
  if (!ids.length) return;
  const counts = new Map<string, number>();
  for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
  const [x, z] = useWorldTileStore.getState().world.tileCenter(at.ix, at.iz);
  for (const [assetId, tiles] of counts) gameEvents.emit('tileRemoved', { assetId, x, z, tiles });
  buildGesture(x, z);
}

export function placeAtAim(): boolean {
  const tile = currentAimTile();
  if (!tile || aimBlocked()) return false;
  return afterPlace(useWorldTileStore.getState().place(tile, currentPlayerCircle()));
}

/** Shift+click: fill a straight line from the last placement to the aimed tile. */
export function placeLineAtAim(): boolean {
  const tile = currentAimTile();
  if (!tile || aimBlocked()) return false;
  return afterPlace(useWorldTileStore.getState().placeLine(tile, currentPlayerCircle()));
}

export function removeAtAim(): boolean {
  const tile = currentAimTile();
  if (!tile || aimBlocked()) return false;
  const removed = useWorldTileStore.getState().remove(tile);
  if (removed) emitRemoved([removed], tile);
  return !!removed;
}

// ── Press / drag / release: brush strokes and rectangles ───────────────────

/**
 * What a press-drag is doing right now. rect: from `start` to the live aim; brush: a held stroke that
 * paints (or erases) each new tile the aim passes over.
 */
export const tileDrag: {
  mode: 'rect' | 'brush' | null;
  start: TileCoord | null;
  last: TileCoord | null;
  /** The stroke has played its lead hit (it plays on the first dab that changes anything). */
  led: boolean;
  lastTickAt: number;
} = {
  mode: null,
  start: null,
  last: null,
  led: false,
  lastTickAt: 0,
};

/**
 * Brush ticks closer together than this are dropped: a fast 3-wide sweep gives an even, crisp rhythm
 * (about 15 a second at most) instead of one sound per dab.
 */
export const STROKE_TICK_GAP_MS = 65;

function areaToolFor(layer: string | undefined): 'brush' | 'rect' | null {
  const st = useWorldTileStore.getState();
  if (st.demolish) return st.fillTool;
  if (layer === 'ground') return st.fillTool;
  if (layer === 'wall' && st.fillTool === 'rect') return 'rect';
  return null;
}

/** Tiles a rectangle from `start` to `end` covers for the selected asset (walls: just the outline). */
export function rectArea(start: TileCoord, end: TileCoord): TileCoord[] {
  const st = useWorldTileStore.getState();
  const layer = st.world.registry.get(st.assetId)?.layer;
  return !st.demolish && layer === 'wall' ? rectOutline(start, end) : rectTiles(start, end);
}

/** Live preview of the current drag (or of the brush under the aim when idle), for the ghost and HUD. */
export function areaPreview(): { tiles: TileCoord[]; w: number; d: number; inReach: boolean; kind: 'rect' | 'brush' } | null {
  const st = useWorldTileStore.getState();
  const aim = tileAim.tile;
  if (!aim) return null;
  const layer = st.world.registry.get(st.assetId)?.layer;
  if (tileDrag.mode === 'rect' && tileDrag.start) {
    const b = rectBounds(tileDrag.start, aim);
    return { tiles: rectArea(tileDrag.start, aim), w: b.w, d: b.d, inReach: rectInReach(tileDrag.start, aim), kind: 'rect' };
  }
  if (areaToolFor(layer) === 'brush' && st.brushSize > 1) {
    return { tiles: brushTiles(aim, st.brushSize), w: st.brushSize, d: st.brushSize, inReach: !tileAim.blocked, kind: 'brush' };
  }
  return null;
}

/** Cursor aim only: every corner of the rectangle must be within the avatar's reach. */
function rectInReach(a: TileCoord, b: TileCoord): boolean {
  if (tileAim.kind !== 'cursor') return true;
  const st = useWorldTileStore.getState();
  const p = cameraHandoff.playerPos;
  return rectCorners(a, b).every((c) => {
    const [cx, cz] = st.world.tileCenter(c.ix, c.iz);
    return Math.hypot(cx - p.x, cz - p.z) <= st.reachFt + 1e-9;
  });
}

/** One dab of a held brush stroke: paints / erases the brush footprint, with the stroke's sound. */
function applyBrush(center: TileCoord) {
  const st = useWorldTileStore.getState();
  const tiles = brushTiles(center, st.brushSize);
  let assetId: string;
  let changed: number;
  if (st.demolish) {
    const res = st.removeArea(tiles);
    if (!res.removed.length) return;
    changed = res.removed.length;
    assetId = res.removed[0];
  } else {
    const res = st.placeArea(tiles, currentPlayerCircle());
    if (!res.tiles.length) return;
    changed = res.tiles.length;
    assetId = st.assetId;
  }
  const t = performance.now();
  let stroke: StrokeSound;
  if (!tileDrag.led) stroke = 'lead';
  else if (t - tileDrag.lastTickAt >= STROKE_TICK_GAP_MS) stroke = 'tick';
  else return;
  tileDrag.led = true;
  tileDrag.lastTickAt = t;
  const [x, z] = st.world.tileCenter(center.ix, center.iz);
  if (st.demolish) gameEvents.emit('tileRemoved', { assetId, x, z, tiles: changed, stroke });
  else {
    const layer = st.world.registry.get(assetId)?.layer ?? 'ground';
    gameEvents.emit('tilePlaced', { assetId, layer, tiles: changed, streak: 0, x, z, stroke });
  }
  if (stroke === 'lead') buildGesture(x, z);
}

/** Left button down in Tile Build. Starts a rectangle or brush stroke, or places one piece. */
export function tilePointerDown(shift: boolean): void {
  if (performance.now() < interactivePointerGuard.claimedUntil) return;
  const st = useWorldTileStore.getState();
  const tile = currentAimTile();
  if (!tile) return;
  if (aimBlocked()) return;
  const tool = areaToolFor(st.world.registry.get(st.assetId)?.layer);
  if (tool === 'rect') {
    tileDrag.mode = 'rect';
    tileDrag.start = tile;
    tileDrag.last = tile;
    return;
  }
  if (tool === 'brush') {
    tileDrag.mode = 'brush';
    tileDrag.start = tile;
    tileDrag.last = tile;
    tileDrag.led = false;
    tileDrag.lastTickAt = 0;
    st.beginStroke();
    applyBrush(tile);
    return;
  }
  if (st.demolish) removeAtAim();
  else if (shift) placeLineAtAim();
  else placeAtAim();
}

/** Every frame while Tile Build is live (after the aim updates): extends a held brush stroke. */
export function tilePointerFrame(): void {
  if (tileDrag.mode !== 'brush') return;
  const aim = tileAim.tile;
  const last = tileDrag.last;
  if (!aim || tileAim.blocked || !last || (aim.ix === last.ix && aim.iz === last.iz)) return;
  // Step tile by tile from the last dab so a fast sweep leaves no gaps.
  const n = Math.max(Math.abs(aim.ix - last.ix), Math.abs(aim.iz - last.iz));
  for (let k = 1; k <= n; k++) {
    applyBrush({ ix: Math.round(last.ix + ((aim.ix - last.ix) * k) / n), iz: Math.round(last.iz + ((aim.iz - last.iz) * k) / n) });
  }
  tileDrag.last = aim;
}

/** Left button up: finishes the rectangle (fill / outline / demolish) or closes the brush stroke. */
export function tilePointerUp(): void {
  const st = useWorldTileStore.getState();
  const mode = tileDrag.mode;
  const start = tileDrag.start;
  const end = tileAim.tile ?? tileDrag.last;
  tileDrag.mode = null;
  tileDrag.start = null;
  tileDrag.last = null;
  if (mode === 'brush') {
    st.endStroke();
    return;
  }
  if (mode !== 'rect' || !start || !end) return;
  if (!rectInReach(start, end)) {
    useGameStore.getState().showToast(BLOCK_REASON_TEXT.out_of_reach, 1600);
    return;
  }
  const tiles = rectArea(start, end);
  if (st.demolish) {
    const res = st.removeArea(tiles);
    emitRemoved(res.removed, start);
    return;
  }
  afterPlace(st.placeArea(tiles, currentPlayerCircle()));
}

/** Cancels a drag without applying it (Tile Build turned off, view switched). */
export function tilePointerCancel(): void {
  if (tileDrag.mode === 'brush') useWorldTileStore.getState().endStroke();
  tileDrag.mode = null;
  tileDrag.start = null;
  tileDrag.last = null;
}
