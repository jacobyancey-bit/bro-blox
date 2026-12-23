// Bot scenario runner: drives the avatar through scripted JSON scenarios via window.__bot (?bot=1) + real keys.
// Usage: node scripts/bot/run-scenario.mjs <scenario.json|dir> [more...] [--out .work/bot] [--port 5198] [--headed]
//        [--gfx low|full] (low = FAST preset, no shadows, half-res canvas; scenario "gfx" overrides)
//        [--prod [--rebuild]] (production build in .work/bot/dist, public/ linked not copied; no HMR reloads mid-run)
//        [--rerun-failed] (only scenarios that failed last time in <out>/summary.json - the fix-wave loop)
//        Thermal guard: pauses new scenarios when hot, stops when critical (scripts/bot/thermal.mjs; needs LibreHardwareMonitor).
//        <out>/summary.json clusters failures by signature so one root-cause fix closes many scenarios.
//        [--parallel N] (N scenarios at once: one Vite server + one browser, a context per scenario) [--swiftshader] (CPU render)
// Scenario: { "id": "smoke", "url": "square=0,0", "steps": [ {"do": "...", ...}, ... ] }
// Coordinates: x,z absolute, or dx,dz relative to the avatar's start spot (reset by each teleport).
// Steps:  wait {frames|ms} · teleport {x,z,yaw?} · face {yaw} · faceToward {x,z} (turn before recording; walkTo's own turns are warps) · walkTo {x,z,tol?,timeoutMs?,run?} · press {key,ms?}
//         interact (E) · spawn {id,glb|url,x,z,rot?} · remove {id} · snap {name}
//         record (start per-frame sampling) · measure {name, bands?:{"move.jerk_rms":[lo,hi],...}} (stop + metrics)
//         assert {near:{x,z,r}} | {object:"regex",r} | {spawned:id,minSize?:[x,y,z],maxSize?:[x,y,z]} | {expr:"js -> bool"}
// Each scenario writes <out>/<id>/result.json + PNGs; prints PASS/FAIL per step and RESULT PASS|FAIL (exit 1 on fail).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { feelMetrics } from './feel-metrics.mjs';
import { startThermalGuard, LIMITS } from './thermal.mjs';

const root = fs.realpathSync.native(fileURLToPath(new URL('../..', import.meta.url))).replace(/\\/g, '/').replace(/\/$/, '');
const require = createRequire(root + '/package.json');
const { chromium } = require('playwright');

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; };
const flag = (k) => { const i = args.indexOf(k); if (i < 0) return false; args.splice(i, 1); return true; };
const OUT = opt('--out', root + '/.work/bot');
const PORT = Number(opt('--port', '5198'));
const HEADED = flag('--headed');
const SWIFT = flag('--swiftshader');
const PARALLEL = Math.max(1, Math.min(14, Number(opt('--parallel', '1')))); // leave 2 of 16 threads for the OS
const GFX = opt('--gfx', 'low'); // low (default: FAST preset, no shadows, half-res) | full; a scenario's "gfx" wins
const PROD = flag('--prod');      // serve a production build (built once into .work/bot/dist) instead of the dev server
const REBUILD = flag('--rebuild');
const RERUN_FAILED = flag('--rerun-failed'); // only the scenarios that failed in <out>/summary.json
let files = args.flatMap((a) => (fs.statSync(a).isDirectory() ? fs.readdirSync(a).filter((f) => f.endsWith('.json')).map((f) => path.join(a, f)) : [a]));
if (RERUN_FAILED) {
  const sp = path.join(OUT, 'summary.json');
  const failed = fs.existsSync(sp) ? new Set(JSON.parse(fs.readFileSync(sp, 'utf8')).scenarios.filter((x) => !x.pass).map((x) => path.resolve(x.file))) : new Set();
  files.splice(0, files.length, ...files.filter((f) => failed.has(path.resolve(f))));
  console.log(`rerun-failed: ${files.length} scenario(s) failed last time`);
  if (!files.length) process.exit(0);
}
if (!files.length) { console.error('usage: node scripts/bot/run-scenario.mjs <scenario.json|dir> [...] [--out dir] [--port n] [--parallel n] [--gfx low|full] [--prod [--rebuild]] [--swiftshader]'); process.exit(1); }

