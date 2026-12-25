/**
 * Collision for placed 3D pieces (walls, doors, furniture, vehicles): every spec's `colliders` boxes, turned
 * with the piece, block the avatar's circle, a vehicle's box and the camera boom.
 *
 * - Boxes above head height (roofs, door headers) and boxes low enough to step on never block.
 * - A door leaf blocks its opening until it is opened; a garage door blocks until its panel is up.
 * - A piece that appears on top of the avatar is let through until she has walked clear of it.
 */
import { getInteractiveAssetSpec } from '../data/assets';
import type { AssetColliderBox, InteractiveAssetSpec } from '../data/assets/types';

export interface SolidPiece {
  uid?: string;
  specId: string;
  position: readonly [number, number, number];
  rotationY: number;
  scaleX?: number;
  partStates?: Record<string, boolean>;
  carriedByVehicleUid?: string;
}

/** Oriented box on the ground plane: centre, half sizes, axes from yaw, and its height range. */
export interface Obb {
  x: number;
  z: number;
  hx: number;
  hz: number;
  yaw: number;
  y0: number;
  y1: number;
}

/** Anything whose underside is above this never touches the avatar (ft). */
export const HEAD_CLEAR_FT = 5.9;
/** Anything lower than this is stepped onto (ft). */
export const STEP_ON_FT = 0.7;

const DOOR_LEAF: Record<string, { node: string; box: AssetColliderBox }> = {
  arch_door_frame_entry: { node: 'Door_Leaf', box: { center: [0, 3.5, 0], size: [3.3, 7, 0.3] } },
  arch_door_modular: { node: 'Socket_Door_Leaf', box: { center: [0, 3.5, 0], size: [3.3, 7, 0.3] } },
};

function leafOf(spec: InteractiveAssetSpec): { node: string; box: AssetColliderBox } | null {
  if (DOOR_LEAF[spec.id]) return DOOR_LEAF[spec.id];
  if (spec.id.startsWith('arch_garage_door_')) {
    return { node: 'Garage_Door_Panel', box: { center: [0, 3.5, 0], size: [8.7, 7, 0.3] } };
  }
  return null;
}

const boxObb = (p: SolidPiece, b: AssetColliderBox): Obb => {
  const c = Math.cos(p.rotationY), s = Math.sin(p.rotationY), k = p.scaleX ?? 1;
  const lx = b.center[0] * k, lz = b.center[2];
  return {
    x: p.position[0] + lx * c + lz * s,
    z: p.position[2] - lx * s + lz * c,
    hx: (b.size[0] * k) / 2,
    hz: b.size[2] / 2,
    yaw: p.rotationY,
    y0: p.position[1] + b.center[1] - b.size[1] / 2,
    y1: p.position[1] + b.center[1] + b.size[1] / 2,
  };
};

/** Tall lamps whose arm hangs over the road: only the pole can be bumped into. Value: half the width of its base, ft. */
const POLE_HALF_FT: Readonly<Record<string, number>> = { street_light_cobra_30ft: 0.8 };

/** Every box of a piece right now (closed door leaves included), whatever its height. */
export function pieceBoxes(p: SolidPiece): Obb[] {
  const spec = getInteractiveAssetSpec(p.specId);
  if (!spec) return [];
  const pole = POLE_HALF_FT[p.specId];
  if (pole) return [boxObb(p, { center: [0, spec.heightFt / 2, 0], size: [pole * 2, spec.heightFt, pole * 2] })];
  const out = spec.colliders.map((b) => boxObb(p, b));
  const leaf = leafOf(spec);
  if (leaf && !p.partStates?.[leaf.node]) out.push(boxObb(p, leaf.box));
  return out;
}

const blocksBody = (b: Obb, feetY: number) => b.y0 < feetY + HEAD_CLEAR_FT && b.y1 > feetY + STEP_ON_FT;

