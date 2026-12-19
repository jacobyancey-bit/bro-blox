import type { FlooringId, SlabCellKind } from '../types/houseGrid';
import type { GridRegion } from '../engine/houseGrid';

export type FlooringPattern = 'planks' | 'tile' | 'carpet' | 'deck' | 'concrete' | 'pavers';

export interface FlooringDef {
  id: FlooringId;
  name: string;
  emoji: string;
  pattern: FlooringPattern;
  /** Base and accent colours used by the procedural texture. */
  color: string;
  accent: string;
  /** Size of one full texture repeat, in feet (texture is world-aligned). */
  patternFt: number;
  roughness: number;
  starsPerSqFt: number;
  wetSafe: boolean;
  outdoorSafe: boolean;
}

export const FLOORING_CATALOG: Record<FlooringId, FlooringDef> = {
  hardwood_oak: {
    id: 'hardwood_oak', name: 'Warm Oak Hardwood', emoji: '🪵', pattern: 'planks',
    color: '#b9824f', accent: '#8f5f36', patternFt: 4, roughness: 0.64,
    starsPerSqFt: 0.5, wetSafe: false, outdoorSafe: false,
  },
  hardwood_walnut: {
    id: 'hardwood_walnut', name: 'Dark Walnut Hardwood', emoji: '🌰', pattern: 'planks',
    color: '#6b4429', accent: '#4a2d1a', patternFt: 4, roughness: 0.6,
    starsPerSqFt: 0.75, wetSafe: false, outdoorSafe: false,
  },
  lvp_greige: {
    id: 'lvp_greige', name: 'Greige Luxury Vinyl Plank', emoji: '🧱', pattern: 'planks',
    color: '#b8ab98', accent: '#9a8c78', patternFt: 4, roughness: 0.55,
    starsPerSqFt: 0.4, wetSafe: true, outdoorSafe: false,
  },
  tile_white: {
    id: 'tile_white', name: 'White Ceramic Tile (1′)', emoji: '⬜', pattern: 'tile',
    color: '#eeeae2', accent: '#b9b3a8', patternFt: 1, roughness: 0.35,
    starsPerSqFt: 0.6, wetSafe: true, outdoorSafe: false,
  },
  tile_slate: {
    id: 'tile_slate', name: 'Slate Tile (2′)', emoji: '⬛', pattern: 'tile',
    color: '#5d6266', accent: '#3d4144', patternFt: 2, roughness: 0.7,
    starsPerSqFt: 0.8, wetSafe: true, outdoorSafe: true,
  },
  carpet_cream: {
    id: 'carpet_cream', name: 'Cream Plush Carpet', emoji: '🧶', pattern: 'carpet',
    color: '#e3d6c0', accent: '#d2c3a9', patternFt: 2, roughness: 0.95,
    starsPerSqFt: 0.35, wetSafe: false, outdoorSafe: false,
  },
  porch_decking: {
    id: 'porch_decking', name: 'Cedar Porch Decking', emoji: '🪜', pattern: 'deck',
    color: '#a5643a', accent: '#6e3f22', patternFt: 4, roughness: 0.8,
    starsPerSqFt: 0.45, wetSafe: true, outdoorSafe: true,
  },
  polished_concrete: {
    id: 'polished_concrete', name: 'Polished Concrete', emoji: '🩶', pattern: 'concrete',
    color: '#a9a8a3', accent: '#8d8c87', patternFt: 4, roughness: 0.3,
    starsPerSqFt: 0.2, wetSafe: true, outdoorSafe: true,
  },
  brick_pavers: {
    id: 'brick_pavers', name: 'Brick Pavers', emoji: '🧱', pattern: 'pavers',
    color: '#a4513a', accent: '#d8cbb6', patternFt: 2, roughness: 0.85,
    starsPerSqFt: 0.55, wetSafe: true, outdoorSafe: true,
  },
};

