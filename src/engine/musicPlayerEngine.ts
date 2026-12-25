/**
 * Spatial Web Audio Music Player Engine for Hearth & Beam.
 * Supports:
 *  1) Original zero-copyright Nintendo-inspired cozy procedural songs (Web Audio synth)
 *  2) Real backend `.mp3`/`.wav`/`.ogg` files from `/music/` or IndexedDB uploads
 *  3) Real-time Spatial Audio output modes:
 *     - 'headphones'   : Intimate warm stereo headphones directly at the player's ears
 *     - 'car_inside'   : Cozy car-cabin stereo soundstage with warm mid-bass presence
 *     - 'car_exterior' : True 3D HRTF PannerNode anchored to the parked car in world space!
 */

import { PLAYER_SONGS, songUrl } from './composer';

export type SpatialAudioMode = 'headphones' | 'car_inside' | 'car_exterior';

export interface ProceduralSongPattern {
  id: string;
  bpm: number;
  /** Melody MIDI notes (0 = rest) */
  melody: number[];
  /** Warm bassline MIDI notes (0 = rest) */
  bass: number[];
  /** Gentle chord tones per bar */
  chords: number[][];
  wave: OscillatorType;
}

/** 6 Original Zero-Copyright Nintendo-Style Cozy Procedural Songs */
export const PROCEDURAL_SONGS: Record<string, ProceduralSongPattern> = {
  'synth-maple-morning': {
    id: 'synth-maple-morning',
    bpm: 108,
    wave: 'triangle',
    melody: [72, 0, 76, 79, 81, 0, 79, 76, 74, 0, 76, 79, 76, 0, 72, 0],
    bass: [48, 0, 55, 0, 53, 0, 55, 0, 50, 0, 55, 0, 48, 0, 52, 0],
    chords: [
      [60, 64, 67],
      [65, 69, 72],
      [62, 65, 69],
      [60, 64, 67],
    ],
  },
  'synth-hearth-groove': {
    id: 'synth-hearth-groove',
    bpm: 118,
    wave: 'sine',
    melody: [69, 72, 76, 0, 79, 76, 74, 0, 72, 74, 76, 79, 81, 0, 76, 0],
    bass: [45, 0, 52, 0, 48, 0, 55, 0, 50, 0, 57, 0, 52, 0, 55, 0],
    chords: [
      [57, 60, 64],
      [60, 64, 67],
      [62, 65, 69],
      [64, 67, 71],
    ],
  },
  'synth-cove-shanty': {
    id: 'synth-cove-shanty',
    bpm: 124,
    wave: 'triangle',
    melody: [74, 77, 81, 79, 77, 74, 72, 0, 74, 77, 81, 84, 81, 0, 79, 0],
    bass: [50, 0, 57, 0, 48, 0, 55, 0, 50, 0, 57, 0, 53, 0, 55, 0],
    chords: [
      [62, 65, 69],
      [60, 64, 67],
      [62, 65, 69],
      [65, 69, 72],
    ],
  },
  'synth-meadow-waltz': {
    id: 'synth-meadow-waltz',
    bpm: 96,
    wave: 'sine',
    melody: [76, 0, 79, 83, 0, 81, 79, 0, 76, 74, 0, 72, 74, 0, 76, 0],
    bass: [55, 0, 0, 50, 0, 0, 48, 0, 0, 50, 0, 0, 52, 0, 0, 55],
    chords: [
      [67, 71, 74],
      [62, 66, 69],
      [60, 64, 67],
      [64, 67, 71],
    ],
  },
  'synth-frostpine-stars': {
    id: 'synth-frostpine-stars',
    bpm: 90,
    wave: 'sine',
    melody: [81, 0, 84, 0, 83, 79, 76, 0, 79, 0, 81, 0, 76, 0, 72, 0],
    bass: [45, 0, 0, 52, 48, 0, 0, 55, 41, 0, 0, 48, 43, 0, 0, 50],
    chords: [
      [69, 72, 76],
      [67, 71, 74],
      [65, 69, 72],
      [64, 67, 71],
    ],
  },
  'synth-night-drive': {
    id: 'synth-night-drive',
    bpm: 102,
    wave: 'triangle',
    melody: [67, 0, 71, 74, 0, 76, 74, 71, 69, 0, 72, 76, 0, 74, 71, 0],
    bass: [43, 0, 50, 0, 47, 0, 52, 0, 45, 0, 52, 0, 48, 0, 50, 0],
    chords: [
      [55, 59, 62, 66],
      [59, 62, 66, 69],
      [57, 60, 64, 67],
      [60, 64, 67, 71],
    ],
  },
};

