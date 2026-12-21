// World tiles Step 3 QA: instanced rendering + Rapier colliders (Playwright, headless Chrome with SwiftShader).
// Usage: node scripts/qa/world-tiles-render-qa.mjs <outDir>
// Starts Vite on port 5199, loads ?testSave=builder-mode-furnished and, from a fixed camera over the front-left
// lawn, measures draw calls with an empty tile world, after placing a ~300-tile scene, and after doubling it.
// Then casts real Rapier rays: across a fence and a bench (must hit a tile collider) and across bare paving
// (must not: ground is visual only). Prints PASS/FAIL per check and RESULT PASS|FAIL, exit 1 on fail.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
// realpath gives the true drive-letter casing (see grid-rightclick-qa.mjs for why that matters).
const root = fs.realpathSync.native(fileURLToPath(new URL('../..', import.meta.url))).replace(/\\/g, '/').replace(/\/$/, '');
const require = createRequire(root + '/package.json');
const { chromium } = require('playwright');
const out = process.argv[2];
if (!out) { console.error('usage: node scripts/qa/world-tiles-render-qa.mjs <outDir>'); process.exit(1); }
fs.mkdirSync(out, { recursive: true });
const PORT = 5199;
const srv = spawn(process.execPath, [root + '/node_modules/vite/bin/vite.js', '--port', String(PORT), '--strictPort'], { cwd: root, stdio: 'ignore' });
const base = `http://localhost:${PORT}`;
for (let i = 0; i < 150; i++) { try { if ((await fetch(base)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 400)); }
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 200)); });
const T = `(await import('/src/store/useWorldTileStore.ts')).useWorldTileStore`;
const TER = `(await import('/src/world/terrain.ts'))`;
const ev = (body) => page.evaluate(`(async () => { ${body} })()`);
let pass = true;
const check = (name, ok, detail = '') => { if (!ok) pass = false; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); };

// Fixed camera over the front-left lawn of the Home Lot and the open lawn west of its fence.
const EYE = [-38, 34, 62];
const TARGET = [-38, 0, 18];
// Distinct mesh parts the garden uses (paving 1, fence post+arm 2, hedge post+arm 2, bench 1, table 1,
// lantern 2, planter 2, flowers 3). Each draws once, plus once more in the shadow pass if it casts shadows.
const GARDEN_PARTS = 14;
const measure = async (name) => {
  // Step 4 pops new pieces in over a few frames: measure the settled scene.
  await ev(`const { tilePops } = await import('/src/components/canvas/WorldTilesLayer.tsx'); const t0 = performance.now();
    while (tilePops.activeCount > 0 && performance.now() - t0 < 30000) await new Promise((r) => requestAnimationFrame(r));
    for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r));`);
  const r = JSON.parse(await ev(`const m = window.__hbTest.measureView({ eye: ${JSON.stringify(EYE)}, target: ${JSON.stringify(TARGET)}, capture: true });
    return JSON.stringify({ drawCalls: m.drawCalls, triangles: m.triangles, image: m.image });`));
  fs.writeFileSync(path.join(out, `${name}.png`), Buffer.from(r.image.split(',')[1], 'base64'));
  return r;
};

// A little garden: paving court, fence ring, hedge row, benches, lanterns, tables, planters, flowers.
const SCENE = (dx) => `
  const store = ${T}; const s = store.getState(); const w = s.world; const o = w.worldToTile(-36 + ${dx}, 12);
  const put = (id, ix, iz, r = 0) => { s.selectAsset(id); store.setState({ rotation: r }); return s.place({ ix: o.ix + ix, iz: o.iz + iz }); };
  for (let ix = 1; ix <= 8; ix++) for (let iz = 1; iz <= 6; iz++) put('paving', ix, iz);
  for (let ix = 0; ix <= 9; ix++) { put('fence_wood', ix, 0); put('fence_wood', ix, 7); }
  for (let iz = 1; iz <= 6; iz++) { put('fence_wood', 0, iz); if (iz !== 3 && iz !== 4) put('fence_wood', 9, iz); }
  for (let ix = 0; ix <= 9; ix++) put('hedge', ix, -1);
  put('bench', 2, 2, 0); put('bench', 6, 2, 0); put('bench', 3, 6, 2); put('bench', 7, 6, 2);
  put('picnic_table', 4, 3, 0);
  for (const [ix, iz] of [[1, 1], [8, 1], [1, 6], [8, 6]]) put('lantern', ix, iz);
  for (const [ix, iz] of [[2, 4], [7, 4]]) put('planter', ix, iz);
  for (const [ix, iz] of [[1, 3], [8, 3], [1, 4], [8, 4]]) put('flower_patch', ix, iz);
  let n = 0; w.forEachFilledTile(() => n++); return n;`;

