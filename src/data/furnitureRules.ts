import { FurnitureType } from '../types/architecture';

export type FurnitureMount = 'floor' | 'wall' | 'window' | 'ceiling' | 'surface' | 'rug';
export type FurnitureZone = 'indoor' | 'outdoor' | 'any';
export type FurnitureFrontAxis = '+z' | '-z' | '+x' | '-x';

export interface FurnitureRuleSpec {
  /** [widthFt (local X), depthFt (local Z), heightFt (local Y)] */
  footprint: [number, number, number];
  mount: FurnitureMount;
  zone: FurnitureZone;
  /** Local axis that faces the user / room when rotationY = 0 */
  front: FurnitureFrontAxis;
  /** Height of usable tabletop / counter surface in ft (for `surface` items) */
  topHeight?: number;
  /** True for items whose back should snap flush to walls and auto-turn into the room */
  wallBacked: boolean;
  /** Default vertical mount height in ft (for wall/window/ceiling items) */
  mountHeightFt?: number;
}

const DEFAULT_RULE: FurnitureRuleSpec = {
  footprint: [3.0, 2.5, 3.0],
  mount: 'floor',
  zone: 'any',
  front: '+z',
  wallBacked: false,
};

const FOOD_RULE: FurnitureRuleSpec = {
  footprint: [1.0, 1.0, 0.9],
  mount: 'surface',
  zone: 'any',
  front: '+z',
  wallBacked: false,
};

/**
 * Single source of truth for every furniture item's physical footprint, mount type,
 * indoor/outdoor zone, front facing axis, tabletop height, and wall-snap behavior.
 */
