/**
 * How every vehicle performs. The figures in data/vehicleSpecs.json (engine, weight, driven wheels, tyres, balance)
 * go through ordinary vehicle physics to give real numbers: top speed, 0 to 60, cornering and braking. The 1 to 10
 * ratings and the way a car drives in the game both come from those numbers, so they always agree.
 */
import data from '../data/vehicleSpecs.json';

export interface VehicleSpec { name: string; engine: string; hp: number; weightLb: number; drive: string; tyreGrip: number; cgIn: number; trackIn: number; wheelbaseIn: number; dragFt2: number; limitMph: number }
const SPECS = data.vehicles as Record<string, VehicleSpec>;
export const RATED_VEHICLES = Object.keys(SPECS);
export const vehicleSpec = (id: string): VehicleSpec | null => SPECS[id] ?? null;

export interface VehicleFigures {
  topMph: number;
  /** Seconds to 60 mph; null when it never gets there. */
  zeroTo60: number | null;
  /** Average pull (ft/s²) up to 60 mph, or up to nearly its top speed when that is lower. */
  average: number;
  /** Strongest pull away from a stop (ft/s²). */
  launch: number;
  /** Hardest cornering before it slides or tips (g). */
  cornerG: number;
  /** 60 to 0 mph, in feet. */
  stopFt: number;
}
export interface VehicleRatings { /** Null for anything with no power of its own. */ speed: number | null; acceleration: number | null; handling: number; grip: number }

const G = 32.174, MPH = 1.46667, AIR = 0.00238;
/** Share of the weight on the driven wheels when pulling away, and power lost on the way to the road. */
const driven = (d: string) => (/^(all|both|tracks|propel|hand)/.test(d) ? 1 : /tandem/.test(d) ? 0.72 : /^front/.test(d) ? 0.56 : /drum/.test(d) ? 0.8 : 0.62);
const LOSS = 0.85;
/** How much of its power an engine really delivers through the gears, on average. */
const GEARED = 0.78;

const cache = new Map<string, VehicleFigures>();
export function figuresFor(id: string): VehicleFigures | null {
  const hit = cache.get(id), s = SPECS[id];
  if (hit || !s) return hit ?? null;
  const m = s.weightLb / G, power = s.hp * 550 * LOSS, roll = s.weightLb * (/track|drum/.test(s.drive) ? 0.05 : s.trackIn === 0 ? 0.007 : 0.012);
  const resist = (v: number) => roll + 0.5 * AIR * s.dragFt2 * v * v;
  let top = 0;
  if (power > 0) { while (top < 400 && power / Math.max(1, top) > resist(top)) top += 0.25; if (s.limitMph) top = Math.min(top, s.limitMph * MPH); }
  // Bikes lift the front wheel before the tyre lets go.
  const lift = s.trackIn === 0 ? (s.wheelbaseIn * 0.5) / s.cgIn : 9, traction = Math.min(s.tyreGrip * driven(s.drive), lift) * G;
  const pull = (v: number) => Math.min(traction, (power * GEARED) / Math.max(4, v) / m) - resist(v) / m;
  let t: number | null = null;
  if (top > 60 * MPH) { t = 0.25; for (let v = 0; v < 60 * MPH; v += 0.5) t += 0.5 / Math.max(0.05, pull(v)); }
  const goal = Math.min(60 * MPH, top * 0.85);
  let tg = 0.25;
  for (let v = 0; v < goal; v += goal / 170) tg += goal / 170 / Math.max(0.05, pull(v));
  // Tips when the side force beats half the track over the balance height; riders lean instead.
  const tip = s.trackIn > 0 ? (s.trackIn / (2 * s.cgIn)) * 0.9 : 9, cornerG = Math.min(s.tyreGrip * 0.96, tip);
  const out = { topMph: top / MPH, zeroTo60: t, average: top > 0 ? goal / tg : 0, launch: power > 0 ? Math.max(0.2, pull(8)) : 0, cornerG, stopFt: (60 * MPH) ** 2 / (2 * G * s.tyreGrip * 0.96) };
  cache.set(id, out);
  return out;
}

const rate = (v: number, lo: number, hi: number) => Math.round(Math.min(10, Math.max(1, 1 + (9 * (v - lo)) / (hi - lo))) * 10) / 10;
/** 1 to 10, on one scale for every vehicle: a 10 is the best in the whole library. */
export function ratingsFor(id: string): VehicleRatings | null {
  const s = SPECS[id], f = figuresFor(id);
  if (!s || !f) return null;
  // Handling: how quickly it changes direction. Grip helps; length, weight and a high balance point hurt.
  const nimble = f.cornerG * Math.sqrt(100 / Math.max(60, s.wheelbaseIn)) * Math.pow(3000 / Math.max(900, s.weightLb), 0.12) * (22 / (12 + s.cgIn * 0.5));
  return { speed: s.hp ? rate(f.topMph, 0, 200) : null, acceleration: s.hp ? rate(Math.sqrt(f.average), 0.6, 5.2) : null, handling: rate(nimble, 0.15, 1.12), grip: rate(s.tyreGrip, 0.35, 1.1) };
}

export interface DriveTuning { topFtS: number; launch: number; brake: number; grip: number; steer: number; wheelbaseFt: number; roll: number }
/**
 * What the driving model uses. Streets here are short, so top speed is the real one times 0.22 plus a little; pulling
 * away, braking and cornering are the car's real figures.
 */
export function tuningFor(id: string): DriveTuning | null {
  const s = SPECS[id], f = figuresFor(id), r = ratingsFor(id);
  if (!s || !f || !r || !s.hp) return null;
  return { topFtS: Math.min(f.topMph * MPH, 14 + f.topMph * 0.22), launch: f.launch, brake: s.tyreGrip * 0.96 * G, grip: f.cornerG, steer: 0.75 + r.handling * 0.05, wheelbaseFt: s.wheelbaseIn / 12, roll: s.cgIn / 21 };
}
