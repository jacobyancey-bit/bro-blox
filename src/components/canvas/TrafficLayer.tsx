/**
 * Town traffic on Maple St: 4 cars on the lane loop with seated base-NPC drivers, 8 base-NPC walkers on the
 * sidewalk. The simulation lives in engine/traffic (pure + tested); this layer only draws it and plays steps.
 * Off with ?traffic=0 (bot feel baselines).
 */
import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { Person } from './Person';
import { stepTraffic, type Car, type Walker } from '../../engine/traffic/trafficSim';
import { startTraffic, stopTraffic, trafficRuntime } from '../../engine/traffic/trafficRuntime';
import { cameraHandoff } from '../../engine/cameraHandoff';
import { getGroundHeight } from '../../world/terrain';
import { seatRootY } from '../../engine/avatarPoseRig';
import { footContactPhases, stepsBetween } from '../../engine/avatarLocomotionFx';
import { terrainFoley } from '../../engine/terrainFoley';

export const TRAFFIC_ENABLED =
  typeof window === 'undefined' || new URLSearchParams(window.location.search).get('traffic') !== '0';

type AnimState = {
  walkPhase: number;
  isMoving: boolean;
  isCrouching: boolean;
  swing: number;
  moveBlend?: number;
  pose?: 'stand' | 'sit';
  seated?: boolean;
  steerAngle?: number;
  gesture?: 'wave' | null;
};

const newAnim = (): AnimState => ({ walkPhase: 0, isMoving: false, isCrouching: false, swing: 0, moveBlend: 0, gesture: null });

/** NPC footsteps fade out over this distance from the player (ft). */
const STEP_HEAR_FT = 28;

const WalkerView: React.FC<{ w: Walker }> = ({ w }) => {
  const group = useRef<THREE.Group>(null);
  const anim = useRef<AnimState>(newAnim());
  const lastPhase = useRef(w.walkPhase);
  const lastFoot = useRef<'l' | 'r' | null>(null);
  useFrame(() => {
    const g = group.current;
    if (!g) return;
    g.position.set(w.x, getGroundHeight(w.x, w.z), w.z);
    g.rotation.y = w.yaw;
    const a = anim.current;
    a.walkPhase = w.walkPhase;
    a.isMoving = w.speed > 0.15;
    a.moveBlend = Math.min(1, w.speed / 4.2);
    a.gesture = w.mode === 'wave' ? 'wave' : null;
    // Footsteps on contact, quieter with distance from the player.
    const struck = stepsBetween(lastPhase.current, w.walkPhase, footContactPhases('walk', w.npc.motion.shoe)).filter(
      (f) => f !== lastFoot.current && ((lastFoot.current = f), true)
    );
    lastPhase.current = w.walkPhase;
    if (struck.length) {
      const p = cameraHandoff.playerPos;
      const fall = 1 - Math.hypot(p.x - w.x, p.z - w.z) / STEP_HEAR_FT;
      if (fall > 0.05) {
        const v = w.npc.motion.voice;
        terrainFoley.playFootstep('paved_road', 'walk', false, { ...v, volume: v.volume * fall * 0.7 }, struck[struck.length - 1]);
      }
    }
  });
  return (
    <group ref={group} userData={{ noGlow: true, trafficWalker: w.id }}>
      <Person appearance={w.npc.appearance} animStateRef={anim as never} heldOverride="none" />
    </group>
  );
};

const _box = new THREE.Box3();

