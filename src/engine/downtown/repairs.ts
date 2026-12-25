/**
 * Crashes and what the town does about them. Wood, plastic and thin posts give way when a car hits them hard; iron
 * bollards and buildings stop it. Then it goes as in real life: someone calls it in, the officer blocks the area off,
 * the tow truck takes a car that cannot drive, the city crew clears up and rebuilds, and the officer opens it again.
 * Pure: no three.js, no React.
 */
import type { Obb } from '../assetCollision';
import { circleHitsObb, obbOverlap } from '../assetCollision';
import { surfaceY, YARD_DRIVES } from './ground';
import { LOOPS, LOOP_LEN, loopPose, type Vec } from './layout';
import { BIKE_LOOPS, MPH, SPEED_SIGNS } from './roadRules';
import type { DowntownSim, PlayerView, SimService } from './sim';

export type ThingKind = 'fence' | 'bin' | 'mailbox' | 'sign' | 'hydrant' | 'planter' | 'bollard';
/** `breaksAt`: the speed (miles an hour) that breaks it. `who`: who puts it right. `cost`: the driver's bill. */
export const KINDS: Readonly<Record<ThingKind, { name: string; model: string; breaksAt: number; who: 'city' | 'citizen'; cost: number; hx: number; hz: number; tall: number; slows: number; fixS: number }>> = {
  fence: { name: 'wood fence', model: '/models/outdoor/ext_fence_picket_4.glb', breaksAt: 5, who: 'city', cost: 12, hx: 2, hz: 0.2, tall: 3.4, slows: 0.88, fixS: 5 },
  bin: { name: 'trash and recycling bin', model: '/models/phase12_vehicles/street_bin_trash_recycle.glb', breaksAt: 7, who: 'city', cost: 20, hx: 2.1, hz: 1, tall: 3.4, slows: 0.86, fixS: 4 },
  mailbox: { name: 'mailbox', model: '/models/outdoor/ext_mailbox_post.glb', breaksAt: 6, who: 'citizen', cost: 10, hx: 0.4, hz: 0.6, tall: 3.8, slows: 0.92, fixS: 6 },
  sign: { name: 'speed sign', model: '/models/phase12_vehicles/street_sign_speed_limit_25.glb', breaksAt: 8, who: 'city', cost: 25, hx: 0.25, hz: 0.25, tall: 9, slows: 0.9, fixS: 6 },
  hydrant: { name: 'fire hydrant', model: '/models/phase12_vehicles/street_hydrant_class_a.glb', breaksAt: 14, who: 'city', cost: 60, hx: 0.6, hz: 0.6, tall: 2.8, slows: 0.6, fixS: 9 },
  planter: { name: 'planter', model: '/models/outdoor/ext_planter_box.glb', breaksAt: 8, who: 'city', cost: 15, hx: 1.2, hz: 0.6, tall: 1.6, slows: 0.8, fixS: 4 },
  bollard: { name: 'iron bollard', model: '/models/phase12_vehicles/street_bollard_steel_6in_42.glb', breaksAt: Infinity, who: 'city', cost: 0, hx: 0.42, hz: 0.42, tall: 3.5, slows: 0, fixS: 0 },
};
export interface Thing { id: string; kind: ThingKind; x: number; z: number; yaw: number; state: 'whole' | 'broken' | 'cleared' | 'fixing'; /** Way it was knocked, how hard (ft/s), when (sim time), and how far repaired (0 to 1). */ push: Vec; hit: number; at: number; fix: number }
const H = Math.PI / 2;
const T = (kind: ThingKind, x: number, z: number, yaw = 0): Omit<Thing, 'id'> => ({ kind, x, z, yaw, state: 'whole', push: { x: 0, z: 1 }, hit: 0, at: 0, fix: 1 });
/** Gaps in the park fence line up with the paths people use. */
const FENCE_X = Array.from({ length: 20 }, (_, i) => 224.5 + i * 4).filter((x) => ![233, 251, 273, 291].some((g) => Math.abs(x - g) < 4.4));
export const makeThings = (): Thing[] => [
  ...FENCE_X.map((x) => T('fence', x, 87.2)), ...[52, 56, 60, 64, 68, 72].map((z) => T('fence', 303.6, z, H)),
  T('bin', 151, 146, Math.PI), T('bin', 230.5, 146, Math.PI), T('bin', 267, 90, 0),
  T('mailbox', 187, -11.6, Math.PI), T('mailbox', 241, -11.6, Math.PI), T('mailbox', 296, -11.6, Math.PI),
  T('hydrant', 146.5, 139.2, Math.PI), T('hydrant', 262, 94.9), T('hydrant', 126.9 + 1.4, 30, H),
  T('planter', 160, 145.6), T('planter', 186, 145.6), T('planter', 266.5, 145.8),
  ...SPEED_SIGNS.map((s) => T('sign', s.x, s.z, s.yaw)),
  // Iron, round the pump, at both ends of the crossing and in front of the café and Town Hall.
  ...([[299.6, 148.4], [306.4, 148.4], [299.6, 155.4], [306.4, 155.4], [206.2, 139], [217.8, 139], [206.2, 95], [217.8, 95], [166, 139.2], [174, 139.2], [190, 139.2], [214, 146.4]] as const).map(([x, z]) => T('bollard', x, z)),
].map((t, i) => ({ ...t, id: `${t.kind}_${i}` }));
export const thingBox = (t: Thing): Obb => ({ x: t.x, z: t.z, yaw: t.yaw, hx: KINDS[t.kind].hx, hz: KINDS[t.kind].hz, y0: 0, y1: KINDS[t.kind].tall });
export const standing = (t: Thing) => t.state === 'whole' || (t.state === 'fixing' && t.fix > 0.5);

