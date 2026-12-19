// Tile Lab snapshots: fixed review shots of the ?tile-lab scene for the current approval step.
// Usage: node scripts/qa/tile-lab-snap.mjs <outDir> [step=1]
// Starts Vite on port 5199, opens /?tile-lab, lays out the step's sample tiles, and saves:
//   01-top-down.png (whole chunk), 01b-top-down-zoom.png (centre, ~12 ft tall view),
//   02-avatar-closeup.png, 03-iso-45.png (clean: Tile Build off, no ghost),
//   04-follow-debug.png (normal camera, Tile Build on, aiming at a placed tile: ghost + debug panel),
// plus readout.json (TileData of every sample tile, the avatar position, frame checks).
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
const layout = LAYOUTS[step] ?? LAYOUTS[1];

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
