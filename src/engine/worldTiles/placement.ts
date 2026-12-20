/**
 * Third-person placement helpers for the world tile layer (pure, framework-free).
 * - targetTileAhead: the snapped tile a few feet in front of the avatar.
 * - moveCircleVsTiles: one movement step against the tile colliders (slides along walls; never ejects).
 * - resolveCircleVsSolidTiles: where to put a circle that starts inside colliders (a warp, or a tile
 *   that appeared under her): the nearest exit she could walk to without crossing a wall, else stay put
 *   and ghost the tiles she overlaps until she walks out of them.
 *
 * Collider shapes live in tileColliders.ts (walls as thick as their mesh, props at 0.9 scale).
 */
import type { Rotation, TileCoord } from '../../types/worldTiles';
import {
  circleHitsRect,
  objectTileBounds,
  rectsNear,
  segmentHitsRect,
  tileColliderRects,
  tileKey,
  type ColliderRect,
} from './tileColliders';
import { TILE_SIZE_FT, type WorldTiles } from './worldTiles';

/** How far ahead of the avatar's center the target point sits (the spec's 1.5–2 m ≈ 5–6.5 ft). */
export const PLACE_REACH_FT = 5.5;

/** Default left-shift (1 tile) for ahead-aim with the over-the-right-shoulder camera. */
export const AHEAD_AIM_LEFT_FT = 1.0;

/** Forward vector for the avatar's yaw (BuilderController sets yaw = atan2(vel.x, vel.z)). */
export function forwardFromYaw(yaw: number): [number, number] {
  return [Math.sin(yaw), Math.cos(yaw)];
}

/** The tile under the point PLACE_REACH_FT in front of the avatar (optionally shifted left by lateralLeftFt). */
export function targetTileAhead(
  world: WorldTiles,
  x: number,
  z: number,
  yaw: number,
  reach = PLACE_REACH_FT,
  lateralLeftFt = 0
): TileCoord {
  const [fx, fz] = forwardFromYaw(yaw);
  // Avatar's left vector in Three.js Y-up (up × forward) = (fz, -fx)
  return world.worldToTile(x + fx * reach + fz * lateralLeftFt, z + fz * reach - fx * lateralLeftFt);
}

