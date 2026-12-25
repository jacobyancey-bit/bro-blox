import { BASE_GROUND_Y, TERRAIN_RES, TERRAIN_SIZE } from './terrain';

/** public/terrain/maple_creek.json (spec: `{ size: 400, heightScale: 80, minHeight: -4, origin: [0, 0] }`) */
export interface HeightmapMeta {
  /** World units covered by the image, edge to edge */
  size: number;
  /** Height range of the 16-bit values: code 65535 = minHeight + heightScale */
  heightScale: number;
  /** Height of code 0, relative to the pads (pads are at exactly 0) */
  minHeight: number;
  /** World (x, z) of the image centre */
  origin: [number, number];
}

export const MAPLE_CREEK_META: HeightmapMeta = { size: 3200, heightScale: 200, minHeight: -12, origin: [0, 0] };

/**
 * `?map=<area>` loads a real-terrain area built by scripts/geo/build_area.py (public/terrain/<area>/height.png,
 * meta.json, splat.png - same format) instead of the hand-sculpted Maple Creek world.
 */
const MAP_AREA = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('map') : null;
export const REAL_TERRAIN_AREA = MAP_AREA && /^[a-z0-9_]+$/.test(MAP_AREA) ? MAP_AREA : null;
export const HEIGHTMAP_URL = REAL_TERRAIN_AREA ? `/terrain/${REAL_TERRAIN_AREA}/height.png` : '/terrain/maple_creek_height.png';
export const HEIGHTMAP_META_URL = REAL_TERRAIN_AREA ? `/terrain/${REAL_TERRAIN_AREA}/meta.json` : '/terrain/maple_creek.json';
/** 513 × 513 8-bit RGBA: R grass, G dirt/path, B rock, A sand (spec "Splat map") */
export const SPLAT_URL = REAL_TERRAIN_AREA ? `/terrain/${REAL_TERRAIN_AREA}/splat.png` : '/terrain/maple_creek_splat.png';

/** Checks a decoded splat PNG and returns its RGBA bytes (row = z, same grid as the heightmap). */
export function splatPngToRgba(png: { width: number; height: number; bitDepth: number; colorType: number; samples: Uint16Array }): Uint8Array {
  if (png.width !== TERRAIN_RES || png.height !== TERRAIN_RES) {
    throw new Error(`Splat map is ${png.width} × ${png.height}; expected ${TERRAIN_RES} × ${TERRAIN_RES}`);
  }
  if (png.colorType !== 6 || png.bitDepth !== 8) {
    throw new Error('Splat map must be 8-bit RGBA (R grass, G dirt, B rock, A sand)');
  }
  return Uint8Array.from(png.samples);
}

const MAX_CODE = 65535;

/** The 16-bit code nearest to pad level (0). Painting the pad mask with it gives exactly-flat pads. */
export function padCode(meta: HeightmapMeta): number {
  return Math.round((-meta.minHeight / meta.heightScale) * MAX_CODE);
}

/** Validates the JSON against what this build of the game can place in the world. */
export function checkHeightmapMeta(meta: HeightmapMeta, width: number, height: number): void {
  if (width !== TERRAIN_RES || height !== TERRAIN_RES) {
    throw new Error(`Heightmap is ${width} × ${height}; expected ${TERRAIN_RES} × ${TERRAIN_RES}`);
  }
  if (meta.size !== TERRAIN_SIZE) throw new Error(`Heightmap size ${meta.size}; expected ${TERRAIN_SIZE}`);
  if (meta.origin?.[0] !== 0 || meta.origin?.[1] !== 0) throw new Error('Heightmap origin must be [0, 0]');
  if (!(meta.heightScale > 0)) throw new Error('heightScale must be positive');
}

/** World-Y heights → 16-bit codes (row-major, top row = north = -z, like the height array). */
export function heightsToCodes(heights: Float32Array, meta: HeightmapMeta): Uint16Array {
  const codes = new Uint16Array(heights.length);
  for (let i = 0; i < heights.length; i++) {
    const h = heights[i] - BASE_GROUND_Y;
    const c = Math.round(((h - meta.minHeight) / meta.heightScale) * MAX_CODE);
    codes[i] = Math.max(0, Math.min(MAX_CODE, c));
  }
  return codes;
}

/**
 * 16-bit codes → world-Y heights. The pad code decodes to exactly the pad height, so builder
 * placement on pads keeps its y = 0 assumption with no 1 mm quantisation offset.
 */
export function codesToHeights(codes: Uint16Array, meta: HeightmapMeta): Float32Array {
  const pad = padCode(meta);
  const heights = new Float32Array(codes.length);
  for (let i = 0; i < codes.length; i++) {
    const c = codes[i];
    const h = c === pad ? 0 : meta.minHeight + (c / MAX_CODE) * meta.heightScale;
    heights[i] = BASE_GROUND_Y + h;
  }
  return heights;
}