try {
  await page.goto(`${base}/?testSave=builder-mode-furnished`);
  await page.waitForFunction(() => typeof window.__hbTest?.measureView === 'function', null, { timeout: 120000 });
  await page.waitForTimeout(6000);
  await ev(`${T}.getState().loadSave(null);`);
  await page.waitForTimeout(2500);
  const empty = await measure('0-empty');

  const tiles1 = await ev(SCENE(0));
  await page.waitForTimeout(4000);
  const one = await measure('1-garden');
  const tiles2 = await ev(SCENE(-24)); // a second identical garden on the open lawn west of the lot fence
  await page.waitForTimeout(4000);
  const two = await measure('2-two-gardens');
  console.log('tiles', tiles1, '→', tiles2, '| draw calls', empty.drawCalls, '→', one.drawCalls, '→', two.drawCalls, '| triangles', empty.triangles, '→', one.triangles, '→', two.triangles);

  check('the garden added tiles', tiles1 >= 80, `${tiles1} filled tiles (objects sit on paving)`);
  check('second garden doubled the tiles', tiles2 >= tiles1 * 1.9, `${tiles1} → ${tiles2}`);
  const added = one.drawCalls - empty.drawCalls;
  check('the first garden costs about one draw call per mesh part (+ shadow pass), not one per tile', added > 0 && added <= GARDEN_PARTS * 2 + 2, `+${added} calls for ${tiles1} tiles + 17 objects`);
  check('doubling the tiles adds no draw calls (instancing)', two.drawCalls - one.drawCalls <= 2, `+${two.drawCalls - one.drawCalls} calls for +${tiles2 - tiles1} tiles`);
  const tri1 = one.triangles - empty.triangles;
  const tri2 = two.triangles - one.triangles;
  check('…but does draw the second garden’s geometry', tri2 > tri1 * 0.5 && tri2 < tri1 * 2, `+${tri1} then +${tri2} triangles`);

  // Rapier rays at about knee height, crossing the first garden.
  const geo = JSON.parse(await ev(`const w = ${T}.getState().world; const o = w.worldToTile(-36, 12); const c = (ix, iz) => w.tileCenter(o.ix + ix, o.iz + iz);
    return JSON.stringify({ fence: c(4, 0), bench: c(2, 2), pave: c(5, 5), yAt: ${TER}.getGroundHeight(...c(4, 0)) });`));
  const y = geo.yAt + 1.2;
  const fenceRay = await ev(`return window.__hbTest.tileColliderRay([${geo.fence[0]}, ${y}, ${geo.fence[1] - 3}], [${geo.fence[0]}, ${y}, ${geo.fence[1] + 3}]);`);
  check('a ray across the fence hits a tile collider', fenceRay.hit && fenceRay.tileCollider, JSON.stringify(fenceRay));
  check('wall runs are merged into few colliders', fenceRay.tileBoxes > 0 && fenceRay.tileBoxes < 40, `${fenceRay.tileBoxes} boxes for both gardens`);
  const benchRay = await ev(`return window.__hbTest.tileColliderRay([${geo.bench[0] - 0.5}, ${y}, ${geo.bench[1] - 0.9}], [${geo.bench[0] - 0.5}, ${y}, ${geo.bench[1] + 0.9}]);`);
  check('a ray across a bench hits a tile collider', benchRay.hit && benchRay.tileCollider, JSON.stringify(benchRay));
  const paveRay = await ev(`return window.__hbTest.tileColliderRay([${geo.pave[0] - 0.9}, ${y - 1.1}, ${geo.pave[1]}], [${geo.pave[0] + 0.9}, ${y - 1.1}, ${geo.pave[1]}]);`);
  check('a ray just over bare paving hits nothing (ground is visual only)', !paveRay.tileCollider, JSON.stringify(paveRay));
} catch (e) { pass = false; console.log('ERROR', e.message); }
const real = errors.filter((e) => !/favicon|404/.test(e));
check('no page errors', real.length === 0, real.slice(0, 3).join(' | '));
console.log('RESULT', pass ? 'PASS' : 'FAIL');
await browser.close();
srv.kill();
process.exit(pass ? 0 : 1);
