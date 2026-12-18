import { useEffect, useState } from 'react';
import * as THREE from 'three';

export interface AvatarTextureSet {
  fabricMap: THREE.Texture | null;
  fabricNormal: THREE.Texture | null;
  skinMap: THREE.Texture | null;
  eyeMap: THREE.Texture | null;
}

let cachedSet: AvatarTextureSet | null = null;
let loadingStarted = false;
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((fn) => fn());
}

function ensureLoaded() {
  if (loadingStarted || typeof window === 'undefined') return;
  loadingStarted = true;
  cachedSet = { fabricMap: null, fabricNormal: null, skinMap: null, eyeMap: null };

  const loader = new THREE.TextureLoader();

  const loadTile = (
    url: string,
    repeat: [number, number],
    isColor: boolean,
    key: keyof AvatarTextureSet
  ) => {
    loader.load(
      url,
      (tex) => {
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(repeat[0], repeat[1]);
        if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
        tex.needsUpdate = true;
        if (cachedSet) {
          cachedSet[key] = tex;
          notify();
        }
      },
      undefined,
      () => {
        // Silent fallback to untextured code-built materials
      }
    );
  };

  loadTile('/textures/avatar/fabric_weave.png', [3, 3], true, 'fabricMap');
  loadTile('/textures/avatar/fabric_normal.png', [3, 3], false, 'fabricNormal');
  loadTile('/textures/avatar/skin_soft.png', [2, 2], true, 'skinMap');
  loadTile('/textures/avatar/eye_iris.png', [1, 1], true, 'eyeMap');
}

const EMPTY_SET: AvatarTextureSet = {
  fabricMap: null,
  fabricNormal: null,
  skinMap: null,
  eyeMap: null,
};

/**
 * Shared cached loader for CozyAvatar & AvatarAccessories PBR/albedo textures (Phase 6 Option A).
 * Returns null textures gracefully until loaded so avatars never flicker or break if a file is absent.
 */
export function useAvatarTextures(): AvatarTextureSet {
  const [, setRev] = useState(0);

  useEffect(() => {
    ensureLoaded();
    const onChange = () => setRev((r) => r + 1);
    listeners.add(onChange);
    return () => {
      listeners.delete(onChange);
    };
  }, []);

  return cachedSet ?? EMPTY_SET;
}
