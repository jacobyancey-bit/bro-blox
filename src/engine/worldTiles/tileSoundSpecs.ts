/**
 * Per-asset sounds for the world tile layer (plain data): what each piece sounds like going down and
 * coming up. Tuned one asset at a time in the Tile Lab (audition buttons in the panel) and then locked.
 *
 * pitch is the base playback rate; placement streaks multiply it up a major scale (placementStreak.ts).
 */
import type { KenneyBankId } from '../kenneySamplePlayer';

export interface TileSound {
  bank: KenneyBankId;
  volume: number;
  pitch: number;
  lowpassHz?: number;
}

export interface TileSoundSpec {
  place: TileSound;
  remove: TileSound;
}

export const TILE_SOUND_SPECS: Readonly<Record<string, TileSoundSpec>> = {
  // Ground
  grass: { place: { bank: 'grassBrush', volume: 0.55, pitch: 1.0 }, remove: { bank: 'stepGrass', volume: 0.45, pitch: 0.85 } },
  concrete: { place: { bank: 'landStone', volume: 0.55, pitch: 1.0, lowpassHz: 2600 }, remove: { bank: 'landRoad', volume: 0.45, pitch: 0.8 } },
  paving: { place: { bank: 'landRoad', volume: 0.55, pitch: 1.05 }, remove: { bank: 'landStone', volume: 0.45, pitch: 0.82, lowpassHz: 2200 } },
  dirt_path: { place: { bank: 'stepDirt', volume: 0.6, pitch: 0.95 }, remove: { bank: 'stepDirt', volume: 0.45, pitch: 0.78 } },
  // Walls
  fence_wood: { place: { bank: 'hammer', volume: 0.5, pitch: 1.0 }, remove: { bank: 'landWood', volume: 0.45, pitch: 0.85 } },
  garden_wall: { place: { bank: 'landStone', volume: 0.6, pitch: 0.9, lowpassHz: 2000 }, remove: { bank: 'landStone', volume: 0.45, pitch: 0.72, lowpassHz: 1800 } },
  hedge: { place: { bank: 'grassBrush', volume: 0.6, pitch: 0.85 }, remove: { bank: 'brush', volume: 0.45, pitch: 0.7 } }, // remove ×0.70: clearly lower than place ×0.85
  // Objects
  lantern: { place: { bank: 'screw', volume: 0.5, pitch: 1.1 }, remove: { bank: 'pop', volume: 0.4, pitch: 0.75 } },
  planter: { place: { bank: 'landSoft', volume: 0.55, pitch: 1.0 }, remove: { bank: 'landSoft', volume: 0.4, pitch: 0.8 } },
  flower_patch: { place: { bank: 'grassBrush', volume: 0.5, pitch: 1.25 }, remove: { bank: 'stepGrass', volume: 0.4, pitch: 1.0 } },
  bench: { place: { bank: 'landWood', volume: 0.55, pitch: 1.0 }, remove: { bank: 'landWood', volume: 0.45, pitch: 0.8 } },
  picnic_table: { place: { bank: 'landWood', volume: 0.6, pitch: 0.85 }, remove: { bank: 'landWood', volume: 0.45, pitch: 0.7 } },
  // House interior pack. Pitch follows size: big pieces low, tabletop props high; remove sits below place.
  house_wall: { place: { bank: 'hammer', volume: 0.5, pitch: 0.82, lowpassHz: 2400 }, remove: { bank: 'landWood', volume: 0.45, pitch: 0.7 } },
  house_window: { place: { bank: 'screw', volume: 0.45, pitch: 0.95 }, remove: { bank: 'landStone', volume: 0.4, pitch: 0.85, lowpassHz: 2600 } },
  house_door: { place: { bank: 'doorClose', volume: 0.5, pitch: 1.0 }, remove: { bank: 'landWood', volume: 0.45, pitch: 0.75 } },
  sofa: { place: { bank: 'landSoft', volume: 0.6, pitch: 0.8 }, remove: { bank: 'landSoft', volume: 0.45, pitch: 0.68 } },
  coffee_table: { place: { bank: 'landWood', volume: 0.5, pitch: 1.1 }, remove: { bank: 'landWood', volume: 0.4, pitch: 0.9 } },
  dining_table: { place: { bank: 'landWood', volume: 0.6, pitch: 0.9 }, remove: { bank: 'landWood', volume: 0.45, pitch: 0.75 } },
  counter: { place: { bank: 'landStone', volume: 0.55, pitch: 0.95, lowpassHz: 2600 }, remove: { bank: 'landWood', volume: 0.45, pitch: 0.78 } },
  stove: { place: { bank: 'landRoad', volume: 0.55, pitch: 0.85 }, remove: { bank: 'landRoad', volume: 0.45, pitch: 0.7 } },
  fridge: { place: { bank: 'landRoad', volume: 0.6, pitch: 0.75, lowpassHz: 2200 }, remove: { bank: 'landRoad', volume: 0.45, pitch: 0.62, lowpassHz: 2000 } },
  bed: { place: { bank: 'landSoft', volume: 0.6, pitch: 0.75 }, remove: { bank: 'landSoft', volume: 0.45, pitch: 0.62 } },
  dresser: { place: { bank: 'landWood', volume: 0.55, pitch: 0.95 }, remove: { bank: 'landWood', volume: 0.42, pitch: 0.8 } },
  toilet: { place: { bank: 'landStone', volume: 0.5, pitch: 1.15 }, remove: { bank: 'landStone', volume: 0.4, pitch: 0.95 } },
  vanity: { place: { bank: 'landStone', volume: 0.5, pitch: 1.05 }, remove: { bank: 'landWood', volume: 0.4, pitch: 0.88 } },
  tub: { place: { bank: 'landStone', volume: 0.6, pitch: 0.8, lowpassHz: 2200 }, remove: { bank: 'landStone', volume: 0.45, pitch: 0.66, lowpassHz: 2000 } },
  rug: { place: { bank: 'clothMove', volume: 0.6, pitch: 1.0 }, remove: { bank: 'clothMove', volume: 0.45, pitch: 0.82 } },
  table_lamp: { place: { bank: 'screw', volume: 0.45, pitch: 1.3 }, remove: { bank: 'pop', volume: 0.4, pitch: 1.0 } },
  vase: { place: { bank: 'pop', volume: 0.45, pitch: 1.35 }, remove: { bank: 'pop', volume: 0.38, pitch: 1.1 } },
  painting: { place: { bank: 'hammer', volume: 0.4, pitch: 1.3 }, remove: { bank: 'landWood', volume: 0.38, pitch: 1.05 } },
  stairs: { place: { bank: 'landWood', volume: 0.6, pitch: 0.72, lowpassHz: 2400 }, remove: { bank: 'landWood', volume: 0.5, pitch: 0.65 } },
};

export const FALLBACK_SOUND_SPEC: TileSoundSpec = {
  place: { bank: 'pop', volume: 0.5, pitch: 1.0 },
  remove: { bank: 'pop', volume: 0.4, pitch: 0.75 },
};

export function soundSpecOf(id: string | undefined): TileSoundSpec {
  return (id && TILE_SOUND_SPECS[id]) || FALLBACK_SOUND_SPEC;
}

/** An area of n tiles plays a quick ripple: this many hits (capped), spread over rippleSpanMs. */
export function rippleCount(n: number): number {
  return Math.max(1, Math.min(10, Math.ceil(Math.sqrt(n))));
}

/** Ripple length for n tiles in ms, matching the pop-in wave (40 ms per ft, max 900 ms). */
export function rippleSpanMs(n: number): number {
  return n <= 1 ? 0 : Math.min(700, 60 * Math.sqrt(n));
}
