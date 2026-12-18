import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { GLTFLoader, GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { loadNormalizedGlb, loadNormalizedObjWithMtl } from '../../engine/assetLoader';
import { harmonizeObjectMaterials } from '../../engine/materialHarmonizer';
import { useGameStore } from '../../store/useGameStore';
import { CREEK_WATER_Y, getCreekCenterZ, getGroundHeight, isAnimalWalkable } from '../../world/terrain';
import { resolveLandmarkY, WORLD_ANIMALS, WORLD_LANDMARKS } from '../../world/worldPlacements';
import { BiomeResidents3D } from './BiomeResidents3D';

const gltfLoader = new GLTFLoader();
gltfLoader.setMeshoptDecoder(MeshoptDecoder);
const rawGltfCache = new Map<string, Promise<GLTF | null>>();

function loadCachedGltf(url: string): Promise<GLTF | null> {
  const existing = rawGltfCache.get(url);
  if (existing) return existing;
  const p = new Promise<GLTF | null>((resolve) => {
    gltfLoader.load(
      url,
      (gltf) => resolve(gltf),
      undefined,
      () => resolve(null)
    );
  });
  rawGltfCache.set(url, p);
  return p;
}

/** Static normalized GLTF prop (Nature MegaKit, Pirate Cove, Medieval Village, Fantasy, Sci-Fi) */
const WorldGltfProp: React.FC<{
  url: string;
  position: [number, number, number];
  rotationY?: number;
  heightFt: number;
  bobAmplitude?: number;
  bobSpeed?: number;
  phase?: number;
}> = ({ url, position, rotationY = 0, heightFt, bobAmplitude = 0, bobSpeed = 1.1, phase = 0 }) => {
  const [obj, setObj] = useState<THREE.Object3D | null>(null);
  const groupRef = useRef<THREE.Group>(null);

  useEffect(() => {
    let active = true;
    loadNormalizedGlb(url, heightFt).then((model) => {
      if (active && model) setObj(model);
    });
    return () => {
      active = false;
    };
  }, [url, heightFt]);

  useFrame(({ clock }) => {
    if (!bobAmplitude || !groupRef.current) return;
    const t = clock.elapsedTime * bobSpeed + phase;
    groupRef.current.position.y = position[1] + Math.sin(t) * bobAmplitude;
    groupRef.current.rotation.z = Math.sin(t * 0.8) * 0.035;
  });

  if (!obj) return null;
  return (
    <group ref={groupRef} position={position} rotation={[0, rotationY, 0]} userData={{ noGlow: true }}>
      <primitive object={obj} />
    </group>
  );
};

/** Static normalized OBJ+MTL prop (Ships, Creek Rowboat, Water Tower, Big Barn, Town Cars) */
const WorldObjProp: React.FC<{
  objUrl: string;
  mtlUrl: string;
  position: [number, number, number];
  rotationY?: number;
  heightFt: number;
  bobAmplitude?: number;
  phase?: number;
}> = ({ objUrl, mtlUrl, position, rotationY = 0, heightFt, bobAmplitude = 0, phase = 0 }) => {
  const [obj, setObj] = useState<THREE.Object3D | null>(null);
  const groupRef = useRef<THREE.Group>(null);

  useEffect(() => {
    let active = true;
    loadNormalizedObjWithMtl(objUrl, mtlUrl, heightFt).then((model) => {
      if (active && model) setObj(model);
    });
    return () => {
      active = false;
    };
  }, [objUrl, mtlUrl, heightFt]);

  useFrame(({ clock }) => {
    if (!bobAmplitude || !groupRef.current) return;
    const t = clock.elapsedTime * 1.1 + phase;
    groupRef.current.position.y = position[1] + Math.sin(t) * bobAmplitude;
    groupRef.current.rotation.z = Math.sin(t * 0.7) * 0.03;
  });

  if (!obj) return null;
  return (
    <group ref={groupRef} position={position} rotation={[0, rotationY, 0]} userData={{ noGlow: true }}>
      <primitive object={obj} />
    </group>
  );
};

/** Rigged, smoothly animated animal or Pirate Cove NPC with optional gentle patrol circle */
const AnimatedBiomeCreature: React.FC<{
  url: string;
  origin: [number, number, number];
  heightFt: number;
  patrolRadius?: number;
  patrolSpeed?: number;
  phase?: number;
  preferredClip?: string;
  rotationY?: number;
}> = ({
  url,
  origin,
  heightFt,
  patrolRadius = 0,
  patrolSpeed = 0.22,
  phase = 0,
  preferredClip,
  rotationY = 0,
}) => {
  const groupRef = useRef<THREE.Group>(null);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const [sceneObj, setSceneObj] = useState<THREE.Object3D | null>(null);

  useEffect(() => {
    let active = true;
    loadCachedGltf(url).then((gltf) => {
      if (!active || !gltf) return;
      const clone = SkeletonUtils.clone(gltf.scene);
      harmonizeObjectMaterials(clone, { warmTint: true });

      const box = new THREE.Box3().setFromObject(clone);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      const scale = heightFt / Math.max(size.y, 0.001);
      const wrapper = new THREE.Group();
      clone.scale.setScalar(scale);
      clone.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
      wrapper.add(clone);

      if (gltf.animations.length > 0) {
        const mixer = new THREE.AnimationMixer(clone);
        const want = preferredClip ?? (patrolRadius > 0 ? 'Walk' : 'Idle');
        const clip =
          gltf.animations.find((c) => c.name.toLowerCase().includes(want.toLowerCase())) ??
          gltf.animations.find((c) => c.name.toLowerCase().includes('idle')) ??
          gltf.animations[0];
        if (clip) mixer.clipAction(clip).reset().play();
        mixerRef.current = mixer;
      }

      setSceneObj(wrapper);
    });
    return () => {
      active = false;
      mixerRef.current?.stopAllAction();
      mixerRef.current = null;
    };
  }, [url, heightFt, patrolRadius, preferredClip]);

  useFrame(({ clock }, delta) => {
    mixerRef.current?.update(Math.min(delta, 0.05));
    if (patrolRadius > 0 && groupRef.current) {
      const a = clock.elapsedTime * patrolSpeed + phase;
      const x = origin[0] + Math.cos(a) * patrolRadius;
      const z = origin[2] + Math.sin(a) * patrolRadius;
      // Clamp the wander target to allowed surfaces (grass, path, sand): if the next step would
      // land on water or road, the animal holds its last valid spot until the patrol comes back.
      if (!isAnimalWalkable(x, z)) return;
      const y = getGroundHeight(x, z);
      groupRef.current.position.set(x, y, z);
      groupRef.current.rotation.y = -a;
    }
  });

  if (!sceneObj) return null;
  return (
    <group ref={groupRef} position={origin} rotation={[0, rotationY, 0]} userData={{ noGlow: true }}>
      <primitive object={sceneObj} />
    </group>
  );
};

/** Swimming creek fish gliding in smooth sine paths just below Maple Creek's surface */
const SwimmingCreekFish: React.FC<{
  species: string;
  center: [number, number, number];
  radiusX: number;
  radiusZ: number;
  speed: number;
  phase: number;
}> = ({ species, center, radiusX, radiusZ, speed, phase }) => {
  const groupRef = useRef<THREE.Group>(null);
  const [obj, setObj] = useState<THREE.Object3D | null>(null);

  useEffect(() => {
    let active = true;
    loadNormalizedObjWithMtl(`/packs/fish/${species}.obj`, `/packs/fish/${species}.mtl`, 0.9).then(
      (model) => {
        if (active && model) setObj(model);
      }
    );
    return () => {
      active = false;
    };
  }, [species]);

  useFrame(({ clock }) => {
    if (!groupRef.current) return;
    const t = clock.elapsedTime * speed + phase;
    const x = center[0] + Math.cos(t) * radiusX;
    const z = center[2] + Math.sin(t) * radiusZ;
    const dx = -Math.sin(t) * radiusX;
    const dz = Math.cos(t) * radiusZ;
    groupRef.current.position.set(x, center[1] + Math.sin(t * 2.4) * 0.08, z);
    groupRef.current.rotation.y = Math.atan2(dx, dz) + Math.sin(t * 6) * 0.12;
  });

  if (!obj) return null;
  return (
    <group ref={groupRef} position={center} userData={{ noGlow: true }}>
      <primitive object={obj} />
    </group>
  );
};

/** Gentle ambient street car cruising smoothly along Main St avenue */
const AmbientStreetCar: React.FC<{
  modelName: 'Taxi' | 'NormalCar1' | 'SportsCar';
  laneZ: number;
  direction: 1 | -1;
  speed: number;
  startOffset: number;
}> = ({ modelName, laneZ, direction, speed, startOffset }) => {
  const groupRef = useRef<THREE.Group>(null);
  const [obj, setObj] = useState<THREE.Object3D | null>(null);

  useEffect(() => {
    let active = true;
    loadNormalizedObjWithMtl(`/packs/cars/${modelName}.obj`, `/packs/cars/${modelName}.mtl`, 4.6).then(
      (model) => {
        if (active && model) setObj(model);
      }
    );
    return () => {
      active = false;
    };
  }, [modelName]);

  useFrame(({ clock }) => {
    if (!groupRef.current) return;
    const span = 210;
    const raw = (clock.elapsedTime * speed + startOffset) % span;
    const x = direction === 1 ? -105 + raw : 105 - raw;
    groupRef.current.position.set(x, -0.45, laneZ);
  });

  if (!obj) return null;
  return (
    <group
      ref={groupRef}
      position={[0, -0.45, laneZ]}
      rotation={[0, direction === 1 ? Math.PI / 2 : -Math.PI / 2, 0]}
      userData={{ noGlow: true }}
    >
      <primitive object={obj} />
    </group>
  );
};

/**
 * Living World Biomes & Atmospheric Expansion:
 * - Animated Yard Pets (Shiba Inu, Husky) & Forest/Creek Wildlife (Deer, Stag, Fox)
 * - Living Farmstead Meadow (Animated Cow, Horse, White Horse, Alpaca + Water Tower & Big Barn)
 * - Swimming Maple Creek Fish & Creekside Rowboat/Dock
 * - Pirate Cove Harbor Biome (Ships, Docks, Palms, Treasure, Animated Pirate NPCs)
 * - Rustic Medieval & Storybook Woodland Nook + Stylized Nature MegaKit trees/ferns/flowers
 * - Hilltop Observatory (Satellite Dish + Hovering Weather Survey Drone)
 * - Ambient Main St Town Traffic (Taxi, Sedan, Sports Car)
 */
export const LivingWorldBiomes: React.FC = () => {
  const unlockedStreets = useGameStore((s) => s.unlockedStreets);

  return (
    <group name="living-world-biomes" userData={{ noGlow: true }}>
      {/* === 1. VALIDATED LANDMARKS, SHIPS, DOCKS & PROPS (100% synced with worldPlacement.test.ts) === */}
      {WORLD_LANDMARKS.map((lm) => {
        const pos: [number, number, number] = [lm.x, resolveLandmarkY(lm), lm.z];
        return lm.format === 'gltf' ? (
          <WorldGltfProp
            key={lm.id}
            url={lm.url}
            position={pos}
            rotationY={lm.rotationY}
            heightFt={lm.heightFt}
            bobAmplitude={lm.bobAmplitude}
            bobSpeed={lm.bobSpeed}
            phase={lm.phase}
          />
        ) : (
          <WorldObjProp
            key={lm.id}
            objUrl={lm.url}
            mtlUrl={lm.mtlUrl ?? lm.url.replace(/\.obj$/i, '.mtl')}
            position={pos}
            rotationY={lm.rotationY}
            heightFt={lm.heightFt}
            bobAmplitude={lm.bobAmplitude}
            phase={lm.phase}
          />
        );
      })}

      {/* === 2. VALIDATED ANIMATED ANIMALS & PIRATE COVE NPCS (terrain-grounded every frame) === */}
      {WORLD_ANIMALS.filter((a) => !a.requiresFarmStreet || unlockedStreets.farm).map((a) => (
        <AnimatedBiomeCreature
          key={a.id}
          url={a.url}
          origin={[a.x, getGroundHeight(a.x, a.z), a.z]}
          heightFt={a.heightFt}
          patrolRadius={a.patrolRadius}
          patrolSpeed={a.patrolSpeed}
          phase={a.phase}
          preferredClip={a.preferredClip}
          rotationY={a.rotationY}
        />
      ))}

      {/* === 3. MAPLE CREEK SWIMMING FISH === */}
      <SwimmingCreekFish species="Clownfish" center={[-12, CREEK_WATER_Y - 0.12, getCreekCenterZ(-12)]} radiusX={4.5} radiusZ={2.2} speed={0.55} phase={0} />
      <SwimmingCreekFish species="BlueTang" center={[-6, CREEK_WATER_Y - 0.12, getCreekCenterZ(-6)]} radiusX={5.2} radiusZ={2.4} speed={0.48} phase={1.7} />
      <SwimmingCreekFish species="BlueGoldfish" center={[8, CREEK_WATER_Y - 0.12, getCreekCenterZ(8)]} radiusX={4.8} radiusZ={2.0} speed={0.52} phase={3.1} />
      <SwimmingCreekFish species="ButterflyFish" center={[18, CREEK_WATER_Y - 0.12, getCreekCenterZ(18)]} radiusX={4.2} radiusZ={2.1} speed={0.6} phase={4.4} />
      <SwimmingCreekFish species="Betta" center={[-24, CREEK_WATER_Y - 0.12, getCreekCenterZ(-24)]} radiusX={3.8} radiusZ={1.8} speed={0.5} phase={2.2} />

      {/* === 4. YARD FLOWERS, FERN & HOVERING WEATHER DRONE === */}
      <WorldGltfProp url="/packs/nature-megakit/Bush_Common_Flowers.gltf" position={[-13, getGroundHeight(-13, 10), 10]} heightFt={2.6} />
      <WorldGltfProp url="/packs/nature-megakit/Bush_Common_Flowers.gltf" position={[13.5, getGroundHeight(13.5, 10.5), 10.5]} heightFt={2.4} rotationY={1.3} />
      <WorldGltfProp url="/packs/nature-megakit/Flower_3_Group.gltf" position={[-11.5, getGroundHeight(-11.5, 13.5), 13.5]} heightFt={1.4} />
      <WorldGltfProp url="/packs/nature-megakit/Flower_4_Group.gltf" position={[11.8, getGroundHeight(11.8, 13.2), 13.2]} heightFt={1.4} rotationY={0.8} />
      <WorldGltfProp
        url="/packs/scifi-kit/Enemy_EyeDrone.gltf"
        position={[34, getGroundHeight(34, -86) + 12.5, -84]}
        heightFt={2.6}
        bobAmplitude={0.65}
        bobSpeed={1.6}
        phase={0.7}
      />

      {/* === 5. AMBIENT MAIN ST TOWN TRAFFIC (centered on Maple Street z=46 lanes: z=42 & z=50) === */}
      <AmbientStreetCar modelName="Taxi" laneZ={42} direction={1} speed={14} startOffset={15} />
      <AmbientStreetCar modelName="NormalCar1" laneZ={50} direction={-1} speed={12} startOffset={95} />
      <AmbientStreetCar modelName="SportsCar" laneZ={42} direction={1} speed={18} startOffset={130} />

      {/* === 6. HUMAN & ANTHROPOMORPHIC ANIMAL-FOLK BIOME RESIDENTS === */}
      <BiomeResidents3D />
    </group>
  );
};
