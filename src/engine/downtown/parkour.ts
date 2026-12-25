/** Getting over, under, along and through things, and landing: which move fits what is ahead, and the path the body takes. */
import type { Obb } from '../assetCollision';
import { surfaceY } from './ground';

/** A solid with, for parked cars, the bonnet that people can slide across. */
export interface Block extends Obb { bonnet?: { y: number; from: number }; moving?: boolean; car?: boolean }
export type StuntKind = 'vault' | 'slide_over' | 'slide_under' | 'fence' | 'bars' | 'ledge' | 'squeeze' | 'land' | 'roll' | 'hero' | 'stumble' | 'fall';
interface P3 { x: number; y: number; z: number }
export interface Stunt {
  kind: StuntKind; t: number; T: number; yaw: number; from: P3; to: P3;
  /** Height of the thing above the feet, and its near and far edge along the way. */
  h: number; edge: P3; far: P3; speed: number;
  /** Which hand goes down first: 1 left, -1 right. */
  side: 1 | -1;
  /** Along bars or a ledge, or through a gap: how far, and how far it goes. */
  along: number; len: number; dir: { x: number; z: number }; going: number;
  /** Falling over: how long to stay down. */
  hold?: number;
}
export const stunt: { on: Stunt | null; done: Partial<Record<StuntKind, number>>; lastBump: number } = { on: null, done: {}, lastBump: -9 };

export const REACH_FT = { vault: 3.6, bonnet: 4.4, fence: 7.6, step: 0.7 } as const;
/** Feet to hips standing; bars hold the hips this far below the hands. */
export const HIP_FT = 2.78, HANG_FT = 2.95;
const smooth = (a: number, b: number, x: number) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

/** Ray along the ground against a box: where it goes in and out, in feet, or null. */
export function crossing(b: Obb, x: number, z: number, dx: number, dz: number): { t0: number; t1: number; lz: number; square: number; axis: 0 | 1 } | null {
  const c = Math.cos(b.yaw), s = Math.sin(b.yaw), ox = (x - b.x) * c - (z - b.z) * s, oz = (x - b.x) * s + (z - b.z) * c, ux = dx * c - dz * s, uz = dx * s + dz * c;
  let t0 = -1e9, t1 = 1e9, axis: 0 | 1 = 0;
  for (const [o, u, h, a] of [[ox, ux, b.hx, 0], [oz, uz, b.hz, 1]] as const) {
    if (Math.abs(u) < 1e-6) { if (Math.abs(o) > h) return null; continue; }
    const p = (-h - o) / u, q = (h - o) / u, lo = Math.min(p, q), hi = Math.max(p, q);
    if (lo > t0) { t0 = lo; axis = a; }
    t1 = Math.min(t1, hi);
  }
  return t0 < t1 && t1 > 0 ? { t0, t1, lz: oz + uz * Math.max(0, t0), square: Math.abs(axis ? uz : ux), axis } : null;
}
const near = (b: Obb, x: number, z: number, r: number) => {
  const c = Math.cos(b.yaw), s = Math.sin(b.yaw), lx = (x - b.x) * c - (z - b.z) * s, lz = (x - b.x) * s + (z - b.z) * c;
  return Math.hypot(Math.max(0, Math.abs(lx) - b.hx), Math.max(0, Math.abs(lz) - b.hz)) < r;
};
const blocks = (b: Obb, feet: number, tall = 5.6) => b.y0 < feet + tall && b.y1 > feet + REACH_FT.step;
export const isClear = (list: readonly Block[], x: number, z: number, feet: number, r: number, tall = 5.6): boolean => !list.some((b) => blocks(b, feet, tall) && near(b, x, z, r));

