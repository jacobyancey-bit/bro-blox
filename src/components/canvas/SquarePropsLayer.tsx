import React, { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { CuboidCollider, CylinderCollider, RigidBody } from '@react-three/rapier';
import { loadNormalizedGlb, loadNormalizedObj, loadNormalizedObjWithMtl } from '../../engine/assetLoader';
import { applyWarmBrownKayKitBark } from '../../engine/kaykitBarkFix';
import { useGameStore } from '../../store/useGameStore';
import { getWalkHeight } from '../../world/terrain';
import { ACTIVE_WORLD_SQUARES, SQUARE_STREAM_ACTIVE } from '../../world/worldSquare';
import { useSquareStreamStore } from '../../store/useSquareStreamStore';
import { getWorldSquareData, type SquareProp, type WorldSquareData } from '../../world/squares';
import { FurnitureGeometry } from './FurnitureGeometry';
import { AnimatedPackAvatar } from './AnimatedPackAvatar';
import { StopSign } from './TownInfrastructure';

function resolvePropWorldPos(prop: SquareProp): [number, number, number] {
  if (prop.absoluteY) return prop.position;
  const groundY = getWalkHeight(prop.position[0], prop.position[2]);
  return [prop.position[0], groundY + prop.position[1], prop.position[2]];
}

const SquareGlbProp: React.FC<{ prop: SquareProp; worldPos: [number, number, number] }> = ({ prop, worldPos }) => {
  const [group, setGroup] = useState<THREE.Group | null>(null);

  useEffect(() => {
    let active = true;
    const loader = prop.textureUrl
      ? loadNormalizedObj(prop.modelId, prop.textureUrl, prop.targetHeightFt ?? 10)
      : loadNormalizedGlb(prop.modelId, prop.targetHeightFt ?? 10);
    loader.then((loaded) => {
      if (!active || !loaded) return;
      const clone = loaded.clone(true);
      clone.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const m = child as THREE.Mesh;
          if (!prop.textureUrl) {
            if (Array.isArray(m.material)) {
              m.material = m.material.map((mat) => applyWarmBrownKayKitBark(mat, prop.modelId));
            } else if (m.material) {
              m.material = applyWarmBrownKayKitBark(m.material, prop.modelId);
            }
          }
          m.castShadow = true;
          m.receiveShadow = true;
        }
      });
      setGroup(clone);
    });
    return () => {
      active = false;
    };
  }, [prop.modelId, prop.textureUrl, prop.targetHeightFt]);

  if (!group) return null;

  if (prop.colliderHalfExtents) {
    const [hx, hy, hz] = prop.colliderHalfExtents;
    return (
      <RigidBody type="fixed" colliders={false} position={worldPos} rotation={[0, prop.rotationY, 0]}>
        <CuboidCollider args={[hx, hy, hz]} position={[0, hy, 0]} />
        <group name={`square-prop-${prop.id}`} userData={{ noGlow: true }}>
          <primitive object={group} />
        </group>
      </RigidBody>
    );
  }

  if (prop.colliderRadiusFt && prop.colliderRadiusFt > 0) {
    const halfH = Math.max(2, (prop.targetHeightFt ?? 10) * 0.4);
    return (
      <RigidBody type="fixed" colliders={false} position={worldPos} rotation={[0, prop.rotationY, 0]}>
        <CylinderCollider args={[halfH, prop.colliderRadiusFt]} position={[0, halfH, 0]} />
        <group name={`square-prop-${prop.id}`} userData={{ noGlow: true }}>
          <primitive object={group} />
        </group>
      </RigidBody>
    );
  }

  return (
    <group
      name={`square-prop-${prop.id}`}
      position={worldPos}
      rotation={[0, prop.rotationY, 0]}
      userData={{ noGlow: true }}
    >
      <primitive object={group} />
    </group>
  );
};

