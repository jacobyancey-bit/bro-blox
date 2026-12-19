import { beforeEach, describe, expect, it } from 'vitest';
import { SHOWCASE_BLUEPRINTS } from '../blueprints';
import { LOTS, clearLotFromBlueprint } from '../lots';
import { useGameStore } from '../../store/useGameStore';
import type { HouseBlueprint } from '../../types/architecture';

const clone = (bp: HouseBlueprint): HouseBlueprint => JSON.parse(JSON.stringify(bp));

describe('clearLotFromBlueprint', () => {
  it('removes walls, furniture, slab, floors and roof from a showcase home', () => {
    const home = clone(SHOWCASE_BLUEPRINTS[0]);
    expect(home.walls.length).toBeGreaterThan(0);
    const { blueprint, removed } = clearLotFromBlueprint(home, LOTS.home);
    expect(removed).toBeGreaterThan(0);
    expect(blueprint.walls).toHaveLength(0);
    expect(blueprint.columns).toHaveLength(0);
    expect(blueprint.furniture).toHaveLength(0);
    expect(Object.keys(blueprint.grid!.slab)).toHaveLength(0);
    expect(Object.keys(blueprint.grid!.floor)).toHaveLength(0);
    expect(blueprint.roof).toBeUndefined();
    expect(blueprint.foundation.widthFt).toBe(0);
    expect(blueprint.name).toBe('Empty Lot');
  });

  it('reports nothing removed on an already empty lot', () => {
    const once = clearLotFromBlueprint(clone(SHOWCASE_BLUEPRINTS[0]), LOTS.home).blueprint;
    expect(clearLotFromBlueprint(clone(once), LOTS.home).removed).toBe(0);
  });
});

describe('useGameStore.clearLot', () => {
  beforeEach(() => {
    useGameStore.getState().loadShowcaseBlueprint(SHOWCASE_BLUEPRINTS[0].id);
  });

  it('empties the lot, stays empty after the commit pass, and Undo restores the house', () => {
    const before = useGameStore.getState().blueprint;
    useGameStore.getState().clearLot();
    const after = useGameStore.getState().blueprint;
    expect(after.walls).toHaveLength(0);
    expect(after.furniture).toHaveLength(0);
    expect(Object.keys(after.grid!.slab)).toHaveLength(0);
    expect(Object.keys(after.grid!.floor)).toHaveLength(0);
    expect(after.foundation.widthFt).toBe(0);
    expect(after.roof).toBeUndefined();

    useGameStore.getState().undo();
    const restored = useGameStore.getState().blueprint;
    expect(restored.walls).toHaveLength(before.walls.length);
    expect(restored.furniture).toHaveLength(before.furniture.length);
  });

  it('does not add an undo step when the lot is already empty', () => {
    useGameStore.getState().clearLot();
    const hist = useGameStore.getState().history.length;
    useGameStore.getState().clearLot();
    expect(useGameStore.getState().history.length).toBe(hist);
  });
});
