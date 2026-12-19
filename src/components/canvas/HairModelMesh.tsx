import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  HAIR_MODELS,
  applyHairMaterial,
  createHairModelCache,
  hairModelTransform,
  resolveHairFit,
  type LoadedHairModelId,
} from '../../engine/hairModels';
import { useHairTuneStore } from '../../store/useHairTuneStore';

const loader = new GLTFLoader();

/** Shared by every avatar: one fetch per hairstyle. Exported materials are dropped (the avatar paints its own). */
export const hairModelCache = createHairModelCache(async (url) => {
  const scene = (await loader.loadAsync(url)).scene;
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => x.dispose());
  });
  return scene;
});

/**
 * A 3D hairstyle on the head group, painted with the avatar's hair colour. Renders nothing while loading or
 * if the GLB failed (the caller keeps the procedural hair); `onReady(true)` once it is on screen.
 */
export function HairModelMesh({
  id,
  color,
  onReady,
}: {
  id: LoadedHairModelId;
  color: string;
  onReady?: (shown: boolean) => void;
}) {
  const def = HAIR_MODELS[id];
  const [template, setTemplate] = useState<THREE.Object3D | null | undefined>(() => hairModelCache.peek(def.url));
  useEffect(() => {
    let live = true;
    setTemplate(hairModelCache.peek(def.url));
    hairModelCache.get(def.url).then((t) => { if (live) setTemplate(t); });
    return () => { live = false; };
  }, [def.url]);

  const material = useMemo(() => new THREE.MeshStandardMaterial({ roughness: 0.86, side: THREE.DoubleSide }), []);
  useEffect(() => () => material.dispose(), [material]);
  useLayoutEffect(() => { material.color.set(color); }, [material, color]);

  const instance = useMemo(() => {
    if (!template) return null;
    const c = template.clone(true);
    applyHairMaterial(c, material);
    return c;
  }, [template, material]);
  useEffect(() => { onReady?.(!!instance); }, [instance, onReady]);

  const tune = useHairTuneStore((s) => s.overrides[id]);
  if (!instance) return null;
  const t = hairModelTransform(resolveHairFit(def, tune));
  return (
    <group position={t.position} rotation={t.rotation} scale={t.scale}>
      <primitive object={instance} />
    </group>
  );
}