// ── The crew ──
export type CrewId = 'police' | 'tow' | 'dump';
export interface CrewTruck extends SimService { model: CrewId; at: 'yard' | 'leaving' | 'road' | 'site' | 'homing' | 'entering'; u: number; slot: Vec; /** Distance along the loop to stop at. */ goal: number }
const SLOT_X = 384, CREW: readonly [CrewId, number, number, number][] = [['police', 16.6, 6.4, 18], ['tow', 28, 8.1, 34], ['dump', 28, 8.1, 50]];
const { x1: LX, z0: LZ0, z1: LZ1, r: LR } = LOOPS.outer;
/** Distance along the outer loop at a spot on Central Avenue. */
const centralS = (z: number) => LX - LOOPS.outer.x0 - 2 * LR + H * LR + (LZ1 - LR - z);
export const OUT_S = centralS(8), IN_S = centralS(98);
type P2 = [number, number];
/** The drives as smooth lines: out to the west and north into the lane, in from the lane and round behind the bays. */
const curve = (pts: readonly P2[]): { x: number; z: number; yaw: number }[] => {
  const out: { x: number; z: number; yaw: number }[] = [], q = (i: number) => pts[Math.max(0, Math.min(pts.length - 1, i))];
  for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < 24; k++) { const t = k / 24, [a, b, c, d] = [q(i - 1), q(i), q(i + 1), q(i + 2)], f = (n: 0 | 1) => 0.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t * t * t); out.push({ x: f(0), z: f(1), yaw: 0 }); }
  const e = pts[pts.length - 1]; out.push({ x: e[0], z: e[1], yaw: 0 });
  out.forEach((p, i) => { const n = out[Math.min(out.length - 1, i + 1)], m = out[Math.max(0, i - 1)]; p.yaw = Math.atan2(n.x - m.x, n.z - m.z); });
  return out;
};
const lengthOf = (c: readonly Vec[]) => c.reduce((s, p, i) => (i ? s + Math.hypot(p.x - c[i - 1].x, p.z - c[i - 1].z) : 0), 0);
const along = (c: { x: number; z: number; yaw: number }[], u: number) => { let d = u; for (let i = 1; i < c.length; i++) { const l = Math.hypot(c[i].x - c[i - 1].x, c[i].z - c[i - 1].z); if (d <= l) { const k = l ? d / l : 0; const dy = Math.atan2(Math.sin(c[i].yaw - c[i - 1].yaw), Math.cos(c[i].yaw - c[i - 1].yaw)); return { x: c[i - 1].x + (c[i].x - c[i - 1].x) * k, z: c[i - 1].z + (c[i].z - c[i - 1].z) * k, yaw: c[i - 1].yaw + dy * k }; } d -= l; } return c[c.length - 1]; };
const [DOOR_OUT, DOOR_IN] = YARD_DRIVES;
export const outPath = (z: number) => curve([[SLOT_X, z], [SLOT_X - 8, z], [360, (z + DOOR_OUT) / 2], [348, DOOR_OUT], [338, DOOR_OUT - 3], [LX + 1.6, DOOR_OUT - 11], [LX, 16], [LX, 8]]);
export const inPath = (z: number) => curve([[LX, 98], [LX, 90], [LX + 2.5, 80.5], [338, DOOR_IN + 2.5], [348, DOOR_IN], [372, 73], [394, 73], [404, 66], [406, (z + 66) / 2], [402, z + 2], [394, z], [SLOT_X, z]]);

