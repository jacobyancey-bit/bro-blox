/**
 * The avatar's view of the tile world (pure: no three.js, no React).
 *
 * Every tile turns into 0..n axis-aligned rectangles (feet, world space) that block the avatar's
 * 0.85 ft circle. Each rectangle stays inside its own tile, so a circle only ever needs the 3 × 3 tiles
 * around its centre.
 *
 * - Walls match their visible mesh: a centre square (the pier / post where wallPosts.ts draws one,
 *   else the wall section) plus an arm to every connected side, as thick as the section drawn there.
 * - Solid objects (tier `solid` and `interact_use`) use their footprint scaled by SOLID_COLLIDER_SCALE
 *   about its centre, so brushing a table corner slides instead of snagging.
 * - `soft_push` tiles (hedges) never block: they slow the avatar down (SOFT_PUSH_SPEED_MULT).
 * - `none` and `step_over` never block. step_over ground lifts the feet (see groundTransitions.ts).
 */
import { WALL_E, WALL_N, WALL_S, WALL_W, type Rotation, type TileCoord } from '../../types/worldTiles';
import type { CollisionTier } from './registry';
import { DOOR_LEAF_THICK_FT, wallTileHasPost } from './tileInstances';
import { WALL_FLAG_OPEN } from '../../types/worldTiles';
import { TILE_SIZE_FT, type WorldTiles } from './worldTiles';

/** Solid objects block with their footprint scaled by this about its centre (the forgiving collider). */
export const SOLID_COLLIDER_SCALE = 0.9;
/** Walking through a soft_push tile (hedge) runs at this fraction of the normal speed. */
export const SOFT_PUSH_SPEED_MULT = 0.75;
/** step_over ground never lifts the feet more than this (anything taller would need a real step). */
export const STEP_OVER_MAX_FT = 0.5;

/**
 * Collision thickness of each wall (feet), from its mesh in tileMeshes.ts: `arm` is the wall section /
 * rail run, `post` the pier or post square. The fence's rails are 0.12 ft, but it collides as thick as its
 * 0.3 ft posts so a run reads as one barrier.
 */
export const WALL_COLLIDER_FT: Readonly<Record<string, { arm: number; post: number }>> = {
  garden_wall: { arm: 0.7, post: 0.8 },
  fence_wood: { arm: 0.3, post: 0.3 },
  hedge: { arm: 0.9, post: 0.95 },
  // House structure (tileMeshes.ts): 0.5 ft walls; window sections are as thick as the wall around them.
  house_wall: { arm: 0.5, post: 0.5 },
  house_window: { arm: 0.5, post: 0.5 },
  // A closed door blocks as its leaf (DOOR_LEAF_THICK_FT); open, it has no collider at all.
  house_door: { arm: DOOR_LEAF_THICK_FT, post: DOOR_LEAF_THICK_FT },
};
const DEFAULT_WALL_COLLIDER = { arm: 0.7, post: 0.8 };

export interface ColliderRect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  /** The tile the rectangle belongs to. */
  ix: number;
  iz: number;
  /** True for wall rectangles: a push-out never carries the avatar across one. */
  wall: boolean;
}

export const tileKey = (ix: number, iz: number): string => `${ix},${iz}`;

/** The collision tier of whatever blocks most on a tile: object over wall over ground. */
export function tileTierAt(world: WorldTiles, ix: number, iz: number): CollisionTier {
  const t = world.getTile(ix, iz);
  if (!t) return 'none';
  const reg = world.registry;
  const tiers: CollisionTier[] = [];
  if (t.objectId) tiers.push(reg.byNumber(t.objectId)?.collisionTier ?? 'none');
  // An open door is walk-through whatever its tier says.
  if (t.wallId && !(t.wallFlags & WALL_FLAG_OPEN)) tiers.push(reg.byNumber(t.wallId)?.collisionTier ?? 'none');
  if (t.groundId) tiers.push(reg.byNumber(t.groundId)?.collisionTier ?? 'none');
  for (const k of ['solid', 'interact_use', 'soft_push', 'step_over'] as const) if (tiers.includes(k)) return k;
  return 'none';
}

const blocks = (tier: CollisionTier | undefined) => tier === 'solid' || tier === 'interact_use';

/** Footprint bounds (tiles, inclusive) of an object anchored at `anchor` (mirrors worldTiles footprintOf). */
export function objectTileBounds(w: number, d: number, anchor: TileCoord, rotation: Rotation) {
  const rw = rotation % 2 ? d : w;
  const rd = rotation % 2 ? w : d;
  const ix0 = anchor.ix - Math.floor((rw - 1) / 2);
  const iz0 = anchor.iz - Math.floor((rd - 1) / 2);
  return { ix0, iz0, ix1: ix0 + rw - 1, iz1: iz0 + rd - 1 };
}

