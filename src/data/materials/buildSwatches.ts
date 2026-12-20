import type { FinishMaterialClass, FinishSwatch, SwatchPatternId } from '../assets/finishPalette';

/**
 * Build-mode material swatches for walls, trim/beams, window glass and wall-art prints.
 *
 * Every swatch targets a mesh-name channel prefix inside the exported .glb files
 * (`Wall_`, `Trim_`, `Glass_`, `Accent_`), so players can restyle any wall or window live
 * without extra Blender exports. `toFinishSwatch` folds them into the shared FINISH_PALETTE
 * used by the Structural Customizer.
 */
export interface BuildMaterialSwatch {
  id: string;
  label: string;
  /** Mesh-name prefix this swatch is authored for (e.g. "Glass_", "Wall_", "Trim_") */
  channel: string;
  colorHex: string;
  roughness: number;
  metallic: number;
}

export interface SurfaceMaterialSwatch extends BuildMaterialSwatch {
  channel: 'Wall_' | 'Trim_' | 'Accent_';
  materialClass: FinishMaterialClass;
  /** Optional procedural texture (wallpaper print, siding laps, art print) */
  pattern?: SwatchPatternId;
}

// ---------------------------------------------------------------------------
// Wall paints, wallpapers & exterior siding (base_wall_* surfaces)
// ---------------------------------------------------------------------------
export const WALL_PAINT_SWATCHES: SurfaceMaterialSwatch[] = [
  { id: 'wallpaint_linen', label: 'Linen White', channel: 'Wall_', materialClass: 'paint', colorHex: '#f1ebe0', roughness: 0.86, metallic: 0 },
  { id: 'wallpaint_greige', label: 'Warm Greige', channel: 'Wall_', materialClass: 'paint', colorHex: '#cfc3b2', roughness: 0.86, metallic: 0 },
  { id: 'wallpaint_eucalyptus', label: 'Eucalyptus', channel: 'Wall_', materialClass: 'paint', colorHex: '#9fb3a0', roughness: 0.84, metallic: 0 },
  { id: 'wallpaint_powder_blue', label: 'Powder Blue', channel: 'Wall_', materialClass: 'paint', colorHex: '#a9c1d3', roughness: 0.84, metallic: 0 },
  { id: 'wallpaint_clay', label: 'Sun-Baked Clay', channel: 'Wall_', materialClass: 'paint', colorHex: '#c98d6f', roughness: 0.86, metallic: 0 },
  { id: 'wallpaint_lavender', label: 'Soft Lavender', channel: 'Wall_', materialClass: 'paint', colorHex: '#bfb1cf', roughness: 0.84, metallic: 0 },
  { id: 'wallpaint_mustard', label: 'Golden Mustard', channel: 'Wall_', materialClass: 'paint', colorHex: '#d8ac4f', roughness: 0.84, metallic: 0 },
  { id: 'wallpaint_forest', label: 'Deep Forest', channel: 'Wall_', materialClass: 'paint', colorHex: '#3f5a48', roughness: 0.82, metallic: 0 },
];

export const WALLPAPER_SWATCHES: SurfaceMaterialSwatch[] = [
  { id: 'wallpaper_sage_stripe', label: 'Sage Stripe', channel: 'Wall_', materialClass: 'wallpaper', colorHex: '#a8bea6', roughness: 0.82, metallic: 0, pattern: 'wallpaper_stripe' },
  { id: 'wallpaper_blush_floral', label: 'Blush Floral', channel: 'Wall_', materialClass: 'wallpaper', colorHex: '#e3b9b1', roughness: 0.82, metallic: 0, pattern: 'wallpaper_floral' },
  { id: 'wallpaper_navy_lattice', label: 'Navy Lattice', channel: 'Wall_', materialClass: 'wallpaper', colorHex: '#5b7393', roughness: 0.80, metallic: 0, pattern: 'wallpaper_lattice' },
  { id: 'wallpaper_butter_gingham', label: 'Butter Gingham', channel: 'Wall_', materialClass: 'wallpaper', colorHex: '#ecd590', roughness: 0.84, metallic: 0, pattern: 'wallpaper_gingham' },
];

