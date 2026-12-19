// Converts mint.gg free-library (CC0) hairstyle FBX files into lean, crown-framed GLBs for the avatar.
//
// Each mint.gg hair FBX is one mesh: the hair plus the white mannequin head it was modelled on, with one
// baked diffuse texture. This script, in headless Chromium (for JPEG decoding + three's FBXLoader):
//   1. classifies every triangle by sampling the texture at its UVs: near-white + unsaturated = mannequin;
//   2. keeps only the hair, drops tiny loose specks, welds + simplifies it (meshoptimizer);
//   3. re-frames it: origin at the crown top-centre, source cm → units / 100, +Z = face;
//   4. writes public/models/hair/<id>.glb (positions + normals only — the game recolours the hair).
// Output frame: origin at the top-centre of the hair crown, 1 unit ≈ 1 m of source; fit per model in src/engine/hairModels.ts.
//
// Usage: node scripts/convert-mint-hair.mjs <folder with the .fbx files>
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fs.realpathSync.native(fileURLToPath(new URL('..', import.meta.url))).replace(/\\/g, '/').replace(/\/$/, '');
const srcDir = process.argv[2];
if (!srcDir) { console.error('usage: node scripts/convert-mint-hair.mjs <fbx folder>'); process.exit(1); }
const outDir = path.join(root, 'public/models/hair');
fs.mkdirSync(outDir, { recursive: true });

/** Source file → hairstyle id (the three full-body "woman-…" figures in the same download are not hairstyles). */
const SOURCES = {
  // The mannequin face here is painted hair-blue, so the colour test misses it: carve the face box instead
  // (output units; triangles fully inside are dropped — also trims bang tips that would hide the avatar's eyes).
  'anime-boy-spiky-hairstyle.fbx': { id: 'mint_spiky', carve: { min: [-0.48, -1.3, -0.05], max: [0.48, -0.6, 1] } },
  'anime-girl-long-hairstyle.fbx': { id: 'mint_long_anime' },
  'anime-girl-twin-tails-hairstyle.fbx': { id: 'mint_twin_tails' },
  'bob-haircut.fbx': { id: 'mint_bob' },
  'long-female-hairstyle.fbx': { id: 'mint_long_layered' },
  // Near-symmetric front/back, so the "hair mass sits behind" guess fails: the fringe is at source −Z.
  'low-poly-short-hairstyle.fbx': { id: 'mint_short_shag', faceSign: 1 },
};
const TARGET_TRIS = 7000;

/** The embedded diffuse JPEG: a binary-FBX raw ('R') property — type byte, uint32 length, then the bytes. */
function embeddedJpeg(buf) {
  for (let i = buf.indexOf(Buffer.from([0xff, 0xd8, 0xff])); i >= 0; i = buf.indexOf(Buffer.from([0xff, 0xd8, 0xff]), i + 1)) {
    if (buf[i - 5] === 0x52) { const len = buf.readUInt32LE(i - 4); if (len > 0 && i + len <= buf.length) return buf.subarray(i, i + len); }
  }
  return null;
}

const MODULES = {
  '/three.module.js': 'node_modules/three/build/three.module.js',
  '/three.core.js': 'node_modules/three/build/three.core.js',
  '/FBXLoader.js': 'node_modules/three/examples/jsm/loaders/FBXLoader.js',
  '/GLTFExporter.js': 'node_modules/three/examples/jsm/exporters/GLTFExporter.js',
  '/BufferGeometryUtils.js': 'node_modules/three/examples/jsm/utils/BufferGeometryUtils.js',
  '/meshopt_simplifier.js': 'node_modules/meshoptimizer/meshopt_simplifier.js',
};

