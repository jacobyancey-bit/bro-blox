import React, { useMemo } from 'react';
import * as THREE from 'three';
import { textureLib } from '../../engine/proceduralTextures';
import { MaterialId } from '../../data/interactions';

/**
 * Building-material models at real sizes (feet):
 *  - 2×4 stud: 1.5" × 3.5" × 8' kiln-dried pine with real lumber grain
 *  - Drywall: 4' × 8' × ½" gypsum board, paper face + grey edges
 *  - Insulation: pink fiberglass roll with kraft paper facing
 *  - Joint compound: 4.5-gallon bucket; Primer: 1-gallon can; Drop cloth: canvas
 */

const STUD_W = 3.5 / 12; // 0.29 ft
const STUD_T = 1.5 / 12; // 0.125 ft
const STUD_L = 8;

function useLumberMaterial() {
  return useMemo(() => {
    const tex = textureLib.getLumberTexture().clone();
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1, 3);
    tex.needsUpdate = true;
    return new THREE.MeshStandardMaterial({ map: tex, color: '#f3dcb4', roughness: 0.78 });
  }, []);
}

/** One 2×4 stud lying along Z, centered */
export const Stud: React.FC<{ position?: [number, number, number]; rotation?: [number, number, number]; length?: number }> = ({
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  length = STUD_L,
}) => {
  const mat = useLumberMaterial();
  return (
    <group position={position} rotation={rotation}>
      <mesh material={mat} castShadow receiveShadow>
        <boxGeometry args={[STUD_W, STUD_T, length]} />
      </mesh>
      {/* Lumber grade stamp, like real studs */}
      <mesh position={[0, STUD_T / 2 + 0.002, length * 0.18]}>
        <planeGeometry args={[0.18, 0.5]} />
        <meshBasicMaterial color="#3d5a8a" transparent opacity={0.55} />
      </mesh>
    </group>
  );
};

/** Bundle of 2×4s (rows × layers), lying along Z, bottom at y=0 */
export const LumberBundle: React.FC<{ rows?: number; layers?: number }> = ({ rows = 3, layers = 2 }) => {
  const studs: [number, number, number][] = [];
  for (let l = 0; l < layers; l++) {
    for (let r = 0; r < rows; r++) {
      studs.push([(r - (rows - 1) / 2) * (STUD_W + 0.01), STUD_T / 2 + l * (STUD_T + 0.005), 0]);
    }
  }
  return (
    <group>
      {studs.map((p, i) => (
        <Stud key={i} position={p} />
      ))}
      {/* Steel banding strap */}
      {[-2.5, 2.5].map((z) => (
        <mesh key={z} position={[0, (layers * STUD_T) / 2, z]}>
          <boxGeometry args={[rows * (STUD_W + 0.01) + 0.03, layers * STUD_T + 0.03, 0.06]} />
          <meshStandardMaterial color="#59606b" metalness={0.6} roughness={0.4} />
        </mesh>
      ))}
    </group>
  );
};

/** 4'×8' drywall sheet lying flat (along Z), bottom at y=0 */
export const DrywallSheet: React.FC<{ y?: number }> = ({ y = 0 }) => (
  <group position={[0, y, 0]}>
    <mesh position={[0, 0.021, 0]} castShadow receiveShadow>
      <boxGeometry args={[4, 0.042, 8]} />
      <meshStandardMaterial color="#ece8df" roughness={0.95} />
    </mesh>
    {/* Grey back paper peeking at the edge */}
    <mesh position={[0, 0.003, 0]}>
      <boxGeometry args={[4.01, 0.006, 8.01]} />
      <meshStandardMaterial color="#b7b2aa" roughness={1} />
    </mesh>
  </group>
);

/** Pink fiberglass insulation roll, axis along X, resting on y=0 */
export const InsulationRoll: React.FC = () => (
  <group position={[0, 0.55, 0]} rotation={[0, 0, Math.PI / 2]}>
    <mesh castShadow receiveShadow>
      <cylinderGeometry args={[0.55, 0.55, 1.3, 20]} />
      <meshStandardMaterial color="#f4a7bd" roughness={1} />
    </mesh>
    {/* Kraft paper facing wrap */}
    <mesh>
      <cylinderGeometry args={[0.565, 0.565, 0.9, 20, 1, true]} />
      <meshStandardMaterial color="#c79a62" roughness={0.9} side={THREE.DoubleSide} />
    </mesh>
    {/* Spiral end */}
    {[-0.651, 0.651].map((y) => (
      <mesh key={y} position={[0, y, 0]} rotation={[y > 0 ? -Math.PI / 2 : Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.08, 0.53, 20]} />
        <meshStandardMaterial color="#ea8fa9" roughness={1} side={THREE.DoubleSide} />
      </mesh>
    ))}
  </group>
);

