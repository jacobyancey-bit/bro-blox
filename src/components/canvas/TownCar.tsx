/** An approved car, ready to drive: doors, wheels, steering and lamps follow whatever `state` reports each frame. */
import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { nightLevel } from '../../engine/downtown/nightLevel';
import { lampSeen, beamOff, freeBeams, installTownLights, setBeam, takeBeams } from '../../engine/downtown/townLights';
import { CarMusic } from './CarMusic';
import { Wipers } from './Wipers';
import { dirty } from '../../engine/downtown/weathering';
import { bodyAt } from '../../engine/suspension';
import type { LiveRig } from '../../engine/vehicleDrive';
import { townCar, townCarUrl, type ApprovedVehicleId } from '../../engine/vehicleRules';

export interface TownCarState { door: number; passengerDoor?: number; rearDoors?: [number, number]; trunk?: number; rolled: number; steer: number; braking?: boolean; reversing?: boolean; blinker?: -1 | 0 | 1; lights?: boolean; /** Wheels taken off the car, front left, front right, rear left, rear right. */ off?: readonly boolean[]; /** Somebody is at the wheel, so the wipers follow the rain. */ manned?: boolean; /** The player's own car: its uid, so the dash shows what its radio is playing. */ uid?: string; /** Four springs and tyres: each wheel then sits where its own is. */ rig?: LiveRig | null }
installTownLights();
const dust = new Map<THREE.Material, THREE.MeshStandardMaterial>();
const dusty = (m: THREE.MeshStandardMaterial) => { let d = dust.get(m); if (!d) dust.set(m, (d = dirty(m.clone(), { base: 1.5, amount: 0.17, runs: 0, fade: 0 }, 'object'))); return d; };
/** Rubber presses flat where it meets the road, and bulges beside it: more with less air or more weight. */
interface Flat { value: THREE.Vector4 }
function squashy(m: THREE.Material, flat: Flat): THREE.Material {
  const c = m.clone(), before = m.onBeforeCompile.bind(m), key = m.customProgramCacheKey();
  c.onBeforeCompile = (s, r) => {
    before(s, r); s.uniforms.uFlat = flat;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec4 uFlat;').replace('#include <begin_vertex>', '#include <begin_vertex>\n{ float past = dot(transformed, uFlat.xyz) - uFlat.w; if (past > 0.) transformed -= uFlat.xyz * past; float low = smoothstep(uFlat.w - .42, uFlat.w - .02, dot(transformed, uFlat.xyz)); transformed.x *= 1. + low * clamp(1.08 - uFlat.w, 0., .35) * 1.1; }');
  };
  c.customProgramCacheKey = () => `${key}|squash`;
  return c;
}
const bp = new THREE.Vector3(), bd = new THREE.Vector3();
/** How far the steering wheel turns for each radian the front wheels do. Hands follow the same number. */
export const WHEEL_TURN = 1.6;
/** The visible shaft of light in front of a headlight: bright at the lamp, gone 16 ft ahead. */
const SHAFT = new THREE.CylinderGeometry(1.7, 0.16, 16, 28, 1, true).translate(0, 8, 0).rotateX(Math.PI / 2);
const shaftMaterial = new THREE.ShaderMaterial({
  uniforms: { seen: { value: 0 } },
  transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false,
  vertexShader: 'varying float t; varying vec3 n; varying vec3 e; void main() { t = position.z / 16.0; vec4 p = modelViewMatrix * vec4(position, 1.0); n = normalize(normalMatrix * normal); e = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
  fragmentShader: 'uniform float seen; varying float t; varying vec3 n; varying vec3 e; void main() { float a = pow(1.0 - t, 1.7) * pow(abs(dot(normalize(n), normalize(e))), 1.4) * 0.6 * seen; gl_FragColor = vec4(vec3(1.0, 0.93, 0.74) * a, a); }',
});
/** The dark patch under a parked or moving car, where daylight cannot reach: it seats the car on the road. */
const under = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  vertexShader: 'varying vec2 q; void main() { q = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'varying vec2 q; void main() { vec2 d = smoothstep(vec2(1.0), vec2(0.62, 0.8), abs(q)); gl_FragColor = vec4(0.0, 0.0, 0.0, 0.62 * d.x * d.y); }',
});
export const TownCar: React.FC<{ id: ApprovedVehicleId; state: () => TownCarState }> = ({ id, state }) => {
  const gltf = useGLTF(townCarUrl(id)), [w, , l] = townCar(id).size;
  const rig = useMemo(() => {
    const scene = gltf.scene.clone(true), get = (n: string) => scene.getObjectByName(n) ?? null, lamps: Record<string, THREE.MeshStandardMaterial> = {}, wheels: { spin: THREE.Object3D; hub: THREE.Object3D; r: number; front: boolean; home: number; flat: Flat }[] = [];
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const glass = (m.material as THREE.Material).transparent;
      const mat = m.material as THREE.MeshStandardMaterial;
      // The car's own lamps light up, so each car needs its own copy of them.
      if (mat.name.startsWith('lamp_')) { m.material = lamps[mat.name] ??= mat.clone(); lamps[mat.name].emissive.set(mat.name === 'lamp_stop' ? '#ff0a05' : mat.name === 'lamp_head' ? '#fff1cf' : '#ff9a1e'); }
      // A little road dust low on the body and wheels.
      else if (!glass && mat.isMeshStandardMaterial) m.material = dusty(mat);
      m.castShadow = !glass; m.receiveShadow = true;
      // Panels draw from both sides; shadows come from their far side only, or the paint would shade itself in stripes.
      (m.material as THREE.Material).shadowSide = THREE.BackSide;
    });
    for (const n of ['Wheel_Front_L', 'Wheel_Front_R', 'Wheel_Rear_L', 'Wheel_Rear_R']) {
      const spin = get(n);
      if (!spin) continue;
      // The hub steers, the wheel inside it rolls.
      const hub = new THREE.Group();
      hub.position.copy(spin.position);
      spin.position.set(0, 0, 0);
      spin.parent!.add(hub);
      hub.add(spin);
      const flat: Flat = { value: new THREE.Vector4(0, -1, 0, 9) };
      spin.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && /^r0\.85/.test((m.material as THREE.Material).name)) m.material = squashy(m.material as THREE.Material, flat); });
      wheels.push({ spin, hub, r: (spin.userData.r as number) || 1.05, front: n.includes('Front'), home: hub.position.y, flat });
    }
    // Where each headlight sits, read from the car's own lamp shape: one beam leaves from each.
    const sum = [[0, 0, 0, 0], [0, 0, 0, 0]], v = new THREE.Vector3();
    scene.updateMatrixWorld(true);
    const home = scene.matrixWorld.clone().invert();
    scene.traverse((o) => {
      const m = o as THREE.Mesh, at = m.isMesh && (m.material as THREE.Material).name === 'lamp_head' ? m.geometry.getAttribute('position') : null;
      for (let i = 0; at && i < at.count; i++) { v.fromBufferAttribute(at, i).applyMatrix4(m.matrixWorld).applyMatrix4(home); const q = sum[v.x > 0 ? 0 : 1]; q[0] += v.x; q[1] += v.y; q[2] = Math.max(q[2], v.z); q[3]++; }
    });
    const heads = sum.map((q, i) => (q[3] ? [q[0] / q[3], q[1] / q[3], q[2]] : [i ? -2.3 : 2.3, 2.2, l / 2]) as [number, number, number]);
    return { scene, wheels, lamps, heads, door: get('Door_Leaf_Driver'), other: get('Door_Leaf_Passenger'), lid: get('Trunk_Lid_Hinge'), rear: [get('Door_Leaf_Rear_L'), get('Door_Leaf_Rear_R')], axis: new THREE.Vector3(...(townCar(id).wheel.n as [number, number, number])), wheel: get('Steering_Wheel') };
  }, [gltf.scene, l, id]);
  const at = useRef({ door: 0, other: 0, rl: 0, rr: 0, lid: 0 }), root = useRef<THREE.Group>(null), slots = useRef<number[]>([]), shafts = useRef<(THREE.Mesh | null)[]>([]);
  // Two headlights and one red glow behind, in the town's table of lights.
  useEffect(() => { const ids = takeBeams(3); slots.current = ids; return () => { slots.current = []; freeBeams(ids); }; }, []);
  useFrame(({ clock }, dt) => {
    const s = state(), a = at.current, k = Math.min(1, dt * 7);
    a.door += (s.door - a.door) * k; a.other += ((s.passengerDoor ?? 0) - a.other) * k;
    if (rig.door) rig.door.rotation.y = -1.15 * a.door;
    if (rig.other) rig.other.rotation.y = 1.15 * a.other;
    a.rl += ((s.rearDoors?.[0] ?? 0) - a.rl) * k; a.rr += ((s.rearDoors?.[1] ?? 0) - a.rr) * k;
    // The trunk lid swings up on its arms.
    if (rig.lid) { a.lid += ((s.trunk ?? 0) - a.lid) * Math.min(1, dt * 4.5); rig.lid.rotation.x = 1.12 * a.lid; }
    if (rig.rear[0]) rig.rear[0].rotation.y = -1.15 * a.rl;
    if (rig.rear[1]) rig.rear[1].rotation.y = 1.15 * a.rr;
    rig.wheels.forEach((q, i) => {
      q.hub.visible = !s.off?.[i];
      q.spin.rotation.x = s.rolled / q.r;
      const S = s.rig, steer = q.front ? s.steer : 0;
      if (!S?.g.ready) { q.hub.rotation.set(0, steer, 0, 'YXZ'); q.hub.position.y = q.home; q.flat.value.w = 9; return; }
      const side = q.hub.position.x > 0 ? 1 : -1, up = S.g.w[i] - bodyAt(S.g, q.hub.position.x, q.hub.position.z);
      q.hub.position.y = q.home + Math.max(-0.42, Math.min(0.34, up));
      q.hub.rotation.set(0, steer, (-side * S.g.camber[i] * Math.PI) / 180, 'YXZ');
      // The road, seen from inside the turning wheel.
      const a = q.spin.rotation.x; q.flat.value.set(0, -Math.cos(a), Math.sin(a), q.r - Math.max(0, S.g.ground[i] - S.g.w[i]));
    });
    if (rig.wheel) rig.wheel.quaternion.setFromAxisAngle(rig.axis, s.steer * WHEEL_TURN);
    const L = rig.lamps, on = clock.elapsedTime % 0.8 < 0.4, glow = (n: string, v: number) => { if (L[n]) L[n].emissiveIntensity = v; };
    glow('lamp_stop', s.braking ? 1.5 : s.lights ? 0.45 : 0.08);
    const seen = lampSeen(nightLevel.now); shaftMaterial.uniforms.seen.value = seen;
    // By day a lit lamp is only a pale lens; after dark it glares.
    glow('lamp_head', s.lights ? 0.35 + 1.5 * seen : 0.06);
    glow('lamp_turn_L', on && s.blinker === -1 ? 2.2 : 0.05);
    glow('lamp_turn_R', on && s.blinker === 1 ? 2.2 : 0.05);
    const g = root.current, ids = slots.current;
    if (g && ids.length) {
      g.updateWorldMatrix(true, false);
      rig.heads.forEach(([x, y, z], i) => {
        if (ids[i] === undefined) return;
        if (!s.lights) return beamOff(ids[i]);
        setBeam(ids[i], bp.set(x, y, z + 0.1).applyMatrix4(g.matrixWorld), bd.set(x * 0.25, -y, 26).transformDirection(g.matrixWorld), 125, 0.3);
      });
      if (ids[2] !== undefined) { if (s.lights || s.braking) setBeam(ids[2], bp.set(0, 2.3, -l / 2 - 0.3).applyMatrix4(g.matrixWorld), bd.set(0, -0.5, -1).transformDirection(g.matrixWorld), s.braking ? -9 : -3, 1.25); else beamOff(ids[2]); }
    }
    for (const m of shafts.current) if (m) m.visible = !!s.lights && seen > 0.01;
  });
  return (
    <group ref={root}>
      <primitive object={rig.scene} />
      <CarMusic id={id} state={state} />
      <Wipers id={id} state={state} />
      <mesh material={under} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]} raycast={() => {}} renderOrder={1}><planeGeometry args={[w * 1.12, l * 1.04]} /></mesh>
      {rig.heads.map(([x, y, z], i) => (
        <group key={i}>
          <mesh ref={(m) => { shafts.current[i] = m; }} visible={false} geometry={SHAFT} material={shaftMaterial} position={[x, y, z - 0.7]} rotation={[0.045, x * 0.012, 0]} raycast={() => {}} renderOrder={3} />
        </group>
      ))}
    </group>
  );
};
