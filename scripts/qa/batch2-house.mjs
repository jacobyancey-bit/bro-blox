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
    r.bedRug = T.place(14, 12, 'rug');
    r.bed = T.place(14, 12, 'bed');
    r.rug = T.place(9, 15, 'rug');
    r.sofa = T.place(5, 15, 'sofa');
    return JSON.stringify(r);`));
  await settle();
  readout.housePlaced = placed;
  check('house pack places (12 walls, window, door, painting, counter, lamp, vase, dining table, rug + bed on it, rug, sofa)',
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
  await ev(`window.__tileLab.warp(10, 10, 180);`);
  await frames(15);
  await page.keyboard.press('KeyE');
  await sleep(400);
  const opened = await ev(`return window.__tileLab.tileAt(10, 8).doorOpen;`);
  const openTier = await ev(`return window.__tileLab.collision(10, 8).tier;`);
  await ev(`window.__tileLab.setShot([10, 6, 15], [10, 2, 8]);`);
  await shot('p3-door-open.png');
  await page.keyboard.down('KeyS');
  await sleep(1800);
  await page.keyboard.up('KeyS');
  const through = await ev(`return window.__tileLab.playerTile();`);
  readout.door = { closedTier, opened, openTier, through };
  check('door: closed is a solid leaf, E opens it, open is passable', closedTier === 'interact_use' || closedTier === 'solid' ? opened === true && openTier === 'none' : false, `closed ${closedTier} · opened ${opened} · open ${openTier}`);
  check('door: the avatar walks through the open doorway', through.lz <= 7, `ended at lab z ${through.z.toFixed(2)}`);
  await ev(`window.__tileLab.warp(10, 10, 180);`);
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

async function qaFixes() {
  await ev(`window.__tileLab.reset();`);
  await frames(10);
  await ev(`window.__tileLab.setStep(8); window.__tileLab.setView('avatar'); window.__tileLab.setCamera('follow');`);
  await frames(10);

  // 4. Step 8 panel: the footer row stays on screen; the asset list scrolls inside the panel.
  const panel = JSON.parse(await ev(`const f = document.querySelector('[data-testid="lab-panel-footer"]').getBoundingClientRect();
    const reset = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Reset lab').getBoundingClientRect();
    const list = document.querySelector('[data-testid="lab-asset-list"]');
    return JSON.stringify({ footerBottom: f.bottom, resetBottom: reset.bottom, resetTop: reset.top, vh: innerHeight, listScroll: list.scrollHeight > list.clientHeight, listH: list.clientHeight });`));
  readout.panelFooter = panel;
  check('step 8: footer controls (Grid … Reset lab) fully inside the viewport', panel.resetBottom <= panel.vh && panel.footerBottom <= panel.vh && panel.resetTop > 0, JSON.stringify(panel));
  await shot('f1-step8-panel.png');

  // 2. place() refuses player_overlap.
  await ev(`window.__tileLab.warp(16, 17, 0);`);
  await frames(10);
  const win = await ev(`return window.__tileLab.tryPlace(16, 17, 'house_window');`);
  await ev(`window.__tileLab.warp(15, 15, 0);`);
  await frames(10);
  const bench = await ev(`return window.__tileLab.tryPlace(14, 15, 'bench');`);
  const after = await ev(`return { w: window.__tileLab.tileAt(16, 17).wall, b: window.__tileLab.tileAt(14, 15).object };`);
  readout.placeOverlap = { win, bench, after };
  check('place(): house_window on the avatar is refused (player_overlap)', win.ok === false && win.reason === 'player_overlap' && after.w === null, JSON.stringify(win));
  check('place(): bench overlapping the avatar is refused (player_overlap)', bench.ok === false && bench.reason === 'player_overlap' && after.b === null, JSON.stringify(bench));

  // 1. Indoor follow camera: the 8 × 6 house (x 12..19, z 10..15), standing inside.
  await ev(`window.__tileLab.warp(26, 26, 0);`);
  await frames(5);
  const built = await ev(`const T = window.__tileLab; let n = 0;
    T.fill(12, 10, 19, 15, 'concrete');
    for (let x = 12; x <= 19; x++) { n += T.place(x, 10, 'house_wall') ? 1 : 0; n += T.place(x, 15, 'house_wall') ? 1 : 0; }
    for (let z = 11; z <= 14; z++) { n += T.place(12, z, 'house_wall') ? 1 : 0; n += T.place(19, z, 'house_wall') ? 1 : 0; }
    return n;`);
  await settle();
  const cams = [];
  for (const [lx, lz, yaw] of [[15, 13, 0], [17, 12, 90], [14, 12, 180], [16, 13, 270]]) {
    await ev(`window.__tileLab.warp(${lx}, ${lz}, ${yaw});`);
    // Let the warp blend finish: wait until the camera holds still (swiftshader frames are slow).
    let c = await ev(`return window.__tileLab.cameraPos();`);
    let settled = 0;
    for (let k = 0; k < 40 && settled < 3; k++) {
      await sleep(250);
      const n = await ev(`return window.__tileLab.cameraPos();`);
      settled = Math.hypot(n.x - c.x, n.y - c.y, n.z - c.z) < 0.02 ? settled + 1 : 0;
      c = n;
    }
    // Never behind / inside a wall: either inside the shell, or up above the 8 ft wall tops looking in.
    const inShell = c.x > 12.75 && c.x < 19.25 && c.z > 10.75 && c.z < 15.25;
    const overWalls = c.y > 8.05;
    const p = await ev(`return window.__tileLab.playerTile();`);
    const headDist = Math.hypot(c.x - (p.x - 64), c.y - 3.8, c.z - (p.z - 64));
    const inside = (inShell || overWalls) && headDist > 3.3; // she stays visible (controller hides her under 3.3 ft)
    cams.push({ lx, lz, yaw, c: { x: +c.x.toFixed(2), y: +c.y.toFixed(2), z: +c.z.toFixed(2) }, inShell, overWalls, headDist: +headDist.toFixed(2), inside });
    if (cams.length === 1) await shot('f2-indoor-camera.png');
  }
  readout.indoorCamera = { built, cams };
  check('indoor follow camera never sits behind a wall and keeps her in view (4 spots / yaws)', built === 24 && cams.every((c) => c.inside), JSON.stringify(cams));
  await shot('f3-indoor-camera-2.png');

  // 7. Footstep telemetry on a rug, painting facing.
  await ev(`const T = window.__tileLab; T.place(15, 13, 'rug'); T.warp(26, 26, 0);`);
  await frames(5);
  await ev(`window.__tileLab.warp(14, 12, 0);`);
  await frames(5);
  await ev(`window.__tileLab.place(15, 15, 'painting');`); // hung from inside: faces the room
  await sleep(500);
  const tele = await ev(`return { foot: window.__tileLab.collision().footsteps, panel: document.querySelector('[data-testid="lab-footsteps"]')?.textContent, painting: window.__tileLab.tileAt(15, 15) };`);
  readout.telemetry = tele;
  check('footstep tier telemetry: soft on a rug (hook + panel)', tele.foot === 'soft' && /soft/.test(tele.panel ?? ''), JSON.stringify({ foot: tele.foot, panel: tele.panel }));
  check('painting facing telemetry: hung from inside the house it faces N (into the room)', tele.painting.top === 'painting' && tele.painting.topFacing === 'N', `top ${tele.painting.top} facing ${tele.painting.topFacing}`);

  // 6. Furniture on a rug: coffee table + sofa on the rug.
  const onRug = await ev(`const T = window.__tileLab; const a = T.place(16, 14, 'coffee_table'); return { a, t: T.tileAt(16, 14) };`);
  check('coffee_table stands on the rug (both layers on the tile)', onRug.a === true && onRug.t.cover === 'rug' && onRug.t.object === 'coffee_table', JSON.stringify({ ok: onRug.a, cover: onRug.t.cover, obj: onRug.t.object }));
  await ev(`window.__tileLab.setShot([15.5, 6.5, 14.8], [15.5, 0, 12.2]);`);
  await shot('f4-rug-with-table.png');
  await ev(`window.__tileLab.setCamera('follow');`);

  // 5. Sofa approach from behind with a coffee table in front: the walk never cuts through the sofa.
  await ev(`window.__tileLab.reset();`);
  await frames(10);
  await ev(`const T = window.__tileLab; T.setStep(8); T.setView('avatar'); T.setCamera('follow'); T.place(8, 22, 'sofa'); T.place(8, 26, 'coffee_table');`);
  await settle();
  await ev(`window.__tileLab.warp(8, 20, 0);`);
  await frames(20);
  await page.keyboard.press('KeyE');
  const trail = [];
  const t0 = Date.now();
  let sat = null;
  while (Date.now() - t0 < 9000) {
    const r = await ev(`return { p: window.__tileLab.playerTile(), a: window.__tileLab.activity() };`);
    trail.push([+(r.p.x - 64).toFixed(2), +(r.p.z - 64).toFixed(2)]);
    if (r.a?.pose === 'sit' && !sat) sat = r.a;
    await sleep(60);
  }
  // Until she first reaches the front (z > 24.6), she must stay clear of the sofa (lab x 7..10, z 22..24, collider 0.9 scale).
  const frontAt = trail.findIndex(([, z]) => z > 24.6);
  const pre = frontAt < 0 ? trail : trail.slice(0, frontAt);
  const rect = { x0: 7.15, x1: 9.85, z0: 22.1, z1: 23.9 };
  const d = ([x, z]) => Math.hypot(x - Math.min(Math.max(x, rect.x0), rect.x1), z - Math.min(Math.max(z, rect.z0), rect.z1));
  const minD = Math.min(...pre.map(d));
  readout.sofaApproach = { sat, frontAt, minD, trail: trail.filter((_, i) => i % 4 === 0) };
  check('sofa: the walk-up goes around (stays ≥ 0.75 ft off the sofa until at the front) and ends seated', frontAt > 0 && minD >= 0.75 && !!sat, `front at sample ${frontAt} · min clearance ${minD.toFixed(2)} ft · sat ${!!sat}`);
  await ev(`window.__tileLab.setShot([12, 6, 28], [8, 1, 23]);`);
  await shot('f5-sofa-seated.png');
  await stand();
}

try {
  await page.goto(`${base}/?tile-lab&fresh=1`);
  await page.waitForFunction(() => typeof window.__tileLab?.place === 'function', null, { timeout: 180000 });
  await page.waitForFunction(() => { const p = window.__tileLab.playerTile(); return p.lx === 16 && p.lz === 18; }, null, { timeout: 60000 });
  await frames(10);
  for (const [name, fn] of [['bench', benchSit], ['hedge', hedgeRustle], ['chips', chipsAndAnchor], ['house', housePack], ['qa-fixes', qaFixes]]) {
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
