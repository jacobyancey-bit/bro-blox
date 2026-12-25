/**
 * Downtown's moving world (pure: no three.js, no React): a signalled crosswalk, cars that drive the loops, back
 * into parking stalls and pull out again, drivers who get out, visit a shop and come back, and people on foot.
 * The player (walking or driving) is just another thing everyone gives way to.
 */
import { HOME, garage } from './garage';
import { tuningFor } from '../vehicleRatings';
import { townCar, type ApprovedVehicleId } from '../vehicleRules';
import type { Obb } from '../assetCollision';
import { circleHitsObb, obbOverlap, pushCircleOut } from '../assetCollision';
import { makeNpc, seededRandom, type NpcSpec } from '../npcFactory';
import { CAST, type CastMember, type NpcId } from './cast';
import {
  CROSSWALK, LOOP_LEN, NORTH_WALK_Z, PULL_PAST_FT, RING, SHOPS, SHOP_FRONT_Z, SOUTH_WALK_Z, STALLS, STOP_S,
  LOOPS, loopPose, shopById, shopCustomerSpots, shopDoor, shopKeeperSpot, type LoopId, type Stall, type Vec,
} from './layout';

import { closedAt, createRepairs, crewOnFoot, stepRepairs, type CrewTruck, type Repairs } from './repairs';
import { BIKE_LEN, BIKE_LOOPS, BIKE_MPH, BIKE_STOP, CORNER_MPH, MPH, bikePose, speedLimitAt } from './roadRules';

// ── Signal ──
export type SignalPhase = 'cars' | 'yellow' | 'clear_in' | 'walk' | 'clear_out';
const PHASES: readonly [SignalPhase, number][] = [['cars', 20], ['yellow', 3], ['clear_in', 1.5], ['walk', 18], ['clear_out', 1.5]];
/** People only step off the kerb while there is still time to reach the other side. */
const WALK_START_MIN_LEFT = 13;

/** How briskly each driver pulls away: gentle town driving, but a quick car is still quicker (ft/s²). */
const eager = (id: ApprovedVehicleId) => Math.min(9, 4.5 + (tuningFor(id)?.launch ?? 15) * 0.12);

export type CarPhase = 'drive' | 'parking' | 'parked' | 'waiting' | 'leaving';
export interface SimCar {
  id: string; model: ApprovedVehicleId; loop: LoopId; len: number; driver: NpcId;
  s: number; v: number; x: number; z: number; yaw: number;
  phase: CarPhase; t: number; stall: Stall | null;
  /** Driver door, 0 shut to 1 open. */
  door: number; braking: boolean; blinker: -1 | 0 | 1; laps: number; blockedT: number;
}
/** A work vehicle on the outer loop, with or without a trailer. `s` is the middle of the whole length. */
export interface SimService {
  id: string; job: string; loop: LoopId; len: number; truckLen: number; wide: number; s: number; v: number; x: number; z: number; yaw: number;
  /** The trailer's own middle and heading; it follows the hitch. */
  trailer: { len: number; x: number; z: number; yaw: number } | null;
  /** Places it stops to work, as distances along the loop, and how long it stays. */
  stops: readonly number[]; next: number; stay: number; hazards: boolean; braking: boolean; done: number;
  /** Feet pulled over toward the kerb while it stands at a job. */
  over?: number;
}
export interface SimBike { id: string; name: string; model: 'bike_cruiser_26' | 'bike_mtb_m' | 'bike_road_54'; loop: LoopId; s: number; v: number; x: number; z: number; yaw: number; pace: number; rolled: number; pedalled: number; braking: boolean }
export type NpcMode = 'idle' | 'walk' | 'wait' | 'driving' | 'getting_out' | 'getting_in' | 'talk';
export interface Waypoint extends Vec { cross?: boolean }
export interface SimNpc {
  id: NpcId; cast: CastMember; spec: NpcSpec;
  x: number; z: number; yaw: number; speed: number; walkPhase: number;
  mode: NpcMode; path: Waypoint[]; dwell: number; t: number; stuck: number; pass: number; dodge: number; wave: number; waveCool: number;
  crossing: boolean;
  carId: string | null;
  /** Where people with a post (shops, Town Hall, Rosa) go back to. */
  home: Vec;
  /** Seat blend while getting in or out: 0 standing at the door, 1 seated. */
  seat: number;
  goal: string;
  then: (() => void) | null;
  rand: () => number;
}
export interface PlayerView {
  x: number; z: number; yaw: number;
  /** The player's vehicle as a box: parked or driven. */
  vehicle: Obb | null;
  driving: boolean;
}
export interface DowntownSim {
  t: number; signal: { phase: SignalPhase; left: number };
  cars: SimCar[]; service: SimService[]; bikes: SimBike[]; npcs: SimNpc[]; talking: NpcId | null;
  /** Counters the checks and the mechanics page read. */
  stats: { parked: number; gotOut: number; gotIn: number; leftStall: number; crossed: number; shopVisits: number };
  solids: readonly Obb[];
  /** Broken things and the crews that put them right. */
  repairs: Repairs;
}

const CAR_W = 6.8, WALK = 4.1, R_NPC = 0.75, CRUISE = 29, R_BIKE = 0.7;
const face = (n: { yaw: number }, to: number, k: number) => {
  const d = Math.atan2(Math.sin(to - n.yaw), Math.cos(to - n.yaw));
  n.yaw += d * Math.min(1, k);
};
export const carBox = (c: { x: number; z: number; yaw: number; len: number }, pad = 0): Obb => ({ x: c.x, z: c.z, yaw: c.yaw, hx: CAR_W / 2 + pad, hz: c.len / 2 + pad, y0: 0, y1: 6 });
/** Every solid box of a work vehicle: the truck, then its trailer. */
export const serviceBoxes = (v: SimService, pad = 0): Obb[] => {
  const p = servicePose(v, v.s), out: Obb[] = [{ x: p.x, z: p.z, yaw: p.yaw, hx: v.wide / 2 + pad, hz: v.truckLen / 2 + pad, y0: 0, y1: 8 }];
  if (v.trailer) out.push({ x: v.trailer.x, z: v.trailer.z, yaw: v.trailer.yaw, hx: 3.7 + pad, hz: v.trailer.len / 2 + pad, y0: 0, y1: 5 });
  return out;
};
const servicePose = (v: SimService, s: number) => { const p = loopPose(v.loop, s + (v.len - v.truckLen) / 2), k = v.over ?? 0; return k ? { ...p, x: p.x - Math.cos(p.yaw) * k, z: p.z + Math.sin(p.yaw) * k } : p; };
/** Local (left, forward) offset from a car: +left is the driver's side. */
const carPoint = (c: { x: number; z: number; yaw: number }, left: number, fwd: number): Vec => ({
  x: c.x + left * Math.cos(c.yaw) + fwd * Math.sin(c.yaw), z: c.z - left * Math.sin(c.yaw) + fwd * Math.cos(c.yaw),
});
/** Beside the driver's door, clear of the body. */
const driverAt = (c: SimCar): number[] => townCar(c.model).driver;
export const doorSpot = (c: SimCar): Vec => carPoint(c, CAR_W / 2 + 1, driverAt(c)[2]);
export const seatSpot = (c: SimCar): Vec => carPoint(c, driverAt(c)[0], driverAt(c)[2]);

