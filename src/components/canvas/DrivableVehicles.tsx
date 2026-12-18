import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { CuboidCollider, RapierRigidBody, RigidBody } from '@react-three/rapier';
import { Html } from '@react-three/drei';
import { useGameStore } from '../../store/useGameStore';
import { useLifeStore } from '../../store/useLifeStore';
import { useDealershipStore, VehicleId } from '../../store/useDealershipStore';
import { CozyAvatar } from './CozyAvatar';
import { AnimatedPackAvatar } from './AnimatedPackAvatar';
import { GlbModel } from './GlbModel';
import { getModelOverride, loadNormalizedObjWithMtl, subscribeAssets } from '../../engine/assetLoader';
import { soundFX } from '../../engine/soundEffects';
import { NEIGHBORHOOD_JOBS } from '../../data/jobs';
import { damp, angleDelta } from '../../engine/cameraHandoff';
import { getGroundNormal } from '../../world/terrain';
import { terrainFollowVelocityY } from '../../engine/vehicleTerrain';
import { evaluateTerrainRuleset } from '../../data/terrainRulesets';
import { useBiomeProgressionStore } from '../../store/useBiomeProgressionStore';
import { useWeatherStore } from '../../store/useWeatherStore';
import { useClockStore } from '../../store/useClockStore';

/** Half-length of each vehicle's CuboidCollider (z half-extent), for slope following */
const VEHICLE_HALF_LENGTH: Record<VehicleId, number> = { bicycle: 2.2, pickup: 5.7, hatchback: 4.6 };
import {
  BlueTarpRoll,
  Bucket,
  DrywallSheet,
  InsulationRoll,
  LumberBundle,
  OsbSheet,
  ShingleBundle,
  SidingBundle,
} from './MaterialModels';

/**
 * Driving feel (feet & seconds). Steering follows a simple "bicycle" model: the car turns
 * based on its speed and wheelbase, so it can't spin in place and feels planted at speed.
 */
const VEHICLE_TUNING: Record<VehicleId, {
  maxSpeed: number;
  reverseSpeed: number;
  engine: number;
  brake: number;
  wheelbase: number;
  maxSteer: number;
  minSteer: number;
}> = {
  bicycle: { maxSpeed: 18, reverseSpeed: 5, engine: 18, brake: 34, wheelbase: 4.5, maxSteer: 0.72, minSteer: 0.35 },
  pickup: { maxSpeed: 30, reverseSpeed: 11, engine: 20, brake: 42, wheelbase: 9.5, maxSteer: 0.62, minSteer: 0.2 },
  hatchback: { maxSpeed: 36, reverseSpeed: 12, engine: 24, brake: 46, wheelbase: 8, maxSteer: 0.66, minSteer: 0.22 },
};

