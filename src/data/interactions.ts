/**
 * Hearth & Beam — "Life" data: what every piece of furniture lets you do,
 * and every building material you can buy, carry and install.
 *
 * Furniture coordinates are LOCAL to the furniture item, in feet:
 *   +Z = the front of the furniture (the side you sit on / walk up to)
 *   y  = height of the seat / mattress surface above the floor
 * Tune seat heights here if a model's cushion sits higher or lower.
 */

export type NeedKey = 'hunger' | 'energy' | 'fun' | 'hygiene';
export type Needs = Record<NeedKey, number>;

export const NEED_INFO: Record<NeedKey, { label: string; icon: string; color: string; lowTip: string }> = {
  hunger: { label: 'Hunger', icon: '🍔', color: '#e9a23b', lowTip: 'Your tummy is rumbling! Grab a snack from the fridge or cook a meal.' },
  energy: { label: 'Energy', icon: '⚡', color: '#5b8def', lowTip: "You're getting sleepy… take a nap in a bed!" },
  fun: { label: 'Fun', icon: '🎈', color: '#d96aa7', lowTip: 'Feeling bored! Watch TV, read a book or pet the pug.' },
  hygiene: { label: 'Hygiene', icon: '🛁', color: '#3fb7a5', lowTip: 'Time to freshen up! Take a shower or a bath.' },
};

/** How fast each need empties while playing (points per second). 100 → 0 in roughly 15–30 minutes. */
export const NEED_DRAIN_PER_SEC: Needs = {
  hunger: 100 / (20 * 60),
  energy: 100 / (30 * 60),
  fun: 100 / (15 * 60),
  hygiene: 100 / (25 * 60),
};

/** Avatar poses (CozyAvatar knows how to act each one out) */
export type Pose =
  | 'stand'
  | 'sit'
  | 'floorsit'
  | 'lie'
  | 'eat'
  | 'read'
  | 'work'
  | 'shower'
  | 'wash'
  | 'cook'
  | 'pet'
  | 'carry'
  | 'hammer'
  | 'roll'
  | 'hang'
  | 'trowel'
  | 'prime'
  | 'fold'
  | 'pull';

export interface SeatSpot {
  x: number;
  z: number;
  /** Seat surface height (ft) */
  y: number;
  /** Extra facing rotation relative to the furniture front (radians). 0 = faces furniture front. */
  yaw?: number;
}

export type SpotKind = 'seat' | 'bed' | 'bed2' | 'front' | 'floorFront' | 'center' | 'tv';

export interface FurnitureActionDef {
  id: string;
  label: string;
  icon: string;
  pose: Pose;
  spot: SpotKind;
  /** Timed actions finish by themselves after this many seconds */
  duration?: number;
  /** Need points gained per second while doing it (continuous) */
  perSecond?: Partial<Needs>;
  /** Need points gained once when a timed action finishes */
  onFinish?: Partial<Needs>;
  /** Continuous actions stop automatically when this need is full */
  endWhenFull?: NeedKey;
  /** Small "prop" shown with the avatar while doing it */
  prop?: 'plate' | 'book' | 'bubbles' | 'steam' | 'zzz' | 'tv' | 'snack' | 'sparkle' | 'heart';
  /** Status text shown in the activity bar */
  status: string;
}

export interface FurnitureInteractable {
  name: string;
  icon: string;
  seats?: SeatSpot[];
  /** Mattress surface: center of the sleeping area */
  bed?: SeatSpot;
  /** Second bed level (top bunk) */
  bed2?: SeatSpot;
  /** How far in front to stand (ft) for 'front' / 'floorFront' actions */
  frontDist?: number;
  actions: FurnitureActionDef[];
  /** Can be picked up and carried around (small items) */
  carryable?: { pickLabel: string; dropLabel: string; rolled?: boolean };
}

const SIT: FurnitureActionDef = {
  id: 'sit',
  label: 'Sit',
  icon: '🪑',
  pose: 'sit',
  spot: 'seat',
  perSecond: { energy: 0.6 },
  status: 'Sitting & relaxing',
};

