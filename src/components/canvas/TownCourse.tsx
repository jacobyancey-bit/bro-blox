/** The park's climbing course: hurdles, a table to slide over, a bar to slide under, a climbing wall, hand bars and a tight gap. */
import React, { useMemo } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { COURSE as C } from '../../engine/downtown/parkour';
import { surfaceY } from '../../engine/downtown/ground';

/** Sawn timber: long grain, knots, darker end grain, drawn once. */
function timber(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256; const g = c.getContext('2d')!; g.fillStyle = '#b98d5e'; g.fillRect(0, 0, 256, 256);
  let n = 7; const r = () => (n = (n * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 150; i++) { const y = r() * 256, a = r() * 6; g.strokeStyle = `rgba(${70 + r() * 40},${42 + r() * 25},20,${0.08 + r() * 0.2})`; g.lineWidth = 0.6 + r() * 1.8; g.beginPath(); for (let x = -8; x <= 264; x += 16) g.lineTo(x, y + Math.sin(x * 0.03 + a) * 3); g.stroke(); }
  for (let i = 0; i < 4; i++) { const x = r() * 256, y = r() * 256; for (let k = 6; k > 0; k--) { g.strokeStyle = `rgba(70,40,18,${0.5 - k * 0.06})`; g.beginPath(); g.ellipse(x, y, k * 2.2, k * 1.1, 0, 0, 7); g.stroke(); } }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const HOLDS = ['#c8463c', '#3f77b5', '#e0a63a', '#4d9a57'];
function build() {
  const wood: THREE.BufferGeometry[] = [], steel: THREE.BufferGeometry[] = [], bolts: THREE.BufferGeometry[] = [], holds: THREE.BufferGeometry[][] = HOLDS.map(() => []), chips: THREE.BufferGeometry[] = [], G = (x: number, z: number = C.z) => surfaceY(x, z);
  /** A board with softened edges; the grain runs along its longest side. */
  const board = (x: number, y: number, z: number, sx: number, sy: number, sz: number, rz = 0) => {
    const g = new RoundedBoxGeometry(sx, sy, sz, 2, Math.min(0.05, Math.min(sx, sy, sz) * 0.2)), P = g.getAttribute('position'), uv = g.getAttribute('uv'), N = g.getAttribute('normal'), long = sx >= sy && sx >= sz ? 0 : sz >= sy ? 2 : 1, k = (x * 0.37 + y * 1.3 + z * 0.61) % 1;
    for (let i = 0; i < P.count; i++) { const a = P.getComponent(i, long), o = [0, 1, 2].filter((q) => q !== long), side = Math.abs(N.getComponent(i, o[0])) > 0.5 ? o[1] : o[0]; uv.setXY(i, a * 0.28 + k, P.getComponent(i, side) * 0.55 + k * 3); }
    if (rz) g.rotateZ(rz); g.translate(x, y, z); wood.push(g);
  };
  const post = (x: number, z: number, h: number, w = 0.5) => { board(x, G(x, z) + h / 2 - 0.3, z, w, h + 0.6, w); };
  const bolt = (x: number, y: number, z: number, ry = 0) => { const g = new THREE.CylinderGeometry(0.07, 0.07, 0.05, 8); g.rotateX(Math.PI / 2); g.rotateY(ry); g.translate(x, y, z); bolts.push(g); };
  const half = C.w / 2;
  for (const q of C.hurdles) { for (const k of [-1, 1]) { post(q.x, C.z + k * (half - 0.3), q.h - 0.42, 0.42); bolt(q.x - 0.3, G(q.x) + q.h - 0.24, C.z + k * (half - 0.3), Math.PI / 2); } board(q.x, G(q.x) + q.h - 0.21, C.z, 0.56, 0.42, C.w); board(q.x, G(q.x) + q.h * 0.42, C.z, 0.16, 0.42, C.w - 0.4); }
  { const { x, h, d } = C.table; for (let i = 0; i < 6; i++) board(x - d / 2 + (i + 0.5) * (d / 6), G(x) + h - 0.09, C.z, d / 6 - 0.04, 0.18, C.w); for (const k of [-1, 1]) for (const e of [-1, 1]) post(x + e * (d / 2 - 0.35), C.z + k * (half - 0.4), h - 0.18, 0.4); for (const e of [-1, 1]) board(x + e * (d / 2 - 0.35), G(x) + h - 0.4, C.z, 0.2, 0.44, C.w - 0.4); }
  { const u = C.under; for (const k of [-1, 1]) post(u.x, C.z + k * half, 4.6); for (let i = 0; i < 3; i++) board(u.x, G(u.x) + u.low + 0.22 + i * 0.45, C.z, 0.22, 0.4, C.w); }
  { const w = C.wall; for (let i = 0; i < Math.round(w.h / 0.55); i++) board(w.x, G(w.x) + (i + 0.5) * (w.h / Math.round(w.h / 0.55)) - 0.02, C.z, 0.24, w.h / Math.round(w.h / 0.55) - 0.03, w.w); for (const k of [-1, 0, 1]) post(w.x + 0.28, C.z + k * (w.w / 2 - 0.3), w.h - 0.3, 0.3); board(w.x, G(w.x) + w.h - 0.06, C.z, 0.46, 0.16, w.w);
    let n = 3; const r = () => (n = (n * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 26; i++) { const g = new THREE.IcosahedronGeometry(0.16 + r() * 0.1, 2); g.scale(0.7, 0.75 + r() * 0.5, 1.1); g.translate(w.x - 0.2, G(w.x) + 0.8 + r() * (w.h - 1.7), C.z + (r() - 0.5) * (w.w - 0.9)); holds[i % 4].push(g); } }
  { const b = C.bars, y = G(b.x0) + b.y; for (const x of [b.x0, b.x1]) for (const k of [-1, 1]) post(x, C.z + k * 1.5, b.y + 0.3 + G(b.x0) - G(x), 0.4); for (const k of [-1, 1]) board((b.x0 + b.x1) / 2, y + 0.02, C.z + k * 1.5, b.x1 - b.x0 + 0.5, 0.42, 0.26);
    for (let i = 1; i * 1.1 < b.x1 - b.x0; i++) { const g = new THREE.CylinderGeometry(0.075, 0.075, 3, 10); g.rotateX(Math.PI / 2); g.translate(b.x0 + i * 1.1, y - 0.06, C.z); steel.push(g); } for (let i = 1; i < 5; i++) { const g = new THREE.CylinderGeometry(0.07, 0.07, 3, 10); g.rotateX(Math.PI / 2); g.translate(b.x0 - 0.02, G(b.x0) + i * 1.25, C.z); steel.push(g); } }
  { const q = C.gap; for (const k of [-1, 1]) { const z = C.z + k * (q.half + 0.35); for (let i = 0; i < 12; i++) board((q.x0 + q.x1) / 2, G(q.x0) + (i + 0.5) * (q.h / 12), z, q.x1 - q.x0, q.h / 12 - 0.02, 0.5); for (const x of [q.x0 + 0.25, q.x1 - 0.25]) post(x, z + k * 0.1, q.h, 0.5); } }
  // Bark chips where people land.
  const bed = new THREE.PlaneGeometry(68, 10, 136, 20); bed.rotateX(-Math.PI / 2); const P = bed.getAttribute('position'); for (let i = 0; i < P.count; i++) { const x = P.getX(i) + 263, z = P.getZ(i) + C.z, e = Math.min(1, (5 - Math.abs(P.getZ(i))) * 1.4, (34 - Math.abs(P.getX(i))) * 1.4); P.setXYZ(i, x, surfaceY(x, z) + 0.09 * Math.max(0, e) - 0.02 * Number(e <= 0) + (Math.sin(x * 9.1) * Math.sin(z * 7.7)) * 0.012, z); } bed.computeVertexNormals(); chips.push(bed);
  const m = (l: THREE.BufferGeometry[]) => mergeGeometries(l.map((g) => (g.index ? g.toNonIndexed() : g)))!;
  return { wood: m(wood), steel: m(steel), bolts: m(bolts), holds: holds.map(m), chips: m(chips) };
}
function bark(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!; g.fillStyle = '#6b4a30'; g.fillRect(0, 0, 256, 256); let n = 11; const r = () => (n = (n * 16807) % 2147483647) / 2147483647, T = ['#8a6340', '#5a3c26', '#a57a50', '#74512f', '#3f2a1b'];
  for (let i = 0; i < 1500; i++) { g.save(); g.translate(r() * 256, r() * 256); g.rotate(r() * 7); g.fillStyle = T[(r() * 5) | 0]; g.fillRect(-5, -1.6, 5 + r() * 9, 2 + r() * 3); g.restore(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(17, 2.5); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
export const TownCourse: React.FC = () => {
  const q = useMemo(() => { const g = build(), w = timber(), b = bark(); return { g, wood: new THREE.MeshStandardMaterial({ map: w, bumpMap: w, bumpScale: 0.6, roughness: 0.82 }), chips: new THREE.MeshStandardMaterial({ map: b, bumpMap: b, bumpScale: 1.4, roughness: 1, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }), steel: new THREE.MeshStandardMaterial({ color: '#9aa3a8', roughness: 0.35, metalness: 0.75 }) }; }, []);
  return (
    <group name="Course">
      <mesh geometry={q.g.wood} material={q.wood} castShadow receiveShadow />
      <mesh geometry={q.g.steel} material={q.steel} castShadow />
      <mesh geometry={q.g.bolts} material={q.steel} />
      <mesh geometry={q.g.chips} material={q.chips} receiveShadow />
      {q.g.holds.map((h, i) => <mesh key={i} geometry={h} castShadow><meshStandardMaterial color={HOLDS[i]} roughness={0.7} /></mesh>)}
    </group>
  );
};