/** Quaternius CC0 Bicycle OBJ+MTL with code-built Mint Cruiser fallback, headlamp & seated rider */
const StarterBicycleMesh: React.FC<{ isNight: boolean; riding: boolean }> = ({ isNight, riding }) => {
  const [packBike, setPackBike] = useState<THREE.Group | null>(null);
  useEffect(() => {
    let active = true;
    loadNormalizedObjWithMtl('/packs/transport/Bicycle.obj', '/packs/transport/Bicycle.mtl', 3.4).then(
      (loaded) => {
        if (active && loaded) setPackBike(loaded.clone(true));
      }
    );
    return () => {
      active = false;
    };
  }, []);

  return (
    <group userData={{ noGlow: true }}>
      {packBike ? (
        <primitive object={packBike} />
      ) : (
        <>
          {/* Code-built Mint Cruiser fallback while OBJ loads */}
          {[-1.55, 1.55].map((z, i) => (
            <group key={`bw-${i}`} position={[0, 1.05, z]}>
              <mesh rotation={[0, Math.PI / 2, 0]}>
                <torusGeometry args={[0.92, 0.13, 10, 22]} />
                <meshStandardMaterial color="#2b2d30" roughness={0.85} />
              </mesh>
              <mesh rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.16, 0.16, 0.22, 10]} />
                <meshStandardMaterial color="#cbd5e1" metalness={0.65} roughness={0.3} />
              </mesh>
            </group>
          ))}
          <mesh position={[0, 1.6, -0.1]} rotation={[0.18, 0, 0]}>
            <cylinderGeometry args={[0.09, 0.09, 2.7, 10]} />
            <meshStandardMaterial color="#6bbf9a" roughness={0.42} metalness={0.2} />
          </mesh>
          <mesh position={[0, 1.95, 1.18]} rotation={[-0.28, 0, 0]}>
            <cylinderGeometry args={[0.08, 0.08, 2.25, 10]} />
            <meshStandardMaterial color="#6bbf9a" roughness={0.42} metalness={0.2} />
          </mesh>
          <mesh position={[0, 1.75, -0.7]} rotation={[0.35, 0, 0]}>
            <cylinderGeometry args={[0.08, 0.08, 1.85, 10]} />
            <meshStandardMaterial color="#6bbf9a" roughness={0.42} metalness={0.2} />
          </mesh>
          <mesh position={[0, 2.55, -0.65]}>
            <boxGeometry args={[0.58, 0.2, 0.95]} />
            <meshStandardMaterial color="#8a5a3c" roughness={0.78} />
          </mesh>
          <mesh position={[0, 2.95, 0.95]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.06, 0.06, 1.9, 10]} />
            <meshStandardMaterial color="#e2e8f0" metalness={0.75} roughness={0.25} />
          </mesh>
          <mesh position={[0, 2.55, 1.55]}>
            <boxGeometry args={[0.92, 0.65, 0.72]} />
            <meshStandardMaterial color="#d4a373" roughness={0.88} />
          </mesh>
        </>
      )}
      <mesh position={[0, 2.5, 1.95]}>
        <sphereGeometry args={[0.15, 10, 10]} />
        <meshStandardMaterial
          color="#fff6d6"
          emissive="#ffd166"
          emissiveIntensity={isNight ? 1.8 : 0.25}
        />
      </mesh>
      <pointLight position={[0, 2.5, 2.4]} color="#fff1bf" intensity={isNight ? 10 : 0} distance={18} decay={2} />
      {riding && (
        <group position={[0, 1.35, -0.55]}>
          <PickupDriver />
        </group>
      )}
    </group>
  );
};