export function createDowntownSim(seed = 7, solids: readonly Obb[] = []): DowntownSim {
  const r = seededRandom(seed);
  const sim: DowntownSim = {
    t: 0, signal: { phase: 'cars', left: 20 }, cars: [], service: [], bikes: [], npcs: [], talking: null,
    stats: { parked: 0, gotOut: 0, gotIn: 0, leftStall: 0, crossed: 0, shopVisits: 0 }, solids, repairs: createRepairs(),
  };
  const startS: Record<LoopId, number[]> = { outer: [40, 330, 560], inner: [250, 480] };
  const next: Record<LoopId, number> = { outer: 0, inner: 0 };
  const mk = (c: CastMember, x: number, z: number, yaw: number): SimNpc => ({
    id: c.id, cast: c, spec: makeNpc(c.seed, c.role), x, z, yaw, speed: 0, walkPhase: r() * 6, mode: 'idle', path: [], dwell: 1 + r() * 4,
    t: 0, stuck: 0, pass: 0, dodge: 0, wave: 0, waveCool: r() * 5, crossing: false, carId: null, home: { x, z }, seat: 0, goal: 'here', then: null, rand: seededRandom(c.seed + 9),
  });
  let wi = 0;
  for (const c of CAST) {
    if (c.routine === 'mentor') sim.npcs.push(mk(c, 178, 91, 0.6));
    else if (c.post) sim.npcs.push(mk(c, c.post.x, c.post.z, c.post.yaw));
    else if (c.shop) { const k = shopKeeperSpot(shopById(c.shop)); sim.npcs.push(mk(c, k.x, k.z, Math.PI)); }
    else if (c.routine === 'mechanic') sim.npcs.push(mk(c, HOME.x, HOME.z, HOME.yaw));
    else if (c.routine === 'inspector') { const d = shopDoor(shopById('townhall')); sim.npcs.push(mk(c, d.x + 6, SHOP_FRONT_Z + 5, Math.PI)); }
    else if (c.car) {
      const s = startS[c.car.loop][next[c.car.loop]++], p = loopPose(c.car.loop, s);
      const n = mk(c, p.x, p.z, p.yaw);
      n.mode = 'driving'; n.seat = 1; n.carId = `car_${c.id}`; n.goal = 'a drive';
      sim.npcs.push(n);
      sim.cars.push({ id: n.carId, model: c.car.model, loop: c.car.loop, len: c.car.len, driver: c.id, s, v: 12, x: p.x, z: p.z, yaw: p.yaw, phase: 'drive', t: 0, stall: null, door: 0, braking: false, blinker: 0, laps: 0, blockedT: 0 });
    } else {
      const at = [{ x: 150, z: NORTH_WALK_Z }, { x: 196, z: SOUTH_WALK_Z }, { x: 245, z: NORTH_WALK_Z }][wi++ % 3];
      sim.npcs.push(mk(c, at.x, at.z, 0));
    }
  }
  const { r: cr } = LOOPS.outer, w = LOOPS.outer.x1 - LOOPS.outer.x0 - 2 * cr, h = LOOPS.outer.z1 - LOOPS.outer.z0 - 2 * cr, q = (Math.PI / 2) * cr;
  const van: SimService = { id: 'plumber', job: 'Plumbing truck hauling pipe', loop: 'outer', truckLen: 23.1, wide: 8.2, len: 23.1 + 17.2, s: w + q + 30, v: 8, x: 0, z: 0, yaw: 0, trailer: { len: 15.4, x: 0, z: 0, yaw: 0 }, stops: [w + q + h - 34, 2 * w + 3 * q + h + 62], next: 0, stay: 0, hazards: false, braking: false, done: 0 };
  placeService(van, true);
  sim.service.push(van);
  const riders: [string, SimBike['model'], LoopId, number][] = [['Wilder', 'bike_mtb_m', 'outer', 0.05], ['Posy', 'bike_cruiser_26', 'outer', 0.085], ['Remy', 'bike_road_54', 'outer', 0.4], ['Junie', 'bike_cruiser_26', 'outer', 0.62], ['Otis', 'bike_mtb_m', 'outer', 0.8], ['Fern', 'bike_cruiser_26', 'inner', 0.1], ['Kit', 'bike_road_54', 'inner', 0.36], ['Hollis', 'bike_mtb_m', 'inner', 0.4], ['Birdie', 'bike_cruiser_26', 'inner', 0.72], ['Lark', 'bike_road_54', 'inner', 0.9]];
  riders.forEach(([name, model, loop, at], i) => { const s = at * BIKE_LEN[loop], p = bikePose(loop, s); sim.bikes.push({ id: `bike_${i}`, name, model, loop, s, v: 10, x: p.x, z: p.z, yaw: p.yaw, pace: 0.82 + ((i * 0.37) % 1) * 0.3, rolled: 0, pedalled: i, braking: false }); });
  return sim;
}

/** Puts the truck on the lane and lets the trailer's axle trail behind the hitch. */
function placeService(v: SimService, fresh = false) {
  const p = servicePose(v, v.s);
  v.x = p.x; v.z = p.z; v.yaw = p.yaw;
  const t = v.trailer;
  if (!t) return;
  const hx = p.x - Math.sin(p.yaw) * (v.truckLen / 2 + 0.8), hz = p.z - Math.cos(p.yaw) * (v.truckLen / 2 + 0.8), arm = 11.3;
  if (fresh) t.yaw = p.yaw;
  else { const ax = t.x + Math.sin(t.yaw) * (8.3 - arm), az = t.z + Math.cos(t.yaw) * (8.3 - arm); t.yaw = Math.atan2(hx - ax, hz - az); }
  t.x = hx - Math.sin(t.yaw) * 8.3; t.z = hz - Math.cos(t.yaw) * 8.3;
}

