#!/usr/bin/env node
/**
 * npm run avatar:snap [-- --url http://localhost:5173]
 *
 * Opens the dev-only CozyAvatar gallery (/?avatarGallery=1) in headless Chromium and saves
 * PNGs to docs/previews/avatar/: the two contact sheets plus one large PNG per tile.
 * Starts its own Vite dev server unless --url is given. Exits non-zero on page errors.
 */
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'docs', 'previews', 'avatar');
const urlArg = process.argv.indexOf('--url');
const PORT = 5199;
let baseUrl = urlArg > 0 ? process.argv[urlArg + 1] : `http://localhost:${PORT}`;

async function waitForServer(url, timeoutMs = 60000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Dev server did not start at ${url}`);
}

let server = null;
if (urlArg < 0) {
  server = spawn(process.execPath, [path.join(root, 'node_modules', 'vite', 'bin', 'vite.js'), '--port', String(PORT), '--strictPort'], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stderr.on('data', (d) => process.stderr.write(`[vite] ${d}`));
  await waitForServer(baseUrl);
}

const errors = [];
const browser = await chromium.launch({
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});

async function openGallery(page, query) {
  // Cold Vite start can take over 30 s (first transform of the whole graph): wait for commit, then for the ready flag.
  await page.goto(`${baseUrl}/?avatarGallery=1${query}`, { waitUntil: 'commit', timeout: 180000 });
  await page.waitForFunction(() => window.__avatarGalleryReady === true, null, { timeout: 180000 });
  // let textures settle for a couple of frames after the ready flag
  await page.waitForTimeout(300);
}

const written = [];
try {
  await mkdir(outDir, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });

  // --sheets a,b renders only those contact sheets (no per-tile PNGs): quick review of one area.
  const sheetsArg = process.argv.indexOf('--sheets');
  const onlySheets = sheetsArg > 0 ? process.argv[sheetsArg + 1].split(',') : null;
  for (const sheet of onlySheets ?? ['poses', 'outfits', 'faces', 'modular', 'hairmodels', 'hands', 'feet', 'npcs']) {
    await openGallery(page, `&sheet=${sheet}`);
    const file = path.join(outDir, `sheet-${sheet}.png`);
    await page.getByTestId(`avatar-sheet-${sheet}`).screenshot({ path: file });
    written.push(file);
  }

  const tileIds = onlySheets ? ['-'] : await page.evaluate(() => window.__avatarGalleryTiles ?? []);
  if (onlySheets) tileIds.length = 0;
  else if (tileIds.length === 0) throw new Error('Gallery exposed no tile ids');
  for (const id of tileIds) {
    await openGallery(page, `&tile=${encodeURIComponent(id)}`);
    const file = path.join(outDir, `${id}.png`);
    await page.getByTestId('avatar-sheet').screenshot({ path: file });
    written.push(file);
  }
} finally {
  await browser.close();
  if (server) server.kill();
}

for (const f of written) console.log(path.relative(root, f).replaceAll('\\', '/'));
console.log(`\n${written.length} PNGs written to ${path.relative(root, outDir)}`);
const realErrors = errors.filter((e) => !/Download the React DevTools/.test(e));
if (realErrors.length) {
  console.error(`\n${realErrors.length} page error(s):\n${realErrors.join('\n')}`);
  process.exit(1);
}
