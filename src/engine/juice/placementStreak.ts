/**
 * Counts consecutive placements: each one within `windowMs` of the previous extends the streak.
 * The streak drives pitch-escalating pop / thud sounds (see tileSfx.ts).
 */
export const STREAK_WINDOW_MS = 1500;

export class PlacementStreak {
  private last = -Infinity;
  private count = 0;

  constructor(readonly windowMs = STREAK_WINDOW_MS) {}

  /** Registers a placement at time `nowMs`; returns the streak length including it (1 = fresh start). */
  register(nowMs: number): number {
    this.count = nowMs - this.last <= this.windowMs ? this.count + 1 : 1;
    this.last = nowMs;
    return this.count;
  }

  reset(): void {
    this.count = 0;
    this.last = -Infinity;
  }
}

/** Major-scale steps (semitones) for streak 1, 2, 3…; holds at the octave. */
const SCALE = [0, 2, 4, 5, 7, 9, 11, 12];

export function streakSemitones(streak: number): number {
  return SCALE[Math.min(SCALE.length - 1, Math.max(0, streak - 1))];
}

export function semitonesToRate(semitones: number): number {
  return 2 ** (semitones / 12);
}
