// Generate in-game product checks from built product data (no hand-written scenarios needed).
// For every assets/built/<id>/ with geometry.json (measured Blender bbox, ft, Z-up) and a game GLB:
// load it in the game, check its size matches the Blender bbox (glTF Y-up: three [x,y,z] = blender [x,z,y])
// and that it sits on the ground the way it was modelled (min height = blender bbox_min z).
// Usage: node scripts/bot/gen-product-scenarios.mjs [--out .work/bot/scenarios/products] [--per 30] [--factory id]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../..', import.meta.url));
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : args[i + 1]; };
const OUT = opt('--out', path.join(root, '.work/bot/scenarios/products'));
const PER = Number(opt('--per', '30'));
const ONLY = opt('--factory', null);
const SPOT = { x: 0, z: 38 }; // open front yard of the home square, clear of the cottage and Maple St

const byFactory = {};
for (const id of fs.readdirSync(path.join(root, 'assets/built'))) {
  const dir = path.join(root, 'assets/built', id);
  const geoF = path.join(dir, 'geometry.json'), sheetF = path.join(dir, `${id}.product.json`);
  const glb = path.join(root, 'public/models/phase12_vehicles', `${id}.glb`);
  if (!fs.existsSync(geoF) || !fs.existsSync(glb)) continue;
  const geo = JSON.parse(fs.readFileSync(geoF, 'utf8'));
  if (!geo.bbox_size || !geo.bbox_min) continue;
  const factory = fs.existsSync(sheetF) ? JSON.parse(fs.readFileSync(sheetF, 'utf8')).factory ?? 'unknown' : 'unknown';
  if (ONLY && factory !== ONLY) continue;
  const [bx, by, bz] = geo.bbox_size;
  (byFactory[factory] ??= []).push({ do: 'product', id, x: SPOT.x, z: SPOT.z,
    expect: { size: [bx, bz, by].map((v) => Number(v.toFixed(4))), minY: Number(geo.bbox_min[2].toFixed(4)) } });
}
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
let nS = 0, nP = 0;
for (const [factory, items] of Object.entries(byFactory)) {
  for (let i = 0; i < items.length; i += PER) {
    const chunk = items.slice(i, i + PER), id = `prod_${factory}_${i / PER + 1}`;
    fs.writeFileSync(path.join(OUT, `${id}.json`), JSON.stringify({ id, factory, url: 'square=0,0',
      steps: [{ do: 'teleport', x: 0, z: 30, yaw: 0 }, { do: 'wait', frames: 20 }, ...chunk.map((s) => ({ ...s, critical: false }))] }, null, 1));
    nS++; nP += chunk.length;
  }
}
console.log(`${nP} product checks in ${nS} scenarios (${Object.keys(byFactory).length} factories) -> ${path.relative(root, OUT)}`);
