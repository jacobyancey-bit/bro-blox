/**
 * Third-person placement helpers for the world tile layer (pure, framework-free).
 * - targetTileAhead: the snapped tile a few feet in front of the avatar.
 * - resolveCircleVsSolidTiles: pushes the avatar's circle out of solid tiles (O(9) tile lookups).
 */
import type { TileCoord } from '../../types/worldTiles';
import { TILE_SIZE_FT, type WorldTiles } from './worldTiles';

/** How far ahead of the avatar's center the target point sits (the spec's 1.5–2 m ≈ 5–6.5 ft). */
export const PLACE_REACH_FT = 5.5;

/** Forward vector for the avatar's yaw (BuilderController sets yaw = atan2(vel.x, vel.z)). */
export function forwardFromYaw(yaw: number): [number, number] {
  return [Math.sin(yaw), Math.cos(yaw)];
}

/** The tile under the point PLACE_REACH_FT in front of the avatar. */
export function targetTileAhead(world: WorldTiles, x: number, z: number, yaw: number, reach = PLACE_REACH_FT): TileCoord {
  const [fx, fz] = forwardFromYaw(yaw);
  return world.worldToTile(x + fx * reach, z + fz * reach);
}

/**
 * Moves a circle (x, z, radius r) out of every solid tile it overlaps, sliding along faces like the
 * wall collision does. r must be below one tile (1 ft; the avatar is 0.85), so only the 3 × 3 tiles around the center matter.
 */
export function resolveCircleVsSolidTiles(world: WorldTiles, x: number, z: number, r: number, iterations = 4): { x: number; z: number } {
  const [ox, oz] = world.origin;
  for (let it = 0; it < iterations; it++) {
    // Resolve only the deepest overlap per pass: a face push then also clears the neighbouring tile's
    // corner, so sliding along a run of tiles never snags (or drifts) at the seams.
    let best: { d2: number; x0: number; z0: number; ex: number; ez: number } | null = null;
    const c = world.worldToTile(x, z);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const ix = c.ix + dx;
        const iz = c.iz + dz;
        if (!world.isSolidTile(ix, iz)) continue;
        const x0 = ox + ix * TILE_SIZE_FT;
        const z0 = oz + iz * TILE_SIZE_FT;
        const ex = x - Math.min(Math.max(x, x0), x0 + TILE_SIZE_FT);
        const ez = z - Math.min(Math.max(z, z0), z0 + TILE_SIZE_FT);
        const d2 = ex * ex + ez * ez;
        if (d2 < r * r && (!best || d2 < best.d2)) best = { d2, x0, z0, ex, ez };
      }
    }
    if (!best) break;
    if (best.d2 > 1e-12) {
      const d = Math.sqrt(best.d2);
      x += (best.ex / d) * (r - d);
      z += (best.ez / d) * (r - d);
    } else {
      // Center inside the tile: leave through the nearest face.
      const x1 = best.x0 + TILE_SIZE_FT;
      const z1 = best.z0 + TILE_SIZE_FT;
      const toW = x - best.x0;
      const toE = x1 - x;
      const toN = z - best.z0;
      const toS = z1 - z;
      const m = Math.min(toW, toE, toN, toS);
      if (m === toW) x = best.x0 - r;
      else if (m === toE) x = x1 + r;
      else if (m === toN) z = best.z0 - r;
      else z = z1 + r;
    }
  }
  return { x, z };
}
