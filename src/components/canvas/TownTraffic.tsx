/** Bikes and their riders, the plumbing truck with its pipe trailer, the bucket truck mending a street light, and the speed limit signs. */
import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { BIKE_SCALE, bikeFit, type BikeModel, type Ride } from '../../engine/downtown/bikeFit';
import { MPH } from '../../engine/downtown/roadRules';
import { surfaceY } from '../../engine/downtown/ground';
import { nightLevel } from '../../engine/downtown/nightLevel';
import { beamOff, freeBeams, setBeam, takeBeams } from '../../engine/downtown/townLights';
import { WORKSITE } from '../../engine/downtown/worksite';
import { approvedLook, lookFor } from '../../engine/avatarRules';
import { cameraHandoff } from '../../engine/cameraHandoff';
import { seatRootY } from '../../engine/avatarPoseRig';
import type { DowntownSim, SimBike, SimService } from '../../engine/downtown/sim';
import { useLiteScene } from './townLite';
import { mergeRig, type MergedRig, type RigPart } from './mergedRig';
import { RiggedAvatar, type AvatarAnimState } from './RiggedAvatar';
import { TRUCKS, WorkTruck } from './WorkTruck';

const VEH = '/models/phase12_vehicles/', bikeUrl = (m: BikeModel) => `${VEH}${m}.glb`;
const p3 = new THREE.Vector3(), d3 = new THREE.Vector3();
const idle = (): AvatarAnimState => ({ isMoving: false, isCrouching: false, swing: 0, pose: 'stand' });
export const crewLook = (name: string, cloth: string) => approvedLook({ ...lookFor(name, 'jacket'), hat: 'hardhat', hatColor: '#d9b43c', hatPattern: 'plain', glasses: null, cloth });

const BikeView: React.FC<{ b: SimBike }> = ({ b }) => {
  const scene = useLiteScene(bikeUrl(b.model)), fit = bikeFit(b.model), look = useMemo(() => lookFor(b.name), [b.name]);
  const rig = useMemo(() => {
    const k = 1 / BIKE_SCALE, c = fit.crank, r = fit.crankR * k;
    const at = (n: string): [number, number, number] => { const o = scene.getObjectByName(n); return o ? [o.position.x, o.position.y, o.position.z] : [0, c[0] * k, r]; };
    return mergeRig(b.model, scene, [
      { key: 'front', test: /^(WheelFront|Reflector_WheelFront)/, pivot: [0, fit.front[0] * k, fit.front[1] * k] }, { key: 'rear', test: /^(WheelRear|Reflector_WheelRear)/, pivot: [0, fit.rear[0] * k, fit.rear[1] * k] },
      { key: 'crank', test: /^Drive_(Crank|Chainring)/, pivot: [0, c[0] * k, c[1] * k] }, { key: 'pedL', test: /^Drive_PedalL/, pivot: at('Drive_PedalL') }, { key: 'pedR', test: /^Drive_PedalR/, pivot: at('Drive_PedalR') },
    ], /Kickstand/);
  }, [scene, b.model, fit]);
  const rest = useMemo(() => { const q = rig.parts.pedR.position, c = rig.parts.crank.position; return Math.atan2(-(q.y - c.y), q.z - c.z); }, [rig]);
  const group = useRef<THREE.Group>(null), rider = useRef<THREE.Group>(null), slots = useRef<number[]>([]), lean = useRef({ yaw: b.yaw, k: 0 });
  const ride = useRef<Ride>({ model: b.model, pedal: 0 }), anim = useRef<AvatarAnimState>({ ...idle(), ride: ride.current });
  useEffect(() => { const ids = takeBeams(1); slots.current = ids; return () => { slots.current = []; freeBeams(ids); }; }, []);
  useFrame((_, dt) => {
    const g = group.current;
    if (!g) return;
    const turn = Math.atan2(Math.sin(b.yaw - lean.current.yaw), Math.cos(b.yaw - lean.current.yaw)) / Math.max(dt, 1e-3);
    lean.current.yaw = b.yaw;
    // Riders lean into a corner as far as their speed asks for.
    lean.current.k += (THREE.MathUtils.clamp(Math.atan((turn * b.v) / 32.2), -0.35, 0.35) - lean.current.k) * Math.min(1, dt * 5);
    const s = Math.sin(b.yaw) * 1.7, c = Math.cos(b.yaw) * 1.7, yf = surfaceY(b.x + s, b.z + c), yr = surfaceY(b.x - s, b.z - c);
    g.position.set(b.x, (yf + yr) / 2, b.z); g.rotation.set(-Math.atan2(yf - yr, 3.4), b.yaw, -lean.current.k, 'YXZ');
    rig.parts.front.rotation.x = b.rolled / fit.wheelR; rig.parts.rear.rotation.x = b.rolled / fit.wheelR;
    ride.current.pedal = b.pedalled;
    const a = b.pedalled, cr = rig.parts.crank, R = fit.crankR / BIKE_SCALE;
    cr.rotation.x = a - rest;
    rig.parts.pedR.position.set(rig.parts.pedR.position.x, cr.position.y - Math.sin(a) * R, cr.position.z + Math.cos(a) * R);
    rig.parts.pedL.position.set(rig.parts.pedL.position.x, cr.position.y + Math.sin(a) * R, cr.position.z - Math.cos(a) * R);
    const p = cameraHandoff.playerPos;
    if (rider.current) rider.current.visible = Math.hypot(p.x - b.x, p.z - b.z) < 190;
    const id = slots.current[0];
    if (id === undefined) return;
    if (nightLevel.now < 0.3) return beamOff(id);
    g.updateWorldMatrix(true, false);
    setBeam(id, p3.set(0, 2.7, 1.9).applyMatrix4(g.matrixWorld), d3.set(0, -2.6, 14).transformDirection(g.matrixWorld), 11, 0.26);
  });
  return (
    <group ref={group} userData={{ noGlow: true, downtownBike: b.id }}>
      <primitive object={rig.root} scale={BIKE_SCALE} />
      <group ref={rider}><RiggedAvatar look={look} animStateRef={anim} voiceKey={b.name} /></group>
    </group>
  );
};