const npcOf = (sim: DowntownSim, id: NpcId) => sim.npcs.find((n) => n.id === id)!;
const side = (z: number) => (z > (CROSSWALK.z0 + CROSSWALK.z1) / 2 ? 'S' : 'N');

/** Sidewalk route between two places, using the crosswalk whenever Main Street is in between. */
export function routeTo(from: Vec, to: Vec): Waypoint[] {
  const path: Waypoint[] = [];
  const leave = (p: Vec, out: Waypoint[]) => {
    // Out of a shop through its own door, or from the lot/park down to the north walk.
    const shop = SHOPS.find((s) => p.z > SHOP_FRONT_Z - 0.5 && p.x > s.x0 && p.x < s.x0 + s.modules * 4);
    if (shop) { const d = shopDoor(shop); out.push({ x: d.x, z: SHOP_FRONT_Z + 4 }, { x: d.x, z: SHOP_FRONT_Z - 2 }, { x: d.x, z: SOUTH_WALK_Z }); return; }
    if (side(p.z) === 'S') out.push({ x: p.x, z: SOUTH_WALK_Z });
    else out.push({ x: p.x, z: NORTH_WALK_Z });
  };
  leave(from, path);
  if (side(from.z) !== side(to.z)) {
    const a = side(from.z) === 'S' ? [SOUTH_WALK_Z, NORTH_WALK_Z] : [NORTH_WALK_Z, SOUTH_WALK_Z];
    path.push({ x: CROSSWALK.x, z: a[0] }, { x: CROSSWALK.x, z: a[1], cross: true });
  }
  const back: Waypoint[] = [];
  leave(to, back);
  path.push(...back.reverse(), { x: to.x, z: to.z });
  return path.filter((p, i) => i === path.length - 1 || Math.hypot(p.x - path[i + 1].x, p.z - path[i + 1].z) > 0.3 || !!p.cross);
}

/** Sends someone somewhere; `then` runs when they arrive. Drivers in cars ignore it. */
export function sendNpc(sim: DowntownSim, id: NpcId, to: Vec, goal: string, then?: () => void): boolean {
  const n = npcOf(sim, id);
  if (n.mode === 'driving' || n.mode === 'getting_in' || n.mode === 'getting_out') return false;
  n.path = walkRoute(n, to);
  n.mode = 'walk'; n.goal = goal; n.then = then ?? null; n.stuck = 0;
  return true;
}

function stepSignal(sim: DowntownSim, dt: number) {
  sim.signal.left -= dt;
  while (sim.signal.left <= 0) {
    const i = PHASES.findIndex((p) => p[0] === sim.signal.phase), n = PHASES[(i + 1) % PHASES.length];
    sim.signal.phase = n[0]; sim.signal.left += n[1];
  }
}

// ── Cars ──
const ahead = (loop: LoopId, from: number, to: number) => { const L = LOOP_LEN[loop]; return (((to - from) % L) + L) % L; };
const stallTaken = (sim: DowntownSim, st: Stall, me: SimCar | null, player: PlayerView) =>
  sim.cars.some((c) => c !== me && c.stall === st) || (!!player.vehicle && obbOverlap({ x: st.x, z: st.z, yaw: st.yaw, hx: 4.4, hz: 11.5, y0: 0, y1: 6 }, player.vehicle));

/** Backing-in curve: u = 0 beside the stall ahead, u = 1 in the stall. Leaving runs it the other way. */
function parkPose(st: Stall, u: number): { x: number; z: number; yaw: number } {
  const lane = loopPose(st.loop, st.s), e = u * u * (3 - 2 * u), de = 6 * u * (1 - u);
  const off = (st.z - lane.z) * e, fwd = PULL_PAST_FT * (1 - u), dir = st.loop === 'outer' ? 1 : -1;
  // Heading: the path's own direction (moving backwards along it).
  const dx = -PULL_PAST_FT * dir, dz = (st.z - lane.z) * de;
  return { x: st.x + dir * fwd, z: lane.z + off, yaw: Math.atan2(-dx, -dz) };
}

