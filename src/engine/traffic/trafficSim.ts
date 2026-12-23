/**
 * Town traffic (demo checklist section 5): cars on a lane loop and walkers on the sidewalk, in plain numbers so it
 * is testable without a renderer. Feet, seconds, world X (east) / Z (south), yaw 0 = facing +Z.
 *
 * Cars: Intelligent Driver Model car-following (Treiber 2000) with virtual stopped leaders for stop bars and for
 * anyone (walker or player) in the car's lane corridor; full stop + dwell at each stop bar; slower in the turns.
 * Walkers: keep right on the sidewalk, cross at crosswalks only when cars are stopped or far, keep personal space,
 * step aside for the player and wave when the player comes close and faces them.
 * Every walker and driver is a base NPC from npcFactory (built on the base avatar).
 */
import { makeNpc, seededRandom, type NpcRole, type NpcSpec } from '../npcFactory';

// ---------------------------------------------------------------------------------------------------- layout

export interface TrafficLayout {
  /** Road straight from x0 to x1; lanes at zEast (eastbound, +X) and zWest (westbound, -X). */
  x0: number;
  x1: number;
  zEast: number;
  zWest: number;
  /** Crosswalk centre lines (x) and half-width (ft). */
  crosswalks: number[];
  crosswalkHalfW: number;
  /** Stop bar distance before a crosswalk's near edge (ft). */
  stopBarFt: number;
  /** Sidewalk band (walkers) and the far curb where crossing walkers wait. */
  sidewalkZ: [number, number];
  farCurbZ: number;
  walkX0: number;
  walkX1: number;
}

/** Maple St in ?square=0,0: 24 ft road at z 34..58 (centre 46), 5 ft sidewalk at z 29.5..34.5, crosswalks at x = +-38. */
export const MAPLE_ST: TrafficLayout = {
  x0: -54,
  x1: 54,
  zEast: 52,
  zWest: 40,
  crosswalks: [-38, 38],
  crosswalkHalfW: 5,
  stopBarFt: 4,
  sidewalkZ: [29.9, 34.1],
  farCurbZ: 60,
  walkX0: -58,
  walkX1: 58,
};

export const TRAFFIC_TUNING = {
  /** IDM (ft, s): desired speed 15 mph, comfortable accel / decel, jam gap, time headway. */
  v0: 22,
  vTurn: 8,
  aMax: 6,
  bComf: 9,
  s0: 6,
  headway: 1.2,
  /** Full-stop dwell at a stop bar. */
  stopDwellS: 1.5,
  /** A person within this half-width of the lane centre and ahead of the bumper blocks the car. */
  corridorHalfW: 5.5,
  corridorAheadFt: 45,
  yieldBufferFt: 5,
  /** Walkers. */
  walkSpeed: 4.2,
  personalFt: 2.2,
  stepAsideFt: 1.6,
  reactFt: 7,
  waveFt: 9,
  waveS: 1.6,
  waveCooldownS: 14,
  crossSafeS: 3.5,
} as const;

// ---------------------------------------------------------------------------------------------------- car loop

/** Turn radius: the lanes are 12 ft apart, so each end is a half circle of radius 6 about the road centre. */
const turnR = (L: TrafficLayout) => Math.abs(L.zEast - L.zWest) / 2;
const zMid = (L: TrafficLayout) => (L.zEast + L.zWest) / 2;
export const loopLength = (L: TrafficLayout) => 2 * (L.x1 - L.x0) + 2 * Math.PI * turnR(L);

export interface LoopPose {
  x: number;
  z: number;
  yaw: number;
  /** 'east' | 'west' straight or a turn (u-turn at an end). */
  seg: 'east' | 'turnE' | 'west' | 'turnW';
}

