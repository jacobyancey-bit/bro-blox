#!/usr/bin/env node
/**
 * Town copies of the approved cars: same shape and colours, ready to drive.
 * Turned to face +Z with the origin on the ground at the middle, plain colours baked into the points so a car is a few
 * draw calls, and points that do not change the shape removed. Doors, wheels and the steering wheel stay separate.
 * The approved originals are only read. Usage: node scripts/town_cars.mjs [car id ...] (only those; the rest keep their numbers)
 */
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3d';
import { MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import fs from 'node:fs';
import crypto from 'node:crypto';

/** Seat to wheel distance people need. Seats slide forward on their rails, and the wheel pulls out up to 5 inches. */
const REACH_FT = 1.3, MOST_SLIDE_FT = 0.9, MOST_PULL_FT = 0.4;
const STAGED = '.work/night1/staged', OUT = 'public/models/town_cars';
const CARS = { ...Object.fromEntries(['car_sedan_4door', 'car_coupe_2plus2', 'car_coupe_midengine', 'car_coupe_sport2', 'car_liftback_5door', 'car_roadster_gt'].map((k) => [k, `${STAGED}/${k}/${k}.glb`])) };
await MeshoptSimplifier.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule(), 'meshopt.decoder': MeshoptDecoder });
fs.mkdirSync(OUT, { recursive: true });
const index = {}, roofs = {};
const mul = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
/** Normals turn by the cofactors, which also handles mirrored parts. */
const turn = (m, n) => { const [a, b, c, , d, e, f, , g, h, i] = m, s = Math.sign(a * (e * i - f * h) - d * (b * i - c * h) + g * (b * f - c * e)) || 1; const v = [(e * i - f * h) * n[0] + (c * h - b * i) * n[1] + (b * f - c * e) * n[2], (f * g - d * i) * n[0] + (a * i - c * g) * n[1] + (c * d - a * f) * n[2], (d * h - e * g) * n[0] + (b * g - a * h) * n[1] + (a * e - b * d) * n[2]], l = Math.hypot(...v) || 1; return [v.map((x) => (x * s) / l), s]; };
/** Lenses, dark housings and thin panels lie an eighth of an inch over the body. They keep their full shape and sit a touch higher, so paint never breaks through. */
const OVERLAY = /^(Lamp_|Side_Blade|Deck_Louvre|Hood_Vent|Bumper_Rear_Lower_Panel|Trim_Rear_Window_Frit|Trim_Gasket_Rear)/, LIFT_FT = 0.009;
/** The skin around the cabin meets the roof rails at a shallow angle, so it stays closer to the original. */
const SKIN = /^Body_(Shell|Roof)/;
/** Small things right in front of the driver: lettering, gauges, switches. They keep nearly all of their shape. */
const FINE = /^(Dash_(Cluster|Gauge|Switch|Glovebox|Sensor|Trim)|Console_(Shifter|Armrest)|Steering_Wheel)/;
/** The radio panel and air vents are drawn fresh by the game (src/components/canvas/dashParts.ts): the town copy only notes where they go. */
const REDRAWN = /^Dash_(Center_Stack|Vent_)|^Wiper_/;
const layerOf = (nm) => (OVERLAY.test(nm) ? 2 : SKIN.test(nm) ? 1 : FINE.test(nm) ? 3 : 0);
/** The trunk lid is one paint finish, so it costs few draw calls. */
const PAINT_ROUGH = 0.2;
const nearest = (v, xs) => xs.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));