/** The four corners as places: a truck and an oncoming car do not share one. */
const CORNERS: readonly Vec[] = [[LOOPS.outer.x0 + 6, LOOPS.outer.z1 - 6], [LOOPS.outer.x1 - 6, LOOPS.outer.z1 - 6], [LOOPS.outer.x1 - 6, LOOPS.outer.z0 + 6], [LOOPS.outer.x0 + 6, LOOPS.outer.z0 + 6]].map(([x, z]) => ({ x, z }));
type Mover = { loop: LoopId; s: number; v: number; len: number };
/** What any vehicle must see ahead whatever it is: work vehicles, bikes crossing its way, and a corner that is taken. */
function sharedGap(sim: DowntownSim, c: Mover, wide: number, see: (g: number, v: number) => void) {
  const half = c.len / 2, big = c.len > 20, lead = big ? (c.len - 23.1) / 2 : 0; // the cab is ahead of the middle when there is a trailer
  for (const o of sim.service) if ((o as Mover) !== c && o.loop === c.loop) see(ahead(c.loop, c.s, o.s) - half - o.len / 2, o.v);
  // Corners: whoever is already in one goes first.
  const others: { x: number; z: number; loop: LoopId; len: number }[] = big ? sim.cars.filter((o) => o.loop !== c.loop && o.phase === 'drive') : sim.service.filter((o) => o.loop !== c.loop);
  for (const k of CORNERS) {
    const held = others.some((o) => Math.hypot(o.x - k.x, o.z - k.z) < 17 + o.len / 2 || (!big && (sim.service.find((q) => (q as unknown) === o)?.trailer ? Math.hypot(sim.service[0].trailer!.x - k.x, sim.service[0].trailer!.z - k.z) < 24 : false)));
    if (!held) continue;
    for (let d = half; d < half + 46; d += 2) { const p = loopPose(c.loop, c.s + d); if (Math.hypot(p.x - k.x, p.z - k.z) < 19) { if (d > half + 1) see(d - half - 1, 0); break; } }
  }
  // A truck swings over the bike lane in a corner, so it lets riders there finish first.
  if (big) for (const k of CORNERS) {
    if (!sim.bikes.some((b) => b.loop === c.loop && Math.hypot(b.x - k.x, b.z - k.z) < 27)) continue;
    for (let d = half; d < half + 60; d += 2) { const p = loopPose(c.loop, c.s + d); if (Math.hypot(p.x - k.x, p.z - k.z) < 27) { if (d > half + 1) see(d - half - 1, 0); break; } }
  }
  const reach = Math.min(40, 8 + c.v * 1.6), near = sim.bikes.filter((b) => { const p = loopPose(c.loop, c.s + lead); return Math.hypot(b.x - p.x, b.z - p.z) < half + reach + 6; });
  if (near.length) for (let d = 1; d < reach; d += 1.5) {
    const p = loopPose(c.loop, c.s + lead + d), body: Obb = { x: p.x, z: p.z, yaw: p.yaw, hx: wide / 2 + 0.1, hz: Math.min(half, 11.5), y0: 0, y1: 6 };
    if (near.some((b) => circleHitsObb(body, b.x, b.z, R_BIKE))) { see(d - 1.5, 0); break; }
  }
}
function carGap(sim: DowntownSim, c: SimCar, player: PlayerView): { gap: number; v: number } {
  let gap = 200, v = CRUISE;
  const see = (g: number, vv: number) => { if (g < gap) { gap = g; v = vv; } };
  const half = c.len / 2;
  sharedGap(sim, c, CAR_W, see);
  for (const o of sim.cars) {
    if (o === c || o.loop !== c.loop) continue;
    if (o.phase === 'drive') {
      see(ahead(c.loop, c.s, o.s) - half - o.len / 2, o.v);
      // Someone about to back into a stall needs the space behind them.
      if (o.stall) {
        const toStall = ahead(c.loop, c.s, o.stall.s), between = ahead(c.loop, c.s, o.s) < 150;
        if (between && ahead(c.loop, o.s, o.stall.s + PULL_PAST_FT) < 62 && toStall - half - 13 > -2 && toStall < 150) see(toStall - half - 13, 0);
      }
    } else if ((o.phase === 'parking' || (o.phase === 'leaving' && o.t > 0)) && o.stall) {
      const d = ahead(c.loop, c.s, o.stall.s);
      if (d < 150) see(d - half - 13, 0);
      const front = ahead(c.loop, c.s, o.stall.s + PULL_PAST_FT);
      if (front < 60) see(front - half - o.len / 2, 0);
    }
  }
  const stop = ahead(c.loop, c.s + half, STOP_S[c.loop]);
  const ph = sim.signal.phase;
  if (ph !== 'cars' && stop < 120) {
    const canStop = stop > (c.v * c.v) / (2 * 11);
    if (ph !== 'yellow' || canStop) see(stop, 0);
  }
  // Own stall: stop beside the car ahead of it, ready to back in.
  if (c.stall && c.phase === 'drive') { const d = ahead(c.loop, c.s, c.stall.s + PULL_PAST_FT); if (d < 150) see(d + 1.6, 0); }
  // Anyone in the lane ahead: people, the player, the player's car.
  const reach = Math.min(70, 14 + c.v * 2.2);
  const near = sim.npcs.filter((n) => n.mode !== 'driving' && n.seat < 0.5 && Math.hypot(n.x - c.x, n.z - c.z) < reach + 12);
  const pv = player.vehicle, pvNear = pv && Math.hypot(pv.x - c.x, pv.z - c.z) < reach + 22;
  const plNear = !player.driving && Math.hypot(player.x - c.x, player.z - c.z) < reach + 12;
  const foot = crewOnFoot(sim.repairs).filter((n) => Math.hypot(n.x - c.x, n.z - c.z) < reach + 12);
  if (near.length || pvNear || plNear || foot.length) {
    for (let d = half + 0.5; d < half + reach; d += 2) {
      const p = loopPose(c.loop, c.s + d), slab: Obb = { x: p.x, z: p.z, yaw: p.yaw, hx: CAR_W / 2 + 1.1, hz: 1.2, y0: 0, y1: 6 };
      if (near.some((n) => circleHitsObb(slab, n.x, n.z, R_NPC)) || foot.some((n) => circleHitsObb(slab, n.x, n.z, R_NPC)) || (plNear && circleHitsObb(slab, player.x, player.z, 0.9)) || (pvNear && obbOverlap({ ...slab, hx: CAR_W / 2 + 0.2 }, pv))) {
        see(d - half - 1.5, 0);
        break;
      }
    }
  }
  return { gap, v };
}

function laneClearFor(sim: DowntownSim, c: SimCar, player: PlayerView): boolean {
  const st = c.stall!;
  for (const o of sim.cars) {
    if (o === c || o.loop !== c.loop) continue;
    if (o.phase === 'drive') {
      const behind = ahead(c.loop, o.s, st.s + PULL_PAST_FT), front = ahead(c.loop, st.s, o.s);
      if (front < PULL_PAST_FT + c.len + 6) return false;
      if (behind < 70 + o.v * 2 && !(o.v < 0.4 && behind > PULL_PAST_FT + o.len + 18)) return false;
    } else if (o.stall && (o.phase === 'parking' || (o.phase === 'leaving' && o.t > 0)) && Math.abs(o.stall.x - st.x) < 60) return false;
  }
  for (const o of sim.service) { if (o.loop !== c.loop) continue; const behind = ahead(c.loop, o.s, st.s + PULL_PAST_FT), front = ahead(c.loop, st.s, o.s); if (front < PULL_PAST_FT + o.len / 2 + c.len || behind < 80 + o.v * 2) return false; }
  if (sim.bikes.some((b) => b.loop === c.loop && b.v > 1 && Math.abs(b.z - st.z) < 12 && (st.loop === 'outer' ? st.x + 26 - b.x : b.x - st.x + 26) > 0 && (st.loop === 'outer' ? st.x - b.x : b.x - st.x) < 60)) return false;
  return pathClear(sim, c, player, 0);
}

