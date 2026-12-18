import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { useGameStore } from '../../store/useGameStore';

interface SavedMatState {
  mat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;
  emissiveHex: number;
  emissiveIntensity: number;
}

const GLOW_COLOR = new THREE.Color('#ffd080');
const GLOW_INTENSITY = 0.26;

function findGlowRoot(obj: THREE.Object3D): THREE.Object3D | null {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur.userData?.noGlow) return null;
    if (cur.userData?.glowGroup) return cur;
    cur = cur.parent;
  }
  return obj;
}

function collectGlowableMaterials(root: THREE.Object3D): SavedMatState[] {
  const saved: SavedMatState[] = [];
  const seen = new Set<THREE.Material>();

  root.traverse((node) => {
    if (!(node as THREE.Mesh).isMesh) return;
    const mesh = node as THREE.Mesh;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (!m || seen.has(m)) continue;
      if (
        (m instanceof THREE.MeshStandardMaterial || m instanceof THREE.MeshPhysicalMaterial) &&
        !(m.transparent && m.opacity < 0.05)
      ) {
        seen.add(m);
        saved.push({
          mat: m,
          emissiveHex: m.emissive.getHex(),
          emissiveIntensity: m.emissiveIntensity,
        });
      }
    }
  });

  return saved;
}

/**
 * Adds a smooth, subtle warm glow to whichever architectural part or decor piece
 * is currently hovered by the mouse (Architect Mode) or center crosshair (Builder Mode).
 */
export const HoverGlowController: React.FC = () => {
  const { camera, scene, gl } = useThree();
  const raycasterRef = useRef(new THREE.Raycaster());
  const centerNDC = useRef(new THREE.Vector2(0, 0));
  const currentTargetRef = useRef<THREE.Object3D | null>(null);
  const savedMatsRef = useRef<SavedMatState[]>([]);
  const lastCheckRef = useRef(0);

  const clearGlow = () => {
    for (const s of savedMatsRef.current) {
      s.mat.emissive.setHex(s.emissiveHex);
      s.mat.emissiveIntensity = s.emissiveIntensity;
    }
    savedMatsRef.current = [];
    currentTargetRef.current = null;
  };

  useEffect(() => {
    return () => clearGlow();
  }, []);

  useFrame((state) => {
    const now = performance.now();
    if (now - lastCheckRef.current < 32) return; // ~30Hz hover raycast for silky 60fps
    lastCheckRef.current = now;

    const { mode, activeTool } = useGameStore.getState();

    // Don't glow background objects while drawing walls or placing ghost furniture
    if (activeTool === 'drawwall' || activeTool === 'furnish') {
      if (currentTargetRef.current) clearGlow();
      return;
    }

    const locked = mode === 'builder' && document.pointerLockElement === gl.domElement;
    const raycaster = raycasterRef.current;
    raycaster.setFromCamera(locked ? centerNDC.current : state.pointer, camera);
    raycaster.far = mode === 'builder' ? 14 : 120;

    const hits = raycaster.intersectObjects(scene.children, true);

    let nextTarget: THREE.Object3D | null = null;
    for (const hit of hits) {
      const obj = hit.object;
      if (!(obj as THREE.Mesh).isMesh) continue;
      const mesh = obj as THREE.Mesh;
      // Skip invisible raycast planes, sky domes, and tagged noGlow objects
      const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      if (!mat) continue;
      if (mat.transparent && mat.opacity < 0.05) continue;
      if (!(mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshPhysicalMaterial)) {
        continue;
      }

      const root = findGlowRoot(mesh);
      if (root) {
        nextTarget = root;
        break;
      }
    }

    if (nextTarget === currentTargetRef.current) return;

    clearGlow();

    if (nextTarget) {
      const mats = collectGlowableMaterials(nextTarget);
      for (const s of mats) {
        // Blend softly so already-glowing lamps/fireplaces don't wash out
        if (s.emissiveIntensity > 0.4) {
          s.mat.emissiveIntensity = s.emissiveIntensity + 0.25;
        } else {
          s.mat.emissive.copy(GLOW_COLOR);
          s.mat.emissiveIntensity = GLOW_INTENSITY;
        }
      }
      savedMatsRef.current = mats;
      currentTargetRef.current = nextTarget;
    }
  });

  return null;
};
