// Browser QA for the Customize Avatar drawer in ?tile-lab: opens the drawer, tests expressions, edits face /
// hair / outfit, drag-orbits, presets, export / import, randomize, close, and reload persistence.
// Usage: node scripts/qa/avatar-creator-qa.mjs <outDir>
// Starts Vite on port 5199 (run one lab QA script at a time), opens /?tile-lab&fresh=1, saves PNGs,
// prints PASS/FAIL per check and RESULT PASS|FAIL (exit 1 on fail).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const root = fs.realpathSync.native(fileURLToPath(new URL('../..', import.meta.url))).replace(/\\/g, '/').replace(/\/$/, '');
const out = process.argv[2];
if (!out) { console.error('usage: node scripts/qa/avatar-creator-qa.mjs <outDir>'); process.exit(1); }
fs.mkdirSync(out, { recursive: true });
const require = createRequire(root + '/package.json');
const { chromium } = require('playwright');
const PORT = 5199;
const srv = spawn(process.execPath, [root + '/node_modules/vite/bin/vite.js', '--port', String(PORT), '--strictPort'], { cwd: root, stdio: 'ignore' });
const base = `http://localhost:${PORT}`;
for (let i = 0; i < 150; i++) { try { if ((await fetch(base)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 400)); }
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1500, height: 880 } });
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
const warnings = [];
page.on('console', (m) => {
  // The deliberately blocked hairstyle GLB (fallback check) logs Chromium's own resource error: expected.
  if (m.type() === 'error' && !(m.location()?.url ?? '').includes('/models/hair/mint_spiky.glb')) errors.push('console: ' + m.text().slice(0, 240));
  if (m.type() === 'warning') warnings.push(m.text().slice(0, 240));
});
const ev = (body) => page.evaluate(`(async () => { ${body}\n})()`);
const frames = (n) => ev(`for (let i = 0; i < ${n}; i++) await new Promise((r) => requestAnimationFrame(r));`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = true;
const check = (name, ok, detail = '') => { if (!ok) pass = false; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); };
const shot = async (name) => { await frames(30); await sleep(400); await page.screenshot({ path: path.join(out, name) }); };
const avatar = () => ev(`const { useGameStore } = await import('/src/store/useGameStore.ts'); return useGameStore.getState().character.avatar;`);

