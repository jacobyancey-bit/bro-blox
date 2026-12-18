import React, { useEffect, useState } from 'react';
import * as THREE from 'three';
import { FurnitureType } from '../../types/architecture';
import {
  getModelOverride,
  loadNormalizedObjWithMtl,
  subscribeAssets,
} from '../../engine/assetLoader';
import { GlbModel } from './GlbModel';
import { CompactDecorGeometry } from './CompactDecorGeometry';
import { useGameStore } from '../../store/useGameStore';

/** Maps built-in furniture & animal types to extracted sculpted pack models */
export const PACK_OBJ_MTL_MAP: Partial<
  Record<FurnitureType, { basePath: string; file: string; heightFt: number; maxFootprintFt?: number; yLiftFt?: number }>
> = {
  sofa: { basePath: '/packs/interior', file: 'Couch_Large2', heightFt: 2.9, maxFootprintFt: 5.4 },
  sectional: { basePath: '/packs/interior', file: 'Couch_L', heightFt: 2.9, maxFootprintFt: 6.0 },
  fireplace: { basePath: '/packs/interior', file: 'Fireplace', heightFt: 6.6, maxFootprintFt: 4.6 },
  mirror: { basePath: '/packs/interior', file: 'Bathroom_Mirror1', heightFt: 3.2, maxFootprintFt: 2.4 },
  rug: { basePath: '/packs/interior', file: 'Carpet_1', heightFt: 0.12, maxFootprintFt: 7.0, yLiftFt: 0.03 },
  table: { basePath: '/packs/interior', file: 'Table_RoundSmall', heightFt: 1.9, maxFootprintFt: 2.4 },
  lamp: { basePath: '/packs/interior', file: 'Light_Floor1', heightFt: 5.4, maxFootprintFt: 1.4 },
  counter: { basePath: '/packs/interior', file: 'Kitchen_Sink', heightFt: 3.4, maxFootprintFt: 3.6 },
  fridge: { basePath: '/packs/interior', file: 'Kitchen_Fridge', heightFt: 6.0, maxFootprintFt: 2.5 },
  stove: { basePath: '/packs/interior', file: 'Kitchen_Oven_Large', heightFt: 3.5, maxFootprintFt: 2.8 },
  dining: { basePath: '/packs/interior', file: 'Table_RoundLarge', heightFt: 2.65, maxFootprintFt: 4.0 },
  bed: { basePath: '/packs/interior', file: 'Bed_King', heightFt: 3.1, maxFootprintFt: 5.8 },
  bunkbed: { basePath: '/packs/interior', file: 'Bed_Bunk', heightFt: 6.2, maxFootprintFt: 5.6 },
  bookshelf: { basePath: '/packs/interior', file: 'Bookshelf', heightFt: 6.0, maxFootprintFt: 3.0 },
  plant: { basePath: '/packs/interior', file: 'Houseplant_7', heightFt: 3.4, maxFootprintFt: 2.0 },
  bathtub: { basePath: '/packs/interior', file: 'Bathroom_Bathtub', heightFt: 2.2, maxFootprintFt: 4.6 },
  shower: { basePath: '/packs/interior', file: 'Bathroom_Shower1', heightFt: 7.0, maxFootprintFt: 3.0 },
  bsink: { basePath: '/packs/interior', file: 'Bathroom_Sink', heightFt: 3.1, maxFootprintFt: 2.6 },
  toilet: { basePath: '/packs/interior', file: 'Bathroom_Toilet', heightFt: 2.8, maxFootprintFt: 2.1 },
  washer: { basePath: '/packs/interior', file: 'Bathroom_WashingMachine', heightFt: 3.1, maxFootprintFt: 2.2 },
  horse: { basePath: '/packs/animals', file: 'Horse', heightFt: 5.6 },
  llama: { basePath: '/packs/animals', file: 'Llama', heightFt: 5.4 },
  sheep: { basePath: '/packs/animals', file: 'Sheep', heightFt: 3.1 },
  pig: { basePath: '/packs/animals', file: 'Pig', heightFt: 2.6 },
  cow: { basePath: '/packs/animals', file: 'Cow', heightFt: 5.0 },
  zebra: { basePath: '/packs/animals', file: 'Zebra', heightFt: 5.3 },
  pug: { basePath: '/packs/animals', file: 'Pug', heightFt: 1.9 },
  fence: { basePath: '/packs/farm', file: 'Fence', heightFt: 3.4 },
  well: { basePath: '/packs/farm', file: 'Well', heightFt: 6.5 },
  coop: { basePath: '/packs/farm', file: 'ChickenCoop', heightFt: 5.8 },
  barn: { basePath: '/packs/farm', file: 'SmallBarn', heightFt: 12.0, maxFootprintFt: 16.0 },
  silo: { basePath: '/packs/farm', file: 'Silo', heightFt: 24.0 },
  windmill: { basePath: '/packs/farm', file: 'TowerWindmill', heightFt: 26.0 },
  cake: { basePath: '/packs/food', file: 'Cake', heightFt: 1.1 },
  cupcake: { basePath: '/packs/food', file: 'CupcakeCherry', heightFt: 0.75 },
  donut: { basePath: '/packs/food', file: 'Donut', heightFt: 0.45 },
  milkshake: { basePath: '/packs/food', file: 'Milkshake', heightFt: 1.05 },
  icecream: { basePath: '/packs/food', file: 'Icecream', heightFt: 0.95 },
  burger: { basePath: '/packs/food', file: 'Burger', heightFt: 0.75 },
  chandelier: { basePath: '/packs/interior', file: 'Light_Chandelier', heightFt: 2.6 },
  curtains: { basePath: '/packs/interior', file: 'Curtains_Double', heightFt: 6.2 },
  nightstand: { basePath: '/packs/interior', file: 'NightStand_1', heightFt: 2.2 },
  dresser: { basePath: '/packs/interior', file: 'Drawer_3', heightFt: 3.0, maxFootprintFt: 4.2 },
  accentchair: { basePath: '/packs/interior', file: 'Chair_2', heightFt: 3.0 },
  roundrug: { basePath: '/packs/interior', file: 'Carpet_Round', heightFt: 0.12, maxFootprintFt: 6.0, yLiftFt: 0.03 },
  bicycle: { basePath: '/packs/transport', file: 'Bicycle', heightFt: 3.4 },
  schoolbus: { basePath: '/packs/transport', file: 'SchoolBus', heightFt: 9.2 },
  ambulance: { basePath: '/packs/transport', file: 'Ambulance', heightFt: 7.5 },
  trafficlight: { basePath: '/packs/transport', file: 'TrafficLight', heightFt: 13.5 },
  // Street Pack by @Quaternius (CC0) — harmonized via loadNormalizedObjWithMtl
  streetlight: { basePath: '/packs/street', file: 'Streetlight_Single', heightFt: 12.0 },
  doublestreetlight: { basePath: '/packs/street', file: 'Streetlight_Double', heightFt: 12.5 },
  stopsign: { basePath: '/packs/street', file: 'Sign_Stop', heightFt: 7.5 },
  noparkingsign: { basePath: '/packs/street', file: 'Sign_NoParking', heightFt: 7.5 },
  yieldsign: { basePath: '/packs/street', file: 'Sign_Triangle', heightFt: 7.0 },
  // Furniture Pack - March 2019 (CC0) — only pieces not already covered by /packs/interior
  studydesk: { basePath: '/packs/furniture2', file: 'Desk', heightFt: 2.6 },
  officechair: { basePath: '/packs/furniture2', file: 'OfficeChair', heightFt: 3.4 },
  wardrobe: { basePath: '/packs/furniture2', file: 'Closet', heightFt: 6.6 },
  shortcloset: { basePath: '/packs/furniture2', file: 'ShortCloset', heightFt: 3.6 },
  bookcasebooks: { basePath: '/packs/furniture2', file: 'Bookcase_Books', heightFt: 6.0 },
  barstool: { basePath: '/packs/furniture2', file: 'Stool', heightFt: 2.4 },
  twinbed: { basePath: '/packs/furniture2', file: 'BedTwin', heightFt: 3.0 },
  // Classic Furniture, Food & Farm unused models
  coffeetable: { basePath: '/packs/furniture-classic', file: 'CoffeeTable', heightFt: 1.5, maxFootprintFt: 3.2 },
  cushionedchair: { basePath: '/packs/furniture-classic', file: 'ChairCushioned', heightFt: 3.0, maxFootprintFt: 2.2 },
  loveseat: { basePath: '/packs/furniture-classic', file: 'SofaDouble', heightFt: 2.9, maxFootprintFt: 4.5 },
  rocker: { basePath: '/packs/furniture-classic', file: 'ChairHandle', heightFt: 3.1, maxFootprintFt: 2.4 },
  goldlamp: { basePath: '/packs/furniture-classic', file: 'Lamp', heightFt: 5.2, maxFootprintFt: 1.4 },
  desklamp: { basePath: '/packs/furniture-classic', file: 'Lamp2', heightFt: 1.5, maxFootprintFt: 1.0 },
  tvconsole: { basePath: '/packs/furniture-classic', file: 'CoffeeTable2', heightFt: 2.2, maxFootprintFt: 4.5 },
  desk: { basePath: '/packs/furniture2', file: 'Desk', heightFt: 2.6, maxFootprintFt: 4.0 },
  bistrotable: { basePath: '/packs/interior', file: 'Table_RoundSmall', heightFt: 2.5, maxFootprintFt: 2.4 },
  clawfootmini: { basePath: '/packs/interior', file: 'Bathroom_Bathtub', heightFt: 2.1, maxFootprintFt: 3.6 },
  minifridge: { basePath: '/packs/interior', file: 'Kitchen_Fridge', heightFt: 3.2, maxFootprintFt: 2.0 },
  vanity: { basePath: '/packs/interior', file: 'Bathroom_Sink', heightFt: 3.0, maxFootprintFt: 2.6 },
  compactkitchen: { basePath: '/packs/interior', file: 'Kitchen_Sink', heightFt: 3.2, maxFootprintFt: 3.4 },
  cookieplate: { basePath: '/packs/food', file: 'Cookie', heightFt: 0.4, maxFootprintFt: 1.0 },
  ranchfence: { basePath: '/packs/farm', file: 'Fence2', heightFt: 3.4, maxFootprintFt: 6.0 },
  appletree: { basePath: '/packs/crops', file: 'Apple_4', heightFt: 12.5, maxFootprintFt: 4.5 },
  pumpkinpatch: { basePath: '/packs/crops', file: 'Pumpkin_4', heightFt: 1.8, maxFootprintFt: 2.4 },
  cornstalk: { basePath: '/packs/crops', file: 'Corn_4', heightFt: 5.2, maxFootprintFt: 1.8 },
};

