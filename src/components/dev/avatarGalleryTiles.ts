import {
  DEFAULT_CHARACTER,
  LAYER_ITEMS,
  OUTFIT_STYLES,
  type CharacterAppearance,
  type StudioPoseId,
} from '../../types/character';
import type { Pose } from '../../data/interactions';
import { NPC_ROLES, makeNpc } from '../../engine/npcFactory';
import type { HeldOverride } from '../canvas/CozyAvatar';
import { AVATAR_EXPRESSIONS, type AvatarExpression } from '../../engine/avatarExpression';
import {
  DEFAULT_AVATAR_APPEARANCE,
  HAIR_BACKS,
  HAIR_BASES,
  applyAvatarToCharacter,
  type AvatarAppearance,
} from '../../engine/avatarAppearance';
import { HAIR_MODELS, HAIR_MODEL_IDS } from '../../engine/hairModels';

export type GalleryView = 'front' | 'side' | 'back';

export interface GalleryTile {
  /** Stable id, also the PNG file name written by `npm run avatar:snap` */
  id: string;
  label: string;
  group: 'poses' | 'outfits' | 'faces' | 'modular' | 'hairmodels' | 'hands' | 'feet' | 'npcs';
  /** Forced live expression (modular avatar tiles) */
  expression?: AvatarExpression;
  view: GalleryView;
  appearance: CharacterAppearance;
  studioPose?: StudioPoseId;
  gamePose?: { pose: Pose; seated?: boolean; carryKind?: string | null; walkPhase?: number; isMoving?: boolean; isRunning?: boolean };
  held?: HeldOverride;
  /** Scene prop drawn with the avatar (chair under the Sit pose) */
  prop?: 'chair';
  /** Frozen animation time (keeps oscillating poses deterministic) */
  t: number;
}

export const GALLERY_BASE_APPEARANCE: CharacterAppearance = {
  ...DEFAULT_CHARACTER,
  animatedModelId: 'custom',
  hairStyle: 'ponytail',
  outfitStyle: 'casual',
  accessory: 'none',
  backItem: 'none',
  layerItem: 'none',
  fabricPattern: 'solid',
  hasToolbelt: false,
  topColor: '#f2d388',
  bottomColor: '#5b7fa6',
  shoeColor: '#d98a6c',
};

const POSES: {
  id: string;
  label: string;
  studioPose?: StudioPoseId;
  gamePose?: GalleryTile['gamePose'];
  held?: HeldOverride;
  prop?: GalleryTile['prop'];
  t: number;
}[] = [
  { id: 'idle', label: 'Idle', studioPose: 'idle', held: 'none', t: 0 },
  { id: 'walk', label: 'Walk', gamePose: { pose: 'stand', isMoving: true, walkPhase: 1.1 }, held: 'none', t: 0 },
  { id: 'run', label: 'Run', gamePose: { pose: 'stand', isMoving: true, isRunning: true, walkPhase: 1.2 }, held: 'none', t: 0 },
  { id: 'wave', label: 'Wave', studioPose: 'wave', held: 'none', t: 0.4 },
  { id: 'cheer', label: 'Cheer', studioPose: 'cheer', held: 'none', t: 0.3 },
  { id: 'runway', label: 'Runway', studioPose: 'runway', held: 'none', t: 0 },
  { id: 'twirl', label: 'Twirl', studioPose: 'twirl', held: 'none', t: 0.3 },
  { id: 'sit', label: 'Sit', gamePose: { pose: 'sit', seated: true }, held: 'none', prop: 'chair', t: 0 },
  { id: 'carry', label: 'Carry', gamePose: { pose: 'carry', carryKind: null }, held: 'none', t: 0 },
  // t = 0 is the hammer's raised wind-up (max(0, sin) = 0)
  { id: 'hammer', label: 'Hammer', gamePose: { pose: 'hammer' }, held: 'hammer', t: 0 },
];

