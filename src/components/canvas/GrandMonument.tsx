import React, { useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { GlbModel } from './GlbModel';
import { useEndGameStore } from '../../store/useEndGameStore';
import { useGameStore } from '../../store/useGameStore';

/**
 * End-Game Reward Monument: The Golden Maple Creek Clocktower & Fountain Plaza.
 * Appears right across Maple Street (z = 64) once the player claims the Maple Creek Grand Charter!
 */
export const GrandMonument: React.FC = () => {
  const charterClaimed = useEndGameStore((s) => s.charterClaimed);
  const architectName = useEndGameStore((s) => s.architectName);
  const timeOfDay = useGameStore((s) => s.timeOfDay);

  const minuteHandRef = useRef<THREE.Mesh>(null);
  const hourHandRef = useRef<THREE.Mesh>(null);
  const waterRingRef = useRef<THREE.Mesh>(null);
  const starFinialRef = useRef<THREE.Group>(null);

  useFrame((state, delta) => {
    if (!charterClaimed) return;
    const t = state.clock.elapsedTime;
    if (minuteHandRef.current) minuteHandRef.current.rotation.z = -t * 0.45;
    if (hourHandRef.current) hourHandRef.current.rotation.z = -t * 0.08;
    if (waterRingRef.current) {
      const s = 0.94 + Math.sin(t * 2.4) * 0.06;
      waterRingRef.current.scale.set(s, s, 1);
    }
    if (starFinialRef.current) {
      starFinialRef.current.rotation.y += Math.min(delta, 0.05) * 0.9;
    }
  });

  if (!charterClaimed) return null;

  const isNight = timeOfDay === 'night' || timeOfDay === 'sunset';

  return (
    <group position={[0, -0.45, 68]} userData={{ noGlow: true }}>
      {/* Octagonal Flagstone Plaza Base */}
      <mesh position={[0, 0.15, 0]} receiveShadow>
        <cylinderGeometry args={[12.5, 13.2, 0.3, 8]} />
        <meshStandardMaterial color="#e6dfd3" roughness={0.85} />
      </mesh>
      {/* Inner Warm Brick Border Ring */}
      <mesh position={[0, 0.32, 0]} receiveShadow>
        <cylinderGeometry args={[9.2, 9.6, 0.12, 8]} />
        <meshStandardMaterial color="#c8714e" roughness={0.8} />
      </mesh>

      {/* Cozy Shimmering Fountain Basin around Clocktower Base */}
      <mesh position={[0, 0.85, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[5.4, 5.8, 1.1, 16]} />
        <meshStandardMaterial color="#d4ccc0" roughness={0.75} />
      </mesh>
      <mesh ref={waterRingRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 1.32, 0]}>
        <circleGeometry args={[4.8, 24]} />
        <meshStandardMaterial
          color="#67c7eb"
          emissive="#38bdf8"
          emissiveIntensity={isNight ? 0.55 : 0.18}
          roughness={0.18}
          metalness={0.2}
        />
      </mesh>

      {/* Stone Plinth Pedestal */}
      <mesh position={[0, 2.8, 0]} castShadow receiveShadow>
        <boxGeometry args={[4.6, 4.4, 4.6]} />
        <meshStandardMaterial color="#d8cfc2" roughness={0.8} />
      </mesh>
      {/* Warm Cream Brick Clocktower Shaft */}
      <mesh position={[0, 9.5, 0]} castShadow receiveShadow>
        <boxGeometry args={[3.8, 9.2, 3.8]} />
        <meshStandardMaterial color="#faf3e6" roughness={0.72} />
      </mesh>
      {/* Terracotta Cornice Trim */}
      <mesh position={[0, 14.3, 0]} castShadow>
        <boxGeometry args={[4.5, 0.6, 4.5]} />
        <meshStandardMaterial color="#b96444" roughness={0.65} />
      </mesh>

      {/* Clock Dial Housing */}
      <mesh position={[0, 16.4, 0]} castShadow>
        <boxGeometry args={[4.1, 3.8, 4.1]} />
        <meshStandardMaterial color="#4f7560" roughness={0.6} />
      </mesh>
      {/* Front & Back Illuminated Clock Faces */}
      {[-2.08, 2.08].map((zOff, idx) => (
        <group key={idx} position={[0, 16.4, zOff]} rotation={[0, zOff < 0 ? Math.PI : 0, 0]}>
          <mesh>
            <circleGeometry args={[1.45, 24]} />
            <meshStandardMaterial
              color="#fffdf7"
              emissive="#fff2c2"
              emissiveIntensity={isNight ? 0.9 : 0.2}
              roughness={0.3}
            />
          </mesh>
          <mesh position={[0, 0, 0.02]}>
            <ringGeometry args={[1.38, 1.54, 24]} />
            <meshStandardMaterial color="#d4a037" metalness={0.6} roughness={0.3} />
          </mesh>
          {idx === 0 && (
            <>
              <mesh ref={minuteHandRef} position={[0, 0, 0.05]}>
                <boxGeometry args={[0.1, 1.15, 0.04]} />
                <meshStandardMaterial color="#2c241f" />
              </mesh>
              <mesh ref={hourHandRef} position={[0, 0, 0.06]}>
                <boxGeometry args={[0.14, 0.78, 0.04]} />
                <meshStandardMaterial color="#2c241f" />
              </mesh>
            </>
          )}
        </group>
      ))}

      {/* Copper-Green Pyramidal Spire */}
      <mesh position={[0, 20.6, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
        <coneGeometry args={[3.2, 4.8, 4]} />
        <meshStandardMaterial color="#5c8a72" roughness={0.5} metalness={0.25} />
      </mesh>

      {/* Rotating Golden Star Finial */}
      <group ref={starFinialRef} position={[0, 23.6, 0]}>
        <mesh castShadow>
          <octahedronGeometry args={[0.95, 0]} />
          <meshStandardMaterial
            color="#f5c542"
            emissive="#f59e0b"
            emissiveIntensity={isNight ? 1.5 : 0.55}
            metalness={0.75}
            roughness={0.2}
          />
        </mesh>
      </group>

      {/* 4 Warm Corner Plaza Lantern Posts */}
      {[
        [-8.5, -8.5],
        [8.5, -8.5],
        [-8.5, 8.5],
        [8.5, 8.5],
      ].map(([lx, lz], i) => (
        <group key={`pl-${i}`} position={[lx, 0.3, lz]}>
          <mesh position={[0, 3.6, 0]} castShadow>
            <cylinderGeometry args={[0.14, 0.2, 7.2, 8]} />
            <meshStandardMaterial color="#3b4252" roughness={0.55} />
          </mesh>
          <mesh position={[0, 7.4, 0]}>
            <sphereGeometry args={[0.45, 12, 12]} />
            <meshStandardMaterial
              color="#fff4cc"
              emissive="#ffd166"
              emissiveIntensity={isNight ? 2.0 : 0.3}
            />
          </mesh>
        </group>
      ))}

      <pointLight position={[0, 17, 0]} color="#ffd98a" intensity={isNight ? 28 : 0} distance={48} decay={2} />

      {/* Festive CC0 Medieval Banners flanking the Grand Monument */}
      <group position={[-6.5, 0.6, 5.2]}>
        <GlbModel url="/packs/fantasy-props/Banner_1.gltf" targetHeightFt={8.5} />
      </group>
      <group position={[6.5, 0.6, 5.2]}>
        <GlbModel url="/packs/fantasy-props/Banner_2.gltf" targetHeightFt={8.5} />
      </group>

      {/* Commemorative Plaza Plaque */}
      <Html position={[0, 25.5, 0]} center distanceFactor={42} style={{ pointerEvents: 'none' }}>
        <div className="whitespace-nowrap bg-amber-100/95 border-2 border-amber-400 text-amber-950 text-xs font-black px-3 py-1 rounded-2xl shadow-lg">
          🏆 Maple Creek Grand Plaza · Dedicated to {architectName}
        </div>
      </Html>
    </group>
  );
};