const VITE = root + '/node_modules/vite/bin/vite.js';
let srv;
if (PROD) {
  const dist = root + '/.work/bot/dist';
  if (REBUILD || !fs.existsSync(dist + '/index.html')) {
    console.log('building production bundle -> .work/bot/dist (public/ is linked, not copied)');
    const { build } = await import('file:///' + root + '/node_modules/vite/dist/node/index.js');
    await build({ root, logLevel: 'warn', build: { outDir: dist, emptyOutDir: true, copyPublicDir: false } });
    // junction each public/ entry into dist so ~1 GB of models is served in place (no admin rights needed)
    for (const e of fs.readdirSync(root + '/public')) {
      const target = path.join(root, 'public', e), link = path.join(dist, e);
      if (fs.existsSync(link)) continue;
      fs.statSync(target).isDirectory() ? fs.symlinkSync(target, link, 'junction') : fs.copyFileSync(target, link);
    }
  }
  srv = spawn(process.execPath, [VITE, 'preview', '--outDir', dist, '--port', String(PORT), '--strictPort'], { cwd: root, stdio: 'ignore' });
} else {
  srv = spawn(process.execPath, [VITE, '--port', String(PORT), '--strictPort'], { cwd: root, stdio: 'ignore' });
}
// always stop the server we started, even on a crash or Ctrl+C
const stopSrv = () => { try { srv.kill(); } catch {} };
process.on('exit', stopSrv);
process.on('SIGINT', () => { stopSrv(); process.exit(130); });
const base = `http://localhost:${PORT}`;
for (let i = 0; i < 150; i++) { try { if ((await fetch(base)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 400)); }
// GPU by default (d3d11 ANGLE on the real card); --swiftshader forces CPU rendering (slow, but works with no GPU).
const NO_THROTTLE = ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'];
const GL_ARGS = SWIFT ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
  : ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'];
const browser = await chromium.launch({ headless: !HEADED, args: [...GL_ARGS, ...NO_THROTTLE] });
{ // report the renderer once so a silent fallback to software rendering is visible
  const pg = await browser.newPage();
  const r = await pg.evaluate(() => { const gl = document.createElement('canvas').getContext('webgl2'); const e = gl?.getExtension('WEBGL_debug_renderer_info'); return gl ? gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER) : 'no webgl2'; });
  console.log(`renderer: ${r}${/swiftshader/i.test(r) && !SWIFT ? '  (WARNING: GPU unavailable, fell back to software)' : ''}`);
  await pg.close();
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
let allPass = true;

async function runOne(file) {
  const sc = JSON.parse(fs.readFileSync(file, 'utf8'));
  const id = sc.id || path.basename(file, '.json');
  const out = path.join(OUT, id);
  fs.mkdirSync(out, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 200)); });
  const ev = (body) => page.evaluate(`(async () => { ${body}\n})()`);
  const frames = (n) => ev(`for (let i = 0; i < ${n}; i++) await new Promise((r) => requestAnimationFrame(r));`);
  const st = () => ev('return window.__bot.state();');
  const results = [];
  const metrics = {};
  let pass = true;
  const record = (i, step, ok, detail = '', extra = {}) => {
    if (!ok) pass = false;
    results.push({ i, do: step.do, ok, detail, ...extra });
    console.log(`${ok ? 'PASS' : 'FAIL'} [${id} #${i}] ${step.do}${step.name ? ' ' + step.name : ''}${detail ? ' - ' + detail : ''}`);
  };

  // Steering is the player's: W walks along the camera (forward = (-sin camYaw, -cos camYaw), BuilderController),
  // A/D turn the camera (+/- yaw). To head along world angle h = atan2(dx, dz) the camera yaw must be h - PI.
  const cal = { model: 'W along camera, A/D turn' };
  const yawFor = (heading) => wrap(heading - Math.PI);

  async function walkTo(step) {
    const tol = step.tol ?? 1.5, deadline = Date.now() + (step.timeoutMs ?? 30000);
    let held = [], best = Infinity, bestAt = Date.now();
    const setKeys = async (keys) => {
      for (const k of held) if (!keys.includes(k)) await page.keyboard.up(k);
      for (const k of keys) if (!held.includes(k)) await page.keyboard.down(k);
      held = keys;
    };
    if (step.run) await page.keyboard.down('Shift');
    try {
      while (Date.now() < deadline) {
        const p = await st();
        const d = Math.hypot(step.x - p.x, step.z - p.z);
        if (d <= tol) return { ok: true, detail: `arrived d=${d.toFixed(2)}` };
        if (d < best - 0.25) { best = d; bestAt = Date.now(); }
        if (Date.now() - bestAt > 4000) return { ok: false, detail: `blocked at (${p.x.toFixed(1)},${p.z.toFixed(1)}) d=${d.toFixed(2)}` };
        const err = wrap(yawFor(Math.atan2(step.x - p.x, step.z - p.z)) - p.camYaw);
        const turn = err > 0.06 ? ['KeyA'] : err < -0.06 ? ['KeyD'] : [];
        // big heading error: turn in place first (no W) so the path does not spiral
        await setKeys(Math.abs(err) > 1.2 ? turn : ['KeyW', ...turn]);
        await sleep(60);
      }
      return { ok: false, detail: 'timeout' };
    } finally {
      await setKeys([]);
      if (step.run) await page.keyboard.up('Shift');
    }
  }

  try {
    await page.goto(`${base}/?bot=1&fresh=1&botgfx=${sc.gfx ?? GFX}${sc.url ? '&' + sc.url : ''}`, { waitUntil: 'commit', timeout: 240000 });
    // fresh=1 wipes the save and reloads once without it: wait for that second page before driving anything.
    await page.waitForURL((u) => !u.searchParams.has('fresh'), { timeout: 300000, waitUntil: 'commit' }).catch(() => {});
    await page.waitForFunction(() => !!window.__bot, null, { timeout: 300000 });
    await frames(30);
    const skip = page.getByText('Skip Demo', { exact: false });
    if (await skip.count()) { await skip.first().click(); await frames(20); }
    await page.mouse.click(640, 360).catch(() => {});
    let origin = await st();

    for (const [i, raw] of sc.steps.entries()) {
      // dx/dz (and near.dx/dz) are relative to where the avatar stood when the scenario started.
      const step = { ...raw };
      if (step.dx != null) step.x = origin.x + step.dx;
      if (step.dz != null) step.z = origin.z + step.dz;
      if (step.near && step.near.dx != null) step.near = { ...step.near, x: origin.x + step.near.dx, z: origin.z + step.near.dz };
      try {
        switch (step.do) {
          case 'wait': step.ms ? await sleep(step.ms) : await frames(step.frames ?? 30); record(i, step, true); break;
          case 'teleport': await ev(`window.__bot.teleport(${step.x}, ${step.z}${step.yaw != null ? ', ' + step.yaw : ''});`); await frames(20);
            { const p = await st(); const d = Math.hypot(p.x - step.x, p.z - step.z); origin = p; record(i, step, d < 1, `at (${p.x.toFixed(1)},${p.z.toFixed(1)})`); } break;
          case 'faceToward': {
            const p = await st();
            await ev(`window.__bot.face(${yawFor(Math.atan2(step.x - p.x, step.z - p.z))});`); await frames(20);
            record(i, step, true); break;
          }
          case 'face': await ev(`window.__bot.face(${step.yaw});`); await frames(10); record(i, step, true); break;
          case 'walkTo': { const r = await walkTo(step); record(i, step, r.ok, r.detail); break; }
          case 'press': await page.keyboard.down(step.key); await sleep(step.ms ?? 120); await page.keyboard.up(step.key); await frames(10); record(i, step, true, step.key); break;
          case 'interact': await page.keyboard.press('KeyE'); await frames(20); record(i, step, true); break;
          case 'spawn': {
            const url = step.url ?? `/models/phase12_vehicles/${step.glb}.glb`;
            const r = await ev(`return await window.__bot.spawn(${JSON.stringify(step.id)}, ${JSON.stringify(url)}, ${step.x}, ${step.z}, ${step.rot ?? 0});`);
            await frames(10);
            record(i, step, r.ok, r.ok ? `size ${r.size.map((v) => v.toFixed(2)).join('x')}` : r.error, { size: r.size }); break;
          }
          case 'record': await ev('window.__bot.recordStart();'); record(i, step, true); break;
          case 'measure': {
            const rows = await ev('return window.__bot.recordStop();');
            const m = feelMetrics(rows);
            metrics[step.name ?? `m${i}`] = m;
            const bad = Object.entries(step.bands ?? {}).filter(([k, [lo, hi]]) => {
              const v = k.split('.').reduce((o, p) => o?.[p], m); return v == null || v < lo || v > hi;
            }).map(([k]) => k);
            record(i, step, !m.error && !bad.length, m.error ?? (bad.length ? `out of band: ${bad.join(', ')}` : `jerk_rms ${m.move.jerk_rms}, cam ${m.camera.ang_vel_peak_dps} dps @ ${m.fps} fps`), { metrics: m });
            break;
          }
          case 'remove': record(i, step, await ev(`return window.__bot.remove(${JSON.stringify(step.id)});`)); break;
          case 'snap': await frames(10); await page.screenshot({ path: path.join(out, `${step.name}.png`) }); record(i, step, true, `${step.name}.png`); break;
          case 'assert': {
            if (step.near) {
              const p = await st(); const d = Math.hypot(p.x - step.near.x, p.z - step.near.z);
              record(i, step, d <= step.near.r, `d=${d.toFixed(2)} r=${step.near.r}`);
            } else if (step.object) {
              const objs = await ev(`return window.__bot.nearby(${step.r ?? 10}, undefined, undefined, 500);`);
              const re = new RegExp(step.object); const hit = objs.find((o) => re.test(o.name));
              record(i, step, !!hit, hit ? `${hit.name} at ${hit.dist.toFixed(2)}` : `no /${step.object}/ within ${step.r ?? 10}`);
            } else if (step.spawned) {
              const b = await ev(`return window.__bot.bounds(${JSON.stringify(step.spawned)});`);
              if (!b) { record(i, step, false, 'not spawned'); break; }
              const size = b.max.map((v, k) => v - b.min[k]);
              const okMin = !step.minSize || size.every((v, k) => v >= step.minSize[k]);
              const okMax = !step.maxSize || size.every((v, k) => v <= step.maxSize[k]);
              record(i, step, okMin && okMax, `size ${size.map((v) => v.toFixed(2)).join('x')}`, { size });
            } else if (step.expr) {
              const ok = await ev(`return !!(${step.expr});`); record(i, step, ok, step.expr);
            } else record(i, step, false, 'unknown assert');
            break;
          }
          default: record(i, step, false, 'unknown step');
        }
      } catch (e) { record(i, step, false, String(e.message ?? e).slice(0, 200)); if (step.critical !== false) break; }
    }
  } catch (e) { pass = false; results.push({ fatal: String(e.message ?? e) }); console.log(`FAIL [${id}] ${e.message ?? e}`); }

  const res = { id, file, pass, results, metrics, errors: errors.slice(0, 20), calibration: cal, at: new Date().toISOString() };
  fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(res, null, 1));
  console.log(`SCENARIO ${id} ${pass ? 'PASS' : 'FAIL'}`);
  if (!pass) allPass = false;
  await ctx.close();
  const fpsList = Object.values(metrics).map((m) => m.fps).filter(Boolean);
  summary.push({ id, file, pass, asset: sc.asset ?? null, factory: sc.factory ?? null,
    fps: fpsList.length ? Math.min(...fpsList) : null, fails: results.filter((r) => r.ok === false || r.fatal) });
  return pass;
}
const summary = [];