/** Nobody on the parking curve (people, the player or the player's car). */
function pathClear(sim: DowntownSim, c: SimCar, player: PlayerView, from: number): boolean {
  for (let u = from; u <= 1.001; u += 0.2) {
    const b = carBox({ ...parkPose(c.stall!, Math.min(1, u)), len: c.len }, 0.6);
    if (sim.npcs.some((n) => n.mode !== 'driving' && n.id !== c.driver && circleHitsObb(b, n.x, n.z, R_NPC))) return false;
    if (!player.driving && circleHitsObb(b, player.x, player.z, 1)) return false;
    if (sim.bikes.some((k) => circleHitsObb(b, k.x, k.z, R_BIKE + 1.2))) return false;
    if (player.vehicle && obbOverlap(b, player.vehicle)) return false;
  }
  return true;
}

const setPose = (c: SimCar, p: { x: number; z: number; yaw: number }) => { c.x = p.x; c.z = p.z; c.yaw = p.yaw; };

function stepCar(sim: DowntownSim, c: SimCar, dt: number, player: PlayerView) {
  const n = npcOf(sim, c.driver);
  c.t += dt;
  if (c.phase === 'drive') {
    // Pick a free stall once a lap, early enough to signal and slow down for it.
    if (!c.stall && c.t > 14) {
      const free = STALLS.filter((s) => s.loop === c.loop && !s.player && ahead(c.loop, c.s, s.s) > 90 && ahead(c.loop, c.s, s.s) < 260 && !stallTaken(sim, s, c, player));
      if (free.length) c.stall = free[Math.floor(n.rand() * free.length)];
    }
    const { gap, v: vLead } = carGap(sim, c, player);
    const curve = loopPose(c.loop, c.s + 8).curve || loopPose(c.loop, c.s + 20).curve || loopPose(c.loop, c.s).curve;
    const v0 = Math.min(curve ? CORNER_MPH[c.loop] * MPH : CRUISE, limitAhead(c.loop, c.s, c.v) * MPH * 0.96);
    const want = 4 + c.v * 1.1 + Math.max(0, (c.v * (c.v - vLead)) / (2 * Math.sqrt(7 * 9)));
    let a = eager(c.model) * (1 - Math.min(3, Math.pow(c.v / v0, 4)) - Math.pow(want / Math.max(0.2, gap + 2), 2));
    a = Math.max(gap < 3 ? -34 : -16, Math.min(eager(c.model), a));
    c.v = Math.max(0, c.v + a * dt);
    if (gap < 1.2 && c.v < 3) c.v = 0;
    c.braking = a < -1.5 || c.v < 0.3;
    const before = c.s;
    c.s = (c.s + Math.min(c.v * dt, Math.max(0, gap - 0.4))) % LOOP_LEN[c.loop];
    if (c.s < before) c.laps++;
    setPose(c, loopPose(c.loop, c.s));
    c.blinker = c.stall && ahead(c.loop, c.s, c.stall.s) < 100 ? (c.loop === 'outer' ? 1 : 1) : 0;
    if (c.stall) {
      const d = ahead(c.loop, c.s, c.stall.s + PULL_PAST_FT);
      const near = d < 2.6 || d > LOOP_LEN[c.loop] - 1;
      if (near && c.v < 1.2) {
        if (stallTaken(sim, c.stall, c, player)) { c.stall = null; c.t = 4; }
        else if (pathClear(sim, c, player, 0.2)) { c.phase = 'parking'; c.t = 0; c.v = 0; c.blockedT = 0; }
        else { c.v = 0; c.blockedT += dt; if (c.blockedT > 12) { c.stall = null; c.t = 0; c.blockedT = 0; } }
      }
    }
    n.x = c.x; n.z = c.z; n.yaw = c.yaw;
  } else if (c.phase === 'parking' || (c.phase === 'leaving' && c.t > 0)) {
    const st = c.stall!, park = c.phase === 'parking', T = park ? 6 : 5;
    const u0 = Math.min(1, (c.t - dt) / T), u = Math.min(1, c.t / T);
    const pu = park ? u : 1 - u, b = carBox({ ...parkPose(st, pu), len: c.len }, 0.3);
    const hit = sim.bikes.some((k) => circleHitsObb(b, k.x, k.z, R_BIKE + 0.3)) || sim.npcs.some((o) => o.mode !== 'driving' && o.id !== c.driver && circleHitsObb(b, o.x, o.z, R_NPC)) || (!player.driving && circleHitsObb(b, player.x, player.z, 0.9)) || (!!player.vehicle && obbOverlap(b, player.vehicle));
    if (hit) c.t = u0 * T; // wait, mid-manoeuvre, until they have moved
    else setPose(c, parkPose(st, pu));
    c.braking = park; c.blinker = park ? 1 : -1;
    n.x = c.x; n.z = c.z; n.yaw = c.yaw;
    if (!hit && u >= 1) {
      if (park) { c.phase = 'parked'; c.t = 0; c.blinker = 0; c.braking = false; sim.stats.parked++; n.mode = 'getting_out'; n.t = 0; }
      else { c.s = (st.s + PULL_PAST_FT) % LOOP_LEN[c.loop]; c.v = 4; c.phase = 'drive'; c.stall = null; c.t = 0; c.blinker = 0; sim.stats.leftStall++; }
    }
  } else if (c.phase === 'waiting') {
    c.blinker = -1;
    if (c.t > 1.2 && laneClearFor(sim, c, player)) { c.phase = 'leaving'; c.t = 1e-4; }
  }
}

/** The lowest limit between here and where braking for it would have to start. */
function limitAhead(loop: LoopId, s: number, v: number): number {
  let m = 99;
  for (let d = 0; d <= 10 + (v * v) / 12; d += 5) { const p = loopPose(loop, s + d), l = speedLimitAt(p.x, p.z); if (l) m = Math.min(m, l); }
  return m === 99 ? 15 : m;
}