/** Arc length s along the loop -> position + heading. Eastbound first (from x0), then the east u-turn, westbound, west u-turn. */
export function loopPose(L: TrafficLayout, s: number): LoopPose {
  const len = loopLength(L);
  let u = ((s % len) + len) % len;
  const straight = L.x1 - L.x0;
  const r = turnR(L);
  const half = Math.PI * r;
  const zm = zMid(L);
  // East lane is +Z side of the centre when zEast > zWest (US: drive on the right).
  const sgn = Math.sign(L.zEast - L.zWest) || 1;
  if (u < straight) return { x: L.x0 + u, z: L.zEast, yaw: Math.PI / 2, seg: 'east' };
  u -= straight;
  if (u < half) {
    const a = u / r; // 0..pi, from the east lane round to the west lane
    return { x: L.x1 + r * Math.sin(a), z: zm + sgn * r * Math.cos(a), yaw: Math.PI / 2 - sgn * a, seg: 'turnE' };
  }
  u -= half;
  if (u < straight) return { x: L.x1 - u, z: L.zWest, yaw: -Math.PI / 2, seg: 'west' };
  u -= straight;
  const a = u / r;
  return { x: L.x0 - r * Math.sin(a), z: zm - sgn * r * Math.cos(a), yaw: -Math.PI / 2 - sgn * a, seg: 'turnW' };
}

/** Loop positions (s) of every stop bar: before each crosswalk, in both directions. */
export function stopBars(L: TrafficLayout): number[] {
  const straight = L.x1 - L.x0;
  const r = turnR(L);
  const westStart = straight + Math.PI * r;
  const out: number[] = [];
  for (const cx of L.crosswalks) {
    const eastS = cx - L.crosswalkHalfW - L.stopBarFt - L.x0; // eastbound meets the west edge first
    const westS = westStart + (L.x1 - (cx + L.crosswalkHalfW + L.stopBarFt));
    if (eastS > 0 && eastS < straight) out.push(eastS);
    if (westS > westStart && westS < westStart + straight) out.push(westS);
  }
  return out.sort((a, b) => a - b);
}

// ---------------------------------------------------------------------------------------------------- agents

export interface Car {
  id: string;
  model: string;
  /** Bumper-to-bumper length (ft); s is the car centre. */
  length: number;
  s: number;
  v: number;
  /** Stop bar the car is dwelling at (loop s) and the time it has been stopped there. */
  dwellAt: number | null;
  dwellS: number;
  /** Last stop bar cleared (so the car does not stop twice at the same bar). */
  clearedBar: number | null;
  braking: boolean;
  yieldingTo: string | null;
  driver: NpcSpec;
  pose: LoopPose;
}

export type WalkerMode = 'walk' | 'waitCurb' | 'cross' | 'farWait' | 'crossBack' | 'wave';

export interface Walker {
  id: string;
  npc: NpcSpec;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  /** +1 eastbound, -1 westbound along the sidewalk. */
  dir: 1 | -1;
  /** Keep-right lane z for the current direction, plus a smoothed sideways offset (stepping aside). */
  laneZ: number;
  side: number;
  mode: WalkerMode;
  modeT: number;
  /** Crosswalk x this walker will use next (null = no crossing planned on this pass). */
  crossAt: number | null;
  waveCooldown: number;
  walkPhase: number;
  rand: () => number;
}

export interface Person {
  id: string;
  x: number;
  z: number;
  /** Facing yaw (for wave), optional. */
  yaw?: number;
}

export interface TrafficState {
  layout: TrafficLayout;
  cars: Car[];
  walkers: Walker[];
  time: number;
  /** Counters the bot and tests read. */
  stats: { stops: number; yields: number; waves: number; asides: number; crossings: number; minCarGap: number; minPersonGap: number };
}

const CAR_MODELS: { model: string; length: number }[] = [
  { model: 'car_sedan_4door', length: 16.0 },
  { model: 'car_hatchback_5door', length: 13.9 },
  { model: 'car_wagon', length: 15.7 },
  { model: 'car_pickup_crewcab', length: 19.3 },
];
const WALKER_ROLES: NpcRole[] = ['neighbor', 'shopper', 'park_visitor', 'courier', 'gardener', 'shopkeeper', 'neighbor', 'builder'];