export interface Ask { x: number; y: number; z: number; yaw: number; speed: number; jump: boolean; crouch: boolean }
type Ground = (x: number, z: number, feet: number) => number;
/** The move that fits what is straight ahead, or null. `ground` is the height someone would stand at. */
export function planStunt(a: Ask, list: readonly Block[], ground: Ground, steep: (x: number, z: number) => boolean = () => false): Stunt | null {
  const dx = Math.sin(a.yaw), dz = Math.cos(a.yaw), running = a.speed > (a.crouch ? 5 : 7.5);
  if (!a.jump && !running) return null;
  let best: { b: Block; q: NonNullable<ReturnType<typeof crossing>> } | null = null;
  for (const b of list) {
    if (!blocks(b, a.y)) continue;
    const q = crossing(b, a.x, a.z, dx, dz);
    if (q && q.t0 > -0.2 && q.t0 < (a.crouch ? 4 : running ? 2.6 : 2.1) && (!best || q.t0 < best.q.t0)) best = { b, q };
  }
  if (!best || best.b.moving || best.q.square < 0.8) return null;
  const { b, q } = best, onBonnet = !!b.bonnet && q.axis === 0 && q.lz > b.hz * b.bonnet.from && q.lz < b.hz * 0.86;
  const top = onBonnet ? b.bonnet!.y : b.y1, h = top - a.y, under = b.y0 - a.y, depth = q.t1 - q.t0;
  if (b.car && !onBonnet) return null;
  let kind: StuntKind | null = null;
  if (a.crouch && under > 1.7 && depth < 4) kind = 'slide_under';
  else if (a.crouch) return null;
  else if (h <= REACH_FT.vault && depth <= 2.8) kind = 'vault';
  else if (h <= REACH_FT.bonnet && depth <= 7.6) kind = 'slide_over';
  else if (a.jump && h <= REACH_FT.fence && depth <= 1.4 && under < 1.5) kind = 'fence';
  if (!kind) return null;
  const past = kind === 'slide_under' ? 1.5 : kind === 'fence' ? 1.15 : 1.3, end = q.t1 + past, tx = a.x + dx * end, tz = a.z + dz * end, ty = ground(tx, tz, a.y + 0.6);
  if (steep(tx, tz) || Math.abs(ty - a.y) > (kind === 'fence' ? 4.5 : 3) || !isClear(list, tx, tz, ty, 0.8)) return null;
  const at = (t: number): P3 => ({ x: a.x + dx * t, y: top, z: a.z + dz * t }), v = Math.max(a.speed, 5);
  const T = kind === 'vault' ? Math.max(0.62, end / Math.max(v, 7)) : kind === 'slide_over' ? Math.max(1.05, end / Math.max(v, 8)) : kind === 'slide_under' ? Math.max(0.85, end / 9) : 1.55 + (h - 3.6) * 0.12;
  return { ...blank, kind, T, yaw: a.yaw, from: { x: a.x, y: a.y, z: a.z }, to: { x: tx, y: ty, z: tz }, h, edge: at(q.t0), far: at(q.t1), speed: a.speed, side: Math.sin(a.x * 3.1 + a.z * 1.7) > 0 ? 1 : -1 };
}
const blank: Stunt = { kind: 'land', t: 0, T: 1, yaw: 0, from: { x: 0, y: 0, z: 0 }, to: { x: 0, y: 0, z: 0 }, h: 0, edge: { x: 0, y: 0, z: 0 }, far: { x: 0, y: 0, z: 0 }, speed: 0, side: -1, along: 0, len: 0, dir: { x: 0, z: 1 }, going: 0 };

