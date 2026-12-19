// World tiles Step 4 QA: pop-in wave, squash-and-stretch, dust, colliders during animation, placement streak.
// Usage: node scripts/qa/world-tiles-juice-qa.mjs <outDir>
// Starts Vite on port 5199, loads ?testSave=builder-mode-furnished, stands the avatar on the front-left lawn
// in Tile Build, places a fence (click), then a 9-tile fence line (Shift+click) and checks: the line pops in
// nearest-first, pieces stretch before settling, dust puffs, the Rapier colliders are full size while the
// visuals animate, the streak counts 1 → 2 and restarts after a pause, removal puffs dust. Saves 3 frames
// of the wave. Prints PASS/FAIL per check and RESULT PASS|FAIL, exit 1 on fail.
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
if (!out) { console.error('usage: node scripts/qa/world-tiles-juice-qa.mjs <outDir>'); process.exit(1); }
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
const G = `(await import('/src/store/useGameStore.ts')).useGameStore`;
const T = `(await import('/src/store/useWorldTileStore.ts')).useWorldTileStore`;
const H = `(await import('/src/engine/cameraHandoff.ts')).cameraHandoff`;
const A = `(await import('/src/store/worldTileAim.ts')).tileAim`;
const L = `(await import('/src/components/canvas/WorldTilesLayer.tsx'))`;
const EV = `(await import('/src/engine/gameEvents.ts')).gameEvents`;
const ev = (body) => page.evaluate(`(async () => { ${body} })()`);
let pass = true;
const check = (name, ok, detail = '') => { if (!ok) pass = false; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); };
const EYE = [-36, 13, 28];
const TARGET = [-22, 0, 13];
const capture = async (name) => {
  const img = await ev(`return window.__hbTest.measureView({ eye: ${JSON.stringify(EYE)}, target: ${JSON.stringify(TARGET)}, capture: true }).image;`);
  fs.writeFileSync(path.join(out, `${name}.png`), Buffer.from(img.split(',')[1], 'base64'));
};

