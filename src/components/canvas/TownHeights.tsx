/** The hillside: rock faces, the ladders up them, the marked places to jump down, and the ladder the player carries. */
import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { SHELVES, surfaceY } from '../../engine/downtown/ground';
import { DROPS, FOLDED_FT, LADDERS, OVER_TOP_FT, RUNG_FT, carried, type Ladder } from '../../engine/downtown/heights';
import { HILL_GREEN, HILL_ROCKS, noise3, rockAt } from '../../engine/downtown/hillside';
import { GARDEN_ROCKS } from '../../engine/downtown/gardens';
import { asRock } from '../../engine/downtown/rockTexture';
import { KitCopies } from './TownRoofs';
import { cameraHandoff } from '../../engine/cameraHandoff';
import { townCar } from '../../engine/vehicleRules';
import { useDowntownStore } from '../../store/useDowntownStore';
import { liveAssetGroups, useInteractiveAssetsStore } from '../../store/useInteractiveAssetsStore';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const hash = (x: number, y: number, z: number) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };

/** Weathered rock standing just in front of the steep ground: rounded layers and ribs, smooth all over, with moss on its ledges. */
function rockFace(n: number): THREE.BufferGeometry {
  const s = SHELVES[n], X0 = s.x0 - 22, X1 = s.x1 + 22, nx = Math.round((X1 - X0) / 0.5), ny = 30, pos: number[] = [], ix: number[] = [], col: number[] = [], c = new THREE.Color();
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) pos.push(...rockAt(n, X0 + ((X1 - X0) * i) / nx, j / ny));
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const a = i * (ny + 1) + j, b = a + ny + 1; ix.push(a, b, b + 1, a, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.computeVertexNormals();
  const N = g.getAttribute('normal'), dark = new THREE.Color('#5b564e'), warm = new THREE.Color('#a8977b'), moss = new THREE.Color('#56712f');
  for (let i = 0; i < N.count; i++) {
    const [x, y, z] = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], j = i % (ny + 1), band = noise3(2, y * 0.8 + noise3(x * 0.08, 3, n) * 2, n), grain = noise3(x * 1.7, y * 1.7, z), hollow = Math.max(0, -N.getY(i));
    c.set('#8f897d').lerp(dark, band * 0.6).lerp(warm, grain * 0.3).multiplyScalar(0.98 - hollow * 0.55 + (noise3(x * 5, y * 5, z * 5) - 0.5) * 0.16);
    c.lerp(moss, Math.min(0.85, Math.max(0, N.getY(i) - 0.18) * 1.7 * noise3(x * 0.5, y * 0.4, 7) + Math.max(0, (j / ny - 0.86 + (noise3(x * 0.7, 1, n) - 0.5) * 0.22) * 6) + (j < 4 ? 0.45 * grain : 0)));
    col.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g;
}
const rock = asRock(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94 }));
const greenery = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, side: THREE.DoubleSide });
/** Everything that grows on rock face `n` and hugs its shape: grass that hangs over the lip, vines that trail down, ivy in the hollows, moss cushions and small flowers. */
function cliffGreen(n: number): THREE.BufferGeometry {
  const s = SHELVES[n], pos: number[] = [], nor: number[] = [], col: number[] = [], c = new THREE.Color(), a = new THREE.Vector3(), e = new THREE.Vector3(), side = new THREE.Vector3(), out = new THREE.Vector3(), q = new THREE.Vector3();
  let k = n * 911 + 5; const r = () => hash(k++, n, 3), X0 = s.x0 - 12, X1 = s.x1 + 12;
  const open = (x: number, pad: number) => LADDERS.every((l) => Math.abs(l.z - s.z1) > 6 || Math.abs(l.x - x) > pad) && DROPS.every((d) => Math.abs(d.z - s.z1) > 9 || Math.abs(d.x - x) > pad + 1);
  const tri = (p: THREE.Vector3[], shade: number) => p.forEach((v) => { pos.push(v.x, v.y, v.z); nor.push(out.x, out.y, out.z); col.push(c.r * shade, c.g * shade, c.b * shade); });
  /** A pointed leaf lying `at` the rock, hanging in direction `d`. */
  const leaf = (at: THREE.Vector3, d: THREE.Vector3, L: number, w: number) => {
    side.crossVectors(d, out).normalize(); const m = at.clone().addScaledVector(d, L * 0.42).addScaledVector(out, L * 0.22), tip = at.clone().addScaledVector(d, L), l = m.clone().addScaledVector(side, w / 2).addScaledVector(out, -w * 0.16), t = m.clone().addScaledVector(side, -w / 2).addScaledVector(out, -w * 0.16);
    tri([at, l, m], 0.86); tri([m, l, tip], 1.02); tri([at, m, t], 1); tri([m, tip, t], 1.12);
  };
  const lay = (x: number, v: number) => { const p = rockAt(n, x, v), m0 = Math.min(0.97, v), p0 = m0 === v ? p : rockAt(n, x, m0), u = rockAt(n, x, m0 + 0.03), w = rockAt(n, x + 0.4, v); a.set(...p); q.set(u[0] - p0[0], u[1] - p0[1], u[2] - p0[2]); e.set(w[0] - p[0], w[1] - p[1], w[2] - p[2]); out.crossVectors(e, q).normalize(); if (out.z < 0) out.negate(); return q.length() > 0.01; };
  const greens = ['#4d6b2a', '#5f7f33', '#3d5a26', '#6d8a3c', '#577238'], tall = (x: number) => rockAt(n, x, 1)[1] - rockAt(n, x, 0)[1];
  // Grass along the lip, bent over the edge.
  for (let x0 = X0; x0 < X1; x0 += 0.05) {
    const x = x0 + (r() - 0.5) * 0.3;
    if (!open(x, 1.1) || tall(x) < 1.4 || noise3(x * 0.35, 8, n) < 0.16 + r() * 0.2) continue;
    lay(x, 0.985); const reach = 0.35 + r() * 0.75, drop = 0.25 + r() * 1.15, rise = 0.2 + r() * 0.55, w = 0.026 + r() * 0.03, sw = (r() - 0.5) * 0.7, z0 = a.z - 0.25 - r() * 0.7, y0 = a.y - 0.05;
    c.set(greens[Math.floor(r() * 5)]).multiplyScalar(0.85 + r() * 0.5); out.set(0, 0.75, 0.65);
    const P = (t: number, o: number) => new THREE.Vector3(x + sw * t + o * (1 - t * 0.8), y0 + rise * Math.sin(Math.min(1, t * 1.7) * 2.4) - drop * t * t, z0 + reach * t * 1.7);
    for (const [t0, t1] of [[0, 0.4], [0.4, 0.75]] as const) { tri([P(t0, w), P(t0, -w), P(t1, -w)], 0.75 + t0 * 0.5); tri([P(t0, w), P(t1, -w), P(t1, w)], 0.75 + t0 * 0.5); }
    tri([P(0.75, w), P(0.75, -w), P(1, 0)], 1.15);
  }
  // Vines in groups, each strand feeling its way down the stone.
  for (let x = X0; x < X1; x += 0.5) {
    if (!open(x, 1.7) || tall(x) < 3) continue; const thick = noise3(x * 0.13, 2, n + 4); if (thick < 0.42) continue;
    const far = (thick - 0.36) * 1.5 * (0.55 + r() * 0.7), H = tall(x), steps = Math.ceil((far * H) / 0.17); let px = x + (r() - 0.5) * 0.5;
    c.set(greens[Math.floor(r() * 5)]);
    for (let i = 0; i < steps; i++) {
      const v = 1 - (i / steps) * far; if (v < 0.05 || !lay(px, v)) break; px += (r() - 0.5) * 0.2 + Math.sin(i * 0.4 + x) * 0.03;
      const at = a.clone().addScaledVector(out, 0.05 + r() * 0.12), tone = c.clone(); c.multiplyScalar(0.72 + r() * 0.6);
      e.set((r() - 0.5) * 1.6, -0.9, 0.15).normalize(); leaf(at, e.clone(), 0.26 + r() * 0.16, 0.24); if (r() < 0.6) { e.set((r() - 0.5) * 2.4, -0.4, 0.3).normalize(); leaf(at, e.clone(), 0.22 + r() * 0.12, 0.2); }
      c.copy(tone);
    }
  }
  // Ivy and moss cushions in hollows and on ledges, some with small flowers.
  for (let i = 0; i < (X1 - X0) * 1.7; i++) {
    const x = X0 + r() * (X1 - X0), v = 0.06 + r() * 0.86; if (!open(x, 1.5) || tall(x) < 2) continue; lay(x, v); const up = out.y; if (up < 0.1 && r() < 0.72) continue;
    const R = 0.45 + r() * 1.05, H = tall(x), flower = r() < 0.22, tint = ['#f0e4ee', '#e9c84a', '#c58ad0'][Math.floor(r() * 3)], g0 = greens[Math.floor(r() * 5)];
    for (let j = 0; j < 34 * R * R + 14; j++) {
      const an = r() * 6.283, d = Math.sqrt(r()) * R; if (!lay(x + Math.cos(an) * d, Math.min(0.97, Math.max(0.02, v + (Math.sin(an) * d * 0.6) / H)))) continue;
      const at = a.clone().addScaledVector(out, 0.03 + (1 - d / R) * 0.2 * r()); c.set(g0).multiplyScalar(0.72 + r() * 0.62); e.set(Math.cos(an) + (r() - 0.5), -0.35 + r() * 0.8, 0.25).normalize(); leaf(at, e.clone(), 0.2 + r() * 0.15, 0.17);
      if (flower && r() < 0.3) { c.set(tint); at.addScaledVector(out, 0.16); for (let m = 0; m < 5; m++) { e.set(Math.cos(m * 1.257), Math.sin(m * 1.257), 0.2).normalize(); leaf(at, e.clone(), 0.1, 0.085); } }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g;
}
/** Three loose stones of the same rock: rounded, creased, mossy on top, half a foot of earth stain at the bottom. */
const stones = [0, 1, 2].map((k) => {
  const g = mergeVertices(new THREE.IcosahedronGeometry(1, 9).deleteAttribute('normal').deleteAttribute('uv')), P = g.getAttribute('position'), v = new THREE.Vector3(), col: number[] = [], c = new THREE.Color(), flat = [0.62, 0.78, 0.55][k], long = [1.15, 0.95, 1.3][k];
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i); const q = [v.x * 1.3 + k * 9, v.y * 1.3, v.z * 1.3] as const, big = noise3(...q), crease = Math.sqrt(Math.abs(noise3(q[0] * 1.6, q[1] * 1.6, q[2] * 1.6) * 2 - 1));
    // Flattened sides, as if it had split off the face.
    const r = Math.min(0.72 + big * 0.55 + crease * 0.14, 0.94 / Math.max(0.2, Math.abs(v.x * 0.8 + v.z * 0.6)), 0.9 / Math.max(0.2, Math.abs(v.y)));
    P.setXYZ(i, v.x * r * long, v.y * r * flat, v.z * r);
  }
  g.computeVertexNormals(); const N = g.getAttribute('normal');
  for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); const n = noise3(v.x * 3 + k, v.y * 5, v.z * 3), f = noise3(v.x * 11, v.y * 11, v.z * 11); c.set('#8f897d').lerp(new THREE.Color('#5b564e'), n * 0.7).multiplyScalar(0.9 + f * 0.2).lerp(new THREE.Color('#56712f'), Math.max(0, N.getY(i) - 0.55) * 1.5 * noise3(v.x * 2.2, 5, v.z * 2.2)).lerp(new THREE.Color('#4d3f2a'), Math.max(0, -0.05 - v.y) * 1.4); col.push(c.r, c.g, c.b); }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g;
});
const Stones: React.FC = () => {
  const g = useMemo(() => {
    const out = new THREE.Group(), o = new THREE.Object3D();
    stones.forEach((geo, k) => { const list = [...HILL_ROCKS, ...GARDEN_ROCKS].filter((r) => r.kind === k), m = new THREE.InstancedMesh(geo, rock, list.length); list.forEach((r, i) => { o.position.set(r.x, r.y, r.z); o.rotation.set(r.tilt, r.yaw, 0, 'YXZ'); o.scale.setScalar(r.r); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.castShadow = m.receiveShadow = true; m.raycast = () => {}; m.computeBoundingSphere(); out.add(m); });
    return out;
  }, []);
  return <primitive object={g} />;
};

const ladderCache = new Map<string, THREE.BufferGeometry>();
/** A ladder standing up from its foot: two rails, a round rung every foot, rubber feet. */
function ladderGeometry(len: number, wide = 1.45, rail = 0.1): THREE.BufferGeometry {
  const key = `${len.toFixed(1)}|${wide}`; let g = ladderCache.get(key);
  if (!g) {
    const parts: THREE.BufferGeometry[] = [];
    for (const k of [1, -1]) { parts.push(new THREE.BoxGeometry(rail * 0.6, len, rail * 2).translate((k * wide) / 2, len / 2, 0)); parts.push(new THREE.BoxGeometry(rail * 1.3, 0.16, rail * 3).translate((k * wide) / 2, 0.08, 0)); }
    for (let y = RUNG_FT; y < len - 0.2; y += RUNG_FT) parts.push(new THREE.CylinderGeometry(0.055, 0.055, wide, 10).rotateZ(Math.PI / 2).translate(0, y, 0));
    g = mergeGeometries(parts)!; ladderCache.set(key, g);
  }
  return g;
}
const steel = new THREE.MeshStandardMaterial({ color: '#c8791f', roughness: 0.55, metalness: 0.4 }), alu = new THREE.MeshStandardMaterial({ color: '#c9ced4', roughness: 0.42, metalness: 0.25 });
const tilt = (l: Ladder) => Math.atan2(l.run, l.y1 - l.y0), span = (l: Ladder) => Math.hypot(l.run, l.y1 - l.y0) + OVER_TOP_FT;

const post = new THREE.CylinderGeometry(0.13, 0.15, 3.4, 12).translate(0, 1.7, 0), orange = new THREE.MeshStandardMaterial({ color: '#e8641e', roughness: 0.6 }), white = new THREE.MeshStandardMaterial({ color: '#f3efe6', roughness: 0.7 });
const board = new THREE.BoxGeometry(2.5, 0.9, 0.1), leafShape = new THREE.CircleGeometry(0.21, 5), leafMat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.9 });
let sign: THREE.CanvasTexture | null = null;
function dropSign() {
  if (sign) return sign;
  const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = 500; c.height = 180;
  g.fillStyle = '#e8641e'; g.fillRect(0, 0, 500, 180); g.fillStyle = '#fffaf0'; g.font = '800 74px "Trebuchet MS", sans-serif'; g.textAlign = 'center'; g.fillText('DROP-OFF', 250, 82); g.font = '700 42px "Trebuchet MS", sans-serif'; g.fillText('leaf pile below', 250, 144);
  sign = new THREE.CanvasTexture(c); sign.colorSpace = THREE.SRGBColorSpace; return sign;
}
/** A heap of fallen leaves big enough to land in. */
const LeafPile: React.FC<{ x: number; z: number }> = ({ x, z }) => {
  const mesh = useMemo(() => {
    const n = 900, m = new THREE.InstancedMesh(leafShape, leafMat, n), q = new THREE.Object3D(), c = new THREE.Color(), tones = ['#b5561f', '#c98a2b', '#8f3b1c', '#a8752f', '#7d5a2a', '#d0a23c'];
    for (let i = 0; i < n; i++) { const a = i * 2.39996, r = Math.sqrt((i + 0.5) / n) * 3.7, h = 1.5 * Math.pow(Math.max(0, 1 - (r / 3.7) ** 2), 0.8); q.position.set(Math.cos(a) * r, h + hash(i, 1, 2) * 0.16, Math.sin(a) * r * 0.75); q.rotation.set(-1.57 + (hash(i, 3, 1) - 0.5) * 1.7, 0, hash(i, 5, 8) * 6.3); q.scale.setScalar(0.8 + hash(i, 9, 4) * 0.7); q.updateMatrix(); m.setMatrixAt(i, q.matrix); m.setColorAt(i, c.set(tones[Math.floor(hash(i, 7, 7) * 6)]).multiplyScalar(0.8 + hash(i, 2, 6) * 0.4)); }
    m.castShadow = m.receiveShadow = true; m.raycast = () => {}; return m;
  }, []);
  return <group position={[x, surfaceY(x, z), z]}><mesh scale={[3.4, 1.4, 2.5]} receiveShadow raycast={() => {}}><sphereGeometry args={[1, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2]} /><meshStandardMaterial color="#7a4a22" roughness={1} /></mesh><primitive object={mesh} /></group>;
};

