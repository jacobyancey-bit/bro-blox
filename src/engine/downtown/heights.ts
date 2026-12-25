/** Getting up high: ladders fixed to the hillside, the ladder the player carries, and climbing itself. */
import { SHELVES, surfaceY } from './ground';
import { SHOPS, SHOP_DEPTH_FT, SHOP_FRONT_Z } from './layout';

export const RUNG_FT = 1, CLIMB_FTPS = 2.7, OVER_TOP_FT = 3, MAX_REACH_FT = 13, FOLDED_FT = 9;
/** `yaw` is the way a climber faces (into the wall). `run` is how far the foot stands out from the top. */
export interface Ladder { id: string; x: number; z: number; yaw: number; y0: number; y1: number; run: number; mine?: boolean }
const fixed = (id: string, x: number, shelf: number): Ladder => {
  const s = SHELVES[shelf], z = s.z1 + 2.35;
  return { id, x, z, yaw: Math.PI, y0: surfaceY(x, z), y1: s.y, run: 1.7 };
};
/** One ladder up each rock face, and one at the back of the café up to the shop roofs. */
export const LADDERS: readonly Ladder[] = [
  fixed('face1_west', 176, 0), fixed('face1_east', 262, 0), fixed('face2', 222, 1), fixed('face3', 220, 2),
  { id: 'roof', x: 172, z: SHOP_FRONT_Z + SHOP_DEPTH_FT + 1.75, yaw: Math.PI, y0: 0, y1: 8.55, run: 1.1 },
];
/** Marked places to jump down: a leaf pile waits below. */
export const DROPS = [{ x: 206, shelf: 0 }, { x: 248, shelf: 1 }].map(({ x, shelf }) => ({ x, z: SHELVES[shelf].z1, y: SHELVES[shelf].y, pileZ: SHELVES[shelf].z1 + 4.6 }));

export const ROOF_Y = 8.5;
/** Flat shop roofs carry people who are already up there. */
export const roofUnder = (x: number, z: number, feetY: number): number | null =>
  feetY > ROOF_Y - 0.9 && SHOPS.some((s) => x > s.x0 - 0.3 && x < s.x0 + s.modules * 4 + 0.3 && z > SHOP_FRONT_Z - 0.3 && z < SHOP_FRONT_Z + SHOP_DEPTH_FT + 0.3) ? ROOF_Y : null;

// ── The ladder you carry ──
export type LadderPlace = 'ground' | 'hands' | 'car' | 'leaning';
export const carried: { place: LadderPlace; x: number; z: number; yaw: number; lean: Ladder | null } = { place: 'ground', x: 168, z: 91.4, yaw: Math.PI / 2, lean: null };
/** Something straight ahead to lean on: a rock face or the back or side of a shop. Set at the safe slope, one foot out for every four up. */
export function leanSpot(x: number, z: number, yaw: number): Ladder | null {
  const y0 = surfaceY(x, z);
  for (const s of SHELVES) {
    if (x < s.x0 + 2 || x > s.x1 - 2 || z < s.z1 + 1 || z > s.z1 + 7.5 || Math.cos(yaw) > -0.5) continue;
    const H = s.y - y0; if (H < 3 || H > MAX_REACH_FT) continue;
    const run = Math.max(1.5, H / 4), fz = s.z1 + 0.65 + run;
    return { id: 'mine', mine: true, x, z: fz, yaw: Math.PI, y0: surfaceY(x, fz), y1: s.y, run };
  }
  for (const s of SHOPS) {
    const x0 = s.x0, x1 = s.x0 + s.modules * 4, zb = SHOP_FRONT_Z + SHOP_DEPTH_FT, run = 2.2;
    if (x > x0 + 1 && x < x1 - 1 && z > zb && z < zb + 7 && Math.cos(yaw) < -0.5) return { id: 'mine', mine: true, x, z: zb + 0.4 + run, yaw: Math.PI, y0: surfaceY(x, zb + run), y1: ROOF_Y + 0.05, run };
  }
  return null;
}
export const ladders = (): readonly Ladder[] => (carried.place === 'leaning' && carried.lean ? [...LADDERS, carried.lean] : LADDERS);

