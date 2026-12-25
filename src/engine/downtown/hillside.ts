/** What grows and lies on the hillside: ferns and grasses on the rock's ledges and lips, shrubs and boulders at its foot. */
import type { Obb } from '../assetCollision';
import { SHELVES, WATERWAY, landY } from './ground';
import { DROPS, LADDERS } from './heights';
import { NEIGHBOUR_HOUSES } from './layout';
import type { Put } from './roofs';

const hash = (x: number, y: number, z: number) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
/** Smooth noise, 0 to 1. */
export function noise3(x: number, y: number, z: number): number {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), s = (t: number) => t * t * (3 - 2 * t), a = s(x - i), b = s(y - j), c = s(z - k), m = (p: number, q: number, t: number) => p + (q - p) * t;
  const e = (u: number, v: number, w: number) => hash(i + u, j + v, k + w);
  return m(m(m(e(0, 0, 0), e(1, 0, 0), a), m(e(0, 1, 0), e(1, 1, 0), a), b), m(m(e(0, 0, 1), e(1, 0, 1), a), m(e(0, 1, 1), e(1, 1, 1), a), b), c);
}
/** Rounded lobes with creases between them, 0 to 1: the look of weathered rock. */
const lobes = (x: number, y: number, z: number) => Math.sqrt(Math.abs(noise3(x, y, z) * 2 - 1));
const ease = (t: number) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };

/** A point of rock face `n`: x along it, v from its foot (0) to its lip (1). Layers of rounded stone, each set back from the one below. */
export function rockAt(n: number, x: number, v: number): [number, number, number] {
  const s = SHELVES[n], seed = n * 17 + 3, lo = landY(x, s.z1 + 1.7) - 0.5, hi = landY(x, s.z1 - 0.2) + 0.1, tall = Math.max(0, hi - lo - 0.6), y = lo + (hi - lo) * v;
  // Layers dip gently along the hill, and are not all the same height.
  const layer = y / 2.7 + noise3(x * 0.045, y * 0.2, seed) * 2.6 + noise3(x * 0.2, y * 0.3, seed + 2) * 0.5, f = layer - Math.floor(layer), nose = Math.sin(Math.PI * Math.min(1, f * 1.08)) ** 0.6, wide = 0.6 + 0.8 * hash(Math.floor(layer), 0, seed);
  const block = Math.min(1, Math.abs(noise3(x * 0.16 + Math.floor(layer) * 7.3, y * 0.05, seed + 6) * 2 - 1) * 5); // upright cracks part each layer into blocks
  let out = 0.1 + nose * 0.26 * wide * (0.35 + 0.65 * block) + lobes(x * 0.24, y * 0.3, seed) * 0.5 * (0.5 + 0.5 * block) + lobes(x * 0.7, y * 0.8, seed + 9) * 0.2;
  // Ribs that run from top to bottom, with hollows between.
  out += (ease(noise3(x * 0.11, 4, seed)) - 0.5) * 0.7;
  const near = LADDERS.reduce((d, l) => (Math.abs(l.z - s.z1) < 6 ? Math.min(d, Math.abs(l.x - x)) : d), 9); out = Math.max(0.06, out) * (0.32 + 0.68 * ease((near - 1.2) / 2));
  const fade = Math.min(1, tall / 3);
  return [x, y + (v > 0.02 && v < 0.98 ? (noise3(x * 0.3, y, seed + 4) - 0.5) * 0.3 : 0), s.z1 + 1.45 - v * 1.05 + out * fade * (1 - v ** 4) - (1 - fade) * 0.8];
}

