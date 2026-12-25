/**
 * Every wheel on its own spring. The body floats on four corners (up/down, nose, lean) and each wheel moves up and down
 * by itself between the road and its spring, on a tyre whose stiffness is the air in it. A wheel that meets a curb climbs
 * it alone; the other three stay on the road until they get there. Weight moves between the wheels as the car speeds up,
 * brakes and turns, and that weight, the tyre pressure and the tilt of each wheel (camber) set how well it grips.
 * Feet, pounds, seconds. x is left, z is forward, wheels run front left, front right, rear left, rear right.
 */
import { vehicleSpec, type VehicleSpec } from './vehicleRatings';

export type Four<T> = [T, T, T, T];
export type SpringSet = 'comfort' | 'standard' | 'sport';
/** What the owner can set in the garage: air in each tyre (psi), wheel tilt front and rear (degrees, minus = top leans in), springs. */
export interface WheelSetup { psi: Four<number>; camberFront: number; camberRear: number; springs: SpringSet }
export const PSI_MIN = 0, PSI_MAX = 50, CAMBER_MIN = -8, CAMBER_MAX = 4;
export const WHEEL_NAMES: Four<string> = ['Front left', 'Front right', 'Rear left', 'Rear right'];

const G = 32.174;
/** Tyre stiffness in pounds per foot for each psi, on top of what the sidewall holds by itself. */
const TYRE_PER_PSI = 400, SIDEWALL = 2400;
/** Air gap between the road and the rim: past this the rim itself hits (ft). */
export const RIM_FT = 0.3;
const BUMP = 0.3, DROOP = 0.36, STOP = 60000;

export interface SuspensionSpec { mass: number; hx: number; zf: number; zr: number; cg: number; r: number; unsprung: number; rest: Four<number>; spring: Four<number>; damp: Four<number>; bar: [number, number]; pitchI: number; rollI: number; driven: Four<number>; psi: number; camber: [number, number] }
/** How fast the body bobs on its springs (times a second): soft family cars 1.2, sports cars near 2. */
const bob = (s: VehicleSpec) => Math.min(2.1, Math.max(1.1, 1.15 + (s.tyreGrip - 0.84) * 3.2));
const SETS: Record<SpringSet, { k: number; c: number; bar: number }> = { comfort: { k: 0.78, c: 0.26, bar: 0.7 }, standard: { k: 1, c: 0.36, bar: 1 }, sport: { k: 1.55, c: 0.5, bar: 1.9 } };
/** The door-sticker pressure for a car: heavier cars carry a little more. */
export const doorPsi = (id: string): number => { const s = vehicleSpec(id); return s ? Math.round(Math.min(42, Math.max(30, 32 + (s.weightLb - 3300) / 220))) : 33; };
export const factorySetup = (id: string): WheelSetup => { const p = doorPsi(id), sporty = (vehicleSpec(id)?.tyreGrip ?? 0.88) >= 0.98; return { psi: [p, p, p, p], camberFront: sporty ? -1.4 : -0.6, camberRear: sporty ? -1.6 : -1, springs: 'standard' }; };

export function suspensionFor(id: string, setup: WheelSetup, wheels?: { x: number; zf: number; zr: number; r: number }): SuspensionSpec | null {
  const s = vehicleSpec(id);
  if (!s || s.trackIn <= 0) return null;
  const hx = wheels?.x ?? s.trackIn / 24, zf = wheels?.zf ?? s.wheelbaseIn / 24, zr = wheels?.zr ?? -s.wheelbaseIn / 24, r = wheels?.r ?? 1.08;
  const q = SETS[setup.springs], unsprung = 85 / G, mass = s.weightLb / G - 4 * unsprung, corner = mass / 4, w = 2 * Math.PI * bob(s) * Math.sqrt(q.k);
  const k = corner * w * w, c = 2 * q.c * Math.sqrt(k * corner), rest = s.weightLb / 4, front = /^front/.test(s.drive), all = /^all/.test(s.drive);
  return { mass, hx, zf, zr, cg: s.cgIn / 12, r, unsprung, rest: [rest, rest, rest, rest], spring: [k, k, k, k], damp: [c, c, c, c], bar: [k * 0.45 * q.bar, k * 0.3 * q.bar], pitchI: mass * ((zf - zr) * 0.47) ** 2, rollI: mass * (hx * 0.85) ** 2, driven: all ? [1, 1, 1, 1] : front ? [1, 1, 0, 0] : [0, 0, 1, 1], psi: doorPsi(id), camber: [setup.camberFront, setup.camberRear] };
}

