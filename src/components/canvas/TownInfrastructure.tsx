import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import {
  COZY_PALETTE,
  CozyStonePlanter,
  CozyWalkwayBollard,
  InstancedFencePosts,
} from './CozyDesignKit';
import { useGameStore } from '../../store/useGameStore';
import { getPbrSlot, loadNormalizedObjWithMtl } from '../../engine/assetLoader';

let cachedStopTexture: THREE.CanvasTexture | null = null;

function getStopSignTexture(): THREE.CanvasTexture {
  if (cachedStopTexture) return cachedStopTexture;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 256, 256);
    const cx = 128;
    const cy = 128;
    const drawOctagon = (r: number, fill: string) => {
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4 + Math.PI / 8;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    };
    drawOctagon(124, '#ffffff');
    drawOctagon(112, '#dc2626');
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 72px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('STOP', cx, cy + 4);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedStopTexture = tex;
  return tex;
}

/**
 * Crisp 3D Octagonal Neighborhood Stop Sign on a galvanized steel post.
 */
export const StopSign: React.FC<{
  position: [number, number, number];
  rotationY?: number;
}> = ({ position, rotationY = 0 }) => {
  const tex = useMemo(() => getStopSignTexture(), []);
  const [packSign, setPackSign] = useState<THREE.Group | null>(null);
  useEffect(() => {
    let active = true;
    loadNormalizedObjWithMtl(
      '/packs/street/Sign_Stop.obj',
      '/packs/street/Sign_Stop.mtl',
      8.4
    ).then((loaded) => {
      if (active && loaded) setPackSign(loaded.clone(true));
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <group position={position} rotation={[0, rotationY, 0]} userData={{ noGlow: true }}>
      {packSign ? (
        <primitive object={packSign} />
      ) : (
        <>
          {/* Fallback galvanized steel post & octagonal STOP sign */}
          <mesh position={[0, 4.2, 0]}>
            <cylinderGeometry args={[0.12, 0.14, 8.4, 8]} />
            <meshStandardMaterial color="#94a3b8" roughness={0.45} metalness={0.5} />
          </mesh>
          <mesh position={[0, 7.6, 0.06]} rotation={[Math.PI / 2, Math.PI / 8, 0]}>
            <cylinderGeometry args={[1.35, 1.35, 0.1, 8]} />
            <meshStandardMaterial color="#cbd5e1" roughness={0.5} metalness={0.4} />
          </mesh>
          <mesh position={[0, 7.6, 0.13]}>
            <planeGeometry args={[2.55, 2.55]} />
            <meshStandardMaterial map={tex} transparent alphaTest={0.2} roughness={0.4} />
          </mesh>
        </>
      )}
    </group>
  );
};

/**
 * Animated 3-Color Town Traffic Light with cantilevered mast arm.
 * Automatically replaces Stop Signs at busy intersections once town infrastructure grows!
 */
export const AnimatedTrafficLight: React.FC<{
  position: [number, number, number];
  rotationY?: number;
  phaseOffset?: number;
}> = ({ position, rotationY = 0, phaseOffset = 0 }) => {
  const redRef = useRef<THREE.MeshStandardMaterial>(null);
  const yellowRef = useRef<THREE.MeshStandardMaterial>(null);
  const greenRef = useRef<THREE.MeshStandardMaterial>(null);
  const clockRef = useRef(phaseOffset);

  useFrame((_, delta) => {
    clockRef.current = (clockRef.current + Math.min(delta, 0.1)) % 14;
    const t = clockRef.current;
    // 0..6s Green, 6..8s Yellow, 8..14s Red
    const isGreen = t < 6;
    const isYellow = t >= 6 && t < 8;
    const isRed = t >= 8;

    if (redRef.current) redRef.current.emissiveIntensity = isRed ? 2.2 : 0.08;
    if (yellowRef.current) yellowRef.current.emissiveIntensity = isYellow ? 2.2 : 0.08;
    if (greenRef.current) greenRef.current.emissiveIntensity = isGreen ? 2.2 : 0.08;
  });

  return (
    <group position={position} rotation={[0, rotationY, 0]} userData={{ noGlow: true }}>
      {/* Base pedestal */}
      <mesh position={[0, 0.5, 0]} castShadow>
        <cylinderGeometry args={[0.45, 0.55, 1.0, 10]} />
        <meshStandardMaterial color="#334155" roughness={0.6} metalness={0.4} />
      </mesh>
      {/* Main vertical mast */}
      <mesh position={[0, 7.6, 0]} castShadow>
        <cylinderGeometry args={[0.24, 0.34, 14.4, 10]} />
        <meshStandardMaterial color="#3b4252" roughness={0.5} metalness={0.5} />
      </mesh>
      {/* Cantilever arm extending over the road */}
      <mesh position={[4.2, 14.2, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.16, 0.24, 8.6, 10]} />
        <meshStandardMaterial color="#3b4252" roughness={0.5} metalness={0.5} />
      </mesh>
      {/* Signal housing hanging from cantilever arm */}
      <group position={[6.2, 13.0, 0]}>
        <mesh castShadow>
          <boxGeometry args={[1.15, 3.1, 0.95]} />
          <meshStandardMaterial color="#1e293b" roughness={0.55} />
        </mesh>
        {/* Red lens */}
        <mesh position={[0, 0.85, 0.49]}>
          <circleGeometry args={[0.32, 14]} />
          <meshStandardMaterial ref={redRef} color="#ef4444" emissive="#ef4444" emissiveIntensity={0.08} />
        </mesh>
        {/* Yellow lens */}
        <mesh position={[0, 0, 0.49]}>
          <circleGeometry args={[0.32, 14]} />
          <meshStandardMaterial ref={yellowRef} color="#f59e0b" emissive="#f59e0b" emissiveIntensity={0.08} />
        </mesh>
        {/* Green lens */}
        <mesh position={[0, -0.85, 0.49]}>
          <circleGeometry args={[0.32, 14]} />
          <meshStandardMaterial ref={greenRef} color="#22c55e" emissive="#22c55e" emissiveIntensity={2.2} />
        </mesh>
      </group>
    </group>
  );
};

/**
 * Painted white zebra crosswalk stripes across a 24'-wide street (1 GPU InstancedMesh draw call!).
 */
const CROSSWALK_OFFSETS = [-8.5, -5.1, -1.7, 1.7, 5.1, 8.5];

export const CrosswalkStripes: React.FC<{
  position: [number, number, number];
  rotationY?: number;
}> = ({ position, rotationY = 0 }) => {
  const instRef = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    if (!instRef.current) return;
    const dummy = new THREE.Object3D();
    CROSSWALK_OFFSETS.forEach((offset, idx) => {
      dummy.position.set(0, 0, offset);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      instRef.current!.setMatrixAt(idx, dummy.matrix);
    });
    instRef.current.instanceMatrix.needsUpdate = true;
  }, []);

  return (
    <group position={position} rotation={[0, rotationY, 0]} userData={{ noGlow: true }}>
      <instancedMesh ref={instRef} args={[undefined, undefined, CROSSWALK_OFFSETS.length]} raycast={() => null}>
        <planeGeometry args={[5.5, 1.8]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.85} />
      </instancedMesh>
    </group>
  );
};

/**
 * Proper centered Front Walkway, East Service Walkway (to Supply Pallet & Driveway),
 * and cozy cedar perimeter fence framing the 3x Home Lot (76' x 62').
 */
export const LotWalkwaysAndFence: React.FC = () => {
  const timeOfDay = useGameStore((s) => s.timeOfDay);
  const isNight = timeOfDay === 'night' || timeOfDay === 'sunset';
  const pbrCobble = getPbrSlot('cobblestone');

  const allPostPositions = useMemo<[number, number, number][]>(() => {
    const pts: [number, number, number][] = [];
    const backPosts = [-37, -29.6, -22.2, -14.8, -7.4, 0, 7.4, 14.8, 22.2, 29.6, 37];
    const sidePosts = [-23, -15.5, -8, -0.5, 7, 14.5, 22, 28];
    for (const x of backPosts) pts.push([x, 1.6, -30.5]);
    for (const z of sidePosts) {
      pts.push([-37.5, 1.6, z]);
      pts.push([37.5, 1.6, z]);
    }
    return pts;
  }, []);

  const jointsInstRef = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    if (!jointsInstRef.current) return;
    const dummy = new THREE.Object3D();
    [13, 16.5, 20, 23.5, 27].forEach((z, idx) => {
      dummy.position.set(0, -0.34, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      jointsInstRef.current!.setMatrixAt(idx, dummy.matrix);
    });
    jointsInstRef.current.instanceMatrix.needsUpdate = true;
  }, []);

  return (
    <group userData={{ noGlow: true }}>
      {/* Centered 5'-Wide Front Cobblestone & Paver Walkway (porch z=10 to front sidewalk z=32) */}
      <mesh position={[0, -0.41, 21]} receiveShadow>
        <boxGeometry args={[5.2, 0.13, 21]} />
        <meshStandardMaterial
          map={pbrCobble?.map}
          normalMap={pbrCobble?.normalMap}
          roughnessMap={pbrCobble?.roughnessMap}
          color={COZY_PALETTE.limestone}
          roughness={0.88}
        />
      </mesh>
      {/* Subtle stone expansion joints along the front walkway (1 GPU InstancedMesh draw call!) */}
      <instancedMesh ref={jointsInstRef} args={[undefined, undefined, 5]} raycast={() => null}>
        <boxGeometry args={[5.25, 0.02, 0.12]} />
        <meshStandardMaterial color={COZY_PALETTE.limestoneTrim} roughness={0.95} />
      </instancedMesh>

      {/* Reusable Cozy Design Kit accents framing the centered walkway */}
      <CozyStonePlanter position={[-4.2, -0.45, 28.0]} bloomColor={COZY_PALETTE.bloomCoral} />
      <CozyStonePlanter position={[4.2, -0.45, 28.0]} bloomColor={COZY_PALETTE.bloomLavender} />
      <CozyWalkwayBollard position={[-3.4, -0.45, 19.5]} isNight={isNight} />
      <CozyWalkwayBollard position={[3.4, -0.45, 19.5]} isNight={isNight} />

      {/* East Service Walkway connecting Front Walkway (x=2.6) to Driveway & Supply Pallet (x=24) */}
      <mesh position={[12.5, -0.42, 13.5]} receiveShadow>
        <boxGeometry args={[20.5, 0.11, 3.6]} />
        <meshStandardMaterial color="#d8d1c5" roughness={0.9} />
      </mesh>

      {/* Cozy Cedar Split-Rail Perimeter Fence (Back + West + East rails + 1-draw-call Instanced Posts!) */}
      <mesh position={[0, 1.35, -30.5]} castShadow>
        <boxGeometry args={[75, 0.22, 0.14]} />
        <meshStandardMaterial color={COZY_PALETTE.cedarWood} roughness={0.85} />
      </mesh>
      <mesh position={[0, 2.55, -30.5]} castShadow>
        <boxGeometry args={[75, 0.22, 0.14]} />
        <meshStandardMaterial color={COZY_PALETTE.cedarWood} roughness={0.85} />
      </mesh>

      {[-37.5, 37.5].map((x) => (
        <group key={`side-${x}`}>
          <mesh position={[x, 1.35, -1.25]} castShadow>
            <boxGeometry args={[0.14, 0.22, 58.5]} />
            <meshStandardMaterial color={COZY_PALETTE.cedarWood} roughness={0.85} />
          </mesh>
          <mesh position={[x, 2.55, -1.25]} castShadow>
            <boxGeometry args={[0.14, 0.22, 58.5]} />
            <meshStandardMaterial color={COZY_PALETTE.cedarWood} roughness={0.85} />
          </mesh>
        </group>
      ))}

      <InstancedFencePosts positions={allPostPositions} />
    </group>
  );
};
