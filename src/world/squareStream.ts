/**
 * Phase 7: dynamic square streaming for `?square=stream` (pure: no React, no three.js).
 *
 * The avatar's current square is the centre of a (2r+1) × (2r+1) window (r = STREAM_RADIUS = 1, so 3 × 3)
 * of loaded squares. Terrain patches, floor colliders, props, roads and the movement clamp follow that
 * window; the home lot / house only mount while (0, 0) is in it.
 *
 * Squares with authored data (src/world/squares) load their own content. Every other square is
 * "unauthored": a flat meadow at pad height that blends into the edge heights of neighbouring authored
 * squares, with the neighbours' road / sidewalk / path edge connectors continued straight across it.
 */
import { BASE_GROUND_Y, setGroundHeightOverride } from './terrain';
import {
  HOME_SQUARE_ORIGIN_FT,
  SQUARE_SIZE_FT,
  SQUARE_STREAM_ACTIVE,
  combinedSquareTileBounds,
  squareWorldBounds,
  type WorldSquareCoord,
} from './worldSquare';
import { getWorldSquareData, type SquareEdgeConnection, type SquareEdgeSide } from './squares';
import type { WorldTilesBounds } from '../engine/worldTiles/worldTiles';

/** Squares loaded around the avatar's square in each direction (1 → a 3 × 3 window). */
export const STREAM_RADIUS = 1;
/** Hard world edge for streaming: squares -LIMIT..+LIMIT on each axis (17 × 17, ~2,176 ft across). */
export const STREAM_LIMIT = 8;
/** The current square only changes once the avatar is this far past a border (no flicker on the line). */
export const STREAM_HYSTERESIS_FT = 2;
/** Unauthored ground eases from an authored neighbour's edge height to pad height over this distance. */
export const FALLBACK_BLEND_FT = 24;
/** Pad height of unauthored ground (same as the town pad, so the avatar walks at y = 0 there). */
export const FALLBACK_GROUND_Y = BASE_GROUND_Y;
/** Where the avatar starts in `?square=stream`. */
export const STREAM_START_SQUARE: WorldSquareCoord = { sx: 0, sz: 0 };

export const squareKeyOf = (c: WorldSquareCoord) => `${c.sx},${c.sz}`;

const clampIdx = (n: number) => Math.max(-STREAM_LIMIT, Math.min(STREAM_LIMIT, n));

/** The square containing world point (x, z) (borders belong to the square east / south of them). */
export function squareAt(x: number, z: number): WorldSquareCoord {
  return {
    sx: Math.floor((x - HOME_SQUARE_ORIGIN_FT[0]) / SQUARE_SIZE_FT),
    sz: Math.floor((z - HOME_SQUARE_ORIGIN_FT[1]) / SQUARE_SIZE_FT),
  };
}

/** Loaded squares around `center`, row by row (north to south, west to east), inside the stream limit. */
export function streamWindow(center: WorldSquareCoord, radius = STREAM_RADIUS): WorldSquareCoord[] {
  const out: WorldSquareCoord[] = [];
  const cx = clampIdx(center.sx);
  const cz = clampIdx(center.sz);
  for (let sz = clampIdx(cz - radius); sz <= clampIdx(cz + radius); sz++) {
    for (let sx = clampIdx(cx - radius); sx <= clampIdx(cx + radius); sx++) out.push({ sx, sz });
  }
  return out;
}

/**
 * The current square after the avatar moved to (x, z): it only changes once she is more than
 * STREAM_HYSTERESIS_FT past the old square's border, so standing on a border never flips the window.
 */
export function nextStreamCenter(prev: WorldSquareCoord, x: number, z: number): WorldSquareCoord {
  const at = squareAt(x, z);
  if (at.sx === prev.sx && at.sz === prev.sz) return prev;
  const b = squareWorldBounds(prev);
  const outside = Math.max(b.minX - x, x - b.maxX, b.minZ - z, z - b.maxZ);
  if (outside <= STREAM_HYSTERESIS_FT) return prev;
  return { sx: clampIdx(at.sx), sz: clampIdx(at.sz) };
}

export function isAuthoredSquare(c: WorldSquareCoord): boolean {
  return getWorldSquareData(c) !== null;
}

/** HUD label: `Square (sx,sz) · <name>` or `Square (sx,sz) · Unauthored`. */
export function squareBadgeText(c: WorldSquareCoord): string {
  const data = getWorldSquareData(c);
  return `Square (${c.sx},${c.sz}) · ${data ? data.name : 'Unauthored'}`;
}

/** The streamable world's two corner squares (the avatar clamp in stream mode). */
export const STREAM_LIMIT_CORNERS: readonly WorldSquareCoord[] = [
  { sx: -STREAM_LIMIT, sz: -STREAM_LIMIT },
  { sx: STREAM_LIMIT, sz: STREAM_LIMIT },
];

