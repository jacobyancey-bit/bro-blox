import { worldOut } from './soundBus';
import { vehicleSpec } from './vehicleRatings';
import { townCarOf } from './vehicleRules';
export type VehicleEngineProfile = 'v8' | 'inline4' | 'ev_dual';
export type VehicleTireProfile = 'offroad' | 'street';
export type VehicleTerrainKind = 'asphalt' | 'dirt' | 'grass' | 'snow';

export interface VehicleAudioInput {
  engineProfile: VehicleEngineProfile;
  tireProfile: VehicleTireProfile;
  terrain: VehicleTerrainKind;
  /** Forward/reverse speed in ft/s (can be negative for reverse). */
  speedFtS: number;
  /** Throttle magnitude 0..1. */
  throttle: number;
  /** True when spinning tires (Space+W burnout or hard launch/drift). */
  isPeelingOut: boolean;
}

export interface VehicleAudioParams {
  engineProfile: VehicleEngineProfile;
  tireProfile: VehicleTireProfile;
  terrain: VehicleTerrainKind;
  engineHz: number;
  engineGain: number;
  harmonicHz: number;
  harmonicGain: number;
  tireRollHz: number;
  tireRollGain: number;
  peelOutHz: number;
  peelOutGain: number;
}

export function resolveVehicleEngineProfile(
  chassisSpecId: string,
  engineSlotId?: string | null
): VehicleEngineProfile {
  if (engineSlotId === 'mod_engine_ev_dual') return 'ev_dual';
  if (engineSlotId === 'mod_engine_inline4') return 'inline4';
  if (engineSlotId === 'mod_truck_engine_v8') return 'v8';
  if (chassisSpecId === 'base_chassis_van') return 'ev_dual';
  if (chassisSpecId === 'base_chassis_car_sedan') return 'inline4';
  // An approved car sounds like the engine it has.
  const town = townCarOf(chassisSpecId);
  if (town) { const e = vehicleSpec(town)?.engine ?? ''; return /electric/i.test(e) ? 'ev_dual' : /V8|V10|V12/i.test(e) ? 'v8' : 'inline4'; }
  return 'v8';
}

export function resolveTireProfile(wheelSlotId?: string | null): VehicleTireProfile {
  if (wheelSlotId === 'mod_wheel_offroad' || wheelSlotId === 'mod_wheel_steelie_work') {
    return 'offroad';
  }
  return 'street';
}

export function resolveVehicleTerrain(
  world: {
    tileAt?: (x: number, z: number) => { groundId?: number } | null;
    registry?: { byNumber?: (n: number) => { id?: string } | undefined };
  } | null | undefined,
  wx: number,
  wz: number
): VehicleTerrainKind {
  if (!world?.tileAt) return 'grass';
  const tile = world.tileAt(wx, wz);
  const gNum = tile?.groundId ?? 0;
  if (!gNum) return 'grass';
  const gid = (world.registry?.byNumber?.(gNum)?.id ?? '').toLowerCase();
  if (gid.includes('concrete') || gid.includes('paving') || gid.includes('road') || gid.includes('asphalt') || gid.includes('floor') || gid.includes('slab')) {
    return 'asphalt';
  }
  if (gid.includes('dirt') || gid.includes('gravel') || gid.includes('sand') || gid.includes('mud')) {
    return 'dirt';
  }
  if (gid.includes('snow') || gid.includes('ice')) {
    return 'snow';
  }
  return 'grass';
}

