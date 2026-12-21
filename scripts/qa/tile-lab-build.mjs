// Tile Lab build demo: the avatar builds a square, demolishes it, and rebuilds it, with real mouse input.
// Usage: node scripts/qa/tile-lab-build.mjs <outDir>
// Opens /?tile-lab (Vite on port 5199), Avatar view with cursor aim (reach 16 ft), and:
//   1. Rectangle-fills an 8 × 8 ft concrete pad (press, drag, release)
//   2. Paints a 3-wide grass band across it with the brush (one held stroke)
//   3. Rectangle-outlines a 10 × 10 wood fence around it
//   4. Demolishes everything with one rectangle in Demolish mode
//   5. Rebuilds 1–3 and checks the result matches the first build
// Every action checks the tiles (census), that it is ONE undo step, and the sounds it played
// (asset, sample bank, ripple size, sample vs synth). Saves build-demo.webm (video of the whole run),
// b*.png stills and build-report.json. Prints PASS/FAIL per check and RESULT PASS|FAIL, exit 1 on fail.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const root = fs.realpathSync.native(fileURLToPath(new URL('../..', import.meta.url))).replace(/\\/g, '/').replace(/\/$/, '');
const require = createRequire(root + '/package.json');
const { chromium } = require('playwright');
const out = process.argv[2];
if (!out) { console.error('usage: node scripts/qa/tile-lab-build.mjs <outDir>'); process.exit(1); }
fs.mkdirSync(out, { recursive: true });
const PORT = 5199;
const srv = spawn(process.execPath, [root + '/node_modules/vite/bin/vite.js', '--port', String(PORT), '--strictPort'], { cwd: root, stdio: 'ignore' });
const base = `http://localhost:${PORT}`;
for (let i = 0; i < 150; i++) { try { if ((await fetch(base)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 400)); }
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const VIEW = { width: 1600, height: 900 };
const context = await browser.newContext({ viewport: VIEW, recordVideo: { dir: out, size: VIEW } });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 200)); });
const L = `(await import('/src/components/canvas/WorldTilesLayer.tsx'))`;
const ev = (body) => page.evaluate(`(async () => { ${body} })()`);
let pass = true;
const check = (name, ok, detail = '') => { if (!ok) pass = false; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); };
const frames = (n) => ev(`for (let i = 0; i < ${n}; i++) await new Promise((r) => requestAnimationFrame(r));`);
const settle = () => ev(`const { tilePops, tileDust } = ${L}; const t0 = performance.now();
  while ((tilePops.activeCount > 0 || tileDust.aliveCount > 0) && performance.now() - t0 < 30000) await new Promise((r) => requestAnimationFrame(r));
  await new Promise((r) => setTimeout(r, 800));`); // let the sound ripple finish too
const shot = async (name) => { await frames(3); await page.screenshot({ path: path.join(out, name) }); };
const lab = (expr) => ev(`return window.__tileLab.${expr};`);
const screen = async (lx, lz) => {
  const s = await lab(`screenOf(${lx}, ${lz})`);
  if (!s) throw new Error(`tile ${lx},${lz} is off screen`);
  return s;
};
/** Real mouse drag from tile a to tile b (press, move in steps, release). */
const drag = async (a, b, steps = 14) => {
  const sa = await screen(...a);
  const sb = await screen(...b);
  await page.mouse.move(sa.x, sa.y);
  await frames(6);
  await page.mouse.down();
  await frames(3);
  await page.mouse.move(sb.x, sb.y, { steps });
  await frames(8);
  await page.mouse.up();
};
const report = { actions: [] };

