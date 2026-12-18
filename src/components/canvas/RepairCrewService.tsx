import React, { useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { DELIVERY_STOP } from '../../data/interactions';
import { useRepairCrewStore, RepairWaypoint } from '../../store/useRepairCrewStore';
import { useGameStore } from '../../store/useGameStore';
import { soundFX } from '../../engine/soundEffects';

const VAN_START_X = -76;
const VAN_PARK_X = DELIVERY_STOP[0] + 7;
const VAN_END_X = 80;
const VAN_Z = DELIVERY_STOP[2] + 3.0;
const VAN_ARRIVE_SEC = 5.5;
const VAN_DEPART_SEC = 4.5;
const WORK_SEC_PER_WALL = 2.6;
const WALK_SPEED = 7.5; // ft/s

/**
 * Stylized cozy HearthGuard Restoration Co. Service Van with roof ladder & amber beacon.
 */
const RepairVanMesh: React.FC<{
  wheelSpinRef: React.MutableRefObject<number>;
  beaconActive: boolean;
}> = ({ wheelSpinRef, beaconActive }) => {
  const beaconRef = useRef<THREE.Mesh>(null);
  const wheelRefs = useRef<(THREE.Mesh | null)[]>([]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    if (beaconRef.current && beaconActive) {
      beaconRef.current.rotation.y += dt * 7;
    }
    const spin = wheelSpinRef.current;
    for (let i = 0; i < wheelRefs.current.length; i++) {
      const w = wheelRefs.current[i];
      if (w) w.rotation.z = -spin;
    }
  });

  const wheelPositions: [number, number, number][] = [
    [-3.1, 0.95, 2.35],
    [3.1, 0.95, 2.35],
    [-3.1, 0.95, -2.35],
    [3.1, 0.95, -2.35],
  ];

  return (
    <group>
      {/* Main cargo body (warm cream) */}
      <mesh position={[-0.6, 3.1, 0]} castShadow receiveShadow>
        <boxGeometry args={[9.4, 4.2, 4.6]} />
        <meshStandardMaterial color="#fff6e6" roughness={0.55} />
      </mesh>
      {/* Sage green lower accent band */}
      <mesh position={[-0.6, 1.85, 0]} castShadow>
        <boxGeometry args={[9.48, 1.45, 4.68]} />
        <meshStandardMaterial color="#4f7560" roughness={0.6} />
      </mesh>
      {/* Terracotta stripe */}
      <mesh position={[-0.6, 2.68, 0]}>
        <boxGeometry args={[9.52, 0.22, 4.7]} />
        <meshStandardMaterial color="#c8714e" roughness={0.5} />
      </mesh>
      {/* Front hood / nose (faces +X) */}
      <mesh position={[5.0, 2.35, 0]} castShadow receiveShadow>
        <boxGeometry args={[2.1, 2.6, 4.45]} />
        <meshStandardMaterial color="#4f7560" roughness={0.55} />
      </mesh>
      {/* Windshield */}
      <mesh position={[4.12, 3.95, 0]} rotation={[0, 0, -0.25]}>
        <boxGeometry args={[0.18, 1.8, 3.9]} />
        <meshStandardMaterial color="#9ecae1" roughness={0.2} metalness={0.25} />
      </mesh>
      {/* Side windows */}
      <mesh position={[3.0, 3.9, 2.33]}>
        <boxGeometry args={[1.6, 1.25, 0.08]} />
        <meshStandardMaterial color="#9ecae1" roughness={0.2} metalness={0.25} />
      </mesh>
      <mesh position={[3.0, 3.9, -2.33]}>
        <boxGeometry args={[1.6, 1.25, 0.08]} />
        <meshStandardMaterial color="#9ecae1" roughness={0.2} metalness={0.25} />
      </mesh>
      {/* Front grille & bumper */}
      <mesh position={[6.08, 1.55, 0]}>
        <boxGeometry args={[0.25, 0.55, 4.6]} />
        <meshStandardMaterial color="#3c2f2f" roughness={0.7} />
      </mesh>
      {/* Headlights */}
      {[-1.55, 1.55].map((z) => (
        <mesh key={`hl${z}`} position={[6.06, 2.35, z]}>
          <boxGeometry args={[0.16, 0.45, 0.65]} />
          <meshStandardMaterial color="#fff8d6" emissive="#ffe599" emissiveIntensity={0.6} />
        </mesh>
      ))}
      {/* Taillights */}
      {[-1.7, 1.7].map((z) => (
        <mesh key={`tl${z}`} position={[-5.32, 2.3, z]}>
          <boxGeometry args={[0.12, 0.55, 0.45]} />
          <meshStandardMaterial color="#d9534f" emissive="#b52b27" emissiveIntensity={0.45} />
        </mesh>
      ))}
      {/* Roof ladder rack + cozy wooden/amber ladder */}
      {[-3.2, 1.8].map((x) => (
        <mesh key={`rk${x}`} position={[x, 5.35, 0]}>
          <boxGeometry args={[0.25, 0.25, 4.4]} />
          <meshStandardMaterial color="#6e7781" roughness={0.5} metalness={0.4} />
        </mesh>
      ))}
      {[-0.55, 0.55].map((z) => (
        <mesh key={`lr${z}`} position={[-0.7, 5.56, z]}>
          <boxGeometry args={[8.4, 0.16, 0.14]} />
          <meshStandardMaterial color="#d97706" roughness={0.6} />
        </mesh>
      ))}
      {[-3.5, -2.5, -1.5, -0.5, 0.5, 1.5, 2.5].map((x) => (
        <mesh key={`rung${x}`} position={[x, 5.56, 0]}>
          <boxGeometry args={[0.12, 0.1, 1.1]} />
          <meshStandardMaterial color="#f59e0b" roughness={0.6} />
        </mesh>
      ))}
      {/* Amber roof beacon */}
      <mesh ref={beaconRef} position={[3.4, 5.45, 0]}>
        <cylinderGeometry args={[0.28, 0.34, 0.45, 12]} />
        <meshStandardMaterial
          color="#f59e0b"
          emissive="#f59e0b"
          emissiveIntensity={beaconActive ? 1.4 : 0.15}
          roughness={0.25}
        />
      </mesh>
      {/* 4 Wheels */}
      {wheelPositions.map(([wx, wy, wz], idx) => (
        <mesh
          key={idx}
          ref={(el) => {
            wheelRefs.current[idx] = el;
          }}
          position={[wx, wy, wz]}
          rotation={[Math.PI / 2, 0, 0]}
          castShadow
        >
          <cylinderGeometry args={[0.95, 0.95, 0.55, 16]} />
          <meshStandardMaterial color="#2c2a29" roughness={0.85} />
        </mesh>
      ))}
    </group>
  );
};

