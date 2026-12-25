/**
 * The one shape of downtown's ground (feet). Streets, curbs, ramps, lawns and hills are all drawn from it, and
 * people, cars and the camera stand on it. Sizes come from the street and parking standards: a 6 in curb with a 6 in
 * top, a 24 in gutter pan at 1:12, 2% falls that carry rain to the gutter, 1:12 crossing ramps with 1:10 flares.
 * The lot, shop floors and house pads stay level at 0, so everything built on them fits.
 */
import street from '../../../assets/standards/street_standards.json';
import parking from '../../../assets/standards/parking_standards.json';

const C = street.civil.curb_gutter, R = parking.curb_ramps;
export const CURB_FT = C.curb_h_in / 12, CURB_TOP_FT = C.curb_top_in / 12, GUTTER_FT = C.gutter_in / 12, PAN_SLOPE = 1 / 12;
export const JOINT_FT = parking.sidewalks.joints_ft, SECTION_FT = C.len_ft;
export const WALK_FT = 8;
/** Walks fall 2% toward the street. */
export const WALK_FALL = parking.sidewalks.cross_slope_max;
export const CROWN = 0.02;
const EDGE_Y = -WALK_FT * WALK_FALL;
/** Lowest line of the gutter, at the foot of the curb. */
export const GUTTER_Y = EDGE_Y - CURB_FT;

export interface Box { x0: number; x1: number; z0: number; z1: number }
/** Curb lines: the outside of the ring of streets and the block inside it, with rounded corners. */
export const CURB_OUT: Box & { r: number } = { x0: 104, x1: 336, z0: -36, z1: 137, r: 12 };
export const CURB_IN: Box & { r: number } = { x0: 126, x1: 314, z0: -14, z1: 97, r: 8 };

/** Places where the curb drops to the street: the crossing, and the drive into the fuel stop. */
export const DIPS = [
  { id: 'crossing', x: 212, half: 5, north: true, south: true, run: R.running_slope_max, flare: R.flare_slope_max },
  { id: 'garage drive', x: 116.4, half: 7, north: false, south: true, run: 0.09, flare: 0.1 },
  { id: 'fuel drive', x: 304, half: 8, north: false, south: true, run: 0.1, flare: 0.1 },
] as const;

const sd = (x: number, z: number, b: Box & { r: number }): number => {
  const qx = Math.abs(x - (b.x0 + b.x1) / 2) - (b.x1 - b.x0) / 2 + b.r, qz = Math.abs(z - (b.z0 + b.z1) / 2) - (b.z1 - b.z0) / 2 + b.r;
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - b.r;
};
/** Feet from the nearest curb: positive on the street, negative behind the curb. */
export const curbDist = (x: number, z: number): number => Math.min(-sd(x, z, CURB_OUT), sd(x, z, CURB_IN));

/** Street surface `d` feet out from the curb: gutter pan, then a crown that sheds rain. */
export const roadY = (d: number): number => GUTTER_Y + (d < GUTTER_FT ? d * PAN_SLOPE : GUTTER_FT * PAN_SLOPE + (d - GUTTER_FT) * CROWN);

/** Walk surface `t` feet behind the curb line, dropped at ramps. */
export function walkY(x: number, z: number, t: number): number {
  let y = t < WALK_FT ? EDGE_Y + t * WALK_FALL : 0;
  for (const d of DIPS) if ((d.north && z <= 97.7 && z > 82) || (d.south && z >= 136.3 && z < 152)) y = Math.min(y, GUTTER_Y + Math.max(0, t) * d.run + Math.max(0, Math.abs(x - d.x) - d.half) * d.flare);
  // The yard's two drives cross the outside walk of Central Avenue.
  if (x > 335 && x < 352) for (const c of YARD_DRIVES) y = Math.min(y, GUTTER_Y + Math.max(0, t) * 0.1 + Math.max(0, Math.abs(z - c) - 9) * 0.12);
  return y;
}
/** Where work vehicles leave the yard, and where they come back in. */
export const YARD_DRIVES = [30, 72] as const;