/** Wherever the player's own ladder is: on the grass, on their shoulder, strapped to the car, or leaning on something. */
const MyLadder: React.FC = () => {
  const g = useRef<THREE.Group>(null), long = useRef<THREE.Mesh>(null), bars = useRef<THREE.Group>(null), goal = useMemo(() => new THREE.Object3D(), []), flat = useMemo(() => new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)), []), q = useMemo(() => new THREE.Quaternion(), []), up = useMemo(() => new THREE.Vector3(0, 1, 0), []), last = useRef('');
  useFrame((_, dt) => {
    const o = g.current, m = long.current;
    if (!o || !m) return;
    const c = carried; let len = FOLDED_FT, y = 0;
    if (bars.current) bars.current.visible = c.place === 'car';
    if (c.place === 'leaning' && c.lean) { const l = c.lean; goal.position.set(l.x, l.y0, l.z); goal.rotation.set(tilt(l), l.yaw, 0, 'YXZ'); len = span(l); }
    else {
      let yaw = c.yaw;
      if (c.place === 'hands') { const p = cameraHandoff.playerPos; yaw = cameraHandoff.avatarYaw; goal.position.set(p.x - Math.cos(yaw) * 0.68, p.y + 4.42, p.z + Math.sin(yaw) * 0.68); }
      else if (c.place === 'car') { const car = liveAssetGroups['town-car'], it = useInteractiveAssetsStore.getState().items.find((i) => i.uid === 'town-car'); if (car && it) { yaw = car.rotation.y; y = townCar(useDowntownStore.getState().car).size[1] + 0.22; goal.position.copy(car.position); goal.position.y += y; } }
      else goal.position.set(c.x, surfaceY(c.x, c.z) + 0.12, c.z);
      goal.quaternion.setFromAxisAngle(up, yaw).multiply(flat);
      // Flat on its side it turns about its middle.
      goal.translateY(-FOLDED_FT / 2);
    }
    // Moves over in a third of a second instead of jumping; once it is on the shoulder or the car it stays with them.
    const same = last.current === c.place; if (!same) { last.current = c.place; o.userData.t = 0; }
    o.userData.t = Math.min(1, (o.userData.t ?? 1) + dt / 0.4); const k = o.userData.t >= 1 ? 1 : Math.min(1, dt * 11);
    o.position.lerp(goal.position, k); o.quaternion.slerp(q.copy(goal.quaternion), k);
    const geo = ladderGeometry(Math.round(len * 2) / 2); if (m.geometry !== geo) m.geometry = geo;
  });
  return (
    <group ref={g}>
      <mesh ref={long} geometry={ladderGeometry(FOLDED_FT)} material={alu} castShadow receiveShadow raycast={() => {}} />
      <group ref={bars}>{[2.6, 6.2].map((y) => <mesh key={y} position={[0, y, 0.14]} castShadow><boxGeometry args={[4.2, 0.12, 0.1]} /><meshStandardMaterial color="#1d1f22" roughness={0.6} /></mesh>)}</group>
    </group>
  );
};