/** Joint compound bucket (white, blue lid) or primer can (shorter, green label) */
export const Bucket: React.FC<{ kind: 'mud' | 'primer' }> = ({ kind }) => {
  const isMud = kind === 'mud';
  const h = isMud ? 0.95 : 0.6;
  const r = isMud ? 0.42 : 0.3;
  return (
    <group>
      <mesh position={[0, h / 2, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[r, r * 0.9, h, 18]} />
        <meshStandardMaterial color={isMud ? '#f4f2ec' : '#c9ccd1'} roughness={isMud ? 0.6 : 0.35} metalness={isMud ? 0 : 0.6} />
      </mesh>
      <mesh position={[0, h + 0.03, 0]}>
        <cylinderGeometry args={[r + 0.02, r + 0.02, 0.06, 18]} />
        <meshStandardMaterial color={isMud ? '#3b6fb6' : '#b8bcc2'} roughness={0.5} metalness={isMud ? 0 : 0.6} />
      </mesh>
      {/* Label band */}
      <mesh position={[0, h * 0.5, 0]}>
        <cylinderGeometry args={[r + 0.005, r * 0.95 + 0.005, h * 0.35, 18, 1, true]} />
        <meshStandardMaterial color={isMud ? '#3b6fb6' : '#5c9c6e'} roughness={0.6} side={THREE.DoubleSide} />
      </mesh>
      {/* Wire handle */}
      <mesh position={[0, h + 0.12, 0]} rotation={[0, 0, 0]}>
        <torusGeometry args={[r * 0.95, 0.02, 6, 20, Math.PI]} />
        <meshStandardMaterial color="#6b7280" metalness={0.7} roughness={0.3} />
      </mesh>
    </group>
  );
};

/** Folded canvas drop cloth */
export const DropClothFolded: React.FC = () => (
  <group>
    {[0, 1, 2].map((i) => (
      <mesh key={i} position={[0, 0.05 + i * 0.09, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.3 - i * 0.02, 0.085, 0.95 - i * 0.02]} />
        <meshStandardMaterial color={i % 2 ? '#d9cbb0' : '#e3d6bd'} roughness={1} />
      </mesh>
    ))}
  </group>
);

/** 6'×9' canvas drop cloth spread on the floor, with a few paint speckles */
export const DropClothSpread: React.FC = () => {
  const speckles = useMemo(
    () =>
      Array.from({ length: 14 }, (_, i) => ({
        x: Math.sin(i * 12.9898) * 2.6,
        z: Math.cos(i * 78.233) * 4.0,
        r: 0.05 + ((i * 37) % 10) * 0.012,
        c: ['#9db59b', '#d98a6c', '#a9c5d9', '#f2d388'][i % 4],
      })),
    []
  );
  return (
    <group>
      <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[6, 9]} />
        <meshStandardMaterial color="#e6dac2" roughness={1} />
      </mesh>
      {speckles.map((s, i) => (
        <mesh key={i} position={[s.x, 0.025, s.z]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[s.r, 10]} />
          <meshStandardMaterial color={s.c} roughness={0.8} />
        </mesh>
      ))}
    </group>
  );
};

/** 4'×8' OSB structural sheathing sheet lying flat, bottom at y=0 */
export const OsbSheet: React.FC<{ y?: number }> = ({ y = 0 }) => {
  const osbTex = useMemo(() => textureLib.getOsbTexture(), []);
  return (
    <group position={[0, y, 0]}>
      <mesh position={[0, 0.025, 0]} castShadow receiveShadow>
        <boxGeometry args={[4, 0.05, 8]} />
        <meshStandardMaterial map={osbTex} roughness={0.88} />
      </mesh>
    </group>
  );
};