export type Stage = 'called' | 'closing' | 'towing' | 'clearing' | 'repairing' | 'opening' | 'done';
export const STAGE_TEXT: Record<Stage, string> = { called: 'Called in', closing: 'Closing the area', towing: 'Towing the car', clearing: 'Clearing up', repairing: 'Rebuilding', opening: 'Checking and reopening', done: 'Open again' };
export interface Worker { id: string; name: string; role: 'officer' | 'crew' | 'neighbour'; x: number; z: number; yaw: number; moving: boolean; doing: 'stand' | 'sweep' | 'fix' | 'cone'; to: Vec; phase: number }
export interface Incident { id: number; x: number; z: number; r: number; things: string[]; who: 'city' | 'citizen'; stage: Stage; t: number; cones: { x: number; z: number; up: boolean }[]; workers: Worker[]; tow: boolean; mess: number; log: { stage: Stage; at: number }[] }
/** The player's car after knocks: 1 or more and it will not drive. */
export interface TownCarHealth { damage: number; hooked: boolean; fixedAt: number }
export interface Repairs { things: Thing[]; incidents: Incident[]; crew: CrewTruck[]; car: TownCarHealth; /** Lines for the player, taken by the screen. */ news: string[]; fixed: number; seq: number; bill: number }

export function createRepairs(): Repairs {
  return {
    things: makeThings(), incidents: [], car: { damage: 0, hooked: false, fixedAt: 0 }, news: [], fixed: 0, seq: 1, bill: 0,
    crew: CREW.map(([model, len, wide, z]): CrewTruck => ({ id: model, model, job: model, loop: 'outer', len, truckLen: len, wide, s: 0, v: 0, x: SLOT_X, z, yaw: -H, trailer: null, stops: [], next: 0, stay: 0, hazards: false, braking: false, done: 0, at: 'yard', u: 0, slot: { x: SLOT_X, z }, goal: 0 })),
  };
}

/** A vehicle's body against everything that can break. True when something holds it back. */
export function crash(r: Repairs, body: Obb, speed: number, t: number): boolean {
  const mph = Math.abs(speed) / MPH; let held = false;
  for (const q of r.things) {
    if (!standing(q) || Math.abs(q.x - body.x) > 16 || Math.abs(q.z - body.z) > 16 || !obbOverlap(body, thingBox(q))) continue;
    if (mph < KINDS[q.kind].breaksAt) { held = true; continue; }
    const s = Math.sign(speed) || 1;
    q.state = 'broken'; q.fix = 0; q.at = t; q.hit = Math.abs(speed); q.push = { x: Math.sin(body.yaw) * s, z: Math.cos(body.yaw) * s };
    r.bill += KINDS[q.kind].cost; report(r, q);
  }
  return held;
}
/** Stopping dead against something solid hurts the car: a scrape at 10, undriveable at about 30. Town-speed bumps leave dents but never kill the engine. */
export function thump(r: Repairs, lostFtS: number, at: Vec): number {
  const mph = lostFtS / MPH; if (mph < 9) return 0;
  const was = r.car.damage; r.car.damage = Math.min(mph < 20 ? Math.max(was, 0.7) : 1.2, was + (mph - 6) / 24);
  if (was < 1 && r.car.damage >= 1) { const i = open(r, at.x, at.z, 'city'); i.tow = true; r.news.push('The car will not start. The tow truck is on its way. Press E to get out.'); }
  return r.car.damage;
}
function open(r: Repairs, x: number, z: number, who: 'city' | 'citizen'): Incident {
  const near = r.incidents.find((i) => i.stage !== 'done' && i.stage !== 'opening' && Math.hypot(i.x - x, i.z - z) < 38);
  if (near) { if (who === 'city' && near.who === 'citizen' && near.stage === 'called') near.who = 'city'; return near; }
  const i: Incident = { id: r.seq++, x, z, r: 8, things: [], who, stage: 'called', t: 0, cones: [], workers: [], tow: false, mess: 0, log: [{ stage: 'called', at: 0 }] };
  r.incidents.push(i); return i;
}
function report(r: Repairs, q: Thing) {
  const i = open(r, q.x, q.z, KINDS[q.kind].who), n = i.things.length;
  i.things.push(q.id); i.mess = 1;
  if (!n) r.news.push(i.who === 'citizen' ? `You knocked over a ${KINDS[q.kind].name}. Its owner is coming out to fix it.` : `You broke a ${KINDS[q.kind].name}. The city has been called.`);
  const all = r.things.filter((t) => i.things.includes(t.id));
  i.x = all.reduce((s, t) => s + t.x, 0) / all.length; i.z = all.reduce((s, t) => s + t.z, 0) / all.length;
  i.r = Math.min(16, Math.max(6, ...all.map((t) => Math.hypot(t.x - i.x, t.z - i.z) + 5)));
}
/** People and bikes keep out of a closed area. */
export const closedAt = (r: Repairs | undefined, x: number, z: number, pad = 0): Incident | null => r?.incidents.find((i) => i.cones.some((c) => c.up) && i.stage !== 'done' && Math.hypot(i.x - x, i.z - z) < i.r + pad) ?? null;
/** The spot on the outer lane nearest to somewhere. */
export function nearestS(x: number, z: number): number { let best = 0, d = 1e9; for (let s = 0; s < LOOP_LEN.outer; s += 2) { const p = loopPose('outer', s), q = Math.hypot(p.x - x, p.z - z); if (q < d) { d = q; best = s; } } return best; }
const wrap = (s: number) => ((s % LOOP_LEN.outer) + LOOP_LEN.outer) % LOOP_LEN.outer;

