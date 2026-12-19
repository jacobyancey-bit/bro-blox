/**
 * Buildable lots — one place that says how big each lot is and where it sits.
 *
 * Sizes come from TOWN_LAYOUT so the fence, sidewalk and lot can never drift apart.
 * To add another lot later (e.g. a second home on West St), add an id to `LotId`
 * and an entry to `LOTS`; the Clear Lot button and helpers work for it automatically.
 */
import type { HouseBlueprint } from '../types/architecture';
import { TOWN_LAYOUT } from './townLayout';
import { cellCenter, deriveGridFromFoundation, parseKey } from '../engine/houseGrid';

export type LotId = 'home';

export interface LotDefinition {
  id: LotId;
  name: string;
  /** East–west size in feet */
  widthFt: number;
  /** North–south size in feet */
  depthFt: number;
  /** Lot center on the XZ ground plane, in feet */
  center: [number, number];
}

export const LOTS: Record<LotId, LotDefinition> = {
  home: {
    id: 'home',
    name: 'Home Lot',
    widthFt: TOWN_LAYOUT.HOME_LOT.widthFt, // 76'
    depthFt: TOWN_LAYOUT.HOME_LOT.depthFt, // 62'
    center: [0, 0],
  },
};

export const DEFAULT_LOT_ID: LotId = 'home';

export function lotBounds(lot: LotDefinition) {
  const [cx, cz] = lot.center;
  return {
    minX: cx - lot.widthFt / 2,
    maxX: cx + lot.widthFt / 2,
    minZ: cz - lot.depthFt / 2,
    maxZ: cz + lot.depthFt / 2,
  };
}

export function isInsideLot(lot: LotDefinition, x: number, z: number): boolean {
  const b = lotBounds(lot);
  return x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ;
}

export interface ClearLotResult {
  blueprint: HouseBlueprint;
  /** Total pieces removed (walls + columns + furniture + concrete/floor squares + roof) */
  removed: number;
}

/**
 * Removes everything built inside the lot: walls, porch columns, furniture,
 * concrete/porch squares, flooring and the roof.
 * Pass a CLONED blueprint; it is changed in place and returned.
 * Things outside the blueprint (driveway, fence, trees, terrain) are left alone.
 */
export function clearLotFromBlueprint(bp: HouseBlueprint, lot: LotDefinition): ClearLotResult {
  let removed = 0;

  const wallsBefore = bp.walls.length;
  bp.walls = bp.walls.filter((w) => {
    const mx = (w.start[0] + w.end[0]) / 2;
    const mz = (w.start[1] + w.end[1]) / 2;
    return !isInsideLot(lot, mx, mz);
  });
  removed += wallsBefore - bp.walls.length;

  const colsBefore = bp.columns.length;
  bp.columns = bp.columns.filter((c) => !isInsideLot(lot, c.position[0], c.position[1]));
  removed += colsBefore - bp.columns.length;

  const furnBefore = bp.furniture.length;
  bp.furniture = bp.furniture.filter((f) => !isInsideLot(lot, f.position[0], f.position[2]));
  removed += furnBefore - bp.furniture.length;

  // Older saves have no square grid yet: build it from the foundation so the slab is cleared too.
  const grid = bp.grid ?? deriveGridFromFoundation(bp);
  const res = grid.resolutionFt;
  const inLot = (k: string) => {
    const [ix, iz] = parseKey(k);
    const [x, z] = cellCenter(ix, iz, res);
    return isInsideLot(lot, x, z);
  };
  const slab = { ...grid.slab };
  const floor = { ...grid.floor };
  for (const k of Object.keys(slab)) {
    if (inLot(k)) {
      delete slab[k];
      removed++;
    }
  }
  for (const k of Object.keys(floor)) {
    if (inLot(k)) delete floor[k];
  }
  bp.grid = { ...grid, slab, floor };

  if (bp.roof && isInsideLot(lot, bp.roof.center[0], bp.roof.center[1])) {
    bp.roof = undefined;
    removed++;
  }

  // No concrete left: shrink the legacy foundation rectangle to nothing so the
  // house collider and anything else that reads it disappear with the house.
  if (Object.keys(slab).length === 0) {
    bp.foundation = { ...bp.foundation, widthFt: 0, depthFt: 0, center: [lot.center[0], lot.center[1]], porchDepthFt: 0 };
  }

  if (bp.walls.length === 0 && bp.furniture.length === 0 && Object.keys(slab).length === 0) {
    bp.name = 'Empty Lot';
    bp.tagline = `A blank ${lot.widthFt}′ × ${lot.depthFt}′ lot, ready to build`;
  }

  return { blueprint: bp, removed };
}
