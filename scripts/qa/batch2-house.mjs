// Batch 2 browser QA: the queued Batch 1 items (bench E-to-sit, hedge sway/rustle, W×D chips + ghost anchor)
// and the house interior pack (walls/door/window, lamp seated on a counter, painting, bed E-to-rest, rug).
// Usage: node scripts/qa/batch2-house.mjs <outDir>
// Starts Vite on port 5199 (run one lab QA script at a time), opens /?tile-lab&fresh=1, saves PNGs + readout.json,
// prints PASS/FAIL per check and RESULT PASS|FAIL (exit 1 on fail).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const root = fs.realpathSync.native(fileURLToPath(new URL('../..', import.meta.url))).replace(/\\/g, '/').replace(/\/$/, '');
const require = createRequire(root + '/package.json');
const { chromium } = require('playwright');
const out = process.argv[2];
if (!out) { console.error('usage: node scripts/qa/batch2-house.mjs <outDir>'); process.exit(1); }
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
const L = `(await import('/src/components/canvas/WorldTilesLayer.tsx'))`;
const ev = (body) => page.evaluate(`(async () => { ${body}\n})()`);
let pass = true;
const check = (name, ok, detail = '') => { if (!ok) pass = false; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); };
const frames = (n) => ev(`for (let i = 0; i < ${n}; i++) await new Promise((r) => requestAnimationFrame(r));`);
const settle = () => ev(`const { tilePops, tileDust } = ${L}; const t0 = performance.now();
  while ((tilePops.activeCount > 0 || tileDust.aliveCount > 0) && performance.now() - t0 < 30000) await new Promise((r) => requestAnimationFrame(r));`);