const TRAILER = `${VEH}trl_utility_6x12.glb`;
const pipe = new THREE.CylinderGeometry(0.17, 0.17, 10.6, 14, 1, true).rotateX(Math.PI / 2), copper = new THREE.CylinderGeometry(0.075, 0.075, 10.2, 10).rotateX(Math.PI / 2);
const pvc = new THREE.MeshStandardMaterial({ color: '#e9e7df', roughness: 0.45, side: THREE.DoubleSide }), cu = new THREE.MeshStandardMaterial({ color: '#b56a3c', roughness: 0.35, metalness: 0.85 }), strap = new THREE.MeshStandardMaterial({ color: '#d8862a', roughness: 0.8 }), wood = new THREE.MeshStandardMaterial({ color: '#b98d5a', roughness: 0.85 });
/** Stacked pipe between stakes, strapped down twice. */
const PipeLoad: React.FC = () => (
  <group position={[0, 2, -10]}>
    {[4.2, -4.2].map((z) => <mesh key={z} material={wood} position={[0, 0.1, z]} castShadow><boxGeometry args={[4.6, 0.2, 0.3]} /></mesh>)}
    {[[-0.72, 0], [-0.36, 0], [0, 0], [0.36, 0], [0.72, 0], [-0.54, 1], [-0.18, 1], [0.18, 1], [0.54, 1], [-0.36, 2], [0, 2], [0.36, 2]].map(([x, r]) => <mesh key={`${x}${r}`} geometry={pipe} material={pvc} position={[x - 0.9, 0.38 + r * 0.3, 0]} castShadow />)}
    {[0, 1, 2, 3, 4, 5, 6].map((i) => <mesh key={i} geometry={copper} material={cu} position={[0.55 + (i % 4) * 0.17 + (i > 3 ? 0.08 : 0), 0.28 + (i > 3 ? 0.14 : 0), 0]} castShadow />)}
    {[3, -3].map((z) => <mesh key={z} material={strap} position={[-0.9, 0.72, z]}><boxGeometry args={[2.05, 1.02, 0.17]} /></mesh>)}
    {[3, -3].map((z) => <mesh key={z} material={strap} position={[0.86, 0.38, z]}><boxGeometry args={[0.85, 0.36, 0.17]} /></mesh>)}
  </group>
);

