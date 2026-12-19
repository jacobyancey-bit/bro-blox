import React, { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { CylinderCollider, RigidBody } from '@react-three/rapier';
import { loadNormalizedGlb } from '../../engine/assetLoader';
import { applyWarmBrownKayKitBark } from '../../engine/kaykitBarkFix';
import { getWalkHeight } from '../../world/terrain';
import { ACTIVE_WORLD_SQUARE } from '../../world/worldSquare';
import { getWorldSquareData, type SquareProp } from '../../world/squares';

const SquarePropItem: React.FC<{ prop: SquareProp }> = ({ prop }) => {
  const [group, setGroup] = useState<THREE.Group | null>(null);

  useEffect(() => {
    let active = true;
    loadNormalizedGlb(prop.modelId, prop.targetHeightFt ?? 10).then((loaded) => {
      if (!active || !loaded) return;
      const clone = loaded.clone(true);
      clone.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const m = child as THREE.Mesh;
          if (Array.isArray(m.material)) {
            m.material = m.material.map((mat) => applyWarmBrownKayKitBark(mat, prop.modelId));
          } else if (m.material) {
            m.material = applyWarmBrownKayKitBark(m.material, prop.modelId);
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
  }, [prop.modelId, prop.targetHeightFt]);

  const worldPos = useMemo<[number, number, number]>(() => {
    const groundY = getWalkHeight(prop.position[0], prop.position[2]);
    return [prop.position[0], groundY + prop.position[1], prop.position[2]];
  }, [prop.position]);

  if (!group) return null;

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

/**
 * Renders placed props authored in the active square's data file (`src/world/squares/sq_*.ts`).
 * Only mounted when `?square=sx,sz` is active; full-world mode stays untouched.
 */
export const SquarePropsLayer: React.FC = () => {
  const squareData = useMemo(
    () => (ACTIVE_WORLD_SQUARE ? getWorldSquareData(ACTIVE_WORLD_SQUARE) : null),
    []
  );

  if (!squareData || squareData.props.length === 0) return null;

  return (
    <group name={`square-props-${squareData.sx}-${squareData.sz}`} userData={{ noGlow: true }}>
      {squareData.props.map((prop) => (
        <SquarePropItem key={prop.id} prop={prop} />
      ))}
    </group>
  );
};