const NAMES = ['Ike', 'Noor', 'Gus', 'Sunny'], HOMES: readonly Vec[] = [{ x: 162, z: -4 }, { x: 216, z: -4 }, { x: 270, z: -4 }];
const worker = (role: Worker['role'], name: string, x: number, z: number): Worker => ({ id: `${role}_${name}`, name, role, x, z, yaw: 0, moving: false, doing: 'stand', to: { x, z }, phase: 0 });
/** Beside a stopped truck, on the kerb side. */
const beside = (c: CrewTruck, k: number): Vec => ({ x: c.x - Math.cos(c.yaw) * (c.wide / 2 + 1.6) + Math.sin(c.yaw) * k, z: c.z + Math.sin(c.yaw) * (c.wide / 2 + 1.6) + Math.cos(c.yaw) * k });

function step(i: Incident, stage: Stage) { i.stage = stage; i.t = 0; i.log.push({ stage, at: 0 }); }
/** Where a crew truck may go: nothing on the piece of drive ahead, and a clear gap in the lane when it joins. */
function laneFree(sim: DowntownSim, c: CrewTruck, s: number): boolean {
  const gap = (o: { s: number; len: number }) => { const a = wrap(s - o.s), b = wrap(o.s - s); return b < c.len / 2 + o.len / 2 + 8 || a < c.len / 2 + o.len / 2 + 46; };
  return !sim.cars.some((o) => o.loop === 'outer' && gap(o)) && !sim.service.some((o) => o !== c && o.loop === 'outer' && gap(o));
}
const bikesClear = (sim: DowntownSim, z: number) => { const bz = (b: { x: number; z: number }) => b.z - z; return !sim.bikes.some((b) => b.loop === 'outer' && Math.abs(b.x - BIKE_LOOPS.outer.x1) < 6 && bz(b) > -16 && bz(b) < 58); };

