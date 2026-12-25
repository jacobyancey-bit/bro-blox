import { worldOut } from './soundBus';
import { WeatherType } from '../data/weather';
import { soundFX } from './soundEffects';

/**
 * Procedural Web Audio Weather Engine:
 * Generates gentle rain patter, gusting wind, and deep rolling thunder in code—
 * zero external audio files, respects mute, and muffles cleanly when indoors!
 */
class WeatherAudioEngine {
  private ctx: AudioContext | null = null;
  private rainGain: GainNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private initialized = false;

  private init(): boolean {
    if (this.initialized) return true;
    if (typeof window === 'undefined') return false;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      // Create a 3-second seamless noise buffer
      const len = ctx.sampleRate * 3;
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        data[i] = (b0 + b1 + b2 + white * 0.18) * 0.45;
      }

      // Rain loop (bandpass hiss)
      const rainSrc = ctx.createBufferSource();
      rainSrc.buffer = buffer;
      rainSrc.loop = true;
      const rainFilter = ctx.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.value = 1800;
      rainFilter.Q.value = 0.6;
      const rainGain = ctx.createGain();
      rainGain.gain.value = 0;
      rainSrc.connect(rainFilter).connect(rainGain).connect(worldOut(ctx));
      rainSrc.start();

      // Wind loop (lowpass whoosh)
      const windSrc = ctx.createBufferSource();
      windSrc.buffer = buffer;
      windSrc.loop = true;
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'lowpass';
      windFilter.frequency.value = 320;
      windFilter.Q.value = 1.8;
      const windGain = ctx.createGain();
      windGain.gain.value = 0;
      windSrc.connect(windFilter).connect(windGain).connect(worldOut(ctx));
      windSrc.start();

      this.rainFilter = rainFilter;
      this.rainGain = rainGain;
      this.windFilter = windFilter;
      this.windGain = windGain;
      this.initialized = true;
      return true;
    } catch {
      return false;
    }
  }

  update(weather: WeatherType, windGust: number, indoors: boolean, muted: boolean) {
    const isAudible = !muted && !soundFX.muted && (weather === 'rain' || weather === 'storm' || windGust > 0.35);
    if (!this.initialized) {
      if (!isAudible) return;
      if (!this.init()) return;
    }
    if (!this.ctx || !this.rainGain || !this.windGain || !this.rainFilter || !this.windFilter) return;

    if (this.ctx.state === 'suspended' && isAudible) {
      this.ctx.resume().catch(() => {});
    }

    const now = this.ctx.currentTime;
    const muteScale = muted || soundFX.muted ? 0 : 1;
    const indoorScale = indoors ? 0.32 : 1.0;

    const targetRain =
      (weather === 'storm' ? 0.14 : weather === 'rain' ? 0.085 : 0) * muteScale * indoorScale;
    const targetWind =
      (weather === 'storm' ? 0.11 : weather === 'rain' ? 0.05 : weather === 'cloudy' ? 0.025 : 0) *
      (0.55 + windGust * 0.7) *
      muteScale *
      indoorScale;

    this.rainGain.gain.setTargetAtTime(targetRain, now, 0.35);
    this.rainFilter.frequency.setTargetAtTime(indoors ? 720 : 1850, now, 0.3);

    this.windGain.gain.setTargetAtTime(targetWind, now, 0.4);
    this.windFilter.frequency.setTargetAtTime(
      (indoors ? 180 : 280) + windGust * (indoors ? 120 : 320),
      now,
      0.35
    );
  }

  playThunder(indoors: boolean, muted: boolean) {
    if (muted || soundFX.muted) return;
    if (!this.initialized && !this.init()) return;
    if (!this.ctx) return;

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const duration = 2.6;
    const len = Math.floor(ctx.sampleRate * duration);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);

    let last = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      const env = Math.pow(1 - t, 1.8) * (0.65 + 0.35 * Math.sin(t * 28));
      data[i] = last * 3.8 * env;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(indoors ? 120 : 190, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(indoors ? 0.22 : 0.42, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter).connect(gain).connect(worldOut(ctx));
    src.start(now);
  }
}

export const weatherAudio = new WeatherAudioEngine();