const EAT_FOOD: FurnitureActionDef = {
  id: 'eat',
  label: 'Eat',
  icon: '😋',
  pose: 'eat',
  spot: 'front',
  duration: 4,
  onFinish: { hunger: 35 },
  prop: 'snack',
  status: 'Munching…',
};

const PICKUP_SMALL = { pickLabel: 'Pick Up', dropLabel: 'Set Down' };

const FOOD_NAMES: Record<string, string> = {
  cake: 'Bakery Cake',
  cupcake: 'Cupcake',
  donut: 'Donut',
  milkshake: 'Milkshake',
  icecream: 'Ice Cream',
  burger: 'Burger',
  ramen: 'Ramen',
  sushi: 'Sushi',
  dango: 'Dango',
};

const foodEntries: Record<string, FurnitureInteractable> = {};
for (const [type, name] of Object.entries(FOOD_NAMES)) {
  foodEntries[type] = {
    name,
    icon: '🍰',
    frontDist: 1.8,
    actions: [EAT_FOOD],
    carryable: PICKUP_SMALL,
  };
}

const PET = (name: string): FurnitureInteractable => ({
  name,
  icon: '🐾',
  frontDist: 2.4,
  actions: [
    {
      id: 'pet',
      label: 'Pet',
      icon: '🤗',
      pose: 'pet',
      spot: 'front',
      duration: 3,
      onFinish: { fun: 15 },
      prop: 'heart',
      status: `Petting the ${name.toLowerCase()}`,
    },
  ],
});

