import { it } from 'vitest';
import { writeFileSync, mkdirSync } from 'node:fs';
import { checkAnatomy, checkOutfitAnatomy } from '../avatarAnatomy';
import { detailFor, sweepCases } from './avatarAnatomySweep';

// Report only (REPORT=1): writes .work/avatar/anatomy_report.json with every issue by part.
it.runIf(process.env.ANATOMY_REPORT === '1')('anatomy report', () => {
  const cases = sweepCases();
  const byPart: Record<string, string[]> = {};
  for (const c of cases) for (const i of checkAnatomy(c.j, detailFor(c), c.ctx)) (byPart[i.part] ??= []).push(`${c.name}: ${i.detail}`);
  for (const i of checkOutfitAnatomy()) (byPart[i.part] ??= []).push(i.detail);
  mkdirSync('.work/avatar', { recursive: true });
  writeFileSync('.work/avatar/anatomy_report.json', JSON.stringify({ cases: cases.length, counts: Object.fromEntries(Object.entries(byPart).map(([k, v]) => [k, v.length])), byPart }, null, 1));
});