/**
 * Stylized Repair Crew Member (Sam or Leo) with safety vest, hard hat & hammer.
 */
const CrewWorkerMesh: React.FC<{
  vestColor: string;
  hatColor: string;
  skinColor: string;
  animStateRef: React.MutableRefObject<{ walking: boolean; hammering: boolean; phase: number }>;
}> = ({ vestColor, hatColor, skinColor, animStateRef }) => {
  const leftLegRef = useRef<THREE.Mesh>(null);
  const rightLegRef = useRef<THREE.Mesh>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);

  useFrame(() => {
    const { walking, hammering, phase } = animStateRef.current;
    const legSwing = walking ? Math.sin(phase * 10) * 0.5 : 0;
    if (leftLegRef.current) leftLegRef.current.rotation.x = legSwing;
    if (rightLegRef.current) rightLegRef.current.rotation.x = -legSwing;
    if (leftArmRef.current) leftArmRef.current.rotation.x = walking ? -legSwing * 0.7 : 0;
    if (rightArmRef.current) {
      rightArmRef.current.rotation.x = hammering
        ? -0.9 + Math.sin(phase * 16) * 0.65
        : walking
        ? legSwing * 0.7
        : 0;
    }
  });

  return (
    <group>
      {/* Legs (jeans) */}
      <mesh ref={leftLegRef} position={[-0.22, 1.15, 0]} castShadow>
        <boxGeometry args={[0.32, 2.2, 0.34]} />
        <meshStandardMaterial color="#3b5978" roughness={0.8} />
      </mesh>
      <mesh ref={rightLegRef} position={[0.22, 1.15, 0]} castShadow>
        <boxGeometry args={[0.32, 2.2, 0.34]} />
        <meshStandardMaterial color="#3b5978" roughness={0.8} />
      </mesh>
      {/* Torso with safety vest */}
      <mesh position={[0, 3.05, 0]} castShadow>
        <boxGeometry args={[0.92, 1.65, 0.56]} />
        <meshStandardMaterial color={vestColor} roughness={0.65} />
      </mesh>
      {/* Reflective vest stripes */}
      <mesh position={[0, 2.75, 0]}>
        <boxGeometry args={[0.96, 0.16, 0.59]} />
        <meshStandardMaterial color="#f8fafc" emissive="#e2e8f0" emissiveIntensity={0.25} />
      </mesh>
      {/* Head */}
      <mesh position={[0, 4.35, 0]} castShadow>
        <sphereGeometry args={[0.42, 14, 14]} />
        <meshStandardMaterial color={skinColor} roughness={0.7} />
      </mesh>
      {/* Hard hat */}
      <mesh position={[0, 4.62, 0]} castShadow>
        <sphereGeometry args={[0.47, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
        <meshStandardMaterial color={hatColor} roughness={0.35} />
      </mesh>
      <mesh position={[0, 4.6, 0.08]}>
        <cylinderGeometry args={[0.52, 0.52, 0.06, 14]} />
        <meshStandardMaterial color={hatColor} roughness={0.35} />
      </mesh>
      {/* Left arm */}
      <group ref={leftArmRef} position={[-0.62, 3.65, 0]}>
        <mesh position={[0, -0.6, 0]} castShadow>
          <boxGeometry args={[0.26, 1.35, 0.28]} />
          <meshStandardMaterial color="#5c4838" roughness={0.75} />
        </mesh>
      </group>
      {/* Right arm + Hammer */}
      <group ref={rightArmRef} position={[0.62, 3.65, 0]}>
        <mesh position={[0, -0.6, 0]} castShadow>
          <boxGeometry args={[0.26, 1.35, 0.28]} />
          <meshStandardMaterial color="#5c4838" roughness={0.75} />
        </mesh>
        {/* Hammer handle */}
        <mesh position={[0, -1.2, 0.35]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.04, 0.04, 0.75, 8]} />
          <meshStandardMaterial color="#a16207" roughness={0.7} />
        </mesh>
        {/* Hammer head */}
        <mesh position={[0, -1.2, 0.72]}>
          <boxGeometry args={[0.14, 0.32, 0.16]} />
          <meshStandardMaterial color="#64748b" roughness={0.35} metalness={0.6} />
        </mesh>
      </group>
    </group>
  );
};

