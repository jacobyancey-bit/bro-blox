import { AVATAR_RIG_DIMENSIONS } from './avatarPoseRig';
import type { CharacterAppearance, ModularLoadout, ModularSlotKey } from '../types/character';

export type AvatarSocketId =
  | 'HEAD_TOP'
  | 'FACE'
  | 'HAIR'
  | 'NECK'
  | 'TORSO_INNER'
  | 'TORSO_OUTER'
  | 'BOTTOM'
  | 'SHOES'
  | 'BACK'
  | 'HIP_BELT';

export type AvatarSocketParent = 'head' | 'torso' | 'shin' | 'ankle' | 'wrist';

/** Articulated limb FK pivot positions (parent-local, feet) derived from AVATAR_RIG_DIMENSIONS. */
export const AVATAR_LIMB_PIVOTS = {
  shoulderL: [-AVATAR_RIG_DIMENSIONS.shoulderHalfSpreadX, AVATAR_RIG_DIMENSIONS.shoulderY, 0] as const,
  shoulderR: [AVATAR_RIG_DIMENSIONS.shoulderHalfSpreadX, AVATAR_RIG_DIMENSIONS.shoulderY, 0] as const,
  elbow: [0, -AVATAR_RIG_DIMENSIONS.armLength * 0.5, 0] as const,
  wrist: [0, -AVATAR_RIG_DIMENSIONS.armLength * 0.5, 0] as const,
  heldItemSocket: [0, -0.08, 0.22] as const,
  hipL: [-AVATAR_RIG_DIMENSIONS.hipHalfSpreadX, AVATAR_RIG_DIMENSIONS.hipY, 0] as const,
  hipR: [AVATAR_RIG_DIMENSIONS.hipHalfSpreadX, AVATAR_RIG_DIMENSIONS.hipY, 0] as const,
  knee: [0, -AVATAR_RIG_DIMENSIONS.thighLength, 0] as const,
  ankle: [0, -AVATAR_RIG_DIMENSIONS.shinLength, 0] as const,
} as const;

/**
 * Strict radial layer offsets (in feet) so layered garments never z-fight or clip:
 * SKIN < TORSO_INNER < BOTTOM < TORSO_OUTER < HIP_BELT.
 */
export const AVATAR_LAYER_OFFSET = {
  SKIN: 0.0,
  TORSO_INNER: 0.012,
  BOTTOM: 0.028,
  TORSO_OUTER: 0.048,
  HIP_BELT: 0.072,
} as const;

export interface AvatarSocketSpec {
  id: AvatarSocketId;
  slot: ModularSlotKey;
  parent: AvatarSocketParent;
  position: readonly [number, number, number];
  /** Radial clearance offset over the base body surface (feet) */
  layerOffset: number;
}

const D = AVATAR_RIG_DIMENSIONS;
const torsoHalfDepth = D.torsoRadius * D.torsoScaleZ;

/**
 * Named anchor sockets derived directly from AVATAR_RIG_DIMENSIONS.
 * Rescaling the body updates every garment, belt, shoe, and accessory socket automatically.
 */
