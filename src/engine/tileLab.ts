/**
 * Tile Lab (`?tile-lab`): a bare test scene for approving tile rules one step at a time.
 * A 48 × 48 ft empty test lot (owner spec) on a flat y = 0 plane, the real avatar and controller, and an
 * tile world kept in its own save (never the player's): placed items persist across reloads (tileLabSave.ts;
 * `?fresh=1` or Reset lab empties it). Old caches were cleared once at boot (boot/purgeOldCaches.ts).
 *
 * The lab spans x 56…104, z 40…88 ft: clear of the house and the lot fence (|x| ≤ 37.5) so their collision and
 * indoor checks never interfere, and inside the town bounds the avatar controller clamps to
 * (TOWN_LAYOUT.WORLD_BOUNDS, x ≤ 138, z ≤ 112).
 */
import type { TileLayer } from '../types/worldTiles';
import { DOWNTOWN_ACTIVE } from './downtown/flag';
import { CHUNK_TILES } from './worldTiles/chunk';
import { TILE_SIZE_FT, type WorldTilesBounds } from './worldTiles/worldTiles';

function readFlag(): boolean {
  if (typeof window === 'undefined' || !window.location) return false;
  const q = new URLSearchParams(window.location.search);
  return q.has('tile-lab') || q.has('downtown');
}

/** True when the page was opened with ?tile-lab, or ?downtown (which runs on the lab's scene and lot). */
export const TILE_LAB_ACTIVE = readFlag();

/** 48 x 48 tiles (1 ft each) - one and a half chunks; tile bounds may span chunks. */
export const LAB_SIZE_TILES = 48;
/** The downtown demo puts the same 48 ft lot on its own block, clear of the main world's house. */
export const LAB_MIN_TILE: { readonly ix: number; readonly iz: number } = DOWNTOWN_ACTIVE ? { ix: 160, iz: 40 } : { ix: 56, iz: 40 };
/** First chunk the lab touches (kept for callers that want a chunk reference). */
export const LAB_CHUNK = { cx: Math.floor(LAB_MIN_TILE.ix / CHUNK_TILES), cz: Math.floor(LAB_MIN_TILE.iz / CHUNK_TILES) } as const;
export const LAB_TILE_BOUNDS: WorldTilesBounds = {
  minX: LAB_MIN_TILE.ix,
  maxX: LAB_MIN_TILE.ix + LAB_SIZE_TILES - 1,
  minZ: LAB_MIN_TILE.iz,
  maxZ: LAB_MIN_TILE.iz + LAB_SIZE_TILES - 1,
};
export const LAB_SIZE_FT = LAB_SIZE_TILES * TILE_SIZE_FT;
/** World feet of the lab's corners and centre (grid origin is (0, 0)). */
export const LAB_MIN_FT = { x: LAB_MIN_TILE.ix * TILE_SIZE_FT, z: LAB_MIN_TILE.iz * TILE_SIZE_FT } as const;
export const LAB_CENTER_FT = { x: LAB_MIN_FT.x + LAB_SIZE_FT / 2, z: LAB_MIN_FT.z + LAB_SIZE_FT / 2 } as const;
/** The lab floor and the avatar's feet. */
export const LAB_GROUND_Y = 0;

/** Lab-local tile (0…LAB_SIZE_TILES-1) for a world tile. */
export const toLabTile = (ix: number, iz: number) => ({ lx: ix - LAB_MIN_TILE.ix, lz: iz - LAB_MIN_TILE.iz });
/** World tile for a lab-local tile. */
export const fromLabTile = (lx: number, lz: number) => ({ ix: LAB_MIN_TILE.ix + lx, iz: LAB_MIN_TILE.iz + lz });

export type LabStep = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export interface LabStepInfo {
  title: string;
  /** Asset layers the palette offers during this step. */
  layers: readonly TileLayer[];
  /** When set, only these asset ids (in this order); else every asset of `layers` outside the house pack. */
  assets?: readonly string[];
}

/** The house interior pack (Batch 2): offered in Step 8 only, so Steps 1–7 keep their focused palettes. */
export const HOUSE_PACK_IDS: readonly string[] = [
  'house_wall',
  'house_window',
  'house_door',
  'sofa',
  'coffee_table',
  'dining_table',
  'counter',
  'stove',
  'fridge',
  'bed',
  'dresser',
  'toilet',
  'vanity',
  'tub',
  'rug',
  'table_lamp',
  'vase',
  'painting',
];

export const LAB_STEPS: Readonly<Record<LabStep, LabStepInfo>> = {
  1: { title: 'Ground tile', layers: ['ground'] },
  2: { title: 'Pointer & hover', layers: ['ground', 'object'] },
  3: { title: 'Placement rules & sounds', layers: ['ground', 'wall', 'object'] },
  4: { title: 'Walls & fences', layers: ['ground', 'wall'] },
  5: { title: 'Props & footprints', layers: ['ground', 'object'] },
  6: { title: 'Ground transitions', layers: ['ground'] },
  7: { title: 'Placement feel', layers: ['ground', 'wall', 'object'] },
  8: { title: 'House interior', layers: ['ground', 'wall', 'object'], assets: ['concrete', 'paving', ...HOUSE_PACK_IDS, 'lantern'] },
};
