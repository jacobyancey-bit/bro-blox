/** Tread & Torque Garage: the building, its equipment, and the work itself. What happens and when comes from engine/downtown/garage. */
import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { BAYS, GARAGE, LIFT_FT, POST_X, TYRE_MACHINE, BALANCER, garage, handsNow, inHand, stepNow, stepShare, wheelAt, type StepKind } from '../../engine/downtown/garage';
import { garageSound } from '../../engine/downtown/garageAudio';
import { nightLevel } from '../../engine/downtown/nightLevel';
import { cameraHandoff } from '../../engine/cameraHandoff';
import { townCarOf, townCarUrl, type ApprovedVehicleId } from '../../engine/vehicleRules';
import { TYRES_AT, armTip, bayBoard, bladeInHand, drainPan, floorPaint, gear, inside, liftArm, nozzle, outside, priceBoard, signFace, sled, tubes, tyreShape, wrench } from './garageParts';

const flat: [number, number, number] = [-Math.PI / 2, 0, 0], H = Math.PI / 2, CX = (GARAGE.x0 + GARAGE.x1) / 2, MZ = (GARAGE.z0 + GARAGE.z1) / 2;
const painted = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.52, metalness: 0.12 }), rubber = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }), shell = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 });
const glow = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#eef3ff', emissiveIntensity: 0.8 }), pit = new THREE.MeshStandardMaterial({ color: '#0b0c0e', roughness: 1 }), oil = new THREE.MeshStandardMaterial({ color: '#1a1009', roughness: 0.15, metalness: 0.2 });
const pv = new THREE.Vector3(), qv = new THREE.Quaternion(), ev = new THREE.Euler();

/** The wheel that is off: the car's own, with its tyre and rim apart so one can come off the other. */
const LooseWheel: React.FC<{ car: ApprovedVehicleId }> = ({ car }) => {
  const gltf = useGLTF(townCarUrl(car)), g = useRef<THREE.Group>(null), had = useRef(false), spin = useRef(0);
  const { rim, old, fresh } = useMemo(() => {
    const src = gltf.scene.getObjectByName('Wheel_Front_L')!, make = (tyre: boolean) => { const o = src.clone(true); o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); const drop: THREE.Object3D[] = []; o.traverse((q) => { const m = q as THREE.Mesh; if (m.isMesh) { if (/^r0\.85/.test((m.material as THREE.Material).name) !== tyre) drop.push(m); m.castShadow = true; } }); drop.forEach((q) => q.removeFromParent()); const w = new THREE.Group(); w.add(o); return w; };
    return { rim: make(false), old: make(true), fresh: make(true) };
  }, [gltf.scene]);
  useFrame((_, dt) => {
    const o = g.current, h = inHand(), j = garage.job, s = stepNow(); if (!o) return;
    o.visible = !!h && !!j; if (!h || !j || !s) { had.current = false; spin.current = 0; return; }
    const w = garage.who, u = stepShare(), on = wheelAt(j.car, 'lift', j.yaw, h.wheel), hub = 1.08 + garage.lift * LIFT_FT - 0.34, face = on.side > 0 ? 0 : Math.PI;
    if (h.where === 'machine') { pv.set(TYRE_MACHINE.x, 3.42, TYRE_MACHINE.z + 0.2); ev.set(0, 0, H); }
    else if (h.where === 'balancer') { spin.current += dt * 22 * Math.sin(Math.min(1, u * 1.2) * Math.PI); pv.set(BALANCER.x, 3.3, BALANCER.z - 0.5); ev.set(spin.current, H, 0, 'YXZ'); }
    else { pv.set(w.x + Math.sin(w.yaw) * 1.08, 3.05, w.z + Math.cos(w.yaw) * 1.08); ev.set(0, w.yaw + H, 0); if (s.kind === 'wheel_on' && !j.walking) { const k = u * u * (3 - 2 * u); pv.lerp(new THREE.Vector3(on.x, hub, on.z), k); } }
    if (!had.current) { had.current = true; o.position.set(on.x, hub, on.z); o.rotation.set(0, face, 0); }
    qv.setFromEuler(ev); const k = Math.min(1, dt * 9); o.position.lerp(pv, k); if (h.where === 'balancer') o.quaternion.copy(qv); else o.quaternion.slerp(qv, k);
    // Old tyre lifts off and rolls away, the new one drops on and is pressed down.
    const at = h.where === 'machine', a = at ? THREE.MathUtils.smoothstep(u, 0.18, 0.42) : 0, b = at ? 1 - THREE.MathUtils.smoothstep(u, 0.52, 0.78) : 0;
    old.visible = !h.fresh; fresh.visible = h.fresh || (at && u > 0.5); old.position.x = a * 1.7; old.scale.setScalar(1 - a * 0.02); fresh.position.x = b * 1.9;
    if (at && u > 0.5) old.visible = false;
  });
  return <group ref={g} visible={false}><primitive object={rim} /><primitive object={old} /><primitive object={fresh} /></group>;
};

