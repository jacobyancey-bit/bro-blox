/**
 * Detail parts of the BASE avatar (engine/avatarBaseSkeleton.ts): toon hands with a thumb and three
 * two-segment fingers, and shoes split at the ball of the foot so the toes bend. Both read a small mutable
 * state object that CozyAvatar updates every frame (no React re-render per frame).
 */
import React, { useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { FOOT, HAND, SHOE_MESH, type ShoeId } from '../../engine/avatarBaseSkeleton';

export interface HandCurlState {
  finger: number;
  thumb: number;
}

/** A toon hand at the wrist pivot. side: -1 left, +1 right (fingers curl toward the palm, which faces the midline). */
export const ToonHand: React.FC<{ side: -1 | 1; curl: HandCurlState; material: THREE.Material }> = ({ side, curl, material }) => {
  const seg1 = useRef<(THREE.Group | null)[]>([]);
  const seg2 = useRef<(THREE.Group | null)[]>([]);
  const thumb1 = useRef<THREE.Group>(null);
  const thumb2 = useRef<THREE.Group>(null);
  useFrame(() => {
    const a = side * HAND.curlPerSeg * curl.finger;
    for (let i = 0; i < HAND.fingerRootsZ.length; i++) {
      if (seg1.current[i]) seg1.current[i]!.rotation.z = a;
      if (seg2.current[i]) seg2.current[i]!.rotation.z = a;
    }
    const t = side * HAND.thumbCurlPerSeg * curl.thumb;
    if (thumb1.current) thumb1.current.rotation.z = t;
    if (thumb2.current) thumb2.current.rotation.z = t;
  });
  const [s1, s2] = HAND.fingerSegs;
  const r = HAND.fingerRadius;
  return (
    <group>
      <mesh scale={HAND.palmRadii} material={material} castShadow>
        <sphereGeometry args={[1, 14, 12]} />
      </mesh>
      {HAND.fingerRootsZ.map((z, i) => (
        <group key={i} position={[0, HAND.fingerRootY, z]}>
          <group ref={(g) => { seg1.current[i] = g; }}>
            <mesh position={[0, -s1 / 2, 0]} material={material} castShadow>
              <capsuleGeometry args={[r, s1, 4, 8]} />
            </mesh>
            <group ref={(g) => { seg2.current[i] = g; }} position={[0, -s1, 0]}>
              <mesh position={[0, -s2 / 2, 0]} material={material} castShadow>
                <capsuleGeometry args={[r * 0.95, s2, 4, 8]} />
              </mesh>
            </group>
          </group>
        </group>
      ))}
      <group position={HAND.thumbRoot} rotation={[0.6, 0, 0]}>
        <group ref={thumb1}>
          <mesh position={[0, -HAND.thumbSegs[0] / 2, 0]} material={material} castShadow>
            <capsuleGeometry args={[HAND.thumbRadius, HAND.thumbSegs[0], 4, 8]} />
          </mesh>
          <group ref={thumb2} position={[0, -HAND.thumbSegs[0], 0]}>
            <mesh position={[0, -HAND.thumbSegs[1] / 2, 0]} material={material} castShadow>
              <capsuleGeometry args={[HAND.thumbRadius * 0.95, HAND.thumbSegs[1], 4, 8]} />
            </mesh>
          </group>
        </group>
      </group>
    </group>
  );
};

export interface ToeState {
  bend: number;
}

/**
 * Shoe upper and sole in the foot frame (ankle pivot), split at the ball of the foot: the heel section is
 * fixed, the toe section rotates up by `toe.bend`. Sizes come from SHOE_MESH, the same numbers the anatomy
 * gate checks. `soleY` is the sole height in this frame.
 */
export const ToonShoe: React.FC<{
  id: ShoeId;
  soleY: number;
  toe: ToeState;
  upperMaterial: THREE.Material;
  soleMaterial: THREE.Material;
}> = ({ id, soleY, toe, upperMaterial, soleMaterial }) => {
  const toeRef = useRef<THREE.Group>(null);
  useFrame(() => {
    if (toeRef.current) toeRef.current.rotation.x = -toe.bend;
  });
  const m = SHOE_MESH[id];
  const R = SHOE_MESH.upperRadius;
  const half = SHOE_MESH.upperLength / 2 + R;
  const heelZ = SHOE_MESH.centerZ - half;
  const toeZ = SHOE_MESH.centerZ + half;
  const ballZ = FOOT.ballZ;
  const overlap = 0.075;
  // Heel section: capsule from the heel to just past the ball.
  const rearLen = ballZ + overlap - heelZ;
  const rearCenter = heelZ + rearLen / 2;
  // Toe section: squashed ball from just behind the ball to the toe tip (pivot at the ball, on the sole).
  const frontLen = toeZ - (ballZ - overlap);
  const frontCenter = ballZ - overlap + frontLen / 2;
  const upperY = soleY + m.lift;
  const soleScale = [1.14, 1.0, 0.34] as const;
  return (
    <group>
      <mesh position={[0, upperY, rearCenter]} rotation={[Math.PI / 2, 0, 0]} scale={[m.scaleX, 1, m.scaleH]} material={upperMaterial} castShadow>
        <capsuleGeometry args={[R, Math.max(0.001, rearLen - 2 * R), 10, 16]} />
      </mesh>
      <mesh position={[0, soleY, rearCenter]} rotation={[Math.PI / 2, 0, 0]} scale={soleScale} material={soleMaterial} castShadow>
        <capsuleGeometry args={[R, Math.max(0.001, rearLen - 2 * R), 8, 14]} />
      </mesh>
      <group ref={toeRef} position={[0, soleY, ballZ]}>
        <mesh position={[0, m.lift, frontCenter - ballZ]} scale={[R * m.scaleX, R * m.scaleH, frontLen / 2]} material={upperMaterial} castShadow>
          <sphereGeometry args={[1, 16, 12]} />
        </mesh>
        <mesh position={[0, 0, frontCenter - ballZ]} scale={[R * soleScale[0], R * soleScale[2], frontLen / 2]} material={soleMaterial} castShadow>
          <sphereGeometry args={[1, 14, 10]} />
        </mesh>
      </group>
    </group>
  );
};
