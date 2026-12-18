import type { SurfaceType } from '../world/terrain';

export type BiomeId =
  | 'town'
  | 'cove'
  | 'farmstead'
  | 'ridge'
  | 'lighthouse'
  | 'oldtown'
  | 'observatory';

export type BiomeCategory =
  | 'settlement'
  | 'coastal'
  | 'agricultural'
  | 'alpine'
  | 'woodland'
  | 'highland_tech';

export type TerrainCategory =
  | 'paved_road'
  | 'meadow_grass'
  | 'dirt_trail'
  | 'coastal_sand'
  | 'steep_rock'
  | 'muddy_ground'
  | 'snow_ice'
  | 'shallow_water';

export type BiomeResourceId =
  | 'kiln_pine'
  | 'red_brick'
  | 'driftwood_timber'
  | 'sea_salt'
  | 'golden_wheat'
  | 'heirloom_honey'
  | 'alpine_granite'
  | 'frostpine_resin'
  | 'coastal_slate'
  | 'copper_wire'
  | 'heartwood_oak'
  | 'wild_herbs'
  | 'starlight_alloy'
  | 'solar_glass';

export type TraversalGearKind = 'weapon' | 'tool' | 'gadget';

export type TraversalGearId =
  | 'cutlass_machete'
  | 'grappling_hook'
  | 'harvest_scythe'
  | 'climbing_icepick'
  | 'wind_glider'
  | 'storm_lantern'
  | 'woodsman_axe'
  | 'hover_boots';

export type VehicleKitId =
  | 'sand_paddles'
  | 'mud_tires'
  | 'snow_chains'
  | 'rain_hydro_tread'
  | 'woodland_winch'
  | 'mag_suspension';

export interface BiomeCategoryMeta {
  id: BiomeCategory;
  label: string;
  icon: string;
  badgeColor: string;
  description: string;
}

export const BIOME_CATEGORIES: Record<BiomeCategory, BiomeCategoryMeta> = {
  settlement: {
    id: 'settlement',
    label: 'Town & Settlement',
    icon: '🏘️',
    badgeColor: '#5c7c66',
    description: 'Flat paved roads, civic workshops, and starter supply depots.',
  },
  coastal: {
    id: 'coastal',
    label: 'Coastal & Maritime',
    icon: '🌊',
    badgeColor: '#2b6cb0',
    description: 'Sandy shores, tidal docks, salt spray, and gusty headland cliffs.',
  },
  agricultural: {
    id: 'agricultural',
    label: 'Pasture & Farmland',
    icon: '🌾',
    badgeColor: '#d97706',
    description: 'Rich loam valleys that grow abundant crops but turn muddy in rain.',
  },
  alpine: {
    id: 'alpine',
    label: 'Alpine & Mountain',
    icon: '🏔️',
    badgeColor: '#64748b',
    description: 'Steep rocky switchbacks, high winds, and freezing snowpack peaks.',
  },
  woodland: {
    id: 'woodland',
    label: 'Ancient Woodland',
    icon: '🌲',
    badgeColor: '#7c3aed',
    description: 'Dense timber glades, mossy trails, and historic guild halls.',
  },
  highland_tech: {
    id: 'highland_tech',
    label: 'Highland Observatory',
    icon: '🔭',
    badgeColor: '#0ea5e9',
    description: 'Elevated plateau studios specializing in optics, alloys, and traversal tech.',
  },
};

export interface BiomeResourceDef {
  id: BiomeResourceId;
  name: string;
  icon: string;
  biomeId: BiomeId;
  sellStars: number;
  description: string;
}

