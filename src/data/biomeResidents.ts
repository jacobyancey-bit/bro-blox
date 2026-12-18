import type { BiomeId, BiomeResourceId } from './biomeRulesets';

export type ResidentSpeciesType = 'human' | 'animal_folk';

export type AnimalFolkSpecies =
  | 'bear'
  | 'otter'
  | 'rabbit'
  | 'wolf'
  | 'owl'
  | 'fox'
  | 'deer';

export interface BiomeResidentDef {
  id: string;
  name: string;
  title: string;
  biomeId: BiomeId;
  speciesType: ResidentSpeciesType;
  /** Set for anthropomorphic animal-folk characters (same humanoid rig form as humans!) */
  animalSpecies?: AnimalFolkSpecies;
  speciesBadge: string;
  /** Rigged humanoid model from public/packs/characters/ (shared by both humans & animal-folk!) */
  modelId: string;
  /** World coordinates (x, z) where this resident lives and greets players */
  homePos: readonly [number, number];
  rotationY: number;
  patrolRadiusFt: number;
  /** Palette applied via applyAppearanceToGltfScene so animal-folk have matching fur + outfit */
  palette: {
    skinTone: string;
    hairColor: string;
    topColor: string;
    bottomColor: string;
    shoeColor: string;
  };
  /** Accent fur/snout color for sculpted animal-folk head features */
  muzzleColor?: string;
  favoriteResource: BiomeResourceId;
  greeting: string;
  biomeTip: string;
}

/**
 * 14 Named Biome Residents (7 Humans + 7 Anthropomorphic Animal Folk).
 * Both human and animal-folk characters share the exact same humanoid body rig & clothing form,
 * with animal-folk sporting sculpted species ears, snouts/beaks, and tails anchored to the skeleton.
 */
