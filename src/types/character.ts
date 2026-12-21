import type { BrowStyleId, EyeStyleId, MouthStyleId } from './appearanceV2';
import type { AvatarAppearance } from '../engine/avatarAppearance';

export type HairStyleId =
  | 'none'
  | 'bob'
  | 'ponytail'
  | 'bun'
  | 'long'
  | 'short'
  | 'spacebuns'
  | 'braids'
  | 'curly';
export type AccessoryId =
  | 'none'
  | 'hardhat'
  | 'beret'
  | 'glasses'
  | 'bow'
  | 'sunhat'
  | 'catears'
  | 'flowercrown'
  | 'crown';
export type OutfitStyleId =
  | 'casual'
  | 'overalls'
  | 'hoodie'
  | 'pajamas'
  | 'sundress'
  | 'raincoat'
  | 'blazer'
  | 'gown';
export type BackItemId = 'none' | 'toolpack' | 'backpack' | 'wings';
export type FabricPatternId = 'solid' | 'stripes' | 'polka' | 'plaid' | 'stars' | 'hearts';
export type LayerItemId = 'none' | 'scarf' | 'capelet' | 'apron' | 'vest' | 'shawl';
export type CheekDecalId = 'none' | 'stars' | 'hearts' | 'sparkles';
export type StudioPoseId = 'idle' | 'wave' | 'cheer' | 'runway' | 'twirl';
export type CameraPerspective = 'third' | 'first';

export type ModularSlotKey =
  | 'hair'
  | 'headTop'
  | 'face'
  | 'neck'
  | 'top'
  | 'outer'
  | 'bottom'
  | 'shoes'
  | 'back'
  | 'belt';

export interface ModularSlotEquip {
  itemId: string;
  color?: string;
}

export type ModularLoadout = Record<ModularSlotKey, ModularSlotEquip>;

export const MODULAR_TOPS: { id: string; label: string }[] = [
  { id: 'crewneck', label: 'Cozy Crewneck' },
  { id: 'tshirt', label: 'Short-Sleeve Tee' },
  { id: 'sweater', label: 'Knit Sweater' },
  { id: 'pajamas', label: 'Button Collar' },
];

export const MODULAR_OUTERWEAR: { id: string; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'overalls', label: 'Denim Overalls' },
  { id: 'hoodie', label: 'Cozy Hoodie' },
  { id: 'blazer', label: 'Architect Blazer' },
  { id: 'vest', label: 'Quilted Vest' },
  { id: 'raincoat', label: 'Raincoat' },
  { id: 'apron', label: 'Builder Apron' },
  { id: 'capelet', label: 'Cozy Capelet' },
  { id: 'shawl', label: 'Starlight Shawl' },
];

export const MODULAR_BOTTOMS: { id: string; label: string }[] = [
  { id: 'jeans', label: 'Cuffed Jeans' },
  { id: 'shorts', label: 'Comfy Shorts' },
  { id: 'skirt', label: 'Pleated Skirt' },
  { id: 'joggers', label: 'Tapered Joggers' },
  { id: 'gown_skirt', label: 'Starlight Gown' },
];

export const MODULAR_SHOES: { id: string; label: string }[] = [
  { id: 'sneakers', label: 'Chunky Sneakers' },
  { id: 'boots', label: 'Cozy Boots' },
  { id: 'loafers', label: 'Soft Loafers' },
];

export const MODULAR_HEAD_TOPS: { id: string; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'bow', label: 'Ribbon Bow' },
  { id: 'beanie', label: 'Knit Beanie' },
  { id: 'hardhat', label: 'Hard Hat' },
  { id: 'beret', label: 'Artist Beret' },
  { id: 'sunhat', label: 'Sun Hat' },
  { id: 'catears', label: 'Cat Ears' },
  { id: 'flowercrown', label: 'Flower Crown' },
  { id: 'crown', label: 'Gold Crown' },
];

export const MODULAR_FACE_ITEMS: { id: string; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'glasses', label: 'Round Glasses' },
  { id: 'sunglasses', label: 'Cool Shades' },
  { id: 'bandaid', label: 'Nose Band-Aid' },
];

export const MODULAR_NECK_ITEMS: { id: string; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'scarf', label: 'Knit Scarf' },
  { id: 'bowtie', label: 'Cute Bowtie' },
  { id: 'necklace', label: 'Charm Necklace' },
];

export const MODULAR_BELTS: { id: string; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'toolbelt', label: 'Tool Belt' },
  { id: 'satchel', label: 'Side Satchel' },
];

