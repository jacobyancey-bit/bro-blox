import { BUILD_FINISH_SWATCHES } from '../materials/buildSwatches';

export type FinishMaterialClass =
  | 'paint'
  | 'wood'
  | 'metal'
  | 'glass'
  | 'stone'
  | 'fabric'
  | 'auto'
  | 'wallpaper'
  | 'siding'
  | 'art';

/** Procedural texture applied on top of a swatch's color (see engine/swatchPatternTextures.ts). */
export type SwatchPatternId =
  | 'glass_fluted'
  | 'glass_seeded'
  | 'wallpaper_stripe'
  | 'wallpaper_floral'
  | 'wallpaper_lattice'
  | 'wallpaper_gingham'
  | 'siding_clapboard'
  | 'siding_shingle'
  | 'art_sunset_hills'
  | 'art_abstract_blocks'
  | 'art_botanical'
  | 'art_ocean_waves';

export interface FinishSwatch {
  id: string;
  name: string;
  materialClass: FinishMaterialClass;
  color: string;
  roughness: number;
  metalness: number;
  /** Opacity < 1 for architectural glass finishes */
  opacity?: number;
  /** Optional procedural pattern (wallpaper print, siding laps, fluted/seeded glass, art print) */
  pattern?: SwatchPatternId;
}

/**
 * Shared PBR Finish Palette for Hearth & Beam's Structural Assembly System.
 * Every structural slot (carcass, door, countertop, hardware, glass, trim) can independently
 * pick any compatible swatch without requiring separate .glb exports.
 */
