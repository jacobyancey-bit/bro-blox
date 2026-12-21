/**
 * Live facial expressions for the player's avatar (pure logic; CozyAvatar draws them).
 *
 * - Gameplay fires short pulses: happy (placed a tile, opened a door) and surprised (warp, push-out,
 *   walking smack into something). Pulses expire on their own.
 * - Ongoing state picks the rest: resting on a bed is sleepy, sitting on a sofa or bench is happy,
 *   dragging a build stroke or demolishing is focused, otherwise idle (which blinks every 3–5 s).
 * - The Character Creator can force any expression for testing (`preview`).
 */

export const AVATAR_EXPRESSIONS = ['idle', 'happy', 'sleepy', 'focused', 'surprised'] as const;
export type AvatarExpression = (typeof AVATAR_EXPRESSIONS)[number];

export const HAPPY_PULSE_MS = 1400;
export const SURPRISED_PULSE_MS = 900;

/** What the avatar is resting on, from the current life activity. */
export type RestKind = 'bed' | 'sofa' | 'bench' | 'other' | null;

export interface ExpressionInputs {
  now: number;
  /** Forced by the Character Creator's expression buttons (wins over everything). */
  preview: AvatarExpression | null;
  happyUntil: number;
  surprisedUntil: number;
  resting: RestKind;
  /** A build drag (rectangle / brush stroke) is in progress. */
  dragging: boolean;
  /** Tile Build demolish mode is on. */
  demolishing: boolean;
  /** Tool swing amount 0..1 (painting, hammering). */
  swing: number;
}

/**
 * Priority: preview > surprised > sleepy (bed) > focused (drag / demolish) > happy pulse >
 * focused (tool swing) > happy (sofa / bench) > idle.
 */
export function selectExpression(i: ExpressionInputs): AvatarExpression {
  if (i.preview) return i.preview;
  if (i.now < i.surprisedUntil) return 'surprised';
  if (i.resting === 'bed') return 'sleepy';
  if (i.dragging || i.demolishing) return 'focused';
  if (i.now < i.happyUntil) return 'happy';
  if (i.swing > 0.25) return 'focused';
  if (i.resting === 'sofa' || i.resting === 'bench') return 'happy';
  return 'idle';
}

/** Sofa / bench / bed from an activity (pose plus whatever names the furniture). */
export function restKindOf(
  activity: { pose: string; actionId?: string; label?: string; status?: string; furnitureId?: string; exiting?: boolean } | null | undefined
): RestKind {
  if (!activity || activity.exiting) return null;
  const text = `${activity.actionId ?? ''} ${activity.status ?? ''} ${activity.furnitureId ?? ''} ${activity.label ?? ''}`.toLowerCase();
  if (activity.pose === 'lie') return /bath|tub/.test(text) ? 'other' : 'bed';
  if (activity.pose === 'sit' || activity.pose === 'floorsit' || activity.pose === 'read') {
    if (/bench/.test(text)) return 'bench';
    if (/sofa|couch|loveseat|settee|sectional/.test(text)) return 'sofa';
    return 'other';
  }
  return null;
}

/** Shared pulse state the player's avatar reads every frame. */
export const avatarExpressionSignals = { happyUntil: 0, surprisedUntil: 0 };

const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export function pulseExpression(kind: 'happy' | 'surprised', now: number = nowMs()): void {
  if (kind === 'happy') avatarExpressionSignals.happyUntil = Math.max(avatarExpressionSignals.happyUntil, now + HAPPY_PULSE_MS);
  else avatarExpressionSignals.surprisedUntil = Math.max(avatarExpressionSignals.surprisedUntil, now + SURPRISED_PULSE_MS);
}

// ── Blinking ───────────────────────────────────────────────────────────────

export const BLINK_MIN_GAP_MS = 3000;
export const BLINK_MAX_GAP_MS = 5000;
/** One blink, closing and opening again. */
export const BLINK_MS = 170;

/** Time until the next blink: uniform in [3 s, 5 s]. */
export function nextBlinkDelayMs(rand: () => number = Math.random): number {
  const r = Math.min(Math.max(rand(), 0), 1);
  return BLINK_MIN_GAP_MS + r * (BLINK_MAX_GAP_MS - BLINK_MIN_GAP_MS);
}

/** Eyelid closure 0 (open) → 1 (shut) → 0 over BLINK_MS, eased (sin) so it reads smooth, not snappy. */
export function blinkClosure(msSinceStart: number): number {
  if (msSinceStart <= 0 || msSinceStart >= BLINK_MS) return 0;
  return Math.sin((msSinceStart / BLINK_MS) * Math.PI);
}

/** Expressions that already draw closed / curved eyes do not blink. */
export const expressionBlinks = (e: AvatarExpression) => e === 'idle' || e === 'focused' || e === 'surprised';

export class BlinkClock {
  private startAt: number;
  constructor(now: number, private rand: () => number = Math.random) {
    this.startAt = now + nextBlinkDelayMs(rand);
  }
  /** Closure at `now`; schedules the next blink when one finishes. */
  update(now: number): number {
    if (now >= this.startAt + BLINK_MS) this.startAt = now + nextBlinkDelayMs(this.rand);
    return blinkClosure(now - this.startAt);
  }
  /** When the current / next blink starts (for tests). */
  get nextStart(): number {
    return this.startAt;
  }
}

/** Closure snapped to a few steps, so the face canvas redraws ~3 times a blink, not every frame. */
export function quantizeBlink(c: number): number {
  if (c < 0.2) return 0;
  if (c < 0.6) return 0.5;
  return 1;
}

// ── Walking into things ────────────────────────────────────────────────────

/**
 * A bump: she was walking freely (moved at least 60% of the intended speed) and this frame almost
 * nothing got through (under 25%). Sliding along a wall keeps most of the speed, so it is not a bump;
 * pressing on into the wall after the bump is not a new one. At most one per BUMP_COOLDOWN_MS.
 */
export const BUMP_COOLDOWN_MS = 1500;
export const BUMP_MIN_SPEED = 2;

export class BumpDetector {
  private wasFree = false;
  private lastBumpAt = -Infinity;
  update(intendedSpeed: number, realSpeed: number, now: number): boolean {
    if (intendedSpeed < BUMP_MIN_SPEED) {
      this.wasFree = false;
      return false;
    }
    const ratio = realSpeed / intendedSpeed;
    const bumped = this.wasFree && ratio < 0.25 && now - this.lastBumpAt >= BUMP_COOLDOWN_MS;
    this.wasFree = ratio >= 0.6;
    if (bumped) this.lastBumpAt = now;
    return bumped;
  }
}