try {
  await page.goto(`${base}/?tile-lab&fresh=1`, { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.__tileLab, null, { timeout: 90000 });
  await frames(30);
  await ev(`window.__tileLab.setView('avatar'); window.__tileLab.setCamera('follow');`);
  await frames(20);
  // Warp → surprised pulse (read right away: the pulse lasts 0.9 s)
  const surprised = await ev(`window.__tileLab.warp(16, 16, 0); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const m = await import('/src/engine/avatarExpression.ts'); return m.avatarExpressionSignals.surprisedUntil > performance.now();`);
  await frames(40);
  await shot('00-lab-before.png');
  check('warp pulses the surprised expression', surprised);

  const a0 = await avatar();
  check('boot: character has an avatar', !!a0 && a0.hairBase === 'parted' && a0.hairBack === 'ponytail', JSON.stringify(a0));

  await page.getByTestId('avatar-creator-toggle').click();
  await page.getByTestId('avatar-creator-drawer').waitFor({ timeout: 5000 });
  await sleep(1200);
  await shot('01-drawer-open-face.png');
  check('drawer opens', await page.getByTestId('avatar-creator-drawer').isVisible());

  for (const e of ['Happy', 'Sleepy', 'Focused', 'Surprised']) {
    await page.getByTestId('avatar-expressions').getByRole('button', { name: e }).click();
    await sleep(300);
    await shot(`02-expr-${e.toLowerCase()}.png`);
  }
  const preview = await ev(`const { useAvatarCreatorStore } = await import('/src/store/useAvatarCreatorStore.ts'); return useAvatarCreatorStore.getState().preview;`);
  check('expression test buttons set the preview', preview === 'surprised', preview);
  await page.getByTestId('avatar-expressions').getByRole('button', { name: 'Surprised' }).click(); // back to live

  // Face edits
  await page.getByTestId('eye-styles').getByRole('button', { name: 'Glasses' }).click();
  await page.getByRole('button', { name: 'Eye colour #3e7b58' }).click();
  await sleep(300);
  await shot('03-face-glasses-green.png');

  // Hair tab
  await page.getByRole('tab', { name: 'Hair' }).click();
  await page.getByTestId('hair-bases').getByRole('button', { name: 'Bob' }).click();
  await page.getByTestId('hair-backs').getByRole('button', { name: 'Twin Tails' }).click();
  await page.getByTestId('accessories').getByRole('button', { name: 'Cap' }).click();
  await sleep(300);
  await shot('04-hair-bob-twintails-cap.png');

  // 3D hairstyles (GLB): pick one, recolour it, fine-tune it; a GLB that fails to load keeps the procedural hair
  await page.getByTestId('accessories').getByRole('button', { name: 'None' }).click();
  const glb = page.waitForResponse((r) => r.url().includes('/models/hair/mint_long_layered.glb'));
  await page.getByTestId('hair-models').getByRole('button', { name: 'Long layers' }).click();
  const glbStatus = (await glb).status();
  await page.waitForFunction(async () => {
    const { hairModelCache } = await import('/src/components/canvas/HairModelMesh.tsx');
    return !!hairModelCache.peek('/models/hair/mint_long_layered.glb');
  }, null, { timeout: 20000 });
  await sleep(600);
  await shot('04b-hair3d-long-layers.png');
  check('3D hairstyle loads and is saved on the avatar', glbStatus === 200 && (await avatar()).hairModel === 'mint_long_layered', String(glbStatus));
  await page.getByRole('button', { name: 'Hair colour #e295a8' }).click();
  await sleep(400);
  await shot('04c-hair3d-pink.png');
  check('hair swatch recolours the 3D hairstyle', (await avatar()).hairColor === '#e295a8');
  await page.getByTestId('hair-fit-tuner').locator('summary').click();
  await page.getByTestId('hair-fit-scale').fill('1.8');
  await page.getByTestId('hair-fit-offsetY').fill('0.9');
  await sleep(400);
  await shot('04d-hair3d-tuned.png');
  const tune = await ev(`const { useHairTuneStore } = await import('/src/store/useHairTuneStore.ts'); return useHairTuneStore.getState().overrides.mint_long_layered;`);
  check('fit sliders tune the live hairstyle', tune && Math.abs(tune.scale - 1.8) < 1e-6 && Math.abs(tune.offsetY - 0.9) < 1e-6, JSON.stringify(tune));
  await page.getByTestId('hair-fit-tuner').getByRole('button', { name: 'Reset' }).click();
  await page.route('**/models/hair/mint_spiky.glb', (r) => r.fulfill({ status: 404, body: 'nope' }));
  await page.getByTestId('hair-models').getByRole('button', { name: 'Spiky' }).click();
  await page.waitForFunction(async () => {
    const { hairModelCache } = await import('/src/components/canvas/HairModelMesh.tsx');
    return hairModelCache.peek('/models/hair/mint_spiky.glb') === null;
  }, null, { timeout: 20000 });
  await sleep(500);
  await shot('04e-hair3d-failed-fallback.png');
  check('a failed GLB falls back to the procedural hair without errors', errors.length === 0 && warnings.some((w) => w.includes('[hair] could not load /models/hair/mint_spiky.glb')), warnings.slice(-3).join(' | '));
  await page.unroute('**/models/hair/mint_spiky.glb');
  await page.getByTestId('hair-models').getByRole('button', { name: 'None' }).click();
  await page.getByTestId('accessories').getByRole('button', { name: 'Cap' }).click();
  await sleep(300);

  // Drag the scene to orbit: to the side, then to the back
  const box = await page.locator('canvas').first().boundingBox();
  const cx = box.x + box.width * 0.62;
  const cy = box.y + box.height * 0.5;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  for (let i = 1; i <= 20; i++) await page.mouse.move(cx - i * 8.7, cy);
  await page.mouse.up();
  await sleep(900);
  await shot('05-orbit-side.png');
  const orbit = await ev(`const { useAvatarCreatorStore } = await import('/src/store/useAvatarCreatorStore.ts'); return useAvatarCreatorStore.getState().orbit;`);
  check('drag orbits the camera', Math.abs(orbit.yaw - 0.35) > 1, JSON.stringify({ orbit }));
  const ghost = await ev(`const { tileGhost } = await import('/src/components/canvas/WorldTilesLayer.tsx'); return tileGhost.visible;`);
  check('no tile ghost while the creator is open', ghost === false, String(ghost));
  const placedWhileDragging = await ev(`const { useWorldTileStore } = await import('/src/store/useWorldTileStore.ts'); let n = 0; useWorldTileStore.getState().world.forEachFilledTile(() => n++); return n;`);
  check('dragging in the creator places no tiles', placedWhileDragging === 0, String(placedWhileDragging));
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await sleep(1200);
  await shot('06-view-back.png');

  // Outfit tab → body framing
  await page.getByRole('tab', { name: 'Outfit' }).click();
  await page.getByRole('button', { name: 'Front', exact: true }).click();
  await page.getByRole('button', { name: 'Top colour #7ba7cc' }).click();
  await page.getByTestId('belt-toggle').click();
  await sleep(1200);
  await shot('07-outfit-body.png');

  const a1 = await avatar();
  check('edits land on the avatar', a1.eyeStyle === 'glasses' && a1.eyeColor === '#3e7b58' && a1.hairBase === 'bob' && a1.hairBack === 'twin_tails' && a1.accessory === 'cap' && a1.topColor === '#7ba7cc', JSON.stringify(a1));
  const saved = await ev(`return localStorage.getItem('hearth_and_beam_avatar_v1');`);
  check('saved under hearth_and_beam_avatar_v1', !!saved && JSON.parse(saved).appearance.hairBack === 'twin_tails');

  // Presets + export/import
  await page.getByRole('tab', { name: 'Presets' }).click();
  await page.getByTestId('avatar-presets').getByRole('button', { name: 'Night Owl' }).click();
  await sleep(400);
  await shot('08-preset-night-owl.png');
  await page.getByTestId('avatar-export').click();
  const exported = await page.getByTestId('avatar-io').inputValue();
  check('export shows the JSON', JSON.parse(exported).appearance.hairBase === 'curly');
  await page.getByTestId('avatar-import-open').click();
  await page.getByTestId('avatar-io').fill(JSON.stringify({ hairBase: 'short', hairBack: 'bun', accessory: 'bow' }));
  // Ctrl+Z while typing must not reach the lab's tile undo
  await page.getByTestId('avatar-io').press('Control+z');
  await page.getByTestId('avatar-io').fill(JSON.stringify({ hairBase: 'short', hairBack: 'bun', accessory: 'bow' }));
  await page.getByTestId('avatar-import-apply').click();
  await sleep(300);
  const a2 = await avatar();
  check('partial import applies and keeps the rest', a2.hairBase === 'short' && a2.hairBack === 'bun' && a2.accessory === 'bow' && a2.eyeStyle === 'glasses', JSON.stringify(a2));
  await page.getByTestId('avatar-randomize').click();
  await sleep(300);
  await shot('09-randomized.png');

  // Close → play camera back, movement works again
  await page.getByTestId('avatar-creator-toggle').click();
  await sleep(1200);
  check('drawer closes', (await page.getByTestId('avatar-creator-drawer').count()) === 0);
  await shot('10-closed.png');

  // Reload: avatar restored from storage
  const before = await avatar();
  await page.goto(`${base}/?tile-lab&fresh=1`, { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.__tileLab, null, { timeout: 90000 });
  await frames(20);
  const after = await avatar();
  check('reload restores the saved avatar', JSON.stringify(before) === JSON.stringify(after), JSON.stringify({ before, after }));
} catch (e) {
  pass = false;
  console.log('FAIL exception — ' + (e && e.stack ? e.stack : e));
} finally {
  check('no page errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  srv.kill();
  console.log('RESULT ' + (pass ? 'PASS' : 'FAIL'));
  process.exit(pass ? 0 : 1);
}
