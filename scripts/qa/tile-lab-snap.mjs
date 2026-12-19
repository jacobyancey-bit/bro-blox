// Tile Lab snapshots: fixed review shots of the ?tile-lab scene for the current approval step.
// Usage: node scripts/qa/tile-lab-snap.mjs <outDir> [step=1]
// Starts Vite on port 5199, opens /?tile-lab, lays out the step's sample tiles, and saves:
// Step 1 (ground): 01-top-down.png (whole chunk), 01b-top-down-zoom.png (centre, ~12 ft tall view),
//   02-avatar-closeup.png, 03-iso-45.png (clean: Tile Build off, no ghost),
//   04-follow-debug.png (normal camera, Tile Build on, aiming at a placed tile: ghost + debug panel),
// Step 2 (pointer): p1-avatar-ahead, p2-avatar-cursor-in-reach, p3-avatar-cursor-out-of-reach,
//   p4-architect-hover, p5-architect-bench-footprint, p6-architect-occupied (+ click-placement checks).
// plus readout.json (TileData / aim readouts, the avatar position, frame checks).
// Prints PASS/FAIL per check and RESULT PASS|FAIL, exit 1 on fail.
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
const step = Number(process.argv[3] ?? 1);
if (!out) { console.error('usage: node scripts/qa/tile-lab-snap.mjs <outDir> [step]'); process.exit(1); }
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
const LAB = `(await import('/src/engine/tileLab.ts'))`;
const ev = (body) => page.evaluate(`(async () => { ${body} })()`);
let pass = true;
const check = (name, ok, detail = '') => { if (!ok) pass = false; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); };
const frames = (n) => ev(`for (let i = 0; i < ${n}; i++) await new Promise((r) => requestAnimationFrame(r));`);
const settle = () => ev(`const { tilePops, tileDust } = ${L}; const t0 = performance.now();
  while ((tilePops.activeCount > 0 || tileDust.aliveCount > 0) && performance.now() - t0 < 30000) await new Promise((r) => requestAnimationFrame(r));`);
const shot = async (name) => { await frames(4); await page.screenshot({ path: path.join(out, name) }); };

// Sample layouts per step (lab-local tiles 0…31). The avatar stands on tile (16, 18) facing −Z, so the
// 5.5 ft aim lands on row 13.
const LAYOUTS = {
  1: [
    ['grass', 16, 18], // under the avatar's feet
    ['concrete', 13, 13], ['paving', 16, 13], ['dirt_path', 19, 13], ['grass', 22, 13],
  ],
};