export interface Rig {
  y: number; vy: number; pitch: number; vp: number; roll: number; vr: number;
  /** Bottom of each wheel when round, its speed, the load on it (lb), how far the tyre is pressed in (ft), its tilt to the road (deg). */
  w: Four<number>; vw: Four<number>; load: Four<number>; press: Four<number>; camber: Four<number>;
  /** Ground under each wheel, as a round tyre feels it. */
  ground: Four<number>;
  /** Hardest rim hit since last read, ft/s. */
  rim: Four<number>;
  ready: boolean;
}
export const newRig = (): Rig => ({ y: 0, vy: 0, pitch: 0, vp: 0, roll: 0, vr: 0, w: [0, 0, 0, 0], vw: [0, 0, 0, 0], load: [0, 0, 0, 0], press: [0, 0, 0, 0], camber: [0, 0, 0, 0], ground: [0, 0, 0, 0], rim: [0, 0, 0, 0], ready: false });

const REACH = [-0.94, -0.8, -0.6, -0.35, 0, 0.35, 0.6, 0.8, 0.94];
/** The height a round wheel rests at over uneven ground: a curb lifts it before its middle gets there. */
export function wheelGround(at: (x: number, z: number) => number, x: number, z: number, dx: number, dz: number, r: number): number {
  let y = -Infinity;
  for (const q of REACH) y = Math.max(y, at(x + dx * q * r, z + dz * q * r) - r * (1 - Math.sqrt(1 - q * q)));
  return y;
}
const tyre = (psi: number) => SIDEWALL + TYRE_PER_PSI * Math.max(0, psi);

/** Grip of one tyre against a perfect one: right air, right tilt. `side` cornering, else braking and pulling. */
export function tyreGrip(psi: number, want: number, camber: number, side: boolean): number {
  const p = psi / want - 1, air = p < 0 ? 1 - 0.95 * p * p : 1 - 0.7 * p * p;
  return Math.max(0.3, air) * Math.max(0.55, side ? 1 - 0.011 * (camber + 1.2) ** 2 : 1 - 0.007 * camber * camber);
}

export interface RigInput { x: number; z: number; yaw: number; /** Pulls on the body: forward and to the left (ft/s²). */ along: number; side: number; speed: number; at: (x: number, z: number) => number }
export interface RigResult { /** Against this car's best: turning, braking and pulling away. */ corner: number; brake: number; pull: number; /** Front against rear grip: below 1 it runs wide, above 1 the tail steps out. */ balance: number; /** Push back from climbing (ft/s², against the way it rolls). */ climb: number; /** Drift of the steering from uneven air or tilt (rad). */ wander: number; /** Rolling drag against normal. */ drag: number }

const wheelX = (s: SuspensionSpec, i: number) => (i % 2 ? -s.hx : s.hx), wheelZ = (s: SuspensionSpec, i: number) => (i < 2 ? s.zf : s.zr);
export const bodyAt = (g: Rig, x: number, z: number): number => g.y - z * Math.sin(g.pitch) + x * Math.sin(g.roll);

