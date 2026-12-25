/**
 * Roofs, gutters and the town's rainwater: sloped roofs laid course by course on every home, parapets and machinery on
 * the shops, the fuel canopy, and the concrete waterway. Shapes and places come from engine/downtown/roofs.
 */
import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { cameraHandoff } from '../../engine/cameraHandoff';
import { WATERWAY, channelY, surfaceY } from '../../engine/downtown/ground';
import { HOUSE_D_FT, HOUSE_W_FT, insideHouse } from '../../engine/downtown/housePlan';
import { NEIGHBOUR_HOUSES, SHOPS, SHOP_DEPTH_FT, SHOP_FRONT_Z } from '../../engine/downtown/layout';
import { CANOPY, EAVE_FT, FENCE, FOOTBRIDGE, HIP_RISE, HOME_ROOFS, MY_ROOF, OUTFALLS, RAIN_GARDENS, SHOP_ROOF, THICK_FT, rainKit, roofGear, roofStyle, type Put, type RoofId, type RoofStyle } from '../../engine/downtown/roofs';
import { DIRT_NOISE } from '../../engine/downtown/weathering';
import { useDowntownStore } from '../../store/useDowntownStore';

const KIT = '/models/town_kit.glb';
useGLTF.preload(KIT);
type P3 = [number, number, number];
const HW = HOUSE_W_FT / 2, HD = HOUSE_D_FT / 2;

/** Triangles with their own colour; `uv` is feet along and up the slope. */
class Mesher {
  pos: number[] = []; col: number[] = []; uv: number[] = [];
  quad(a: P3, b: P3, c: P3, d: P3, color: THREE.Color, u0 = 0, u1 = 0, v0 = 0, v1 = 0) { this.tri(a, b, c, color, [u0, v0, u1, v0, u1, v1]); this.tri(a, c, d, color, [u0, v0, u1, v1, u0, v1]); }
  tri(a: P3, b: P3, c: P3, k: THREE.Color, uv = [0, 0, 0, 0, 0, 0]) { this.pos.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) this.col.push(k.r, k.g, k.b); this.uv.push(...uv); }
  /** A board from a to b: `h` tall (along up) and `t` thick. */
  board(a: P3, b: P3, h: number, t: number, color: THREE.Color) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length(), g = new THREE.BoxGeometry(L, h, t).toNonIndexed();
    const x = d.normalize(), z = x.clone().cross(new THREE.Vector3(0, 1, 0)).normalize(), y = z.clone().cross(x).normalize();
    g.applyMatrix4(new THREE.Matrix4().makeBasis(x, y, z).setPosition(A.add(B).multiplyScalar(0.5)));
    this.pos.push(...(g.getAttribute('position').array as Float32Array)); for (let i = 0; i < 36; i++) { this.col.push(color.r, color.g, color.b); this.uv.push(0, 0); }
  }
  geometry() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.computeVertexNormals(); return g; }
}