export const TownHeights: React.FC = () => {
  const faces = useMemo(() => SHELVES.map((_, i) => rockFace(i)), []), green = useMemo(() => SHELVES.map((_, i) => cliffGreen(i)), []);
  return (
    <group name="hillside">
      {faces.map((g, i) => <mesh key={i} geometry={g} material={rock} castShadow receiveShadow raycast={() => {}} />)}
      {green.map((g, i) => <mesh key={i} name="cliff-green" geometry={g} material={greenery} receiveShadow raycast={() => {}} />)}
      {LADDERS.map((l) => <group key={l.id} position={[l.x, l.y0, l.z]} rotation={[tilt(l), l.yaw, 0, 'YXZ']}><mesh geometry={ladderGeometry(Math.round(span(l) * 2) / 2)} material={steel} castShadow receiveShadow raycast={() => {}} /></group>)}
      {DROPS.map((d) => (
        <group key={d.x}>
          <group position={[d.x, d.y, d.z - 0.7]}>
            {[-1.9, 1.9].map((k) => <group key={k} position={[k, 0, 0]}><mesh geometry={post} material={orange} castShadow />{[1.2, 2.3].map((y) => <mesh key={y} material={white} position={[0, y, 0]}><cylinderGeometry args={[0.155, 0.155, 0.35, 12]} /></mesh>)}</group>)}
            <mesh geometry={board} position={[3.5, 2.9, 0]} castShadow><meshStandardMaterial color="#8a5a34" /></mesh><mesh position={[3.5, 2.9, -0.06]} rotation={[0, Math.PI, 0]}><planeGeometry args={[2.4, 0.82]} /><meshStandardMaterial map={dropSign()} /></mesh><mesh geometry={post} material={orange} position={[3.5, 0, 0.08]} />
          </group>
          <LeafPile x={d.x} z={d.pileZ} />
        </group>
      ))}
      <KitCopies put={HILL_GREEN} shade={false} />
      <Stones />
      <MyLadder />
    </group>
  );
};
