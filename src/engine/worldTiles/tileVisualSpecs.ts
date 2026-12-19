/**
 * Per-asset look numbers for the world tile layer (plain data, no three.js), shared by the mesh
 * builder, the collider builder and the HUD swatches.
 */
export interface TileVisualSpec {
  /** HUD swatch / main colour. */
  swatch: string;
  /** Visual height in feet (ground plates are thin). Colliders use this too. */
  heightFt: number;
}

export const TILE_VISUAL_SPECS: Readonly<Record<string, TileVisualSpec>> = {
  grass: { swatch: '#7fb069', heightFt: 0.065 },
  concrete: { swatch: '#cfc9bf', heightFt: 0.065 },
  paving: { swatch: '#b98a6a', heightFt: 0.065 },
  dirt_path: { swatch: '#a47b55', heightFt: 0.065 },
  fence_wood: { swatch: '#b07a4a', heightFt: 3.1 },
  garden_wall: { swatch: '#a39b8e', heightFt: 3.2 },
  hedge: { swatch: '#3f7a3a', heightFt: 3.5 },
  lantern: { swatch: '#f2c14e', heightFt: 3.35 },
  planter: { swatch: '#b5653a', heightFt: 2.1 },
  flower_patch: { swatch: '#e27396', heightFt: 0.9 },
  bench: { swatch: '#8b5a2b', heightFt: 2.45 },
  picnic_table: { swatch: '#c08040', heightFt: 2.5 },
};

export const FALLBACK_VISUAL_SPEC: TileVisualSpec = { swatch: '#ff00ff', heightFt: 1 };

export function visualSpecOf(id: string | undefined): TileVisualSpec {
  return (id && TILE_VISUAL_SPECS[id]) || FALLBACK_VISUAL_SPEC;
}