const ServiceView: React.FC<{ s: SimService }> = ({ s }) => {
  const gltf = useGLTF(TRAILER), truck = useRef<THREE.Group>(null), tail = useRef<THREE.Group>(null), live = useRef({ rolled: 0, x: s.x, z: s.z, yaw: s.yaw });
  const rig = useMemo(() => mergeRig('trl_utility_6x12', gltf.scene, [{ key: 'w0', test: /^Wheel[LR]0/, pivot: [0, 1.13, -9.86] }, { key: 'w1', test: /^Wheel[LR]1/, pivot: [0, 1.13, -12.76] }], /^Jack/), [gltf.scene]);
  const anim = useRef<AvatarAnimState>({ ...idle(), pose: 'sit', seated: true, steerAngle: 0 }), look = useMemo(() => approvedLook({ ...lookFor('Dale the plumber', 'jacket'), hat: 'cap', hatColor: '#1f5f8a' }), []);
  const seat = TRUCKS.plumb.seat;
  useFrame((_, dt) => {
    const L = live.current, a = truck.current, b = tail.current;
    if (!a || !b || !s.trailer) return;
    L.rolled += (s.x - L.x) * Math.sin(s.yaw) + (s.z - L.z) * Math.cos(s.yaw); L.x = s.x; L.z = s.z;
    const dy = Math.atan2(Math.sin(s.yaw - L.yaw), Math.cos(s.yaw - L.yaw)); L.yaw = s.yaw;
    anim.current.steerAngle = (anim.current.steerAngle ?? 0) + (THREE.MathUtils.clamp((dy / Math.max(dt, 1e-3)) * 1.2, -0.6, 0.6) - (anim.current.steerAngle ?? 0)) * Math.min(1, dt * 4);
    const sit = (g: THREE.Group, x: number, z: number, yaw: number, half: number) => {
      const sx = Math.sin(yaw), cz = Math.cos(yaw), y = (f: number, l: number) => surfaceY(x + sx * f + cz * l, z + cz * f - sx * l), f = (y(half, 2.8) + y(half, -2.8)) / 2, r = (y(-half, 2.8) + y(-half, -2.8)) / 2, l = (y(half, 2.8) + y(-half, 2.8)) / 2, q = (y(half, -2.8) + y(-half, -2.8)) / 2;
      g.position.set(x, (f + r) / 2, z); g.rotation.set(-Math.atan2(f - r, half * 2), yaw, Math.atan2(l - q, 5.6), 'YXZ');
    };
    sit(a, s.x, s.z, s.yaw, 6.3); sit(b, s.trailer.x, s.trailer.z, s.trailer.yaw, 1.5);
    rig.parts.w0.rotation.x = rig.parts.w1.rotation.x = L.rolled / 1.13;
  });
  return (
    <>
      <group ref={truck} userData={{ noGlow: true, downtownTruck: s.id }}>
        <WorkTruck id="plumb" state={() => ({ rolled: live.current.rolled, lights: nightLevel.now > 0.3, hazards: s.hazards, braking: s.braking, beacon: s.stay > 0 })}>
          <group position={[seat[0], seatRootY(seat[1] + 0.35), seat[2]]}><RiggedAvatar look={look} animStateRef={anim} voiceKey="Dale" /></group>
        </WorkTruck>
      </group>
      <group ref={tail}><group position={[0, 0, 8.3]}><primitive object={rig.root} /><PipeLoad /></group></group>
    </>
  );
};

// ── The bucket truck at work ──
const Y0 = 6.5, REACH = 1.64, UP = 1.4;
const BOOM: readonly RigPart[] = [
  { key: 'turret', test: /^Boom_(Turret|Pedestal)/, pivot: [0, 3.7, -28] }, { key: 'lower', test: /^Boom_(Lower_Steel|Elbow)/, pivot: [0, Y0, -28] },
  { key: 'upper', test: /^Boom_Upper/, pivot: [0, 8, -19] }, { key: 'bucket', test: /^(Bucket_|Jib_Winch)/, pivot: [0, 8, -28.4] },
];
const BucketTruck: React.FC = () => {
  const rig = useRef<MergedRig | null>(null), linked = useRef(false), basket = useMemo(() => new THREE.Group(), []), look = useMemo(() => crewLook('Marisol', '#d2691e'), []);
  const anim = useRef<AvatarAnimState>({ ...idle(), overhead: 0 }), { truck, lamp } = WORKSITE;
  useFrame(({ clock }) => {
    const r = rig.current;
    if (!r) return;
    const { turret, lower, upper, bucket } = r.parts;
    if (!linked.current) {
      // Each arm hangs off the one before it.
      linked.current = true;
      for (const k of ['Boom_Lower_Cylinder', 'Boom_Rest_Cab']) r.root.getObjectByName(k)?.removeFromParent();
      turret.add(lower); lower.position.set(0, Y0 - 3.7, 0); lower.add(upper); upper.position.set(0, UP, 9); upper.scale.z = REACH; r.root.add(bucket); bucket.add(basket);
    }
    const t = clock.elapsedTime, sway = Math.sin(t * 0.32) * 0.5 + Math.sin(t * 0.9) * 0.5;
    const heading = Math.atan2(lamp.x - WORKSITE.turret.x, lamp.z - WORKSITE.turret.z) - truck.yaw + sway * 0.02, A = 1.3, B = 0.79 + sway * 0.008, phi = Math.PI - B;
    turret.rotation.y = heading; lower.rotation.x = -A; upper.rotation.x = phi + A;
    // The basket stays level wherever the arms are.
    const out = -Math.cos(A) * -9 - Math.sin(A) * UP + 9.4 * REACH * Math.cos(B), up = Y0 + Math.sin(A) * 9 + Math.cos(A) * UP + 9.4 * REACH * Math.sin(B);
    bucket.position.set(Math.sin(heading) * out, up, -28 + Math.cos(heading) * out); bucket.rotation.y = heading + Math.PI;
    anim.current.overhead = t;
  });
  return (
    <group position={[truck.x, surfaceY(truck.x, truck.z), truck.z]} rotation={[0, truck.yaw, 0]} userData={{ noGlow: true, downtownTruck: 'bucket' }}>
      <WorkTruck id="bucket" parts={BOOM} rig={rig} state={() => ({ rolled: 0, hazards: true, beacon: true, lights: nightLevel.now > 0.3 })} />
      <primitive object={basket}><group position={[0, -2.55, -1.8]} rotation={[0, Math.PI, 0]}><RiggedAvatar look={look} animStateRef={anim} voiceKey="Marisol" /></group></primitive>
    </group>
  );
};

