#!/usr/bin/env node
/**
 * Light copies of roof, rain and planting pieces for the town, all in one file: plain colours baked into the points and
 * points that do not change the shape removed, so hundreds of parapets and gutters cost little. The originals, which the
 * build menu uses, are only read. Usage: node scripts/town_kit.mjs
 */
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3d';
import { MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import fs from 'node:fs';

const DIR = 'public/models/phase12_vehicles', OUT = 'public/models/town_kit.glb';
/** Most triangles for one copy, and the most the shape may move (share of its size). */
const KIT = {
  roof_parapet_brick_4: [1500, 0.004], roof_parapet_cornice_4: [1100, 0.006], roof_rail_guard_4: [500, 0.02], roof_rail_iron_4: [900, 0.02], roof_hvac_unit: [2600, 0.01],
  roof_exhaust_fan: [1100, 0.01], roof_vent_turbine: [1400, 0.015], roof_vent_box: [260, 0.01], roof_skylight_2x4: [900, 0.01], roof_hatch_30x36: [1200, 0.01], roof_solar_panel: [900, 0.01],
  roof_dish_24: [700, 0.01], roof_water_tank: [4200, 0.01], roof_chimney_brick: [2400, 0.006], roof_dormer_gable: [1800, 0.006], roof_cupola_vane: [2200, 0.01], roof_gutter_4: [420, 0.02],
  roof_downspout_8: [420, 0.012], rain_splash_block: [260, 0.02], rain_garden_8x5: [6500, 0.03], rain_trench_drain_4: [700, 0.02], rain_culvert_headwall: [1600, 0.01], yard_rain_barrel: [1500, 0.012],
  garden_hose_wall_set: [1700, 0.02], garden_hose_coil: [1100, 0.02], garden_sprinkler_impact: [700, 0.03], garden_sprinkler_oscillating: [700, 0.03], garden_sprinkler_popup: [300, 0.03],
  garden_path_flagstone_4: [560, 0.01], garden_path_round_4: [700, 0.02], garden_path_brick_4: [760, 0.01], garden_bed_long_8: [5200, 0.03], garden_bed_round_5: [4600, 0.03], garden_trellis_rose: [4300, 0.008],
  garden_arch_vine: [5200, 0.03], garden_fountain_tier: [2200, 0.01], garden_urn_planter: [1900, 0.03], garden_light_path: [420, 0.02], light_wall_lantern: [900, 0.02], pool_raised_14x9: [5200, 0.01], pool_waterfall_rock: [3600, 0.03], pool_steps_wood: [2600, 0.003], pool_umbrella_9: [1500, 0.02], pool_float_ring: [900, 0.01],
  wallart_menu_breakfast: [420, 0.01], wallart_menu_lunch: [420, 0.01], wallart_chalk_specials: [420, 0.01], wallart_notice_board: [700, 0.01], wallart_shop_hours: [420, 0.02], wallart_mural_downtown: [360, 0.01], wallart_picture_hills: [260, 0.01], wallart_picture_boat: [260, 0.01], wallart_picture_flowers: [260, 0.01],
  wallart_fire_connection: [2600, 0.004], wallart_fire_extinguisher: [1200, 0.02], wallart_window_box: [2400, 0.03], wallart_planter_half: [1800, 0.03], wallart_house_number: [260, 0.02], wallart_electric_meter: [1100, 0.02],
  yard_patio_set: [2400, 0.02], yard_grill_gas: [1800, 0.02], yard_bird_bath: [900, 0.02],
  land_shrub_fern_1: [900, 0.06], land_shrub_round_3: [1300, 0.08], land_shrub_spreading_3: [1100, 0.08], land_shrub_tuft_tall: [420, 0.06], land_shrub_grass_ornamental_3: [700, 0.06],
};
await MeshoptSimplifier.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule(), 'meshopt.decoder': MeshoptDecoder });
const mul = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
const turn = (m, n) => { const [a, b, c, , d, e, f, , g, h, i] = m, s = Math.sign(a * (e * i - f * h) - d * (b * i - c * h) + g * (b * f - c * e)) || 1; const v = [(e * i - f * h) * n[0] + (c * h - b * i) * n[1] + (b * f - c * e) * n[2], (f * g - d * i) * n[0] + (a * i - c * g) * n[1] + (c * d - a * f) * n[2], (d * h - e * g) * n[0] + (b * g - a * h) * n[1] + (a * e - b * d) * n[2]].map((q) => q * s); const l = Math.hypot(...v) || 1; return v.map((q) => q / l); };
const out = new Document(), buf = out.createBuffer(), scene = out.createScene('kit'), mat = out.createMaterial('kit').setRoughnessFactor(0.72).setMetallicFactor(0);
let total = 0;
for (const [id, [want, err]] of Object.entries(KIT)) {
  const f = `${DIR}/${id}.glb`; if (!fs.existsSync(f)) { console.log('missing', id); continue; }
  const doc = await io.read(f), pos = [], nor = [], col = [], idx = [], seen = new Map();
  let full = 0;
  doc.getRoot().getDefaultScene().traverse((n) => {
    const mesh = n.getMesh(); if (!mesh) return;
    for (let q = n; q; q = q.getParentNode?.()) if (/^Collider|^Nursery_Pot|^Digits/.test(q.getName())) return; // planted in the ground, not in shop pots
    const m = n.getWorldMatrix(), flip = m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]) < 0;
    for (const p of mesh.listPrimitives()) {
      const P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), C = p.getAttribute('COLOR_0'), I = p.getIndices(), mt = p.getMaterial(), b = mt?.getBaseColorFactor() ?? [1, 1, 1, 1], tex = mt?.getBaseColorTexture();
      // Pictures, water and glass are drawn by the game itself (TownGardens).
      if (/^(garden|pool|wallart|light)_/.test(id) && (tex || b[3] < 1)) continue;
      if (tex) console.log('  textured', id, mt.getName());
      // Metals keep a little of their shine as a lighter grey, since the kit has one plain material.
      const met = mt?.getMetallicFactor() ?? 0, base = b.slice(0, 3).map((c) => c * (1 - met * 0.15)), at = [], v = [], c = [];
      const put = (i) => {
        const a = mul(m, P.getElement(i, v)), nn = N ? turn(m, N.getElement(i, v)) : [0, 1, 0], cc = C ? C.getElement(i, c).slice(0, 3).map((q, k) => q * base[k]) : base;
        const key = [...a.map((q) => Math.round(q * 4000)), ...nn.map((q) => Math.round(q * 12)), ...cc.map((q) => Math.round(q * 200))].join();
        let k = seen.get(key); if (k === undefined) { k = pos.length / 3; seen.set(key, k); pos.push(...a); nor.push(...nn); col.push(...cc); } return k;
      };
      const n3 = I ? I.getCount() : P.getCount(); full += n3 / 3;
      for (let i = 0; i < n3; i += 3) { for (let k = 0; k < 3; k++) at[k] = put(I ? I.getScalar(i + k) : i + k); if (at[0] !== at[1] && at[1] !== at[2] && at[0] !== at[2]) idx.push(at[0], flip ? at[2] : at[1], flip ? at[1] : at[2]); }
    }
  });
  if (/^land_shrub/.test(id)) { let low = 1e9; for (let i = 1; i < pos.length; i += 3) low = Math.min(low, pos[i]); for (let i = 1; i < pos.length; i += 3) pos[i] -= low; }
  const F = new Float32Array(pos), attr = new Float32Array(pos.length * 2);
  for (let i = 0; i < pos.length / 3; i++) for (let k = 0; k < 3; k++) { attr[i * 6 + k] = nor[i * 3 + k]; attr[i * 6 + 3 + k] = col[i * 3 + k]; }
  let [ix, e] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(idx), F, 3, attr, 6, [0.25, 0.25, 0.25, 0.8, 0.8, 0.8], null, Math.min(want * 3, idx.length), err, []);
  // Plants and small loose bits: allow whole pieces to go when the shape alone cannot get there.
  if (ix.length > want * 3.3) [ix, e] = MeshoptSimplifier.simplifySloppy ? (() => { const r = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(idx), F, 3, attr, 6, [0.1, 0.1, 0.1, 0.4, 0.4, 0.4], null, Math.min(want * 3, idx.length), err * 4, ['Prune']); return r; })() : [ix, e];
  const map = new Map(), P2 = [], N2 = [], C2 = [], I2 = [];
  for (const i of ix) { let k = map.get(i); if (k === undefined) { k = map.size; map.set(i, k); P2.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); N2.push(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]); C2.push(col[i * 3], col[i * 3 + 1], col[i * 3 + 2]); } I2.push(k); }
  const acc = (type, a) => out.createAccessor().setType(type).setArray(a).setBuffer(buf);
  const prim = out.createPrimitive().setMaterial(mat).setAttribute('POSITION', acc('VEC3', new Float32Array(P2))).setAttribute('NORMAL', acc('VEC3', new Float32Array(N2))).setAttribute('COLOR_0', acc('VEC3', new Float32Array(C2))).setIndices(acc('SCALAR', new Uint32Array(I2)));
  scene.addChild(out.createNode(id).setMesh(out.createMesh(id).addPrimitive(prim)));
  total += I2.length / 3; console.log(id, full, '->', I2.length / 3, 'moved', e.toFixed(4));
}
await io.write(OUT, out);
console.log('kit', total, 'triangles', (fs.statSync(OUT).size / 1048576).toFixed(2), 'MB');