// Worker pool: PARALLEL scenarios in flight, each in its own browser context (own storage, own keyboard).
const queue = [...files];
const t0 = Date.now();
const guard = startThermalGuard((m) => console.log(m));
let stoppedHot = false;
await Promise.all(Array.from({ length: Math.min(PARALLEL, files.length) }, async () => {
  while (queue.length) {
    if (!(await guard.gate())) { stoppedHot = true; break; }
    await runOne(queue.shift());
  }
}));
guard.stop();
// fps watch (works with no sensor): a big drop late in the run vs early suggests thermal throttling
const fpsSeq = summary.map((x) => x.fps).filter(Boolean);
const early = fpsSeq.slice(0, Math.max(1, PARALLEL)), late = fpsSeq.slice(-Math.max(1, PARALLEL));
const avg = (a) => a.reduce((p, c) => p + c, 0) / a.length;
const fpsDrop = fpsSeq.length > 2 * PARALLEL ? 1 - avg(late) / avg(early) : 0;
if (fpsDrop > 0.25) console.log(`thermal: fps fell ${(fpsDrop * 100).toFixed(0)}% from the start of the run to the end - possible throttling; lower --parallel`);
// Failure clusters: same step type + same message shape (numbers masked) + same factory = probably one root cause.
const clusters = {};
for (const sc of summary) for (const f of sc.fails) {
  const sig = `${f.do ?? 'fatal'} | ${String(f.detail ?? f.fatal ?? '').replace(/-?\d+(\.\d+)?/g, '#').slice(0, 90)} | ${sc.factory ?? '-'}`;
  (clusters[sig] ??= { signature: sig, count: 0, scenarios: [] }).count++;
  if (!clusters[sig].scenarios.includes(sc.id)) clusters[sig].scenarios.push(sc.id);
}
const clusterList = Object.values(clusters).sort((a, b) => b.count - a.count);
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify({ at: new Date().toISOString(), parallel: PARALLEL,
  passed: summary.filter((x) => x.pass).length, failed: summary.filter((x) => !x.pass).length, stoppedHot,
  thermal: { sensor: guard.available, peak: guard.peak, limits: LIMITS, fpsDrop: Number(fpsDrop.toFixed(3)) },
  clusters: clusterList, scenarios: summary }, null, 1));
if (clusterList.length) {
  console.log(`failure clusters (fix the top one first - one cause, many scenarios):`);
  for (const c of clusterList.slice(0, 10)) console.log(`  ${String(c.count).padStart(3)}x  ${c.signature}  [${c.scenarios.slice(0, 5).join(', ')}${c.scenarios.length > 5 ? ', ...' : ''}]`);
}
if (guard.available) console.log(`thermal peak: cpu ${guard.peak.cpu ?? '?'} C, gpu ${guard.peak.gpu ?? '?'} C`);
if (stoppedHot) { console.log('RESULT STOPPED (thermal)'); process.exit(2); }
console.log(`ran ${files.length} scenario(s), parallel ${PARALLEL}, ${((Date.now() - t0) / 1000).toFixed(0)} s`);

await browser.close();
srv.kill();
console.log(`RESULT ${allPass ? 'PASS' : 'FAIL'}`);
process.exit(allPass ? 0 : 1);
