import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import { loadNormalizedObjWithMtl } from '../../engine/assetLoader';
import { useGameStore } from '../../store/useGameStore';
import { useEconomyStore } from '../../store/useEconomyStore';
import { useClockStore } from '../../store/useClockStore';
import { SEASON_CONFIGS } from '../../data/seasons';
import { NEIGHBORHOOD_JOBS, NEIGHBORHOOD_LANDMARKS } from '../../data/jobs';
import { TOWN_LAYOUT } from '../../data/townLayout';
import { FLAT_PADS } from '../../world/terrain';
import {
  ACTIVE_WORLD_SQUARE,
  HOME_SQUARE_INCLUDED,
  IS_SQUARE_MODE,
  SQUARE_SIZE_FT,
  SQUARE_STREAM_ACTIVE,
  squareWorldBounds,
} from '../../world/worldSquare';
import { getWorldSquareData } from '../../world/squares';
import { useSquareStreamStore } from '../../store/useSquareStreamStore';
import { StreamRoads } from './StreamRoads';
import { PackModel } from './PackModel';
import { AnimatedPackAvatar } from './AnimatedPackAvatar';
import { FurnitureGeometry } from './FurnitureGeometry';
import {
  AnimatedTrafficLight,
  CrosswalkStripes,
  LotWalkwaysAndFence,
  StopSign,
} from './TownInfrastructure';

/** Distance-culled Html label so off-screen/distant town signs don't thrash DOM layout while orbiting */
const NearHtml: React.FC<{
  position: [number, number, number];
  center?: boolean;
  distanceFactor?: number;
  maxDist?: number;
  children: React.ReactNode;
}> = ({ position, center = true, distanceFactor = 45, maxDist = 115, children }) => {
  const anchorRef = useRef<THREE.Group>(null);
  const worldPos = useRef(new THREE.Vector3());
  const lastCheck = useRef(0);
  const [visible, setVisible] = useState(true);

  useFrame(({ camera, clock }) => {
    if (clock.elapsedTime - lastCheck.current < 0.35 || !anchorRef.current) return;
    lastCheck.current = clock.elapsedTime;
    anchorRef.current.getWorldPosition(worldPos.current);
    const next = camera.position.distanceTo(worldPos.current) <= maxDist;
    if (next !== visible) setVisible(next);
  });

  return (
    <group ref={anchorRef} position={position}>
      {visible && (
        <Html center={center} distanceFactor={distanceFactor} style={{ pointerEvents: 'none' }}>
          {children}
        </Html>
      )}
    </group>
  );
};

