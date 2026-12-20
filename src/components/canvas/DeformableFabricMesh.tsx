import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import {
  buildFabricMeshSkin,
  deformFabricGeometry,
  type FabricColliderSet,
  type FabricCollisionMask,
  type FabricGarmentKind,
  type FabricSpringOutput,
} from '../../engine/fabricPhysics';
import { stitchClosedLatheNormals } from '../../engine/fashionLayerShapes';

/** Live per-frame fabric physics bridge populated once per frame by CozyAvatar. */
export interface FabricLivePhysicsBridge {
  spring: FabricSpringOutput;
  colliders: FabricColliderSet;
  frozen: boolean;
  poseSignature: string;
}

const ZERO_FABRIC_SPRING: FabricSpringOutput = {
  shirtPitch: 0, shirtRoll: 0, shirtLift: 0, shirtFlare: 0,
  pantPitch: 0, pantRoll: 0, pantLift: 0,
  sleevePitch: 0, sleeveRoll: 0,
  skirtPitch: 0, skirtRoll: 0, skirtLift: 0, skirtFlare: 0,
  danglePitch: 0, dangleRoll: 0, dangleLift: 0,
};

export interface DeformableFabricMeshProps {
  /** Base subdivided geometry (cloned per instance so multiple avatars deform independently). */
  baseGeometry: THREE.BufferGeometry;
  material: THREE.Material;
  kind: FabricGarmentKind;
  physicsRef: React.MutableRefObject<FabricLivePhysicsBridge>;
  position?: [number, number, number];
  scale?: [number, number, number];
  /** Offset in torso-local space if this mesh sits inside a translated parent group (e.g. hipY). */
  torsoOffset?: [number, number, number];
  /** Optional collision mask override. */
  collisionMask?: FabricCollisionMask;
  castShadow?: boolean;
  receiveShadow?: boolean;
}

/**
 * Renders a subdivided procedural garment shell with real-time Nintendo spring physics and
 * live body/limb/belt/world anti-clipping. Deterministic in `frozen` gallery snapshot mode.
 */
export function DeformableFabricMesh({
  baseGeometry,
  material,
  kind,
  physicsRef,
  position = [0, 0, 0],
  scale = [1, 1, 1],
  torsoOffset,
  collisionMask,
  castShadow = true,
  receiveShadow = false,
}: DeformableFabricMeshProps) {
  const geometry = useMemo(() => baseGeometry.clone(), [baseGeometry]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  const effectiveOffset: [number, number, number] = torsoOffset ?? position;
  const skin = useMemo(
    () =>
      buildFabricMeshSkin(baseGeometry, kind, {
        offset: effectiveOffset,
        scale,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [baseGeometry, kind, effectiveOffset[0], effectiveOffset[1], effectiveOffset[2], scale[0], scale[1], scale[2]]
  );

  const lastFrozenSigRef = useRef('');

  useLayoutEffect(() => {
    const bridge = physicsRef.current;
    deformFabricGeometry(
      geometry,
      skin,
      bridge.frozen ? ZERO_FABRIC_SPRING : bridge.spring,
      bridge.colliders,
      collisionMask
    );
    geometry.computeVertexNormals();
    stitchClosedLatheNormals(geometry);
    lastFrozenSigRef.current = '';
  }, [geometry, skin, physicsRef, collisionMask]);

  useFrame(() => {
    const bridge = physicsRef.current;
    if (bridge.frozen) {
      if (lastFrozenSigRef.current === bridge.poseSignature) return;
      lastFrozenSigRef.current = bridge.poseSignature;
      deformFabricGeometry(geometry, skin, ZERO_FABRIC_SPRING, bridge.colliders, collisionMask);
      geometry.computeVertexNormals();
      stitchClosedLatheNormals(geometry);
      return;
    }
    lastFrozenSigRef.current = '';
    deformFabricGeometry(geometry, skin, bridge.spring, bridge.colliders, collisionMask);
    geometry.computeVertexNormals();
    stitchClosedLatheNormals(geometry);
  });

  return (
    <mesh
      geometry={geometry}
      material={material}
      position={position}
      scale={scale}
      castShadow={castShadow}
      receiveShadow={receiveShadow}
    />
  );
}