const keepRightZ = (L: TrafficLayout, dir: 1 | -1) => {
  // Facing +X the right hand is +Z; facing -X it is -Z. Lanes sit 0.9 ft in from each sidewalk edge.
  const [z0, z1] = L.sidewalkZ;
  return dir === 1 ? z1 - 0.9 : z0 + 0.9;
};

export function createTraffic(seed = 2026, layout: TrafficLayout = MAPLE_ST, nCars = 4, nWalkers = 8): TrafficState {
  const rand = seededRandom(seed);
  const len = loopLength(layout);
  const cars: Car[] = Array.from({ length: nCars }, (_, i) => {
    const m = CAR_MODELS[i % CAR_MODELS.length];
    const s = (i / nCars) * len;
    return {
      id: `car-${i}`, model: m.model, length: m.length, s, v: 0, dwellAt: null, dwellS: 0, clearedBar: null,
      braking: false, yieldingTo: null, driver: makeNpc(Math.floor(rand() * 2 ** 31), 'neighbor'), pose: loopPose(layout, s),
    };
  });
  const walkers: Walker[] = Array.from({ length: nWalkers }, (_, i) => {
    const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
    const x = layout.walkX0 + ((i + 0.5) / nWalkers) * (layout.walkX1 - layout.walkX0);
    const r = seededRandom(Math.floor(rand() * 2 ** 31));
    const npc = makeNpc(Math.floor(rand() * 2 ** 31), WALKER_ROLES[i % WALKER_ROLES.length]);
    const laneZ = keepRightZ(layout, dir);
    return {
      id: `walker-${i}`, npc, x, z: laneZ, yaw: dir === 1 ? Math.PI / 2 : -Math.PI / 2, speed: 0, dir, laneZ, side: 0,
      mode: 'walk', modeT: 0, crossAt: r() < 0.5 ? pickCrosswalk(layout, x, dir) : null, waveCooldown: r() * 4, walkPhase: r() * 6, rand: r,
    };
  });
  return { layout, cars, walkers, time: 0, stats: { stops: 0, yields: 0, waves: 0, asides: 0, crossings: 0, minCarGap: Infinity, minPersonGap: Infinity } };
}

/** Next crosswalk ahead of x in direction dir, if any. */
function pickCrosswalk(L: TrafficLayout, x: number, dir: 1 | -1): number | null {
  const ahead = L.crosswalks.filter((c) => (c - x) * dir > 3).sort((a, b) => (a - b) * dir);
  return ahead[0] ?? null;
}

// ---------------------------------------------------------------------------------------------------- car step

/** IDM acceleration toward desired speed v0 with an optional leader at gap (ft) moving at vLead. */
export function idmAccel(v: number, v0: number, gap: number | null, vLead = 0): number {
  const T = TRAFFIC_TUNING;
  const free = 1 - Math.pow(v / Math.max(0.1, v0), 4);
  if (gap === null) return T.aMax * free;
  const sStar = T.s0 + Math.max(0, v * T.headway + (v * (v - vLead)) / (2 * Math.sqrt(T.aMax * T.bComf)));
  return T.aMax * (free - Math.pow(sStar / Math.max(0.1, gap), 2));
}

const fwdDist = (from: number, to: number, len: number) => (((to - from) % len) + len) % len;

/** Distance ahead (loop s) at which a person blocks this car's lane corridor, or null. Straights only. */
function personBlockAhead(L: TrafficLayout, car: Car, p: Person): number | null {
  const T = TRAFFIC_TUNING;
  const { seg, x } = car.pose;
  if (seg !== 'east' && seg !== 'west') return null;
  const laneZ = seg === 'east' ? L.zEast : L.zWest;
  if (Math.abs(p.z - laneZ) > T.corridorHalfW) return null;
  const ahead = (p.x - x) * (seg === 'east' ? 1 : -1) - car.length / 2;
  return ahead > -1 && ahead < T.corridorAheadFt ? Math.max(0, ahead) : null;
}

