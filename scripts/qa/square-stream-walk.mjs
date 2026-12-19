// Phase 7 walk-through QA for ?square=stream (dynamic 3×3 streaming, radius 1).
// Usage: node scripts/qa/square-stream-walk.mjs <outDir>
// Starts Vite on port 5199 (run one QA script at a time), opens /?square=stream&fresh=1, skips the starter
// demo, then for each border on the route (-1,0) → (0,0) → (1,0) → (2,0) warps the avatar 24 ft short of it
// on Maple St and RUNS east (Shift+W) across it (the crossings are walked; square middles are skipped,
// because SwiftShader renders the full town at a few frames per second).
// At each square: the window, the HUD badge, what is mounted, feet vs ground, draw calls; a screenshot.
// Prints PASS/FAIL per check and RESULT PASS|FAIL (exit 1 on fail); writes readout.json.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
// realpath gives the true drive-letter casing, so Vite serves each store module only once.
const root = fs.realpathSync.native(fileURLToPath(new URL('../..', import.meta.url))).replace(/\\/g, '/').replace(/\/$/, '');
const require = createRequire(root + '/package.json');
const { chromium } = require('playwright');
const out = process.argv[2];
if (!out) { console.error('usage: node scripts/qa/square-stream-walk.mjs <outDir>'); process.exit(1); }
fs.mkdirSync(out, { recursive: true });
const PORT = 5199;
const srv = spawn(process.execPath, [root + '/node_modules/vite/bin/vite.js', '--port', String(PORT), '--strictPort'], { cwd: root, stdio: 'ignore' });
const base = `http://localhost:${PORT}`;
for (let i = 0; i < 150; i++) { try { if ((await fetch(base)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 400)); }
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 200)); });
const ev = (body) => page.evaluate(`(async () => { ${body}\n})()`);
const G = `(await import('/src/store/useGameStore.ts')).useGameStore`;
let pass = true;
const check = (name, ok, detail = '') => { if (!ok) pass = false; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); };
const frames = (n) => ev(`for (let i = 0; i < ${n}; i++) await new Promise((r) => requestAnimationFrame(r));`);
const state = () => ev(`return window.__squareStream.state();`);
const sceneInfo = () => ev(`return window.__squareStream.scene();`);
const badge = () => ev(`const b = document.querySelector('[data-square-badge]'); return b ? { text: b.textContent, authored: b.getAttribute('data-authored') } : null;`);

const LANE_Z = 46; // Maple St centre line
const START_X = -150; // (-1,0) spans x -192..-64
const END_X = 230; // 38 ft into unauthored (2,0) (x 192..320)
const ROUTE = ['-1,0', '0,0', '1,0', '2,0'];
const NAMES = {
  '-1,0': 'Square (-1,0) · Maple St Bakery Cafe & West Cross',
  '0,0': 'Square (0,0) · Maple Creek Home Square',
  '1,0': 'Square (1,0) · Maple St Lumberyard & East Cross',
  '2,0': 'Square (2,0) · Unauthored',
};
const windowKeys = (k) => { const [sx, sz] = k.split(',').map(Number); const o = []; for (let z = sz - 1; z <= sz + 1; z++) for (let x = sx - 1; x <= sx + 1; x++) o.push(`${x},${z}`); return o; };
const readout = { stops: {}, transitions: [], samples: [] };

async function warp(x, yaw) {
  await ev(`${G}.getState().requestBuilderWarp([${x}, 0, ${LANE_Z}], ${yaw}, 'QA'); ${G}.getState().clearToast?.();`);
  await frames(20);
}

/** Which warp yaw makes W run toward +X (camera conventions vary): try both, keep the one that moves east. */
async function findEastYaw() {
  for (const yaw of [-Math.PI / 2, Math.PI / 2]) {
    await warp(START_X, yaw);
    const a = (await state()).player.x;
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(1200);
    await page.keyboard.up('KeyW');
    await frames(10);
    const b = (await state()).player.x;
    if (b - a > 0.5) return yaw;
  }
  throw new Error('W never moved the avatar east');
}