const SquareStreetLampProp: React.FC<{
  prop: SquareProp;
  worldPos: [number, number, number];
  isNight: boolean;
}> = ({ prop, worldPos, isNight }) => {
  const [lampObj, setLampObj] = useState<THREE.Group | null>(null);

  useEffect(() => {
    let active = true;
    const mtlUrl = prop.modelId.replace(/\.obj$/i, '.mtl');
    loadNormalizedObjWithMtl(prop.modelId, mtlUrl, prop.targetHeightFt ?? 11.2).then((loaded) => {
      if (active && loaded) setLampObj(loaded.clone(true));
    });
    return () => {
      active = false;
    };
  }, [prop.modelId, prop.targetHeightFt]);

  return (
    <group name={`square-prop-${prop.id}`} position={worldPos} rotation={[0, prop.rotationY, 0]} userData={{ noGlow: true }}>
      {lampObj ? (
        <primitive object={lampObj} />
      ) : (
        <>
          <mesh position={[0, 5.5, 0]}>
            <cylinderGeometry args={[0.16, 0.22, 11, 8]} />
            <meshStandardMaterial color="#3b4252" roughness={0.6} />
          </mesh>
          <mesh position={[0.7, 10.6, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.1, 0.1, 1.6, 8]} />
            <meshStandardMaterial color="#3b4252" roughness={0.6} />
          </mesh>
        </>
      )}
      <mesh position={[1.4, 10.3, 0]}>
        <sphereGeometry args={[0.36, 10, 10]} />
        <meshStandardMaterial color="#fff2c2" emissive="#ffd166" emissiveIntensity={isNight ? 1.8 : 0.2} />
      </mesh>
      {/* Keep light permanently mounted & fade intensity to avoid Three.js shader rebuild hitches */}
      <pointLight position={[1.4, 9.8, 0]} color="#ffd98a" intensity={isNight ? 18 : 0} distance={28} decay={2} />
    </group>
  );
};

const SquarePropItem: React.FC<{ prop: SquareProp; isNight: boolean }> = ({ prop, isNight }) => {
  const worldPos = useMemo(() => resolvePropWorldPos(prop), [prop]);
  const kind = prop.kind ?? 'glb';

  if (kind === 'streetlamp') {
    return <SquareStreetLampProp prop={prop} worldPos={worldPos} isNight={isNight} />;
  }

  if (kind === 'stopsign') {
    return (
      <group name={`square-prop-${prop.id}`}>
        <StopSign position={worldPos} rotationY={prop.rotationY} />
      </group>
    );
  }

  if (kind === 'pet') {
    return (
      <group name={`square-prop-${prop.id}`} position={worldPos} rotation={[0, prop.rotationY, 0]} userData={{ noGlow: true }}>
        <AnimatedPackAvatar modelId={prop.modelId} targetHeightFt={prop.targetHeightFt ?? 2.2} forcedClip="Idle" />
      </group>
    );
  }

  if (kind === 'furniture') {
    const body = <FurnitureGeometry type={prop.modelId as never} color={prop.color ?? '#ffffff'} />;
    if (prop.colliderHalfExtents) {
      const [hx, hy, hz] = prop.colliderHalfExtents;
      return (
        <RigidBody type="fixed" colliders={false} position={worldPos} rotation={[0, prop.rotationY, 0]}>
          <CuboidCollider args={[hx, hy, hz]} position={[0, hy, 0]} />
          <group name={`square-prop-${prop.id}`} userData={{ noGlow: true }}>
            {body}
          </group>
        </RigidBody>
      );
    }
    return (
      <group name={`square-prop-${prop.id}`} position={worldPos} rotation={[0, prop.rotationY, 0]} userData={{ noGlow: true }}>
        {body}
      </group>
    );
  }

  return <SquareGlbProp prop={prop} worldPos={worldPos} />;
};

/**
 * Renders placed props authored in all active square data files (`src/world/squares/sq_*.ts`).
 * Supports both single-square (`?square=0,0`) and streamed strip (`?square=stream`) modes.
 */
export const SquarePropsLayer: React.FC = () => {
  const timeOfDay = useGameStore((s) => s.timeOfDay);
  const isNight = timeOfDay === 'night' || timeOfDay === 'sunset';
  // Stream mode: only the squares in the loaded 3 × 3 window (props stream in and out with it).
  const loaded = useSquareStreamStore((s) => s.loaded);
  const squares = useMemo<WorldSquareData[]>(
    () =>
      (SQUARE_STREAM_ACTIVE ? loaded : ACTIVE_WORLD_SQUARES)
        .map((c) => getWorldSquareData(c))
        .filter((s): s is WorldSquareData => s !== null),
    [loaded]
  );

  if (squares.length === 0) return null;

  return (
    <group name="square-props-layer" userData={{ noGlow: true }}>
      {squares.map((sq) => (
        <group key={`${sq.sx},${sq.sz}`} name={`square-props-${sq.sx}-${sq.sz}`}>
          {sq.props.map((prop) => (
            <SquarePropItem key={prop.id} prop={prop} isNight={isNight} />
          ))}
        </group>
      ))}
    </group>
  );
};
