import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { BIOME_RESIDENTS, type AnimalFolkSpecies, type BiomeResidentDef } from '../../data/biomeResidents';
import { BIOME_RESOURCES } from '../../data/biomeRulesets';
import { applyAppearanceToGltfScene, findSkeletonBones } from '../../engine/characterPackCustomizer';
import { harmonizeObjectMaterials } from '../../engine/materialHarmonizer';
import { getGroundHeight } from '../../world/terrain';
import { useBiomeProgressionStore } from '../../store/useBiomeProgressionStore';
import { useGameStore } from '../../store/useGameStore';

const gltfLoader = new GLTFLoader();
const residentGltfCache = new Map<string, Promise<GLTF | null>>();

function loadResidentGltf(url: string): Promise<GLTF | null> {
  const cached = residentGltfCache.get(url);
  if (cached) return cached;
  const p = new Promise<GLTF | null>((resolve) => {
    gltfLoader.load(
      url,
      (gltf) => resolve(gltf),
      undefined,
      () => resolve(null)
    );
  });
  residentGltfCache.set(url, p);
  return p;
}

/**
 * Builds sculpted anthropomorphic animal head features (ears, snout/beak, antlers)
 * and tail attached to the humanoid skeleton's Head & Torso bones so animal-folk
 * share the exact same humanoid body, clothing, and animations as human residents.
 */
function attachAnimalFolkFeatures(
  root: THREE.Object3D,
  species: AnimalFolkSpecies,
  furColor: string,
  muzzleColor: string
) {
  const { headBone, torsoBone } = findSkeletonBones(root);
  const furMat = new THREE.MeshStandardMaterial({ color: furColor, roughness: 0.78 });
  const muzzleMat = new THREE.MeshStandardMaterial({ color: muzzleColor, roughness: 0.75 });
  const darkMat = new THREE.MeshStandardMaterial({ color: '#1f1a18', roughness: 0.6 });
  const pinkMat = new THREE.MeshStandardMaterial({ color: '#f4a7b9', roughness: 0.75 });
  const antlerMat = new THREE.MeshStandardMaterial({ color: '#c4a484', roughness: 0.72 });

  if (headBone) {
    const headGroup = new THREE.Group();
    headGroup.name = `animal_folk_head_${species}`;

    if (species === 'bear' || species === 'otter') {
      const earR = species === 'bear' ? 0.13 : 0.085;
      for (const sx of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.SphereGeometry(earR, 10, 10), furMat);
        ear.position.set(sx * 0.24, 0.36, 0.0);
        headGroup.add(ear);
      }
      const snout = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), muzzleMat);
      snout.scale.set(1.1, 0.78, 1.0);
      snout.position.set(0, 0.13, 0.24);
      headGroup.add(snout);
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), darkMat);
      nose.position.set(0, 0.17, 0.36);
      headGroup.add(nose);
    } else if (species === 'rabbit') {
      for (const sx of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.34, 6, 8), furMat);
        ear.position.set(sx * 0.13, 0.54, -0.02);
        ear.rotation.z = -sx * 0.12;
        headGroup.add(ear);
        const inner = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.24, 4, 6), pinkMat);
        inner.position.set(sx * 0.13, 0.54, 0.025);
        inner.rotation.z = -sx * 0.12;
        headGroup.add(inner);
      }
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), pinkMat);
      nose.position.set(0, 0.15, 0.28);
      headGroup.add(nose);
    } else if (species === 'wolf' || species === 'fox') {
      for (const sx of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.28, 6), furMat);
        ear.position.set(sx * 0.19, 0.42, 0.0);
        ear.rotation.z = -sx * 0.22;
        headGroup.add(ear);
      }
      const snout = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.28, 8), muzzleMat);
      snout.rotation.x = Math.PI / 2;
      snout.position.set(0, 0.13, 0.32);
      headGroup.add(snout);
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 8), darkMat);
      nose.position.set(0, 0.14, 0.45);
      headGroup.add(nose);
    } else if (species === 'owl') {
      for (const sx of [-1, 1]) {
        const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.2, 5), furMat);
        tuft.position.set(sx * 0.22, 0.39, 0.02);
        tuft.rotation.z = -sx * 0.35;
        headGroup.add(tuft);
      }
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.16, 6), muzzleMat);
      beak.rotation.x = Math.PI / 2 + 0.25;
      beak.position.set(0, 0.15, 0.28);
      headGroup.add(beak);
    } else if (species === 'deer') {
      for (const sx of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), furMat);
        ear.scale.set(1.4, 0.7, 0.6);
        ear.position.set(sx * 0.26, 0.32, 0.0);
        headGroup.add(ear);
        const mainAntler = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.38, 6), antlerMat);
        mainAntler.position.set(sx * 0.14, 0.52, 0.0);
        mainAntler.rotation.z = -sx * 0.3;
        headGroup.add(mainAntler);
        const tine = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.18, 6), antlerMat);
        tine.position.set(sx * 0.21, 0.56, 0.05);
        tine.rotation.z = -sx * 0.7;
        headGroup.add(tine);
      }
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), darkMat);
      nose.position.set(0, 0.14, 0.28);
      headGroup.add(nose);
    }

    headBone.add(headGroup);
  }

  if (torsoBone) {
    const tailGroup = new THREE.Group();
    tailGroup.name = `animal_folk_tail_${species}`;
    if (species === 'fox' || species === 'wolf' || species === 'otter') {
      const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.42, 6, 8), furMat);
      tail.position.set(0, -0.05, -0.28);
      tail.rotation.x = -0.75;
      tailGroup.add(tail);
      if (species === 'fox') {
        const tip = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), muzzleMat);
        tip.position.set(0, -0.2, -0.44);
        tailGroup.add(tip);
      }
    } else if (species === 'rabbit' || species === 'bear' || species === 'deer') {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), species === 'rabbit' ? muzzleMat : furMat);
      puff.position.set(0, -0.05, -0.22);
      tailGroup.add(puff);
    }
    torsoBone.add(tailGroup);
  }
}

