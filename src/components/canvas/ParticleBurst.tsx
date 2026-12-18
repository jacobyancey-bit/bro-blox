import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useGameStore } from '../../store/useGameStore';

interface Particle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
}

const PARTICLE_COUNT = 12;

export const ParticleBurst: React.FC = () => {
  const burst = useGameStore((s) => s.particleBurst);
  const ageRef = useRef(10);
  const meshRefs = useRef<(THREE.Mesh | null)[]>([]);

  const particles = useMemo<Particle[]>(
    () =>
      Array.from({ length: PARTICLE_COUNT }, () => ({
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
      })),
    []
  );

  useEffect(() => {
    if (!burst) return;
    ageRef.current = 0;
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      particles[i].pos.set(burst.position[0], burst.position[1], burst.position[2]);
      particles[i].vel.set(
        (Math.random() - 0.5) * 4.2,
        1.2 + Math.random() * 2.8,
        (Math.random() - 0.5) * 4.2
      );
    }
  }, [burst, particles]);

  useFrame((_, delta) => {
    if (!burst || ageRef.current > 0.55) return;
    const dt = Math.min(delta, 0.05);
    ageRef.current += dt;
    const scale = Math.max(0.001, 1 - ageRef.current / 0.55);

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const p = particles[i];
      p.vel.y -= 9.5 * dt;
      p.pos.addScaledVector(p.vel, dt);
      const m = meshRefs.current[i];
      if (m) {
        m.position.copy(p.pos);
        m.scale.setScalar(scale * 0.11);
        m.visible = ageRef.current < 0.54;
      }
    }
  });

  if (!burst) return null;

  return (
    <group>
      {particles.map((_, i) => (
        <mesh
          key={i}
          ref={(el) => {
            meshRefs.current[i] = el;
          }}
          visible={false}
        >
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial color={burst.color} roughness={0.6} />
        </mesh>
      ))}
    </group>
  );
};