export interface CharacterAppearance {
  name: string;
  /** 'custom' uses the modular cozy avatar; any other ID loads /packs/characters/<id>.gltf */
  animatedModelId: string;
  skinTone: string;
  eyeColor?: string;
  eyeStyle?: EyeStyleId;
  browStyle?: BrowStyleId;
  mouthStyle?: MouthStyleId;
  hasBlush?: boolean;
  hasFreckles?: boolean;
  hasLashes?: boolean;
  cheekDecal?: CheekDecalId;
  lipColor?: string;
  hairStyle: HairStyleId;
  hairColor: string;
  outfitStyle: OutfitStyleId;
  fabricPattern?: FabricPatternId;
  layerItem?: LayerItemId;
  topColor: string;
  bottomColor: string;
  shoeColor: string;
  accessory: AccessoryId;
  backItem?: BackItemId;
  hasToolbelt: boolean;
  /** Optional flat modular socket loadout overrides (drives socket-based layering in CozyAvatar) */
  modularLoadout?: Partial<ModularLoadout>;
  /** Set once the save has been moved onto Cozy Stylized (CozyAvatar v2) as the default look */
  cozyDefaultMigrated?: boolean;
  /**
   * The modular, expressive look (engine/avatarAppearance.ts). When set, CozyAvatar draws the live
   * expression face and modular hair from it; the legacy fields above are kept in step with it.
   */
  avatar?: AvatarAppearance;
}

/** Optional Classic Blocky Costumes (rigged pack models). "Cozy" names only the stylized look. */
export const ANIMATED_CHARACTER_OPTIONS: { id: string; label: string; badge: string }[] = [
  { id: 'Casual_Female', label: 'Classic Girl 1', badge: 'Animated 3D' },
  { id: 'Casual2_Female', label: 'Classic Girl 2', badge: 'Animated 3D' },
  { id: 'Casual3_Female', label: 'Classic Girl 3', badge: 'Animated 3D' },
  { id: 'Worker_Female', label: 'Builder Girl', badge: 'Animated 3D' },
  { id: 'Chef_Female', label: 'Bakery Chef', badge: 'Animated 3D' },
  { id: 'Suit_Female', label: 'Lead Architect', badge: 'Animated 3D' },
  { id: 'Cowboy_Female', label: 'Cowgirl', badge: 'Animated 3D' },
  { id: 'Witch', label: 'Classic Witch', badge: 'Animated 3D' },
  { id: 'Pirate_Female', label: 'Pirate', badge: 'Animated 3D' },
  { id: 'Ninja_Female', label: 'Ninja', badge: 'Animated 3D' },
  { id: 'Casual_Male', label: 'Classic Boy', badge: 'Animated 3D' },
  { id: 'Worker_Male', label: 'Builder Boy', badge: 'Animated 3D' },
  { id: 'Pug', label: 'Playful Pug', badge: 'Pet 3D' },
  { id: 'custom', label: 'Cozy Stylized (DIY)', badge: 'Full Custom' },
];

export const DEFAULT_CHARACTER: CharacterAppearance = {
  name: 'Architect',
  animatedModelId: 'custom',
  skinTone: '#f3cfb3',
  eyeColor: '#3b2c22',
  eyeStyle: 'cozy_round',
  browStyle: 'soft_arc',
  mouthStyle: 'warm_smile',
  hasBlush: true,
  hasFreckles: false,
  hairStyle: 'none',
  hairColor: '#5c3c28',
  outfitStyle: 'overalls',
  topColor: '#f7efe3',
  bottomColor: '#5b7fa6',
  shoeColor: '#d98a6c',
  accessory: 'none',
  backItem: 'none',
  hasToolbelt: true,
  cozyDefaultMigrated: true,
};

export const EYE_COLORS = [
  { name: 'Chestnut', hex: '#3b2c22' },
  { name: 'Hazel', hex: '#7a5c32' },
  { name: 'Ocean Blue', hex: '#3b6ea5' },
  { name: 'Emerald', hex: '#3e7b58' },
  { name: 'Violet', hex: '#6c5296' },
  { name: 'Amber', hex: '#b8762a' },
  { name: 'Charcoal', hex: '#262b30' },
  { name: 'Rose', hex: '#a84f6a' },
];

export const SKIN_TONES = [
  { name: 'Porcelain', hex: '#fde0c8' },
  { name: 'Warm Peach', hex: '#f3cfb3' },
  { name: 'Honey', hex: '#e0ac82' },
  { name: 'Caramel', hex: '#c68652' },
  { name: 'Chestnut', hex: '#8d5524' },
  { name: 'Deep Espresso', hex: '#5c3818' },
];

