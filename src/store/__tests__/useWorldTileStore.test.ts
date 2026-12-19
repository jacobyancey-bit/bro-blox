import { beforeEach, describe, expect, it } from 'vitest';
import { useWorldTileStore } from '../useWorldTileStore';
import { TILE_PALETTE } from '../useWorldTileStore';
import { brushTiles, rectOutline, rectTiles } from '../../engine/worldTiles/areaTools';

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
    expect(res.tiles).toHaveLength(8); // 4 × 2 ft bench, turned: x 5..6, z 4..7
    expect(res.tiles).toContainEqual({ ix: 6, iz: 7 });
    s().selectAsset('paving');
    s().place({ ix: 9, iz: 9 });
    expect(s().history).toHaveLength(4);

    expect(s().undo()).toBe(true); // ground
    expect(s().world.getTile(9, 9)!.groundId).toBe(0);
    expect(s().undo()).toBe(true); // bench
    expect(s().world.getTile(6, 7)!.objectId).toBe(0);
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
    expect(s().canPlace({ ix: 0, iz: 0 }, { x: 0.5, z: 0.5 })).toMatchObject({ ok: false, reason: 'player_overlap' });
    expect(s().place({ ix: 0, iz: 0 }, { x: 0.5, z: 0.5 }).check).toMatchObject({ ok: false, reason: 'player_overlap' });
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
    expect(s().assetId).toBe(TILE_PALETTE[TILE_PALETTE.length - 1]); // wraps to the last asset
    s().cycleAsset(1);
    expect(s().assetId).toBe('grass');
    s().rotate(-1);
    expect(s().rotation).toBe(3);
  });

  it('Shift+click line: fills a straight fence from the last placement as one undo step', () => {
    s().place({ ix: 0, iz: 0 }); // fence at (0,0) becomes lastPlaced
    const res = s().placeLine({ ix: 5, iz: 1 }); // longer along X → row iz 0
    expect(res.check.ok).toBe(true);
    expect(res.tiles.map((t) => t.ix)).toEqual([1, 2, 3, 4, 5]);
    for (let ix = 0; ix <= 5; ix++) expect(s().world.getTile(ix, 0)!.wallId).toBeGreaterThan(0);
    expect(s().world.getTile(5, 1)!.wallId).toBe(0);
    expect(s().world.getTile(3, 0)!.wallMask).toBe(2 | 8); // E | W
    expect(s().lastPlaced).toEqual({ ix: 5, iz: 0 });
    expect(s().history).toHaveLength(2);
    s().undo(); // the whole line goes at once
    for (let ix = 1; ix <= 5; ix++) expect(s().world.getTile(ix, 0)!.wallId).toBe(0);
    expect(s().world.getTile(0, 0)!.wallId).toBeGreaterThan(0);
  });

  it('lines skip blocked tiles, run along Z too, and cap their length', () => {
    s().selectAsset('lantern');
    s().place({ ix: 0, iz: 3 });
    s().selectAsset('paving');
    s().place({ ix: 0, iz: 0 });
    const res = s().placeLine({ ix: 0, iz: 6 });
    expect(res.tiles).toHaveLength(6); // paving goes under the lantern too (ground layer)
    s().selectAsset('hedge');
    s().place({ ix: 2, iz: 0 });
    s().selectAsset('lantern');
    s().place({ ix: 2, iz: 2 });
    s().selectAsset('hedge');
    useWorldTileStore.setState({ lastPlaced: { ix: 2, iz: 0 } });
    const hedges = s().placeLine({ ix: 2, iz: 4 });
    expect(hedges.tiles.map((t) => t.iz)).toEqual([1, 3, 4]); // (2,2) holds a lantern
    useWorldTileStore.setState({ lastPlaced: { ix: 10, iz: 10 } });
    expect(s().placeLine({ ix: 200, iz: 10 }).tiles).toHaveLength(40);
  });

  it('objects and a missing start fall back to a single placement', () => {
    s().selectAsset('bench');
    expect(s().placeLine({ ix: 3, iz: 3 }).tiles).toHaveLength(8);
    expect(s().placeLine({ ix: 12, iz: 3 }).tiles).toHaveLength(8); // still one bench, not a row
  });
});


describe('useWorldTileStore area tools', () => {
  beforeEach(() => {
    s().loadSave(null);
    useWorldTileStore.setState({ assetId: 'concrete', rotation: 0, demolish: false });
  });

  it('fills an area as one undo step and undoes it in one go', () => {
    const tiles = rectTiles({ ix: 0, iz: 0 }, { ix: 7, iz: 7 });
    const res = s().placeArea(tiles);
    expect(res.check.ok).toBe(true);
    expect(res.tiles).toHaveLength(64);
    expect(s().history).toHaveLength(1);
    expect(s().world.getTile(7, 7)!.groundId).toBe(s().world.registry.numOf('concrete'));
    expect(s().undo()).toBe(true);
    expect(s().world.getTile(0, 0)!.groundId).toBe(0);
    expect(s().world.getTile(7, 7)!.groundId).toBe(0);
  });

  it('skips blocked tiles in an area (walls around the avatar) and still places the rest', () => {
    s().selectAsset('fence_wood');
    const outline = rectOutline({ ix: 0, iz: 0 }, { ix: 4, iz: 4 });
    const res = s().placeArea(outline, { x: 0.5, z: 0.5 }); // the avatar stands on the corner tile
    expect(res.tiles).toHaveLength(outline.length - 3); // its tile and both neighbours it overlaps
    expect(s().world.getTile(4, 4)!.wallId).toBeGreaterThan(0);
  });

  it('removes the top layer of an area as one undo step', () => {
    s().placeArea(rectTiles({ ix: 0, iz: 0 }, { ix: 3, iz: 3 }));
    s().selectAsset('lantern');
    s().place({ ix: 1, iz: 1 });
    const res = s().removeArea(rectTiles({ ix: 0, iz: 0 }, { ix: 3, iz: 3 }));
    expect(res.removed.filter((id) => id === 'lantern')).toHaveLength(1);
    expect(res.removed.filter((id) => id === 'concrete')).toHaveLength(15); // the lantern's tile keeps its ground
    expect(s().world.getTile(1, 1)!.groundId).toBeGreaterThan(0);
    const before = s().history.length;
    expect(s().undo()).toBe(true);
    expect(s().history.length).toBe(before - 1);
    expect(s().world.getTile(1, 1)!.objectId).toBeGreaterThan(0);
    expect(s().world.getTile(3, 3)!.groundId).toBeGreaterThan(0);
  });

  it('groups a whole brush stroke into one undo step', () => {
    s().beginStroke();
    for (let ix = 0; ix < 6; ix++) s().placeArea(brushTiles({ ix, iz: 0 }, 3));
    s().endStroke();
    expect(s().history).toHaveLength(1);
    expect(s().world.getTile(6, 1)!.groundId).toBeGreaterThan(0);
    s().undo();
    expect(s().world.getTile(3, 0)!.groundId).toBe(0);
    expect(s().world.chunkCount).toBeGreaterThan(0);
  });
});