function stepService(sim: DowntownSim, c: SimService, dt: number, player: PlayerView) {
  let gap = 200, vLead = CRUISE;
  const see = (g: number, vv: number) => { if (g < gap) { gap = g; vLead = vv; } }, half = c.len / 2;
  sharedGap(sim, c, c.wide, see);
  for (const o of sim.cars) {
    if (o.loop !== c.loop) continue;
    if (o.phase === 'drive') see(ahead(c.loop, c.s, o.s) - half - o.len / 2, o.v);
    else if (o.stall && (o.phase === 'parking' || (o.phase === 'leaving' && o.t > 0))) { const d = ahead(c.loop, c.s, o.stall.s); if (d < 150) see(d - half - 13, 0); const f = ahead(c.loop, c.s, o.stall.s + PULL_PAST_FT); if (f < 60) see(f - half - o.len / 2, 0); }
  }
  const stop = ahead(c.loop, c.s + half, STOP_S[c.loop]), ph = sim.signal.phase;
  if (ph !== 'cars' && stop < 140 && (ph !== 'yellow' || stop > (c.v * c.v) / 14)) see(stop, 0);
  // The driver of the tow truck and the crews know their own people; everyone else stops for them.
  const job0 = (c as CrewTruck).goal, crewed = job0 !== undefined, foot = crewed ? [] : crewOnFoot(sim.repairs);
  const reach = Math.min(60, 16 + c.v * 2.4), pv = sim.repairs.car.hooked ? null : player.vehicle;
  for (let d = half + 0.5; d < half + reach; d += 2) {
    const p = loopPose(c.loop, c.s + d), slab: Obb = { x: p.x, z: p.z, yaw: p.yaw, hx: c.wide / 2 + 0.7, hz: 1.2, y0: 0, y1: 6 };
    if (sim.npcs.some((n) => n.mode !== 'driving' && n.seat < 0.5 && circleHitsObb(slab, n.x, n.z, R_NPC)) || foot.some((n) => circleHitsObb(slab, n.x, n.z, R_NPC)) || (!player.driving && circleHitsObb(slab, player.x, player.z, 0.9)) || (pv && obbOverlap(slab, pv))) { see(d - half - 1.5, 0); break; }
  }
  if (c.stay > 0) { c.stay -= dt; c.v = 0; c.hazards = true; c.braking = true; if (c.stay <= 0 && !crewed) { c.hazards = false; c.next = (c.next + 1) % c.stops.length; c.done++; } return; }
  const job = ahead(c.loop, c.s, crewed ? job0 : c.stops[c.next]);
  if (job < 150) see(job + 1.2, 0);
  if (job < 60 && !(crewed && (c as CrewTruck).at === 'homing')) c.hazards = true;
  const curve = [-c.len / 2, 0, 10, 24].some((d) => loopPose(c.loop, c.s + c.truckLen / 2 + d).curve);
  const v0 = Math.min(curve ? CORNER_MPH.truck * MPH : CRUISE, limitAhead(c.loop, c.s + half, c.v) * MPH * 0.9), want = 5 + c.v * 1.4 + Math.max(0, (c.v * (c.v - vLead)) / 12);
  const a = Math.max(gap < 3 ? -26 : -11, Math.min(3.6, 3.6 * (1 - Math.min(3, Math.pow(c.v / v0, 4)) - Math.pow(want / Math.max(0.2, gap + 2), 2))));
  c.v = Math.max(0, c.v + a * dt);
  if (gap < 1.4 && c.v < 3) c.v = 0;
  c.braking = a < -1.2 || c.v < 0.3;
  c.s = (c.s + Math.min(c.v * dt, Math.max(0, gap - 0.4))) % LOOP_LEN[c.loop];
  if (!crewed && job < 2.4 && c.v < 1) { c.stay = 11; c.v = 0; }
  placeService(c);
}

function stepBike(sim: DowntownSim, b: SimBike, dt: number, player: PlayerView) {
  const L = BIKE_LEN[b.loop], to = (s: number) => (((s - b.s) % L) + L) % L;
  let gap = 200;
  for (const o of sim.bikes) if (o !== b && o.loop === b.loop) gap = Math.min(gap, to(o.s) - 6.6 + Math.min(3, o.v * 0.2));
  const stop = to(BIKE_STOP[b.loop]) - 3.2;
  if (sim.signal.phase !== 'cars' && stop > -1 && stop < 90 && (sim.signal.phase !== 'yellow' || stop > (b.v * b.v) / 14)) gap = Math.min(gap, stop);
  const boxes: Obb[] = [...sim.cars.filter((c) => Math.abs(c.x - b.x) < 40 && Math.abs(c.z - b.z) < 40 && (c.phase === 'parking' || c.phase === 'leaving')).map((c) => carBox(c, 0.5)), ...sim.service.filter((c) => Math.hypot(c.x - b.x, c.z - b.z) < 60).flatMap((c) => serviceBoxes(c, 0.15))];
  if (player.vehicle) boxes.push(player.vehicle);
  const reach = Math.min(34, 7 + b.v * 1.7), foot = crewOnFoot(sim.repairs);
  // A car swinging out of or into the space ahead gets the whole width of the lane.
  for (const c of sim.cars) if (c.loop === b.loop && c.stall && (c.phase === 'parking' || (c.phase === 'leaving' && c.t > 0))) { const d = to(b.loop === 'outer' ? c.stall.x - (BIKE_LOOPS.outer.x0 + BIKE_LOOPS.outer.r) : BIKE_LOOPS.inner.x1 - BIKE_LOOPS.inner.r - c.stall.x) - 14 - 3; if (d > -8 && d < 60) gap = Math.min(gap, Math.max(0, d)); }
  // Trucks swing wide in a corner: wait outside it until they are through.
  for (const k of CORNERS) if (sim.service.some((c) => Math.hypot(c.x - k.x, c.z - k.z) < 36 || (c.trailer && Math.hypot(c.trailer.x - k.x, c.trailer.z - k.z) < 26))) for (let d = 3; d < 40; d += 1.5) { const p = bikePose(b.loop, b.s + d); if (Math.hypot(p.x - k.x, p.z - k.z) < 27) { if (d > 4.4) gap = Math.min(gap, d - 4); break; } }
  for (let d = 3; d < 3 + reach; d += 1) {
    const p = bikePose(b.loop, b.s + d);
    if (boxes.some((o) => circleHitsObb(o, p.x, p.z, R_BIKE)) || sim.npcs.some((n) => n.mode !== 'driving' && n.seat < 0.5 && Math.hypot(n.x - p.x, n.z - p.z) < R_NPC + 1.1) || (!player.driving && Math.hypot(player.x - p.x, player.z - p.z) < 2.1) || foot.some((n) => Math.hypot(n.x - p.x, n.z - p.z) < 1.9)) { gap = Math.min(gap, d - 4); break; }
  }
  const curve = bikePose(b.loop, b.s + 6).curve || bikePose(b.loop, b.s).curve, v0 = Math.min(BIKE_MPH * MPH * b.pace, curve ? (b.loop === 'inner' ? 7.5 : 11) : 99), want = 2 + b.v * 0.9 + (b.v * b.v) / 14;
  const a = Math.max(-15, Math.min(3.4, 3.4 * (1 - Math.min(3, Math.pow(b.v / v0, 4)) - Math.pow(want / Math.max(0.15, gap + 1), 2))));
  b.v = Math.max(0, b.v + a * dt);
  if (gap < 0.6) b.v = Math.min(b.v, Math.max(0, gap) * 2);
  b.braking = a < -2;
  const step = Math.min(b.v * dt, Math.max(0, gap));
  b.s = (b.s + step) % L; b.rolled += step;
  if (a > -0.4) b.pedalled += (step / 5.9) * Math.PI * 2 * 0.62; // coasts while slowing
  const p = bikePose(b.loop, b.s);
  b.x = p.x; b.z = p.z; b.yaw = p.yaw;
}