function drive(sim: DowntownSim, r: Repairs, c: CrewTruck, dt: number, player: PlayerView) {
  if (c.at === 'yard' || c.at === 'site' || c.at === 'road' || c.at === 'homing') return;
  const out = c.at === 'leaving', path = out ? outPath(c.slot.z) : inPath(c.slot.z), L = lengthOf(path), hold = out ? L - 58 : 12;
  const p = along(path, Math.min(L, c.u + c.len / 2 + 6)), here = along(path, c.u);
  const blocked = (!player.driving && Math.hypot(player.x - p.x, player.z - p.z) < 8) || (!!player.vehicle && obbOverlap({ x: p.x, z: p.z, yaw: p.yaw, hx: c.wide / 2 + 0.5, hz: 6, y0: 0, y1: 6 }, player.vehicle)) || r.crew.some((o) => o !== c && o.at !== 'yard' && o.at !== 'site' && Math.hypot(o.x - p.x, o.z - p.z) < 15 && !(o.at === 'road' || o.at === 'homing'));
  const wait = c.u > hold - 3 && c.u < hold + 1 && !(out ? laneFree(sim, c, OUT_S) && bikesClear(sim, DOOR_OUT - 8) : bikesClear(sim, DOOR_IN + 8));
  const want = blocked || wait ? 0 : Math.min(11, Math.max(2.5, (L - c.u) * (out ? 9 : 0.7)));
  c.v += Math.max(-14 * dt, Math.min(3.5 * dt, want - c.v)); c.v = Math.max(0, c.v); c.u += c.v * dt; c.braking = want < c.v; c.hazards = true;
  c.x = here.x; c.z = here.z; c.yaw = here.yaw;
  if (c.trailer) tail(c);
  if (c.u >= L - 0.4) { if (out) { c.at = 'road'; c.s = OUT_S; c.hazards = false; sim.service.push(c); } else { c.at = 'yard'; c.v = 0; c.hazards = false; c.yaw = -H; c.x = c.slot.x; c.z = c.slot.z; } }
}
/** A towed car follows the hitch. */
function tail(c: SimService) { const t = c.trailer!, hx = c.x - Math.sin(c.yaw) * (c.truckLen / 2 + 0.8), hz = c.z - Math.cos(c.yaw) * (c.truckLen / 2 + 0.8), ax = t.x - Math.sin(t.yaw) * 3, az = t.z - Math.cos(t.yaw) * 3; t.yaw = Math.atan2(hx - ax, hz - az); t.x = hx - Math.sin(t.yaw) * 8.3; t.z = hz - Math.cos(t.yaw) * 8.3; }

const send = (c: CrewTruck, goal: number) => { if (c.at === 'yard') { c.at = 'leaving'; c.u = 0; c.v = 0; } else if (c.at === 'homing') c.at = 'road'; c.goal = wrap(goal); };
const home = (c: CrewTruck) => { if (c.at === 'site') { c.at = 'homing'; c.stay = 0; c.hazards = false; c.goal = IN_S; } };
const arrived = (c: CrewTruck) => c.at === 'site';

