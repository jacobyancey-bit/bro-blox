import { worldOut } from './soundBus';
import type { TerrainCategory } from '../data/biomeRulesets';
import { soundFX } from './soundEffects';
import { kenneySamples, type KenneyBankId } from './kenneySamplePlayer';

/** Maps each terrain surface (or indoor hardwood) to its studio-recorded Kenney footstep & landing bank */
export function resolveKenneyTerrainBanks(
  terrain: TerrainCategory,
  isIndoorsWood = false
): { stepBank: KenneyBankId; landBank: KenneyBankId; pitchShift: number; lowpassHz?: number } {
  if (isIndoorsWood) {
    return { stepBank: 'stepWood', landBank: 'landWood', pitchShift: 1.0 };
  }
  switch (terrain) {
    case 'paved_road':
      return { stepBank: 'stepConcrete', landBank: 'landRoad', pitchShift: 1.0 };
    case 'steep_rock':
      return { stepBank: 'stepConcrete', landBank: 'landStone', pitchShift: 1.12 };
    case 'meadow_grass':
      return { stepBank: 'stepGrass', landBank: 'landSoft', pitchShift: 1.0 };
    case 'dirt_trail':
      return { stepBank: 'stepDirt', landBank: 'landSoft', pitchShift: 0.98 };
    case 'coastal_sand':
      return { stepBank: 'stepSand', landBank: 'landSoft', pitchShift: 0.94 };
    case 'muddy_ground':
      return { stepBank: 'stepGrass', landBank: 'landSoft', pitchShift: 0.78, lowpassHz: 1100 };
    case 'snow_ice':
      return { stepBank: 'stepSnow', landBank: 'landSoft', pitchShift: 1.02 };
    case 'shallow_water':
      return { stepBank: 'stepSnow', landBank: 'landSoft', pitchShift: 1.18, lowpassHz: 2400 };
  }
}

export type StepCadence = 'crouch' | 'walk' | 'run';

export interface FoleyAcousticProfile {
  surfaceKey: TerrainCategory | 'indoor_wood';
  noiseFilterType: BiquadFilterType;
  noiseFreqHz: number;
  noiseQ: number;
  noiseDurationSec: number;
  thumpStartHz: number;
  thumpEndHz: number;
  gainMult: number;
  hasSquelch: boolean;
  hasSplash: boolean;
  hasCrispCrunch: boolean;
}

/**
 * Pure acoustic parameter mapper for all 8 terrain categories + indoor hardwood floors.
 * Used by both live Web Audio synthesis and unit tests.
 */
