/**
 * Voices. Everything the townspeople say was recorded ahead of time (scripts/voices), one voice each, so it starts at
 * once and the mouth follows the sound itself. A line without a recording (words typed in the avatar menu) is spoken by
 * a voice installed on this device, never an online one, so nothing said leaves the computer. Without one, people talk
 * in soft made-up syllables.
 */
import recorded from '../data/voiceLines.json';
import { onWorldLevel, worldLevel, worldOut } from './soundBus';
export interface MouthShape { open: number; wide: number; round: number; stress: number }
export type VoiceSound = 'laugh' | 'giggle' | 'gasp' | 'hmm' | 'sigh' | 'cheer' | 'aww' | 'oops' | 'yawn' | 'hum';
export const VOICE_SOUNDS: Record<VoiceSound, string> = { laugh: 'Laugh', giggle: 'Giggle', gasp: 'Gasp', hmm: 'Hmm', sigh: 'Sigh', cheer: 'Cheer', aww: 'Aww', oops: 'Oops', yawn: 'Yawn', hum: 'Hum' };
interface Beat { at: number; dur: number; s: MouthShape; char: number }
interface Talk { start: number; beats: Beat[]; end: number; /** Loudness of the recording, 25 a second, 0..9. */ loud?: string }
const talks = new Map<string, Talk>();
const M = (open: number, wide = 0, round = 0): Omit<MouthShape, 'stress'> => ({ open, wide, round });
const SHAPE: Record<string, Omit<MouthShape, 'stress'>> = {
  a: M(0.78, 0.1), e: M(0.42, 0.7), i: M(0.36, 0.85), o: M(0.58, -0.3, 0.75), u: M(0.32, -0.6, 1), y: M(0.32, 0.6), w: M(0.2, -0.6, 1),
  m: M(0), b: M(0), p: M(0), f: M(0.1, 0.2), v: M(0.1, 0.2), l: M(0.32, 0.2), r: M(0.24, -0.2, 0.4), s: M(0.12, 0.6), z: M(0.12, 0.6), t: M(0.18, 0.3), d: M(0.2, 0.3), n: M(0.16, 0.2), k: M(0.28), g: M(0.28), h: M(0.36), c: M(0.24), j: M(0.22, -0.2, 0.5), x: M(0.2, 0.4), q: M(0.2, -0.4, 0.8),
};
const now = () => performance.now() / 1000;

/** Mouth shapes for a line of text, in seconds at `rate` 1. */
export function beatsFor(text: string, rate = 1): Beat[] {
  const out: Beat[] = [], t = text.toLowerCase();
  let at = 0, word = 0;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (c === ' ') { at += 0.035 / rate; word++; continue; }
    if (/[.!?]/.test(c)) { out.push({ at, dur: 0.3, s: { ...M(0), stress: 0 }, char: i }); at += 0.34 / rate; continue; }
    if (/[,;:]/.test(c)) { out.push({ at, dur: 0.16, s: { ...M(0), stress: 0 }, char: i }); at += 0.18 / rate; continue; }
    const s = SHAPE[c];
    if (!s || t[i - 1] === c) continue;
    const vowel = 'aeiouy'.includes(c), dur = (vowel ? 0.092 : 0.052) / rate;
    out.push({ at, dur, s: { ...s, stress: vowel && word % 3 === 0 ? 1 : 0 }, char: i });
    at += dur;
  }
  return out;
}
export function mouthNow(key: string): MouthShape | null {
  const k = talks.get(key);
  if (!k) return null;
  const t = now() - k.start;
  if (t > k.end) { talks.delete(key); return null; }
  let s: MouthShape = { open: 0, wide: 0, round: 0, stress: 0 };
  for (const b of k.beats) { if (b.at > t) break; if (t < b.at + b.dur + 0.03) s = b.s; }
  if (k.loud) {
    // The recording says how open, the words say what shape.
    const i = Math.max(0, t * 25), a = Number(k.loud[Math.floor(i)] ?? 0), b = Number(k.loud[Math.floor(i) + 1] ?? 0), v = (a + (b - a) * (i % 1)) / 9;
    s = { open: Math.min(1, v * (0.35 + s.open * 0.85)), wide: s.wide * Math.min(1, v * 1.6), round: s.round * Math.min(1, v * 1.6), stress: v > 0.85 ? 1 : 0 };
  }
  return s;
}
export const isSpeaking = (key: string): boolean => mouthNow(key) !== null;

let ctx: AudioContext | null = null, out: GainNode | null = null, volume = 0.8;
export const setVoiceVolume = (v: number): void => { volume = v; if (out) out.gain.value = v; if (v === 0) hush(); };
function audio(): AudioContext | null {
  if (typeof window === 'undefined' || !window.AudioContext) return null;
  if (!ctx) { ctx = new AudioContext(); out = ctx.createGain(); out.gain.value = volume; out.connect(worldOut(ctx)); }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}
