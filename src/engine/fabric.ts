/** Cloth and other surfaces for head wear: weave, colour and pattern in one repeating tile, made once per combination. */
import * as THREE from 'three';

export type Weave = 'knit' | 'cotton' | 'denim' | 'straw' | 'felt' | 'leather' | 'satin' | 'fur' | 'plastic' | 'metal' | 'paper';
export const PATTERNS = [{ id: 'plain', name: 'Plain' }, { id: 'stripe', name: 'Stripes' }, { id: 'check', name: 'Check' }, { id: 'dots', name: 'Dots' }, { id: 'flowers', name: 'Flowers' }, { id: 'fade', name: 'Two-tone' }] as const;
export type PatternId = (typeof PATTERNS)[number]['id'];
export const WEAVE_LOOK: Record<Weave, { rough: number; metal: number; bump: number }> = {
  knit: { rough: 0.95, metal: 0, bump: 5 }, cotton: { rough: 0.9, metal: 0, bump: 2 }, denim: { rough: 0.9, metal: 0, bump: 3 }, straw: { rough: 0.75, metal: 0, bump: 6 }, felt: { rough: 1, metal: 0, bump: 1.6 }, leather: { rough: 0.5, metal: 0, bump: 2.6 },
  satin: { rough: 0.32, metal: 0.05, bump: 0.8 }, fur: { rough: 1, metal: 0, bump: 6 }, plastic: { rough: 0.3, metal: 0, bump: 0.2 }, metal: { rough: 0.28, metal: 0.75, bump: 0.6 }, paper: { rough: 0.8, metal: 0, bump: 0.6 },
};
const N = 256, cache = new Map<string, { map: THREE.Texture; bump: THREE.Texture }>();
/** Height of the surface, 0..1, repeating over the tile. */
function relief(w: Weave, x: number, y: number, r: (x: number, y: number) => number): number {
  const T = Math.PI * 2, u = x / N, v = y / N;
  switch (w) {
    case 'knit': { const c = u * 16, k = Math.abs((c % 1) - 0.5) * 2, s = v * 20 + k * 0.55; return 0.25 + 0.75 * Math.sqrt(Math.abs(Math.sin(s * Math.PI))) * (1 - 0.7 * k ** 3); }
    case 'straw': { const a = Math.floor(u * 24) + Math.floor(v * 24); return a % 2 ? 0.35 + 0.6 * Math.abs(Math.sin(v * 24 * Math.PI)) : 0.35 + 0.6 * Math.abs(Math.sin(u * 24 * Math.PI)); }
    case 'denim': return 0.4 + 0.35 * (0.5 + 0.5 * Math.sin((u + v) * 40 * T)) + 0.25 * r(x, y);
    case 'cotton': return 0.5 + 0.22 * Math.sin(u * 48 * T) * Math.sin(v * 48 * T) + 0.2 * r(x, y);
    case 'felt': return 0.45 + 0.35 * r(x, y) + 0.2 * r(x >> 1, y >> 1);
    case 'leather': return 0.4 + 0.6 * Math.min(1, 2.2 * Math.abs(Math.sin(u * 13 * T + 2.2 * Math.sin(v * 9 * T)) * Math.sin(v * 15 * T + 2.0 * Math.sin(u * 11 * T))) ** 0.5);
    case 'satin': return 0.6 + 0.12 * Math.sin(u * 60 * T) + 0.15 * Math.sin(v * 3 * T + Math.sin(u * 2 * T));
    case 'fur': return 0.3 + 0.7 * r(x, y >> 3);
    case 'metal': return 0.7 + 0.12 * r(1, y);
    case 'paper': return 0.7 + 0.15 * r(x >> 1, y >> 1);
    default: return 0.75 + 0.02 * r(x, y);
  }
}
/** How much of the second colour shows. */
function second(p: PatternId, x: number, y: number): number {
  const u = x / N, v = y / N;
  if (p === 'stripe') return (v * 2) % 1 < 0.4 ? 1 : 0;
  if (p === 'check') { const a = (u * 2) % 1 < 0.42 ? 1 : 0, b = (v * 2) % 1 < 0.42 ? 1 : 0, l = Math.abs(((u * 2) % 1) - 0.72) < 0.03 || Math.abs(((v * 2) % 1) - 0.72) < 0.03 ? 0.6 : 0; return Math.max(0.5 * a + 0.5 * b, l); }
  if (p === 'dots') { const r = Math.floor(v * 4), a = ((u * 4 + (r % 2) * 0.5) % 1) - 0.5, b = ((v * 4) % 1) - 0.5; return Math.hypot(a, b) < 0.2 ? 1 : 0; }
  if (p === 'flowers') { const r = Math.floor(v * 2), a = ((u * 2 + (r % 2) * 0.5) % 1) - 0.5, b = ((v * 2) % 1) - 0.5, d = Math.hypot(a, b), t = Math.atan2(b, a); return d < 0.07 ? 0.35 : d < 0.17 + 0.09 * Math.cos(t * 5) ? 1 : 0; }
  if (p === 'fade') return 0.5 - 0.5 * Math.cos(v * Math.PI * 2);
  return 0;
}
export function fabric(w: Weave, a: string, b: string, p: PatternId): { map: THREE.Texture; bump: THREE.Texture } {
  const key = `${w}|${a}|${b}|${p}`, hit = cache.get(key);
  if (hit) return hit;
  const A = new THREE.Color(a).convertLinearToSRGB(), B = new THREE.Color(b).convertLinearToSRGB(), map = new Uint8Array(N * N * 4), bump = new Uint8Array(N * N * 4), R = new Float32Array(N * N);
  let s = 99; for (let i = 0; i < R.length; i++) R[i] = (s = (s * 16807) % 2147483647) / 2147483647;
  const r = (x: number, y: number) => R[((y % N) * N + (x % N)) | 0];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4, h = relief(w, x, y, r), k = second(p, x, y), deep = 0.62 + 0.46 * h, tone = 1 + (r(x >> 4, y >> 4) - 0.5) * 0.06;
    map[i] = Math.min(255, 255 * (A.r + (B.r - A.r) * k) * deep * tone); map[i + 1] = Math.min(255, 255 * (A.g + (B.g - A.g) * k) * deep * tone); map[i + 2] = Math.min(255, 255 * (A.b + (B.b - A.b) * k) * deep * tone); map[i + 3] = 255;
    bump[i] = bump[i + 1] = bump[i + 2] = 255 * h; bump[i + 3] = 255;
  }
  const tex = (d: Uint8Array<ArrayBuffer>, srgb: boolean) => { const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
  const o = { map: tex(map, true), bump: tex(bump, false) };
  cache.set(key, o);
  return o;
}
