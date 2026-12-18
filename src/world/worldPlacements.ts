import { COVE_WATER_Y, CREEK_WATER_Y, getGroundHeight } from './terrain';

export type WorldObjectKind = 'building' | 'ship' | 'dock' | 'animal' | 'prop';

export interface WorldLandmarkPlacement {
  id: string;
  label: string;
  kind: WorldObjectKind;
  format: 'gltf' | 'obj';
  url: string;
  mtlUrl?: string;
  x: number;
  z: number;
  /** Explicit Y override (ships use water level; land objects sample getGroundHeight) */
  yOverride?: number;
  rotationY?: number;
  heightFt: number;
  /** Half-extents [halfW, halfD] used by worldPlacement.test.ts to verify every corner */
  halfExtents: [number, number];
  bobAmplitude?: number;
  bobSpeed?: number;
  phase?: number;
}

export interface WorldAnimalPlacement {
  id: string;
  label: string;
  url: string;
  x: number;
  z: number;
  heightFt: number;
  /** Approximate body radius in ft used by worldPlacement.test.ts */
  bodyRadiusFt: number;
  patrolRadius: number;
  patrolSpeed?: number;
  phase?: number;
  preferredClip?: string;
  rotationY?: number;
  requiresFarmStreet?: boolean;
}

export const WORLD_LANDMARKS: WorldLandmarkPlacement[] = [
  // === 1. SUNLIT FARMSTEAD VALLEY (flat pad x in [340, 520], z in [-440, -280]) ===
  {
    id: 'farm-water-tower',
    label: 'Farmstead Water Tower',
    kind: 'building',
    format: 'obj',
    url: '/packs/farm/WaterTower.obj',
    mtlUrl: '/packs/farm/WaterTower.mtl',
    x: 470,
    z: -395,
    rotationY: -0.4,
    heightFt: 32,
    halfExtents: [5.5, 5.5],
  },
  {
    id: 'farm-big-barn',
    label: 'Farmstead Big Barn',
    kind: 'building',
    format: 'obj',
    url: '/packs/farm/BigBarn.obj',
    mtlUrl: '/packs/farm/BigBarn.mtl',
    x: 430,
    z: -360,
    rotationY: -Math.PI / 2,
    heightFt: 20,
    halfExtents: [8.5, 7.5],
  },
  {
    id: 'farm-apple-tree',
    label: 'Farmstead Apple Tree',
    kind: 'prop',
    format: 'obj',
    url: '/packs/crops/Apple_4.obj',
    mtlUrl: '/packs/crops/Apple_4.mtl',
    x: 482,
    z: -345,
    rotationY: 0.5,
    heightFt: 13.5,
    halfExtents: [2.5, 2.5],
  },
  {
    id: 'farm-corn-patch',
    label: 'Farmstead Corn Row',
    kind: 'prop',
    format: 'obj',
    url: '/packs/crops/Corn_4.obj',
    mtlUrl: '/packs/crops/Corn_4.mtl',
    x: 465,
    z: -315,
    rotationY: 0,
    heightFt: 5.5,
    halfExtents: [1.5, 1.5],
  },
  {
    id: 'farm-wheat-patch',
    label: 'Farmstead Wheat Patch',
    kind: 'prop',
    format: 'obj',
    url: '/packs/crops/Wheat_4.obj',
    mtlUrl: '/packs/crops/Wheat_4.mtl',
    x: 452,
    z: -315,
    rotationY: 0.2,
    heightFt: 3.8,
    halfExtents: [1.5, 1.5],
  },
  {
    id: 'farm-pumpkin-patch',
    label: 'Farmstead Pumpkin Patch',
    kind: 'prop',
    format: 'obj',
    url: '/packs/crops/Pumpkin_4.obj',
    mtlUrl: '/packs/crops/Pumpkin_4.mtl',
    x: 440,
    z: -315,
    rotationY: 0.8,
    heightFt: 2.2,
    halfExtents: [1.5, 1.5],
  },

  // === 2. PIRATE COVE & HARBOR (shore pad x in [-520, -340], z in [-350, -290]; water basin (-420, -420)) ===
  {
    id: 'pirate-cove-house',
    label: 'Pirate Cove House',
    kind: 'building',
    format: 'gltf',
    url: '/packs/pirate-cove/Environment_House1.gltf',
    x: -430,
    z: -310,
    rotationY: 0.4,
    heightFt: 15,
    halfExtents: [5.5, 4.5],
  },
  {
    id: 'pirate-palm-1',
    label: 'Pirate Palm 1',
    kind: 'prop',
    format: 'gltf',
    url: '/packs/pirate-cove/Environment_PalmTree_1.gltf',
    x: -405,
    z: -322,
    rotationY: 0.2,
    heightFt: 16,
    halfExtents: [1.5, 1.5],
  },
  {
    id: 'pirate-palm-2',
    label: 'Pirate Palm 2',
    kind: 'prop',
    format: 'gltf',
    url: '/packs/pirate-cove/Environment_PalmTree_2.gltf',
    x: -455,
    z: -326,
    rotationY: 1.4,
    heightFt: 15,
    halfExtents: [1.5, 1.5],
  },
  {
    id: 'pirate-chest',
    label: 'Pirate Gold Chest',
    kind: 'prop',
    format: 'gltf',
    url: '/packs/pirate-cove/Prop_Chest_Gold.gltf',
    x: -418,
    z: -322,
    rotationY: 0.4,
    heightFt: 2.4,
    halfExtents: [1.2, 1.0],
  },
  {
    id: 'pirate-anchor',
    label: 'Pirate Anchor',
    kind: 'prop',
    format: 'gltf',
    url: '/packs/pirate-cove/Prop_Anchor.gltf',
    x: -408,
    z: -326,
    rotationY: 0.8,
    heightFt: 3.2,
    halfExtents: [1.0, 1.0],
  },

  // Docks straddling water & dry bank
  {
    id: 'pirate-dock',
    label: 'Pirate Cove Dock',
    kind: 'dock',
    format: 'gltf',
    url: '/packs/pirate-cove/Environment_Dock.gltf',
    x: -420,
    z: -360,
    rotationY: 0,
    heightFt: 4.5,
    halfExtents: [4.0, 7.5],
  },
  {
    id: 'creek-dock',
    label: 'Maple Creek Dock',
    kind: 'dock',
    format: 'obj',
    url: '/packs/fish/Dock_Long.obj',
    mtlUrl: '/packs/fish/Dock_Long.mtl',
    x: 4,
    z: -42,
    rotationY: Math.PI,
    heightFt: 3.4,
    halfExtents: [2.5, 5.5],
  },

  // Ships & Boats (100% inside Pirate Cove water basin or Maple Creek channel)
  {
    id: 'pirate-galleon',
    label: 'Pirate Galleon',
    kind: 'ship',
    format: 'gltf',
    url: '/packs/pirate-cove/Ship_Large.gltf',
    x: -445,
    z: -428,
    yOverride: COVE_WATER_Y + 0.1,
    rotationY: 0.65,
    heightFt: 28,
    halfExtents: [7.0, 6.0],
    bobAmplitude: 0.24,
    bobSpeed: 0.85,
    phase: 0.2,
  },
  {
    id: 'pirate-sloop',
    label: 'Pirate Sloop',
    kind: 'ship',
    format: 'gltf',
    url: '/packs/pirate-cove/Ship_Small.gltf',
    x: -390,
    z: -418,
    yOverride: COVE_WATER_Y + 0.1,
    rotationY: -0.5,
    heightFt: 12,
    halfExtents: [4.0, 3.5],
    bobAmplitude: 0.16,
    bobSpeed: 1.05,
    phase: 1.5,
  },
  {
    id: 'cove-sailboat',
    label: 'Harbor Sailboat',
    kind: 'ship',
    format: 'obj',
    url: '/packs/ships/BoatWSail.obj',
    mtlUrl: '/packs/ships/BoatWSail.mtl',
    x: -372,
    z: -405,
    yOverride: COVE_WATER_Y + 0.08,
    rotationY: 0.8,
    heightFt: 10.5,
    halfExtents: [3.0, 3.0],
    bobAmplitude: 0.15,
    bobSpeed: 1.1,
    phase: 2.3,
  },
  {
    id: 'creek-rowboat',
    label: 'Creek Rowboat',
    kind: 'ship',
    format: 'obj',
    url: '/packs/fish/Boat.obj',
    mtlUrl: '/packs/fish/Boat.mtl',
    x: 11,
    z: -46,
    yOverride: CREEK_WATER_Y + 0.08,
    rotationY: 0.45,
    heightFt: 2.6,
    halfExtents: [1.8, 1.8],
    bobAmplitude: 0.12,
    bobSpeed: 1.1,
    phase: 0.5,
  },

  // === 3. LOOKOUT RIDGE SUMMIT (0, -280) ===
  {
    id: 'lookout-summit-flag',
    label: 'Lookout Ridge Summit Flag',
    kind: 'prop',
    format: 'gltf',
    url: '/packs/platformer/Goal_Flag.gltf',
    x: 0,
    z: -280,
    rotationY: 0,
    heightFt: 9.5,
    halfExtents: [1.4, 1.4],
  },
  {
    id: 'lookout-summit-star',
    label: 'Lookout Ridge Golden Star',
    kind: 'prop',
    format: 'gltf',
    url: '/packs/platformer/Star.gltf',
    x: 4.5,
    z: -279,
    yOverride: 42.5,
    rotationY: 0.3,
    heightFt: 3.0,
    halfExtents: [1.0, 1.0],
    bobAmplitude: 0.45,
    bobSpeed: 1.8,
    phase: 0.4,
  },

  // === 4. OLD-TOWN WHISPERING WOODS (flat glade x in [380, 540], z in [60, 200]) ===
  {
    id: 'oldtown-barrel',
    label: 'Old-Town Apple Barrel',
    kind: 'prop',
    format: 'gltf',
    url: '/packs/fantasy-props/Barrel_Apples.gltf',
    x: 452,
    z: 126,
    rotationY: 0.4,
    heightFt: 3.0,
    halfExtents: [1.5, 1.5],
  },
  {
    id: 'oldtown-bench',
    label: 'Old-Town Woodland Bench',
    kind: 'prop',
    format: 'gltf',
    url: '/packs/fantasy-props/Bench.gltf',
    x: 464,
    z: 132,
    rotationY: -0.5,
    heightFt: 2.6,
    halfExtents: [2.2, 1.2],
  },

  // === 5. STARLIGHT OBSERVATORY RIDGE (+380, +460) ===
  {
    id: 'observatory-dish',
    label: 'Starlight Observatory Dish',
    kind: 'prop',
    format: 'gltf',
    url: '/packs/scifi-kit/Prop_SatelliteDish.gltf',
    x: 380,
    z: 460,
    rotationY: 0.5,
    heightFt: 16,
    halfExtents: [4.0, 4.0],
  },
];

