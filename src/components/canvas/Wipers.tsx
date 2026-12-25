/** Two wiper arms on the windshield. They park along the bottom of the glass and sweep faster as the rain gets harder. */
import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { carDash } from '../../engine/carMusic';
import { air, wiperPace } from '../../engine/downtown/weather';
import type { ApprovedVehicleId } from '../../engine/vehicleRules';
import { bladePace } from '../../engine/downtown/garage';
import { careNow } from '../../store/useDowntownStore';
import { box, can, tint } from './shapes';
import type { TownCarState } from './TownCar';

const SWEEP = 1.36, mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.15 });
/** Along +x from the turning post; -z is away from the glass. */
function arm(reach: number, blade: number): THREE.BufferGeometry {
  const mid = reach, half = blade / 2, k = '#17191c', out: THREE.BufferGeometry[] = [];
  out.push(can(0.062, 0.075, 0.07, -0.085, '#22252a', 28), can(0.034, 0.045, 0.02, -0.1, '#3a3e45', 24)); // post and its cap
  // The arm tapers from the post, bends down to the glass, and holds the blade by a clip.
  const spine = new THREE.Shape(); spine.moveTo(0, -0.05); spine.lineTo(mid * 0.55, -0.026); spine.lineTo(mid + 0.02, -0.014); spine.lineTo(mid + 0.02, 0.014); spine.lineTo(mid * 0.55, 0.026); spine.lineTo(0, 0.05);
  out.push(tint(new THREE.ExtrudeGeometry(spine, { depth: 0.016, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.005, bevelSegments: 2 }).translate(0, 0, -0.085), k), box(0.12, 0.05, 0.045, 0.01, mid, 0, -0.056, '#2b2f35'));
  // One-piece blade: a curved spoiler along the top, the thin rubber edge under it, and end caps.
  const top = new THREE.Shape(); top.moveTo(-0.026, 0); top.quadraticCurveTo(-0.01, -0.034, 0.012, -0.036); top.quadraticCurveTo(0.018, -0.012, 0.026, 0); top.lineTo(-0.026, 0);
  out.push(tint(new THREE.ExtrudeGeometry(top, { depth: blade, bevelEnabled: false, curveSegments: 5 }).rotateY(Math.PI / 2).rotateX(-Math.PI / 2).translate(mid - half, 0, -0.026), '#1e2125'), box(blade * 0.985, 0.007, 0.03, 0.002, mid, 0, -0.016, '#08090a'), box(0.045, 0.05, 0.034, 0.01, mid - half, 0, -0.036, k), box(0.045, 0.05, 0.034, 0.01, mid + half, 0, -0.036, k));
  return mergeGeometries(out.map((g) => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); return q; }));
}
export const Wipers: React.FC<{ id: ApprovedVehicleId; state: () => TownCarState }> = ({ id, state }) => {
  const parts = useMemo(() => {
    const d = carDash(id).wipers, get = (p: string) => d.arms.find((a) => a.part === p)!, n = new THREE.Vector3(...(d.n as [number, number, number])), up = new THREE.Vector3(0, n.z, -n.y), basis = new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), up, n.clone().negate()), v = new THREE.Vector3();
    return [1, 2].map((i) => {
      const post = get(`Wiper_Pivot_${i}`).at, blade = get(`Wiper_Blade_${i}`);
      v.set(blade.at[0] - post[0], blade.at[1] - post[1], blade.at[2] - post[2]); const lift = v.dot(n), rest = Math.atan2(v.dot(up), -v.x);
      return { at: new THREE.Vector3(...(post as [number, number, number])).addScaledVector(n, Math.max(0, lift) + 0.02), rest, turn: new THREE.Quaternion().setFromRotationMatrix(basis), geo: arm(Math.hypot(v.x, v.dot(up)), blade.w) };
    });
  }, [id]);
  const refs = useRef<(THREE.Mesh | null)[]>([]), t = useRef(0);
  useFrame((_, dt) => {
    const s = state(), pace = s.manned ? wiperPace(air.rain) * (s.uid ? bladePace(careNow()) : 1) : 0;
    // A sweep that has begun always finishes at the bottom.
    if (pace > 0) t.current = (t.current + dt * pace) % 1; else if (t.current > 0) t.current = t.current + dt * 0.8 >= 1 ? 0 : t.current + dt * 0.8;
    const a = (0.5 - 0.5 * Math.cos(t.current * Math.PI * 2)) * SWEEP;
    parts.forEach((p, i) => { const m = refs.current[i]; if (m) m.rotation.z = p.rest + a; });
  });
  return <>{parts.map((p, i) => <group key={i} position={p.at} quaternion={p.turn}><mesh ref={(m) => { refs.current[i] = m; }} geometry={p.geo} material={mat} castShadow raycast={() => {}} /></group>)}</>;
};
