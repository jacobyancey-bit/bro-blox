/**
 * Synthesized multi-station Web Audio Car Radio for Hearth & Beam vehicles.
 * Plays gentle, distinct procedural loops per station with a short FM tuning click on channel change.
 */

export interface RadioStationSpec {
  id: string;
  freq: string;
  name: string;
  genre: string;
  bpm: number;
  notes: readonly number[];
  wave: OscillatorType;
  bassNotes: readonly number[];
}

export const VEHICLE_RADIO_STATIONS: readonly RadioStationSpec[] = [
  {
    id: 'off',
    freq: 'OFF',
    name: 'Radio Off',
    genre: 'Silent',
    bpm: 0,
    notes: [],
    wave: 'sine',
    bassNotes: [],
  },
  {
    id: 'lofi',
    freq: '88.5 FM',
    name: 'Cozy Lo-Fi',
    genre: 'Chill Beats',
    bpm: 84,
    notes: [261.63, 329.63, 392.0, 493.88, 293.66, 349.23, 440.0, 523.25],
    wave: 'sine',
    bassNotes: [130.81, 130.81, 146.83, 146.83],
  },
  {
    id: 'country',
    freq: '94.3 FM',
    name: 'Country Road',
    genre: 'Acoustic Twang',
    bpm: 108,
    notes: [196.0, 246.94, 293.66, 392.0, 220.0, 277.18, 329.63, 293.66],
    wave: 'triangle',
    bassNotes: [98.0, 146.83, 110.0, 146.83],
  },
  {
    id: 'synth',
    freq: '101.1 FM',
    name: 'Sunset Synth',
    genre: 'Night Drive',
    bpm: 118,
    notes: [220.0, 261.63, 329.63, 392.0, 174.61, 220.0, 261.63, 329.63],
    wave: 'sawtooth',
    bassNotes: [110.0, 110.0, 87.31, 98.0],
  },
  {
    id: 'rock',
    freq: '106.7 FM',
    name: 'Classic Cruise',
    genre: 'Highway Rock',
    bpm: 124,
    notes: [164.81, 196.0, 220.0, 246.94, 293.66, 246.94, 220.0, 196.0],
    wave: 'square',
    bassNotes: [82.41, 82.41, 110.0, 98.0],
  },
];

export function getRadioStation(index: number): RadioStationSpec {
  const len = VEHICLE_RADIO_STATIONS.length;
  const i = ((index % len) + len) % len;
  return VEHICLE_RADIO_STATIONS[i];
}

class VehicleRadioEngine {
  private ctx: AudioContext | null = null;
  private timer: number | null = null;
  private step = 0;
  private stationIndex = 0;
  private active = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTuneClick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.06), ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1800;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.06, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      src.connect(bp);
      bp.connect(g);
      g.connect(ctx.destination);
      src.start(now);
    } catch {
      // ignore audio errors in headless environments
    }
  }

  private tickNote(): void {
    if (!this.active) return;
    const station = getRadioStation(this.stationIndex);
    if (station.id === 'off' || station.notes.length === 0) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const beatSec = 60 / station.bpm;
      const noteFreq = station.notes[this.step % station.notes.length];
      const bassFreq = station.bassNotes[Math.floor(this.step / 2) % station.bassNotes.length];

      // Lead melody voice (softly filtered so it feels like a warm cab speaker)
      const osc = ctx.createOscillator();
      osc.type = station.wave;
      osc.frequency.setValueAtTime(noteFreq, now);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(station.wave === 'sawtooth' || station.wave === 'square' ? 1100 : 1800, now);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.036, now + 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, now + beatSec * 0.85);
      osc.connect(lp);
      lp.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + beatSec * 0.9);

      // Warm bass pulse on every other beat
      if (this.step % 2 === 0 && bassFreq) {
        const bOsc = ctx.createOscillator();
        bOsc.type = 'triangle';
        bOsc.frequency.setValueAtTime(bassFreq, now);
        const bG = ctx.createGain();
        bG.gain.setValueAtTime(0.001, now);
        bG.gain.linearRampToValueAtTime(0.042, now + 0.02);
        bG.gain.exponentialRampToValueAtTime(0.001, now + beatSec * 1.4);
        bOsc.connect(bG);
        bG.connect(ctx.destination);
        bOsc.start(now);
        bOsc.stop(now + beatSec * 1.45);
      }

      this.step += 1;
    } catch {
      // ignore
    }
  }

  setStation(index: number, withClick = true): void {
    const len = VEHICLE_RADIO_STATIONS.length;
    this.stationIndex = ((index % len) + len) % len;
    if (withClick) this.playTuneClick();
    this.stopTimer();
    const st = getRadioStation(this.stationIndex);
    if (!this.active || st.id === 'off' || st.bpm <= 0) return;
    this.step = 0;
    const ms = Math.round((60 / st.bpm) * 1000 * 0.5);
    this.tickNote();
    if (typeof window !== 'undefined') {
      this.timer = window.setInterval(() => this.tickNote(), ms);
    }
  }

  start(stationIndex: number): void {
    this.active = true;
    this.setStation(stationIndex, false);
  }

  stop(): void {
    this.active = false;
    this.stopTimer();
  }

  private stopTimer(): void {
    if (this.timer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }
}

export const vehicleRadioEngine = new VehicleRadioEngine();