export const BIOME_RESOURCES: Record<BiomeResourceId, BiomeResourceDef> = {
  kiln_pine: {
    id: 'kiln_pine',
    name: 'Kiln-Dried Pine',
    icon: '🪵',
    biomeId: 'town',
    sellStars: 6,
    description: 'Straight framing lumber milled right in Maple Creek.',
  },
  red_brick: {
    id: 'red_brick',
    name: 'Red Clay Brick',
    icon: '🧱',
    biomeId: 'town',
    sellStars: 8,
    description: 'Fired hearth brick from the Maple Creek kiln.',
  },
  driftwood_timber: {
    id: 'driftwood_timber',
    name: 'Silver Driftwood',
    icon: '⚓',
    biomeId: 'cove',
    sellStars: 12,
    description: 'Salt-cured coastal timber washed into Pirate Cove.',
  },
  sea_salt: {
    id: 'sea_salt',
    name: 'Tidal Sea Salt',
    icon: '🧂',
    biomeId: 'cove',
    sellStars: 10,
    description: 'Crystalline harbor salt prized by bakers and shipwrights.',
  },
  golden_wheat: {
    id: 'golden_wheat',
    name: 'Golden Wheat',
    icon: '🌾',
    biomeId: 'farmstead',
    sellStars: 9,
    description: 'Sun-ripened grain harvested from the Farmstead flats.',
  },
  heirloom_honey: {
    id: 'heirloom_honey',
    name: 'Heirloom Honey',
    icon: '🍯',
    biomeId: 'farmstead',
    sellStars: 14,
    description: 'Wildflower honey collected beside the orchard hives.',
  },
  alpine_granite: {
    id: 'alpine_granite',
    name: 'Alpine Granite',
    icon: '🪨',
    biomeId: 'ridge',
    sellStars: 16,
    description: 'Dense mountain stone quarried along Lookout Ridge.',
  },
  frostpine_resin: {
    id: 'frostpine_resin',
    name: 'Frostpine Resin',
    icon: '❄️',
    biomeId: 'ridge',
    sellStars: 18,
    description: 'Cold-hardened sap used to waterproof roofs and skis.',
  },
  coastal_slate: {
    id: 'coastal_slate',
    name: 'Coastal Slate',
    icon: '🗿',
    biomeId: 'lighthouse',
    sellStars: 15,
    description: 'Weatherproof cliff slate that shrugs off ocean gales.',
  },
  copper_wire: {
    id: 'copper_wire',
    name: 'Beacon Copper Wire',
    icon: '⚡',
    biomeId: 'lighthouse',
    sellStars: 18,
    description: 'Storm-grade electrical cabling from the Lighthouse workshop.',
  },
  heartwood_oak: {
    id: 'heartwood_oak',
    name: 'Heartwood Oak',
    icon: '🌳',
    biomeId: 'oldtown',
    sellStars: 16,
    description: 'Centuries-old hardwood ideal for beams and guild furniture.',
  },
  wild_herbs: {
    id: 'wild_herbs',
    name: 'Woodland Herbs',
    icon: '🌿',
    biomeId: 'oldtown',
    sellStars: 12,
    description: 'Fragrant forest botanicals gathered in Whispering Woods.',
  },
  starlight_alloy: {
    id: 'starlight_alloy',
    name: 'Starlight Alloy',
    icon: '✨',
    biomeId: 'observatory',
    sellStars: 26,
    description: 'Feather-light aerospace metal forged at the Observatory.',
  },
  solar_glass: {
    id: 'solar_glass',
    name: 'Solar Lens Glass',
    icon: '🔮',
    biomeId: 'observatory',
    sellStars: 22,
    description: 'High-clarity prism glass for skylights and gadgets.',
  },
};

export interface TraversalGearDef {
  id: TraversalGearId;
  name: string;
  kind: TraversalGearKind;
  icon: string;
  unlockBiomeId: BiomeId;
  storeName: string;
  priceStars: number;
  /** Which terrain categories this gear mitigates or boosts */
  countersTerrains: readonly TerrainCategory[];
  /** On-foot speed multiplier bonus when equipped */
  speedBonus: number;
  /** Extra jump/climb or slow-fall perk */
  perkSummary: string;
  description: string;
}