/** Mounds and rises inside the block: x, z, half-width, half-depth, height. None touches the lot, a house pad, a garden path or a walk. */
export const RISES: readonly (readonly [number, number, number, number, number])[] = [
  [232, 46, 9.5, 11, 2.3], [264, 44, 13, 9.5, 2.9], [295, 47, 8.5, 12, 2.5], [276, 37, 9, 3, 0.8], [228, 70, 5.5, 9, 0.9], [297, 70, 6.5, 8, 1.2],
  [186, 14, 3.9, 17, 0.8], [239.8, 14, 3.7, 17, 0.9], [298, 12, 7.5, 17, 1.5], [215, 60, 6.4, 26, 1.0],
  [147, 68, 12, 14, 2.1], [148, 35.4, 13, 4.5, 0.9],
];
const smooth = (u: number) => { const t = Math.min(1, Math.max(0, u)); return t * t * (3 - 2 * t); };
/** Level town, including the shops' yards. */
export const TOWN_FLAT: Box = { x0: 96, x1: 344, z0: -44, z1: 172 };
/** Level shelves cut into the hill north of Oak Street, each with a rock face to the south and grass banks on the other sides. */
export const SHELVES: readonly (Box & { y: number })[] = [
  { x0: 152, x1: 288, z0: -104, z1: -59, y: 10 }, { x0: 172, x1: 270, z0: -148, z1: -105, y: 20 }, { x0: 194, x1: 246, z0: -178, z1: -149.5, y: 30 },
];
/** Width of a rock face and of a grass bank (ft). */
export const FACE_FT = 1.3, BANK_FT = 27;
/** The city works yard east of Central Avenue. */
export const YARD: Box = { x0: 344, x1: 412, z0: 8, z1: 86 };
/** The concrete waterway that takes the town's rain: half-widths of its floor and top, depth, and water level. */
export const WATERWAY = { x0: 64, x1: 376, z: 198, floor: 4, top: 14.5, y: -7, water: -6.55 } as const;
/** Height of the channel's concrete, or null outside it. A shallow groove down the middle carries dry-weather flow. */
export function channelY(x: number, z: number): number | null {
  const W = WATERWAY, d = Math.abs(z - W.z);
  if (x < W.x0 || x > W.x1 || d > W.top) return null;
  return d <= W.floor ? W.y + 0.04 * d : W.y + 0.16 + ((d - W.floor) / (W.top - W.floor)) * (0.1 - W.y - 0.16);
}
/** Lawns inside the block and the hills around town. */
export function landY(x: number, z: number): number {
  const c = channelY(x, z);
  return c ?? hillY(x, z);
}
function hillY(x: number, z: number): number {
  let y = rawLandY(x, z);
  // The banks beside the waterway are level with its edge.
  const W = WATERWAY, w = Math.hypot(Math.max(W.x0 - x, x - W.x1, 0) / 24, Math.max(0, Math.abs(z - W.z) - W.top - 3) / (z < W.z ? 8.5 : 24));
  if (w < 1) y = 0.1 + (y - 0.1) * smooth(w);
  for (const s of SHELVES) {
    const u = Math.hypot(Math.max(s.x0 - x, x - s.x1, 0) / BANK_FT, Math.max(s.z0 - z, 0) / BANK_FT, Math.max(z - s.z1, 0) / FACE_FT);
    if (u < 1) y += (s.y - y) * (1 - smooth(u));
  }
  const u = Math.hypot(Math.max(YARD.x0 - x, x - YARD.x1, 0) / 30, Math.max(YARD.z0 - z, z - YARD.z1, 0) / 30);
  return u < 1 ? y * smooth(u) : y;
}
/** Too steep to stand on: which way is down, or null. */
export function tooSteep(x: number, z: number): { x: number; z: number } | null {
  if (z > -46 || z < -190) return null;
  const e = 0.12, gx = (landY(x + e, z) - landY(x - e, z)) / (2 * e), gz = (landY(x, z + e) - landY(x, z - e)) / (2 * e), g = Math.hypot(gx, gz);
  return g > 1.25 ? { x: -gx / g, z: -gz / g } : null;
}
function rawLandY(x: number, z: number): number {
  const D = sd(x, z, { ...TOWN_FLAT, r: 0 });
  if (D > 0) {
    const roll = 11 + 6 * Math.sin(x * 0.021 + 1.3) * Math.cos(z * 0.017 + 0.4) + 4 * Math.sin(x * 0.043 + z * 0.031) + 1.6 * Math.sin(x * 0.09 - z * 0.07);
    return smooth((D - 2) / 120) * roll + 0.045 * Math.max(0, D - 40) + 0.35 * smooth(D / 14) * (1 + Math.sin(x * 0.16 + z * 0.13));
  }
  let y = 0;
  for (const [cx, cz, rx, rz, h] of RISES) { const u = ((x - cx) / rx) ** 2 + ((z - cz) / rz) ** 2; if (u < 1) y += h * (1 - u) ** 2; }
  return y;
}