/** One slice of time for every repair job. `carAt` moves the player's car while it is being towed. */
export function stepRepairs(sim: DowntownSim, r: Repairs, dt: number, player: PlayerView): void {
  const [police, tow, dump] = r.crew, near = (a: Vec, b: Vec, d: number) => Math.hypot(a.x - b.x, a.z - b.z) < d;
  const now = r.incidents.find((i) => i.who === 'city' && i.stage !== 'done');
  for (const i of r.incidents) {
    i.t += dt;
    if (i.stage === 'done') continue;
    const all = r.things.filter((t) => i.things.includes(t.id));
    for (const w of i.workers) {
      const d = Math.hypot(w.to.x - w.x, w.to.z - w.z); w.moving = d > 0.3;
      if (w.moving) { const k = Math.min(d, 4.4 * dt); w.x += ((w.to.x - w.x) / d) * k; w.z += ((w.to.z - w.z) / d) * k; w.yaw = Math.atan2(w.to.x - w.x, w.to.z - w.z); w.phase += (k * Math.PI * 2) / 4.73; }
    }
    // Neighbours mend their own things without trucks; the city has one crew, which takes jobs in turn.
    const city = i.who === 'city';
    if (city && i !== now) continue;
    if (i.stage === 'called') {
      if (i.t < 4) continue;
      if (city) {
        const s = nearestS(i.x, i.z); send(police, s + 34); if (i.tow) send(tow, s + (i.things.length ? 9 : 4)); if (i.things.length) send(dump, s - (i.tow ? 23 : 0));
        if (arrived(police)) { step(i, 'closing'); i.workers.push(worker('officer', 'Avery', beside(police, 2).x, beside(police, 2).z)); }
      } else { const h = HOMES.reduce((a, b) => (Math.hypot(a.x - i.x, a.z - i.z) < Math.hypot(b.x - i.x, b.z - i.z) ? a : b)); i.workers.push(worker('neighbour', NAMES[i.id % 4], h.x, h.z)); step(i, 'closing'); }
      if ((i.stage as Stage) === 'closing') {
        const n = city ? 8 : 3; i.cones = Array.from({ length: n }, (_, k) => { const a = (k / n) * Math.PI * 2 + 0.4; return { x: i.x + Math.cos(a) * i.r, z: i.z + Math.sin(a) * i.r, up: false }; });
        r.news.push(city ? 'The officer is closing the area. Please keep out of the cones.' : `${i.workers[0].name} is setting out cones.`);
      }
    } else if (i.stage === 'closing') {
      const w = i.workers[0], c = i.cones.find((q) => !q.up);
      if (c) { w.to = { x: c.x + (i.x - c.x) * 0.12, z: c.z + (i.z - c.z) * 0.12 }; w.doing = 'cone'; if (near(w, w.to, 0.5)) c.up = true; }
      else { w.doing = 'stand'; if (city) w.to = { x: i.x + i.r * 0.75, z: i.z + i.r * 0.75 }; step(i, i.tow ? 'towing' : 'clearing'); }
    } else if (i.stage === 'towing') {
      if (!arrived(tow)) { i.t = 0; continue; }
      if (!i.workers.some((w) => w.name === 'Lou')) { const b = beside(tow, -10); i.workers.push(worker('crew', 'Lou', b.x, b.z)); }
      if (player.driving) { i.t = Math.min(i.t, 1); continue; }
      const lou = i.workers.find((w) => w.name === 'Lou')!, v = player.vehicle;
      if (v && !r.car.hooked) { lou.to = { x: v.x - Math.cos(v.yaw) * (v.hx + 1.5), z: v.z + Math.sin(v.yaw) * (v.hx + 1.5) }; lou.doing = near(lou, lou.to, 0.5) ? 'fix' : 'stand'; }
      if (i.t > 9 && !r.car.hooked && v) { r.car.hooked = true; tow.trailer = { len: 15.4, x: v.x, z: v.z, yaw: v.yaw }; tow.len = tow.truckLen + 17.2; tow.s = wrap(tow.s - 8.6); r.news.push('The car is hooked up.'); }
      if (r.car.hooked && i.t > 16) { i.workers = i.workers.filter((w) => w !== lou); home(tow); if (i.things.length) step(i, 'clearing'); else { step(i, 'opening'); } }
    } else if (i.stage === 'clearing') {
      if (city && !arrived(dump)) { i.t = 0; continue; }
      if (city && !i.workers.some((w) => w.role === 'crew')) for (const [k, n] of [[-4, 'Ike'], [4, 'Noor']] as const) { const b = beside(dump, k); i.workers.push(worker('crew', n, b.x, b.z)); }
      const hands = i.workers.filter((w) => w.role !== 'officer');
      hands.forEach((w, k) => { const q = all[(k * 2 + Math.floor(i.t / 3)) % all.length]; if (q) w.to = { x: q.x + q.push.x * 2 + (k ? 1.4 : -1.4), z: q.z + q.push.z * 2 + 1.2 }; w.doing = 'sweep'; });
      if (hands.some((w) => near(w, w.to, 0.8))) i.mess = Math.max(0, i.mess - dt / (4 + all.length));
      if (i.mess <= 0) { for (const q of all) q.state = 'cleared'; step(i, 'repairing'); }
    } else if (i.stage === 'repairing') {
      const hands = i.workers.filter((w) => w.role !== 'officer'), todo = all.filter((q) => q.fix < 1);
      hands.forEach((w, k) => {
        const q = todo[k % Math.max(1, todo.length)]; if (!q) { w.doing = 'stand'; return; }
        const side = q.kind === 'fence' ? 1.25 : 1.5, sx = Math.sin(q.yaw), sz = Math.cos(q.yaw), sgn = (w.x - q.x) * sx + (w.z - q.z) * sz >= 0 ? 1 : -1, off = hands.length > 1 && todo.length < 2 ? (k ? 0.9 : -0.9) : 0;
        w.to = { x: q.x + sx * side * sgn + sz * off, z: q.z + sz * side * sgn - sx * off };
        if (near(w, w.to, 0.6)) { w.doing = 'fix'; w.yaw = Math.atan2(q.x - w.x, q.z - w.z); q.state = 'fixing'; q.fix = Math.min(1, q.fix + dt / KINDS[q.kind].fixS / (todo.length < 2 ? hands.length : 1)); if (q.fix >= 1) { q.state = 'whole'; r.fixed++; } } else w.doing = 'stand';
      });
      if (!todo.length) step(i, 'opening');
    } else if (i.stage === 'opening') {
      const w = i.workers[0], c = i.cones.find((q) => q.up);
      for (const q of i.workers.slice(1)) { q.doing = 'stand'; const b = beside(dump, 0); q.to = b; }
      if (c) { w.to = { x: c.x + (i.x - c.x) * 0.12, z: c.z + (i.z - c.z) * 0.12 }; w.doing = 'cone'; if (near(w, w.to, 0.5)) c.up = false; }
      else {
        w.doing = 'stand'; w.to = city ? beside(police, 2) : { x: i.x, z: -4 };
        if (i.workers.every((q) => near(q, q.to, 0.6)) || i.t > 40) { i.workers = []; step(i, 'done'); if (city) { home(police); home(dump); } r.news.push(city ? 'All repaired. The area is open again.' : 'All repaired. Thank you for waiting.'); if (r.bill) { r.news.push(`Repair bill: ${r.bill} coins.`); } }
      }
    }
  }
  r.incidents = r.incidents.filter((i) => i.stage !== 'done' || i.t < 1);
  // Trucks on the road stop at their job, or turn in at the yard.
  for (const c of r.crew) {
    drive(sim, r, c, dt, player);
    // It eases over to the kerb for the last few feet, and back into the lane when it sets off.
    const left = wrap(c.goal - c.s + 4), pull = c.at === 'site' || (c.at === 'road' && left < 34) ? 0.35 : 0; c.over = (c.over ?? 0) + Math.max(-0.9 * dt, Math.min(0.9 * dt, pull - (c.over ?? 0))) * (c.v > 0.3 || c.at === 'yard' ? 1 : 0);
    if ((c.at === 'road' || c.at === 'homing') && c.v < 1.2) {
      const d = wrap(c.goal - c.s + 4);
      if (d < 7) { if (c.at === 'road') { c.at = 'site'; c.stay = 1e9; } else if (bikesClear(sim, DOOR_IN + 8)) { c.at = 'entering'; c.u = 0; sim.service.splice(sim.service.indexOf(c), 1); if (c.trailer) c.len = c.truckLen; } }
    }
    if (c.at === 'yard' && c.trailer) { c.trailer = null; c.len = c.truckLen; r.car.hooked = false; r.car.fixedAt = sim.t + 6; }
  }
}
/** Things on foot that drivers must watch for. */
export const crewOnFoot = (r: Repairs | undefined): readonly Vec[] => (r ? r.incidents.flatMap((i) => i.workers) : []);
export const inThing = (r: Repairs, x: number, z: number, rad: number) => r.things.some((t) => standing(t) && circleHitsObb(thingBox(t), x, z, rad));
export const groundOf = (t: Vec) => surfaceY(t.x, t.z);

