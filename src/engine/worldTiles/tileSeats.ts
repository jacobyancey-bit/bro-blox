/**
 * interact_use tiles (benches today; sofas, chairs and beds later): solid when walked into, usable from
 * next to them. Pure geometry here; BuilderController starts the sit activity on E.
 *
 * Bench mesh (tileMeshes.ts): long side along local X, back toward local −Z, seat top 1.43 ft up, so its
 * front faces local +Z, i.e. (sin θ, cos θ) for rotation θ = rotation × 90°.
 */
import type { Keyframe } from '../furnitureCollision';
import { seatRootY } from '../avatarPoseRig';
import type { Rotation } from '../../types/worldTiles';
import { circleOverlapsSolidTiles, resolveCircleVsSolidTiles } from './placement';
import { SOLID_COLLIDER_SCALE, objectTileBounds } from './tileColliders';
import { DOOR_LEAF_THICK_FT } from './tileInstances';
import { TILE_SIZE_FT, type WorldTiles } from './worldTiles';

/** Seat height above the ground per interact_use asset (feet), and how far along it she may sit. */
export const TILE_SEATS: Readonly<Record<string, { seatY: number; spanFt: number; frontZ: number }>> = {
  bench: { seatY: 1.43, spanFt: 1.1, frontZ: 0.05 },
  sofa: { seatY: 1.32, spanFt: 0.75, frontZ: 0.2 },
};

/**
 * Beds (headboard toward local −Z): she steps up to the nearer long side, sits on the edge, then lies along
 * the bed with her root `rootZ` ft toward the foot (head on the pillows). surfaceY = mattress top.
 */
export const TILE_BEDS: Readonly<Record<string, { surfaceY: number; rootZ: number }>> = {
  bed: { surfaceY: 1.45, rootZ: 1.6 },
};
const SEAT_ROOT = (seatY: number) => seatRootY(seatY);
const LIE_ROOT = (surfaceY: number) => surfaceY + 0.33;

/** She can use a seat when her centre is this close to its footprint (feet). */
export const SEAT_USE_RANGE_FT = 1.6;
/** Where she stands to sit / gets up to: this far in front of the seat line (clears the 0.9 collider). */
const STAND_OUT_FT = 1.9;
/** Avatar root offset for a seat height (matches lifeActions SEAT_ROOT / avatarPoseRig seatRootY). */
const seatRoot = (seatY: number) => seatRootY(seatY);

export interface TileSeat {
  assetId: string;
  /** sit: chairs, benches, sofas. lie: beds (path ends lying down). */
  pose: 'sit' | 'lie';
  /** Full walk-up / settle keyframes (getting up plays them backwards). */
  path: Keyframe[];
  anchor: { ix: number; iz: number };
  /** Seat point (world feet) and the yaw she faces once seated. */
  seat: [number, number];
  yaw: number;
  /** Where she stands before sitting and after getting up. */
  stand: [number, number];
  /** Avatar root offset while seated (above the ground there). */
  rootY: number;
  /** Distance from her centre to the seat's footprint. */
  distance: number;
}

