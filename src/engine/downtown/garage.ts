/**
 * The mechanic shop on Main Street: a two-post lift for tyres and dents, and a quick lane for oil, fluids and wipers.
 * A car wears as it is driven. Bring it in, tell Moss what it needs, and every job is done step by step on the real car:
 * the lift raises it, wheels come off and go to the tyre machine, old oil runs out and new oil goes in.
 * Feet and seconds; a bay's car stands with its nose to the back wall or backed in.
 */
import { WHEEL_NAMES, doorPsi, type Four, type WheelSetup } from '../suspension';
import { vehicleSpec } from '../vehicleRatings';
import type { Obb } from '../assetCollision';

export const GARAGE = { name: 'Tread & Torque Garage', x0: 102, x1: 129, z0: 149, z1: 172, top: 14 } as const;
export type BayId = 'lift' | 'quick';
export const BAYS: Record<BayId, { id: BayId; name: string; x: number; z: number }> = {
  lift: { id: 'lift', name: 'Lift bay', x: 109.2, z: 158.6 }, quick: { id: 'quick', name: 'Quick lane', x: 122.6, z: 158.6 },
};
/** How far the lift raises a car: wheels at chest height, room under the sills. */
export const LIFT_FT = 3;
export const POST_X = 6.0, DESK = { x: 115.9, z: 151.6 }, HOME = { x: 116, z: 153.9, yaw: Math.PI }, TYRE_MACHINE = { x: 112.6, z: 169.6 }, BALANCER = { x: 106.4, z: 169.8 };

/** Parts nobody can walk or drive through. */
const solid = (x: number, z: number, hx: number, hz: number, y1: number): Obb => ({ x, z, yaw: 0, hx, hz, y0: 0, y1 });
export const GARAGE_SOLIDS: readonly Obb[] = [
  solid(GARAGE.x0, 160.5, 0.35, 11.6, 14), solid(GARAGE.x1, 160.5, 0.35, 11.6, 14), solid(115.5, GARAGE.z1, 13.6, 0.35, 14), solid(115.9, GARAGE.z0, 0.75, 0.6, 14),
  solid(BAYS.lift.x - POST_X, BAYS.lift.z, 0.5, 0.55, 11.6), solid(BAYS.lift.x + POST_X, BAYS.lift.z, 0.5, 0.55, 11.6),
  solid(DESK.x, DESK.z, 1.3, 0.8, 3.6), solid(TYRE_MACHINE.x, TYRE_MACHINE.z + 0.4, 1.5, 1.3, 5), solid(BALANCER.x, BALANCER.z + 0.3, 1.5, 1.1, 4), solid(125.6, 170.6, 3, 1.1, 4),
];

// ── What wears ──
export interface CarCare { /** Each 1 = new or full, 0 = used up. */ oil: number; washer: number; coolant: number; brake: number; blades: number; tread: Four<number> }
/** Your car has been waiting on the street for a while. */
export const usedCare = (): CarCare => ({ oil: 0.34, washer: 0.22, coolant: 0.68, brake: 0.58, blades: 0.3, tread: [0.62, 0.66, 0.5, 0.17] });
const down = (v: number, by: number) => Math.max(0, v - by);
/** One moment of driving. `slip` is 0 to 1 (spinning or sliding), `wiping` when the wipers run. */
export function wear(c: CarCare, dt: number, v: number, slip: number, braking: boolean, wiping: boolean): void {
  const ft = Math.abs(v) * dt;
  c.oil = down(c.oil, ft / 42000); c.coolant = down(c.coolant, ft / 130000);
  if (braking && v > 3) c.brake = down(c.brake, ft / 30000);
  if (wiping) { c.blades = down(c.blades, dt / 1500); c.washer = down(c.washer, dt / 700); }
  for (let i = 0; i < 4; i++) c.tread[i] = down(c.tread[i], (ft / 80000) * (1 + slip * 14));
}
/** What worn parts do to the car: 1 is as good as new. */
export const enginePull = (c: CarCare): number => (c.oil < 0.15 ? 0.6 + c.oil * 2.6 : 1) * (c.coolant < 0.1 ? 0.8 : 1);
export const brakePull = (c: CarCare): number => (c.brake < 0.2 ? 0.7 + c.brake * 1.5 : 1);
/** Bald tyres hold a dry road nearly as well as new ones, and slide on a wet one. */
export const treadGrip = (tread: number, wet: number): number => 1 - (1 - Math.min(1, tread / 0.6)) * (0.05 + 0.35 * wet);
/** Worn rubber drags and jumps across the glass. */
export const bladePace = (c: CarCare): number => 0.55 + 0.45 * Math.min(1, c.blades / 0.5);
export const isFlat = (psi: number, want: number): boolean => psi < want * 0.3;
/** A thin tyre can burst: when its rim hits a curb, or just from speed once the tread is gone. `chance` is 0 to 1, random. */
export function blowsOut(tread: number, rimHit: boolean, mph: number, dt: number, chance: number): boolean {
  if (tread >= 0.25) return false;
  return rimHit ? chance < 0.75 : tread < 0.06 && mph > 25 && chance < dt * 0.05;
}

