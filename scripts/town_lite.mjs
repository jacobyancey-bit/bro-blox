#!/usr/bin/env node
/**
 * Lighter shapes for the things the town places many times or far away (walls with every brick modelled, furniture seen
 * through windows, work trucks). Only the points are kept here; colours and textures still come from the originals, which
 * are only read. Usage: bash scripts/town_lite.sh
 */
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3d';
import { MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import fs from 'node:fs';

const OUT = 'public/models/town_lite.glb', KEEP = 2600; // smaller than this is left alone
const V = '/models/phase12_vehicles/', extra = [...fs.readFileSync('src/components/canvas/WorkTruck.tsx', 'utf8').matchAll(/lod\('([a-z0-9_]+)'\)/g)].map((m) => `/models/lod/fleet_truck_${m[1]}_lod1.glb`);
const MODELS = [...JSON.parse(fs.readFileSync('.work/town_lite.json', 'utf8')).map((p) => ({ url: p.url, count: p.count })), ...[...new Set(extra)].map((url) => ({ url, count: 1, truck: true })), { url: `${V}fleet_truck_police_cruiser.glb`, count: 1, truck: true }, { url: `${V}trl_utility_6x12.glb`, count: 1, truck: true }, ...['bike_cruiser_26', 'bike_mtb_m', 'bike_road_54'].map((b) => ({ url: `${V}${b}.glb`, count: 4, bike: true })), { url: `${V}site_fence_chainlink_6ft.glb`, count: 24 }, { url: `${V}site_cone_28in.glb`, count: 20 }];
await MeshoptSimplifier.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule(), 'meshopt.decoder': MeshoptDecoder });
const out = new Document(), buf = out.createBuffer(), scene = out.createScene('lite');
let before = 0, after = 0, drawnBefore = 0, drawnAfter = 0;
for (const { url, count, truck, bike } of MODELS) {
  const f = `public${url}`; if (!url || !fs.existsSync(f)) { console.log('no file', url); continue; }
  const doc = await io.read(f), name = url.split('/').pop().replace('.glb', ''), prims = [];
  // Same order as the game's loader walks the model.
  doc.getRoot().getDefaultScene().traverse((n) => { const m = n.getMesh(); if (m) for (const p of m.listPrimitives()) { let col = false; for (let q = n; q; q = q.getParentNode?.()) if (/^Collider/.test(q.getName())) col = true; prims.push({ p, col }); } });
  const tris = prims.reduce((s, { p, col }) => s + (col ? 0 : (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3), 0);
  if (tris < KEEP) continue;
  // How much may stay: things seen often or only from afar keep least.
  const want = bike ? Math.max(9000, tris * 0.3) : truck ? Math.max(24000, tris * 0.3) : /brick/.test(name) ? 3000 : /_wall_/.test(name) ? 1300 : count >= 5 ? Math.max(2200, tris * 0.2) : Math.max(3000, tris * 0.4), share = Math.min(1, want / tris);
  let made = 0;
  prims.forEach(({ p, col }, k) => {
    if (col) return;
    const n0 = (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3; if (n0 < 60) { made += n0; return; }
    const A = ['POSITION', 'NORMAL', 'TEXCOORD_0', 'COLOR_0'].map((s) => p.getAttribute(s)), P = [], X = [], seen = new Map(), idx = [], ix = p.getIndices(), nn = ix ? ix.getCount() : A[0].getCount();
    const w = 3 + (A[2] ? 2 : 0) + (A[3] ? 3 : 0);
    for (let i = 0; i < nn; i++) {
      const j = ix ? ix.getScalar(i) : i, a = A[0].getElement(j, []), b = [...(A[1]?.getElement(j, []) ?? [0, 1, 0]), ...(A[2]?.getElement(j, []) ?? []), ...(A[3]?.getElement(j, []).slice(0, 3) ?? [])];
      const key = a.map((q) => Math.round(q * 5000)).join() + '|' + b.map((q) => Math.round(q * 60)).join(); let v = seen.get(key); if (v === undefined) { v = P.length / 3; seen.set(key, v); P.push(...a); X.push(...b); } idx.push(v);
    }
    const good = []; for (let i = 0; i < idx.length; i += 3) if (idx[i] !== idx[i + 1] && idx[i + 1] !== idx[i + 2] && idx[i] !== idx[i + 2]) good.push(idx[i], idx[i + 1], idx[i + 2]);
    const target = Math.min(good.length, Math.max(36, Math.round(n0 * share)) * 3), wt = [0.35, 0.35, 0.35, ...(A[2] ? [0.6, 0.6] : []), ...(A[3] ? [0.6, 0.6, 0.6] : [])];
    let [r] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(good), new Float32Array(P), 3, new Float32Array(X), w, wt, null, target, bike ? 0.004 : truck ? 0.012 : /_wall_/.test(name) ? 0.012 : 0.03, []);
    if (r.length > target * 1.5 && !bike && !/_wall_/.test(name)) { const t = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(good), new Float32Array(P), 3, new Float32Array(X), w, wt.map((q) => q * 0.35), null, target, truck ? 0.02 : 0.05, truck ? [] : ['Prune'])[0]; if (t.length < r.length) r = t; }
    const map = new Map(), P2 = [], N2 = [], U2 = [], C2 = [], I2 = [];
    for (const i of r) { let v = map.get(i); if (v === undefined) { v = map.size; map.set(i, v); P2.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); N2.push(...X.slice(i * w, i * w + 3).map((q) => Math.max(-127, Math.min(127, Math.round(q * 127)))), 0); if (A[2]) U2.push(X[i * w + 3], X[i * w + 4]); if (A[3]) C2.push(...X.slice(i * w + w - 3, i * w + w)); } I2.push(v); }
    const acc = (type, a) => out.createAccessor().setType(type).setArray(a).setBuffer(buf), N3 = new Int8Array((N2.length / 4) * 3); for (let i = 0; i < N3.length / 3; i++) for (let q = 0; q < 3; q++) N3[i * 3 + q] = N2[i * 4 + q];
    const prim = out.createPrimitive().setAttribute('POSITION', acc('VEC3', new Float32Array(P2))).setAttribute('NORMAL', acc('VEC3', N3).setNormalized(true)).setIndices(acc('SCALAR', map.size < 65535 ? new Uint16Array(I2) : new Uint32Array(I2)));
    if (A[2]) prim.setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(U2))); if (A[3]) prim.setAttribute('COLOR_0', acc('VEC3', new Float32Array(C2)));
    made += I2.length / 3; const id = `${name}-${k}`; scene.addChild(out.createNode(id).setMesh(out.createMesh(id).addPrimitive(prim)));
  });
  before += tris; after += made; drawnBefore += tris * count; drawnAfter += made * count; console.log(name, `x${count}`, Math.round(tris), '->', Math.round(made));
}
out.createExtension(ALL_EXTENSIONS.find((e) => e.EXTENSION_NAME === 'KHR_mesh_quantization')).setRequired(true);
await io.write(OUT, out);
console.log('one of each', before, '->', after, '| all drawn', drawnBefore, '->', drawnAfter, (fs.statSync(OUT).size / 1048576).toFixed(1), 'MB');
