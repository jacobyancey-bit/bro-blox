import {
  APPEARANCE_SCHEMA_VERSION,
  DEFAULT_APPEARANCE_V2,
  type AppearanceV2,
  type BodyTypeId,
  type BottomPartId,
  type ShoePartId,
  type TopPartId,
} from '../types/appearanceV2';
import type { CharacterAppearance, OutfitStyleId } from '../types/character';

const OUTFIT_STYLE_TO_PARTS: Record<
  OutfitStyleId,
  { topId: TopPartId; bottomId: BottomPartId; shoeId: ShoePartId }
> = {
  casual: { topId: 'tee_casual', bottomId: 'jeans_casual', shoeId: 'sneakers' },
  overalls: { topId: 'overalls_bib', bottomId: 'overalls_pants', shoeId: 'work_boots' },
  hoodie: { topId: 'hoodie_cozy', bottomId: 'sweatpants', shoeId: 'sneakers' },
  pajamas: { topId: 'pajama_top', bottomId: 'pajama_pants', shoeId: 'slippers' },
  sundress: { topId: 'cardigan_top', bottomId: 'sundress_skirt', shoeId: 'loafers' },
  raincoat: { topId: 'raincoat_top', bottomId: 'rain_trousers', shoeId: 'rain_boots' },
  blazer: { topId: 'architect_blazer', bottomId: 'tailored_slacks', shoeId: 'loafers' },
  gown: { topId: 'starlight_bodice', bottomId: 'gown_skirt', shoeId: 'loafers' },
};

const TOP_TO_LEGACY_OUTFIT: Record<TopPartId, OutfitStyleId> = {
  tee_casual: 'casual',
  overalls_bib: 'overalls',
  hoodie_cozy: 'hoodie',
  pajama_top: 'pajamas',
  cardigan_top: 'sundress',
  raincoat_top: 'raincoat',
  architect_blazer: 'blazer',
  starlight_bodice: 'gown',
};

function inferBodyTypeFromLegacyModel(modelId?: string): BodyTypeId {
  if (!modelId) return DEFAULT_APPEARANCE_V2.bodyType;
  const low = modelId.toLowerCase();
  if (low === 'universal_teen') return 'teen';
  if (low.includes('male') && !low.includes('female')) {
    return 'regular_male';
  }
  return 'regular_female';
}

export function isModularRigModelId(modelId?: string): boolean {
  if (!modelId) return false;
  return modelId.startsWith('universal_');
}

export function isAppearanceV2(val: unknown): val is AppearanceV2 {
  return (
    typeof val === 'object' &&
    val !== null &&
    (val as { version?: unknown }).version === APPEARANCE_SCHEMA_VERSION
  );
}

/**
 * Lossless migration from legacy v1 CharacterAppearance (or partial v2 save) to AppearanceV2.
 * Never throws or drops player colors, hair, accessories, or toolbelt state.
 */
export function migrateAppearanceV1ToV2(
  input: Partial<CharacterAppearance> | Partial<AppearanceV2> | null | undefined
): AppearanceV2 {
  if (!input || typeof input !== 'object') {
    return structuredClone(DEFAULT_APPEARANCE_V2);
  }

  if (isAppearanceV2(input)) {
    return {
      ...DEFAULT_APPEARANCE_V2,
      ...input,
      version: APPEARANCE_SCHEMA_VERSION,
      face: {
        ...DEFAULT_APPEARANCE_V2.face,
        ...(input.face ?? {}),
      },
      outfit: {
        ...DEFAULT_APPEARANCE_V2.outfit,
        ...(input.outfit ?? {}),
      },
    };
  }

  const v1 = input as Partial<CharacterAppearance>;
  const outfitParts =
    (v1.outfitStyle && OUTFIT_STYLE_TO_PARTS[v1.outfitStyle]) ??
    OUTFIT_STYLE_TO_PARTS.overalls;

  return {
    version: APPEARANCE_SCHEMA_VERSION,
    name: typeof v1.name === 'string' && v1.name.trim() ? v1.name : DEFAULT_APPEARANCE_V2.name,
    bodyType: inferBodyTypeFromLegacyModel(v1.animatedModelId),
    skinTone: v1.skinTone ?? DEFAULT_APPEARANCE_V2.skinTone,
    hairStyle: v1.hairStyle ?? DEFAULT_APPEARANCE_V2.hairStyle,
    hairColor: v1.hairColor ?? DEFAULT_APPEARANCE_V2.hairColor,
    face: {
      eyeStyle: v1.eyeStyle ?? DEFAULT_APPEARANCE_V2.face.eyeStyle,
      eyeColor: v1.eyeColor ?? DEFAULT_APPEARANCE_V2.face.eyeColor,
      browStyle: v1.browStyle ?? DEFAULT_APPEARANCE_V2.face.browStyle,
      mouthStyle: v1.mouthStyle ?? DEFAULT_APPEARANCE_V2.face.mouthStyle,
      hasBlush: v1.hasBlush ?? DEFAULT_APPEARANCE_V2.face.hasBlush,
      hasFreckles: v1.hasFreckles ?? DEFAULT_APPEARANCE_V2.face.hasFreckles,
    },
    outfit: {
      topId: outfitParts.topId,
      bottomId: outfitParts.bottomId,
      shoeId: outfitParts.shoeId,
      primaryColor: v1.topColor ?? DEFAULT_APPEARANCE_V2.outfit.primaryColor,
      secondaryColor: v1.bottomColor ?? DEFAULT_APPEARANCE_V2.outfit.secondaryColor,
      accentColor: v1.shoeColor ?? DEFAULT_APPEARANCE_V2.outfit.accentColor,
    },
    accessory: v1.accessory ?? DEFAULT_APPEARANCE_V2.accessory,
    backItem: v1.backItem ?? DEFAULT_APPEARANCE_V2.backItem,
    hasToolbelt: v1.hasToolbelt ?? DEFAULT_APPEARANCE_V2.hasToolbelt,
  };
}

/**
 * Compatibility bridge converting AppearanceV2 back to legacy CharacterAppearance
 * while components transition to the new modular rig.
 */
export function appearanceV2ToLegacyV1(v2: AppearanceV2): CharacterAppearance {
  return {
    name: v2.name,
    animatedModelId: v2.bodyType === 'regular_male' ? 'Casual_Male' : 'Casual_Female',
    skinTone: v2.skinTone,
    eyeColor: v2.face.eyeColor,
    eyeStyle: v2.face.eyeStyle,
    browStyle: v2.face.browStyle,
    mouthStyle: v2.face.mouthStyle,
    hasBlush: v2.face.hasBlush,
    hasFreckles: v2.face.hasFreckles,
    hairStyle: v2.hairStyle,
    hairColor: v2.hairColor,
    outfitStyle: TOP_TO_LEGACY_OUTFIT[v2.outfit.topId] ?? 'overalls',
    topColor: v2.outfit.primaryColor,
    bottomColor: v2.outfit.secondaryColor,
    shoeColor: v2.outfit.accentColor,
    accessory: v2.accessory,
    backItem: v2.backItem,
    hasToolbelt: v2.hasToolbelt,
  };
}