const BiomeResidentActor: React.FC<{ resident: BiomeResidentDef }> = ({ resident }) => {
  const { camera } = useThree();
  const groupRef = useRef<THREE.Group>(null);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const [model, setModel] = useState<THREE.Object3D | null>(null);
  const [hovered, setHovered] = useState(false);
  const [inRange, setInRange] = useState(false);
  const lastCheckRef = useRef(0);

  const baseY = useMemo(
    () => getGroundHeight(resident.homePos[0], resident.homePos[1]),
    [resident.homePos]
  );

  // Proximity-gate model loading so distant biomes cost 0 draw calls until approached
  useFrame(({ clock }, delta) => {
    const now = clock.elapsedTime;
    if (now - lastCheckRef.current > 0.6) {
      lastCheckRef.current = now;
      const dist = Math.hypot(
        camera.position.x - resident.homePos[0],
        camera.position.z - resident.homePos[1]
      );
      const shouldRender = dist < 340;
      if (shouldRender !== inRange) setInRange(shouldRender);
    }

    if (mixerRef.current) {
      mixerRef.current.update(Math.min(delta, 0.05));
    }

    // Gentle idle patrol loop around homePos
    if (groupRef.current && inRange && resident.patrolRadiusFt > 0) {
      const t = now * 0.28 + resident.rotationY * 3;
      const x = resident.homePos[0] + Math.cos(t) * resident.patrolRadiusFt;
      const z = resident.homePos[1] + Math.sin(t) * resident.patrolRadiusFt;
      const y = getGroundHeight(x, z);
      groupRef.current.position.set(x, y, z);
      groupRef.current.rotation.y = Math.atan2(-Math.sin(t), Math.cos(t));
    }
  });

  useEffect(() => {
    if (!inRange) return;
    let active = true;
    const url = `/packs/characters/${resident.modelId}.gltf`;
    loadResidentGltf(url).then((gltf) => {
      if (!active || !gltf) return;
      const clone = SkeletonUtils.clone(gltf.scene);
      harmonizeObjectMaterials(clone);
      applyAppearanceToGltfScene(clone, resident.palette, resident.modelId);

      // Attach sculpted animal-folk head/ears/tail onto the shared humanoid skeleton
      if (resident.speciesType === 'animal_folk' && resident.animalSpecies) {
        attachAnimalFolkFeatures(
          clone,
          resident.animalSpecies,
          resident.palette.skinTone,
          resident.muzzleColor ?? '#f5e6d3'
        );
      }

      // Normalize to 5.4 ft humanoid height
      const box = new THREE.Box3().setFromObject(clone);
      const size = box.getSize(new THREE.Vector3());
      const scale = size.y > 0.01 ? 5.4 / size.y : 1;
      clone.scale.setScalar(scale);
      const box2 = new THREE.Box3().setFromObject(clone);
      clone.position.y -= box2.min.y;

      const mixer = new THREE.AnimationMixer(clone);
      const walkClip =
        gltf.animations.find((a) => /walk/i.test(a.name)) ||
        gltf.animations.find((a) => /idle/i.test(a.name)) ||
        gltf.animations[0];
      if (walkClip) {
        const action = mixer.clipAction(walkClip);
        action.timeScale = 0.78;
        action.play();
      }
      mixerRef.current = mixer;
      setModel(clone);
    });
    return () => {
      active = false;
      mixerRef.current?.stopAllAction();
      mixerRef.current = null;
    };
  }, [inRange, resident]);

  const handleInteract = (e: { stopPropagation?: () => void }) => {
    e.stopPropagation?.();
    const prog = useBiomeProgressionStore.getState();
    prog.discoverBiome(resident.biomeId);
    const resDef = BIOME_RESOURCES[resident.favoriteResource];
    prog.gatherResource(resident.favoriteResource, 1);
    useGameStore.getState().showToast(
      `${resident.speciesBadge} ${resident.name}: "${resident.greeting}" (+1 ${resDef.icon} ${resDef.name})`
    );
  };

  if (!inRange || !model) return null;

  return (
    <group
      ref={groupRef}
      position={[resident.homePos[0], baseY, resident.homePos[1]]}
      rotation={[0, resident.rotationY, 0]}
      userData={{ noGlow: true, biomeResidentId: resident.id }}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHovered(true);
      }}
      onPointerOut={() => setHovered(false)}
      onClick={handleInteract}
    >
      <primitive object={model} />
      {hovered && (
        <Html position={[0, 6.4, 0]} center distanceFactor={28} style={{ pointerEvents: 'none' }}>
          <div className="px-2.5 py-1.5 rounded-xl bg-[#fffaf2]/95 border border-[#d8c4aa] shadow-lg text-center whitespace-nowrap">
            <div className="text-[11px] font-bold text-[#3c2f2f]">
              {resident.speciesBadge} · {resident.name}
            </div>
            <div className="text-[10px] font-semibold text-[#7a6352]">{resident.title}</div>
            <div className="text-[9px] font-bold text-[#5c7c66] mt-0.5">
              Click to Talk & Gather {BIOME_RESOURCES[resident.favoriteResource].icon}
            </div>
          </div>
        </Html>
      )}
    </group>
  );
};

export const BiomeResidents3D: React.FC = () => {
  return (
    <group name="biome_residents_3d">
      {BIOME_RESIDENTS.map((resident) => (
        <BiomeResidentActor key={resident.id} resident={resident} />
      ))}
    </group>
  );
};