export function computeFoleyProfile(
  terrain: TerrainCategory,
  isIndoorsWood = false
): FoleyAcousticProfile {
  if (isIndoorsWood) {
    return {
      surfaceKey: 'indoor_wood',
      noiseFilterType: 'bandpass',
      noiseFreqHz: 920,
      noiseQ: 2.2,
      noiseDurationSec: 0.045,
      thumpStartHz: 185,
      thumpEndHz: 78,
      gainMult: 0.9,
      hasSquelch: false,
      hasSplash: false,
      hasCrispCrunch: false,
    };
  }

  switch (terrain) {
    case 'paved_road':
      return {
        surfaceKey: 'paved_road',
        noiseFilterType: 'bandpass',
        noiseFreqHz: 1850,
        noiseQ: 2.6,
        noiseDurationSec: 0.04,
        thumpStartHz: 210,
        thumpEndHz: 85,
        gainMult: 0.95,
        hasSquelch: false,
        hasSplash: false,
        hasCrispCrunch: false,
      };
    case 'steep_rock':
      return {
        surfaceKey: 'steep_rock',
        noiseFilterType: 'bandpass',
        noiseFreqHz: 2350,
        noiseQ: 3.1,
        noiseDurationSec: 0.048,
        thumpStartHz: 240,
        thumpEndHz: 95,
        gainMult: 1.05,
        hasSquelch: false,
        hasSplash: false,
        hasCrispCrunch: true,
      };
    case 'meadow_grass':
      return {
        surfaceKey: 'meadow_grass',
        noiseFilterType: 'bandpass',
        noiseFreqHz: 1350,
        noiseQ: 0.9,
        noiseDurationSec: 0.075,
        thumpStartHz: 115,
        thumpEndHz: 52,
        gainMult: 0.72,
        hasSquelch: false,
        hasSplash: false,
        hasCrispCrunch: false,
      };
    case 'dirt_trail':
      return {
        surfaceKey: 'dirt_trail',
        noiseFilterType: 'bandpass',
        noiseFreqHz: 1480,
        noiseQ: 1.35,
        noiseDurationSec: 0.068,
        thumpStartHz: 145,
        thumpEndHz: 60,
        gainMult: 0.88,
        hasSquelch: false,
        hasSplash: false,
        hasCrispCrunch: true,
      };
    case 'coastal_sand':
      return {
        surfaceKey: 'coastal_sand',
        noiseFilterType: 'highpass',
        noiseFreqHz: 1700,
        noiseQ: 0.8,
        noiseDurationSec: 0.11,
        thumpStartHz: 95,
        thumpEndHz: 46,
        gainMult: 0.82,
        hasSquelch: false,
        hasSplash: false,
        hasCrispCrunch: false,
      };
    case 'muddy_ground':
      return {
        surfaceKey: 'muddy_ground',
        noiseFilterType: 'bandpass',
        noiseFreqHz: 680,
        noiseQ: 3.2,
        noiseDurationSec: 0.12,
        thumpStartHz: 130,
        thumpEndHz: 48,
        gainMult: 1.0,
        hasSquelch: true,
        hasSplash: false,
        hasCrispCrunch: false,
      };
    case 'snow_ice':
      return {
        surfaceKey: 'snow_ice',
        noiseFilterType: 'highpass',
        noiseFreqHz: 2700,
        noiseQ: 1.4,
        noiseDurationSec: 0.095,
        thumpStartHz: 160,
        thumpEndHz: 65,
        gainMult: 0.92,
        hasSquelch: false,
        hasSplash: false,
        hasCrispCrunch: true,
      };
    case 'shallow_water':
      return {
        surfaceKey: 'shallow_water',
        noiseFilterType: 'bandpass',
        noiseFreqHz: 1550,
        noiseQ: 1.1,
        noiseDurationSec: 0.14,
        thumpStartHz: 140,
        thumpEndHz: 62,
        gainMult: 1.05,
        hasSquelch: false,
        hasSplash: true,
        hasCrispCrunch: false,
      };
  }
}

/** Scales landing impact speed (ft/s) into a clean 0.25..1.0 intensity factor */
export function computeLandingIntensity(impactSpeed: number): number {
  return Math.max(0.25, Math.min(1.0, impactSpeed / 22));
}

class TerrainFoleyEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private footSide = 1;
  /** Step log for tests and the bot (kept even when muted): count, feet in order (last 16), last voice. */
  readonly stepLog = { count: 0, feet: [] as ('l' | 'r' | '?')[], pitch: 1 };

  private ensureCtx(): AudioContext | null {
    if (soundFX.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.ctx && !this.noiseBuffer) {
      // Reusable 0.25s white-noise buffer (zero per-step buffer allocation!)
      const len = Math.floor(this.ctx.sampleRate * 0.25);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buf;
    }
    return this.ctx;
  }

  private triggerSurfaceImpulse(
    ctx: AudioContext,
    profile: FoleyAcousticProfile,
    intensity: number,
    pitchJitter: number
  ) {
    const now = ctx.currentTime;
    const masterVol = profile.gainMult * intensity;

    // 1) Textured surface noise burst (rustle / grit / snow crunch / stone tap)
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = profile.noiseFilterType;
      filter.frequency.setValueAtTime(profile.noiseFreqHz * pitchJitter, now);
      filter.Q.setValueAtTime(profile.noiseQ, now);

      // Mud squelch sweeps filter upward for an authentic wet suction sound
      if (profile.hasSquelch) {
        filter.frequency.exponentialRampToValueAtTime(
          profile.noiseFreqHz * 2.1 * pitchJitter,
          now + profile.noiseDurationSec
        );
      }

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.11 * masterVol, now + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0008, now + profile.noiseDurationSec);

      src.connect(filter).connect(g).connect(worldOut(ctx));
      src.start(now, Math.random() * 0.08, profile.noiseDurationSec + 0.02);
    }

    // 2) Subtle heel friction noise (no pitched drum oscillator!)
    if (this.noiseBuffer) {
      const heel = ctx.createBufferSource();
      heel.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime(900 * pitchJitter, now);
      hp.Q.setValueAtTime(0.8, now);
      const hg = ctx.createGain();
      hg.gain.setValueAtTime(0.0001, now);
      hg.gain.linearRampToValueAtTime(0.045 * masterVol, now + 0.008);
      hg.gain.exponentialRampToValueAtTime(0.0008, now + 0.06);
      heel.connect(hp).connect(hg).connect(worldOut(ctx));
      heel.start(now, Math.random() * 0.08, 0.07);
    }

    // 3) Extra crisp crunch micro-grain for snow, gravel & rock
    if (profile.hasCrispCrunch && this.noiseBuffer) {
      const crunch = ctx.createBufferSource();
      crunch.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(3200 * pitchJitter, now + 0.015);
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.0001, now + 0.015);
      cg.gain.linearRampToValueAtTime(0.055 * masterVol, now + 0.024);
      cg.gain.exponentialRampToValueAtTime(0.0008, now + 0.075);
      crunch.connect(hp).connect(cg).connect(worldOut(ctx));
      crunch.start(now + 0.015, Math.random() * 0.1, 0.07);
    }

    // 4) Bubbly water-droplet blips for creek & tidal shallows
    if (profile.hasSplash) {
      for (let i = 0; i < 2; i++) {
        const drop = ctx.createOscillator();
        const dg = ctx.createGain();
        const t0 = now + 0.02 + i * 0.038;
        const base = (540 + i * 240) * pitchJitter;
        drop.type = 'sine';
        drop.frequency.setValueAtTime(base, t0);
        drop.frequency.exponentialRampToValueAtTime(base * 1.65, t0 + 0.055);
        dg.gain.setValueAtTime(0.0001, t0);
        dg.gain.linearRampToValueAtTime(0.055 * masterVol, t0 + 0.008);
        dg.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.065);
        drop.connect(dg).connect(worldOut(ctx));
        drop.start(t0);
        drop.stop(t0 + 0.07);
      }
    }
  }

  /**
   * `voice` (avatarLocomotionFx.footstepVoice) shapes the step for the walker's shoe and body; `foot` pins the
   * left/right pitch offset to the foot that actually struck (otherwise the sides alternate).
   */
  playFootstep(
    terrain: TerrainCategory,
    cadence: StepCadence,
    isIndoorsWood = false,
    voice?: { pitch: number; volume: number; brightness: number },
    foot?: 'l' | 'r'
  ) {
    this.stepLog.count++;
    this.stepLog.feet.push(foot ?? '?');
    if (this.stepLog.feet.length > 16) this.stepLog.feet.shift();
    this.stepLog.pitch = voice?.pitch ?? 1;
    if (soundFX.muted) return;
    const banks = resolveKenneyTerrainBanks(terrain, isIndoorsWood);
    const intensity = (cadence === 'crouch' ? 0.34 : cadence === 'run' ? 0.88 : 0.6) * (voice?.volume ?? 1);
    this.footSide = foot ? (foot === 'l' ? 1 : -1) : -this.footSide;
    const sideShift = (this.footSide > 0 ? 1.03 : 0.97) * (voice?.pitch ?? 1);

    // 1) Real studio surface footstep with 165Hz highpass so it never sounds boomy/drum-like
    const playedSample = kenneySamples.playBank(banks.stepBank, {
      volume: intensity * 0.34,
      pitchMin: banks.pitchShift * sideShift * 0.94,
      pitchMax: banks.pitchShift * sideShift * 1.06,
      highpassHz: 165,
      lowpassHz: banks.lowpassHz && banks.lowpassHz * (voice?.brightness ?? 1),
    });

    // 2) Real Sonniss clothing rustle micro-layer (the secret to living-character movement!)
    kenneySamples.playBank('clothMove', {
      volume: intensity * 0.24,
      pitchMin: 0.92,
      pitchMax: 1.12,
      highpassHz: 240,
    });

    // 3) Real Sonniss foliage brush on grass & crisp snow crunch on snow
    if (!isIndoorsWood && terrain === 'meadow_grass') {
      kenneySamples.playBank('grassBrush', {
        volume: intensity * 0.34,
        pitchMin: 0.9,
        pitchMax: 1.15,
      });
    } else if (!isIndoorsWood && terrain === 'snow_ice') {
      kenneySamples.playBank('snowCrunch', {
        volume: intensity * 0.38,
        pitchMin: 0.92,
        pitchMax: 1.12,
      });
    }

    // Layer wet mud squelch / water droplet splash on top, or use soft friction fallback if still decoding
    if (playedSample && terrain !== 'muddy_ground' && terrain !== 'shallow_water') return;

    const ctx = this.ensureCtx();
    if (!ctx) return;
    const profile = computeFoleyProfile(terrain, isIndoorsWood);
    const pitchJitter = sideShift * (0.96 + Math.random() * 0.08);
    this.triggerSurfaceImpulse(ctx, profile, playedSample ? intensity * 0.45 : intensity * 0.65, pitchJitter);
  }

  playJump(terrain: TerrainCategory, isIndoorsWood = false, hasBoost = false) {
    if (soundFX.muted) return;
    const banks = resolveKenneyTerrainBanks(terrain, isIndoorsWood);
    const playedSample = kenneySamples.playBank(banks.stepBank, {
      volume: 0.55,
      pitchMin: banks.pitchShift * 1.06,
      pitchMax: banks.pitchShift * 1.16,
      lowpassHz: banks.lowpassHz,
    });

    const ctx = this.ensureCtx();
    if (!ctx) return;
    const profile = computeFoleyProfile(terrain, isIndoorsWood);
    const now = ctx.currentTime;

    if (!playedSample) {
      this.triggerSurfaceImpulse(ctx, profile, 0.72, 1.08);
    }

    // Playful Nintendo-style light upward hop whoosh
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(hasBoost ? 310 : 250, now);
    osc.frequency.exponentialRampToValueAtTime(hasBoost ? 640 : 470, now + 0.11);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.075, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.13);
    osc.connect(g).connect(worldOut(ctx));
    osc.start(now);
    osc.stop(now + 0.14);
  }

  playLanding(terrain: TerrainCategory, impactSpeed: number, isIndoorsWood = false) {
    if (soundFX.muted) return;
    const banks = resolveKenneyTerrainBanks(terrain, isIndoorsWood);
    const intensity = computeLandingIntensity(impactSpeed);
    const playedSample = kenneySamples.playBank(banks.landBank, {
      volume: Math.min(0.85, intensity * 0.8),
      pitchMin: Math.max(0.7, banks.pitchShift * (1.06 - intensity * 0.2)),
      pitchMax: banks.pitchShift * (1.14 - intensity * 0.16),
      lowpassHz: banks.lowpassHz,
    });
    if (playedSample && terrain !== 'muddy_ground' && terrain !== 'shallow_water') return;

    const ctx = this.ensureCtx();
    if (!ctx) return;
    const profile = computeFoleyProfile(terrain, isIndoorsWood);
    // Double-foot settle: heavier primary hit + tiny 30ms secondary scuff
    this.triggerSurfaceImpulse(ctx, profile, playedSample ? intensity * 0.65 : intensity * 1.15, 0.88);
    window.setTimeout(() => {
      if (this.ctx) {
        this.triggerSurfaceImpulse(this.ctx, profile, intensity * 0.45, 1.04);
      }
    }, 32);
  }

  playGliderOpen() {
    if (soundFX.muted) return;
    if (kenneySamples.playBank('gliderOpen', { volume: 0.6, pitchMin: 0.72, pitchMax: 0.84 })) return;
    const ctx = this.ensureCtx();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(420, now);
    bp.frequency.exponentialRampToValueAtTime(1450, now + 0.16);
    bp.Q.value = 1.1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.12, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.2);
    src.connect(bp).connect(g).connect(worldOut(ctx));
    src.start(now, 0, 0.22);
  }
}

export const terrainFoley = new TerrainFoleyEngine();
