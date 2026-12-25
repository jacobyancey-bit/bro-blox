/**
 * Studio-recorded CC0 Kenney Game Audio sample loader & multi-variation Web Audio player.
 * - Decodes `.ogg` samples into cached AudioBuffers on demand (and preloads core SFX silently).
 * - Randomizes clip variation + subtle playbackRate pitch jitter so footsteps, hammer hits,
 *   and UI clicks feel organic and Nintendo-crisp with zero repetition fatigue.
 * - Returns `false` if Web Audio or the buffer isn't ready yet so callers fall back seamlessly
 *   to procedural Web Audio synthesis (zero silence, zero errors in tests/headless).
 */

import { worldOut } from './soundBus';
export interface SamplePlayOptions {
  volume?: number;
  pitchMin?: number;
  pitchMax?: number;
  /** Optional lowpass filter cutoff (Hz) for muffled/warm effects */
  lowpassHz?: number;
  /** Optional highpass filter cutoff (Hz) to remove boomy sub-bass drum thump on footsteps */
  highpassHz?: number;
}

export const KENNEY_SFX_BANKS = {
  // Terrain footsteps (5 variations each!)
  stepGrass: [
    '/audio/kenney/impact/footstep_grass_000.ogg',
    '/audio/kenney/impact/footstep_grass_001.ogg',
    '/audio/kenney/impact/footstep_grass_002.ogg',
    '/audio/kenney/impact/footstep_grass_003.ogg',
    '/audio/kenney/impact/footstep_grass_004.ogg',
  ],
  stepConcrete: [
    '/audio/kenney/impact/footstep_concrete_000.ogg',
    '/audio/kenney/impact/footstep_concrete_001.ogg',
    '/audio/kenney/impact/footstep_concrete_002.ogg',
    '/audio/kenney/impact/footstep_concrete_003.ogg',
    '/audio/kenney/impact/footstep_concrete_004.ogg',
  ],
  stepWood: [
    '/audio/kenney/impact/footstep_wood_000.ogg',
    '/audio/kenney/impact/footstep_wood_001.ogg',
    '/audio/kenney/impact/footstep_wood_002.ogg',
    '/audio/kenney/impact/footstep_wood_003.ogg',
    '/audio/kenney/impact/footstep_wood_004.ogg',
  ],
  stepSnow: [
    '/audio/kenney/impact/footstep_snow_000.ogg',
    '/audio/kenney/impact/footstep_snow_001.ogg',
    '/audio/kenney/impact/footstep_snow_002.ogg',
    '/audio/kenney/impact/footstep_snow_003.ogg',
    '/audio/kenney/impact/footstep_snow_004.ogg',
  ],
  stepSand: [
    '/audio/kenney/impact/footstep_carpet_000.ogg',
    '/audio/kenney/impact/footstep_carpet_001.ogg',
    '/audio/kenney/impact/footstep_carpet_002.ogg',
    '/audio/kenney/impact/footstep_carpet_003.ogg',
    '/audio/kenney/impact/footstep_carpet_004.ogg',
  ],
  stepDirt: [
    '/audio/kenney/rpg/footstep00.ogg',
    '/audio/kenney/rpg/footstep01.ogg',
    '/audio/kenney/rpg/footstep02.ogg',
    '/audio/kenney/rpg/footstep03.ogg',
    '/audio/kenney/rpg/footstep04.ogg',
  ],

  // Real Sonniss layered movement foley (clothing rustle, grass foliage brush, soft snow crunch)
  clothMove: [
    '/audio/sonniss/sfx_cloth_move_1.ogg',
    '/audio/sonniss/sfx_cloth_move_2.ogg',
  ],
  grassBrush: [
    '/audio/sonniss/sfx_grass_brush.ogg',
  ],
  snowCrunch: [
    '/audio/sonniss/sfx_snow_crunch.ogg',
  ],

  // Terrain landing impacts
  landSoft: [
    '/audio/kenney/impact/impactSoft_medium_000.ogg',
    '/audio/kenney/impact/impactSoft_medium_001.ogg',
    '/audio/kenney/impact/impactSoft_medium_002.ogg',
    '/audio/kenney/impact/impactSoft_heavy_000.ogg',
    '/audio/kenney/impact/impactSoft_heavy_001.ogg',
  ],
  landWood: [
    '/audio/kenney/impact/impactWood_medium_000.ogg',
    '/audio/kenney/impact/impactWood_medium_001.ogg',
    '/audio/kenney/impact/impactWood_medium_002.ogg',
  ],
  landStone: [
    '/audio/kenney/impact/impactMining_000.ogg',
    '/audio/kenney/impact/impactMining_001.ogg',
    '/audio/kenney/impact/impactMining_002.ogg',
    '/audio/sonniss/sfx_rock_drop.ogg',
  ],
  landRoad: [
    '/audio/kenney/impact/impactGeneric_light_000.ogg',
    '/audio/kenney/impact/impactGeneric_light_001.ogg',
    '/audio/kenney/impact/impactGeneric_light_002.ogg',
  ],

  // Building, tools, cloth & doors
  hammer: [
    '/audio/kenney/impact/impactWood_heavy_000.ogg',
    '/audio/kenney/impact/impactWood_heavy_001.ogg',
    '/audio/kenney/impact/impactWood_heavy_002.ogg',
    '/audio/kenney/impact/impactPlank_medium_000.ogg',
    '/audio/kenney/impact/impactPlank_medium_001.ogg',
    '/audio/sonniss/sfx_stone_hammer.ogg',
  ],
  screw: [
    '/audio/sonniss/sfx_drill_burst.ogg',
    '/audio/sonniss/sfx_staple_gun.ogg',
    '/audio/kenney/impact/impactMetal_light_000.ogg',
    '/audio/kenney/impact/impactMetal_light_001.ogg',
  ],
  brush: [
    '/audio/kenney/rpg/cloth1.ogg',
    '/audio/kenney/rpg/cloth2.ogg',
    '/audio/kenney/rpg/cloth3.ogg',
    '/audio/kenney/rpg/cloth4.ogg',
  ],
  gliderOpen: [
    '/audio/kenney/rpg/cloth1.ogg',
    '/audio/kenney/rpg/cloth3.ogg',
  ],
  doorOpen: [
    '/audio/kenney/rpg/doorOpen_1.ogg',
    '/audio/kenney/rpg/doorOpen_2.ogg',
  ],
  doorClose: [
    '/audio/kenney/rpg/doorClose_1.ogg',
    '/audio/kenney/rpg/doorClose_2.ogg',
    '/audio/kenney/rpg/doorClose_3.ogg',
  ],
  coins: [
    '/audio/kenney/rpg/handleCoins.ogg',
    '/audio/kenney/rpg/handleCoins2.ogg',
  ],

  // Nintendo-crisp UI, MP3 & PC sync sounds
  uiClick: [
    '/audio/sonniss/sfx_kawaii_click.ogg',
    '/audio/kenney/interface/click_001.ogg',
    '/audio/kenney/interface/click_002.ogg',
    '/audio/kenney/interface/click_003.ogg',
  ],
  pop: [
    '/audio/sonniss/sfx_kawaii_pop.ogg',
    '/audio/kenney/interface/pluck_001.ogg',
    '/audio/kenney/interface/pluck_002.ogg',
  ],
  menuOpen: [
    '/audio/kenney/interface/open_001.ogg',
    '/audio/kenney/interface/open_002.ogg',
  ],
  menuClose: [
    '/audio/kenney/interface/close_001.ogg',
    '/audio/kenney/interface/close_002.ogg',
  ],
  usbIn: [
    '/audio/kenney/interface/maximize_001.ogg',
    '/audio/kenney/interface/maximize_004.ogg',
  ],
  usbOut: [
    '/audio/kenney/interface/minimize_001.ogg',
    '/audio/kenney/interface/minimize_004.ogg',
  ],
  transferTick: [
    '/audio/kenney/interface/tick_001.ogg',
    '/audio/kenney/interface/tick_002.ogg',
    '/audio/kenney/interface/tick_004.ogg',
  ],
  transferComplete: [
    '/audio/kenney/interface/confirmation_001.ogg',
    '/audio/kenney/interface/confirmation_002.ogg',
  ],
  headphonesOn: [
    '/audio/kenney/interface/toggle_001.ogg',
    '/audio/kenney/interface/toggle_002.ogg',
  ],
  headphonesOff: [
    '/audio/kenney/interface/switch_001.ogg',
    '/audio/kenney/interface/switch_002.ogg',
  ],

  // Stud-finder beep & vehicle horn (CC0 Kenney interface samples)
  studBeep: [
    '/audio/kenney/interface/glass_001.ogg',
    '/audio/kenney/interface/glass_002.ogg',
    '/audio/kenney/interface/glass_003.ogg',
  ],
  carHorn: [
    '/audio/kenney/interface/bong_001.ogg',
  ],

  // Joyful Pizzicato & NES-style reward jingles
  rewardJingle: [
    '/audio/kenney/jingles/jingles_PIZZI10.ogg',
    '/audio/kenney/jingles/jingles_PIZZI16.ogg',
  ],
  songUnlockJingle: [
    '/audio/kenney/jingles/jingles_PIZZI00.ogg',
    '/audio/kenney/jingles/jingles_NES03.ogg',
  ],
} as const;

