import type { HouseBlueprint } from '../types/architecture';
import type {
  AutoFloorSettings,
  CellKey,
  FloorCell,
  GridResolutionFt,
  HouseGrid,
  SlabCellKind,
} from '../types/houseGrid';

// ── Heights (feet). Slab top matches the old single-box slab (top at y=0). ──
export const SLAB_TOP_Y = 0;
export const PORCH_TOP_Y = -0.1;
export const SLAB_BOTTOM_Y = -0.52;
export const FLOOR_LIFT_FT = 0.03;
/** Thickened-edge lip around exposed slab edges, like the old +0.8' slab box. */
export const FOOTING_OVERHANG_FT = 0.4;

const EPS = 1e-6;

export const cellKey = (ix: number, iz: number): CellKey => `${ix},${iz}`;

export function parseKey(k: CellKey): [number, number] {
  const c = k.indexOf(',');
  return [Number(k.slice(0, c)), Number(k.slice(c + 1))];
}

export function worldToCell(x: number, z: number, res: GridResolutionFt): [number, number] {
  return [Math.floor(x / res + EPS), Math.floor(z / res + EPS)];
}

export function cellCenter(ix: number, iz: number, res: GridResolutionFt): [number, number] {
  return [(ix + 0.5) * res, (iz + 0.5) * res];
}

export function topOfKind(kind: SlabCellKind): number {
  return kind === 'porch' ? PORCH_TOP_Y : SLAB_TOP_Y;
}

export function defaultAutoSettings(): AutoFloorSettings {
  return { enabled: true, disabledRuleIds: ['open-slab-pavers'], overrides: {} };
}

export function emptyGrid(res: GridResolutionFt = 1): HouseGrid {
  return { version: 1, resolutionFt: res, slab: {}, floor: {}, auto: defaultAutoSettings() };
}

/** Iterate every cell index inside a rectangle given by two corner cells (inclusive). */
export function forEachCellInRect(
  a: [number, number],
  b: [number, number],
  fn: (ix: number, iz: number) => void
): number {
  const x0 = Math.min(a[0], b[0]);
  const x1 = Math.max(a[0], b[0]);
  const z0 = Math.min(a[1], b[1]);
  const z1 = Math.max(a[1], b[1]);
  for (let ix = x0; ix <= x1; ix++) for (let iz = z0; iz <= z1; iz++) fn(ix, iz);
  return (x1 - x0 + 1) * (z1 - z0 + 1);
}

/** Fill world-space bounds [x0,x1) × [z0,z1) with slab squares. */
function fillWorldRect(
  grid: HouseGrid,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  kind: SlabCellKind
) {
  const r = grid.resolutionFt;
  const ix0 = Math.round(x0 / r);
  const ix1 = Math.round(x1 / r) - 1;
  const iz0 = Math.round(z0 / r);
  const iz1 = Math.round(z1 / r) - 1;
  if (ix1 < ix0 || iz1 < iz0) return;
  forEachCellInRect([ix0, iz0], [ix1, iz1], (ix, iz) => {
    grid.slab[cellKey(ix, iz)] = kind;
  });
}

/**
 * Migration: turn the old single-rectangle foundation (+ front porch strip)
 * into individual concrete squares. Pure — does not touch the blueprint.
 */
export function deriveGridFromFoundation(bp: HouseBlueprint, res: GridResolutionFt = 1): HouseGrid {
  const grid = emptyGrid(res);
  const { widthFt, depthFt, center, porchDepthFt = 0 } = bp.foundation;
  const x0 = center[0] - widthFt / 2;
  const x1 = center[0] + widthFt / 2;
  const z0 = center[1] - depthFt / 2;
  const z1 = center[1] + depthFt / 2;
  fillWorldRect(grid, x0, z0, x1, z1, 'slab');
  if (porchDepthFt > 0) {
    fillWorldRect(grid, x0, z1, x1, z1 + porchDepthFt, 'porch');
    promoteEnclosedPorchSquares(bp, grid);
  }
  return grid;
}