/** Box → local offset of a point: lx along the box's X axis (cos, −sin), lz along its Z axis (sin, cos). */
const toLocal = (b: Obb, x: number, z: number) => {
  const c = Math.cos(b.yaw), s = Math.sin(b.yaw), dx = x - b.x, dz = z - b.z;
  return { lx: dx * c - dz * s, lz: dx * s + dz * c };
};

export function circleHitsObb(b: Obb, x: number, z: number, r: number): boolean {
  const { lx, lz } = toLocal(b, x, z);
  const ex = Math.max(0, Math.abs(lx) - b.hx), ez = Math.max(0, Math.abs(lz) - b.hz);
  return ex * ex + ez * ez < r * r;
}

/** Pushes a circle out of a box along the shortest way; unchanged when they do not overlap. */
export function pushCircleOut(b: Obb, x: number, z: number, r: number): { x: number; z: number } {
  const { lx, lz } = toLocal(b, x, z);
  const qx = Math.max(-b.hx, Math.min(b.hx, lx)), qz = Math.max(-b.hz, Math.min(b.hz, lz));
  let nx = lx - qx, nz = lz - qz;
  let d = Math.hypot(nx, nz);
  if (d >= r) return { x, z };
  if (d < 1e-6) {
    const ox = b.hx - Math.abs(lx), oz = b.hz - Math.abs(lz);
    if (ox < oz) { nx = Math.sign(lx || 1); nz = 0; d = -ox; } else { nx = 0; nz = Math.sign(lz || 1); d = -oz; }
  } else { nx /= d; nz /= d; }
  const push = r - d, c = Math.cos(b.yaw), s = Math.sin(b.yaw);
  return { x: x + (nx * c + nz * s) * push, z: z + (-nx * s + nz * c) * push };
}

/** Separating-axis test for two boxes on the ground plane; `slack` shrinks both so touching is not overlap. */
export function obbOverlap(a: Obb, b: Obb, slack = 0): boolean {
  const axes = [a.yaw, a.yaw + Math.PI / 2, b.yaw, b.yaw + Math.PI / 2];
  const half = (o: Obb, ax: number, az: number) => {
    const c = Math.cos(o.yaw), s = Math.sin(o.yaw);
    return Math.max(0, o.hx - slack) * Math.abs(ax * c - az * s) + Math.max(0, o.hz - slack) * Math.abs(ax * s + az * c);
  };
  for (const t of axes) {
    const ax = Math.cos(t), az = -Math.sin(t);
    if (Math.abs((b.x - a.x) * ax + (b.z - a.z) * az) >= half(a, ax, az) + half(b, ax, az)) return false;
  }
  return true;
}

const BROAD_FT = 14;

/** uids she started a step inside of (built on top of her): walk-through until she is clear. */
const ghosted = new Set<string>();
export const resetAssetGhosts = () => ghosted.clear();

/** The avatar's circle against placed pieces. `exempt`: vehicle being driven / entered. */
export function resolveAssetCollision(
  fromX: number, fromZ: number, x: number, z: number, r: number,
  pieces: readonly SolidPiece[], feetY = 0, exempt: string | null = null
): { x: number; z: number } {
  let px = x, pz = z;
  const near: { key: string; boxes: Obb[] }[] = [];
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (p.carriedByVehicleUid || (exempt && p.uid === exempt)) continue;
    if (Math.abs(p.position[0] - x) > BROAD_FT || Math.abs(p.position[2] - z) > BROAD_FT) continue;
    const boxes = pieceBoxes(p).filter((b) => blocksBody(b, feetY));
    if (!boxes.length) continue;
    const key = p.uid ?? '';
    if (key) {
      const deep = boxes.some((b) => circleHitsObb(b, fromX, fromZ, r - 0.12));
      if (deep) ghosted.add(key);
      else if (ghosted.has(key) && !boxes.some((b) => circleHitsObb(b, fromX, fromZ, r))) ghosted.delete(key);
      if (ghosted.has(key)) continue;
    }
    near.push({ key, boxes });
  }
  for (let k = 0; k < 2; k++) {
    for (const n of near) for (const b of n.boxes) ({ x: px, z: pz } = pushCircleOut(b, px, pz, r));
  }
  return { x: px, z: pz };
}

