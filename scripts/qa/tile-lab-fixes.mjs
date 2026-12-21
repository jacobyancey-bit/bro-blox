// Tile Lab fix-pass QA (Phase 7 audit follow-up): collision push-out, ground joins, dirt_path footprint,
// fence L-corner posts, Targeted-tile panel height, filled-tile ghost, hedge remove pitch, outfit hook.
// Usage: node scripts/qa/tile-lab-fixes.mjs <outDir>
// Starts Vite on port 5199 (run one lab QA script at a time), opens /?tile-lab, saves PNGs + readout.json,
// prints PASS/FAIL per check and RESULT PASS|FAIL (exit 1 on fail).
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
if (!out) { console.error('usage: node scripts/qa/tile-lab-fixes.mjs <outDir>'); process.exit(1); }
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
const L = `(await import('/src/components/canvas/WorldTilesLayer.tsx'))`;
const ev = (body) => page.evaluate(`(async () => { ${body}\n})()`); // newline: a trailing // comment must not swallow the close
let pass = true;
const check = (name, ok, detail = '') => { if (!ok) pass = false; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); };
const frames = (n) => ev(`for (let i = 0; i < ${n}; i++) await new Promise((r) => requestAnimationFrame(r));`);
const settle = () => ev(`const { tilePops, tileDust } = ${L}; const t0 = performance.now();
  while ((tilePops.activeCount > 0 || tileDust.aliveCount > 0) && performance.now() - t0 < 30000) await new Promise((r) => requestAnimationFrame(r));`);
const shot = async (name) => { await frames(4); await page.screenshot({ path: path.join(out, name) }); };
const readout = {};

async function collision() {
  // Bench 4×2 anchored at (13, 14) covers lab x 12..15, z 14..15.
  await ev(`window.__tileLab.reset();`);
  await frames(10);
  await ev(`window.__tileLab.setStep(5); window.__tileLab.place(13, 14, 'bench', 0);`);
  await settle();
  const res = [];
  for (const [lx, lz] of [[15, 14], [11, 14], [13, 14], [14, 15], [16, 14], [12, 16]]) {
    // Track the avatar for ~1 s after the warp: the worst distance from the warp point and from the lab.
    const r = JSON.parse(await ev(`window.__tileLab.warp(${lx}, ${lz}, 0);
      await new Promise((r) => requestAnimationFrame(r)); await new Promise((r) => requestAnimationFrame(r));
      const want = { x: 64 + ${lx} + 0.5, z: 64 + ${lz} + 0.5 };
      let maxD = 0, minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, last = null;
      const t0 = performance.now();
      while (performance.now() - t0 < 1000) {
        const p = window.__tileLab.playerTile();
        maxD = Math.max(maxD, Math.hypot(p.x - want.x, p.z - want.z));
        minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
        last = p;
        await new Promise((r) => requestAnimationFrame(r));
      }
      return JSON.stringify({ lx: ${lx}, lz: ${lz}, maxD, minX, maxX, minZ, maxZ, last });`));
    res.push(r);
    const inLab = r.minX >= 64 && r.maxX <= 96 && r.minZ >= 64 && r.maxZ <= 96;
    check(`warp(${lx}, ${lz}) beside/inside the bench: push-out ≤ 2 ft, stays in the lab`, r.maxD <= 2 && inLab,
      `max ${r.maxD.toFixed(2)} ft · x ${r.minX.toFixed(2)}…${r.maxX.toFixed(2)} · z ${r.minZ.toFixed(2)}…${r.maxZ.toFixed(2)}`);
  }
  readout.collision = res;
}

