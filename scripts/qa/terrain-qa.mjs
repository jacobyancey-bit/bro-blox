// Terrain build-step QA (headless Chrome over CDP, no extra dependencies).
// Usage: node scripts/qa/terrain-qa.mjs http://localhost:5173 builder-mode-furnished <outDir>
// Loads the test save, records console errors + failed requests, measures the West Hill view via
// window.__hbTest.measureView(), captures a few views, then calls window.__hbTest.restoreRealSave().
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const [, , baseUrl, fixture, outDir] = process.argv;
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const port = 9333;
const profile = path.join(outDir, 'chrome-profile');
fs.mkdirSync(profile, { recursive: true });

const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
  '--window-size=1600,900', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  '--no-first-run', '--no-default-browser-check', 'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let targets;
for (let i = 0; i < 50; i++) {
  try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); break; } catch { await sleep(200); }
}
const page = targets.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));

let id = 0; const pending = new Map();
const consoleErrors = []; const failedRequests = []; const reqUrls = new Map(); let inflight = new Set(); let lastNet = Date.now();
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
  const p = m.params;
  switch (m.method) {
    case 'Runtime.consoleAPICalled':
      if (p.type === 'error') consoleErrors.push(p.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 400));
      break;
    case 'Runtime.exceptionThrown':
      consoleErrors.push('EXCEPTION: ' + (p.exceptionDetails.exception?.description ?? p.exceptionDetails.text).slice(0, 400));
      break;
    case 'Log.entryAdded':
      if (p.entry.level === 'error') consoleErrors.push('LOG: ' + p.entry.text.slice(0, 300) + (p.entry.url ? ' ' + p.entry.url : ''));
      break;
    case 'Network.requestWillBeSent': reqUrls.set(p.requestId, p.request.url); inflight.add(p.requestId); lastNet = Date.now(); break;
    case 'Network.responseReceived':
      if (p.response.status >= 400) failedRequests.push(`${p.response.status} ${p.response.url}`);
      break;
    case 'Network.loadingFinished': inflight.delete(p.requestId); lastNet = Date.now(); break;
    case 'Network.loadingFailed':
      inflight.delete(p.requestId); lastNet = Date.now();
      if (!p.canceled) failedRequests.push(`FAILED ${p.errorText} ${reqUrls.get(p.requestId)}`);
      break;
  }
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evaluate = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) return { error: r.result.exceptionDetails.exception?.description };
  return r.result?.result?.value;
};
const waitIdle = async (quietMs, maxMs) => {
  const start = Date.now();
  while (Date.now() - start < maxMs) { if (inflight.size === 0 && Date.now() - lastNet > quietMs) return true; await sleep(250); }
  return false;
};
const shot = async (name) => {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(outDir, name), Buffer.from(r.result.data, 'base64'));
};

await send('Runtime.enable'); await send('Log.enable'); await send('Network.enable'); await send('Page.enable');
await send('Network.setCacheDisabled', { cacheDisabled: true });

