// Grid Squares real-UI QA (Playwright, headless Chrome with SwiftShader).
// Usage: node scripts/qa/grid-snap-mouse-qa.mjs <outDir>
// Starts Vite on port 5198, loads ?testSave=builder-mode-furnished, clicks "Snap everything" and reads the
// Audit label, checks every item is still valid where it stands, captures views, then runs mouse tests:
// click-click rectangle, Shift+click single square, right-click cancel, Inspect hover card.
// The pointer is steered by reading the hovered square; it cannot reach squares under furniture.
// Takes a few minutes. Ends with window.__hbTest.restoreRealSave().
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
if (!out) { console.error('usage: node scripts/qa/grid-snap-mouse-qa.mjs <outDir>'); process.exit(1); }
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
const snapImg = async (name, eye, target) => {
  const url = await page.evaluate(`window.__hbTest.measureView({ eye: ${JSON.stringify(eye)}, target: ${JSON.stringify(target)}, capture: true }).image`);
  fs.writeFileSync(path.join(out, name), Buffer.from(url.split(',')[1], 'base64'));
};
const auditLabel = () => page.locator('button', { hasText: /^Audit/ }).first().innerText();
try {
  await page.goto(`${base}/?testSave=builder-mode-furnished`);
  await page.waitForFunction(() => typeof window.__hbTest?.measureView === 'function', null, { timeout: 120000 });
  await page.waitForTimeout(6000);
  await ev(`const s = ${store}; s.getState().setMode?.('builder'); s.getState().setActiveTool('floor');`);
  await page.waitForTimeout(1200);
  console.log('AUDIT before', await auditLabel());
  const before = await ev(`const s = ${store}; return s.getState().blueprint.furniture.map(f => [f.id, f.position[0], f.position[2], f.rotationY]);`);
  await page.locator('button', { hasText: 'Snap everything' }).click();
  await page.waitForTimeout(1200);
  console.log('AUDIT after', await auditLabel());
  const res = await ev(`
    const s = ${store}; const fp = await import('/src/engine/furniturePlacement.ts');
    const bp = s.getState().blueprint; const out = [];
    for (const f of bp.furniture) {
      const r = fp.evaluateFurniturePlacement({ type: f.type, rawX: f.position[0], rawZ: f.position[2], rotationY: f.rotationY, blueprint: bp, ignoreId: f.id, fineSnap: true, exactSpot: true });
      if (!r.valid) out.push([f.id, f.type, r.reason ?? r.invalidReason ?? JSON.stringify(Object.keys(r))]);
    }
    return { n: bp.furniture.length, invalid: out };`);
  const after = await ev(`const s = ${store}; return s.getState().blueprint.furniture.map(f => [f.id, f.position[0], f.position[2], f.rotationY]);`);
  const moved = after.filter((a, i) => Math.hypot(a[1] - before[i][1], a[2] - before[i][2]) > 1e-6).map((a, i) => a[0]);
  console.log('SNAP items', res.n, 'moved', moved.length, 'invalid-at-spot', JSON.stringify(res.invalid));
  await page.screenshot({ path: path.join(out, 'snap-panel.png') });
  await ev(`const s = ${store}; s.getState().setActiveTool('inspect'); const st = s.getState(); if (st.showRoof) st.toggleRoof();`);
  await page.waitForTimeout(1200);
  await snapImg('snap-topdown.png', [0, 30, 0.01], [0, 0, 0]);
  await snapImg('snap-kitchen.png', [-4, 9, 6], [-4, 0, -4]);
  await snapImg('snap-back.png', [4, 9, 6], [4, 0, -4]);

  // ---- Mouse tests ----
  await ev(`const s = ${store}; s.getState().setActiveTool('floor'); s.getState().requestCameraPreset('topdown');`);
  await page.waitForTimeout(2500);
  const canvas = page.locator('canvas').first();
  const box = await canvas.boundingBox();
  const hoverAt = async (x, y) => { await page.mouse.move(x, y, { steps: 3 }); await page.waitForTimeout(250); return ev(`return ${gstore}.getState().hover;`); };
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const samples = [];
  for (const dx of [-300, 0, 300]) for (const dy of [-200, 0, 200]) { const h = await hoverAt(cx + dx, cy + dy); if (h) samples.push([cx + dx, cy + dy, h[0], h[1]]); }
  console.log('HOVER samples', JSON.stringify(samples));
  // least-squares fit: cell = a*px + b (independently per axis)
  const fit = (pi, ci) => { const n = samples.length; let sx = 0, sy = 0, sxx = 0, sxy = 0; for (const s of samples) { sx += s[pi]; sy += s[ci]; sxx += s[pi] * s[pi]; sxy += s[pi] * s[ci]; } const a = (n * sxy - sx * sy) / (n * sxx - sx * sx); return [a, (sy - a * sx) / n]; };
  const [ax, bx] = fit(0, 2), [ay, by] = fit(1, 3);
  const toScreen = (ix, iz) => [(ix + 0.5 - bx) / ax, (iz + 0.5 - by) / ay];
  // feedback seek: nudge the pointer until the hovered square is the target
  const seek = async (ix, iz) => {
    let px = cx, py = cy;
    for (let i = 0; i < 40; i++) {
      const h = await hoverAt(px, py);
      if (h && h[0] === ix && h[1] === iz) return [px, py];
      if (!h) { px += 7; continue; }
      px += Math.max(-60, Math.min(60, (ix - h[0]) * 14));
      py += Math.max(-60, Math.min(60, (iz - h[1]) * 14));
    }
    throw new Error('seek failed ' + ix + ',' + iz);
  };
  const toScreenSeek = seek;
  const floorAt = (ix, iz) => ev(`const s = ${store}; const g = s.getState().blueprint.grid; return g ? (g.floor[${ix} + ',' + ${iz}] ?? null) : 'nogrid';`);
  await ev(`${gstore}.getState().setFloorPaint('brick_pavers');`);
  // 1. click-click rectangle (-2,-1) .. (0,0)
  let [x, y] = await toScreenSeek(-2, -1); await page.mouse.move(x, y, { steps: 3 }); await page.mouse.click(x, y);
  await page.waitForTimeout(300);
  const anchor1 = await ev(`return ${gstore}.getState().anchor;`);
  [x, y] = await toScreenSeek(0, 0); await page.mouse.move(x, y, { steps: 5 }); await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(out, 'mouse-rect-preview.png') });
  await page.mouse.click(x, y); await page.waitForTimeout(500);
  console.log('RECT anchor after 1st click', JSON.stringify(anchor1), 'anchor after 2nd', JSON.stringify(await ev(`return ${gstore}.getState().anchor;`)),
    'cells', JSON.stringify([await floorAt(-2, -1), await floorAt(-1, 0), await floorAt(0, 0), 'outside:', await floorAt(1, 0), await floorAt(-3, -1)]));
  // 2. shift+click single square (3,2)
  [x, y] = await toScreenSeek(3, 2); await page.mouse.move(x, y, { steps: 3 });
  await page.keyboard.down('Shift'); await page.mouse.click(x, y); await page.keyboard.up('Shift'); await page.waitForTimeout(500);
  console.log('SHIFT cell', JSON.stringify(await floorAt(3, 2)), 'neighbor', JSON.stringify(await floorAt(4, 2)), 'anchor', JSON.stringify(await ev(`return ${gstore}.getState().anchor;`)));
  // 3. click then right-click cancel (open-floor squares; furniture takes the right-click otherwise)
  const hist0 = await ev(`const s = ${store}; return JSON.stringify(s.getState().blueprint.grid.floor).length;`);
  [x, y] = await toScreenSeek(-1, -1); await page.mouse.move(x, y, { steps: 3 }); await page.mouse.click(x, y); await page.waitForTimeout(300);
  const a3 = await ev(`return ${gstore}.getState().anchor;`);
  [x, y] = await toScreenSeek(0, 0); await page.mouse.move(x, y, { steps: 3 }); await page.mouse.click(x, y, { button: 'right' }); await page.waitForTimeout(400);
  const hist1 = await ev(`const s = ${store}; return JSON.stringify(s.getState().blueprint.grid.floor).length;`);
  console.log('CANCEL anchor set', JSON.stringify(a3), 'after right-click', JSON.stringify(await ev(`return ${gstore}.getState().anchor;`)), 'grid unchanged', hist0 === hist1);
  await snapImg('mouse-after-edits.png', [0, 30, 0.01], [0, 0, 0]);
  // 4. inspect hover
  [x, y] = await toScreenSeek(-1, -1);
  await ev(`const s = ${store}; s.getState().setActiveTool('inspect');`);
  await page.waitForTimeout(600); await page.mouse.move(x - 30, y - 30, { steps: 3 }); await page.mouse.move(x, y, { steps: 5 }); await page.mouse.move(x + 1, y, { steps: 1 }); await page.waitForTimeout(800);
  console.log('INSPECT', JSON.stringify(await ev(`return ${store}.getState().hoveredPart;`)));
  await page.screenshot({ path: path.join(out, 'mouse-inspect.png') });
  await page.evaluate('window.__hbTest.restoreRealSave()');
} finally {
  console.log('ERRORS', JSON.stringify(errors.slice(0, 10)));
  await browser.close();
  srv.kill();
}
