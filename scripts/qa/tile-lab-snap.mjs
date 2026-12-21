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

// ── Step 4: walls & fences ───────────────────────────────────────────────
// Lab tile 0 is world tile 64, so the 4 ft post lattice is lab x / z ≡ 0 (mod 4), on the floor's 4 ft strips.
const xs = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
function wallLayout() {
  const L = [];
  const add = (id, lx, lz) => L.push([id, lx, lz]);
  for (const x of xs(4, 16)) add('fence_wood', x, 2); // straight run on the lattice: posts every 4 ft
  for (const x of xs(20, 29)) add('fence_wood', x, 2); // L: corner (20,2), ends (29,2) and (20,9)
  for (const z of xs(3, 9)) add('fence_wood', 20, z);
  for (const x of xs(2, 14)) add('fence_wood', x, 12); // cross at (8,12)
  for (const z of xs(6, 18)) if (z !== 12) add('fence_wood', 8, z);
  for (const x of xs(20, 28)) add('fence_wood', x, 13); // T at (24,13)
  for (const z of xs(14, 18)) add('fence_wood', 24, z);
  add('fence_wood', 15, 25); // a lone post
  for (const x of xs(2, 12)) { add('garden_wall', x, 21); add('garden_wall', x, 29); } // garden wall outline
  for (const z of xs(22, 28)) { add('garden_wall', 2, z); add('garden_wall', 12, z); }
  for (const x of xs(18, 29)) add('hedge', x, 29); // hedge L
  for (const z of xs(22, 28)) add('hedge', 29, z);
  return L;
}
const P = (...pts) => pts.map(([x, z]) => `${x},${z}`).sort();
const EXPECTED_POSTS = {
  fence_wood: P(
    [4, 2], [8, 2], [12, 2], [16, 2], // straight run: every 4 ft, ends on the lattice
    [20, 2], [24, 2], [29, 2], [20, 4], [20, 9], // L: 28 and (20,8) sit next to an end, so they drop
    [2, 12], [4, 12], [8, 12], [12, 12], [14, 12], [8, 6], [8, 8], [8, 16], [8, 18], // cross
    [20, 13], [24, 13], [28, 13], [24, 16], [24, 18], // T
    [15, 25], // single
  ),
  garden_wall: P([2, 21], [12, 21], [2, 29], [12, 29], [4, 21], [8, 21], [4, 29], [8, 29], [2, 24], [12, 24]),
};