/** Runs one build action and checks census, undo steps and the sounds it made. */
async function action(name, run, expect) {
  const before = await lab('census()');
  const sfxFrom = (await lab('sfx()')).next;
  await run();
  await frames(3);
  if (expect.waveShot) await shot(expect.waveShot);
  await settle();
  const after = await lab('census()');
  const sfx = (await lab(`sfx(${sfxFrom})`)).records;
  report.actions.push({ name, before, after, sfx });
  check(`${name}: tiles`, expect.census(after), JSON.stringify({ ground: after.ground, walls: after.walls }));
  check(`${name}: one undo step`, after.undoSteps === before.undoSteps + 1, `${before.undoSteps} → ${after.undoSteps}`);
  for (const [assetId, act, minHits] of expect.sounds) {
    const hits = sfx.filter((r) => r.assetId === assetId && r.action === act);
    const banks = [...new Set(hits.map((h) => h.bank))].join(',');
    const outputs = [...new Set(hits.map((h) => h.output))].join(',');
    check(`${name}: ${assetId} ${act} sound`, hits.length >= minHits, `${hits.length} hits · ${banks || '—'} · ${outputs || '—'}`);
  }
  if (expect.stroke) checkStroke(name, sfx, expect.stroke);
  if (expect.shot) await shot(expect.shot);
  return after;
}

/**
 * A brush stroke must sound calm: exactly one lead hit first, then only quiet ticks, never closer
 * together than the tick gap, and far fewer sounds than dabs.
 */
function checkStroke(name, sfx, { assetId, action: act, maxSounds }) {
  const s = sfx.filter((r) => r.assetId === assetId && r.action === act);
  const leads = s.filter((r) => r.style === 'lead');
  const ticks = s.filter((r) => r.style === 'tick');
  const hits = s.filter((r) => r.style === 'hit');
  check(`${name}: one lead hit, first`, leads.length === 1 && s[0]?.style === 'lead', `${leads.length} lead · first=${s[0]?.style}`);
  check(`${name}: no full ripple hits`, hits.length === 0, `${hits.length} full hits`);
  const gaps = ticks.map((r, i) => r.t - (i ? ticks[i - 1].t : leads[0]?.t ?? r.t));
  const minGap = gaps.length ? Math.min(...gaps) : Infinity;
  check(`${name}: ticks rate-limited (>= 65 ms)`, minGap >= 64, `${ticks.length} ticks · min gap ${Math.round(minGap)} ms`);
  const tickVol = ticks.length ? Math.max(...ticks.map((r) => r.volume)) : 0;
  check(`${name}: ticks much softer than the lead`, !ticks.length || tickVol <= leads[0].volume * 0.45, `lead ${leads[0]?.volume.toFixed(2)} · tick ${tickVol.toFixed(2)}`);
  check(`${name}: calm (<= ${maxSounds} sounds)`, s.length <= maxSounds, `${s.length} sounds`);
}

const PAD = [[12, 13], [19, 6]]; // 8 × 8 concrete pad (lab tiles), in front of the avatar on (16, 18)
const BAND = [[13, 11], [18, 11]]; // brush 3 sweep → rows 10–12, x 12–19
const FENCE = [[11, 14], [20, 5]]; // 10 × 10 outline around the pad
const built = (c) => c.ground.concrete === 40 && c.ground.grass === 24 && c.walls.fence_wood === 36;

async function buildSquare(round) {
  const r = round === 1 ? 'b' : 'r';
  await ev(`window.__tileLab.setDemolish(false); window.__tileLab.setTool('rect'); window.__tileLab.selectAsset('concrete');`);
  await action(`${round === 1 ? 'build' : 'rebuild'} concrete pad (rectangle 8×8)`, () => drag(...PAD), {
    census: (c) => c.ground.concrete === 64,
    sounds: [['concrete', 'place', 8]],
    waveShot: round === 1 ? `${r}1a-concrete-wave.png` : undefined,
    shot: `${r}1-concrete-pad.png`,
  });
  await ev(`window.__tileLab.setTool('brush'); window.__tileLab.setBrush(3); window.__tileLab.selectAsset('grass');`);
  await action(`${round === 1 ? 'build' : 'rebuild'} grass band (brush 3, one stroke)`, () => drag(...BAND, 20), {
    census: (c) => c.ground.grass === 24 && c.ground.concrete === 40,
    sounds: [['grass', 'place', 1]],
    stroke: { assetId: 'grass', action: 'place', maxSounds: 12 },
    shot: `${r}2-grass-band.png`,
  });
  await ev(`window.__tileLab.setTool('rect'); window.__tileLab.selectAsset('fence_wood');`);
  await action(`${round === 1 ? 'build' : 'rebuild'} fence outline (rectangle 10×10)`, () => drag(...FENCE), {
    census: built,
    sounds: [['fence_wood', 'place', 6]],
    shot: `${r}3-fenced-square.png`,
  });
}

