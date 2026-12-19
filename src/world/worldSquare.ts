/**
 * World Square partitioning (Phase 1: `?square=0,0` single-square mode).
 *
 * Each square is 128 × 128 ft (4 × 4 = 16 world-tile chunks of 32 × 32 ft), aligned 1:1 with the
 * 1′×1′ tile grid. Home square (0, 0) covers x ∈ [-64, 64], z ∈ [-63, 65] (tiles ix ∈ [-64..63],
 * iz ∈ [-63..64]), framing the 76′×62′ Home Lot, Maple Street frontage, and side yards cleanly.
 */
import type { WorldTilesBounds } from '../engine/worldTiles/worldTiles';

export const SQUARE_SIZE_FT = 128;
/** World-foot origin (west, north) of home square (0, 0). */
export const HOME_SQUARE_ORIGIN_FT: readonly [number, number] = [-64, -63];
/** 128 ft / 32 ft per chunk = 4 chunks per side (16 chunks total per square). */
export const SQUARE_CHUNKS_PER_SIDE = 4;

export interface WorldSquareCoord {
  sx: number;
  sz: number;
}

export interface WorldSquareBounds {
  sx: number;
  sz: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  cx: number;
  cz: number;
  sizeFt: number;
}

export interface CombinedSquareBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  cx: number;
  cz: number;
  sizeX: number;
  sizeZ: number;
}

/** True when `?square=stream` is present in a query string. */
export function isSquareStreamParam(search: string): boolean {
  const raw = new URLSearchParams(search).get('square');
  return raw?.trim().toLowerCase() === 'stream';
}

/** Default 3x1 Maple St streamed strip: West Bakery (-1,0) <-> Home Lot (0,0) <-> East Lumberyard (1,0). */
export const MAPLE_ST_STREAM_SQUARES: readonly WorldSquareCoord[] = [
  { sx: -1, sz: 0 },
  { sx: 0, sz: 0 },
  { sx: 1, sz: 0 },
];

/** Parses `?square=<sx>,<sz>` from a query string (returns null when absent or invalid). */
export function parseSquareParam(search: string): WorldSquareCoord | null {
  const raw = new URLSearchParams(search).get('square');
  if (!raw) return null;
  const parts = raw.split(',');
  if (parts.length !== 2) return null;
  const sx = Number(parts[0].trim());
  const sz = Number(parts[1].trim());
  if (!Number.isInteger(sx) || !Number.isInteger(sz)) return null;
  return { sx, sz };
}

/** World-foot bounds [minX, maxX] × [minZ, maxZ] of a square. */
export function squareWorldBounds(sq: WorldSquareCoord): WorldSquareBounds {
  const minX = HOME_SQUARE_ORIGIN_FT[0] + sq.sx * SQUARE_SIZE_FT;
  const minZ = HOME_SQUARE_ORIGIN_FT[1] + sq.sz * SQUARE_SIZE_FT;
  const maxX = minX + SQUARE_SIZE_FT;
  const maxZ = minZ + SQUARE_SIZE_FT;
  return {
    sx: sq.sx,
    sz: sq.sz,
    minX,
    maxX,
    minZ,
    maxZ,
    cx: (minX + maxX) / 2,
    cz: (minZ + maxZ) / 2,
    sizeFt: SQUARE_SIZE_FT,
  };
}

/** Inclusive 1 ft tile-index bounds for WorldTiles inside a square (128 × 128 tiles). */
export function squareTileBounds(sq: WorldSquareCoord): WorldTilesBounds {
  const b = squareWorldBounds(sq);
  return {
    minX: b.minX,
    maxX: b.maxX - 1,
    minZ: b.minZ,
    maxZ: b.maxZ - 1,
  };
}

export function isInSquareBounds(x: number, z: number, sq: WorldSquareCoord): boolean {
  const b = squareWorldBounds(sq);
  return x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ;
}

/** Clamps a point (e.g. avatar centre) inside the square with an optional radius margin (feet). */
export function clampToSquare(
  x: number,
  z: number,
  sq: WorldSquareCoord,
  marginFt = 0
): { x: number; z: number } {
  const b = squareWorldBounds(sq);
  const m = Math.max(0, Math.min(marginFt, SQUARE_SIZE_FT / 2 - 1));
  return {
    x: Math.max(b.minX + m, Math.min(b.maxX - m, x)),
    z: Math.max(b.minZ + m, Math.min(b.maxZ - m, z)),
  };
}

/** Union world-foot bounds covering one or more squares. */
export function combinedSquareBounds(squares: readonly WorldSquareCoord[]): CombinedSquareBounds {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const sq of squares) {
    const b = squareWorldBounds(sq);
    if (b.minX < minX) minX = b.minX;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.minZ < minZ) minZ = b.minZ;
    if (b.maxZ > maxZ) maxZ = b.maxZ;
  }
  return {
    minX,
    maxX,
    minZ,
    maxZ,
    cx: (minX + maxX) / 2,
    cz: (minZ + maxZ) / 2,
    sizeX: maxX - minX,
    sizeZ: maxZ - minZ,
  };
}

/** Union 1'x1' tile bounds covering one or more squares. */
export function combinedSquareTileBounds(squares: readonly WorldSquareCoord[]): WorldTilesBounds {
  const b = combinedSquareBounds(squares);
  return {
    minX: b.minX,
    maxX: b.maxX - 1,
    minZ: b.minZ,
    maxZ: b.maxZ - 1,
  };
}

/** Clamps a point (e.g. avatar centre) inside the union bounds of one or more squares with radius margin. */
export function clampToSquares(
  x: number,
  z: number,
  squares: readonly WorldSquareCoord[],
  marginFt = 0
): { x: number; z: number } {
  const b = combinedSquareBounds(squares);
  const m = Math.max(0, Math.min(marginFt, Math.min(b.sizeX, b.sizeZ) / 2 - 1));
  return {
    x: Math.max(b.minX + m, Math.min(b.maxX - m, x)),
    z: Math.max(b.minZ + m, Math.min(b.maxZ - m, z)),
  };
}

/** Active single-square override when `?square=sx,sz` is present in the URL, else null. */
export const ACTIVE_WORLD_SQUARE: WorldSquareCoord | null =
  typeof window !== 'undefined' ? parseSquareParam(window.location.search) : null;

/** True when `?square=stream` is active (3x1 Maple St strip). */
export const SQUARE_STREAM_ACTIVE: boolean =
  typeof window !== 'undefined' ? isSquareStreamParam(window.location.search) : false;

/** All active squares in square mode (3 for `?square=stream`, 1 for `?square=sx,sz`, [] for full world). */
export const ACTIVE_WORLD_SQUARES: readonly WorldSquareCoord[] = SQUARE_STREAM_ACTIVE
  ? MAPLE_ST_STREAM_SQUARES
  : ACTIVE_WORLD_SQUARE
  ? [ACTIVE_WORLD_SQUARE]
  : [];

/** True when either single-square or streamed strip mode is active. */
export const IS_SQUARE_MODE: boolean = ACTIVE_WORLD_SQUARES.length > 0;

/** True when square (0, 0) is part of the active view (full-world, `?square=0,0`, or `?square=stream`). */
export const HOME_SQUARE_INCLUDED: boolean =
  !IS_SQUARE_MODE || ACTIVE_WORLD_SQUARES.some((s) => s.sx === 0 && s.sz === 0);
