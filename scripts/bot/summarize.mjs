// Median game-feel metrics across bot result dirs: node scripts/bot/summarize.mjs <outDir> [<outDir2>] (2 dirs = before/after)
import fs from 'node:fs';
import path from 'node:path';
const KEYS = ['move.jerk_rms', 'move.accel_peak', 'move.t90_s', 'camera.ang_vel_peak_dps', 'camera.ang_jerk_rms', 'camera.dist_std', 'fps'];
const med = (a) => { const s = a.filter((v) => v != null).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
function load(dir) {
  const by = {};
  for (const d of fs.readdirSync(dir)) {
    const f = path.join(dir, d, 'result.json');
    if (!fs.existsSync(f)) continue;
    for (const [name, m] of Object.entries(JSON.parse(fs.readFileSync(f, 'utf8')).metrics ?? {}))
      for (const k of KEYS) ((by[name] ??= {})[k] ??= []).push(k.split('.').reduce((o, p) => o?.[p], m));
  }
  return Object.fromEntries(Object.entries(by).map(([n, ks]) => [n, Object.fromEntries(Object.entries(ks).map(([k, v]) => [k, med(v)]))]));
}
const [a, b] = process.argv.slice(2).map(load);
for (const name of Object.keys(a)) {
  console.log(`\n${name}`);
  for (const k of KEYS) {
    const x = a[name][k], y = b?.[name]?.[k];
    const pct = b && x ? ` (${y >= x ? '+' : ''}${(((y - x) / x) * 100).toFixed(0)}%)` : '';
    console.log(`  ${k.padEnd(24)} ${String(x?.toFixed?.(2) ?? x).padStart(9)}${b ? ' -> ' + String(y?.toFixed?.(2) ?? y).padStart(9) + pct : ''}`);
  }
}
