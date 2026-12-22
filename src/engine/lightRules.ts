/**
 * Portable light rules (assets/standards/light_standards.json via src/data/lightCarryStandards.ts).
 *
 * Every torch, lantern, flashlight and laser pointer in the game is driven by its real ratings (ANSI/PLATO FL1):
 *   beam distance = 2 * sqrt(candela) metres (where the beam falls to 0.25 lux),
 *   omni lights (flames, lanterns) emit lumens / (4 pi) candela in every direction,
 *   runtime comes from the cells' watt-hours, the driver efficiency and the emitter efficacy, ending at 10 % output,
 *   flames flicker, burn fuel and go out in rain or under water; electric lights obey their IPX rating,
 *   laser pointers make a dot only, and the beam always stops at an avatar's head (never into eyes).
 * Pure functions: the renderer maps the returned params onto three.js SpotLight / PointLight.
 */
import { LIGHT_STANDARDS } from '../data/lightCarryStandards';

type Products = typeof LIGHT_STANDARDS.products;
export type LightId = keyof Products;

export interface LightSpec {
  id: string;
  source: 'flame' | 'incandescent' | 'led' | 'laser';
  label: string;
  lumens?: number;
  candela?: number;
  beam_deg?: number;
  spill_deg?: number;
  omni?: boolean;
  burn_h?: number;
  cells?: { size: string; n: number };
  ipx?: string;
  laser_class?: string;
  mw?: number;
  nm?: number;
  mounts: readonly string[];
  carry: string;
  len_mm: number;
  dia_mm: number;
  head_mm?: number;
  mass_g: number;
  wind_ok?: boolean;
}

export function lightSpec(id: LightId | string): LightSpec {
  const p = (LIGHT_STANDARDS.products as Record<string, Omit<LightSpec, 'id'>>)[id];
  if (!p) throw new Error(`unknown light ${id}`);
  return { id, ...p };
}

export const LIGHT_IDS = Object.keys(LIGHT_STANDARDS.products) as LightId[];

/** FL1 beam distance (m): where the beam's illuminance falls to 0.25 lux. */
export function beamDistanceM(candela: number): number {
  return 2 * Math.sqrt(Math.max(0, candela));
}

/** Luminous intensity (cd) of a light: rated peak beam, or lumens spread over a sphere for omni sources. */
export function candelaOf(s: LightSpec): number {
  if (s.source === 'laser') return 0;
  if (s.candela != null && !s.omni) return s.candela;
  return (s.lumens ?? 0) / (4 * Math.PI);
}

/** Stored energy (Wh) of the light's cells; dynamo and flame lights return 0. */
export function cellWh(s: LightSpec): number {
  if (!s.cells || !s.cells.n) return 0;
  const c = (LIGHT_STANDARDS.cells as Record<string, { v: number; mah: number }>)[s.cells.size];
  if (!c) return 0;
  return (c.v * c.mah * s.cells.n) / 1000;
}

/** Runtime (h) at full output, to FL1's 10 % end point. Flames use their fuel burn time. */
export function runtimeH(s: LightSpec): number {
  if (s.source === 'flame') return s.burn_h ?? 0;
  if (s.cells?.size === 'dynamo') return 10 / 60;               // 1 min of cranking = 10 min of light (per charge)
  if (s.source === 'laser') return (cellWh(s) * LIGHT_STANDARDS.driver_eff) / Math.max(0.05, ((s.mw ?? 1) / 1000) * 30);
  const eff = (LIGHT_STANDARDS.efficacy_lm_w as Record<string, number>)[s.source] ?? 100;
  const watts = (s.lumens ?? 0) / eff;
  return watts > 0 ? (cellWh(s) * LIGHT_STANDARDS.driver_eff) / watts : 0;
}

/** Relative output (0..1) for a charge fraction: LEDs hold regulated output then step down; bulbs dim; flames burn steady. */
export function outputAt(s: LightSpec, charge: number): number {
  const c = Math.max(0, Math.min(1, charge));
  if (c <= 0) return 0;
  if (s.source === 'flame') return 1;
  if (s.source === 'incandescent') return 0.1 + 0.9 * c;
  return c > 0.15 ? 1 : Math.max(0.1, c / 0.15 * 0.5);
}

export interface Weather { rain: 'none' | 'light' | 'moderate' | 'heavy'; windMph: number; submergedM: number }

/** Whether the light keeps working in this weather (flames go out; electric lights follow IPX). */
export function survives(s: LightSpec, w: Weather): boolean {
  if (s.source === 'flame') {
    if (w.submergedM > 0) return false;
    const sheltered = !!s.wind_ok || !!s.omni;                 // globe / lantern housings
    if (!sheltered && (w.rain === 'moderate' || w.rain === 'heavy' || w.windMph > 20)) return false;
    if (sheltered && (w.rain === 'heavy' || w.windMph > 25)) return false;
    return true;
  }
  const ipx = s.ipx ?? 'none';
  if (w.submergedM > 0) return ipx === 'IPX8' || (ipx === 'IPX7' && w.submergedM <= 1);
  if (w.rain !== 'none') return ipx !== 'none';
  return true;
}

export interface LightParams {
  kind: 'spot' | 'point' | 'laser';
  intensity: number;      // candela (three.js physically based units)
  distance: number;       // metres (light cut-off)
  angle?: number;         // radians, spot half angle
  penumbra?: number;
  colorK?: number;
  flicker?: { amp: number; hz: number };
  dotRangeM?: number;     // laser dot visibility
}

/** three.js light parameters for a light at a charge level (0..1). */
export function lightParams(s: LightSpec, charge = 1): LightParams {
  const k = outputAt(s, charge);
  if (s.source === 'laser') return { kind: 'laser', intensity: 0, distance: 0, dotRangeM: s.laser_class === '3R' ? 300 : 100 };
  const cd = candelaOf(s) * k;
  if (s.omni || s.source === 'flame' || s.candela == null) {
    return { kind: 'point', intensity: cd, distance: beamDistanceM(cd) * 1.5, colorK: s.source === 'flame' ? 1900 : undefined,
      flicker: s.source === 'flame' ? { amp: 0.15, hz: 8 } : undefined };
  }
  const beam = s.beam_deg ?? 20;
  const spill = s.spill_deg ?? beam * 3;
  return { kind: 'spot', intensity: cd, distance: beamDistanceM(cd) * 1.5, angle: ((spill / 2) * Math.PI) / 180,
    penumbra: Math.max(0, Math.min(1, 1 - beam / spill)) };
}

/** Laser safety: a beam segment from `from` toward `dir` is cut at the first avatar head sphere it would reach. */
export function laserStop(
  from: [number, number, number],
  dir: [number, number, number],
  maxM: number,
  heads: { center: [number, number, number]; radius: number }[],
): number {
  const len = Math.hypot(...dir) || 1;
  const d = dir.map((v) => v / len) as [number, number, number];
  let best = maxM;
  for (const h of heads) {
    const oc = [from[0] - h.center[0], from[1] - h.center[1], from[2] - h.center[2]];
    const b = oc[0] * d[0] + oc[1] * d[1] + oc[2] * d[2];
    const c = oc[0] ** 2 + oc[1] ** 2 + oc[2] ** 2 - h.radius ** 2;
    const disc = b * b - c;
    if (disc < 0) continue;
    const t = -b - Math.sqrt(disc);
    if (t >= 0 && t < best) best = t;
  }
  return best;
}

/** True when the light leaves both hands free in this mount (headband, clip, holster, magnet, hook ...). */
export function handsFree(mount: string): boolean {
  return mount !== 'hand' && mount !== 'stand';
}