export const FINISH_PALETTE: readonly FinishSwatch[] = [
  // --- Painted Finishes (Matte / Satin) ---
  { id: 'paint_cream', name: 'Warm Cream', materialClass: 'paint', color: '#f2eadc', roughness: 0.78, metalness: 0.0 },
  { id: 'paint_white', name: 'Pure White', materialClass: 'paint', color: '#f8f7f4', roughness: 0.72, metalness: 0.0 },
  { id: 'paint_sage', name: 'Cottage Sage', materialClass: 'paint', color: '#7d9b85', roughness: 0.74, metalness: 0.0 },
  { id: 'paint_navy', name: 'Coastal Navy', materialClass: 'paint', color: '#2f455c', roughness: 0.72, metalness: 0.0 },
  { id: 'paint_terracotta', name: 'Terracotta', materialClass: 'paint', color: '#c27057', roughness: 0.80, metalness: 0.0 },
  { id: 'paint_rose', name: 'Dusty Rose', materialClass: 'paint', color: '#c9938e', roughness: 0.76, metalness: 0.0 },
  { id: 'paint_butter', name: 'Butter Yellow', materialClass: 'paint', color: '#e6c97a', roughness: 0.74, metalness: 0.0 },
  { id: 'paint_charcoal', name: 'Matte Charcoal', materialClass: 'paint', color: '#35393e', roughness: 0.76, metalness: 0.02 },

  // --- Natural Woods ---
  { id: 'wood_oak', name: 'Warm Oak', materialClass: 'wood', color: '#9c6b43', roughness: 0.64, metalness: 0.0 },
  { id: 'wood_pine', name: 'Honey Pine', materialClass: 'wood', color: '#c69963', roughness: 0.66, metalness: 0.0 },
  { id: 'wood_walnut', name: 'Rich Walnut', materialClass: 'wood', color: '#5c3b28', roughness: 0.58, metalness: 0.0 },
  { id: 'wood_birch', name: 'Bleached Birch', materialClass: 'wood', color: '#dcc5a4', roughness: 0.68, metalness: 0.0 },
  { id: 'wood_cedar', name: 'Red Cedar', materialClass: 'wood', color: '#8f4d32', roughness: 0.70, metalness: 0.0 },
  { id: 'wood_espresso', name: 'Dark Espresso', materialClass: 'wood', color: '#3b2820', roughness: 0.56, metalness: 0.0 },

  // --- Metals (Hardware, Pulls, Knobs, Hinges, Faucets) ---
  { id: 'metal_brass', name: 'Brushed Brass', materialClass: 'metal', color: '#c9a45b', roughness: 0.34, metalness: 0.65 },
  { id: 'metal_black', name: 'Matte Black Iron', materialClass: 'metal', color: '#26282b', roughness: 0.52, metalness: 0.45 },
  { id: 'metal_nickel', name: 'Brushed Nickel', materialClass: 'metal', color: '#b8bec4', roughness: 0.32, metalness: 0.72 },
  { id: 'metal_copper', name: 'Aged Copper', materialClass: 'metal', color: '#b86f4c', roughness: 0.38, metalness: 0.62 },
  { id: 'metal_bronze', name: 'Oil-Rubbed Bronze', materialClass: 'metal', color: '#4a3a2f', roughness: 0.44, metalness: 0.52 },

  // --- Glass & Translucent Inserts ---
  { id: 'glass_frosted', name: 'Frosted Milk Glass', materialClass: 'glass', color: '#eef4f6', roughness: 0.42, metalness: 0.0, opacity: 0.66 },
  { id: 'glass_fluted', name: 'Fluted Ribbed Glass', materialClass: 'glass', color: '#cfe4ec', roughness: 0.28, metalness: 0.02, opacity: 0.52 },
  { id: 'glass_amber', name: 'Warm Amber Glass', materialClass: 'glass', color: '#e6be7c', roughness: 0.18, metalness: 0.02, opacity: 0.48 },

  // --- Stone & Masonry ---
  { id: 'stone_marble', name: 'White Marble', materialClass: 'stone', color: '#eeece8', roughness: 0.32, metalness: 0.0 },
  { id: 'stone_soapstone', name: 'Dark Soapstone', materialClass: 'stone', color: '#42474c', roughness: 0.46, metalness: 0.02 },
  { id: 'stone_granite', name: 'Speckled Granite', materialClass: 'stone', color: '#8f8b84', roughness: 0.42, metalness: 0.04 },
  { id: 'stone_limestone', name: 'Warm Limestone', materialClass: 'stone', color: '#d5c9b6', roughness: 0.74, metalness: 0.0 },

  // --- Fabrics & Leathers (Chairs, Armrests, Cushions, Sofas) ---
  { id: 'fabric_linen', name: 'Oatmeal Linen', materialClass: 'fabric', color: '#e3d8c6', roughness: 0.92, metalness: 0.0 },
  { id: 'fabric_velvet_sage', name: 'Sage Velvet', materialClass: 'fabric', color: '#6b8e78', roughness: 0.86, metalness: 0.0 },
  { id: 'fabric_navy_weave', name: 'Navy Weave', materialClass: 'fabric', color: '#324861', roughness: 0.90, metalness: 0.0 },
  { id: 'fabric_terracotta', name: 'Rust Boucle', materialClass: 'fabric', color: '#bf684f', roughness: 0.92, metalness: 0.0 },
  { id: 'fabric_mustard', name: 'Ochre Tweed', materialClass: 'fabric', color: '#d4a64a', roughness: 0.88, metalness: 0.0 },
  { id: 'fabric_rose', name: 'Blush Velvet', materialClass: 'fabric', color: '#cfa09b', roughness: 0.85, metalness: 0.0 },
  { id: 'leather_cognac', name: 'Cognac Leather', materialClass: 'fabric', color: '#9c5a32', roughness: 0.52, metalness: 0.04 },
  { id: 'leather_espresso', name: 'Espresso Leather', materialClass: 'fabric', color: '#3b2922', roughness: 0.48, metalness: 0.05 },

  // --- Automotive Gloss / Metallic Paints & Tire Rubber ---
  { id: 'auto_cherry', name: 'Cherry Red', materialClass: 'auto', color: '#c43235', roughness: 0.22, metalness: 0.35 },
  { id: 'auto_sky', name: 'Coastal Sky', materialClass: 'auto', color: '#589cc4', roughness: 0.24, metalness: 0.32 },
  { id: 'auto_forest', name: 'British Racing Green', materialClass: 'auto', color: '#2b5440', roughness: 0.24, metalness: 0.34 },
  { id: 'auto_sunflower', name: 'Sunburst Yellow', materialClass: 'auto', color: '#e6b83a', roughness: 0.24, metalness: 0.28 },
  { id: 'auto_pearl', name: 'Pearl White', materialClass: 'auto', color: '#f4f3ef', roughness: 0.20, metalness: 0.25 },
  { id: 'auto_midnight', name: 'Midnight Matte', materialClass: 'auto', color: '#23272e', roughness: 0.48, metalness: 0.22 },
  { id: 'auto_silver', name: 'Metallic Silver', materialClass: 'auto', color: '#bfc5cc', roughness: 0.22, metalness: 0.65 },
  { id: 'glass_smoke', name: 'Smoke Tint', materialClass: 'glass', color: '#36414a', roughness: 0.14, metalness: 0.08, opacity: 0.58 },
  { id: 'glass_limo', name: 'Dark Limo Tint', materialClass: 'glass', color: '#1b2026', roughness: 0.12, metalness: 0.10, opacity: 0.80 },

  // --- Build swatches: wall paint, wallpaper, siding, trim, window glass (incl. glass_clear), art prints ---
  ...BUILD_FINISH_SWATCHES,
];

const BY_ID = new Map<string, FinishSwatch>(FINISH_PALETTE.map((s) => [s.id, s]));

export function getFinishSwatch(id: string | undefined | null): FinishSwatch | undefined {
  if (!id) return undefined;
  return BY_ID.get(id);
}

export function getSwatchesByClasses(classes: readonly FinishMaterialClass[]): FinishSwatch[] {
  const allowed = new Set(classes);
  return FINISH_PALETTE.filter((s) => allowed.has(s.materialClass));
}
