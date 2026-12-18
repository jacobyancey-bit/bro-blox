import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import {
  MP3_CHARMS,
  MP3_HOLDER_TEXTURES,
  MP3_SHELL_FINISHES,
  type Mp3CharmId,
  type Mp3CustomizationConfig,
  type Mp3HolderTexture,
} from '../../data/mp3Customization';
import { Mp3Headphones3D } from './Mp3Headphones3D';

/** Generates a crisp procedural CanvasTexture for each holder material (woven, leather, quilted, carbon, etc.) */
function buildHolderTexture(kind: Mp3HolderTexture, baseHex: string): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  if (kind === 'woven_fabric') {
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    for (let y = 0; y < size; y += 8) {
      for (let x = (y % 16 === 0 ? 0 : 4); x < size; x += 8) {
        ctx.fillRect(x, y, 4, 4);
      }
    }
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    for (let y = 4; y < size; y += 8) ctx.fillRect(0, y, size, 1);
  } else if (kind === 'leather') {
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    for (let i = 0; i < 360; i++) {
      const rx = (i * 37) % size;
      const ry = (i * 73) % size;
      ctx.fillRect(rx, ry, 2, 2);
    }
    // Cozy border stitching
    ctx.strokeStyle = 'rgba(255,245,225,0.7)';
    ctx.setLineDash([6, 4]);
    ctx.lineWidth = 2.5;
    ctx.strokeRect(8, 8, size - 16, size - 16);
  } else if (kind === 'quilted') {
    ctx.strokeStyle = 'rgba(0,0,0,0.18)';
    ctx.lineWidth = 2;
    for (let i = -size; i < size * 2; i += 22) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + size, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(i + size, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
    }
  } else if (kind === 'carbon_weave') {
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#374151';
    for (let y = 0; y < size; y += 10) {
      for (let x = (y % 20 === 0 ? 0 : 5); x < size; x += 10) {
        ctx.fillRect(x, y, 5, 5);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.needsUpdate = true;
  return tex;
}

/** 3D Dangling Charm attached to the MP3 corner eyelet with smooth pendulum sway */
const DanglingCharm3D: React.FC<{ charm: Mp3CharmId }> = ({ charm }) => {
  const pivotRef = useRef<THREE.Group>(null);
  const def = MP3_CHARMS.find((c) => c.id === charm);

  useFrame(({ clock }) => {
    if (!pivotRef.current) return;
    const t = clock.elapsedTime;
    pivotRef.current.rotation.z = Math.sin(t * 2.4) * 0.18;
    pivotRef.current.rotation.x = Math.cos(t * 1.9) * 0.1;
  });

  if (charm === 'none' || !def) return null;

  return (
    <group ref={pivotRef} position={[0.62, -0.78, 0.04]}>
      {/* Metallic charm cord & split ring */}
      <mesh position={[0.04, -0.1, 0]}>
        <cylinderGeometry args={[0.014, 0.014, 0.22, 6]} />
        <meshStandardMaterial color="#e2e8f0" metalness={0.8} roughness={0.25} />
      </mesh>
      <group position={[0.06, -0.26, 0]}>
        {charm === 'star' && (
          <mesh rotation={[0, 0, Math.PI / 5]}>
            <octahedronGeometry args={[0.13, 0]} />
            <meshStandardMaterial color={def.color} emissive={def.color} emissiveIntensity={0.35} metalness={0.5} roughness={0.25} />
          </mesh>
        )}
        {charm === 'leaf' && (
          <mesh scale={[0.7, 1.25, 0.3]} rotation={[0, 0, 0.25]}>
            <sphereGeometry args={[0.12, 10, 10]} />
            <meshStandardMaterial color={def.color} roughness={0.5} />
          </mesh>
        )}
        {charm === 'heart' && (
          <group scale={0.9}>
            <mesh position={[-0.05, 0.04, 0]}>
              <sphereGeometry args={[0.07, 10, 10]} />
              <meshStandardMaterial color={def.color} roughness={0.3} />
            </mesh>
            <mesh position={[0.05, 0.04, 0]}>
              <sphereGeometry args={[0.07, 10, 10]} />
              <meshStandardMaterial color={def.color} roughness={0.3} />
            </mesh>
            <mesh position={[0, -0.05, 0]} rotation={[0, 0, Math.PI]}>
              <coneGeometry args={[0.11, 0.14, 10]} />
              <meshStandardMaterial color={def.color} roughness={0.3} />
            </mesh>
          </group>
        )}
        {charm === 'paw' && (
          <group>
            <mesh position={[0, -0.02, 0]} scale={[1.1, 0.9, 0.45]}>
              <sphereGeometry args={[0.09, 10, 10]} />
              <meshStandardMaterial color={def.color} roughness={0.55} />
            </mesh>
            {[-0.075, 0, 0.075].map((px, i) => (
              <mesh key={i} position={[px, 0.085, 0]} scale={[1, 1, 0.5]}>
                <sphereGeometry args={[0.036, 8, 8]} />
                <meshStandardMaterial color="#fef3c7" roughness={0.5} />
              </mesh>
            ))}
          </group>
        )}
        {charm === 'music_note' && (
          <group>
            <mesh position={[-0.03, -0.06, 0]}>
              <sphereGeometry args={[0.065, 10, 10]} />
              <meshStandardMaterial color={def.color} emissive={def.color} emissiveIntensity={0.3} roughness={0.25} />
            </mesh>
            <mesh position={[0.02, 0.04, 0]}>
              <cylinderGeometry args={[0.016, 0.016, 0.22, 8]} />
              <meshStandardMaterial color={def.color} roughness={0.25} />
            </mesh>
            <mesh position={[0.07, 0.12, 0]} rotation={[0, 0, -0.4]}>
              <boxGeometry args={[0.1, 0.04, 0.03]} />
              <meshStandardMaterial color={def.color} roughness={0.25} />
            </mesh>
          </group>
        )}
        {charm === 'anchor' && (
          <group>
            <mesh>
              <cylinderGeometry args={[0.02, 0.02, 0.22, 8]} />
              <meshStandardMaterial color={def.color} metalness={0.75} roughness={0.25} />
            </mesh>
            <mesh position={[0, -0.06, 0]} rotation={[0, 0, Math.PI]}>
              <torusGeometry args={[0.09, 0.02, 6, 14, Math.PI]} />
              <meshStandardMaterial color={def.color} metalness={0.75} roughness={0.25} />
            </mesh>
          </group>
        )}
        {charm === 'crystal' && (
          <mesh>
            <octahedronGeometry args={[0.12, 0]} />
            <meshStandardMaterial
              color={def.color}
              emissive={def.color}
              emissiveIntensity={0.7}
              transparent
              opacity={0.85}
              roughness={0.12}
            />
          </mesh>
        )}
      </group>
    </group>
  );
};

interface InHandsSceneProps {
  config: Mp3CustomizationConfig;
  skinTone: string;
  editPulseSeq: number;
  screenAccent: string;
}

/** Animated Cozy Hands holding the 3D Pocket MP3 Player + Holder + Charm + Matching Headphones */
const InHandsMp3Actor: React.FC<InHandsSceneProps> = ({
  config,
  skinTone,
  editPulseSeq,
  screenAccent,
}) => {
  const stageRef = useRef<THREE.Group>(null);
  const rightThumbRef = useRef<THREE.Group>(null);
  const eqBarsRef = useRef<THREE.Group>(null);
  const pulseTimerRef = useRef(0);

  useEffect(() => {
    pulseTimerRef.current = 1.0;
  }, [editPulseSeq]);

  const shellFinish = useMemo(
    () => MP3_SHELL_FINISHES.find((f) => f.id === config.shellFinish) ?? MP3_SHELL_FINISHES[0],
    [config.shellFinish]
  );
  const holderTexMeta = useMemo(
    () => MP3_HOLDER_TEXTURES.find((t) => t.id === config.holderTexture) ?? MP3_HOLDER_TEXTURES[0],
    [config.holderTexture]
  );

  const holderTexture = useMemo(
    () => buildHolderTexture(config.holderTexture, config.holderColor),
    [config.holderTexture, config.holderColor]
  );

  useEffect(() => {
    return () => {
      holderTexture?.dispose();
    };
  }, [holderTexture]);

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = clock.elapsedTime;
    if (pulseTimerRef.current > 0) {
      pulseTimerRef.current = Math.max(0, pulseTimerRef.current - dt * 3.2);
    }
    const p = pulseTimerRef.current;

    if (stageRef.current) {
      // Cozy breathing hover + celebratory inspect tilt whenever user picks an accessory!
      stageRef.current.position.y = Math.sin(t * 1.8) * 0.06 + Math.sin(p * Math.PI) * 0.08;
      stageRef.current.rotation.y = Math.sin(t * 0.85) * 0.2 + Math.sin(p * Math.PI) * 0.22;
      stageRef.current.rotation.x = 0.08 + Math.cos(t * 1.1) * 0.05;
    }

    // Right thumb taps the click-wheel when editing!
    if (rightThumbRef.current) {
      rightThumbRef.current.position.z = 0.22 - Math.sin(p * Math.PI) * 0.08;
    }

    // Animate LCD equalizer bars
    if (eqBarsRef.current) {
      eqBarsRef.current.children.forEach((bar, i) => {
        const h = 0.35 + Math.abs(Math.sin(t * 5.2 + i * 0.7)) * 0.65;
        bar.scale.y = h;
      });
    }
  });

  return (
    <group>
      {/* Left/Center: Animated Cozy Hands holding the HearthPod MP3 */}
      <group ref={stageRef} position={[-0.45, -0.05, 0]}>
        {/* MP3 PLAYER BODY */}
        <mesh castShadow>
          <boxGeometry args={[1.18, 1.78, 0.24]} />
          <meshStandardMaterial
            color={config.shellColor}
            roughness={shellFinish.roughness}
            metalness={shellFinish.metalness}
            transparent={shellFinish.opacity < 1}
            opacity={shellFinish.opacity}
          />
        </mesh>

        {/* Backlit LCD Screen */}
        <mesh position={[0, 0.42, 0.125]}>
          <boxGeometry args={[0.92, 0.66, 0.02]} />
          <meshStandardMaterial color="#182420" roughness={0.18} metalness={0.2} />
        </mesh>
        <mesh position={[0, 0.42, 0.138]}>
          <planeGeometry args={[0.84, 0.56]} />
          <meshStandardMaterial
            color={screenAccent}
            emissive={screenAccent}
            emissiveIntensity={0.42}
            roughness={0.2}
          />
        </mesh>

        {/* Live Animated EQ Bars on LCD */}
        <group ref={eqBarsRef} position={[-0.28, 0.26, 0.145]}>
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <mesh key={i} position={[i * 0.095, 0.08, 0]}>
              <boxGeometry args={[0.055, 0.22, 0.01]} />
              <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={0.7} />
            </mesh>
          ))}
        </group>

        {/* Tactile Click Wheel */}
        <mesh position={[0, -0.34, 0.125]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.38, 0.38, 0.025, 28]} />
          <meshStandardMaterial color="#faf4ea" roughness={0.35} />
        </mesh>
        <mesh position={[0, -0.34, 0.138]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.14, 0.14, 0.028, 20]} />
          <meshStandardMaterial color={config.shellColor} roughness={0.45} />
        </mesh>

        {/* TEXTURED HOLDER SLEEVE / CASE BUMPER (for every holder except bare pocket) */}
        {config.holderStyle !== 'pocket' && (
          <group>
            {/* Wrap-around textured bumper frame */}
            <mesh position={[0, 0, -0.02]} castShadow>
              <boxGeometry args={[1.28, 1.88, 0.24]} />
              <meshStandardMaterial
                color={config.holderTexture === 'carbon_weave' ? '#ffffff' : config.holderColor}
                map={holderTexture ?? undefined}
                roughness={holderTexMeta.roughness}
                metalness={holderTexMeta.metalness}
                transparent={holderTexMeta.opacity < 1}
                opacity={holderTexMeta.opacity}
              />
            </mesh>

            {/* Holder-specific carry hardware */}
            {config.holderStyle === 'wrist_lanyard' && (
              <mesh position={[0.68, -0.82, -0.02]} rotation={[0.2, 0.3, -0.5]}>
                <torusGeometry args={[0.42, 0.045, 10, 24]} />
                <meshStandardMaterial
                  color={config.holderColor}
                  map={holderTexture ?? undefined}
                  roughness={holderTexMeta.roughness}
                />
              </mesh>
            )}
            {config.holderStyle === 'neck_strap' && (
              <mesh position={[0, 1.32, -0.04]} rotation={[0.15, 0, 0]}>
                <torusGeometry args={[0.62, 0.042, 10, 28, Math.PI * 1.15]} />
                <meshStandardMaterial
                  color={config.holderColor}
                  map={holderTexture ?? undefined}
                  roughness={holderTexMeta.roughness}
                />
              </mesh>
            )}
            {config.holderStyle === 'belt_clip' && (
              <mesh position={[0, 0.05, -0.22]}>
                <boxGeometry args={[0.48, 1.05, 0.16]} />
                <meshStandardMaterial color="#334155" metalness={0.75} roughness={0.3} />
              </mesh>
            )}
            {config.holderStyle === 'armband' && (
              <mesh position={[0, 0, -0.18]} rotation={[0, Math.PI / 2, 0]}>
                <torusGeometry args={[0.78, 0.16, 10, 24]} />
                <meshStandardMaterial
                  color={config.holderColor}
                  map={holderTexture ?? undefined}
                  roughness={holderTexMeta.roughness}
                />
              </mesh>
            )}
            {config.holderStyle === 'car_dash_mount' && (
              <group position={[0, 0, -0.24]}>
                <mesh rotation={[Math.PI / 2, 0, 0]}>
                  <cylinderGeometry args={[0.38, 0.42, 0.16, 20]} />
                  <meshStandardMaterial color="#1e293b" metalness={0.6} roughness={0.3} />
                </mesh>
                <mesh position={[0, 0, -0.14]} rotation={[Math.PI / 2, 0, 0]}>
                  <torusGeometry args={[0.26, 0.03, 8, 18]} />
                  <meshStandardMaterial color="#38bdf8" emissive="#38bdf8" emissiveIntensity={0.8} />
                </mesh>
              </group>
            )}
          </group>
        )}

        {/* DANGLING CHARM */}
        <DanglingCharm3D charm={config.charm} />

        {/* STYLIZED COZY LEFT & RIGHT HANDS CRADLING THE MP3 PLAYER */}
        {/* Left palm & curled fingers cradling left edge */}
        <group position={[-0.76, -0.28, -0.02]} rotation={[0, 0, 0.14]}>
          <mesh castShadow>
            <capsuleGeometry args={[0.24, 0.56, 8, 12]} />
            <meshStandardMaterial color={skinTone} roughness={0.72} />
          </mesh>
          {[-0.22, -0.04, 0.14, 0.32].map((fy, i) => (
            <mesh key={i} position={[0.16, fy, -0.16]} rotation={[0, 0, Math.PI / 2]}>
              <capsuleGeometry args={[0.075, 0.32, 6, 8]} />
              <meshStandardMaterial color={skinTone} roughness={0.72} />
            </mesh>
          ))}
        </group>

        {/* Right palm & animated thumb resting over the click-wheel */}
        <group position={[0.78, -0.42, 0.02]} rotation={[0, 0, -0.18]}>
          <mesh castShadow>
            <capsuleGeometry args={[0.23, 0.52, 8, 12]} />
            <meshStandardMaterial color={skinTone} roughness={0.72} />
          </mesh>
          <group ref={rightThumbRef} position={[-0.36, 0.14, 0.22]} rotation={[0.25, -0.3, 0.95]}>
            <mesh castShadow>
              <capsuleGeometry args={[0.095, 0.36, 8, 10]} />
              <meshStandardMaterial color={skinTone} roughness={0.72} />
            </mesh>
          </group>
        </group>
      </group>

      {/* Right Side: Live Rotating 3D Headphone Preview */}
      <group position={[1.45, -0.15, 0]} rotation={[0.12, -0.45, 0]}>
        <Mp3Headphones3D
          style={config.headphoneStyle}
          color={config.headphoneColor}
          animateBeat={true}
          scale={2.15}
        />
      </group>
    </group>
  );
};

export const Mp3Customizer3D: React.FC<InHandsSceneProps> = (props) => {
  return (
    <div className="w-full h-full min-h-[280px] rounded-2xl overflow-hidden bg-gradient-to-b from-[#f4ead9] via-[#ebe0cc] to-[#dfd0b8] border border-[#d6c3a8]">
      <Canvas camera={{ position: [0.35, 0.35, 4.1], fov: 38 }} dpr={[1, 1.5]}>
        <ambientLight intensity={0.85} />
        <directionalLight position={[4, 6, 5]} intensity={1.15} color="#fff7e8" />
        <directionalLight position={[-4, -2, 3]} intensity={0.45} color="#dbeafe" />
        <InHandsMp3Actor {...props} />
        <OrbitControls enablePan={false} minDistance={2.6} maxDistance={6.2} />
      </Canvas>
    </div>
  );
};
