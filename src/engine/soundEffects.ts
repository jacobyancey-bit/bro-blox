import { worldOut } from './soundBus';
import { kenneySamples } from './kenneySamplePlayer';

/**
 * Original Nintendo-inspired cozy Web Audio SFX engine backed by studio-recorded
 * Kenney CC0 game audio samples (with automatic procedural synth fallback).
 */
class CozySoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureCtx(): AudioContext | null {
    if (this.muted) return null;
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

  /** Helper: warm marimba/kalimba note with soft harmonic overtone */
  private playMarimbaNote(
    ctx: AudioContext,
    freq: number,
    startTime: number,
    duration = 0.24,
    volume = 0.13
  ) {
    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const gain = ctx.createGain();
    const overGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startTime);

    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(freq * 2, startTime);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(4800, freq * 5), startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

    overGain.gain.setValueAtTime(0.0001, startTime);
    overGain.gain.linearRampToValueAtTime(volume * 0.28, startTime + 0.006);
    overGain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration * 0.55);

    osc.connect(filter);
    overtone.connect(overGain).connect(filter);
    filter.connect(gain).connect(worldOut(ctx));

    osc.start(startTime);
    overtone.start(startTime);
    osc.stop(startTime + duration + 0.02);
    overtone.stop(startTime + duration + 0.02);
  }

  playHammer() {
    if (this.muted) return;
    if (kenneySamples.playBank('hammer', { volume: 0.62, pitchMin: 0.92, pitchMax: 1.08 })) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Tactile wooden thump + crisp nail ping
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(62, now + 0.085);
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain).connect(worldOut(ctx));
    osc.start(now);
    osc.stop(now + 0.12);

    this.playMarimbaNote(ctx, 740, now + 0.01, 0.07, 0.06);
  }

  playDrywallScrew() {
    if (this.muted) return;
    if (kenneySamples.playBank('screw', { volume: 0.5, pitchMin: 0.95, pitchMax: 1.12 })) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(290, now);
    osc.frequency.linearRampToValueAtTime(560, now + 0.09);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1600, now);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(filter).connect(gain).connect(worldOut(ctx));
    osc.start(now);
    osc.stop(now + 0.12);
    this.playMarimbaNote(ctx, 880, now + 0.07, 0.07, 0.05);
  }

  playBrush() {
    if (this.muted) return;
    if (kenneySamples.playBank('brush', { volume: 0.48, pitchMin: 0.92, pitchMax: 1.08 })) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const bufferSize = Math.floor(ctx.sampleRate * 0.07);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const env = Math.sin((i / bufferSize) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1250;
    filter.Q.value = 1.2;

    const gain = ctx.createGain();
    gain.gain.value = 0.09;

    noise.connect(filter).connect(gain).connect(worldOut(ctx));
    noise.start();
  }

  playStudBeep() {
    if (this.muted) return;
    if (kenneySamples.playBank('studBeep', { volume: 0.42, pitchMin: 1.05, pitchMax: 1.15 })) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playMarimbaNote(ctx, 1318.5, now, 0.1, 0.1);
  }

  /** Rubbery, playful Nintendo-style bubble pop */
  playPop() {
    if (this.muted) return;
    if (kenneySamples.playBank('pop', { volume: 0.5, pitchMin: 0.95, pitchMax: 1.08 })) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(380, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.065);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain).connect(worldOut(ctx));
    osc.start(now);
    osc.stop(now + 0.1);
  }

  playUiClick() {
    if (this.muted) return;
    if (kenneySamples.playBank('uiClick', { volume: 0.45, pitchMin: 0.96, pitchMax: 1.06 })) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    this.playMarimbaNote(ctx, 659.25, ctx.currentTime, 0.07, 0.09);
  }

  playMenuOpen() {
    if (this.muted) return;
    if (kenneySamples.playBank('menuOpen', { volume: 0.48, pitchMin: 0.98, pitchMax: 1.05 })) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playMarimbaNote(ctx, 523.25, now, 0.12, 0.09);
    this.playMarimbaNote(ctx, 783.99, now + 0.055, 0.16, 0.1);
  }

  playMenuClose() {
    if (this.muted) return;
    if (kenneySamples.playBank('menuClose', { volume: 0.46, pitchMin: 0.96, pitchMax: 1.04 })) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playMarimbaNote(ctx, 659.25, now, 0.1, 0.08);
    this.playMarimbaNote(ctx, 440, now + 0.05, 0.14, 0.08);
  }

  playHorn() {
    if (this.muted) return;
    if (kenneySamples.playBank('carHorn', { volume: 0.55, pitchMin: 0.94, pitchMax: 1.04 })) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    [392, 493.88].forEach((freq) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.connect(gain).connect(worldOut(ctx));
      osc.start(now);
      osc.stop(now + 0.25);
    });
  }

  /** Cozy major-9th sparkling reward chime */
  playRewardChime() {
    if (this.muted) return;
    kenneySamples.playBank('coins', { volume: 0.35, pitchMin: 0.98, pitchMax: 1.06 });
    if (kenneySamples.playBank('rewardJingle', { volume: 0.45, pitchMin: 1.0, pitchMax: 1.0 })) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 987.77, 1174.66].forEach((freq, i) => {
      this.playMarimbaNote(ctx, freq, now + i * 0.065, 0.28, 0.11);
    });
  }

  /** Tactile USB plug-in ascending chime for plugging MP3 player into PC */
  playUsbPlugIn() {
    if (this.muted) return;
    if (kenneySamples.playBank('usbIn', { volume: 0.52, pitchMin: 0.98, pitchMax: 1.04 })) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    [440, 587.33, 880].forEach((freq, i) => {
      this.playMarimbaNote(ctx, freq, now + i * 0.06, 0.16, 0.1);
    });
  }

  /** Descending safe-eject chime */
  playUsbEject() {
    if (this.muted) return;
    if (kenneySamples.playBank('usbOut', { volume: 0.5, pitchMin: 0.96, pitchMax: 1.02 })) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    [880, 587.33, 440].forEach((freq, i) => {
      this.playMarimbaNote(ctx, freq, now + i * 0.06, 0.16, 0.09);
    });
  }

  /** Gentle retro data-sync blip during MP3 transfer */
  playTransferTick() {
    if (this.muted) return;
    if (kenneySamples.playBank('transferTick', { volume: 0.34, pitchMin: 0.95, pitchMax: 1.15 })) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const pitch = 740 + Math.random() * 240;
    this.playMarimbaNote(ctx, pitch, now, 0.055, 0.055);
  }

  /** Joyful 5-note completion fanfare when song finishes transferring to MP3 player */
  playTransferComplete() {
    if (this.muted) return;
    if (kenneySamples.playBank('transferComplete', { volume: 0.55, pitchMin: 0.98, pitchMax: 1.03 })) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    [587.33, 739.99, 880, 1174.66, 1479.98].forEach((freq, i) => {
      this.playMarimbaNote(ctx, freq, now + i * 0.06, 0.3, 0.11);
    });
  }

  /** Cushioned click + cozy harmonic shimmer when putting on headphones */
  playHeadphonesOn() {
    if (this.muted) return;
    if (kenneySamples.playBank('headphonesOn', { volume: 0.48, pitchMin: 0.98, pitchMax: 1.04 })) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playMarimbaNote(ctx, 330, now, 0.08, 0.09);
    this.playMarimbaNote(ctx, 659.25, now + 0.045, 0.18, 0.09);
  }

  playHeadphonesOff() {
    if (this.muted) return;
    if (kenneySamples.playBank('headphonesOff', { volume: 0.45, pitchMin: 0.96, pitchMax: 1.02 })) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playMarimbaNote(ctx, 523.25, now, 0.08, 0.08);
    this.playMarimbaNote(ctx, 330, now + 0.045, 0.12, 0.07);
  }

  /** Triumphant 6-note discovery jingle when unlocking a new song by working */
  playSongUnlock() {
    if (this.muted) return;
    if (kenneySamples.playBank('songUnlockJingle', { volume: 0.5, pitchMin: 1.0, pitchMax: 1.0 })) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5, 987.77, 1318.51];
    notes.forEach((freq, i) => {
      this.playMarimbaNote(ctx, freq, now + i * 0.075, 0.34, 0.12);
    });
  }
  playDoorOpen() {
    if (this.muted) return;
    kenneySamples.playBank('doorOpen', { volume: 0.52, pitchMin: 0.95, pitchMax: 1.05 });
  }

  playDoorClose() {
    if (this.muted) return;
    kenneySamples.playBank('doorClose', { volume: 0.52, pitchMin: 0.95, pitchMax: 1.05 });
  }
}

export const soundFX = new CozySoundEngine();