/** Bundle of beveled clapboard exterior siding planks, bottom at y=0 */
export const SidingBundle: React.FC = () => (
  <group>
    <mesh position={[0, 0.22, 0]} castShadow receiveShadow>
      <boxGeometry args={[1.1, 0.44, 7.6]} />
      <meshStandardMaterial color="#8ba88e" roughness={0.74} />
    </mesh>
    {[-2.2, 2.2].map((z) => (
      <mesh key={z} position={[0, 0.22, z]}>
        <boxGeometry args={[1.14, 0.46, 0.08]} />
        <meshStandardMaterial color="#475569" metalness={0.5} roughness={0.4} />
      </mesh>
    ))}
  </group>
);

/** Heavy architectural roof shingle bundle in contractor wrapper, bottom at y=0 */
export const ShingleBundle: React.FC = () => {
  const shingleTex = useMemo(() => textureLib.getShingleTexture(), []);
  return (
    <group>
      <mesh position={[0, 0.28, 0]} castShadow receiveShadow>
        <boxGeometry args={[3.2, 0.56, 1.4]} />
        <meshStandardMaterial map={shingleTex} color="#6b564a" roughness={0.88} />
      </mesh>
      <mesh position={[0, 0.29, 0]}>
        <boxGeometry args={[1.2, 0.58, 1.44]} />
        <meshStandardMaterial color="#f5e6cc" roughness={0.7} />
      </mesh>
    </group>
  );
};

/** Folded heavy-duty blue waterproof contractor tarp, bottom at y=0 */
export const BlueTarpRoll: React.FC = () => (
  <group>
    <mesh position={[0, 0.22, 0]} castShadow receiveShadow>
      <boxGeometry args={[1.7, 0.44, 1.3]} />
      <meshStandardMaterial color="#2563eb" roughness={0.42} />
    </mesh>
    <mesh position={[0, 0.23, 0]}>
      <boxGeometry args={[1.74, 0.1, 0.14]} />
      <meshStandardMaterial color="#1e3a8a" roughness={0.5} />
    </mesh>
  </group>
);

/** Any material as it sits on the ground */
export const GroundMaterial: React.FC<{ material: MaterialId; spread?: boolean }> = ({ material, spread }) => {
  switch (material) {
    case 'lumber':
      return <LumberBundle rows={3} layers={2} />;
    case 'sheathing':
      return <OsbSheet />;
    case 'siding':
      return <SidingBundle />;
    case 'shingles':
      return <ShingleBundle />;
    case 'tarp':
      return <BlueTarpRoll />;
    case 'drywall':
      return <DrywallSheet />;
    case 'insulation':
      return <InsulationRoll />;
    case 'mud':
      return <Bucket kind="mud" />;
    case 'primer':
      return <Bucket kind="primer" />;
    case 'dropcloth':
      return spread ? <DropClothSpread /> : <DropClothFolded />;
    default:
      return null;
  }
};

/**
 * Material held by the avatar (avatar-local coords: +Z forward, feet at y=0).
 * Matches CozyAvatar's 'carry' pose (arms forward) — studs rest on the right shoulder.
 */
export const CarriedMaterial: React.FC<{ material: MaterialId }> = ({ material }) => {
  switch (material) {
    case 'lumber':
      // Three 8' studs balanced on the right shoulder, sticking out front & back
      return (
        <group position={[0.62, 3.42, 0.9]}>
          <LumberBundle rows={3} layers={1} />
        </group>
      );
    case 'sheathing':
      return (
        <group position={[0.98, 2.05, 0.6]} rotation={[0, 0, Math.PI / 2]}>
          <OsbSheet y={-0.025} />
        </group>
      );
    case 'siding':
      return (
        <group position={[0.62, 3.25, 0.8]}>
          <SidingBundle />
        </group>
      );
    case 'shingles':
      return (
        <group position={[0, 2.25, 0.95]}>
          <ShingleBundle />
        </group>
      );
    case 'tarp':
      return (
        <group position={[0, 2.25, 0.88]}>
          <BlueTarpRoll />
        </group>
      );
    case 'drywall':
      // Sheet carried on its long edge at the right side, like real drywallers do
      return (
        <group position={[0.98, 2.05, 0.6]} rotation={[0, 0, Math.PI / 2]}>
          <group position={[0, 0, 0]}>
            <DrywallSheet y={-0.021} />
          </group>
        </group>
      );
    case 'insulation':
      return (
        <group position={[0, 1.95, 0.95]}>
          <InsulationRoll />
        </group>
      );
    case 'mud':
      return (
        <group position={[0.95, 0.75, 0.25]}>
          <Bucket kind="mud" />
        </group>
      );
    case 'primer':
      return (
        <group position={[0.95, 0.95, 0.25]}>
          <Bucket kind="primer" />
        </group>
      );
    case 'dropcloth':
      return (
        <group position={[0, 2.25, 0.85]}>
          <DropClothFolded />
        </group>
      );
    default:
      return null;
  }
};