async function runWallStep() {
  const layout = wallLayout();
  await ev(`window.__tileLab.warp(16, 18, 0);`);
  const placed = await ev(`return ${JSON.stringify(layout)}.map(([id, lx, lz]) => window.__tileLab.place(lx, lz, id));`);
  check('every wall tile placed', placed.every(Boolean), `${placed.filter(Boolean).length}/${placed.length}`);
  await settle();

  const posts = await ev(`return window.__tileLab.wallPosts();`);
  for (const id of Object.keys(EXPECTED_POSTS)) {
    const got = posts[id] ?? [];
    const want = EXPECTED_POSTS[id];
    const missing = want.filter((k) => !got.includes(k));
    const extra = got.filter((k) => !want.includes(k));
    check(`${id} posts where the rule says`, !missing.length && !extra.length, `${got.length} posts${missing.length ? ' · missing ' + missing.join(' ') : ''}${extra.length ? ' · extra ' + extra.join(' ') : ''}`);
  }
  const hedge = (posts.hedge ?? []).join(' ');
  check('hedge: blocks only at its ends and corner (one smooth hedge)', hedge === P([18, 29], [29, 29], [29, 22]).join(' '), hedge);

  const roles = await ev(`const q = (x, z) => window.__tileLab.wallInfo(x, z);
    return { end: q(4, 2), straightPost: q(8, 2), rails: q(10, 2), corner: q(20, 2), tee: q(24, 13), cross: q(8, 12), single: q(15, 25) };`);
  const want = { end: 'end', straightPost: 'straight', rails: 'straight', corner: 'corner', tee: 'tee', cross: 'cross', single: 'single' };
  for (const [k, role] of Object.entries(want)) check(`role ${k}`, roles[k]?.role === role, `${roles[k]?.label} → ${roles[k]?.role} · post ${roles[k]?.post}`);
  check('straight off-lattice tile draws rails only', roles.rails?.post === false);

  // Colliders are unchanged by the post rule: walls stay solid on every tile.
  const solid = await ev(`const lab = ${LAB}; const w = ${T}.getState().world; const t = lab.fromLabTile(10, 2); return w.isSolidTile(t.ix, t.iz);`);
  check('a rails-only tile is still solid', solid === true);

  // Shots: top-down (overlay off / on), zoom on the cross, iso, and eye level.
  await ev(`window.__tileLab.setCamera('top'); window.__tileLab.setTopHeight(44);`);
  await shot('w1-top-down.png');
  await ev(`window.__tileLab.setWallOverlay(true);`);
  await shot('w2-top-down-wallmask.png');
  await ev(`window.__tileLab.setShot([8, 16, 12.01], [8, 0, 12]);`);
  await shot('w3-cross-wallmask-zoom.png');
  await ev(`window.__tileLab.setWallOverlay(false);`);
  await shot('w3b-cross-zoom.png');
  await ev(`window.__tileLab.setCamera('iso');`);
  await shot('w4-iso.png');
  await ev(`window.__tileLab.warp(14, 6, 90);`); // stand beside the straight run for scale, out of the other shots
  await frames(20);
  await ev(`window.__tileLab.setShot([10, 4.2, 12.5], [10, 1.5, 2]);`);
  await shot('w5-eye-straight-run.png');
  await ev(`window.__tileLab.setShot([27.5, 5, 10.5], [21, 1.3, 3]);`);
  await shot('w6-eye-corner.png');
  await ev(`window.__tileLab.setShot([16.5, 5, 20.5], [24, 1.2, 14.5]);`);
  await shot('w7-eye-tee.png');
  await ev(`window.__tileLab.setShot([18, 6.5, 16.5], [7, 1, 25]);`);
  await shot('w8-eye-garden-wall.png');
  await ev(`window.__tileLab.setShot([21, 5.5, 19.5], [28, 1.4, 28]);`);
  await shot('w9-eye-hedge.png');
  await ev(`window.__tileLab.setShot([19.5, 3.4, 6.5], [15.5, 2.2, 2]);`);
  await shot('w10-eye-end-post.png');
  return { step: 4, posts, roles };
}

// ── Step 5: props & footprints ────────────────────────────────────────────
// [id, lx, lz, rotation]. The bench row puts the same bench at all four turns.
const PROPS = [
  ['lantern', 3, 3, 0], ['planter', 6, 3, 0], ['flower_patch', 10, 3, 0], ['bench', 14, 3, 0], ['picnic_table', 23, 4, 0],
  ['bench', 4, 11, 0], ['bench', 10, 11, 1], ['bench', 15, 11, 2], ['bench', 21, 11, 3],
  ['flower_patch', 15, 15, 0], // in the avatar's walking line: walk-through
];
const SIZES = { lantern: [1, 1], planter: [2, 2], flower_patch: [1, 1], bench: [4, 2], picnic_table: [6, 6] };

