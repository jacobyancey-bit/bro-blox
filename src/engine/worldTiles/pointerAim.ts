/**
 * Pointer targeting for the world tile layer (pure, framework-free).
 *
 * Three ways to pick the target tile:
 * - 'ahead'  (avatar, mouse-look): the tile PLACE_REACH_FT in front of the avatar (placement.ts).
 * - 'cursor' (avatar, free mouse): the tile under the mouse cursor, allowed only within a reach radius
 *            of the avatar, so building stays "hands-on" around the character.
 * - architect (orbit camera):      the tile under the mouse cursor, anywhere in the world.
 */
import type { TileCoord } from '../../types/worldTiles';
import type { WorldTiles } from './worldTiles';

export type AimSource = 'ahead' | 'cursor';

/** Default reach for cursor aim in avatar mode, in feet (avatar centre → target tile centre). */
export const DEFAULT_CURSOR_REACH_FT = 12;
/** Reach choices offered in the Tile Lab. */
export const CURSOR_REACH_OPTIONS_FT = [8, 12, 16] as const;

/**
 * Where a ray (origin o, direction d) meets the horizontal plane y = planeY, or null when it points
 * away from it (or runs parallel).
 */
export function rayToGround(
  o: { x: number; y: number; z: number },
  d: { x: number; y: number; z: number },
  planeY: number
): { x: number; z: number } | null {
  if (Math.abs(d.y) < 1e-9) return null;
  const t = (planeY - o.y) / d.y;
  if (t <= 0) return null;
  return { x: o.x + d.x * t, z: o.z + d.z * t };
}

export interface CursorAim {
  tile: TileCoord;
  /** Ground point under the cursor (feet). */
  point: { x: number; z: number };
  /** Avatar centre → target tile centre, in feet (null in architect mode). */
  distance: number | null;
  inReach: boolean;
}

/**
 * The tile under a ground point. With `player` and `reach`, also says whether that tile is within reach
 * (measured to the snapped tile centre, so the answer never flickers inside one tile).
 */
export function cursorAimAt(
  world: WorldTiles,
  point: { x: number; z: number },
  player?: { x: number; z: number } | null,
  reach = DEFAULT_CURSOR_REACH_FT
): CursorAim {
  const tile = world.worldToTile(point.x, point.z);
  if (!player) return { tile, point, distance: null, inReach: true };
  const [cx, cz] = world.tileCenter(tile.ix, tile.iz);
  const distance = Math.hypot(cx - player.x, cz - player.z);
  return { tile, point, distance, inReach: distance <= reach + 1e-9 };
}
