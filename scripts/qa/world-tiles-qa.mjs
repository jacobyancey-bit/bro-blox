// World tiles Step 2 QA (Playwright, headless Chrome with SwiftShader).
// Usage: node scripts/qa/world-tiles-qa.mjs <outDir>
// Starts Vite on port 5199, loads ?testSave=builder-mode-furnished, puts the avatar on the front-left lawn in
// Builder mode and checks: T turns Tile Build on, the ghost aims at the tile 5.5 ft ahead, a click places a
// fence, the same tile then reads as blocked, X removes, Ctrl+Z undoes the tile edit (not the house), walking
// into a hedge row stops exactly one avatar radius short of it, the world is saved, and T turns it off.
// Prints PASS/FAIL per check and RESULT PASS|FAIL, exit 1 on fail. About 2 min.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
// realpath gives the true drive-letter casing; a lowercase c:\ makes Vite serve /@fs/ URLs and the
// script's import('/src/store/...') would get a second, disconnected store (see grid-rightclick-qa.mjs).
const root = fs.realpathSync.native(fileURLToPath(new URL('../..', import.meta.url))).replace(/\\/g, '/').replace(/\/$/, '');
const require = createRequire(root + '/package.json');
const { chromium } = require('playwright');
const out = process.argv[2];
if (!out) { console.error('usage: node scripts/qa/world-tiles-qa.mjs <outDir>'); process.exit(1); }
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
const ev = (body) => page.evaluate(`(async () => { ${body} })()`);
let pass = true;
const check = (name, ok, detail = '') => { if (!ok) pass = false; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); };
try {
  await page.goto(`${base}/?testSave=builder-mode-furnished`);
  await page.waitForFunction(() => typeof window.__hbTest?.measureView === 'function', null, { timeout: 120000 });
  await page.waitForTimeout(5000);
  // Open lawn at the front-left of the lot, facing +X, camera looking +X.
  await ev(`const h = ${H}; h.hasPlayer = true; h.playerPos.set(-28, 0, 22); h.avatarYaw = Math.PI / 2; h.camYaw = -Math.PI / 2; ${T}.getState().loadSave(null); ${G}.getState().setMode('builder');`);
  await page.waitForTimeout(4000);
  const start = JSON.parse(await ev(`const h = ${H}; return JSON.stringify({ x: h.playerPos.x, z: h.playerPos.z, yaw: h.avatarYaw, cam: h.camYaw });`));
  console.log('start', JSON.stringify(start));
  check('avatar starts on the lawn spot', Math.abs(start.x + 28) < 1.5 && Math.abs(start.z - 22) < 1.5, JSON.stringify(start));

  await page.mouse.move(800, 450);
  await page.keyboard.press('t');
  await page.waitForTimeout(2500);
  const st1 = JSON.parse(await ev(`return JSON.stringify({ active: ${T}.getState().active, aim: ${A}.tile, hud: !!document.querySelector('[data-hud] button[title^="Wood Fence"]') });`));
  check('T turns Tile Build on', st1.active === true);
  check('ghost is aiming at a tile', !!st1.aim, JSON.stringify(st1.aim));
  check('Tile Build HUD shows', st1.hud);
  const expect = JSON.parse(await ev(`const h = ${H}; const w = ${T}.getState().world; return JSON.stringify(w.worldToTile(h.playerPos.x + Math.sin(h.avatarYaw) * 5.5, h.playerPos.z + Math.cos(h.avatarYaw) * 5.5));`));
  check('aim is the tile 5.5 ft in front of the avatar', st1.aim && st1.aim.ix === expect.ix && st1.aim.iz === expect.iz, `${JSON.stringify(st1.aim)} vs ${JSON.stringify(expect)}`);
  await page.screenshot({ path: `${out}/1-ghost.png`, timeout: 90000, animations: 'disabled' });

  await page.mouse.click(800, 450);
  await page.waitForTimeout(1500);
  const placed = JSON.parse(await ev(`const s = ${T}.getState(); const a = ${A}.tile; const t = s.world.getTile(a.ix, a.iz); return JSON.stringify({ a, wall: s.world.registry.byNumber(t.wallId)?.id ?? null, hist: s.history.length });`));
  check('click places a wood fence on the aimed tile', placed.wall === 'fence_wood' && placed.hist === 1, JSON.stringify(placed));
  const occ = JSON.parse(await ev(`const s = ${T}.getState(); s.selectAsset('lantern'); const a = ${A}.tile; const h = ${H}; return JSON.stringify(s.canPlace(a, { x: h.playerPos.x, z: h.playerPos.z }));`));
  check('same tile now reads as blocked (red ghost)', occ.ok === false && occ.reason === 'occupied', JSON.stringify(occ));
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/2-red.png`, timeout: 90000, animations: 'disabled' });

  await page.keyboard.press('x');
  await page.waitForTimeout(800);
  const afterX = JSON.parse(await ev(`const s = ${T}.getState(); const a = ${A}.tile; return JSON.stringify({ wall: s.world.getTile(a.ix, a.iz).wallId });`));
  check('X removes it', afterX.wall === 0);
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(800);
  const afterZ = JSON.parse(await ev(`const s = ${T}.getState(); const a = ${A}.tile; return JSON.stringify({ wall: s.world.registry.byNumber(s.world.getTile(a.ix, a.iz).wallId)?.id ?? null, houseWalls: ${G}.getState().blueprint.walls.length });`));
  check('Ctrl+Z in Tile Build undoes the tile removal (not the house)', afterZ.wall === 'fence_wood' && afterZ.houseWalls > 0, JSON.stringify(afterZ));

  // Collision: a hedge row across the camera's walking direction (W walks camera-forward), 7 ft ahead.
  const row = JSON.parse(await ev(`const s = ${T}.getState(); const w = s.world; const h = ${H}; s.remove(${A}.tile); s.selectAsset('hedge');
    const fx = -Math.sin(h.camYaw), fz = -Math.cos(h.camYaw); const alongX = Math.abs(fx) >= Math.abs(fz); const sign = alongX ? Math.sign(fx) : Math.sign(fz);
    const px = h.playerPos.x, pz = h.playerPos.z;
    const t = alongX ? w.worldToTile(px + sign * 7, pz) : w.worldToTile(px, pz + sign * 7);
    for (let k = -5; k <= 5; k++) s.place(alongX ? { ix: t.ix, iz: t.iz + k } : { ix: t.ix + k, iz: t.iz });
    const near = alongX ? w.origin[0] + (sign > 0 ? t.ix : t.ix + 1) * 1 : w.origin[1] + (sign > 0 ? t.iz : t.iz + 1) * 1; // 1 ft tiles
    return JSON.stringify({ alongX, sign, near, p0: alongX ? px : pz, cam: h.camYaw });`));
  await page.waitForTimeout(1500);
  await page.keyboard.down('w');
  // Hold W until the avatar stops moving (slow SwiftShader frames), at most 60 s.
  const posNow = async () => JSON.parse(await ev(`const h = ${H}; return JSON.stringify([h.playerPos.x, h.playerPos.z]);`));
  let prev = await posNow();
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(3000);
    const cur = await posNow();
    if (Math.hypot(cur[0] - prev[0], cur[1] - prev[1]) < 0.02) break;
    prev = cur;
  }
  await page.keyboard.up('w');
  await page.waitForTimeout(800);
  const end = JSON.parse(await ev(`const h = ${H}; return JSON.stringify({ x: h.playerPos.x, z: h.playerPos.z });`));
  const p1 = row.alongX ? end.x : end.z;
  const stopAt = row.near - row.sign * 0.85; // center stops one radius short of the near face
  console.log('walk', JSON.stringify({ ...row, end, stopAt }));
  check('avatar walked toward the hedge row', (p1 - row.p0) * row.sign > 2, `moved ${((p1 - row.p0) * row.sign).toFixed(2)} ft`);
  check('avatar stops at the hedge face (not inside)', (stopAt - p1) * row.sign >= -0.02, `pos ${p1.toFixed(3)} vs stop ${stopAt.toFixed(3)}`);
  check('avatar ends right at the hedge (tile collision did it)', Math.abs(stopAt - p1) <= 0.3, `gap ${Math.abs(stopAt - p1).toFixed(3)}`);
  await page.screenshot({ path: `${out}/3-hedge.png`, timeout: 90000, animations: 'disabled' });

  const saved = await ev(`await new Promise((r) => setTimeout(r, 400)); const raw = localStorage.getItem('hearth_and_beam_world_tiles_v2'); return raw ? JSON.parse(raw).walls.length : -1;`);
  check('tile world saved to localStorage', saved === 11, `walls in save: ${saved}`);
  await page.keyboard.press('t');
  await page.waitForTimeout(600);
  check('T turns Tile Build off', (await ev(`return ${T}.getState().active;`)) === false);
} catch (e) { pass = false; console.log('ERROR', e.message); }
const real = errors.filter((e) => !/favicon|404/.test(e));
check('no page errors', real.length === 0, real.slice(0, 3).join(' | '));
console.log('RESULT', pass ? 'PASS' : 'FAIL');
await browser.close();
srv.kill();
process.exit(pass ? 0 : 1);