// ── Hanging: overhead bars, and the top edge of a climbing wall ──
export interface Bars { x: number; z: number; yaw: number; len: number; y: number; ledge?: boolean }
export function barsNear(all: readonly Bars[], x: number, y: number, z: number, yaw: number): Stunt | null {
  for (const b of all) {
    const s = Math.sin(b.yaw), c = Math.cos(b.yaw), along = (x - b.x) * s + (z - b.z) * c, off = (x - b.x) * c - (z - b.z) * s;
    if (along < -1.4 || along > b.len + 0.6 || Math.abs(off) > (b.ledge ? 2.1 : 1.6) || y > 1.5 + surfaceY(b.x, b.z)) continue;
    const k = Math.min(b.len - 0.6, Math.max(0.6, along));
    // On bars the body faces along them, whichever way it was going; on a ledge it faces the wall.
    const back = Math.cos(yaw - b.yaw) < 0, face = b.ledge ? b.yaw + (off > 0 ? -Math.PI / 2 : Math.PI / 2) : back ? b.yaw + Math.PI : b.yaw, d = b.ledge ? 0.62 * Math.sign(off || 1) : 0;
    if (b.ledge && Math.cos(yaw - face) < 0.3) continue;
    return { ...blank, kind: b.ledge ? 'ledge' : 'bars', T: 1e9, yaw: face, from: { x, y, z }, to: { x: b.x + s * k + c * d, y, z: b.z + c * k - s * d }, h: b.y - y, edge: { x: b.x + c * d, y: b.y, z: b.z - s * d }, along: k, len: b.len, dir: { x: s, z: c }, speed: back && !b.ledge ? -1 : 1 };
  }
  return null;
}

// ── A gap narrower than the shoulders ──
const SLIM = 0.5;
export function gapAhead(a: Ask, list: readonly Block[]): Stunt | null {
  const dx = Math.sin(a.yaw), dz = Math.cos(a.yaw);
  // The walls decide which way through is straight.
  const wall = list.find((b) => blocks(b, a.y) && b.y1 - a.y > 4 && near(b, a.x + dx, a.z + dz, 1.1));
  if (!wall) return null;
  const yaws = [0, 1, 2, 3].map((k) => wall.yaw + (k * Math.PI) / 2), yaw = yaws.reduce((p, q) => (Math.cos(q - a.yaw) > Math.cos(p - a.yaw) ? q : p));
  if (Math.cos(yaw - a.yaw) < 0.8) return null;
  const s = Math.sin(yaw), c = Math.cos(yaw);
  for (const off of [0, 0.15, -0.15, 0.3, -0.3, 0.5, -0.5, 0.7, -0.7]) {
    const at = (t: number) => [a.x + s * t + c * off, a.z + c * t - s * off] as const, ok = (t: number, r: number) => { const [x, z] = at(t); return isClear(list, x, z, a.y, r); };
    if (!ok(1.6, SLIM) || ok(1.6, 0.85)) continue;
    // Its middle, then its end.
    let lo = off, hi = off; const free = (o: number) => isClear(list, a.x + s * 1.6 + c * o, a.z + c * 1.6 - s * o, a.y, SLIM);
    while (lo > off - 1 && free(lo - 0.05)) lo -= 0.05;
    while (hi < off + 1 && free(hi + 0.05)) hi += 0.05;
    const m = (lo + hi) / 2, spot = (t: number, r: number) => isClear(list, a.x + s * t + c * m, a.z + c * t - s * m, a.y, r);
    let end = 1.6; while (end < 16 && spot(end, SLIM) && !spot(end, 0.85)) end += 0.2;
    if (end >= 16 || !spot(end, 0.85)) continue;
    let start = 1.6; while (start > 0 && !spot(start, 0.85)) start -= 0.1;
    const p = (t: number): P3 => ({ x: a.x + s * t + c * m, y: a.y, z: a.z + c * t - s * m });
    return { ...blank, kind: 'squeeze', T: 1e9, yaw, from: { x: a.x, y: a.y, z: a.z }, to: p(Math.max(0, start)), edge: p(Math.max(0, start)), len: end - Math.max(0, start), dir: { x: s, z: c }, h: hi - lo };
  }
  return null;
}