function stepCars(st: TrafficState, dt: number, people: Person[]) {
  const L = st.layout;
  const T = TRAFFIC_TUNING;
  const len = loopLength(L);
  const bars = stopBars(L);
  const straight = L.x1 - L.x0;
  const r = turnR(L);
  const turnStarts = [straight, 2 * straight + Math.PI * r];
  const order = [...st.cars].sort((a, b) => a.s - b.s);
  for (const car of st.cars) {
    // Leader: the next car ahead on the loop.
    let gap: number | null = null;
    let vLead = 0;
    if (order.length > 1) {
      const i = order.indexOf(car);
      const lead = order[(i + 1) % order.length];
      gap = fwdDist(car.s, lead.s, len) - (car.length + lead.length) / 2;
      vLead = lead.v;
      st.stats.minCarGap = Math.min(st.stats.minCarGap, gap);
    }
    // Desired speed: slow for a turn ahead (braking distance) or inside one.
    let v0: number = T.v0;
    const inTurn = car.pose.seg === 'turnE' || car.pose.seg === 'turnW';
    if (inTurn) v0 = T.vTurn;
    else {
      for (const ts of turnStarts) {
        const d = fwdDist(car.s + car.length / 2, ts, len);
        const vAllowed = Math.sqrt(T.vTurn * T.vTurn + 2 * T.bComf * 0.6 * d);
        v0 = Math.min(v0, vAllowed);
      }
    }
    // Stop bar ahead: a stopped virtual leader until the car has dwelt there.
    car.braking = false;
    const wasYielding = car.yieldingTo;
    car.yieldingTo = null;
    const front = car.s + car.length / 2;
    for (const b of bars) {
      if (b === car.clearedBar) continue;
      const d = fwdDist(front, b, len);
      if (d > 60) continue;
      if (d < 1.5 && car.v < 0.4) {
        if (car.dwellAt !== b) {
          car.dwellAt = b;
          car.dwellS = 0;
          st.stats.stops++;
        }
        car.dwellS += dt;
        if (car.dwellS >= T.stopDwellS) {
          car.clearedBar = b;
          car.dwellAt = null;
        } else {
          gap = 0.01;
          vLead = 0;
        }
      } else {
        // A stop bar is a line, not a car: offset by the jam gap so the bumper settles on the bar itself.
        const g = Math.max(0.01, d + T.s0 - 0.8);
        if (gap === null || g < gap) {
          gap = g;
          vLead = 0;
        }
      }
    }
    // People in the corridor: yield (stopped virtual leader a buffer short of them).
    for (const p of people) {
      const d = personBlockAhead(L, car, p);
      if (d === null) continue;
      const g = Math.max(0.01, d - T.yieldBufferFt);
      if (gap === null || g < gap) {
        gap = g;
        vLead = 0;
        car.yieldingTo = p.id;
      }
    }
    // One yield event per person a car starts giving way to (not one per frame).
    if (car.yieldingTo && car.yieldingTo !== wasYielding) st.stats.yields++;
    let a = idmAccel(car.v, v0, gap, vLead);
    a = Math.max(-T.bComf * 2.2, Math.min(T.aMax, a));
    car.braking = a < -1.5 || (car.v < 0.3 && gap !== null && gap < 3);
    car.v = Math.max(0, car.v + a * dt);
    car.s = (car.s + car.v * dt) % len;
    car.pose = loopPose(L, car.s);
  }
}

// ---------------------------------------------------------------------------------------------------- walker step