/** Pure DSP parameter mapping — Nintendo / Mario Kart style playful engine + gear shifts + terrain tires. */
export function computeVehicleAudioParams(input: VehicleAudioInput): VehicleAudioParams {
  const absSpeed = Math.abs(input.speedFtS);
  const speedNorm = Math.min(1, absSpeed / 36);
  // 3 playful automatic Mario Kart gear bands (0..0.35, 0.35..0.70, 0.70..1.0) with a crisp shift dip
  const gearSaw =
    speedNorm < 0.35
      ? speedNorm / 0.35
      : speedNorm < 0.7
        ? 0.25 + ((speedNorm - 0.35) / 0.35) * 0.75
        : 0.42 + ((speedNorm - 0.7) / 0.3) * 0.58;
  const revNorm = Math.min(
    1,
    input.isPeelingOut
      ? 0.92
      : Math.max(gearSaw * 0.85, input.throttle * (0.28 + speedNorm * 0.65))
  );

  let engineHz = 62;
  let engineGain = 0.03;
  let harmonicHz = 124;
  let harmonicGain = 0.012;

  if (input.engineProfile === 'v8') {
    // Heavy Cruiser / Bowser Kart: chunky, warm playful putt-putt purr
    engineHz = 54 + revNorm * 78;
    engineGain = 0.032 + revNorm * 0.036;
    harmonicHz = engineHz * 2.0;
    harmonicGain = 0.012 + revNorm * 0.018;
  } else if (input.engineProfile === 'inline4') {
    // Standard Mario Kart: peppy, musical mid-pitch kart engine
    engineHz = 82 + revNorm * 118;
    engineGain = 0.028 + revNorm * 0.032;
    harmonicHz = engineHz * 2.0;
    harmonicGain = 0.010 + revNorm * 0.016;
  } else {
    // Anti-Grav / Future EV Kart: sparkly Nintendo harmonic glide
    engineHz = 132 + revNorm * 188;
    engineGain = 0.014 + revNorm * 0.024;
    harmonicHz = engineHz * 1.5;
    harmonicGain = 0.008 + revNorm * 0.014;
  }

  // Soft terrain-dependent rolling tire sound (silent when parked/creeping)
  const isOffroad = input.tireProfile === 'offroad';
  let baseRollHz = 260;
  let baseRollGain = 0.01;
  if (input.terrain === 'asphalt') {
    baseRollHz = isOffroad ? 210 : 300;
    baseRollGain = isOffroad ? 0.012 : 0.007;
  } else if (input.terrain === 'dirt') {
    baseRollHz = isOffroad ? 420 : 520;
    baseRollGain = isOffroad ? 0.018 : 0.014;
  } else if (input.terrain === 'snow') {
    baseRollHz = 560;
    baseRollGain = 0.014;
  } else {
    // grass
    baseRollHz = 340;
    baseRollGain = 0.011;
  }
  const tireRollGain = absSpeed > 2.5 ? baseRollGain * Math.min(1, (absSpeed - 2.5) / 22) : 0;

  // Peel-out (burnout / wheelspin) sound only when actively peeling out (Space + W/S)
  let peelOutHz = 1150;
  let peelOutGain = 0;
  if (input.isPeelingOut) {
    if (input.terrain === 'asphalt') {
      peelOutHz = isOffroad ? 880 : 1280;
      peelOutGain = isOffroad ? 0.038 : 0.048;
    } else if (input.terrain === 'dirt') {
      peelOutHz = isOffroad ? 520 : 640;
      peelOutGain = 0.042;
    } else if (input.terrain === 'snow') {
      peelOutHz = 760;
      peelOutGain = 0.036;
    } else {
      peelOutHz = 420;
      peelOutGain = 0.032;
    }
  }

  return {
    engineProfile: input.engineProfile,
    tireProfile: input.tireProfile,
    terrain: input.terrain,
    engineHz,
    engineGain,
    harmonicHz,
    harmonicGain,
    tireRollHz: baseRollHz + speedNorm * 220,
    tireRollGain,
    peelOutHz,
    peelOutGain,
  };
}