async function runGroundStep() {
  const layout = LAYOUTS[1];
  const placed = await ev(`return ${JSON.stringify(layout)}.map(([id, lx, lz]) => window.__tileLab.place(lx, lz, id));`);
  check('every sample tile placed', placed.every(Boolean), JSON.stringify(placed));
  await settle();

  // Readout: TileData for each sample tile and the avatar position.
  const readout = JSON.parse(await ev(`const lab = ${LAB}; const w = ${T}.getState().world;
    const tiles = ${JSON.stringify(layout)}.map(([id, lx, lz]) => { const t = lab.fromLabTile(lx, lz); const d = w.getTile(t.ix, t.iz);
      return { lx, lz, want: id, ix: t.ix, iz: t.iz, centre: w.tileCenter(t.ix, t.iz), groundId: d.groundId, ground: w.registry.byNumber(d.groundId)?.id ?? null,
        wallId: d.wallId, wallMask: d.wallMask, objectId: d.objectId, rotation: d.rotation, occupiedBy: d.occupiedBy }; });
    return JSON.stringify({ step: ${step}, player: window.__tileLab.playerTile(), tiles, chunks: w.chunkCount, bounds: w.bounds });`));
  check('each tile holds the right ground', readout.tiles.every((t) => t.ground === t.want), readout.tiles.map((t) => `${t.lx},${t.lz}=${t.ground}`).join(' '));
  check('avatar feet at y = 0 on the lab floor', Math.abs(readout.player.y) < 0.01, `y=${readout.player.y.toFixed(3)}`);
  check('the lab world is one chunk', readout.chunks === 1 && readout.bounds.maxX - readout.bounds.minX === 31, JSON.stringify(readout.bounds));

  // Mesh probe: the ground tile's real bounding box in the scene (size, thickness, height offset).
  const probe = JSON.parse(await ev(`const lab = ${LAB}; const w = ${T}.getState().world; const t = lab.fromLabTile(16, 13); const [cx, cz] = w.tileCenter(t.ix, t.iz);
    const { getTileParts } = await import('/src/engine/worldTiles/tileMeshes.ts'); const { GROUND_LIFT_FT } = await import('/src/engine/worldTiles/tileInstances.ts');
    const bb = { min: { x: Infinity, y: Infinity, z: Infinity }, max: { x: -Infinity, y: -Infinity, z: -Infinity } };
    for (const p of getTileParts('paving')) { const b = p.geometry.boundingBox; for (const k of ['x', 'y', 'z']) { bb.min[k] = Math.min(bb.min[k], b.min[k]); bb.max[k] = Math.max(bb.max[k], b.max[k]); } }
    return JSON.stringify({ cx, cz, sizeX: bb.max.x - bb.min.x, sizeZ: bb.max.z - bb.min.z, bottom: bb.min.y + GROUND_LIFT_FT, top: bb.max.y + GROUND_LIFT_FT, lift: GROUND_LIFT_FT });`));
  readout.groundMesh = probe;
  check('a ground tile is exactly 1 × 1 ft', Math.abs(probe.sizeX - 1) < 1e-6 && Math.abs(probe.sizeZ - 1) < 1e-6, `${probe.sizeX} × ${probe.sizeZ} ft`);
  check('a ground tile sits above the floor (no z-fighting)', probe.bottom > 0.005, `bottom y=${probe.bottom.toFixed(3)}, top y=${probe.top.toFixed(3)}`);

  // Clean shots: Tile Build off (no ghost).
  await ev(`${T}.getState().setActive(false);`);
  await ev(`window.__tileLab.setCamera('top');`); await shot('01-top-down.png');
  await ev(`window.__tileLab.setTopHeight(14);`); await shot('01b-top-down-zoom.png');
  await ev(`window.__tileLab.setTopHeight(44);`);
  await ev(`window.__tileLab.setCamera('close');`); await shot('02-avatar-closeup.png');
  await ev(`window.__tileLab.setCamera('iso');`); await shot('03-iso-45.png');

  // Normal camera with Tile Build on: the ghost and the debug panel on the paving tile.
  await ev(`window.__tileLab.setCamera('follow'); ${T}.getState().selectAsset('paving'); ${T}.getState().setActive(true);`);
  await frames(30);
  const aim = await ev(`const a = (await import('/src/store/worldTileAim.ts')).tileAim.tile; const lab = ${LAB}; return a ? lab.toLabTile(a.ix, a.iz) : null;`);
  check('the aim lands on the paving tile 5.5 ft ahead', aim && aim.lx === 16 && aim.lz === 13, JSON.stringify(aim));
  await page.waitForTimeout(400); // the panel polls at 10 Hz
  await shot('04-follow-debug.png');

  return readout;
}