/** Street Pack lamp heads sit at ~92% of model height; these glow warmly after sunset */
const STREETLIGHT_HEADS: Partial<Record<FurnitureType, [number, number, number][]>> = {
  streetlight: [[0, 0.92, 0]],
  doublestreetlight: [
    [0, 0.86, -1.36],
    [0, 0.86, 1.36],
  ],
};

const StreetlightGlow: React.FC<{ type: FurnitureType; heightFt: number }> = ({ type, heightFt }) => {
  const timeOfDay = useGameStore((s) => s.timeOfDay);
  const heads = STREETLIGHT_HEADS[type];
  if (!heads) return null;
  const lit = timeOfDay !== 'day';
  return (
    <>
      {heads.map(([x, yFrac, z], i) => (
        <mesh key={i} position={[x, heightFt * yFrac, z]}>
          <sphereGeometry args={[0.38, 10, 10]} />
          <meshStandardMaterial
            color="#fff3cc"
            emissive="#ffd98a"
            emissiveIntensity={lit ? 2.2 : 0.15}
            roughness={0.2}
          />
        </mesh>
      ))}
    </>
  );
};

const InteriorPackModel: React.FC<{
  basePath: string;
  file: string;
  heightFt: number;
  maxFootprintFt?: number;
  ghost?: boolean;
  ghostColor?: string;
  extraLight?: 'lamp' | 'fireplace';
  fallback: React.ReactNode;
}> = ({ basePath, file, heightFt, maxFootprintFt, ghost = false, ghostColor = '#10b981', extraLight, fallback }) => {
  const [group, setGroup] = useState<THREE.Group | null>(null);

  useEffect(() => {
    let active = true;
    loadNormalizedObjWithMtl(
      `${basePath}/${file}.obj`,
      `${basePath}/${file}.mtl`,
      heightFt
    ).then((loaded) => {
      if (!active || !loaded) return;
      const clone = loaded.clone(true);
      // Clamp ONLY horizontal X/Z extent (never Y!) so tables, counters & desks keep their exact topHeight!
      if (maxFootprintFt && maxFootprintFt > 0) {
        const box = new THREE.Box3().setFromObject(clone);
        const size = new THREE.Vector3();
        box.getSize(size);
        const maxHoriz = Math.max(size.x, size.z);
        if (maxHoriz > maxFootprintFt) {
          const k = maxFootprintFt / maxHoriz;
          clone.scale.x *= k;
          clone.scale.z *= k;
        }
      }
      clone.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          // Prevent scaled OBJ meshes (e.g. Dining Table, Cake) from being falsely frustum-culled at close/steep angles
          obj.frustumCulled = false;
          if (ghost) {
            (obj as THREE.Mesh).material = new THREE.MeshStandardMaterial({
              color: ghostColor,
              emissive: ghostColor,
              emissiveIntensity: 0.4,
              transparent: true,
              opacity: 0.52,
            });
          }
        }
      });
      setGroup(clone);
    });
    return () => {
      active = false;
    };
  }, [basePath, file, heightFt, maxFootprintFt, ghost, ghostColor]);

  if (!group) return <>{fallback}</>;

  return (
    <group>
      <primitive object={group} />
      {!ghost && extraLight === 'lamp' && (
        <mesh position={[0, heightFt - 0.45, 0]}>
          <sphereGeometry args={[0.22, 8, 8]} />
          <meshStandardMaterial color="#fff4d2" emissive="#ffdf9e" emissiveIntensity={1.6} />
        </mesh>
      )}
      {!ghost && extraLight === 'fireplace' && (
        <mesh position={[0, 1.1, 0.8]}>
          <sphereGeometry args={[0.32, 8, 8]} />
          <meshStandardMaterial color="#ffb36b" emissive="#ff8c2b" emissiveIntensity={1.8} />
        </mesh>
      )}
    </group>
  );
};

export const NATURE_GLTF_MAP: Partial<Record<FurnitureType, { url: string; heightFt: number; glows?: boolean }>> = {
  mapletree: { url: '/packs/nature/MapleTree_1.gltf', heightFt: 15.5 },
  birchtree: { url: '/packs/nature/BirchTree_1.gltf', heightFt: 16.5 },
  flowerbush: { url: '/packs/nature/Bush_Large_Flowers.gltf', heightFt: 3.0 },
  flowerclump: { url: '/packs/nature/Flower_1_Clump.gltf', heightFt: 1.8 },
  sakuratree: { url: '/packs/sushi/Decoration_SakuraTree.gltf', heightFt: 12.0 },
  bamboo: { url: '/packs/sushi/Decoration_Bamboo.gltf', heightFt: 8.5 },
  paperlantern: { url: '/packs/sushi/Decoration_Light.gltf', heightFt: 2.6, glows: true },
  ramen: { url: '/packs/sushi/Food_Ramen.gltf', heightFt: 0.75 },
  sushi: { url: '/packs/sushi/Food_SalmonRoll.gltf', heightFt: 0.45 },
  dango: { url: '/packs/sushi/Food_Dango.gltf', heightFt: 0.55 },
  // Worlds & Storybook MegaKit glTF props
  candelabra: { url: '/packs/fantasy-props/CandleStick_Triple.gltf', heightFt: 1.3 },
  bookstand: { url: '/packs/fantasy-props/BookStand.gltf', heightFt: 3.6 },
  applebarrel: { url: '/packs/fantasy-props/Barrel_Apples.gltf', heightFt: 2.8 },
  treasurechest: { url: '/packs/pirate-cove/Prop_Chest_Gold.gltf', heightFt: 2.2 },
  pirateanchor: { url: '/packs/pirate-cove/Prop_Anchor.gltf', heightFt: 3.2 },
  techdesk: { url: '/packs/scifi-kit/Prop_Desk_Medium.gltf', heightFt: 2.6 },
  pinetree: { url: '/packs/nature-megakit/Pine_1.gltf', heightFt: 16.5 },
  steppingstone: { url: '/packs/nature-megakit/RockPath_Round_Wide.gltf', heightFt: 0.18 },
  goalflag: { url: '/packs/platformer/Goal_Flag.gltf', heightFt: 7.5 },
};

const DEFAULT_HEIGHTS_FT: Record<FurnitureType, number> = {
  sofa: 3.1,
  sectional: 3.1,
  fireplace: 7.6,
  tvconsole: 4.6,
  mirror: 5.8,
  rug: 0.12,
  table: 1.8,
  lamp: 5.6,
  counter: 3.6,
  fridge: 5.9,
  stove: 3.9,
  dining: 3.4,
  bed: 3.2,
  bunkbed: 6.4,
  desk: 3.9,
  bookshelf: 5.6,
  bathtub: 2.4,
  shower: 7.2,
  bsink: 3.2,
  toilet: 2.9,
  washer: 3.1,
  rocker: 3.6,
  planter: 2.6,
  plant: 3.0,
  patiolight: 7.0,
  horse: 5.6,
  llama: 5.4,
  sheep: 3.1,
  pig: 2.6,
  cow: 5.0,
  zebra: 5.3,
  pug: 1.9,
  fence: 3.4,
  well: 6.5,
  coop: 5.8,
  barn: 15.0,
  silo: 24.0,
  windmill: 26.0,
  cake: 1.1,
  cupcake: 0.75,
  donut: 0.45,
  milkshake: 1.05,
  icecream: 0.95,
  burger: 0.75,
  mapletree: 15.5,
  birchtree: 16.5,
  flowerbush: 3.0,
  flowerclump: 1.8,
  chandelier: 2.6,
  curtains: 6.2,
  nightstand: 2.2,
  dresser: 3.4,
  accentchair: 3.0,
  roundrug: 0.14,
  sakuratree: 12.0,
  bamboo: 8.5,
  paperlantern: 2.6,
  ramen: 0.75,
  sushi: 0.45,
  dango: 0.55,
  bicycle: 3.4,
  schoolbus: 9.2,
  ambulance: 7.5,
  trafficlight: 13.5,
  walkway: 0.15,
  picketfence: 3.2,
  streetlight: 12.0,
  doublestreetlight: 12.5,
  stopsign: 7.5,
  noparkingsign: 7.5,
  yieldsign: 7.0,
  mailbox: 4.0,
  parkbench: 2.9,
  firehydrant: 2.6,
  trashbin: 3.4,
  studydesk: 2.6,
  officechair: 3.4,
  wardrobe: 6.6,
  shortcloset: 3.6,
  bookcasebooks: 6.0,
  barstool: 2.4,
  twinbed: 3.0,
  loftdeck: 11.5,
  daybed: 2.8,
  murphybed: 7.2,
  loveseat: 2.9,
  bistrotable: 3.2,
  vanity: 5.1,
  compactkitchen: 4.3,
  goldlamp: 6.0,
  clawfootmini: 2.9,
  lightswitch: 0.65,
  outlet: 0.6,
  thermostat: 0.65,
  wallclock: 1.3,
  framedart: 1.6,
  wallshelf: 0.35,
  wallsconce: 1.1,
  coathooks: 0.55,
  towelrack: 0.45,
  chalkboard: 1.6,
  desklamp: 1.3,
  succulent: 0.8,
  coffeemaker: 1.2,
  toaster: 0.75,
  bookstack: 0.6,
  candle: 0.55,
  flowervase: 1.1,
  alarmclock: 0.55,
  pouf: 1.2,
  sidetable: 1.9,
  shoerack: 1.6,
  laundrybasket: 1.9,
  petbed: 0.5,
  coatstand: 5.4,
  minifridge: 2.5,
  stepstool: 1.1,
  coffeetable: 1.5,
  cushionedchair: 3.0,
  cookieplate: 0.4,
  candelabra: 1.3,
  bookstand: 3.6,
  applebarrel: 2.8,
  treasurechest: 2.2,
  pirateanchor: 3.2,
  techdesk: 2.6,
  pinetree: 16.5,
  steppingstone: 0.18,
  ranchfence: 3.4,
  appletree: 12.5,
  pumpkinpatch: 1.8,
  cornstalk: 5.2,
  goalflag: 7.5,
};

interface FurnitureGeometryProps {
  type: FurnitureType;
  color: string;
  ghost?: boolean;
  ghostColor?: string;
  customGlbUrl?: string;
  customHeightFt?: number;
}