export interface DamageRule { id: string; rule: string; how: string }
export const DAMAGE_RULES: readonly DamageRule[] = [
  { id: 'D1', rule: 'Iron and buildings stop a car.', how: 'Bollards, lamp posts, walls and parked cars never give way. A slow bump scrapes the car; about 30 miles an hour leaves it undriveable.' },
  { id: 'D2', rule: 'Wood and light things break.', how: 'Fences, mailboxes, bins, planters, signs and hydrants break when hit fast enough. A gentle nudge does nothing.' },
  { id: 'D3', rule: 'Repairs go in the real order.', how: 'Called in, area closed with cones, car towed if it cannot drive, mess cleared, everything rebuilt, checked, reopened.' },
  { id: 'D4', rule: 'The right people come.', how: 'An officer closes the area, the tow truck takes the car, and the city truck brings the crew. A neighbour mends their own mailbox.' },
  { id: 'D5', rule: 'Everything ends up as it was.', how: 'Each broken thing goes back in the same place, whole, and the cones are taken away.' },
  { id: 'D6', rule: 'The driver pays.', how: 'The repair bill comes out of your coins, never more than you have.' },
  { id: 'D7', rule: 'Nobody is hurt.', how: 'Cars always stop for people, and people keep out of the closed area.' },
];
