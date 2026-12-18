import type { AccessoryId, BackItemId, CheekDecalId, HairStyleId } from './character';

export const APPEARANCE_SCHEMA_VERSION = 2 as const;

export type BodyTypeId = 'regular_female' | 'regular_male' | 'teen';

export type EyeStyleId = 'cozy_round' | 'sparkle_oval' | 'gentle_arch' | 'sleepy_warm';
export type BrowStyleId = 'soft_arc' | 'straight_neat' | 'cheerful_lift';
export type MouthStyleId = 'warm_smile' | 'cozy_grin' | 'calm_neutral' | 'surprised_o';

export type TopPartId =
  | 'tee_casual'
  | 'overalls_bib'
  | 'hoodie_cozy'
  | 'pajama_top'
  | 'cardigan_top'
  | 'raincoat_top'
  | 'architect_blazer'
  | 'starlight_bodice';

export type BottomPartId =
  | 'jeans_casual'
  | 'overalls_pants'
  | 'sweatpants'
  | 'pajama_pants'
  | 'sundress_skirt'
  | 'rain_trousers'
  | 'tailored_slacks'
  | 'gown_skirt';

export type ShoePartId = 'sneakers' | 'work_boots' | 'slippers' | 'rain_boots' | 'loafers';

export interface FaceAppearanceV2 {
  eyeStyle: EyeStyleId;
  eyeColor: string;
  browStyle: BrowStyleId;
  mouthStyle: MouthStyleId;
  hasBlush: boolean;
  hasFreckles: boolean;
  hasLashes?: boolean;
  cheekDecal?: CheekDecalId;
  lipColor?: string;
}

export interface OutfitAppearanceV2 {
  topId: TopPartId;
  bottomId: BottomPartId;
  shoeId: ShoePartId;
  /** Primary clothing tint (top / dress bodice) */
  primaryColor: string;
  /** Secondary clothing tint (bottoms / overalls) */
  secondaryColor: string;
  /** Accent tint (shoes / trim / belt) */
  accentColor: string;
}

/**
 * Versioned v2 Character Appearance schema — shared across the Player Avatar,
 * Character Studio, Save Files, and all 14 Town & Biome Residents.
 */
export interface AppearanceV2 {
  version: typeof APPEARANCE_SCHEMA_VERSION;
  name: string;
  bodyType: BodyTypeId;
  skinTone: string;
  hairStyle: HairStyleId;
  hairColor: string;
  face: FaceAppearanceV2;
  outfit: OutfitAppearanceV2;
  accessory: AccessoryId;
  backItem: BackItemId;
  hasToolbelt: boolean;
}

export const BODY_TYPES: { id: BodyTypeId; label: string }[] = [
  { id: 'regular_female', label: 'Classic A' },
  { id: 'regular_male', label: 'Classic B' },
  { id: 'teen', label: 'Petite' },
];

export const EYE_STYLES: { id: EyeStyleId; label: string }[] = [
  { id: 'cozy_round', label: 'Cozy Round' },
  { id: 'sparkle_oval', label: 'Sparkle Oval' },
  { id: 'gentle_arch', label: 'Gentle Happy' },
  { id: 'sleepy_warm', label: 'Warm Relaxed' },
];

export const BROW_STYLES: { id: BrowStyleId; label: string }[] = [
  { id: 'soft_arc', label: 'Soft Arc' },
  { id: 'straight_neat', label: 'Neat Straight' },
  { id: 'cheerful_lift', label: 'Cheerful Lift' },
];

export const MOUTH_STYLES: { id: MouthStyleId; label: string }[] = [
  { id: 'warm_smile', label: 'Warm Smile' },
  { id: 'cozy_grin', label: 'Cozy Grin' },
  { id: 'calm_neutral', label: 'Calm' },
  { id: 'surprised_o', label: 'Surprised' },
];

export const DEFAULT_APPEARANCE_V2: AppearanceV2 = {
  version: APPEARANCE_SCHEMA_VERSION,
  name: 'Architect',
  bodyType: 'regular_female',
  skinTone: '#f3cfb3',
  hairStyle: 'ponytail',
  hairColor: '#5c3c28',
  face: {
    eyeStyle: 'cozy_round',
    eyeColor: '#3b2c22',
    browStyle: 'soft_arc',
    mouthStyle: 'warm_smile',
    hasBlush: true,
    hasFreckles: false,
  },
  outfit: {
    topId: 'overalls_bib',
    bottomId: 'overalls_pants',
    shoeId: 'work_boots',
    primaryColor: '#f7efe3',
    secondaryColor: '#5b7fa6',
    accentColor: '#d98a6c',
  },
  accessory: 'bow',
  backItem: 'none',
  hasToolbelt: true,
};