/** The car's own lamps, split by job so each can light by itself. */
const lampOf = (nm) => { const t = /(?:Turn_(?:Front|Rear)|Repeater)_([LR])/.exec(nm); return t ? `lamp_turn_${t[1]}` : /Head|Fog|DRL/.test(nm) ? 'lamp_head' : /^Lamp_Tail_/.test(nm) ? 'lamp_stop' : 'r0.2m0'; };
const only = process.argv.slice(2).filter((a) => CARS[a]);
if (only.length) for (const [f, o] of [['src/data/townCars.json', index], ['src/data/townRoofs.json', roofs]]) Object.assign(o, JSON.parse(fs.readFileSync(f, 'utf8')));
for (const [id, src] of Object.entries(CARS)) {
  if (only.length && !only.includes(id)) continue;
  const doc = await io.read(src), root = doc.getRoot(), parts = [], over = [], pivots = {}, mounts = {}, redrawn = {};
  const groupOf = (n) => { for (let q = n; q; q = q.getParentNode()) { const nm = q.getName(); if (/^Door_Leaf_(Driver|Passenger|Rear_[LR])$/.test(nm)) return nm; if (/^(Steering_Wheel|Trunk_Lid_Hinge)$/.test(nm)) return nm; const w = /^(?:Tire|Wheel)_(Front|Rear)_([LR])(?:_|$)/.exec(nm); if (w) return `Wheel_${w[1]}_${w[2]}`; } return 'Body'; };
  const at = (nm) => root.listNodes().find((n) => n.getName() === nm)?.getWorldMatrix(), wheelZ = (() => { const n = root.listNodes().find((q) => q.getName() === 'Steering_Wheel' ), W = n.getWorldMatrix(); let a = 9e9, b = -9e9; const go = (q) => { const M = q.getWorldMatrix(); for (const p of q.getMesh()?.listPrimitives() ?? []) { const A = p.getAttribute('POSITION'); for (let i = 0; i < A.getCount(); i++) { const z = mul(M, A.getElement(i, []))[2]; a = Math.min(a, z); b = Math.max(b, z); } } q.listChildren().forEach(go); }; go(n); return a < b ? (a + b) / 2 : W[14]; })();
  const need = wheelZ - at('Mount_Driver')[14] - REACH_FT, SEAT_SLIDE_FT = Math.max(0, Math.min(MOST_SLIDE_FT, need)), PULL = Math.max(0, Math.min(MOST_PULL_FT, need - SEAT_SLIDE_FT));
  for (const n of root.listNodes()) {
    const nm = n.getName(), W = n.getWorldMatrix();
    if (/^Door_Leaf_|^(Steering_Wheel|Trunk_Lid_Hinge)$/.test(nm)) pivots[nm] = [W[12], W[13], W[14]];
    if (nm === 'Mount_Driver') mounts.driver = [W[12], W[13], W[14] + SEAT_SLIDE_FT];
    const mesh = n.getMesh();
    if (mesh && REDRAWN.test(nm)) { const a = [9e9, 9e9, 9e9], b = [-9e9, -9e9, -9e9]; for (const p of mesh.listPrimitives()) { const P = p.getAttribute('POSITION'); for (let i = 0; i < P.getCount(); i++) mul(W, P.getElement(i, [])).forEach((v, k) => { a[k] = Math.min(a[k], v); b[k] = Math.max(b[k], v); }); } redrawn[nm] = [a, b]; continue; }
    if (!mesh || /collid|^COL_|^UCX_|proxy/i.test(nm)) continue; // bump boxes are not part of the look
    for (const p of mesh.listPrimitives()) {
      const m = p.getMaterial(), pos = p.getAttribute('POSITION'), nor = p.getAttribute('NORMAL'), col = p.getAttribute('COLOR_0'), ix = p.getIndices(), base = m?.getBaseColorFactor() ?? [1, 1, 1, 1], em = m?.getEmissiveFactor() ?? [0, 0, 0], glass = m?.getAlphaMode() === 'BLEND' || base[3] < 0.99, lit = Math.max(...em) > 0.05 || /^Lamp_Tail_(?!Bezel)/.test(nm) && base[0] > 0.3 && base[1] < 0.1;
      const tex = m?.getBaseColorTexture();
      const key = glass ? 'glass' : lit ? lampOf(nm) : `r${nearest(m?.getRoughnessFactor() ?? 0.8, groupOf(n).startsWith('Trunk_') ? [PAINT_ROUGH] : groupOf(n).startsWith('Wheel_') && !((m?.getMetallicFactor() ?? 0) > 0.4) ? [0.85] : groupOf(n).startsWith('Door_') ? [0.2, 0.6] : [0.2, 0.5, 0.85])}m${nearest(m?.getMetallicFactor() ?? 0, [0, 0.8])}` + (groupOf(n) === 'Body' && /Headliner|Lining|Trim_Inner_Roof/.test(nm) ? 'in' : '');
      const P = [], N = [], C = [], count = pos.getCount();
      const slide = /^Seat_(Driver|Passenger|Front)/.test(nm) ? SEAT_SLIDE_FT : groupOf(n) === 'Steering_Wheel' ? -PULL : 0;
      let flip = 1;
      for (let i = 0; i < count; i++) { { const q = mul(W, pos.getElement(i, [])); P.push(q[0], q[1], q[2] + slide); } const [v, s] = turn(W, nor ? nor.getElement(i, []) : [0, 1, 0]); flip = s; N.push(...v); const c = col ? col.getElement(i, []) : [1, 1, 1]; C.push(base[0] * c[0] + (lit ? em[0] * 0.25 : 0), base[1] * c[1] + (lit ? em[1] * 0.25 : 0), base[2] * c[2] + (lit ? em[2] * 0.25 : 0), glass ? base[3] : 1); }
      const I = ix ? Array.from(ix.getArray()) : Array.from({ length: count }, (_, i) => i);
      if (flip < 0) for (let i = 0; i < I.length; i += 3) [I[i + 1], I[i + 2]] = [I[i + 2], I[i + 1]];
      if (/Roof|Glass|Headliner|Pillar|Trim|Visor|Window|Rail|Soft_Top|Shut_Line|Body_Shell/.test(nm)) over.push([P, I]);
      parts.push({ g: groupOf(n), nm, key, P, N, C, I, tex: tex?.getName() });
    }
  }
  let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const q of parts) for (let i = 0; i < q.P.length; i++) { const k = i % 3; if (q.P[i] < lo[k]) lo[k] = q.P[i]; if (q.P[i] > hi[k]) hi[k] = q.P[i]; }
  // Door openings: the body skin behind each door is cut away, so an open door shows the cabin. Shut, nothing changes.
  for (const g of new Set(parts.map((q) => q.g).filter((x) => x.startsWith('Door_Leaf_')))) {
    const st = 0.06, cell = new Map(), k = (y, z) => `${Math.round(y / st)},${Math.round(z / st)}`;
    for (const q of parts) if (q.g === g) for (let i = 0; i < q.I.length; i += 3) {
      const t = [0, 1, 2].map((j) => q.P.slice(q.I[i + j] * 3, q.I[i + j] * 3 + 3)), n = Math.max(1, Math.ceil(Math.max(...[0, 1, 2].map((j) => Math.hypot(t[j][1] - t[(j + 1) % 3][1], t[j][2] - t[(j + 1) % 3][2]))) / (st * 0.7)));
      for (let a = 0; a <= n; a++) for (let b = 0; b <= n - a; b++) { const u = a / n, v = b / n, w = 1 - u - v, y = t[0][1] * w + t[1][1] * u + t[2][1] * v, z = t[0][2] * w + t[1][2] * u + t[2][2] * v, x = Math.abs(t[0][0] * w + t[1][0] * u + t[2][0] * v), c = k(y, z); if (!(cell.get(c) >= x)) cell.set(c, x); }
    }
    const side = Math.sign(pivots[g][0]), inside = (y, z) => { for (const [a, b] of [[0, 0], [0.1, 0], [-0.1, 0], [0, 0.1], [0, -0.1]]) if (!cell.has(k(y + a, z + b))) return -1; return cell.get(k(y, z)); };
    let cut = 0;
    for (const q of parts) if (/^(Body_(Shell|Side|Skirt)|Trim_(Rocker_Line|Sill_Inner|Kick_Panel))/.test(q.nm)) {
      const I = [], stack = [];
      const mix = (i, j) => { for (const [A, w] of [[q.P, 3], [q.N, 3], [q.C, 4]]) for (let c = 0; c < w; c++) A.push((A[i * w + c] + A[j * w + c]) / 2); return q.P.length / 3 - 1; };
      for (let i = 0; i < q.I.length; i += 3) stack.push([q.I[i], q.I[i + 1], q.I[i + 2]]);
      while (stack.length) {
        const [a, b, c] = stack.pop(), p = (i) => q.P.slice(i * 3, i * 3 + 3), [A, B, C] = [p(a), p(b), p(c)];
        const near = [A, B, C, [0, 1, 2].map((j) => (A[j] + B[j] + C[j]) / 3)].map((v) => (v[0] * side > 0 ? inside(v[1], v[2]) : -1)), len = [[A, B], [B, C], [C, A]].map(([m, n]) => Math.hypot(m[0] - n[0], m[1] - n[1], m[2] - n[2])), L = Math.max(...len);
        if (near.every((v) => v < 0) && L < 0.6) { I.push(a, b, c); continue; }
        if (L > 0.045 && (near.some((v) => v >= 0) && near.some((v) => v < 0) || L > 0.6 && A[0] * side > 0)) { const j = len.indexOf(L), T = [a, b, c], m = mix(T[j], T[(j + 1) % 3]); stack.push([T[j], m, T[(j + 2) % 3]], [m, T[(j + 1) % 3], T[(j + 2) % 3]]); continue; }
        if (near[3] >= 0 && Math.abs(A[0] + B[0] + C[0]) / 3 > near[3] - 1.5) { cut++; continue; }
        I.push(a, b, c);
      }
      q.I = I;
    }
    console.log('  opening', g, cut);
  }
  // The steering wheel turns about its own middle and its own tilted axis.
  const sw = { c: [0, 0, 0], n: [0, 0, 1], r: 0.6 };
  {
    const V = parts.filter((q) => q.g === 'Steering_Wheel').flatMap((q) => Array.from({ length: q.P.length / 3 }, (_, i) => q.P.slice(i * 3, i * 3 + 3)));
    const a = [9e9, 9e9, 9e9], b = [-9e9, -9e9, -9e9];
    for (const v of V) for (let k = 0; k < 3; k++) { a[k] = Math.min(a[k], v[k]); b[k] = Math.max(b[k], v[k]); }
    // The rim is the widest ring: find the tilt that makes the rim flattest.
    sw.r = (b[0] - a[0]) / 2; sw.c = a.map((v, k) => (v + b[k]) / 2);
    let best = 9e9;
    for (let deg = 0; deg <= 60; deg++) {
      const n = [0, Math.sin((deg * Math.PI) / 180), -Math.cos((deg * Math.PI) / 180)], rim = V.filter((v) => { const e = [v[0] - sw.c[0], v[1] - sw.c[1], v[2] - sw.c[2]], t = e[0] * n[0] + e[1] * n[1] + e[2] * n[2]; return Math.hypot(e[0] - t * n[0], e[1] - t * n[1], e[2] - t * n[2]) > sw.r * 0.88; });
      if (rim.length < 30) continue;
      const T = rim.map((v) => v[1] * n[1] + v[2] * n[2]), m = T.reduce((x, y) => x + y, 0) / T.length, sd = Math.sqrt(T.reduce((x, y) => x + (y - m) ** 2, 0) / T.length);
      if (sd < best) { best = sd; sw.n = n; const cy = rim.map((v) => v[1]), cz = rim.map((v) => v[2]); sw.c = [sw.c[0], (Math.min(...cy) + Math.max(...cy)) / 2, (Math.min(...cz) + Math.max(...cz)) / 2]; }
    }
    pivots.Steering_Wheel = sw.c;
  }
  const mid = [0, lo[1], (lo[2] + hi[2]) / 2];
  const out = new Document(), buf = out.createBuffer(), scene = out.createScene(id), mats = {};
  const material = (k) => (mats[k] ??= (() => { const m = out.createMaterial(k).setDoubleSided(!k.endsWith('in')); /* as in the approved cars: door glass and frames must show from inside too. The ceiling lining shows from below only, so it never peeks through the roof. */ if (k === 'glass') return m.setAlphaMode('BLEND').setRoughnessFactor(0.06).setMetallicFactor(0); if (k.startsWith('lamp')) return m.setRoughnessFactor(0.3).setMetallicFactor(0).setEmissiveFactor([0.06, 0.06, 0.06]); const [, r, me] = /r([\d.]+)m([\d.]+)/.exec(k); return m.setRoughnessFactor(+r).setMetallicFactor(+me); })());
  let tris = 0, was = 0;
  for (const g of new Set(parts.map((q) => q.g))) {
    const mine = parts.filter((q) => q.g === g);
    let at = pivots[g];
    if (/^Wheel_/.test(g)) { const a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9]; for (const q of mine) for (let i = 0; i < q.P.length; i++) { const k = i % 3; a[k] = Math.min(a[k], q.P[i]); b[k] = Math.max(b[k], q.P[i]); } at = a.map((v, k) => (v + b[k]) / 2); }
    at ??= mid;
    const mesh = out.createMesh(g), node = out.createNode(g).setMesh(mesh).setTranslation(at.map((v, k) => v - mid[k]));
    if (g.startsWith('Wheel_')) { let r = 0; for (const q of mine) for (let i = 0; i < q.P.length; i += 3) r = Math.max(r, Math.hypot(q.P[i + 1] - at[1], q.P[i + 2] - at[2])); node.setExtras({ r }); }
    if (g === 'Steering_Wheel') node.setExtras({ axis: sw.n });
    scene.addChild(node);
    for (const key of new Set(mine.map((q) => q.key))) {
      const P = [], N = [], C = [], idx = [];
      for (const layer of [0, 1, 2, 3]) {
        const over = layer === 2;
        const seen = new Map(), p0 = [], n0 = [], c0 = [], I = [];
        for (const q of mine) if (q.key === key && layerOf(q.nm) === layer) for (const i of q.I) {
          const p = q.P.slice(i * 3, i * 3 + 3), n = q.N.slice(i * 3, i * 3 + 3), c = q.C.slice(i * 4, i * 4 + 4), k = `${p.map((v) => Math.round(v * 4000))}|${n.map((v) => Math.round(v * 20))}|${c.map((v) => Math.round(v * 255))}`;
          let j = seen.get(k);
          if (j === undefined) { j = p0.length / 3; seen.set(k, j); const up = over ? LIFT_FT : 0; p0.push(...p.map((v, w) => v - at[w] + n[w] * up)); n0.push(...n); c0.push(...c); }
          I.push(j);
        }
        if (!I.length) continue;
        was += I.length / 3;
        const pf = new Float32Array(p0), scale = MeshoptSimplifier.getScale(pf, 3), attr = new Float32Array((p0.length / 3) * 6);
        for (let i = 0; i < p0.length / 3; i++) { attr.set(n0.slice(i * 3, i * 3 + 3), i * 6); attr.set(c0.slice(i * 4, i * 4 + 3), i * 6 + 3); }
        // Nothing may move more than an eighth of an inch, and the thin parts on top far less.
        const [ix] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(I), pf, 3, attr, 6, [0.25, 0.25, 0.25, 1, 1, 1], null, Math.max(3, Math.floor((I.length * (over ? 0.12 : layer === 3 ? 0.48 : /_(4|5)door$/.test(id) ? 0.2 : 0.22)) / 3) * 3), (over ? 0.003 : layer === 3 ? 0.0016 : layer ? 0.0045 : 0.0104) / scale, []);
        const map = new Map();
        for (const i of ix) { let j = map.get(i); if (j === undefined) { j = P.length / 3; map.set(i, j); P.push(p0[i * 3], p0[i * 3 + 1], p0[i * 3 + 2]); N.push(n0[i * 3], n0[i * 3 + 1], n0[i * 3 + 2]); C.push(c0[i * 4], c0[i * 4 + 1], c0[i * 4 + 2], c0[i * 4 + 3]); } idx.push(j); }
      }
      const acc = (t, a, norm = false) => out.createAccessor().setType(t).setArray(a).setNormalized(norm).setBuffer(buf);
      mesh.addPrimitive(out.createPrimitive().setMaterial(material(key)).setIndices(acc('SCALAR', new Uint32Array(idx))).setAttribute('POSITION', acc('VEC3', new Float32Array(P))).setAttribute('NORMAL', acc('VEC3', new Float32Array(N))).setAttribute('COLOR_0', acc('VEC4', Uint8Array.from(C, (v) => Math.round(Math.min(1, Math.max(0, v)) * 255)), true)));
      tris += idx.length / 3;
    }
  }
  const d = mounts.driver ?? [1.15, 1.6, mid[2]];
  const info = { source: src, sourceSha256: crypto.createHash('sha256').update(fs.readFileSync(src)).digest('hex'), size: hi.map((v, k) => +(v - lo[k]).toFixed(2)), driver: d.map((v, k) => +(v - mid[k]).toFixed(3)), wheel: { c: sw.c.map((v, k) => +(v - mid[k]).toFixed(3)), n: sw.n.map((v) => +v.toFixed(3)), r: +sw.r.toFixed(3) }, seatSlide: +SEAT_SLIDE_FT.toFixed(2), wheelPull: +PULL.toFixed(2), trunk: !!pivots.Trunk_Lid_Hinge, doors: [...new Set(parts.map((q) => q.g).filter((x) => x.startsWith('Door_Leaf_')))].sort(), triangles: tris, was, draws: out.getRoot().listMeshes().reduce((s, m) => s + m.listPrimitives().length, 0), textured: [...new Set(parts.map((q) => q.tex).filter(Boolean))].length };
  // Underside of the roof and glass above the front seats, so hair and hats can be kept below it (hundredths of a foot above the ground).
  {
    const step = 0.15, x0 = -(hi[0] - lo[0]) / 2, z0 = d[2] - 3, nx = Math.ceil(-2 * x0 / step) + 1, nz = 40, h = new Array(nx * nz).fill(999);
    for (const [P, I] of over) for (let i = 0; i < I.length; i += 3) {
      const t = [0, 1, 2].map((k) => P.slice(I[i + k] * 3, I[i + k] * 3 + 3)), n = Math.max(1, Math.ceil(Math.max(...[0, 1, 2].map((k) => Math.hypot(t[k][0] - t[(k + 1) % 3][0], t[k][2] - t[(k + 1) % 3][2]))) / (step * 0.5)));
      if (Math.max(t[0][1], t[1][1], t[2][1]) < d[1] + 1.95) continue;
      for (let a = 0; a <= n; a++) for (let b = 0; b <= n - a; b++) {
        const u = a / n, v = b / n, q = [0, 1, 2].map((k) => t[0][k] * (1 - u - v) + t[1][k] * u + t[2][k] * v), ix = Math.round((q[0] - x0) / step), iz = Math.round((q[2] - z0) / step);
        if (q[1] < d[1] + 1.95 || ix < 0 || iz < 0 || ix >= nx || iz >= nz) continue;
        h[iz * nx + ix] = Math.min(h[iz * nx + ix], Math.round((q[1] - mid[1]) * 100));
      }
    }
    roofs[id] = { x0: +x0.toFixed(3), z0: +(z0 - mid[2]).toFixed(3), step, nx, nz, h };
  }
  const dash = JSON.parse(fs.readFileSync('src/data/carDash.json', 'utf8'));
  dash[id].vents = Object.entries(redrawn).filter(([k]) => /Vent_/.test(k)).map(([, [a, b]]) => ({ at: a.map((v, k) => +((v + b[k]) / 2 - mid[k]).toFixed(3)), w: +(b[0] - a[0]).toFixed(3), back: +(b[2] - mid[2]).toFixed(3) }));
  // The wipers sweep, so the game draws them: where each arm turns, how long its blade is, and the glass it lies on.
  {
    const mid2 = (k) => { const q = redrawn[k]; return q && [0, 1, 2].map((i) => +((q[0][i] + q[1][i]) / 2 - mid[i]).toFixed(3)); }, glass = parts.filter((q) => /^Glass_Windshield/.test(q.nm)), n = [0, 0, 0];
    for (const q of glass) for (let i = 0; i < q.N.length; i += 3) if (q.N[i + 1] > 0) { n[0] += 0; n[1] += q.N[i + 1]; n[2] += q.N[i + 2]; }
    const l = Math.hypot(...n) || 1, g = { a: [9e9, 9e9, 9e9], b: [-9e9, -9e9, -9e9] }; for (const q of glass) for (let i = 0; i < q.P.length; i++) { const k = i % 3; g.a[k] = Math.min(g.a[k], q.P[i]); g.b[k] = Math.max(g.b[k], q.P[i]); }
    dash[id].wipers = { arms: Object.keys(redrawn).filter((k) => /^Wiper_/.test(k)).map((k) => ({ part: k, at: mid2(k), w: +(redrawn[k][1][0] - redrawn[k][0][0]).toFixed(3) })), n: n.map((v) => +(v / l).toFixed(4)), glass: { a: g.a.map((v, k) => +(v - mid[k]).toFixed(3)), b: g.b.map((v, k) => +(v - mid[k]).toFixed(3)) } };
  }
  fs.writeFileSync('src/data/carDash.json', JSON.stringify(dash, null, 1) + '\n');
  await io.write(`${OUT}/${id}.glb`, out);
  index[id] = info;
  console.log(id, JSON.stringify(info), (fs.statSync(`${OUT}/${id}.glb`).size / 1e6).toFixed(1), 'MB', [...new Set(parts.map((q) => q.g))].join(' '));
}
fs.writeFileSync('src/data/townCars.json', JSON.stringify(index, null, 1) + '\n');
fs.writeFileSync('src/data/townRoofs.json', JSON.stringify(roofs) + '\n');