/** Seconds until the nearest moving car reaches crosswalk x (Infinity if none is approaching it). */
function carEtaTo(st: TrafficState, cx: number): number {
  let eta = Infinity;
  for (const c of st.cars) {
    const { seg, x } = c.pose;
    if (seg !== 'east' && seg !== 'west') continue;
    const d = (cx - x) * (seg === 'east' ? 1 : -1);
    if (d < -st.layout.crosswalkHalfW - c.length / 2 || d > 80) continue;
    if (d <= st.layout.crosswalkHalfW + c.length / 2) return 0; // already over the crosswalk
    if (c.v < 0.5) continue; // stopped: it will not move while we are in front of it
    eta = Math.min(eta, d / c.v);
  }
  return eta;
}

function stepWalkers(st: TrafficState, dt: number, player: Person | null) {
  const L = st.layout;
  const T = TRAFFIC_TUNING;
  for (const w of st.walkers) {
    const vMax = T.walkSpeed * w.npc.motion.walkSpeedMul;
    w.modeT += dt;
    w.waveCooldown = Math.max(0, w.waveCooldown - dt);
    let targetSpeed = vMax;
    let goalX = w.x + w.dir * 10;
    let goalZ = w.laneZ;

    // Player reaction: wave when close and facing; step aside when the player is ahead in our path.
    if (player) {
      const dx = player.x - w.x;
      const dz = player.z - w.z;
      const d = Math.hypot(dx, dz);
      const fx = Math.sin(w.yaw);
      const fz = Math.cos(w.yaw);
      const facing = d > 0.01 ? (dx * fx + dz * fz) / d : 0;
      if (w.mode === 'walk' && d < T.waveFt && facing > 0.55 && w.waveCooldown === 0) {
        w.mode = 'wave';
        w.modeT = 0;
        w.waveCooldown = T.waveCooldownS;
        st.stats.waves++;
      }
      if ((w.mode === 'walk' || w.mode === 'wave') && d < T.reactFt && facing > 0.2) {
        // Step to the side away from the player (on the sidewalk only).
        const lateral = (player.z - w.laneZ) * w.dir; // + = player on our right
        const want = -Math.sign(lateral || 1) * w.dir * T.stepAsideFt;
        if (Math.abs(w.side - want) > 0.4) st.stats.asides++;
        w.side += (want - w.side) * Math.min(1, dt * 6);
        targetSpeed *= 0.6;
      }
    }
    if (w.mode === 'wave') {
      targetSpeed = 0;
      if (w.modeT > T.waveS) {
        w.mode = 'walk';
        w.modeT = 0;
      }
    }

    // Crossing plan at a crosswalk.
    if (w.mode === 'walk' && w.crossAt !== null && Math.abs(w.x - w.crossAt) < 1.0) {
      w.mode = 'waitCurb';
      w.modeT = 0;
    }
    if (w.mode === 'waitCurb') {
      targetSpeed = 0;
      goalX = w.crossAt!;
      goalZ = L.sidewalkZ[1] - 0.3;
      if (w.modeT > 0.6 && carEtaTo(st, w.crossAt!) > T.crossSafeS) {
        w.mode = 'cross';
        w.modeT = 0;
        st.stats.crossings++;
      }
    }
    if (w.mode === 'cross' || w.mode === 'crossBack') {
      goalX = w.crossAt! + (w.mode === 'cross' ? 1.5 : -1.5);
      goalZ = w.mode === 'cross' ? L.farCurbZ : L.sidewalkZ[1] - 0.6;
      targetSpeed = vMax * 1.1;
      if (Math.abs(w.z - goalZ) < 0.6) {
        w.mode = w.mode === 'cross' ? 'farWait' : 'walk';
        w.modeT = 0;
        if (w.mode === 'walk') w.crossAt = null;
      }
    }
    if (w.mode === 'farWait') {
      targetSpeed = 0;
      goalZ = L.farCurbZ;
      goalX = w.crossAt! + 1.5;
      if (w.modeT > 2 + w.rand() * 0.05 && carEtaTo(st, w.crossAt!) > T.crossSafeS) {
        w.mode = 'crossBack';
        w.modeT = 0;
      }
    }

    // Turn round at the sidewalk ends; plan a crossing on some passes.
    if (w.mode === 'walk') {
      if ((w.dir === 1 && w.x > L.walkX1) || (w.dir === -1 && w.x < L.walkX0)) {
        w.dir = w.dir === 1 ? -1 : 1;
        w.laneZ = keepRightZ(L, w.dir);
        w.crossAt = w.rand() < 0.5 ? pickCrosswalk(L, w.x, w.dir) : null;
      }
      goalX = w.x + w.dir * 10;
      goalZ = w.laneZ + w.side;
      w.side *= Math.max(0, 1 - dt * 0.8); // drift back to the lane once clear
    }

    // Personal space: slow behind / sidestep other walkers ahead.
    for (const o of st.walkers) {
      if (o === w) continue;
      const dx = o.x - w.x;
      const dz = o.z - w.z;
      const d = Math.hypot(dx, dz);
      st.stats.minPersonGap = Math.min(st.stats.minPersonGap, d);
      if (d < T.personalFt * 2 && dx * w.dir > 0 && Math.abs(dz) < T.personalFt && w.mode === 'walk') {
        if (o.dir === w.dir) targetSpeed = Math.min(targetSpeed, o.speed * 0.9);
        else goalZ = w.laneZ + w.side - Math.sign(dz || 1) * 0.8;
      }
    }

    // Move: accelerate toward the target speed, steer toward the goal.
    const accel = targetSpeed > w.speed ? 3.5 : 6;
    w.speed += Math.sign(targetSpeed - w.speed) * Math.min(Math.abs(targetSpeed - w.speed), accel * dt);
    const gx = goalX - w.x;
    const gz = goalZ - w.z;
    const gl = Math.hypot(gx, gz);
    if (gl > 0.05) {
      const step = Math.min(gl, w.speed * dt);
      w.x += (gx / gl) * step;
      w.z += (gz / gl) * step;
      if (w.speed > 0.2) {
        const target = Math.atan2(gx, gz);
        let dy = target - w.yaw;
        dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        w.yaw += dy * Math.min(1, dt * 8);
      }
    }
    if (w.mode === 'waitCurb' || w.mode === 'farWait') {
      // Face across the road while waiting.
      const target = w.mode === 'waitCurb' ? 0 : Math.PI;
      let dy = target - w.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      w.yaw += dy * Math.min(1, dt * 5);
    }
    // Same stride as the player rig: one walk cycle per 4.73 ft.
    w.walkPhase += (w.speed * dt * Math.PI * 2) / (4.73 * w.npc.motion.strideMul);
  }

  // Hard separation (never inside each other or the player): push walkers apart.
  const minD = 1.6;
  for (let i = 0; i < st.walkers.length; i++) {
    const a = st.walkers[i];
    for (let j = i + 1; j < st.walkers.length; j++) {
      const b = st.walkers[j];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const d = Math.hypot(dx, dz);
      if (d < minD && d > 1e-6) {
        const push = (minD - d) / 2;
        a.x -= (dx / d) * push;
        a.z -= (dz / d) * push;
        b.x += (dx / d) * push;
        b.z += (dz / d) * push;
      }
    }
    if (player) {
      const dx = a.x - player.x;
      const dz = a.z - player.z;
      const d = Math.hypot(dx, dz);
      st.stats.minPersonGap = Math.min(st.stats.minPersonGap, d + 0.0001);
      if (d < minD && d > 1e-6) {
        a.x += (dx / d) * (minD - d);
        a.z += (dz / d) * (minD - d);
      }
    }
  }
}

/** Advance the whole scene by dt (s). `player` is the avatar (cars yield to her, walkers react to her). */
export function stepTraffic(st: TrafficState, dt: number, player: Person | null = null) {
  const h = Math.min(dt, 0.05);
  st.time += h;
  stepWalkers(st, h, player);
  const people: Person[] = st.walkers.map((w) => ({ id: w.id, x: w.x, z: w.z }));
  if (player) people.push(player);
  stepCars(st, h, people);
}