/** Real materials strapped to the roof rack, from what's loaded in the truck */
const RoofCargo: React.FC<{ roofY: number }> = ({ roofY }) => {
  const cargo = useLifeStore((s) => s.truckCargo);
  const furniture = useLifeStore((s) => s.truckFurniture);
  const jobCargo = useGameStore((s) => s.truckHasCargo);
  const lumber = Math.min(3, cargo.lumber ?? 0);
  const sheathing = Math.min(6, cargo.sheathing ?? 0);
  const siding = Math.min(3, cargo.siding ?? 0);
  const shingles = Math.min(4, cargo.shingles ?? 0);
  const tarps = Math.min(2, cargo.tarp ?? 0);
  const drywall = Math.min(8, cargo.drywall ?? 0);
  const rolls = Math.min(4, cargo.insulation ?? 0);
  const buckets = Math.min(4, (cargo.mud ?? 0) + (cargo.primer ?? 0));
  const boxes = Math.min(4, Object.values(furniture).reduce((a, b) => a + b, 0));
  const anything =
    lumber + sheathing + siding + shingles + tarps + drywall + rolls + buckets + boxes > 0;

  if (!anything && jobCargo) {
    // Delivery-job cargo (unchanged look)
    return (
      <group position={[0, roofY + 0.4, -0.3]}>
        <mesh position={[-0.9, 0, 0]} castShadow>
          <boxGeometry args={[1.6, 0.75, 5.2]} />
          <meshStandardMaterial color="#deb887" roughness={0.82} />
        </mesh>
        <mesh position={[0.9, -0.05, 0]} castShadow>
          <boxGeometry args={[1.6, 0.65, 5.2]} />
          <meshStandardMaterial color="#e8e2d5" roughness={0.9} />
        </mesh>
      </group>
    );
  }
  if (!anything) return null;

  // Drywall stacks on the left, lumber on the right, small stuff toward the back
  return (
    <group position={[0, roofY + 0.18, -0.2]} scale={0.62}>
      {Array.from({ length: drywall }, (_, i) => (
        <group key={`d${i}`} position={[-1.15, i * 0.045, 0]}>
          <DrywallSheet />
        </group>
      ))}
      {Array.from({ length: lumber }, (_, i) => (
        <group key={`l${i}`} position={[1.35, i * 0.27, 0]}>
          <LumberBundle rows={4} layers={2} />
        </group>
      ))}
      {Array.from({ length: sheathing }, (_, i) => (
        <group key={`osb${i}`} position={[-1.15, drywall * 0.045 + 0.05 + i * 0.05, 0]}>
          <OsbSheet />
        </group>
      ))}
      {Array.from({ length: siding }, (_, i) => (
        <group key={`sid${i}`} position={[1.35, lumber * 0.27 + 0.05 + i * 0.26, 0]}>
          <SidingBundle />
        </group>
      ))}
      {Array.from({ length: shingles }, (_, i) => (
        <group key={`shg${i}`} position={[-0.2, i * 0.22, -2.5]}>
          <ShingleBundle />
        </group>
      ))}
      {Array.from({ length: tarps }, (_, i) => (
        <group key={`trp${i}`} position={[1.3, i * 0.34, -2.4]}>
          <BlueTarpRoll />
        </group>
      ))}
      {Array.from({ length: rolls }, (_, i) => (
        <group key={`r${i}`} position={[-1.3 + (i % 2) * 1.4, drywall * 0.045 + Math.floor(i / 2) * 1.05, -2.2]}>
          <InsulationRoll />
        </group>
      ))}
      {Array.from({ length: buckets }, (_, i) => (
        <group key={`b${i}`} position={[0.6 + (i % 2) * 0.9, 0, 2.6 + Math.floor(i / 2) * 0.9]}>
          <Bucket kind={i < (cargo.mud ?? 0) ? 'mud' : 'primer'} />
        </group>
      ))}
      {Array.from({ length: boxes }, (_, i) => (
        <mesh key={`f${i}`} position={[-1.0 + (i % 2) * 2.0, 1.0 + Math.floor(i / 2) * 1.9, 3.0]} castShadow>
          <boxGeometry args={[1.9, 1.8, 1.9]} />
          <meshStandardMaterial color={i % 2 ? '#c8a27a' : '#d9b48c'} roughness={0.9} />
        </mesh>
      ))}
      {/* Ratchet straps */}
      {[-2.6, 2.6].map((z) => (
        <mesh key={z} position={[0, 0.5, z]}>
          <boxGeometry args={[4.6, 0.08, 0.15]} />
          <meshStandardMaterial color="#f2b134" roughness={0.6} />
        </mesh>
      ))}
    </group>
  );
};

const PackCarMesh: React.FC<{
  file: string;
  targetHeightFt: number;
  isNight: boolean;
  showRoofCargo?: boolean;
  bodyTiltRef: React.MutableRefObject<{ roll: number; pitch: number }>;
}> = ({ file, targetHeightFt, isNight, showRoofCargo = false, bodyTiltRef }) => {
  const [carGroup, setCarGroup] = useState<THREE.Group | null>(null);
  const suspensionRef = useRef<THREE.Group>(null);

  useEffect(() => {
    let active = true;
    loadNormalizedObjWithMtl(`/packs/cars/${file}.obj`, `/packs/cars/${file}.mtl`, targetHeightFt).then((loaded) => {
      if (!active || !loaded) return;
      setCarGroup(loaded.clone(true));
    });
    return () => {
      active = false;
    };
  }, [file, targetHeightFt]);

  useFrame((_, delta) => {
    if (!suspensionRef.current) return;
    const k = damp(8, Math.min(delta, 0.05));
    suspensionRef.current.rotation.z += (bodyTiltRef.current.roll - suspensionRef.current.rotation.z) * k;
    suspensionRef.current.rotation.x += (bodyTiltRef.current.pitch - suspensionRef.current.rotation.x) * k;
  });

  if (!carGroup) return null;

  return (
    <group ref={suspensionRef} userData={{ noGlow: true }}>
      <primitive object={carGroup} />
      {showRoofCargo && <RoofCargo roofY={targetHeightFt} />}
      <pointLight position={[0, 2.2, 8.2]} color="#fff1bf" intensity={isNight ? 18 : 0} distance={28} decay={2} />
    </group>
  );
};