// ── The service list ──
export type ServiceId = 'works' | 'oil' | 'fluids' | 'wipers' | 'tyre0' | 'tyre1' | 'tyre2' | 'tyre3' | 'tyres' | 'dents' | 'air';
export interface Service { id: ServiceId; bay: BayId | 'any'; name: string; what: string; price: number }
export const SERVICES: readonly Service[] = [
  { id: 'works', bay: 'quick', name: 'Quick service', what: 'Oil and filter, all fluids, new wipers', price: 60 },
  { id: 'oil', bay: 'quick', name: 'Oil and filter', what: 'Old oil out, new filter, new oil in', price: 35 },
  { id: 'fluids', bay: 'quick', name: 'Fluids', what: 'Washer, coolant and brake fluid filled up', price: 18 },
  { id: 'wipers', bay: 'quick', name: 'Wiper blades', what: 'Two new blades', price: 14 },
  { id: 'tyres', bay: 'lift', name: 'Four new tyres', what: 'Fitted, balanced and filled', price: 130 },
  ...WHEEL_NAMES.map((n, i): Service => ({ id: `tyre${i}` as ServiceId, bay: 'lift', name: `${n} tyre`, what: 'New tyre, fitted and balanced', price: 36 })),
  { id: 'dents', bay: 'lift', name: 'Dents and knocks', what: 'Panels pulled straight and touched up', price: 55 },
  { id: 'air', bay: 'any', name: 'Air', what: 'Every tyre back to its proper pressure', price: 0 },
];
export const serviceById = (id: ServiceId): Service => SERVICES.find((s) => s.id === id)!;
export type Need = 'good' | 'soon' | 'now';
const need = (v: number): Need => (v < 0.2 ? 'now' : v < 0.45 ? 'soon' : 'good');
const worst = (...n: Need[]): Need => (n.includes('now') ? 'now' : n.includes('soon') ? 'soon' : 'good');
export function needOf(id: ServiceId, c: CarCare, setup: WheelSetup, damage: number, carId: string): Need {
  const want = doorPsi(carId), tyre = (i: number): Need => (isFlat(setup.psi[i], want) ? 'now' : need(c.tread[i]));
  switch (id) {
    case 'oil': return need(c.oil);
    case 'fluids': return worst(need(c.washer), need(c.coolant), need(c.brake));
    case 'wipers': return need(c.blades);
    case 'works': return worst(need(c.oil), need(c.washer), need(c.coolant), need(c.brake), need(c.blades));
    case 'tyres': return [0, 1, 2, 3].filter((i) => tyre(i) !== 'good').length >= 3 ? worst(...[0, 1, 2, 3].map(tyre)) : 'good';
    case 'dents': return damage > 0.45 ? 'now' : damage > 0.02 ? 'soon' : 'good';
    case 'air': return setup.psi.some((p) => p < want * 0.75) ? 'now' : setup.psi.some((p) => Math.abs(p - want) > 2) ? 'soon' : 'good';
    default: return tyre(Number(id.slice(4)));
  }
}
/** The bay a parked car stands in, straight enough to work on. Nose in or backed in are both fine. */
export function bayOf(x: number, z: number, yaw: number): BayId | null {
  for (const b of Object.values(BAYS)) if (Math.abs(x - b.x) < 2.3 && Math.abs(z - b.z) < 3.4 && Math.abs(Math.sin(yaw)) < 0.34) return b.id;
  return null;
}