export const FURNITURE_INTERACTIONS: Record<string, FurnitureInteractable> = {
  // ---------- Seating ----------
  sofa: {
    name: 'Sofa',
    icon: '🛋️',
    seats: [
      { x: -2.0, z: 0.25, y: 1.4 },
      { x: 0, z: 0.25, y: 1.4 },
      { x: 2.0, z: 0.25, y: 1.4 },
    ],
    actions: [SIT],
  },
  sectional: {
    name: 'Sectional',
    icon: '🛋️',
    seats: [
      { x: -2.2, z: 0.5, y: 1.4 },
      { x: -0.2, z: 0.5, y: 1.4 },
      { x: 1.8, z: 0.5, y: 1.4 },
    ],
    actions: [SIT],
  },
  accentchair: { name: 'Armchair', icon: '🪑', seats: [{ x: 0, z: 0.15, y: 1.45 }], actions: [SIT] },
  rocker: { name: 'Porch Rocker', icon: '🪑', seats: [{ x: 0, z: 0.1, y: 1.45 }], actions: [{ ...SIT, label: 'Rock', status: 'Rocking on the porch' }] },
  parkbench: {
    name: 'Park Bench',
    icon: '🪑',
    seats: [
      { x: -1.3, z: 0.15, y: 1.55 },
      { x: 1.3, z: 0.15, y: 1.55 },
    ],
    actions: [SIT],
  },
  officechair: { name: 'Office Chair', icon: '🪑', seats: [{ x: 0, z: 0, y: 1.6 }], actions: [SIT] },
  barstool: { name: 'Stool', icon: '🪑', seats: [{ x: 0, z: 0, y: 2.2 }], actions: [SIT] },
  dining: {
    name: 'Dining Table',
    icon: '🍽️',
    // The table model is a 7'×4' oval with no chairs, so InteractionController draws
    // 4 wooden chairs here (2 per long side), each facing the table. Seats match DINING_CHAIRS.
    seats: [
      { x: -1.6, z: 3.0, y: 1.5, yaw: Math.PI },
      { x: 1.6, z: 3.0, y: 1.5, yaw: Math.PI },
      { x: -1.6, z: -3.0, y: 1.5, yaw: 0 },
      { x: 1.6, z: -3.0, y: 1.5, yaw: 0 },
    ],
    actions: [
      {
        id: 'eatmeal',
        label: 'Eat a Meal',
        icon: '🍝',
        pose: 'eat',
        spot: 'seat',
        perSecond: { hunger: 7 },
        endWhenFull: 'hunger',
        prop: 'plate',
        status: 'Eating dinner at the table',
      },
      SIT,
    ],
  },

  // ---------- Beds ----------
  bed: {
    name: 'King Bed',
    icon: '🛏️',
    bed: { x: 0, z: 0.4, y: 2.0 },
    seats: [{ x: 0, z: 3.3, y: 2.0 }],
    actions: [
      { id: 'sleep', label: 'Sleep', icon: '😴', pose: 'lie', spot: 'bed', perSecond: { energy: 6 }, endWhenFull: 'energy', prop: 'zzz', status: 'Sleeping… sweet dreams' },
      { ...SIT, label: 'Sit on Edge' },
    ],
  },
  twinbed: {
    name: 'Twin Bed',
    icon: '🛏️',
    bed: { x: 0, z: 0.3, y: 1.7 },
    actions: [{ id: 'sleep', label: 'Sleep', icon: '😴', pose: 'lie', spot: 'bed', perSecond: { energy: 6 }, endWhenFull: 'energy', prop: 'zzz', status: 'Sleeping… sweet dreams' }],
  },
  bunkbed: {
    name: 'Bunk Bed',
    icon: '🛏️',
    bed: { x: 0, z: 0.3, y: 1.25 },
    bed2: { x: 0, z: 0.3, y: 4.35 },
    actions: [
      { id: 'sleep', label: 'Bottom Bunk', icon: '😴', pose: 'lie', spot: 'bed', perSecond: { energy: 6 }, endWhenFull: 'energy', prop: 'zzz', status: 'Sleeping on the bottom bunk' },
      { id: 'sleeptop', label: 'Top Bunk', icon: '🌙', pose: 'lie', spot: 'bed2', perSecond: { energy: 6 }, endWhenFull: 'energy', prop: 'zzz', status: 'Sleeping on the top bunk' },
    ],
  },
  // ---------- Boutique Compact & Luxury Collection ----------
  daybed: {
    name: 'Velvet Daybed',
    icon: '🛋️',
    bed: { x: 0, z: 0.15, y: 1.72, yaw: Math.PI / 2 },
    seats: [
      { x: -1.1, z: 0.35, y: 1.72 },
      { x: 1.1, z: 0.35, y: 1.72 },
    ],
    actions: [
      { id: 'sleep', label: 'Nap / Sleep', icon: '😴', pose: 'lie', spot: 'bed', perSecond: { energy: 6.5 }, endWhenFull: 'energy', prop: 'zzz', status: 'Napping on the velvet daybed' },
      { ...SIT, label: 'Lounge', status: 'Lounging on the velvet daybed' },
    ],
  },
  murphybed: {
    name: 'Walnut Murphy Bed',
    icon: '🛏️',
    bed: { x: 0, z: 0.35, y: 1.7 },
    actions: [
      { id: 'sleep', label: 'Sleep', icon: '😴', pose: 'lie', spot: 'bed', perSecond: { energy: 7 }, endWhenFull: 'energy', prop: 'zzz', status: 'Sleeping in the walnut Murphy bed' },
    ],
  },
  loveseat: {
    name: 'Velvet Loveseat',
    icon: '🛋️',
    seats: [
      { x: -0.95, z: 0.25, y: 1.42 },
      { x: 0.95, z: 0.25, y: 1.42 },
    ],
    actions: [SIT],
  },
  bistrotable: {
    name: 'Marble Bistro Set',
    icon: '🥂',
    seats: [
      { x: -1.85, z: 0, y: 1.5, yaw: Math.PI / 2 },
      { x: 1.85, z: 0, y: 1.5, yaw: -Math.PI / 2 },
    ],
    actions: [
      { id: 'eatmeal', label: 'Dine at Bistro', icon: '🥐', pose: 'eat', spot: 'seat', perSecond: { hunger: 8 }, endWhenFull: 'hunger', prop: 'plate', status: 'Dining at the marble bistro table' },
      SIT,
    ],
  },
  vanity: {
    name: 'Gilded Vanity',
    icon: '🪞',
    frontDist: 2.1,
    actions: [
      { id: 'freshen', label: 'Freshen Up', icon: '✨', pose: 'wash', spot: 'front', duration: 4, onFinish: { hygiene: 28, fun: 16 }, prop: 'sparkle', status: 'Freshening up at the gilded vanity' },
    ],
  },
  compactkitchen: {
    name: 'Boutique Kitchenette',
    icon: '🍳',
    frontDist: 2.3,
    actions: [
      { id: 'cook', label: 'Cook Gourmet Meal', icon: '🍝', pose: 'cook', spot: 'front', duration: 5, onFinish: { hunger: 45, fun: 8 }, prop: 'steam', status: 'Cooking at the boutique kitchenette' },
      { id: 'snack', label: 'Grab Chilled Snack', icon: '🍓', pose: 'eat', spot: 'front', duration: 3, onFinish: { hunger: 25 }, prop: 'snack', status: 'Enjoying a quick snack' },
    ],
  },
  clawfootmini: {
    name: 'Petite Clawfoot Tub',
    icon: '🛁',
    frontDist: 2.3,
    actions: [
      { id: 'bath', label: 'Luxury Bubble Bath', icon: '🫧', pose: 'shower', spot: 'front', perSecond: { hygiene: 9, fun: 4 }, endWhenFull: 'hygiene', prop: 'bubbles', status: 'Soaking in the petite brass clawfoot tub' },
    ],
  },

  // ---------- Living ----------
  tvconsole: {
    name: 'TV',
    icon: '📺',
    actions: [
      { id: 'watchtv', label: 'Watch TV', icon: '📺', pose: 'sit', spot: 'tv', perSecond: { fun: 6 }, endWhenFull: 'fun', prop: 'tv', status: 'Watching cartoons' },
    ],
  },
  fireplace: {
    name: 'Fireplace',
    icon: '🔥',
    frontDist: 4,
    actions: [
      { id: 'warm', label: 'Warm Up', icon: '🔥', pose: 'floorsit', spot: 'floorFront', perSecond: { energy: 1, fun: 2 }, status: 'Warming up by the fire' },
    ],
  },
  bookshelf: {
    name: 'Bookshelf',
    icon: '📚',
    frontDist: 2.6,
    actions: [{ id: 'read', label: 'Read a Book', icon: '📖', pose: 'read', spot: 'floorFront', perSecond: { fun: 3.5 }, endWhenFull: 'fun', prop: 'book', status: 'Reading a story' }],
  },
  bookcasebooks: {
    name: 'Bookcase',
    icon: '📚',
    frontDist: 2.6,
    actions: [{ id: 'read', label: 'Read a Book', icon: '📖', pose: 'read', spot: 'floorFront', perSecond: { fun: 3.5 }, endWhenFull: 'fun', prop: 'book', status: 'Reading a story' }],
  },
  desk: {
    name: 'Drafting Desk',
    icon: '📐',
    frontDist: 2.0,
    actions: [{ id: 'draw', label: 'Draw Blueprints', icon: '✏️', pose: 'work', spot: 'front', perSecond: { fun: 2.5 }, endWhenFull: 'fun', prop: 'sparkle', status: 'Drawing house plans' }],
  },
  studydesk: {
    name: 'Study Desk',
    icon: '📝',
    frontDist: 2.0,
    actions: [{ id: 'homework', label: 'Do Homework', icon: '✏️', pose: 'work', spot: 'front', duration: 6, onFinish: { fun: 10 }, prop: 'sparkle', status: 'Doing homework' }],
  },
  rug: { name: 'Rug', icon: '🧶', actions: [], carryable: { pickLabel: 'Roll Up', dropLabel: 'Unroll Rug', rolled: true } },
  roundrug: { name: 'Round Rug', icon: '🧶', actions: [], carryable: { pickLabel: 'Roll Up', dropLabel: 'Unroll Rug', rolled: true } },
  plant: { name: 'Potted Plant', icon: '🪴', actions: [], carryable: PICKUP_SMALL },
  lamp: { name: 'Floor Lamp', icon: '💡', actions: [], carryable: PICKUP_SMALL },

  // ---------- Kitchen ----------
  fridge: {
    name: 'Fridge',
    icon: '🧊',
    frontDist: 2.2,
    actions: [{ id: 'snack', label: 'Grab a Snack', icon: '🍎', pose: 'eat', spot: 'front', duration: 3, onFinish: { hunger: 25 }, prop: 'snack', status: 'Snacking' }],
  },
  stove: {
    name: 'Stove',
    icon: '🍳',
    frontDist: 2.0,
    actions: [{ id: 'cook', label: 'Cook a Meal', icon: '🍳', pose: 'cook', spot: 'front', duration: 6, onFinish: { hunger: 55 }, prop: 'steam', status: 'Cooking something yummy' }],
  },
  counter: {
    name: 'Kitchen Sink',
    icon: '🚰',
    frontDist: 2.0,
    actions: [
      { id: 'washhands', label: 'Wash Hands', icon: '🧼', pose: 'wash', spot: 'front', duration: 3, onFinish: { hygiene: 12 }, prop: 'bubbles', status: 'Washing hands' },
      { id: 'dishes', label: 'Wash Dishes', icon: '🍽️', pose: 'wash', spot: 'front', duration: 5, onFinish: { fun: 4, hygiene: 4 }, prop: 'bubbles', status: 'Washing the dishes' },
    ],
  },
  ...foodEntries,

  // ---------- Bathroom ----------
  bathtub: {
    name: 'Bathtub',
    icon: '🛁',
    bed: { x: 0, z: 0, y: 0.9 },
    actions: [{ id: 'bath', label: 'Take a Bath', icon: '🛁', pose: 'lie', spot: 'bed', perSecond: { hygiene: 7, fun: 1 }, endWhenFull: 'hygiene', prop: 'bubbles', status: 'Bubble bath time' }],
  },
  shower: {
    name: 'Shower',
    icon: '🚿',
    actions: [{ id: 'shower', label: 'Shower', icon: '🚿', pose: 'shower', spot: 'center', perSecond: { hygiene: 9 }, endWhenFull: 'hygiene', prop: 'bubbles', status: 'Showering' }],
  },
  bsink: {
    name: 'Vanity Sink',
    icon: '🚰',
    frontDist: 1.9,
    actions: [{ id: 'washhands', label: 'Wash Hands', icon: '🧼', pose: 'wash', spot: 'front', duration: 3, onFinish: { hygiene: 12 }, prop: 'bubbles', status: 'Washing hands' }],
  },
  toilet: {
    name: 'Toilet',
    icon: '🚽',
    seats: [{ x: 0, z: 0.15, y: 1.5 }],
    actions: [
      {
        id: 'usetoilet',
        label: 'Use Toilet',
        icon: '🚽',
        pose: 'sit',
        spot: 'seat',
        duration: 3.5,
        onFinish: { hygiene: 20, fun: 4 },
        status: 'Using the restroom',
      },
    ],
  },
  washer: {
    name: 'Washer',
    icon: '🧺',
    frontDist: 2.0,
    actions: [{ id: 'laundry', label: 'Do Laundry', icon: '🧺', pose: 'wash', spot: 'front', duration: 4, onFinish: { hygiene: 15 }, prop: 'bubbles', status: 'Doing laundry' }],
  },

  // ---------- Wall Fixtures & Tiny Nooks ----------
  lightswitch: {
    name: 'Light Switch',
    icon: '💡',
    frontDist: 1.6,
    actions: [{ id: 'flipswitch', label: 'Flip Switch', icon: '💡', pose: 'work', spot: 'front', duration: 1.0, onFinish: { fun: 5 }, prop: 'sparkle', status: 'Flipping the light switch' }],
  },
  thermostat: {
    name: 'Smart Thermostat',
    icon: '🌡️',
    frontDist: 1.6,
    actions: [{ id: 'adjusttemp', label: 'Adjust Temp', icon: '🌡️', pose: 'work', spot: 'front', duration: 1.5, onFinish: { fun: 6 }, prop: 'sparkle', status: 'Setting cozy room temperature' }],
  },
  coffeemaker: {
    name: 'Espresso Maker',
    icon: '☕',
    frontDist: 2.0,
    actions: [{ id: 'brewcoffee', label: 'Brew Coffee', icon: '☕', pose: 'eat', spot: 'front', duration: 3, onFinish: { energy: 18, fun: 10 }, prop: 'steam', status: 'Sipping fresh espresso' }],
  },
  minifridge: {
    name: 'Mini Fridge',
    icon: '🧊',
    frontDist: 1.8,
    actions: [{ id: 'minisnack', label: 'Grab a Drink', icon: '🥤', pose: 'eat', spot: 'front', duration: 2.5, onFinish: { hunger: 20, energy: 8 }, prop: 'snack', status: 'Grabbing a cold drink' }],
  },
  pouf: { name: 'Woven Pouf', icon: '🪑', seats: [{ x: 0, z: 0, y: 1.2 }], actions: [SIT] },
  shoerack: { name: 'Shoe Bench', icon: '🪑', seats: [{ x: 0, z: 0.1, y: 1.55 }], actions: [SIT] },

  // ---------- Yard & friends ----------
  well: {
    name: 'Wishing Well',
    icon: '✨',
    frontDist: 2.6,
    actions: [{ id: 'wish', label: 'Make a Wish', icon: '🪙', pose: 'pet', spot: 'front', duration: 3, onFinish: { fun: 12 }, prop: 'sparkle', status: 'Making a wish…' }],
  },
  pug: { ...PET('Pug'), carryable: PICKUP_SMALL },
  horse: PET('Horse'),
  llama: PET('Llama'),
  sheep: PET('Sheep'),
  pig: PET('Piggy'),
  cow: PET('Cow'),
  zebra: PET('Zebra'),
};