const PAGE = `<!doctype html><html><body>
<script type=importmap>{"imports":{"three":"http://x/three.module.js"}}</script>
<script type=module>
import * as THREE from 'three';
import { FBXLoader } from 'http://x/FBXLoader.js';
import { GLTFExporter } from 'http://x/GLTFExporter.js';
import { mergeVertices } from 'http://x/BufferGeometryUtils.js';
import { MeshoptSimplifier } from 'http://x/meshopt_simplifier.js';

const b64 = (ab) => { let s = ''; const u = new Uint8Array(ab); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };

window.convert = async (name, targetTris, faceOverride, carve) => {
  await MeshoptSimplifier.ready;
  const fbx = await (await fetch('http://x/src/' + name)).arrayBuffer();
  const jpg = await (await fetch('http://x/tex/' + name)).blob();
  const bmp = await createImageBitmap(jpg);
  const cv = new OffscreenCanvas(bmp.width, bmp.height); const cx = cv.getContext('2d'); cx.drawImage(bmp, 0, 0);
  const px = cx.getImageData(0, 0, bmp.width, bmp.height).data;
  const W = bmp.width, H = bmp.height;
  /** 1 = mannequin (bright, unsaturated), 0 = hair. */
  const isWhite = (u, v) => {
    u -= Math.floor(u); v -= Math.floor(v);
    const x = Math.min(W - 1, Math.max(0, Math.round(u * (W - 1)))), y = Math.min(H - 1, Math.max(0, Math.round((1 - v) * (H - 1))));
    const k = (y * W + x) * 4; const r = px[k] / 255, g = px[k + 1] / 255, b = px[k + 2] / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    return (mx + mn) / 2 > 0.55 && mx - mn < 0.2;
  };

  const obj = new FBXLoader().parse(fbx, '');
  obj.updateMatrixWorld(true);
  let mesh = null; obj.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
  const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
  g.applyMatrix4(mesh.matrixWorld);
  const pos = g.attributes.position.array, uv = g.attributes.uv.array;
  const triCount = pos.length / 9;
  const mannequin = new Uint8Array(triCount);
  for (let t = 0; t < triCount; t++) {
    let votes = 0, cu = 0, cvv = 0;
    for (let j = 0; j < 3; j++) { const u = uv[(t * 3 + j) * 2], v = uv[(t * 3 + j) * 2 + 1]; cu += u / 3; cvv += v / 3; votes += isWhite(u, v) ? 1 : 0; }
    votes += isWhite(cu, cvv) ? 1 : 0;
    mannequin[t] = votes >= 3 ? 1 : 0;
  }

  // --- Crown frame. (The mannequin's hidden scalp isn't textured white, so it can't be measured reliably; frame from the hair itself.)
  // Origin = centre of the top 35 source units of hair (x, z) at the very top of the hair (y). Source units are ~cm → / 100.
  const BAND = 35;
  let topY = -Infinity;
  for (let t = 0; t < triCount; t++) if (!mannequin[t]) for (let j = 0; j < 3; j++) topY = Math.max(topY, pos[(t * 3 + j) * 3 + 1]);
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let t = 0; t < triCount; t++) if (!mannequin[t]) for (let j = 0; j < 3; j++) {
    const k = (t * 3 + j) * 3; if (pos[k + 1] < topY - BAND) continue;
    x0 = Math.min(x0, pos[k]); x1 = Math.max(x1, pos[k]); z0 = Math.min(z0, pos[k + 2]); z1 = Math.max(z1, pos[k + 2]);
  }
  const head = { cx: (x0 + x1) / 2, cy: topY, cz: (z0 + z1) / 2 };
  const UNIT = 100;

  // Which way does the face point? Hair mass (lengths, nape) sits behind the crown.
  let hairZ = 0, hairN = 0;
  for (let t = 0; t < triCount; t++) if (!mannequin[t]) for (let j = 0; j < 3; j++) { const k = (t * 3 + j) * 3; hairZ += pos[k + 2] - head.cz; hairN++; }
  const faceSign = faceOverride ?? (hairZ / Math.max(1, hairN) > 0 ? -1 : 1); // hair biased to +Z → face is −Z → flip

  // --- Hair only, re-framed (face toward +Z).
  const keep = [];
  for (let t = 0; t < triCount; t++) if (!mannequin[t]) keep.push(t);
  const hp = new Float32Array(keep.length * 9);
  keep.forEach((t, i) => { for (let j = 0; j < 9; j += 3) {
    const k = t * 9 + j;
    hp[i * 9 + j] = ((pos[k] - head.cx) / UNIT) * faceSign;
    hp[i * 9 + j + 1] = (pos[k + 1] - head.cy) / UNIT;
    hp[i * 9 + j + 2] = ((pos[k + 2] - head.cz) / UNIT) * faceSign;
  } });
  let hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.BufferAttribute(hp, 3));
  hg = mergeVertices(hg, 1e-4);

  // Drop loose specks (texture-seam leftovers): connected components under 40 triangles.
  const idx = hg.index.array;
  const parent = new Uint32Array(hg.attributes.position.count).map((_, i) => i);
  const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  for (let i = 0; i < idx.length; i += 3) { const a = find(idx[i]), b = find(idx[i + 1]), c = find(idx[i + 2]); parent[b] = a; parent[find(c)] = a; }
  const compTris = new Map();
  for (let i = 0; i < idx.length; i += 3) { const r = find(idx[i]); compTris.set(r, (compTris.get(r) ?? 0) + 1); }
  const kept = [];
  const inCarve = (vi) => {
    if (!carve) return false;
    const p = hg.attributes.position.array;
    for (let a = 0; a < 3; a++) { const v = p[vi * 3 + a]; if (v < carve.min[a] || v > carve.max[a]) return false; }
    return true;
  };
  let carved = 0;
  for (let i = 0; i < idx.length; i += 3) {
    if (compTris.get(find(idx[i])) < 40) continue;
    if (inCarve(idx[i]) && inCarve(idx[i + 1]) && inCarve(idx[i + 2])) { carved++; continue; }
    kept.push(idx[i], idx[i + 1], idx[i + 2]);
  }
  const beforeSimplify = kept.length / 3;
  const vpos = hg.attributes.position.array;
  const comps = new Map();
  for (let i = 0; i < idx.length; i += 3) {
    const r = find(idx[i]); if (compTris.get(r) < 40) continue;
    const c = comps.get(r) ?? { tris: 0, min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    c.tris++;
    for (let j = 0; j < 3; j++) for (let a = 0; a < 3; a++) { const v = vpos[idx[i + j] * 3 + a]; c.min[a] = Math.min(c.min[a], v); c.max[a] = Math.max(c.max[a], v); }
    comps.set(r, c);
  }
  const components = [...comps.values()].sort((a, b) => b.tris - a.tris).slice(0, 10).map((c) => ({ tris: c.tris, min: c.min.map((v) => +v.toFixed(2)), max: c.max.map((v) => +v.toFixed(2)) }));

  // Simplify toward the triangle budget (chibi scale: fine detail never reads on a 1-unit head).
  const vp = hg.attributes.position.array;
  const [simp, err] = MeshoptSimplifier.simplify(new Uint32Array(kept), vp, 3, Math.min(kept.length, targetTris * 3), 0.01, ['Prune']);
  // Compact: keep only referenced vertices, in first-use order.
  const seen = new Int32Array(vp.length / 3).fill(-1);
  const np = new Float32Array(simp.length * 3), ni = new Uint32Array(simp.length);
  let n = 0;
  for (let i = 0; i < simp.length; i++) {
    const o = simp[i];
    if (seen[o] < 0) { seen[o] = n; np[n * 3] = vp[o * 3]; np[n * 3 + 1] = vp[o * 3 + 1]; np[n * 3 + 2] = vp[o * 3 + 2]; n++; }
    ni[i] = seen[o];
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(np.slice(0, n * 3), 3));
  out.setIndex(new THREE.BufferAttribute(ni, 1));
  out.computeVertexNormals();
  out.computeBoundingBox();
  const bb = out.boundingBox;

  const m = new THREE.Mesh(out, new THREE.MeshStandardMaterial({ name: 'hair', color: 0x6b4a36, roughness: 0.86 }));
  m.name = 'hair';
  const glb = await new GLTFExporter().parseAsync(m, { binary: true });
  return {
    glb: b64(glb),
    stats: {
      sourceTris: triCount, mannequinTris: mannequin.reduce((a, b) => a + b, 0), hairTris: keep.length, afterSpecks: beforeSimplify,
      components, carved,
      finalTris: out.index.count / 3, verts: out.attributes.position.count, simplifyError: +err.toFixed(4), faceSign,
      crownWidth: +((x1 - x0) / UNIT).toFixed(3), crownDepth: +((z1 - z0) / UNIT).toFixed(3),
      bounds: { min: bb.min.toArray().map((v) => +v.toFixed(3)), max: bb.max.toArray().map((v) => +v.toFixed(3)) },
    },
  };
};
window.ready = true;
</script></body></html>`;