export const FURNITURE_RULES: Partial<Record<FurnitureType, FurnitureRuleSpec>> = {
  // === Boutique Compact & Luxury ===
  daybed: { footprint: [5.6, 2.9, 2.9], mount: 'floor', zone: 'indoor', front: '+z', wallBacked: true },
  murphybed: { footprint: [4.8, 2.2, 7.2], mount: 'floor', zone: 'indoor', front: '+z', wallBacked: true },
  loveseat: { footprint: [4.6, 2.6, 2.8], mount: 'floor', zone: 'indoor', front: '+z', wallBacked: true },
  bistrotable: { footprint: [2.8, 2.8, 2.6], mount: 'floor', zone: 'any', front: '+z', topHeight: 2.5, wallBacked: false },
  vanity: { footprint: [3.2, 1.8, 4.6], mount: 'floor', zone: 'indoor', front: '+z', topHeight: 2.5, wallBacked: true },
  compactkitchen: { footprint: [4.4, 2.2, 6.2], mount: 'floor', zone: 'indoor', front: '+z', topHeight: 3.0, wallBacked: true },
  goldlamp: { footprint: [1.2, 1.2, 5.2], mount: 'floor', zone: 'indoor', front: '+z', wallBacked: false },
  clawfootmini: { footprint: [4.2, 2.4, 2.2], mount: 'floor', zone: 'indoor', front: '+z', wallBacked: true },

  // === Cozy Living & Hearth (compact footprints so more fits comfortably per room) ===
  sofa: { footprint: [5.4, 2.6, 3.0], mount: 'floor', zone: 'indoor', front: '+z', wallBacked: true },
  sectional: { footprint: [6.0, 4.6, 3.0], mount: 'floor', zone: 'indoor', front: '+z', wallBacked: true },
  fireplace: { footprint: [4.6, 2.0, 6.8], mount: 'floor', zone: 'indoor', front: '+z', topHeight: 4.2, wallBacked: true },
  tvconsole: { footprint: [4.2, 1.6, 4.0], mount: 'floor', zone: 'indoor', front: '+z', topHeight: 2.2, wallBacked: true },
  mirror: { footprint: [2.4, 0.25, 3.2], mount: 'wall', zone: 'indoor', front: '+z', wallBacked: true, mountHeightFt: 3.4 },
  table: { footprint: [2.4, 2.4, 1.9], mount: 'floor', zone: 'any', front: '+z', topHeight: 1.9, wallBacked: false },
  rug: { footprint: [7.0, 4.5, 0.1], mount: 'rug', zone: 'indoor', front: '+z', wallBacked: false },
  roundrug: { footprint: [5.5, 5.5, 0.1], mount: 'rug', zone: 'indoor', front: '+z', wallBacked: false },
  accentchair: { footprint: [2.3, 2.3, 3.0], mount: 'floor', zone: 'indoor', front: '+z', wallBacked: false },
  curtains: { footprint: [4.2, 0.35, 4.8], mount: 'window', zone: 'indoor', front: '+z', wallBacked: true, mountHeightFt: 2.4 },
  lamp: { footprint: [1.2, 1.2, 5.5], mount: 'floor', zone: 'indoor', front: '+z', wallBacked: false },
  chandelier: { footprint: [2.6, 2.6, 2.0], mount: 'ceiling', zone: 'indoor', front: '+z', wallBacked: false, mountHeightFt: 5.8 },

  // === Dream Kitchen & Cafe ===
  counter: { footprint: [3.6, 2.0, 3.5], mount: 'floor', zone: 'indoor', front: '+z', topHeight: 3.0, wallBacked: true },
  fridge: { footprint: [2.5, 2.2, 6.2], mount: 'floor', zone: 'indoor', front: '+z', wallBacked: true },
  stove: { footprint: [2.8, 2.2, 3.6], mount: 'floor', zone: 'indoor', front: '+z', topHeight: 3.0, wallBacked: true },
  dining: { footprint: [4.0, 4.0, 2.7], mount: 'floor', zone: 'any', front: '+z', topHeight: 2.65, wallBacked: false },
  cake: FOOD_RULE,
  cupcake: FOOD_RULE,
  donut: FOOD_RULE,
  milkshake: FOOD_RULE,
  icecream: FOOD_RULE,
  burger: FOOD_RULE,
  ramen: FOOD_RULE,
  sushi: FOOD_RULE,
  dango: FOOD_RULE,

  // === Bedroom & Studio ===
  bed: { footprint: [5.4, 5.8, 3.2], mount: 'floor', zone: 'indoor', front: '+z', wallBacked: true },
  bunkbed: { footprint: [5.6, 3.2, 6.2], mount: 'floor', zone: 'indoor', front: '+z', wallBacked: true },
  desk: { footprint: [4.0, 2.0, 2.8], mount: 'floor', zone: 'indoor', front: '+z', topHeight: 2.6, wallBacked: true },
  nightstand: { footprint: [1.6, 1.5, 2.2], mount: 'floor', zone: 'indoor', front: '+z', topHeight: 2.1, wallBacked: true },
  dresser: { footprint: [3.6, 1.8, 3.0], mount: 'floor', zone: 'indoor', front: '+z', topHeight: 3.0, wallBacked: true },
  bookshelf: { footprint: [3.0, 1.2, 6.2], mount: 'floor', zone: 'indoor', front: '+z', wallBacked: true },
  twinbed: { footprint: [3.4, 5.8, 3.0], mount: 'floor', zone: 'indoor', front: '+z', wallBacked: true },
  studydesk: { footprint: [3.6, 2.0, 2.7], mount: 'floor', zone: 'indoor', front: '+z', topHeight: 2.6, wallBacked: true },
  officechair: { footprint: [1.8, 1.8, 3.2], mount: 'floor', zone: 'indoor', front: '+z', wallBacked: false },
  wardrobe: { footprint: [3.2, 1.8, 6.6], mount: 'floor', zone: 'indoor', front: '+z', wallBacked: true },
  shortcloset: { footprint: [2.8, 1.6, 3.4], mount: 'floor', zone: 'indoor', front: '+z', topHeight: 3.3, wallBacked: true },
  bookcasebooks: { footprint: [3.0, 1.2, 6.2], mount: 'floor', zone: 'indoor', front: '+z', wallBacked: true },
  barstool: { footprint: [1.3, 1.3, 2.4], mount: 'floor', zone: 'indoor', front: '+z', wallBacked: false },
  loftdeck: { footprint: [7.6, 9.6, 7.2], mount: 'floor', zone: 'indoor', front: '+z', wallBacked: false },

  // === Bathroom & Laundry ===
  bathtub: { footprint: [4.6, 2.2, 2.2], mount: 'floor', zone: 'indoor', front: '+z', wallBacked: true },
  shower: { footprint: [3.0, 3.0, 7.2], mount: 'floor', zone: 'indoor', front: '+z', wallBacked: true },
  bsink: { footprint: [2.6, 1.8, 3.2], mount: 'floor', zone: 'indoor', front: '+z', topHeight: 2.9, wallBacked: true },
  toilet: { footprint: [1.6, 2.1, 2.8], mount: 'floor', zone: 'indoor', front: '+z', wallBacked: true },
  washer: { footprint: [2.2, 2.1, 3.2], mount: 'floor', zone: 'indoor', front: '+z', topHeight: 3.1, wallBacked: true },

  // === Wall Fixtures & Architectural Details (snap to any wall at realistic height!) ===
  lightswitch: { footprint: [0.45, 0.1, 0.65], mount: 'wall', zone: 'indoor', front: '+z', wallBacked: true, mountHeightFt: 4.0 },
  outlet: { footprint: [0.45, 0.1, 0.6], mount: 'wall', zone: 'indoor', front: '+z', wallBacked: true, mountHeightFt: 1.2 },
  thermostat: { footprint: [0.65, 0.14, 0.65], mount: 'wall', zone: 'indoor', front: '+z', wallBacked: true, mountHeightFt: 4.6 },
  wallclock: { footprint: [1.3, 0.18, 1.3], mount: 'wall', zone: 'indoor', front: '+z', wallBacked: true, mountHeightFt: 5.5 },
  framedart: { footprint: [2.0, 0.14, 1.6], mount: 'wall', zone: 'indoor', front: '+z', wallBacked: true, mountHeightFt: 4.8 },
  wallshelf: { footprint: [2.6, 0.8, 0.35], mount: 'wall', zone: 'indoor', front: '+z', topHeight: 0.35, wallBacked: true, mountHeightFt: 4.4 },
  wallsconce: { footprint: [0.7, 0.55, 1.1], mount: 'wall', zone: 'indoor', front: '+z', wallBacked: true, mountHeightFt: 5.3 },
  coathooks: { footprint: [1.8, 0.3, 0.55], mount: 'wall', zone: 'indoor', front: '+z', wallBacked: true, mountHeightFt: 4.7 },
  towelrack: { footprint: [1.8, 0.3, 0.45], mount: 'wall', zone: 'indoor', front: '+z', wallBacked: true, mountHeightFt: 3.8 },
  chalkboard: { footprint: [2.2, 0.14, 1.6], mount: 'wall', zone: 'indoor', front: '+z', wallBacked: true, mountHeightFt: 4.7 },

  // === Tiny Tabletop Accents (sit on tables, desks, counters & wall shelves!) ===
  desklamp: { footprint: [0.7, 0.7, 1.3], mount: 'surface', zone: 'any', front: '+z', wallBacked: false },
  succulent: { footprint: [0.6, 0.6, 0.8], mount: 'surface', zone: 'any', front: '+z', wallBacked: false },
  coffeemaker: { footprint: [1.0, 0.9, 1.2], mount: 'surface', zone: 'indoor', front: '+z', wallBacked: false },
  toaster: { footprint: [0.9, 0.7, 0.75], mount: 'surface', zone: 'indoor', front: '+z', wallBacked: false },
  bookstack: { footprint: [0.9, 0.7, 0.6], mount: 'surface', zone: 'any', front: '+z', wallBacked: false },
  candle: { footprint: [0.45, 0.45, 0.55], mount: 'surface', zone: 'any', front: '+z', wallBacked: false },
  flowervase: { footprint: [0.65, 0.65, 1.1], mount: 'surface', zone: 'any', front: '+z', wallBacked: false },
  alarmclock: { footprint: [0.55, 0.4, 0.55], mount: 'surface', zone: 'indoor', front: '+z', wallBacked: false },

  // === Compact 1'-2' Nook Furniture (fits tiny squares & cozy corners!) ===
  pouf: { footprint: [1.5, 1.5, 1.2], mount: 'floor', zone: 'indoor', front: '+z', wallBacked: false },
  sidetable: { footprint: [1.5, 1.5, 1.9], mount: 'floor', zone: 'any', front: '+z', topHeight: 1.9, wallBacked: false },
  shoerack: { footprint: [2.4, 1.2, 1.6], mount: 'floor', zone: 'indoor', front: '+z', topHeight: 1.6, wallBacked: true },
  laundrybasket: { footprint: [1.4, 1.4, 1.9], mount: 'floor', zone: 'indoor', front: '+z', wallBacked: false },
  petbed: { footprint: [1.8, 1.5, 0.5], mount: 'floor', zone: 'any', front: '+z', wallBacked: false },
  coatstand: { footprint: [1.3, 1.3, 5.4], mount: 'floor', zone: 'indoor', front: '+z', wallBacked: false },
  minifridge: { footprint: [1.6, 1.6, 2.5], mount: 'floor', zone: 'indoor', front: '+z', topHeight: 2.5, wallBacked: true },
  stepstool: { footprint: [1.2, 1.1, 1.1], mount: 'floor', zone: 'any', front: '+z', topHeight: 1.1, wallBacked: false },

  // === Garden & Porch ===
  rocker: { footprint: [2.6, 2.8, 3.2], mount: 'floor', zone: 'any', front: '+z', wallBacked: false },
  planter: { footprint: [3.6, 1.6, 2.0], mount: 'floor', zone: 'any', front: '+z', wallBacked: false },
  plant: { footprint: [2.0, 2.0, 4.6], mount: 'floor', zone: 'any', front: '+z', wallBacked: false },
  patiolight: { footprint: [1.4, 1.4, 3.6], mount: 'floor', zone: 'outdoor', front: '+z', wallBacked: false },
  walkway: { footprint: [4.0, 4.0, 0.15], mount: 'rug', zone: 'outdoor', front: '+z', wallBacked: false },
  picketfence: { footprint: [6.0, 0.6, 3.4], mount: 'floor', zone: 'outdoor', front: '+z', wallBacked: false },
  fence: { footprint: [6.0, 0.6, 3.6], mount: 'floor', zone: 'outdoor', front: '+z', wallBacked: false },
  well: { footprint: [4.2, 4.2, 6.4], mount: 'floor', zone: 'outdoor', front: '+z', wallBacked: false },
  coop: { footprint: [5.2, 4.2, 5.0], mount: 'floor', zone: 'outdoor', front: '+z', wallBacked: false },
  mapletree: { footprint: [5.5, 5.5, 15.5], mount: 'floor', zone: 'outdoor', front: '+z', wallBacked: false },
  birchtree: { footprint: [5.0, 5.0, 16.0], mount: 'floor', zone: 'outdoor', front: '+z', wallBacked: false },
  flowerbush: { footprint: [2.4, 2.4, 2.2], mount: 'floor', zone: 'outdoor', front: '+z', wallBacked: false },
  flowerclump: { footprint: [2.2, 2.2, 1.2], mount: 'floor', zone: 'outdoor', front: '+z', wallBacked: false },
  sakuratree: { footprint: [5.5, 5.5, 12.0], mount: 'floor', zone: 'outdoor', front: '+z', wallBacked: false },
  bamboo: { footprint: [2.2, 2.2, 8.5], mount: 'floor', zone: 'outdoor', front: '+z', wallBacked: false },
  paperlantern: { footprint: [1.4, 1.4, 2.6], mount: 'floor', zone: 'any', front: '+z', wallBacked: false },
  bicycle: { footprint: [4.4, 1.6, 3.4], mount: 'floor', zone: 'outdoor', front: '+z', wallBacked: false },

  // === Pets & Farm Friends ===
  pug: { footprint: [1.8, 2.2, 2.0], mount: 'floor', zone: 'any', front: '+z', wallBacked: false },
  horse: { footprint: [3.2, 5.6, 5.6], mount: 'floor', zone: 'outdoor', front: '+z', wallBacked: false },
  llama: { footprint: [2.4, 4.2, 5.2], mount: 'floor', zone: 'outdoor', front: '+z', wallBacked: false },
  sheep: { footprint: [2.4, 3.4, 3.0], mount: 'floor', zone: 'outdoor', front: '+z', wallBacked: false },
  pig: { footprint: [2.4, 3.4, 2.6], mount: 'floor', zone: 'outdoor', front: '+z', wallBacked: false },
  cow: { footprint: [3.2, 5.4, 4.8], mount: 'floor', zone: 'outdoor', front: '+z', wallBacked: false },
  zebra: { footprint: [3.0, 5.4, 5.2], mount: 'floor', zone: 'outdoor', front: '+z', wallBacked: false },
  barn: { footprint: [16.0, 14.0, 12.0], mount: 'floor', zone: 'outdoor', front: '+z', wallBacked: false },
  silo: { footprint: [8.0, 8.0, 24.0], mount: 'floor', zone: 'outdoor', front: '+z', wallBacked: false },
  windmill: { footprint: [8.0, 8.0, 26.0], mount: 'floor', zone: 'outdoor', front: '+z', wallBacked: false },

  // === Street & Curbside ===
  mailbox: { footprint: [1.4, 1.6, 4.2], mount: 'floor', zone: 'outdoor', front: '+z', wallBacked: false },
  parkbench: { footprint: [5.0, 2.2, 3.0], mount: 'floor', zone: 'outdoor', front: '+z', wallBacked: false },
  firehydrant: { footprint: [1.4, 1.4, 2.6], mount: 'floor', zone: 'outdoor', front: '+z', wallBacked: false },
  trashbin: { footprint: [2.0, 2.0, 3.2], mount: 'floor', zone: 'outdoor', front: '+z', wallBacked: false },
  streetlight: { footprint: [1.6, 1.6, 12.0], mount: 'floor', zone: 'outdoor', front: '+z', wallBacked: false },
  doublestreetlight: { footprint: [2.4, 1.6, 12.5], mount: 'floor', zone: 'outdoor', front: '+z', wallBacked: false },
  stopsign: { footprint: [1.4, 1.4, 7.5], mount: 'floor', zone: 'outdoor', front: '+z', wallBacked: false },
  yieldsign: { footprint: [1.4, 1.4, 7.2], mount: 'floor', zone: 'outdoor', front: '+z', wallBacked: false },
  noparkingsign: { footprint: [1.4, 1.4, 7.2], mount: 'floor', zone: 'outdoor', front: '+z', wallBacked: false },

  // === Worlds & Storybook MegaKit Collection ===
  coffeetable: { footprint: [3.2, 1.8, 1.5], mount: 'floor', zone: 'indoor', front: '+z', topHeight: 1.5, wallBacked: false },
  cushionedchair: { footprint: [2.2, 2.2, 3.0], mount: 'floor', zone: 'indoor', front: '+z', wallBacked: false },
  cookieplate: { footprint: [1.0, 1.0, 0.4], mount: 'surface', zone: 'indoor', front: '+z', wallBacked: false },
  candelabra: { footprint: [0.9, 0.9, 1.3], mount: 'surface', zone: 'indoor', front: '+z', wallBacked: false },
  bookstand: { footprint: [1.8, 1.6, 3.6], mount: 'floor', zone: 'indoor', front: '+z', wallBacked: true },
  applebarrel: { footprint: [2.2, 2.2, 2.8], mount: 'floor', zone: 'any', front: '+z', wallBacked: false },
  treasurechest: { footprint: [2.6, 1.8, 2.2], mount: 'floor', zone: 'any', front: '+z', wallBacked: true },
  pirateanchor: { footprint: [2.4, 1.4, 3.2], mount: 'floor', zone: 'outdoor', front: '+z', wallBacked: false },
  techdesk: { footprint: [4.4, 2.2, 2.6], mount: 'floor', zone: 'indoor', front: '+z', topHeight: 2.6, wallBacked: true },
  pinetree: { footprint: [5.5, 5.5, 16.5], mount: 'floor', zone: 'outdoor', front: '+z', wallBacked: false },
  steppingstone: { footprint: [3.6, 3.6, 0.18], mount: 'rug', zone: 'outdoor', front: '+z', wallBacked: false },
  ranchfence: { footprint: [6.0, 0.6, 3.4], mount: 'floor', zone: 'outdoor', front: '+z', wallBacked: false },
  appletree: { footprint: [4.5, 4.5, 12.5], mount: 'floor', zone: 'outdoor', front: '+z', wallBacked: false },
  pumpkinpatch: { footprint: [2.4, 2.4, 1.8], mount: 'floor', zone: 'outdoor', front: '+z', wallBacked: false },
  cornstalk: { footprint: [1.8, 1.8, 5.2], mount: 'floor', zone: 'outdoor', front: '+z', wallBacked: false },
  goalflag: { footprint: [1.6, 1.6, 7.5], mount: 'floor', zone: 'outdoor', front: '+z', wallBacked: false },
};

export function getFurnitureRule(type: FurnitureType): FurnitureRuleSpec {
  return FURNITURE_RULES[type] ?? DEFAULT_RULE;
}