/** Seat types the TV looks for when you choose "Watch TV" */
export const TV_SEAT_TYPES = ['sofa', 'sectional', 'accentchair', 'rocker', 'officechair', 'parkbench'];

// ======================================================================
// Building materials
// ======================================================================

export type MaterialId =
  | 'lumber'
  | 'sheathing'
  | 'siding'
  | 'shingles'
  | 'tarp'
  | 'insulation'
  | 'drywall'
  | 'mud'
  | 'primer'
  | 'dropcloth';

/** Which wall-building tool each material stands in for */
export type MaterialTool =
  | 'hammer'
  | 'sheathing'
  | 'siding'
  | 'shingles'
  | 'tarp'
  | 'insulate'
  | 'drywall'
  | 'mud'
  | 'primer';

export interface MaterialDef {
  id: MaterialId;
  name: string;
  /** "a bundle of …" phrasing for messages */
  unit: string;
  icon: string;
  price: number;
  /** Slows walking a little while carried */
  heavy: boolean;
  description: string;
  wall?: {
    tool: MaterialTool;
    label: string;
    icon: string;
    pose: Pose;
    seconds: number;
    status: string;
  };
}

export const MATERIALS: Record<MaterialId, MaterialDef> = {
  lumber: {
    id: 'lumber',
    name: '2×4 Studs',
    unit: 'bundle of 2×4 studs',
    icon: '🪵',
    price: 12,
    heavy: true,
    description: "Kiln-dried pine 2×4s (really 1½\" × 3½\"). One bundle frames one wall at 16\" on center.",
    wall: { tool: 'hammer', label: 'Hammer Studs', icon: '🔨', pose: 'hammer', seconds: 3, status: 'Hammering 2×4 studs' },
  },
  sheathing: {
    id: 'sheathing',
    name: 'OSB Sheathing',
    unit: "4'×8' OSB sheathing panel",
    icon: '🟧',
    price: 6,
    heavy: true,
    description: 'Structural 7/16" OSB shear panels nailed to the outside of studs—braces the frame and shields insulation & drywall from rain!',
    wall: { tool: 'sheathing', label: 'Nail OSB Sheathing', icon: '🟧', pose: 'hang', seconds: 2.8, status: 'Nailing OSB sheathing panels' },
  },
  siding: {
    id: 'siding',
    name: 'Clapboard Siding',
    unit: 'bundle of exterior siding',
    icon: '🏡',
    price: 10,
    heavy: true,
    description: 'Overlapping weatherproof exterior siding—acts like a raincoat that completely seals the wall against storms!',
    wall: { tool: 'siding', label: 'Install Siding', icon: '🏡', pose: 'hammer', seconds: 3.2, status: 'Installing exterior siding' },
  },
  shingles: {
    id: 'shingles',
    name: 'Roof Shingles',
    unit: 'bundle of roof shingles',
    icon: '🏠',
    price: 12,
    heavy: true,
    description: 'Weatherproof architectural shingles that seal an open roof frame and protect every wall below from rain!',
    wall: { tool: 'shingles', label: 'Shingle the Roof', icon: '🏠', pose: 'hammer', seconds: 3.5, status: 'Nailing roof shingles' },
  },
  tarp: {
    id: 'tarp',
    name: 'Blue Tarp',
    unit: 'waterproof contractor tarp',
    icon: '🟦',
    price: 4,
    heavy: false,
    description: 'Drape over an exposed wall before a storm to block rain damage! Pull it back off anytime to reuse it.',
    wall: { tool: 'tarp', label: 'Drape Blue Tarp', icon: '🟦', pose: 'hang', seconds: 2.0, status: 'Securing waterproof blue tarp' },
  },
  insulation: {
    id: 'insulation',
    name: 'Insulation Roll',
    unit: 'roll of R-15 insulation',
    icon: '🧻',
    price: 8,
    heavy: false,
    description: 'Pink fiberglass batts. Keeps the house warm in winter and cool in summer.',
    wall: { tool: 'insulate', label: 'Roll Out Insulation', icon: '🧻', pose: 'roll', seconds: 3, status: 'Rolling out insulation' },
  },
  drywall: {
    id: 'drywall',
    name: 'Drywall Sheet',
    unit: "4'×8' drywall sheet",
    icon: '⬜',
    price: 4,
    heavy: true,
    description: "One 4'×8' gypsum board. A wall needs one sheet for every 4 feet of length.",
    wall: { tool: 'drywall', label: 'Hang Drywall Sheet', icon: '⬜', pose: 'hang', seconds: 2.5, status: 'Screwing drywall to the studs' },
  },
  mud: {
    id: 'mud',
    name: 'Joint Compound',
    unit: 'bucket of joint compound (mud)',
    icon: '🪣',
    price: 6,
    heavy: false,
    description: 'Smooth "mud" that hides the seams and screw dimples between drywall sheets.',
    wall: { tool: 'mud', label: 'Tape & Mud Seams', icon: '🪣', pose: 'trowel', seconds: 3, status: 'Taping & mudding seams' },
  },
  primer: {
    id: 'primer',
    name: 'Primer',
    unit: 'bucket of primer',
    icon: '🥛',
    price: 6,
    heavy: false,
    description: 'Seals fresh drywall so paint goes on smooth and even.',
    wall: { tool: 'primer', label: 'Prime Wall', icon: '🖌️', pose: 'prime', seconds: 3, status: 'Rolling on primer' },
  },
  dropcloth: {
    id: 'dropcloth',
    name: 'Drop Cloth',
    unit: 'canvas drop cloth',
    icon: '🟫',
    price: 3,
    heavy: false,
    description: 'Spread it on the floor before painting to catch drips. Fold it up when you are done!',
  },
};