async function groundJoins() {
  await ev(`window.__tileLab.reset();`);
  await frames(10);
  await ev(`window.__tileLab.setStep(6); window.__tileLab.setShowGrid(false);
    const P = (x0, x1, z0, z1, id) => { for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) window.__tileLab.place(x, z, id); };
    P(12, 15, 8, 10, 'concrete');
    P(16, 19, 8, 10, 'paving');
    P(8, 11, 8, 13, 'grass');
    P(12, 12, 11, 13, 'grass');
    P(15, 19, 11, 13, 'grass');
    P(13, 14, 11, 13, 'dirt_path');
    P(16, 19, 14, 14, 'paving');   // a 1-wide paving strip: both long sides trimmed
    P(8, 13, 16, 16, 'dirt_path'); // a 1-wide dirt_path strip on bare floor
    window.__tileLab.place(22, 8, 'concrete'); window.__tileLab.place(22, 9, 'dirt_path'); // single dirt_path south of concrete`);
  await settle();
  // Geometry: trims stay inside their own 1 × 1 ft tile and strips have no buried end faces.
  const geo = JSON.parse(await ev(`const { getTileParts } = await import('/src/engine/worldTiles/tileMeshes.ts');
    const out = {};
    for (const id of ['concrete', 'paving', 'dirt_path', 'grass']) for (const k of ['', '#edge', '#outer', '#inner']) {
      const key = id + k; const bb = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity }; let endFaces = 0;
      for (const p of getTileParts(key)) {
        const b = p.geometry.boundingBox; bb.minX = Math.min(bb.minX, b.min.x); bb.maxX = Math.max(bb.maxX, b.max.x); bb.minZ = Math.min(bb.minZ, b.min.z); bb.maxZ = Math.max(bb.maxZ, b.max.z);
        if (k === '#edge') {
          p.geometry.computeVertexNormals();
          const n = p.geometry.getAttribute('normal'); const idx = p.geometry.getIndex();
          for (let i = 0; i < idx.count; i++) if (Math.abs(n.getX(idx.getX(i))) > 0.9) endFaces++;
        }
      }
      out[key] = { ...bb, endFaces };
    }
    return JSON.stringify(out);`));
  readout.groundGeometry = geo;
  const E = 1e-6;
  const inside = Object.entries(geo).filter(([, b]) => !(b.minX >= -0.5 - E && b.maxX <= 0.5 + E && b.minZ >= -0.5 - E && b.maxZ <= 0.5 + E));
  check('every ground tile + trim piece stays inside its 1 × 1 ft footprint', inside.length === 0,
    inside.map(([k, b]) => `${k} x ${b.minX.toFixed(3)}…${b.maxX.toFixed(3)} z ${b.minZ.toFixed(3)}…${b.maxZ.toFixed(3)}`).join(' · '));
  const capped = Object.entries(geo).filter(([k, b]) => k.endsWith('#edge') && b.endFaces > 0);
  check('edge strips are open-ended (no end faces to z-fight at tile seams)', capped.length === 0, capped.map(([k, b]) => `${k}: ${b.endFaces / 3} tris`).join(' · '));
  // Trim only on patch perimeters: an interior concrete / paving / dirt tile has no edge bits.
  const info = await ev(`const q = (x, z) => window.__tileLab.groundInfo(x, z);
    return { concreteInner: q(13, 9), pavingInner: q(17, 9), dirtInner: q(13, 12), stripMid: q(17, 14), dirtSingle: q(22, 9) };`);
  readout.groundInfo = info;
  check('interior tiles of a same-material patch draw no trim', ['concreteInner', 'pavingInner'].every((k) => info[k].edgeMask === 0 && info[k].outerMask === 0 && info[k].innerMask === 0),
    JSON.stringify({ c: info.concreteInner.edgeMask, p: info.pavingInner.edgeMask }));
  check('dirt_path between dirt neighbours: no trim on the shared seam (W/E only on grass)', (info.dirtInner.edgeMask & (1 | 4)) === 0, `edgeMask ${info.dirtInner.edgeMask}`);
  // Shots: straight down over the patch, an oblique close look along the seams, and the single dirt tile.
  await ev(`window.__tileLab.setShot([14, 13, 11.6], [14, 0, 11.5]);`);
  await shot('g1-joins-top.png');
  await ev(`window.__tileLab.setShot([15.5, 3.2, 17.5], [15.5, 0, 11]);`);
  await shot('g2-joins-oblique.png');
  await ev(`window.__tileLab.setShot([22.5, 2.6, 12.2], [22.5, 0, 9]);`);
  await shot('g3-dirt-south-of-concrete.png');
  await ev(`window.__tileLab.setShot([12, 3.0, 20], [12, 0, 15.5]);`);
  await shot('g4-strips-oblique.png');
}

