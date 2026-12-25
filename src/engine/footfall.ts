/**
 * When a shoe meets the ground, read off the motion that is really on screen. The avatar works out each clip's strike
 * moments once and calls `footfall` as its feet come down; whoever makes the sound listens.
 */
export type Foot = 'l' | 'r';
export interface Strikes { l: number; r: number }
/** Lowest point of each foot through one stride (any even sampling) to the moments, 0..1, it lands. */
export function strikesFrom(l: readonly number[], r: readonly number[]): Strikes {
  const find = (h: readonly number[]): number => {
    const n = h.length, lo = Math.min(...h), span = Math.max(...h) - lo, touch = lo + span * 0.07, up = lo + span * 0.35;
    let lifted = false;
    for (let i = 0; i < n * 2; i++) {
      const a = h[i % n], b = h[(i + 1) % n];
      if (a > up) lifted = true;
      // Between two samples, where the height passes the touch line.
      if (lifted && a > touch && b <= touch) return ((i + (a - touch) / (a - b)) / n) % 1;
    }
    return 0;
  };
  return { l: find(l), r: find(r) };
}
/** The foot that lands as the stride goes from `was` to `now` (both 0..1, moving forward and wrapping). */
export function landed(was: number, now: number, s: Strikes): Foot | null {
  const go = (((now - was) % 1) + 1) % 1;
  if (go === 0 || go > 0.5) return null;
  let best: Foot | null = null, at = -1;
  for (const f of ['l', 'r'] as const) { const d = (((s[f] - was) % 1) + 1) % 1; if (d > 0 && d <= go && d > at) { best = f; at = d; } }
  return best;
}
type Heard = (foot: Foot) => void;
const ears = new Set<Heard>();
export const onFootfall = (f: Heard): (() => void) => { ears.add(f); return () => void ears.delete(f); };
/** Kept for tests: the last strikes, with the time and how high each sole was. */
export const footLog: { foot: Foot; at: number; l: number; r: number }[] = [];
export function footfall(foot: Foot, l = 0, r = 0): void {
  footLog.push({ foot, at: performance.now(), l, r });
  if (footLog.length > 40) footLog.shift();
  ears.forEach((f) => f(foot));
}