export const GALLERY_TILES: GalleryTile[] = [
  ...POSES.flatMap((p) =>
    (['front', 'side'] as const).map<GalleryTile>((view) => ({
      id: `pose-${p.id}-${view}`,
      label: `${p.label} · ${view}`,
      group: 'poses',
      view,
      appearance: GALLERY_BASE_APPEARANCE,
      studioPose: p.studioPose,
      gamePose: p.gamePose,
      held: p.held,
      prop: p.prop,
      t: p.t,
    }))
  ),
  ...OUTFIT_STYLES.map<GalleryTile>((o) => {
    const outfitColors: Record<string, string> = {
      overalls: '#f2d388',
      casual: '#e8a87c',
      hoodie: '#6b8e78',
      pajamas: '#b7c9e2',
      sundress: '#f4c2c2',
      raincoat: '#e8c456',
      blazer: '#4f5d75',
      gown: '#6c5b7b',
    };
    return {
      id: `outfit-${o.id}`,
      label: o.label,
      group: 'outfits',
      view: 'front',
      appearance: {
        ...GALLERY_BASE_APPEARANCE,
        outfitStyle: o.id,
        topColor: outfitColors[o.id] ?? GALLERY_BASE_APPEARANCE.topColor,
        hasToolbelt: o.id === 'overalls',
      },
      held: 'none',
      t: 0,
    };
  }),
  ...LAYER_ITEMS.filter((l) => l.id !== 'none').map<GalleryTile>((l) => ({
    id: `layer-${l.id}`,
    label: `Layer: ${l.label}`,
    group: 'outfits',
    view: 'front',
    appearance: { ...GALLERY_BASE_APPEARANCE, layerItem: l.id, shoeColor: '#c7b8d9' },
    held: 'none',
    t: 0,
  })),
];

/** A gallery character carrying a modular avatar (live face, modular hair). */
const modular = (patch: Partial<AvatarAppearance> = {}): CharacterAppearance =>
  applyAvatarToCharacter(GALLERY_BASE_APPEARANCE, { ...DEFAULT_AVATAR_APPEARANCE, beltVisible: false, ...patch });

const FACE_VARIANTS: { id: string; label: string; patch: Partial<AvatarAppearance> }[] = [
  { id: 'eyes-sparkle', label: 'Sparkle eyes', patch: { eyeStyle: 'sparkle', eyeColor: '#3b6ea5' } },
  { id: 'eyes-glasses', label: 'Glasses', patch: { eyeStyle: 'glasses', browStyle: 'determined' } },
  { id: 'eyes-sleepy', label: 'Sleepy eyes', patch: { eyeStyle: 'sleepy', mouthStyle: 'neutral' } },
  { id: 'mouth-cat', label: 'Cat mouth · arched', patch: { mouthStyle: 'cat', browStyle: 'arched', eyeStyle: 'happy' } },
  { id: 'freckles', label: 'Freckles · grin', patch: { blushStyle: 'freckles', mouthStyle: 'grin', eyeColor: '#3e7b58' } },
];

/** Head close-ups: every live expression, then face style variants (all idle, eyes open). */
export const FACE_TILES: GalleryTile[] = [
  ...AVATAR_EXPRESSIONS.map<GalleryTile>((e) => ({
    id: `face-${e}`,
    label: `Expression: ${e}`,
    group: 'faces',
    view: 'front',
    appearance: modular(),
    expression: e,
    held: 'none',
    t: 0,
  })),
  ...FACE_VARIANTS.map<GalleryTile>((v) => ({
    id: `face-${v.id}`,
    label: v.label,
    group: 'faces',
    view: 'front',
    appearance: modular(v.patch),
    expression: 'idle',
    held: 'none',
    t: 0,
  })),
];

/** Full-body modular hair + accessories: every base from the front, every back from the side and back. */
export const MODULAR_TILES: GalleryTile[] = [
  ...HAIR_BASES.map<GalleryTile>((b) => ({
    id: `hair-base-${b}`,
    label: `Base: ${b}`,
    group: 'modular',
    view: 'front',
    appearance: modular({ hairBase: b, hairBack: 'none', accessory: 'none' }),
    held: 'none',
    t: 0,
  })),
  ...HAIR_BACKS.filter((b) => b !== 'none').flatMap((b) =>
    (['side', 'back'] as const).map<GalleryTile>((view) => ({
      id: `hair-back-${b}-${view}`,
      label: `Back: ${b} · ${view}`,
      group: 'modular',
      view,
      appearance: modular({ hairBack: b, accessory: 'none', hairBase: b === 'twin_tails' ? 'bob' : 'parted' }),
      held: 'none',
      t: 0,
    }))
  ),
  ...(['cap', 'beanie', 'bow'] as const).flatMap((acc) =>
    (['front', 'side'] as const).map<GalleryTile>((view) => ({
      id: `acc-${acc}-${view}`,
      label: `${acc} · ${view}`,
      group: 'modular',
      view,
      appearance: modular({ accessory: acc, accessoryColor: '#e6735c', hairBase: acc === 'cap' ? 'short' : 'parted', hairBack: acc === 'beanie' ? 'none' : 'ponytail' }),
      held: 'none',
      t: 0,
    }))
  ),
];