/** Height of the piece she is standing on (floors, porch decks, rugs): the step-over lift under her feet. */
export function assetStepAt(x: number, z: number, pieces: readonly SolidPiece[]): number {
  let top = 0;
  for (const p of pieces) {
    if (Math.abs(p.position[0] - x) > 6 || Math.abs(p.position[2] - z) > 6 || p.position[1] > 0.6) continue;
    const spec = getInteractiveAssetSpec(p.specId);
    if (!spec || spec.colliders.length || spec.heightFt > 0.55) continue;
    const { lx, lz } = toLocal({ x: p.position[0], z: p.position[2], hx: 0, hz: 0, yaw: p.rotationY, y0: 0, y1: 0 }, x, z);
    if (Math.abs(lx) <= spec.footprintFt[0] / 2 && Math.abs(lz) <= spec.footprintFt[1] / 2) top = Math.max(top, p.position[1] + spec.heightFt);
  }
  return Math.min(0.5, top);
}

/** Longest camera boom (ft) from a focus point along a unit direction before it meets a tall wall piece. */
export function clampBoomToAssets(
  fx: number, fy: number, fz: number, dx: number, dy: number, dz: number, len: number, pieces: readonly SolidPiece[]
): number {
  let best = len;
  for (const p of pieces) {
    if (Math.abs(p.position[0] - fx) > len + 5 || Math.abs(p.position[2] - fz) > len + 5) continue;
    const spec = getInteractiveAssetSpec(p.specId);
    if (!spec || spec.heightFt < 7 || !spec.colliders.length || spec.footprintFt[1] > 1.2) continue;
    // A wall blocks the view over its whole face (windows and doorways included), so the camera never pops through.
    const b = boxObb(p, { center: [0, spec.heightFt / 2, 0], size: [spec.footprintFt[0], spec.heightFt, spec.footprintFt[1] + 0.5] });
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw), o = toLocal(b, fx, fz);
    const ldx = dx * c - dz * s, ldz = dx * s + dz * c;
    let t0 = 0, t1 = best;
    for (const [p0, d, lo, hi] of [[o.lx, ldx, -b.hx, b.hx], [o.lz, ldz, -b.hz, b.hz], [fy, dy, b.y0, b.y1]] as const) {
      if (Math.abs(d) < 1e-6) { if (p0 < lo || p0 > hi) { t0 = 1; t1 = 0; } continue; }
      const a = (lo - p0) / d, e = (hi - p0) / d;
      t0 = Math.max(t0, Math.min(a, e)); t1 = Math.min(t1, Math.max(a, e));
    }
    if (t0 <= t1 && t0 > 0) best = Math.min(best, Math.max(0.6, t0 - 0.15));
  }
  return best;
}

/** Extra solids that are not in the player's save (the demo town's buildings and cars). */
export interface WorldSolids {
  pieces: readonly SolidPiece[];
  /** Moving things as boxes (cars) and circles (people), this frame. */
  boxes: () => readonly Obb[];
  circles: () => readonly { x: number; z: number; r: number }[];
  /** Breakable things still standing: solid to people; cars go through `crash`. */
  things?: () => readonly Obb[];
  /** Solid things up on the roofs, with the height of their tops. */
  high?: () => readonly (Obb & { y1: number })[];
  /** Ground too steep to walk or drive on: the way down it, or null. */
  steep?: (x: number, z: number) => { x: number; z: number } | null;
  /** Things that give way when a vehicle hits them hard. True when it stops the vehicle. */
  crash?: (body: Obb) => boolean;
}
export const worldSolids: { current: WorldSolids | null } = { current: null };

