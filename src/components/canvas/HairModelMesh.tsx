import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  HAIR_MODELS,
  applyHairMaterial,
  createHairModelCache,
  hairModelTransform,
  resolveHairFit,
  type LoadedHairModelId,
} from '../../engine/hairModels';
import { createStylizedHairMaterial, smoothHairGeometryNormals } from '../../engine/hairMaterial';
import {
  buildAvatarHairColliders,
  buildHairMeshSkin,
  deformHairGeometry,
  type HairColliderSet,
  type HairMeshSkinData,
  type HairSpringOutput,
} from '../../engine/hairPhysics';
import { useHairTuneStore } from '../../store/useHairTuneStore';

const loader = new GLTFLoader();

/** Shared by every avatar: one fetch per hairstyle. Exported materials are dropped (the avatar paints its own). */
export const hairModelCache = createHairModelCache(async (url) => {
  const scene = (await loader.loadAsync(url)).scene;
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => x.dispose());
      if (m.geometry) smoothHairGeometryNormals(m.geometry, 2);
    }
  });
  return scene;
});

/** Live frame state passed from CozyAvatar so 3D hair, accessories, and dynamic limbs stay in sync. */
export interface HairLivePhysicsBridge {
  spring: HairSpringOutput;
  colliders: HairColliderSet;
  frozen: boolean;
  /** Incremented whenever colliders or motion state change in frozen/studio mode. */
  poseSignature: string;
}

const ZERO_SPRING: HairSpringOutput = {
  backPitch: 0, backRoll: 0, backLift: 0,
  leftPitch: 0, leftRoll: 0, leftLift: 0,
  rightPitch: 0, rightRoll: 0, rightLift: 0,
  frontPitch: 0, frontRoll: 0, frontLift: 0,
  bowPitch: 0, bowRoll: 0, fluff: 0,
};

const DEFAULT_COLLIDERS = buildAvatarHairColliders({ lArmX: 0, lArmZ: 0, rArmX: -0.35, rArmZ: 0 });

interface DeformableMeshEntry {
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  baseGeometry: THREE.BufferGeometry;
  skin: HairMeshSkinData | null;
}

/**
 * A 3D hairstyle on the head group, painted with the avatar's stylized Nintendo hair material,
 * smoothly draped over body/outfit/world colliders, and animated by Nintendo spring physics.
 * Renders nothing while loading or if the GLB failed (the caller keeps the procedural hair);
 * calls `onReady(true)` once it is on screen.
 */
export function HairModelMesh({
  id,
  color,
  onReady,
  physicsRef,
}: {
  id: LoadedHairModelId;
  color: string;
  onReady?: (shown: boolean) => void;
  physicsRef?: React.MutableRefObject<HairLivePhysicsBridge>;
}) {
  const def = HAIR_MODELS[id];
  const [template, setTemplate] = useState<THREE.Object3D | null | undefined>(() => hairModelCache.peek(def.url));
  useEffect(() => {
    let live = true;
    setTemplate(hairModelCache.peek(def.url));
    hairModelCache.get(def.url).then((t) => { if (live) setTemplate(t); });
    return () => { live = false; };
  }, [def.url]);

  const material = useMemo(() => createStylizedHairMaterial({ color, doubleSide: true }), []);
  useEffect(() => () => material.dispose(), [material]);
  useLayoutEffect(() => { material.color.set(color); }, [material, color]);

  // Clone template with per-instance mutable BufferGeometries so each avatar deforms independently.
  const bundle = useMemo(() => {
    if (!template) return null;
    const root = template.clone(true);
    const entries: DeformableMeshEntry[] = [];
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.geometry) return;
      const baseGeometry = m.geometry;
      const cloned = baseGeometry.clone();
      m.geometry = cloned;
      entries.push({ mesh: m, geometry: cloned, baseGeometry, skin: null });
    });
    applyHairMaterial(root, material);
    return { root, entries };
  }, [template, material]);

  useEffect(() => {
    if (!bundle) return;
    return () => {
      for (const e of bundle.entries) e.geometry.dispose();
    };
  }, [bundle]);

  useEffect(() => { onReady?.(!!bundle); }, [bundle, onReady]);

  const tune = useHairTuneStore((s) => s.overrides[id]);
  const fit = useMemo(() => resolveHairFit(def, tune), [def, tune]);
  const lastFrozenSigRef = useRef('');

  // Bake rest-pose draping & skinning whenever the instance or fit changes, and immediately apply pose.
  useLayoutEffect(() => {
    if (!bundle) return;
    const bridge = physicsRef?.current;
    const colliders = bridge?.colliders ?? DEFAULT_COLLIDERS;
    const spring = bridge?.spring ?? ZERO_SPRING;
    for (const e of bundle.entries) {
      e.skin = buildHairMeshSkin(e.baseGeometry, id, fit);
      deformHairGeometry(e.geometry, e.skin, fit, spring, colliders);
      smoothHairGeometryNormals(e.geometry, 1);
    }
    lastFrozenSigRef.current = '';
  }, [bundle, id, fit, physicsRef]);

  // Per-frame Nintendo spring deformation + live body/arm/world anti-clipping.
  useFrame(() => {
    if (!bundle) return;
    const bridge = physicsRef?.current;
    if (!bridge) return;

    if (bridge.frozen) {
      if (lastFrozenSigRef.current === bridge.poseSignature) return;
      lastFrozenSigRef.current = bridge.poseSignature;
      for (const e of bundle.entries) {
        if (!e.skin) continue;
        deformHairGeometry(e.geometry, e.skin, fit, ZERO_SPRING, bridge.colliders);
        smoothHairGeometryNormals(e.geometry, 1);
      }
      return;
    }

    lastFrozenSigRef.current = '';
    for (const e of bundle.entries) {
      if (!e.skin) continue;
      deformHairGeometry(e.geometry, e.skin, fit, bridge.spring, bridge.colliders);
      e.geometry.computeVertexNormals();
    }
  });

  if (!bundle) return null;
  const t = hairModelTransform(fit);
  return (
    <group position={t.position} rotation={t.rotation} scale={t.scale}>
      <primitive object={bundle.root} />
    </group>
  );
}