async function captureStop(key) {
  const s = await state();
  const sc = await sceneInfo();
  const bd = await badge();
  const ground = await ev(`return window.__squareStream.ground(${s.player.x}, ${s.player.z});`);
  await page.screenshot({ path: path.join(out, `walk-${key.replace(',', '_')}.png`) });
  readout.stops[key] = { state: s, scene: sc, badge: bd, ground };
  const want = windowKeys(key);
  check(`${key}: window is the 3×3 around it`, JSON.stringify(s.loaded) === JSON.stringify(want), s.loaded.join(' '));
  check(`${key}: a terrain patch for every loaded square, nothing else`, JSON.stringify(Object.keys(sc.patches).sort()) === JSON.stringify([...want].sort()), Object.keys(sc.patches).join(' '));
  const authored = Object.entries(sc.patches).filter(([, v]) => v === 'authored').map(([k]) => k).sort();
  const wantAuthored = want.filter((k) => ['-1,0', '0,0', '1,0'].includes(k)).sort();
  check(`${key}: authored vs unauthored patches`, JSON.stringify(authored) === JSON.stringify(wantAuthored), `authored ${authored.join(' ') || 'none'}`);
  check(`${key}: HUD badge reads "${NAMES[key]}"`, bd?.text === NAMES[key] && bd.authored === String(key !== '2,0'), JSON.stringify(bd));
  const homeIn = want.includes('0,0');
  check(`${key}: house ${homeIn ? 'mounted' : 'unmounted'} with (0,0) ${homeIn ? 'in' : 'out of'} the window`, sc.house === homeIn, `house=${sc.house}`);
  check(`${key}: props only for loaded authored squares`, sc.propSquares.every((k) => want.includes(k)) && wantAuthored.every((k) => sc.propSquares.includes(k)), sc.propSquares.join(' '));
  check(`${key}: Maple St runs through every square along the route`, ['-1,0', '0,0', '1,0', '2,0'].filter((k) => want.includes(k)).every((k) => (sc.roads[k] ?? 0) >= 2), JSON.stringify(sc.roads));
  check(`${key}: feet on the ground`, Math.abs(s.player.y - ground.walk) < 0.15, `feet y ${s.player.y.toFixed(3)} · walk ${ground.walk.toFixed(3)}`);
  console.log(`  ${key}: draw calls ${sc.drawCalls}, triangles ${sc.triangles}`);
}