export const SIDING_SWATCHES: SurfaceMaterialSwatch[] = [
  { id: 'siding_clapboard_white', label: 'White Clapboard', channel: 'Wall_', materialClass: 'siding', colorHex: '#f3f1ea', roughness: 0.72, metallic: 0, pattern: 'siding_clapboard' },
  { id: 'siding_clapboard_sage', label: 'Sage Clapboard', channel: 'Wall_', materialClass: 'siding', colorHex: '#90a891', roughness: 0.72, metallic: 0, pattern: 'siding_clapboard' },
  { id: 'siding_clapboard_slate', label: 'Slate Blue Lap', channel: 'Wall_', materialClass: 'siding', colorHex: '#6f8598', roughness: 0.72, metallic: 0, pattern: 'siding_clapboard' },
  { id: 'siding_barn_red', label: 'Barn Red Lap', channel: 'Wall_', materialClass: 'siding', colorHex: '#9c3d31', roughness: 0.74, metallic: 0, pattern: 'siding_clapboard' },
  { id: 'siding_cedar_shake', label: 'Cedar Shake', channel: 'Wall_', materialClass: 'siding', colorHex: '#a8754d', roughness: 0.82, metallic: 0, pattern: 'siding_shingle' },
];

// ---------------------------------------------------------------------------
// Beam & trim finishes (baseboards, casings, caps, window frames)
// ---------------------------------------------------------------------------
export const BEAM_TRIM_SWATCHES: SurfaceMaterialSwatch[] = [
  { id: 'trim_bright_white', label: 'Bright White Trim', channel: 'Trim_', materialClass: 'paint', colorHex: '#fbfaf6', roughness: 0.5, metallic: 0 },
  { id: 'trim_black_satin', label: 'Black Satin Trim', channel: 'Trim_', materialClass: 'paint', colorHex: '#22252a', roughness: 0.46, metallic: 0.05 },
  { id: 'trim_reclaimed_oak', label: 'Reclaimed Oak Beam', channel: 'Trim_', materialClass: 'wood', colorHex: '#8a6342', roughness: 0.72, metallic: 0 },
  { id: 'trim_whitewash_pine', label: 'Whitewashed Pine', channel: 'Trim_', materialClass: 'wood', colorHex: '#d9cbb5', roughness: 0.74, metallic: 0 },
];

// ---------------------------------------------------------------------------
// Window glass (every window .glb names its panes Glass_*)
// ---------------------------------------------------------------------------
export interface GlassMaterialSwatch extends BuildMaterialSwatch {
  channel: "Glass_";
  opacity: number;
  transmission?: number;
}

export const WINDOW_GLASS_SWATCHES: GlassMaterialSwatch[] = [
  { id: "glass_clear", label: "Clear", channel: "Glass_", colorHex: "#eef6fa", roughness: 0.08, metallic: 0.05, opacity: 0.28 },
  { id: "glass_frosted_privacy", label: "Frosted", channel: "Glass_", colorHex: "#e6ecee", roughness: 0.62, metallic: 0.0, opacity: 0.72 },
  { id: "glass_tinted_smoke", label: "Smoke Tint", channel: "Glass_", colorHex: "#2d353c", roughness: 0.12, metallic: 0.18, opacity: 0.58 },
  { id: "glass_ribbed_fluted", label: "Fluted", channel: "Glass_", colorHex: "#dce6e8", roughness: 0.34, metallic: 0.08, opacity: 0.55 },
  { id: "glass_seeded_vintage", label: "Seeded", channel: "Glass_", colorHex: "#e4e6dc", roughness: 0.26, metallic: 0.05, opacity: 0.42 },
  { id: "glass_stained_amber", label: "Amber Tint", channel: "Glass_", colorHex: "#d49b4a", roughness: 0.18, metallic: 0.10, opacity: 0.52 },
];

/** Procedural surface relief for glass styles that need more than a tint. */
export const GLASS_SURFACE_PATTERNS: Readonly<Record<string, SwatchPatternId>> = {
  glass_ribbed_fluted: 'glass_fluted',
  glass_seeded_vintage: 'glass_seeded',
};