/** Appends the blocking rectangles of one tile to `out` (nothing for empty or non-blocking tiles). */
export function tileColliderRects(world: WorldTiles, ix: number, iz: number, out: ColliderRect[] = []): ColliderRect[] {
  const t = world.getTile(ix, iz);
  if (!t) return out;
  const [ox, oz] = world.origin;
  const x0 = ox + ix * TILE_SIZE_FT;
  const z0 = oz + iz * TILE_SIZE_FT;
  const cx = x0 + TILE_SIZE_FT / 2;
  const cz = z0 + TILE_SIZE_FT / 2;
  const reg = world.registry;

  if (t.wallId && !(t.wallFlags & WALL_FLAG_OPEN)) {
    const asset = reg.byNumber(t.wallId);
    if (asset && asset.openingTiles > 1 && blocks(asset.collisionTier)) {
      // Closed door: the leaf, edge to edge along its run.
      const a = DOOR_LEAF_THICK_FT / 2;
      const run = world.wallRunAt({ ix, iz });
      if (run.alongX) out.push({ x0, z0: cz - a, x1: x0 + TILE_SIZE_FT, z1: cz + a, ix, iz, wall: true });
      else out.push({ x0: cx - a, z0, x1: cx + a, z1: z0 + TILE_SIZE_FT, ix, iz, wall: true });
    } else if (asset && blocks(asset.collisionTier)) {
      const size = WALL_COLLIDER_FT[asset.id] ?? DEFAULT_WALL_COLLIDER;
      const core = (wallTileHasPost(world, ix, iz) ? Math.max(size.post, size.arm) : size.arm) / 2;
      const a = size.arm / 2;
      out.push({ x0: cx - core, z0: cz - core, x1: cx + core, z1: cz + core, ix, iz, wall: true });
      const m = t.wallMask;
      if (m & WALL_N) out.push({ x0: cx - a, z0, x1: cx + a, z1: cz, ix, iz, wall: true });
      if (m & WALL_S) out.push({ x0: cx - a, z0: cz, x1: cx + a, z1: z0 + TILE_SIZE_FT, ix, iz, wall: true });
      if (m & WALL_W) out.push({ x0, z0: cz - a, x1: cx, z1: cz + a, ix, iz, wall: true });
      if (m & WALL_E) out.push({ x0: cx, z0: cz - a, x1: x0 + TILE_SIZE_FT, z1: cz + a, ix, iz, wall: true });
    }
  }

  if (t.objectId && t.occupiedBy) {
    const asset = reg.byNumber(t.objectId);
    if (asset && blocks(asset.collisionTier)) {
      const anchorTile = world.getTile(t.occupiedBy.ix, t.occupiedBy.iz);
      const rotation = (anchorTile?.rotation ?? 0) as Rotation;
      const b = objectTileBounds(asset.footprint.w, asset.footprint.d, t.occupiedBy, rotation);
      const fx0 = ox + b.ix0 * TILE_SIZE_FT;
      const fz0 = oz + b.iz0 * TILE_SIZE_FT;
      const fx1 = ox + (b.ix1 + 1) * TILE_SIZE_FT;
      const fz1 = oz + (b.iz1 + 1) * TILE_SIZE_FT;
      const insetX = ((fx1 - fx0) * (1 - SOLID_COLLIDER_SCALE)) / 2;
      const insetZ = ((fz1 - fz0) * (1 - SOLID_COLLIDER_SCALE)) / 2;
      // This tile's share of the scaled footprint.
      const rx0 = Math.max(x0, fx0 + insetX);
      const rz0 = Math.max(z0, fz0 + insetZ);
      const rx1 = Math.min(x0 + TILE_SIZE_FT, fx1 - insetX);
      const rz1 = Math.min(z0 + TILE_SIZE_FT, fz1 - insetZ);
      if (rx1 > rx0 && rz1 > rz0) out.push({ x0: rx0, z0: rz0, x1: rx1, z1: rz1, ix, iz, wall: false });
    }
  }
  return out;
}

/** Every blocking rectangle in the 3 × 3 tiles around (x, z), minus tiles in `ignore`. */
export function rectsNear(world: WorldTiles, x: number, z: number, ignore?: ReadonlySet<string>, reachTiles = 1): ColliderRect[] {
  const c = world.worldToTile(x, z);
  const out: ColliderRect[] = [];
  for (let dz = -reachTiles; dz <= reachTiles; dz++) {
    for (let dx = -reachTiles; dx <= reachTiles; dx++) {
      const ix = c.ix + dx;
      const iz = c.iz + dz;
      if (ignore?.has(tileKey(ix, iz))) continue;
      tileColliderRects(world, ix, iz, out);
    }
  }
  return out;
}

/** Squared distance from (x, z) to the nearest point of a rectangle (0 inside it). */
export function rectDist2(r: ColliderRect, x: number, z: number): number {
  const ex = x - Math.min(Math.max(x, r.x0), r.x1);
  const ez = z - Math.min(Math.max(z, r.z0), r.z1);
  return ex * ex + ez * ez;
}

/** Does the circle overlap the rectangle? Resting exactly on a face (distance == r) counts as clear. */
export const circleHitsRect = (r: ColliderRect, x: number, z: number, radius: number) =>
  rectDist2(r, x, z) < radius * radius - 1e-9;

