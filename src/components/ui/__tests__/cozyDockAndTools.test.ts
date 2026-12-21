import { describe, expect, it, beforeEach } from 'vitest';
import {
  COZY_DOCK_CATEGORIES,
  resolveCategoryAllSpecs,
  shortLabelForAsset,
} from '../../../data/assets/buildCatalogMenu';
import { useTileLabStore } from '../../../store/useTileLabStore';
import { useWorldTileStore } from '../../../store/useWorldTileStore';
import { useInteractiveAssetsStore } from '../../../store/useInteractiveAssetsStore';
import { executeRadialTool, RADIAL_TOOLS } from '../CozyRadialWheel';
import { WorldTiles } from '../../../engine/worldTiles/worldTiles';
import { createDefaultTileRegistry } from '../../../engine/worldTiles/registry';

describe('Cozy Life-Sim Dock, F3 Inspector, Redo & Radial Wheel', () => {
  beforeEach(() => {
    useTileLabStore.getState().setDevInspectorOpen(false);
    useInteractiveAssetsStore.getState().clearAll();
    const freshWorld = new WorldTiles(createDefaultTileRegistry());
    useWorldTileStore.getState().setWorld(freshWorld);
    useWorldTileStore.getState().setActive(false);
    useWorldTileStore.getState().setDemolish(false);
  });

  it('exposes the 6 streamlined cozy dock categories and resolves assets cleanly', () => {
    expect(COZY_DOCK_CATEGORIES.map((c) => c.id)).toEqual([
      'terrain',
      'floors',
      'walls',
      'furniture',
      'props',
      'outdoors',
      'instruments',
    ]);
    for (const cat of COZY_DOCK_CATEGORIES) {
      if (cat.id === 'terrain') {
        expect(cat.subcategories[0].tileIds).toEqual(['grass', 'concrete', 'paving', 'dirt_path']);
      } else {
        const specs = resolveCategoryAllSpecs(cat);
        expect(specs.length).toBeGreaterThan(0);
      }
    }
    expect(shortLabelForAsset('grass', 'grass')).toBe('Grass');
    expect(shortLabelForAsset('kit_chair_dining', 'Dining Chair')).toBe('Oak Chair');
  });

  it('hides the legacy Dev Inspector by default and toggles cleanly via store', () => {
    const st = useTileLabStore.getState();
    expect(st.devInspectorOpen).toBe(false);
    st.toggleDevInspector();
    expect(useTileLabStore.getState().devInspectorOpen).toBe(true);
    st.toggleDevInspector();
    expect(useTileLabStore.getState().devInspectorOpen).toBe(false);
  });

  it('supports undo and redo round-trips on useWorldTileStore', () => {
    const wt = useWorldTileStore.getState();
    wt.selectAsset('grass');
    const res = wt.place({ ix: 4, iz: 4 });
    expect(res.check.ok).toBe(true);
    expect(useWorldTileStore.getState().world.getTile(4, 4)?.groundId).toBeGreaterThan(0);

    expect(useWorldTileStore.getState().undo()).toBe(true);
    expect(useWorldTileStore.getState().world.getTile(4, 4)?.groundId ?? 0).toBe(0);
    expect(useWorldTileStore.getState().redoStack.length).toBe(1);

    expect(useWorldTileStore.getState().redo()).toBe(true);
    expect(useWorldTileStore.getState().world.getTile(4, 4)?.groundId).toBeGreaterThan(0);
    expect(useWorldTileStore.getState().redoStack.length).toBe(0);
  });

  it('supports undo and redo round-trips on useInteractiveAssetsStore', () => {
    const ia = useInteractiveAssetsStore.getState();
    const uid = ia.placeAsset('arch_wall_straight_4', [10, 0, 10], 0);
    expect(uid).toBeTruthy();
    expect(useInteractiveAssetsStore.getState().items.length).toBe(1);

    expect(useInteractiveAssetsStore.getState().undoLastPlacement()).toBe(true);
    expect(useInteractiveAssetsStore.getState().items.length).toBe(0);
    expect(useInteractiveAssetsStore.getState().redoStack.length).toBe(1);

    expect(useInteractiveAssetsStore.getState().redoLastPlacement()).toBe(true);
    expect(useInteractiveAssetsStore.getState().items.length).toBe(1);
    expect(useInteractiveAssetsStore.getState().items[0].uid).toBe(uid);
  });

  it('executes Animal-Crossing radial wheel tools cleanly', () => {
    expect(RADIAL_TOOLS.length).toBe(8);

    executeRadialTool('rect');
    expect(useWorldTileStore.getState().active).toBe(true);
    expect(useWorldTileStore.getState().fillTool).toBe('rect');

    executeRadialTool('demolish');
    expect(useWorldTileStore.getState().demolish).toBe(true);

    const prevSnap = useInteractiveAssetsStore.getState().snapEnabled;
    executeRadialTool('snap');
    expect(useInteractiveAssetsStore.getState().snapEnabled).toBe(!prevSnap);

    executeRadialTool('avatar');
    expect(useWorldTileStore.getState().active).toBe(false);
    expect(useWorldTileStore.getState().demolish).toBe(false);
  });
});
