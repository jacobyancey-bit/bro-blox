/**
 * Camera interest points (docs/GAME_FEEL_MATH.md section 7), pure and framework-free.
 *
 * Anything worth a look registers a point: a door she faces, a talking NPC, a moving car, a positioned
 * sound (a short "glance" that decays). Each frame the camera scores them and leans its look target a
 * little toward the best one, through a spring. Mouse look always wins: input drops the lean to zero
 * within ~0.1 s and holds it off for a moment. Steering is untouched (only the look target moves).
 */

import type { ActionPreset } from './actionCamera';

/** What the interest camera is doing (bot + QA readout). */
export const cameraInterestState = {
  target: null as string | null,
  /** World position of the current interest target (the avatar's head turns toward it). */
  point: null as { x: number; y: number; z: number } | null,
  leanFt: 0,
  leadFt: 0,
  fov: 46,
  preset: 'walk' as ActionPreset,
  presetDist: 1,
};

export type InterestKind = 'door' | 'npc' | 'vehicle' | 'sound' | 'item';

export interface InterestPoint {
  id: string;
  kind: InterestKind;
  x: number;
  y: number;
  z: number;
  /** Base importance (1 = a door or a car; sounds usually 0.6-1.5). */
  weight: number;
  /** Timed points (sounds): ms timestamps; the score fades linearly to 0 at `until`. */
  from?: number;
  until?: number;
}

export interface InterestTuning {
  /** Farther than this (ft) scores 0. */
  maxDistFt: number;
  /** Distance (ft) at which the falloff halves the score. */
  halfDistFt: number;
  /** Nearer than this (ft) scores 0: she is already there. */
  minDistFt: number;
  /** Scores below this never steer the camera. */
  minScore: number;
}

export const DEFAULT_INTEREST_TUNING: InterestTuning = { maxDistFt: 45, halfDistFt: 14, minDistFt: 2.5, minScore: 0.12 };

const points = new Map<string, InterestPoint>();

/** Adds or moves a point (call every frame or on change; ids are stable per source). */
export function setInterest(p: InterestPoint): void {
  points.set(p.id, p);
}

export function clearInterest(id: string): void {
  points.delete(id);
}

/** A positioned sound: a short glance toward (x, y, z) that fades over `ms`. */
export function pingSound(id: string, x: number, y: number, z: number, weight = 1, ms = 1800, now = performanceNow()): void {
  points.set(id, { id, kind: 'sound', x, y, z, weight, from: now, until: now + ms });
}

export function interestPoints(): IterableIterator<InterestPoint> {
  return points.values();
}

export function resetInterest(): void {
  points.clear();
}

function performanceNow(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/**
 * Score of one point for a player at (px, pz) facing (fwdX, fwdZ) (unit, horizontal). Things ahead score
 * higher than things behind, except sounds: an off-screen sound is exactly what deserves a glance.
 */
export function interestScore(
  p: InterestPoint,
  px: number,
  pz: number,
  fwdX: number,
  fwdZ: number,
  now: number,
  t: InterestTuning = DEFAULT_INTEREST_TUNING
): number {
  const dx = p.x - px;
  const dz = p.z - pz;
  const d = Math.hypot(dx, dz);
  if (d > t.maxDistFt || d < t.minDistFt) return 0;
  let fade = 1;
  if (p.until !== undefined) {
    if (now >= p.until) return 0;
    const from = p.from ?? p.until - 1000;
    fade = Math.max(0, Math.min(1, (p.until - now) / Math.max(1, p.until - from)));
  }
  const falloff = 1 / (1 + (d / t.halfDistFt) ** 2);
  const cos = (dx * fwdX + dz * fwdZ) / d;
  const facing = p.kind === 'sound' ? 1 : 0.55 + 0.45 * cos;
  return p.weight * falloff * facing * fade;
}

/** The best point and its score, or null when nothing clears minScore. Expired sounds are dropped. */
export function pickInterest(
  px: number,
  pz: number,
  fwdX: number,
  fwdZ: number,
  now: number,
  t: InterestTuning = DEFAULT_INTEREST_TUNING,
  from: Iterable<InterestPoint> = points.values()
): { point: InterestPoint; score: number } | null {
  let best: { point: InterestPoint; score: number } | null = null;
  const expired: string[] = [];
  for (const p of from) {
    if (p.until !== undefined && now >= p.until) {
      expired.push(p.id);
      continue;
    }
    const s = interestScore(p, px, pz, fwdX, fwdZ, now, t);
    if (s >= t.minScore && (!best || s > best.score)) best = { point: p, score: s };
  }
  for (const id of expired) points.delete(id);
  return best;
}

/**
 * How far (ft) to lean the look target from `focus` toward `p`: a fraction of the way, capped, scaled by
 * the score (0..1). The vertical lean is kept small so the horizon does not bob.
 */
export function leanToward(
  p: { x: number; y: number; z: number },
  focus: { x: number; y: number; z: number },
  score: number,
  strength: number,
  maxFt: number
): { x: number; y: number; z: number } {
  const k = strength * Math.min(1, score);
  let x = (p.x - focus.x) * k;
  let z = (p.z - focus.z) * k;
  const h = Math.hypot(x, z);
  if (h > maxFt) {
    x *= maxFt / h;
    z *= maxFt / h;
  }
  const y = Math.max(-maxFt * 0.25, Math.min(maxFt * 0.25, (p.y - focus.y) * k));
  return { x, y, z };
}
