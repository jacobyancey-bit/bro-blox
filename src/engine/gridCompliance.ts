import type { FurnitureType, HouseBlueprint } from '../types/architecture';
import { FURNITURE_RULES, getFurnitureRule } from '../data/furnitureRules';
import { evaluateFurniturePlacement } from './furniturePlacement';

export const HALF = 0.5;
const EPS = 1e-6;

/** Positions are stored to 3 decimals (snapTo/toFixed(3)), so "on the grid" allows that rounding. */
const ON_STEP_TOL = 1e-3;
export const onStep = (v: number, step = HALF) => Math.abs(v - Math.round(v / step) * step) < ON_STEP_TOL;
export const snapTo = (v: number, step = HALF) => +(Math.round(v / step) * step).toFixed(3);
export const ceilTo = (v: number, step = HALF) => +(Math.ceil(v / step - EPS) * step).toFixed(3);

type Mount = 'floor' | 'rug' | 'wall' | 'window' | 'ceiling' | 'surface' | string;

/**
 * The square-grid footprint used for snapping and collision. The 3D model is
 * not resized; only the box the placement engine reasons about.
 *  - floor / rug items: width and depth round UP to the next 1/2'
 *  - wall / window items: width rounds up; depth stays (keeps them flush to the wall)
 *  - surface / ceiling items: unchanged (they sit on another item)
 */
export function gridFootprint(
  footprint: readonly [number, number, number] | number[],
  mount: Mount
): [number, number, number] {
  const [w, d, h] = footprint as [number, number, number];
  if (mount === 'floor' || mount === 'rug') return [ceilTo(w), ceilTo(d), h];
  if (mount === 'wall' || mount === 'window') return [ceilTo(w), d, h];
  return [w, d, h];
}

function rotatedHalfExtents(w: number, d: number, rotY: number): [number, number] {
  const c = Math.abs(Math.cos(rotY));
  const s = Math.abs(Math.sin(rotY));
  return [(w * c + d * s) / 2, (w * s + d * c) / 2];
}

// ── Audit ─────────────────────────────────────────────────────────────────

export type AuditStatus = 'ok' | 'off-grid' | 'not-editable';

export interface AuditRow {
  category: 'foundation' | 'flooring' | 'wall' | 'opening' | 'column' | 'furniture' | 'roof';
  id: string;
  label: string;
  status: AuditStatus;
  detail: string;
  fix: string;
}

export function auditBlueprint(bp: HouseBlueprint): AuditRow[] {
  const rows: AuditRow[] = [];
  const hasGrid = !!bp.grid;

  rows.push({
    category: 'foundation',
    id: 'foundation',
    label: `Concrete slab ${bp.foundation.widthFt}' × ${bp.foundation.depthFt}'`,
    status: hasGrid ? 'ok' : 'not-editable',
    detail: hasGrid
      ? `${Object.keys(bp.grid!.slab).length} squares at ${bp.grid!.resolutionFt}'`
      : 'One solid rectangle; no per-square editing.',
    fix: 'Use the Concrete Squares tool once (or Snap to grid) to convert it into squares.',
  });
  rows.push({
    category: 'flooring',
    id: 'flooring',
    label: 'Interior floor / porch deck',
    status: hasGrid ? 'ok' : 'not-editable',
    detail: hasGrid
      ? `${Object.keys(bp.grid!.floor).length} flooring squares`
      : 'Single hardwood box + single porch box; not hoverable or editable.',
    fix: 'Flooring now lives on the squares; auto rules fill it.',
  });

  for (const w of bp.walls) {
    const ok = [...w.start, ...w.end].every((v) => onStep(v));
    rows.push({
      category: 'wall',
      id: w.id,
      label: w.label,
      status: ok ? 'ok' : 'off-grid',
      detail: `(${w.start}) → (${w.end})`,
      fix: 'Snap endpoints to 1/2′.',
    });
    for (const o of w.openings ?? []) {
      const ok2 = onStep(o.offsetFt) && onStep(o.widthFt);
      rows.push({
        category: 'opening',
        id: o.id,
        label: `${o.type} in ${w.label}`,
        status: ok2 ? 'ok' : 'off-grid',
        detail: `offset ${o.offsetFt}′, width ${o.widthFt}′ (position is fixed once framed)`,
        fix: 'Snap offset/width to 1/2′; use moveOpening/resizeOpening to edit.',
      });
    }
  }

  for (const c of bp.columns) {
    const ok = c.position.every((v) => onStep(v));
    rows.push({
      category: 'column',
      id: c.id,
      label: `Porch column (${c.style})`,
      status: ok ? 'ok' : 'off-grid',
      detail: `at (${c.position})`,
      fix: 'Snap to 1/2′.',
    });
  }

  for (const f of bp.furniture) {
    const rule = getFurnitureRule(f.type);
    const [gw, gd] = gridFootprint(rule.footprint, rule.mount);
    // The grid box (gw × gd) is always on the ½′ grid; what matters is where it sits.
    let posOk = true;
    if (rule.mount === 'floor' || rule.mount === 'rug') {
      const [hx, hz] = rotatedHalfExtents(gw, gd, f.rotationY);
      // On the grid, or resting exactly where placement puts it (e.g. flush against a wall)
      posOk = (onStep(f.position[0] - hx) && onStep(f.position[2] - hz)) || isPlacementResolved(bp, f);
    }
    rows.push({
      category: 'furniture',
      id: f.id,
      label: f.customName ?? f.type,
      status: posOk ? 'ok' : 'off-grid',
      detail: `footprint ${rule.footprint[0]}′×${rule.footprint[1]}′ → grid ${gw}′×${gd}′${posOk ? '' : ', edges off grid'}`,
      fix: 'gridFootprint() in placement + Snap to grid.',
    });
  }

  if (bp.roof) {
    rows.push({
      category: 'roof',
      id: 'roof',
      label: `${bp.roof.style} roof`,
      status: 'ok',
      detail: 'Follows the slab: resized with the squares, overhang kept.',
      fix: '—',
    });
  }
  return rows;
}

