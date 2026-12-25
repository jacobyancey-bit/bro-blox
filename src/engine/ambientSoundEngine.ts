/**
 * Immersive Procedural WebAudio Ambient & Foley Sound Engine.
 * - Zero external MP3 downloads; synthesizes cozy daytime birdsong, soft breeze,
 *   night crickets, surface-aware footsteps, and the Grand Charter victory fanfare.
 * - Respects global mute state and softly attenuates outdoor ambience when indoors.
 */
import { worldOut } from './soundBus';
const SONNISS_AMBIENCE_URLS = {
  forestDay: '/audio/sonniss/amb_forest_day.ogg',
  forestNight: '/audio/sonniss/amb_forest_night.ogg',
  creek: '/audio/sonniss/amb_creek.ogg',
  shoreWaves: '/audio/sonniss/amb_shore_waves.ogg',
  rain: '/audio/sonniss/amb_rain.ogg',
  thunderRain: '/audio/sonniss/amb_thunder_rain.ogg',
} as const;

type SonnissAmbienceKey = keyof typeof SONNISS_AMBIENCE_URLS;

class AmbientSoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private breezeSrc: AudioBufferSourceNode | null = null;
  private breezeGain: GainNode | null = null;
  private masterGain: GainNode | null = null;
  private ambLoops = new Map<SonnissAmbienceKey, { src: AudioBufferSourceNode; gain: GainNode }>();
  private ambLoading = new Set<SonnissAmbienceKey>();
  private chirpTimer = 0;
  private cricketTimer = 0;
  private running = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.0;
      this.masterGain.connect(worldOut(this.ctx));

      // Create reusable 2-second pink-ish wind noise buffer
      const sr = this.ctx.sampleRate;
      const len = sr * 2;
      const buf = this.ctx.createBuffer(1, len, sr);
      const data = buf.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        data[i] = (b0 + b1 + b2) * 0.45;
      }
      this.noiseBuf = buf;
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private startBreezeIfNeeded(ctx: AudioContext) {
    if (this.running || !this.noiseBuf || !this.masterGain) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 420;
    filter.Q.value = 0.9;

    const gain = ctx.createGain();
    gain.gain.value = 0.0;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start();

    this.breezeSrc = src;
    this.breezeGain = gain;
    this.running = true;

    // Lazily load studio Sonniss environmental ambience loops
    this.ensureAmbienceLoop(ctx, 'forestDay');
    this.ensureAmbienceLoop(ctx, 'forestNight');
    this.ensureAmbienceLoop(ctx, 'creek');
    this.ensureAmbienceLoop(ctx, 'shoreWaves');
    this.ensureAmbienceLoop(ctx, 'rain');
    this.ensureAmbienceLoop(ctx, 'thunderRain');
  }

  private ensureAmbienceLoop(ctx: AudioContext, key: SonnissAmbienceKey) {
    if (this.ambLoops.has(key) || this.ambLoading.has(key) || typeof fetch === 'undefined') return;
    if (!this.masterGain) return;
    this.ambLoading.add(key);
    fetch(SONNISS_AMBIENCE_URLS[key])
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .then((buf) => (buf ? ctx.decodeAudioData(buf) : null))
      .then((decoded) => {
        if (!decoded || !this.masterGain) return;
        const src = ctx.createBufferSource();
        src.buffer = decoded;
        src.loop = true;
        const gain = ctx.createGain();
        gain.gain.value = 0;
        src.connect(gain).connect(this.masterGain);
        src.start();
        this.ambLoops.set(key, { src, gain });
      })
      .catch(() => {
        // Procedural breeze/birdsong fallback stays active
      })
      .finally(() => {
        this.ambLoading.delete(key);
      });
  }

  /** Called periodically from the 3D scene loop to drive living time-of-day & biome ambience */
  public update(opts: {
    dt: number;
    timeOfDay: 'day' | 'sunset' | 'night';
    isRaining: boolean;
    isStorming?: boolean;
    biomeId?: string;
    indoors: boolean;
    muted: boolean;
  }) {
    if (opts.muted) {
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
      }
      return;
    }
    // Wait until user interacts with page so browser allows WebAudio without console warnings
    if (!this.ctx) return;
    if (this.ctx.state !== 'running') return;

    this.startBreezeIfNeeded(this.ctx);
    const now = this.ctx.currentTime;
    const indoorAtten = opts.indoors ? 0.32 : 1.0;

    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(0.45 * indoorAtten, now, 0.25);
    }

    // Crossfade real Sonniss studio environmental loops based on time, weather & biome
    const isCoastal = opts.biomeId === 'cove' || opts.biomeId === 'lighthouse';
    const setLoopVol = (key: SonnissAmbienceKey, vol: number) => {
      const loop = this.ambLoops.get(key);
      if (loop) loop.gain.gain.setTargetAtTime(vol, now, 0.6);
    };
    setLoopVol('forestDay', !opts.isRaining && opts.timeOfDay !== 'night' ? 0.42 : 0);
    setLoopVol('forestNight', !opts.isRaining && opts.timeOfDay === 'night' ? 0.38 : 0);
    setLoopVol('creek', !opts.isRaining && !isCoastal ? 0.16 : 0);
    setLoopVol('shoreWaves', isCoastal ? 0.36 : 0);
    setLoopVol('rain', opts.isRaining && !opts.isStorming ? 0.45 : 0);
    setLoopVol('thunderRain', opts.isRaining && opts.isStorming ? 0.52 : 0);

    if (this.breezeGain) {
      // Soft daytime/sunset breeze (yields to rain audio during storms)
      const targetBreeze = opts.isRaining ? 0.02 : opts.timeOfDay === 'sunset' ? 0.11 : 0.07;
      this.breezeGain.gain.setTargetAtTime(targetBreeze, now, 0.4);
    }

    if (opts.isRaining) return;

    // Daytime / Morning birdsong chirps
    if (opts.timeOfDay === 'day') {
      this.chirpTimer -= opts.dt;
      if (this.chirpTimer <= 0) {
        this.chirpTimer = 3.2 + Math.random() * 4.8;
        this.playBirdChirp(indoorAtten);
      }
    }
    // Night crickets
    else if (opts.timeOfDay === 'night') {
      this.cricketTimer -= opts.dt;
      if (this.cricketTimer <= 0) {
        this.cricketTimer = 2.4 + Math.random() * 3.5;
        this.playCricketChirp(indoorAtten);
      }
    }
  }

  /** Unlocks the WebAudio context on first user click/keydown */
  public unlock() {
    this.ensureContext();
  }

  private playBirdChirp(atten: number) {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    const base = 2100 + Math.random() * 900;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.38, now + 0.08);
    osc.frequency.exponentialRampToValueAtTime(base * 1.12, now + 0.16);

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.045 * atten, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  private playCricketChirp(atten: number) {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.065;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(4150, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.022 * atten, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.048);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.055);
    }
  }

  /** Surface-aware cozy footstep Foley */
  public playFootstep(surface: 'grass' | 'wood' | 'concrete', running: boolean, muted: boolean) {
    if (muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuf || !this.masterGain) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = surface === 'wood' ? 320 : surface === 'concrete' ? 950 : 580;
    filter.Q.value = surface === 'wood' ? 2.4 : 1.1;

    const g = ctx.createGain();
    const vol = (running ? 0.14 : 0.08) * (surface === 'grass' ? 0.85 : 1.0);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);

    src.connect(filter);
    filter.connect(g);
    g.connect(worldOut(ctx));
    src.start(now, Math.random() * 1.4, 0.09);
  }

  /** Triumphant warm brass & chime chord for claiming the Maple Creek Grand Charter! */
  public playGrandFanfare(muted: boolean) {
    if (muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 - E5 - G5 - C6
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.11;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.14, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.95);
      osc.connect(g);
      g.connect(worldOut(ctx));
      osc.start(t);
      osc.stop(t + 1.0);
    });
  }

  public dispose() {
    try {
      this.breezeSrc?.stop();
    } catch {
      // ignore
    }
    this.running = false;
  }
}

export const ambientSoundEngine = new AmbientSoundEngine();
