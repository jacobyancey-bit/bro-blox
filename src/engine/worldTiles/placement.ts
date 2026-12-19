/**
 * Third-person placement helpers for the world tile layer (pure, framework-free).
 * - targetTileAhead: the snapped tile a few feet in front of the avatar.
 * - resolveCircleVsSolidTiles: pushes the avatar's circle out of solid tiles (O(9) tile lookups when
 *   walking; a bounded minimum-translation search only when the centre is deep inside a prop).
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

/** True when a circle (x, z, r < 1 ft) overlaps any solid tile (only the 3 × 3 tiles around it can). */
export function circleOverlapsSolidTiles(world: WorldTiles, x: number, z: number, r: number): boolean {
  const [ox, oz] = world.origin;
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
      // A hair of slack so a circle resting exactly on a face (distance == r) counts as clear.
      if (ex * ex + ez * ez < r * r - 1e-9) return true;
    }
  }
  return false;
}

/** The world's tile bounds in feet: [minX, maxX] × [minZ, maxZ]. */
function boundsFt(world: WorldTiles) {
  const [ox, oz] = world.origin;
  const b = world.bounds;
  return {
    minX: ox + b.minX * TILE_SIZE_FT,
    maxX: ox + (b.maxX + 1) * TILE_SIZE_FT,
    minZ: oz + b.minZ * TILE_SIZE_FT,
    maxZ: oz + (b.maxZ + 1) * TILE_SIZE_FT,
  };
}

/** How far (in tiles) the deep push-out looks for faces: covers a 4 × 4 ft footprint from its middle. */
const PUSH_SEARCH_TILES = 4;

/**
 * Minimum-translation push-out for a circle deep inside solid tiles (e.g. warped into the middle of a
 * 4 × 2 bench): of every spot where the circle rests against a solid face (face ± r on x and/or z), the
 * nearest one that is clear of all solid tiles and inside the world bounds. Null if none is near.
 */
function minimumPushOut(world: WorldTiles, x: number, z: number, r: number): { x: number; z: number } | null {
  const [ox, oz] = world.origin;
  const c = world.worldToTile(x, z);
  const bf = boundsFt(world);
  const inside = x >= bf.minX && x <= bf.maxX && z >= bf.minZ && z <= bf.maxZ;
  const xs = new Set<number>([x]);
  const zs = new Set<number>([z]);
  for (let dz = -PUSH_SEARCH_TILES; dz <= PUSH_SEARCH_TILES; dz++) {
    for (let dx = -PUSH_SEARCH_TILES; dx <= PUSH_SEARCH_TILES; dx++) {
      const ix = c.ix + dx;
      const iz = c.iz + dz;
      if (!world.isSolidTile(ix, iz)) continue;
      const x0 = ox + ix * TILE_SIZE_FT;
      const z0 = oz + iz * TILE_SIZE_FT;
      xs.add(x0 - r).add(x0 + TILE_SIZE_FT + r);
      zs.add(z0 - r).add(z0 + TILE_SIZE_FT + r);
    }
  }
  let best: { x: number; z: number; d2: number } | null = null;
  for (const cx of xs) {
    for (const cz of zs) {
      // Never push out of the lab / square: the circle stays wholly inside the bounds it started in.
      if (inside && (cx < bf.minX + r || cx > bf.maxX - r || cz < bf.minZ + r || cz > bf.maxZ - r)) continue;
      const d2 = (cx - x) ** 2 + (cz - z) ** 2;
      if (best && d2 >= best.d2) continue;
      if (circleOverlapsSolidTiles(world, cx, cz, r)) continue;
      best = { x: cx, z: cz, d2 };
    }
  }
  return best ? { x: best.x, z: best.z } : null;
}

/**
 * Moves a circle (x, z, radius r) out of every solid tile it overlaps, sliding along faces like the
 * wall collision does. r must be below one tile (1 ft; the avatar is 0.85), so only the 3 × 3 tiles around the center matter.
 *
 * Shallow overlaps (walking into a fence) slide along the deepest face. A deep overlap (the centre inside
 * a multi-tile prop, e.g. after a warp) is resolved by the minimum translation out of the whole solid
 * area, never by stacking per-tile face pushes, so the circle moves at most overlap + r and stays inside
 * the world's bounds. The result is a position only: callers must not turn it into velocity.
 */
export function resolveCircleVsSolidTiles(world: WorldTiles, x: number, z: number, r: number, iterations = 4): { x: number; z: number } {
  const slid = slideOutOfSolidTiles(world, x, z, r, iterations);
  if (slid.x === x && slid.z === z) return slid;
  const moved = Math.hypot(slid.x - x, slid.z - z);
  if (moved <= r + 1e-9 && !circleOverlapsSolidTiles(world, slid.x, slid.z, r)) return slid;
  return minimumPushOut(world, x, z, r) ?? slid;
}

function slideOutOfSolidTiles(world: WorldTiles, x: number, z: number, r: number, iterations: number): { x: number; z: number } {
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