/** A crew mate on the ground watching the arm. */
const Spotter: React.FC = () => {
  const anim = useRef<AvatarAnimState>(idle()), look = useMemo(() => crewLook('Teo', '#d2691e'), []), s = WORKSITE.spotter;
  return <group position={[s.x, surfaceY(s.x, s.z), s.z]} rotation={[0, s.yaw, 0]}><RiggedAvatar look={look} animStateRef={anim} voiceKey="Teo" /></group>;
};

export const PropModel: React.FC<{ url: string }> = ({ url }) => { const g = useLiteScene(url), r = useMemo(() => mergeRig(url, g, []).root, [g, url]); return <primitive object={r} />; };

const plates = new Map<number, THREE.CanvasTexture>();
/** The number plate for limits other than the model's own 25. */
export function plate(mph: number): THREE.CanvasTexture {
  let t = plates.get(mph);
  if (!t) {
    const c = document.createElement('canvas'), g = c.getContext('2d')!;
    c.width = 480; c.height = 600;
    g.fillStyle = '#f4f4f0'; g.beginPath(); g.roundRect(0, 0, 480, 600, 34); g.fill();
    g.strokeStyle = g.fillStyle = '#15171a'; g.lineWidth = 11; g.beginPath(); g.roundRect(15, 15, 450, 570, 24); g.stroke();
    g.textAlign = 'center'; g.font = '700 92px Arial, sans-serif'; g.fillText('SPEED', 240, 124); g.fillText('LIMIT', 240, 222); g.font = '700 320px Arial, sans-serif'; g.fillText(String(mph), 240, 520);
    t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; plates.set(mph, t);
  }
  return t;
}
export const signFace = new THREE.PlaneGeometry(1.98, 2.48);
/** The bike lane's line along Main Street. */
const lane = new THREE.MeshStandardMaterial({ color: '#d9d8ce', roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
export const TownTraffic: React.FC<{ sim: DowntownSim }> = ({ sim }) => (
  <group name="town-traffic">
    {sim.bikes.map((b) => <BikeView key={b.id} b={b} />)}
    {sim.service.map((s) => <ServiceView key={s.id} s={s} />)}
    <BucketTruck />
    <Spotter />
    {WORKSITE.cones.map(([x, z], i) => <group key={i} position={[x, surfaceY(x, z), z]}><PropModel url={`${VEH}site_cone_28in.glb`} /></group>)}
    <group position={[WORKSITE.sign.x, surfaceY(WORKSITE.sign.x, WORKSITE.sign.z), WORKSITE.sign.z]} rotation={[0, WORKSITE.sign.yaw, 0]}><PropModel url={`${VEH}sign_road_work_ahead.glb`} /></group>
    {Array.from({ length: 14 }, (_, i) => 140 + i * 12).filter((x) => Math.abs(x - 212) > 12).flatMap((x) => [125.2, 108.8].map((z) => <mesh key={`${x}${z}`} material={lane} rotation={[-Math.PI / 2, 0, 0]} position={[x, surfaceY(x, z) + 0.025, z]} receiveShadow><planeGeometry args={[6, 0.34]} /></mesh>))}
  </group>
);
export const mphOf = (v: number) => Math.round(v / MPH);
