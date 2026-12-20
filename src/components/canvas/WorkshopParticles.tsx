import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useInteractiveAssetsStore } from '../../store/useInteractiveAssetsStore';

const PUFF_COUNT = 24;
const BURST_DURATION_S = 0.72;

/**
 * Lightweight warm sawdust / workshop dust puff emitter that bursts whenever
 * a player snaps a guitar/vehicle/beam/cabinet part onto a socket.
 */
export const WorkshopParticles: React.FC = () => {
  const burst = useInteractiveAssetsStore((s) => s.lastAssemblyBurst);
  const pointsRef = useRef<THREE.Points>(null);
  const matRef = useRef<THREE.PointsMaterial>(null);
  const ageRef = useRef(BURST_DURATION_S + 1);
  const lastSeqRef = useRef(0);

  const { basePositions, velocities } = useMemo(() => {
    const pos = new Float32Array(PUFF_COUNT * 3);
    const vel = new Float32Array(PUFF_COUNT * 3);
    for (let i = 0; i < PUFF_COUNT; i++) {
      const a = (i / PUFF_COUNT) * Math.PI * 2;
      const spd = 0.8 + ((i * 37) % 10) * 0.14;
      vel[i * 3] = Math.cos(a) * spd;
      vel[i * 3 + 1] = 1.1 + ((i * 23) % 10) * 0.16;
      vel[i * 3 + 2] = Math.sin(a) * spd;
    }
    return { basePositions: pos, velocities: vel };
  }, []);

  useFrame((_, delta) => {
    if (!pointsRef.current || !matRef.current) return;
    if (burst && burst.seq !== lastSeqRef.current) {
      lastSeqRef.current = burst.seq;
      ageRef.current = 0;
      pointsRef.current.position.set(burst.pos[0], burst.pos[1] + 1.1, burst.pos[2]);
      pointsRef.current.visible = true;
    }

    if (ageRef.current >= BURST_DURATION_S) {
      pointsRef.current.visible = false;
      return;
    }

    ageRef.current += Math.min(delta, 0.05);
    const t = Math.min(1, ageRef.current / BURST_DURATION_S);
    const attr = pointsRef.current.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;

    for (let i = 0; i < PUFF_COUNT; i++) {
      const vx = velocities[i * 3];
      const vy = velocities[i * 3 + 1];
      const vz = velocities[i * 3 + 2];
      arr[i * 3] = vx * t * 0.9;
      arr[i * 3 + 1] = vy * t - 1.4 * t * t;
      arr[i * 3 + 2] = vz * t * 0.9;
    }
    attr.needsUpdate = true;
    matRef.current.opacity = (1 - t) * 0.78;
    matRef.current.size = 0.14 + t * 0.16;
  });

  return (
    <points ref={pointsRef} visible={false} renderOrder={30}>
      <bufferGeometry>
        <bufferAttribute
          attach="attributes-position"
          args={[basePositions, 3]}
        />
      </bufferGeometry>
      <pointsMaterial
        ref={matRef}
        color="#e6c79c"
        size={0.16}
        transparent
        opacity={0}
        depthWrite={false}
        sizeAttenuation
      />
    </points>
  );
};
