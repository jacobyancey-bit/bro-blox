import type { HouseBlueprint } from '../types/architecture';
import type { HouseGrid } from '../types/houseGrid';
import { AUTO_FLOOR_RULES } from '../data/flooringCatalog';
import { cellKey, deriveGridFromFoundation, detectRegions, syncFoundationFromGrid, worldToCell } from './houseGrid';

export interface AutoFloorSummary {
  byRule: Record<string, number>;
  manual: number;
  bare: number;
  rooms: { enclosed: number; open: number };
}

/**
 * Lay flooring on every concrete square that has no manual flooring, using
 * AUTO_FLOOR_RULES. Mutates bp.grid. With force=false it does nothing when the
 * player switched auto flooring off (existing auto squares are kept as-is).
 */
export function applyAutoFlooring(bp: HouseBlueprint, opts: { force?: boolean } = {}): AutoFloorSummary {
  const grid = bp.grid as HouseGrid;
  const summary: AutoFloorSummary = { byRule: {}, manual: 0, bare: 0, rooms: { enclosed: 0, open: 0 } };
  if (!grid) return summary;

  // Flooring can only sit on concrete.
  for (const k of Object.keys(grid.floor)) if (!grid.slab[k]) delete grid.floor[k];

  if (!grid.auto.enabled && !opts.force) return summary;

  const { regions, regionOf } = detectRegions(bp, grid);
  regions.forEach((r) => (r.enclosed ? summary.rooms.enclosed++ : summary.rooms.open++));

  // Which furniture stands in which room.
  const roomItems = regions.map(() => new Set<string>());
  for (const f of bp.furniture) {
    const [ix, iz] = worldToCell(f.position[0], f.position[2], grid.resolutionFt);
    const rid = regionOf.get(cellKey(ix, iz));
    if (rid !== undefined) roomItems[rid].add(f.type);
  }

  const disabled = new Set(grid.auto.disabledRuleIds);
  const rules = AUTO_FLOOR_RULES.filter((r) => !disabled.has(r.id));

  for (const [k, kind] of Object.entries(grid.slab)) {
    const existing = grid.floor[k];
    if (existing?.source === 'manual') {
      summary.manual++;
      continue;
    }
    const rid = regionOf.get(k)!;
    const ctx = { kind, region: regions[rid], roomItems: roomItems[rid] };
    const rule = rules.find((r) => r.matches(ctx));
    if (rule) {
      grid.floor[k] = {
        flooring: grid.auto.overrides[rule.id] ?? rule.defaultFlooring,
        source: 'auto',
        ruleId: rule.id,
      };
      summary.byRule[rule.id] = (summary.byRule[rule.id] ?? 0) + 1;
    } else {
      delete grid.floor[k];
      summary.bare++;
    }
  }
  return summary;
}

/**
 * Runs on every blueprint commit (hook it into commitBlueprint). Keeps the
 * legacy foundation + roof in step with the squares and re-lays auto flooring,
 * so walls, furniture and slab edits all update the floors automatically.
 */
export function finalizeGridEdit(bp: HouseBlueprint): HouseBlueprint {
  if (!bp.grid) return bp;
  syncFoundationFromGrid(bp);
  applyAutoFlooring(bp);
  return bp;
}

// Houses that were never square-edited have no bp.grid yet. For drawing them
// we derive squares + auto flooring on the fly (cached per blueprint object).
const renderCache = new WeakMap<HouseBlueprint, HouseGrid>();

export function resolveRenderGrid(bp: HouseBlueprint): HouseGrid {
  if (bp.grid) return bp.grid;
  const hit = renderCache.get(bp);
  if (hit) return hit;
  const temp: HouseBlueprint = { ...bp, grid: deriveGridFromFoundation(bp) };
  applyAutoFlooring(temp);
  renderCache.set(bp, temp.grid!);
  return temp.grid!;
}