async function runPropStep() {
  const placed = await ev(`return ${JSON.stringify(PROPS)}.map(([id, lx, lz, r]) => window.__tileLab.place(lx, lz, id, r));`);
  check('every prop placed', placed.every(Boolean), JSON.stringify(placed));
  await settle();
  const log = {};

  // 1) Footprints: w × d tiles, turned props swap, every covered tile points at the anchor.
  const infos = await ev(`return ${JSON.stringify(PROPS)}.map(([id, lx, lz]) => window.__tileLab.objectInfo(lx, lz));`);
  log.footprints = infos;
  PROPS.forEach(([id, lx, lz, r], i) => {
    const inf = infos[i];
    const [w, d] = SIZES[id];
    const want = r % 2 ? [d, w] : [w, d];
    check(`${id} at ${r * 90}°: ${want[0]}×${want[1]} ft, ${w * d} tiles, anchor (${lx},${lz})`,
      inf && inf.w === want[0] && inf.d === want[1] && inf.tiles.length === w * d && inf.anchor.lx === lx && inf.anchor.lz === lz,
      inf ? `${inf.w}×${inf.d} · ${inf.tiles.length} tiles · anchor ${inf.anchor.lx},${inf.anchor.lz}` : 'missing');
  });
  const pointBack = await ev(`const out = []; for (const [lx, lz] of [[23,4],[14,3],[10,11]]) {
      const inf = window.__tileLab.objectInfo(lx, lz);
      out.push(inf.tiles.every((k) => { const [x, z] = k.split(',').map(Number); const o = window.__tileLab.objectInfo(x, z); return o && o.anchor.lx === lx && o.anchor.lz === lz; })); }
    return out;`);
  check('every covered tile of picnic / bench / turned bench resolves to its anchor (occupiedBy)', pointBack.every(Boolean), JSON.stringify(pointBack));

  // 2) Bottom pivot: each prop instance sits at its footprint centre on the floor, mesh bottom at y 0.
  const pivots = await ev(`const { buildTileInstances } = await import('/src/engine/worldTiles/tileInstances.ts');
    const { getTileParts } = await import('/src/engine/worldTiles/tileMeshes.ts');
    const w = ${T}.getState().world; const lab = ${LAB};
    const inst = buildTileInstances(w, () => 0);
    return ${JSON.stringify(PROPS)}.map(([id, lx, lz]) => {
      const info = window.__tileLab.objectInfo(lx, lz);
      const xs = info.tiles.map((k) => +k.split(',')[0]); const zs = info.tiles.map((k) => +k.split(',')[1]);
      const cx = lab.LAB_MIN_FT.x + (Math.min(...xs) + Math.max(...xs) + 1) / 2;
      const cz = lab.LAB_MIN_FT.z + (Math.min(...zs) + Math.max(...zs) + 1) / 2;
      const a = lab.fromLabTile(lx, lz);
      const it = inst.get(id).find((p) => p.ix === a.ix && p.iz === a.iz);
      let minY = Infinity; for (const part of getTileParts(id)) minY = Math.min(minY, part.geometry.boundingBox.min.y);
      return { id, dx: it.x - cx, dz: it.z - cz, y: it.y, minY };
    });`);
  log.pivots = pivots;
  check('every prop is centred on its footprint and sits on the floor (bottom pivot)',
    pivots.every((p) => Math.abs(p.dx) < 1e-6 && Math.abs(p.dz) < 1e-6 && p.y === 0 && Math.abs(p.minY) < 1e-6),
    pivots.map((p) => `${p.id} ${p.dx.toFixed(2)},${p.dz.toFixed(2)} y${p.y} min${p.minY.toFixed(2)}`).join(' · '));

  // 3) occupiedBy blocks: a lantern on any covered tile of the picnic table is refused, naming that tile.
  const blocks = await ev(`const inf = window.__tileLab.objectInfo(23, 4);
    return inf.tiles.map((k) => { const [x, z] = k.split(',').map(Number); const c = window.__tileLab.canPlace(x, z, 'lantern'); return c.ok ? 'ok' : c.reason + '@' + c.at.lx + ',' + c.at.lz === 'occupied@' + k ? 'occupied' : c.reason + '@' + c.at.lx + ',' + c.at.lz; });`);
  check('all 36 picnic table tiles refuse a lantern: occupied, at that tile', blocks.length === 36 && blocks.every((b) => b === 'occupied'), [...new Set(blocks)].join(','));
  const overlap = await ev(`return window.__tileLab.canPlace(5, 3, 'bench');`);
  check('a bench overlapping the planter is refused at the first covered tile', overlap.ok === false && overlap.reason === 'occupied' && overlap.at.lx === 6 && overlap.at.lz === 3, JSON.stringify(overlap));

  // Shots of the layout.
  await ev(`window.__tileLab.setCamera('top'); window.__tileLab.setTopHeight(44);`);
  await shot('p1-top-down.png');
  await ev(`window.__tileLab.setFootprintOverlay(true);`);
  await shot('p1b-top-down-footprints.png');
  await ev(`window.__tileLab.setShot([15.5, 21, 11.51], [15.5, 0, 11.5]);`);
  await shot('p2-rotations-footprints.png');
  await ev(`window.__tileLab.setFootprintOverlay(false);`);
  await shot('p2b-rotations.png');
  await ev(`window.__tileLab.setCamera('iso');`);
  await shot('p3-iso.png');

  // 4) Avatar collision: walk north over the flower patch into the 180° bench (front edge z = 13).
  await ev(`window.__tileLab.setCamera('follow'); window.__tileLab.warp(15, 19, 0);`);
  await frames(25);
  const start = await ev(`return window.__tileLab.playerTile();`);
  await page.keyboard.down('KeyW');
  let passedFlower = false;
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(100);
    const p = await ev(`return window.__tileLab.playerTile();`);
    if (p.z - 64 < 15) passedFlower = true;
  }
  await page.keyboard.up('KeyW');
  await frames(5);
  const end = await ev(`return window.__tileLab.playerTile();`);
  log.walk = { start, end };
  const gap = end.z - 64 - 13; // centre to the bench's front edge
  check('avatar walked over the flower patch (walk-through)', passedFlower, `from z ${(start.z - 64).toFixed(2)}`);
  check('avatar stops 0.85 ft from the solid bench', Math.abs(gap - 0.85) < 0.06, `centre ${gap.toFixed(3)} ft from the bench edge`);
  await ev(`window.__tileLab.setShot([21.5, 4.2, 19.5], [15, 1.6, 13])`);
  await shot('p4-avatar-stopped-at-bench.png');
  await ev(`window.__tileLab.setShot([20, 5.5, 12.5], [11, 1.2, 4])`);
  await shot('p4b-eye-props.png');

  // 5) Ghost validity tint with the exact reason (architect view, cursor over chosen tiles).
  await ev(`window.__tileLab.setCamera('follow'); window.__tileLab.warp(16, 18, 0);`);
  await page.waitForFunction(() => { const p = window.__tileLab.playerTile(); return p.lx === 16 && p.lz === 18; }, null, { timeout: 20000 });
  await ev(`window.__tileLab.setView('architect'); window.__tileLab.selectAsset('bench'); window.__tileLab.setRotation(0);`);
  await frames(15);
  const hover = async (lx, lz) => {
    const s = await ev(`return window.__tileLab.screenOf(${lx}, ${lz});`);
    if (!s) throw new Error(`tile ${lx},${lz} is off screen`);
    await page.mouse.move(s.x, s.y);
    await frames(8);
  };
  const cases = [
    ['green', 8, 24, null, 'p5-ghost-green.png'],
    ['red', 6, 3, 'occupied', 'p6-ghost-red-occupied.png'],
    ['red', 0, 24, 'out_of_bounds', 'p8-ghost-red-edge.png'],
    // From avatar view (cursor aim) so the avatar it overlaps is in the shot.
    ['red', 14, 18, 'player_overlap', 'p7-ghost-red-avatar.png', 'avatar'],
  ];
  for (const [tint, lx, lz, reason, name, view] of cases) {
    if (view === 'avatar') {
      await ev(`window.__tileLab.setView('avatar'); window.__tileLab.setAim('cursor'); window.__tileLab.setReach(16);`);
      await frames(15);
    }
    await hover(lx, lz);
    const g = await ev(`return window.__tileLab.ghost();`);
    const panel = await page.evaluate(() => document.body.innerText);
    const shown = reason ? panel.includes(`red: ${reason}`) : /ghost\s*green/.test(panel);
    check(`ghost at (${lx},${lz}) is ${tint}${reason ? ' — ' + reason : ''}, and the panel says so`, g.visible && g.tint === tint && g.reason === reason && shown, JSON.stringify(g));
    await shot(name);
  }
  await page.mouse.move(700, 880);
  await ev(`window.__tileLab.setView('avatar'); window.__tileLab.setAim('ahead');`); // ghost back in front of the avatar, out of the pop shots

  // 6) Pop-in squash and stretch: sample the picnic table's scale as it pops in.
  const pop = await ev(`const { tilePops } = ${L}; const lab = ${LAB};
    window.__tileLab.place(7, 24, 'picnic_table', 0);
    const a = lab.fromLabTile(7, 24); const key = 'picnic_table|' + a.ix + ',' + a.iz + '|0.000';
    const out = []; const v = [0, 0, 0]; const t0 = performance.now();
    for (let i = 0; i < 400 && performance.now() - t0 < 8000; i++) {
      await new Promise((r) => requestAnimationFrame(r));
      if (!tilePops.scaleOf(key, v)) { out.push({ t: performance.now() - t0, done: true }); break; }
      out.push({ t: Math.round(performance.now() - t0), x: +v[0].toFixed(3), y: +v[1].toFixed(3) });
    }
    return out;`);
  log.pop = pop;
  const live = pop.filter((p) => !p.done && p.y > 0);
  const stretched = live.some((p) => p.y > p.x * 1.03);
  const squashed = live.some((p) => p.x > p.y * 1.01);
  const settled = pop[pop.length - 1]?.done === true;
  check('pop-in: grows from 0, stretches tall, squashes on landing, settles to 1', live.length > 2 && stretched && squashed && settled,
    `${live.length} frames · stretch ${stretched} · squash ${squashed} · settled ${settled} · max y ${Math.max(...live.map((p) => p.y)).toFixed(2)}`);
  // Visual frames of a pop (remove, re-place, shoot as it grows).
  await ev(`window.__tileLab.remove(7, 24);`);
  await settle();
  await ev(`window.__tileLab.setShot([12.5, 4.5, 31], [8, 1.2, 24.5]);`);
  await frames(4);
  await ev(`window.__tileLab.place(7, 24, 'picnic_table', 0);`);
  for (const n of ['p9a-pop.png', 'p9b-pop.png', 'p9c-pop.png']) await page.screenshot({ path: path.join(out, n) });
  await settle();
  await shot('p9d-pop-settled.png');

  // 7) Removal from any covered tile: the picnic table's far corner takes the whole table; undo restores it.
  const removed = await ev(`const r = window.__tileLab.remove(26, 7); return { r, anchor: window.__tileLab.objectInfo(23, 4), census: window.__tileLab.census().objects };`);
  check('removing the far corner tile (26,7) removes the whole picnic table', removed.r === 'picnic_table' && removed.anchor === null && removed.census.picnic_table === 1,
    JSON.stringify(removed));
  await settle();
  await ev(`window.__tileLab.setCamera('top'); window.__tileLab.setFootprintOverlay(true);`);
  await shot('p10-removed-from-corner.png');
  await ev(`${T}.getState().undo();`);
  await settle();
  const back = await ev(`return window.__tileLab.objectInfo(26, 7);`);
  check('undo puts it back with the same anchor', back?.id === 'picnic_table' && back.anchor.lx === 23 && back.anchor.lz === 4, JSON.stringify(back?.anchor));
  return { step: 5, ...log };
}