/** Painted, tiled and boarded surfaces: tabs, seams, grain and years of rain, worked out from feet along and up. */
function surface(kind: 'shingle' | 'slate' | 'metal' | 'tile' | 'plain' | 'siding' | 'concrete'): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: kind === 'metal' ? 0.5 : 0.92, metalness: kind === 'metal' ? 0.35 : 0 });
  const tab = kind === 'slate' ? '0.92' : '1.0', row = kind === 'slate' ? '0.62' : '0.46';
  const paint = {
    shingle: `float r=floor(vRu.y/${row}+.01); float s=vRu.x/${tab}+wh(vec2(r,3.))*3.; float id=wh(vec2(floor(s),r)); col*=.74+.42*id; float g=min(fract(s),1.-fract(s)); col*=1.-.55*(1.-smoothstep(.012,.035,g))*(1.-smoothstep(40.,90.,far)); col*=.88+.24*wn(vRu*19.);`,
    slate: `float r=floor(vRu.y/${row}+.01); float s=vRu.x/${tab}+mod(r,2.)*.5; float id=wh(vec2(floor(s),r)); col*=.8+.34*id; col=mix(col,col*vec3(.86,.96,.9),step(.7,id)); float g=min(fract(s),1.-fract(s)); col*=1.-.6*(1.-smoothstep(.01,.03,g))*(1.-smoothstep(40.,90.,far));`,
    metal: 'col*=.94+.1*wn(vRu*vec2(.7,.12));', tile: 'float id=wh(floor(vRu/vec2(.72,1.15))); col*=.78+.4*id;', plain: '',
    siding: 'float b=fract(vRu.y/.55); col*=1.-.38*(1.-smoothstep(.0,.09,b)); col*=.95+.08*wn(vRu*vec2(3.,30.));',
    concrete: 'col*=.80+.34*wf(vRw.xz*.35+vRw.y*.4); float j=min(fract(vRw.x/16.),1.-fract(vRw.x/16.)); col*=1.-.5*(1.-smoothstep(.002,.006,j)); float wet=1.-smoothstep(-6.4,-4.2,vRw.y+wn(vec2(vRw.x*.6,2.))*1.6); col*=1.-.42*wet*step(vRw.y,0.); col=mix(col,vec3(.12,.16,.08),.4*wet*smoothstep(.4,.7,wf(vRw.xz*1.3))); col*=1.-.25*smoothstep(.55,.8,wn(vec2(vRw.x*1.1,vRw.y*.12)))*step(vRw.y,-.4);',
  }[kind];
  m.customProgramCacheKey = () => `town-roof-${kind}`;
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vRu; varying vec3 vRw;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRu=uv; vRw=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vRu; varying vec3 vRw;\n${DIRT_NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n{ vec3 col=diffuseColor.rgb; float far=length(vViewPosition);\n${paint}\n${/shingle|slate|tile/.test(kind) ? 'col=mix(col,vec3(.16,.19,.1),.35*smoothstep(.58,.8,wf(vRw.xz*.28)));' : ''} diffuseColor.rgb=col; }`);
  };
  return m;
}
const MATS = { shingle: surface('shingle'), slate: surface('slate'), metal: surface('metal'), tile: surface('tile'), plain: surface('plain'), siding: surface('siding'), concrete: surface('concrete') };
const kitMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.68 });
const C = (h: string) => new THREE.Color(h);
const TRIM = C('#efe9dc'), WALL: Record<string, THREE.Color> = { base_wall_board_batten: C('#cfcac0'), base_wall_shiplap_horiz: C('#e3dfd4'), base_wall_brick_exposed: C('#8e4a38'), base_wall_stone_stacked: C('#8f8b82') };

/** Lays one slope: a-b along the low edge, c-d along the high edge above them. */
function slope(m: Mesher, a: P3, b: P3, c: P3, d: P3, cover: RoofStyle['cover'], color: THREE.Color) {
  const v = (p: P3) => new THREE.Vector3(...p), A = v(a), B = v(b), D = v(c), E = v(d), along = B.clone().sub(A).normalize(), up = D.clone().add(E).sub(A).sub(B).multiplyScalar(0.5);
  up.addScaledVector(along, -up.dot(along)); const L = up.length(), nrm = along.clone().cross(up).normalize(); if (nrm.y < 0) nrm.negate();
  const at = (s: number, t: number, lift = 0) => { const p = A.clone().lerp(D, t).lerp(B.clone().lerp(E, t), s).addScaledVector(nrm, lift); return [p.x, p.y, p.z] as P3; };
  const wide = (t: number) => A.clone().lerp(D, t).distanceTo(B.clone().lerp(E, t)), u = (s: number, t: number) => at(s, t).reduce((q, x, i) => q + (x - a[i]) * along.getComponent(i), 0);
  if (cover === 'metal') {
    m.quad(a, b, d, c, color, 0, wide(0), 0, L);
    for (let x = 0.7; x < wide(0) - 0.3; x += 1.5) { const s = x / wide(0), p = at(s, 0, 0.09), q = at(s, 1, 0.09); m.board(p, q, 0.18, 0.09, color); }
    return;
  }
  const step = cover === 'tile' ? 1.15 : cover === 'slate' ? 0.62 : 0.46, n = Math.max(1, Math.round(L / step)), lip = cover === 'tile' ? 0.13 : 0.055;
  for (let k = 0; k < n; k++) {
    const t0 = k / n, t1 = (k + 1) / n;
    if (cover !== 'tile') { const p = at(0, t0, lip), q = at(1, t0, lip); m.quad(p, q, at(1, t1), at(0, t1), color, u(0, t0), u(1, t0), k * step + 0.02, (k + 1) * step - 0.02); m.quad(at(0, t0), at(1, t0), q, p, color, 0, 0, k * step + 0.02, k * step + 0.02); continue; }
    // Barrel tiles: a row of half pipes, each row lapping over the one below.
    const w = wide(t0), tiles = Math.max(1, Math.round(w / 0.72)), seg = 5, bump = (i: number) => 0.17 * Math.abs(Math.cos((i / seg) * Math.PI));
    for (let i = 0; i < tiles * seg; i++) { const s0 = i / (tiles * seg), s1 = (i + 1) / (tiles * seg), h0 = bump(i % seg), h1 = bump((i % seg) + 1), p = at(s0, t0, lip + h0), q = at(s1, t0, lip + h1), U = Math.floor(i / seg) * 0.72 + 0.3; m.quad(p, q, at(s1, t1, h1 * 0.8), at(s0, t1, h0 * 0.8), color, U, U, k * step + 0.3, k * step + 0.6); if (k === 0) m.quad(at(s0, t0), at(s1, t0), q, p, color); }
  }
}
function buildRoof(r: RoofStyle, walls: string): { cover: THREE.BufferGeometry; trim: THREE.BufferGeometry; ends: THREE.BufferGeometry } {
  const cover = new Mesher(), trim = new Mesher(), ends = new Mesher(), color = C(r.color), wall = /brick|stone/.test(walls) ? C('#d9d0bd') : WALL[walls] ?? TRIM, soffit = C('#dcd5c6'), T = THICK_FT, X = HW + EAVE_FT;
  const cap = (a: P3, b: P3) => trim.board([a[0], a[1] + 0.06, a[2]], [b[0], b[1] + 0.06, b[2]], 0.16, 0.62, color.clone().multiplyScalar(0.82));
  if (!r.line) {
    const Z = HD + EAVE_FT, k = HIP_RISE / HD, low = -EAVE_FT * k, rx = X - Z, top = HIP_RISE;
    const c = (x: number, z: number, y: number): P3 => [x, y + T, z];
    slope(cover, c(-X, Z, low), c(X, Z, low), c(-rx, 0, top), c(rx, 0, top), r.cover, color); slope(cover, c(X, -Z, low), c(-X, -Z, low), c(rx, 0, top), c(-rx, 0, top), r.cover, color);
    for (const s of [1, -1]) { slope(cover, c(s * X, s * Z, low), c(s * X, -s * Z, low), c(s * rx, 0, top), c(s * rx, 0, top), r.cover, color); for (const q of [1, -1]) cap(c(s * X, q * Z, low), c(s * rx, 0, top)); }
    cap(c(-rx, 0, top), c(rx, 0, top));
    const y = low + T / 2 - 0.08;
    for (const s of [1, -1]) { trim.board([-X, y, s * Z], [X, y, s * Z], T + 0.24, 0.12, TRIM); trim.board([s * X, y, -Z], [s * X, y, Z], T + 0.24, 0.12, TRIM); }
    // The underside of the overhang.
    for (const s of [1, -1]) { trim.quad([-X, low, s * Z], [X, low, s * Z], [X, low + 0.02, s * HD], [-X, low + 0.02, s * HD], soffit); trim.quad([s * X, low, -Z], [s * X, low, Z], [s * HW, low + 0.02, Z], [s * HW, low + 0.02, -Z], soffit); trim.quad([-HW, low, s * HD], [HW, low, s * HD], [HW, 0.1, s * HD], [-HW, 0.1, s * HD], TRIM); trim.quad([s * HW, low, -HD], [s * HW, low, HD], [s * HW, 0.1, HD], [s * HW, 0.1, -HD], TRIM); }
    return { cover: cover.geometry(), trim: trim.geometry(), ends: ends.geometry() };
  }
  const L = r.line;
  for (let i = 0; i + 1 < L.length; i++) {
    const [z0, h0] = L[i], [z1, h1] = L[i + 1], up = h1 >= h0, lo = up ? [z0, h0] : [z1, h1], hi = up ? [z1, h1] : [z0, h0];
    slope(cover, [-X, lo[1] + T, lo[0]], [X, lo[1] + T, lo[0]], [-X, hi[1] + T, hi[0]], [X, hi[1] + T, hi[0]], r.cover, color);
    trim.quad([-X, h0, z0], [X, h0, z0], [X, h1, z1], [-X, h1, z1], soffit);
    for (const s of [1, -1]) trim.board([s * X, h0 + T / 2 - 0.08, z0], [s * X, h1 + T / 2 - 0.08, z1], T + 0.26, 0.12, TRIM);
  }
  for (const [z, h] of [L[0], L[L.length - 1]]) trim.board([-X, h + T / 2 - 0.08, z], [X, h + T / 2 - 0.08, z], T + 0.24, 0.12, TRIM);
  for (let i = 1; i + 1 < L.length; i++) if (L[i][1] > L[i - 1][1] && L[i][1] > L[i + 1][1]) cap([-X, L[i][1] + T, L[i][0]], [X, L[i][1] + T, L[i][0]]);
  // Walls that close the ends, and the tall side of a single slope or a butterfly.
  const h = (z: number) => { for (let i = 0; i + 1 < L.length; i++) if (z <= L[i + 1][0] || i + 2 === L.length) return L[i][1] + ((L[i + 1][1] - L[i][1]) * (z - L[i][0])) / (L[i + 1][0] - L[i][0]); return 0; };
  const zs = [-HD, ...L.map((p) => p[0]).filter((z) => Math.abs(z) < HD), HD];
  for (const s of [1, -1]) for (let i = 0; i + 1 < zs.length; i++) { const [a, b] = [zs[i], zs[i + 1]], x = s * HW, ha = h(a), hb = h(b); ends.tri([x, 0, a], [x, 0, b], [x, hb, b], wall, [a, 0, b, 0, b, hb]); ends.tri([x, 0, a], [x, hb, b], [x, ha, a], wall, [a, 0, b, hb, a, ha]); }
  for (const z of [-HD, HD]) if (h(z) > 0.02) ends.quad([-HW, 0, z], [HW, 0, z], [HW, h(z), z], [-HW, h(z), z], wall, -HW, HW, 0, h(z));
  return { cover: cover.geometry(), trim: trim.geometry(), ends: ends.geometry() };
}
const built = new Map<string, ReturnType<typeof buildRoof>>();
const roofGeometry = (id: RoofId, walls: string) => { const k = `${id}|${walls}`; if (!built.has(k)) built.set(k, buildRoof(roofStyle(id), walls)); return built.get(k)!; };

/** Copies of kit pieces, one draw for each kind. */
export const KitCopies: React.FC<{ put: readonly Put[]; shade?: boolean }> = ({ put, shade = true }) => {
  const { nodes } = useGLTF(KIT) as unknown as { nodes: Record<string, THREE.Mesh> };
  const group = useMemo(() => {
    const g = new THREE.Group(), by = new Map<string, Put[]>(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    for (const p of put) by.set(p.id, [...(by.get(p.id) ?? []), p]);
    for (const [id, list] of by) {
      const src = nodes[id]; if (!src?.geometry) continue;
      const im = new THREE.InstancedMesh(src.geometry, kitMat, list.length);
      list.forEach((p, i) => im.setMatrixAt(i, m.compose(new THREE.Vector3(p.x, p.y, p.z), q.setFromEuler(e.set(p.pitch ?? 0, p.yaw, 0, 'YXZ')), new THREE.Vector3(p.sx ?? 1, p.sy ?? 1, p.sz ?? 1))));
      im.castShadow = shade; im.receiveShadow = true; im.raycast = () => {}; im.computeBoundingSphere(); g.add(im);
    }
    return g;
  }, [nodes, put, shade]);
  useEffect(() => () => group.children.forEach((c) => (c as THREE.InstancedMesh).dispose()), [group]);
  return <primitive object={group} />;
};
const shift = (p: Put, x: number, y: number, z: number): Put => ({ ...p, x: p.x + x, y: p.y + y, z: p.z + z });

const HomeRoof: React.FC<{ style: RoofId; walls: string; at: P3 }> = ({ style, walls, at }) => {
  const g = roofGeometry(style, walls);
  return (
    <group position={at}>
      <mesh geometry={g.cover} material={MATS[roofStyle(style).cover]} castShadow receiveShadow raycast={() => {}} />
      <mesh geometry={g.trim} material={MATS.plain} castShadow receiveShadow raycast={() => {}} />
      <mesh geometry={g.ends} material={MATS.siding} castShadow receiveShadow raycast={() => {}} />
    </group>
  );
};
const level: P3 = [-Math.PI / 2, 0, 0];
const Room: React.FC<{ x: number; z: number; y: number }> = ({ x, z, y }) => (
  <group position={[x, y, z]}>
    <mesh rotation={level} position={[0, 0.03, 0]} receiveShadow raycast={() => {}}><planeGeometry args={[HOUSE_W_FT, HOUSE_D_FT]} /><meshStandardMaterial color="#a77f55" roughness={0.7} /></mesh>
    <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 7.98, 0]} raycast={() => {}}><planeGeometry args={[HOUSE_W_FT, HOUSE_D_FT]} /><meshStandardMaterial color="#efeae0" roughness={0.95} side={THREE.DoubleSide} /></mesh>
  </group>
);

/** The player's own house wears the roof they chose, once every roof section is up. */
const MyRoof: React.FC = () => {
  const done = useDowntownStore((s) => s.progress.roof.done >= s.progress.roof.total && s.progress.roof.total > 0), style = useDowntownStore((s) => s.roof);
  const g = useRef<THREE.Group>(null), put = useMemo(() => { const r = roofStyle(style); return [...rainKit(r).put.map((p) => shift(p, MY_ROOF.x, 0, MY_ROOF.z)), ...roofGear(r).map((p) => shift(p, MY_ROOF.x, MY_ROOF.y, MY_ROOF.z))]; }, [style]);
  useFrame(() => { if (g.current) g.current.visible = !insideHouse(cameraHandoff.playerPos.x, cameraHandoff.playerPos.z, -0.2); });
  if (!done) return null;
  return <group ref={g}><HomeRoof style={style} walls="base_wall_board_batten" at={[MY_ROOF.x, MY_ROOF.y, MY_ROOF.z]} /><KitCopies put={put} /></group>;
};

/** Four lamps under a flat roof on two posts, with its own drain pipes. */
const canopyShape = (() => {
  const m = new Mesher(), { w, d, under, thick, posts } = CANOPY, white = C('#f1efe8'), red = C('#a63f33'), grey = C('#8b9094');
  m.board([-w / 2, under + thick / 2, 0], [w / 2, under + thick / 2, 0], thick, d, white);
  for (const s of [1, -1]) { m.board([-w / 2 - 0.05, under + 0.45, (s * d) / 2], [w / 2 + 0.05, under + 0.45, (s * d) / 2], 0.7, 0.16, red); m.board([(s * w) / 2, under + 0.45, -d / 2], [(s * w) / 2, under + 0.45, d / 2], 0.7, 0.16, red); }
  for (const x of posts) { m.board([x - CANOPY.x - 0.45, under / 2, 0], [x - CANOPY.x + 0.45, under / 2, 0], under, 0.9, white); m.board([x - CANOPY.x - 0.6, 0.7, 0], [x - CANOPY.x + 0.6, 0.7, 0], 1.4, 1.2, grey); }
  for (const x of [-8, 8]) for (const z of [-6, 6]) m.board([x - 1, under - 0.04, z], [x + 1, under - 0.04, z], 0.1, 1.4, C('#fbfbf4'));
  return m.geometry();
})();

function waterway() {
  const m = new Mesher(), W = WATERWAY, grey = C('#b7b2a8'), dark = C('#8f8a80'), at = (x: number, d: number, s: number): P3 => [x, channelY(x, W.z + s * d)! + 0.02, W.z + s * d];
  const ds = [0, W.floor, W.floor + 0.01, 8, 11, W.top];
  for (let x = W.x0; x < W.x1; x += 8) for (const s of [1, -1]) for (let i = 0; i + 1 < ds.length; i++) m.quad(at(x, ds[i], s), at(x + 8, ds[i], s), at(x + 8, ds[i + 1], s), at(x, ds[i + 1], s), grey);
  for (const s of [1, -1]) m.board([W.x0, 0.2, W.z + s * (W.top + 0.5)], [W.x1, 0.2, W.z + s * (W.top + 0.5)], 0.7, 1.1, dark);
  // End walls, each with a round tunnel mouth.
  for (const [x, s] of [[W.x0, 1], [W.x1, -1]] as const) {
    m.board([x, -3.2, W.z - W.top - 1], [x, -3.2, W.z + W.top + 1], 8, 1, dark); m.board([x + s * 0.2, 0.95, W.z - W.top - 1], [x + s * 0.2, 0.95, W.z + W.top + 1], 0.5, 1.6, grey);
    for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2, b = ((i + 1) / 24) * Math.PI * 2, p = (q: number, r: number, o: number): P3 => [x + s * o, -4.2 + Math.sin(q) * r, W.z + Math.cos(q) * r]; m.tri([x + s * 0.53, -4.2, W.z], p(a, 2.6, 0.53), p(b, 2.6, 0.53), C('#0c0d0e')); m.quad(p(a, 2.6, 0.75), p(b, 2.6, 0.75), p(b, 3.05, 0.75), p(a, 3.05, 0.75), grey); m.quad(p(a, 2.6, 0.5), p(b, 2.6, 0.5), p(b, 2.6, 0.75), p(a, 2.6, 0.75), dark); }
  }
  // Pipes from the street drains.
  for (const x of OUTFALLS) { const z = W.z - 9.2, y = -3.1, g = new THREE.CylinderGeometry(1, 1, 2.4, 18, 1, true).rotateX(Math.PI / 2).translate(x, y, z).toNonIndexed(), a = g.getAttribute('position').array as Float32Array; m.pos.push(...a); for (let i = 0; i < a.length / 3; i++) { m.col.push(dark.r, dark.g, dark.b); m.uv.push(0, 0); } const k = new THREE.CircleGeometry(0.94, 18).translate(x, y, z + 0.9).toNonIndexed().getAttribute('position').array as Float32Array; m.pos.push(...k); for (let i = 0; i < k.length / 3; i++) { m.col.push(0.004, 0.004, 0.005); m.uv.push(0, 0); } }
  // Footbridge: a deck on two beams.
  const B = FOOTBRIDGE, z0 = W.z - W.top - 2.2, z1 = W.z + W.top + 2.2;
  m.board([B.x, B.y - 0.2, z0], [B.x, B.y - 0.2, z1], 0.4, B.half * 2 + 0.4, C('#a9a59b')); for (const s of [1, -1]) m.board([B.x + s * 2.8, B.y - 1, z0 + 1], [B.x + s * 2.8, B.y - 1, z1 - 1], 1.3, 0.7, dark);
  return m.geometry();
}
const water = new THREE.MeshStandardMaterial({ color: '#4f6f6c', roughness: 0.14, metalness: 0.1, transparent: true, opacity: 0.78 });
const flow = { value: 0 };
water.onBeforeCompile = (s) => {
  s.uniforms.flow = flow;
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWw;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWw=(modelMatrix*vec4(position,1.)).xyz;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float flow; varying vec3 vWw;\n${DIRT_NOISE}`).replace('#include <normal_fragment_maps>', 'vec2 wq=vec2(vWw.x*.9-flow*1.6,vWw.z*2.4); normal=normalize(normal+vec3(wn(wq)-.5,0.,wn(wq+9.)-.5)*.22);');
};