/**
 * Migration only: porch squares that sit inside a walled room together with house-slab squares
 * (e.g. a bay window that projects onto the porch) become slab, so the room's floor stays level
 * instead of stepping down 0.1' inside the bay.
 */
function promoteEnclosedPorchSquares(bp: HouseBlueprint, grid: HouseGrid): void {
  const { regions } = detectRegions(bp, grid);
  for (const region of regions) {
    if (!region.enclosed || region.slabCells === 0 || region.porchCells === 0) continue;
    for (const k of region.cells) grid.slab[k] = 'slab';
  }
}

/** Make sure bp.grid exists (mutates the draft). Use inside applyBlueprintEdit. */
export function materializeGrid(bp: HouseBlueprint): HouseGrid {
  if (!bp.grid) bp.grid = deriveGridFromFoundation(bp);
  return bp.grid;
}

// ── Square editing (all mutate the grid passed in: use on a cloned blueprint) ──

export function paintSlabRect(
  grid: HouseGrid,
  a: [number, number],
  b: [number, number],
  kind: SlabCellKind
): number {
  return forEachCellInRect(a, b, (ix, iz) => {
    grid.slab[cellKey(ix, iz)] = kind;
  });
}

/** Erase flooring only, or concrete (which also removes the flooring on it). */
export function eraseRect(
  grid: HouseGrid,
  a: [number, number],
  b: [number, number],
  layer: 'floor' | 'slab'
): number {
  let n = 0;
  forEachCellInRect(a, b, (ix, iz) => {
    const k = cellKey(ix, iz);
    if (layer === 'slab' && grid.slab[k]) {
      delete grid.slab[k];
      delete grid.floor[k];
      n++;
    } else if (layer === 'floor' && grid.floor[k]) {
      delete grid.floor[k];
      n++;
    }
  });
  return n;
}

/**
 * Paint flooring over existing concrete squares only. 'auto' hands the
 * squares back to the auto rules. Returns { painted, skipped } where skipped
 * squares had no concrete under them.
 */
export function paintFloorRect(
  grid: HouseGrid,
  a: [number, number],
  b: [number, number],
  flooring: FloorCell['flooring'] | 'auto'
): { painted: number; skipped: number } {
  let painted = 0;
  let skipped = 0;
  forEachCellInRect(a, b, (ix, iz) => {
    const k = cellKey(ix, iz);
    if (!grid.slab[k]) {
      skipped++;
      return;
    }
    if (flooring === 'auto') {
      if (grid.floor[k]?.source === 'manual') delete grid.floor[k];
    } else {
      grid.floor[k] = { flooring, source: 'manual' };
    }
    painted++;
  });
  return { painted, skipped };
}

/**
 * Switch between 1' and 1/2' squares. Refining splits every square into 4.
 * Coarsening keeps a 1' square if any of its 4 half-squares existed and
 * reports how many 1' squares changed shape so the UI can warn.
 */