/** Kept for custom setups that render the old box-style pickup */
export const PickupDriver: React.FC = () => {
  const character = useGameStore((s) => s.character);
  return character.animatedModelId && character.animatedModelId !== 'custom' ? (
    <AnimatedPackAvatar
      modelId={character.animatedModelId}
      appearance={character}
      forcedClip="Driving_Loop"
    />
  ) : (
    <CozyAvatar appearance={character} activeTool="inspect" />
  );
};

export const DrivableVehicles: React.FC = () => {
  const { camera } = useThree();
  const mode = useGameStore((s) => s.mode);
  const drivingVehicleId = useGameStore((s) => s.drivingVehicleId) as VehicleId | null;
  const timeOfDay = useGameStore((s) => s.timeOfDay);

  const bikeBodyRef = useRef<RapierRigidBody>(null);
  const pickupBodyRef = useRef<RapierRigidBody>(null);
  const hatchBodyRef = useRef<RapierRigidBody>(null);
  // Visual (interpolated) transforms — the camera follows these so it never stutters
  const bikeVisualRef = useRef<THREE.Group>(null);
  const slopeNormalRef = useRef(new THREE.Vector3(0, 1, 0));
  const pickupVisualRef = useRef<THREE.Group>(null);
  const hatchVisualRef = useRef<THREE.Group>(null);

  const bikeTiltRef = useRef({ roll: 0, pitch: 0 });
  const pickupTiltRef = useRef({ roll: 0, pitch: 0 });
  const hatchTiltRef = useRef({ roll: 0, pitch: 0 });

  const speedRef = useRef(0);
  const throttleRef = useRef(0);
  const steerRef = useRef(0);
  const camYawRef = useRef(0);
  const camInitRef = useRef(false);
  const yawMapRef = useRef<Record<VehicleId, number>>({ bicycle: 0, pickup: Math.PI, hatchback: Math.PI * 0.5 });
  const keysRef = useRef<Record<string, boolean>>({});
  const quatTemp = useRef(new THREE.Quaternion());
  const yAxis = useRef(new THREE.Vector3(0, 1, 0));
  const camTargetVec = useRef(new THREE.Vector3());
  const lookVec = useRef(new THREE.Vector3());
  const visPos = useRef(new THREE.Vector3());
  const edgeWarnedRef = useRef(false);
  const lastTerrainHudRef = useRef(0);

  // Fresh inputs & chase camera every time she gets in (F key or the "Drive" bubble)
  useEffect(() => {
    if (!drivingVehicleId) return;
    speedRef.current = 0;
    throttleRef.current = 0;
    steerRef.current = 0;
    camInitRef.current = false;
  }, [drivingVehicleId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT') return;
      keysRef.current[e.code] = true;

      const state = useGameStore.getState();
      if (state.mode !== 'builder') return;

      if (e.code === 'KeyH' && state.drivingVehicleId && !e.repeat) {
        soundFX.playHorn();
      }

      if (e.code === 'KeyF' && !e.repeat) {
        if (state.drivingVehicleId) {
          const id = state.drivingVehicleId as VehicleId;
          const body =
            id === 'bicycle'
              ? bikeBodyRef.current
              : id === 'pickup'
              ? pickupBodyRef.current
              : hatchBodyRef.current;
          const pos = body?.translation() ?? { x: 8, y: 0, z: 24 };
          const yaw = yawMapRef.current[id];
          speedRef.current = 0;
          throttleRef.current = 0;
          steerRef.current = 0;
          body?.setLinvel({ x: 0, y: 0, z: 0 }, true);
          state.setDrivingVehicleId(null);
          // Step out of the driver's door (or off the bicycle)
          const side = id === 'bicycle' ? 2.2 : id === 'pickup' ? 4.4 : 4.0;
          const exitX = pos.x + Math.cos(yaw) * side;
          const exitZ = pos.z - Math.sin(yaw) * side;
          state.requestBuilderWarp([exitX, 0, exitZ], yaw + Math.PI, 'Hopped off');
        } else if (state.nearbyVehicleId) {
          const vid = state.nearbyVehicleId as VehicleId;
          const dealership = useDealershipStore.getState();
          if (!dealership.isVehicleOwned(vid)) {
            if (document.pointerLockElement) document.exitPointerLock();
            dealership.setModalOpen(true);
            state.showToast('🚗 This car is locked! Buy it at Maple Creek Motors Dealership.');
            return;
          }
          speedRef.current = 0;
          throttleRef.current = 0;
          steerRef.current = 0;
          camInitRef.current = false;
          state.setDrivingVehicleId(vid);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
    };
    const onBlur = () => {
      keysRef.current = {};
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const state = useGameStore.getState();

    // Sync live positions to the store for [F] prompts, loading range checks, etc.
    const bPos = bikeBodyRef.current?.translation();
    if (bPos) {
      state.vehiclePositions.bicycle.x = bPos.x;
      state.vehiclePositions.bicycle.z = bPos.z;
      state.vehiclePositions.bicycle.yaw = yawMapRef.current.bicycle;
    }
    const pPos = pickupBodyRef.current?.translation();
    if (pPos) {
      state.vehiclePositions.pickup.x = pPos.x;
      state.vehiclePositions.pickup.z = pPos.z;
      state.vehiclePositions.pickup.yaw = yawMapRef.current.pickup;
    }
    const hPos = hatchBodyRef.current?.translation();
    if (hPos) {
      state.vehiclePositions.hatchback.x = hPos.x;
      state.vehiclePositions.hatchback.z = hPos.z;
      state.vehiclePositions.hatchback.yaw = yawMapRef.current.hatchback;
    }

    // Keep all vehicles inside town, and put them back on the driveway if they ever fall
    const SPAWNS: [RapierRigidBody | null, { x: number; z: number }, VehicleId][] = [
      [bikeBodyRef.current, { x: 8, z: 24 }, 'bicycle'],
      [pickupBodyRef.current, { x: 24, z: 24 }, 'pickup'],
      [hatchBodyRef.current, { x: -20, z: 38 }, 'hatchback'],
    ];
    for (const [b, spawn, vid] of SPAWNS) {
      if (!b) continue;
      const t = b.translation();
      if (t.y < -12) {
        b.setTranslation({ x: spawn.x, y: 0.6, z: spawn.z }, true);
        b.setLinvel({ x: 0, y: 0, z: 0 }, true);
        if (vid === drivingVehicleId) speedRef.current = 0;
        continue;
      }
      // The terrain is drivable out to the hills (Lookout Ridge included); stop short of its edge
      const LIMIT = 185;
      if (Math.abs(t.x) > LIMIT || Math.abs(t.z) > LIMIT) {
        b.setTranslation(
          {
            x: THREE.MathUtils.clamp(t.x, -LIMIT, LIMIT),
            y: t.y,
            z: THREE.MathUtils.clamp(t.z, -LIMIT, LIMIT),
          },
          true
        );
        b.setLinvel({ x: 0, y: b.linvel().y, z: 0 }, true);
        if (vid === drivingVehicleId) {
          speedRef.current = 0;
          if (!edgeWarnedRef.current) {
            edgeWarnedRef.current = true;
            state.showToast(
              '🚧 That’s the edge of town — turn around!'
            );
          }
        }
      } else if (vid === drivingVehicleId) {
        edgeWarnedRef.current = false;
      }

      // Spec: vehicles tilt to the slope. The rigid body only yaws (stable on hills), so the
      // visual leans to the ground normal, expressed in the body's yawed frame.
      const visual = vid === 'bicycle' ? bikeVisualRef.current : vid === 'pickup' ? pickupVisualRef.current : hatchVisualRef.current;
      if (visual) {
        const n = getGroundNormal(t.x, t.z, slopeNormalRef.current);
        const yawV = yawMapRef.current[vid];
        const c = Math.cos(yawV);
        const sn = Math.sin(yawV);
        const lx = n.x * c - n.z * sn;
        const lz = n.x * sn + n.z * c;
        const k = damp(10, dt);
        const pitch = THREE.MathUtils.clamp(Math.atan2(lz, n.y), -0.4, 0.4);
        const roll = THREE.MathUtils.clamp(-Math.atan2(lx, n.y), -0.4, 0.4);
        visual.rotation.x += (pitch - visual.rotation.x) * k;
        visual.rotation.z += (roll - visual.rotation.z) * k;
      }
    }

    if (mode !== 'builder' || !drivingVehicleId) {
      for (const t of [bikeTiltRef, pickupTiltRef, hatchTiltRef]) {
        t.current.roll = 0;
        t.current.pitch = 0;
      }
      return;
    }

    const id = drivingVehicleId;
    const body =
      id === 'bicycle'
        ? bikeBodyRef.current
        : id === 'pickup'
        ? pickupBodyRef.current
        : hatchBodyRef.current;
    const visual =
      id === 'bicycle'
        ? bikeVisualRef.current
        : id === 'pickup'
        ? pickupVisualRef.current
        : hatchVisualRef.current;
    const tiltRef =
      id === 'bicycle' ? bikeTiltRef : id === 'pickup' ? pickupTiltRef : hatchTiltRef;
    if (!body) return;
    const tune = VEHICLE_TUNING[id];
    const keys = keysRef.current;

    // ---------- Live Biome & Terrain Ruleset Evaluation (snow, rain, mud, sand, alpine rock) ----------
    const activeT = body.translation();
    const biomeProg = useBiomeProgressionStore.getState();
    const terrainEval = evaluateTerrainRuleset(
      activeT.x,
      activeT.z,
      useWeatherStore.getState().weather,
      useClockStore.getState().season,
      biomeProg.equippedGear,
      biomeProg.equippedVehicleKits
    );
    if (terrainEval.insideBiomeRadius) {
      biomeProg.discoverBiome(terrainEval.biome.id);
    }
    const nowMs = performance.now();
    if (nowMs - lastTerrainHudRef.current > 350) {
      lastTerrainHudRef.current = nowMs;
      biomeProg.setLiveStatus({
        biomeId: terrainEval.biome.id,
        biomeName: terrainEval.biome.name,
        biomeIcon: terrainEval.biome.icon,
        terrainLabel: terrainEval.rule.label,
        terrainIcon: terrainEval.rule.icon,
        hazardHint: terrainEval.hazardHint,
        speedPct: Math.round(terrainEval.vehicleSpeedMult * 100),
        isDriving: true,
      });
    }
    const effectiveMaxSpeed = tune.maxSpeed * terrainEval.vehicleSpeedMult;
    const effectiveGrip = terrainEval.vehicleGrip;

    // ---------- Smoothed inputs (no instant full-lock) ----------
    const throttleTarget = keys['KeyW'] || keys['ArrowUp'] ? 1 : keys['KeyS'] || keys['ArrowDown'] ? -1 : 0;
    throttleRef.current += (throttleTarget - throttleRef.current) * damp(6, dt);
    const steerTarget = (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0) - (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0);
    steerRef.current += (steerTarget - steerRef.current) * damp(steerTarget === 0 ? 7 : 4 * effectiveGrip, dt);
    const handbrake = !!keys['Space'];

    // ---------- Speed ----------
    let v = speedRef.current;
    const throttle = throttleRef.current;
    const prevV = v;
    if (handbrake) {
      v -= Math.sign(v) * Math.min(Math.abs(v), tune.brake * 1.15 * effectiveGrip * dt);
    } else if (throttle > 0.05) {
      if (v < -0.5) v += tune.brake * throttle * effectiveGrip * dt; // braking out of reverse
      else v += tune.engine * effectiveGrip * throttle * (1 - Math.pow(Math.max(0, v) / effectiveMaxSpeed, 2)) * dt;
    } else if (throttle < -0.05) {
      if (v > 0.5) v += tune.brake * throttle * effectiveGrip * dt; // S brakes first…
      else v += tune.engine * 0.6 * effectiveGrip * throttle * (1 - Math.pow(Math.min(0, v) / -(tune.reverseSpeed * terrainEval.vehicleSpeedMult), 2)) * dt; // …then reverses
    }
    // Clamp gently down if entering snow/mud/sand without the required tire kit
    if (v > effectiveMaxSpeed + 0.5) {
      v -= Math.min(v - effectiveMaxSpeed, 14 * dt);
    }
    // Rolling resistance + air drag when coasting
    const drag = (2.2 + 0.012 * v * v) * dt;
    if (Math.abs(throttle) < 0.05 || handbrake) v -= Math.sign(v) * Math.min(Math.abs(v), drag);

    // Don't keep "storing" speed while pushing into a wall
    const lin = body.linvel();
    const yaw0 = yawMapRef.current[id];
    const actualForward = lin.x * Math.sin(yaw0) + lin.z * Math.cos(yaw0);
    if (Math.abs(v) > Math.abs(actualForward) + 6) v = Math.sign(v) * (Math.abs(actualForward) + 6);
    speedRef.current = v;

    // ---------- Steering (bicycle model) ----------
    const speedFrac = Math.min(1, Math.abs(v) / Math.max(1, effectiveMaxSpeed));
    const steerAngle = steerRef.current * effectiveGrip * (tune.maxSteer + (tune.minSteer - tune.maxSteer) * speedFrac);
    const yawRate = (v / tune.wheelbase) * Math.tan(steerAngle);
    yawMapRef.current[id] += yawRate * dt;
    const yaw = yawMapRef.current[id];

    // Body roll from cornering force, pitch from accelerating / braking
    const accel = (v - prevV) / Math.max(dt, 1e-4);
    tiltRef.current.roll = THREE.MathUtils.clamp(-yawRate * v * 0.0022, -0.09, 0.09);
    tiltRef.current.pitch = THREE.MathUtils.clamp(-accel * 0.0028, -0.06, 0.07);

    quatTemp.current.setFromAxisAngle(yAxis.current, yaw);
    body.setRotation({ x: quatTemp.current.x, y: quatTemp.current.y, z: quatTemp.current.z, w: quatTemp.current.w }, true);
    // Follow the slope downhill instead of launching off crests (engine/vehicleTerrain)
    const bt = body.translation();
    const vy = terrainFollowVelocityY(bt.x, bt.z, bt.y, yaw, v, lin.y, VEHICLE_HALF_LENGTH[id]);
    body.setLinvel({ x: Math.sin(yaw) * v, y: vy, z: Math.cos(yaw) * v }, true);

    // ---------- Chase camera (follows the smooth visual position) ----------
    if (visual) visual.getWorldPosition(visPos.current);
    else {
      const t = body.translation();
      visPos.current.set(t.x, t.y, t.z);
    }
    const pos = visPos.current;
    if (!camInitRef.current) {
      camYawRef.current = yaw;
      camInitRef.current = true;
    }
    // Camera swings behind the car a little later than the car turns (feels weighty, not stiff)
    camYawRef.current += angleDelta(camYawRef.current, yaw) * damp(3.2, dt);
    const camBack = 15 + Math.abs(v) * 0.14;
    const camUp = 7.2 + Math.abs(v) * 0.04;
    camTargetVec.current.set(
      pos.x - Math.sin(camYawRef.current) * camBack,
      pos.y + camUp,
      pos.z - Math.cos(camYawRef.current) * camBack
    );
    camera.position.lerp(camTargetVec.current, damp(7, dt));
    // Look slightly ahead of the car in the direction it's going
    lookVec.current.set(pos.x + Math.sin(yaw) * v * 0.12, pos.y + 2.4, pos.z + Math.cos(yaw) * v * 0.12);
    camera.lookAt(lookVec.current);

    // Check Active Job Waypoint Beacon
    if (state.activeJob && state.activeJob.id !== 'home_painter') {
      const def = NEIGHBORHOOD_JOBS.find((j) => j.id === state.activeJob!.id);
      if (def) {
        const [tx, tz] = state.activeJob.stage === 1 ? def.pickupPos : def.dropoffPos;
        if (Math.hypot(pos.x - tx, pos.z - tz) < 8.5) {
          state.advanceOrCompleteJob();
        }
      }
    }
  });

  const isNight = timeOfDay === 'night' || timeOfDay === 'sunset';
  const [, setAssetRev] = useState(0);
  useEffect(() => subscribeAssets(() => setAssetRev((r) => r + 1)), []);

  const pickupOverride = getModelOverride('pickup');
  const hatchOverride = getModelOverride('hatchback');
  const ownedVehicles = useDealershipStore((s) => s.ownedVehicles);
  const creative = useLifeStore((s) => s.creative);
  const pickupUnlocked = creative || !!ownedVehicles.pickup;
  const hatchUnlocked = creative || !!ownedVehicles.hatchback;

  return (
    <group>
      {/* Free Starter Ride: Mint Cruiser Bicycle */}
      <RigidBody
        ref={bikeBodyRef}
        type="dynamic"
        colliders={false}
        position={[8, 0.1, 24]}
        rotation={[0, 0, 0]}
        enabledRotations={[false, true, false]}
        linearDamping={2.0}
        angularDamping={5}
        mass={2}
      >
        <CuboidCollider args={[0.7, 1.3, 2.2]} position={[0, 1.3, 0]} />
        <group ref={bikeVisualRef}>
          <StarterBicycleMesh isNight={isNight} riding={drivingVehicleId === 'bicycle'} />
          {drivingVehicleId !== 'bicycle' && (
            <Html position={[0, 3.8, 0]} center distanceFactor={22} zIndexRange={[15, 5]} style={{ pointerEvents: 'none' }}>
              <div className="whitespace-nowrap bg-emerald-100/95 border border-emerald-400 text-emerald-950 text-[11px] font-extrabold px-2 py-0.5 rounded-xl shadow">
                🚲 Starter Bicycle
              </div>
            </Html>
          )}
        </group>
      </RigidBody>

      {/* Builder's Pickup — Locked until purchased at Maple Creek Motors */}
      <RigidBody
        ref={pickupBodyRef}
        type="dynamic"
        colliders={false}
        position={[24, 0.1, 24]}
        rotation={[0, Math.PI, 0]}
        enabledRotations={[false, true, false]}
        linearDamping={1.5}
        angularDamping={4}
        mass={8}
      >
        <CuboidCollider args={[2.7, 1.9, 5.7]} position={[0, 1.9, 0]} />
        <group ref={pickupVisualRef} userData={{ lifePick: { kind: 'truck' } }}>
          {pickupOverride ? (
            <>
              <GlbModel
                url={pickupOverride.url}
                targetHeightFt={pickupOverride.targetHeightFt ?? 5.0}
                rotationY={pickupOverride.rotationY ?? 0}
              />
              <RoofCargo roofY={pickupOverride.targetHeightFt ?? 5.0} />
            </>
          ) : (
            <PackCarMesh file="SUV" targetHeightFt={5.0} isNight={isNight} showRoofCargo bodyTiltRef={pickupTiltRef} />
          )}
          {!pickupUnlocked && (
            <Html position={[0, 6.2, 0]} center distanceFactor={26} zIndexRange={[15, 5]} style={{ pointerEvents: 'none' }}>
              <div className="whitespace-nowrap bg-amber-100/95 border border-amber-400 text-amber-950 text-[11px] font-extrabold px-2.5 py-0.5 rounded-xl shadow">
                🔒 Dealership · 220 ⭐
              </div>
            </Html>
          )}
        </group>
      </RigidBody>

      {/* Cozy Pastel Hatchback — Locked until purchased at Maple Creek Motors */}
      <RigidBody
        ref={hatchBodyRef}
        type="dynamic"
        colliders={false}
        position={[-20, 0.1, 38]}
        rotation={[0, Math.PI * 0.5, 0]}
        enabledRotations={[false, true, false]}
        linearDamping={1.5}
        angularDamping={4}
        mass={6}
      >
        <CuboidCollider args={[2.5, 1.7, 4.6]} position={[0, 1.7, 0]} />
        <group ref={hatchVisualRef}>
          {hatchOverride ? (
            <GlbModel
              url={hatchOverride.url}
              targetHeightFt={hatchOverride.targetHeightFt ?? 4.4}
              rotationY={hatchOverride.rotationY ?? 0}
            />
          ) : (
            <PackCarMesh file="NormalCar2" targetHeightFt={4.4} isNight={isNight} bodyTiltRef={hatchTiltRef} />
          )}
          {!hatchUnlocked && (
            <Html position={[0, 5.4, 0]} center distanceFactor={26} zIndexRange={[15, 5]} style={{ pointerEvents: 'none' }}>
              <div className="whitespace-nowrap bg-amber-100/95 border border-amber-400 text-amber-950 text-[11px] font-extrabold px-2.5 py-0.5 rounded-xl shadow">
                🔒 Dealership · 160 ⭐
              </div>
            </Html>
          )}
        </group>
      </RigidBody>
    </group>
  );
};

