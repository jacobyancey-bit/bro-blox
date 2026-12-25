/** Sounds of the mechanic shop, made in code: air wrench, lift motor, hiss, pouring, and a bursting tyre. */
import { worldOut } from '../soundBus';
let ctx: AudioContext | null = null, noise: AudioBuffer | null = null;
const start = (): AudioContext | null => {
  if (ctx || typeof window === 'undefined' || !window.AudioContext) return ctx;
  try { ctx = new AudioContext(); noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } catch { ctx = null; }
  return ctx;
};
/** One burst of filtered noise or tone, `loud` 0 to 1. */
function puff(c: AudioContext, at: number, secs: number, hz: number, q: number, loud: number, buzz = 0) {
  const g = c.createGain(), f = c.createBiquadFilter(), src = buzz ? c.createOscillator() : c.createBufferSource();
  if (src instanceof OscillatorNode) { src.type = 'sawtooth'; src.frequency.value = buzz; } else { src.buffer = noise; src.loop = true; }
  f.type = 'bandpass'; f.frequency.value = hz; f.Q.value = q;
  g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(loud, at + 0.012); g.gain.setValueAtTime(loud, at + Math.max(0.013, secs - 0.06)); g.gain.linearRampToValueAtTime(0, at + secs);
  src.connect(f).connect(g).connect(worldOut(c)); src.start(at); src.stop(at + secs + 0.02);
}
export type GarageSound = 'wrench' | 'lift' | 'hiss' | 'pour' | 'clank' | 'spin' | 'burst';
/** `near` is 1 beside it, falling to 0 out of earshot. */
export function garageSound(kind: GarageSound, near: number, secs = 1): void {
  const v = Math.max(0, Math.min(1, near)); if (v < 0.02) return;
  const c = start(); if (!c) return; if (c.state === 'suspended') void c.resume(); const t = c.currentTime + 0.01;
  if (kind === 'wrench') for (let i = 0; i < 5; i++) { const a = t + (i * secs) / 5; puff(c, a, 0.2, 1500, 1.4, 0.16 * v, 118 + i * 6); puff(c, a, 0.2, 3200, 0.8, 0.1 * v); }
  else if (kind === 'lift') { puff(c, t, secs, 210, 2, 0.32 * v, 96); puff(c, t, secs, 600, 1, 0.03 * v); }
  else if (kind === 'hiss') puff(c, t, secs, 4800, 0.7, 0.09 * v);
  else if (kind === 'pour') for (let i = 0; i < secs * 7; i++) puff(c, t + i / 7, 0.11, 320 + ((i * 97) % 240), 5, 0.13 * v);
  else if (kind === 'clank') for (const h of [820, 1330, 2110]) puff(c, t, 0.16, h, 18, 0.5 * v);
  else if (kind === 'spin') puff(c, t, secs, 760, 3, 0.09 * v, 190);
  else { puff(c, t, 0.16, 240, 0.7, 0.9 * v); puff(c, t + 0.03, 0.9, 3000, 0.6, 0.2 * v); }
}