// ── Step 6: ground transitions ────────────────────────────────────────────
async function runTransitionStep() {
  // Build a showcase covering:
  // 1) Grass meadow base (lx 2..29, lz 2..28) with bare floor margin around it
  // 2) Concrete plaza (lx 4..11, lz 4..10) with an L-shaped cutout (inner corner!) at lx 9..11, lz 8..10
  // 3) Paving patio (lx 12..19, lz 4..10) meeting concrete (concrete > paving) AND grass (paving > grass)
  // 4) Curved/stepped dirt_path winding from paving (lx 15..16, lz 11..14) → diagonal bend → (lx 8..14, lz 15..17) → (lx 5..8, lz 18..24)
  // 5) Pairwise border strip at bottom-right (lx 17..28, lz 18..25): concrete | paving | dirt_path | grass | bare
  await ev(`
    const placeRect = (x0, z0, x1, z1, id) => {
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) window.__tileLab.place(x, z, id, 0);
    };
    // 1. Grass meadow
    placeRect(2, 2, 29, 27, 'grass');
    // 2. Concrete L-plaza (cutout at 9..11, 8..10 stays grass so inner corner at (8,7) is tested)
    placeRect(4, 4, 11, 10, 'concrete');
    placeRect(9, 8, 11, 10, 'grass');
    // 3. Paving courtyard adjoining concrete on the west (lx=12 meets lx=11 concrete)
    placeRect(12, 4, 19, 10, 'paving');
    // 4. Stepped curved dirt_path from paving south into the meadow
    placeRect(15, 11, 16, 14, 'dirt_path');
    placeRect(13, 13, 15, 15, 'dirt_path');
    placeRect(10, 15, 13, 17, 'dirt_path');
    placeRect(7, 17, 10, 19, 'dirt_path');
    placeRect(6, 20, 8, 24, 'dirt_path');
    // 5. All pairwise borders row (concrete | paving | dirt_path | grass) + concrete|dirt_path + concrete|grass
    placeRect(17, 18, 19, 21, 'concrete');
    placeRect(20, 18, 22, 21, 'paving');
    placeRect(23, 18, 25, 21, 'dirt_path');
    placeRect(26, 18, 28, 21, 'grass');
    // concrete directly next to dirt_path below
    placeRect(17, 22, 19, 24, 'dirt_path');
  `);
  await settle();
  // Move avatar off to the far north-east corner so it never intrudes into transition close-ups
  await ev(`window.__tileLab.warp(28, 3, 0);`);
  await frames(10);

  // 1) Precedence & exposed edge checks on pairwise borders
  const checks = await ev(`return {
    concreteCenter: window.__tileLab.groundInfo(6, 6),
    concreteEastVsPaving: window.__tileLab.groundInfo(11, 5),
    pavingWestVsConcrete: window.__tileLab.groundInfo(12, 5),
    concreteOuterNW: window.__tileLab.groundInfo(4, 4),
    concreteInnerSE: window.__tileLab.groundInfo(8, 7),
    pavingSouthVsDirt: window.__tileLab.groundInfo(15, 10),
    dirtNorthVsPaving: window.__tileLab.groundInfo(15, 11),
    dirtEastVsGrass: window.__tileLab.groundInfo(16, 12),
    grassWestVsDirt: window.__tileLab.groundInfo(17, 12),
    grassOuterNW: window.__tileLab.groundInfo(2, 2),
    concreteVsDirt: window.__tileLab.groundInfo(18, 21),
    dirtBelowConcrete: window.__tileLab.groundInfo(18, 22),
    batches: window.__tileLab.batchStats(),
  };`);

  check('concrete interior tile has 0 exposed edges', checks.concreteCenter?.edgeMask === 0, JSON.stringify(checks.concreteCenter));
  check('concrete (P4) wins east border over paving (P3), paving has 0 west edge',
    (checks.concreteEastVsPaving.edgeMask & 2) === 2 && (checks.pavingWestVsConcrete.edgeMask & 8) === 0,
    `c:${checks.concreteEastVsPaving.edgeMask} p:${checks.pavingWestVsConcrete.edgeMask}`);
  check('concrete outer NW corner (4,4) has N+W edges & NW outer corner',
    checks.concreteOuterNW.edgeMask === 9 && checks.concreteOuterNW.outerMask === 8,
    JSON.stringify(checks.concreteOuterNW));
  check('concrete L-bend inner corner (8,7) detects SE inner corner',
    (checks.concreteInnerSE.innerMask & 2) === 2,
    JSON.stringify(checks.concreteInnerSE));
  check('paving (P3) wins south border over dirt_path (P2)',
    (checks.pavingSouthVsDirt.edgeMask & 4) === 4 && (checks.dirtNorthVsPaving.edgeMask & 1) === 0,
    `p:${checks.pavingSouthVsDirt.edgeMask} d:${checks.dirtNorthVsPaving.edgeMask}`);
  check('dirt_path (P2) wins east border over grass (P1)',
    (checks.dirtEastVsGrass.edgeMask & 2) === 2 && (checks.grassWestVsDirt.edgeMask & 8) === 0,
    `d:${checks.dirtEastVsGrass.edgeMask} g:${checks.grassWestVsDirt.edgeMask}`);
  check('grass (P1) exposes N+W edges & NW outer corner against bare floor',
    checks.grassOuterNW.edgeMask === 9 && checks.grassOuterNW.outerMask === 8,
    JSON.stringify(checks.grassOuterNW));
  check('strict micro-height offsets prevent z-fighting across all 4 tiers & y=0',
    checks.grassOuterNW.tileLiftFt > 0 &&
    checks.dirtEastVsGrass.tileLiftFt > checks.grassOuterNW.tileLiftFt &&
    checks.pavingWestVsConcrete.tileLiftFt > checks.dirtEastVsGrass.tileLiftFt &&
    checks.concreteCenter.tileLiftFt > checks.pavingWestVsConcrete.tileLiftFt &&
    checks.concreteCenter.trimLiftFt > checks.concreteCenter.tileLiftFt,
    `y: g=${checks.grassOuterNW.tileLiftFt} d=${checks.dirtEastVsGrass.tileLiftFt} p=${checks.pavingWestVsConcrete.tileLiftFt} c=${checks.concreteCenter.tileLiftFt} trim=${checks.concreteCenter.trimLiftFt}`);
  check('instanced batch count stays flat (<= 16 batches for all 4 ground materials + edges/corners)',
    checks.batches.batchCount <= 16,
    `${checks.batches.batchCount} batches: ${Object.keys(checks.batches.batches).join(', ')}`);

  // Shots: top-down (clean + with transition overlay), iso, and eye-level close-ups of plaza, curve & pairwise borders
  await ev(`window.__tileLab.setShowGrid(false); window.__tileLab.setCamera('top'); window.__tileLab.setTopHeight(44);`);
  await shot('t1-top-down-clean.png');
  await ev(`window.__tileLab.setTransitionOverlay(true);`);
  await shot('t1b-top-down-overlay.png');
  await ev(`window.__tileLab.setTransitionOverlay(false); window.__tileLab.setCamera('iso');`);
  await shot('t2-iso.png');
  // Eye-level close-up of concrete L-bend & paving plaza border
  await ev(`window.__tileLab.setShot([13.5, 2.2, 14.5], [10, 0.1, 7]);`);
  await shot('t3-eye-plaza-lbend.png');
  // Eye-level close-up of curved dirt path meeting grass & paving
  await ev(`window.__tileLab.setShot([14.5, 2.0, 22.5], [10.5, 0.08, 16]);`);
  await shot('t4-eye-dirt-curve.png');
  // Eye-level close-up of all 4 pairwise borders (concrete | paving | dirt_path | grass)
  await ev(`window.__tileLab.setShot([22.5, 2.4, 27.5], [22.5, 0.08, 20.5]);`);
  await shot('t5-eye-pairwise-borders.png');

  return { step: 6, checks };
}