export function setGridResolution(
  grid: HouseGrid,
  res: GridResolutionFt
): { grid: HouseGrid; reshaped: number } {
  if (grid.resolutionFt === res) return { grid, reshaped: 0 };
  const next: HouseGrid = { ...grid, resolutionFt: res, slab: {}, floor: {} };
  if (res === 0.5) {
    for (const [k, kind] of Object.entries(grid.slab)) {
      const [ix, iz] = parseKey(k);
      for (let dx = 0; dx < 2; dx++)
        for (let dz = 0; dz < 2; dz++) {
          const nk = cellKey(ix * 2 + dx, iz * 2 + dz);
          next.slab[nk] = kind;
          if (grid.floor[k]) next.floor[nk] = { ...grid.floor[k] };
        }
    }
    return { grid: next, reshaped: 0 };
  }
  // 0.5 → 1
  const groups = new Map<CellKey, CellKey[]>();
  for (const k of Object.keys(grid.slab)) {
    const [ix, iz] = parseKey(k);
    const gk = cellKey(Math.floor(ix / 2), Math.floor(iz / 2));
    const arr = groups.get(gk);
    if (arr) arr.push(k);
    else groups.set(gk, [k]);
  }
  let reshaped = 0;
  for (const [gk, subs] of groups) {
    if (subs.length < 4) reshaped++;
    const kinds = subs.map((s) => grid.slab[s]);
    next.slab[gk] = kinds.filter((x) => x === 'slab').length >= kinds.length / 2 ? 'slab' : 'porch';
    const floors = subs.map((s) => grid.floor[s]).filter(Boolean) as FloorCell[];
    if (floors.length) {
      const manual = floors.filter((f) => f.source === 'manual');
      const pool = manual.length ? manual : floors;
      const tally = new Map<string, number>();
      pool.forEach((f) => tally.set(f.flooring, (tally.get(f.flooring) ?? 0) + 1));
      const top = [...tally.entries()].sort((p, q) => q[1] - p[1])[0][0];
      const pick = pool.find((f) => f.flooring === top)!;
      next.floor[gk] = { ...pick };
    }
  }
  return { grid: next, reshaped };
}

// ── Keep the legacy foundation rectangle (and the roof) in step with the squares ──

export function slabBounds(grid: HouseGrid, kinds: SlabCellKind[] = ['slab']) {
  const r = grid.resolutionFt;
  let x0 = Infinity,
    x1 = -Infinity,
    z0 = Infinity,
    z1 = -Infinity;
  for (const [k, kind] of Object.entries(grid.slab)) {
    if (!kinds.includes(kind)) continue;
    const [ix, iz] = parseKey(k);
    x0 = Math.min(x0, ix * r);
    x1 = Math.max(x1, (ix + 1) * r);
    z0 = Math.min(z0, iz * r);
    z1 = Math.max(z1, (iz + 1) * r);
  }
  return Number.isFinite(x0) ? { x0, x1, z0, z1 } : null;
}

/**
 * Other systems (roof, porch columns, terrain flattening, furniture zone
 * checks) still read bp.foundation. After square edits we rewrite it as the
 * bounding box of the slab squares, and slide/resize the roof by the same
 * amount so its overhang is preserved.
 */
export function syncFoundationFromGrid(bp: HouseBlueprint): void {
  const grid = bp.grid;
  if (!grid) return;
  const b = slabBounds(grid, ['slab']) ?? slabBounds(grid, ['slab', 'porch']);
  if (!b) return;
  const old = { ...bp.foundation, center: [...bp.foundation.center] as [number, number] };
  const widthFt = +(b.x1 - b.x0).toFixed(3);
  const depthFt = +(b.z1 - b.z0).toFixed(3);
  const center: [number, number] = [+((b.x0 + b.x1) / 2).toFixed(3), +((b.z0 + b.z1) / 2).toFixed(3)];

  const porch = slabBounds(grid, ['porch']);
  const porchDepthFt = porch && porch.z1 > b.z1 ? +(porch.z1 - b.z1).toFixed(3) : 0;

  bp.foundation = { ...bp.foundation, widthFt, depthFt, center, porchDepthFt };

  const changed =
    old.widthFt !== widthFt ||
    old.depthFt !== depthFt ||
    old.center[0] !== center[0] ||
    old.center[1] !== center[1];
  if (changed && bp.roof) {
    bp.roof = {
      ...bp.roof,
      widthFt: widthFt + (bp.roof.widthFt - old.widthFt),
      depthFt: depthFt + (bp.roof.depthFt - old.depthFt),
      center: [
        center[0] + (bp.roof.center[0] - old.center[0]),
        center[1] + (bp.roof.center[1] - old.center[1]),
      ],
    };
  }
}

// ── Rooms: flood-fill concrete squares, walls block movement between squares ──

export interface GridRegion {
  id: number;
  cells: CellKey[];
  /** True when every border of the region is closed by a wall. */
  enclosed: boolean;
  slabCells: number;
  porchCells: number;
  areaSqFt: number;
}