export const FurnitureGeometry: React.FC<FurnitureGeometryProps> = ({
  type,
  color,
  ghost = false,
  ghostColor = '#10b981',
  customGlbUrl,
  customHeightFt,
}) => {
  const [, setRev] = useState(0);
  useEffect(() => subscribeAssets(() => setRev((r) => r + 1)), []);

  const override = !customGlbUrl ? getModelOverride(type) : undefined;
  const activeGlbUrl = customGlbUrl ?? override?.url;
  const targetHeight = customHeightFt ?? override?.targetHeightFt ?? DEFAULT_HEIGHTS_FT[type];

  const matProps = ghost
    ? {
        color: ghostColor,
        emissive: ghostColor,
        emissiveIntensity: 0.4,
        transparent: true,
        opacity: 0.52,
        roughness: 0.6,
      }
    : {};

  const proceduralFallback = (
    <group>
      {/* === 1. TUFTED SOFA WITH WOOD LEGS & THROW PILLOWS === */}
      {type === 'sofa' && (
        <group>
          {/* Tapered wood legs */}
          {[
            [-2.9, -1.0],
            [2.9, -1.0],
            [-2.9, 1.0],
            [2.9, 1.0],
          ].map(([lx, lz], i) => (
            <mesh key={i} position={[lx, 0.25, lz]} castShadow={!ghost}>
              <cylinderGeometry args={[0.1, 0.06, 0.5, 8]} />
              <meshStandardMaterial color="#6e472c" roughness={0.7} {...matProps} />
            </mesh>
          ))}
          {/* Base frame */}
          <mesh position={[0, 0.78, 0]} castShadow={!ghost} receiveShadow={!ghost}>
            <boxGeometry args={[6.4, 0.6, 2.6]} />
            <meshStandardMaterial color={color} roughness={0.85} {...matProps} />
          </mesh>
          {/* 3 Plush Seat Cushions */}
          {[-1.95, 0, 1.95].map((cx, i) => (
            <mesh key={i} position={[cx, 1.24, 0.15]} castShadow={!ghost} receiveShadow={!ghost}>
              <boxGeometry args={[1.88, 0.42, 2.25]} />
              <meshStandardMaterial color={color} roughness={0.9} {...matProps} />
            </mesh>
          ))}
          {/* Backrest & Arms */}
          <mesh position={[0, 2.05, -0.95]} castShadow={!ghost}>
            <boxGeometry args={[6.4, 1.75, 0.68]} />
            <meshStandardMaterial color={color} roughness={0.86} {...matProps} />
          </mesh>
          <mesh position={[-3.0, 1.5, 0.08]} castShadow={!ghost}>
            <boxGeometry args={[0.55, 1.25, 2.55]} />
            <meshStandardMaterial color={color} roughness={0.86} {...matProps} />
          </mesh>
          <mesh position={[3.0, 1.5, 0.08]} castShadow={!ghost}>
            <boxGeometry args={[0.55, 1.25, 2.55]} />
            <meshStandardMaterial color={color} roughness={0.86} {...matProps} />
          </mesh>
          {/* Cozy Accent Throw Pillows */}
          <mesh position={[-2.25, 1.75, -0.35]} rotation={[0.15, 0.3, -0.18]} castShadow={!ghost}>
            <boxGeometry args={[0.9, 0.85, 0.3]} />
            <meshStandardMaterial color="#f5e6cc" roughness={0.95} {...matProps} />
          </mesh>
          <mesh position={[2.25, 1.75, -0.35]} rotation={[0.15, -0.3, 0.18]} castShadow={!ghost}>
            <boxGeometry args={[0.9, 0.85, 0.3]} />
            <meshStandardMaterial color="#e8c391" roughness={0.95} {...matProps} />
          </mesh>
        </group>
      )}

      {/* === 2. COZY STONE HEARTH FIREPLACE WITH GLOWING FIRE === */}
      {type === 'fireplace' && (
        <group>
          {/* Raised Stone Hearth Base */}
          <mesh position={[0, 0.25, 0.25]} castShadow={!ghost} receiveShadow={!ghost}>
            <boxGeometry args={[6.2, 0.5, 2.5]} />
            <meshStandardMaterial color="#a8998c" roughness={0.92} {...matProps} />
          </mesh>
          {/* Chimney Surround */}
          <mesh position={[0, 4.1, -0.15]} castShadow={!ghost} receiveShadow={!ghost}>
            <boxGeometry args={[5.4, 7.6, 1.65]} />
            <meshStandardMaterial color={color} roughness={0.9} {...matProps} />
          </mesh>
          {/* Dark Firebox Opening */}
          <mesh position={[0, 1.65, 0.45]}>
            <boxGeometry args={[3.1, 2.3, 0.7]} />
            <meshStandardMaterial color="#252120" roughness={0.95} {...matProps} />
          </mesh>
          {/* Stacked Firewood Logs */}
          <mesh position={[0, 0.82, 0.52]} rotation={[0, 0.15, Math.PI / 2]}>
            <cylinderGeometry args={[0.18, 0.2, 1.9, 8]} />
            <meshStandardMaterial color="#5c3a21" roughness={0.95} {...matProps} />
          </mesh>
          {/* Glowing Animated-Look Fire Embers */}
          <mesh position={[0, 1.28, 0.55]}>
            <coneGeometry args={[0.68, 1.15, 7]} />
            <meshStandardMaterial
              color="#ff9838"
              emissive="#ff6b1a"
              emissiveIntensity={1.6}
              roughness={0.4}
              {...matProps}
            />
          </mesh>
          <mesh position={[0.35, 1.15, 0.52]}>
            <coneGeometry args={[0.42, 0.85, 6]} />
            <meshStandardMaterial
              color="#ffd166"
              emissive="#ff9f1c"
              emissiveIntensity={1.5}
              roughness={0.4}
              {...matProps}
            />
          </mesh>
          {/* Warm Timber Mantel Shelf */}
          <mesh position={[0, 3.55, 0.25]} castShadow={!ghost}>
            <boxGeometry args={[6.0, 0.34, 2.15]} />
            <meshStandardMaterial color="#7f5539" roughness={0.68} {...matProps} />
          </mesh>
          {/* Framed Landscape Art on Mantel */}
          <mesh position={[0, 4.85, 0.72]} castShadow={!ghost}>
            <boxGeometry args={[2.6, 1.9, 0.12]} />
            <meshStandardMaterial color="#c88a55" roughness={0.6} {...matProps} />
          </mesh>
          <mesh position={[0, 4.85, 0.79]}>
            <planeGeometry args={[2.3, 1.6]} />
            <meshStandardMaterial color="#a8c9b0" roughness={0.85} {...matProps} />
          </mesh>
          {/* Emissive fire glow uses Bloom without triggering shader rebuilds */}
        </group>
      )}

      {/* === 3. MID-CENTURY TV MEDIA CONSOLE === */}
      {type === 'tvconsole' && (
        <group>
          {/* Wood Cabinet Body */}
          <mesh position={[0, 1.25, 0]} castShadow={!ghost} receiveShadow={!ghost}>
            <boxGeometry args={[5.8, 1.5, 1.6]} />
            <meshStandardMaterial color={color} roughness={0.68} {...matProps} />
          </mesh>
          {/* Legs */}
          {[
            [-2.5, -0.55],
            [2.5, -0.55],
            [-2.5, 0.55],
            [2.5, 0.55],
          ].map(([lx, lz], i) => (
            <mesh key={i} position={[lx, 0.25, lz]} castShadow={!ghost}>
              <cylinderGeometry args={[0.08, 0.05, 0.5, 8]} />
              <meshStandardMaterial color="#5c3d28" roughness={0.7} {...matProps} />
            </mesh>
          ))}
          {/* Flat-Screen TV */}
          <mesh position={[0, 2.15, 0]}>
            <boxGeometry args={[0.9, 0.3, 0.4]} />
            <meshStandardMaterial color="#334155" roughness={0.5} {...matProps} />
          </mesh>
          <mesh position={[0, 3.45, 0]} castShadow={!ghost}>
            <boxGeometry args={[4.4, 2.45, 0.14]} />
            <meshStandardMaterial color="#1e293b" roughness={0.35} {...matProps} />
          </mesh>
          <mesh position={[0, 3.45, 0.08]}>
            <planeGeometry args={[4.15, 2.2]} />
            <meshStandardMaterial color="#475569" emissive="#1e3a5f" emissiveIntensity={0.35} roughness={0.15} {...matProps} />
          </mesh>
        </group>
      )}

      {/* === 4. ARCHED BRASS FLOOR MIRROR === */}
      {type === 'mirror' && (
        <group rotation={[-0.08, 0, 0]}>
          <mesh position={[0, 3.0, 0]} castShadow={!ghost}>
            <boxGeometry args={[2.3, 5.8, 0.14]} />
            <meshStandardMaterial color={color} metalness={0.65} roughness={0.3} {...matProps} />
          </mesh>
          <mesh position={[0, 3.0, 0.08]}>
            <planeGeometry args={[2.0, 5.45]} />
            <meshStandardMaterial color="#dceef8" metalness={0.75} roughness={0.08} {...matProps} />
          </mesh>
        </group>
      )}

      {/* === 5. LAYERED WOVEN AREA RUG === */}
      {type === 'rug' && (
        <group>
          <mesh position={[0, 0.05, 0]} receiveShadow={!ghost}>
            <boxGeometry args={[7.4, 0.06, 5.4]} />
            <meshStandardMaterial color="#f5ede1" roughness={0.95} {...matProps} />
          </mesh>
          <mesh position={[0, 0.07, 0]} receiveShadow={!ghost}>
            <boxGeometry args={[6.6, 0.05, 4.6]} />
            <meshStandardMaterial color={color} roughness={0.95} {...matProps} />
          </mesh>
        </group>
      )}

      {/* === 6. TWO-TIER COFFEE TABLE + CERAMIC MUG === */}
      {type === 'table' && (
        <group>
          <mesh position={[0, 1.4, 0]} castShadow={!ghost} receiveShadow={!ghost}>
            <boxGeometry args={[3.8, 0.18, 2.2]} />
            <meshStandardMaterial color={color} roughness={0.62} {...matProps} />
          </mesh>
          <mesh position={[0, 0.55, 0]} receiveShadow={!ghost}>
            <boxGeometry args={[3.3, 0.12, 1.75]} />
            <meshStandardMaterial color={color} roughness={0.7} {...matProps} />
          </mesh>
          {[
            [-1.6, -0.85],
            [1.6, -0.85],
            [-1.6, 0.85],
            [1.6, 0.85],
          ].map(([lx, lz], i) => (
            <mesh key={i} position={[lx, 0.68, lz]} castShadow={!ghost}>
              <boxGeometry args={[0.18, 1.36, 0.18]} />
              <meshStandardMaterial color="#7f5539" roughness={0.7} {...matProps} />
            </mesh>
          ))}
          {/* Cozy ceramic mug */}
          <mesh position={[0.7, 1.66, 0.25]} castShadow={!ghost}>
            <cylinderGeometry args={[0.16, 0.14, 0.34, 12]} />
            <meshStandardMaterial color="#e07a5f" roughness={0.35} {...matProps} />
          </mesh>
        </group>
      )}

      {/* === 7. LAYERED HEADBOARD BED WITH THROW BLANKET === */}
      {type === 'bed' && (
        <group>
          <mesh position={[0, 0.72, 0]} castShadow={!ghost} receiveShadow={!ghost}>
            <boxGeometry args={[5.5, 1.05, 6.7]} />
            <meshStandardMaterial color="#b08968" roughness={0.75} {...matProps} />
          </mesh>
          {/* Crisp White Mattress Sheet */}
          <mesh position={[0, 1.4, 0.15]} castShadow={!ghost}>
            <boxGeometry args={[5.15, 0.55, 6.25]} />
            <meshStandardMaterial color="#faf6f0" roughness={0.92} {...matProps} />
          </mesh>
          {/* Plush Duvet */}
          <mesh position={[0, 1.52, 0.75]} castShadow={!ghost}>
            <boxGeometry args={[5.22, 0.52, 4.9]} />
            <meshStandardMaterial color={color} roughness={0.92} {...matProps} />
          </mesh>
          {/* Folded Accent Throw Blanket */}
          <mesh position={[0, 1.72, 2.35]} castShadow={!ghost}>
            <boxGeometry args={[5.28, 0.28, 1.35]} />
            <meshStandardMaterial color="#e8c391" roughness={0.95} {...matProps} />
          </mesh>
          {/* Paneled Headboard */}
          <mesh position={[0, 2.15, -3.18]} castShadow={!ghost}>
            <boxGeometry args={[5.55, 2.5, 0.35]} />
            <meshStandardMaterial color="#8c6244" roughness={0.7} {...matProps} />
          </mesh>
          {/* Pillows */}
          <mesh position={[-1.25, 1.9, -2.35]} castShadow={!ghost}>
            <boxGeometry args={[1.95, 0.42, 1.1]} />
            <meshStandardMaterial color="#ffffff" roughness={0.95} {...matProps} />
          </mesh>
          <mesh position={[1.25, 1.9, -2.35]} castShadow={!ghost}>
            <boxGeometry args={[1.95, 0.42, 1.1]} />
            <meshStandardMaterial color="#ffffff" roughness={0.95} {...matProps} />
          </mesh>
        </group>
      )}

      {/* === 8. ARCHITECT'S DRAFTING DESK & LAMP === */}
      {type === 'desk' && (
        <group>
          {/* Desktop */}
          <mesh position={[0, 2.5, 0]} castShadow={!ghost} receiveShadow={!ghost}>
            <boxGeometry args={[5.2, 0.2, 2.6]} />
            <meshStandardMaterial color={color} roughness={0.62} {...matProps} />
          </mesh>
          {/* Side Drawer Pedestal */}
          <mesh position={[1.75, 1.22, 0]} castShadow={!ghost}>
            <boxGeometry args={[1.45, 2.4, 2.3]} />
            <meshStandardMaterial color="#f5efe6" roughness={0.7} {...matProps} />
          </mesh>
          {/* Left A-frame Legs */}
          <mesh position={[-2.2, 1.22, -0.95]} castShadow={!ghost}>
            <boxGeometry args={[0.2, 2.44, 0.2]} />
            <meshStandardMaterial color="#7f5539" roughness={0.7} {...matProps} />
          </mesh>
          <mesh position={[-2.2, 1.22, 0.95]} castShadow={!ghost}>
            <boxGeometry args={[0.2, 2.44, 0.2]} />
            <meshStandardMaterial color="#7f5539" roughness={0.7} {...matProps} />
          </mesh>
          {/* Unrolled Architectural Blueprint Sheet! */}
          <mesh position={[-0.4, 2.62, 0.1]} rotation={[-Math.PI / 2, 0, 0.06]}>
            <planeGeometry args={[2.5, 1.75]} />
            <meshStandardMaterial color="#3b82f6" roughness={0.85} {...matProps} />
          </mesh>
          {/* Brass Architect Desk Lamp */}
          <mesh position={[-1.9, 3.2, -0.75]} castShadow={!ghost}>
            <cylinderGeometry args={[0.05, 0.08, 1.3, 8]} />
            <meshStandardMaterial color="#d4af37" metalness={0.7} roughness={0.3} {...matProps} />
          </mesh>
          <mesh position={[-1.7, 3.8, -0.65]} rotation={[0.4, 0, -0.4]}>
            <coneGeometry args={[0.35, 0.45, 12]} />
            <meshStandardMaterial color="#e6b85c" emissive="#ffd97d" emissiveIntensity={0.6} {...matProps} />
          </mesh>
          {/* Cozy Swivel Chair */}
          <mesh position={[-0.4, 1.45, 1.75]} castShadow={!ghost}>
            <boxGeometry args={[1.6, 0.22, 1.5]} />
            <meshStandardMaterial color="#6b9080" roughness={0.85} {...matProps} />
          </mesh>
          <mesh position={[-0.4, 2.25, 2.42]} castShadow={!ghost}>
            <boxGeometry args={[1.6, 1.4, 0.2]} />
            <meshStandardMaterial color="#6b9080" roughness={0.85} {...matProps} />
          </mesh>
          <mesh position={[-0.4, 0.72, 1.75]}>
            <cylinderGeometry args={[0.1, 0.1, 1.4, 8]} />
            <meshStandardMaterial color="#475569" metalness={0.6} roughness={0.4} {...matProps} />
          </mesh>
          {/* Emissive desk lamp bulb uses Bloom without triggering shader rebuilds */}
        </group>
      )}

      {/* === 9. BOOKCASE === */}
      {type === 'bookshelf' && (
        <group>
          <mesh position={[0, 2.8, 0]} castShadow={!ghost} receiveShadow={!ghost}>
            <boxGeometry args={[3.4, 5.6, 1.1]} />
            <meshStandardMaterial color={color} roughness={0.75} {...matProps} />
          </mesh>
          {[1.3, 2.5, 3.7, 4.8].map((y, idx) => (
            <mesh key={idx} position={[0, y, 0.25]}>
              <boxGeometry args={[2.8, 0.65, 0.75]} />
              <meshStandardMaterial
                color={['#e07a5f', '#81b29a', '#f2cc8f', '#6b9080'][idx]}
                roughness={0.85}
                {...matProps}
              />
            </mesh>
          ))}
        </group>
      )}

      {/* === 10. SHAKER KITCHEN SINK CABINET === */}
      {type === 'counter' && (
        <group>
          <mesh position={[0, 1.45, 0]} castShadow={!ghost} receiveShadow={!ghost}>
            <boxGeometry args={[6.0, 2.9, 2.1]} />
            <meshStandardMaterial color={color} roughness={0.65} {...matProps} />
          </mesh>
          {/* Brass Cabinet Pulls */}
          {[-2.0, -0.9, 0.9, 2.0].map((px, i) => (
            <mesh key={i} position={[px, 2.1, 1.08]}>
              <boxGeometry args={[0.08, 0.42, 0.08]} />
              <meshStandardMaterial color="#d4af37" metalness={0.8} roughness={0.25} {...matProps} />
            </mesh>
          ))}
          <mesh position={[0, 2.98, 0.04]} castShadow={!ghost} receiveShadow={!ghost}>
            <boxGeometry args={[6.15, 0.16, 2.25]} />
            <meshStandardMaterial color="#e8dccb" roughness={0.4} {...matProps} />
          </mesh>
          <mesh position={[0, 3.07, 0]}>
            <boxGeometry args={[2.1, 0.04, 1.4]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.6} roughness={0.3} {...matProps} />
          </mesh>
          <mesh position={[0, 3.45, -0.78]}>
            <cylinderGeometry args={[0.06, 0.06, 0.85, 8]} />
            <meshStandardMaterial color="#d4af37" metalness={0.8} roughness={0.2} {...matProps} />
          </mesh>
        </group>
      )}

      {/* === 11. RETRO PASTEL REFRIGERATOR === */}
      {type === 'fridge' && (
        <group>
          <mesh position={[0, 2.95, 0]} castShadow={!ghost} receiveShadow={!ghost}>
            <boxGeometry args={[2.8, 5.9, 2.3]} />
            <meshStandardMaterial color={color} roughness={0.25} metalness={0.08} {...matProps} />
          </mesh>
          {/* Freezer Seam */}
          <mesh position={[0, 4.25, 1.16]}>
            <boxGeometry args={[2.75, 0.05, 0.03]} />
            <meshStandardMaterial color="#64748b" {...matProps} />
          </mesh>
          {/* Chrome Retro Handles */}
          <mesh position={[-1.0, 4.9, 1.24]} castShadow={!ghost}>
            <boxGeometry args={[0.14, 0.7, 0.16]} />
            <meshStandardMaterial color="#e2e8f0" metalness={0.85} roughness={0.18} {...matProps} />
          </mesh>
          <mesh position={[-1.0, 3.2, 1.24]} castShadow={!ghost}>
            <boxGeometry args={[0.14, 1.1, 0.16]} />
            <meshStandardMaterial color="#e2e8f0" metalness={0.85} roughness={0.18} {...matProps} />
          </mesh>
        </group>
      )}

      {/* === 12. COZY RANGE STOVE & OVEN === */}
      {type === 'stove' && (
        <group>
          <mesh position={[0, 1.5, 0]} castShadow={!ghost} receiveShadow={!ghost}>
            <boxGeometry args={[2.8, 3.0, 2.2]} />
            <meshStandardMaterial color={color} roughness={0.35} {...matProps} />
          </mesh>
          {/* Oven Window */}
          <mesh position={[0, 1.35, 1.12]}>
            <boxGeometry args={[2.0, 1.35, 0.06]} />
            <meshStandardMaterial color="#1e293b" roughness={0.15} {...matProps} />
          </mesh>
          {/* Chrome Oven Handle */}
          <mesh position={[0, 2.25, 1.2]}>
            <boxGeometry args={[2.1, 0.1, 0.14]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.2} {...matProps} />
          </mesh>
          {/* 4 Stovetop Burners */}
          {[
            [-0.7, -0.5],
            [0.7, -0.5],
            [-0.7, 0.5],
            [0.7, 0.5],
          ].map(([bx, bz], i) => (
            <mesh key={i} position={[bx, 3.03, bz]}>
              <cylinderGeometry args={[0.38, 0.4, 0.05, 16]} />
              <meshStandardMaterial color="#334155" roughness={0.6} {...matProps} />
            </mesh>
          ))}
          {/* Back Control Panel */}
          <mesh position={[0, 3.45, -0.95]} castShadow={!ghost}>
            <boxGeometry args={[2.8, 0.9, 0.3]} />
            <meshStandardMaterial color={color} roughness={0.35} {...matProps} />
          </mesh>
        </group>
      )}

      {/* === 13. DINING TABLE & 4 CHAIRS === */}
      {type === 'dining' && (
        <group>
          <mesh position={[0, 2.45, 0]} castShadow={!ghost} receiveShadow={!ghost}>
            <boxGeometry args={[5.5, 0.22, 3.2]} />
            <meshStandardMaterial color={color} roughness={0.65} {...matProps} />
          </mesh>
          {/* Flower Vase Centerpiece */}
          <mesh position={[0, 2.85, 0]} castShadow={!ghost}>
            <cylinderGeometry args={[0.2, 0.25, 0.6, 12]} />
            <meshStandardMaterial color="#faf6f0" roughness={0.35} {...matProps} />
          </mesh>
          <mesh position={[0, 3.3, 0]}>
            <dodecahedronGeometry args={[0.38, 1]} />
            <meshStandardMaterial color="#e8a598" roughness={0.85} {...matProps} />
          </mesh>
          {[
            [-2.3, -1.2],
            [2.3, -1.2],
            [-2.3, 1.2],
            [2.3, 1.2],
          ].map(([lx, lz], i) => (
            <mesh key={i} position={[lx, 1.2, lz]} castShadow={!ghost}>
              <boxGeometry args={[0.2, 2.4, 0.2]} />
              <meshStandardMaterial color="#7f5539" roughness={0.7} {...matProps} />
            </mesh>
          ))}
          {[
            [-1.3, -2.0, 0],
            [1.3, -2.0, 0],
            [-1.3, 2.0, Math.PI],
            [1.3, 2.0, Math.PI],
          ].map(([cx, cz, ry], i) => (
            <group key={i} position={[cx, 0, cz]} rotation={[0, ry, 0]}>
              <mesh position={[0, 1.4, 0]} castShadow={!ghost}>
                <boxGeometry args={[1.4, 0.16, 1.4]} />
                <meshStandardMaterial color="#e8d5c0" roughness={0.8} {...matProps} />
              </mesh>
              <mesh position={[0, 2.2, -0.62]} castShadow={!ghost}>
                <boxGeometry args={[1.4, 1.6, 0.16]} />
                <meshStandardMaterial color="#b08968" roughness={0.75} {...matProps} />
              </mesh>
            </group>
          ))}
        </group>
      )}

      {/* === 14. PORCH ROCKING CHAIR === */}
      {type === 'rocker' && (
        <group>
          {/* Curved Rockers */}
          <mesh position={[-0.95, 0.12, 0]} castShadow={!ghost}>
            <boxGeometry args={[0.14, 0.18, 2.7]} />
            <meshStandardMaterial color={color} roughness={0.65} {...matProps} />
          </mesh>
          <mesh position={[0.95, 0.12, 0]} castShadow={!ghost}>
            <boxGeometry args={[0.14, 0.18, 2.7]} />
            <meshStandardMaterial color={color} roughness={0.65} {...matProps} />
          </mesh>
          {/* Seat & Plush Cushion */}
          <mesh position={[0, 1.35, 0]} castShadow={!ghost}>
            <boxGeometry args={[2.0, 0.18, 1.9]} />
            <meshStandardMaterial color={color} roughness={0.65} {...matProps} />
          </mesh>
          <mesh position={[0, 1.52, 0.05]} castShadow={!ghost}>
            <boxGeometry args={[1.78, 0.18, 1.68]} />
            <meshStandardMaterial color="#9db59b" roughness={0.9} {...matProps} />
          </mesh>
          {/* Tall Slatted Backrest */}
          <mesh position={[0, 2.55, -0.88]} rotation={[-0.14, 0, 0]} castShadow={!ghost}>
            <boxGeometry args={[2.0, 2.3, 0.16]} />
            <meshStandardMaterial color={color} roughness={0.65} {...matProps} />
          </mesh>
          {/* Legs */}
          {[
            [-0.9, -0.75],
            [0.9, -0.75],
            [-0.9, 0.75],
            [0.9, 0.75],
          ].map(([lx, lz], i) => (
            <mesh key={i} position={[lx, 0.75, lz]} castShadow={!ghost}>
              <cylinderGeometry args={[0.07, 0.07, 1.25, 8]} />
              <meshStandardMaterial color={color} roughness={0.65} {...matProps} />
            </mesh>
          ))}
        </group>
      )}

      {/* === 15. CEDAR HYDRANGEA FLOWER BOX === */}
      {type === 'planter' && (
        <group>
          <mesh position={[0, 0.85, 0]} castShadow={!ghost} receiveShadow={!ghost}>
            <boxGeometry args={[3.8, 1.7, 1.4]} />
            <meshStandardMaterial color="#b07d4f" roughness={0.85} {...matProps} />
          </mesh>
          {/* Rich Soil */}
          <mesh position={[0, 1.65, 0]}>
            <boxGeometry args={[3.5, 0.15, 1.15]} />
            <meshStandardMaterial color="#4a3728" roughness={0.95} {...matProps} />
          </mesh>
          {/* Lush Foliage & Blooming Hydrangea Clusters */}
          {[-1.15, 0, 1.15].map((fx, i) => (
            <group key={i} position={[fx, 2.15, 0]}>
              <mesh castShadow={!ghost}>
                <dodecahedronGeometry args={[0.68, 1]} />
                <meshStandardMaterial color="#5c8a62" roughness={0.88} {...matProps} />
              </mesh>
              <mesh position={[0, 0.45, 0.15]} castShadow={!ghost}>
                <dodecahedronGeometry args={[0.42, 1]} />
                <meshStandardMaterial color={color} roughness={0.85} {...matProps} />
              </mesh>
            </group>
          ))}
        </group>
      )}

      {/* === 16. POTTED FIDDLE-LEAF PLANT === */}
      {type === 'plant' && (
        <group>
          <mesh position={[0, 0.65, 0]} castShadow={!ghost}>
            <cylinderGeometry args={[0.55, 0.42, 1.3, 12]} />
            <meshStandardMaterial color="#c97a5b" roughness={0.85} {...matProps} />
          </mesh>
          <mesh position={[0, 1.9, 0]} castShadow={!ghost}>
            <dodecahedronGeometry args={[1.05, 1]} />
            <meshStandardMaterial color={color} roughness={0.85} {...matProps} />
          </mesh>
        </group>
      )}

      {/* === 17. WARM FLOOR LAMP === */}
      {type === 'lamp' && (
        <group>
          <mesh position={[0, 2.6, 0]} castShadow={!ghost}>
            <cylinderGeometry args={[0.08, 0.14, 5.2, 8]} />
            <meshStandardMaterial color="#7f5539" roughness={0.6} {...matProps} />
          </mesh>
          <mesh position={[0, 5.1, 0]} castShadow={!ghost}>
            <cylinderGeometry args={[0.55, 0.85, 1.1, 16]} />
            <meshStandardMaterial
              color={color}
              emissive="#f7d58b"
              emissiveIntensity={0.65}
              roughness={0.8}
              {...matProps}
            />
          </mesh>
          {/* Emissive shade uses Bloom without triggering shader rebuilds */}
        </group>
      )}

      {/* === 18. GARDEN PATIO LANTERN POST === */}
      {type === 'patiolight' && (
        <group>
          <mesh position={[0, 3.2, 0]} castShadow={!ghost}>
            <cylinderGeometry args={[0.14, 0.18, 6.4, 8]} />
            <meshStandardMaterial color="#4a3728" roughness={0.85} {...matProps} />
          </mesh>
          <mesh position={[0, 6.65, 0]}>
            <sphereGeometry args={[0.42, 14, 14]} />
            <meshStandardMaterial
              color={color}
              emissive="#ffd166"
              emissiveIntensity={1.4}
              roughness={0.2}
              {...matProps}
            />
          </mesh>
          {/* Emissive lantern globe uses Bloom without triggering shader rebuilds */}
        </group>
      )}

      {/* === 19. STEPPING-STONE WALKWAY SEGMENT (4' x 6') === */}
      {type === 'walkway' && (
        <group>
          {[-2.0, 0, 2.0].map((wz, i) => (
            <mesh key={i} position={[0, 0.06, wz]} receiveShadow={!ghost}>
              <boxGeometry args={[3.4, 0.12, 1.55]} />
              <meshStandardMaterial color={color} roughness={0.92} {...matProps} />
            </mesh>
          ))}
        </group>
      )}

      {/* === 20. CLASSIC WHITE PICKET FENCE SECTION (6' wide) === */}
      {type === 'picketfence' && (
        <group>
          {/* Horizontal Rails */}
          <mesh position={[0, 0.9, 0]} castShadow={!ghost}>
            <boxGeometry args={[6.0, 0.22, 0.12]} />
            <meshStandardMaterial color={color} roughness={0.6} {...matProps} />
          </mesh>
          <mesh position={[0, 2.3, 0]} castShadow={!ghost}>
            <boxGeometry args={[6.0, 0.22, 0.12]} />
            <meshStandardMaterial color={color} roughness={0.6} {...matProps} />
          </mesh>
          {/* End Posts */}
          {[-2.9, 2.9].map((px, i) => (
            <mesh key={i} position={[px, 1.65, 0]} castShadow={!ghost}>
              <boxGeometry args={[0.28, 3.3, 0.28]} />
              <meshStandardMaterial color={color} roughness={0.6} {...matProps} />
            </mesh>
          ))}
          {/* Vertical Pickets */}
          {[-2.2, -1.45, -0.72, 0, 0.72, 1.45, 2.2].map((px, i) => (
            <mesh key={i} position={[px, 1.55, 0.06]} castShadow={!ghost}>
              <boxGeometry args={[0.36, 3.0, 0.08]} />
              <meshStandardMaterial color={color} roughness={0.6} {...matProps} />
            </mesh>
          ))}
        </group>
      )}

      {/* === 21. CURBSIDE MAILBOX ON CEDAR POST (Front door faces +Z) === */}
      {/* Procedural props follow harmonizer rules (roughness 0.58–0.88, metalness ≤ 0.12) so they sit beside pack models */}
      {type === 'mailbox' && (
        <group>
          {/* Cedar post */}
          <mesh position={[0, 1.6, 0]} castShadow={!ghost}>
            <boxGeometry args={[0.32, 3.2, 0.32]} />
            <meshStandardMaterial color="#8a5a3c" roughness={0.85} {...matProps} />
          </mesh>
          {/* Cedar support arm / tray */}
          <mesh position={[0, 3.25, 0]} castShadow={!ghost}>
            <boxGeometry args={[0.7, 0.12, 1.52]} />
            <meshStandardMaterial color="#8a5a3c" roughness={0.85} {...matProps} />
          </mesh>
          {/* Solid lower letterbox body */}
          <mesh position={[0, 3.55, 0]} castShadow={!ghost}>
            <boxGeometry args={[0.62, 0.48, 1.4]} />
            <meshStandardMaterial color={color} roughness={0.62} metalness={0.1} {...matProps} />
          </mesh>
          {/* Closed full-cylinder rounded top (slightly inset to eliminate any Z-fighting or hollow ghosting) */}
          <mesh position={[0, 3.79, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow={!ghost}>
            <cylinderGeometry args={[0.305, 0.305, 1.38, 18]} />
            <meshStandardMaterial color={color} roughness={0.62} metalness={0.1} {...matProps} />
          </mesh>
          {/* Front mailbox door plate & latch facing +Z (toward the street) */}
          <mesh position={[0, 3.58, 0.71]} castShadow={!ghost}>
            <boxGeometry args={[0.56, 0.44, 0.04]} />
            <meshStandardMaterial color="#364d63" roughness={0.58} metalness={0.12} {...matProps} />
          </mesh>
          <mesh position={[0, 3.88, 0.73]} castShadow={!ghost}>
            <boxGeometry args={[0.16, 0.08, 0.08]} />
            <meshStandardMaterial color="#d4d8dd" roughness={0.4} metalness={0.3} {...matProps} />
          </mesh>
          {/* Red mail flag on the right side (+X) */}
          <mesh position={[0.34, 3.84, 0.1]} castShadow={!ghost}>
            <boxGeometry args={[0.05, 0.68, 0.12]} />
            <meshStandardMaterial color="#d9534f" roughness={0.6} {...matProps} />
          </mesh>
          <mesh position={[0.34, 4.08, -0.08]}>
            <boxGeometry args={[0.05, 0.22, 0.28]} />
            <meshStandardMaterial color="#d9534f" roughness={0.6} {...matProps} />
          </mesh>
        </group>
      )}

      {/* === 22. SLATTED PARK BENCH WITH IRON LEGS (5' long, front faces +Z) === */}
      {type === 'parkbench' && (
        <group>
          {[-2.1, 2.1].map((lx, i) => (
            <group key={i} position={[lx, 0, 0]}>
              <mesh position={[0, 0.75, 0.15]} castShadow={!ghost}>
                <boxGeometry args={[0.16, 1.5, 1.5]} />
                <meshStandardMaterial color="#3b4252" roughness={0.6} metalness={0.12} {...matProps} />
              </mesh>
              <mesh position={[0, 1.95, -0.55]} rotation={[-0.18, 0, 0]} castShadow={!ghost}>
                <boxGeometry args={[0.14, 1.3, 0.14]} />
                <meshStandardMaterial color="#3b4252" roughness={0.6} metalness={0.12} {...matProps} />
              </mesh>
            </group>
          ))}
          {/* Seat slats */}
          {[-0.4, 0, 0.4].map((sz, i) => (
            <mesh key={`seat-${i}`} position={[0, 1.55, sz + 0.15]} castShadow={!ghost} receiveShadow={!ghost}>
              <boxGeometry args={[5.0, 0.12, 0.32]} />
              <meshStandardMaterial color={color} roughness={0.8} {...matProps} />
            </mesh>
          ))}
          {/* Back slats */}
          {[1.95, 2.45].map((by, i) => (
            <mesh key={`back-${i}`} position={[0, by, -0.58 + (by - 1.95) * -0.18]} rotation={[-0.18, 0, 0]} castShadow={!ghost}>
              <boxGeometry args={[5.0, 0.3, 0.1]} />
              <meshStandardMaterial color={color} roughness={0.8} {...matProps} />
            </mesh>
          ))}
        </group>
      )}

      {/* === 23. CURBSIDE FIRE HYDRANT === */}
      {type === 'firehydrant' && (
        <group>
          <mesh position={[0, 0.1, 0]} castShadow={!ghost}>
            <cylinderGeometry args={[0.42, 0.46, 0.2, 12]} />
            <meshStandardMaterial color={color} roughness={0.6} metalness={0.1} {...matProps} />
          </mesh>
          <mesh position={[0, 1.05, 0]} castShadow={!ghost}>
            <cylinderGeometry args={[0.32, 0.36, 1.7, 12]} />
            <meshStandardMaterial color={color} roughness={0.6} metalness={0.1} {...matProps} />
          </mesh>
          <mesh position={[0, 2.0, 0]} castShadow={!ghost}>
            <sphereGeometry args={[0.34, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <meshStandardMaterial color={color} roughness={0.6} metalness={0.1} {...matProps} />
          </mesh>
          <mesh position={[0, 2.38, 0]} castShadow={!ghost}>
            <cylinderGeometry args={[0.08, 0.12, 0.16, 8]} />
            <meshStandardMaterial color="#f2d388" roughness={0.6} metalness={0.12} {...matProps} />
          </mesh>
          {/* Side outlet nozzles */}
          {[-1, 1].map((d, i) => (
            <mesh key={i} position={[d * 0.4, 1.35, 0]} rotation={[0, 0, Math.PI / 2]} castShadow={!ghost}>
              <cylinderGeometry args={[0.13, 0.13, 0.22, 10]} />
              <meshStandardMaterial color="#f2d388" roughness={0.6} metalness={0.12} {...matProps} />
            </mesh>
          ))}
          <mesh position={[0, 1.25, 0.4]} rotation={[Math.PI / 2, 0, 0]} castShadow={!ghost}>
            <cylinderGeometry args={[0.18, 0.18, 0.22, 10]} />
            <meshStandardMaterial color="#f2d388" roughness={0.6} metalness={0.12} {...matProps} />
          </mesh>
        </group>
      )}

      {/* === 24. WHEELED NEIGHBORHOOD TRASH BIN === */}
      {type === 'trashbin' && (
        <group>
          <mesh position={[0, 1.6, 0]} castShadow={!ghost} receiveShadow={!ghost}>
            <boxGeometry args={[1.9, 2.9, 2.1]} />
            <meshStandardMaterial color={color} roughness={0.72} {...matProps} />
          </mesh>
          <mesh position={[0, 3.12, -0.05]} rotation={[-0.04, 0, 0]} castShadow={!ghost}>
            <boxGeometry args={[2.05, 0.16, 2.3]} />
            <meshStandardMaterial color={color} roughness={0.7} {...matProps} />
          </mesh>
          <mesh position={[0, 2.9, -1.2]} castShadow={!ghost}>
            <boxGeometry args={[1.6, 0.14, 0.14]} />
            <meshStandardMaterial color="#2f3640" roughness={0.65} {...matProps} />
          </mesh>
          {[-0.85, 0.85].map((wx, i) => (
            <mesh key={i} position={[wx, 0.26, -0.85]} rotation={[0, 0, Math.PI / 2]} castShadow={!ghost}>
              <cylinderGeometry args={[0.26, 0.26, 0.18, 12]} />
              <meshStandardMaterial color="#2f3640" roughness={0.7} {...matProps} />
            </mesh>
          ))}
        </group>
      )}

      {/* === 25. TIMBER SLEEPING LOFT DECK (10' x 8', deck surface @ 8') === */}
      {type === 'loftdeck' && (
        <group>
          {/* 6x6 timber posts */}
          {[
            [-4.7, -3.7],
            [4.7, -3.7],
            [-4.7, 3.7],
            [4.7, 3.7],
          ].map(([px, pz], i) => (
            <mesh key={`post-${i}`} position={[px, 4.0, pz]} castShadow={!ghost}>
              <boxGeometry args={[0.5, 8.0, 0.5]} />
              <meshStandardMaterial color="#8a5a3c" roughness={0.82} {...matProps} />
            </mesh>
          ))}
          {/* Rim beams */}
          {[-3.7, 3.7].map((bz, i) => (
            <mesh key={`beam-${i}`} position={[0, 7.55, bz]} castShadow={!ghost}>
              <boxGeometry args={[10.0, 0.8, 0.4]} />
              <meshStandardMaterial color="#8a5a3c" roughness={0.82} {...matProps} />
            </mesh>
          ))}
          {/* Floor joists 16" O.C. */}
          {Array.from({ length: 8 }).map((_, i) => (
            <mesh key={`joist-${i}`} position={[-4.65 + i * 1.33, 7.55, 0]} castShadow={!ghost}>
              <boxGeometry args={[0.15, 0.7, 7.4]} />
              <meshStandardMaterial color="#d4ab73" roughness={0.85} {...matProps} />
            </mesh>
          ))}
          {/* Plank deck */}
          <mesh position={[0, 8.05, 0]} castShadow={!ghost} receiveShadow={!ghost}>
            <boxGeometry args={[10.0, 0.2, 8.0]} />
            <meshStandardMaterial color={color} roughness={0.8} {...matProps} />
          </mesh>
          {/* Front & side railings */}
          <mesh position={[0, 11.3, 3.9]} castShadow={!ghost}>
            <boxGeometry args={[10.0, 0.2, 0.2]} />
            <meshStandardMaterial color="#8a5a3c" roughness={0.82} {...matProps} />
          </mesh>
          {[-4.9, 4.9].map((rx, i) => (
            <mesh key={`srail-${i}`} position={[rx, 11.3, 0]} castShadow={!ghost}>
              <boxGeometry args={[0.2, 0.2, 8.0]} />
              <meshStandardMaterial color="#8a5a3c" roughness={0.82} {...matProps} />
            </mesh>
          ))}
          {Array.from({ length: 11 }).map((_, i) => (
            <mesh key={`baluster-${i}`} position={[-4.5 + i * 0.9, 9.7, 3.9]} castShadow={!ghost}>
              <boxGeometry args={[0.14, 3.1, 0.14]} />
              <meshStandardMaterial color="#8a5a3c" roughness={0.82} {...matProps} />
            </mesh>
          ))}
          {/* Ladder (right side, front) */}
          <group position={[3.6, 0, 4.6]} rotation={[-0.18, 0, 0]}>
            {[-0.7, 0.7].map((lx, i) => (
              <mesh key={`rail-${i}`} position={[lx, 4.3, 0]} castShadow={!ghost}>
                <boxGeometry args={[0.18, 8.6, 0.18]} />
                <meshStandardMaterial color="#b08968" roughness={0.82} {...matProps} />
              </mesh>
            ))}
            {Array.from({ length: 8 }).map((_, i) => (
              <mesh key={`rung-${i}`} position={[0, 0.9 + i * 1.0, 0]} castShadow={!ghost}>
                <boxGeometry args={[1.4, 0.12, 0.16]} />
                <meshStandardMaterial color="#b08968" roughness={0.82} {...matProps} />
              </mesh>
            ))}
          </group>
        </group>
      )}

      {/* === BOUTIQUE COMPACT & LUXURY COLLECTION (Small-Space High-Craft Pieces) === */}

      {/* 1. Velvet Tufted Daybed (5.6' × 2.9' — zero wall clipping!) */}
      {type === 'daybed' && (
        <group>
          {/* Tapered brushed-brass legs */}
          {[
            [-2.55, -1.2],
            [2.55, -1.2],
            [-2.55, 1.2],
            [2.55, 1.2],
          ].map(([lx, lz], i) => (
            <mesh key={`dl-${i}`} position={[lx, 0.45, lz]} castShadow={!ghost}>
              <cylinderGeometry args={[0.07, 0.05, 0.9, 10]} />
              <meshStandardMaterial color="#d4a037" metalness={0.7} roughness={0.28} {...matProps} />
            </mesh>
          ))}
          {/* Brass perimeter trim rail */}
          <mesh position={[0, 0.95, 0]} castShadow={!ghost} receiveShadow>
            <boxGeometry args={[5.5, 0.22, 2.8]} />
            <meshStandardMaterial color="#c99a3a" metalness={0.55} roughness={0.35} {...matProps} />
          </mesh>
          {/* Plush tufted velvet mattress */}
          <mesh position={[0, 1.38, 0.05]} castShadow={!ghost} receiveShadow>
            <boxGeometry args={[5.35, 0.68, 2.68]} />
            <meshStandardMaterial color={color} roughness={0.88} {...matProps} />
          </mesh>
          {/* Sculpted curved velvet backrest & side arms */}
          <mesh position={[0, 2.15, -1.22]} castShadow={!ghost}>
            <boxGeometry args={[5.5, 1.3, 0.34]} />
            <meshStandardMaterial color={color} roughness={0.85} {...matProps} />
          </mesh>
          {[-2.62, 2.62].map((ax, i) => (
            <mesh key={`da-${i}`} position={[ax, 1.92, -0.05]} castShadow={!ghost}>
              <boxGeometry args={[0.28, 1.05, 2.6]} />
              <meshStandardMaterial color={color} roughness={0.85} {...matProps} />
            </mesh>
          ))}
          {/* Cream linen bolster pillows */}
          {[-2.12, 2.12].map((px, i) => (
            <mesh key={`dp-${i}`} position={[px, 1.98, 0.05]} rotation={[Math.PI / 2, 0, 0]} castShadow={!ghost}>
              <cylinderGeometry args={[0.28, 0.28, 2.1, 14]} />
              <meshStandardMaterial color="#faf4ea" roughness={0.9} {...matProps} />
            </mesh>
          ))}
          {/* Center accent velvet throw pillow */}
          <mesh position={[0, 2.02, -0.82]} rotation={[0.15, 0, 0]} castShadow={!ghost}>
            <boxGeometry args={[1.3, 0.72, 0.32]} />
            <meshStandardMaterial color="#f2d388" roughness={0.85} {...matProps} />
          </mesh>
        </group>
      )}

      {/* 2. Walnut Wall-Fold Murphy Bed (4.8' wide × 5.4' deep with brass sconces) */}
      {type === 'murphybed' && (
        <group>
          {/* Tall walnut built-in cabinetry surround */}
          <mesh position={[0, 3.6, -2.2]} castShadow={!ghost} receiveShadow>
            <boxGeometry args={[4.9, 7.2, 1.1]} />
            <meshStandardMaterial color={color} roughness={0.62} {...matProps} />
          </mesh>
          {/* Recessed arched headboard alcove */}
          <mesh position={[0, 4.1, -1.62]}>
            <boxGeometry args={[4.1, 4.4, 0.12]} />
            <meshStandardMaterial color="#f5ede1" roughness={0.85} {...matProps} />
          </mesh>
          {/* Warm brass reading sconces */}
          {[-1.7, 1.7].map((sx, i) => (
            <group key={`ms-${i}`} position={[sx, 4.4, -1.45]}>
              <mesh>
                <cylinderGeometry args={[0.16, 0.16, 0.32, 10]} />
                <meshStandardMaterial color="#d4a037" metalness={0.75} roughness={0.25} {...matProps} />
              </mesh>
              <mesh position={[0, 0.22, 0.08]}>
                <sphereGeometry args={[0.18, 10, 10]} />
                <meshStandardMaterial color="#fff6d6" emissive="#ffd166" emissiveIntensity={0.85} {...matProps} />
              </mesh>
            </group>
          ))}
          {/* Fold-down luxury mattress & walnut frame */}
          <mesh position={[0, 0.85, 0.35]} castShadow={!ghost} receiveShadow>
            <boxGeometry args={[4.2, 0.45, 5.1]} />
            <meshStandardMaterial color="#5c3d28" roughness={0.6} {...matProps} />
          </mesh>
          <mesh position={[0, 1.38, 0.35]} castShadow={!ghost} receiveShadow>
            <boxGeometry args={[4.05, 0.65, 4.9]} />
            <meshStandardMaterial color="#faf6f0" roughness={0.9} {...matProps} />
          </mesh>
          {/* Folded duvet runner */}
          <mesh position={[0, 1.44, 1.15]} castShadow={!ghost}>
            <boxGeometry args={[4.12, 0.62, 3.15]} />
            <meshStandardMaterial color="#9ab4c7" roughness={0.88} {...matProps} />
          </mesh>
          {/* Twin fluffy pillows */}
          {[-1.0, 1.0].map((px, i) => (
            <mesh key={`mp-${i}`} position={[px, 1.85, -1.35]} castShadow={!ghost}>
              <boxGeometry args={[1.6, 0.36, 0.95]} />
              <meshStandardMaterial color="#ffffff" roughness={0.92} {...matProps} />
            </mesh>
          ))}
        </group>
      )}

      {/* 3. Tufted Velvet Loveseat (4.6' × 2.5') */}
      {type === 'loveseat' && (
        <group>
          {[
            [-2.0, -0.95],
            [2.0, -0.95],
            [-2.0, 0.95],
            [2.0, 0.95],
          ].map(([lx, lz], i) => (
            <mesh key={`ll-${i}`} position={[lx, 0.38, lz]} castShadow={!ghost}>
              <cylinderGeometry args={[0.07, 0.045, 0.76, 10]} />
              <meshStandardMaterial color="#d4a037" metalness={0.72} roughness={0.28} {...matProps} />
            </mesh>
          ))}
          <mesh position={[0, 1.05, 0.05]} castShadow={!ghost} receiveShadow>
            <boxGeometry args={[4.4, 0.65, 2.35]} />
            <meshStandardMaterial color={color} roughness={0.86} {...matProps} />
          </mesh>
          <mesh position={[0, 2.05, -0.92]} castShadow={!ghost}>
            <boxGeometry args={[4.45, 1.55, 0.5]} />
            <meshStandardMaterial color={color} roughness={0.85} {...matProps} />
          </mesh>
          {[-2.05, 2.05].map((ax, i) => (
            <mesh key={`la-${i}`} position={[ax, 1.65, 0]} castShadow={!ghost}>
              <boxGeometry args={[0.45, 1.15, 2.35]} />
              <meshStandardMaterial color={color} roughness={0.85} {...matProps} />
            </mesh>
          ))}
          {[-1.35, 1.35].map((px, i) => (
            <mesh key={`lp-${i}`} position={[px, 1.68, -0.45]} rotation={[0.18, i === 0 ? 0.25 : -0.25, 0]} castShadow={!ghost}>
              <boxGeometry args={[0.85, 0.72, 0.28]} />
              <meshStandardMaterial color="#faf3e6" roughness={0.9} {...matProps} />
            </mesh>
          ))}
        </group>
      )}

      {/* 4. Marble & Brass Bistro Table Set (compact 2.6' table + 2 petite velvet chairs) */}
      {type === 'bistrotable' && (
        <group>
          {/* Brass pedestal table */}
          <mesh position={[0, 0.08, 0]} castShadow={!ghost}>
            <cylinderGeometry args={[0.9, 1.0, 0.14, 18]} />
            <meshStandardMaterial color="#d4a037" metalness={0.75} roughness={0.28} {...matProps} />
          </mesh>
          <mesh position={[0, 1.25, 0]} castShadow={!ghost}>
            <cylinderGeometry args={[0.1, 0.14, 2.3, 12]} />
            <meshStandardMaterial color="#d4a037" metalness={0.75} roughness={0.28} {...matProps} />
          </mesh>
          {/* Polished marble round tabletop */}
          <mesh position={[0, 2.42, 0]} castShadow={!ghost} receiveShadow>
            <cylinderGeometry args={[1.35, 1.35, 0.14, 22]} />
            <meshStandardMaterial color={color} roughness={0.22} metalness={0.08} {...matProps} />
          </mesh>
          {/* Small brass vase + flower bud centerpiece */}
          <mesh position={[0, 2.75, 0]} castShadow={!ghost}>
            <cylinderGeometry args={[0.12, 0.18, 0.55, 10]} />
            <meshStandardMaterial color="#d4a037" metalness={0.7} roughness={0.25} {...matProps} />
          </mesh>
          <mesh position={[0, 3.12, 0]}>
            <sphereGeometry args={[0.22, 10, 10]} />
            <meshStandardMaterial color="#e894a6" roughness={0.7} {...matProps} />
          </mesh>
          {/* 2 Petite Velvet & Brass Bistro Chairs (left & right) */}
          {[-1.85, 1.85].map((cx, idx) => (
            <group key={`bc-${idx}`} position={[cx, 0, 0]} rotation={[0, idx === 0 ? Math.PI / 2 : -Math.PI / 2, 0]}>
              <mesh position={[0, 1.42, 0]} castShadow={!ghost}>
                <cylinderGeometry args={[0.62, 0.62, 0.18, 14]} />
                <meshStandardMaterial color="#6b8e82" roughness={0.86} {...matProps} />
              </mesh>
              <mesh position={[0, 2.25, -0.56]} castShadow={!ghost}>
                <boxGeometry args={[1.15, 0.78, 0.16]} />
                <meshStandardMaterial color="#6b8e82" roughness={0.86} {...matProps} />
              </mesh>
              {[
                [-0.4, -0.4],
                [0.4, -0.4],
                [-0.4, 0.4],
                [0.4, 0.4],
              ].map(([lx, lz], j) => (
                <mesh key={`bl-${j}`} position={[lx, 0.7, lz]} castShadow={!ghost}>
                  <cylinderGeometry args={[0.045, 0.04, 1.4, 8]} />
                  <meshStandardMaterial color="#d4a037" metalness={0.7} roughness={0.3} {...matProps} />
                </mesh>
              ))}
            </group>
          ))}
        </group>
      )}

      {/* 5. Gilded Dressing Vanity (3.2' × 1.6' marble top + arched gold mirror + velvet stool) */}
      {type === 'vanity' && (
        <group>
          {/* Slender brass legs */}
          {[
            [-1.45, -0.65],
            [1.45, -0.65],
            [-1.45, 0.65],
            [1.45, 0.65],
          ].map(([lx, lz], i) => (
            <mesh key={`vl-${i}`} position={[lx, 1.25, lz]} castShadow={!ghost}>
              <cylinderGeometry args={[0.055, 0.045, 2.5, 8]} />
              <meshStandardMaterial color="#d4a037" metalness={0.75} roughness={0.28} {...matProps} />
            </mesh>
          ))}
          {/* Fluted vanity drawer body + marble top */}
          <mesh position={[0, 2.25, 0]} castShadow={!ghost} receiveShadow>
            <boxGeometry args={[3.1, 0.55, 1.5]} />
            <meshStandardMaterial color={color} roughness={0.65} {...matProps} />
          </mesh>
          <mesh position={[0, 2.56, 0]} castShadow={!ghost} receiveShadow>
            <boxGeometry args={[3.2, 0.12, 1.6]} />
            <meshStandardMaterial color="#faf7f2" roughness={0.22} {...matProps} />
          </mesh>
          {/* Arched gilded mirror */}
          <mesh position={[0, 4.15, -0.65]} castShadow={!ghost}>
            <cylinderGeometry args={[0.92, 0.92, 0.12, 20]} />
            <meshStandardMaterial color="#d4a037" metalness={0.78} roughness={0.25} {...matProps} />
          </mesh>
          <mesh position={[0, 4.15, -0.58]} rotation={[0, 0, 0]}>
            <circleGeometry args={[0.8, 20]} />
            <meshStandardMaterial color="#d8ecfa" metalness={0.92} roughness={0.08} {...matProps} />
          </mesh>
          {/* Petite round velvet ottoman stool */}
          <mesh position={[0, 0.72, 1.25]} castShadow={!ghost}>
            <cylinderGeometry args={[0.58, 0.55, 1.44, 16]} />
            <meshStandardMaterial color="#d89aa4" roughness={0.88} {...matProps} />
          </mesh>
        </group>
      )}

      {/* 6. Boutique Kitchenette (4.4' × 2.0' all-in-one fluted cabinet, marble, brass sink & cooktop) */}
      {type === 'compactkitchen' && (
        <group>
          {/* Base fluted cabinet */}
          <mesh position={[0, 1.45, 0]} castShadow={!ghost} receiveShadow>
            <boxGeometry args={[4.4, 2.9, 2.0]} />
            <meshStandardMaterial color={color} roughness={0.68} {...matProps} />
          </mesh>
          {/* Undercounter mini-fridge door accent */}
          <mesh position={[-1.35, 1.45, 1.02]}>
            <boxGeometry args={[1.45, 2.45, 0.08]} />
            <meshStandardMaterial color="#faf7f2" roughness={0.35} {...matProps} />
          </mesh>
          {/* Brass drawer pulls */}
          {[0.6, 1.5].map((hx, i) => (
            <mesh key={`kh-${i}`} position={[hx, 2.25, 1.05]}>
              <boxGeometry args={[0.55, 0.08, 0.08]} />
              <meshStandardMaterial color="#d4a037" metalness={0.78} roughness={0.25} {...matProps} />
            </mesh>
          ))}
          {/* Marble countertop + backsplash */}
          <mesh position={[0, 2.98, 0]} castShadow={!ghost} receiveShadow>
            <boxGeometry args={[4.5, 0.16, 2.1]} />
            <meshStandardMaterial color="#faf7f2" roughness={0.22} {...matProps} />
          </mesh>
          <mesh position={[0, 3.65, -0.96]} castShadow={!ghost}>
            <boxGeometry args={[4.5, 1.25, 0.14]} />
            <meshStandardMaterial color="#f5efe6" roughness={0.3} {...matProps} />
          </mesh>
          {/* 2-Burner induction cooktop (left) */}
          <mesh position={[-1.1, 3.08, 0.05]}>
            <boxGeometry args={[1.55, 0.05, 1.35]} />
            <meshStandardMaterial color="#1e293b" roughness={0.2} metalness={0.4} {...matProps} />
          </mesh>
          {/* Brass farmhouse sink & gooseneck faucet (right) */}
          <mesh position={[1.1, 3.05, 0.05]}>
            <boxGeometry args={[1.45, 0.06, 1.2]} />
            <meshStandardMaterial color="#b88b32" metalness={0.7} roughness={0.3} {...matProps} />
          </mesh>
          <mesh position={[1.1, 3.55, -0.65]}>
            <cylinderGeometry args={[0.05, 0.06, 1.0, 8]} />
            <meshStandardMaterial color="#d4a037" metalness={0.8} roughness={0.22} {...matProps} />
          </mesh>
        </group>
      )}

      {/* 7. Crystal & Brass Floor Lamp (1.1' slender luxury footprint + warm glow) */}
      {type === 'goldlamp' && (
        <group>
          <mesh position={[0, 0.1, 0]} castShadow={!ghost}>
            <cylinderGeometry args={[0.52, 0.58, 0.18, 18]} />
            <meshStandardMaterial color="#faf7f2" roughness={0.25} {...matProps} />
          </mesh>
          <mesh position={[0, 2.85, 0]} castShadow={!ghost}>
            <cylinderGeometry args={[0.055, 0.07, 5.4, 10]} />
            <meshStandardMaterial color={color} metalness={0.8} roughness={0.22} {...matProps} />
          </mesh>
          <mesh position={[0, 5.55, 0]}>
            <octahedronGeometry args={[0.42, 1]} />
            <meshStandardMaterial
              color="#fff9e6"
              emissive="#ffd678"
              emissiveIntensity={1.1}
              roughness={0.15}
              metalness={0.1}
              {...matProps}
            />
          </mesh>
          {/* Emissive chandelier crystals use Bloom without triggering shader rebuilds */}
        </group>
      )}

      {/* 8. Petite Brass Clawfoot Soaking Tub (4.2' × 2.2') */}
      {type === 'clawfootmini' && (
        <group>
          {/* 4 Brushed-brass claw feet */}
          {[
            [-1.55, -0.75],
            [1.55, -0.75],
            [-1.55, 0.75],
            [1.55, 0.75],
          ].map(([lx, lz], i) => (
            <mesh key={`cf-${i}`} position={[lx, 0.25, lz]} castShadow={!ghost}>
              <sphereGeometry args={[0.22, 10, 10]} />
              <meshStandardMaterial color="#d4a037" metalness={0.78} roughness={0.25} {...matProps} />
            </mesh>
          ))}
          {/* Porcelain oval-ish soaking body */}
          <mesh position={[0, 1.15, 0]} castShadow={!ghost} receiveShadow>
            <boxGeometry args={[4.1, 1.55, 2.15]} />
            <meshStandardMaterial color={color} roughness={0.24} {...matProps} />
          </mesh>
          {/* Warm shimmering bath water surface */}
          <mesh position={[0, 1.86, 0]}>
            <boxGeometry args={[3.65, 0.06, 1.72]} />
            <meshStandardMaterial color="#a8e0f0" roughness={0.15} metalness={0.1} {...matProps} />
          </mesh>
          {/* Tall brass freestanding tub filler faucet */}
          <mesh position={[1.85, 1.6, 0]} castShadow={!ghost}>
            <cylinderGeometry args={[0.06, 0.08, 2.6, 10]} />
            <meshStandardMaterial color="#d4a037" metalness={0.8} roughness={0.22} {...matProps} />
          </mesh>
          <mesh position={[1.65, 2.85, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.05, 0.05, 0.45, 8]} />
            <meshStandardMaterial color="#d4a037" metalness={0.8} roughness={0.22} {...matProps} />
          </mesh>
        </group>
      )}
      {/* === COMPACT WALL FIXTURES, TABLETOP ACCENTS & TINY NOOK FURNITURE === */}
      <CompactDecorGeometry type={type} color={color} ghost={ghost} matProps={matProps} />
    </group>
  );

  if (activeGlbUrl) {
    return (
      <GlbModel
        url={activeGlbUrl}
        targetHeightFt={targetHeight}
        rotationY={override?.rotationY ?? 0}
        ghost={ghost}
        fallback={proceduralFallback}
      />
    );
  }

  const natureGltf = NATURE_GLTF_MAP[type];
  if (natureGltf) {
    return (
      <group>
        <GlbModel
          url={natureGltf.url}
          targetHeightFt={natureGltf.heightFt}
          ghost={ghost}
          fallback={proceduralFallback}
        />
        {/* Emissive paper lantern uses Bloom without triggering shader rebuilds */}
      </group>
    );
  }

  const packAsset = PACK_OBJ_MTL_MAP[type];
  if (packAsset) {
    return (
      <group position={[0, packAsset.yLiftFt ?? 0, 0]}>
        <InteriorPackModel
          basePath={packAsset.basePath}
          file={packAsset.file}
          heightFt={packAsset.heightFt}
          maxFootprintFt={packAsset.maxFootprintFt}
          ghost={ghost}
          ghostColor={ghostColor}
          extraLight={
            type === 'lamp' || type === 'chandelier'
              ? 'lamp'
              : type === 'fireplace'
                ? 'fireplace'
                : undefined
          }
          fallback={proceduralFallback}
        />
        {!ghost && <StreetlightGlow type={type} heightFt={packAsset.heightFt} />}
      </group>
    );
  }

  return proceduralFallback;
};