// ── People ──
/** Open grass between the benches and picnic tables. */
const parkSpot = (rand: () => number): Vec => ({ x: [233, 251, 273, 291][Math.floor(rand() * 4)] + rand() * 2 - 1, z: 70 + rand() * 6 });
function pickWalk(sim: DowntownSim, n: SimNpc): Vec & { goal: string } {
  const shops = SHOPS.filter((s) => s.id !== 'townhall' || n.rand() < 0.4);
  const r = n.rand();
  if (r < 0.5) { const s = shops[Math.floor(n.rand() * shops.length)], sp = shopCustomerSpots(s); const at = sp[Math.floor(n.rand() * sp.length)]; return { ...at, goal: s.name }; }
  if (r < 0.75) return { ...parkSpot(n.rand), goal: 'the park' };
  const c = RING[Math.floor(n.rand() * RING.length)];
  return { x: c.x, z: c.z, goal: 'a stroll round the block' };
}
/** Round-the-block targets go along the ring; anything else uses the sidewalks and crosswalk. */
function walkRoute(n: SimNpc, to: Vec): Waypoint[] {
  const far = to.z < 60 && (to.x < 140 || to.x > 300);
  const isFar = n.z < 60 && (n.x < 140 || n.x > 300);
  if (!far && !isFar) return routeTo(n, to);
  const w: Waypoint[] = [];
  let from: Vec = n;
  if (isFar) { const x = n.x < 200 ? 130 : 310; w.push({ x, z: NORTH_WALK_Z }); from = { x, z: NORTH_WALK_Z }; }
  if (!far) return [...w, ...routeTo(from, to)];
  const x = to.x < 200 ? 130 : 310;
  return [...w, ...routeTo(from, { x, z: NORTH_WALK_Z }), { x: to.x, z: to.z }];
}