// ── The work, step by step ──
export type Act = 'stand' | 'reach' | 'kneel' | 'carry' | 'turn';
export type StepKind = 'arms' | 'up' | 'nuts_off' | 'wheel_off' | 'swap' | 'balance' | 'wheel_on' | 'nuts_on' | 'panel' | 'down' | 'arms_out' | 'pan' | 'drain' | 'filter' | 'pan_away' | 'oil_in' | 'washer_in' | 'coolant_in' | 'brake_in' | 'blade' | 'air';
export interface Step { kind: StepKind; secs: number; at: { x: number; z: number; yaw: number }; act: Act; say: string; wheel?: number }
const H = Math.PI / 2;
/** Where wheel `i` stands: its place on the car, turned the way the car faces. */
export function wheelAt(carId: string, bay: BayId, yaw: number, i: number): { x: number; z: number; side: number } {
  const s = vehicleSpec(carId), hx = (s?.trackIn ?? 60) / 24, zf = (s?.wheelbaseIn ?? 104) / 24, b = BAYS[bay], left = i % 2 === 0 ? 1 : -1, fwd = i < 2 ? 1 : -1, n = Math.cos(yaw) > 0 ? 1 : -1;
  return { x: b.x + left * hx * n, z: b.z + fwd * zf * n, side: left * n };
}
export function plan(ids: readonly ServiceId[], carId: string, bay: BayId, yaw: number): Step[] {
  const b = BAYS[bay], nose = Math.cos(yaw) > 0 ? 1 : -1, len = vehicleSpec(carId) ? 7.2 : 7.4, out: Step[] = [];
  const has = (id: ServiceId) => ids.includes(id) || (ids.includes('works') && (id === 'oil' || id === 'fluids' || id === 'wipers'));
  const st = (kind: StepKind, secs: number, x: number, z: number, yaw_: number, act: Act, say: string, wheel?: number) => out.push({ kind, secs, at: { x, z, yaw: yaw_ }, act, say, wheel });
  if (bay === 'lift') {
    const wheels = ids.includes('tyres') ? [0, 1, 2, 3] : ids.flatMap((id) => (/^tyre\d$/.test(id) ? [Number(id.slice(4))] : []));
    if (wheels.length || has('dents')) {
      st('arms', 1.8, b.x + 4.5, b.z - 1, -H, 'kneel', 'Setting the lift arms under the sills');
      st('up', 3.6, b.x + 4.6, b.z - 1.6, H, 'reach', 'Up she goes');
      for (const i of wheels) {
        const w = wheelAt(carId, 'lift', yaw, i), x = w.x + w.side * 2.05, f = -w.side * H, n = WHEEL_NAMES[i].toLowerCase();
        st('nuts_off', 1.7, x, w.z, f, 'reach', `Undoing the ${n} wheel`, i);
        st('wheel_off', 0.6, x, w.z, f, 'carry', `Wheel off`, i);
        st('swap', 4.2, TYRE_MACHINE.x, TYRE_MACHINE.z - 1.9, 0, 'reach', 'Old tyre off the rim, new tyre on', i);
        st('balance', 2.6, BALANCER.x, BALANCER.z - 1.9, 0, 'reach', 'Balancing', i);
        st('wheel_on', 0.7, x, w.z, f, 'carry', `Back on the car`, i);
        st('nuts_on', 1.6, x, w.z, f, 'reach', 'Tightening the nuts in a star', i);
      }
      if (has('dents')) for (const s of [1, -1]) st('panel', 3.2, b.x + s * 4.35, b.z + nose * 4.4, -s * H, 'reach', 'Pulling the panels straight');
      st('down', 3.4, b.x + 4.6, b.z - 1.6, H, 'reach', 'Coming down');
      st('arms_out', 1.2, b.x + 4.5, b.z - 1, -H, 'kneel', 'Arms clear');
    }
  } else {
    const x = b.x - 4.3, front = b.z + nose * (len * 0.56);
    if (has('oil')) {
      st('pan', 1.5, x, b.z + nose * 3, H, 'kneel', 'Raising the drain pan');
      st('drain', 4.2, x, b.z + nose * 3, H, 'kneel', 'Old oil running out');
      st('filter', 2.2, x, b.z + nose * 2.2, H, 'kneel', 'New filter');
      st('pan_away', 1.1, x, b.z + nose * 3, H, 'kneel', 'Plug back in');
      st('oil_in', 3.4, x, front, H, 'reach', 'New oil going in');
    }
    if (has('fluids')) {
      st('coolant_in', 1.8, x, front, H, 'reach', 'Coolant');
      st('brake_in', 1.5, x, front - nose * 0.8, H, 'reach', 'Brake fluid');
      st('washer_in', 1.8, x, front - nose * 0.4, H, 'reach', 'Washer fluid');
    }
    if (has('wipers')) for (const s of [-1, 1]) st('blade', 2, b.x + s * 4.2, b.z + nose * 2.3, -s * H, 'reach', s < 0 ? 'Old wiper off, new one on' : 'And the other side', s < 0 ? 0 : 1);
  }
  if (has('air')) for (const i of [0, 1, 2, 3]) { const w = wheelAt(carId, bay, yaw, i); st('air', 1.3, w.x + w.side * 1.9, w.z, -w.side * H, 'kneel', `Air: ${WHEEL_NAMES[i].toLowerCase()}`, i); }
  return out;
}