/** How far out from the curb a foot or tyre eases down it (the drawn curb face is upright). */
const EASE_FT = 0.6;
/** Height people and tyres stand at. */
export function surfaceY(x: number, z: number): number {
  const d = curbDist(x, z);
  if (d >= EASE_FT) return roadY(d);
  if (d > 0) { const top = walkY(x, z, 0); return top + (roadY(EASE_FT) - top) * smooth(d / EASE_FT); }
  return -d < WALK_FT ? walkY(x, z, -d) : Math.abs(walkY(x, z, -d)) > 1e-6 ? walkY(x, z, -d) : landY(x, z);
}

/** The same ground for tyres, which meet the curb's upright face instead of easing down it. */
export function tyreY(x: number, z: number): number {
  const d = curbDist(x, z);
  if (d <= 0 || d >= EASE_FT) return surfaceY(x, z);
  const top = walkY(x, z, 0);
  return top + (roadY(d) - top) * smooth(d / 0.1);
}

/** How a car sits: mean height and tilt under its four wheels. */
export function carStance(x: number, z: number, yaw: number, halfBase = 4.7, halfTrack = 2.6): { y: number; pitch: number; roll: number } {
  const s = Math.sin(yaw), c = Math.cos(yaw), at = (f: number, l: number) => surfaceY(x + s * f + c * l, z + c * f - s * l);
  const fl = at(halfBase, halfTrack), fr = at(halfBase, -halfTrack), rl = at(-halfBase, halfTrack), rr = at(-halfBase, -halfTrack);
  return { y: (fl + fr + rl + rr) / 4, pitch: -Math.atan2((fl + fr - rl - rr) / 2, halfBase * 2), roll: Math.atan2((fl + rl - fr - rr) / 2, halfTrack * 2) };
}

/** Storm drains in the gutter: x, z of the curb line and the direction out into the street. */
export const DRAINS: readonly { x: number; z: number; nx: number; nz: number }[] = [
  { x: 199, z: 97, nx: 0, nz: 1 }, { x: 140, z: 97, nx: 0, nz: 1 }, { x: 274, z: 97, nx: 0, nz: 1 },
  { x: 199, z: 137, nx: 0, nz: -1 }, { x: 134.5, z: 137, nx: 0, nz: -1 }, { x: 248, z: 137, nx: 0, nz: -1 },
  { x: 220, z: -14, nx: 0, nz: -1 }, { x: 220, z: -36, nx: 0, nz: 1 }, { x: 126, z: 40, nx: -1, nz: 0 }, { x: 314, z: 40, nx: 1, nz: 0 }, { x: 104, z: 40, nx: 1, nz: 0 }, { x: 336, z: 40, nx: -1, nz: 0 },
];