try {
  await page.goto(`${base}/?square=stream&fresh=1`);
  await page.waitForFunction(() => typeof window.__squareStream?.state === 'function', null, { timeout: 240000 });
  await frames(30);
  // The starter-cottage demo modal blurs the whole screen (very slow under SwiftShader): skip it.
  const skip = page.getByText('Skip Demo', { exact: false });
  if (await skip.count()) { await skip.first().click(); await frames(20); }
  const yaw = await findEastYaw();
  await warp(START_X, yaw);
  await frames(30);
  let s0 = await state();
  check('start: avatar in (-1,0) on Maple St', s0.player.square.sx === -1 && s0.player.square.sz === 0, `x ${s0.player.x.toFixed(1)} z ${s0.player.z.toFixed(1)}`);
  await captureStop('-1,0');

  // Walk across each border: warp 24 ft short of it, run east until 30 ft past it, snapshot the new square.
  const t0 = Date.now();
  let lastCenter = '-1,0';
  let maxBack = 0;
  for (const [i, border] of [-64, 64, 192].entries()) {
    const target = ROUTE[i + 1];
    await warp(border - 24, yaw);
    await frames(15);
    let lastX = (await state()).player.x;
    let lastProgressAt = Date.now();
    await page.keyboard.down('ShiftLeft');
    await page.keyboard.down('KeyW');
    while (true) {
      await page.waitForTimeout(250);
      const s = await state();
      const key = `${s.center.sx},${s.center.sz}`;
      readout.samples.push({ t: Date.now() - t0, x: +s.player.x.toFixed(2), z: +s.player.z.toFixed(2), center: key });
      if (key !== lastCenter) { readout.transitions.push({ from: lastCenter, to: key, x: s.player.x }); lastCenter = key; }
      maxBack = Math.max(maxBack, lastX - s.player.x);
      if (s.player.x > lastX + 0.3) lastProgressAt = Date.now();
      lastX = Math.max(lastX, s.player.x);
      if (s.player.x > border + 30) break;
      if (Date.now() - lastProgressAt > 20000) { check(`walk across x=${border} keeps moving east`, false, `stuck at x ${s.player.x.toFixed(1)} z ${s.player.z.toFixed(1)}`); break; }
      if (Date.now() - t0 > 480000) { check('walk finishes within 8 min', false, `x ${s.player.x.toFixed(1)}`); break; }
    }
    await page.keyboard.up('KeyW');
    await page.keyboard.up('ShiftLeft');
    await frames(12);
    await captureStop(target);
  }
  readout.walkSeconds = (Date.now() - t0) / 1000;
  const seq = readout.transitions.map((t) => t.to);
  check('window recentred (-1,0) → (0,0) → (1,0) → (2,0), once per border', JSON.stringify(seq) === JSON.stringify(ROUTE.slice(1)), readout.transitions.map((t) => `${t.from}→${t.to} @x ${t.x.toFixed(1)}`).join(', '));
  const borders = [-64, 64, 192];
  check('each recentre happened just past its border (2 ft hysteresis)', readout.transitions.every((t, i) => t.x > borders[i] + 2 - 0.01 && t.x < borders[i] + 12), readout.transitions.map((t) => t.x.toFixed(1)).join(' '));
  check('never pushed back while crossing a square border (no clamp)', maxBack < 0.5, `max backward step ${maxBack.toFixed(2)} ft`);
  check('stayed on the Maple St lane', readout.samples.every((p) => Math.abs(p.z - LANE_Z) < 3), `z ${Math.min(...readout.samples.map((p) => p.z)).toFixed(1)}…${Math.max(...readout.samples.map((p) => p.z)).toFixed(1)}`);
  // Unauthored ground: flat pad height away from authored land, flush with (1,0) at the seam.
  const g = await ev(`const f = window.__squareStream.ground; return { deep: f(280, 0).walk, seamIn: f(192.5, 10).y, seamOut: f(191.5, 10).y };`);
  readout.unauthoredGround = g;
  check('unauthored ground is flat pad height (walk 0) away from authored land', Math.abs(g.deep) < 1e-6, `walk ${g.deep}`);
  check('no step at the (1,0) | (2,0) seam', Math.abs(g.seamIn - g.seamOut) < 0.1, `${g.seamOut.toFixed(3)} → ${g.seamIn.toFixed(3)}`);
  // A look back west across the seam from (2,0): authored splat ground vs unauthored meadow, Maple St continuing.
  await ev(`${G}.getState().requestBuilderWarp([206, 0, ${LANE_Z}], ${yaw + Math.PI}, 'QA');`);
  await frames(40);
  await page.screenshot({ path: path.join(out, 'walk-seam-1_0-2_0-looking-west.png') });
  fs.writeFileSync(path.join(out, 'readout.json'), JSON.stringify(readout, null, 2));
  const real = errors.filter((e) => !/favicon|DevTools|Download the React/.test(e));
  check('no page errors', real.length === 0, real.slice(0, 3).join(' | '));
  console.log(`  walk took ${readout.walkSeconds.toFixed(0)} s`);
} catch (e) {
  pass = false;
  console.log('FAIL exception — ' + (e?.stack ?? e));
  try { fs.writeFileSync(path.join(out, 'readout.json'), JSON.stringify(readout, null, 2)); } catch {}
} finally {
  console.log(`RESULT ${pass ? 'PASS' : 'FAIL'}`);
  await browser.close();
  srv.kill();
  process.exit(pass ? 0 : 1);
}