// Step 2: pointer & hover. Avatar on (16, 18) facing −Z. Checks which square each pointer mode picks,
// that cursor aim respects reach, and that clicks place exactly on the hovered square.
async function runPointerStep() {
  const sample = [['concrete', 14, 9], ['concrete', 15, 9], ['concrete', 16, 9], ['planter', 20, 11], ['grass', 16, 18]];
  const placed = await ev(`return ${JSON.stringify(sample)}.map(([id, lx, lz]) => window.__tileLab.place(lx, lz, id));`);
  check('sample tiles placed', placed.every(Boolean), JSON.stringify(placed));
  await settle();
  const aimNow = () => ev(`return window.__tileLab.aim();`);
  const hover = async (lx, lz) => {
    const s = await ev(`return window.__tileLab.screenOf(${lx}, ${lz});`);
    if (!s) throw new Error(`tile ${lx},${lz} is off screen`);
    await page.mouse.move(s.x, s.y);
    await frames(8);
    return s;
  };
  const log = {};

  // A) Avatar view, ahead aim (today's rule).
  await ev(`window.__tileLab.setView('avatar'); window.__tileLab.setAim('ahead'); window.__tileLab.selectAsset('concrete');`);
  await frames(20);
  log.ahead = await aimNow();
  check('ahead aim picks the square 5.5 ft in front', log.ahead?.lx === 16 && log.ahead?.lz === 13 && log.ahead.kind === 'ahead', JSON.stringify(log.ahead));
  await page.waitForTimeout(300);
  await shot('p1-avatar-ahead.png');

  // B) Avatar view, cursor aim within reach (12 ft).
  await ev(`window.__tileLab.setAim('cursor'); window.__tileLab.setReach(12);`);
  await frames(10);
  const sB = await hover(19, 14);
  log.cursorNear = await aimNow();
  check('cursor aim picks the square under the mouse', log.cursorNear?.lx === 19 && log.cursorNear?.lz === 14 && log.cursorNear.kind === 'cursor', JSON.stringify(log.cursorNear));
  check('…and it is within reach', log.cursorNear?.blocked === null && log.cursorNear.distance < 12, `distance ${log.cursorNear?.distance?.toFixed(2)} ft`);
  await page.waitForTimeout(300);
  await shot('p2-avatar-cursor-in-reach.png');
  await page.mouse.click(sB.x, sB.y);
  await frames(4);
  log.clickNear = await ev(`return window.__tileLab.tileAt(19, 14);`);
  check('click places on the hovered square (no pointer lock)', log.clickNear.ground === 'concrete' && !(await ev(`return !!document.pointerLockElement;`)), JSON.stringify(log.clickNear));

  // C) Cursor aim beyond reach (8 ft): red, refused.
  await ev(`window.__tileLab.setReach(8);`);
  const sC = await hover(10, 7);
  log.cursorFar = await aimNow();
  check('beyond reach the aim is blocked as out_of_reach', log.cursorFar?.lx === 10 && log.cursorFar?.lz === 7 && log.cursorFar.blocked === 'out_of_reach', JSON.stringify(log.cursorFar));
  await page.waitForTimeout(300);
  await shot('p3-avatar-cursor-out-of-reach.png');
  await page.mouse.click(sC.x, sC.y);
  await frames(4);
  log.clickFar = await ev(`return window.__tileLab.tileAt(10, 7);`);
  check('clicking out of reach places nothing', log.clickFar.ground === null, JSON.stringify(log.clickFar));

  // D) Architect view: cursor anywhere, no reach limit.
  await ev(`window.__tileLab.setView('architect');`);
  await frames(20);
  const sD = await hover(6, 26);
  log.architect = await aimNow();
  check('architect aim picks the square under the mouse, no reach limit', log.architect?.lx === 6 && log.architect?.lz === 26 && log.architect.kind === 'architect' && log.architect.blocked === null, JSON.stringify(log.architect));
  await page.waitForTimeout(300);
  await shot('p4-architect-hover.png');
  await page.mouse.click(sD.x, sD.y);
  await frames(4);
  log.clickArchitect = await ev(`return window.__tileLab.tileAt(6, 26);`);
  check('architect click places on the hovered square', log.clickArchitect.ground === 'concrete', JSON.stringify(log.clickArchitect));

  // E) Architect hover with a multi-tile object: the plate covers the whole 4 × 2 ft footprint.
  await ev(`window.__tileLab.selectAsset('bench');`);
  await hover(24, 22);
  log.architectBench = await aimNow();
  await page.waitForTimeout(300);
  await shot('p5-architect-bench-footprint.png');
  check('bench hover anchors on the hovered square', log.architectBench?.lx === 24 && log.architectBench?.lz === 22, JSON.stringify(log.architectBench));

  // F) Over the occupied planter: red with "occupied".
  const sF = await hover(20, 11);
  log.occupied = await aimNow();
  await page.waitForTimeout(300);
  await shot('p6-architect-occupied.png');
  const occ = await ev(`const st = ${T}.getState(); const a = (await import('/src/store/worldTileAim.ts')).tileAim; return st.canPlace(a.tile).ok;`);
  check('hovering the planter reads as blocked', occ === false, JSON.stringify(log.occupied));
  void sF;
  await ev(`window.__tileLab.setView('avatar');`);
  return { step: 2, player: await ev(`return window.__tileLab.playerTile();`), log };
}

try {
  await page.goto(`${base}/?tile-lab`);
  await page.waitForFunction(() => typeof window.__tileLab?.place === 'function', null, { timeout: 180000 });
  // Wait until the avatar has spawned on its tile.
  try {
    await page.waitForFunction(() => { const p = window.__tileLab.playerTile(); return p.lx === 16 && p.lz === 18; }, null, { timeout: 60000 });
  } catch (e) {
    const dbg = await ev(`const g = (await import('/src/store/useGameStore.ts')).useGameStore.getState(); const h = (await import('/src/engine/cameraHandoff.ts')).cameraHandoff;
      return JSON.stringify({ player: window.__tileLab.playerTile(), mode: g.mode, warp: g.builderWarpRequest, persp: g.cameraPerspective, hasPlayer: h.hasPlayer });`);
    console.log('spawn debug: ' + dbg + ' errors: ' + errors.slice(0, 5).join(' | '));
    throw e;
  }
  await frames(10);
  await ev(`window.__tileLab.setStep(${step});`);

  const readout = step === 2 ? await runPointerStep() : await runGroundStep();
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
