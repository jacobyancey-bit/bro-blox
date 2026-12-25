/**
 * Locomotion effects read off the base skeleton: when each foot actually strikes the ground in a gait cycle
 * (footsteps fire on contact, not on a timer), and how a step sounds for a given shoe and body.
 * Every avatar and NPC shares the base rig, so these numbers hold for all of them.
 */
import { computeLegJoints, locomotionPoseTargets } from './avatarPoseRig';
import { SHOE_SHELLS, footSolePoints, type ShoeId } from './avatarBaseSkeleton';
import type { AvatarBodyType } from './avatarAppearance';

export type StepGait = 'walk' | 'run' | 'crouchwalk';
export type Foot = 'l' | 'r';

const TWO_PI = Math.PI * 2;
const SAMPLES = 240;
/** Sole height (ft) a foot must rise above before its next touch counts as a new strike. */
const LIFT_FT = 0.06;
/** Sole height (ft) that counts as touching the ground. */
const TOUCH_FT = 0.025;

const GAIT_OPTS: Record<StepGait, Parameters<typeof locomotionPoseTargets>[0]> = {
  walk: { phase: 0, isMoving: true, moveBlend: 1 },
  run: { phase: 0, isMoving: true, isRunning: true, moveBlend: 1, runBlend: 1 },
  crouchwalk: { phase: 0, isMoving: true, isCrouching: true, moveBlend: 1, crouchBlend: 1 },
};

/** Lowest sole point (heel or ball) per foot at a gait phase. */
export function soleHeights(gait: StepGait, phase: number, shoe: ShoeId = 'sneakers'): { l: number; r: number } {
  const j = locomotionPoseTargets({ ...GAIT_OPTS[gait], phase, time: 0 });
  const legs = computeLegJoints(j);
  const low = (m: Parameters<typeof footSolePoints>[0]) => {
    const p = footSolePoints(m, 0, SHOE_SHELLS[shoe]);
    return Math.min(p.heel.y, p.ball.y);
  };
  return { l: low(legs.left.ankleMatrix), r: low(legs.right.ankleMatrix) };
}

const contactCache = new Map<string, Record<Foot, number>>();

/**
 * Phase (0..2π) at which each foot strikes the ground in one gait cycle. Found by sweeping the rig: the strike is
 * where the sole comes down through TOUCH_FT after having been lifted above LIFT_FT. A foot that never lifts
 * falls back to the timer spacing (left at 0, right at π).
 */
export function footContactPhases(gait: StepGait, shoe: ShoeId = 'sneakers'): Record<Foot, number> {
  const key = `${gait}:${shoe}`;
  const hit = contactCache.get(key);
  if (hit) return hit;
  const ys: { l: number; r: number }[] = [];
  for (let i = 0; i < SAMPLES; i++) ys.push(soleHeights(gait, (i / SAMPLES) * TWO_PI, shoe));
  const find = (f: Foot, fallback: number) => {
    // Walk two cycles so a lift late in the cycle still finds its strike early in the next.
    let lifted = false;
    for (let k = 0; k < SAMPLES * 2; k++) {
      const y = ys[k % SAMPLES][f];
      if (y > LIFT_FT) lifted = true;
      else if (lifted && y <= TOUCH_FT) return ((k % SAMPLES) / SAMPLES) * TWO_PI;
    }
    return fallback;
  };
  const out = { l: find('l', 0), r: find('r', Math.PI) };
  contactCache.set(key, out);
  return out;
}

/** Feet whose strike phase lies in (prev, next] of an ever-increasing phase accumulator. */
export function stepsBetween(prev: number, next: number, contacts: Record<Foot, number>): Foot[] {
  if (!(next > prev)) return [];
  const hits: { f: Foot; at: number }[] = [];
  for (const f of ['l', 'r'] as const) {
    const c = contacts[f];
    // First strike strictly after prev.
    let at = c + Math.ceil((prev - c) / TWO_PI) * TWO_PI;
    if (at <= prev) at += TWO_PI;
    for (; at <= next; at += TWO_PI) hits.push({ f, at });
  }
  return hits.sort((a, b) => a.at - b.at).map((h) => h.f);
}

export interface StepVoice {
  /** Playback-rate multiplier (bigger bodies and boots sound lower). */
  pitch: number;
  /** Loudness multiplier. */
  volume: number;
  /** Low-pass multiplier: soft soles muffle the click. */
  brightness: number;
}

const SHOE_VOICE: Record<ShoeId, StepVoice> = {
  sneakers: { pitch: 1.0, volume: 0.9, brightness: 0.85 },
  loafers: { pitch: 1.08, volume: 1.0, brightness: 1.15 },
  boots: { pitch: 0.9, volume: 1.15, brightness: 1.0 },
};
const BODY_WEIGHT: Record<AvatarBodyType, number> = { petite: 0.85, balanced: 1, athletic: 1.03, tall: 1.06, broad: 1.12 };

/** Step sound for a shoe and body: pitch follows weight and height, loudness follows weight. */
export function footstepVoice(shoe: ShoeId, bodyType: AvatarBodyType = 'balanced', heightScale = 1): StepVoice {
  const s = SHOE_VOICE[shoe];
  const w = BODY_WEIGHT[bodyType] * heightScale;
  return {
    pitch: +(s.pitch / Math.sqrt(w)).toFixed(3),
    volume: +(s.volume * Math.min(1.25, Math.max(0.8, w))).toFixed(3),
    brightness: s.brightness,
  };
}

/** The shoe shell an item id renders with (anything that is not a boot or loafer is a sneaker). */
export const shoeIdFor = (itemId: string | undefined): ShoeId =>
  itemId === 'boots' || itemId === 'loafers' ? itemId : 'sneakers';