/** True when a circle (x, z, r < 1 ft) overlaps any tile collider (tiles in `ignore` do not count). */
export function circleOverlapsSolidTiles(world: WorldTiles, x: number, z: number, r: number, ignore?: ReadonlySet<string>): boolean {
  for (const rect of rectsNear(world, x, z, ignore)) if (circleHitsRect(rect, x, z, r)) return true;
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

/**
 * Slides a circle out of the colliders it overlaps, deepest overlap first, like the wall collision does.
 * One face push per pass also clears the neighbouring tile's corner, so a run never snags at seams.
 */
function slideOut(world: WorldTiles, x: number, z: number, r: number, iterations: number, ignore?: ReadonlySet<string>) {
  for (let it = 0; it < iterations; it++) {
    let best: { d2: number; rect: ColliderRect; ex: number; ez: number } | null = null;
    for (const rect of rectsNear(world, x, z, ignore)) {
      const ex = x - Math.min(Math.max(x, rect.x0), rect.x1);
      const ez = z - Math.min(Math.max(z, rect.z0), rect.z1);
      const d2 = ex * ex + ez * ez;
      if (d2 < r * r - 1e-9 && (!best || d2 < best.d2)) best = { d2, rect, ex, ez };
    }
    if (!best) break;
    if (best.d2 > 1e-12) {
      const d = Math.sqrt(best.d2);
      x += (best.ex / d) * (r - d);
      z += (best.ez / d) * (r - d);
    } else {
      // Centre inside the rectangle: leave through its nearest face.
      const { rect } = best;
      const toW = x - rect.x0;
      const toE = rect.x1 - x;
      const toN = z - rect.z0;
      const toS = rect.z1 - z;
      const m = Math.min(toW, toE, toN, toS);
      if (m === toW) x = rect.x0 - r;
      else if (m === toE) x = rect.x1 + r;
      else if (m === toN) z = rect.z0 - r;
      else z = rect.z1 + r;
    }
  }
  return { x, z };
}

/**
 * One movement step (from → to) for a circle that starts clear: slides along the colliders it runs into,
 * keeping the tangential part of the motion. If a tight pocket cannot be resolved it simply does not
 * move, so walking can never throw her through or out of anything.
 */
export function moveCircleVsTiles(
  world: WorldTiles,
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number,
  r: number,
  ignore?: ReadonlySet<string>
): { x: number; z: number } {
  const slid = slideOut(world, toX, toZ, r, 4, ignore);
  if (!circleOverlapsSolidTiles(world, slid.x, slid.z, r, ignore)) return slid;
  if (!circleOverlapsSolidTiles(world, fromX, fromZ, r, ignore)) return { x: fromX, z: fromZ };
  return slid;
}

/** How far a push-out looks, in feet (a 6 × 6 picnic table from its middle, plus room to stand). */
export const PUSH_OUT_MAX_FT = 6;
const PATH_STEP_FT = 0.25;

export interface PushOutResult {
  x: number;
  z: number;
  /** How it was resolved: already clear, a short slide, a straight exit, a walkable path, or ghosting. */
  how: 'clear' | 'slide' | 'exit' | 'path' | 'ghost';
  /** Tiles to walk through until she has left them ("ix,iz"; only when how === 'ghost'). */
  ghost: string[];
}

/** Every tile collider within `reach` tiles of (x, z). */
function rectsWithin(world: WorldTiles, x: number, z: number, reach: number, ignore?: ReadonlySet<string>): ColliderRect[] {
  return rectsNear(world, x, z, ignore, reach);
}

/**
 * Tiles to ghost for the colliders a circle overlaps: a wall tile on its own, an object as its whole
 * footprint (so walking inside a table does not hit its other tiles).
 */
export function ghostTilesFor(world: WorldTiles, x: number, z: number, r: number, ignore?: ReadonlySet<string>): string[] {
  const keys = new Set<string>();
  for (const rect of rectsNear(world, x, z, ignore)) {
    if (!circleHitsRect(rect, x, z, r)) continue;
    keys.add(tileKey(rect.ix, rect.iz));
    if (rect.wall) continue;
    const t = world.getTile(rect.ix, rect.iz);
    const asset = t?.objectId ? world.registry.byNumber(t.objectId) : undefined;
    if (!t?.occupiedBy || !asset) continue;
    const rotation = (world.getTile(t.occupiedBy.ix, t.occupiedBy.iz)?.rotation ?? 0) as Rotation;
    const b = objectTileBounds(asset.footprint.w, asset.footprint.d, t.occupiedBy, rotation);
    for (let iz = b.iz0; iz <= b.iz1; iz++) for (let ix = b.ix0; ix <= b.ix1; ix++) keys.add(tileKey(ix, iz));
  }
  return [...keys].sort();
}

/** True while the circle still overlaps any collider of the given (ghosted) tiles. */
export function circleOverlapsTiles(world: WorldTiles, x: number, z: number, r: number, keys: Iterable<string>): boolean {
  const rects: ColliderRect[] = [];
  for (const k of keys) {
    const [ix, iz] = k.split(',').map(Number);
    tileColliderRects(world, ix, iz, rects);
  }
  return rects.some((rect) => circleHitsRect(rect, x, z, r));
}

/**
 * Where a circle that starts inside colliders should go (a warp, or a tile that appeared under her):
 *
 * 1. Already clear: stays.
 * 2. Otherwise the nearest of: a short slide (≤ r), and the four straight cardinal exits (move along
 *    ±x / ±z until the circle is clear). The straight exits pick the minimum-overlap way out, not the
 *    first free cell a scan happens to reach.
 * 3. No straight exit: the nearest clear spot on a walkable path (a 0.25 ft grid search).
 *
 * Every candidate must be reachable without the centre crossing a wall (a wall she starts inside does
 * not count) and, when she started inside the world bounds, must keep the whole circle inside them.
 * 4. Nothing within PUSH_OUT_MAX_FT: she stays where she is and the overlapped tiles are ghosted until
 *    she walks out of them (how === 'ghost').
 */
export function resolveCircleVsSolidTiles(
  world: WorldTiles,
  x: number,
  z: number,
  r: number,
  ignore?: ReadonlySet<string>
): PushOutResult {
  if (!circleOverlapsSolidTiles(world, x, z, r, ignore)) return { x, z, how: 'clear', ghost: [] };

  const reach = Math.ceil(PUSH_OUT_MAX_FT / TILE_SIZE_FT) + 1;
  const near = rectsWithin(world, x, z, reach, ignore);
  // Walls she is not standing inside are barriers: no push-out may carry her centre across one.
  const barriers = near.filter((b) => b.wall && !(x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1));
  const crossesWall = (ax: number, az: number, bx: number, bz: number) =>
    barriers.some((b) => segmentHitsRect(b, ax, az, bx, bz));
  const bf = boundsFt(world);
  const startedInside = x >= bf.minX && x <= bf.maxX && z >= bf.minZ && z <= bf.maxZ;
  const inBounds = (cx: number, cz: number) =>
    !startedInside || (cx >= bf.minX + r - 1e-9 && cx <= bf.maxX - r + 1e-9 && cz >= bf.minZ + r - 1e-9 && cz <= bf.maxZ - r + 1e-9);
  const usable = (cx: number, cz: number) =>
    inBounds(cx, cz) && !circleOverlapsSolidTiles(world, cx, cz, r, ignore) && !crossesWall(x, z, cx, cz);

  let best: { x: number; z: number; d: number; how: PushOutResult['how'] } | null = null;
  const offer = (cx: number, cz: number, how: PushOutResult['how']) => {
    const d = Math.hypot(cx - x, cz - z);
    if (best && d >= best.d - 1e-9) return;
    if (usable(cx, cz)) best = { x: cx, z: cz, d, how };
  };

  const slid = slideOut(world, x, z, r, 4, ignore);
  if (Math.hypot(slid.x - x, slid.z - z) <= r + 1e-9) offer(slid.x, slid.z, 'slide');

  // Straight exits. Along +x the circle clears a rectangle at x1 + √(r² − d⊥²), d⊥ its gap across the line.
  const dirs: [number, number][] = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ];
  for (const [dx, dz] of dirs) {
    const ts = new Set<number>();
    for (const b of near) {
      const along0 = dx ? (dx > 0 ? b.x1 - x : x - b.x0) : dz > 0 ? b.z1 - z : z - b.z0;
      const p = dx ? z : x;
      const lo = dx ? b.z0 : b.x0;
      const hi = dx ? b.z1 : b.x1;
      const gap = p < lo ? lo - p : p > hi ? p - hi : 0;
      if (gap >= r) continue;
      const t = along0 + Math.sqrt(r * r - gap * gap);
      if (t > 0 && t <= PUSH_OUT_MAX_FT) ts.add(t);
    }
    for (const t of [...ts].sort((a, b) => a - b)) {
      const cx = x + dx * t;
      const cz = z + dz * t;
      if (crossesWall(x, z, cx, cz) || !inBounds(cx, cz)) break; // that way is shut
      if (!circleOverlapsSolidTiles(world, cx, cz, r, ignore)) {
        offer(cx, cz, 'exit');
        break;
      }
    }
  }
  if (best) {
    const b = best as { x: number; z: number; how: PushOutResult['how'] };
    return { x: b.x, z: b.z, how: b.how, ghost: [] };
  }

  // No straight way out: the nearest clear spot along a walkable path (breadth-first on a 0.25 ft grid).
  const steps = Math.floor(PUSH_OUT_MAX_FT / PATH_STEP_FT);
  const seen = new Set<string>(['0,0']);
  let layer: [number, number][] = [[0, 0]];
  for (let ring = 1; ring <= steps && layer.length; ring++) {
    const next: [number, number][] = [];
    let found: { x: number; z: number; d: number } | null = null;
    for (const [i, j] of layer) {
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const ni = i + di;
          const nj = j + dj;
          const key = `${ni},${nj}`;
          if (seen.has(key) || Math.hypot(ni, nj) * PATH_STEP_FT > PUSH_OUT_MAX_FT) continue;
          const ax = x + i * PATH_STEP_FT;
          const az = z + j * PATH_STEP_FT;
          const cx = x + ni * PATH_STEP_FT;
          const cz = z + nj * PATH_STEP_FT;
          if (barriers.some((b) => segmentHitsRect(b, ax, az, cx, cz)) || !inBounds(cx, cz)) continue;
          seen.add(key);
          next.push([ni, nj]);
          if (!circleOverlapsSolidTiles(world, cx, cz, r, ignore)) {
            const d = Math.hypot(cx - x, cz - z);
            if (!found || d < found.d) found = { x: cx, z: cz, d };
          }
        }
      }
    }
    if (found) return { x: found.x, z: found.z, how: 'path', ghost: [] };
    layer = next;
  }

  return { x, z, how: 'ghost', ghost: ghostTilesFor(world, x, z, r, ignore) };
}