/** 1 ft tile bounds of the whole streamable world (tiles are stored sparsely, by chunk). */
export function streamTileBounds(): WorldTilesBounds {
  return combinedSquareTileBounds(STREAM_LIMIT_CORNERS);
}

const smoothstep = (e0: number, e1: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/**
 * Ground height in an unauthored square: pad height, eased (inverse-distance weighted) toward the
 * terrain on the border of every authored square within FALLBACK_BLEND_FT, so the seam with authored
 * ground has no step. Null inside authored squares (their own terrain applies).
 */
export function fallbackGroundHeight(x: number, z: number, baseAt: (x: number, z: number) => number): number | null {
  const at = squareAt(x, z);
  if (isAuthoredSquare(at)) return null;
  let wSum = 0;
  let hSum = 0;
  let strength = 0;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const n = { sx: at.sx + dx, sz: at.sz + dz };
      if (!isAuthoredSquare(n)) continue;
      const b = squareWorldBounds(n);
      const qx = Math.max(b.minX, Math.min(b.maxX, x));
      const qz = Math.max(b.minZ, Math.min(b.maxZ, z));
      const d = Math.hypot(x - qx, z - qz);
      if (d >= FALLBACK_BLEND_FT) continue;
      const h = baseAt(qx, qz);
      if (d < 1e-6) return h;
      const influence = 1 - smoothstep(0, FALLBACK_BLEND_FT, d);
      const w = influence / (d * d);
      wSum += w;
      hSum += w * (h - FALLBACK_GROUND_Y);
      strength = Math.max(strength, influence);
    }
  }
  return wSum > 0 ? FALLBACK_GROUND_Y + strength * (hSum / wSum) : FALLBACK_GROUND_Y;
}

/** A straight surface strip across one square, from an edge connector. */
export interface StreamStrip {
  id: string;
  kind: SquareEdgeConnection['kind'];
  /** 'x': runs west–east (centre is a z); 'z': runs north–south (centre is an x). */
  axis: 'x' | 'z';
  centerFt: number;
  widthFt: number;
}

const OPPOSITE: Record<SquareEdgeSide, SquareEdgeSide> = { north: 'south', south: 'north', east: 'west', west: 'east' };
const NEIGHBOUR_OFFSET: Record<SquareEdgeSide, [number, number]> = { east: [1, 0], west: [-1, 0], south: [0, 1], north: [0, -1] };
const axisOf = (side: SquareEdgeSide): 'x' | 'z' => (side === 'east' || side === 'west' ? 'x' : 'z');

/**
 * Strips an authored square draws straight across itself in stream mode: connectors present on both
 * opposite sides (e.g. Maple St on its east AND west edges). Creeks are left to the terrain.
 */
export function authoredThroughStrips(c: WorldSquareCoord): StreamStrip[] {
  const data = getWorldSquareData(c);
  if (!data) return [];
  const out: StreamStrip[] = [];
  for (const e of data.edges) {
    if (e.kind === 'creek' || (e.side !== 'west' && e.side !== 'north')) continue;
    if (!data.edges.some((o) => o.id === e.id && o.side === OPPOSITE[e.side])) continue;
    out.push({ id: e.id, kind: e.kind, axis: axisOf(e.side), centerFt: e.centerFt, widthFt: e.widthFt });
  }
  return out;
}

/**
 * Strips an unauthored square continues from its authored neighbours: every road / sidewalk / path
 * connector on a neighbour's edge facing this square runs straight across it, so Maple St never
 * dead-ends at the edge of authored land.
 */
export function fallbackEdgeStrips(c: WorldSquareCoord): StreamStrip[] {
  if (isAuthoredSquare(c)) return [];
  const out = new Map<string, StreamStrip>();
  for (const side of ['east', 'west', 'north', 'south'] as const) {
    const [dx, dz] = NEIGHBOUR_OFFSET[side];
    const n = getWorldSquareData({ sx: c.sx + dx, sz: c.sz + dz });
    if (!n) continue;
    for (const e of n.edges) {
      if (e.side !== OPPOSITE[side] || e.kind === 'creek') continue;
      const s: StreamStrip = { id: e.id, kind: e.kind, axis: axisOf(side), centerFt: e.centerFt, widthFt: e.widthFt };
      out.set(`${s.axis}:${s.id}:${s.centerFt}`, s);
    }
  }
  return [...out.values()];
}

/** Installs the unauthored-square ground for `?square=stream` (terrain mesh, walk height, normals). */
export function installStreamGround(): void {
  setGroundHeightOverride(fallbackGroundHeight);
}

// Installed at import time so the very first terrain build and walk-height query already use it.
if (SQUARE_STREAM_ACTIVE) installStreamGround();