const LINES = recorded as unknown as Record<string, [number, string]>;
/** The recording's file name for a line: who says it, and the words. */
export const lineKey = (who: string, text: string): string => `${who.toLowerCase().replace(/[^a-z]/g, '')}_${hash(`${who}|${text}`).toString(36)}`;
export const hasRecording = (who: string, text: string): boolean => lineKey(who, text) in LINES;
const hash = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33) ^ s.charCodeAt(i); return h >>> 0; };
/** One sung or spoken note through two mouth resonances. */
function note(c: AudioContext, at: number, dur: number, f0: number, f1: number, form: [number, number], gain: number, breath = 0.12): void {
  const g = c.createGain(), src = c.createOscillator(), a = c.createBiquadFilter(), b = c.createBiquadFilter(), mix = c.createGain();
  src.type = 'sawtooth'; src.frequency.setValueAtTime(f0, at); src.frequency.exponentialRampToValueAtTime(Math.max(40, f1), at + dur);
  a.type = b.type = 'bandpass'; a.frequency.value = form[0]; b.frequency.value = form[1]; a.Q.value = 5; b.Q.value = 8; mix.gain.value = 0.5;
  g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(gain, at + Math.min(0.03, dur * 0.3)); g.gain.setValueAtTime(gain, at + dur * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(a).connect(g); src.connect(b).connect(mix).connect(g); g.connect(out!); src.start(at); src.stop(at + dur + 0.02);
  if (breath > 0) {
    const n = c.createBufferSource(), buf = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate), d = buf.getChannelData(0), nf = c.createBiquadFilter(), ng = c.createGain();
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    n.buffer = buf; nf.type = 'bandpass'; nf.frequency.value = form[1] * 1.4; nf.Q.value = 1.2; ng.gain.setValueAtTime(0.0001, at); ng.gain.linearRampToValueAtTime(gain * breath, at + dur * 0.3); ng.gain.linearRampToValueAtTime(0.0001, at + dur);
    n.connect(nf).connect(ng).connect(out!); n.start(at);
  }
}
const FORM: Record<string, [number, number]> = { a: [800, 1250], e: [480, 2000], i: [320, 2500], o: [500, 900], u: [350, 750] };

