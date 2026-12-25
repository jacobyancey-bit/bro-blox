#!/usr/bin/env node
/** Mixes the town's own songs (src/engine/composer.ts) to public/audio/town_songs/*.mp3. Needs ffmpeg (set FFMPEG to its full path if it is not found). Usage: node scripts/town_songs.mjs [id ...] */
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

const OUT = 'public/audio/town_songs', want = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
const js = (await build({ entryPoints: ['src/engine/composer.ts'], bundle: true, write: false, format: 'iife', globalName: 'C' })).outputFiles[0].text;
const b = await chromium.launch({ channel: 'chromium' });
const list = await (async () => { const p = await b.newPage(); await p.addScriptTag({ content: js }); const l = await p.evaluate(() => [...C.TOWN_SONGS, ...Object.values(C.PLAYER_SONGS)]); await p.close(); return l; })();
const todo = list.filter((s) => !want.length || want.includes(s.id));
await Promise.all(Array.from({ length: 4 }, async () => {
  const p = await b.newPage(); await p.addScriptTag({ content: js });
  for (let s; (s = todo.shift()); ) {
    const r = await p.evaluate(async (s) => {
      const a = await C.render(s), n = a.length, L = a.getChannelData(0), R = a.getChannelData(1), o = new Int16Array(n * 2); let e = 0, bad = 0, quiet = 0, run = 0;
      for (let i = 0; i < n; i++) { if (!Number.isFinite(L[i] + R[i])) bad++; o[i * 2] = L[i] * 32700; o[i * 2 + 1] = R[i] * 32700; e += L[i] * L[i]; run = Math.abs(L[i]) < 0.002 ? run + 1 : 0; quiet = Math.max(quiet, run); }
      const u = new Uint8Array(o.buffer); let t = ''; for (let i = 0; i < u.length; i += 32768) t += String.fromCharCode(...u.subarray(i, i + 32768));
      return { pcm: btoa(t), rate: a.sampleRate, secs: a.duration, rms: Math.sqrt(e / n), bad, gap: quiet / a.sampleRate };
    }, s);
    const f = spawnSync(process.env.FFMPEG ?? 'ffmpeg', ['-y', '-loglevel', 'error', '-f', 's16le', '-ar', String(r.rate), '-ac', '2', '-i', 'pipe:0', '-af', 'loudnorm=I=-16:TP=-1.5', '-ar', '44100', '-c:a', 'libmp3lame', '-q:a', '5', '-metadata', `title=${s.title}`, '-metadata', `artist=${s.artist || 'Town band'}`, `${OUT}/${s.id}.mp3`], { input: Buffer.from(r.pcm, 'base64') });
    console.log(s.id, `${r.secs.toFixed(1)}s rms ${r.rms.toFixed(3)} bad ${r.bad} longest gap ${r.gap.toFixed(2)}s`, f.status === 0 ? `${(fs.statSync(`${OUT}/${s.id}.mp3`).size / 1024) | 0} KB` : String(f.error ?? f.stderr));
  }
}));
await b.close();