function stepNpc(sim: DowntownSim, n: SimNpc, dt: number, player: PlayerView) {
  n.t += dt; n.wave = Math.max(0, n.wave - dt); n.waveCool -= dt; n.pass = Math.max(0, n.pass - dt);
  const car = n.carId ? sim.cars.find((c) => c.id === n.carId)! : null;
  if (n.mode === 'driving') return;
  if (n.mode === 'getting_out' || n.mode === 'getting_in') {
    const out = n.mode === 'getting_out', T = 2.6, u = Math.min(1, n.t / T), c = car!;
    // Door opens, body moves, door shuts.
    c.door = u < 0.3 ? u / 0.3 : u > 0.75 ? (1 - u) / 0.25 : 1;
    const m = Math.max(0, Math.min(1, (u - 0.3) / 0.45)), e = m * m * (3 - 2 * m);
    n.seat = out ? 1 - e : e;
    const a = seatSpot(c), b = doorSpot(c);
    n.x = b.x + (a.x - b.x) * n.seat; n.z = b.z + (a.z - b.z) * n.seat; n.yaw = c.yaw; n.speed = 0;
    if (u >= 1) {
      c.door = 0;
      if (out) {
        n.seat = 0; sim.stats.gotOut++;
        const where = c.stall!.near, spots = where === 'park' || where === 'home' ? null : shopCustomerSpots(n.rand() < 0.6 ? shopById(where as 'hardware') : SHOPS[Math.floor(n.rand() * SHOPS.length)]);
        const to = spots ? spots[Math.floor(n.rand() * spots.length)] : parkSpot(n.rand);
        // Round the back of the car to the kerb.
        const back = carPoint(c, CAR_W / 2 + 1, -c.len / 2 - 2), kerb = { x: back.x, z: c.loop === 'outer' ? SOUTH_WALK_Z : NORTH_WALK_Z };
        n.path = [back, kerb, ...routeTo(kerb, to)];
        n.mode = 'walk'; n.goal = spots ? 'the shops' : 'the park'; n.stuck = 0;
        n.then = () => { if (spots) sim.stats.shopVisits++; n.dwell = 9 + n.rand() * 12; };
      } else { n.seat = 1; n.mode = 'driving'; sim.stats.gotIn++; c.phase = 'waiting'; c.t = 0; }
    }
    return;
  }

  const toPlayer = Math.hypot(player.x - n.x, player.z - n.z);
  // At work the mechanic goes where the job goes (engine/downtown/garage).
  if (n.cast.routine === 'mechanic') {
    const w = garage.who, busy = !!garage.job || w.speed > 0;
    n.x = w.x; n.z = w.z; n.speed = w.speed; n.walkPhase = w.phase; n.mode = w.speed > 0 ? 'walk' : sim.talking === n.id ? 'talk' : 'idle';
    if (busy) { n.yaw = w.yaw; n.wave = 0; return; }
    face(n, toPlayer < 14 && !player.driving ? Math.atan2(player.x - n.x, player.z - n.z) : HOME.yaw, dt * 5); w.yaw = n.yaw;
    if (toPlayer < 16 && toPlayer > 4 && n.waveCool <= 0) { n.wave = 1.8; n.waveCool = 18; }
    return;
  }
  if (sim.talking === n.id) {
    n.mode = 'talk'; n.speed = 0;
    face(n, Math.atan2(player.x - n.x, player.z - n.z), dt * 7);
    return;
  }
  if (n.mode === 'talk') n.mode = n.path.length ? 'walk' : 'idle';

  if (n.mode === 'idle') {
    n.speed = 0;
    if (toPlayer < 11 && !player.driving) {
      face(n, Math.atan2(player.x - n.x, player.z - n.z), dt * 4);
      if (n.waveCool <= 0 && toPlayer > 3) { n.wave = 1.8; n.waveCool = 16; }
    } else if (n.cast.routine === 'keeper') face(n, Math.PI, dt * 2);
    else if (n.cast.post && Math.hypot(n.x - n.home.x, n.z - n.home.z) < 2.5) face(n, n.cast.post.yaw, dt * 2);
    n.dwell -= dt;
    if (n.dwell > 0) return;
    if (n.cast.routine === 'walker') {
      const to = pickWalk(sim, n);
      n.path = walkRoute(n, to); n.goal = to.goal; n.mode = 'walk';
      n.then = () => { n.dwell = 5 + n.rand() * 9; if (SHOPS.some((s) => s.name === to.goal)) sim.stats.shopVisits++; };
    } else if (n.cast.routine === 'driver' && car) {
      const back = carPoint(car, CAR_W / 2 + 1, -car.len / 2 - 2), kerb = { x: back.x, z: car.loop === 'outer' ? SOUTH_WALK_Z : NORTH_WALK_Z };
      n.path = [...routeTo(n, kerb), back, doorSpot(car)];
      n.goal = 'their car'; n.mode = 'walk';
      n.then = () => { n.mode = 'getting_in'; n.t = 0; };
    } else if (Math.hypot(n.x - n.home.x, n.z - n.home.z) > 2.5) {
      n.path = routeTo(n, n.home); n.goal = 'back to work'; n.mode = 'walk';
    }
    return;
  }

  // walk / wait
  const w = n.path[0];
  if (!w) { n.mode = 'idle'; n.speed = 0; const f = n.then; n.then = null; n.dwell = 6; f?.(); return; }
  if (w.cross && !n.crossing) {
    const go = sim.signal.phase === 'walk' && sim.signal.left > WALK_START_MIN_LEFT;
    if (!go) { n.mode = 'wait'; n.speed = 0; face(n, Math.atan2(w.x - n.x, w.z - n.z), dt * 5); return; }
    n.crossing = true;
  }
  n.mode = 'walk';
  let dx = w.x - n.x, dz = w.z - n.z;
  const d = Math.hypot(dx, dz);
  if (d < (n.path.length === 1 ? 0.35 : 0.9)) {
    if (w.cross) { n.crossing = false; sim.stats.crossed++; }
    n.path.shift();
    return;
  }
  dx /= d; dz /= d;
  // Keep right: step round people coming the other way, and stop for the player.
  let vx = dx, vz = dz, slow = 1;
  if (n.pass <= 0) {
    for (const o of sim.npcs) {
      if (o === n || o.mode === 'driving' || o.seat > 0.5) continue;
      const ox = o.x - n.x, oz = o.z - n.z, od = Math.hypot(ox, oz);
      if (od > 4 || ox * dx + oz * dz < 0) continue;
      const k = (4 - od) / 4;
      vx += -dz * k * 1.3; vz += dx * k * 1.3;
      if (od < 1.5) slow = Math.min(slow, 0.35);
    }
    if (!player.driving && toPlayer < 5 && (player.x - n.x) * dx + (player.z - n.z) * dz > 0) {
      const k = (5 - toPlayer) / 5;
      vx += -dz * k * 1.6; vz += dx * k * 1.6;
      if (toPlayer < 1.9) slow = 0;
      if (n.waveCool <= 0) { n.wave = 1.6; n.waveCool = 18; }
    }
  }
  if (n.pass > 0) { vx += -dz * n.dodge; vz += dx * n.dodge; }
  const vl = Math.hypot(vx, vz) || 1, speed = WALK * n.spec.motion.walkSpeedMul * slow * (n.crossing ? 1.1 : 1);
  n.speed += (speed - n.speed) * Math.min(1, dt * 5);
  const ox = n.x, oz = n.z;
  let nx = n.x + (vx / vl) * n.speed * dt, nz = n.z + (vz / vl) * n.speed * dt;
  for (const b of sim.solids) if (Math.abs(b.x - nx) < 12 && Math.abs(b.z - nz) < 12) ({ x: nx, z: nz } = pushCircleOut(b, nx, nz, R_NPC - 0.1));
  for (const c of sim.cars) if (c.phase !== 'drive' && Math.abs(c.x - nx) < 14 && Math.abs(c.z - nz) < 14) ({ x: nx, z: nz } = pushCircleOut(carBox(c), nx, nz, R_NPC - 0.1));
  if (player.vehicle) ({ x: nx, z: nz } = pushCircleOut(player.vehicle, nx, nz, R_NPC));
  // A closed area: wait at the cones until it opens.
  if (closedAt(sim.repairs, nx, nz, 1) && !closedAt(sim.repairs, ox, oz, 0.6)) { n.speed = 0; n.stuck = 0; return; }
  n.x = nx; n.z = nz;
  const moved = Math.hypot(n.x - ox, n.z - oz);
  n.walkPhase += (moved * Math.PI * 2) / (4.73 * n.spec.motion.strideMul);
  if (moved > 1e-4) face(n, Math.atan2(n.x - ox, n.z - oz), dt * 8);
  // Never deadlock: after a few seconds of no progress, slip past people.
  if (moved < WALK * dt * 0.25) n.stuck += dt; else n.stuck = Math.max(0, n.stuck - dt * 2);
  if (n.stuck > 2.5) { n.pass = 1.6; n.stuck = 0; n.dodge = n.dodge > 0 ? -1.4 : 1.4; }
}

/** Advance the town. Steps are capped so a slow frame cannot jump anyone through anything. */
export function stepDowntown(sim: DowntownSim, dt: number, player: PlayerView): void {
  let left = Math.min(dt, 0.25);
  while (left > 1e-6) {
    const h = Math.min(left, 1 / 30);
    left -= h;
    sim.t += h;
    stepSignal(sim, h);
    for (const c of sim.cars) stepCar(sim, c, h, player);
    for (const c of sim.service) stepService(sim, c, h, player);
    for (const b of sim.bikes) stepBike(sim, b, h, player);
    for (const n of sim.npcs) stepNpc(sim, n, h, player);
    stepRepairs(sim, sim.repairs, h, player);
  }
}