class SpatialMusicPlayerEngine {
  private ctx: AudioContext | null = null;
  private busInput: GainNode | null = null;
  private eqLow: BiquadFilterNode | null = null;
  private eqHigh: BiquadFilterNode | null = null;
  private panner: PannerNode | null = null;
  private masterGain: GainNode | null = null;

  private audioEl: HTMLAudioElement | null = null;
  private mediaSource: MediaElementAudioSourceNode | null = null;
  private activeObjectUrl: string | null = null;

  private look: AnalyserNode | null = null;

  private volume = 0.55;
  private spatialMode: SpatialAudioMode = 'headphones';
  private eraEqLowDb = 2.5;
  private eraEqHighHz = 18000;
  private playing = false;
  private onTrackEndedCb: (() => void) | null = null;

  private ensureGraph(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx();
      const busInput = ctx.createGain();
      const eqLow = ctx.createBiquadFilter();
      eqLow.type = 'lowshelf';
      eqLow.frequency.value = 115;

      const eqHigh = ctx.createBiquadFilter();
      eqHigh.type = 'lowpass';
      eqHigh.frequency.value = 18000;

      const panner = ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 6;
      panner.maxDistance = 120;
      panner.rolloffFactor = 1.4;

      const masterGain = ctx.createGain();
      masterGain.gain.value = this.volume;

      busInput.connect(eqLow).connect(eqHigh).connect(panner).connect(masterGain).connect(ctx.destination);

      this.ctx = ctx;
      this.busInput = busInput;
      this.eqLow = eqLow;
      this.eqHigh = eqHigh;
      this.panner = panner;
      this.masterGain = masterGain;
      this.applySpatialProfile();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private applySpatialProfile() {
    if (!this.ctx || !this.eqLow || !this.eqHigh || !this.panner) return;
    const t = this.ctx.currentTime;
    if (this.spatialMode === 'headphones') {
      this.eqLow.gain.setTargetAtTime(this.eraEqLowDb, t, 0.08);
      this.eqHigh.frequency.setTargetAtTime(this.eraEqHighHz, t, 0.08);
      this.panner.positionX?.setTargetAtTime(0, t, 0.05);
      this.panner.positionY?.setTargetAtTime(0, t, 0.05);
      this.panner.positionZ?.setTargetAtTime(0, t, 0.05);
    } else if (this.spatialMode === 'car_inside') {
      // Warm car cabin bass resonance + slightly softer highs
      this.eqLow.gain.setTargetAtTime(this.eraEqLowDb + 2.2, t, 0.08);
      this.eqHigh.frequency.setTargetAtTime(Math.min(this.eraEqHighHz, 11500), t, 0.08);
      this.panner.positionX?.setTargetAtTime(0, t, 0.05);
      this.panner.positionY?.setTargetAtTime(0, t, 0.05);
      this.panner.positionZ?.setTargetAtTime(-1.2, t, 0.05);
    } else {
      // Exterior car stereo: muffled cabin low-pass + true 3D distance positioning
      this.eqLow.gain.setTargetAtTime(3.0, t, 0.1);
      this.eqHigh.frequency.setTargetAtTime(1850, t, 0.1);
    }
  }

  /** Applies authentic era EQ character (Vinyl warm analog, Cassette tape, CD digital, MP3, Phone Hi-Fi) */
  setEraAudioProfile(eqLowDb: number, eqHighHz: number) {
    this.eraEqLowDb = eqLowDb;
    this.eraEqHighHz = eqHighHz;
    this.applySpatialProfile();
  }

  setOnTrackEnded(cb: (() => void) | null) {
    this.onTrackEndedCb = cb;
  }

  setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05);
    }
  }

  /**
   * Updates live spatial audio mode and 3D listener/source coordinates.
   * Safe to call from useFrame (zero allocations).
   */
  updateSpatialAudio(
    mode: SpatialAudioMode,
    listenerPos?: { x: number; y: number; z: number },
    listenerForward?: { x: number; y: number; z: number },
    sourcePos?: { x: number; y: number; z: number }
  ) {
    if (mode !== this.spatialMode) {
      this.spatialMode = mode;
      this.applySpatialProfile();
    }
    if (!this.ctx || !this.panner) return;
    const t = this.ctx.currentTime;
    const listener = this.ctx.listener;

    if (mode === 'car_exterior' && listenerPos && sourcePos) {
      if (listener.positionX) {
        listener.positionX.setValueAtTime(listenerPos.x, t);
        listener.positionY.setValueAtTime(listenerPos.y, t);
        listener.positionZ.setValueAtTime(listenerPos.z, t);
      }
      if (listenerForward && listener.forwardX) {
        listener.forwardX.setValueAtTime(listenerForward.x, t);
        listener.forwardY.setValueAtTime(listenerForward.y, t);
        listener.forwardZ.setValueAtTime(listenerForward.z, t);
        listener.upX.setValueAtTime(0, t);
        listener.upY.setValueAtTime(1, t);
        listener.upZ.setValueAtTime(0, t);
      }
      if (this.panner.positionX) {
        this.panner.positionX.setValueAtTime(sourcePos.x, t);
        this.panner.positionY.setValueAtTime(sourcePos.y, t);
        this.panner.positionZ.setValueAtTime(sourcePos.z, t);
      }
    } else if (listener.positionX) {
      listener.positionX.setValueAtTime(0, t);
      listener.positionY.setValueAtTime(0, t);
      listener.positionZ.setValueAtTime(0, t);
    }
  }

  private stopHtmlAudio() {
    if (this.audioEl) {
      this.audioEl.pause();
      this.audioEl.currentTime = 0;
    }
    if (this.activeObjectUrl) {
      URL.revokeObjectURL(this.activeObjectUrl);
      this.activeObjectUrl = null;
    }
  }

  stop() {
    this.playing = false;
    this.stopHtmlAudio();
  }

  isPlaying(): boolean {
    return this.playing;
  }

  /** Plays a real .mp3/.wav/.ogg URL or Blob through the spatial Web Audio bus */
  async playAudioUrl(url: string, isBlobObjectUrl = false, from = 0): Promise<boolean> {
    const ctx = this.ensureGraph();
    if (!ctx || !this.busInput) return false;
    this.stopHtmlAudio();

    if (isBlobObjectUrl) this.activeObjectUrl = url;

    if (!this.audioEl) {
      const el = new Audio();
      el.crossOrigin = 'anonymous';
      el.onended = () => {
        this.playing = false;
        this.onTrackEndedCb?.();
      };
      this.audioEl = el;
      this.mediaSource = ctx.createMediaElementSource(el);
      this.mediaSource.connect(this.busInput);
    }

    this.audioEl.src = url;
    if (from > 0) this.audioEl.currentTime = from;
    try {
      await this.audioEl.play();
      this.playing = true;
      return true;
    } catch {
      this.playing = false;
      return false;
    }
  }

  /** Plays one of the six built-in songs, properly arranged by engine/composer, from `from` seconds in. */
  playProcedural(synthId: string, from = 0): boolean {
    if (!PROCEDURAL_SONGS[synthId]) return false;
    const ctx = this.ensureGraph();
    if (!ctx || !this.busInput) return false;
    void this.playAudioUrl(songUrl(PLAYER_SONGS[synthId]), false, from);
    this.playing = true;
    return true;
  }

  /** How far into the song it is (s). */
  position(): number {
    return this.audioEl?.currentTime ?? 0;
  }

  /** For checks: how loud it is right now (0 to 1). */
  meter(): number {
    if (!this.ctx || !this.masterGain) return 0;
    if (!this.look) { this.look = this.ctx.createAnalyser(); this.look.fftSize = 2048; this.masterGain.connect(this.look); }
    const d = new Float32Array(2048);
    this.look.getFloatTimeDomainData(d);
    return Math.sqrt(d.reduce((n, v) => n + v * v, 0) / d.length);
  }
}

export const musicPlayerEngine = new SpatialMusicPlayerEngine();