/** Walk paths: grid spacing and how far (feet) from the start the search may wander. */
const WALK_GRID_FT = 0.5;
export const WALK_PATH_MAX_FT = 14;

/**
 * A walkable route for the avatar's circle from (fromX, fromZ) to (toX, toZ) around solid tiles: A* on a
 * 0.5 ft grid, then shortened so each leg is a straight line she can walk without touching a collider.
 * Returns the waypoints after the start, ending at the target, or null when no route exists within
 * WALK_PATH_MAX_FT. Tiles she already overlaps at the start (ghosted) are ignored.
 */
export function findWalkPath(
  world: WorldTiles,
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number,
  r: number,
  maxFt = WALK_PATH_MAX_FT
): [number, number][] | null {
  const ignore = new Set(circleOverlapsSolidTiles(world, fromX, fromZ, r) ? ghostTilesFor(world, fromX, fromZ, r) : []);
  const clear = (x: number, z: number) => !circleOverlapsSolidTiles(world, x, z, r, ignore);
  const legClear = (ax: number, az: number, bx: number, bz: number) => {
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.2));
    for (let k = 1; k <= n; k++) if (!clear(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n)) return false;
    return true;
  };
  if (!clear(toX, toZ)) return null;
  if (legClear(fromX, fromZ, toX, toZ)) return [[toX, toZ]];

  const S = WALK_GRID_FT;
  const lim = Math.ceil(maxFt / S);
  const pos = (i: number, j: number): [number, number] => [fromX + i * S, fromZ + j * S];
  const key = (i: number, j: number) => (i + lim) * (2 * lim + 1) + (j + lim);
  const h = (i: number, j: number) => {
    const [x, z] = pos(i, j);
    return Math.hypot(toX - x, toZ - z);
  };
  const g = new Map<number, number>([[key(0, 0), 0]]);
  const parent = new Map<number, number>();
  const ij = new Map<number, [number, number]>([[key(0, 0), [0, 0]]]);
  const clearMemo = new Map<number, boolean>();
  const nodeClear = (i: number, j: number) => {
    const k = key(i, j);
    let v = clearMemo.get(k);
    if (v === undefined) {
      const [x, z] = pos(i, j);
      v = clear(x, z);
      clearMemo.set(k, v);
    }
    return v;
  };
  // Binary heap of [f, key].
  const heap: [number, number][] = [[h(0, 0), key(0, 0)]];
  const push = (e: [number, number]) => {
    heap.push(e);
    let c = heap.length - 1;
    while (c > 0) {
      const p = (c - 1) >> 1;
      if (heap[p][0] <= heap[c][0]) break;
      [heap[p], heap[c]] = [heap[c], heap[p]];
      c = p;
    }
  };
  const pop = (): [number, number] => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let c = 0;
      for (;;) {
        const l = 2 * c + 1;
        const rr = l + 1;
        let m = c;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (rr < heap.length && heap[rr][0] < heap[m][0]) m = rr;
        if (m === c) break;
        [heap[m], heap[c]] = [heap[c], heap[m]];
        c = m;
      }
    }
    return top;
  };
  const closed = new Set<number>();
  let goal: number | null = null;
  while (heap.length) {
    const [, k] = pop();
    if (closed.has(k)) continue;
    closed.add(k);
    const [i, j] = ij.get(k)!;
    const [x, z] = pos(i, j);
    if (Math.hypot(toX - x, toZ - z) <= S * 1.5 && legClear(x, z, toX, toZ)) {
      goal = k;
      break;
    }
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ni = i + di;
        const nj = j + dj;
        if (Math.abs(ni) > lim || Math.abs(nj) > lim) continue;
        if (!nodeClear(ni, nj)) continue;
        if (di && dj && (!nodeClear(i + di, j) || !nodeClear(i, j + dj))) continue; // no corner cutting
        const nk = key(ni, nj);
        if (closed.has(nk)) continue;
        const ng = g.get(k)! + (di && dj ? Math.SQRT2 : 1) * S;
        if (ng >= (g.get(nk) ?? Infinity)) continue;
        g.set(nk, ng);
        parent.set(nk, k);
        ij.set(nk, [ni, nj]);
        push([ng + h(ni, nj), nk]);
      }
    }
  }
  if (goal === null) return null;
  const raw: [number, number][] = [[toX, toZ]];
  for (let k: number | undefined = goal; k !== undefined && k !== key(0, 0); k = parent.get(k)) raw.push(pos(...ij.get(k)!));
  raw.push([fromX, fromZ]);
  raw.reverse();
  // String-pull: from each point, jump to the farthest later point in straight sight.
  const out: [number, number][] = [];
  let a = 0;
  while (a < raw.length - 1) {
    let b = raw.length - 1;
    while (b > a + 1 && !legClear(raw[a][0], raw[a][1], raw[b][0], raw[b][1])) b--;
    out.push(raw[b]);
    a = b;
  }
  return out;
}
