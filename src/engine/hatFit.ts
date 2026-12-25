/**
 * Hair meets hat. Every hat file says, for each direction from the middle of the skull, how far out hair may come
 * (`fit`) and where the hat itself covers (`on`). Hair is pressed between skull and hat, keeping its layers in order,
 * and loosens gradually past the edge. A wrap gathers all of it up: only the hair growing close on the scalp is left.
 */
export interface HatData { mode: 'press' | 'tuck'; color: string; parts: number; center: number[]; grid: [number, number]; fit: number[]; on: number[]; skull: number[] }
export interface HairShape {
  position: Float32Array; index: ArrayLike<number>;
  /** Per vertex: 0 hair, 1 and 2 the pigtails, 3 the scalp layer. */
  tag: Uint8Array;
  chains: { p: number[][]; r: number[]; lay?: number[] }[];
}
export interface FittedHair { position: Float32Array; index: Uint32Array; chains: { p: number[][]; r: number[]; lay?: number[] }[] }

const sample = (g: ArrayLike<number>, [nt, np]: [number, number], th: number, ph: number): number => {
  const a = (((th + Math.PI) / (2 * Math.PI)) * nt + nt) % nt, b = Math.min(np - 1.0001, Math.max(0, ((ph + Math.PI / 2) / Math.PI) * (np - 1)));
  const a0 = Math.floor(a) % nt, a1 = (a0 + 1) % nt, b0 = Math.floor(b), fa = a - Math.floor(a), fb = b - b0;
  return (g[a0 * np + b0] * (1 - fa) + g[a1 * np + b0] * fa) * (1 - fb) + (g[a0 * np + b0 + 1] * (1 - fa) + g[a1 * np + b0 + 1] * fa) * fb;
};
/** Direction in the hat's terms: turn (0 = back of the head) and tilt, plus distance. Game axes: y up, +z forward. */
export function toHead(c: ArrayLike<number>, x: number, y: number, z: number): [number, number, number] {
  const dx = x - c[0], dy = y - c[1], dz = z - c[2], r = Math.hypot(dx, dy, dz) || 1e-6;
  return [Math.atan2(dx, -dz), Math.asin(Math.max(-1, Math.min(1, dy / r))), r];
}
export const hairLimit = (h: HatData, th: number, ph: number): number => sample(h.fit, h.grid, th, ph);
export const covered = (h: HatData, th: number, ph: number): boolean => sample(h.on, h.grid, th, ph) > 0.5;

export function fitHair(hair: HairShape, hat: HatData): FittedHair {
  const pos = hair.position.slice(), n = pos.length / 3, c = hat.center, [nt, np] = hat.grid;
  const chains = hair.chains.map((q) => ({ ...q, p: q.p.map((v) => v.slice()) }));
  // Pigtails tied where the hat sits come out just under its edge instead.
  const tails = Math.max(0, ...hair.tag.map((t) => (t < 3 ? t : 0)));
  for (let t = 1; t <= tails && hat.mode === 'press'; t++) {
    const root = chains[t - 1].p[0], side = Math.sign(root[0]);
    const [th, ph0] = toHead(c, root[0], root[1], root[2]);
    if (!covered(hat, th, ph0)) continue;
    let ph = ph0;
    while (ph > -0.9 && covered(hat, th, ph - 0.12)) ph -= 0.04;
    const back = side * Math.min(Math.abs(th), 1.05), R = sample(hat.skull, hat.grid, back, ph - 0.42) + chains[t - 1].r[0] * 0.5;
    const to = [c[0] + Math.cos(ph - 0.42) * Math.sin(back) * R, c[1] + Math.sin(ph - 0.42) * R, c[2] - Math.cos(ph - 0.42) * Math.cos(back) * R];
    const d = [to[0] - root[0], to[1] - root[1], to[2] - root[2]];
    for (const p of chains[t - 1].p) for (let k = 0; k < 3; k++) p[k] += d[k];
    for (let i = 0; i < n; i++) if (hair.tag[i] === t) for (let k = 0; k < 3; k++) pos[i * 3 + k] += d[k];
  }
  // Fullest extent of the hair in each direction, so it can be squeezed in proportion.
  const full = new Float32Array(nt * np);
  for (let i = 0; i < n; i++) {
    if (hair.tag[i] === 1 || hair.tag[i] === 2) continue;
    const [th, ph, r] = toHead(c, pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
    if (ph < -0.95) continue;
    const a = Math.round(((th + Math.PI) / (2 * Math.PI)) * nt) % nt, b = Math.round(((ph + Math.PI / 2) / Math.PI) * (np - 1));
    for (let da = -1; da <= 1; da++) for (let db = -1; db <= 1; db++) { const k = ((a + da + nt) % nt) * np + Math.min(np - 1, Math.max(0, b + db)); if (r > full[k]) full[k] = r; }
  }
  const squeeze = (x: number, y: number, z: number): [number, number, number] | null => {
    const [th, ph, r] = toHead(c, x, y, z);
    if (ph < -0.95) return null;
    const lim = sample(hat.fit, hat.grid, th, ph), sk = Math.min(sample(hat.skull, hat.grid, th, ph), lim - 0.002), f = Math.max(sample(full, hat.grid, th, ph), lim);
    if (r <= sk || f <= lim) return null;
    const free = Math.min(1, Math.max(0, (-0.55 - ph) / 0.4)), t = Math.min(1, (r - sk) / (f - sk)), nr = (sk + (lim - sk) * t) * (1 - free) + r * free, k = nr / r;
    return [c[0] + (x - c[0]) * k, c[1] + (y - c[1]) * k, c[2] + (z - c[2]) * k];
  };
  for (let i = 0; i < n; i++) {
    if (hair.tag[i] === 1 || hair.tag[i] === 2) continue;
    const q = squeeze(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
    if (q) { pos[i * 3] = q[0]; pos[i * 3 + 1] = q[1]; pos[i * 3 + 2] = q[2]; }
  }
  const keep: number[] = [], ix = hair.index;
  for (let i = 0; i < ix.length; i += 3) if (hat.mode === 'press' || hair.tag[ix[i]] === 3) keep.push(ix[i], ix[i + 1], ix[i + 2]);
  return { position: pos, index: new Uint32Array(keep), chains };
}