/** Voices on this machine only. Browser voices marked online would send the words away. */
function localVoice(female: boolean, key: string): SpeechSynthesisVoice | null {
  if (typeof speechSynthesis === 'undefined') return null;
  const v = speechSynthesis.getVoices().filter((x) => x.localService && x.lang.toLowerCase().startsWith('en'));
  const her = /zira|hazel|susan|heera|catherine|linda|jenny|aria|samantha|victoria|karen|moira|tessa|fiona|female/i, his = /david|mark|george|ravi|james|richard|guy|alex|daniel|fred|rishi|\bmale/i;
  const fit = v.filter((x) => (female ? her : his).test(x.name));
  return fit.length ? fit[hash(key) % fit.length] : null;
}
// Headphones on: a sentence already being spoken stops at once.
onWorldLevel((l) => { if (l === 0 && typeof speechSynthesis !== 'undefined') speechSynthesis.cancel(); });
const clips = new Map<string, Promise<AudioBuffer | null>>();
let playing: { src: AudioBufferSourceNode; g: GainNode } | null = null, turn = 0;
function clip(c: AudioContext, id: string): Promise<AudioBuffer | null> {
  let p = clips.get(id);
  if (!p) {
    p = fetch(`/audio/voices/${id}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : null)).then((b) => (b ? c.decodeAudioData(b) : null)).catch(() => null);
    clips.set(id, p);
    void p.then((b) => { if (!b) clips.delete(id); });
    if (clips.size > 60) clips.delete(clips.keys().next().value!);
  }
  return p;
}
/** Fetches what someone may say next, so it is ready the moment they are asked. */
export function readyLines(who: string, texts: readonly string[]): void {
  const c = volume > 0 ? audio() : null;
  if (c) for (const t of texts) { const id = lineKey(who, t); if (id in LINES) void clip(c, id); }
}
export function hush(key?: string): void {
  turn++;
  if (playing) { const { src, g } = playing, t = g.context.currentTime; g.gain.setTargetAtTime(0, t, 0.02); src.stop(t + 0.1); playing = null; }
  if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
  if (key) talks.delete(key); else talks.clear();
}
/** Say a line. `key` is whose face moves. */
export function speak(key: string, text: string, female: boolean): void {
  hush();
  const id = lineKey(key, text), rec = LINES[id];
  if (rec) {
    // Word shapes, stretched to the length of the recording.
    const raw = beatsFor(text), all = raw.length ? raw[raw.length - 1].at + raw[raw.length - 1].dur : 1, f = rec[0] / all, mine = turn;
    const talk: Talk = { start: now(), beats: raw.map((b) => ({ ...b, at: b.at * f, dur: b.dur * f })), end: rec[0], loud: rec[1] }, c = volume > 0 && worldLevel() > 0 ? audio() : null;
    if (!c) { talks.set(key, talk); return; }
    void clip(c, id).then((buf) => {
      if (turn !== mine) return;
      talk.start = now() + (c.outputLatency || c.baseLatency || 0);
      talks.set(key, talk);
      if (!buf) return;
      const src = c.createBufferSource(), g = c.createGain();
      src.buffer = buf; src.connect(g).connect(out!); src.start(); playing = { src, g };
      src.onended = () => { if (playing?.src === src) playing = null; };
    });
    return;
  }
  const h = hash(key), pitch = (female ? 1.12 : 0.88) + ((h % 17) - 8) * 0.014, rate = 0.98 + ((h >> 5) % 9) * 0.012, voice = localVoice(female, key), beats = beatsFor(text, rate * 1.02);
  const last = beats[beats.length - 1], end = last ? last.at + last.dur + 0.1 : 0, talk: Talk = { start: now() + 0.06, beats, end };
  talks.set(key, talk);
  if (volume === 0 || worldLevel() === 0) return;
  if (voice) {
    const u = new SpeechSynthesisUtterance(text);
    u.voice = voice; u.pitch = pitch; u.rate = rate; u.volume = volume;
    // The voice keeps the time: each word it starts pulls the mouth to that word.
    u.onstart = () => { talk.start = now(); };
    u.onboundary = (e) => { const b = beats.find((x) => x.char >= e.charIndex); if (b) talk.start = now() - b.at; talk.end = end + 1.5; };
    u.onend = () => { if (talks.get(key) === talk) talks.delete(key); };
    speechSynthesis.speak(u);
    return;
  }
  const c = audio();
  if (!c) return;
  const f = (female ? 235 : 135) * (0.92 + (h % 16) * 0.011), t0 = c.currentTime + 0.06;
  for (const b of beats) { const ch = text[b.char].toLowerCase(); if (FORM[ch]) { const lilt = 1 + 0.13 * Math.sin(b.at * 5 + h) + b.s.stress * 0.09; note(c, t0 + b.at, b.dur * 1.35, f * lilt, f * lilt * 0.95, FORM[ch], 0.20); } }
}
/** Laughs, gasps and the rest. */
export function makeSound(key: string, s: VoiceSound, female: boolean): void {
  const f = (female ? 250 : 145) * (0.93 + (hash(key) % 14) * 0.011);
  // start, length, pitch from, pitch to, mouth vowel, loudness, breath, how open
  type N = [number, number, number, number, string, number, number, number];
  const ha = (n: number, gap: number, up: number, vowel: string, open: number): N[] => Array.from({ length: n }, (_, i): N => [i * gap, gap * 0.62, up * (1 - i * 0.05), up * (0.86 - i * 0.05), vowel, 0.22 - i * 0.015, 0.7, open]);
  const S: Record<VoiceSound, N[]> = {
    laugh: ha(6, 0.17, 1.45, 'a', 0.85), giggle: ha(7, 0.115, 1.9, 'i', 0.45), gasp: [[0, 0.32, 1.5, 2.1, 'a', 0.07, 5, 0.8]], hmm: [[0, 0.55, 0.92, 1.12, 'u', 0.2, 0.05, 0]],
    sigh: [[0, 0.95, 1.15, 0.62, 'a', 0.09, 3, 0.35]], cheer: [[0, 0.16, 1.2, 1.5, 'u', 0.2, 0.2, 0.3], [0.16, 0.62, 1.55, 2.05, 'u', 0.26, 0.2, 0.7]], aww: [[0, 0.75, 1.5, 0.95, 'o', 0.2, 0.3, 0.5]],
    oops: [[0, 0.2, 1.3, 1.45, 'u', 0.22, 0.2, 0.4], [0.24, 0.22, 1.05, 0.85, 'o', 0.2, 0.2, 0.3]], yawn: [[0, 1.35, 1.0, 0.6, 'a', 0.13, 2.2, 1]], hum: [0, 4, 7, 5, 4, 2, 0].map((n, i): N => [i * 0.27, 0.27, 2 ** (n / 12), 2 ** (n / 12), 'u', 0.15, 0.03, 0]),
  };
  const ns = S[s];
  talks.set(key, { start: now(), end: Math.max(...ns.map((n) => n[0] + n[1])) + 0.05, beats: ns.map((n) => ({ at: n[0], dur: n[1], char: 0, s: { ...(SHAPE[n[4]] ?? M(0.4)), open: n[7], stress: 0.6 } })) });
  const c = volume > 0 ? audio() : null;
  if (c) for (const n of ns) note(c, c.currentTime + 0.02 + n[0], n[1], f * n[2], f * n[3], FORM[n[4]], n[5], n[6]);
}
