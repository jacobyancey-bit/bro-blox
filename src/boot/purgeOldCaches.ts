/**
 * One-time cleanup of old placed-item caches (owner request 2026-12-23): tile saves (lab, default world,
 * every square, stream) and the interactive props save are removed once, then the flag is set so items
 * placed from now on persist normally. Imported first in main.tsx, before any store reads its save.
 * Bump PURGE_FLAG to run it again.
 */
export const PURGE_FLAG = 'hb.cachePurge.v1';

const PURGE_PATTERNS: RegExp[] = [
  /^hearth_and_beam_tilelab_v\d+$/,
  /^hearth_and_beam_world_tiles_/,
  /^hearth_and_beam_interactive_assets_v\d+$/,
];

/** Removes matching keys once; returns the keys removed ([] when already done or no storage). */
export function purgeOldCaches(ls: Storage | null): string[] {
  if (!ls || ls.getItem(PURGE_FLAG)) return [];
  const doomed: string[] = [];
  for (let i = 0; i < ls.length; i++) {
    const k = ls.key(i);
    if (k && PURGE_PATTERNS.some((re) => re.test(k))) doomed.push(k);
  }
  for (const k of doomed) ls.removeItem(k);
  ls.setItem(PURGE_FLAG, new Date().toISOString());
  return doomed;
}

let ls: Storage | null = null;
try {
  ls = typeof localStorage === 'undefined' ? null : localStorage;
} catch {
  ls = null;
}
const removed = purgeOldCaches(ls);
if (removed.length) console.info('[boot] Cleared old placed-item caches:', removed);