const StreetLamp: React.FC<{ position: [number, number, number]; isNight: boolean }> = ({
  position,
  isNight,
}) => {
  const [lampObj, setLampObj] = useState<THREE.Group | null>(null);
  useEffect(() => {
    let active = true;
    loadNormalizedObjWithMtl(
      '/packs/street/Streetlight_Single.obj',
      '/packs/street/Streetlight_Single.mtl',
      11.2
    ).then((loaded) => {
      if (active && loaded) setLampObj(loaded.clone(true));
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <group position={position} userData={{ noGlow: true }}>
      {lampObj ? (
        <primitive object={lampObj} />
      ) : (
        <>
          <mesh position={[0, 5.5, 0]}>
            <cylinderGeometry args={[0.16, 0.22, 11, 8]} />
            <meshStandardMaterial color="#3b4252" roughness={0.6} />
          </mesh>
          <mesh position={[0.7, 10.6, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.1, 0.1, 1.6, 8]} />
            <meshStandardMaterial color="#3b4252" roughness={0.6} />
          </mesh>
        </>
      )}
      <mesh position={[1.4, 10.3, 0]}>
        <sphereGeometry args={[0.36, 10, 10]} />
        <meshStandardMaterial
          color="#fff2c2"
          emissive="#ffd166"
          emissiveIntensity={isNight ? 1.8 : 0.2}
        />
      </mesh>
      {/* Keep light permanently mounted & fade intensity to avoid Three.js shader rebuild hitches */}
      <pointLight position={[1.4, 9.8, 0]} color="#ffd98a" intensity={isNight ? 18 : 0} distance={28} decay={2} />
    </group>
  );
};

const JobWaypointBeacon: React.FC = () => {
  const activeJob = useGameStore((s) => s.activeJob);
  const ringRef = useRef<THREE.Mesh>(null);

  useFrame((_, delta) => {
    if (ringRef.current) {
      ringRef.current.rotation.z += delta * 1.4;
    }
  });

  if (!activeJob || activeJob.id === 'home_painter') return null;
  const def = NEIGHBORHOOD_JOBS.find((j) => j.id === activeJob.id);
  if (!def) return null;

  const [bx, bz] = activeJob.stage === 1 ? def.pickupPos : def.dropoffPos;
  const label = activeJob.stage === 1 ? 'JOB PICKUP' : 'JOB DROP-OFF';

  return (
    <group position={[bx, 0, bz]} userData={{ noGlow: true }}>
      <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.08, 0]}>
        <ringGeometry args={[3.2, 4.2, 32]} />
        <meshStandardMaterial
          color={def.accentColor}
          emissive={def.accentColor}
          emissiveIntensity={1.2}
          transparent
          opacity={0.78}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh position={[0, 18, 0]}>
        <cylinderGeometry args={[0.8, 1.8, 36, 16, 1, true]} />
        <meshBasicMaterial
          color={def.accentColor}
          transparent
          opacity={0.18}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      <NearHtml position={[0, 8, 0]} center distanceFactor={36}>
        <div
          className="px-3 py-1 rounded-full text-white font-extrabold text-xs shadow-lg whitespace-nowrap border-2 border-white/80"
          style={{ backgroundColor: def.accentColor }}
        >
          ★ {label}
        </div>
      </NearHtml>
    </group>
  );
};

/** Visual Lot Parcel Outlines & Road Width Dimension Callouts (Toggled via F3!) */
const TownPlannerDebugOverlay: React.FC = () => {
  const showPhysicsDebug = useGameStore((s) => s.showPhysicsDebug);
  const unlockedStreets = useGameStore((s) => s.unlockedStreets);
  if (!showPhysicsDebug) return null;

  const parcels: { label: string; cx: number; cz: number; w: number; d: number; color: string }[] = [
    { label: "3× Home Lot (76' × 62' · 4,712 sq ft)", cx: 0, cz: 0, w: 76, d: 62, color: '#10b981' },
  ];
  if (unlockedStreets.east) {
    parcels.push({ label: "Lumberyard Lot (32' × 26')", cx: 76, cz: -16, w: 32, d: 26, color: '#f59e0b' });
  }
  if (unlockedStreets.west) {
    parcels.push({ label: "Bakery Cafe Lot (30' × 24')", cx: -76, cz: 74, w: 30, d: 24, color: '#ec4899' });
  }
  if (unlockedStreets.south) {
    parcels.push({ label: "Garden Shop Lot (28' × 22')", cx: 76, cz: 74, w: 28, d: 22, color: '#22c55e' });
  }
  if (unlockedStreets.farm) {
    parcels.push({ label: "Farmstead Meadow (36' × 32')", cx: 98, cz: 68, w: 36, d: 32, color: '#ef4444' });
  }

  return (
    <group userData={{ noGlow: true }}>
      {parcels.map((p) => (
        <group key={p.label} position={[p.cx, -0.32, p.cz]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[p.w, p.d]} />
            <meshBasicMaterial color={p.color} transparent opacity={0.14} side={THREE.DoubleSide} />
          </mesh>
          <lineSegments>
            <edgesGeometry args={[new THREE.BoxGeometry(p.w, 0.2, p.d)]} />
            <lineBasicMaterial color={p.color} />
          </lineSegments>
          <NearHtml position={[0, 1.5, -p.d / 2 + 2]} center distanceFactor={45}>
            <div
              className="text-white text-[10px] font-extrabold px-2 py-0.5 rounded-lg shadow whitespace-nowrap"
              style={{ backgroundColor: p.color }}
            >
              {p.label}
            </div>
          </NearHtml>
        </group>
      ))}

      <NearHtml position={[0, 1.2, 46]} center distanceFactor={42}>
        <div className="bg-sky-700/95 text-white text-[11px] font-extrabold px-2.5 py-1 rounded-lg shadow whitespace-nowrap border border-sky-300">
          ↔ Maple St: 24&apos;-0&quot; (Two 12&apos; Lanes)
        </div>
      </NearHtml>
      <NearHtml position={[0, 1.2, 32]} center distanceFactor={42}>
        <div className="bg-slate-700/90 text-white text-[10px] font-bold px-2 py-0.5 rounded-md whitespace-nowrap">
          Front Sidewalk: 5&apos;-0&quot;
        </div>
      </NearHtml>
      <NearHtml position={[24, 1.2, 21]} center distanceFactor={42}>
        <div className="bg-amber-700/90 text-white text-[10px] font-bold px-2 py-0.5 rounded-md whitespace-nowrap">
          Driveway: 14&apos; × 22&apos;
        </div>
      </NearHtml>
    </group>
  );
};

export const NeighborhoodWorld: React.FC = () => {
  const timeOfDay = useGameStore((s) => s.timeOfDay);
  const unlockedStreets = useGameStore((s) => s.unlockedStreets);
  const driveway = useGameStore((s) => s.driveway);
  const mode = useGameStore((s) => s.mode);
  const activeTool = useGameStore((s) => s.activeTool);
  const grabbedObject = useGameStore((s) => s.grabbedObject);
  const startGrabObject = useGameStore((s) => s.startGrabObject);
  const setHoveredPart = useGameStore((s) => s.setHoveredPart);
  // Phase 7 stream mode: the home lot only mounts while square (0, 0) is in the loaded 3 × 3 window.
  const homeLoaded = useSquareStreamStore((s) => s.loadedKeys.has('0,0'));
  const isNight = timeOfDay === 'night' || timeOfDay === 'sunset';
  const industries = useEconomyStore((s) => s.industries);
  const season = useClockStore((s) => s.season);
  const lotGrassColor = SEASON_CONFIGS[season].grassColor;

  const { lumberyard, cafe, gardenShop } = NEIGHBORHOOD_LANDMARKS;

  // Infrastructure progression: starts with neighborhood Stop Signs; upgrades to Animated Traffic Lights
  // once the town has 2+ streets expanded OR 3+ active industries!
  const unlockedStreetCount =
    (unlockedStreets.west ? 1 : 0) +
    (unlockedStreets.east ? 1 : 0) +
    (unlockedStreets.south ? 1 : 0) +
    (unlockedStreets.farm ? 1 : 0);
  const activeIndustryCount = Object.values(industries).filter((i) => i.unlocked).length;
  const hasTrafficLights = unlockedStreetCount >= 2 || activeIndustryCount >= 3;

  // Main street stretches cleanly as you add West or East streets (128 ft in ?square=0,0; in ?square=stream
  // each loaded square draws its own segment, see StreamRoads)
  const anyExpansion = !IS_SQUARE_MODE && unlockedStreetCount > 0;
  const mainStreetLen = IS_SQUARE_MODE
    ? SQUARE_SIZE_FT
    : anyExpansion
    ? TOWN_LAYOUT.MAPLE_ST.expandedLengthFt
    : TOWN_LAYOUT.MAPLE_ST.starterLengthFt;
  const mainStreetCenterX = IS_SQUARE_MODE
    ? 0
    : anyExpansion
    ? TOWN_LAYOUT.MAPLE_ST.expandedCenterX
    : TOWN_LAYOUT.MAPLE_ST.starterCenterX;
  const crossStreetLenFt = TOWN_LAYOUT.CROSS_STREETS.southEndZ - TOWN_LAYOUT.CROSS_STREETS.northEndZ;
  const crossStreetCenterZ = (TOWN_LAYOUT.CROSS_STREETS.southEndZ + TOWN_LAYOUT.CROSS_STREETS.northEndZ) / 2;
  const dashCount = IS_SQUARE_MODE ? 12 : anyExpansion ? 22 : 9;
  const dashStart = IS_SQUARE_MODE ? -55 : anyExpansion ? -102 : -40;

  // Stream mode with the home square out of the window: just the streamed roads.
  if (SQUARE_STREAM_ACTIVE && !homeLoaded) return <StreamRoads />;

  // Non-home single-square mode (e.g. ?square=1,0 or ?square=-1,0): render only the stitched Maple St road
  // and 5' sidewalk aligned to this square's exact edges, skipping (0,0)'s home lot fence & driveway.
  if (IS_SQUARE_MODE && !HOME_SQUARE_INCLUDED && ACTIVE_WORLD_SQUARE) {
    const sqBounds = squareWorldBounds(ACTIVE_WORLD_SQUARE);
    const sqData = getWorldSquareData(ACTIVE_WORLD_SQUARE);
    const hasMapleSt = sqData?.edges.some((e) => e.id === 'maple_st') ?? false;
    const hasSidewalk = sqData?.edges.some((e) => e.id === 'maple_st_sidewalk') ?? false;
    const sqDashStart = sqBounds.minX + 9;
    return (
      <group userData={{ noGlow: true }}>
        {hasMapleSt && (
          <>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[sqBounds.cx, -0.46, TOWN_LAYOUT.MAPLE_ST.centerZ]} receiveShadow>
              <planeGeometry args={[SQUARE_SIZE_FT, TOWN_LAYOUT.MAPLE_ST.widthFt]} />
              <meshStandardMaterial color="#585d66" roughness={0.92} />
            </mesh>
            {Array.from({ length: 12 }).map((_, i) => (
              <mesh
                key={`sq-dash-${i}`}
                rotation={[-Math.PI / 2, 0, 0]}
                position={[sqDashStart + i * 10, -0.43, TOWN_LAYOUT.MAPLE_ST.centerZ]}
              >
                <planeGeometry args={[5.2, 0.45]} />
                <meshStandardMaterial color="#f4d35e" roughness={0.8} />
              </mesh>
            ))}
          </>
        )}
        {hasSidewalk && (
          <mesh position={[sqBounds.cx, -0.4, TOWN_LAYOUT.SIDEWALK.centerZ]} receiveShadow>
            <boxGeometry args={[SQUARE_SIZE_FT, 0.14, TOWN_LAYOUT.SIDEWALK.widthFt]} />
            <meshStandardMaterial color="#d8d2c7" roughness={0.9} />
          </mesh>
        )}
      </group>
    );
  }

  return (
    <group userData={{ noGlow: true }}>
      {/* === RAPIER3D SOLID GROUND & PERIMETER FENCE COLLIDERS === */}
      <RigidBody type="fixed" colliders={false}>
        {/* Flat ground collider under the town core only (spec: building physics unchanged there).
            Everywhere else the terrain HeightfieldCollider is the ground, so the creek and cove
            are real dips instead of an invisible floor at pad height. */}
        <CuboidCollider
          args={[(FLAT_PADS.town.maxX - FLAT_PADS.town.minX) / 2, 0.5, (FLAT_PADS.town.maxZ - FLAT_PADS.town.minZ) / 2]}
          position={[(FLAT_PADS.town.maxX + FLAT_PADS.town.minX) / 2, -0.95, (FLAT_PADS.town.maxZ + FLAT_PADS.town.minZ) / 2]}
        />
        {/* Solid Cedar Perimeter Fence rails (back, west, east) so vehicles cannot drive through the fence */}
        <CuboidCollider args={[38, 2.5, 0.55]} position={[0, 2.0, -31]} />
        <CuboidCollider args={[0.55, 2.5, 31]} position={[-38, 2.0, 0]} />
        <CuboidCollider args={[0.55, 2.5, 31]} position={[38, 2.0, 0]} />
        {!IS_SQUARE_MODE && unlockedStreets.east && (
          <CuboidCollider args={[7.5, 3, 4.5]} position={[lumberyard.x + 4, 2.5, lumberyard.z - 5]} />
        )}
        {!IS_SQUARE_MODE && unlockedStreets.south && (
          <CuboidCollider args={[6.2, 4.2, 4.2]} position={[gardenShop.x + 2, 3.8, gardenShop.z - 3]} />
        )}
        {!IS_SQUARE_MODE && unlockedStreets.farm && (
          <CuboidCollider args={[8.5, 7.5, 7.5]} position={[104, 7.0, 80]} />
        )}
      </RigidBody>

      {/* === CENTERED 3× HOME LOT LAWN PAD (76' × 62' = 4,712 sq ft — synced to Season!) === */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.47, 0]} receiveShadow>
        <planeGeometry args={[76, 62]} />
        <meshStandardMaterial color={lotGrassColor} roughness={0.95} />
      </mesh>

      {/* Centered Front Walkway, East Service Walkway & Cozy Perimeter Fence */}
      <LotWalkwaysAndFence />

      {/* === STARTER STREET: MAPLE STREET (24' wide at z=46) + 5' FRONT SIDEWALK (z=32) === */}
      {SQUARE_STREAM_ACTIVE ? (
        <StreamRoads />
      ) : (
        <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[mainStreetCenterX, -0.46, 46]} receiveShadow>
        <planeGeometry args={[mainStreetLen, 24]} />
        <meshStandardMaterial color="#585d66" roughness={0.92} />
      </mesh>
      {Array.from({ length: dashCount }).map((_, i) => (
        <mesh key={`dash-${i}`} rotation={[-Math.PI / 2, 0, 0]} position={[dashStart + i * 10, -0.43, 46]}>
          <planeGeometry args={[5.2, 0.45]} />
          <meshStandardMaterial color="#f4d35e" roughness={0.8} />
        </mesh>
      ))}
      {/* 5'-Wide Front Sidewalk along your 3× Home Lot */}
      <mesh position={[mainStreetCenterX, -0.4, 32]} receiveShadow>
        <boxGeometry args={[mainStreetLen, 0.14, 5.0]} />
        <meshStandardMaterial color="#d8d2c7" roughness={0.9} />
      </mesh>
        </>
      )}
      {/* Painted White Crosswalks framing the Starter Lot Block */}
      <CrosswalkStripes position={[-38, -0.42, 46]} />
      <CrosswalkStripes position={[38, -0.42, 46]} />

      {/* Town Intersections: Stop Signs at start → Animated Traffic Lights once town infrastructure grows!
          (In ?square= mode, starter Stop Signs are data-driven via SQ_* / SquarePropsLayer.) */}
      {!IS_SQUARE_MODE &&
        (hasTrafficLights ? (
          <>
            <AnimatedTrafficLight position={[-36.5, -0.45, 33.5]} rotationY={-Math.PI / 2} phaseOffset={0} />
            <AnimatedTrafficLight position={[36.5, -0.45, 33.5]} rotationY={Math.PI / 2} phaseOffset={7} />
          </>
        ) : (
          <>
            <StopSign position={[-36.5, -0.45, 33.5]} rotationY={Math.PI / 2} />
            <StopSign position={[36.5, -0.45, 33.5]} rotationY={-Math.PI / 2} />
          </>
        ))}
      {/* Draggable 14'-Wide Home Concrete Driveway (Click to grab & snap to Road or Sidewalk!) */}
      <group
        position={[driveway.x, -0.42, driveway.z]}
        rotation={[0, driveway.rotationY, 0]}
        userData={{ glowGroup: true }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHoveredPart({
            specId: 'foundation_slab',
            customTitle: 'Home Concrete Driveway',
            detailNote:
              `Home Concrete Driveway (${driveway.widthFt}'×${driveway.lengthFt}') — Click in Architect Mode to grab & drag! Auto-snaps to Maple St curb or sidewalk.`,
          });
        }}
        onClick={(e) => {
          if (mode === 'architect' && activeTool === 'inspect' && !grabbedObject) {
            e.stopPropagation();
            startGrabObject({ kind: 'driveway' });
          }
        }}
      >
        <mesh receiveShadow>
          <boxGeometry args={[driveway.widthFt, 0.12, driveway.lengthFt]} />
          <meshStandardMaterial
            color={grabbedObject?.kind === 'driveway' ? '#a7f3d0' : '#cbc4b9'}
            roughness={0.88}
          />
        </mesh>
      </group>

      {/* Curbside Mailbox — rides along with the draggable driveway, facing Maple Street (+Z) */}
      <group position={[driveway.x, -0.45, driveway.z]} rotation={[0, driveway.rotationY, 0]}>
        <group position={[-driveway.widthFt / 2 - 1.4, 0, driveway.lengthFt / 2 - 0.9]} rotation={[0, 0, 0]}>
          <FurnitureGeometry type="mailbox" color="#486581" />
        </group>
      </group>

      {/* Inline starter props below are migrated into SQ_0_0.props (SquarePropsLayer) when ?square= mode is active */}
      {!IS_SQUARE_MODE && (
        <>
          {/* Park Bench on the street edge of the sidewalk, facing the house + curbside Fire Hydrant */}
          <RigidBody type="fixed" colliders={false} position={[-14, -0.45, 33.4]} rotation={[0, Math.PI, 0]}>
            <CuboidCollider args={[2.5, 1.0, 0.8]} position={[0, 1.0, 0]} />
            <FurnitureGeometry type="parkbench" color="#6b9e78" />
          </RigidBody>
          <RigidBody type="fixed" colliders={false} position={[33.5, -0.45, 33.5]}>
            <CuboidCollider args={[0.45, 1.25, 0.45]} position={[0, 1.25, 0]} />
            <FurnitureGeometry type="firehydrant" color="#d9534f" />
          </RigidBody>

          {/* Warm Cozy Streetlights framing your 3× Starter Home Lot */}
          <StreetLamp position={[-28, -0.45, 33.0]} isNight={isNight} />
          <StreetLamp position={[12, -0.45, 33.0]} isNight={isNight} />
          <StreetLamp position={[34, -0.45, 33.0]} isNight={isNight} />

          {/* Adorable Animated Pug Pet in your Front Yard */}
          <group position={[-8.5, -0.45, 20.5]} rotation={[0, 0.6, 0]}>
            <AnimatedPackAvatar modelId="Pug" targetHeightFt={2.2} forcedClip="Idle" />
          </group>
        </>
      )}

      {/* ======================================================================== */}
      {/* === EXPANSION 1: WEST STREET & MAPLE STREET BAKERY CAFE === */}
      {/* ======================================================================== */}
      {!IS_SQUARE_MODE && unlockedStreets.west && (
        <group>
          <mesh
            rotation={[-Math.PI / 2, 0, 0]}
            position={[TOWN_LAYOUT.CROSS_STREETS.westX, -0.455, crossStreetCenterZ]}
            receiveShadow
          >
            <planeGeometry args={[TOWN_LAYOUT.CROSS_STREETS.widthFt, crossStreetLenFt]} />
            <meshStandardMaterial color="#585d66" roughness={0.92} />
          </mesh>
          <group position={[-16, -0.45, 53.5]} rotation={[0, Math.PI / 2, 0]}>
            <FurnitureGeometry type="schoolbus" color="#f2c94c" />
          </group>
          <StreetLamp position={[-36, -0.45, 59.5]} isNight={isNight} />

          {/* Maple Street Bakery Cafe */}
          <group position={[cafe.x, -0.45, cafe.z]}>
            <mesh position={[0, 0.1, 0]} receiveShadow>
              <boxGeometry args={[28, 0.2, 22]} />
              <meshStandardMaterial color="#e3d5c3" roughness={0.9} />
            </mesh>
            <PackModel
              objUrl="/packs/buildings/OBJ/Shop.obj"
              textureUrl="/packs/buildings/Textures/Shop.png"
              targetHeightFt={14}
              position={[-2, 0.2, -3]}
              rotationY={0}
            />
            <group position={[8, 0.2, 5]}>
              <mesh position={[0, 2.2, 0]} castShadow>
                <cylinderGeometry args={[1.6, 1.6, 0.2, 16]} />
                <meshStandardMaterial color="#faf6f0" roughness={0.6} />
              </mesh>
              <mesh position={[0, 1.1, 0]}>
                <cylinderGeometry args={[0.18, 0.28, 2.2, 8]} />
                <meshStandardMaterial color="#4a5568" roughness={0.6} />
              </mesh>
              <group position={[-0.45, 2.3, 0.2]}>
                <FurnitureGeometry type="cake" color="#f2b5c4" />
              </group>
              <group position={[0.6, 2.3, -0.25]}>
                <FurnitureGeometry type="milkshake" color="#f5d0dc" />
              </group>
              <group position={[0.4, 2.3, 0.55]}>
                <FurnitureGeometry type="cupcake" color="#e894a6" />
              </group>
            </group>
            <NearHtml position={[-2, 16.2, -2]} center distanceFactor={45}>
              <div className="bg-[#c95b74] text-white font-display font-bold text-xs px-3 py-1 rounded-xl shadow-md whitespace-nowrap">
                ☕ Maple Street Bakery Cafe
              </div>
            </NearHtml>
            <group position={[4.5, 0.2, 4.2]} rotation={[0, -0.4, 0]}>
              <AnimatedPackAvatar modelId="Chef_Female" forcedClip="Idle" />
            </group>
          </group>

          {/* West Neighbor Houses & Bank */}
          <PackModel
            objUrl="/packs/buildings/OBJ/House2.obj"
            textureUrl="/packs/buildings/Textures/HouseTexture1.png"
            targetHeightFt={15}
            position={[-64, -0.45, 4]}
            rotationY={Math.PI / 2}
          />
          <PackModel
            objUrl="/packs/buildings/OBJ/House3.obj"
            textureUrl="/packs/buildings/Textures/HouseTexture2.png"
            targetHeightFt={16}
            position={[-64, -0.45, -24]}
            rotationY={Math.PI / 2}
          />
          <PackModel
            objUrl="/packs/buildings/OBJ/Bank.obj"
            textureUrl="/packs/buildings/Textures/Hotel.png"
            targetHeightFt={18}
            position={[-64, -0.45, 92]}
            rotationY={0}
          />
        </group>
      )}

      {/* ======================================================================== */}
      {/* === EXPANSION 2: EAST STREET, LUMBERYARD & NEIGHBORHOOD CLINIC === */}
      {/* ======================================================================== */}
      {!IS_SQUARE_MODE && unlockedStreets.east && (
        <group>
          <mesh
            rotation={[-Math.PI / 2, 0, 0]}
            position={[TOWN_LAYOUT.CROSS_STREETS.eastX, -0.455, crossStreetCenterZ]}
            receiveShadow
          >
            <planeGeometry args={[TOWN_LAYOUT.CROSS_STREETS.widthFt, crossStreetLenFt]} />
            <meshStandardMaterial color="#585d66" roughness={0.92} />
          </mesh>
          <StreetLamp position={[61.5, -0.45, 10]} isNight={isNight} />

          {/* Knockable Physics Safety Cones at the Lumberyard */}
          {[
            [lumberyard.x - 8, 0.8, lumberyard.z - 4],
            [lumberyard.x - 8, 0.8, lumberyard.z + 4],
            [lumberyard.x - 8, 0.8, lumberyard.z],
          ].map(([cx, cy, cz], i) => (
            <RigidBody key={`phys-cone-${i}`} type="dynamic" colliders="hull" position={[cx, cy, cz]} mass={0.4}>
              <mesh castShadow>
                <coneGeometry args={[0.5, 1.45, 10]} />
                <meshStandardMaterial color="#f97316" roughness={0.48} />
              </mesh>
            </RigidBody>
          ))}

          {/* Oak & Beam Lumberyard */}
          <group position={[lumberyard.x, -0.45, lumberyard.z]}>
            <mesh position={[0, 0.1, 0]} receiveShadow>
              <boxGeometry args={[28, 0.2, 24]} />
              <meshStandardMaterial color="#bfb8ad" roughness={0.95} />
            </mesh>
            <mesh position={[4, 5.5, -5]} castShadow>
              <boxGeometry args={[15, 0.6, 9]} />
              <meshStandardMaterial color="#7c5c4b" roughness={0.85} />
            </mesh>
            {[
              [-3, -9],
              [11, -9],
              [-3, -1],
              [11, -1],
            ].map(([px, pz], i) => (
              <mesh key={i} position={[px, 2.7, pz]} castShadow>
                <boxGeometry args={[0.6, 5.4, 0.6]} />
                <meshStandardMaterial color="#9c6b43" roughness={0.85} />
              </mesh>
            ))}
            <mesh position={[1, 1.3, -5]} castShadow>
              <boxGeometry args={[6.5, 2.2, 3.2]} />
              <meshStandardMaterial color="#deb887" roughness={0.85} />
            </mesh>
            <mesh position={[8.2, 1.2, -5]} castShadow>
              <boxGeometry args={[5.5, 2.0, 3.6]} />
              <meshStandardMaterial color="#e5e0d5" roughness={0.9} />
            </mesh>
            <NearHtml position={[4, 7.6, -5]} center distanceFactor={45}>
              <div className="bg-[#9a4a2b] text-white font-display font-bold text-xs px-3 py-1 rounded-xl shadow-md whitespace-nowrap">
                🪵 Oak &amp; Beam Lumberyard
              </div>
            </NearHtml>
          </group>

          {/* Cozy Solid-Mesh Maple Creek Clinic + Ambulance (replaces broken n-gon Hospital.obj) */}
          <RigidBody type="fixed" colliders={false} position={[68, -0.45, 12]} rotation={[0, -Math.PI / 2, 0]}>
            <CuboidCollider args={[10, 8, 7.5]} position={[0, 8, 0]} />
            <group userData={{ noGlow: true }}>
              {/* Main cream stucco clinic building */}
              <mesh position={[0, 7.5, 0]} castShadow receiveShadow>
                <boxGeometry args={[20, 15, 15]} />
                <meshStandardMaterial color="#f6efe2" roughness={0.82} />
              </mesh>
              {/* Warm terracotta/sage roof fascia & cap */}
              <mesh position={[0, 15.4, 0]} castShadow>
                <boxGeometry args={[21.2, 1.0, 16.2]} />
                <meshStandardMaterial color="#5c7c66" roughness={0.75} />
              </mesh>
              {/* Front entrance awning & glass doors */}
              <mesh position={[0, 4.8, 8.6]} castShadow>
                <boxGeometry args={[7.4, 0.5, 2.8]} />
                <meshStandardMaterial color="#c8714e" roughness={0.68} />
              </mesh>
              <mesh position={[0, 2.3, 7.56]}>
                <boxGeometry args={[4.4, 4.6, 0.14]} />
                <meshStandardMaterial color="#8fbcd4" roughness={0.22} metalness={0.18} />
              </mesh>
              {/* Cozy Clinic Windows (2 floors) */}
              {[-6.2, 6.2].map((wx) =>
                [3.4, 10.6].map((wy) => (
                  <mesh key={`cw-${wx}-${wy}`} position={[wx, wy, 7.56]}>
                    <boxGeometry args={[3.4, 2.8, 0.14]} />
                    <meshStandardMaterial color="#9cc5db" roughness={0.25} metalness={0.15} />
                  </mesh>
                ))
              )}
              {/* Red Clinic Cross Emblem */}
              <mesh position={[0, 10.8, 7.62]}>
                <boxGeometry args={[3.0, 0.95, 0.16]} />
                <meshStandardMaterial color="#d9534f" roughness={0.5} />
              </mesh>
              <mesh position={[0, 10.8, 7.62]}>
                <boxGeometry args={[0.95, 3.0, 0.16]} />
                <meshStandardMaterial color="#d9534f" roughness={0.5} />
              </mesh>
              <NearHtml position={[0, 17.5, 0]} center distanceFactor={45}>
                <div className="bg-[#5c7c66] text-white font-display font-bold text-xs px-3 py-1 rounded-xl shadow-md whitespace-nowrap">
                  🏥 Maple Creek Clinic
                </div>
              </NearHtml>
            </group>
          </RigidBody>
          <group position={[53, -0.45, 12]} rotation={[0, -Math.PI / 2, 0]}>
            <FurnitureGeometry type="ambulance" color="#faf9f6" />
          </group>
        </group>
      )}

      {/* ======================================================================== */}
      {/* === EXPANSION 3: SOUTH BLOCK, NEIGHBORS & GARDEN SHOP === */}
      {/* ======================================================================== */}
      {!IS_SQUARE_MODE && unlockedStreets.south && (
        <group>
          <mesh position={[mainStreetCenterX, -0.4, 49.5]} receiveShadow>
            <boxGeometry args={[mainStreetLen, 0.14, 5.0]} />
            <meshStandardMaterial color="#d8d2c7" roughness={0.9} />
          </mesh>
          <PackModel
            objUrl="/packs/buildings/OBJ/House4.obj"
            textureUrl="/packs/buildings/Textures/HouseTexture3.png"
            targetHeightFt={15}
            position={[-10, -0.45, 68]}
            rotationY={Math.PI}
          />
          <PackModel
            objUrl="/packs/buildings/OBJ/House5.obj"
            textureUrl="/packs/buildings/Textures/HouseTexture4.png"
            targetHeightFt={16}
            position={[14, -0.45, 68]}
            rotationY={Math.PI}
          />
          <PackModel
            objUrl="/packs/buildings/OBJ/Flat.obj"
            textureUrl="/packs/buildings/Textures/HouseTexture2.png"
            targetHeightFt={21}
            // Was (-26, -46): inside Maple Creek's channel. Now a South Block lot facing Main St.
            position={[-28, -0.45, 84]}
            rotationY={Math.PI}
          />
          <PackModel
            objUrl="/packs/buildings/OBJ/Flat2.obj"
            textureUrl="/packs/buildings/Textures/HouseTexture4.png"
            targetHeightFt={21}
            // Was (20, -46): inside Maple Creek's channel
            position={[28, -0.45, 84]}
            rotationY={Math.PI}
          />

          {/* Bloom & Timber Garden Shop */}
          <group position={[gardenShop.x, -0.45, gardenShop.z]}>
            <mesh position={[0, 0.1, 0]} receiveShadow>
              <boxGeometry args={[24, 0.2, 20]} />
              <meshStandardMaterial color="#d6cab8" roughness={0.92} />
            </mesh>
            <mesh position={[2, 4.2, -3]} castShadow>
              <boxGeometry args={[12, 8, 8]} />
              <meshPhysicalMaterial color="#dff4ea" transparent opacity={0.52} roughness={0.12} />
            </mesh>
            <mesh position={[2, 8.4, -3]} castShadow>
              <boxGeometry args={[12.8, 0.5, 8.8]} />
              <meshStandardMaterial color="#5c7c66" roughness={0.75} />
            </mesh>
            {[-4, 0, 4].map((fx, i) => (
              <group key={i} position={[fx, 0.8, 4]}>
                <mesh castShadow>
                  <boxGeometry args={[3.2, 1.4, 1.5]} />
                  <meshStandardMaterial color="#b07d4f" roughness={0.85} />
                </mesh>
                <mesh position={[0, 1.1, 0]} castShadow>
                  <dodecahedronGeometry args={[0.95, 1]} />
                  <meshStandardMaterial color={['#c7b8d9', '#f2a7b8', '#a9c5d9'][i]} roughness={0.85} />
                </mesh>
              </group>
            ))}
            <NearHtml position={[2, 10.5, -2]} center distanceFactor={45}>
              <div className="bg-[#4b7355] text-white font-display font-bold text-xs px-3 py-1 rounded-xl shadow-md whitespace-nowrap">
                🌸 Bloom &amp; Timber Garden Shop
              </div>
            </NearHtml>
          </group>
        </group>
      )}

      {/* ======================================================================== */}
      {/* === EXPANSION 4: SUNNY MEADOW FARMSTEAD === */}
      {/* ======================================================================== */}
      {!IS_SQUARE_MODE && unlockedStreets.farm && (
        <group position={[98, -0.45, 68]}>
          <group position={[6, 0, 12]} rotation={[0, -Math.PI * 0.85, 0]}>
            <FurnitureGeometry type="barn" color="#b84a39" />
          </group>
          <group position={[-8, 0, 14]} rotation={[0, 0.3, 0]}>
            <FurnitureGeometry type="silo" color="#b84a39" />
          </group>
          <group position={[18, 0, 2]} rotation={[0, -0.8, 0]}>
            <FurnitureGeometry type="windmill" color="#c99b6d" />
          </group>
          <group position={[-11, 0, -4]} rotation={[0, 0.5, 0]}>
            <FurnitureGeometry type="coop" color="#c8714e" />
          </group>
          <group position={[12, 0, -6]} rotation={[0, 0.2, 0]}>
            <FurnitureGeometry type="well" color="#a8998c" />
          </group>
          {[-6, 0, 6].map((fx, i) => (
            <group key={`pfence-${i}`} position={[fx, 0, -9]} rotation={[0, 0, 0]}>
              <FurnitureGeometry type="fence" color="#b07d4f" />
            </group>
          ))}
          <group position={[0, 0, 0]} rotation={[0, -0.7, 0]}>
            <FurnitureGeometry type="horse" color="#a66d46" />
          </group>
          <group position={[-6, 0, 4]} rotation={[0, 0.4, 0]}>
            <FurnitureGeometry type="llama" color="#f2e8d5" />
          </group>
          <group position={[5, 0, 5]} rotation={[0, -1.2, 0]}>
            <FurnitureGeometry type="sheep" color="#faf6f0" />
          </group>
          <group position={[-2, 0, -5]} rotation={[0, 0.9, 0]}>
            <FurnitureGeometry type="pig" color="#f2a7b8" />
          </group>
          <NearHtml position={[6, 17, 12]} center distanceFactor={50}>
            <div className="bg-[#a84232] text-white font-display font-bold text-xs px-3 py-1 rounded-xl shadow-md whitespace-nowrap">
              🌾 Sunny Meadow Farmstead
            </div>
          </NearHtml>
        </group>
      )}

      <TownPlannerDebugOverlay />
      <JobWaypointBeacon />
    </group>
  );
};