const SOUND: Partial<Record<StepKind, Parameters<typeof garageSound>[0]>> = { nuts_off: 'wrench', nuts_on: 'wrench', up: 'lift', down: 'lift', swap: 'hiss', balance: 'spin', air: 'hiss', drain: 'pour', oil_in: 'pour', coolant_in: 'pour', washer_in: 'pour', brake_in: 'pour', arms: 'clank', arms_out: 'clank', filter: 'clank', wheel_off: 'clank', wheel_on: 'clank', panel: 'clank', blade: 'clank' };

export const MechanicShop: React.FC<{ car: () => { specId: string } | null }> = ({ car }) => {
  const g = useMemo(() => {
    const inner = inside(), t = tyreShape(), m = new THREE.InstancedMesh(t, rubber, TYRES_AT.length), M = new THREE.Matrix4();
    TYRES_AT.forEach((q, i) => m.setMatrixAt(i, M.compose(new THREE.Vector3(...q.p), new THREE.Quaternion().setFromEuler(q.flat ? new THREE.Euler(0, 0, H) : new THREE.Euler(0, H, 0)), new THREE.Vector3(1, 1, 1))));
    m.castShadow = m.receiveShadow = true; m.computeBoundingSphere();
    return { inner, outer: outside(), gear: gear(), tubes: tubes(), tyres: m, sleds: [sled(1), sled(-1)], arms: [liftArm(1), liftArm(-1)], tips: [armTip(1), armTip(-1)], pan: drainPan(), gun: wrench(), noz: nozzle(), blade: bladeInHand(),
      sign: new THREE.MeshStandardMaterial({ map: signFace(), roughness: 0.6, emissive: '#ffffff', emissiveMap: signFace(), emissiveIntensity: 0 }), prices: new THREE.MeshStandardMaterial({ map: priceBoard(), roughness: 0.8 }), floor: new THREE.MeshStandardMaterial({ map: floorPaint(), roughness: 0.42, metalness: 0.02 }),
      left: new THREE.MeshStandardMaterial({ map: bayBoard('LIFT', 'Tyres and dents'), roughness: 0.6 }), right: new THREE.MeshStandardMaterial({ map: bayBoard('QUICK LANE', 'Oil, fluids and wipers'), roughness: 0.6 }) };
  }, []);
  const out = useRef<THREE.Group>(null), sleds = useRef<(THREE.Group | null)[]>([]), arms = useRef<(THREE.Mesh | null)[]>([]), pan = useRef<THREE.Group>(null), stream = useRef<THREE.Mesh>(null), tools = useRef<(THREE.Mesh | null)[]>([]), hand = useRef<THREE.Group>(null), told = useRef('');
  const id = townCarOf(car()?.specId ?? '');
  useFrame(({ clock }) => {
    const p = cameraHandoff.playerPos, q = garage, j = q.job, s = stepNow(), u = stepShare(), now = clock.elapsedTime;
    if (out.current) out.current.visible = !(p.x > GARAGE.x0 && p.x < GARAGE.x1 && p.z > GARAGE.z0 + 0.4 && p.z < GARAGE.z1);
    glow.emissiveIntensity = 0.9 + nightLevel.now * 0.9; g.sign.emissiveIntensity = nightLevel.now * 0.55;
    sleds.current.forEach((o) => { if (o) o.position.y = 0.12 + q.lift * LIFT_FT; });
    // Arms swing in from along the bay until the pads sit under the sills.
    arms.current.forEach((o, i) => { if (o) { const f = i % 2 ? 1 : -1, side = i < 2 ? 1 : -1; o.rotation.y = side * f * (H * 0.96 - q.arms * 1.02); o.position.y = q.arms * 0.1; const tip = o.children[0]; if (tip) tip.position.x = -side * q.arms * 0.95; } });
    if (pan.current) pan.current.position.set(BAYS.quick.x, -0.6 + q.pan * 1.05, BAYS.quick.z + (j && Math.cos(j.yaw) < 0 ? -4 : 4));
    if (stream.current) { stream.current.visible = s?.kind === 'drain' && !j!.walking && u < 0.94; stream.current.position.set(BAYS.quick.x, 0.62, pan.current?.position.z ?? 0); const t = (1 - u * 0.7) * (1 + Math.sin(now * 17) * 0.06); stream.current.scale.set(t, 1, t); }
    const h = handsNow(now), o = hand.current;
    if (o) { o.visible = !!h?.tool; if (h?.tool) { const w = q.who; o.position.set(w.x, 0, w.z); o.rotation.y = w.yaw; tools.current.forEach((m, i) => { if (!m) return; m.visible = ['gun', 'nozzle', 'blade'][i] === (h.tool === 'air' ? 'nozzle' : h.tool); m.position.set(h.r[0], h.r[1] + (i === 0 ? 0.2 : 0.08), h.r[2] + 0.14); if (i === 0) m.rotation.z = Math.sin(now * 60) * 0.02; }); } }
    const key = j && !j.walking ? `${j.i}` : ''; if (key && key !== told.current) { const k = s && SOUND[s.kind]; if (k) garageSound(k, 1.1 - Math.hypot(p.x - q.who.x, p.z - q.who.z) / 55, s!.secs); } told.current = key;
  });
  const L = BAYS.lift;
  return (
    <group name="mechanic-shop" userData={{ noGlow: true }}>
      <mesh material={g.floor} rotation={flat} position={[CX, 0.014, MZ]} receiveShadow><planeGeometry args={[GARAGE.x1 - GARAGE.x0, GARAGE.z1 - GARAGE.z0]} /></mesh>
      <mesh material={pit} rotation={flat} position={[BAYS.quick.x, 0.019, BAYS.quick.z]}><planeGeometry args={[3.1, 13]} /></mesh>
      <mesh geometry={g.inner} material={shell} receiveShadow />
      <mesh geometry={g.gear} material={painted} castShadow receiveShadow />
      <mesh geometry={g.tubes} material={glow} />
      <primitive object={g.tyres} />
      <group ref={out}>
        <mesh geometry={g.outer} material={shell} castShadow receiveShadow />
        <mesh material={g.sign} position={[CX, 12.75, GARAGE.z0 - 0.33]} rotation={[0, Math.PI, 0]}><planeGeometry args={[23.5, 2.64]} /></mesh>
        <mesh material={g.left} position={[109.2, 10.95, GARAGE.z0 - 0.53]} rotation={[0, Math.PI, 0]}><planeGeometry args={[5.4, 0.79]} /></mesh>
        <mesh material={g.right} position={[122.7, 10.95, GARAGE.z0 - 0.53]} rotation={[0, Math.PI, 0]}><planeGeometry args={[5.4, 0.79]} /></mesh>
      </group>
      <mesh material={g.prices} position={[112.2, 8.4, GARAGE.z1 - 0.5]} rotation={[0, Math.PI, 0]}><planeGeometry args={[4.1, 4.55]} /></mesh>
      {[1, -1].map((s, k) => (
        <group key={s} ref={(o) => { sleds.current[k] = o; }} position={[L.x + s * (POST_X - 0.12), 0.12, L.z]}>
          <mesh geometry={g.sleds[k]} material={painted} castShadow />
          {[-1, 1].map((f, i) => <mesh key={f} ref={(m) => { arms.current[k * 2 + i] = m; }} geometry={g.arms[k]} material={painted} position={[-s * 0.34, 0, f * 0.36]} castShadow><mesh geometry={g.tips[k]} material={painted} castShadow /></mesh>)}
        </group>
      ))}
      <group ref={pan}><mesh geometry={g.pan} material={painted} /></group>
      <mesh ref={stream} visible={false} material={oil}><cylinderGeometry args={[0.035, 0.05, 0.55, 10]} /></mesh>
      <group ref={hand} visible={false}>{[g.gun, g.noz, g.blade].map((q, i) => <mesh key={i} ref={(m) => { tools.current[i] = m; }} geometry={q} material={painted} castShadow />)}</group>
      {id && <React.Suspense fallback={null}><LooseWheel key={id} car={id} /></React.Suspense>}
    </group>
  );
};
