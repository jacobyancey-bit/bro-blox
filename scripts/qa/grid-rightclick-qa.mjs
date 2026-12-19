// Grid Squares cancel QA: right-click and Esc (Playwright, headless Chrome with SwiftShader).
// Usage: node scripts/qa/grid-rightclick-qa.mjs <outDir>
// Starts Vite on port 5198, loads ?testSave=builder-mode-furnished, and with the Floor tool checks that a
// click sets the start corner without painting, that a right-click and then Esc each clear it and leave the
// grid unchanged (Esc also keeps Architect mode and the Floor tool), and that the next click starts a fresh
// rectangle. Prints PASS/FAIL per check and RESULT PASS|FAIL, exit 1 on fail. About 1.5 min.
// The mouse seek is occasionally flaky (no square ever hovered): rerun once before debugging.
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
// realpath gives the true casing (C:\ not c:\). A lowercase drive letter makes Vite serve src files via /@fs/,
// so this script's import('/src/store/...') would get a second, disconnected copy of each store.
const root = fs.realpathSync.native(fileURLToPath(new URL('../..', import.meta.url))).replace(/\\/g, '/').replace(/\/$/, '');
const require = createRequire(root + '/package.json');
const { chromium } = require('playwright');
const out = process.argv[2];
if (!out) { console.error('usage: node scripts/qa/grid-rightclick-qa.mjs <outDir>'); process.exit(1); }
fs.mkdirSync(out, { recursive: true });
const PORT = 5198;
const srv = spawn(process.execPath, [root + '/node_modules/vite/bin/vite.js', '--port', String(PORT), '--strictPort'], { cwd: root, stdio: 'ignore' });
const base = `http://localhost:${PORT}`;
for (let i = 0; i < 150; i++) { try { if ((await fetch(base)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 400)); }
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 300)); });
const store = `(await import('/src/store/useGameStore.ts')).useGameStore`;
const gstore = `(await import('/src/store/useGridEditStore.ts')).useGridEditStore`;
const ev = (body) => page.evaluate(`(async () => { ${body} })()`);
const gridJson = () => ev(`return JSON.stringify(${store}.getState().blueprint.grid);`);
const anchor = () => ev(`return ${gstore}.getState().anchor ?? null;`);
let pass = true;
const check = (name, ok, detail = '') => { if (!ok) pass = false; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); };
try {
  await page.goto(`${base}/?testSave=builder-mode-furnished`);
  await page.waitForFunction(() => typeof window.__hbTest?.measureView === 'function', null, { timeout: 120000 });
  await page.waitForTimeout(6000);
  await ev(`const s = ${store}; s.getState().setMode?.('builder'); s.getState().setActiveTool('floor'); s.getState().requestCameraPreset('topdown');`);
  await ev(`${gstore}.getState().setFloorPaint('brick_pavers');`);
  await page.waitForTimeout(2500);
  const box = await page.locator('canvas').first().boundingBox();
  const hoverAt = async (x, y) => { await page.mouse.move(x, y, { steps: 2 }); await page.waitForTimeout(120); return ev(`return ${gstore}.getState().hover ?? null;`); };

  // Feedback seek (from grid-qa2): nudge the pointer until the hovered square is the target.
  // Squares (-1,-1) and (0,0) were reachable in the 2026-12-18 run (not under furniture).
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const seek = async (ix, iz, start = [cx, cy]) => {
    let [px, py] = start;
    for (let i = 0; i < 40; i++) {
      const h = await hoverAt(px, py);
      if (h && h[0] === ix && h[1] === iz) return [px, py];
      if (!h) { px += 7; continue; }
      px += Math.max(-60, Math.min(60, (ix - h[0]) * 14));
      py += Math.max(-60, Math.min(60, (iz - h[1]) * 14));
    }
    throw new Error('seek failed ' + ix + ',' + iz);
  };
  const A = [-1, -1], B = [0, 0];
  const t0 = Date.now();
  const pA = await seek(...A);
  const pB = await seek(...B, pA);
  console.log('start square', JSON.stringify(A), 'end square', JSON.stringify(B), `seek ${((Date.now() - t0) / 1000).toFixed(1)}s`);

  // Re-confirm hover on both before acting.
  const hA = await hoverAt(...pA);
  check('pointer lands on start square', hA && hA[0] === A[0] && hA[1] === A[1], JSON.stringify(hA));
  const grid0 = await gridJson();
  check('no anchor before test', (await anchor()) === null);

  await page.mouse.click(...pA); await page.waitForTimeout(300);
  const a1 = await anchor();
  check('first click sets anchor at start square', a1 && a1[0] === A[0] && a1[1] === A[1], JSON.stringify(a1));
  check('first click does not paint', (await gridJson()) === grid0);

  const hB = await hoverAt(...pB);
  check('pointer lands on end square', hB && hB[0] === B[0] && hB[1] === B[1], JSON.stringify(hB));
  await page.screenshot({ path: path.join(out, 'rightclick-preview.png') });

  await page.mouse.click(...pB, { button: 'right' }); await page.waitForTimeout(400);
  check('right-click clears anchor', (await anchor()) === null, JSON.stringify(await anchor()));
  check('right-click leaves grid unchanged', (await gridJson()) === grid0);
  await page.screenshot({ path: path.join(out, 'rightclick-after.png') });

  // A following plain click should start a fresh rectangle, not complete the old one.
  await page.mouse.click(...pB); await page.waitForTimeout(300);
  const a2 = await anchor();
  check('next click starts a new anchor (old one gone)', a2 && a2[0] === B[0] && a2[1] === B[1], JSON.stringify(a2));
  check('next click does not paint', (await gridJson()) === grid0);
  await page.mouse.click(...pB, { button: 'right' }); await page.waitForTimeout(300);
  check('second cancel clears anchor', (await anchor()) === null);
  check('grid still unchanged after right-click checks', (await gridJson()) === grid0);

  // ---- Esc cancel ----
  const toolMode = () => ev(`const s = ${store}.getState(); return [s.mode, s.activeTool];`);
  await page.mouse.click(...pA); await page.waitForTimeout(300);
  const e1 = await anchor();
  check('Esc: click sets anchor at start square', e1 && e1[0] === A[0] && e1[1] === A[1], JSON.stringify(e1));
  const hB2 = await hoverAt(...pB);
  check('Esc: pointer on end square (preview showing)', hB2 && hB2[0] === B[0] && hB2[1] === B[1], JSON.stringify(hB2));
  await page.screenshot({ path: path.join(out, 'esc-preview.png') });
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  check('Esc clears anchor', (await anchor()) === null, JSON.stringify(await anchor()));
  check('Esc leaves grid unchanged', (await gridJson()) === grid0);
  const tm = await toolMode();
  check('Esc keeps Architect mode and the Floor tool', tm[0] === 'architect' && tm[1] === 'floor', JSON.stringify(tm));
  await page.screenshot({ path: path.join(out, 'esc-after.png') });
  await page.mouse.click(...pB); await page.waitForTimeout(300);
  const e2 = await anchor();
  check('Esc: next click starts a new anchor (old one gone)', e2 && e2[0] === B[0] && e2[1] === B[1], JSON.stringify(e2));
  check('Esc: next click does not paint', (await gridJson()) === grid0);
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  check('Esc: second cancel clears anchor', (await anchor()) === null);
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  check('Esc with no anchor is harmless (no anchor, grid unchanged, Floor tool kept)',
    (await anchor()) === null && (await gridJson()) === grid0 && (await toolMode())[1] === 'floor');
  check('grid still unchanged at end', (await gridJson()) === grid0);
  await page.evaluate('window.__hbTest.restoreRealSave()');
} catch (e) {
  pass = false; console.log('ERROR', e.message);
  try {
    await page.screenshot({ path: path.join(out, 'failure.png') });
    console.log('STATE', JSON.stringify(await ev(`const s = ${store}.getState(); return { mode: s.mode, tool: s.activeTool, hover: ${gstore}.getState().hover ?? null, floorPaint: ${gstore}.getState().floorPaint };`)));
    console.log('STORE URLS', JSON.stringify(await page.evaluate(() => performance.getEntriesByType('resource').map((r) => r.name).filter((n) => /use(Grid|Game)Store/i.test(n)))));
  } catch {}
} finally {
  process.exitCode = pass ? 0 : 1;
  console.log('ERRORS', JSON.stringify(errors.slice(0, 10)));
  console.log(pass ? 'RESULT PASS' : 'RESULT FAIL');
  await browser.close();
  srv.kill();
}
