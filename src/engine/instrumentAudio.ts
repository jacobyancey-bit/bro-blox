/**
 * Polyphonic Web Audio Musical Instrument Synthesizer Engine for Hearth & Beam.
 * Synthesizes authentic, warm, responsive tones for:
 *   - Pianos / Keys (Grand Piano, Upright Piano)
 *   - Strings (Acoustic Guitar, Bowed Violin, Celtic Folk Harp)
 *   - Horns / Brass (Concert Trumpet, French Horn — with optional Brass Mute filter)
 *   - Woodwinds (Concert Flute, Alto Saxophone)
 *   - Percussion (5-Piece Drum Kit + Cowbell, Rosewood Concert Marimba)
 */
import { worldOut } from './soundBus';
import { soundFX } from './soundEffects';
import {
  DRUM_SAMPLE_MANIFEST,
  MELODIC_SAMPLE_MANIFEST,
  type SampleAnchor,
} from '../data/assets/instrumentSampleManifest';

export type InstrumentVoiceId =
  | 'piano_grand'
  | 'piano_upright'
  | 'guitar_acoustic'
  | 'violin'
  | 'harp'
  | 'trumpet'
  | 'french_horn'
  | 'flute'
  | 'saxophone'
  | 'drum_kit'
  | 'marimba';

export type InstrumentFamily = 'Keys' | 'Strings' | 'Horns' | 'Woodwinds' | 'Percussion';
export type InstrumentLayoutKind = 'piano' | 'strings' | 'brass' | 'woodwind' | 'marimba' | 'drums';

export interface InstrumentProfile {
  specId: string;
  voice: InstrumentVoiceId;
  family: InstrumentFamily;
  layout: InstrumentLayoutKind;
  defaultOctave: number;
  icon: string;
  tagline: string;
}

export const INSTRUMENT_PROFILES: Record<string, InstrumentProfile> = {
  inst_piano_grand: {
    specId: 'inst_piano_grand',
    voice: 'piano_grand',
    family: 'Keys',
    layout: 'piano',
    defaultOctave: 4,
    icon: '🎹',
    tagline: 'Rich concert grand with warm sustain pedal (Space)',
  },
  inst_piano_upright: {
    specId: 'inst_piano_upright',
    voice: 'piano_upright',
    family: 'Keys',
    layout: 'piano',
    defaultOctave: 4,
    icon: '🎹',
    tagline: 'Intimate cottage upright with bright felt hammers',
  },
  inst_piano_digital: {
    specId: 'inst_piano_digital',
    voice: 'piano_grand', // stage pianos play back recordings of a concert grand
    family: 'Keys',
    layout: 'piano',
    defaultOctave: 4,
    icon: '🎹',
    tagline: 'Stage piano with a clean concert grand sound',
  },
  inst_guitar_acoustic: {
    specId: 'inst_guitar_acoustic',
    voice: 'guitar_acoustic',
    family: 'Strings',
    layout: 'strings',
    defaultOctave: 3,
    icon: '🎸',
    tagline: 'Warm spruce acoustic pluck (equip Vintage Amp for tube warmth)',
  },
  inst_violin_stand: {
    specId: 'inst_violin_stand',
    voice: 'violin',
    family: 'Strings',
    layout: 'strings',
    defaultOctave: 4,
    icon: '🎻',
    tagline: 'Expressive bowed strings with gentle vibrato',
  },
  inst_harp_celtic: {
    specId: 'inst_harp_celtic',
    voice: 'harp',
    family: 'Strings',
    layout: 'strings',
    defaultOctave: 4,
    icon: '🪕',
    tagline: 'Shimmering plucked folk harp arpeggios',
  },
  inst_trumpet_stand: {
    specId: 'inst_trumpet_stand',
    voice: 'trumpet',
    family: 'Horns',
    layout: 'brass',
    defaultOctave: 4,
    icon: '🎺',
    tagline: 'Bright concert brass (equip Brass Mute for jazz muted tone)',
  },
  inst_french_horn: {
    specId: 'inst_french_horn',
    voice: 'french_horn',
    family: 'Horns',
    layout: 'brass',
    defaultOctave: 3,
    icon: '📯',
    tagline: 'Mellow orchestral French horn with warm bloom',
  },
  inst_flute_stand: {
    specId: 'inst_flute_stand',
    voice: 'flute',
    family: 'Woodwinds',
    layout: 'woodwind',
    defaultOctave: 5,
    icon: '🪈',
    tagline: 'Airy silver concert flute with soft breath chiff',
  },
  inst_saxophone_stand: {
    specId: 'inst_saxophone_stand',
    voice: 'saxophone',
    family: 'Woodwinds',
    layout: 'woodwind',
    defaultOctave: 3,
    icon: '🎷',
    tagline: 'Smooth reedy alto sax with cozy cafe vibrato',
  },
  inst_drum_kit: {
    specId: 'inst_drum_kit',
    voice: 'drum_kit',
    family: 'Percussion',
    layout: 'drums',
    defaultOctave: 4,
    icon: '🥁',
    tagline: 'Full 5-piece acoustic kit + cymbals & cowbell',
  },
  inst_marimba_wood: {
    specId: 'inst_marimba_wood',
    voice: 'marimba',
    family: 'Percussion',
    layout: 'marimba',
    defaultOctave: 4,
    icon: '🪘',
    tagline: 'Warm rosewood bars with resonant brass tubes',
  },
};

