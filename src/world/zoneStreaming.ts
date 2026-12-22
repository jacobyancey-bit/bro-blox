/**
 * Inside / outside streaming (pure: no React, no three.js).
 *
 * A house is a set of CELLS (rooms) joined by PORTALS (doors, windows, cased openings, open edges, stair holes), as
 * exported by blender/scripts/_shared/house.py -> public/houses/<id>.cells.json. Coordinates are the house frame in
 * feet: plan x across the front, plan y back from the front wall, z up from the first-floor finished floor.
 * (Map to three.js as x -> x, y -> z, z -> y after placing the house on its lot.)
 *
 *  ZoneTracker      outside -> approach (near an exterior door: preload the interior) -> inside (in a cell); leaving
 *                   needs HYSTERESIS_FT past the wall so standing in a doorway never flickers.
 *  visibleCells     portal culling: from the eye, which cells can be seen through which openings, at most MAX_DEPTH
 *                   openings deep. Outside, only windows/doors within WINDOW_VIEW_FT that are in the view count.
 *  exteriorTier     distance rings for outdoor items: full (collision + detail), lod (simplified, no collision), none.
 *  planLoads        what to have loaded right now: cells at full detail, cells seen through openings, exterior tier.
 *  AssetCache       reference-counted loads; a released asset is disposed only after UNLOAD_DELAY_MS so turning
 *                   around does not reload it.
 */

export const PRELOAD_DOOR_FT = 15;
export const HYSTERESIS_FT = 2;
export const WINDOW_VIEW_FT = 40;
export const MAX_DEPTH = 2;
export const NEAR_FT = 60;
export const MID_FT = 200;
export const UNLOAD_DELAY_MS = 20_000;

export type Vec3 = [number, number, number];
export type Vec2 = [number, number];

export interface CellItem {
  k: string;
  product: string;
  x: number;
  y: number;
  z: number;
  rot: number;
  layer: string;
  size_in?: [number, number, number];
}
export interface Cell {
  id: string;
  level: string;
  name: string;
  rect: [number, number, number, number];
  floor_z: number;
  ceil_z: number;
  items: CellItem[];
}
export interface Portal {
  id: string;
  kind: 'door' | 'window' | 'open' | 'stair';
  a: string | null;
  b: string | null;
  p0?: Vec2;
  p1?: Vec2;
  rect?: [number, number, number, number];
  z0: number;
  z1: number;
}
export interface CellMap {
  house: string;
  footprint: [number, number, number, number];
  garage: [number, number, number, number][];
  cells: Cell[];
  portals: Portal[];
}

export const EXTERIOR = 'exterior';

/** The cell containing a point, or null when the point is outside the house. */
export function cellAt(map: CellMap, p: Vec3, pad = 0): string | null {
  for (const c of map.cells) {
    const [x0, y0, x1, y1] = c.rect;
    if (p[0] >= x0 - pad && p[0] <= x1 + pad && p[1] >= y0 - pad && p[1] <= y1 + pad && p[2] >= c.floor_z - 0.5 && p[2] < c.ceil_z + 1.2) {
      return c.id;
    }
  }
  return null;
}

/** The four corners of a portal (doors/windows/open edges are vertical rectangles; stair holes horizontal). */
export function portalCorners(pt: Portal): Vec3[] {
  if (pt.rect) {
    const [x0, y0, x1, y1] = pt.rect;
    return [[x0, y0, pt.z0], [x1, y0, pt.z0], [x1, y1, pt.z0], [x0, y1, pt.z0]];
  }
  const [a, b] = [pt.p0 as Vec2, pt.p1 as Vec2];
  return [[a[0], a[1], pt.z0], [b[0], b[1], pt.z0], [b[0], b[1], pt.z1], [a[0], a[1], pt.z1]];
}