const require = createRequire(root + '/package.json');
const { chromium } = require('playwright');
const browser = await chromium.launch();
const page = await browser.newPage();
page.on('pageerror', (e) => console.error('pageerror', e.message));
await page.route('http://x/**', async (route) => {
  const p = new URL(route.request().url()).pathname;
  const js = (rel) => route.fulfill({ status: 200, body: fs.readFileSync(path.join(root, rel)), headers: { 'content-type': 'text/javascript', 'access-control-allow-origin': '*' } });
  if (MODULES[p]) return js(MODULES[p]);
  if (p.startsWith('/libs/') || p.startsWith('/curves/')) return js('node_modules/three/examples/jsm' + p);
  if (p.startsWith('/src/') || p.startsWith('/tex/')) {
    const buf = fs.readFileSync(path.join(srcDir, decodeURIComponent(p.slice(5))));
    const body = p.startsWith('/tex/') ? embeddedJpeg(buf) : buf;
    if (!body) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ status: 200, body, headers: { 'content-type': 'application/octet-stream', 'access-control-allow-origin': '*' } });
  }
  route.fulfill({ status: 404, body: '' });
});
await page.route('http://page/', (r) => r.fulfill({ status: 200, body: PAGE, headers: { 'content-type': 'text/html' } }));
await page.goto('http://page/');
await page.waitForFunction(() => window.ready);
for (const [file, { id, faceSign, carve }] of Object.entries(SOURCES)) {
  if (!fs.existsSync(path.join(srcDir, file))) { console.warn('missing', file); continue; }
  const { glb, stats } = await page.evaluate(([n, t, f, c]) => window.convert(n, t, f, c), [file, TARGET_TRIS, faceSign ?? null, carve ?? null]);
  const dest = path.join(outDir, id + '.glb');
  fs.writeFileSync(dest, Buffer.from(glb, 'base64'));
  console.log(id, (fs.statSync(dest).size / 1024).toFixed(0) + ' KB', JSON.stringify(stats));
}
await browser.close();