// ── The shop at work ──
export interface Job { ids: ServiceId[]; bay: BayId; car: string; yaw: number; steps: Step[]; i: number; t: number; walking: boolean; paid: number; secs: number }
/** Moss on their feet, and everything in the shop that moves. */
export const garage = {
  job: null as Job | null,
  who: { x: HOME.x, z: HOME.z, yaw: HOME.yaw, speed: 0, phase: 0, act: 'stand' as Act },
  /** 0 on the floor to 1 fully up; arms 0 folded away to 1 under the car; pan 0 in the pit to 1 under the engine. */
  lift: 0, arms: 0, pan: 0,
  /** Wheels that are off the car, and the one in hand: where it is and how worn it still looks. */
  off: [false, false, false, false] as Four<boolean>,
  done: 0,
};
export function resetGarage(): void { garage.job = null; garage.lift = garage.arms = garage.pan = 0; garage.off = [false, false, false, false]; Object.assign(garage.who, { x: HOME.x, z: HOME.z, yaw: HOME.yaw, speed: 0, act: 'stand' }); garage.done = 0; }
const WALK = 6.4, BACK_Z = 167.4;
/** Round the car, never through it: along the back of the shop between one side and the other. */
export function way(from: { x: number; z: number }, to: { x: number; z: number }): { x: number; z: number }[] {
  const lane = (x: number) => (x < BAYS.lift.x ? 0 : x < BAYS.quick.x ? 1 : 2), open = (p: { z: number }) => p.z >= BACK_Z - 0.6;
  if (lane(from.x) === lane(to.x) || (open(from) && open(to))) return [to];
  return [...(open(from) ? [] : [{ x: from.x, z: BACK_Z }]), ...(open(to) ? [] : [{ x: to.x, z: BACK_Z }]), to];
}
let path: { x: number; z: number }[] = [];
const turn = (a: number, to: number, k: number) => a + Math.atan2(Math.sin(to - a), Math.cos(to - a)) * Math.min(1, k);
function walk(to: { x: number; z: number; yaw: number }, dt: number, load: boolean): boolean {
  const w = garage.who, q = path[0];
  if (!q) { w.speed = 0; w.yaw = turn(w.yaw, to.yaw, dt * 9); return Math.abs(Math.atan2(Math.sin(to.yaw - w.yaw), Math.cos(to.yaw - w.yaw))) < 0.12; }
  const dx = q.x - w.x, dz = q.z - w.z, d = Math.hypot(dx, dz), v = WALK * (load ? 0.8 : 1), go = Math.min(d, v * dt);
  if (d < 0.05) { path.shift(); return false; }
  w.x += (dx / d) * go; w.z += (dz / d) * go; w.speed = v; w.phase += (go * Math.PI * 2) / 4.73; w.yaw = turn(w.yaw, Math.atan2(dx, dz), dt * 10);
  return false;
}
export const stepNow = (): Step | null => { const j = garage.job; return j ? j.steps[j.i] ?? null : null; };
/** 0 to 1 through the present step. */
export const stepShare = (): number => { const j = garage.job, s = stepNow(); return j && s && !j.walking ? Math.min(1, j.t / s.secs) : 0; };
/** Is a wheel being carried right now, and is it a new one? */
export function inHand(): { wheel: number; fresh: boolean; where: 'hands' | 'machine' | 'balancer' } | null {
  const j = garage.job, s = stepNow(); if (!j || !s || s.wheel === undefined || !garage.off[s.wheel]) return null;
  if (s.kind === 'swap' && !j.walking) return { wheel: s.wheel, fresh: stepShare() > 0.5, where: 'machine' };
  if (s.kind === 'balance' && !j.walking) return { wheel: s.wheel, fresh: true, where: 'balancer' };
  return { wheel: s.wheel, fresh: s.kind === 'balance' || s.kind === 'wheel_on', where: 'hands' };
}
export const priceOf = (ids: readonly ServiceId[]): number => ids.reduce((n, id) => n + serviceById(id).price, 0);
export function startJob(ids: readonly ServiceId[], car: string, bay: BayId, yaw: number): Job | null {
  const right = ids.filter((id) => { const b = serviceById(id).bay; return b === 'any' || b === bay; });
  // The set already covers the single jobs inside it.
  const list = right.filter((id) => !(right.includes('tyres') && /^tyre\d$/.test(id)) && !(right.includes('works') && (id === 'oil' || id === 'fluids' || id === 'wipers')));
  if (garage.job || !list.length) return null;
  const steps = plan(list, car, bay, yaw);
  garage.job = { ids: list, bay, car, yaw, steps, i: 0, t: 0, walking: true, paid: priceOf(list), secs: steps.reduce((n, s) => n + s.secs, 0) };
  path = way(garage.who, steps[0].at);
  return garage.job;
}
/** One moment of the shop. Changes the car's own parts as each step ends. Returns the job when it is finished. */
export function stepGarage(dt: number, care: CarCare, setup: WheelSetup): Job | null {
  const g = garage, j = g.job, w = g.who;
  if (!j) { if (Math.hypot(w.x - HOME.x, w.z - HOME.z) > 0.1 && !path.length) path = way(w, HOME); walk(HOME, dt, false); w.act = 'stand'; return null; }
  const s = j.steps[j.i];
  if (j.walking) { w.act = inHand() ? 'carry' : 'stand'; if (walk(s.at, dt, !!inHand())) { j.walking = false; j.t = 0; } return null; }
  w.speed = 0; w.act = s.act; j.t += dt;
  const u = Math.min(1, j.t / s.secs), e = u * u * (3 - 2 * u);
  if (s.kind === 'arms') g.arms = e; else if (s.kind === 'arms_out') g.arms = 1 - e;
  else if (s.kind === 'up') g.lift = e; else if (s.kind === 'down') g.lift = 1 - e;
  else if (s.kind === 'pan') g.pan = e; else if (s.kind === 'pan_away') g.pan = 1 - e;
  else if (s.kind === 'drain') care.oil = Math.min(care.oil, 1 - u);
  else if (s.kind === 'oil_in') care.oil = u;
  else if (s.kind === 'washer_in') care.washer = Math.max(care.washer, u); else if (s.kind === 'coolant_in') care.coolant = Math.max(care.coolant, u); else if (s.kind === 'brake_in') care.brake = Math.max(care.brake, u);
  if (s.kind === 'wheel_off' && u > 0.5) g.off[s.wheel!] = true;
  if (u < 1) return null;
  if (s.kind === 'wheel_on') { g.off[s.wheel!] = false; care.tread[s.wheel!] = 1; setup.psi[s.wheel!] = doorPsi(j.car); }
  if (s.kind === 'air') setup.psi[s.wheel!] = doorPsi(j.car);
  if (s.kind === 'blade' && s.wheel === 1) care.blades = 1;
  j.i++; j.t = 0; j.walking = true;
  if (j.i < j.steps.length) { path = way(w, j.steps[j.i].at); return null; }
  g.job = null; g.done++; path = way(w, HOME);
  return j;
}

