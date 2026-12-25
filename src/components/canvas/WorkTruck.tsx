/** Any of the town's work vehicles: wheels roll, lamps, flashers and beacons work, and two beams light the road. */
import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { beamOff, freeBeams, installTownLights, setBeam, takeBeams } from '../../engine/downtown/townLights';
import { useLiteScene } from './townLite';
import { mergeRig, type MergedRig, type RigPart } from './mergedRig';

installTownLights();
export interface TruckSpec { url: string; len: number; wide: number; seat: [number, number, number]; head: [number, number, number]; axles: [string, number, number][]; /** Where the roof beacon sits. */ beacon?: [number, number, number] }
const lod = (n: string) => `/models/lod/fleet_truck_${n}_lod1.glb`;
/** Sizes read off the models (feet, front bumper at z = 0, body behind it). `axles`: name, height, z. */
export const TRUCKS = {
  plumb: { url: lod('service_plumb'), len: 23.1, wide: 8.2, seat: [1.6, 4.3, -7], head: [1.95, 3.6, -0.3], axles: [['Front', 1.3, -3], ['Rear', 1.3, -15.6]], beacon: [0, 8.55, -7] },
  electric: { url: lod('service_electric'), len: 23.1, wide: 8.2, seat: [1.6, 4.3, -7], head: [1.95, 3.6, -0.3], axles: [['Front', 1.3, -3], ['Rear', 1.3, -15.6]], beacon: [0, 8.55, -7] },
  bucket: { url: lod('bucket_55'), len: 31.5, wide: 8.4, seat: [1.8, 4.8, -7.8], head: [3.1, 4, -1.2], axles: [['Front', 1.8, -3.2], ['Rear', 1.7, -21.5]], beacon: [0, 9.45, -8.2] },
  tow: { url: lod('tow_wrecker'), len: 28, wide: 8.4, seat: [1.6, 4.3, -7], head: [1.95, 3.6, -0.3], axles: [['Front', 1.7, -3.2], ['Rear', 1.7, -19]], beacon: [0, 8.55, -7] },
  dump: { url: lod('dump_tandem'), len: 28, wide: 8.6, seat: [1.8, 4.8, -7.8], head: [3.1, 4, -1.2], axles: [['Front', 1.8, -3.6], ['Rear', 1.7, -19.4], ['Rear2', 1.7, -23.9]], beacon: [0, 9.45, -8.2] },
  police: { url: '/models/phase12_vehicles/fleet_truck_police_cruiser.glb', len: 16.6, wide: 6.4, seat: [1.25, 2.1, -9.4], head: [2.1, 2.3, -0.4], axles: [['Front', 1.2, -3.3], ['Rear', 1.2, -13.1]] },
} as const satisfies Record<string, TruckSpec>;
export type TruckId = keyof typeof TRUCKS;
export interface TruckState { rolled: number; lights?: boolean; hazards?: boolean; braking?: boolean; beacon?: boolean }

const bp = new THREE.Vector3(), bd = new THREE.Vector3(), dome = new THREE.CylinderGeometry(0.28, 0.36, 0.42, 16), foot = new THREE.CylinderGeometry(0.42, 0.42, 0.1, 16), dark = new THREE.MeshStandardMaterial({ color: '#22252a', roughness: 0.7 });
/** The model's middle is at the group's origin and its front points to +z. */
export const WorkTruck: React.FC<{ id: TruckId; state: () => TruckState; parts?: readonly RigPart[]; rig?: React.MutableRefObject<MergedRig | null>; children?: React.ReactNode }> = ({ id, state, parts, rig: out, children }) => {
  const s: TruckSpec = TRUCKS[id], scene = useLiteScene(s.url), root = useRef<THREE.Group>(null), slots = useRef<number[]>([]);
  const rig = useMemo(() => {
    const axles = s.axles.map(([k, y, z]): RigPart => ({ key: k, test: new RegExp(`^(Tire|Wheel)_${k}_`), pivot: [0, y, z] }));
    return mergeRig(id, scene, [...axles, ...(parts ?? [])]);
  }, [scene, id, s, parts]);
  const amber = useMemo(() => new THREE.MeshStandardMaterial({ color: '#ff9b1c', emissive: '#ff8a10', emissiveIntensity: 0.1, transparent: true, opacity: 0.9 }), []);
  useEffect(() => { if (out) out.current = rig; }, [out, rig]);
  useEffect(() => { const ids = takeBeams(3); slots.current = ids; return () => { slots.current = []; freeBeams(ids); }; }, []);
  useFrame(({ clock }) => {
    const q = state(), t = clock.elapsedTime, on = t % 0.9 < 0.45, L = rig.lamps, glow = (k: string, v: number) => { if (L[k]) L[k].emissiveIntensity = v; };
    for (const [k, y] of s.axles) rig.parts[k].rotation.x = q.rolled / y;
    glow('head', q.lights ? 2 : 0.08); glow('tail', q.braking ? 1.8 : q.lights ? 0.5 : 0.08); glow('turn', q.hazards && on ? 2.4 : 0.05); glow('marker', q.lights ? 1.2 : 0.06);
    const spin = q.beacon ? Math.pow(Math.max(0, Math.cos(t * 7)), 4) : 0;
    amber.emissiveIntensity = 0.1 + spin * 3; glow('beacon', 0.1 + spin * 3);
    glow('blue', q.beacon ? (t % 0.5 < 0.25 ? 4 : 0.1) : 0.05); glow('red', q.beacon ? (t % 0.5 < 0.25 ? 0.1 : 4) : 0.05);
    const g = root.current, ids = slots.current;
    if (!g || ids.length < 3) return;
    g.updateWorldMatrix(true, false);
    const [hx, hy, hz] = s.head;
    [1, -1].forEach((k, i) => (q.lights ? setBeam(ids[i], bp.set(k * hx, hy, hz + s.len / 2 + 0.2).applyMatrix4(g.matrixWorld), bd.set(k * 0.5, -hy, 27).transformDirection(g.matrixWorld), 125, 0.3) : beamOff(ids[i])));
    // The beacon's beam sweeps round; by day it is too weak to matter.
    if (q.beacon && s.beacon) setBeam(ids[2], bp.set(0, s.beacon[1] + 0.2, s.beacon[2] + s.len / 2).applyMatrix4(g.matrixWorld), bd.set(Math.sin(t * 7), -0.42, Math.cos(t * 7)).transformDirection(g.matrixWorld), 16, 0.5);
    else if (q.lights || q.braking) setBeam(ids[2], bp.set(0, 2.6, -s.len / 2 - 0.3).applyMatrix4(g.matrixWorld), bd.set(0, -0.5, -1).transformDirection(g.matrixWorld), q.braking ? -9 : -3, 1.25);
    else beamOff(ids[2]);
  });
  return (
    <group ref={root}>
      <group position={[0, 0, s.len / 2]}>
        <primitive object={rig.root} />
        {s.beacon && <group position={s.beacon}><mesh geometry={foot} material={dark} position={[0, -0.22, 0]} /><mesh geometry={dome} material={amber} /></group>}
        {children}
      </group>
    </group>
  );
};
