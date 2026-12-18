import {
  DEFAULT_CHARACTER,
  LAYER_ITEMS,
  OUTFIT_STYLES,
  type CharacterAppearance,
  type StudioPoseId,
} from '../../types/character';
import type { Pose } from '../../data/interactions';
import type { HeldOverride } from '../canvas/CozyAvatar';

export type GalleryView = 'front' | 'side';

export interface GalleryTile {
  /** Stable id, also the PNG file name written by `npm run avatar:snap` */
  id: string;
  label: string;
  group: 'poses' | 'outfits';
  view: GalleryView;
  appearance: CharacterAppearance;
  studioPose?: StudioPoseId;
  gamePose?: { pose: Pose; seated?: boolean; carryKind?: string | null };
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
  ...OUTFIT_STYLES.map<GalleryTile>((o) => ({
    id: `outfit-${o.id}`,
    label: o.label,
    group: 'outfits',
    view: 'front',
    appearance: { ...GALLERY_BASE_APPEARANCE, outfitStyle: o.id, hasToolbelt: o.id === 'overalls' },
    held: 'none',
    t: 0,
  })),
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