export const TRAVERSAL_GEAR: Record<TraversalGearId, TraversalGearDef> = {
  cutlass_machete: {
    id: 'cutlass_machete',
    kind: 'weapon',
    name: 'Corsair Brush Cutlass',
    icon: '⚔️',
    unlockBiomeId: 'cove',
    storeName: 'Salt & Anchor Outfitters',
    priceStars: 55,
    countersTerrains: ['coastal_sand', 'shallow_water'],
    speedBonus: 1.15,
    perkSummary: '+15% speed on sand & clears coastal brush',
    description: 'A sturdy maritime blade for hacking thick shoreline brush and keeping steady footing in sand.',
  },
  grappling_hook: {
    id: 'grappling_hook',
    kind: 'gadget',
    name: 'Harbor Grappling Hook',
    icon: '🪝',
    unlockBiomeId: 'cove',
    storeName: 'Salt & Anchor Outfitters',
    priceStars: 95,
    countersTerrains: ['steep_rock', 'coastal_sand'],
    speedBonus: 1.22,
    perkSummary: '+22% climb boost & +35% jump reach on cliffs',
    description: 'Launches a braided mooring line onto rocky ledges to scale coastal cliffs effortlessly.',
  },
  harvest_scythe: {
    id: 'harvest_scythe',
    kind: 'weapon',
    name: 'Sunlit Harvest Scythe',
    icon: '🌾',
    unlockBiomeId: 'farmstead',
    storeName: 'Harvest Barn & Mudworks',
    priceStars: 50,
    countersTerrains: ['muddy_ground', 'meadow_grass'],
    speedBonus: 1.14,
    perkSummary: 'Ignores mud drag & +2× farm resource yield',
    description: 'Balanced farmer’s scythe that slices tall crops and doubles resource gathering on the flats.',
  },
  climbing_icepick: {
    id: 'climbing_icepick',
    kind: 'tool',
    name: 'Frostpine Climbing Pick',
    icon: '⛏️',
    unlockBiomeId: 'ridge',
    storeName: 'Frostpine Alpine Outpost',
    priceStars: 85,
    countersTerrains: ['steep_rock', 'snow_ice'],
    speedBonus: 1.25,
    perkSummary: 'Full traction on steep rock & alpine ice',
    description: 'Forged alpine pickaxe that bites into steep granite and snowpack without slipping.',
  },
  wind_glider: {
    id: 'wind_glider',
    kind: 'gadget',
    name: 'Ridge Wind-Glider',
    icon: '🪁',
    unlockBiomeId: 'ridge',
    storeName: 'Frostpine Alpine Outpost',
    priceStars: 130,
    countersTerrains: ['steep_rock', 'snow_ice', 'meadow_grass'],
    speedBonus: 1.18,
    perkSummary: 'Hold Space in midair to glide smoothly off peaks',
    description: 'Lightweight canvas paraglider built for soaring from Lookout Ridge across the valley.',
  },
  storm_lantern: {
    id: 'storm_lantern',
    kind: 'tool',
    name: 'Westwind Storm Lantern',
    icon: '🏮',
    unlockBiomeId: 'lighthouse',
    storeName: 'Westwind Beacon Workshop',
    priceStars: 65,
    countersTerrains: ['muddy_ground', 'shallow_water'],
    speedBonus: 1.12,
    perkSummary: 'Clears rain/storm footing penalty & bright night aura',
    description: 'Weather-sealed brass beacon that steadies your stride through squalls and coastal fog.',
  },
  woodsman_axe: {
    id: 'woodsman_axe',
    kind: 'weapon',
    name: 'Guild Woodsman Axe',
    icon: '🪓',
    unlockBiomeId: 'oldtown',
    storeName: 'Whispering Woods Forge',
    priceStars: 75,
    countersTerrains: ['dirt_trail', 'meadow_grass', 'muddy_ground'],
    speedBonus: 1.16,
    perkSummary: '+16% woodland speed & bonus timber harvest',
    description: 'Master-forged oak-handle axe prized by Old-Town rangers for clearing trails and felling timber.',
  },
  hover_boots: {
    id: 'hover_boots',
    kind: 'gadget',
    name: 'Starlight Hover-Boots',
    icon: '🥾',
    unlockBiomeId: 'observatory',
    storeName: 'Starlight Tech Lab',
    priceStars: 165,
    countersTerrains: ['muddy_ground', 'snow_ice', 'coastal_sand', 'steep_rock', 'shallow_water'],
    speedBonus: 1.32,
    perkSummary: '+32% all-terrain speed & zero surface penalty',
    description: 'Mag-cushion boots engineered at the Observatory to skim above mud, snow, sand, and stone.',
  },
};