const shot = async (name) => { await frames(4); await page.screenshot({ path: path.join(out, name) }); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const readout = {};
const waitActivity = async (ms) => {
  const t0 = Date.now();
  let a = null;
  while (Date.now() - t0 < ms) { a = await ev(`return window.__tileLab.activity();`); if (a && !a.exiting) return a; await sleep(100); }
  return a;
};
const stand = async () => {
  await ev(`const { useLifeStore } = await import('/src/store/useLifeStore.ts'); const s = useLifeStore.getState();
    s.endActivity(undefined, true);`);
  await sleep(300);
};

async function benchSit() {
  await ev(`window.__tileLab.reset();`);
  await frames(10);
  await ev(`window.__tileLab.setStep(5); window.__tileLab.setView('avatar'); window.__tileLab.setCamera('follow'); window.__tileLab.place(13, 14, 'bench', 0);`);
  await settle();
  await ev(`window.__tileLab.warp(13, 17, 180);`);
  await frames(20);
  await page.keyboard.press('KeyE');
  const a = await waitActivity(4000);
  await sleep(1500);
  readout.bench = a;
  check('bench: E beside it starts a sit', a?.pose === 'sit', JSON.stringify(a));
  await ev(`window.__tileLab.setShot([16.5, 4, 19.5], [13, 1, 14.5]);`);
  await shot('b1-bench-sit.png');
  await stand();
  await ev(`window.__tileLab.setCamera('follow');`);
}

async function hedgeRustle() {
  await ev(`window.__tileLab.reset();`);
  await frames(10);
  await ev(`window.__tileLab.setStep(4); for (let x = 4; x <= 10; x++) window.__tileLab.place(x, 6, 'hedge');`);
  await settle();
  const i0 = await ev(`return window.__tileLab.sfx().next;`);
  await ev(`window.__tileLab.warp(7, 8, 180);`);
  await frames(10);
  // Walk north (-Z) through the hedge row: movement is camera-relative, and S heads -Z in the lab's default view.
  await page.keyboard.down('KeyS');
  let seen = null; let rows = [];
  const t0 = Date.now();
  while (Date.now() - t0 < 2500) {
    const r = await ev(`const { tileRustle, avatarTileBody } = await import('/src/engine/worldTiles/avatarTileBody.ts');
      return { keys: [...tileRustle.keys()], soft: avatarTileBody.softTile, p: window.__tileLab.playerTile(), c: window.__tileLab.collision() };`);
    rows.push({ soft: r.soft, lz: r.p.lz, z: +r.p.z.toFixed(2), tier: r.c.tier });
    if (r.keys.length && !seen) { seen = r; await page.screenshot({ path: path.join(out, 'r1-hedge-rustle.png') }); }
    await sleep(80);
  }
  await page.keyboard.up('KeyS');
  const recs = await ev(`return window.__tileLab.sfx(${i0}).records.filter((r) => r.assetId === 'hedge').map((r) => ({ action: r.action, rate: r.rate }));`);
  readout.hedge = { seen, recs, rows: rows.filter((_, i) => i % 3 === 0) };
  check('hedge: walking through it marks a rustle wobble (tileRustle) and passes (soft_push)', !!seen, seen ? `tiles ${seen.keys.join(' ')} · soft ${seen.soft}` : JSON.stringify(rows.slice(-3)));
  check('hedge: brushing plays the rustle tick', recs.length > 0, JSON.stringify(recs.slice(0, 3)));
  const crossed = rows.some((r) => r.lz < 6);
  check('hedge: the avatar walks out the far side (not ejected)', crossed, `last z ${rows.at(-1)?.z}`);
}

async function chipsAndAnchor() {
  await ev(`window.__tileLab.reset();`);
  await frames(10);
  await ev(`window.__tileLab.setStep(8); window.__tileLab.setView('architect');`);
  await frames(10);
  const chips = await ev(`const o = {}; for (const el of document.querySelectorAll('[data-testid^="chip-size-"]')) o[el.dataset.testid.slice(10)] = el.textContent; return o;`);
  readout.chips = chips;
  const want = { sofa: '3×2', bed: '4×5', dining_table: '4×2', tub: '2×4', fridge: '2×2', rug: '4×3', toilet: '1×2', table_lamp: '1×1' };
  const bad = Object.entries(want).filter(([k, v]) => (chips[k] ?? '').replace(/\s/g, '').replace('x', '×') !== v);
  check('W×D chip labels on the step 8 palette', bad.length === 0, bad.map(([k, v]) => `${k}: '${chips[k]}' ≠ ${v}`).join(' · ') || Object.keys(chips).length + ' chips');
  await ev(`window.__tileLab.selectAsset('sofa'); window.__tileLab.setShot([15.5, 9, 22], [15.5, 0, 15.5]);`);
  await frames(10);
  const s = await ev(`return window.__tileLab.screenOf(15, 15);`);
  await page.mouse.move(s.x, s.y);
  await frames(10);
  const g = await ev(`return window.__tileLab.ghost();`);
  readout.ghostSofa = g;
  check('multi-tile ghost shows the anchor marker on the aimed tile', g.visible && g.anchor && g.anchor.lx === 15 && g.anchor.lz === 15, JSON.stringify(g));
  await shot('c1-sofa-ghost-anchor.png');
  await page.mouse.move(1200, 30);
}

async function housePack() {
  await ev(`window.__tileLab.reset();`);
  await frames(10);
  await ev(`window.__tileLab.setStep(8); window.__tileLab.setView('avatar'); window.__tileLab.warp(16, 18, 180);`);
  await frames(10);
  // Floor, then a wall run on z = 8 from x 4..16 with a door at x 9..11 and a window at 14.
  const placed = JSON.parse(await ev(`const T = window.__tileLab; const r = {};
    T.fill(4, 9, 16, 16, 'concrete');
    let w = 0; for (let x = 4; x <= 16; x++) if (x !== 14) w += T.place(x, 8, 'house_wall') ? 1 : 0; r.walls = w;
    r.window = T.place(14, 8, 'house_window');
    r.door = T.place(10, 8, 'house_door');
    r.painting = T.place(6, 8, 'painting');
    r.counter = T.place(5, 11, 'counter');
    r.lamp = T.place(5, 11, 'table_lamp');
    r.vase = T.place(6, 11, 'vase');
    r.dining = T.place(9, 12, 'dining_table');
    r.bed = T.place(14, 12, 'bed');
    r.rug = T.place(9, 15, 'rug');
    r.sofa = T.place(5, 15, 'sofa');
    return JSON.stringify(r);`));
  await settle();
  readout.housePlaced = placed;
  check('house pack places (12 walls, window, door, painting, counter, lamp, vase, dining table, bed, rug, sofa)',
    placed.walls === 12 && Object.entries(placed).every(([k, v]) => k === 'walls' || v === true), JSON.stringify(placed));
  const t = await ev(`const T = window.__tileLab; return { lamp: T.tileAt(5, 11), vase: T.tileAt(6, 11), painting: T.tileAt(6, 8), door: T.tileAt(10, 8), doorL: T.tileAt(9, 8), win: T.wallInfo(14, 8), wall: T.wallInfo(13, 8) };`);
  readout.houseTiles = t;
  check('table_lamp sits on the counter top at 3.0 ft', t.lamp?.top === 'table_lamp' && Math.abs((t.lamp?.topHeightFt ?? 0) - 3) < 1e-6, JSON.stringify({ top: t.lamp?.top, h: t.lamp?.topHeightFt }));
  check('vase on the counter\'s second tile', t.vase?.top === 'vase', `top ${t.vase?.top}`);
  check('painting hangs on the wall', t.painting?.top === 'painting', `top ${t.painting?.top} h ${t.painting?.topHeightFt}`);
  check('door covers 3 tiles, closed', t.door?.wall === 'house_door' && t.doorL?.wall === 'house_door' && t.door?.doorOpen === false, JSON.stringify({ c: t.door?.wall, l: t.doorL?.wall, open: t.door?.doorOpen }));
  check('window joins the wall run (E/W arms)', (t.win?.mask & 10) === 10, `window mask ${t.win?.mask} · wall ${t.wall?.mask}`);
  await ev(`window.__tileLab.setShot([10, 7, 22], [10, 1.5, 11]);`);
  await shot('p1-house-overview.png');
  await ev(`window.__tileLab.setShot([6.5, 4.5, 14.5], [5.5, 2.5, 10.5]);`);
  await shot('p2-counter-lamp-painting.png');

  // Door: closed blocks, E opens, walk through, E closes.
  const closedTier = await ev(`return window.__tileLab.collision(10, 8).tier;`);
  await ev(`window.__tileLab.warp(10, 9, 180);`);
  await frames(15);
  await page.keyboard.press('KeyE');
  await sleep(400);
  const opened = await ev(`return window.__tileLab.tileAt(10, 8).doorOpen;`);
  const openTier = await ev(`return window.__tileLab.collision(10, 8).tier;`);
  await ev(`window.__tileLab.setShot([10, 6, 15], [10, 2, 8]);`);
  await shot('p3-door-open.png');
  await page.keyboard.down('KeyS');
  await sleep(1400);
  await page.keyboard.up('KeyS');
  const through = await ev(`return window.__tileLab.playerTile();`);
  readout.door = { closedTier, opened, openTier, through };
  check('door: closed is a solid leaf, E opens it, open is passable', closedTier === 'interact_use' || closedTier === 'solid' ? opened === true && openTier === 'none' : false, `closed ${closedTier} · opened ${opened} · open ${openTier}`);
  check('door: the avatar walks through the open doorway', through.lz <= 7, `ended at lab z ${through.z.toFixed(2)}`);
  await ev(`window.__tileLab.warp(10, 9, 180);`);
  await frames(15);
  await page.keyboard.press('KeyE');
  await sleep(400);
  const closedAgain = await ev(`return window.__tileLab.tileAt(10, 8).doorOpen;`);
  check('door: E again closes it', closedAgain === false, `open ${closedAgain}`);
  await ev(`window.__tileLab.setShot([10, 6, 15], [10, 2, 8]);`);
  await shot('p4-door-closed.png');

  // Bed: E beside it → lie.
  await ev(`window.__tileLab.setCamera('follow'); window.__tileLab.warp(17, 12, 270);`);
  await frames(15);
  await page.keyboard.press('KeyE');
  const bed = await waitActivity(5000);
  await sleep(2500);
  const bedNow = await ev(`return window.__tileLab.activity();`);
  readout.bed = { bed, bedNow };
  check('bed: E beside it starts a rest (lie pose)', bedNow?.pose === 'lie' || bed?.pose === 'lie', JSON.stringify(bedNow ?? bed));
  await ev(`window.__tileLab.setShot([18.5, 5, 16.5], [14, 1, 12]);`);
  await shot('p5-bed-rest.png');
  await stand();

  // Sofa: E → sit.
  await ev(`window.__tileLab.setCamera('follow'); window.__tileLab.warp(5, 13, 180);`);
  await frames(15);
  await page.keyboard.press('KeyE');
  const sofa = await waitActivity(4000);
  await sleep(1200);
  readout.sofa = sofa;
  check('sofa: E beside it starts a sit', sofa?.pose === 'sit', JSON.stringify(sofa));
  await ev(`window.__tileLab.setShot([8, 4, 19], [5, 1, 15]);`);
  await shot('p6-sofa-sit.png');
  await stand();

  // Rug: soft footsteps flag + walkable; top-first demolish of the counter stack.
  const rug = await ev(`const { softFootstepsAt } = await import('/src/engine/worldTiles/avatarTileBody.ts'); const { useWorldTileStore } = await import('/src/store/useWorldTileStore.ts');
    return { soft: softFootstepsAt(useWorldTileStore.getState().world, 64 + 9.5, 64 + 15.5), tier: window.__tileLab.collision(9, 15).tier, rugTier: useWorldTileStore.getState().world.registry.get('rug')?.collisionTier };`);
  check('rug: its own tier is none (cell tier = the floor under it) with soft footsteps', rug.soft === true && rug.rugTier === 'none' && rug.tier !== 'solid' && rug.tier !== 'interact_use', JSON.stringify(rug));
  const demo = await ev(`const T = window.__tileLab; return [T.remove(5, 11), T.remove(5, 11), T.remove(6, 11), T.remove(5, 11)];`);
  readout.demolish = demo;
  check('demolish top-first: lamp → vase (other tile via same object) → counter → floor', JSON.stringify(demo) === JSON.stringify(['table_lamp', 'vase', 'counter', 'concrete']) || (demo[0] === 'table_lamp' && demo.includes('counter') && demo.indexOf('counter') > demo.indexOf('vase')), JSON.stringify(demo));
}

try {
  await page.goto(`${base}/?tile-lab&fresh=1`);
  await page.waitForFunction(() => typeof window.__tileLab?.place === 'function', null, { timeout: 180000 });
  await page.waitForFunction(() => { const p = window.__tileLab.playerTile(); return p.lx === 16 && p.lz === 18; }, null, { timeout: 60000 });
  await frames(10);
  for (const [name, fn] of [['bench', benchSit], ['hedge', hedgeRustle], ['chips', chipsAndAnchor], ['house', housePack]]) {
    try { await fn(); } catch (e) { pass = false; console.log(`FAIL ${name} exception — ${e?.stack ?? e}`); }
  }
  fs.writeFileSync(path.join(out, 'readout.json'), JSON.stringify(readout, null, 2));
  const real = errors.filter((e) => !/favicon|DevTools|Download the React/.test(e));
  check('no page errors', real.length === 0, real.slice(0, 3).join(' | '));
} catch (e) {
  pass = false;
  console.log('FAIL exception — ' + (e?.stack ?? e));
} finally {
  console.log(`RESULT ${pass ? 'PASS' : 'FAIL'}`);
  await browser.close();
  srv.kill();
  process.exit(pass ? 0 : 1);
}