/** A stone: `r` is about half its width, `kind` one of three shapes. It sits a third into the ground. */
export interface Rock { x: number; y: number; z: number; r: number; yaw: number; tilt: number; kind: number }
const puts: Put[] = [], solids: Obb[] = [], rocks: Rock[] = [];
let seed = 77; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
const clear = (x: number, z: number, r: number) => LADDERS.every((l) => Math.hypot(l.x - x, (l.z - z) * 0.6) > r + 2) && DROPS.every((d) => Math.abs(d.x - x) > r + 5.4 || Math.abs(d.z - z) > 11);
const add = (id: string, x: number, y: number, z: number, k: number, sy = k) => { puts.push({ id, x, y, z, yaw: rnd() * 6.283, sx: k, sy, sz: k }); };
const stone = (x: number, z: number, r: number) => { rocks.push({ x, y: landY(x, z) + r * 0.22, z, r, yaw: rnd() * 6.283, tilt: (rnd() - 0.5) * 0.5, kind: Math.floor(rnd() * 3) }); };
const boulder = (x: number, z: number, k: number) => { const r = 2.5 * k; stone(x, z, r); solids.push({ x, z, yaw: 0, hx: r * 0.8, hz: r * 0.8, y0: landY(x, z) - 1, y1: landY(x, z) + r * 1.1 }); };
const SMALL = ['land_shrub_fern_1', 'land_shrub_tuft_tall', 'land_shrub_fern_1', 'land_shrub_grass_ornamental_3'];
SHELVES.forEach((s, n) => {
  const W = s.x1 - s.x0;
  for (let i = 0; i < W / 2; i++) {
    // On the ledges.
    const x = s.x0 + rnd() * W, v = 0.22 + rnd() * 0.62; if (clear(x, s.z1, 0)) { const p = rockAt(n, x, v); add(pick(SMALL), x, p[1] - 0.1, p[2] - 0.1, 0.35 + rnd() * 0.3); }
  }
  for (let i = 0; i < W / 1.5; i++) {
    // Along the lip, and at the foot.
    const x = s.x0 - 4 + rnd() * (W + 8), top = i % 2 === 0, z = top ? s.z1 - 0.9 - rnd() * 3.4 : s.z1 + 2.5 + rnd() * 2.6; if (!clear(x, z, 1.4)) continue;
    const r = rnd(); if (r < 0.3) stone(x, z, 0.35 + rnd() * 0.75); else add(r < 0.42 ? pick(['land_shrub_round_3', 'land_shrub_spreading_3']) : pick(SMALL), x, landY(x, z) - 0.06, z, r < 0.42 ? 0.5 + rnd() * 0.35 : 0.6 + rnd() * 0.55);
  }
  for (const k of [0.13, 0.36, 0.64, 0.9]) { const x = s.x0 + W * k + (rnd() - 0.5) * 7, z = s.z1 + 4 + rnd() * 1.5; if (clear(x, z, 3.4)) boulder(x, z, 0.55 + rnd() * 0.4); }
});
for (const [x, z] of [[146, -56], [294, -57], [167, -101], [276, -102], [250, -146]] as const) if (clear(x, z, 1)) boulder(x, z, 0.8 + rnd() * 0.4);
// Out on the hills: a few outcrops, each a big stone with small ones and shrubs round it.
for (const [x, z] of [[70, -70], [116, -92], [330, -84], [382, -58], [60, 20], [52, 104], [398, 128], [420, -20], [130, -140], [318, -140]] as const) {
  boulder(x, z, 0.8 + rnd() * 0.45);
  for (let i = 0; i < 6; i++) { const a = rnd() * 6.283, r = 3.6 + rnd() * 4, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (i < 2) stone(px, pz, 0.7 + rnd() * 0.9); else add(i < 4 ? pick(['land_shrub_round_3', 'land_shrub_spreading_3']) : pick(SMALL), px, landY(px, pz) - 0.06, pz, 0.7 + rnd() * 0.4); }
}
// Tall grasses beside the houses and on the waterway's banks.
for (const h of NEIGHBOUR_HOUSES) for (let i = 0; i < 5; i++) { const x = h.minX + 3 + rnd() * 34, z = h.minZ + (h.minZ > 100 ? 34.2 : -2.2); add(pick(['land_shrub_tuft_tall', 'land_shrub_grass_ornamental_3', 'land_shrub_round_3']), x, landY(x, z) - 0.05, z, 0.5 + rnd() * 0.3); }
for (let i = 0; i < 70; i++) { const x = WATERWAY.x0 + rnd() * (WATERWAY.x1 - WATERWAY.x0), z = WATERWAY.z + (i % 2 ? 1 : -1) * (WATERWAY.top + 3.6 + rnd() * 5); add(pick(SMALL), x, landY(x, z) - 0.05, z, 0.6 + rnd() * 0.6); }

export const HILL_GREEN: readonly Put[] = puts;
export const HILL_ROCKS: readonly Rock[] = rocks;
export const HILL_SOLIDS: readonly Obb[] = solids;