export const HAIR_COLORS = [
  { name: 'Espresso', hex: '#2e1f18' },
  { name: 'Chestnut', hex: '#5c3c28' },
  { name: 'Honey Blonde', hex: '#d4a359' },
  { name: 'Strawberry', hex: '#c4633e' },
  { name: 'Rose Pink', hex: '#e295a8' },
  { name: 'Lavender', hex: '#a991c7' },
  { name: 'Sky Blue', hex: '#7ba7cc' },
  { name: 'Mint', hex: '#7eb59e' },
];

export const HAIR_STYLES: { id: HairStyleId; label: string }[] = [
  { id: 'ponytail', label: 'Ponytail' },
  { id: 'bob', label: 'Cozy Bob' },
  { id: 'bun', label: 'Top Bun' },
  { id: 'long', label: 'Long Waves' },
  { id: 'short', label: 'Short Crop' },
  { id: 'spacebuns', label: 'Space Buns' },
  { id: 'braids', label: 'Braided Pigtails' },
  { id: 'curly', label: 'Curly Puff' },
];

export const OUTFIT_STYLES: { id: OutfitStyleId; label: string }[] = [
  { id: 'overalls', label: 'Builder Overalls' },
  { id: 'casual', label: 'Cozy Tee & Jeans' },
  { id: 'hoodie', label: 'Comfy Hoodie' },
  { id: 'pajamas', label: 'Cozy Pajamas' },
  { id: 'sundress', label: 'Sundress & Cardigan' },
  { id: 'raincoat', label: 'Raincoat & Boots' },
  { id: 'blazer', label: 'Architect Blazer' },
  { id: 'gown', label: 'Starlight Gown' },
];

export const ACCESSORIES: { id: AccessoryId; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'bow', label: 'Hair Bow' },
  { id: 'hardhat', label: 'Architect Hard Hat' },
  { id: 'glasses', label: 'Round Glasses' },
  { id: 'beret', label: 'Artist Beret' },
  { id: 'sunhat', label: 'Woven Sun Hat' },
  { id: 'catears', label: 'Cat Ears Headband' },
  { id: 'flowercrown', label: 'Flower Crown' },
  { id: 'crown', label: 'Golden Mayor Crown' },
];

export const BACK_ITEMS: { id: BackItemId; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'toolpack', label: 'Builder Tool Pack' },
  { id: 'backpack', label: 'Canvas Backpack' },
  { id: 'wings', label: 'Cozy Fairy Wings' },
];

export const OUTFIT_COLORS = [
  '#f7efe3',
  '#d98a6c',
  '#8ba88e',
  '#5b7fa6',
  '#c7b8d9',
  '#f2d388',
  '#dca3a7',
  '#4a5568',
  '#3b4d3b',
  '#c97a5b',
  '#f48fb1',
  '#81d4fa',
  '#b39ddb',
  '#ffcc80',
];

export const FABRIC_PATTERNS: { id: FabricPatternId; label: string }[] = [
  { id: 'solid', label: 'Solid' },
  { id: 'stripes', label: 'Cozy Stripes' },
  { id: 'polka', label: 'Polka Dots' },
  { id: 'plaid', label: 'Gingham Plaid' },
  { id: 'stars', label: 'Starry Print' },
  { id: 'hearts', label: 'Sweet Hearts' },
];

export const LAYER_ITEMS: { id: LayerItemId; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'scarf', label: 'Knit Scarf' },
  { id: 'capelet', label: 'Cozy Capelet' },
  { id: 'apron', label: 'Ruffled Apron' },
  { id: 'vest', label: 'Quilted Vest' },
  { id: 'shawl', label: 'Starlight Shawl' },
];

export const CHEEK_DECALS: { id: CheekDecalId; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'stars', label: '⭐ Star Stickers' },
  { id: 'hearts', label: '💖 Cheek Hearts' },
  { id: 'sparkles', label: '✨ Shimmer Dots' },
];

export const LIP_COLORS: { name: string; hex: string }[] = [
  { name: 'Natural', hex: '#6e4234' },
  { name: 'Rose Pink', hex: '#d46a84' },
  { name: 'Coral Peach', hex: '#d97a63' },
  { name: 'Berry Gloss', hex: '#a8446c' },
  { name: 'Warm Honey', hex: '#b56c4c' },
];

export const STUDIO_POSES: { id: StudioPoseId; label: string }[] = [
  { id: 'idle', label: '🧍 Idle' },
  { id: 'wave', label: '👋 Wave' },
  { id: 'cheer', label: '⭐ Cheer' },
  { id: 'runway', label: '✨ Runway' },
  { id: 'twirl', label: '💃 Twirl' },
];
