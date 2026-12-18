import React, { useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { HeadphoneStyleId } from '../../data/mp3Customization';

interface Mp3Headphones3DProps {
  style: HeadphoneStyleId;
  color: string;
  /** Beat pulse animation while music is actively playing */
  animateBeat?: boolean;
  scale?: number;
}

/**
 * Shared 3D Headphone renderer used BOTH on the live world avatar's Head bone
 * and inside the real-time In-Hands MP3 Customizer Studio.
 * Supports Over-Ear (Wired / Bluetooth / Cat-Ear), Retro On-Ear, and In-Ear Earbuds (Wired / Bluetooth).
 */
export const Mp3Headphones3D: React.FC<Mp3Headphones3DProps> = ({
  style,
  color,
  animateBeat = true,
  scale = 1,
}) => {
  const pulseRef = useRef<THREE.Group>(null);

  useFrame(({ clock }) => {
    if (!pulseRef.current) return;
    const s = animateBeat ? scale * (1 + Math.sin(clock.elapsedTime * 7.2) * 0.038) : scale;
    pulseRef.current.scale.setScalar(s);
  });

  if (style === 'wired_earbuds' || style === 'bluetooth_earbuds') {
    const isBt = style === 'bluetooth_earbuds';
    return (
      <group ref={pulseRef} position={[0, 0.25, 0.01]}>
        {[-1, 1].map((sx) => (
          <group key={sx} position={[sx * 0.27, 0.07, 0.02]}>
            {/* Compact in-ear bud */}
            <mesh>
              <sphereGeometry args={[0.048, 10, 10]} />
              <meshStandardMaterial color={isBt ? color : '#f8fafc'} roughness={0.25} metalness={0.2} />
            </mesh>
            {/* Earbud stem */}
            <mesh position={[sx * 0.015, -0.055, 0.01]} rotation={[0, 0, sx * 0.15]}>
              <capsuleGeometry args={[0.018, 0.08, 6, 8]} />
              <meshStandardMaterial
                color={isBt ? color : '#f8fafc'}
                emissive={isBt ? '#38bdf8' : '#000000'}
                emissiveIntensity={isBt ? 0.55 : 0}
                roughness={0.25}
              />
            </mesh>
            {/* Crisp white drop wire for classic wired earbuds */}
            {!isBt && (
              <mesh position={[sx * 0.01, -0.22, 0.03]}>
                <cylinderGeometry args={[0.008, 0.008, 0.28, 6]} />
                <meshStandardMaterial color="#f1f5f9" roughness={0.6} />
              </mesh>
            )}
          </group>
        ))}
      </group>
    );
  }

  if (style === 'retro_on_ear') {
    return (
      <group ref={pulseRef} position={[0, 0.25, 0.01]}>
        {/* Thin brushed steel retro headband */}
        <mesh position={[0, 0.14, 0]}>
          <torusGeometry args={[0.285, 0.02, 8, 22, Math.PI]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.28} metalness={0.85} />
        </mesh>
        {/* Classic foam on-ear pads */}
        {[-1, 1].map((sx) => (
          <group key={sx} position={[sx * 0.285, 0.09, 0]} rotation={[0, 0, Math.PI / 2]}>
            <mesh>
              <cylinderGeometry args={[0.092, 0.092, 0.055, 14]} />
              <meshStandardMaterial color="#f97316" roughness={0.95} />
            </mesh>
            <mesh position={[0, sx * 0.03, 0]}>
              <cylinderGeometry args={[0.065, 0.065, 0.018, 12]} />
              <meshStandardMaterial color={color} roughness={0.4} metalness={0.5} />
            </mesh>
          </group>
        ))}
      </group>
    );
  }

  // Over-ear family: cozy_over_ear, bluetooth_over_ear, cat_ear_bluetooth
  const isBluetooth = style === 'bluetooth_over_ear' || style === 'cat_ear_bluetooth';
  const isCatEar = style === 'cat_ear_bluetooth';

  return (
    <group ref={pulseRef} position={[0, 0.25, 0.01]}>
      {/* Cushioned headband arch */}
      <mesh position={[0, 0.14, 0]}>
        <torusGeometry args={[0.295, 0.044, 10, 22, Math.PI]} />
        <meshStandardMaterial color={color} roughness={isBluetooth ? 0.35 : 0.55} metalness={isBluetooth ? 0.35 : 0.15} />
      </mesh>

      {/* Playful illuminated cat ears mounted on headband */}
      {isCatEar &&
        [-1, 1].map((sx) => (
          <group key={`cat-${sx}`} position={[sx * 0.16, 0.44, 0]} rotation={[0, 0, -sx * 0.26]}>
            <mesh>
              <coneGeometry args={[0.085, 0.17, 4]} />
              <meshStandardMaterial color={color} roughness={0.35} />
            </mesh>
            <mesh position={[0, -0.01, 0.032]} scale={[0.55, 0.65, 0.4]}>
              <coneGeometry args={[0.075, 0.14, 4]} />
              <meshStandardMaterial color="#f472b6" emissive="#f472b6" emissiveIntensity={0.8} />
            </mesh>
          </group>
        ))}

      {/* Left & Right over-ear cushions + accents */}
      {[-1, 1].map((sx) => (
        <group key={sx} position={[sx * 0.295, 0.09, 0]} rotation={[0, 0, Math.PI / 2]}>
          <mesh>
            <cylinderGeometry args={[0.118, 0.118, 0.082, 16]} />
            <meshStandardMaterial color="#2b2626" roughness={0.8} />
          </mesh>
          <mesh position={[0, sx * 0.04, 0]}>
            <cylinderGeometry args={[0.095, 0.095, 0.028, 16]} />
            <meshStandardMaterial
              color={color}
              roughness={isBluetooth ? 0.25 : 0.45}
              metalness={isBluetooth ? 0.45 : 0.2}
            />
          </mesh>
          {/* Glowing Bluetooth status ring or warm brass studio cap */}
          <mesh position={[0, sx * 0.056, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.068, 0.01, 8, 18]} />
            <meshStandardMaterial
              color={isBluetooth ? '#38bdf8' : '#d4a373'}
              emissive={isBluetooth ? '#38bdf8' : '#f4c26b'}
              emissiveIntensity={isBluetooth ? 1.15 : 0.45}
            />
          </mesh>
        </group>
      ))}

      {/* Braided aux cord for wired studio over-ear */}
      {!isBluetooth && (
        <mesh position={[-0.295, -0.14, 0.03]}>
          <cylinderGeometry args={[0.011, 0.011, 0.34, 8]} />
          <meshStandardMaterial color="#3c2f2f" roughness={0.85} />
        </mesh>
      )}
    </group>
  );
};