export function stepRig(g: Rig, s: SuspensionSpec, setup: WheelSetup, q: RigInput, dt: number): RigResult {
  const fx = Math.sin(q.yaw), fz = Math.cos(q.yaw), slope = [0, 0, 0, 0], kt = setup.psi.map(tyre), sag0 = s.rest.map((n) => n / tyre(s.psi));
  for (let i = 0; i < 4; i++) {
    const lx = wheelX(s, i), lz = wheelZ(s, i), x = q.x + fx * lz + fz * lx, z = q.z + fz * lz - fx * lx, a = wheelGround(q.at, x, z, fx, fz, s.r);
    if (Math.abs(q.speed) > 0.05) { const d = Math.sign(q.speed) * 0.12; slope[i] = (wheelGround(q.at, x + fx * d, z + fz * d, fx, fz, s.r) - a) / 0.12; }
    if (!g.ready) g.ground[i] = a;
    g.ground[i] = a;
  }
  if (!g.ready) {
    // Settled where it stands.
    const [a, b, c, d] = g.ground;
    g.y = (a + b + c + d) / 4; g.pitch = -Math.atan2((a + b - c - d) / 2, s.zf - s.zr); g.roll = Math.atan2((a + c - b - d) / 2, 2 * s.hx); g.vy = g.vp = g.vr = 0;
    for (let i = 0; i < 4; i++) { g.w[i] = g.ground[i] - (s.rest[i] / kt[i] - sag0[i]); g.vw[i] = 0; }
    g.ready = true;
  }
  const n = Math.max(1, Math.ceil(Math.min(dt, 0.1) / 0.0032)), h = Math.min(dt, 0.1) / n;
  for (let k = 0; k < n; k++) {
    const f = [0, 0, 0, 0], comp = [0, 0, 0, 0];
    for (let i = 0; i < 4; i++) {
      const x = wheelX(s, i), z = wheelZ(s, i), c = g.w[i] - bodyAt(g, x, z), v = g.vw[i] - (g.vy - z * g.vp + x * g.vr);
      comp[i] = c;
      f[i] = s.spring[i] * c + s.damp[i] * (v > 0 ? 0.8 : 1.2) * v + (c > BUMP ? (c - BUMP) * STOP : c < -DROOP ? (c + DROOP) * STOP : 0);
    }
    for (const [a, b, e] of [[0, 1, 0], [2, 3, 1]]) { const t = (comp[a] - comp[b]) * s.bar[e]; f[a] += t; f[b] -= t; }
    let fy = 0, mp = -q.along * s.mass * s.cg, mr = q.side * s.mass * s.cg;
    for (let i = 0; i < 4; i++) {
      // A spring can push the body up or let go of it, not pull it down harder than the wheel weighs.
      const F = Math.max(f[i], -s.rest[i]); fy += F; mp -= F * wheelZ(s, i); mr += F * wheelX(s, i);
      const press = sag0[i] + g.ground[i] - g.w[i], rim = press - RIM_FT;
      if (rim > 0 && g.vw[i] < 0) g.rim[i] = Math.max(g.rim[i], -g.vw[i]);
      const N = Math.max(0, kt[i] * press + (press > 0 ? -90 * g.vw[i] : 0) + (rim > 0 ? rim * STOP : 0));
      g.load[i] = N; g.press[i] = Math.max(0, press);
      g.vw[i] += ((N - s.rest[i] - F) / s.unsprung) * h;
    }
    g.vy += (fy / s.mass) * h; g.vp += (mp / s.pitchI) * h; g.vr += (mr / s.rollI) * h;
    g.y += g.vy * h; g.pitch += g.vp * h; g.roll += g.vr * h;
    for (let i = 0; i < 4; i++) g.w[i] += g.vw[i] * h;
  }
  // Grip: each tyre by its load (a heavily loaded tyre grips less for each pound), air and tilt.
  const lat = [0, 0, 0, 0], lon = [0, 0, 0, 0]; let climb = 0, drive = 0, driveRest = 0, drag = 0;
  for (let i = 0; i < 4; i++) {
    const sgn = i % 2 ? -1 : 1, bump = g.w[i] - bodyAt(g, wheelX(s, i), wheelZ(s, i));
    // As the spring closes the wheel tucks its top in, which keeps the outside tyre flat while the body leans.
    const own = s.camber[i < 2 ? 0 : 1] - bump * 12 * 0.75;
    g.camber[i] = own;
    const lean = own - sgn * (g.roll * 57.3), share = g.load[i] / s.rest[i], use = share * (1 - 0.16 * Math.max(-0.6, Math.min(1.4, share - 1)));
    lat[i] = use * tyreGrip(setup.psi[i], s.psi, sgn * q.side > 0 ? -lean : lean, true); lon[i] = use * tyreGrip(setup.psi[i], s.psi, lean, false);
    climb += (g.load[i] * Math.max(-0.7, Math.min(0.7, slope[i]))) / s.mass;
    if (s.driven[i]) { drive += lon[i]; driveRest++; }
    drag += Math.min(3.2, (s.psi / Math.max(6, setup.psi[i])) ** 0.8) / 4;
  }
  const front = (lat[0] + lat[1]) / 2, rear = (lat[2] + lat[3]) / 2, soft = (i: number) => s.psi / Math.max(8, setup.psi[i]) - 1;
  return { corner: Math.min(front, rear), brake: (lon[0] + lon[1] + lon[2] + lon[3]) / 4, pull: drive / driveRest, balance: front / Math.max(0.05, rear), climb: climb * Math.sign(q.speed), wander: Math.max(-0.05, Math.min(0.05, (soft(0) - soft(1)) * 0.014 + (soft(2) - soft(3)) * 0.006)), drag };
}

/** Air lost when a rim hits: a soft tyre over a sharp curb at speed. Clears the hits it read. */
export function rimDamage(g: Rig, setup: WheelSetup): number | null {
  let hurt: number | null = null;
  for (let i = 0; i < 4; i++) { if (g.rim[i] > 7.5 && setup.psi[i] > 0) { setup.psi[i] = Math.max(0, setup.psi[i] - (g.rim[i] - 7.5) * 1.6); hurt = i; } g.rim[i] = 0; }
  return hurt;
}

/** The springs of one car in the world, from what its owner set. */
export function newLiveRig(id: string, item: { wheelSetup?: WheelSetup }): { g: Rig; spec: SuspensionSpec; setup: WheelSetup; out: RigResult | null } | null {
  const setup = (item.wheelSetup ??= factorySetup(id)), spec = suspensionFor(id, setup);
  return spec ? { g: newRig(), spec, setup, out: null } : null;
}
