/**
 * interact_use tiles (benches today; sofas, chairs and beds later): solid when walked into, usable from
 * next to them. Pure geometry here; BuilderController starts the sit activity on E.
 *
 * Bench mesh (tileMeshes.ts): long side along local X, back toward local −Z, seat top 1.43 ft up, so its
 * front faces local +Z, i.e. (sin θ, cos θ) for rotation θ = rotation × 90°.
 */
import type { Keyframe } from '../furnitureCollision';
import type { Rotation } from '../../types/worldTiles';
import { resolveCircleVsSolidTiles } from './placement';
import { objectTileBounds } from './tileColliders';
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
const SEAT_ROOT = (seatY: number) => seatY - 1.34;
const LIE_ROOT = (surfaceY: number) => surfaceY + 0.33;

/** She can use a seat when her centre is this close to its footprint (feet). */
export const SEAT_USE_RANGE_FT = 1.6;
/** Where she stands to sit / gets up to: this far in front of the seat line (clears the 0.9 collider). */
const STAND_OUT_FT = 1.9;
/** Avatar root offset for a seat height (matches lifeActions SEAT_ROOT). */
const seatRoot = (seatY: number) => seatY - 1.34;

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
      // Slide along the seat toward her, within its span.
      const along = Math.max(-spec.spanFt, Math.min(spec.spanFt, (x - cx) * ax[0] + (z - cz) * ax[1]));
      const sx = cx + ax[0] * along + fw[0] * spec.frontZ;
      const sz = cz + ax[1] * along + fw[1] * spec.frontZ;
      const standRaw: [number, number] = [sx + fw[0] * STAND_OUT_FT, sz + fw[1] * STAND_OUT_FT];
      const safe = resolveCircleVsSolidTiles(world, standRaw[0], standRaw[1], r);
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

/** Door within reach: the nearest house door tile whose square is within DOOR_USE_RANGE_FT of (x, z). */
export const DOOR_USE_RANGE_FT = 1.4;
export function findTileDoor(world: WorldTiles, x: number, z: number): { tile: { ix: number; iz: number }; open: boolean; distance: number } | null {
  const [ox, oz] = world.origin;
  const c = world.worldToTile(x, z);
  let best: { tile: { ix: number; iz: number }; open: boolean; distance: number } | null = null;
  for (let dz = -2; dz <= 2; dz++) {
    for (let dx = -2; dx <= 2; dx++) {
      const t = world.getTile(c.ix + dx, c.iz + dz);
      const asset = t?.wallId ? world.registry.byNumber(t.wallId) : undefined;
      if (!t || !asset || asset.openingTiles <= 1) continue;
      const x0 = ox + t.ix * TILE_SIZE_FT;
      const z0 = oz + t.iz * TILE_SIZE_FT;
      const ex = x - Math.min(Math.max(x, x0), x0 + TILE_SIZE_FT);
      const ez = z - Math.min(Math.max(z, z0), z0 + TILE_SIZE_FT);
      const distance = Math.hypot(ex, ez);
      if (distance > DOOR_USE_RANGE_FT || (best && distance >= best.distance)) continue;
      best = { tile: { ix: t.ix, iz: t.iz }, open: world.isOpenAt(t.ix, t.iz), distance };
    }
  }
  return best;
}

/** Walk-up / turn / sit keyframes for a seat (getting up plays them backwards). groundY: terrain there. */
export function tileSeatPath(seat: Omit<TileSeat, 'path'>, groundY = 0): Keyframe[] {
  const face = seat.yaw + Math.PI;
  const k = (xz: [number, number], y: number, yaw: number, pose: string, dur: number): Keyframe => ({ x: xz[0], z: xz[1], y, yaw, pose, lie: 0, dur });
  let turn = seat.yaw - face;
  while (turn > Math.PI) turn -= Math.PI * 2;
  while (turn < -Math.PI) turn += Math.PI * 2;
  return [k(seat.stand, groundY, face, 'stand', 0), k(seat.stand, groundY, face + turn, 'stand', 0.38), k(seat.seat, groundY + seat.rootY, seat.yaw, 'sit', 0.6)];
}