export type KenneyBankId = keyof typeof KENNEY_SFX_BANKS;

const quiet = new WeakMap<AudioBuffer, number>();
/** Seconds of near silence at the front of a recording. */
export function quietStart(b: AudioBuffer): number {
  const hit = quiet.get(b);
  if (hit !== undefined) return hit;
  const d = b.getChannelData(0);
  let peak = 0;
  for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
  let i = 0;
  while (i < d.length && Math.abs(d[i]) < peak * 0.12) i++;
  const at = Math.max(0, i / b.sampleRate - 0.002);
  quiet.set(b, at);
  return at;
}
class KenneySamplePlayer {
  private ctx: AudioContext | null = null;
  private cache = new Map<string, AudioBuffer>();
  private loading = new Set<string>();
  private lastIdx = new Map<string, number>();

  private ensureCtx(): AudioContext | null {
    if (typeof window === 'undefined' || typeof fetch === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private preloadedMovement = false;

  /** Pre-warms all footstep & movement foley banks on first user gesture so step #1 is real audio */
  preloadMovementBanks() {
    if (this.preloadedMovement) return;
    this.preloadedMovement = true;
    const banks: KenneyBankId[] = [
      'stepGrass',
      'stepConcrete',
      'stepWood',
      'stepSnow',
      'stepSand',
      'stepDirt',
      'clothMove',
      'grassBrush',
      'snowCrunch',
      'landSoft',
      'landWood',
      'landStone',
      'landRoad',
    ];
    for (const b of banks) this.preloadBank(b);
  }

  /** Pre-warms a bank of .ogg clips in the background so playback has zero latency */
  preloadBank(bankId: KenneyBankId) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    for (const url of KENNEY_SFX_BANKS[bankId]) {
      this.loadUrl(ctx, url);
    }
  }

  private loadUrl(ctx: AudioContext, url: string) {
    if (this.cache.has(url) || this.loading.has(url)) return;
    this.loading.add(url);
    fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .then((buf) => (buf ? ctx.decodeAudioData(buf) : null))
      .then((decoded) => {
        if (decoded) this.cache.set(url, decoded);
      })
      .catch(() => {
        // Fallback synth handles unavailable audio silently
      })
      .finally(() => {
        this.loading.delete(url);
      });
  }

  /**
   * Plays a non-repeating random variation from a Kenney CC0 audio bank.
   * Returns `true` if a decoded studio sample played, `false` if still loading (triggering synth fallback).
   */
  playBank(bankId: KenneyBankId, opts: SamplePlayOptions = {}): boolean {
    const ctx = this.ensureCtx();
    if (!ctx) return false;

    const urls: readonly string[] = KENNEY_SFX_BANKS[bankId];
    if (!urls || urls.length === 0) return false;

    // Trigger background preload for the whole bank so all variations are ready
    for (const u of urls) {
      if (!this.cache.has(u)) this.loadUrl(ctx, u);
    }

    // Pick a loaded variation (avoiding repeating the exact same index twice in a row)
    const readyIndices: number[] = [];
    for (let i = 0; i < urls.length; i++) {
      if (this.cache.has(urls[i])) readyIndices.push(i);
    }
    if (readyIndices.length === 0) return false;

    const prev = this.lastIdx.get(bankId) ?? -1;
    const pool = readyIndices.length > 1 ? readyIndices.filter((i) => i !== prev) : readyIndices;
    const chosenIdx = pool[Math.floor(Math.random() * pool.length)];
    this.lastIdx.set(bankId, chosenIdx);

    const buffer = this.cache.get(urls[chosenIdx]);
    if (!buffer) return false;

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const pMin = opts.pitchMin ?? 0.94;
    const pMax = opts.pitchMax ?? 1.06;
    src.playbackRate.value = pMin + Math.random() * (pMax - pMin);

    const gain = ctx.createGain();
    gain.gain.value = opts.volume ?? 0.55;

    let tail: AudioNode = src;
    if (opts.highpassHz) {
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = opts.highpassHz;
      tail.connect(hp);
      tail = hp;
    }
    if (opts.lowpassHz) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = opts.lowpassHz;
      tail.connect(lp);
      tail = lp;
    }
    tail.connect(gain).connect(worldOut(ctx));

    // Some recordings open with a little silence: skip it, so a sound is heard the moment it is asked for.
    src.start(0, quietStart(buffer));
    return true;
  }
}

export const kenneySamples = new KenneySamplePlayer();

// Auto-warm real footstep & movement foley on the very first user gesture
if (typeof window !== 'undefined') {
  const warmOnce = () => {
    kenneySamples.preloadMovementBanks();
    window.removeEventListener('pointerdown', warmOnce);
    window.removeEventListener('keydown', warmOnce);
  };
  window.addEventListener('pointerdown', warmOnce, { passive: true });
  window.addEventListener('keydown', warmOnce, { passive: true });
}
