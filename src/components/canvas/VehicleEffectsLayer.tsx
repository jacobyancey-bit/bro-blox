import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import {
  liveVehicleMotion,
  useInteractiveAssetsStore,
} from '../../store/useInteractiveAssetsStore';
import { vehicleLocalToWorld } from '../../engine/vehicleDrive';

interface SmokePuff {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  size: number;
  color: THREE.Color;
}

interface SkidMark {
  x: number;
  y: number;
  z: number;
  rotY: number;
  age: number;
}

const MAX_PUFFS = 48;
const MAX_SKIDS = 64;

/**
 * Lightweight pooled 3D FX layer for driven vehicles:
 * - Tire smoke (asphalt burnout) & dirt/grass dust clouds from rear tires
 * - Subtle tailpipe exhaust puffs when revving
 * - Fading dark rubber skid marks on concrete/asphalt during Space burnouts
 */
export const VehicleEffectsLayer: React.FC = () => {
  const puffMeshRef = useRef<THREE.InstancedMesh>(null);
  const skidMeshRef = useRef<THREE.InstancedMesh>(null);
  const puffsRef = useRef<SmokePuff[]>([]);
  const skidsRef = useRef<SkidMark[]>([]);
  const emitAccumRef = useRef(0);
  const skidAccumRef = useRef(0);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const smokeColor = useMemo(() => new THREE.Color('#e2e8f0'), []);
  const dirtColor = useMemo(() => new THREE.Color('#a68b6b'), []);
  const grassColor = useMemo(() => new THREE.Color('#86a374'), []);
  const exhaustColor = useMemo(() => new THREE.Color('#cbd5e1'), []);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const st = useInteractiveAssetsStore.getState();
    const uid = st.drivingVehicleUid;

    if (uid) {
      const veh = st.items.find((i) => i.uid === uid);
      const m = liveVehicleMotion[uid];
      if (veh && m) {
        const absSpd = Math.abs(m.speedFtS);
        const wantsSmoke = m.isPeelingOut || (absSpd > 10 && m.terrain !== 'asphalt');
        emitAccumRef.current += dt;

        // Tire smoke / dirt spray + subtle exhaust puff
        const interval = m.isPeelingOut ? 0.055 : 0.16;
        if (emitAccumRef.current >= interval) {
          emitAccumRef.current = 0;
          if (wantsSmoke) {
            const col = m.terrain === 'dirt' ? dirtColor : m.terrain === 'grass' ? grassColor : smokeColor;
            for (const side of [-3.2, 3.2]) {
              const w = vehicleLocalToWorld(veh.position, veh.rotationY, [side, 0.35, -4.5]);
              if (puffsRef.current.length >= MAX_PUFFS) puffsRef.current.shift();
              puffsRef.current.push({
                x: w[0] + (Math.random() - 0.5) * 0.4,
                y: w[1],
                z: w[2] + (Math.random() - 0.5) * 0.4,
                vx: (Math.random() - 0.5) * 1.4,
                vy: 1.4 + Math.random() * 1.2,
                vz: (Math.random() - 0.5) * 1.4,
                age: 0,
                maxAge: m.isPeelingOut ? 0.85 : 0.55,
                size: m.isPeelingOut ? 0.55 : 0.35,
                color: col,
              });
            }
          } else if (absSpd > 2 || (m.rpm ?? 800) > 2200) {
            // Subtle tailpipe exhaust puff
            const ex = vehicleLocalToWorld(veh.position, veh.rotationY, [-1.9, 0.85, -7.8]);
            if (puffsRef.current.length >= MAX_PUFFS) puffsRef.current.shift();
            puffsRef.current.push({
              x: ex[0],
              y: ex[1],
              z: ex[2],
              vx: -Math.sin(veh.rotationY) * 1.2,
              vy: 0.75,
              vz: -Math.cos(veh.rotationY) * 1.2,
              age: 0,
              maxAge: 0.45,
              size: 0.22,
              color: exhaustColor,
            });
          }
        }

        // Skid marks on asphalt/concrete during burnouts
        if (m.isPeelingOut && m.terrain === 'asphalt') {
          skidAccumRef.current += dt;
          if (skidAccumRef.current >= 0.06) {
            skidAccumRef.current = 0;
            for (const side of [-3.2, 3.2]) {
              const w = vehicleLocalToWorld(veh.position, veh.rotationY, [side, 0.06, -4.5]);
              if (skidsRef.current.length >= MAX_SKIDS) skidsRef.current.shift();
              skidsRef.current.push({ x: w[0], y: w[1], z: w[2], rotY: veh.rotationY, age: 0 });
            }
          }
        }
      }
    }

    // Update smoke/dust puffs
    const puffs = puffsRef.current;
    for (let i = puffs.length - 1; i >= 0; i--) {
      const p = puffs[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        puffs.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy *= 0.96;
    }
    const pMesh = puffMeshRef.current;
    if (pMesh) {
      for (let i = 0; i < MAX_PUFFS; i++) {
        if (i < puffs.length) {
          const p = puffs[i];
          const t = p.age / p.maxAge;
          const sc = p.size * (0.6 + t * 1.4) * (1 - t * 0.7);
          dummy.position.set(p.x, p.y, p.z);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.setScalar(Math.max(0.001, sc));
          dummy.updateMatrix();
          pMesh.setMatrixAt(i, dummy.matrix);
          pMesh.setColorAt(i, p.color);
        } else {
          dummy.position.set(0, -100, 0);
          dummy.scale.setScalar(0.0001);
          dummy.updateMatrix();
          pMesh.setMatrixAt(i, dummy.matrix);
        }
      }
      pMesh.instanceMatrix.needsUpdate = true;
      if (pMesh.instanceColor) pMesh.instanceColor.needsUpdate = true;
    }

    // Update fading skid marks
    const skids = skidsRef.current;
    for (let i = skids.length - 1; i >= 0; i--) {
      skids[i].age += dt;
      if (skids[i].age > 8.0) skids.splice(i, 1);
    }
    const sMesh = skidMeshRef.current;
    if (sMesh) {
      for (let i = 0; i < MAX_SKIDS; i++) {
        if (i < skids.length) {
          const sk = skids[i];
          const fade = Math.max(0.01, 1 - sk.age / 8.0);
          dummy.position.set(sk.x, sk.y, sk.z);
          dummy.rotation.set(-Math.PI / 2, 0, sk.rotY);
          dummy.scale.set(0.85 * fade, 1.3, 1);
          dummy.updateMatrix();
          sMesh.setMatrixAt(i, dummy.matrix);
        } else {
          dummy.position.set(0, -100, 0);
          dummy.scale.setScalar(0.0001);
          dummy.updateMatrix();
          sMesh.setMatrixAt(i, dummy.matrix);
        }
      }
      sMesh.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group name="vehicle-effects-layer">
      <instancedMesh ref={puffMeshRef} args={[undefined, undefined, MAX_PUFFS]} frustumCulled={false}>
        <dodecahedronGeometry args={[1, 1]} />
        <meshStandardMaterial transparent opacity={0.42} roughness={0.95} depthWrite={false} />
      </instancedMesh>
      <instancedMesh ref={skidMeshRef} args={[undefined, undefined, MAX_SKIDS]} frustumCulled={false}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial color="#18181b" transparent opacity={0.48} depthWrite={false} />
      </instancedMesh>
    </group>
  );
};
