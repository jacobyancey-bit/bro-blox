/**
 * The town's own music, written here and owned by nobody else: every song is worked out from a style, a key and a seed,
 * then played by instruments made from scratch (plucked strings, electric piano, organ, brass, drums).
 */
export type StyleId = 'lofi' | 'country' | 'synth' | 'rock' | 'pop' | 'hiphop' | 'jazz' | 'classical';
export interface SongSpec { id: string; title: string; artist: string; style: StyleId; key: number; seed: number; bpm?: number; minor?: boolean }
type Voice = 'epiano' | 'steel' | 'nylon' | 'piano' | 'organ' | 'saw' | 'square' | 'bell' | 'horn' | 'crunch' | 'strings' | 'flute';
interface Style {
  bpm: number; swing: number; minor: boolean; beats: number; chords: number[][]; bridge: number[]; seventh: boolean;
  comp: Voice; compAt: number[]; compLen: number; strum?: boolean; roll?: boolean; pad?: Voice; lead: Voice; leadOct: number; busy: number;
  bass: 'round' | 'synth' | 'walk' | 'none'; bassAt: number[]; /** Steps of a sixteenth, per bar. */ kick: number[]; snare: number[]; hat: number[]; hatOpen?: number[]; brush?: boolean; wet: number;
}
const every = (n: number, from = 0, to = 16): number[] => Array.from({ length: Math.ceil((to - from) / n) }, (_, i) => from + i * n);
export const STYLES: Readonly<Record<StyleId, Style>> = {
  lofi: { bpm: 78, swing: 0.16, minor: false, beats: 4, chords: [[1, 4, 6, 3], [3, 0, 1, 4]], bridge: [5, 1, 3, 4], seventh: true, comp: 'epiano', compAt: [0, 7], compLen: 6, lead: 'epiano', leadOct: 1, busy: 0.38, bass: 'round', bassAt: [0, 7, 10], kick: [0, 7, 10], snare: [4, 12], hat: every(2), wet: 0.3 },
  country: { bpm: 104, swing: 0.05, minor: false, beats: 4, chords: [[0, 3, 0, 4], [0, 5, 3, 4]], bridge: [3, 0, 3, 4], seventh: false, comp: 'steel', compAt: [2, 6, 7, 10, 14, 15], compLen: 3, strum: true, lead: 'steel', leadOct: 1, busy: 0.6, bass: 'round', bassAt: [0, 8], kick: [0, 8], snare: [4, 12], hat: every(2), wet: 0.16 },
  synth: { bpm: 112, swing: 0, minor: true, beats: 4, chords: [[0, 5, 2, 6], [0, 3, 5, 4]], bridge: [5, 6, 0, 0], seventh: false, comp: 'square', compAt: every(2), compLen: 1.6, roll: true, pad: 'saw', lead: 'saw', leadOct: 1, busy: 0.42, bass: 'synth', bassAt: every(2), kick: [0, 4, 8, 12], snare: [4, 12], hat: every(4, 2), hatOpen: [14], wet: 0.34 },
  rock: { bpm: 126, swing: 0, minor: false, beats: 4, chords: [[0, 4, 5, 3], [0, 3, 4, 0]], bridge: [5, 3, 0, 4], seventh: false, comp: 'crunch', compAt: [0, 3, 6, 8, 10, 14], compLen: 2.2, lead: 'crunch', leadOct: 2, busy: 0.5, bass: 'round', bassAt: every(2), kick: [0, 6, 8, 10], snare: [4, 12], hat: every(2), wet: 0.16 },
  pop: { bpm: 116, swing: 0, minor: false, beats: 4, chords: [[0, 4, 5, 3], [5, 3, 0, 4]], bridge: [1, 3, 5, 4], seventh: false, comp: 'piano', compAt: [0, 3, 6, 10, 12], compLen: 3, pad: 'strings', lead: 'bell', leadOct: 1, busy: 0.55, bass: 'synth', bassAt: [0, 3, 6, 8, 11, 14], kick: [0, 4, 8, 12], snare: [4, 12], hat: every(2, 1), wet: 0.24 },
  hiphop: { bpm: 90, swing: 0.1, minor: true, beats: 4, chords: [[0, 5, 0, 4], [0, 3, 5, 6]], bridge: [3, 5, 0, 0], seventh: true, comp: 'epiano', compAt: [0, 6, 11], compLen: 3, lead: 'flute', leadOct: 1, busy: 0.34, bass: 'round', bassAt: [0, 3, 8, 11], kick: [0, 3, 8, 11], snare: [4, 12], hat: [...every(2), 7, 15], wet: 0.2 },
  jazz: { bpm: 122, swing: 0.32, minor: false, beats: 4, chords: [[1, 4, 0, 5], [0, 5, 1, 4]], bridge: [3, 6, 2, 5], seventh: true, comp: 'piano', compAt: [6, 14], compLen: 2.5, lead: 'horn', leadOct: 0, busy: 0.62, bass: 'walk', bassAt: [0, 4, 8, 12], kick: [], snare: [], hat: [0, 4, 6, 8, 12, 14], brush: true, wet: 0.26 },
  classical: { bpm: 84, swing: 0, minor: false, beats: 3, chords: [[0, 4, 5, 2], [3, 0, 3, 4]], bridge: [5, 2, 3, 4], seventh: false, comp: 'piano', compAt: every(2, 0, 12), compLen: 3, roll: true, pad: 'strings', lead: 'flute', leadOct: 1, busy: 0.5, bass: 'none', bassAt: [], kick: [], snare: [], hat: [], wet: 0.42 },
};
const T = (id: string, title: string, artist: string, style: StyleId, key: number, seed: number, bpm?: number): SongSpec => ({ id, title, artist, style, key, seed, bpm });
/** Two of the town's own songs for each kind of music, so no station is ever silent. */
export const TOWN_SONGS: readonly SongSpec[] = [
  T('lofi-1', 'Rain on the Awning', 'The Porch Lights', 'lofi', 53, 11), T('lofi-2', 'Second Cup', 'The Porch Lights', 'lofi', 50, 27, 74),
  T('country-1', 'Gravel and Gold', 'Willow Creek Four', 'country', 55, 5), T('country-2', 'Tailgate Sundown', 'Willow Creek Four', 'country', 50, 41, 96),
  T('synth-1', 'Neon Overpass', 'Night Shift', 'synth', 45, 9), T('synth-2', 'City Lights at Two', 'Night Shift', 'synth', 50, 33, 118),
  T('rock-1', 'Full Tank', 'Loose Gravel', 'rock', 52, 14), T('rock-2', 'Open Road Hearts', 'Loose Gravel', 'rock', 57, 52, 134),
  T('pop-1', 'Paper Kites', 'Sunny Side', 'pop', 48, 21), T('pop-2', 'Best Day in Town', 'Sunny Side', 'pop', 53, 63, 122),
  T('hiphop-1', 'Corner Store', 'Block Party Crew', 'hiphop', 48, 8), T('hiphop-2', 'Sidewalk Chalk', 'Block Party Crew', 'hiphop', 53, 77, 94),
  T('jazz-1', 'Copper Kettle Blues', 'The Late Table', 'jazz', 53, 19), T('jazz-2', 'Window Seat', 'The Late Table', 'jazz', 58, 30, 138),
  T('classical-1', 'Garden in Three', 'Maple Street Chamber Players', 'classical', 55, 12), T('classical-2', 'Lanterns at Dusk', 'Maple Street Chamber Players', 'classical', 50, 45, 76),
];
/** The six songs that come on the music player. */
export const PLAYER_SONGS: Record<string, SongSpec> = {
  'synth-maple-morning': { id: 'mp3-maple', title: 'Maple Morning Stroll', artist: '', style: 'classical', key: 48, seed: 71, bpm: 96 },
  'synth-hearth-groove': { id: 'mp3-hearth', title: 'Hammer & Hearth Groove', artist: '', style: 'pop', key: 50, seed: 35, bpm: 112 },
  'synth-cove-shanty': { id: 'mp3-cove', title: 'Pirate Cove Breeze', artist: '', style: 'country', key: 50, seed: 88, bpm: 112 },
  'synth-meadow-waltz': { id: 'mp3-meadow', title: 'Sunlit Meadow Waltz', artist: '', style: 'classical', key: 53, seed: 24, bpm: 100 },
  'synth-frostpine-stars': { id: 'mp3-frost', title: 'Frostpine Starlight', artist: '', style: 'synth', key: 45, seed: 58, bpm: 92 },
  'synth-night-drive': { id: 'mp3-night', title: 'Maple Street Night Drive', artist: '', style: 'lofi', key: 48, seed: 93, bpm: 84 },
};
/** Each song, mixed once to a file by scripts/town_songs.mjs: mixing one while the game runs would take ten seconds. */
export const songUrl = (s: SongSpec): string => `/audio/town_songs/${s.id}.mp3`;
export const BARS = 24;
export const songSeconds = (s: SongSpec): number => (BARS * STYLES[s.style].beats * 60) / (s.bpm ?? STYLES[s.style].bpm);
const MAJOR = [0, 2, 4, 5, 7, 9, 11], MINOR = [0, 2, 3, 5, 7, 8, 10];
const hz = (m: number): number => 440 * 2 ** ((m - 69) / 12);
const roller = (seed: number) => { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };

export interface Note { t: number; m: number; d: number; v: number }
export interface Score { seconds: number; comp: Note[]; pad: Note[]; lead: Note[]; bass: Note[]; drums: { t: number; k: 'kick' | 'snare' | 'hat' | 'open' | 'brush'; v: number }[] }
/** The song as notes. Verse, verse, bridge, verse, with a tune that repeats and is answered. */
export function score(s: SongSpec): Score {
  const S = STYLES[s.style], beat = 60 / (s.bpm ?? S.bpm), six = beat / 4, per = S.beats * 4, bar = per * six, scale = S.minor ? MINOR : MAJOR, roll = roller(s.seed), out: Score = { seconds: BARS * bar, comp: [], pad: [], lead: [], bass: [], drums: [] };
  const at = (b: number, step: number) => b * bar + step * six + (step % 2 === 1 ? S.swing * six : 0) + (S.swing > 0.2 && step % 4 === 2 ? S.swing * six * 1.6 : 0);
  const deg = (d: number, root = s.key) => root + scale[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7);
  // A tune of two bars, then its answer: rhythm and shape are kept, the notes follow the chords.
  const motif = () => { const steps: { at: number; len: number; up: number }[] = []; let p = 0, line = Math.floor(roll() * 3); while (p < per * 2) { const len = [2, 2, 3, 4, 6][Math.floor(roll() * 5)]; if (roll() < S.busy + (p % 8 === 0 ? 0.35 : 0)) steps.push({ at: p, len, up: line }); line = Math.max(-2, Math.min(6, line + Math.floor(roll() * 5) - 2)); p += len; } return steps; };
  const A = motif(), B = motif(), set = S.chords[Math.floor(roll() * S.chords.length)];
  for (let b = 0; b < BARS; b++) {
    const part = Math.floor(b / 8), bridge = part === 1 && s.seed % 2 === 0 ? b % 8 >= 4 : part === 2 && b % 8 < 4, c = (bridge ? S.bridge : set)[b % 4], tones = S.seventh ? [0, 2, 4, 6] : [0, 2, 4], fill = b % 8 === 7, thin = b < 2;
    const voicing = tones.map((t) => { let m = deg(c + t, s.key); while (m < 55) m += 12; while (m > 69) m -= 12; return m; }).sort((x, y) => x - y);
    S.compAt.forEach((st, i) => {
      const v = (st % 4 === 0 ? 0.85 : 0.62) * (0.9 + roll() * 0.2);
      if (S.roll) { const m = voicing[[0, 1, 2, 1, 2, 1][i % 6] % voicing.length] + (s.style === 'classical' && st === 0 ? -12 : 0); out.comp.push({ t: at(b, st), m, d: S.compLen * six, v }); }
      else voicing.forEach((m, j) => out.comp.push({ t: at(b, st) + (S.strum ? (i % 2 ? voicing.length - 1 - j : j) * 0.011 : roll() * 0.008), m: S.comp === 'crunch' ? [deg(c) - 12, deg(c + 4) - 12, deg(c)][j] : m, d: S.compLen * six, v }));
    });
    if (S.pad && !thin) voicing.forEach((m) => out.pad.push({ t: b * bar, m, d: bar * 1.02, v: 0.5 }));
    if (S.bass === 'walk') S.bassAt.forEach((st, i) => out.bass.push({ t: at(b, st), m: deg(c + [0, 2, 4, 5][i], s.key - 12) - (s.key > 52 ? 12 : 0), d: six * 3.7, v: 0.8 }));
    else if (S.bass !== 'none') S.bassAt.forEach((st, i) => { const m = deg(c + (s.style === 'country' && i % 2 ? 4 : i % 5 === 4 ? 2 : 0), s.key - 12); out.bass.push({ t: at(b, st), m: m > 47 ? m - 12 : m < 30 ? m + 12 : m, d: six * (S.bass === 'synth' ? 1.7 : 3), v: i ? 0.7 : 0.9 }); });
    if (b % 2 === 0 && b >= 4) {
      const tune = bridge ? B : A;
      for (const n of tune) {
        const nb = b + Math.floor(n.at / per), ch = (bridge ? S.bridge : set)[nb % 4], strong = n.at % 4 === 0; if (nb >= BARS) continue;
        // On the beat a note of the chord, between beats a step of the scale.
        let m = deg(strong ? ch + [0, 2, 4, 7][((n.up % 4) + 4) % 4] : ch + n.up, s.key) + 12 * S.leadOct; while (m > 86) m -= 12; while (m < 58) m += 12;
        out.lead.push({ t: at(nb, n.at % per), m, d: n.len * six * 0.95, v: strong ? 0.85 : 0.68 });
      }
    }
    if (!thin || s.style === 'jazz') {
      S.kick.forEach((st) => out.drums.push({ t: at(b, st), k: 'kick', v: st % 8 === 0 ? 1 : 0.75 })); S.snare.forEach((st) => out.drums.push({ t: at(b, st), k: 'snare', v: 0.85 }));
      if (S.brush) for (const st of [4, 12]) out.drums.push({ t: at(b, st), k: 'brush', v: 0.6 });
      if (fill && S.snare.length) [13, 14, 15].forEach((st, i) => out.drums.push({ t: at(b, st), k: 'snare', v: 0.35 + i * 0.15 }));
    }
    S.hat.forEach((st) => out.drums.push({ t: at(b, st), k: S.hatOpen?.includes(st) ? 'open' : 'hat', v: (st % 4 === 0 ? 0.7 : 0.45) * (0.85 + roll() * 0.3) }));
  }
  return out;
}