// ── Landing and losing your footing ──
/** What the body does after a drop of so many feet. Nobody is ever hurt. */
export function landingFor(drop: number, speed: number): StuntKind | null {
  if (drop < 3) return null;
  if (drop >= 15) return 'fall';
  if (drop >= 6.5) return 'hero';
  return speed > 7 ? 'roll' : 'land';
}
const TIMES: Partial<Record<StuntKind, number>> = { land: 0.45, roll: 0.95, hero: 1.7, stumble: 0.75, fall: 3.2 };
export function startLanding(kind: StuntKind, p: P3, yaw: number, speed: number, ground: Ground, clearTo: (x: number, z: number) => boolean): Stunt {
  const go = kind === 'roll' ? 5.2 : kind === 'stumble' ? -1.4 : kind === 'fall' ? 0.6 : 0, x = p.x + Math.sin(yaw) * go, z = p.z + Math.cos(yaw) * go, ok = go === 0 || clearTo(x, z);
  const to = ok ? { x, y: ground(x, z, p.y), z } : { ...p };
  return { ...blank, kind, T: TIMES[kind]!, yaw, from: { ...p }, to, speed };
}
/** Running flat out into something solid: a stumble back, and a second one straight after sits you down. */
export function bumpInto(now: number): StuntKind { const again = now - stunt.lastBump < 4; stunt.lastBump = again ? -9 : now; return again ? 'fall' : 'stumble'; }

