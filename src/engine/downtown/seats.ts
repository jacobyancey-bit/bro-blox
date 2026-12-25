/** Sitting on real furniture: chairs, sofas and benches (beds: on the edge). Seat heights are measured on the models. */
import { getInteractiveAssetSpec } from '../../data/assets';
import type { SolidPiece } from '../assetCollision';
import type { Keyframe } from '../furnitureCollision';
import { seatRootY } from '../avatarPoseRig';
import { tileSeatPath } from '../worldTiles/tileSeats';

/** [seat top, how far in front of the middle she sits, how far along it she may sit] in feet; side = sits on the long edge. */
const SEATS: Readonly<Record<string, readonly [number, number, number, 'side'?]>> = {
  furn_rocking_chair_mod: [1.77, 0.1, 0],
  cc0_sofa_beige: [1.92, 0.5, 2.2], cc0_barrel_chair: [1.64, 0.3, 0], cc0_bean_bag: [1.12, 0.45, 0], cc0_directors_chair: [1.54, 0.05, 0],
  cc0_sofa_carved: [1.33, 0.35, 1.7], cc0_sofa_chesterfield: [1.57, 0.4, 2], cc0_armchair_wood: [1.64, 0.1, 0], cc0_loveseat_blue: [1.56, 0.4, 1.2],
  cc0_recliner: [1.74, 0.45, 0], cc0_gaming_chair: [1.7, 0.2, 0], cc0_chair_painted: [1.47, 0.05, 0], cc0_ladder_chair: [1.46, 0.05, 0],
  cc0_papasan: [1.45, 0.4, 0], cc0_chaise_velvet: [1.5, 0.3, 1.2], cc0_wingback: [1.72, 0.4, 0], cc0_park_bench: [1.48, 0.1, 1.4],
  home_chair_dining: [1.62, 0.05, 0], home_bench_bed: [1.5, 0, 1.2], home_bench_shoe: [1.5, 0, 0.8],
  kit_chair_dining: [1.5, 0.05, 0], liv_sofa_loveseat: [1.0, 0.4, 1.3], liv_armchair_cozy: [1.55, 0.3, 0], ext_bench_park: [1.5, 0.1, 1.3], furn_office_chair_mod: [1.65, 0.1, 0],
  bed_double_cozy: [1.83, 0, 1.6, 'side'], bed_single_cozy: [1.83, 0, 1.6, 'side'], cc0_bed_gothic: [1.55, 0, 1.6, 'side'], cc0_sleigh_bed: [1.88, 0, 1.6, 'side'], home_bed_queen: [2.36, 0, 1.6, 'side'],
};
export const SEAT_IDS = Object.keys(SEATS);
/** She can sit when her middle is this close to the edge of the furniture (ft). */
export const SEAT_RANGE_FT = 2;

export interface SeatSpot { specId: string; name: string; seat: [number, number]; yaw: number; stand: [number, number]; rootY: number; path: Keyframe[]; distance: number }

/** The nearest free seat, with a clear spot in front to sit down from. `blocked` says whether a standing person would hit something. */
export function findSeat(pieces: readonly SolidPiece[], x: number, z: number, blocked: (x: number, z: number) => boolean): SeatSpot | null {
  let best = null as SeatSpot | null;
  for (const p of pieces) {
    const s = SEATS[p.specId];
    if (!s) continue;
    const spec = getInteractiveAssetSpec(p.specId);
    if (!spec) continue;
    const c = Math.cos(p.rotationY), n = Math.sin(p.rotationY), dx = x - p.position[0], dz = z - p.position[2];
    const lx = dx * c - dz * n, lz = dx * n + dz * c, hx = spec.footprintFt[0] / 2, hz = spec.footprintFt[1] / 2;
    const distance = Math.hypot(Math.max(0, Math.abs(lx) - hx), Math.max(0, Math.abs(lz) - hz));
    if (distance > SEAT_RANGE_FT || (best && distance >= best.distance)) continue;
    const [seatY, ahead0, span, side] = s, k = lx >= 0 ? 1 : -1;
    const want = Math.max(-span, Math.min(span, side ? lz : lx));
    // Forward in the item's own axes: +z, or out over the nearer long edge of a bed.
    const fw = side ? ([k, 0] as const) : ([0, 1] as const), deep = side ? hx : hz, sit = side ? hx - 0.75 : ahead0;
    const world = (a: number, f: number): [number, number] => {
      const px = side ? fw[0] * f : a, pz = side ? a : f;
      return [p.position[0] + px * c + pz * n, p.position[2] - px * n + pz * c];
    };
    const yaw = p.rotationY + (side ? (k * Math.PI) / 2 : 0), rootY = p.position[1] + seatRootY(seatY);
    const done = (seat: [number, number], stand: [number, number], path: Keyframe[]) => { best = { specId: p.specId, name: spec.name, seat, yaw, stand, rootY, path, distance }; };
    const spots = [...new Set([want, 0, span / 2, -span / 2, span, -span])];
    const front = spots.flatMap((a) => [1.75, 1.35, 1].map((o) => ({ a, stand: world(a, deep + o) }))).find((q) => !blocked(q.stand[0], q.stand[1]));
    if (front) {
      const seat = world(front.a, sit);
      done(seat, front.stand, tileSeatPath({ assetId: p.specId, pose: 'sit', anchor: { ix: 0, iz: 0 }, seat, yaw, stand: front.stand, rootY, distance }));
      continue;
    }
    // A table in front: turn on the spot and slide in, from where she is or from beside the chair.
    const here: [number, number] = [x, z], beside = side || span > 0 ? [] : [k, -k].map((q) => world(q * (hx + 1), sit));
    const ahead = side ? lx * k : lz;
    const stand = [...beside, ...(ahead > sit - 0.6 ? [here] : [])].find((q) => q === here || !blocked(q[0], q[1]));
    if (!stand) continue;
    const seat = world(want, sit), key = (q: [number, number], y: number, pose: string, dur: number): Keyframe => ({ x: q[0], z: q[1], y, yaw, pose, lie: 0, dur });
    done(seat, stand, [key(stand, 0, 'stand', 0), key(stand, 0, 'stand', 0.3), key(seat, rootY, 'sit', 0.6)]);
  }
  return best;
}