/**
 * Does the segment (ax, az) → (bx, bz) touch the rectangle? (slab test, closed: running exactly along a
 * face or a seam between two wall tiles counts, so a wall made of several rectangles never leaks.)
 */
export function segmentHitsRect(r: ColliderRect, ax: number, az: number, bx: number, bz: number): boolean {
  return segmentEntryT(r, ax, az, bx, bz) !== null;
}

/** Where (0..1 along it) the segment (ax, az) → (bx, bz) first touches the rectangle, or null if it misses. */
export function segmentEntryT(r: ColliderRect, ax: number, az: number, bx: number, bz: number): number | null {
  const dx = bx - ax;
  const dz = bz - az;
  let t0 = 0;
  let t1 = 1;
  const axes: [number, number, number, number][] = [
    [dx, ax, r.x0, r.x1],
    [dz, az, r.z0, r.z1],
  ];
  for (const [d, a, lo, hi] of axes) {
    if (Math.abs(d) < 1e-12) {
      if (a < lo || a > hi) return null;
      continue;
    }
    let ta = (lo - a) / d;
    let tb = (hi - a) / d;
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta);
    t1 = Math.min(t1, tb);
    if (t0 > t1) return null;
  }
  return t0;
}

/** The follow camera stops this far (feet) in front of the first wall face on its boom (no z-fighting). */
export const CAMERA_WALL_BUFFER_FT = 0.35;
/** ...but never closer to the focus than this (the controller then lifts it over her head). */
export const CAMERA_MIN_BOOM_FT = 1.2;

/**
 * Follow-camera boom vs tile walls: the boom runs from the focus (her head / shoulder pivot) along the unit
 * direction (dx, dy, dz) for `dist` feet. Returns how far the camera may go: just before the first blocking
 * wall it would pass through (walls as their collider rects, below their visual height above `groundY`),
 * else `dist`. Closed doors block; open doors, hedges (soft_push) and props do not.
 */
export function clampCameraBoomToTileWalls(
  world: WorldTiles,
  fx: number,
  fy: number,
  fz: number,
  dx: number,
  dy: number,
  dz: number,
  dist: number,
  groundY: number,
  wallHeightFt: (assetId: string) => number,
  buffer = CAMERA_WALL_BUFFER_FT,
  minDist = CAMERA_MIN_BOOM_FT
): number {
  if (!(dist > 0)) return dist;
  const bx = fx + dx * dist;
  const bz = fz + dz * dist;
  // Tiles under the boom (sampled finer than a tile, plus neighbours: rects stay inside their own tile).
  const tiles = new Set<string>();
  const n = Math.max(1, Math.ceil(dist / 0.25));
  for (let k = 0; k <= n; k++) {
    const c = world.worldToTile(fx + (bx - fx) * (k / n), fz + (bz - fz) * (k / n));
    for (let oz = -1; oz <= 1; oz++) for (let ox = -1; ox <= 1; ox++) tiles.add(tileKey(c.ix + ox, c.iz + oz));
  }
  let hit = Infinity;
  const rects: ColliderRect[] = [];
  for (const key of tiles) {
    const [ix, iz] = key.split(',').map(Number);
    const t = world.getTile(ix, iz);
    if (!t?.wallId) continue;
    const asset = world.registry.byNumber(t.wallId);
    if (!asset) continue;
    rects.length = 0;
    tileColliderRects(world, ix, iz, rects);
    const h = wallHeightFt(asset.id);
    for (const r of rects) {
      if (!r.wall) continue;
      const te = segmentEntryT(r, fx, fz, bx, bz);
      if (te === null) continue;
      const s = te * dist;
      if (fy + dy * s - groundY > h) continue; // the boom passes over this wall
      if (s < hit) hit = s;
    }
  }
  if (hit === Infinity) return dist;
  return Math.min(dist, Math.max(minDist, hit - buffer));
}

/** True when the circle overlaps a soft_push tile (hedge): the avatar slows to SOFT_PUSH_SPEED_MULT. */
export function softPushTileAt(world: WorldTiles, x: number, z: number, r: number): TileCoord | null {
  const c = world.worldToTile(x, z);
  const [ox, oz] = world.origin;
  let best: { t: TileCoord; d2: number } | null = null;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const ix = c.ix + dx;
      const iz = c.iz + dz;
      if (tileTierAt(world, ix, iz) !== 'soft_push') continue;
      const x0 = ox + ix * TILE_SIZE_FT;
      const z0 = oz + iz * TILE_SIZE_FT;
      const d2 = rectDist2({ x0, z0, x1: x0 + TILE_SIZE_FT, z1: z0 + TILE_SIZE_FT, ix, iz, wall: false }, x, z);
      // Only a real brush (a third of the radius in) counts, so walking alongside a hedge is full speed.
      if (d2 < (r * 0.67) ** 2 && (!best || d2 < best.d2)) best = { t: { ix, iz }, d2 };
    }
  }
  return best?.t ?? null;
}
