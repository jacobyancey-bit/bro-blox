import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';

/**
 * Harmonized Hearth & Beam Cozy Architectural Design Palette.
 * Re-use these constants across any new house trim, street props, or plaza builds
 * so every asset feels cohesive and never clashes visually.
 */
export const COZY_PALETTE = {
  cedarWood: '#b08968',
  cedarDark: '#8f6747',
  limestone: '#dfd8cc',
  limestoneTrim: '#c9bfb0',
  terracotta: '#c8714e',
  sageGreen: '#5c7c66',
  ironDark: '#3b4252',
  warmBrass: '#d4a037',
  lanternGlow: '#ffd166',
  foliageGreen: '#639360',
  bloomCoral: '#e07a6b',
  bloomLavender: '#c29ad6',
  bloomSun: '#f4c95d',
} as const;

/**
 * Reusable Architectural Stone Planter with blooming stylized flowers.
 * Drop beside front walkways, porch steps, shops, or town plazas!
 */
export const CozyStonePlanter: React.FC<{
  position: [number, number, number];
  bloomColor?: string;
}> = ({ position, bloomColor = COZY_PALETTE.bloomCoral }) => (
  <group position={position} userData={{ noGlow: true }}>
    {/* Limestone base plinth */}
    <mesh position={[0, 0.25, 0]} castShadow receiveShadow>
      <boxGeometry args={[2.1, 0.5, 2.1]} />
      <meshStandardMaterial color={COZY_PALETTE.limestoneTrim} roughness={0.88} />
    </mesh>
    {/* Planter box */}
    <mesh position={[0, 0.95, 0]} castShadow receiveShadow>
      <boxGeometry args={[1.8, 1.0, 1.8]} />
      <meshStandardMaterial color={COZY_PALETTE.limestone} roughness={0.85} />
    </mesh>
    {/* Lush foliage bush */}
    <mesh position={[0, 1.75, 0]} castShadow>
      <dodecahedronGeometry args={[0.92, 1]} />
      <meshStandardMaterial color={COZY_PALETTE.foliageGreen} roughness={0.82} />
    </mesh>
    {/* 3 Stylized flower clusters */}
    {[
      [-0.45, 2.25, 0.3],
      [0.42, 2.35, -0.25],
      [0.05, 2.48, 0.35],
    ].map(([fx, fy, fz], i) => (
      <mesh key={i} position={[fx, fy, fz]}>
        <sphereGeometry args={[0.24, 8, 8]} />
        <meshStandardMaterial color={bloomColor} roughness={0.65} />
      </mesh>
    ))}
  </group>
);

/**
 * Reusable Warm Brass & Iron Walkway Bollard Lantern (auto-glows at Sunset & Night!).
 */
export const CozyWalkwayBollard: React.FC<{
  position: [number, number, number];
  isNight: boolean;
}> = ({ position, isNight }) => (
  <group position={position} userData={{ noGlow: true }}>
    <mesh position={[0, 0.9, 0]} castShadow>
      <cylinderGeometry args={[0.14, 0.18, 1.8, 8]} />
      <meshStandardMaterial color={COZY_PALETTE.ironDark} roughness={0.55} />
    </mesh>
    <mesh position={[0, 1.95, 0]}>
      <cylinderGeometry args={[0.2, 0.16, 0.38, 8]} />
      <meshStandardMaterial
        color="#fff6d6"
        emissive={COZY_PALETTE.lanternGlow}
        emissiveIntensity={isNight ? 1.8 : 0.15}
      />
    </mesh>
    <mesh position={[0, 2.22, 0]} castShadow>
      <coneGeometry args={[0.3, 0.25, 8]} />
      <meshStandardMaterial color={COZY_PALETTE.warmBrass} roughness={0.35} metalness={0.6} />
    </mesh>
  </group>
);

/**
 * GPU-Instanced Cedar Fence Posts — collapses dozens of individual post meshes into 1 draw call!
 */
export const InstancedFencePosts: React.FC<{
  positions: [number, number, number][];
}> = ({ positions }) => {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const geo = useMemo(() => new THREE.BoxGeometry(0.36, 3.4, 0.36), []);
  const mat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: COZY_PALETTE.cedarDark, roughness: 0.85 }),
    []
  );

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    positions.forEach(([x, y, z], i) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [positions]);

  useEffect(() => {
    return () => {
      geo.dispose();
      mat.dispose();
    };
  }, [geo, mat]);

  return (
    <instancedMesh
      ref={meshRef}
      args={[geo, mat, positions.length]}
      castShadow
      receiveShadow
      userData={{ noGlow: true }}
    />
  );
};