class ProceduralVehicleAudioEngine {
  private ctx: AudioContext | null = null;
  private running = false;
  private profile: VehicleEngineProfile = 'v8';
  private engineOsc: OscillatorNode | null = null;
  private harmOsc: OscillatorNode | null = null;
  private pulseLfo: OscillatorNode | null = null;
  private pulseDepth: GainNode | null = null;
  private exhaustFilter: BiquadFilterNode | null = null;
  private exhaustGain: GainNode | null = null;
  private subGain: GainNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;
  private tireGain: GainNode | null = null;
  private peelOsc: OscillatorNode | null = null;
  private peelFilter: BiquadFilterNode | null = null;
  private peelGain: GainNode | null = null;
  private noiseSource: AudioBufferSourceNode | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    if (!this.ctx) {
      try {
        this.ctx = new Ctor();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  playSeatbeltSound(buckling: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Crisp metallic buckle "click-clack" (buckle) or single spring-release "tink" (unbuckle)
    const clicks = buckling ? [0, 0.055] : [0];
    clicks.forEach((delay, idx) => {
      const t0 = now + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(buckling ? (idx === 0 ? 1150 : 1680) : 920, t0);
      osc.frequency.exponentialRampToValueAtTime(buckling ? 420 : 1450, t0 + 0.035);
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.085, t0 + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.045);
      osc.connect(gain);
      gain.connect(worldOut(ctx));
      osc.start(t0);
      osc.stop(t0 + 0.05);
    });
  }

  playDoorSound(open: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = open ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(open ? 220 : 125, now);
    osc.frequency.exponentialRampToValueAtTime(open ? 340 : 58, now + 0.09);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(open ? 0.11 : 0.16, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);
    osc.connect(gain);
    gain.connect(worldOut(ctx));
    osc.start(now);
    osc.stop(now + 0.14);
  }

  playIgnitionCrank(profile: VehicleEngineProfile): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (profile === 'ev_dual') {
      // Cozy Nintendo EV startup chime (C5 -> G5)
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.setValueAtTime(783.99, now + 0.11);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.07, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
      osc.connect(gain);
      gain.connect(worldOut(ctx));
      osc.start(now);
      osc.stop(now + 0.35);
      return;
    }
    // Starter crank pulses (3 quick chugs -> catch!)
    for (let i = 0; i < 3; i++) {
      const t0 = now + i * 0.085;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(profile === 'v8' ? 68 + i * 10 : 95 + i * 14, t0);
      osc.frequency.exponentialRampToValueAtTime(profile === 'v8' ? 42 : 62, t0 + 0.065);
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.08, t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.075);
      osc.connect(gain);
      gain.connect(worldOut(ctx));
      osc.start(t0);
      osc.stop(t0 + 0.08);
    }
  }

  start(engineProfile: VehicleEngineProfile): void {
    if (this.running) this.stop();
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.profile = engineProfile;
    this.playIgnitionCrank(engineProfile);

    const now = ctx.currentTime;
    // Deep brown noise buffer for organic combustion exhaust puffs & tire rolling
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.05 * white) / 1.05;
      data[i] = last * 2.6;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;

    // 1. Tire rolling filter (quiet, only audible when moving)
    const tireFilter = ctx.createBiquadFilter();
    tireFilter.type = 'bandpass';
    tireFilter.frequency.setValueAtTime(300, now);
    tireFilter.Q.setValueAtTime(1.2, now);
    const tireGain = ctx.createGain();
    tireGain.gain.setValueAtTime(0.0001, now);
    noise.connect(tireFilter);
    tireFilter.connect(tireGain);
    tireGain.connect(worldOut(ctx));

    // 2. Peel-out screech/gravel spray (silent unless Space + W/S burnout)
    const peelOsc = ctx.createOscillator();
    peelOsc.type = 'sawtooth';
    peelOsc.frequency.setValueAtTime(1100, now);
    const peelFilter = ctx.createBiquadFilter();
    peelFilter.type = 'bandpass';
    peelFilter.frequency.setValueAtTime(1100, now);
    peelFilter.Q.setValueAtTime(5.5, now);
    const peelGain = ctx.createGain();
    peelGain.gain.setValueAtTime(0.0001, now);
    peelOsc.connect(peelFilter);
    noise.connect(peelFilter);
    peelFilter.connect(peelGain);
    peelGain.connect(worldOut(ctx));

    // 3. Nintendo / Mario Kart engine voice: warm musical triangle + soft octave pulse
    // shaped by a bouncy "putt-putt" LFO and warm low-pass formant (zero static/buzz)
    const exhaustFilter = ctx.createBiquadFilter();
    exhaustFilter.type = 'lowpass';
    exhaustFilter.frequency.setValueAtTime(engineProfile === 'v8' ? 240 : engineProfile === 'inline4' ? 380 : 620, now);
    exhaustFilter.Q.setValueAtTime(2.2, now);

    const engOsc = ctx.createOscillator();
    engOsc.type = engineProfile === 'ev_dual' ? 'sine' : 'triangle';
    engOsc.frequency.setValueAtTime(engineProfile === 'v8' ? 54 : engineProfile === 'inline4' ? 82 : 132, now);

    const harmOsc = ctx.createOscillator();
    harmOsc.type = engineProfile === 'ev_dual' ? 'triangle' : 'sawtooth';
    harmOsc.frequency.setValueAtTime(engineProfile === 'v8' ? 108 : engineProfile === 'inline4' ? 164 : 198, now);

    const exhaustGain = ctx.createGain();
    exhaustGain.gain.setValueAtTime(0.001, now);
    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.001, now);

    // Playful kart "putt-putt" pitch/volume vibrato (11–26 Hz)
    const pulseLfo = ctx.createOscillator();
    pulseLfo.type = 'sine';
    pulseLfo.frequency.setValueAtTime(engineProfile === 'v8' ? 11.5 : 15.0, now);
    const pulseDepth = ctx.createGain();
    pulseDepth.gain.setValueAtTime(engineProfile === 'ev_dual' ? 0 : 0.014, now);
    pulseLfo.connect(pulseDepth);
    pulseDepth.connect(exhaustGain.gain);

    engOsc.connect(exhaustFilter);
    harmOsc.connect(subGain);
    subGain.connect(exhaustFilter);
    exhaustFilter.connect(exhaustGain);
    exhaustGain.connect(worldOut(ctx));

    noise.start(now);
    peelOsc.start(now);
    engOsc.start(now);
    harmOsc.start(now);
    pulseLfo.start(now);

    this.noiseSource = noise;
    this.tireFilter = tireFilter;
    this.tireGain = tireGain;
    this.peelOsc = peelOsc;
    this.peelFilter = peelFilter;
    this.peelGain = peelGain;
    this.exhaustFilter = exhaustFilter;
    this.exhaustGain = exhaustGain;
    this.engineOsc = engOsc;
    this.subGain = subGain;
    this.pulseLfo = pulseLfo;
    this.pulseDepth = pulseDepth;
    this.harmOsc = harmOsc;
    this.running = true;
  }

  update(params: VehicleAudioParams): void {
    if (!this.running || !this.ctx) return;
    const now = this.ctx.currentTime;
    const engTc = 0.09;
    const tireTc = 0.06;

    const rev01 = Math.max(0, Math.min(1, (params.engineHz - 54) / 140));
    const cutoff =
      this.profile === 'v8'
        ? 210 + rev01 * 280
        : this.profile === 'inline4'
          ? 320 + rev01 * 420
          : 520 + rev01 * 560;
    const puttHz = this.profile === 'v8' ? 11 + rev01 * 14 : 14 + rev01 * 18;

    this.engineOsc?.frequency.setTargetAtTime(params.engineHz, now, engTc);
    this.harmOsc?.frequency.setTargetAtTime(params.harmonicHz, now, engTc);
    this.exhaustFilter?.frequency.setTargetAtTime(cutoff, now, engTc);
    this.exhaustGain?.gain.setTargetAtTime(params.engineGain, now, engTc);
    this.subGain?.gain.setTargetAtTime(params.harmonicGain / Math.max(0.01, params.engineGain) * 0.45, now, engTc);
    this.pulseLfo?.frequency.setTargetAtTime(puttHz, now, engTc);
    this.pulseDepth?.gain.setTargetAtTime(
      this.profile === 'ev_dual' ? 0 : params.engineGain * (0.42 - rev01 * 0.16),
      now,
      engTc
    );

    this.tireFilter?.frequency.setTargetAtTime(params.tireRollHz, now, tireTc);
    this.tireGain?.gain.setTargetAtTime(Math.max(0.0001, params.tireRollGain), now, tireTc);
    this.peelOsc?.frequency.setTargetAtTime(params.peelOutHz, now, tireTc);
    this.peelFilter?.frequency.setTargetAtTime(params.peelOutHz, now, tireTc);
    this.peelFilter?.Q.setTargetAtTime(params.terrain === 'asphalt' ? 7.5 : 1.6, now, tireTc);
    this.peelGain?.gain.setTargetAtTime(Math.max(0.0001, params.peelOutGain), now, tireTc);
  }

  stop(): void {
    if (!this.running) return;
    this.running = false;
    try {
      this.engineOsc?.stop();
      this.harmOsc?.stop();
      this.pulseLfo?.stop();
      this.peelOsc?.stop();
      this.noiseSource?.stop();
    } catch {
      // already stopped
    }
    this.engineOsc = null;
    this.harmOsc = null;
    this.pulseLfo = null;
    this.pulseDepth = null;
    this.exhaustFilter = null;
    this.exhaustGain = null;
    this.subGain = null;
    this.tireFilter = null;
    this.tireGain = null;
    this.peelOsc = null;
    this.peelFilter = null;
    this.peelGain = null;
    this.noiseSource = null;
  }
}

export const vehicleAudioEngine = new ProceduralVehicleAudioEngine();