// ---------------------------------------------------------------------------
// Art prints for Accent_Canvas on wall frames
// ---------------------------------------------------------------------------
export const ART_PRINT_SWATCHES: SurfaceMaterialSwatch[] = [
  { id: 'art_sunset_hills', label: 'Sunset Hills', channel: 'Accent_', materialClass: 'art', colorHex: '#ffffff', roughness: 0.7, metallic: 0, pattern: 'art_sunset_hills' },
  { id: 'art_abstract_blocks', label: 'Color Blocks', channel: 'Accent_', materialClass: 'art', colorHex: '#ffffff', roughness: 0.7, metallic: 0, pattern: 'art_abstract_blocks' },
  { id: 'art_botanical', label: 'Botanical Study', channel: 'Accent_', materialClass: 'art', colorHex: '#ffffff', roughness: 0.7, metallic: 0, pattern: 'art_botanical' },
  { id: 'art_ocean_waves', label: 'Ocean Waves', channel: 'Accent_', materialClass: 'art', colorHex: '#ffffff', roughness: 0.7, metallic: 0, pattern: 'art_ocean_waves' },
];

// ---------------------------------------------------------------------------
// Electrical faceplates & matching picture-frame finishes
// ---------------------------------------------------------------------------
export const FACEPLATE_FRAME_SWATCHES: SurfaceMaterialSwatch[] = [
  { id: 'plate_aged_brass', label: 'Aged Brass', channel: 'Trim_', materialClass: 'metal', colorHex: '#b8944c', roughness: 0.34, metallic: 0.86 },
  { id: 'plate_matte_black', label: 'Matte Black', channel: 'Trim_', materialClass: 'metal', colorHex: '#232528', roughness: 0.56, metallic: 0.35 },
  { id: 'plate_brushed_nickel', label: 'Brushed Nickel', channel: 'Trim_', materialClass: 'metal', colorHex: '#b5b8bc', roughness: 0.32, metallic: 0.88 },
  { id: 'plate_antique_copper', label: 'Antique Copper', channel: 'Trim_', materialClass: 'metal', colorHex: '#9e6244', roughness: 0.38, metallic: 0.84 },
  { id: 'plate_cream_porcelain', label: 'Cream Porcelain', channel: 'Trim_', materialClass: 'paint', colorHex: '#eae4d7', roughness: 0.28, metallic: 0 },
  { id: 'plate_dark_walnut', label: 'Dark Walnut', channel: 'Trim_', materialClass: 'wood', colorHex: '#4a3222', roughness: 0.52, metallic: 0 },
];

export function glassToFinishSwatch(g: GlassMaterialSwatch): FinishSwatch {
  return {
    id: g.id,
    name: g.label,
    materialClass: 'glass',
    color: g.colorHex,
    roughness: g.roughness,
    metalness: g.metallic,
    opacity: g.opacity,
    pattern: GLASS_SURFACE_PATTERNS[g.id],
  };
}

export function surfaceToFinishSwatch(s: SurfaceMaterialSwatch): FinishSwatch {
  return {
    id: s.id,
    name: s.label,
    materialClass: s.materialClass,
    color: s.colorHex,
    roughness: s.roughness,
    metalness: s.metallic,
    pattern: s.pattern,
  };
}

/** All build swatches, converted for the shared FINISH_PALETTE. */
export const BUILD_FINISH_SWATCHES: readonly FinishSwatch[] = [
  ...WALL_PAINT_SWATCHES.map(surfaceToFinishSwatch),
  ...WALLPAPER_SWATCHES.map(surfaceToFinishSwatch),
  ...SIDING_SWATCHES.map(surfaceToFinishSwatch),
  ...BEAM_TRIM_SWATCHES.map(surfaceToFinishSwatch),
  ...WINDOW_GLASS_SWATCHES.map(glassToFinishSwatch),
  ...ART_PRINT_SWATCHES.map(surfaceToFinishSwatch),
  ...FACEPLATE_FRAME_SWATCHES.map(surfaceToFinishSwatch),
];