export function startStunt(s: Stunt): void { stunt.on = s; }
export interface StuntStep { x: number; y: number; z: number; yaw: number; /** Speed carried on when it ends. */ out: number | null; next?: StuntKind }
/** One frame. `fwd` and `side` are the walking keys (-1..1); `jump` and `drop` are fresh presses. */
export function stepStunt(dt: number, fwd: number, side: number, jump: boolean, drop: boolean, ground: Ground): StuntStep | null {
  const s = stunt.on; if (!s) return null;
  s.t += dt;
  const end = (out: number, next?: StuntKind, at: P3 = s.to): StuntStep => { stunt.on = null; stunt.done[s.kind] = (stunt.done[s.kind] ?? 0) + 1; return { x: at.x, y: at.y, z: at.z, yaw: s.yaw, out, next }; };
  if (s.kind === 'bars' || s.kind === 'ledge') {
    const k = smooth(0, 0.45, s.t), going = s.t > 0.4 ? (s.kind === 'bars' ? fwd * s.speed : side * (Math.cos(s.yaw - Math.PI / 2 - Math.atan2(s.dir.x, s.dir.z)) > 0 ? 1 : -1)) : 0;
    s.going += (going - s.going) * Math.min(1, dt * 7); s.along += s.going * 2.3 * dt;
    const x = s.edge.x + s.dir.x * s.along, z = s.edge.z + s.dir.z * s.along, gy = ground(x, z, s.from.y), over = s.along > s.len - 0.3 || s.along < 0.3; s.along = Math.min(s.len - 0.3, Math.max(0.3, s.along));
    if (s.kind === 'ledge' && s.t > 0.5 && (jump || fwd > 0.5)) {
      const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw), to = { x: x + fx * 2.1, y: 0, z: z + fz * 2.1 }; to.y = ground(to.x, to.z, s.from.y);
      stunt.done.ledge = (stunt.done.ledge ?? 0) + 1;
      stunt.on = { ...blank, kind: 'fence', T: 1.6, t: 0.4, yaw: s.yaw, from: { x, y: s.from.y, z }, to, h: s.edge.y - s.from.y, edge: { x: x + fx * 0.4, y: s.edge.y, z: z + fz * 0.4 }, far: { x: x + fx * 0.85, y: s.edge.y, z: z + fz * 0.85 }, side: s.side };
      return { x, y: s.from.y, z, yaw: s.yaw, out: null };
    }
    if (s.t > 0.5 && (jump || drop || (s.kind === 'bars' && over && Math.abs(going) > 0.5))) return end(0, 'land', { x, y: gy, z });
    return { x: s.from.x + (x - s.from.x) * k, y: s.from.y, z: s.from.z + (z - s.from.z) * k, yaw: s.yaw, out: null };
  }
  if (s.kind === 'squeeze') {
    if (s.t < 0.35) { const k = smooth(0, 0.35, s.t); return { x: s.from.x + (s.edge.x - s.from.x) * k, y: s.from.y, z: s.from.z + (s.edge.z - s.from.z) * k, yaw: s.yaw, out: null }; }
    s.going += (fwd - s.going) * Math.min(1, dt * 7); s.along += s.going * 1.9 * dt;
    const x = s.edge.x + s.dir.x * s.along, z = s.edge.z + s.dir.z * s.along, p = { x, y: ground(x, z, s.from.y), z };
    if (s.along >= s.len) return end(2, undefined, p);
    if (s.along < 0) return end(0, undefined, p);
    return { ...p, yaw: s.yaw, out: null };
  }
  const k = Math.min(1, s.t / s.T);
  let m = k;
  if (s.kind === 'fence') m = smooth(0, 0.16, k) * reachShare(s) + smooth(0.52, 0.86, k) * (1 - reachShare(s));
  else if (s.kind === 'slide_over') m = k * 0.75 + smooth(0, 1, k) * 0.25;
  else if (s.kind === 'slide_under') m = 1 - (1 - k) ** 1.6;
  else if (s.kind === 'roll' || s.kind === 'stumble') m = 1 - (1 - k) ** 2;
  if (k >= 1) return end(s.kind === 'vault' ? Math.min(s.speed, 10) : s.kind === 'slide_over' ? Math.min(s.speed, 6) : s.kind === 'slide_under' ? 3 : s.kind === 'roll' ? 6 : 0, s.kind === 'fence' ? 'land' : undefined);
  return { x: s.from.x + (s.to.x - s.from.x) * m, y: s.from.y + (s.to.y - s.from.y) * m, z: s.from.z + (s.to.z - s.from.z) * m, yaw: s.yaw, out: null };
}
/** How much of a climb-over's ground is covered before the hands reach the top. */
const reachShare = (s: Stunt) => { const all = Math.hypot(s.to.x - s.from.x, s.to.z - s.from.z), to = Math.hypot(s.edge.x - s.from.x, s.edge.z - s.from.z) - 0.62; return Math.min(0.8, Math.max(0, to / Math.max(all, 0.1))); };
/** Hip height above the ground through the move, in feet. */
export function hipAt(s: Stunt): number {
  const k = Math.min(1, s.t / s.T), bell = Math.sin(Math.PI * Math.min(1, Math.max(0, k)));
  if (s.kind === 'vault') return HIP_FT + Math.max(0.35, s.h + 0.7 - HIP_FT) * Math.min(1, bell * 1.35);
  if (s.kind === 'slide_over') { const on = smooth(0.08, 0.3, k) * (1 - smooth(0.76, 0.97, k)); return HIP_FT + (s.h + 0.42 - HIP_FT) * on; }
  if (s.kind === 'slide_under') { const on = smooth(0, 0.22, k) * (1 - smooth(0.74, 1, k)); return HIP_FT + (0.5 - HIP_FT) * on; }
  if (s.kind === 'fall') return HIP_FT + (0.52 - HIP_FT) * smooth(0, 0.13, k) * (1 - smooth(0.68, 0.95, k));
  if (s.kind === 'fence') return HIP_FT + (Math.max(s.h - 2.1, HIP_FT) - HIP_FT) * smooth(0.02, 0.2, k) + (s.h + 0.75 - Math.max(s.h - 2.1, HIP_FT)) * smooth(0.24, 0.55, k) - (s.h + 0.75 - HIP_FT) * smooth(0.68, 1, k) ** 1.5;
  if (s.kind === 'bars' || s.kind === 'ledge') return HIP_FT + (s.h - HANG_FT + (s.kind === 'ledge' ? 0.15 : 0) - HIP_FT) * smooth(0.08, 0.4, s.t);
  if (s.kind === 'hero') return HIP_FT + (1.42 - HIP_FT) * smooth(0, 0.07, k) * (1 - smooth(0.6, 0.95, k));
  return HIP_FT;
}