export function isInstrumentSpecId(specId: string): boolean {
  return specId in INSTRUMENT_PROFILES;
}

export function getInstrumentProfile(specId: string): InstrumentProfile | null {
  return INSTRUMENT_PROFILES[specId] ?? null;
}

/** Standard 2-row QWERTY melodic layout (C4..E5 at octave 4). */
export interface MelodicKeyDef {
  code: string;
  keyLabel: string;
  noteName: string;
  semitone: number;
  isBlack: boolean;
}

export const MELODIC_KEYS: readonly MelodicKeyDef[] = [
  { code: 'KeyA', keyLabel: 'A', noteName: 'C', semitone: 0, isBlack: false },
  { code: 'KeyW', keyLabel: 'W', noteName: 'C#', semitone: 1, isBlack: true },
  { code: 'KeyS', keyLabel: 'S', noteName: 'D', semitone: 2, isBlack: false },
  { code: 'KeyE', keyLabel: 'E', noteName: 'D#', semitone: 3, isBlack: true },
  { code: 'KeyD', keyLabel: 'D', noteName: 'E', semitone: 4, isBlack: false },
  { code: 'KeyF', keyLabel: 'F', noteName: 'F', semitone: 5, isBlack: false },
  { code: 'KeyT', keyLabel: 'T', noteName: 'F#', semitone: 6, isBlack: true },
  { code: 'KeyG', keyLabel: 'G', noteName: 'G', semitone: 7, isBlack: false },
  { code: 'KeyY', keyLabel: 'Y', noteName: 'G#', semitone: 8, isBlack: true },
  { code: 'KeyH', keyLabel: 'H', noteName: 'A', semitone: 9, isBlack: false },
  { code: 'KeyU', keyLabel: 'U', noteName: 'A#', semitone: 10, isBlack: true },
  { code: 'KeyJ', keyLabel: 'J', noteName: 'B', semitone: 11, isBlack: false },
  { code: 'KeyK', keyLabel: 'K', noteName: 'C', semitone: 12, isBlack: false },
  { code: 'KeyO', keyLabel: 'O', noteName: 'C#', semitone: 13, isBlack: true },
  { code: 'KeyL', keyLabel: 'L', noteName: 'D', semitone: 14, isBlack: false },
  { code: 'KeyP', keyLabel: 'P', noteName: 'D#', semitone: 15, isBlack: true },
  { code: 'Semicolon', keyLabel: ';', noteName: 'E', semitone: 16, isBlack: false },
];

export type DrumPadId =
  | 'kick'
  | 'snare'
  | 'rimshot'
  | 'tom_high'
  | 'tom_floor'
  | 'hihat_closed'
  | 'hihat_open'
  | 'crash'
  | 'ride'
  | 'cowbell';

export interface DrumPadDef {
  id: DrumPadId;
  code: string;
  keyLabel: string;
  label: string;
  color: string;
}

