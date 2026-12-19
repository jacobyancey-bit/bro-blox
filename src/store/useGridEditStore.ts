import { create } from 'zustand';
import type { FlooringId, SlabCellKind } from '../types/houseGrid';
import { useGameStore } from './useGameStore';
import {
  eraseRect,
  materializeGrid,
  paintFloorRect,
  paintSlabRect,
  setGridResolution,
} from '../engine/houseGrid';
import { applyAutoFlooring } from '../engine/flooringAutoRules';
import { normalizeBlueprintToGrid } from '../engine/gridCompliance';
import { FLOORING_CATALOG } from '../data/flooringCatalog';
import type { GridResolutionFt } from '../types/houseGrid';

export type GridTool = 'slab' | 'floor' | 'griderase';
export const GRID_TOOLS: readonly string[] = ['slab', 'floor', 'griderase'];
export const isGridTool = (t: string): t is GridTool => GRID_TOOLS.includes(t);

type Cell = [number, number];

interface GridEditState {
  anchor: Cell | null;
  hover: Cell | null;
  floorPaint: FlooringId | 'auto';
  slabKind: SlabCellKind;
  eraseLayer: 'floor' | 'slab';
  setAnchor: (c: Cell | null) => void;
  setHover: (c: Cell | null) => void;
  setFloorPaint: (f: FlooringId | 'auto') => void;
  setSlabKind: (k: SlabCellKind) => void;
  setEraseLayer: (l: 'floor' | 'slab') => void;
}

export const useGridEditStore = create<GridEditState>((set) => ({
  anchor: null,
  hover: null,
  floorPaint: 'hardwood_oak',
  slabKind: 'slab',
  eraseLayer: 'floor',
  setAnchor: (anchor) => set({ anchor }),
  setHover: (hover) => set({ hover }),
  setFloorPaint: (floorPaint) => set({ floorPaint }),
  setSlabKind: (slabKind) => set({ slabKind }),
  setEraseLayer: (eraseLayer) => set({ eraseLayer }),
}));

const edit = (mutate: Parameters<ReturnType<typeof useGameStore.getState>['applyBlueprintEdit']>[0], toast?: string) =>
  useGameStore.getState().applyBlueprintEdit(mutate, toast);

/** Apply the active grid tool to the rectangle a..b (inclusive cell corners). */
export function commitGridRect(tool: GridTool, a: Cell, b: Cell) {
  const s = useGridEditStore.getState();
  const count = (Math.abs(a[0] - b[0]) + 1) * (Math.abs(a[1] - b[1]) + 1);
  if (tool === 'slab') {
    edit((bp) => {
      paintSlabRect(materializeGrid(bp), a, b, s.slabKind);
    }, `Poured ${count} ${s.slabKind === 'porch' ? 'porch' : 'concrete'} square${count === 1 ? '' : 's'}`);
  } else if (tool === 'floor') {
    let result = { painted: 0, skipped: 0 };
    edit((bp) => {
      result = paintFloorRect(materializeGrid(bp), a, b, s.floorPaint);
      if (!result.painted) return false;
    });
    const name = s.floorPaint === 'auto' ? 'auto flooring' : FLOORING_CATALOG[s.floorPaint].name;
    useGameStore
      .getState()
      .showToast(
        result.painted
          ? `Laid ${name} on ${result.painted} square${result.painted === 1 ? '' : 's'}${result.skipped ? ` · ${result.skipped} skipped (no concrete under them)` : ''}`
          : 'Flooring needs concrete underneath. Pour squares first.'
      );
  } else {
    edit((bp) => {
      if (!eraseRect(materializeGrid(bp), a, b, s.eraseLayer)) return false;
    }, s.eraseLayer === 'slab' ? 'Broke out concrete squares' : 'Pulled up flooring');
  }
}

export function setResolution(res: GridResolutionFt) {
  let reshaped = 0;
  edit((bp) => {
    const out = setGridResolution(materializeGrid(bp), res);
    bp.grid = out.grid;
    reshaped = out.reshaped;
  });
  useGameStore
    .getState()
    .showToast(
      res === 0.5
        ? 'Squares are now ½′ × ½′ (each 1′ square split into 4)'
        : `Squares are now 1′ × 1′${reshaped ? ` · ${reshaped} partial squares were rounded out` : ''}`
    );
}

export function rerunAutoFlooring() {
  edit((bp) => {
    materializeGrid(bp);
    applyAutoFlooring(bp, { force: true });
  }, 'Auto flooring re-laid');
}

export function setAutoRule(ruleId: string, enabled: boolean) {
  edit((bp) => {
    const g = materializeGrid(bp);
    const set = new Set(g.auto.disabledRuleIds);
    if (enabled) set.delete(ruleId);
    else set.add(ruleId);
    g.auto = { ...g.auto, disabledRuleIds: [...set] };
  });
}

export function setAutoOverride(ruleId: string, flooring: FlooringId | null) {
  edit((bp) => {
    const g = materializeGrid(bp);
    const overrides = { ...g.auto.overrides };
    if (flooring) overrides[ruleId] = flooring;
    else delete overrides[ruleId];
    g.auto = { ...g.auto, overrides };
  });
}

export function setAutoEnabled(enabled: boolean) {
  edit((bp) => {
    const g = materializeGrid(bp);
    g.auto = { ...g.auto, enabled };
  }, enabled ? 'Auto flooring on' : 'Auto flooring paused (existing floors kept)');
}

export function snapAllToGrid() {
  let moved = 0;
  edit((bp) => {
    materializeGrid(bp);
    moved = normalizeBlueprintToGrid(bp);
  });
  useGameStore.getState().showToast(moved ? `Snapped ${moved} items to the ½′ grid` : 'Everything is already on the grid');
}