export const MATERIAL_ORDER: MaterialId[] = [
  'lumber',
  'sheathing',
  'siding',
  'shingles',
  'tarp',
  'insulation',
  'drywall',
  'mud',
  'primer',
  'dropcloth',
];

/** Delivery service */
export const DELIVERY_FEE = 10;
/** Wait before the delivery truck starts driving in (~10s drive + unload = ~22s total) */
export const DELIVERY_SECONDS = 12;
/** Welcome money so a brand-new builder can buy a first load */
export const STARTER_GRANT = 150;

/** Supply pallet location (east side lawn beside the driveway — leaves driveway lane completely clear for vehicles) */
export const PALLET_POS: [number, number, number] = [30, 0, 2];
/** Where the delivery truck parks at the Maple St curb */
export const DELIVERY_STOP: [number, number, number] = [24, -0.45, 39];

// ======================================================================
// Stage 2: picking up from stores, truck capacity, buying furniture
// ======================================================================

/** Cargo rack upgrades for the Builder's Pickup (slots; a 2×4 bundle takes 2, a furniture box 3) */
export const TRUCK_LEVELS = [
  { name: 'Stock Roof Rack', slots: 6, price: 0 },
  { name: 'Contractor Rack', slots: 12, price: 60 },
  { name: 'Heavy-Duty Lumber Rack', slots: 20, price: 140 },
];
export const MATERIAL_SLOTS: Record<MaterialId, number> = {
  lumber: 2,
  sheathing: 1,
  siding: 1,
  shingles: 2,
  tarp: 1,
  insulation: 1,
  drywall: 1,
  mud: 1,
  primer: 1,
  dropcloth: 1,
};
export const FURNITURE_BOX_SLOTS = 3;

