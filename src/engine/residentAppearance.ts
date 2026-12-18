import type {
  AccessoryId,
  CharacterAppearance,
  HairStyleId,
  OutfitStyleId,
} from '../types/character';
import type { BrowStyleId, EyeStyleId, MouthStyleId } from '../types/appearanceV2';
import type { BiomeResidentDef } from '../data/biomeResidents';

interface ResidentStylePreset {
  hairStyle: HairStyleId;
  outfitStyle: OutfitStyleId;
  eyeStyle: EyeStyleId;
  browStyle: BrowStyleId;
  mouthStyle: MouthStyleId;
  eyeColor: string;
  accessory: AccessoryId;
  hasToolbelt: boolean;
  hasBlush: boolean;
  hasFreckles: boolean;
}

export const RESIDENT_STYLE_BY_ID: Record<string, ResidentStylePreset> = {
  'res-clara': {
    hairStyle: 'ponytail',
    outfitStyle: 'overalls',
    eyeStyle: 'cozy_round',
    browStyle: 'cheerful_lift',
    mouthStyle: 'warm_smile',
    eyeColor: '#3b6ea5',
    accessory: 'hardhat',
    hasToolbelt: true,
    hasBlush: true,
    hasFreckles: true,
  },
  'res-barnaby': {
    hairStyle: 'short',
    outfitStyle: 'overalls',
    eyeStyle: 'sleepy_warm',
    browStyle: 'soft_arc',
    mouthStyle: 'cozy_grin',
    eyeColor: '#3b2c22',
    accessory: 'none',
    hasToolbelt: true,
    hasBlush: true,
    hasFreckles: false,
  },
  'res-coral': {
    hairStyle: 'long',
    outfitStyle: 'blazer',
    eyeStyle: 'sparkle_oval',
    browStyle: 'cheerful_lift',
    mouthStyle: 'cozy_grin',
    eyeColor: '#3e7b58',
    accessory: 'none',
    hasToolbelt: false,
    hasBlush: true,
    hasFreckles: true,
  },
  'res-finn': {
    hairStyle: 'short',
    outfitStyle: 'raincoat',
    eyeStyle: 'gentle_arch',
    browStyle: 'soft_arc',
    mouthStyle: 'warm_smile',
    eyeColor: '#3b2c22',
    accessory: 'none',
    hasToolbelt: false,
    hasBlush: true,
    hasFreckles: false,
  },
  'res-hannah': {
    hairStyle: 'bob',
    outfitStyle: 'sundress',
    eyeStyle: 'cozy_round',
    browStyle: 'soft_arc',
    mouthStyle: 'warm_smile',
    eyeColor: '#7a5c32',
    accessory: 'sunhat',
    hasToolbelt: false,
    hasBlush: true,
    hasFreckles: true,
  },
  'res-clover': {
    hairStyle: 'bun',
    outfitStyle: 'overalls',
    eyeStyle: 'sparkle_oval',
    browStyle: 'cheerful_lift',
    mouthStyle: 'warm_smile',
    eyeColor: '#6c5296',
    accessory: 'flowercrown',
    hasToolbelt: false,
    hasBlush: true,
    hasFreckles: false,
  },
  'res-tenzin': {
    hairStyle: 'braids',
    outfitStyle: 'hoodie',
    eyeStyle: 'cozy_round',
    browStyle: 'straight_neat',
    mouthStyle: 'warm_smile',
    eyeColor: '#3b6ea5',
    accessory: 'none',
    hasToolbelt: false,
    hasBlush: true,
    hasFreckles: false,
  },
  'res-koda': {
    hairStyle: 'short',
    outfitStyle: 'hoodie',
    eyeStyle: 'sleepy_warm',
    browStyle: 'straight_neat',
    mouthStyle: 'calm_neutral',
    eyeColor: '#b8762a',
    accessory: 'none',
    hasToolbelt: true,
    hasBlush: false,
    hasFreckles: false,
  },
  'res-maren': {
    hairStyle: 'spacebuns',
    outfitStyle: 'raincoat',
    eyeStyle: 'sparkle_oval',
    browStyle: 'cheerful_lift',
    mouthStyle: 'cozy_grin',
    eyeColor: '#3e7b58',
    accessory: 'beret',
    hasToolbelt: false,
    hasBlush: true,
    hasFreckles: true,
  },
  'res-soren': {
    hairStyle: 'short',
    outfitStyle: 'blazer',
    eyeStyle: 'cozy_round',
    browStyle: 'straight_neat',
    mouthStyle: 'calm_neutral',
    eyeColor: '#b8762a',
    accessory: 'glasses',
    hasToolbelt: false,
    hasBlush: false,
    hasFreckles: false,
  },
  'res-rowan': {
    hairStyle: 'curly',
    outfitStyle: 'casual',
    eyeStyle: 'cozy_round',
    browStyle: 'soft_arc',
    mouthStyle: 'warm_smile',
    eyeColor: '#3b2c22',
    accessory: 'none',
    hasToolbelt: true,
    hasBlush: false,
    hasFreckles: false,
  },
  'res-bramble': {
    hairStyle: 'ponytail',
    outfitStyle: 'casual',
    eyeStyle: 'sparkle_oval',
    browStyle: 'cheerful_lift',
    mouthStyle: 'cozy_grin',
    eyeColor: '#b8762a',
    accessory: 'none',
    hasToolbelt: false,
    hasBlush: true,
    hasFreckles: false,
  },
  'res-lyra': {
    hairStyle: 'long',
    outfitStyle: 'blazer',
    eyeStyle: 'cozy_round',
    browStyle: 'straight_neat',
    mouthStyle: 'warm_smile',
    eyeColor: '#6c5296',
    accessory: 'crown',
    hasToolbelt: false,
    hasBlush: true,
    hasFreckles: false,
  },
  'res-sylvi': {
    hairStyle: 'bob',
    outfitStyle: 'gown',
    eyeStyle: 'gentle_arch',
    browStyle: 'soft_arc',
    mouthStyle: 'warm_smile',
    eyeColor: '#3e7b58',
    accessory: 'flowercrown',
    hasToolbelt: false,
    hasBlush: true,
    hasFreckles: false,
  },
};