export const WORLD_ANIMALS: WorldAnimalPlacement[] = [
  // Cozy Yard Pets (Town Core)
  {
    id: 'yard-shiba',
    label: 'Shiba Inu',
    url: '/packs/animals-animated/ShibaInu.gltf',
    x: -14.5,
    z: 12.5,
    heightFt: 2.3,
    bodyRadiusFt: 1.4,
    patrolRadius: 2.6,
    patrolSpeed: 0.32,
    phase: 0.4,
  },
  {
    id: 'yard-husky',
    label: 'Husky',
    url: '/packs/animals-animated/Husky.gltf',
    x: 15.5,
    z: -11.5,
    heightFt: 2.7,
    bodyRadiusFt: 1.5,
    patrolRadius: 0,
    preferredClip: 'Idle',
    rotationY: -0.7,
  },
  // Old-Town Whispering Woods Wildlife
  {
    id: 'forest-deer',
    label: 'Forest Deer',
    url: '/packs/animals-animated/Deer.gltf',
    x: 432,
    z: 112,
    heightFt: 4.5,
    bodyRadiusFt: 2.2,
    patrolRadius: 8.5,
    patrolSpeed: 0.16,
    phase: 1.1,
  },
  {
    id: 'forest-stag',
    label: 'Woodland Stag',
    url: '/packs/animals-animated/Stag.gltf',
    x: 486,
    z: 145,
    heightFt: 5.3,
    bodyRadiusFt: 2.4,
    patrolRadius: 0,
    preferredClip: 'Eating',
    rotationY: 0.8,
  },
  {
    id: 'meadow-fox',
    label: 'Red Fox',
    url: '/packs/animals-animated/Fox.gltf',
    x: 445,
    z: 162,
    heightFt: 2.1,
    bodyRadiusFt: 1.2,
    patrolRadius: 6.0,
    patrolSpeed: 0.28,
    phase: 2.5,
  },
  // Sunlit Farmstead Herd (x in [340, 520], z in [-440, -280])
  {
    id: 'farm-cow',
    label: 'Pasture Cow',
    url: '/packs/animals-animated/Cow.gltf',
    x: 385,
    z: -345,
    heightFt: 4.8,
    bodyRadiusFt: 2.4,
    patrolRadius: 7.5,
    patrolSpeed: 0.12,
    phase: 0.2,
  },
  {
    id: 'farm-horse',
    label: 'Meadow Horse',
    url: '/packs/animals-animated/Horse.gltf',
    x: 410,
    z: -400,
    heightFt: 5.6,
    bodyRadiusFt: 2.5,
    patrolRadius: 9.0,
    patrolSpeed: 0.18,
    phase: 1.8,
  },
  {
    id: 'farm-alpaca',
    label: 'Farm Alpaca',
    url: '/packs/animals-animated/Alpaca.gltf',
    x: 375,
    z: -380,
    heightFt: 4.6,
    bodyRadiusFt: 2.0,
    patrolRadius: 0,
    preferredClip: 'Idle',
    rotationY: 0.5,
  },
  {
    id: 'farm-white-horse',
    label: 'White Horse',
    url: '/packs/animals-animated/Horse_White.gltf',
    x: 485,
    z: -325,
    heightFt: 5.6,
    bodyRadiusFt: 2.5,
    patrolRadius: 7.0,
    patrolSpeed: 0.2,
    phase: 3.1,
    requiresFarmStreet: true,
  },
  // Pirate Cove NPCs (dry Pirate Cove shore pad)
  {
    id: 'pirate-anne',
    label: 'Pirate Anne',
    url: '/packs/pirate-cove/Characters_Anne.gltf',
    x: -414,
    z: -318,
    heightFt: 5.2,
    bodyRadiusFt: 1.4,
    patrolRadius: 0,
    preferredClip: 'Idle',
    rotationY: 0.6,
  },
  {
    id: 'pirate-barbarossa',
    label: 'Captain Barbarossa',
    url: '/packs/pirate-cove/Characters_Captain_Barbarossa.gltf',
    x: -424,
    z: -312,
    heightFt: 5.5,
    bodyRadiusFt: 1.5,
    patrolRadius: 0,
    preferredClip: 'Idle',
    rotationY: 0.3,
  },
];

export function resolveLandmarkY(lm: WorldLandmarkPlacement): number {
  if (typeof lm.yOverride === 'number') return lm.yOverride;
  return getGroundHeight(lm.x, lm.z);
}