const homePut: Put[] = [
  ...HOME_ROOFS.flatMap((h) => { const r = roofStyle(h.style); return [...rainKit(r).put.map((p) => shift(p, h.x, h.y - 8, h.z)), ...roofGear(r).map((p) => shift(p, h.x, h.y, h.z))]; }),
  ...RAIN_GARDENS.map((g): Put => ({ id: 'rain_garden_8x5', x: g.x, y: surfaceY(g.x, g.z) + 0.02, z: g.z, yaw: 0 })),
  ...FENCE.map((f): Put => ({ id: 'roof_rail_iron_4', x: f.x, z: f.z, yaw: f.yaw, y: Math.abs(f.x - FOOTBRIDGE.x) < FOOTBRIDGE.half + 0.5 ? FOOTBRIDGE.y : surfaceY(f.x, f.z) })),
  ...[CANOPY.x - 8.75, CANOPY.x + 8.75].map((x): Put => ({ id: 'roof_downspout_8', x, y: 0, z: CANOPY.z + 0.5, yaw: 0, sy: CANOPY.under / 7.92 })),
];
const DECK: Record<string, string> = { hardware: '#77797a', cafe: '#9b7650', townhall: '#c9c7c0', furniture: '#a5a7a6' };

export const TownRoofs: React.FC = () => {
  const shops = useRef<THREE.Group>(null), channel = useMemo(waterway, []);
  useFrame((_, dt) => {
    flow.value += dt;
    // Everything on the shop roofs goes while you are inside a shop, so the camera can see in.
    const p = cameraHandoff.playerPos;
    if (shops.current) shops.current.visible = !(p.y < 7 && p.z > SHOP_FRONT_Z - 1 && p.z < SHOP_FRONT_Z + SHOP_DEPTH_FT && SHOPS.some((s) => p.x > s.x0 && p.x < s.x0 + s.modules * 4));
  });
  return (
    <group name="town-roofs">
      {HOME_ROOFS.map((h, i) => <HomeRoof key={i} style={h.style} walls={h.walls} at={[h.x, h.y, h.z]} />)}
      {NEIGHBOUR_HOUSES.map((h, i) => <Room key={i} x={h.minX + HW} z={h.minZ + HD} y={h.y ?? 0} />)}
      <KitCopies put={homePut} />
      <group ref={shops}>
        <KitCopies put={SHOP_ROOF} />
        {SHOPS.map((s) => <mesh key={s.id} rotation={level} position={[s.x0 + s.modules * 2, 8.515, SHOP_FRONT_Z + SHOP_DEPTH_FT / 2]} receiveShadow raycast={() => {}}><planeGeometry args={[s.modules * 4, SHOP_DEPTH_FT]} /><meshStandardMaterial color={DECK[s.id]} roughness={0.95} /></mesh>)}
      </group>
      <MyRoof />
      <mesh geometry={canopyShape} material={MATS.plain} position={[CANOPY.x, 0, CANOPY.z]} castShadow receiveShadow raycast={() => {}} />
      <mesh geometry={channel} material={MATS.concrete} castShadow receiveShadow raycast={() => {}} />
      <mesh rotation={level} position={[(WATERWAY.x0 + WATERWAY.x1) / 2, WATERWAY.water, WATERWAY.z]} material={water} receiveShadow raycast={() => {}}><planeGeometry args={[WATERWAY.x1 - WATERWAY.x0, (WATERWAY.floor + 0.35) * 2]} /></mesh>
    </group>
  );
};