// ── Step 7: placement feel ────────────────────────────────────────────────
async function runPlacementFeelStep() {
  // 1) Default aim mode check: fresh store defaults to cursor aim (12 ft reach) in Avatar view, architect in Architect view.
  const defAim = await ev(`const st = ${T}.getState(); return { aimSource: st.aimSource, reachFt: st.reachFt };`);
  check('default Builder Mode aim is cursor (12 ft reach)', defAim.aimSource === 'cursor' && defAim.reachFt === 12, JSON.stringify(defAim));

  // Build a test pad: bare floor | grass | concrete plaza + a bench & picnic_table to test hover plate over occupied tiles.
  await ev(`
    for (let z = 10; z <= 18; z++) {
      for (let x = 10; x <= 14; x++) window.__tileLab.place(x, z, 'grass', 0);
      for (let x = 15; x <= 20; x++) window.__tileLab.place(x, z, 'concrete', 0);
    }
    window.__tileLab.place(12, 12, 'bench', 0);
    window.__tileLab.place(17, 13, 'picnic_table', 0);
  `);
  await settle();

  // 2) Avatar feet height on bare floor vs grass vs concrete
  await ev(`window.__tileLab.setCamera('follow'); window.__tileLab.warp(16, 21, 0);`);
  await frames(20);
  const yBare = await ev(`return window.__tileLab.playerTile().y;`);
  await ev(`window.__tileLab.warp(12, 17, 0);`);
  await frames(20);
  const yGrass = await ev(`return window.__tileLab.playerTile().y;`);
  await ev(`window.__tileLab.warp(17, 18, 0);`);
  await frames(20);
  const yConcrete = await ev(`return window.__tileLab.playerTile().y;`);

  check('avatar feet sit at y = 0 on bare floor', Math.abs(yBare) < 0.005, `yBare=${yBare.toFixed(4)}`);
  check('avatar feet rise cleanly to top of grass tile (~0.070 ft)', Math.abs(yGrass - 0.07) < 0.006, `yGrass=${yGrass.toFixed(4)}`);
  check('avatar feet rise cleanly to top of concrete tile (~0.082 ft)', Math.abs(yConcrete - 0.082) < 0.006, `yConcrete=${yConcrete.toFixed(4)}`);

  // Close-up shot of avatar boots standing flush on top of concrete tile (zero sinking)
  await ev(`window.__tileLab.setCamera('close');`);
  await shot('f1-feet-on-concrete.png');

  // 3) Hover plate + see-through outline visible over an already-occupied picnic table & bench
  await ev(`window.__tileLab.setCamera('follow'); window.__tileLab.setView('architect'); window.__tileLab.selectAsset('bench'); window.__tileLab.setRotation(0);`);
  await frames(15);
  const ptScreen = await ev(`return window.__tileLab.screenOf(17, 13);`);
  await page.mouse.move(ptScreen.x, ptScreen.y);
  await frames(10);
  const gOccupied = await ev(`return window.__tileLab.ghost();`);
  check('hover plate + see-through outline stay visible over occupied picnic table',
    gOccupied.visible && gOccupied.tint === 'red' && gOccupied.reason === 'occupied' && gOccupied.outlineVisible === true,
    JSON.stringify(gOccupied));
  await shot('f2-hover-over-occupied.png');

  // 4) Ahead-aim ghost clearly visible even when framed behind the avatar
  await ev(`window.__tileLab.setView('avatar'); window.__tileLab.setAim('ahead'); window.__tileLab.selectAsset('lantern'); window.__tileLab.warp(15, 22, 0);`);
  await frames(20);
  const gAhead = await ev(`return window.__tileLab.ghost();`);
  check('ahead-aim ghost is visible with see-through outline in front of avatar',
    gAhead.visible && gAhead.tint === 'green' && gAhead.outlineVisible === true,
    JSON.stringify(gAhead));
  await shot('f3-ahead-ghost-visible.png');

  // 5) Default cursor aim in Avatar view with reach ring / green hover
  await ev(`window.__tileLab.setAim('cursor'); window.__tileLab.selectAsset('planter');`);
  await frames(10);
  const cScreen = await ev(`return window.__tileLab.screenOf(15, 19);`);
  await page.mouse.move(cScreen.x, cScreen.y);
  await frames(10);
  const gCursor = await ev(`return window.__tileLab.ghost();`);
  check('default cursor aim in Avatar view shows green ghost within 12 ft reach',
    gCursor.visible && gCursor.tint === 'green' && gCursor.outlineVisible === true,
    JSON.stringify(gCursor));
  await shot('f4-cursor-aim-default.png');

  return { step: 7, defAim, yBare, yGrass, yConcrete, gOccupied, gAhead, gCursor };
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

  const readout =
    step === 2
      ? await runPointerStep()
      : step === 4
      ? await runWallStep()
      : step === 5
      ? await runPropStep()
      : step === 6
      ? await runTransitionStep()
      : step === 7
      ? await runPlacementFeelStep()
      : await runGroundStep();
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
