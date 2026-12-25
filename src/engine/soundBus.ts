/**
 * One switch for every sound the world makes. Engines, footsteps, birds, rain, voices and menu clicks all leave through
 * `worldOut`; only the music player does not. Putting headphones on turns the world down to nothing, taking them off
 * brings it back. Each sound engine keeps its own AudioContext, so each gets its own gate, and they move together.
 */
const gates = new Map<BaseAudioContext, GainNode>(), heard = new Set<(level: number) => void>();
let level = 1;
export const worldLevel = (): number => level;
export function worldOut(ctx: AudioContext): AudioNode {
  let g = gates.get(ctx);
  if (!g) { g = ctx.createGain(); g.gain.value = level; g.connect(ctx.destination); gates.set(ctx, g); }
  return g;
}
/** 1 = everything is heard, 0 = silence. Fades over about `secs`, the way ear cups close and open. */
export function setWorldLevel(to: number, secs = 0.35): void {
  level = Math.max(0, Math.min(1, to));
  gates.forEach((g, ctx) => { const t = ctx.currentTime; g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(level, t, secs / 3); if (level === 0) g.gain.setValueAtTime(0, t + secs * 2); });
  heard.forEach((f) => f(level));
}
/** For sound that cannot pass through a gate, such as the browser's own speech. */
export function onWorldLevel(f: (level: number) => void): () => void { heard.add(f); return () => void heard.delete(f); }