try {
  await page.goto(`${base}/?tile-lab`);
  await page.waitForFunction(() => typeof window.__tileLab?.place === 'function', null, { timeout: 180000 });
  await page.waitForFunction(() => { const p = window.__tileLab.playerTile(); return p.lx === 16 && p.lz === 18; }, null, { timeout: 60000 });
  await ev(`window.__tileLab.setStep(3); window.__tileLab.setView('avatar'); window.__tileLab.setAim('cursor'); window.__tileLab.setReach(16);`);
  await page.mouse.move(400, 450);
  await page.mouse.click(1440, 32); // a user gesture so the browser lets audio play (on the panel title: builds nothing)
  await frames(20);
  await page.waitForTimeout(1500); // sample banks finish loading
  check('the start is empty', JSON.stringify((await lab('census()')).ground) === '{}', JSON.stringify(await lab('census()')));
  await shot('b0-start.png');

  await buildSquare(1);

  // Brush demolish: erase the grass band with one stroke, then put it back (same stroke sound rules).
  await ev(`window.__tileLab.setDemolish(true); window.__tileLab.setTool('brush'); window.__tileLab.setBrush(3);`);
  await action('erase grass band (brush 3 demolish, one stroke)', () => drag(...BAND, 20), {
    census: (c) => !c.ground.grass && c.ground.concrete === 40,
    sounds: [['grass', 'remove', 1]],
    stroke: { assetId: 'grass', action: 'remove', maxSounds: 12 },
  });
  await ev(`window.__tileLab.setDemolish(false); window.__tileLab.selectAsset('grass');`);
  await action('repaint grass band', () => drag(...BAND, 20), {
    census: built,
    sounds: [['grass', 'place', 1]],
    stroke: { assetId: 'grass', action: 'place', maxSounds: 12 },
  });

  await ev(`window.__tileLab.setDemolish(true); window.__tileLab.setTool('rect');`);
  await action('demolish everything (one rectangle)', () => drag(...FENCE), {
    census: (c) => Object.keys(c.ground).length === 0 && Object.keys(c.walls).length === 0,
    sounds: [['fence_wood', 'remove', 1], ['concrete', 'remove', 1], ['grass', 'remove', 1]],
    waveShot: 'b4a-demolish-dust.png',
    shot: 'b4-demolished.png',
  });

  await buildSquare(2);
  const final = await lab('census()');
  check('rebuild matches the first build', built(final), JSON.stringify(final));
  await ev(`window.__tileLab.setCamera('iso');`);
  await shot('b6-rebuilt-iso.png');
  await ev(`window.__tileLab.setCamera('follow');`);

  const allSfx = report.actions.flatMap((a) => a.sfx);
  const outputs = allSfx.reduce((m, r) => ((m[r.output] = (m[r.output] ?? 0) + 1), m), {});
  report.soundOutputs = outputs;
  check('sounds came from the real samples (not the synth fallback)', (outputs.sample ?? 0) > 0 && !outputs.muted, JSON.stringify(outputs));
  const real = errors.filter((e) => !/favicon|DevTools|Download the React/.test(e));
  check('no page errors', real.length === 0, real.slice(0, 3).join(' | '));
} catch (e) {
  pass = false;
  console.log('FAIL exception — ' + (e?.stack ?? e));
} finally {
  fs.writeFileSync(path.join(out, 'build-report.json'), JSON.stringify(report, null, 2));
  const video = page.video();
  await context.close();
  if (video) {
    try { fs.renameSync(await video.path(), path.join(out, 'build-demo.webm')); } catch {}
  }
  console.log(`RESULT ${pass ? 'PASS' : 'FAIL'}`);
  await browser.close();
  srv.kill();
  process.exit(pass ? 0 : 1);
}