// ── Climbing ──
interface Climb { on: Ladder | null; up: number; phase: 'mount' | 'rungs' | 'over' | 'back' | 'off'; t: number; from: { x: number; y: number; z: number; yaw: number }; climbed: boolean }
export const climb: Climb = { on: null, up: 0, phase: 'mount', t: 0, from: { x: 0, y: 0, z: 0, yaw: 0 }, climbed: false };
const STAND_OFF = 0.62;
const pose = (l: Ladder, up: number) => { const H = l.y1 - l.y0, k = up / H, s = Math.sin(l.yaw), c = Math.cos(l.yaw), d = l.run * k - STAND_OFF; return { x: l.x + s * d, y: l.y0 + up, z: l.z + c * d, yaw: l.yaw }; };
const landing = (l: Ladder) => ({ x: l.x + Math.sin(l.yaw) * (l.run + 2.4), y: l.y1, z: l.z + Math.cos(l.yaw) * (l.run + 2.4), yaw: l.yaw });
/** The ladder in reach, and from which end. */
export function ladderNear(x: number, y: number, z: number): { l: Ladder; top: boolean } | null {
  for (const l of ladders()) {
    if (Math.abs(y - l.y0) < 1.5 && Math.hypot(l.x - x, l.z - z) < 3) return { l, top: false };
    const t = landing(l); if (Math.abs(y - l.y1) < 1.5 && Math.hypot(t.x - x, t.z - z) < 3.4) return { l, top: true };
  }
  return null;
}
export function startClimb(l: Ladder, top: boolean, x: number, y: number, z: number, yaw: number): void { climb.on = l; climb.up = top ? l.y1 - l.y0 : 0; climb.phase = top ? 'back' : 'mount'; climb.t = 0; climb.from = { x, y, z, yaw }; climb.climbed = false; }
const ease = (t: number) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };
const mix = (a: { x: number; y: number; z: number; yaw: number }, b: typeof a, k: number) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, yaw: a.yaw + Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw)) * k });
/** One frame on the ladder. `dir`: 1 up, -1 down. Returns where the feet are and how far the hands hold on (0 to 1). */
export function stepClimb(dt: number, dir: number, letGo: boolean): { x: number; y: number; z: number; yaw: number; grip: number } | null {
  const l = climb.on; if (!l) return null;
  const H = l.y1 - l.y0; climb.t += dt;
  if (climb.phase === 'mount' || climb.phase === 'back') {
    const T = climb.phase === 'back' ? 0.95 : 0.4, k = ease(climb.t / T);
    if (climb.t >= T) { climb.phase = 'rungs'; climb.t = 0; }
    return { ...mix(climb.from, pose(l, climb.up), k), grip: ease((climb.t / T - 0.4) * 1.8) };
  }
  if (climb.phase === 'rungs') {
    if (letGo) { climb.on = null; return null; }
    climb.up += dir * CLIMB_FTPS * (dir < 0 ? 1.15 : 1) * dt;
    if (climb.up >= H) { climb.up = H; climb.phase = 'over'; climb.t = 0; climb.climbed = true; }
    else if (climb.up <= 0) { climb.up = 0; if (dir < 0) { climb.on = null; return { ...pose(l, 0), grip: 0 }; } }
    return { ...pose(l, climb.up), grip: 1 };
  }
  const T = 0.7, k = ease(climb.t / T), p = mix(pose(l, H), landing(l), k);
  if (climb.t >= T) climb.on = null;
  return { ...p, y: p.y + Math.sin(k * Math.PI) * 0.12, grip: 1 - ease(climb.t / 0.4) };
}

export interface HeightRule { id: string; rule: string; how: string }
export const HEIGHT_RULES: readonly HeightRule[] = [
  { id: 'H1', rule: 'High places are reached by climbing.', how: 'Rock faces are too steep to walk up. Use a ladder, or walk round by the grassy banks at the sides.' },
  { id: 'H2', rule: 'Every rock face has a ladder.', how: 'E at the foot or the top gets on. W climbs, S climbs down, Space lets go.' },
  { id: 'H3', rule: 'Your ladder goes where you go.', how: 'H picks it up, puts it on your car, takes it off, and leans it on a rock face or a shop up to 13 feet high.' },
  { id: 'H4', rule: 'Ladders stand safely.', how: 'One foot out for every four feet up, and three feet of rail above the top to hold on to.' },
  { id: 'H5', rule: 'Jump down only at the leaf piles.', how: 'Orange posts mark the drop-offs. You can step off anywhere, but the pile makes it a soft landing.' },
];
