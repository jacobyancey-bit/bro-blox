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
//         product {id, glb, x,z, expect:{size:[x,y,z] ft (three axes), minY: ft above ground}, tol?} - load + size + grounding
//           check of one built product; screenshot only on failure; draw calls recorded (advisory)
//         click {text, exact?} · ui {name, idleMs?, bands?:{coverage:[lo,hi], controls:[lo,hi], text_chars:[lo,hi], small_targets:[lo,hi], low_contrast:[lo,hi]}}
//           interface gates: HUD share of the screen (elementFromPoint grid), visible controls, idle text, targets < 32 px, text below WCAG AA
//         assert {near:{x,z,r}} | {object:"regex",r} | {spawned:id,minSize?:[x,y,z],maxSize?:[x,y,z]} | {expr:"js -> bool", show?:"js (value printed)"}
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
          case 'product': {
            const url = step.url ?? `/models/phase12_vehicles/${step.glb ?? step.id}.glb`;
            const before = await ev('return window.__bot.stats();');
            const r = await ev(`return await window.__bot.spawn('p', ${JSON.stringify(url)}, ${step.x}, ${step.z}, 0);`);
            if (!r.ok) { record(i, step, false, `load failed: ${String(r.error).slice(0, 80)}`, { asset: step.id }); break; }
            await frames(4);
            const after = await ev('return window.__bot.stats();');
            const pr = await ev(`return window.__bot.parts('p');`);
            const b = pr.visual ?? (await ev(`return window.__bot.bounds('p');`));
            const g = await ev(`return window.__bot.ground(${step.x}, ${step.z});`);
            const size = b.max.map((v, k) => v - b.min[k]);
            const tol = step.tol ?? 0.03, bad = [];
            if (step.expect?.size) ['x', 'y', 'z'].forEach((ax, k) => {
              const e = step.expect.size[k]; if (e > 0.05 && Math.abs(size[k] - e) > Math.max(0.05, e * tol)) bad.push(`size ${ax} off`);
            });
            const minY = b.min[1] - g.y;
            if (step.expect?.minY != null && Math.abs(minY - step.expect.minY) > 0.1) bad.push(minY > step.expect.minY ? 'floats above ground' : 'sunk into ground');
            // collider fit: a collider sticking out past the visible mesh is an invisible wall (smaller is allowed:
            // trunk-only trees, walk-under canopies). Per side, in ft.
            let colOver = 0;
            if (pr.collider && pr.visual) for (let k = 0; k < 3; k++) colOver = Math.max(colOver, pr.collider.max[k] - pr.visual.max[k], pr.visual.min[k] - pr.collider.min[k]);
            const colTol = step.colliderTol ?? 1 / 12;
            if (colOver > colTol) bad.push('collider sticks out past mesh');
            const draws = Math.max(0, after.drawCalls - before.drawCalls);
            if (bad.length) await page.screenshot({ path: path.join(out, `${step.id}.png`) });
            await ev(`window.__bot.remove('p');`);
            record(i, { ...step, name: step.id }, !bad.length, bad.length ? `${bad.join(', ')} (got ${size.map((v) => v.toFixed(2)).join('x')}, minY ${minY.toFixed(2)}, collider over ${(colOver * 12).toFixed(1)} in)` : `ok, ~${draws} draws`,
              { asset: step.id, size, minY, draws, colliderOverIn: Number((colOver * 12).toFixed(2)) });
            break;
          }
          case 'ui': {
            if (step.idleMs) { await page.mouse.move(5, 5); await sleep(step.idleMs); }
            const m = await page.evaluate(() => {
              const W = innerWidth, H = innerHeight, canvas = document.querySelector('canvas');
              // 1. HUD coverage: share of a 64x36 grid whose top element is not the 3D canvas
              let hud = 0, n = 0;
              for (let gy = 0; gy < 36; gy++) for (let gx = 0; gx < 64; gx++) {
                const el = document.elementFromPoint((gx + 0.5) * W / 64, (gy + 0.5) * H / 36); n++;
                if (el && el !== canvas && !(canvas && el.contains(canvas)) && el !== document.body && el !== document.documentElement) {
                  const st = getComputedStyle(el);
                  if (st.pointerEvents !== 'none' || el.textContent.trim()) hud++;
                }
              }
              const visible = (el) => {
                const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.right < 0 || r.top > H || r.left > W) return false;
                for (let e = el; e && e !== document.body; e = e.parentElement) { const st = getComputedStyle(e); if (st.visibility === 'hidden' || st.display === 'none' || Number(st.opacity) < 0.05) return false; }
                return true;
              };
              // 2. visible controls and small targets (< 32 px either side - kid-sized minimum)
              // only controls the player can actually hit: centre hit-test lands on the control (not on an overlay above it)
              const hittable = (c) => { const r = c.getBoundingClientRect(); const el = document.elementFromPoint(Math.min(W - 1, Math.max(0, r.left + r.width / 2)), Math.min(H - 1, Math.max(0, r.top + r.height / 2))); return !!el && (el === c || c.contains(el)); };
              const ctrls = [...document.querySelectorAll('button, [role=button], a[href], input, select, textarea')].filter((c) => visible(c) && hittable(c));
              const small = ctrls.filter((c) => { const r = c.getBoundingClientRect(); return r.width < 32 || r.height < 32; });
              // 3. on-screen text (characters) and 4. WCAG AA contrast (4.5:1, 3:1 for >= 18.66 px bold / 24 px)
              // Any CSS colour (rgb, oklch, color-mix...) -> rgba through a 1x1 canvas; parsing digits misread oklch.
              const cv = document.createElement('canvas'); cv.width = cv.height = 1; const cx = cv.getContext('2d', { willReadFrequently: true }); const rgbCache = new Map();
              const toRgba = (c) => { if (rgbCache.has(c)) return rgbCache.get(c); let out = null; if (c && c !== 'transparent') { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; out = `rgba(${d[0]}, ${d[1]}, ${d[2]}, ${(d[3] / 255).toFixed(3)})`; } rgbCache.set(c, out); return out; };
              const lum = (c0) => { const c = toRgba(c0); if (!c) return null; const m = c.match(/[\d.]+/g); if (!m) return null; const [r, g, b] = m.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return { L: 0.2126 * r + 0.7152 * g + 0.0722 * b, a: m[3] == null ? 1 : Number(m[3]) }; };
              const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const l = lum(getComputedStyle(e).backgroundColor); if (l && l.a > 0.5) return l.L; } return null; };
              let chars = 0, low = 0; const lowEx = [];
              const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
              for (let t = walker.nextNode(); t; t = walker.nextNode()) {
                const txt = t.textContent.trim(); if (!txt || !t.parentElement || !visible(t.parentElement) || !hittable(t.parentElement)) continue; // text under an overlay is not on screen
                chars += txt.length;
                const st = getComputedStyle(t.parentElement), fg = lum(st.color), bg = bgOf(t.parentElement);
                if (!fg || bg == null) continue;
                const ratio = (Math.max(fg.L, bg) + 0.05) / (Math.min(fg.L, bg) + 0.05);
                const big = parseFloat(st.fontSize) >= 24 || (parseFloat(st.fontSize) >= 18.66 && Number(st.fontWeight) >= 700);
                if (ratio < (big ? 3 : 4.5)) { low++; if (lowEx.length < 5) lowEx.push(txt.slice(0, 30) + ' ' + ratio.toFixed(1)); }
              }
              return { coverage: hud / n, controls: ctrls.length, small_targets: small.length, text_chars: chars, low_contrast: low, low_examples: lowEx,
                       control_labels: ctrls.slice(0, 40).map((c) => (c.getAttribute('aria-label') || c.textContent || c.tagName).trim().slice(0, 24)) };
            });
            m.coverage = Number(m.coverage.toFixed(3));
            metrics[step.name ?? `ui${i}`] = m;
            await page.screenshot({ path: path.join(out, `ui_${step.name ?? i}.png`) });
            const bad = Object.entries(step.bands ?? {}).filter(([k, [lo, hi]]) => m[k] == null || m[k] < lo || m[k] > hi).map(([k]) => k);
            record(i, step, !bad.length, `coverage ${(m.coverage * 100).toFixed(0)}%, controls ${m.controls}, small ${m.small_targets}, text ${m.text_chars} ch, low-contrast ${m.low_contrast}${bad.length ? ' - out of band: ' + bad.join(', ') : ''}`, { ui: m });
            break;
          }
          case 'click': { // click a visible control by its text (mode switches, menus)
            const loc = page.getByText(step.text, { exact: !!step.exact }).first();
            const okc = (await loc.count()) > 0;
            if (okc) { await loc.click(); await frames(20); }
            record(i, step, okc, okc ? step.text : `no control "${step.text}"`); break;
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
              // `show`: a JS expression whose JSON value is printed in the detail (what the check saw).
              const shown = step.show ? ` -> ${JSON.stringify(await ev(`return (${step.show});`))}` : '';
              const ok = await ev(`return !!(${step.expr});`); record(i, step, ok, step.expr + shown);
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
  const sig = `${f.do ?? 'fatal'} | ${String(f.detail ?? f.fatal ?? '').replace(/\(got.*$/, '').replace(/-?\d+(\.\d+)?/g, '#').slice(0, 90)} | ${sc.factory ?? '-'}`;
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