export interface ShopRule { id: string; rule: string; how: string }
export const GARAGE_RULES: readonly ShopRule[] = [
  { id: 'G1', rule: 'Cars wear as they are driven.', how: 'Oil and tread go with distance, blades and washer fluid with rain, brake fluid with braking. Wheelspin wears tyres faster.' },
  { id: 'G2', rule: 'Worn parts change the drive.', how: 'Old oil costs power, low brake fluid makes stops longer, bald tyres slide in the wet, and worn blades drag.' },
  { id: 'G3', rule: 'A thin tyre can burst.', how: 'Hitting a curb on a bald tyre bursts it, and so can speed. The car then runs on the rim until a new one is fitted.' },
  { id: 'G4', rule: 'Work happens in the right bay.', how: 'Tyres and dents on the lift. Oil, fluids and wipers in the quick lane. Air in either.' },
  { id: 'G5', rule: 'Nobody is in the car while it is worked on.', how: 'Park straight in the bay, get out, and talk to Moss. The car cannot be driven until it is down and finished.' },
  { id: 'G6', rule: 'Nothing goes up until the arms are set.', how: 'Arms first, then the lift. It comes all the way down before the arms swing out.' },
  { id: 'G7', rule: 'You pay for what you pick.', how: 'Prices are on the board. Air is free, and what is still good is marked so you can leave it.' },
];