await send('Page.navigate', { url: `${baseUrl}/?testSave=${fixture}` });
await sleep(3000);
const idle = await waitIdle(4000, 90000);
await sleep(4000); // let models upload to the GPU and a few frames render
const status = await evaluate('JSON.stringify(window.__hbTest?.status())');
const hasProbe = await evaluate('typeof window.__hbTest?.measureView');
const westHill = await evaluate('JSON.stringify(window.__hbTest.measureView())');
// Steps 1-2 eye (inside the tower at 24 ft) for comparison with earlier reports
const westHillLegacy = await evaluate(`(() => { const p = window.__hbTest.probeColumn(-116, -12); const g = p.filter(h => /terrain/.test(h.names)).pop(); return JSON.stringify(window.__hbTest.measureView({ eye: [-116, (g ? g.y : 0) + 24, -12] })); })()`);
const town = await evaluate('JSON.stringify(window.__hbTest.measureView({ eye: [0, 40, 70], target: [0, 0, -10] }))');
await shot('game-view.png');
const views = {
  'view-westhill.png': '{}',
  'view-creek.png': '{ eye: [10, 14, -22], target: [5, -1, -46] }',
  'view-cove.png': '{ eye: [-50, 22, -20], target: [-66, -1, -52] }',
  'view-farm.png': '{ eye: [40, 26, -14], target: [64, 0, -50] }',
  // Step 3: from the Lookout Ridge top toward the cove and lighthouse, toward the farm, and the
  // ground-level view north from the front porch
  'view-ridge-west.png': '{ eye: [0, 36, -104], target: [-70, 2, -50] }',
  'view-ridge-east.png': '{ eye: [0, 36, -104], target: [70, 2, -50] }',
  'view-lot-nw-to-cove.png': '{ eye: [-30, 5.3, -24], target: [-62, 2, -62] }',
  'view-lot-ne-to-farm.png': '{ eye: [30, 5.3, -24], target: [62, 2, -50] }',
  'view-hills-overview.png': '{ eye: [60, 70, 150], target: [-20, 0, -40] }',
  // Step 4 (splat texturing): a rock face on West Hill, the cove beach, the ridge trail
  'view-splat-rock.png': '{ eye: [-84, 12, -2], target: [-112, 14, -12] }',
  'view-splat-beach.png': '{ eye: [-24, 5, -54], target: [-36, -1.5, -64] }',
  'view-splat-trail.png': '{ eye: [5, 7, -58], target: [0, 16, -88] }',
  // Step 4 review: both ridge-trail ends, the lighthouse trail's road end, the lighthouse hill from town
  'view-trail-bridge-end.png': '{ eye: [-7, 7, -71], target: [0, -0.5, -55] }',
  'view-trail-flag-end.png': '{ eye: [-4, 42, -72], target: [0, 18, -94] }',
  'view-trail-road-end.png': '{ eye: [-54, 9, 48], target: [-48, 0, 18] }',
  'view-lighthouse-from-town.png': '{ eye: [-30, 5.3, 2], target: [-116, 12, -12] }',
};
for (const [file, opts] of Object.entries(views)) {
  const url = await evaluate(`window.__hbTest.measureView(Object.assign(${opts}, { capture: true })).image`);
  if (typeof url === 'string') fs.writeFileSync(path.join(outDir, file), Buffer.from(url.split(',')[1], 'base64'));
}
// Each time-of-day preset: West Hill view plus a ground-level look at the horizon ring.
// Opt-in with QA_PRESETS=1 (the clock is a managed test-save key, restored by restoreRealSave).
const presets = {};
if (process.env.QA_PRESETS === '1') {
  for (const tod of ['day', 'sunset', 'night']) {
    const set = await evaluate(`JSON.stringify(window.__hbTest.setTimeOfDay('${tod}'))`);
    await sleep(2500);
    await waitIdle(2000, 30000);
    await sleep(1500);
    const m = JSON.parse(await evaluate('JSON.stringify(window.__hbTest.measureView())'));
    for (const [name, opts] of [['westhill', '{}'], ['horizon', '{ eye: [0, 3, 30], target: [-60, 22, -200] }']]) {
      const url = await evaluate(`window.__hbTest.measureView(Object.assign(${opts}, { capture: true })).image`);
      if (typeof url === 'string') fs.writeFileSync(path.join(outDir, `preset-${tod}-${name}.png`), Buffer.from(url.split(',')[1], 'base64'));
    }
    const weather = await evaluate("localStorage.getItem('hearth_and_beam_weather_v1')");
    presets[tod] = { set: JSON.parse(set), weather, drawCalls: m.drawCalls, triangles: m.triangles };
  }
}

const columns = {};
for (const [label, x, z] of [['cove-centre', -62, -62], ['galleon', -70, -64], ['creek-centre-x0', 0, -47.1], ['ridge-top', 0, -96], ['lighthouse-hill', -116, -12]]) {
  columns[label] = await evaluate(`JSON.stringify(window.__hbTest.probeColumn(${x}, ${z}))`);
}
const restore = await evaluate('JSON.stringify(window.__hbTest.restoreRealSave())');
await sleep(2500);
await waitIdle(3000, 60000);
const statusAfter = await evaluate('JSON.stringify(window.__hbTest?.status())');

const report = { presets, westHillLegacy, columns, idle, status, hasProbe, westHill, town, restore, statusAfter, consoleErrors, failedRequests };
fs.writeFileSync(path.join(outDir, 'qa-report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
ws.close(); chrome.kill();
process.exit(0);