try {
  await page.goto(`${base}/?testSave=builder-mode-furnished`);
  await page.waitForFunction(() => typeof window.__hbTest?.measureView === 'function', null, { timeout: 120000 });
  await page.waitForTimeout(5000);
  await ev(`const h = ${H}; h.hasPlayer = true; h.playerPos.set(-28, 0, 22); h.avatarYaw = Math.PI / 2; ${T}.getState().loadSave(null); ${G}.getState().setMode('builder');
    window.__tp = []; ${EV}.on('tilePlaced', (e) => window.__tp.push(e)); window.__tr = []; ${EV}.on('tileRemoved', (e) => window.__tr.push(e));`);
  await page.waitForTimeout(3500);
  await page.mouse.move(800, 450);
  await page.keyboard.press('t');
  await page.waitForTimeout(2000);

  // 1) Single fence at the aim, then immediately a 9-tile line running away from the avatar (toward −Z).
  await page.mouse.click(800, 450);
  const aim = JSON.parse(await ev(`const a = ${A}.tile; ${T}.setState({ lastPlaced: { ix: a.ix, iz: a.iz - 8 } }); return JSON.stringify(a);`));
  await page.keyboard.down('Shift');
  await page.mouse.click(800, 450);
  await page.keyboard.up('Shift');
  const lineTiles = Array.from({ length: 9 }, (_, k) => ({ ix: aim.ix, iz: aim.iz - k }));
  const keys = lineTiles.map((t) => `fence_wood#post|${t.ix},${t.iz}|0.000`);

  // Sample the wave: when each post first becomes visible, and the most stretched shape seen.
  const sample = await ev(`const { tilePops, tileDust } = ${L}; const keys = ${JSON.stringify(keys)};
    const firstSeen = keys.map(() => null); let maxStretch = 0; let maxDust = 0; const t0 = performance.now(); let frames = 0;
    const firstScales = keys.map((k) => { const o = [1, 1, 1]; return tilePops.scaleOf(k, o) ? o[1] : 1; });
    while (performance.now() - t0 < 20000 && (tilePops.activeCount > 0 || frames < 3)) {
      await new Promise((r) => requestAnimationFrame(r)); frames++;
      keys.forEach((k, i) => { const o = [1, 1, 1]; const anim = tilePops.scaleOf(k, o);
        if (firstSeen[i] === null && (!anim || o[1] > 0)) firstSeen[i] = frames;
        if (anim && o[0] > 0.3) maxStretch = Math.max(maxStretch, o[1] / o[0]); });
      maxDust = Math.max(maxDust, tileDust.aliveCount);
    }
    return { firstSeen, firstScales, maxStretch, maxDust, settled: tilePops.activeCount === 0, frames };`);
  console.log('wave', JSON.stringify(sample));
  check('the line placed 8 more fence posts', (await ev(`const w = ${T}.getState().world; return ${JSON.stringify(lineTiles)}.filter((t) => w.getTile(t.ix, t.iz).wallId).length;`)) === 9);
  check('far posts start hidden (scale 0) while waiting their turn', sample.firstScales[8] === 0, `far post y-scale ${sample.firstScales[8]}`);
  const order = sample.firstSeen;
  check('the wave runs nearest-first (each post appears no earlier than the one before it)', order.every((f, i) => f !== null && (i === 0 || f >= order[i - 1])), JSON.stringify(order));
  check('the far end appears later than the near end', order[8] > order[1], `${order[1]} → ${order[8]} frames`);
  check('pieces stretch tall while popping (squash-and-stretch)', sample.maxStretch > 1.08, `max y/x ${sample.maxStretch.toFixed(3)}`);
  check('dust puffs at the base', sample.maxDust >= 8, `${sample.maxDust} puffs alive at peak`);
  check('every pop settles', sample.settled);

  // 2) Colliders do not animate: place a long hedge line, wait for the new colliders, then probe its far end
  //    while that piece is still hidden / popping.
  const mid = JSON.parse(await ev(`const s = ${T}.getState(); const w = s.world; const a = ${JSON.stringify(aim)};
    const before = window.__hbTest.tileColliderRay([0, -100, 0], [0, -99, 0]).tileBoxes;
    ${T}.setState({ lastPlaced: { ix: a.ix + 3, iz: a.iz } }); s.selectAsset('hedge'); s.placeLine({ ix: a.ix + 3, iz: a.iz - 19 });
    const far = { ix: a.ix + 3, iz: a.iz - 19 };
    const [cx, cz] = w.tileCenter(far.ix, far.iz); const y = (await import('/src/world/terrain.ts')).getGroundHeight(cx, cz) + 1;
    let ray = null; const t0 = performance.now();
    while (performance.now() - t0 < 8000) {
      ray = window.__hbTest.tileColliderRay([cx - 3, y, cz], [cx + 3, y, cz]);
      if (ray.tileBoxes !== before) break;
      await new Promise((r) => requestAnimationFrame(r));
    }
    // New colliders join Rapier's query pipeline on the next physics step: give it a few frames.
    for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r));
    ray = window.__hbTest.tileColliderRay([cx - 3, y, cz], [cx + 3, y, cz]);
    const { tilePops } = ${L}; const k = 'hedge#post|' + far.ix + ',' + far.iz + '|0.000'; const o = [1, 1, 1]; const anim = tilePops.scaleOf(k, o);
    return JSON.stringify({ before, anim, scaleY: o[1], ray });`));
  console.log('mid-pop', JSON.stringify(mid));
  check('the far hedge is still popping or waiting when probed', mid.anim === true, `scaleY ${mid.scaleY.toFixed(3)}`);
  check('…yet its Rapier collider is already full size', mid.ray.hit && mid.ray.tileCollider, JSON.stringify(mid.ray));

  // 3) Streak, through the real placeAtAim path (placeLineAtAim) without mouse timing in between:
  //    two quick placements → 1, 2; after a 1.6 s pause → 1 again. Then removal (X) → event + dust.
  const streaks = JSON.parse(await ev(`const { placeLineAtAim } = await import('/src/store/worldTileAim.ts'); const st = ${T}; const a = ${JSON.stringify(aim)};
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    await sleep(1700); window.__tp = []; st.getState().selectAsset('dirt_path');
    st.setState({ lastPlaced: { ix: a.ix - 5, iz: a.iz } }); placeLineAtAim();
    st.setState({ lastPlaced: { ix: a.ix, iz: a.iz + 4 } }); placeLineAtAim();
    await sleep(1700);
    st.setState({ lastPlaced: { ix: a.ix + 5, iz: a.iz } }); placeLineAtAim();
    return JSON.stringify(window.__tp.map((e) => ({ streak: e.streak, tiles: e.tiles, layer: e.layer })));`));
  console.log('streak events', JSON.stringify(streaks));
  check('streak counts 1 then 2 for quick placements', streaks[0]?.streak === 1 && streaks[1]?.streak === 2, JSON.stringify(streaks.map((e) => e.streak)));
  check('streak restarts at 1 after a pause', streaks[2]?.streak === 1, JSON.stringify(streaks.map((e) => e.streak)));
  check('a line reports how many tiles it placed', streaks[0]?.tiles >= 5 && streaks[0]?.layer === 'ground', JSON.stringify(streaks[0]));
  await ev(`window.__tr = [];`);
  await page.keyboard.press('x'); // remove the aimed fence
  await page.waitForTimeout(400);
  const dustAfterRemove = await ev(`return ${L}.tileDust.aliveCount;`);
  const removed = await ev(`return window.__tr.length;`);
  check('removal (X) emits tileRemoved and puffs dust', removed === 1 && dustAfterRemove > 0, `events ${removed}, puffs ${dustAfterRemove}`);

  // 4) Frames of a fresh wave for a visual check.
  await ev(`const s = ${T}.getState(); const a = ${JSON.stringify(aim)}; s.selectAsset('paving'); ${T}.setState({ lastPlaced: { ix: a.ix - 1, iz: a.iz - 8 } }); s.placeLine({ ix: a.ix - 1, iz: a.iz });
    s.selectAsset('flower_patch'); for (const dz of [1, 3, 5]) s.place({ ix: a.ix - 2, iz: a.iz - dz });`);
  await capture('wave-1');
  await capture('wave-2');
  await page.waitForTimeout(6000);
  await capture('wave-settled');
} catch (e) { pass = false; console.log('ERROR', e.message); }
const real = errors.filter((e) => !/favicon|404/.test(e));
check('no page errors', real.length === 0, real.slice(0, 3).join(' | '));
console.log('RESULT', pass ? 'PASS' : 'FAIL');
await browser.close();
srv.kill();
process.exit(pass ? 0 : 1);