export const BIOME_RESIDENTS: readonly BiomeResidentDef[] = [
  // ── Maple Creek Town (Settlement) ──────────────────────────────────────
  {
    id: 'res-clara',
    name: 'Clara',
    title: 'Master Carpenter',
    biomeId: 'town',
    speciesType: 'human',
    speciesBadge: '👩 Human',
    modelId: 'Worker_Female',
    homePos: [-22, 26],
    rotationY: 0.4,
    patrolRadiusFt: 3.5,
    palette: {
      skinTone: '#e8c2a0',
      hairColor: '#5c3a21',
      topColor: '#c8714e',
      bottomColor: '#3d5a80',
      shoeColor: '#6b4226',
    },
    favoriteResource: 'kiln_pine',
    greeting: 'Welcome home to Maple Creek! Bring back rare timber from the outer biomes and we can build anything.',
    biomeTip: 'Press [M] anytime to open the World Map and track all 7 biomes.',
  },
  {
    id: 'res-barnaby',
    name: 'Barnaby',
    title: 'Hardware Foreman',
    biomeId: 'town',
    speciesType: 'animal_folk',
    animalSpecies: 'bear',
    speciesBadge: '🐻 Bear-Folk',
    modelId: 'Worker_Male',
    homePos: [28, 28],
    rotationY: -0.6,
    patrolRadiusFt: 3.0,
    palette: {
      skinTone: '#8b5a3c',
      hairColor: '#5c3a21',
      topColor: '#5c7c66',
      bottomColor: '#4a3b32',
      shoeColor: '#3a2920',
    },
    muzzleColor: '#d9b596',
    favoriteResource: 'red_brick',
    greeting: 'G’day, neighbor! A sturdy pair of boots and the right tires will get you over any mountain pass.',
    biomeTip: 'Each outer biome has its own specialty outpost with traversal gear and vehicle kits.',
  },

  // ── Pirate Cove Harbor (Coastal) ───────────────────────────────────────
  {
    id: 'res-coral',
    name: 'Captain Coral',
    title: 'Harbor Quartermaster',
    biomeId: 'cove',
    speciesType: 'human',
    speciesBadge: '🏴‍☠️ Human',
    modelId: 'Pirate_Female',
    homePos: [-406, -312],
    rotationY: 0.8,
    patrolRadiusFt: 4.5,
    palette: {
      skinTone: '#d9a47e',
      hairColor: '#2a1d17',
      topColor: '#b91c1c',
      bottomColor: '#1e293b',
      shoeColor: '#451a03',
    },
    favoriteResource: 'driftwood_timber',
    greeting: 'Ahoy, builder! You found Pirate Cove! Salt & Anchor Outfitters is now open for business.',
    biomeTip: 'Pick up the Harbor Grappling Hook and Dune Sand-Paddle Tires before driving across the beach.',
  },
  {
    id: 'res-finn',
    name: 'Finn',
    title: 'Harbor Salvager',
    biomeId: 'cove',
    speciesType: 'animal_folk',
    animalSpecies: 'otter',
    speciesBadge: '🦦 Otter-Folk',
    modelId: 'Casual_Male',
    homePos: [-436, -310],
    rotationY: 0.2,
    patrolRadiusFt: 5.0,
    palette: {
      skinTone: '#7c5638',
      hairColor: '#4e3420',
      topColor: '#0284c7',
      bottomColor: '#334155',
      shoeColor: '#5c4028',
    },
    muzzleColor: '#d8c2a7',
    favoriteResource: 'sea_salt',
    greeting: 'Splendid tide today! I collect Silver Driftwood and Tidal Sea Salt right off the harbor rocks.',
    biomeTip: 'Soft coastal sand slows ordinary wheels by 28%—Sand-Paddle Tires turn it into a speedway!',
  },

  // ── Sunlit Farmstead (Agricultural) ────────────────────────────────────
  {
    id: 'res-hannah',
    name: 'Hannah',
    title: 'Orchard Baker',
    biomeId: 'farmstead',
    speciesType: 'human',
    speciesBadge: '👩 Human',
    modelId: 'Chef_Female',
    homePos: [418, -345],
    rotationY: -0.5,
    patrolRadiusFt: 4.0,
    palette: {
      skinTone: '#f0cbb0',
      hairColor: '#b46b2c',
      topColor: '#fef3c7',
      bottomColor: '#92400e',
      shoeColor: '#78350f',
    },
    favoriteResource: 'golden_wheat',
    greeting: 'Smell that fresh wheat? You’ve discovered Sunlit Farmstead — our Harvest Barn is open to you!',
    biomeTip: 'Use the Terrain & Farm tool tab to till your own raised crop rows out in the valley.',
  },
  {
    id: 'res-clover',
    name: 'Clover',
    title: 'Mudworks Mechanic',
    biomeId: 'farmstead',
    speciesType: 'animal_folk',
    animalSpecies: 'rabbit',
    speciesBadge: '🐰 Rabbit-Folk',
    modelId: 'Cowboy_Female',
    homePos: [446, -348],
    rotationY: 0.9,
    patrolRadiusFt: 4.5,
    palette: {
      skinTone: '#e8dccb',
      hairColor: '#c9b79c',
      topColor: '#d97706',
      bottomColor: '#3f6212',
      shoeColor: '#713f12',
    },
    muzzleColor: '#fff7ed',
    favoriteResource: 'heirloom_honey',
    greeting: 'Hop right in! Rainstorms turn these pasture trails into thick soup without my Heavy Mud-Terrain Tires.',
    biomeTip: 'Equip the Sunlit Harvest Scythe to ignore mud drag on foot and double farm gathering!',
  },

  // ── Lookout Ridge & Alps (Alpine) ──────────────────────────────────────
  {
    id: 'res-tenzin',
    name: 'Tenzin',
    title: 'Alpine Trailblazer',
    biomeId: 'ridge',
    speciesType: 'human',
    speciesBadge: '🏔️ Human',
    modelId: 'Casual2_Female',
    homePos: [-8, -276],
    rotationY: 0.3,
    patrolRadiusFt: 3.5,
    palette: {
      skinTone: '#d4a373',
      hairColor: '#1f2937',
      topColor: '#dc2626',
      bottomColor: '#1e293b',
      shoeColor: '#44403c',
    },
    favoriteResource: 'alpine_granite',
    greeting: 'What a view from Lookout Ridge! You can see every biome in the valley from up here.',
    biomeTip: 'Grab the Ridge Wind-Glider at our Alpine Outpost — hold Space in midair to soar off the peak!',
  },
  {
    id: 'res-koda',
    name: 'Koda',
    title: 'Frostpine Mountaineer',
    biomeId: 'ridge',
    speciesType: 'animal_folk',
    animalSpecies: 'wolf',
    speciesBadge: '🐺 Wolf-Folk',
    modelId: 'Ninja_Female',
    homePos: [10, -278],
    rotationY: -0.7,
    patrolRadiusFt: 3.5,
    palette: {
      skinTone: '#94a3b8',
      hairColor: '#475569',
      topColor: '#1d4ed8',
      bottomColor: '#1e293b',
      shoeColor: '#334155',
    },
    muzzleColor: '#e2e8f0',
    favoriteResource: 'frostpine_resin',
    greeting: 'Winter snow and alpine rock test every driver. Bolt on Studded Snow Chains before heading higher!',
    biomeTip: 'The Frostpine Climbing Pick gives full footing on 35°+ rocky slopes and ice.',
  },

  // ── Westwind Lighthouse (Coastal) ──────────────────────────────────────
  {
    id: 'res-maren',
    name: 'Keeper Maren',
    title: 'Lighthouse Engineer',
    biomeId: 'lighthouse',
    speciesType: 'human',
    speciesBadge: '🔦 Human',
    modelId: 'Casual3_Female',
    homePos: [-472, -52],
    rotationY: 0.6,
    patrolRadiusFt: 3.0,
    palette: {
      skinTone: '#e8c4a8',
      hairColor: '#9a3412',
      topColor: '#eab308',
      bottomColor: '#1e3a5f',
      shoeColor: '#451a03',
    },
    favoriteResource: 'copper_wire',
    greeting: 'You made it up Westwind Headland! Our Beacon Workshop builds storm gear for the whole coast.',
    biomeTip: 'The Hydro-Grip Rain Kit stops vehicles from sliding on wet roads during storms.',
  },
  {
    id: 'res-soren',
    name: 'Soren',
    title: 'Storm Weathercaster',
    biomeId: 'lighthouse',
    speciesType: 'animal_folk',
    animalSpecies: 'owl',
    speciesBadge: '🦉 Owl-Folk',
    modelId: 'Suit_Female',
    homePos: [-488, -54],
    rotationY: -0.4,
    patrolRadiusFt: 2.8,
    palette: {
      skinTone: '#a68966',
      hairColor: '#5c4631',
      topColor: '#334155',
      bottomColor: '#1e293b',
      shoeColor: '#78350f',
    },
    muzzleColor: '#f59e0b',
    favoriteResource: 'coastal_slate',
    greeting: 'Hoo-hoo! The barometer says squalls roll in from the west. A Storm Lantern keeps your stride steady.',
    biomeTip: 'Coastal Slate from this cliff is prized across Maple Creek for storm-proof roofs.',
  },

  // ── Old-Town Woods (Woodland) ──────────────────────────────────────────
  {
    id: 'res-rowan',
    name: 'Rowan',
    title: 'Woodland Blacksmith',
    biomeId: 'oldtown',
    speciesType: 'human',
    speciesBadge: '⚒️ Human',
    modelId: 'Worker_Male',
    homePos: [446, 122],
    rotationY: 0.5,
    patrolRadiusFt: 4.0,
    palette: {
      skinTone: '#c68e62',
      hairColor: '#292524',
      topColor: '#7c2d12',
      bottomColor: '#292524',
      shoeColor: '#1c1917',
    },
    favoriteResource: 'heartwood_oak',
    greeting: 'Welcome to Whispering Woods Forge! My anvil turns Heartwood Oak and iron into proper ranger tools.',
    biomeTip: 'The Woodland Brush Guard & Winch keeps your truck charging smoothly over forest hills.',
  },
  {
    id: 'res-bramble',
    name: 'Bramble',
    title: 'Forest Ranger',
    biomeId: 'oldtown',
    speciesType: 'animal_folk',
    animalSpecies: 'fox',
    speciesBadge: '🦊 Fox-Folk',
    modelId: 'Witch',
    homePos: [472, 134],
    rotationY: -0.8,
    patrolRadiusFt: 4.5,
    palette: {
      skinTone: '#d96b27',
      hairColor: '#9a3412',
      topColor: '#166534',
      bottomColor: '#3f2e21',
      shoeColor: '#291d14',
    },
    muzzleColor: '#fff7ed',
    favoriteResource: 'wild_herbs',
    greeting: 'Quiet steps through the glade, friend! Take some Woodland Herbs — our guild hall is yours to explore.',
    biomeTip: 'Wielding the Guild Woodsman Axe boosts your pace along forest paths and mossy meadows.',
  },

  // ── Starlight Observatory (Highland Tech) ──────────────────────────────
  {
    id: 'res-lyra',
    name: 'Dr. Lyra',
    title: 'Astro-Architect',
    biomeId: 'observatory',
    speciesType: 'human',
    speciesBadge: '🔭 Human',
    modelId: 'Suit_Female',
    homePos: [370, 452],
    rotationY: 0.4,
    patrolRadiusFt: 3.5,
    palette: {
      skinTone: '#b87f5a',
      hairColor: '#1e1b4b',
      topColor: '#0284c7',
      bottomColor: '#0f172a',
      shoeColor: '#38bdf8',
    },
    favoriteResource: 'starlight_alloy',
    greeting: 'Greetings from Starlight Observatory! Reaching our highland plateau unlocks our experimental Tech Lab.',
    biomeTip: 'Starlight Hover-Boots and Mag-Lev Suspension conquer every terrain and weather hazard in the valley.',
  },
  {
    id: 'res-sylvi',
    name: 'Sylvi',
    title: 'Gadget Tinkerer',
    biomeId: 'observatory',
    speciesType: 'animal_folk',
    animalSpecies: 'deer',
    speciesBadge: '🦌 Deer-Folk',
    modelId: 'Casual_Female',
    homePos: [392, 458],
    rotationY: -0.6,
    patrolRadiusFt: 4.0,
    palette: {
      skinTone: '#b98352',
      hairColor: '#6b4423',
      topColor: '#6366f1',
      bottomColor: '#312e81',
      shoeColor: '#451a03',
    },
    muzzleColor: '#f5e6d3',
    favoriteResource: 'solar_glass',
    greeting: 'Oh, hello! I polish Solar Lens Glass up here under the stars — stop by anytime for mag-tech upgrades!',
    biomeTip: 'Try combining Hover-Boots with a fast-travel jump to Lookout Ridge for epic valley exploration.',
  },
];

export function getResidentsByBiome(biomeId: BiomeId): BiomeResidentDef[] {
  return BIOME_RESIDENTS.filter((r) => r.biomeId === biomeId);
}
