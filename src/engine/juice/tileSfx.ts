/**
 * Sound for the world tile layer, driven by game events. Each asset has its own place / remove sound
 * (tileSoundSpecs.ts); its pitch climbs a major scale with each placement in a streak (< 1.5 s apart).
 * An area (rectangle fill, brush stroke, area demolish) plays a short ripple of hits that follows the
 * pop-in wave instead of one hit per tile.
 *
 * A held brush stroke is quieter: one soft lead hit when it starts, then a light tick (same sound,
 * much softer, a little higher, rate-limited by the caller) for each new patch of squares it paints.
 *
 * Every sound requested is written to tileSfxLog, so tests and the Tile Lab can verify that each build
 * action made the right sound (and whether it came from a sample, the synth fallback, or was muted).
 */
import { gameEvents, type StrokeSound } from '../gameEvents';
import { kenneySamples } from '../kenneySamplePlayer';
import { soundFX } from '../soundEffects';
import { rippleCount, rippleSpanMs, soundSpecOf, type TileSound } from '../worldTiles/tileSoundSpecs';
import { semitonesToRate, streakSemitones } from './placementStreak';

/** Playback rate for a streak position (exported for tests / tuning). */
export function placeRate(streak: number): number {
  return semitonesToRate(streakSemitones(streak));
}

export type TileSfxAction = 'place' | 'remove';
/** hit = a normal placement (or one hit of an area ripple); lead / tick = a brush stroke's start / dabs. */
export type TileSfxStyle = 'hit' | StrokeSound;

/** Brush-stroke sound shaping, relative to the asset's own place / remove sound. */
export const STROKE_LEAD = { volume: 0.8, rate: 1 } as const;
export const STROKE_TICK = { volume: 0.28, rate: 1.16, lowpassMul: 0.6 } as const;

export interface TileSfxRecord {
  /** performance.now() when it played */
  t: number;
  action: TileSfxAction;
  assetId: string;
  bank: string;
  rate: number;
  volume: number;
  style: TileSfxStyle;
  /** Hit k of n in a ripple (0-based). */
  hit: number;
  of: number;
  /** sample = a real recording; synth = fallback while samples load; muted = sound is off. */
  output: 'sample' | 'synth' | 'muted';
}

const LOG_MAX = 300;
export const tileSfxLog: TileSfxRecord[] = [];

function record(r: TileSfxRecord) {
  tileSfxLog.push(r);
  if (tileSfxLog.length > LOG_MAX) tileSfxLog.splice(0, tileSfxLog.length - LOG_MAX);
}

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/** Plays one hit of an asset's sound. Also used by the Tile Lab's audition buttons. */
export function playTileSound(
  assetId: string,
  action: TileSfxAction,
  rateMul = 1,
  hit = 0,
  of = 1,
  style: TileSfxStyle = 'hit',
): TileSfxRecord {
  const spec = soundSpecOf(assetId);
  const s: TileSound = action === 'place' ? spec.place : spec.remove;
  const shape = style === 'tick' ? STROKE_TICK : style === 'lead' ? STROKE_LEAD : null;
  const rate = s.pitch * rateMul * (shape?.rate ?? 1);
  const volume = s.volume * (shape?.volume ?? 1);
  const lowpassHz = style === 'tick' ? (s.lowpassHz ?? 9000) * STROKE_TICK.lowpassMul : s.lowpassHz;
  let output: TileSfxRecord['output'] = 'muted';
  if (!soundFX.muted) {
    const ok = kenneySamples.playBank(s.bank, {
      volume,
      pitchMin: rate * 0.98,
      pitchMax: rate * 1.02,
      lowpassHz,
    });
    if (ok) output = 'sample';
    else if (style !== 'tick') {
      soundFX.playPop(); // samples not loaded yet: synth fallback (ticks just stay quiet)
      output = 'synth';
    } else output = 'muted';
  }
  const r: TileSfxRecord = { t: now(), action, assetId, bank: s.bank, rate, volume, style, hit, of, output };
  record(r);
  return r;
}

/** One hit for a single tile; a short rising ripple for an area of n tiles. */
function playAction(assetId: string, action: TileSfxAction, n: number, baseRate: number) {
  const count = rippleCount(n);
  const span = rippleSpanMs(n);
  for (let k = 0; k < count; k++) {
    const rate = baseRate * (1 + 0.035 * k);
    const delay = count > 1 ? (k / (count - 1)) * span : 0;
    if (delay <= 0) playTileSound(assetId, action, rate, k, count);
    else setTimeout(() => playTileSound(assetId, action, rate, k, count), delay);
  }
}

/** Subscribes the tile SFX to the event bus; returns the unsubscribe function. */
export function installTileSfx(): () => void {
  const offPlaced = gameEvents.on('tilePlaced', (e) => {
    if (e.stroke) playTileSound(e.assetId, 'place', 1, 0, 1, e.stroke);
    else playAction(e.assetId, 'place', e.tiles, placeRate(e.streak));
  });
  const offRemoved = gameEvents.on('tileRemoved', (e) => {
    if (e.stroke) playTileSound(e.assetId, 'remove', 1, 0, 1, e.stroke);
    else playAction(e.assetId, 'remove', e.tiles ?? 1, 1);
  });
  return () => {
    offPlaced();
    offRemoved();
  };
}