type Seg = [number, number, number, number];

function orient(ax: number, az: number, bx: number, bz: number, cx: number, cz: number) {
  const v = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
  return Math.abs(v) < 1e-9 ? 0 : v > 0 ? 1 : -1;
}
function onSeg(ax: number, az: number, bx: number, bz: number, px: number, pz: number) {
  return (
    Math.min(ax, bx) - 1e-9 <= px &&
    px <= Math.max(ax, bx) + 1e-9 &&
    Math.min(az, bz) - 1e-9 <= pz &&
    pz <= Math.max(az, bz) + 1e-9
  );
}
/** Inclusive segment intersection (touching counts). */
export function segmentsIntersect(p: Seg, q: Seg): boolean {
  const [ax, az, bx, bz] = p;
  const [cx, cz, dx, dz] = q;
  const o1 = orient(ax, az, bx, bz, cx, cz);
  const o2 = orient(ax, az, bx, bz, dx, dz);
  const o3 = orient(cx, cz, dx, dz, ax, az);
  const o4 = orient(cx, cz, dx, dz, bx, bz);
  if (o1 !== o2 && o3 !== o4) return true;
  if (o1 === 0 && onSeg(ax, az, bx, bz, cx, cz)) return true;
  if (o2 === 0 && onSeg(ax, az, bx, bz, dx, dz)) return true;
  if (o3 === 0 && onSeg(cx, cz, dx, dz, ax, az)) return true;
  if (o4 === 0 && onSeg(cx, cz, dx, dz, bx, bz)) return true;
  return false;
}

export function detectRegions(
  bp: HouseBlueprint,
  grid: HouseGrid
): { regions: GridRegion[]; regionOf: Map<CellKey, number> } {
  const r = grid.resolutionFt;
  const walls: Seg[] = bp.walls.map((w) => [w.start[0], w.start[1], w.end[0], w.end[1]]);
  const blocked = (ax: number, az: number, bx: number, bz: number) => {
    const s: Seg = [ax, az, bx, bz];
    for (const w of walls) {
      // quick reject by bounding box
      if (Math.max(w[0], w[2]) < Math.min(ax, bx) - 1e-9) continue;
      if (Math.min(w[0], w[2]) > Math.max(ax, bx) + 1e-9) continue;
      if (Math.max(w[1], w[3]) < Math.min(az, bz) - 1e-9) continue;
      if (Math.min(w[1], w[3]) > Math.max(az, bz) + 1e-9) continue;
      if (segmentsIntersect(s, w)) return true;
    }
    return false;
  };

  const regionOf = new Map<CellKey, number>();
  const regions: GridRegion[] = [];
  const dirs: [number, number][] = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  for (const start of Object.keys(grid.slab)) {
    if (regionOf.has(start)) continue;
    const id = regions.length;
    const region: GridRegion = { id, cells: [], enclosed: true, slabCells: 0, porchCells: 0, areaSqFt: 0 };
    const stack = [start];
    regionOf.set(start, id);
    while (stack.length) {
      const k = stack.pop()!;
      region.cells.push(k);
      if (grid.slab[k] === 'porch') region.porchCells++;
      else region.slabCells++;
      const [ix, iz] = parseKey(k);
      const [cx, cz] = cellCenter(ix, iz, r);
      for (const [dx, dz] of dirs) {
        const nx = ix + dx;
        const nz = iz + dz;
        const [ncx, ncz] = cellCenter(nx, nz, r);
        if (blocked(cx, cz, ncx, ncz)) continue;
        const nk = cellKey(nx, nz);
        if (!grid.slab[nk]) {
          region.enclosed = false; // an open edge to the yard
          continue;
        }
        if (!regionOf.has(nk)) {
          regionOf.set(nk, id);
          stack.push(nk);
        }
      }
    }
    region.areaSqFt = region.cells.length * r * r;
    regions.push(region);
  }
  return { regions, regionOf };
}
