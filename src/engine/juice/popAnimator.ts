/**
 * Pop-in animations for freshly placed pieces: a size spring (0 → 1) times a volume-preserving
 * squash-and-stretch spring (stretched → 1, overshooting into a squash like a landing).
 * Keyed by any string (one per instance); pure, so it is unit-tested without WebGL.
 */
import { SPRING_PRESETS, Spring, squashScale, type SpringPreset } from './spring';

/** Subtle, crisp simple-pop stretch per preset (light pop, never a heavy rubber bounce). */
const START_STRETCH: Record<SpringPreset, number> = { crisp: 1.06, heavy: 1.04, bouncy: 1.10 };

interface Pop {
  delay: number;
  started: boolean;
  size: Spring;
  stretch: Spring;
}

export class PopAnimator {
  private readonly pops = new Map<string, Pop>();

  /** Starts (or restarts) a pop for `key` after `delayMs`. The piece is hidden until then. */
  start(key: string, preset: SpringPreset, delayMs = 0): void {
    const cfg = SPRING_PRESETS[preset];
    this.pops.set(key, {
      delay: Math.max(0, delayMs) / 1000,
      started: false,
      size: new Spring(0, 1, cfg),
      stretch: new Spring(START_STRETCH[preset], 1, cfg),
    });
  }

  /** Advances every pop. Returns the keys whose pop began during this step (for dust bursts and sound). */
  step(dt: number): string[] {
    const began: string[] = [];
    for (const [key, p] of this.pops) {
      let t = dt;
      if (!p.started) {
        p.delay -= dt;
        if (p.delay > 0) continue;
        p.started = true;
        began.push(key);
        t = -p.delay; // time left over after the delay ran out
      }
      p.size.step(t);
      p.stretch.step(t);
      if (p.size.isSettled() && p.stretch.isSettled()) this.pops.delete(key);
    }
    return began;
  }

  isAnimating(key: string): boolean {
    return this.pops.has(key);
  }

  get activeCount(): number {
    return this.pops.size;
  }

  /**
   * Scale for `key` into `out` ([x, y, z]); returns false when it is not animating (use scale 1).
   * Waiting pieces scale to 0 so they stay hidden until their turn in the wave.
   */
  scaleOf(key: string, out: [number, number, number]): boolean {
    const p = this.pops.get(key);
    if (!p) return false;
    if (!p.started) {
      out[0] = out[1] = out[2] = 0;
      return true;
    }
    const s = Math.max(0, p.size.value);
    const [sx, sy, sz] = squashScale(p.stretch.value);
    out[0] = s * sx;
    out[1] = s * sy;
    out[2] = s * sz;
    return true;
  }

  clear(): void {
    this.pops.clear();
  }
}

/**
 * Wave delays: pieces further from `origin` start later, `stepMs` per `spacingFt` of extra distance,
 * measured from the nearest piece (so the nearest pops at once). Capped at `maxMs`.
 */
export function staggerDelays(
  points: ReadonlyArray<{ x: number; z: number }>,
  origin: { x: number; z: number },
  stepMs = 40,
  spacingFt = 2,
  maxMs = 900
): number[] {
  if (!points.length) return [];
  const d = points.map((p) => Math.hypot(p.x - origin.x, p.z - origin.z));
  const min = Math.min(...d);
  return d.map((v) => Math.min(maxMs, ((v - min) / spacingFt) * stepMs));
}