const FALLBACK_PRESET: ResidentStylePreset = {
  hairStyle: 'bob',
  outfitStyle: 'casual',
  eyeStyle: 'cozy_round',
  browStyle: 'soft_arc',
  mouthStyle: 'warm_smile',
  eyeColor: '#3b2c22',
  accessory: 'none',
  hasToolbelt: false,
  hasBlush: true,
  hasFreckles: false,
};

/**
 * Builds a unified CozyAvatar v2 CharacterAppearance for any of the 14 Town & Biome Residents.
 */
export function buildResidentAppearance(resident: BiomeResidentDef): CharacterAppearance {
  const preset = RESIDENT_STYLE_BY_ID[resident.id] ?? FALLBACK_PRESET;
  return {
    name: resident.name,
    animatedModelId: 'custom',
    skinTone: resident.palette.skinTone,
    hairColor: resident.palette.hairColor,
    topColor: resident.palette.topColor,
    bottomColor: resident.palette.bottomColor,
    shoeColor: resident.palette.shoeColor,
    hairStyle: preset.hairStyle,
    outfitStyle: preset.outfitStyle,
    eyeStyle: preset.eyeStyle,
    browStyle: preset.browStyle,
    mouthStyle: preset.mouthStyle,
    eyeColor: preset.eyeColor,
    hasBlush: preset.hasBlush,
    hasFreckles: preset.hasFreckles,
    accessory: preset.accessory,
    backItem: 'none',
    hasToolbelt: preset.hasToolbelt,
  };
}