async function fenceCorner() {
  await ev(`window.__tileLab.reset();`);
  await frames(10);
  await ev(`window.__tileLab.setStep(4); window.__tileLab.setShowGrid(true);`);
  // L 1: placed tile by tile. L 2: the real Shift+click line path. L 3: a stroke that cut the corner
  // (two runs that meet only diagonally). L 4: rectangle outline.
  await ev(`const s = ${T}.getState(); const lab = await import('/src/engine/tileLab.ts');
    for (let x = 4; x <= 9; x++) window.__tileLab.place(x, 4, 'fence_wood');
    for (let z = 5; z <= 9; z++) window.__tileLab.place(9, z, 'fence_wood');
    ${T}.setState({ assetId: 'fence_wood', rotation: 0 });
    s.place(lab.fromLabTile(14, 4)); s.placeLine(lab.fromLabTile(20, 4)); s.placeLine(lab.fromLabTile(20, 10));
    for (let x = 4; x <= 9; x++) window.__tileLab.place(x, 16, 'fence_wood');
    for (let z = 17; z <= 21; z++) window.__tileLab.place(10, z, 'fence_wood');
    s.placeArea((await import('/src/engine/worldTiles/areaTools.ts')).rectOutline(lab.fromLabTile(16, 16), lab.fromLabTile(21, 21)));`);
  await settle();
  const posts = await ev(`return window.__tileLab.wallPosts();`);
  const info = await ev(`return { c1: window.__tileLab.wallInfo(9, 4), c2: window.__tileLab.wallInfo(20, 4), d1: window.__tileLab.wallInfo(9, 16), d2: window.__tileLab.wallInfo(10, 17) };`);
  readout.fence = { posts, info };
  const fp = new Set(posts.fence_wood ?? []);
  const near = (x, z) => [[x - 1, z], [x + 1, z], [x, z - 1], [x, z + 1], [x - 1, z - 1], [x + 1, z - 1], [x - 1, z + 1], [x + 1, z + 1]].filter(([a, b]) => fp.has(`${a},${b}`)).map(([a, b]) => `${a},${b}`);
  check('L (tile by tile): one post at the corner, none beside it', fp.has('9,4') && near(9, 4).length === 0, `corner ${info.c1?.role} · beside: ${near(9, 4).join(' ') || 'none'}`);
  check('L (Shift+click lines): one shared corner post', fp.has('20,4') && near(20, 4).length === 0, `corner ${info.c2?.role} · beside: ${near(20, 4).join(' ') || 'none'}`);
  const diag = ['9,16', '10,17', '10,16', '9,17'].filter((k) => fp.has(k));
  check('L meeting only diagonally: the runs join with one shared corner post', diag.length === 1, `posts in the corner 2×2: ${diag.join(' ') || 'none'}`);
  const rectCorners = ['16,16', '21,16', '16,21', '21,21'];
  const rectDup = rectCorners.flatMap((c) => { const [x, z] = c.split(',').map(Number); return near(x, z); });
  check('rectangle outline: one post per corner', rectCorners.every((c) => fp.has(c)) && rectDup.length === 0, rectDup.join(' ') || 'clean');
  await ev(`window.__tileLab.setShot([12.5, 4.5, 23.5], [9.5, 1.2, 16.5]);`);
  await shot('w1-fence-diagonal-corner.png');
  await ev(`window.__tileLab.setShot([13, 5, 9.5], [9.5, 1.2, 4.5]);`);
  await shot('w2-fence-L-corner.png');
  await ev(`window.__tileLab.setCamera('top'); window.__tileLab.setTopHeight(30);`);
  await shot('w3-fence-top.png');
}