const CarView: React.FC<{ c: Car }> = ({ c }) => {
  const gltf = useGLTF(`/models/phase12_vehicles/${c.model}.glb`);
  const scene = useMemo(() => gltf.scene.clone(true), [gltf.scene]);
  // The car faces +Z with its front bumper at z = 0 (the factory frame exported to glTF); centre it on the pivot.
  const { seat, len } = useMemo(() => {
    scene.updateMatrixWorld(true);
    const whole = new THREE.Box3().setFromObject(scene);
    let s: THREE.Object3D | null = null;
    let hp: THREE.Object3D | null = null;
    scene.traverse((o) => {
      if (!s && /^Seat_Driver/.test(o.name)) s = o;
      if (!hp && /^Mount_Driver/.test(o.name)) hp = o;
    });
    if (hp) {
      // Mount_Driver is the driver's hip point on the cushion top (transport factory), the exact seat reference.
      const p = new THREE.Vector3();
      (hp as THREE.Object3D).getWorldPosition(p);
      return { seat: { x: p.x, y: p.y, z: p.z }, len: whole.max.z - whole.min.z };
    }
    if (!s) return { seat: null, len: whole.max.z - whole.min.z };
    _box.setFromObject(s);
    const h = _box.max.y - _box.min.y;
    return {
      // Hips near the backrest (rear = -Z side), cushion top ~45% up the seat (the rest is the backrest).
      seat: { x: (_box.min.x + _box.max.x) / 2, y: _box.min.y + h * 0.45, z: _box.min.z + 0.55 },
      len: whole.max.z - whole.min.z,
    };
  }, [scene]);
  const group = useRef<THREE.Group>(null);
  const brake = useRef<THREE.MeshStandardMaterial>(null);
  const anim = useRef<AnimState>({ ...newAnim(), pose: 'sit', seated: true, steerAngle: 0 });
  const lastYaw = useRef(c.pose.yaw);
  useFrame((_, dt) => {
    const g = group.current;
    if (!g) return;
    g.position.set(c.pose.x, getGroundHeight(c.pose.x, c.pose.z), c.pose.z);
    g.rotation.y = c.pose.yaw;
    // Steering from the yaw rate (the wheel turns into the u-turns).
    let dy = c.pose.yaw - lastYaw.current;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    lastYaw.current = c.pose.yaw;
    const want = dt > 0 ? Math.max(-0.9, Math.min(0.9, (dy / dt) * 1.2)) : 0;
    anim.current.steerAngle = (anim.current.steerAngle ?? 0) + (want - (anim.current.steerAngle ?? 0)) * Math.min(1, dt * 6);
    if (brake.current) brake.current.emissiveIntensity = c.braking ? 2.2 : 0.15;
  });
  return (
    <group ref={group} userData={{ noGlow: true, trafficCar: c.id }}>
      <group position={[0, 0, len / 2]}>
        <primitive object={scene} />
        {seat && (
          <group position={[seat.x, seatRootY(seat.y), seat.z]}>
            <Person appearance={c.driver.appearance} animStateRef={anim as never} heldOverride="none" />
          </group>
        )}
        {/* Brake lamps glow while slowing or stopped. */}
        {[-1, 1].map((sx) => (
          <mesh key={sx} position={[sx * 2.4, 2.6, -len - 0.02]}>
            <planeGeometry args={[0.7, 0.35]} />
            <meshStandardMaterial ref={sx === 1 ? brake : undefined} color="#7a1010" emissive="#ff2a1a" emissiveIntensity={0.15} side={THREE.DoubleSide} />
          </mesh>
        ))}
      </group>
    </group>
  );
};

export const TrafficLayer: React.FC = () => {
  const st = useMemo(() => (TRAFFIC_ENABLED ? startTraffic() : null), []);
  useEffect(() => () => stopTraffic(), []);
  useFrame((_, dt) => {
    const s = trafficRuntime.state;
    if (!s) return;
    const p = cameraHandoff.playerPos;
    stepTraffic(s, dt, { id: 'player', x: p.x, z: p.z, yaw: cameraHandoff.avatarYaw });
  });
  if (!st) return null;
  return (
    <group name="traffic">
      {st.walkers.map((w) => (
        <WalkerView key={w.id} w={w} />
      ))}
      <React.Suspense fallback={null}>
        {st.cars.map((c) => (
          <CarView key={c.id} c={c} />
        ))}
      </React.Suspense>
    </group>
  );
};