/** Wooden shipping pallet (lumber-textured), 9' wide × 8' long, top at ~0.45 ft */
export const WoodPallet: React.FC = () => {
  const mat = useLumberMaterial();
  return (
    <group>
      {[-3.8, 0, 3.8].map((x) => (
        <mesh key={`r${x}`} material={mat} position={[x, 0.17, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.3, 0.33, 8]} />
        </mesh>
      ))}
      {Array.from({ length: 9 }, (_, i) => -3.6 + i * 0.9).map((z) => (
        <mesh key={`t${z}`} material={mat} position={[0, 0.39, z]} castShadow receiveShadow>
          <boxGeometry args={[9, 0.1, 0.6]} />
        </mesh>
      ))}
    </group>
  );
};

/** Box delivery truck facing +X (about 18' long), wheels on y=0 */
export const DeliveryTruck: React.FC<{ wheelSpin?: number }> = ({ wheelSpin = 0 }) => (
  <group>
    {/* Cargo box */}
    <mesh position={[-2.2, 5.0, 0]} castShadow receiveShadow>
      <boxGeometry args={[11.5, 7.2, 7.4]} />
      <meshStandardMaterial color="#fbf7ef" roughness={0.55} />
    </mesh>
    {/* Brand stripe on both sides */}
    {[3.72, -3.72].map((z) => (
      <mesh key={z} position={[-2.2, 4.2, z]}>
        <boxGeometry args={[11.4, 1.3, 0.04]} />
        <meshStandardMaterial color="#c8714e" roughness={0.5} />
      </mesh>
    ))}
    {[3.73, -3.73].map((z) => (
      <mesh key={`g${z}`} position={[-2.2, 5.4, z]}>
        <boxGeometry args={[11.4, 0.35, 0.04]} />
        <meshStandardMaterial color="#5c7c66" roughness={0.5} />
      </mesh>
    ))}
    {/* Cab */}
    <mesh position={[5.4, 3.3, 0]} castShadow>
      <boxGeometry args={[3.8, 4.6, 7.0]} />
      <meshStandardMaterial color="#5c7c66" roughness={0.45} />
    </mesh>
    {/* Windshield */}
    <mesh position={[7.32, 4.2, 0]}>
      <boxGeometry args={[0.05, 1.9, 6.2]} />
      <meshStandardMaterial color="#a9c5d9" roughness={0.1} metalness={0.3} />
    </mesh>
    {/* Bumper & headlights */}
    <mesh position={[7.4, 1.3, 0]}>
      <boxGeometry args={[0.3, 0.6, 7.2]} />
      <meshStandardMaterial color="#4b5563" roughness={0.5} metalness={0.4} />
    </mesh>
    {[2.6, -2.6].map((z) => (
      <mesh key={`h${z}`} position={[7.36, 2.2, z]}>
        <boxGeometry args={[0.1, 0.5, 0.8]} />
        <meshStandardMaterial color="#fff6d6" emissive="#fff1b8" emissiveIntensity={0.6} />
      </mesh>
    ))}
    {/* Chassis */}
    <mesh position={[0, 1.15, 0]}>
      <boxGeometry args={[15.5, 0.6, 6.4]} />
      <meshStandardMaterial color="#374151" roughness={0.7} />
    </mesh>
    {/* Wheels */}
    {[
      [5.2, 3.3],
      [5.2, -3.3],
      [-4.8, 3.3],
      [-4.8, -3.3],
      [-6.6, 3.3],
      [-6.6, -3.3],
    ].map(([x, z]) => (
      <group key={`${x}${z}`} position={[x, 1.05, z]} rotation={[Math.PI / 2, 0, 0]}>
        <mesh rotation={[0, wheelSpin, 0]} castShadow>
          <cylinderGeometry args={[1.05, 1.05, 0.7, 16]} />
          <meshStandardMaterial color="#1f2328" roughness={0.9} />
        </mesh>
        <mesh>
          <cylinderGeometry args={[0.5, 0.5, 0.72, 12]} />
          <meshStandardMaterial color="#c9ccd1" metalness={0.6} roughness={0.3} />
        </mesh>
      </group>
    ))}
  </group>
);