export const FLOORING_ORDER: FlooringId[] = [
  'hardwood_oak', 'hardwood_walnut', 'lvp_greige', 'tile_white', 'tile_slate',
  'carpet_cream', 'porch_decking', 'polished_concrete', 'brick_pavers',
];

// ── Auto-add rules ────────────────────────────────────────────────────────
// Evaluated top to bottom for every concrete square that has no manual
// flooring. First enabled rule that matches wins. Players can switch rules
// off or swap the flooring a rule lays down; manual squares are never touched.

export interface AutoRuleContext {
  kind: SlabCellKind;
  region: GridRegion;
  /** Furniture types standing inside this square's room. */
  roomItems: Set<string>;
}

export interface AutoFloorRule {
  id: string;
  label: string;
  description: string;
  defaultFlooring: FlooringId;
  matches: (ctx: AutoRuleContext) => boolean;
}

const BATH_ITEMS = ['bathtub', 'shower', 'toilet', 'bsink', 'clawfootmini', 'washer'];
const KITCHEN_ITEMS = ['stove', 'fridge', 'counter', 'compactkitchen'];
const BED_ITEMS = ['bed', 'twinbed', 'bunkbed', 'daybed', 'murphybed'];
const hasAny = (set: Set<string>, list: string[]) => list.some((t) => set.has(t));
// Room rules are exclusive: a studio with a bed, a stove and a toilet in one open room is not a
// bathroom. Mixed rooms fall through to the general indoor rule (hardwood).
const isBath = (s: Set<string>) => hasAny(s, BATH_ITEMS) && !hasAny(s, BED_ITEMS) && !hasAny(s, KITCHEN_ITEMS);
const isKitchen = (s: Set<string>) => hasAny(s, KITCHEN_ITEMS) && !hasAny(s, BED_ITEMS);
const isBedroom = (s: Set<string>) => hasAny(s, BED_ITEMS) && !hasAny(s, BATH_ITEMS) && !hasAny(s, KITCHEN_ITEMS);

export const AUTO_FLOOR_RULES: AutoFloorRule[] = [
  {
    id: 'porch-decking',
    label: 'Porch → decking',
    description: 'Open porch squares get weather-proof decking.',
    defaultFlooring: 'porch_decking',
    matches: ({ kind, region }) => kind === 'porch' && !region.enclosed,
  },
  {
    id: 'bath-tile',
    label: 'Bathroom → tile',
    description: 'A walled room with a tub, shower, toilet, sink or washer (and no bed or stove) gets waterproof tile.',
    defaultFlooring: 'tile_white',
    matches: ({ region, roomItems }) => region.enclosed && isBath(roomItems),
  },
  {
    id: 'kitchen-lvp',
    label: 'Kitchen → vinyl plank',
    description: 'A walled room with a stove, fridge or counter (and no bed) gets water-resistant plank.',
    defaultFlooring: 'lvp_greige',
    matches: ({ region, roomItems }) => region.enclosed && isKitchen(roomItems),
  },
  {
    id: 'bedroom-carpet',
    label: 'Bedroom → carpet',
    description: 'A walled room with a bed (and no bath or kitchen fixtures) gets soft carpet.',
    defaultFlooring: 'carpet_cream',
    matches: ({ region, roomItems }) => region.enclosed && isBedroom(roomItems),
  },
  {
    id: 'interior-hardwood',
    label: 'Any indoor room → hardwood',
    description: 'Every other fully walled room, including mixed studio rooms, gets warm hardwood.',
    defaultFlooring: 'hardwood_oak',
    matches: ({ region }) => region.enclosed,
  },
  {
    id: 'open-slab-pavers',
    label: 'Open slab → pavers (off by default)',
    description: 'Concrete squares outside any walled room become a patio.',
    defaultFlooring: 'brick_pavers',
    matches: ({ kind, region }) => kind === 'slab' && !region.enclosed,
  },
];