/** 3D (GLB) hairstyles: front, side and back of each, on the default look. */
export const HAIR_MODEL_TILES: GalleryTile[] = HAIR_MODEL_IDS.filter((m) => m !== 'none').flatMap((m) =>
  (['front', 'side', 'back'] as const).map<GalleryTile>((view) => ({
    id: `hair-model-${m}-${view}`,
    label: `${HAIR_MODELS[m].label} · ${view}`,
    group: 'hairmodels',
    view,
    appearance: modular({ hairModel: m, accessory: 'none' }),
    held: 'none',
    t: 0,
  }))
);

/** Base-avatar detail close-ups (owner spec): fingers + thumb curl per action, toes and shoes per gait phase. */
const DETAIL_SHOTS: { id: string; label: string; studioPose?: StudioPoseId; gamePose?: GalleryTile['gamePose']; held?: HeldOverride; t: number }[] = [
  { id: 'idle', label: 'Relaxed', studioPose: 'idle', held: 'none', t: 0 },
  { id: 'walk', label: 'Walk', gamePose: { pose: 'stand', isMoving: true, walkPhase: 1.1 }, held: 'none', t: 0 },
  { id: 'run', label: 'Run', gamePose: { pose: 'stand', isMoving: true, isRunning: true, walkPhase: 1.2 }, held: 'none', t: 0 },
  { id: 'carry', label: 'Grip (carry)', gamePose: { pose: 'carry', carryKind: null }, held: 'none', t: 0 },
];
export const HAND_TILES: GalleryTile[] = DETAIL_SHOTS.flatMap((p) =>
  (['front', 'side'] as const).map<GalleryTile>((view) => ({
    id: `hands-${p.id}-${view}`, label: `${p.label} · ${view}`, group: 'hands', view,
    appearance: GALLERY_BASE_APPEARANCE, studioPose: p.studioPose, gamePose: p.gamePose, held: p.held, t: p.t,
  }))
);
const FEET_PHASES = [0, 0.8, 1.6, 2.4, 3.2, 4.0, 4.8, 5.6];
export const FEET_TILES: GalleryTile[] = [
  { id: 'feet-idle-side', label: 'Idle · side', group: 'feet', view: 'side', appearance: GALLERY_BASE_APPEARANCE, studioPose: 'idle', held: 'none', t: 0 },
  ...FEET_PHASES.map<GalleryTile>((ph) => ({
    id: `feet-walk-${ph}`, label: `Walk ${ph.toFixed(1)} · side`, group: 'feet', view: 'side', appearance: GALLERY_BASE_APPEARANCE,
    gamePose: { pose: 'stand', isMoving: true, walkPhase: ph }, held: 'none', t: 0,
  })),
  { id: 'feet-run-side', label: 'Run · side', group: 'feet', view: 'side', appearance: GALLERY_BASE_APPEARANCE, gamePose: { pose: 'stand', isMoving: true, isRunning: true, walkPhase: 1.2 }, held: 'none', t: 0 },
  { id: 'feet-boots-walk', label: 'Boots walk · side', group: 'feet', view: 'side', appearance: { ...GALLERY_BASE_APPEARANCE, modularLoadout: { ...(GALLERY_BASE_APPEARANCE.modularLoadout ?? {}), shoes: { itemId: 'boots', color: '#7a5a3c' } } }, gamePose: { pose: 'stand', isMoving: true, walkPhase: 2.4 }, held: 'none', t: 0 },
  { id: 'feet-loafers-walk', label: 'Loafers walk · side', group: 'feet', view: 'side', appearance: { ...GALLERY_BASE_APPEARANCE, modularLoadout: { ...(GALLERY_BASE_APPEARANCE.modularLoadout ?? {}), shoes: { itemId: 'loafers', color: '#5a4a6a' } } }, gamePose: { pose: 'stand', isMoving: true, walkPhase: 2.4 }, held: 'none', t: 0 },
];

/** Base NPC factory review: two seeded NPCs per role, all on the base avatar (sheet only, no per-tile PNGs). */
export const NPC_TILES: GalleryTile[] = NPC_ROLES.flatMap((role, ri) =>
  [0, 1].map<GalleryTile>((k) => {
    const npc = makeNpc(9001 + ri * 131 + k * 17, role);
    return { id: npc.id, label: role.replace('_', ' '), group: 'npcs', view: 'front', appearance: npc.appearance, studioPose: 'idle', held: 'none', t: 0 };
  })
);

export const ALL_GALLERY_TILES: GalleryTile[] = [...GALLERY_TILES, ...FACE_TILES, ...MODULAR_TILES, ...HAIR_MODEL_TILES, ...HAND_TILES, ...FEET_TILES];