const strings = new Map<string, AudioBuffer>();
/** A plucked string: a burst of noise going round a loop as long as one wave, losing its edge each time. */
function plucked(c: BaseAudioContext, m: number, dull: number): AudioBuffer {
  const key = `${m}|${dull}|${c.sampleRate}`, had = strings.get(key); if (had) return had;
  const rate = c.sampleRate, n = Math.max(2, Math.round(rate / hz(m) - 0.5)), len = Math.floor(rate * 2.2), b = c.createBuffer(1, len, rate), d = b.getChannelData(0), ring = new Float32Array(n), roll = roller(m * 7 + 3);
  let last = 0; for (let i = 0; i < n; i++) { const w = roll() * 2 - 1; ring[i] = last = last * dull + w * (1 - dull); }
  for (let i = 0, p = 0; i < len; i++) { const q = (p + 1) % n, y = ring[p]; d[i] = y; ring[p] = (y * 0.5 + ring[q] * 0.5) * 0.9965; p = q; }
  let top = 0; for (let i = 0; i < len; i++) top = Math.max(top, Math.abs(d[i])); for (let i = 0; i < len; i++) d[i] /= top || 1;
  strings.set(key, b); return b;
}
function noise(c: BaseAudioContext, secs: number): AudioBuffer { const b = c.createBuffer(1, Math.floor(c.sampleRate * secs), c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; }
function room(c: BaseAudioContext): AudioBuffer { const n = Math.floor(c.sampleRate * 1.5), b = c.createBuffer(2, n, c.sampleRate); for (let k = 0; k < 2; k++) { const d = b.getChannelData(k); let low = 0; for (let i = 0; i < n; i++) { const e = (1 - i / n) ** 3.2; low += ((Math.random() * 2 - 1) - low) * 0.42; d[i] = low * e; } } return b; }
const crush = (() => { const a = new Float32Array(1024); for (let i = 0; i < 1024; i++) a[i] = Math.tanh((i / 512 - 1) * 5); return a; })();

/** Mixes the song down. The end runs into the beginning, so it loops with no gap. */
export async function render(s: SongSpec, rate = 44100): Promise<AudioBuffer> {
  const S = STYLES[s.style], sc = score(s), tail = 1.6, c = new OfflineAudioContext(2, Math.ceil((sc.seconds + tail) * rate), rate);
  const mix = c.createGain(), glue = c.createDynamicsCompressor(), wet = c.createConvolver(), wetIn = c.createGain(); glue.threshold.value = -16; glue.ratio.value = 3; glue.attack.value = 0.008; glue.release.value = 0.18;
  wet.buffer = room(c); wetIn.gain.value = S.wet; wetIn.connect(wet).connect(mix); mix.connect(glue).connect(c.destination);
  const bus = (g: number, pan: number, send: number) => { const a = c.createGain(), p = c.createStereoPanner(), w = c.createGain(); a.gain.value = g; p.pan.value = pan; w.gain.value = send; a.connect(p).connect(mix); p.connect(w).connect(wetIn); return a; };
  const env = (t: number, a: number, d: number, peak: number, hold = 0.5) => { const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.setTargetAtTime(peak * hold, t + a, Math.max(0.05, d * 0.4)); g.gain.setTargetAtTime(0, t + d, 0.07); return g; };
  const osc = (type: OscillatorType, f: number, t: number, end: number, cents = 0) => { const o = c.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = cents; o.start(t); o.stop(end); return o; };
  const low = (f: number, q = 0.7) => { const b = c.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = f; b.Q.value = q; return b; };
  const drive = c.createWaveShaper(); drive.curve = crush; const cab = low(3200), amp = c.createGain(); amp.gain.value = 0.32; drive.connect(cab).connect(amp);
  const play = (v: Voice, n: Note, to: AudioNode) => {
    const { t, d } = n, f = hz(n.m), end = t + d + 0.6, p = n.v;
    if (v === 'steel' || v === 'nylon') { const b = c.createBufferSource(), g = c.createGain(); b.buffer = plucked(c, n.m, v === 'steel' ? 0.35 : 0.7); g.gain.setValueAtTime(p * 0.5, t); g.gain.setTargetAtTime(0, t + Math.max(d, 0.35), 0.16); b.connect(g).connect(to); b.start(t); b.stop(t + Math.max(d, 0.35) + 1); return; }
    if (v === 'crunch') { const g = env(t, 0.004, d, p * 0.3, 0.75); osc('sawtooth', f, t, end, -5).connect(g); osc('sawtooth', f, t, end, 6).connect(g); g.connect(drive); return; }
    if (v === 'epiano') { const g = env(t, 0.005, d, p * 0.3, 0.35), o = osc('sine', f, t, end), k = osc('sine', f, t, end), kg = c.createGain(), b = osc('sine', f * 7, t, t + 0.3), bg = c.createGain(); kg.gain.setValueAtTime(f * 1.3 * p, t); kg.gain.setTargetAtTime(f * 0.15, t, 0.22); k.connect(kg).connect(o.frequency); bg.gain.setValueAtTime(0.05 * p, t); bg.gain.exponentialRampToValueAtTime(0.0005, t + 0.18); b.connect(bg).connect(g); o.connect(g).connect(to); return; }
    if (v === 'piano') { const g = env(t, 0.003, Math.max(d, 0.5), p * 0.34, 0.2), tone = low(900 + p * 3600); [1, 2, 3, 4.01, 5.02].forEach((k, i) => { const h = c.createGain(); h.gain.setValueAtTime([1, 0.5, 0.28, 0.16, 0.08][i], t); h.gain.setTargetAtTime(0, t, 1.1 / k); osc('sine', f * k, t, end, i % 2 ? 2 : -2).connect(h).connect(tone); }); tone.connect(g).connect(to); return; }
    if (v === 'bell') { const g = env(t, 0.002, Math.max(d, 0.4), p * 0.24, 0.15); [1, 2.76, 5.4].forEach((k, i) => { const h = c.createGain(); h.gain.value = [1, 0.32, 0.1][i]; osc(i ? 'sine' : 'triangle', f * k, t, end).connect(h).connect(g); }); g.connect(to); return; }
    if (v === 'organ') { const g = env(t, 0.02, d, p * 0.14, 0.9); [1, 2, 3, 4].forEach((k, i) => { const h = c.createGain(); h.gain.value = [1, 0.6, 0.35, 0.25][i]; osc('sine', f * k, t, end).connect(h).connect(g); }); g.connect(to); return; }
    if (v === 'horn' || v === 'flute') { const horn = v === 'horn', g = env(t, horn ? 0.045 : 0.07, d, p * (horn ? 0.2 : 0.26), 0.85), o = osc(horn ? 'sawtooth' : 'triangle', f, t, end), w = osc('sine', 5.1, t, end), wg = c.createGain(), fl = low(horn ? 700 : 2400, horn ? 1.4 : 0.7); wg.gain.setValueAtTime(0, t); wg.gain.linearRampToValueAtTime(f * 0.007, t + 0.35); w.connect(wg).connect(o.frequency); if (horn) { fl.frequency.setValueAtTime(500, t); fl.frequency.linearRampToValueAtTime(1900, t + 0.07); fl.frequency.setTargetAtTime(1150, t + 0.08, 0.2); } o.connect(fl).connect(g).connect(to); return; }
    if (v === 'square') { const g = env(t, 0.004, d, p * 0.1, 0.3), fl = low(1500, 3); fl.frequency.setValueAtTime(2600, t); fl.frequency.setTargetAtTime(700, t, 0.09); osc('square', f, t, end).connect(fl).connect(g).connect(to); return; }
    // Bowed strings and the wide synth: several saws a hair out of tune.
    const str = v === 'strings', g = env(t, str ? 0.35 : 0.05, d, p * (str ? 0.06 : 0.085), 0.9), fl = low(str ? 1900 : 2200, 0.9); for (const k of [-9, 0, 8]) osc('sawtooth', f, t, end, k).connect(fl); fl.connect(g).connect(to);
  };
  const compBus = bus(s.style === 'rock' ? 0.5 : 0.62, -0.28, 0.6), padBus = bus(0.7, 0, 0.9), leadBus = bus(0.85, 0.2, 0.9), bassBus = bus(0.8, 0, 0), drumBus = bus(0.85, 0, 0.12), hatBus = bus(0.5, 0.35, 0.2);
  amp.connect(bus(0.75, 0.12, 0.4));
  sc.comp.forEach((n) => play(S.comp, n, compBus)); sc.pad.forEach((n) => play(S.pad!, n, padBus)); sc.lead.forEach((n) => play(S.lead, n, leadBus));
  for (const n of sc.bass) { const g = env(n.t, 0.006, n.d, n.v * 0.5, 0.6), f = hz(n.m), end = n.t + n.d + 0.4; if (S.bass === 'synth') { const fl = low(420, 4); fl.frequency.setValueAtTime(900, n.t); fl.frequency.setTargetAtTime(260, n.t, 0.08); osc('sawtooth', f, n.t, end).connect(fl).connect(g); osc('sine', f, n.t, end).connect(g); } else { osc('sine', f, n.t, end).connect(g); const h = c.createGain(); h.gain.value = 0.3; osc('triangle', f * 2, n.t, end).connect(h).connect(g); } g.connect(bassBus); }
  const hiss = noise(c, 1);
  const puff = (t: number, d: number, type: BiquadFilterType, f: number, v: number, to: AudioNode) => { const b = c.createBufferSource(), q = c.createBiquadFilter(), g = c.createGain(); b.buffer = hiss; q.type = type; q.frequency.value = f; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0008, t + d); b.connect(q).connect(g).connect(to); b.start(t, (t * 7.13) % 0.6); b.stop(t + d + 0.02); };
  for (const h of sc.drums) {
    if (h.k === 'kick') { const o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(135, h.t); o.frequency.exponentialRampToValueAtTime(46, h.t + 0.09); g.gain.setValueAtTime(h.v * 0.95, h.t); g.gain.exponentialRampToValueAtTime(0.001, h.t + 0.32); o.connect(g).connect(drumBus); o.start(h.t); o.stop(h.t + 0.34); puff(h.t, 0.012, 'highpass', 1800, h.v * 0.2, drumBus); }
    else if (h.k === 'snare') { const o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(215, h.t); o.frequency.exponentialRampToValueAtTime(165, h.t + 0.08); g.gain.setValueAtTime(h.v * 0.4, h.t); g.gain.exponentialRampToValueAtTime(0.001, h.t + 0.12); o.connect(g).connect(drumBus); o.start(h.t); o.stop(h.t + 0.13); puff(h.t, s.style === 'lofi' ? 0.13 : 0.2, 'bandpass', s.style === 'lofi' ? 1500 : 2300, h.v * 0.75, drumBus); }
    else if (h.k === 'brush') puff(h.t, 0.26, 'bandpass', 3200, h.v * 0.28, drumBus);
    else puff(h.t, h.k === 'open' ? 0.26 : s.style === 'jazz' ? 0.3 : 0.05, 'highpass', s.style === 'jazz' ? 6200 : 7600, h.v * (s.style === 'jazz' ? 0.16 : 0.3), hatBus);
  }
  const raw = await c.startRendering(), len = Math.floor(sc.seconds * rate), out = new AudioBuffer({ numberOfChannels: 2, length: len, sampleRate: rate });
  let top = 0; const L = [raw.getChannelData(0), raw.getChannelData(1)], O = [out.getChannelData(0), out.getChannelData(1)];
  for (let k = 0; k < 2; k++) { O[k].set(L[k].subarray(0, len)); for (let i = len; i < raw.length; i++) O[k][i - len] += L[k][i]; for (let i = 0; i < len; i++) top = Math.max(top, Math.abs(O[k][i])); }
  for (let k = 0; k < 2; k++) for (let i = 0; i < len; i++) O[k][i] *= 0.86 / (top || 1);
  return out;
}