export const AVATAR_SOCKETS: Record<AvatarSocketId, AvatarSocketSpec> = {
  HEAD_TOP: {
    id: 'HEAD_TOP',
    slot: 'headTop',
    parent: 'head',
    position: [0, 0.56, 0.04],
    layerOffset: 0.014,
  },
  FACE: {
    id: 'FACE',
    slot: 'face',
    parent: 'head',
    position: [0, 0.06, 0.56],
    layerOffset: 0.01,
  },
  HAIR: {
    id: 'HAIR',
    slot: 'hair',
    parent: 'head',
    position: [0, 0.04, -0.05],
    layerOffset: 0.022,
  },
  NECK: {
    id: 'NECK',
    slot: 'neck',
    parent: 'torso',
    position: [0, D.collarY, 0.02],
    layerOffset: AVATAR_LAYER_OFFSET.TORSO_OUTER,
  },
  TORSO_INNER: {
    id: 'TORSO_INNER',
    slot: 'top',
    parent: 'torso',
    position: [0, D.torsoCenterY, 0],
    layerOffset: AVATAR_LAYER_OFFSET.TORSO_INNER,
  },
  TORSO_OUTER: {
    id: 'TORSO_OUTER',
    slot: 'outer',
    parent: 'torso',
    position: [0, D.torsoCenterY, 0],
    layerOffset: AVATAR_LAYER_OFFSET.TORSO_OUTER,
  },
  BOTTOM: {
    id: 'BOTTOM',
    slot: 'bottom',
    parent: 'torso',
    position: [0, D.hipY, 0],
    layerOffset: AVATAR_LAYER_OFFSET.BOTTOM,
  },
  SHOES: {
    id: 'SHOES',
    slot: 'shoes',
    parent: 'shin',
    position: [0, -D.shinLength, 0.08],
    layerOffset: 0.02,
  },
  BACK: {
    id: 'BACK',
    slot: 'back',
    parent: 'torso',
    position: [0, D.torsoCenterY + 0.06, -(torsoHalfDepth + 0.1)],
    layerOffset: AVATAR_LAYER_OFFSET.TORSO_OUTER,
  },
  HIP_BELT: {
    id: 'HIP_BELT',
    slot: 'belt',
    parent: 'torso',
    position: [0, D.waistY, 0],
    layerOffset: AVATAR_LAYER_OFFSET.HIP_BELT,
  },
};

export const AVATAR_SOCKET_LIST: readonly AvatarSocketSpec[] = Object.values(AVATAR_SOCKETS);

/**
 * Resolves a complete, flat ModularLoadout dictionary from any CharacterAppearance,
 * preserving full backwards compatibility with existing saves and all 14 town NPCs.
 */
export function resolveModularLoadout(appearance: CharacterAppearance): ModularLoadout {
  const m = appearance.modularLoadout;
  const legacyOuter =
    appearance.layerItem && appearance.layerItem !== 'none' && appearance.layerItem !== 'scarf'
      ? appearance.layerItem
      : appearance.outfitStyle === 'overalls' ||
        appearance.outfitStyle === 'hoodie' ||
        appearance.outfitStyle === 'raincoat' ||
        appearance.outfitStyle === 'blazer'
      ? appearance.outfitStyle
      : 'none';

  const legacyBottom =
    appearance.outfitStyle === 'sundress'
      ? 'skirt'
      : appearance.outfitStyle === 'gown'
      ? 'gown_skirt'
      : 'jeans';

  const legacyHeadTop =
    appearance.accessory && appearance.accessory !== 'none' && appearance.accessory !== 'glasses'
      ? appearance.accessory
      : 'none';

  const legacyFace = appearance.accessory === 'glasses' ? 'glasses' : 'none';
  const legacyNeck = appearance.layerItem === 'scarf' ? 'scarf' : 'none';

  return {
    hair: m?.hair ?? { itemId: appearance.hairStyle, color: appearance.hairColor },
    headTop: m?.headTop ?? { itemId: legacyHeadTop, color: '#ec7f97' },
    face: m?.face ?? { itemId: legacyFace, color: '#3c2f2f' },
    neck: m?.neck ?? { itemId: legacyNeck, color: appearance.shoeColor },
    top: m?.top ?? {
      itemId: appearance.outfitStyle === 'pajamas' ? 'pajamas' : 'crewneck',
      color: appearance.topColor,
    },
    outer: m?.outer ?? {
      itemId: legacyOuter,
      color:
        legacyOuter === 'overalls'
          ? appearance.bottomColor
          : legacyOuter === 'vest' || legacyOuter === 'capelet' || legacyOuter === 'shawl' || legacyOuter === 'apron'
          ? appearance.shoeColor
          : appearance.topColor,
    },
    bottom: m?.bottom ?? { itemId: legacyBottom, color: appearance.bottomColor },
    shoes: m?.shoes ?? { itemId: 'sneakers', color: appearance.shoeColor },
    back: m?.back ?? { itemId: appearance.backItem ?? 'none', color: appearance.bottomColor },
    belt: m?.belt ?? { itemId: appearance.hasToolbelt ? 'toolbelt' : 'none', color: '#8a5630' },
  };
}
