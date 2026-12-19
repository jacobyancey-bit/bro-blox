import type { SpringPreset } from '../juice/spring';

/**
 * Per-asset look numbers for the world tile layer (plain data, no three.js), shared by the mesh
 * builder, the collider builder and the HUD swatches.
 */
export interface TileVisualSpec {
  /** HUD swatch / main colour. */
  swatch: string;
  /** Visual height in feet (ground plates are thin). Colliders use this too. */
  heightFt: number;
  /** Pop-in feel: crisp (small props), heavy (concrete, walls), bouncy (foliage, lanterns). */
  juice: SpringPreset;
  /** Idle sway for soft props: tilt (radians), breath (fraction of height), speed (rad/s). */
  sway?: { tilt: number; breath: number; speed: number };
  /** Walls: posts on a world-aligned lattice this many feet apart, plus at ends / corners (wallPosts.ts). */
  postEvery?: number;
  /** Walls: ends and lone posts use the taller `<id>#end` post so openings read at eye level. */
  endCap?: boolean;
}

export const TILE_VISUAL_SPECS: Readonly<Record<string, TileVisualSpec>> = {
  grass: { swatch: '#7fb069', heightFt: 0.065, juice: 'crisp' },
  concrete: { swatch: '#cfc9bf', heightFt: 0.065, juice: 'heavy' },
  paving: { swatch: '#b98a6a', heightFt: 0.065, juice: 'heavy' },
  dirt_path: { swatch: '#a47b55', heightFt: 0.065, juice: 'crisp' },
  fence_wood: { swatch: '#b07a4a', heightFt: 3.45, juice: 'heavy', postEvery: 4, endCap: true },
  garden_wall: { swatch: '#a39b8e', heightFt: 3.55, juice: 'heavy', postEvery: 4, endCap: true },
  hedge: { swatch: '#3f7a3a', heightFt: 3.5, juice: 'bouncy', postEvery: 0, sway: { tilt: 0, breath: 0.012, speed: 1.1 } },
  lantern: { swatch: '#f2c14e', heightFt: 3.35, juice: 'bouncy' },
  planter: { swatch: '#b5653a', heightFt: 2.1, juice: 'crisp' },
  flower_patch: { swatch: '#e27396', heightFt: 0.9, juice: 'bouncy', sway: { tilt: 0.06, breath: 0.03, speed: 1.7 } },
  bench: { swatch: '#8b5a2b', heightFt: 2.45, juice: 'crisp' },
  picnic_table: { swatch: '#c08040', heightFt: 2.5, juice: 'crisp' },
};

export const FALLBACK_VISUAL_SPEC: TileVisualSpec = { swatch: '#ff00ff', heightFt: 1, juice: 'crisp' };

export function visualSpecOf(id: string | undefined): TileVisualSpec {
  return (id && TILE_VISUAL_SPECS[id]) || FALLBACK_VISUAL_SPEC;
}