/** The nearest usable seat within SEAT_USE_RANGE_FT of (x, z), or null. */
export function findTileSeat(world: WorldTiles, x: number, z: number, r = 0.85): TileSeat | null {
  const [ox, oz] = world.origin;
  const c = world.worldToTile(x, z);
  const seen = new Set<string>();
  let best: TileSeat | null = null;
  const reach = 4;
  for (let dz = -reach; dz <= reach; dz++) {
    for (let dx = -reach; dx <= reach; dx++) {
      const t = world.getTile(c.ix + dx, c.iz + dz);
      if (!t?.objectId || !t.occupiedBy) continue;
      const asset = world.registry.byNumber(t.objectId);
      const spec = asset ? TILE_SEATS[asset.id] : undefined;
      const bedSpec = asset ? TILE_BEDS[asset.id] : undefined;
      if (!asset || asset.collisionTier !== 'interact_use' || (!spec && !bedSpec)) continue;
      const key = `${t.occupiedBy.ix},${t.occupiedBy.iz}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const rotation = (world.getTile(t.occupiedBy.ix, t.occupiedBy.iz)?.rotation ?? 0) as Rotation;
      const b = objectTileBounds(asset.footprint.w, asset.footprint.d, t.occupiedBy, rotation);
      const x0 = ox + b.ix0 * TILE_SIZE_FT;
      const z0 = oz + b.iz0 * TILE_SIZE_FT;
      const x1 = ox + (b.ix1 + 1) * TILE_SIZE_FT;
      const z1 = oz + (b.iz1 + 1) * TILE_SIZE_FT;
      const ex = x - Math.min(Math.max(x, x0), x1);
      const ez = z - Math.min(Math.max(z, z0), z1);
      const distance = Math.hypot(ex, ez);
      if (distance > SEAT_USE_RANGE_FT || (best && distance >= best.distance)) continue;
      const cx = (x0 + x1) / 2;
      const cz = (z0 + z1) / 2;
      const yaw = (rotation * Math.PI) / 2;
      const ax = [Math.cos(yaw), -Math.sin(yaw)]; // local +X
      const fw = [Math.sin(yaw), Math.cos(yaw)]; // local +Z: the front
      const toWorld = (lx: number, lz: number): [number, number] => [cx + ax[0] * lx + fw[0] * lz, cz + ax[1] * lx + fw[1] * lz];
      if (bedSpec) {
        // The nearer long side (local ±X), then edge sit, then lie down along the bed.
        const halfW = asset.footprint.w / 2;
        const side = (x - cx) * ax[0] + (z - cz) * ax[1] >= 0 ? 1 : -1;
        const standRaw = toWorld(side * (halfW + 1.0), 0);
        const safe = resolveCircleVsSolidTiles(world, standRaw[0], standRaw[1], r);
        const stand: [number, number] = [safe.x, safe.z];
        const edge = toWorld(side * Math.max(0.4, halfW - 0.75), 0);
        const lieAt = toWorld(0, bedSpec.rootZ);
        const faceIn = yaw - side * (Math.PI / 2);
        const faceOut = yaw + side * (Math.PI / 2);
        const k = (xz: [number, number], y: number, ky: number, pose: string, dur: number, lie = 0): Keyframe => ({ x: xz[0], z: xz[1], y, yaw: ky, pose, lie, dur });
        best = {
          assetId: asset.id,
          pose: 'lie',
          anchor: { ...t.occupiedBy },
          seat: lieAt,
          yaw,
          stand,
          rootY: LIE_ROOT(bedSpec.surfaceY),
          distance,
          path: [
            k(stand, 0, faceIn, 'stand', 0),
            k(stand, 0, nearestYaw(faceIn, faceOut), 'stand', 0.38),
            k(edge, SEAT_ROOT(bedSpec.surfaceY), faceOut, 'sit', 0.55),
            k(lieAt, LIE_ROOT(bedSpec.surfaceY), nearestYaw(faceOut, yaw), 'lie', 0.8, 1),
          ],
        };
        continue;
      }
      if (!spec) continue;
      // Slide along the seat toward her, within its span. She stands squarely in front of the seat point
      // (so sitting is one straight step back): the nearest clear spot along the seat, from STAND_OUT_FT in
      // to just clear of the seat's own collider (a coffee table in front), before any sideways push-out.
      const along0 = Math.max(-spec.spanFt, Math.min(spec.spanFt, (x - cx) * ax[0] + (z - cz) * ax[1]));
      const minOut = (asset.footprint.d / 2) * SOLID_COLLIDER_SCALE + r + 0.03 - spec.frontZ;
      const outs = [STAND_OUT_FT, (STAND_OUT_FT + minOut) / 2, minOut].filter((o) => o >= minOut - 1e-9);
      const alongs = [...new Set([along0, 0, spec.spanFt, -spec.spanFt, spec.spanFt / 2, -spec.spanFt / 2])].sort(
        (a, b) => Math.abs(a - along0) - Math.abs(b - along0)
      );
      let along = along0;
      let safe: { x: number; z: number } | null = null;
      for (const a of alongs) {
        for (const o of outs) {
          const px = cx + ax[0] * a + fw[0] * (spec.frontZ + o);
          const pz = cz + ax[1] * a + fw[1] * (spec.frontZ + o);
          if (!circleOverlapsSolidTiles(world, px, pz, r)) {
            along = a;
            safe = { x: px, z: pz };
            break;
          }
        }
        if (safe) break;
      }
      const sx = cx + ax[0] * along + fw[0] * spec.frontZ;
      const sz = cz + ax[1] * along + fw[1] * spec.frontZ;
      if (!safe) safe = resolveCircleVsSolidTiles(world, sx + fw[0] * STAND_OUT_FT, sz + fw[1] * STAND_OUT_FT, r);
      const seat: TileSeat = {
        assetId: asset.id,
        pose: 'sit',
        anchor: { ...t.occupiedBy },
        seat: [sx, sz],
        yaw,
        stand: [safe.x, safe.z],
        rootY: seatRoot(spec.seatY),
        distance,
        path: [],
      };
      seat.path = tileSeatPath(seat);
      best = seat;
    }
  }
  return best;
}

/** `to` unwrapped to within π of `from` (so a turn takes the short way round). */
function nearestYaw(from: number, to: number): number {
  let d = to - from;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return from + d;
}

/**
 * Door within reach: the nearest house door tile whose closed leaf (the door face, a DOOR_LEAF_THICK_FT slab
 * through the tile centre along its run) is within DOOR_USE_RANGE_FT of (x, z). Measured to the face, so
 * standing a tile back (~2 ft) still reaches it, open or closed.
 */
export const DOOR_USE_RANGE_FT = 2.25;
export function findTileDoor(world: WorldTiles, x: number, z: number): { tile: { ix: number; iz: number }; open: boolean; distance: number } | null {
  const [ox, oz] = world.origin;
  const c = world.worldToTile(x, z);
  let best: { tile: { ix: number; iz: number }; open: boolean; distance: number } | null = null;
  const reach = Math.ceil(DOOR_USE_RANGE_FT / TILE_SIZE_FT) + 1;
  for (let dz = -reach; dz <= reach; dz++) {
    for (let dx = -reach; dx <= reach; dx++) {
      const t = world.getTile(c.ix + dx, c.iz + dz);
      const asset = t?.wallId ? world.registry.byNumber(t.wallId) : undefined;
      if (!t || !asset || asset.openingTiles <= 1) continue;
      const x0 = ox + t.ix * TILE_SIZE_FT;
      const z0 = oz + t.iz * TILE_SIZE_FT;
      const half = DOOR_LEAF_THICK_FT / 2;
      const alongX = world.wallRunAt({ ix: t.ix, iz: t.iz }).alongX;
      // The leaf face: full tile along the run, leaf-thick across it.
      const fx0 = alongX ? x0 : x0 + TILE_SIZE_FT / 2 - half;
      const fx1 = alongX ? x0 + TILE_SIZE_FT : x0 + TILE_SIZE_FT / 2 + half;
      const fz0 = alongX ? z0 + TILE_SIZE_FT / 2 - half : z0;
      const fz1 = alongX ? z0 + TILE_SIZE_FT / 2 + half : z0 + TILE_SIZE_FT;
      const ex = x - Math.min(Math.max(x, fx0), fx1);
      const ez = z - Math.min(Math.max(z, fz0), fz1);
      const distance = Math.hypot(ex, ez);
      if (distance > DOOR_USE_RANGE_FT || (best && distance >= best.distance)) continue;
      best = { tile: { ix: t.ix, iz: t.iz }, open: world.isOpenAt(t.ix, t.iz), distance };
    }
  }
  return best;
}

/** The seat's front approach point: this far in front of the seat point (just off the cushion). */
export const SEAT_FRONT_FT = 0.9;
/** Shuffle speed (ft/s) along the front of a seat when she had to stand off to one side. */
const SHUFFLE_FT_S = 3;

/**
 * Walk-up / turn / sit keyframes for a seat (getting up plays them backwards). groundY: terrain there.
 * When the stand spot is off to one side (a coffee table in front), she first shuffles to the seat's front
 * approach point, so the last move into the seat is straight back, never across the arm or the back.
 */
export function tileSeatPath(seat: Omit<TileSeat, 'path'>, groundY = 0): Keyframe[] {
  const k = (xz: [number, number], y: number, yaw: number, pose: string, dur: number): Keyframe => ({ x: xz[0], z: xz[1], y, yaw, pose, lie: 0, dur });
  const fw: [number, number] = [Math.sin(seat.yaw), Math.cos(seat.yaw)];
  const ax: [number, number] = [Math.cos(seat.yaw), -Math.sin(seat.yaw)];
  const rel: [number, number] = [seat.stand[0] - seat.seat[0], seat.stand[1] - seat.seat[1]];
  const lateral = rel[0] * ax[0] + rel[1] * ax[1];
  const ahead = rel[0] * fw[0] + rel[1] * fw[1];
  if (Math.abs(lateral) > 0.2 || ahead < SEAT_FRONT_FT - 1e-6) {
    const front: [number, number] = [seat.seat[0] + fw[0] * SEAT_FRONT_FT, seat.seat[1] + fw[1] * SEAT_FRONT_FT];
    const dist = Math.hypot(front[0] - seat.stand[0], front[1] - seat.stand[1]);
    const moveYaw = dist > 1e-6 ? Math.atan2(front[0] - seat.stand[0], front[1] - seat.stand[1]) : seat.yaw + Math.PI;
    const turned = nearestYaw(moveYaw, seat.yaw);
    return [
      k(seat.stand, groundY, moveYaw, 'stand', 0),
      k(front, groundY, moveYaw, 'stand', Math.max(0.25, dist / SHUFFLE_FT_S)),
      k(front, groundY, turned, 'stand', 0.38),
      k(seat.seat, groundY + seat.rootY, turned, 'sit', 0.5),
    ];
  }
  const face = seat.yaw + Math.PI;
  let turn = seat.yaw - face;
  while (turn > Math.PI) turn -= Math.PI * 2;
  while (turn < -Math.PI) turn += Math.PI * 2;
  return [k(seat.stand, groundY, face, 'stand', 0), k(seat.stand, groundY, face + turn, 'stand', 0.38), k(seat.seat, groundY + seat.rootY, seat.yaw, 'sit', 0.6)];
}
