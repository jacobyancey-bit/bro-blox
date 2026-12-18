import React, { useEffect, useState } from 'react';
import * as THREE from 'three';
import { loadNormalizedGlb } from '../../engine/assetLoader';

interface GlbModelProps {
  url: string;
  targetHeightFt?: number;
  rotationY?: number;
  ghost?: boolean;
  fallback?: React.ReactNode;
}

/**
 * Renders any auto-normalized .glb 3D model (base at y=0, scaled to real-world feet).
 * Falls back seamlessly to procedural geometry while loading or if missing.
 */
export const GlbModel: React.FC<GlbModelProps> = ({
  url,
  targetHeightFt = 3.5,
  rotationY = 0,
  ghost = false,
  fallback = null,
}) => {
  const [sceneClone, setSceneClone] = useState<THREE.Group | null>(null);

  useEffect(() => {
    let active = true;
    loadNormalizedGlb(url, targetHeightFt).then((loaded) => {
      if (!active || !loaded) return;
      const clone = loaded.clone(true);
      if (ghost) {
        clone.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            mesh.material = new THREE.MeshStandardMaterial({
              color: '#34d399',
              emissive: '#10b981',
              emissiveIntensity: 0.35,
              transparent: true,
              opacity: 0.52,
            });
          }
        });
      }
      setSceneClone(clone);
    });
    return () => {
      active = false;
    };
  }, [url, targetHeightFt, ghost]);

  if (!sceneClone) return <>{fallback}</>;

  return <primitive object={sceneClone} rotation={[0, rotationY, 0]} />;
};
