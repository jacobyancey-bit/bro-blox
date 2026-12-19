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

/** Active single-square override when `?square=sx,sz` is present in the URL, else null (full world). */
export const ACTIVE_WORLD_SQUARE: WorldSquareCoord | null =
  typeof window !== 'undefined' ? parseSquareParam(window.location.search) : null;
