import { beforeEach, describe, expect, it } from 'vitest';
import { useWorldTileStore } from '../useWorldTileStore';

const s = () => useWorldTileStore.getState();

describe('useWorldTileStore', () => {
  beforeEach(() => {
    s().loadSave(null);
    useWorldTileStore.setState({ assetId: 'fence_wood', rotation: 0, active: false });
  });

  it('places walls, objects and ground, and undoes them in reverse order', () => {
    s().place({ ix: 0, iz: 0 });
    s().place({ ix: 1, iz: 0 });
    expect(s().world.getTile(0, 0)!.wallMask).toBe(2); // E
    s().selectAsset('bench');
    s().rotate();
    const res = s().place({ ix: 5, iz: 5 });
    expect(res.check.ok).toBe(true);
    expect(res.tiles).toEqual([{ ix: 5, iz: 5 }, { ix: 5, iz: 4 }]);
    s().selectAsset('paving');
    s().place({ ix: 9, iz: 9 });
    expect(s().history).toHaveLength(4);

    expect(s().undo()).toBe(true); // ground
    expect(s().world.getTile(9, 9)!.groundId).toBe(0);
    expect(s().undo()).toBe(true); // bench
    expect(s().world.getTile(5, 4)!.objectId).toBe(0);
    expect(s().undo()).toBe(true); // second fence
    expect(s().world.getTile(0, 0)!.wallMask).toBe(0);
    expect(s().undo()).toBe(true);
    expect(s().world.getTile(0, 0)!.wallId).toBe(0);
    expect(s().undo()).toBe(false);
  });

  it('removes object, then wall, then ground, and undo puts each back', () => {
    const w = () => s().world;
    s().selectAsset('concrete');
    s().place({ ix: 2, iz: 2 });
    s().selectAsset('picnic_table');
    s().place({ ix: 2, iz: 2 });
    expect(s().remove({ ix: 3, iz: 3 })).toBe('picnic_table'); // from a non-anchor tile
    expect(s().remove({ ix: 2, iz: 2 })).toBe('concrete');
    expect(s().remove({ ix: 2, iz: 2 })).toBeNull();
    s().undo();
    expect(w().getTile(2, 2)!.groundId).toBe(w().registry.numOf('concrete'));
    s().undo();
    expect(w().getTile(3, 3)!.occupiedBy).toEqual({ ix: 2, iz: 2 });
  });

  it('reports why a placement is blocked and records nothing', () => {
    s().selectAsset('lantern');
    expect(s().canPlace({ ix: 0, iz: 0 }, { x: 1, z: 2 })).toMatchObject({ ok: false, reason: 'player_overlap' });
    expect(s().place({ ix: 0, iz: 0 }, { x: 1, z: 2 }).check).toMatchObject({ ok: false, reason: 'player_overlap' });
    expect(s().place({ ix: 5000, iz: 0 }).check).toMatchObject({ ok: false, reason: 'out_of_bounds' });
    expect(s().history).toHaveLength(0);
    // Same wall twice adds no extra undo step.
    s().selectAsset('hedge');
    s().place({ ix: 1, iz: 1 });
    s().place({ ix: 1, iz: 1 });
    expect(s().history).toHaveLength(1);
  });

  it('undoing a wall replacement restores the old wall type', () => {
    s().place({ ix: 0, iz: 0 }); // fence
    s().selectAsset('hedge');
    s().place({ ix: 0, iz: 0 });
    s().undo();
    expect(s().world.getTile(0, 0)!.wallId).toBe(s().world.registry.numOf('fence_wood'));
  });

  it('cycles assets and rotation with wrap-around', () => {
    s().selectAsset('grass');
    s().cycleAsset(-1);
    expect(s().assetId).toBe('picnic_table');
    s().cycleAsset(1);
    expect(s().assetId).toBe('grass');
    s().rotate(-1);
    expect(s().rotation).toBe(3);
  });
});