export function auditFurnitureCatalog() {
  return Object.entries(FURNITURE_RULES).map(([type, rule]) => {
    const [gw, gd] = gridFootprint(rule.footprint, rule.mount);
    const ok = onStep(rule.footprint[0]) && (rule.mount === 'wall' || onStep(rule.footprint[1]));
    return { type, mount: rule.mount, footprint: rule.footprint, grid: [gw, gd], ok };
  });
}

// ── One-click repair ──────────────────────────────────────────────────────

type Furn = HouseBlueprint['furniture'][number];

function placementAt(bp: HouseBlueprint, f: Furn, x: number, z: number, exactSpot = false) {
  return evaluateFurniturePlacement({
    type: f.type as FurnitureType,
    rawX: x,
    rawZ: z,
    rotationY: f.rotationY,
    blueprint: bp,
    ignoreId: f.id,
    fineSnap: true,
    exactSpot,
  });
}

const sameRot = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < 1e-3;

/** True when the placement engine, asked to place this item where it stands, leaves it there. */
function isPlacementResolved(bp: HouseBlueprint, f: Furn): boolean {
  const r = placementAt(bp, f, f.position[0], f.position[2]);
  return (
    r.valid &&
    !!r.snappedWallLabel &&
    sameRot(r.rotationY, f.rotationY) &&
    Math.hypot(r.position[0] - f.position[0], r.position[2] - f.position[2]) < 1e-3
  );
}

/** Furthest the placement engine may move an item away from its grid-snapped spot during Snap. */
const MAX_PLACEMENT_ADJUST_FT = 0.5;

/**
 * Snap every existing item to the 1/2′ grid. Mutates the draft; returns how many items moved.
 * Floor items go through the placement engine at their snapped spot, so wall-backed pieces stay
 * flush and nothing is pushed into a wall or another piece. A move that would turn a placeable
 * item into an unplaceable one is skipped (the item stays where it was).
 */
export function normalizeBlueprintToGrid(bp: HouseBlueprint): number {
  let moved = 0;
  const snapPt = (p: [number, number]): [number, number] => {
    const q: [number, number] = [snapTo(p[0]), snapTo(p[1])];
    if (q[0] !== p[0] || q[1] !== p[1]) moved++;
    return q;
  };

  for (const w of bp.walls) {
    w.start = snapPt(w.start);
    w.end = snapPt(w.end);
    const len = Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1]);
    for (const o of w.openings ?? []) {
      const width = Math.max(HALF, snapTo(o.widthFt));
      const offset = Math.min(Math.max(HALF, snapTo(o.offsetFt)), Math.max(HALF, snapTo(len - width - HALF)));
      if (width !== o.widthFt || offset !== o.offsetFt) moved++;
      o.widthFt = width;
      o.offsetFt = offset;
    }
  }
  for (const c of bp.columns) c.position = snapPt(c.position);

  for (const f of bp.furniture) {
    const rule = getFurnitureRule(f.type as FurnitureType);
    if (rule.mount !== 'floor' && rule.mount !== 'rug') continue;
    if (isPlacementResolved(bp, f)) continue; // already flush where placement wants it
    const [gw, gd] = gridFootprint(rule.footprint, rule.mount);
    const [hx, hz] = rotatedHalfExtents(gw, gd, f.rotationY);
    const sx = +(snapTo(f.position[0] - hx) + hx).toFixed(3);
    const sz = +(snapTo(f.position[2] - hz) + hz).toFixed(3);

    const wasValid = placementAt(bp, f, f.position[0], f.position[2], true).valid;
    let x = sx;
    let z = sz;
    // 1. The engine's own spot near the snapped one (keeps wall-backed pieces flush)
    const r = placementAt(bp, f, sx, sz);
    const adjust = Math.hypot(r.position[0] - sx, r.position[2] - sz);
    if (r.valid && sameRot(r.rotationY, f.rotationY) && adjust <= MAX_PLACEMENT_ADJUST_FT) {
      x = r.position[0];
      z = r.position[2];
    } else if (wasValid && !placementAt(bp, f, sx, sz, true).valid) {
      // 2. Otherwise the plain snapped spot, but only if it is clear of walls and other pieces
      continue; // no safe on-grid spot nearby: leave a good placement as it is
    }
    if (x !== f.position[0] || z !== f.position[2]) moved++;
    f.position = [x, f.position[1], z];
  }
  return moved;
}

/** Move a framed opening along its wall, on the 1/2′ grid, keeping 1/2′ clear of each end. */
export function moveOpening(bp: HouseBlueprint, wallId: string, openingId: string, offsetFt: number): boolean {
  const w = bp.walls.find((x) => x.id === wallId);
  const o = w?.openings.find((x) => x.id === openingId);
  if (!w || !o) return false;
  const len = Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1]);
  const max = snapTo(len - o.widthFt - HALF);
  o.offsetFt = Math.min(Math.max(HALF, snapTo(offsetFt)), max);
  return true;
}

export function resizeOpening(bp: HouseBlueprint, wallId: string, openingId: string, widthFt: number): boolean {
  const w = bp.walls.find((x) => x.id === wallId);
  const o = w?.openings.find((x) => x.id === openingId);
  if (!w || !o) return false;
  const len = Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1]);
  o.widthFt = Math.min(Math.max(1, snapTo(widthFt)), snapTo(len - o.offsetFt - HALF));
  return true;
}