interface WorkerRuntime {
  x: number;
  z: number;
  yaw: number;
  queue: RepairWaypoint[];
  idx: number;
  workTimer: number;
  returning: boolean;
  done: boolean;
  lastHammerSound: number;
}

/**
 * 3D controller for HearthGuard Restoration Co.:
 * Drives the van to the curb, sends out Sam & Leo to repair/tarp/weatherproof each wall,
 * then drives away once every queued wall is restored.
 */
export const RepairCrewService: React.FC = () => {
  const activeJob = useRepairCrewStore((s) => s.activeJob);
  const vanRef = useRef<THREE.Group>(null);
  const worker0Ref = useRef<THREE.Group>(null);
  const worker1Ref = useRef<THREE.Group>(null);

  const wheelSpinRef = useRef(0);
  const phaseTimerRef = useRef(0);
  const jobIdRef = useRef<string | null>(null);
  const [workersVisible, setWorkersVisible] = useState(false);

  const anim0Ref = useRef({ walking: false, hammering: false, phase: 0 });
  const anim1Ref = useRef({ walking: false, hammering: false, phase: 0 });

  const rt0 = useRef<WorkerRuntime>({
    x: VAN_PARK_X - 1.5,
    z: VAN_Z - 3.2,
    yaw: 0,
    queue: [],
    idx: 0,
    workTimer: 0,
    returning: false,
    done: false,
    lastHammerSound: 0,
  });
  const rt1 = useRef<WorkerRuntime>({
    x: VAN_PARK_X + 1.5,
    z: VAN_Z - 3.2,
    yaw: 0,
    queue: [],
    idx: 0,
    workTimer: 0,
    returning: false,
    done: false,
    lastHammerSound: 0,
  });

  useFrame((_, delta) => {
    const job = useRepairCrewStore.getState().activeJob;
    if (!job) {
      if (jobIdRef.current !== null) {
        jobIdRef.current = null;
        setWorkersVisible(false);
      }
      return;
    }

    const dt = Math.min(delta, 0.05);

    // Initialize newly dispatched job
    if (jobIdRef.current !== job.id) {
      jobIdRef.current = job.id;
      phaseTimerRef.current = 0;
      wheelSpinRef.current = 0;
      setWorkersVisible(false);
      soundFX.playHorn();

      const q0: RepairWaypoint[] = [];
      const q1: RepairWaypoint[] = [];
      job.waypoints.forEach((wp, i) => {
        if (i % 2 === 0) q0.push(wp);
        else q1.push(wp);
      });
      // If only 1 wall is queued, send both workers to it (with slight offset)
      if (q0.length === 1 && q1.length === 0) {
        q1.push({ ...q0[0], x: q0[0].x + 1.6 });
      }

      rt0.current = {
        x: VAN_PARK_X - 1.6,
        z: VAN_Z - 3.2,
        yaw: Math.PI,
        queue: q0,
        idx: 0,
        workTimer: 0,
        returning: q0.length === 0,
        done: q0.length === 0,
        lastHammerSound: 0,
      };
      rt1.current = {
        x: VAN_PARK_X + 1.6,
        z: VAN_Z - 3.2,
        yaw: Math.PI,
        queue: q1,
        idx: 0,
        workTimer: 0,
        returning: q1.length === 0,
        done: q1.length === 0,
        lastHammerSound: 0,
      };
    }

    const van = vanRef.current;
    if (!van) return;

    if (job.phase === 'arriving') {
      phaseTimerRef.current += dt;
      const k = Math.min(1, phaseTimerRef.current / VAN_ARRIVE_SEC);
      const e = 1 - Math.pow(1 - k, 3);
      const x = VAN_START_X + (VAN_PARK_X - VAN_START_X) * e;
      van.position.set(x, 0, VAN_Z);
      wheelSpinRef.current += (1 - k) * 9 * dt;

      if (k >= 1) {
        phaseTimerRef.current = 0;
        useRepairCrewStore.getState().setPhase('working');
        setWorkersVisible(true);
        useGameStore
          .getState()
          .showToast('👷 Sam & Leo from HearthGuard have arrived and started work!');
      }
      return;
    }

    if (job.phase === 'working') {
      van.position.set(VAN_PARK_X, 0, VAN_Z);

      const stepWorker = (
        rt: WorkerRuntime,
        mesh: THREE.Group | null,
        anim: { walking: boolean; hammering: boolean; phase: number },
        homeX: number
      ) => {
        if (!mesh || rt.done) return;
        anim.phase += dt;

        const targetX = rt.returning ? homeX : rt.queue[rt.idx].x;
        const targetZ = rt.returning ? VAN_Z - 3.2 : rt.queue[rt.idx].z;
        const dx = targetX - rt.x;
        const dz = targetZ - rt.z;
        const dist = Math.hypot(dx, dz);

        if (dist > 0.35) {
          const step = Math.min(dist, WALK_SPEED * dt);
          rt.x += (dx / dist) * step;
          rt.z += (dz / dist) * step;
          rt.yaw = Math.atan2(dx, dz);
          anim.walking = true;
          anim.hammering = false;
        } else if (rt.returning) {
          rt.done = true;
          anim.walking = false;
          anim.hammering = false;
        } else {
          // Arrived at wall — perform repair/tarp work!
          const wp = rt.queue[rt.idx];
          rt.yaw = wp.faceAngle;
          anim.walking = false;
          anim.hammering = true;
          rt.workTimer += dt;
          if (rt.workTimer - rt.lastHammerSound >= 0.7) {
            rt.lastHammerSound = rt.workTimer;
            soundFX.playHammer();
          }
          if (rt.workTimer >= WORK_SEC_PER_WALL) {
            useRepairCrewStore.getState().completeWallWork(wp.wallId);
            rt.idx += 1;
            rt.workTimer = 0;
            rt.lastHammerSound = 0;
            if (rt.idx >= rt.queue.length) {
              rt.returning = true;
            }
          }
        }

        mesh.position.set(rt.x, 0, rt.z);
        mesh.rotation.y = rt.yaw;
      };

      stepWorker(rt0.current, worker0Ref.current, anim0Ref.current, VAN_PARK_X - 1.6);
      stepWorker(rt1.current, worker1Ref.current, anim1Ref.current, VAN_PARK_X + 1.6);

      if (rt0.current.done && rt1.current.done) {
        if (job.installRoofShingles) {
          useRepairCrewStore.getState().finishRoofWork();
        }
        setWorkersVisible(false);
        phaseTimerRef.current = 0;
        useRepairCrewStore.getState().setPhase('departing');
        soundFX.playRewardChime();
        const doneMsg =
          job.service === 'tarp'
            ? '🟦 HearthGuard finished draping waterproof tarps over your exposed walls!'
            : job.service === 'repair'
            ? '✨ HearthGuard finished repairing all storm damage — your home looks brand new!'
            : '🏠 HearthGuard finished weatherproofing & restoring your entire home!';
        useGameStore.getState().showToast(doneMsg);
      }
      return;
    }

    if (job.phase === 'departing') {
      phaseTimerRef.current += dt;
      const k = Math.min(1, phaseTimerRef.current / VAN_DEPART_SEC);
      const e = k * k;
      const x = VAN_PARK_X + (VAN_END_X - VAN_PARK_X) * e;
      van.position.set(x, 0, VAN_Z);
      wheelSpinRef.current += k * 9 * dt;

      if (k >= 1) {
        useRepairCrewStore.getState().clearJob();
      }
    }
  });

  if (!activeJob) return null;

  const doneCount = activeJob.completedWallIds.length;
  const totalCount = activeJob.waypoints.length;
  const badgeText =
    activeJob.phase === 'arriving'
      ? '🚐 HearthGuard Arriving…'
      : activeJob.phase === 'working'
      ? `🔧 Crew Working (${doneCount}/${totalCount} walls)`
      : '👋 Job Complete!';

  return (
    <group userData={{ noPick: true, noGlow: true }}>
      <group ref={vanRef} position={[VAN_START_X, 0, VAN_Z]}>
        <RepairVanMesh
          wheelSpinRef={wheelSpinRef}
          beaconActive={activeJob.phase !== 'departing'}
        />
        <Html position={[0, 6.7, 0]} center distanceFactor={26} zIndexRange={[20, 10]} style={{ pointerEvents: 'none' }}>
          <div className="whitespace-nowrap bg-[#fffaf2]/95 border border-[#d4e5d4] text-[#3c2f2f] text-[12px] font-extrabold px-2.5 py-1 rounded-xl shadow-md">
            {badgeText}
          </div>
        </Html>
      </group>

      {workersVisible && (
        <>
          <group ref={worker0Ref} position={[VAN_PARK_X - 1.6, 0, VAN_Z - 3.2]}>
            <CrewWorkerMesh
              vestColor="#f59e0b"
              hatColor="#fef08a"
              skinColor="#f1c29b"
              animStateRef={anim0Ref}
            />
          </group>
          <group ref={worker1Ref} position={[VAN_PARK_X + 1.6, 0, VAN_Z - 3.2]}>
            <CrewWorkerMesh
              vestColor="#84cc16"
              hatColor="#ffffff"
              skinColor="#d49a6a"
              animStateRef={anim1Ref}
            />
          </group>
        </>
      )}
    </group>
  );
};