export const DRUM_PADS: readonly DrumPadDef[] = [
  { id: 'crash', code: 'KeyR', keyLabel: 'R', label: 'Crash', color: '#d8aa45' },
  { id: 'hihat_closed', code: 'KeyJ', keyLabel: 'J', label: 'Hi-Hat', color: '#cbb05a' },
  { id: 'hihat_open', code: 'KeyK', keyLabel: 'K', label: 'Open Hat', color: '#d9be63' },
  { id: 'ride', code: 'KeyU', keyLabel: 'U', label: 'Ride', color: '#cfa13f' },
  { id: 'cowbell', code: 'KeyC', keyLabel: 'C', label: 'Cowbell', color: '#788491' },
  { id: 'snare', code: 'KeyD', keyLabel: 'D', label: 'Snare', color: '#6b948f' },
  { id: 'rimshot', code: 'KeyF', keyLabel: 'F', label: 'Rimshot', color: '#84a89e' },
  { id: 'tom_high', code: 'KeyG', keyLabel: 'G', label: 'Rack Tom', color: '#5b8387' },
  { id: 'tom_floor', code: 'KeyH', keyLabel: 'H', label: 'Floor Tom', color: '#4a6e73' },
  { id: 'kick', code: 'Space', keyLabel: 'Space', label: 'Kick Drum', color: '#76967a' },
];

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export interface PlayNoteOptions {
  sustain?: boolean;
  mutedBrass?: boolean;
  vintageAmp?: boolean;
  velocity?: number;
}

class InstrumentAudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private sampleCache = new Map<string, AudioBuffer>();
  private loadingPromises = new Map<string, Promise<AudioBuffer | null>>();

  private ensureCtx(): AudioContext | null {
    if (soundFX.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private loadSampleUrl(url: string): Promise<AudioBuffer | null> {
    const cached = this.sampleCache.get(url);
    if (cached) return Promise.resolve(cached);
    const inflight = this.loadingPromises.get(url);
    if (inflight) return inflight;
    if (typeof fetch !== 'function') return Promise.resolve(null);

    const ctx = this.ensureCtx();
    if (!ctx) return Promise.resolve(null);

    const p = fetch(url)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((arr) => (arr ? ctx.decodeAudioData(arr) : null))
      .then((decoded) => {
        if (decoded) this.sampleCache.set(url, decoded);
        return decoded;
      })
      .catch(() => null)
      .finally(() => {
        this.loadingPromises.delete(url);
      });

    this.loadingPromises.set(url, p);
    return p;
  }

  /** Preload all CC0 studio acoustic samples for an instrument voice (or drum kit). */
  async preloadInstrument(voice: InstrumentVoiceId): Promise<number> {
    if (voice === 'drum_kit') {
      const urls = Object.values(DRUM_SAMPLE_MANIFEST);
      const results = await Promise.all(urls.map((u) => this.loadSampleUrl(u)));
      return results.filter(Boolean).length;
    }
    const anchors = MELODIC_SAMPLE_MANIFEST[voice] ?? [];
    const results = await Promise.all(anchors.map((a) => this.loadSampleUrl(a.url)));
    return results.filter(Boolean).length;
  }

  /** Find the closest studio sample anchor for a MIDI note so pitch-shifting stays natural. */
  findNearestAnchor(voice: InstrumentVoiceId, midi: number): SampleAnchor | null {
    const anchors = MELODIC_SAMPLE_MANIFEST[voice];
    if (!anchors || anchors.length === 0) return null;
    let best = anchors[0];
    let bestDist = Math.abs(midi - best.midi);
    for (let i = 1; i < anchors.length; i++) {
      const d = Math.abs(midi - anchors[i].midi);
      if (d < bestDist) {
        bestDist = d;
        best = anchors[i];
      }
    }
    return best;
  }

  private playDecodedSample(
    ctx: AudioContext,
    buffer: AudioBuffer,
    playbackRate: number,
    vel: number,
    opts: PlayNoteOptions
  ): void {
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.setValueAtTime(playbackRate, now);

    const gain = ctx.createGain();
    const tailSec = opts.sustain ? Math.min(buffer.duration / playbackRate, 3.2) : Math.min(buffer.duration / playbackRate, 1.85);
    const fadeStart = Math.max(now + 0.08, now + tailSec - 0.22);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.55 * vel, now + 0.008);
    gain.gain.setValueAtTime(0.52 * vel, fadeStart);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + tailSec);

    let chain: AudioNode = src;

    if (opts.mutedBrass) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1450, now);
      bp.Q.value = 2.6;
      chain.connect(bp);
      chain = bp;
    }

    if (opts.vintageAmp) {
      const shaper = ctx.createWaveShaper();
      const curve = new Float32Array(256);
      for (let i = 0; i < 256; i++) {
        const x = (i * 2) / 256 - 1;
        curve[i] = Math.tanh(x * 2.3);
      }
      shaper.curve = curve;
      const warm = ctx.createBiquadFilter();
      warm.type = 'lowpass';
      warm.frequency.setValueAtTime(3400, now);
      chain.connect(shaper);
      shaper.connect(warm);
      chain = warm;
    }

    chain.connect(gain).connect(worldOut(ctx));
    src.start(now);
    src.stop(now + tailSec + 0.04);
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 1.0);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buf;
    return buf;
  }

  /** Play a melodic note for any pitched instrument voice (studio CC0 sample with instant synth fallback). */
  playNote(voice: InstrumentVoiceId, midi: number, opts: PlayNoteOptions = {}): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freq = midiToFreq(midi);
    const vel = Math.max(0.1, Math.min(1, opts.velocity ?? 0.78));
    const sustainMult = opts.sustain ? 1.85 : 1.0;

    if (voice !== 'drum_kit') {
      const anchor = this.findNearestAnchor(voice, midi);
      if (anchor) {
        const cached = this.sampleCache.get(anchor.url);
        if (cached) {
          const rate = Math.pow(2, (midi - anchor.midi) / 12);
          this.playDecodedSample(ctx, cached, rate, vel, opts);
          return;
        }
        // Kick off background decode so subsequent notes use the studio sample
        void this.loadSampleUrl(anchor.url);
      }
    }

    switch (voice) {
      case 'piano_grand':
      case 'piano_upright':
        this.synthPiano(ctx, freq, now, vel, voice === 'piano_upright', sustainMult);
        break;
      case 'guitar_acoustic':
        this.synthGuitar(ctx, freq, now, vel, Boolean(opts.vintageAmp), sustainMult);
        break;
      case 'harp':
        this.synthHarp(ctx, freq, now, vel, sustainMult);
        break;
      case 'violin':
        this.synthViolin(ctx, freq, now, vel, sustainMult);
        break;
      case 'trumpet':
      case 'french_horn':
        this.synthBrass(ctx, freq, now, vel, voice === 'french_horn', Boolean(opts.mutedBrass), sustainMult);
        break;
      case 'flute':
        this.synthFlute(ctx, freq, now, vel, sustainMult);
        break;
      case 'saxophone':
        this.synthSax(ctx, freq, now, vel, sustainMult);
        break;
      case 'marimba':
        this.synthMarimba(ctx, freq, now, vel);
        break;
      case 'drum_kit':
        this.playDrum('snare', vel);
        break;
    }
  }

  private synthPiano(
    ctx: AudioContext,
    freq: number,
    now: number,
    vel: number,
    upright: boolean,
    sustainMult: number
  ) {
    const dur = (upright ? 1.2 : 1.7) * sustainMult;
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(7200, freq * (upright ? 7.5 : 6.0)), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(420, freq * 1.9), now + dur * 0.75);

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const osc3 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc2.type = 'sine';
    osc3.type = 'sawtooth';
    osc1.frequency.setValueAtTime(freq, now);
    osc2.frequency.setValueAtTime(freq * 2, now);
    osc3.frequency.setValueAtTime(freq * 1.0015, now);

    const g2 = ctx.createGain();
    g2.gain.value = upright ? 0.34 : 0.25;
    const g3 = ctx.createGain();
    g3.gain.value = upright ? 0.16 : 0.12;

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.24 * vel, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);

    osc1.connect(filter);
    osc2.connect(g2).connect(filter);
    osc3.connect(g3).connect(filter);
    filter.connect(gain).connect(worldOut(ctx));

    osc1.start(now);
    osc2.start(now);
    osc3.start(now);
    osc1.stop(now + dur + 0.05);
    osc2.stop(now + dur + 0.05);
    osc3.stop(now + dur + 0.05);
  }

  private synthGuitar(
    ctx: AudioContext,
    freq: number,
    now: number,
    vel: number,
    vintageAmp: boolean,
    sustainMult: number
  ) {
    const dur = (vintageAmp ? 1.85 : 1.35) * sustainMult;
    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc2.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    osc2.frequency.setValueAtTime(freq * 2, now);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(5800, freq * (vintageAmp ? 8 : 6)), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(320, freq * 1.6), now + dur * 0.65);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.22 * vel, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);

    const g2 = ctx.createGain();
    g2.gain.value = 0.22;

    osc.connect(filter);
    osc2.connect(g2).connect(filter);

    if (vintageAmp) {
      const shaper = ctx.createWaveShaper();
      const curve = new Float32Array(256);
      for (let i = 0; i < 256; i++) {
        const x = (i * 2) / 256 - 1;
        curve[i] = Math.tanh(x * 2.4);
      }
      shaper.curve = curve;
      filter.connect(shaper).connect(gain).connect(worldOut(ctx));
    } else {
      filter.connect(gain).connect(worldOut(ctx));
    }

    osc.start(now);
    osc2.start(now);
    osc.stop(now + dur + 0.05);
    osc2.stop(now + dur + 0.05);
  }

  private synthHarp(ctx: AudioContext, freq: number, now: number, vel: number, sustainMult: number) {
    const dur = 1.9 * sustainMult;
    const osc = ctx.createOscillator();
    const over = ctx.createOscillator();
    osc.type = 'triangle';
    over.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    over.frequency.setValueAtTime(freq * 2, now);

    const gOver = ctx.createGain();
    gOver.gain.setValueAtTime(0.32, now);
    gOver.gain.exponentialRampToValueAtTime(0.01, now + 0.45);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.22 * vel, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);

    osc.connect(gain);
    over.connect(gOver).connect(gain);
    gain.connect(worldOut(ctx));

    osc.start(now);
    over.start(now);
    osc.stop(now + dur + 0.05);
    over.stop(now + dur + 0.05);
  }

  private synthViolin(ctx: AudioContext, freq: number, now: number, vel: number, sustainMult: number) {
    const dur = 0.85 * sustainMult;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, now);

    // Gentle bow vibrato
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 5.4;
    lfoGain.gain.value = freq * 0.008;
    lfo.connect(lfoGain).connect(osc.frequency);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(Math.min(3400, freq * 2.2), now);
    filter.Q.value = 1.2;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.22 * vel, now + 0.11);
    gain.gain.setValueAtTime(0.19 * vel, now + dur * 0.65);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);

    osc.connect(filter).connect(gain).connect(worldOut(ctx));
    osc.start(now);
    lfo.start(now);
    osc.stop(now + dur + 0.05);
    lfo.stop(now + dur + 0.05);
  }

  private synthBrass(
    ctx: AudioContext,
    freq: number,
    now: number,
    vel: number,
    frenchHorn: boolean,
    mutedBrass: boolean,
    sustainMult: number
  ) {
    const dur = (frenchHorn ? 0.95 : 0.72) * sustainMult;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, now);

    const filter = ctx.createBiquadFilter();
    if (mutedBrass) {
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(Math.min(2600, freq * 2.8), now);
      filter.Q.value = 3.2;
    } else {
      filter.type = 'lowpass';
      const startCut = frenchHorn ? freq * 1.4 : freq * 2.0;
      const peakCut = frenchHorn ? freq * 3.2 : freq * 5.8;
      filter.frequency.setValueAtTime(startCut, now);
      filter.frequency.linearRampToValueAtTime(Math.min(6200, peakCut), now + 0.075);
      filter.frequency.exponentialRampToValueAtTime(Math.max(400, startCut * 1.3), now + dur);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime((mutedBrass ? 0.19 : 0.22) * vel, now + 0.045);
    gain.gain.setValueAtTime((mutedBrass ? 0.16 : 0.19) * vel, now + dur * 0.7);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);

    osc.connect(filter).connect(gain).connect(worldOut(ctx));
    osc.start(now);
    osc.stop(now + dur + 0.05);
  }

  private synthFlute(ctx: AudioContext, freq: number, now: number, vel: number, sustainMult: number) {
    const dur = 0.78 * sustainMult;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 5.0;
    lfoGain.gain.value = freq * 0.006;
    lfo.connect(lfoGain).connect(osc.frequency);

    // Subtle breath chiff transient
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const nFilter = ctx.createBiquadFilter();
    nFilter.type = 'bandpass';
    nFilter.frequency.value = Math.min(4800, freq * 2.0);
    nFilter.Q.value = 2.0;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.035 * vel, now);
    nGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.09);
    noise.connect(nFilter).connect(nGain).connect(worldOut(ctx));

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.21 * vel, now + 0.055);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);

    osc.connect(gain).connect(worldOut(ctx));
    osc.start(now);
    lfo.start(now);
    noise.start(now);
    osc.stop(now + dur + 0.05);
    lfo.stop(now + dur + 0.05);
    noise.stop(now + 0.12);
  }

  private synthSax(ctx: AudioContext, freq: number, now: number, vel: number, sustainMult: number) {
    const dur = 0.82 * sustainMult;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, now);

    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 5.6;
    lfoGain.gain.value = freq * 0.009;
    lfo.connect(lfoGain).connect(osc.frequency);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(3600, freq * 4.5), now);
    filter.Q.value = 2.2;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.18 * vel, now + 0.045);
    gain.gain.setValueAtTime(0.16 * vel, now + dur * 0.68);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);

    osc.connect(filter).connect(gain).connect(worldOut(ctx));
    osc.start(now);
    lfo.start(now);
    osc.stop(now + dur + 0.05);
    lfo.stop(now + dur + 0.05);
  }

  private synthMarimba(ctx: AudioContext, freq: number, now: number, vel: number) {
    const dur = 0.55;
    const osc = ctx.createOscillator();
    const over = ctx.createOscillator();
    osc.type = 'sine';
    over.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    over.frequency.setValueAtTime(freq * 4, now);

    const gOver = ctx.createGain();
    gOver.gain.setValueAtTime(0.24 * vel, now);
    gOver.gain.exponentialRampToValueAtTime(0.001, now + 0.07);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.26 * vel, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);

    osc.connect(gain);
    over.connect(gOver).connect(gain);
    gain.connect(worldOut(ctx));

    osc.start(now);
    over.start(now);
    osc.stop(now + dur + 0.03);
    over.stop(now + 0.1);
  }

  /** Play a drum kit percussion pad sound (studio CC0 sample with instant synth fallback). */
  playDrum(pad: DrumPadId, velocity = 0.85): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const vel = Math.max(0.1, Math.min(1, velocity));

    const sampleUrl = DRUM_SAMPLE_MANIFEST[pad];
    if (sampleUrl) {
      const cached = this.sampleCache.get(sampleUrl);
      if (cached) {
        const humanize = 0.985 + Math.random() * 0.03;
        const src = ctx.createBufferSource();
        src.buffer = cached;
        src.playbackRate.setValueAtTime(humanize, now);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.68 * vel, now);
        src.connect(g).connect(worldOut(ctx));
        src.start(now);
        return;
      }
      void this.loadSampleUrl(sampleUrl);
    }

    if (pad === 'kick') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(145, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.12);
      gain.gain.setValueAtTime(0.42 * vel, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(gain).connect(worldOut(ctx));
      osc.start(now);
      osc.stop(now + 0.3);
      return;
    }

    if (pad === 'snare' || pad === 'rimshot') {
      const noise = ctx.createBufferSource();
      noise.buffer = this.getNoiseBuffer(ctx);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = pad === 'rimshot' ? 2400 : 1200;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime((pad === 'rimshot' ? 0.2 : 0.28) * vel, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + (pad === 'rimshot' ? 0.07 : 0.19));
      noise.connect(hp).connect(nGain).connect(worldOut(ctx));
      noise.start(now);
      noise.stop(now + 0.22);

      const tone = ctx.createOscillator();
      const tGain = ctx.createGain();
      tone.type = 'triangle';
      tone.frequency.setValueAtTime(pad === 'rimshot' ? 420 : 195, now);
      tone.frequency.exponentialRampToValueAtTime(110, now + 0.08);
      tGain.gain.setValueAtTime(0.22 * vel, now);
      tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      tone.connect(tGain).connect(worldOut(ctx));
      tone.start(now);
      tone.stop(now + 0.12);
      return;
    }

    if (pad === 'tom_high' || pad === 'tom_floor') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const startF = pad === 'tom_high' ? 195 : 120;
      const endF = pad === 'tom_high' ? 115 : 68;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(startF, now);
      osc.frequency.exponentialRampToValueAtTime(endF, now + 0.22);
      gain.gain.setValueAtTime(0.32 * vel, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.30);
      osc.connect(gain).connect(worldOut(ctx));
      osc.start(now);
      osc.stop(now + 0.32);
      return;
    }

    if (pad === 'cowbell') {
      for (const f of [560, 845]) {
        const osc = ctx.createOscillator();
        const bp = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = 'square';
        osc.frequency.value = f;
        bp.type = 'bandpass';
        bp.frequency.value = f;
        bp.Q.value = 3.0;
        g.gain.setValueAtTime(0.15 * vel, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
        osc.connect(bp).connect(g).connect(worldOut(ctx));
        osc.start(now);
        osc.stop(now + 0.26);
      }
      return;
    }

    // Hi-hats & Cymbals
    const dur =
      pad === 'hihat_closed' ? 0.07 : pad === 'hihat_open' ? 0.34 : pad === 'ride' ? 0.48 : 0.78;
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = pad === 'crash' ? 4200 : 6200;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime((pad === 'crash' ? 0.24 : 0.17) * vel, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);
    noise.connect(hp).connect(gain).connect(worldOut(ctx));
    noise.start(now);
    noise.stop(now + dur + 0.03);
  }
}

export const instrumentAudio = new InstrumentAudioEngine();
