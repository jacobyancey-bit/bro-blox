#!/usr/bin/env node
// Render a local blueprint HTML sheet to one full-page PNG (blueprint image candidate).
//
//   node scripts/render_sheet_png.mjs <in.html> <out.png> [--width 1600]
//
// Used by scripts/blueprint_gate.py candidate for house.* and demo.* slots. Output goes to .work/ only; a candidate
// becomes a locked blueprint image only through `blueprint_gate.py approve` (owner, interactive).
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';

const [, , inHtml, outPng, ...rest] = process.argv;
if (!inHtml || !outPng) {
  console.error('usage: node scripts/render_sheet_png.mjs <in.html> <out.png> [--width 1600]');
  process.exit(2);
}
const wi = rest.indexOf('--width');
const width = wi >= 0 ? Number(rest[wi + 1]) : 1600;
if (!fs.existsSync(inHtml)) {
  console.error(`missing ${inHtml}`);
  process.exit(1);
}
fs.mkdirSync(path.dirname(path.resolve(outPng)), { recursive: true });
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width, height: 1000 }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(path.resolve(inHtml)).href, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts && document.fonts.ready);
  const ei = rest.indexOf('--each');
  if (ei >= 0) {
    // Tabbed sheet viewer: click every nav button, screenshot the --shot element, write frames + an index for the
    // caller (blueprint_gate.py) to stitch into one contact sheet. outPng is then the frames directory.
    const each = rest[ei + 1];
    const si = rest.indexOf('--shot');
    const shot = si >= 0 ? rest[si + 1] : 'main';
    fs.mkdirSync(outPng, { recursive: true });
    const n = await page.locator(each).count();
    const index = [];
    for (let i = 0; i < n; i++) {
      const btn = page.locator(each).nth(i);
      const label = (await btn.innerText()).replace(/\s+/g, ' ').trim();
      await btn.click();
      await page.waitForTimeout(150);
      const file = path.join(outPng, `frame_${String(i).padStart(3, '0')}.png`);
      await page.locator(shot).first().screenshot({ path: file });
      index.push({ file: path.basename(file), label });
    }
    fs.writeFileSync(path.join(outPng, 'index.json'), JSON.stringify(index, null, 1));
    console.log(`rendered ${n} sheets of ${inHtml} -> ${outPng}`);
  } else {
    await page.screenshot({ path: outPng, fullPage: true });
    console.log(`rendered ${inHtml} -> ${outPng}`);
  }
} finally {
  await browser.close();
}
