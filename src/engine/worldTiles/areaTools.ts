/**
 * Area tools for the world tile layer (pure): brush footprints and drag rectangles in tile coordinates.
 *
 * - Brush: an n × n block of tiles around the aimed tile (n = 1, 2, 3 or 5). Odd sizes centre on the aim;
 *   2 extends toward +X / +Z from it.
 * - Rectangle: every tile between the drag start and end (inclusive), capped at MAX_RECT_SIDE per side
 *   (one chunk), or just its outline (walls and fences).
 */
import type { TileCoord } from '../../types/worldTiles';

export const BRUSH_SIZES = [1, 2, 3, 5] as const;
export type BrushSize = (typeof BRUSH_SIZES)[number];

/** Steps the tile brush size up (+1) or down (-1), clamped to BRUSH_SIZES. */
export function stepBrushSize(current: BrushSize, delta: 1 | -1): BrushSize {
  const idx = Math.max(0, BRUSH_SIZES.indexOf(current));
  const next = Math.max(0, Math.min(BRUSH_SIZES.length - 1, idx + delta));
  return BRUSH_SIZES[next];
}

/** Longest rectangle side, in tiles (one 32 ft chunk). */
export const MAX_RECT_SIDE = 32;

export function brushTiles(center: TileCoord, size: number): TileCoord[] {
  const n = Math.max(1, Math.floor(size));
  const lo = -Math.floor((n - 1) / 2);
  const out: TileCoord[] = [];
  for (let dz = 0; dz < n; dz++) for (let dx = 0; dx < n; dx++) out.push({ ix: center.ix + lo + dx, iz: center.iz + lo + dz });
  return out;
}

/** Inclusive tile bounds of a drag, with the end pulled in so no side exceeds maxSide. */
export function rectBounds(a: TileCoord, b: TileCoord, maxSide = MAX_RECT_SIDE) {
  const clampEnd = (s: number, e: number) => (Math.abs(e - s) + 1 > maxSide ? s + Math.sign(e - s) * (maxSide - 1) : e);
  const ex = clampEnd(a.ix, b.ix);
  const ez = clampEnd(a.iz, b.iz);
  const minX = Math.min(a.ix, ex);
  const maxX = Math.max(a.ix, ex);
  const minZ = Math.min(a.iz, ez);
  const maxZ = Math.max(a.iz, ez);
  return { minX, maxX, minZ, maxZ, w: maxX - minX + 1, d: maxZ - minZ + 1 };
}

/** Every tile of the rectangle, row by row. */
export function rectTiles(a: TileCoord, b: TileCoord, maxSide = MAX_RECT_SIDE): TileCoord[] {
  const r = rectBounds(a, b, maxSide);
  const out: TileCoord[] = [];
  for (let iz = r.minZ; iz <= r.maxZ; iz++) for (let ix = r.minX; ix <= r.maxX; ix++) out.push({ ix, iz });
  return out;
}

/** Just the rectangle's border tiles (each once), walking around it. */
export function rectOutline(a: TileCoord, b: TileCoord, maxSide = MAX_RECT_SIDE): TileCoord[] {
  const r = rectBounds(a, b, maxSide);
  if (r.w === 1 || r.d === 1) return rectTiles(a, b, maxSide);
  const out: TileCoord[] = [];
  for (let ix = r.minX; ix <= r.maxX; ix++) out.push({ ix, iz: r.minZ });
  for (let iz = r.minZ + 1; iz <= r.maxZ; iz++) out.push({ ix: r.maxX, iz });
  for (let ix = r.maxX - 1; ix >= r.minX; ix--) out.push({ ix, iz: r.maxZ });
  for (let iz = r.maxZ - 1; iz > r.minZ; iz--) out.push({ ix: r.minX, iz });
  return out;
}

/** The 4 corner tiles (for reach checks: the farthest point of a rectangle is always a corner). */
export function rectCorners(a: TileCoord, b: TileCoord, maxSide = MAX_RECT_SIDE): TileCoord[] {
  const r = rectBounds(a, b, maxSide);
  return [
    { ix: r.minX, iz: r.minZ },
    { ix: r.maxX, iz: r.minZ },
    { ix: r.minX, iz: r.maxZ },
    { ix: r.maxX, iz: r.maxZ },
  ];
}