// ── Hands on what you walk up to ──
export interface Touch { x: number; y: number; z: number; /** Out of the surface. */ nx: number; ny: number; nz: number; w: number }
export const touch: { l: Touch; r: Touch } = { l: { x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 1, w: 0 }, r: { x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 1, w: 0 } };
/** Nearest upright face within arm's length: distance from the middle of the body, and which way it faces. */
export function faceNear(list: readonly Block[], x: number, z: number, feet: number): { d: number; nx: number; nz: number; top: number; px: number; pz: number; along: number } | null {
  let best: ReturnType<typeof faceNear> = null;
  for (const b of list) {
    if (b.moving || b.y0 > feet + 2.2 || b.y1 < feet + 2.6) continue;
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw), lx = (x - b.x) * c - (z - b.z) * s, lz = (x - b.x) * s + (z - b.z) * c, qx = Math.max(-b.hx, Math.min(b.hx, lx)), qz = Math.max(-b.hz, Math.min(b.hz, lz)), ex = lx - qx, ez = lz - qz, d = Math.hypot(ex, ez);
    if (d < 0.2 || d > 1.7 || (best && best.d <= d)) continue;
    // Flat on a face only, with room for both hands on it.
    if (Math.abs(ex) > 1e-3 && Math.abs(ez) > 1e-3) continue;
    const nx = (ex * c + ez * s) / d, nz = (-ex * s + ez * c) / d;
    best = { d, nx, nz, top: Math.min(b.bonnet && lz > b.hz * b.bonnet.from ? b.bonnet.y : b.y1, b.car ? 3.6 : 99), px: b.x + qx * c + qz * s, pz: b.z - qx * s + qz * c, along: Math.abs(ex) > 1e-3 ? b.hz - Math.abs(lz) : b.hx - Math.abs(lx) };
  }
  return best;
}
export function updateTouch(list: readonly Block[], x: number, y: number, z: number, yaw: number, dt: number, state: { free: boolean; pushing: boolean; moving: boolean; freeHands: { l: boolean; r: boolean }; crouch: boolean }): void {
  const f = state.free ? faceNear(list, x, z, y) : null, sx = Math.sin(yaw), sz = Math.cos(yaw), into = f ? -(sx * f.nx + sz * f.nz) : 0, left = f ? -(sz * f.nx - sx * f.nz) : 0;
  for (const k of ['l', 'r'] as const) {
    const q = touch[k], sd = k === 'l' ? 1 : -1; let want = 0;
    if (f && state.freeHands[k] && f.along > 0.7) {
      const front = into > 0.62 && (state.pushing || !state.moving), beside = !front && state.moving && left * sd > 0.72;
      if (front || beside) {
        const low = state.crouch ? 1.3 : 0, y0 = (front ? 3.72 : 3.05) - low, onTop = f.top - y < y0 + 0.15, tx = -f.nz, tz = f.nx, spread = front ? sd * 0.52 * (sz * tx * 1 - sx * tz > 0 ? 1 : -1) : 0.25 * Math.sign(sx * tx + sz * tz);
        const nx = f.px + tx * spread - (onTop ? f.nx * 0.2 : 0), nz = f.pz + tz * spread - (onTop ? f.nz * 0.2 : 0), ny = y + (onTop ? f.top - y : y0), e = q.w < 0.05 ? 1 : Math.min(1, dt * 12);
        q.x += (nx - q.x) * e; q.y += (ny - q.y) * e; q.z += (nz - q.z) * e; q.nx = onTop ? 0 : f.nx; q.ny = onTop ? 1 : 0; q.nz = onTop ? 0 : f.nz; want = 1;
      }
    }
    q.w += (want - q.w) * Math.min(1, dt * (want ? 7 : 6));
  }
}