/** Static pieces near a point, bucketed once so a town of hundreds of pieces costs nothing per frame. */
let bucketOf: readonly SolidPiece[] | null = null;
const buckets = new Map<string, SolidPiece[]>();
const CELL = 24;
export function townPiecesNear(x: number, z: number): readonly SolidPiece[] {
  const src = worldSolids.current?.pieces;
  if (!src) return [];
  if (bucketOf !== src) {
    bucketOf = src;
    buckets.clear();
    for (const p of src) {
      const cx = Math.floor(p.position[0] / CELL), cz = Math.floor(p.position[2] / CELL);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        const k = `${cx + i},${cz + j}`;
        const list = buckets.get(k);
        if (list) list.push(p); else buckets.set(k, [p]);
      }
    }
  }
  return buckets.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? [];
}

/** The avatar against the town: buildings, street furniture, cars and people. */
export function resolveWorldSolids(fromX: number, fromZ: number, x: number, z: number, r: number, feetY = 0): { x: number; z: number } {
  const w = worldSolids.current;
  if (!w) return { x, z };
  let p = resolveAssetCollision(fromX, fromZ, x, z, r, townPiecesNear(x, z), feetY);
  // A rock face: no walking up it, and no standing on it.
  if (w.steep && !w.steep(fromX, fromZ) && w.steep(p.x, p.z)) { const s = w.steep(p.x, p.z)!; if ((p.x - fromX) * s.x + (p.z - fromZ) * s.z < 0) p = { x: w.steep(p.x, fromZ) ? fromX : p.x, z: fromZ }; }
  const slip = w.steep?.(p.x, p.z); if (slip) p = { x: p.x + slip.x * 0.12, z: p.z + slip.z * 0.12 };
  if (feetY > 6) { for (const b of w.high?.() ?? []) if (feetY < b.y1 - 0.4 && Math.abs(b.x - p.x) < 20 && Math.abs(b.z - p.z) < 20) p = pushCircleOut(b, p.x, p.z, r); return p; }
  for (const b of w.things?.() ?? []) if (b.y1 > feetY + STEP_ON_FT && Math.abs(b.x - p.x) < 6 && Math.abs(b.z - p.z) < 6) p = pushCircleOut(b, p.x, p.z, r);
  for (const b of w.boxes()) if (Math.abs(b.x - p.x) < 16 && Math.abs(b.z - p.z) < 16) p = pushCircleOut(b, p.x, p.z, r);
  for (const c of w.circles()) {
    const d = Math.hypot(p.x - c.x, p.z - c.z), min = r + c.r;
    if (d < min && d > 1e-6) p = { x: c.x + ((p.x - c.x) / d) * min, z: c.z + ((p.z - c.z) / d) * min };
  }
  return p;
}

/** True when a vehicle's body box would touch a wall, a building, another car or a person. */
export function vehicleBlocked(x: number, z: number, yaw: number, len: number, wide: number, pieces: readonly SolidPiece[], selfUid: string): boolean {
  const body: Obb = { x, z, hx: wide / 2, hz: len / 2, yaw, y0: 0, y1: 6 };
  const hits = (list: readonly SolidPiece[]) => list.some((p) => {
    if (p.uid === selfUid || p.carriedByVehicleUid) return false;
    if (Math.abs(p.position[0] - x) > 20 || Math.abs(p.position[2] - z) > 20) return false;
    return pieceBoxes(p).some((b) => b.y0 < 6 && b.y1 > STEP_ON_FT && obbOverlap(body, b));
  });
  if (hits(pieces) || hits(townPiecesNear(x, z))) return true;
  const w = worldSolids.current;
  if (!w) return false;
  if (w.steep) { const s = Math.sin(yaw) * (len / 2), c = Math.cos(yaw) * (len / 2); if (w.steep(x + s, z + c) || w.steep(x - s, z - c)) return true; }
  if (w.crash?.(body)) return true;
  return w.boxes().some((b) => obbOverlap(body, b)) || w.circles().some((c) => circleHitsObb(body, c.x, c.z, c.r));
}
