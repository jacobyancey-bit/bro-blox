/**
 * Guarantees a single Zustand store instance per key even if Vite HMR
 * loads two ?t=... query-string versions of a store module in the same tab.
 */
const GLOBAL_KEY = '__HEARTH_AND_BEAM_STORES__';

export function hmrSingleton<T>(name: string, factory: () => T): T {
  const g = globalThis as unknown as Record<string, Record<string, unknown> | undefined>;
  if (!g[GLOBAL_KEY]) {
    g[GLOBAL_KEY] = {};
  }
  const cache = g[GLOBAL_KEY]!;
  if (!(name in cache)) {
    cache[name] = factory();
  }
  return cache[name] as T;
}