// ── The climbing course in the park ──
const Z0 = 50.5, g0 = (x: number, z = Z0) => surfaceY(x, z);
export const COURSE = {
  hurdles: [{ x: 233, h: 2.5 }, { x: 239, h: 3.1 }], table: { x: 246, h: 3, d: 3.4 }, under: { x: 254, low: 2.55, high: 3.9 }, wall: { x: 262, h: 6.7, w: 9 },
  bars: { x0: 268, x1: 281, y: 7.4 }, gap: { x0: 287, x1: 293, half: 0.62, h: 7 }, z: Z0, w: 6,
} as const;
const box = (x: number, z: number, hx: number, hz: number, h: number, y0 = 0): Obb => ({ x, z, yaw: 0, hx, hz, y0: g0(x, z) + y0, y1: g0(x, z) + h });
export const COURSE_SOLIDS: readonly Obb[] = [
  ...COURSE.hurdles.map((q) => box(q.x, Z0, 0.28, COURSE.w / 2, q.h)), box(COURSE.table.x, Z0, COURSE.table.d / 2, COURSE.w / 2, COURSE.table.h),
  box(COURSE.under.x, Z0, 0.2, COURSE.w / 2, COURSE.under.high, COURSE.under.low), ...[-1, 1].map((k) => box(COURSE.under.x, Z0 + k * COURSE.w / 2, 0.25, 0.25, 4.6)),
  box(COURSE.wall.x, Z0, 0.24, COURSE.wall.w / 2, COURSE.wall.h),
  ...[COURSE.bars.x0, COURSE.bars.x1].flatMap((x) => [-1, 1].map((k) => box(x, Z0 + k * 1.5, 0.2, 0.2, COURSE.bars.y + 0.3))),
  ...[-1, 1].map((k) => box((COURSE.gap.x0 + COURSE.gap.x1) / 2, Z0 + k * (COURSE.gap.half + 0.35), (COURSE.gap.x1 - COURSE.gap.x0) / 2, 0.35, COURSE.gap.h)),
];
export const BARS: readonly Bars[] = [
  { x: COURSE.bars.x0, z: Z0, yaw: Math.PI / 2, len: COURSE.bars.x1 - COURSE.bars.x0, y: g0(COURSE.bars.x0) + COURSE.bars.y },
];
/** Edges to hang from and move along: the climbing wall's top. */
export const LEDGES: readonly Bars[] = [{ x: COURSE.wall.x, z: Z0 - COURSE.wall.w / 2, yaw: 0, len: COURSE.wall.w, y: g0(COURSE.wall.x) + COURSE.wall.h, ledge: true }];

export interface MoveRule { id: string; rule: string; how: string }
export const MOVE_RULES: readonly MoveRule[] = [
  { id: 'J1', rule: 'Hands land on what you walk up to.', how: 'Both palms go flat on a wall or a parked car in front of you. Beside one, the near hand trails along it. Nothing passes through.' },
  { id: 'J2', rule: 'Low things are jumped with a hand on top.', how: `Run at anything up to ${REACH_FT.vault} feet high and thin enough, or press Space beside it.` },
  { id: 'J3', rule: 'Wide things are slid across.', how: 'Tables, and the bonnet of a parked car from the side. Never a moving car.' },
  { id: 'J4', rule: 'Fences and walls are climbed.', how: `Space grabs the top of anything up to ${REACH_FT.fence} feet high and thin, pulls up and drops down the far side.` },
  { id: 'J5', rule: 'Bars are slid under.', how: 'Run and hold C. It needs a gap of about two feet at the bottom.' },
  { id: 'J6', rule: 'Hang and move along.', how: 'Space under the park bars grabs on; W and S go hand over hand. At the climbing wall hold A or D as you grab to move along the top edge. Space or W climbs over, C lets go.' },
  { id: 'J7', rule: 'Tight gaps are taken sideways.', how: 'Walk into a gap narrower than your shoulders and you turn sideways, palms on the wall.' },
  { id: 'J8', rule: 'Every landing matches the drop.', how: 'A small drop bends the knees, a running one rolls, a tall one ends on one knee with a fist on the ground, and over 15 feet you fall down and get back up.' },
  { id: 'J9', rule: 'Running into a wall makes you stumble.', how: 'Do it twice in a row and you sit down, then get up again. Nobody is ever hurt.' },
  { id: 'J10', rule: 'You speed up and slow down.', how: 'Steps lengthen from a walk to a run, and the body leans into a start and back into a stop.' },
];