export interface VehicleKitDef {
  id: VehicleKitId;
  name: string;
  icon: string;
  unlockBiomeId: BiomeId;
  storeName: string;
  priceStars: number;
  countersTerrains: readonly TerrainCategory[];
  /** Counters rain/storm/winter weather penalties */
  countersWeather: readonly ('rain' | 'storm' | 'winter')[];
  speedBonus: number;
  gripBonus: number;
  description: string;
}

export const VEHICLE_TERRAIN_KITS: Record<VehicleKitId, VehicleKitDef> = {
  sand_paddles: {
    id: 'sand_paddles',
    name: 'Dune Sand-Paddle Tires',
    icon: '🏖️',
    unlockBiomeId: 'cove',
    storeName: 'Salt & Anchor Outfitters',
    priceStars: 70,
    countersTerrains: ['coastal_sand', 'shallow_water'],
    countersWeather: [],
    speedBonus: 1.12,
    gripBonus: 0.35,
    description: 'Wide ribbed paddle treads that keep cars and bikes zipping across soft Pirate Cove beaches.',
  },
  mud_tires: {
    id: 'mud_tires',
    name: 'Heavy Mud-Terrain Tires',
    icon: '🛞',
    unlockBiomeId: 'farmstead',
    storeName: 'Harvest Barn & Mudworks',
    priceStars: 80,
    countersTerrains: ['muddy_ground', 'dirt_trail'],
    countersWeather: ['rain'],
    speedBonus: 1.15,
    gripBonus: 0.4,
    description: 'Deep-lug farm tires that power straight through rain-soaked dirt trails and muddy fields.',
  },
  snow_chains: {
    id: 'snow_chains',
    name: 'Studded Alpine Snow Chains',
    icon: '⛓️',
    unlockBiomeId: 'ridge',
    storeName: 'Frostpine Alpine Outpost',
    priceStars: 95,
    countersTerrains: ['snow_ice', 'steep_rock'],
    countersWeather: ['winter'],
    speedBonus: 1.18,
    gripBonus: 0.45,
    description: 'Hardened steel tire chains for full winter grip on icy roads and snowy Frostpine switchbacks.',
  },
  rain_hydro_tread: {
    id: 'rain_hydro_tread',
    name: 'Hydro-Grip Rain Kit & Wipers',
    icon: '🌧️',
    unlockBiomeId: 'lighthouse',
    storeName: 'Westwind Beacon Workshop',
    priceStars: 75,
    countersTerrains: ['paved_road', 'muddy_ground', 'shallow_water'],
    countersWeather: ['rain', 'storm'],
    speedBonus: 1.14,
    gripBonus: 0.4,
    description: 'Siped wet-weather tires and heavy storm wipers that prevent hydroplaning during downpours.',
  },
  woodland_winch: {
    id: 'woodland_winch',
    name: 'Woodland Brush Guard & Winch',
    icon: '🌲',
    unlockBiomeId: 'oldtown',
    storeName: 'Whispering Woods Forge',
    priceStars: 90,
    countersTerrains: ['dirt_trail', 'meadow_grass', 'steep_rock'],
    countersWeather: [],
    speedBonus: 1.16,
    gripBonus: 0.35,
    description: 'Reinforced timber bumper and torque winch for hauling cargo through forest trails and hills.',
  },
  mag_suspension: {
    id: 'mag_suspension',
    name: 'Starlight Mag-Lev Suspension',
    icon: '🛸',
    unlockBiomeId: 'observatory',
    storeName: 'Starlight Tech Lab',
    priceStars: 185,
    countersTerrains: ['snow_ice', 'muddy_ground', 'coastal_sand', 'steep_rock', 'dirt_trail', 'shallow_water'],
    countersWeather: ['rain', 'storm', 'winter'],
    speedBonus: 1.25,
    gripBonus: 0.5,
    description: 'Endgame adaptive magnetic suspension that smooths every terrain and weather condition on the map.',
  },
};