async function panelAndGhost() {
  await ev(`window.__tileLab.reset();`);
  await frames(10);
  await ev(`window.__tileLab.setStep(7); window.__tileLab.setCamera('follow'); window.__tileLab.setView('architect'); window.__tileLab.selectAsset('grass');
    for (let z = 14; z <= 18; z++) for (let x = 13; x <= 18; x++) window.__tileLab.place(x, z, 'concrete');`);
  await settle();
  await frames(10);
  const panel = async () => JSON.parse(await ev(`const hd = [...document.querySelectorAll('div')].find((d) => d.textContent === 'Targeted tile');
    const pl = [...document.querySelectorAll('div')].find((d) => d.textContent === 'Player');
    const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.startsWith('Brush (F)'));
    return JSON.stringify({ header: hd?.getBoundingClientRect().top, player: pl?.getBoundingClientRect().top, brush: btn?.getBoundingClientRect().top });`));
  // Off the floor (sky): no targeted tile.
  await page.mouse.move(300, 30);
  await frames(8);
  const off = await panel();
  // Over a filled tile, then over bare floor.
  const s = await ev(`return window.__tileLab.screenOf(15, 16);`);
  await page.mouse.move(s.x, s.y);
  await frames(8);
  const on = await panel();
  const ghostFilled = await ev(`return window.__tileLab.ghost();`);
  await ev(`window.__tileLab.setShot([15.5, 4.2, 20.5], [15.5, 0, 16.2]);`);
  await page.mouse.move(s.x, s.y);
  await frames(6);
  const s2 = await ev(`return window.__tileLab.screenOf(15, 16);`);
  await page.mouse.move(s2.x, s2.y);
  await frames(8);
  await shot('h1-ghost-over-filled-concrete.png');
  const ghostFilledShot = await ev(`return window.__tileLab.ghost();`);
  const s3 = await ev(`return window.__tileLab.screenOf(11, 16);`);
  await page.mouse.move(s3.x, s3.y);
  await frames(8);
  const ghostBare = await ev(`return window.__tileLab.ghost();`);
  await shot('h2-ghost-over-bare-floor.png');
  const bare = await panel();
  readout.panel = { off, on, bare, ghostFilled, ghostFilledShot, ghostBare };
  const jump = Math.max(Math.abs(on.player - off.player), Math.abs(bare.player - off.player), Math.abs(on.brush - off.brush));
  check('Targeted tile panel keeps one height (hover vs no hover)', jump < 0.5, `Player header ${off.player}→${on.player}/${bare.player} · Brush ${off.brush}→${on.brush}`);
  check('ghost over a filled ground tile switches to a clean outline', ghostFilledShot.style === 'outline', `style=${ghostFilledShot.style}`);
  check('ghost over bare floor keeps the green fill', ghostBare.style === 'fill' && ghostBare.tint === 'green', `style=${ghostBare.style} tint=${ghostBare.tint}`);
  await ev(`window.__tileLab.setCamera('follow');`);
  await page.mouse.move(on.brush ? 1450 : 1450, (on.player ?? 300) - 40);
  await frames(6);
  await shot('h3-panel-hover.png');
  // Clicks on the panel never reach the floor: click the Rectangle button while a tile sits under the cursor path.
  const before = await ev(`return window.__tileLab.census();`);
  const rect = await ev(`const b = [...document.querySelectorAll('button')].find((b) => b.textContent.startsWith('Rectangle (F)')); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };`);
  await page.mouse.click(rect.x, rect.y);
  await frames(6);
  const after = await ev(`return window.__tileLab.census();`);
  check('clicking a panel button places nothing on the floor', JSON.stringify(before.ground) === JSON.stringify(after.ground), `${JSON.stringify(before.ground)} → ${JSON.stringify(after.ground)}`);
  await ev(`window.__tileLab.setTool('brush');`);
}

async function hedgeAndOutfit() {
  await ev(`window.__tileLab.reset();`);
  await frames(10);
  const specs = await ev(`const { TILE_SOUND_SPECS } = await import('/src/engine/worldTiles/tileSoundSpecs.ts'); return TILE_SOUND_SPECS.hedge;`);
  const recs = await ev(`window.__tileLab.setStep(4); const i0 = window.__tileLab.sfx().next;
    window.__tileLab.place(6, 6, 'hedge'); await new Promise((r) => setTimeout(r, 200));
    window.__tileLab.remove(6, 6); await new Promise((r) => setTimeout(r, 300));
    return window.__tileLab.sfx(i0).records.filter((r) => r.assetId === 'hedge').map((r) => ({ action: r.action, rate: r.rate }));`);
  readout.hedge = { specs, recs };
  check('hedge pitch: place ×0.85, remove ×0.70', specs.place.pitch === 0.85 && specs.remove.pitch === 0.7, `place ${specs.place.pitch} · remove ${specs.remove.pitch}`);
  const hookType = await ev(`return typeof window.__tileLab.setLoadout;`);
  let outfit = null;
  if (hookType === 'function') {
    outfit = await ev(`const r = window.__tileLab.setLoadout({ top: { itemId: 'sweater', color: '#c0392b' }, back: { itemId: 'backpack' } });
      const g = (await import('/src/store/useGameStore.ts')).useGameStore.getState().character;
      return { ret: r, top: g.modularLoadout?.top, back: g.modularLoadout?.back, loadout: window.__tileLab.loadout?.() };`);
  }
  readout.outfit = { hookType, outfit };
  check('window.__tileLab.setLoadout swaps modular outfit slots', hookType === 'function' && outfit?.top?.itemId === 'sweater' && outfit?.back?.itemId === 'backpack', JSON.stringify(outfit));
  await ev(`window.__tileLab.setCamera('close'); window.__tileLab.warp(16, 18, 180);`);
  await frames(30);
  await shot('o1-outfit-swap.png');
  if (hookType === 'function') await ev(`window.__tileLab.resetLoadout?.();`);
}

try {
  await page.goto(`${base}/?tile-lab`);
  await page.waitForFunction(() => typeof window.__tileLab?.place === 'function', null, { timeout: 180000 });
  await page.waitForFunction(() => { const p = window.__tileLab.playerTile(); return p.lx === 16 && p.lz === 18; }, null, { timeout: 60000 });
  await frames(10);
  for (const [name, fn] of [['collision', collision], ['ground', groundJoins], ['fence', fenceCorner], ['panel', panelAndGhost], ['hedge/outfit', hedgeAndOutfit]]) {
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