// ── What the driving model and the mechanic's hands read ──
/** The player's car right now against a new one (1). Set each frame by the town. */
export const carHealth = { pull: 1, brake: 1, grip: 1 };
export type Tool = 'gun' | 'nozzle' | 'blade' | 'air' | null;
/** Where the mechanic's hands are for this step, in their own feet (+x left, +z ahead), and what the right one holds. */
export function handsNow(t: number): { l: [number, number, number]; r: [number, number, number]; tool: Tool; low: boolean } | null {
  const s = stepNow(), held = inHand(), j = garage.job; if (!j || !s) return null;
  if (held?.where === 'hands') return { l: [1.02, 3.05, 1.02], r: [-1.02, 3.05, 1.02], tool: null, low: false };
  if (j.walking) return null;
  const b = Math.sin(t * 5.2), hub = 1.08 + garage.lift * LIFT_FT - Math.min(0.34, garage.lift);
  switch (s.kind) {
    case 'nuts_off': case 'nuts_on': { const a = Math.floor(stepShare() * 5) * 2.51; return { l: [0.72, hub + 0.45, 1.5], r: [-0.05 + Math.cos(a) * 0.18, hub - 0.22 + Math.sin(a) * 0.18, 1.05 + b * 0.02], tool: 'gun', low: false }; }
    case 'swap': return { l: [0.42 + b * 0.1, 3.75, 1.35], r: [-0.42 + b * 0.1, 3.85 - b * 0.08, 1.35], tool: null, low: false };
    case 'balance': return { l: [0.7, 3.5, 1.1], r: [-0.55, 4.35, 1.15 + b * 0.02], tool: null, low: false };
    case 'up': case 'down': return { l: [0.75, 3.1, 0.35], r: [-0.05, 4.35, 0.98], tool: null, low: false };
    case 'arms': case 'arms_out': return { l: [0.5 + b * 0.12, 1.15, 1.35], r: [-0.3 + b * 0.12, 1.1, 1.35], tool: null, low: true };
    case 'air': return { l: [0.3, 1.5, 1.2], r: [-0.12, 1.2, 1.3], tool: 'air', low: true };
    case 'pan': case 'pan_away': case 'drain': case 'filter': return { l: [0.35, 1.2 + b * 0.04, 1.35], r: [-0.3 + b * 0.1, 1.05, 1.4], tool: null, low: true };
    case 'oil_in': case 'coolant_in': case 'brake_in': case 'washer_in': return { l: [0.5, 3.15, 1.2], r: [-0.1, 3.62, 1.25], tool: 'nozzle', low: false };
    case 'blade': return { l: [0.4 + b * 0.05, 3.5, 1.45], r: [-0.25 + b * 0.05, 3.6, 1.45], tool: 'blade', low: false };
    case 'panel': return { l: [0.45, 2.5 + garage.lift * LIFT_FT * 0.7, 1.3], r: [-0.35 + b * 0.18, 2.7 + garage.lift * LIFT_FT * 0.7, 1.3], tool: null, low: false };
    default: return null;
  }
}
