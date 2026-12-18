import React, { useEffect, useState } from 'react';
import * as THREE from 'three';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import { loadNormalizedObj } from '../../engine/assetLoader';

interface PackModelProps {
  objUrl: string;
  textureUrl: string;
  targetHeightFt?: number;
  position?: [number, number, number];
  rotationY?: number;
  /** Automatically wraps the building in an exact Box3-fitted Rapier3D fixed collider */
  withCollider?: boolean;
}

/**
 * Renders any isolated-pack .obj + palette texture model harmonized to our cozy art direction,
 * with an auto-fitted Box3 Rapier3D collider so hitboxes match the visible building to the inch!
 */
export const PackModel: React.FC<PackModelProps> = ({
  objUrl,
  textureUrl,
  targetHeightFt = 14,
  position = [0, 0, 0],
  rotationY = 0,
  withCollider = true,
}) => {
  const [loadedData, setLoadedData] = useState<{
    group: THREE.Group;
    halfExtents: [number, number, number];
  } | null>(null);

  useEffect(() => {
    let active = true;
    loadNormalizedObj(objUrl, textureUrl, targetHeightFt).then((loaded) => {
      if (!active || !loaded) return;
      const clone = loaded.clone(true);
      const box = new THREE.Box3().setFromObject(clone);
      const size = new THREE.Vector3();
      box.getSize(size);
      // Slight 0.94 inset on X/Z so roof eaves don't create invisible ground walls
      const hx = Math.max(1, (size.x / 2) * 0.94);
      const hy = Math.max(1, size.y / 2);
      const hz = Math.max(1, (size.z / 2) * 0.94);
      setLoadedData({ group: clone, halfExtents: [hx, hy, hz] });
    });
    return () => {
      active = false;
    };
  }, [objUrl, textureUrl, targetHeightFt]);

  if (!loadedData) return null;

  if (!withCollider) {
    return (
      <group position={position} rotation={[0, rotationY, 0]} userData={{ noGlow: true }}>
        <primitive object={loadedData.group} />
      </group>
    );
  }

  const [hx, hy, hz] = loadedData.halfExtents;

  return (
    <RigidBody type="fixed" colliders={false} position={position} rotation={[0, rotationY, 0]}>
      <CuboidCollider args={[hx, hy, hz]} position={[0, hy, 0]} />
      <group userData={{ noGlow: true }}>
        <primitive object={loadedData.group} />
      </group>
    </RigidBody>
  );
};