export interface BiomeStoreDef {
  id: string;
  name: string;
  icon: string;
  buildingType: string;
  description: string;
  unlocksGear: readonly TraversalGearId[];
  unlocksVehicleKits: readonly VehicleKitId[];
}

export interface BiomeRuleset {
  id: BiomeId;
  name: string;
  icon: string;
  category: BiomeCategory;
  center: readonly [number, number];
  /** Discovery & biome boundary radius in feet */
  radiusFt: number;
  accentColor: string;
  dominantSurface: SurfaceType;
  climateNote: string;
  resources: readonly BiomeResourceId[];
  store: BiomeStoreDef;
  /** Whether the biome starts discovered on a fresh save */
  starterUnlocked?: boolean;
}

export const BIOME_RULESETS: Record<BiomeId, BiomeRuleset> = {
  town: {
    id: 'town',
    name: 'Maple Creek Town',
    icon: '🏡',
    category: 'settlement',
    center: [0, 12],
    radiusFt: 165,
    accentColor: '#5c7c66',
    dominantSurface: 'road',
    climateNote: 'Sheltered valley floor with paved streets and gentle breezes.',
    resources: ['kiln_pine', 'red_brick'],
    starterUnlocked: true,
    store: {
      id: 'town_hardware',
      name: 'Maple Creek Hardware & Dealership',
      icon: '🏪',
      buildingType: 'Starter Supply & Auto Depot',
      description: 'Core building materials, home decor, and starter vehicles.',
      unlocksGear: [],
      unlocksVehicleKits: [],
    },
  },
  cove: {
    id: 'cove',
    name: 'Pirate Cove Harbor',
    icon: '🏴‍☠️',
    category: 'coastal',
    center: [-420, -325],
    radiusFt: 195,
    accentColor: '#2b6cb0',
    dominantSurface: 'sand',
    climateNote: 'Loose beach sand & tide flats slow regular tires; sea breezes cool the shore.',
    resources: ['driftwood_timber', 'sea_salt'],
    store: {
      id: 'cove_outfitters',
      name: 'Salt & Anchor Outfitters',
      icon: '⚓',
      buildingType: 'Harbor Outpost & Gear Dock',
      description: 'Maritime blades, cliff grappling hooks, and beach sand-paddle vehicle tires.',
      unlocksGear: ['cutlass_machete', 'grappling_hook'],
      unlocksVehicleKits: ['sand_paddles'],
    },
  },
  farmstead: {
    id: 'farmstead',
    name: 'Sunlit Farmstead',
    icon: '🌾',
    category: 'agricultural',
    center: [430, -360],
    radiusFt: 200,
    accentColor: '#d97706',
    dominantSurface: 'grass',
    climateNote: 'Fertile pastures turn deeply muddy during rainstorms; ideal for crops and herds.',
    resources: ['golden_wheat', 'heirloom_honey'],
    store: {
      id: 'farm_mudworks',
      name: 'Harvest Barn & Mudworks',
      icon: '🚜',
      buildingType: 'Agricultural Co-Op & Tire Barn',
      description: 'Farm harvesting tools and heavy mud-terrain vehicle kits.',
      unlocksGear: ['harvest_scythe'],
      unlocksVehicleKits: ['mud_tires'],
    },
  },
  ridge: {
    id: 'ridge',
    name: 'Lookout Ridge & Alps',
    icon: '🏔️',
    category: 'alpine',
    center: [0, -280],
    radiusFt: 210,
    accentColor: '#64748b',
    dominantSurface: 'rock',
    climateNote: 'High-elevation granite slopes & freezing alpine snowpack demand picks and snow chains.',
    resources: ['alpine_granite', 'frostpine_resin'],
    store: {
      id: 'alpine_outpost',
      name: 'Frostpine Alpine Outpost',
      icon: '⛺',
      buildingType: 'Mountain Ranger Lodge',
      description: 'Climbing picks, valley wind-gliders, and studded snow chains for icy climbs.',
      unlocksGear: ['climbing_icepick', 'wind_glider'],
      unlocksVehicleKits: ['snow_chains'],
    },
  },
  lighthouse: {
    id: 'lighthouse',
    name: 'Westwind Lighthouse',
    icon: '🗼',
    category: 'coastal',
    center: [-480, -60],
    radiusFt: 175,
    accentColor: '#c84b31',
    dominantSurface: 'rock',
    climateNote: 'Steep coastal headland lashed by rain squalls and ocean gusts.',
    resources: ['coastal_slate', 'copper_wire'],
    store: {
      id: 'beacon_workshop',
      name: 'Westwind Beacon Workshop',
      icon: '🔦',
      buildingType: 'Coastal Signal & Storm Workshop',
      description: 'Storm lanterns and hydro-grip wet-weather vehicle kits.',
      unlocksGear: ['storm_lantern'],
      unlocksVehicleKits: ['rain_hydro_tread'],
    },
  },
  oldtown: {
    id: 'oldtown',
    name: 'Old-Town Woods',
    icon: '🏰',
    category: 'woodland',
    center: [460, 130],
    radiusFt: 195,
    accentColor: '#7c3aed',
    dominantSurface: 'path',
    climateNote: 'Shaded medieval timber glade with mossy root trails and dense forest canopy.',
    resources: ['heartwood_oak', 'wild_herbs'],
    store: {
      id: 'woodland_forge',
      name: 'Whispering Woods Forge',
      icon: '⚒️',
      buildingType: 'Medieval Guild Smithy',
      description: 'Hand-forged woodsman axes and heavy forest brush guards & winches.',
      unlocksGear: ['woodsman_axe'],
      unlocksVehicleKits: ['woodland_winch'],
    },
  },
  observatory: {
    id: 'observatory',
    name: 'Starlight Observatory',
    icon: '🔭',
    category: 'highland_tech',
    center: [380, 460],
    radiusFt: 185,
    accentColor: '#0ea5e9',
    dominantSurface: 'grass',
    climateNote: 'Crisp high plateau above the valley fog; hub for experimental traversal tech.',
    resources: ['starlight_alloy', 'solar_glass'],
    store: {
      id: 'starlight_lab',
      name: 'Starlight Tech Lab',
      icon: '🛸',
      buildingType: 'Highland Research & Gadget Lab',
      description: 'Endgame hover-boots and all-terrain mag-lev vehicle suspension.',
      unlocksGear: ['hover_boots'],
      unlocksVehicleKits: ['mag_suspension'],
    },
  },
};

export const BIOME_LIST: readonly BiomeRuleset[] = Object.values(BIOME_RULESETS);

/** Returns the biome containing (x, z), or the nearest biome if in the open valley buffer. */
export function getBiomeAt(x: number, z: number): { biome: BiomeRuleset; insideRadius: boolean; distanceFt: number } {
  let nearest: BiomeRuleset = BIOME_RULESETS.town;
  let bestDist = Infinity;
  let insideHit: { biome: BiomeRuleset; dist: number } | null = null;

  for (const b of BIOME_LIST) {
    const d = Math.hypot(x - b.center[0], z - b.center[1]);
    if (d < bestDist) {
      bestDist = d;
      nearest = b;
    }
    if (d <= b.radiusFt && (!insideHit || d < insideHit.dist)) {
      insideHit = { biome: b, dist: d };
    }
  }

  if (insideHit) {
    return { biome: insideHit.biome, insideRadius: true, distanceFt: insideHit.dist };
  }
  return { biome: nearest, insideRadius: false, distanceFt: bestDist };
}