export function portalCenter(pt: Portal): Vec3 {
  const c = portalCorners(pt);
  return [(c[0][0] + c[2][0]) / 2, (c[0][1] + c[2][1]) / 2, (c[0][2] + c[2][2]) / 2];
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dist3 = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Does the segment eye -> target pass through the portal rectangle? */
export function segmentThroughPortal(eye: Vec3, target: Vec3, pt: Portal, margin = 0.25): boolean {
  const c = portalCorners(pt);
  const u = sub(c[1], c[0]);
  const v = sub(c[3], c[0]);
  const n = cross(u, v);
  const d = sub(target, eye);
  const den = dot(n, d);
  if (Math.abs(den) < 1e-9) return false;
  const t = dot(n, sub(c[0], eye)) / den;
  if (t < 0 || t > 1) return false;
  const hit: Vec3 = [eye[0] + d[0] * t, eye[1] + d[1] * t, eye[2] + d[2] * t];
  const h = sub(hit, c[0]);
  const lu = Math.hypot(...u);
  const lv = Math.hypot(...v);
  const su = dot(h, u) / lu;
  const sv = dot(h, v) / lv;
  return su >= -margin && su <= lu + margin && sv >= -margin && sv <= lv + margin;
}

/** In-view test supplied by the caller (wraps a THREE.Frustum in the game; a cone in tests). */
export type InView = (p: Vec3) => boolean;

/** A simple view cone: eye, unit-ish forward vector, half-angle in degrees. */
export function viewCone(eye: Vec3, forward: Vec3, halfAngleDeg = 50): InView {
  const f = Math.hypot(...forward) || 1;
  const fw: Vec3 = [forward[0] / f, forward[1] / f, forward[2] / f];
  const cosA = Math.cos((halfAngleDeg * Math.PI) / 180);
  return (p) => {
    const d = sub(p, eye);
    const L = Math.hypot(...d);
    return L < 1e-6 || dot(d, fw) / L >= cosA;
  };
}

/**
 * Portal culling. Starting in the eye's cell (or outside), walk through openings that are in view; a further opening
 * only counts when the sight line to it passes through every opening before it. Returns cell id -> depth (0 = the
 * eye's own cell). Outside, the first openings must be within WINDOW_VIEW_FT.
 */
export function visibleCells(map: CellMap, eye: Vec3, inView: InView, maxDepth = MAX_DEPTH, windowViewFt = WINDOW_VIEW_FT): Map<string, number> {
  const start = cellAt(map, eye) ?? EXTERIOR;
  const out = new Map<string, number>();
  if (start !== EXTERIOR) out.set(start, 0);
  type Node = { cell: string; chain: Portal[] };
  let frontier: Node[] = [{ cell: start, chain: [] }];
  for (let depth = 1; depth <= maxDepth && frontier.length; depth++) {
    const next: Node[] = [];
    for (const node of frontier) {
      for (const pt of map.portals) {
        if (pt.a !== node.cell && pt.b !== node.cell) continue;
        const other = (pt.a === node.cell ? pt.b : pt.a) ?? EXTERIOR;
        if (other === EXTERIOR || out.has(other) || node.chain.includes(pt)) continue;
        const corners = portalCorners(pt);
        const pc = portalCenter(pt);
        if (start === EXTERIOR && node.chain.length === 0 && dist3(eye, pc) > windowViewFt) continue;
        if (!corners.some(inView) && !inView(pc)) continue;
        const sightOk = node.chain.every((prev) => [pc, ...corners].some((t) => segmentThroughPortal(eye, t, prev)));
        if (!sightOk) continue;
        out.set(other, depth);
        next.push({ cell: other, chain: [...node.chain, pt] });
      }
    }
    frontier = next;
  }
  return out;
}

export type ExteriorTier = 'full' | 'lod' | 'none';
export function exteriorTier(distFt: number): ExteriorTier {
  if (distFt <= NEAR_FT) return 'full';
  if (distFt <= MID_FT) return 'lod';
  return 'none';
}

/** public/models/lod/index.json (written by scripts/lod.py): products over their depth-card triangle budget. */
export interface LodEntry {
  lod1: string;
  tris_full: number;
  tris_lod1: number;
  budget: number;
}
export type LodIndex = Record<string, LodEntry>;

/** Which file to load for a product at a tier: the LOD1 in the mid ring when one exists, else the full model; nothing
 *  beyond the far ring. */
export function assetUrlForTier(product: string, fullUrl: string, tier: ExteriorTier, lods: LodIndex): string | null {
  if (tier === 'none') return null;
  if (tier === 'lod' && lods[product]) return lods[product].lod1;
  return fullUrl;
}

export type ZoneMode = 'outside' | 'approach' | 'inside';
export interface ZoneState {
  mode: ZoneMode;
  cell: string | null;
  preload: string[];
}

/** Distance (plan) from a point to the house footprint rectangle (0 inside). */
export function distToFootprint(map: CellMap, p: Vec3): number {
  const rects = [map.footprint, ...map.garage];
  let best = Infinity;
  for (const [x0, y0, x1, y1] of rects) {
    const dx = Math.max(x0 - p[0], 0, p[0] - x1);
    const dy = Math.max(y0 - p[1], 0, p[1] - y1);
    best = Math.min(best, Math.hypot(dx, dy));
  }
  return best;
}

export class ZoneTracker {
  state: ZoneState = { mode: 'outside', cell: null, preload: [] };
  constructor(private map: CellMap) {}

  /** Cells joined to an exterior door: what to start loading as the player walks up. */
  entryCells(p: Vec3): string[] {
    const out: string[] = [];
    for (const pt of this.map.portals) {
      if (pt.kind !== 'door' && pt.kind !== 'open') continue;
      const inside = pt.a === EXTERIOR || pt.a === null ? pt.b : pt.b === EXTERIOR || pt.b === null ? pt.a : null;
      if (!inside) continue;
      const c = portalCenter(pt);
      if (Math.hypot(c[0] - p[0], c[1] - p[1]) <= PRELOAD_DOOR_FT && !out.includes(inside)) out.push(inside);
    }
    return out;
  }

  update(p: Vec3): ZoneState {
    const here = cellAt(this.map, p);
    const prev = this.state;
    if (here) {
      this.state = { mode: 'inside', cell: here, preload: neighbours(this.map, here) };
    } else if (prev.mode === 'inside' && distToFootprint(this.map, p) < HYSTERESIS_FT) {
      // standing in the doorway or the wall plane: stay inside until clearly out
      this.state = prev;
    } else {
      const pre = this.entryCells(p);
      this.state = pre.length ? { mode: 'approach', cell: null, preload: pre } : { mode: 'outside', cell: null, preload: [] };
    }
    return this.state;
  }
}

/** Cells one opening away (doors, cased openings, open edges, stairs). Windows do not make a room "next door". */
export function neighbours(map: CellMap, id: string): string[] {
  const out: string[] = [];
  for (const pt of map.portals) {
    if (pt.kind === 'window') continue;
    const o = pt.a === id ? pt.b : pt.b === id ? pt.a : undefined;
    if (o && o !== EXTERIOR && !out.includes(o)) out.push(o);
  }
  return out;
}

export interface LoadPlan {
  full: Set<string>;
  seen: Set<string>;
  exterior: ExteriorTier;
}

/**
 * What to load now. Inside: the player's cell + its neighbours at full detail, plus anything visible through openings;
 * the outdoors drops to the lod tier unless seen through an opening. Outside / approaching: cells seen through windows
 * and doors (within WINDOW_VIEW_FT) plus the preload set; outdoor items by distance ring.
 */
export function planLoads(map: CellMap, zone: ZoneState, eye: Vec3, inView: InView, eyeDistToHouseFt?: number): LoadPlan {
  const vis = visibleCells(map, eye, inView);
  const full = new Set<string>();
  const seen = new Set<string>();
  if (zone.mode === 'inside' && zone.cell) {
    full.add(zone.cell);
    zone.preload.forEach((c) => full.add(c));
    vis.forEach((_, c) => (full.has(c) ? null : seen.add(c)));
    const seesOut = map.portals.some(
      (pt) => (pt.a === zone.cell || pt.b === zone.cell) && (pt.a === EXTERIOR || pt.b === EXTERIOR) && portalCorners(pt).some(inView),
    );
    return { full, seen, exterior: seesOut ? 'full' : 'lod' };
  }
  zone.preload.forEach((c) => full.add(c));
  vis.forEach((_, c) => (full.has(c) ? null : seen.add(c)));
  return { full, seen, exterior: exteriorTier(eyeDistToHouseFt ?? distToFootprint(map, eye)) };
}

/** Reference-counted asset cache with delayed disposal. Time is injected (ms) so it is testable. */
export class AssetCache<T> {
  private entries = new Map<string, { value: T; refs: number; releasedAt: number | null }>();
  constructor(
    private load: (key: string) => T,
    private dispose: (key: string, value: T) => void,
    private delayMs = UNLOAD_DELAY_MS,
  ) {}

  acquire(key: string): T {
    const e = this.entries.get(key);
    if (e) {
      e.refs += 1;
      e.releasedAt = null;
      return e.value;
    }
    const value = this.load(key);
    this.entries.set(key, { value, refs: 1, releasedAt: null });
    return value;
  }

  release(key: string, nowMs: number): void {
    const e = this.entries.get(key);
    if (!e) return;
    e.refs = Math.max(0, e.refs - 1);
    if (e.refs === 0) e.releasedAt = nowMs;
  }

  /** Dispose everything released longer than the delay; returns the disposed keys. */
  tick(nowMs: number): string[] {
    const gone: string[] = [];
    for (const [k, e] of this.entries) {
      if (e.refs === 0 && e.releasedAt !== null && nowMs - e.releasedAt >= this.delayMs) {
        this.dispose(k, e.value);
        this.entries.delete(k);
        gone.push(k);
      }
    }
    return gone;
  }

  has(key: string): boolean {
    return this.entries.has(key);
  }

  get size(): number {
    return this.entries.size;
  }
}
