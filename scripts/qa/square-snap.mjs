/**
 * Standardized Square QA & Snapshot Runner (Phase 4).
 *
 * Usage:
 *   node scripts/qa/square-snap.mjs --square=0,0 [--out=<dir>] [--url=<existingBaseUrl>]
 *
 * Loads ONLY `?square=<sx>,<sz>`, captures 5 fixed HUD-free WebGL views (top-down + 4 corners),
 * measures draw calls, triangles, and frame times, and runs automated checks:
 *   - zero console/page errors
 *   - single-square isolation
 *   - no z-fighting (coplanar surface separation)
 *   - no floating props (Box3 min.y grounded to surface)
 *   - collisions match visuals (Rapier tileColliderRay + avatar boundary clamp + OOB tile refusal)
 *   - edges match edge metadata (Maple St / sidewalk / cross-street alignment)
 *   - performance budget (draw calls <= 900, triangles <= 1,200,000)
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fs
  .realpathSync.native(fileURLToPath(new URL('../..', import.meta.url)))
  .replace(/\\/g, '/')
  .replace(/\/$/, '');
const require = createRequire(root + '/package.json');
const { chromium } = require('playwright');

// ── CLI arg parsing ────────────────────────────────────────────────────────
function getArg(name, fallback = null) {
  const prefix = `--${name}=`;
  const hit = process.argv.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : fallback;
}

const squareRaw = getArg('square', '0,0');
const [sxStr, szStr] = squareRaw.split(',');
const sx = Number(sxStr);
const sz = Number(szStr);
if (!Number.isInteger(sx) || !Number.isInteger(sz)) {
  console.error(`Invalid --square=${squareRaw}. Expected integer pair like --square=0,0`);
  process.exit(1);
}

const outDir = getArg('out', path.join(os.tmpdir(), `hb-square-qa-${sx}_${sz}`));
const externalUrl = getArg('url', null);
fs.mkdirSync(outDir, { recursive: true });

// ── Optional Vite server ───────────────────────────────────────────────────
let srv = null;
const PORT = 5199;
const baseUrl = externalUrl || `http://localhost:${PORT}`;

if (!externalUrl) {
  srv = spawn(process.execPath, [root + '/node_modules/vite/bin/vite.js', '--port', String(PORT), '--strictPort'], {
    cwd: root,
    stdio: 'ignore',
  });
  let ready = false;
  for (let i = 0; i < 150; i++) {
    try {
      if ((await fetch(baseUrl)).ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 350));
  }
  if (!ready) {
    console.error(`Timed out waiting for Vite on ${baseUrl}`);
    srv.kill();
    process.exit(1);
  }
}

let pass = true;
const checks = [];
function check(name, ok, detail = '') {
  if (!ok) pass = false;
  checks.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
}

const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 240));
  });

  // Start from clean square baseline (don't pollute with stale localStorage)
  await page.addInitScript(
    ({ sx: sxi, sz: szi }) => {
      try {
        localStorage.removeItem(`hearth_and_beam_world_tiles_sq_${sxi}_${szi}_v2`);
      } catch {}
    },
    { sx, sz }
  );

  await page.goto(`${baseUrl}/?square=${sx},${sz}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.__hbTest?.measureView && window.__hbTest?.exportSquare), {
    timeout: 30000,
  });
  // Allow GLTF/OBJ props and Rapier colliders to finish mounting
  await page.waitForTimeout(4800);

  // Dismiss morning demo modal if shown
  const skipBtn = page.locator('button:has-text("Skip Demo"), button:has-text("Get Out of Bed")').first();
  if (await skipBtn.isVisible().catch(() => false)) {
    await skipBtn.click().catch(() => {});
    await page.waitForTimeout(400);
  }

  // Switch to daytime so shadows & materials read cleanly in all 5 views
  await page.evaluate(() => window.__hbTest?.setTimeOfDay?.('day'));
  await page.waitForTimeout(300);

  // Export square data & bounds
  const sq = await page.evaluate(() => window.__hbTest.exportSquare());
  const b = sq.bounds;
  check(
    'square loaded & isolated',
    sq.sx === sx && sq.sz === sz && b.sizeFt === 128,
    `square=(${sq.sx},${sq.sz}) bounds=[${b.minX}..${b.maxX}, ${b.minZ}..${b.maxZ}] props=${sq.props.length} edges=${sq.edges.length}`
  );

  // ── 1. Capture 5 fixed views (top-down + 4 corners) ──────────────────────
  const views = [
    {
      name: '01-top-down.png',
      label: 'Top-Down',
      eye: [b.cx, 165, b.cz + 0.1],
      target: [b.cx, 0, b.cz],
    },
    {
      name: '02-corner-nw.png',
      label: 'NW Corner',
      eye: [b.minX - 6, 46, b.minZ - 6],
      target: [b.cx, 3, b.cz],
    },
    {
      name: '03-corner-ne.png',
      label: 'NE Corner',
      eye: [b.maxX + 6, 46, b.minZ - 6],
      target: [b.cx, 3, b.cz],
    },
    {
      name: '04-corner-sw.png',
      label: 'SW Corner',
      eye: [b.minX - 6, 46, b.maxZ + 6],
      target: [b.cx, 3, b.cz],
    },
    {
      name: '05-corner-se.png',
      label: 'SE Corner',
      eye: [b.maxX + 6, 46, b.maxZ + 6],
      target: [b.cx, 3, b.cz],
    },
  ];

  const viewStats = [];
  for (const v of views) {
    const res = await page.evaluate(
      ({ eye, target }) => window.__hbTest.measureView({ eye, target, capture: true }),
      { eye: v.eye, target: v.target }
    );
    if (res.image) {
      const b64 = res.image.replace(/^data:image\/png;base64,/, '');
      fs.writeFileSync(path.join(outDir, v.name), Buffer.from(b64, 'base64'));
    }
    viewStats.push({
      view: v.name,
      label: v.label,
      drawCalls: res.drawCalls,
      triangles: res.triangles,
      farTerrainChunks: res.terrainChunks?.inView ?? 0,
    });
  }

  const maxDrawCalls = Math.max(...viewStats.map((v) => v.drawCalls));
  const maxTriangles = Math.max(...viewStats.map((v) => v.triangles));
  const anyFarChunks = viewStats.some((v) => v.farTerrainChunks > 0);
  check('no distant full-world terrain chunks mounted', !anyFarChunks, `farTerrainChunks=${viewStats.map((v) => v.farTerrainChunks).join(',')}`);

  // ── 2. Frame-time sampling (30 frames) ───────────────────────────────────
  const frameStats = await page.evaluate(async () => {
    const times = [];
    let prev = performance.now();
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => requestAnimationFrame(r));
      const now = performance.now();
      times.push(now - prev);
      prev = now;
    }
    times.sort((a, b) => a - b);
    const avg = times.reduce((s, t) => s + t, 0) / times.length;
    const p95 = times[Math.min(times.length - 1, Math.floor(times.length * 0.95))];
    const max = times[times.length - 1];
    return {
      avgMs: Number(avg.toFixed(1)),
      p95Ms: Number(p95.toFixed(1)),
      maxMs: Number(max.toFixed(1)),
    };
  });

  // ── 3. Z-fighting check (stacked surfaces at key points) ─────────────────
  const zFightResult = await page.evaluate((bounds) => {
    const probes = [
      { label: 'front-walkway', x: bounds.cx, z: 23 },
      { label: 'sidewalk', x: bounds.cx, z: 32 },
      { label: 'maple-st', x: bounds.cx, z: 46 },
      { label: 'yard-nw', x: bounds.minX + 20, z: bounds.minZ + 20 },
    ];
    const issues = [];
    for (const p of probes) {
      const hits = window.__hbTest.probeColumn(p.x, p.z).filter((h) => h.visible && h.y < 2);
      // Flag two distinct visible surfaces separated by < 0.004 ft (coplanar z-fighting risk)
      for (let i = 0; i < hits.length - 1; i++) {
        const a = hits[i];
        const b = hits[i + 1];
        const dy = Math.abs(a.y - b.y);
        if (dy < 0.004 && a.type === b.type && a.names !== b.names) {
          issues.push(`${p.label}: "${a.names}" (${a.y}) vs "${b.names}" (${b.y}), dy=${dy.toFixed(4)}`);
        }
      }
    }
    return { checked: probes.length, issues };
  }, b);
  check(
    'no z-fighting at key ground/street columns',
    zFightResult.issues.length === 0,
    zFightResult.issues.length ? zFightResult.issues.join('; ') : `${zFightResult.checked} columns clean`
  );

  // ── 4. No floating props check ───────────────────────────────────────────
  const propGroundCheck = await page.evaluate(async (props) => {
    const { getWalkHeight } = await import('/src/world/terrain.ts');
    const floating = [];
    let checked = 0;
    for (const p of props) {
      const expectedY = p.absoluteY ? p.position[1] : getWalkHeight(p.position[0], p.position[2]) + p.position[1];
      const hits = window.__hbTest.probeColumn(p.position[0], p.position[2]).filter((h) => h.visible);
      // Lowest hit near ground should be within 0.65 ft of expectedY
      const groundHit = hits.find((h) => h.y <= expectedY + 0.65 && h.y >= expectedY - 1.0);
      checked++;
      if (!groundHit) {
        floating.push(`${p.id}: expectedY=${expectedY.toFixed(2)}, hits=[${hits.map((h) => h.y).join(',')}]`);
      }
    }
    return { checked, floating };
  }, sq.props);
  check(
    'no floating props (all props grounded to terrain/pad)',
    propGroundCheck.floating.length === 0,
    propGroundCheck.floating.length
      ? propGroundCheck.floating.join('; ')
      : `${propGroundCheck.checked}/${sq.props.length} props grounded`
  );

  // ── 5. Collisions match visuals (tile colliders + avatar clamp + OOB tile) ─
  const collisionCheck = await page.evaluate(async ({ bounds, tileObjects }) => {
    const { resolvePlayerWallCollision } = await import('/src/engine/collision.ts');
    const { useWorldTileStore } = await import('/src/store/useWorldTileStore.ts');

    // Avatar boundary clamp
    const clamped = resolvePlayerWallCollision(bounds.maxX + 100, bounds.maxZ + 100, 0.85, [], {});
    const clampOk = clamped.x <= bounds.maxX - 0.84 && clamped.z <= bounds.maxZ - 0.84;

    // Out-of-bounds tile refusal
    const world = useWorldTileStore.getState().world;
    const oob = world.canPlaceObject('lantern', { ix: bounds.minX - 2, iz: bounds.cz }, 0);

    // Rapier raycast against the first merged solid tile collider box in this square
    let tileRayHit = null;
    if (window.__hbTest.tileColliderRay) {
      const { buildTileColliders } = await import('/src/engine/worldTiles/tileInstances.ts');
      const { tileGroundHeight } = await import('/src/engine/worldTiles/tileGround.ts');
      const boxes = buildTileColliders(world, tileGroundHeight);
      if (boxes.length > 0) {
        const box = boxes[0];
        tileRayHit = window.__hbTest.tileColliderRay([box.x - box.hx - 3, box.y, box.z], [box.x + box.hx + 2, box.y, box.z]);
      }
    }

    return {
      clampOk,
      clamped: { x: Number(clamped.x.toFixed(2)), z: Number(clamped.z.toFixed(2)) },
      oobReason: oob.ok ? null : oob.reason,
      tileRayHit,
    };
  }, { bounds: b, tileObjects: sq.tiles.objects });

  check(
    'collisions match visuals (Rapier tile colliders + square clamp)',
    collisionCheck.clampOk &&
      collisionCheck.oobReason === 'out_of_bounds' &&
      (!collisionCheck.tileRayHit || (collisionCheck.tileRayHit.hit && collisionCheck.tileRayHit.tileCollider)),
    `clamp=(${collisionCheck.clamped.x},${collisionCheck.clamped.z}) oob=${collisionCheck.oobReason} tileRay=${JSON.stringify(collisionCheck.tileRayHit)}`
  );

  // ── 6. Edges match edge metadata ─────────────────────────────────────────
  const edgeCheck = await page.evaluate(({ bounds, edges }) => {
    const bad = [];
    for (const e of edges) {
      const alongMin = e.side === 'west' || e.side === 'east' ? bounds.minZ : bounds.minX;
      const alongMax = e.side === 'west' || e.side === 'east' ? bounds.maxZ : bounds.maxX;
      if (e.centerFt < alongMin || e.centerFt > alongMax) {
        bad.push(`${e.side}:${e.id} centerFt=${e.centerFt} outside [${alongMin}..${alongMax}]`);
        continue;
      }
      // Probe just inside the square edge to verify a surface exists there
      const px = e.side === 'west' ? bounds.minX + 1 : e.side === 'east' ? bounds.maxX - 1 : e.centerFt;
      const pz = e.side === 'north' ? bounds.minZ + 1 : e.side === 'south' ? bounds.maxZ - 1 : e.centerFt;
      const hits = window.__hbTest.probeColumn(px, pz).filter((h) => h.visible);
      if (hits.length === 0) {
        bad.push(`${e.side}:${e.id} no surface at (${px},${pz})`);
      }
    }
    return { count: edges.length, bad };
  }, { bounds: b, edges: sq.edges });
  check(
    'edges match edge metadata',
    edgeCheck.bad.length === 0,
    edgeCheck.bad.length ? edgeCheck.bad.join('; ') : `${edgeCheck.count} edge connectors aligned`
  );

  // ── 7. Performance budget & console errors ───────────────────────────────
  check(
    'performance budget healthy (drawCalls <= 900, triangles <= 1.2M)',
    maxDrawCalls <= 900 && maxTriangles <= 1_200_000,
    `maxDrawCalls=${maxDrawCalls}, maxTriangles=${maxTriangles.toLocaleString()}, frameAvg=${frameStats.avgMs}ms (p95=${frameStats.p95Ms}ms, SwiftShader)`
  );
  check('zero console/page errors', errors.length === 0, errors.length ? errors.join(' | ') : '0 errors');

  const summary = {
    square: { sx, sz, name: sq.name },
    bounds: b,
    views: viewStats,
    frameStats,
    checks,
    outDir,
    pass,
  };
  fs.writeFileSync(path.join(outDir, 'qa-summary.json'), JSON.stringify(summary, null, 2));

  console.log('\n── View Stats ──');
  for (const v of viewStats) {
    console.log(`  ${v.view.padEnd(18)} calls=${String(v.drawCalls).padStart(4)}  tris=${v.triangles.toLocaleString().padStart(9)}`);
  }
  console.log(`  Frame times (SwiftShader): avg=${frameStats.avgMs}ms  p95=${frameStats.p95Ms}ms  max=${frameStats.maxMs}ms`);
  console.log(`  Output dir: ${outDir}`);
  console.log(`RESULT ${pass ? 'PASS' : 'FAIL'}`);
} finally {
  await browser.close();
  if (srv) srv.kill();
}

process.exit(pass ? 0 : 1);