/** How close (ft) the truck must be parked to load at a store / unload at home */
export const TRUCK_LOAD_RANGE = 32;

/** Sales counters on East Street (only there once "East St & Lumber" is added to the town) */
export const LUMBER_COUNTER_POS: [number, number, number] = [68, 0, -9];
export const ELECTRONICS_COUNTER_POS: [number, number, number] = [68, 0, 4];

/** Appliances & electronics are sold by Bright Spark Electronics; everything else by the furniture catalog */
export const ELECTRONICS_TYPES = new Set(['tvconsole', 'fridge', 'stove', 'washer', 'lamp', 'chandelier', 'patiolight', 'streetlight', 'doublestreetlight']);

const FURNITURE_PRICE_OVERRIDES: Record<string, number> = {
  sofa: 40,
  sectional: 55,
  fireplace: 70,
  tvconsole: 60,
  dining: 45,
  bed: 50,
  bunkbed: 55,
  twinbed: 35,
  bathtub: 60,
  shower: 55,
  fridge: 70,
  stove: 60,
  washer: 45,
  counter: 40,
  wardrobe: 35,
  barn: 120,
  coop: 40,
  well: 35,
  loftdeck: 80,
  bicycle: 20,
  daybed: 32,
  murphybed: 48,
  loveseat: 34,
  bistrotable: 38,
  vanity: 35,
  compactkitchen: 58,
  goldlamp: 24,
  clawfootmini: 52,
};
const FOOD_TYPES = new Set(['cake', 'cupcake', 'donut', 'milkshake', 'icecream', 'burger', 'ramen', 'sushi', 'dango']);
const ANIMAL_TYPES = new Set(['pug', 'horse', 'llama', 'sheep', 'pig', 'cow', 'zebra']);
const PLANT_TYPES = new Set(['plant', 'planter', 'mapletree', 'birchtree', 'flowerbush', 'flowerclump', 'sakuratree', 'bamboo']);

/** Price in ⭐ of one furniture item (used by the Furniture tab and Electronics counter) */
export function furniturePrice(type: string): number {
  if (FURNITURE_PRICE_OVERRIDES[type] !== undefined) return FURNITURE_PRICE_OVERRIDES[type];
  if (FOOD_TYPES.has(type)) return 3;
  if (ANIMAL_TYPES.has(type)) return 25;
  if (PLANT_TYPES.has(type)) return 8;
  return 15;
}
