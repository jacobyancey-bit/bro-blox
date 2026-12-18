import type {
  AccessoryId,
  BackItemId,
  HairStyleId,
  OutfitStyleId,
} from '../types/character';

export type WardrobeCategory = 'hair' | 'outfit' | 'accessory' | 'back' | 'costume';

export interface WardrobeItemDef {
  /** Unique key like "outfit:sundress" or "hair:spacebuns" */
  id: string;
  category: WardrobeCategory;
  value: HairStyleId | OutfitStyleId | AccessoryId | BackItemId | string;
  label: string;
  icon: string;
  price: number; // 0 = Starter Free!
  tagline: string;
}

export function wardrobeKey(category: WardrobeCategory, value: string): string {
  return `${category}:${value}`;
}

export const WARDROBE_CATALOG: WardrobeItemDef[] = [
  // === HAIRSTYLES ===
  { id: 'hair:ponytail', category: 'hair', value: 'ponytail', label: 'Ponytail', icon: '💇', price: 0, tagline: 'Starter hairstyle' },
  { id: 'hair:bob', category: 'hair', value: 'bob', label: 'Cozy Bob', icon: '💇', price: 0, tagline: 'Starter hairstyle' },
  { id: 'hair:bun', category: 'hair', value: 'bun', label: 'Top Bun', icon: '💇', price: 0, tagline: 'Starter hairstyle' },
  { id: 'hair:long', category: 'hair', value: 'long', label: 'Long Waves', icon: '💇', price: 0, tagline: 'Starter hairstyle' },
  { id: 'hair:short', category: 'hair', value: 'short', label: 'Short Crop', icon: '💇', price: 0, tagline: 'Starter hairstyle' },
  { id: 'hair:spacebuns', category: 'hair', value: 'spacebuns', label: 'Space Buns', icon: '✨', price: 25, tagline: 'Playful twin top buns!' },
  { id: 'hair:braids', category: 'hair', value: 'braids', label: 'Braided Pigtails', icon: '🎀', price: 25, tagline: 'Cozy twin braided pigtails' },
  { id: 'hair:curly', category: 'hair', value: 'curly', label: 'Curly Puff', icon: '☁️', price: 25, tagline: 'Voluminous stylized curls' },

  // === OUTFITS ===
  { id: 'outfit:overalls', category: 'outfit', value: 'overalls', label: 'Builder Overalls', icon: '🛠️', price: 0, tagline: 'Starter carpentry overalls' },
  { id: 'outfit:casual', category: 'outfit', value: 'casual', label: 'Cozy Tee & Jeans', icon: '👕', price: 0, tagline: 'Starter everyday look' },
  { id: 'outfit:hoodie', category: 'outfit', value: 'hoodie', label: 'Comfy Hoodie', icon: '🧥', price: 0, tagline: 'Starter warm hoodie' },
  { id: 'outfit:pajamas', category: 'outfit', value: 'pajamas', label: 'Cozy Pajamas', icon: '🌙', price: 30, tagline: 'Soft pastel lounge set for lazy mornings' },
  { id: 'outfit:sundress', category: 'outfit', value: 'sundress', label: 'Sundress & Cardigan', icon: '👗', price: 35, tagline: 'Flowy pleated dress with knit cardigan' },
  { id: 'outfit:raincoat', category: 'outfit', value: 'raincoat', label: 'Raincoat & Boots', icon: '☔', price: 40, tagline: 'Glossy storm-ready slicker & rain boots' },
  { id: 'outfit:blazer', category: 'outfit', value: 'blazer', label: 'Architect Blazer', icon: '💼', price: 55, tagline: 'Tailored studio jacket with gold lapel pin' },
  { id: 'outfit:gown', category: 'outfit', value: 'gown', label: 'Starlight Gown', icon: '✨', price: 85, tagline: 'Floor-length evening gown with golden sash' },

  // === HEAD ACCESSORIES ===
  { id: 'accessory:none', category: 'accessory', value: 'none', label: 'None', icon: '—', price: 0, tagline: 'No headwear' },
  { id: 'accessory:bow', category: 'accessory', value: 'bow', label: 'Hair Bow', icon: '🎀', price: 0, tagline: 'Starter satin bow' },
  { id: 'accessory:hardhat', category: 'accessory', value: 'hardhat', label: 'Architect Hard Hat', icon: '⛑️', price: 0, tagline: 'Starter jobsite safety hat' },
  { id: 'accessory:glasses', category: 'accessory', value: 'glasses', label: 'Round Glasses', icon: '👓', price: 0, tagline: 'Starter studio frames' },
  { id: 'accessory:beret', category: 'accessory', value: 'beret', label: 'Artist Beret', icon: '🎨', price: 20, tagline: 'Cozy French studio beret' },
  { id: 'accessory:sunhat', category: 'accessory', value: 'sunhat', label: 'Woven Sun Hat', icon: '👒', price: 25, tagline: 'Wide-brim straw garden sun hat' },
  { id: 'accessory:catears', category: 'accessory', value: 'catears', label: 'Cat Ears Headband', icon: '🐱', price: 30, tagline: 'Cute plush cat-ear headband' },
  { id: 'accessory:flowercrown', category: 'accessory', value: 'flowercrown', label: 'Flower Crown', icon: '🌸', price: 35, tagline: 'Woven meadow blossoms' },
  { id: 'accessory:crown', category: 'accessory', value: 'crown', label: 'Golden Mayor Crown', icon: '👑', price: 95, tagline: 'Royal gold crown (or free via Grand Charter!)' },

  // === BACK SLOT ===
  { id: 'back:none', category: 'back', value: 'none', label: 'None', icon: '—', price: 0, tagline: 'No back accessory' },
  { id: 'back:toolpack', category: 'back', value: 'toolpack', label: 'Builder Tool Pack', icon: '🧰', price: 0, tagline: 'Starter carpenter satchel' },
  { id: 'back:backpack', category: 'back', value: 'backpack', label: 'Canvas Backpack', icon: '🎒', price: 25, tagline: 'Cozy town explorer backpack' },
  { id: 'back:wings', category: 'back', value: 'wings', label: 'Cozy Fairy Wings', icon: '🦋', price: 65, tagline: 'Shimmering pastel fairy wings' },

  // === COZY STYLIZED + OPTIONAL CLASSIC BLOCKY COSTUMES ===
  { id: 'costume:custom', category: 'costume', value: 'custom', label: 'Cozy Stylized', icon: '🎨', price: 0, tagline: 'Default look: full face, hair & outfit builder!' },
  { id: 'costume:Casual_Female', category: 'costume', value: 'Casual_Female', label: 'Classic Girl 1', icon: '👩', price: 0, tagline: 'Classic blocky rigged character' },
  { id: 'costume:Casual_Male', category: 'costume', value: 'Casual_Male', label: 'Classic Boy', icon: '👨', price: 0, tagline: 'Classic blocky rigged character' },
  { id: 'costume:Worker_Female', category: 'costume', value: 'Worker_Female', label: 'Builder Girl', icon: '👷', price: 0, tagline: 'Starter rigged builder' },
  { id: 'costume:Worker_Male', category: 'costume', value: 'Worker_Male', label: 'Builder Boy', icon: '👷', price: 0, tagline: 'Starter rigged builder' },
  { id: 'costume:Casual2_Female', category: 'costume', value: 'Casual2_Female', label: 'Classic Girl 2', icon: '✨', price: 35, tagline: 'Boutique casual 3D outfit' },
  { id: 'costume:Casual3_Female', category: 'costume', value: 'Casual3_Female', label: 'Classic Girl 3', icon: '✨', price: 35, tagline: 'Boutique autumn 3D outfit' },
  { id: 'costume:Chef_Female', category: 'costume', value: 'Chef_Female', label: 'Bakery Chef', icon: '👩‍🍳', price: 45, tagline: 'Maple Street Pastry Chef uniform' },
  { id: 'costume:Suit_Female', category: 'costume', value: 'Suit_Female', label: 'Lead Architect', icon: '💼', price: 55, tagline: 'Executive studio suit' },
  { id: 'costume:Cowboy_Female', category: 'costume', value: 'Cowboy_Female', label: 'Cowgirl', icon: '🤠', price: 50, tagline: 'Farmstead Meadow western look' },
  { id: 'costume:Witch', category: 'costume', value: 'Witch', label: 'Classic Witch', icon: '🧙‍♀️', price: 65, tagline: 'Whimsical enchanted hat & cloak' },
  { id: 'costume:Pirate_Female', category: 'costume', value: 'Pirate_Female', label: 'Pirate', icon: '🏴‍☠️', price: 60, tagline: 'Swashbuckling adventure costume' },
  { id: 'costume:Ninja_Female', category: 'costume', value: 'Ninja_Female', label: 'Ninja', icon: '🥷', price: 60, tagline: 'Stealthy rooftop architect' },
  { id: 'costume:Pug', category: 'costume', value: 'Pug', label: 'Playful Pug', icon: '🐶', price: 75, tagline: 'Roam town as an adorable pug!' },
];

export const WARDROBE_BY_ID: Record<string, WardrobeItemDef> = Object.fromEntries(
  WARDROBE_CATALOG.map((item) => [item.id, item])
);
