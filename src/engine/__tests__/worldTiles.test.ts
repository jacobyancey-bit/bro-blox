import { describe, expect, it } from 'vitest';
import { WALL_E, WALL_N, WALL_S, WALL_W } from '../../types/worldTiles';
import { CHUNK_TILES } from '../worldTiles/chunk';
import { DEFAULT_TILE_ASSETS, TileAssetRegistry, createDefaultTileRegistry } from '../worldTiles/registry';
import {
  GRID_ORIGIN_FT,
  PLAYER_RADIUS_FT,
  TILE_SIZE_FT,
  WORLD_HALF_FT,
  WorldTiles,
  type WorldTilesSave,
} from '../worldTiles/worldTiles';
import { TERRAIN_HALF } from '../../world/terrain';
import { TOWN_LAYOUT } from '../../data/townLayout';

const newWorld = () => new WorldTiles(createDefaultTileRegistry());

describe('world tiles: grid, bounds and alignment', () => {
  it('spans the whole terrain with 2 ft tiles', () => {
    expect(WORLD_HALF_FT).toBe(TERRAIN_HALF);
    const w = newWorld();
    expect(TILE_SIZE_FT).toBe(2);
    expect(w.bounds).toEqual({ minX: -800, maxX: 799, minZ: -800, maxZ: 798 });
    // Every in-bounds tile lies inside the terrain.
    const [x0] = w.tileCenter(w.bounds.minX, 0);
    const [x1] = w.tileCenter(w.bounds.maxX, 0);
    expect(x0 - 1).toBeGreaterThanOrEqual(-TERRAIN_HALF);
    expect(x1 + 1).toBeLessThanOrEqual(TERRAIN_HALF);
  });

  it('puts the Home Lot edges exactly on tile lines', () => {
    const { halfW, halfD } = TOWN_LAYOUT.HOME_LOT;
    for (const x of [-halfW, halfW]) expect(Number.isInteger((x - GRID_ORIGIN_FT[0]) / TILE_SIZE_FT), `x=${x}`).toBe(true);
    for (const z of [-halfD, halfD]) expect(Number.isInteger((z - GRID_ORIGIN_FT[1]) / TILE_SIZE_FT), `z=${z}`).toBe(true);
  });

  it('converts world feet to tiles and back', () => {
    const w = newWorld();
    expect(w.worldToTile(0, 1)).toEqual({ ix: 0, iz: 0 });
    expect(w.worldToTile(1.99, 2.99)).toEqual({ ix: 0, iz: 0 });
    expect(w.worldToTile(2, 3)).toEqual({ ix: 1, iz: 1 });
    expect(w.worldToTile(-0.01, 0.99)).toEqual({ ix: -1, iz: -1 });
    expect(w.tileCenter(0, 0)).toEqual([1, 2]);
    expect(w.tileCenter(-1, -1)).toEqual([-1, 0]);
    const t = w.worldToTile(37.3, -12.6);
    const [cx, cz] = w.tileCenter(t.ix, t.iz);
    expect(w.worldToTile(cx, cz)).toEqual(t);
  });
});

describe('world tiles: lookups and setGround', () => {
  it('returns empty data for untouched tiles without creating chunks, and null outside the world', () => {
    const w = newWorld();
    expect(w.getTile(10, -4)).toEqual({ ix: 10, iz: -4, groundId: 0, wallId: 0, wallMask: 0, objectId: 0, rotation: 0, occupiedBy: null });
    expect(w.chunkCount).toBe(0);
    expect(w.getTile(800, 0)).toBeNull();
    expect(w.getTile(0, -801)).toBeNull();
  });

  it('sets, reads, replaces and clears ground, including negative tiles', () => {
    const w = newWorld();
    const reg = w.registry;
    expect(w.setGround(3, 4, 'concrete')).toEqual({ ok: true });
    expect(w.setGround(-5, -7, 'grass').ok).toBe(true);
    expect(w.getTile(3, 4)!.groundId).toBe(reg.numOf('concrete'));
    expect(w.getTile(-5, -7)!.groundId).toBe(reg.numOf('grass'));
    expect(w.tileAt(...w.tileCenter(3, 4))!.groundId).toBe(reg.numOf('concrete'));
    expect(w.chunkCount).toBe(2);
    w.setGround(3, 4, 'paving');
    expect(w.getTile(3, 4)!.groundId).toBe(reg.numOf('paving'));
    w.setGround(3, 4, null);
    expect(w.getTile(3, 4)!.groundId).toBe(0);
  });

  it('rejects unknown ids, the wrong layer and out-of-bounds tiles', () => {
    const w = newWorld();
    expect(w.setGround(0, 0, 'lava')).toEqual({ ok: false, reason: 'unknown_asset' });
    expect(w.setGround(0, 0, 'bench')).toEqual({ ok: false, reason: 'wrong_layer' });
    expect(w.setGround(900, 0, 'grass')).toMatchObject({ ok: false, reason: 'out_of_bounds' });
    const v = w.version;
    w.setGround(1, 1, null); // clearing an empty tile changes nothing
    expect(w.version).toBe(v);
  });
});

describe('world tiles: walls and auto-tiling masks', () => {
  it('connects a run of walls across a chunk boundary', () => {
    const w = newWorld();
    const edge = CHUNK_TILES - 1; // ix 31 is in chunk 0, ix 32 in chunk 1
    for (const ix of [edge - 1, edge, edge + 1, edge + 2]) expect(w.setWall('fence_wood', { ix, iz: 5 }).ok).toBe(true);
    expect(w.chunkCount).toBe(2);
    expect(w.getTile(edge - 1, 5)!.wallMask).toBe(WALL_E);
    expect(w.getTile(edge, 5)!.wallMask).toBe(WALL_E | WALL_W);
    expect(w.getTile(edge + 1, 5)!.wallMask).toBe(WALL_E | WALL_W);
    expect(w.getTile(edge + 2, 5)!.wallMask).toBe(WALL_W);
  });

  it('updates neighbours on a vertical chunk edge too, and on removal', () => {
    const w = newWorld();
    // iz -1 is chunk -1, iz 0 is chunk 0
    w.setWall('hedge', { ix: 2, iz: -1 });
    w.setWall('hedge', { ix: 2, iz: 0 });
    w.setWall('hedge', { ix: 3, iz: 0 });
    expect(w.getTile(2, -1)!.wallMask).toBe(WALL_S);
    expect(w.getTile(2, 0)!.wallMask).toBe(WALL_N | WALL_E);
    expect(w.getTile(3, 0)!.wallMask).toBe(WALL_W);
    expect(w.removeWall({ ix: 2, iz: 0 })).toBe('hedge');
    expect(w.getTile(2, 0)!.wallId).toBe(0);
    expect(w.getTile(2, -1)!.wallMask).toBe(0);
    expect(w.getTile(3, 0)!.wallMask).toBe(0);
    expect(w.removeWall({ ix: 2, iz: 0 })).toBeNull();
  });

  it('only connects to the same wall type, and re-tiles when a wall is replaced', () => {
    const w = newWorld();
    w.setWall('fence_wood', { ix: 0, iz: 0 });
    w.setWall('garden_wall', { ix: 1, iz: 0 });
    expect(w.getTile(0, 0)!.wallMask).toBe(0);
    w.setWall('fence_wood', { ix: 1, iz: 0 });
    expect(w.getTile(0, 0)!.wallMask).toBe(WALL_E);
    expect(w.getTile(1, 0)!.wallId).toBe(w.registry.numOf('fence_wood'));
  });

  it('a full 3×3 ring has the expected masks', () => {
    const w = newWorld();
    for (let ix = 0; ix < 3; ix++) for (let iz = 0; iz < 3; iz++) if (ix !== 1 || iz !== 1) w.setWall('fence_wood', { ix, iz });
    expect(w.getTile(0, 0)!.wallMask).toBe(WALL_E | WALL_S);
    expect(w.getTile(1, 0)!.wallMask).toBe(WALL_E | WALL_W);
    expect(w.getTile(2, 2)!.wallMask).toBe(WALL_N | WALL_W);
    expect(w.getTile(0, 1)!.wallMask).toBe(WALL_N | WALL_S);
  });
});

describe('world tiles: objects and footprints', () => {
  it('places a 2×1 bench at all four rotations, turning about the anchor tile', () => {
    const w = newWorld();
    const anchor = { ix: 10, iz: 10 };
    expect(w.footprintTiles('bench', anchor, 0)).toEqual([{ ix: 10, iz: 10 }, { ix: 11, iz: 10 }]);
    expect(w.footprintTiles('bench', anchor, 1)).toEqual([{ ix: 10, iz: 10 }, { ix: 10, iz: 9 }]);
    expect(w.footprintTiles('bench', anchor, 2)).toEqual([{ ix: 10, iz: 10 }, { ix: 9, iz: 10 }]);
    expect(w.footprintTiles('bench', anchor, 3)).toEqual([{ ix: 10, iz: 10 }, { ix: 10, iz: 11 }]);
    expect(w.footprintTiles('picnic_table', anchor, 0)).toHaveLength(4);
  });

  it('marks every covered tile of a rotated 2×1 with the object, rotation and anchor', () => {
    const w = newWorld();
    const bench = w.registry.numOf('bench');
    expect(w.placeObject('bench', { ix: 4, iz: 0 }, 3)).toEqual({ ok: true });
    for (const t of [w.getTile(4, 0)!, w.getTile(4, 1)!]) {
      expect(t.objectId).toBe(bench);
      expect(t.rotation).toBe(3);
      expect(t.occupiedBy).toEqual({ ix: 4, iz: 0 });
    }
    expect(w.getTile(5, 0)!.objectId).toBe(0);
    expect(w.getTile(4, -1)!.objectId).toBe(0);
    // Overlapping placements are refused, with the blocking tile.
    expect(w.canPlaceObject('bench', { ix: 3, iz: 1 }, 0)).toEqual({ ok: false, reason: 'occupied', at: { ix: 4, iz: 1 } });
    expect(w.canPlaceObject('bench', { ix: 3, iz: 1 }, 2).ok).toBe(true);
  });

  it('keeps a footprint that straddles a chunk corner consistent', () => {
    const w = newWorld();
    expect(w.placeObject('picnic_table', { ix: -1, iz: -1 }, 0).ok).toBe(true); // covers 4 different chunks
    expect(w.chunkCount).toBe(4);
    for (const [ix, iz] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) expect(w.getTile(ix, iz)!.occupiedBy).toEqual({ ix: -1, iz: -1 });
  });

  it('removing from a non-anchor tile clears the whole object and all its pointers', () => {
    const w = newWorld();
    w.placeObject('picnic_table', { ix: 31, iz: 31 }, 0); // spans chunks (0,0),(1,0),(0,1),(1,1)
    const removed = w.removeObject({ ix: 32, iz: 32 });
    expect(removed).toMatchObject({ id: 'picnic_table', anchor: { ix: 31, iz: 31 }, rotation: 0 });
    expect(removed!.tiles).toHaveLength(4);
    for (const [ix, iz] of [[31, 31], [32, 31], [31, 32], [32, 32]]) {
      const t = w.getTile(ix, iz)!;
      expect(t.objectId).toBe(0);
      expect(t.occupiedBy).toBeNull();
    }
    expect(w.isSolidAt(...w.tileCenter(31, 31))).toBe(false);
    expect(w.removeObject({ ix: 32, iz: 32 })).toBeNull();
    expect(w.placeObject('picnic_table', { ix: 31, iz: 31 }, 0).ok).toBe(true);
  });

  it('does not let objects and walls share a tile', () => {
    const w = newWorld();
    w.setWall('fence_wood', { ix: 0, iz: 0 });
    expect(w.canPlaceObject('lantern', { ix: 0, iz: 0 }, 0)).toMatchObject({ ok: false, reason: 'occupied' });
    w.placeObject('lantern', { ix: 2, iz: 0 }, 0);
    expect(w.canPlaceWall('fence_wood', { ix: 2, iz: 0 })).toMatchObject({ ok: false, reason: 'occupied' });
  });

  it('rejects out-of-bounds footprints, unknown assets and the wrong layer', () => {
    const w = newWorld();
    const { maxX } = w.bounds;
    expect(w.canPlaceObject('bench', { ix: maxX, iz: 0 }, 0)).toEqual({ ok: false, reason: 'out_of_bounds', at: { ix: maxX + 1, iz: 0 } });
    expect(w.canPlaceObject('bench', { ix: maxX, iz: 0 }, 2).ok).toBe(true);
    expect(w.canPlaceObject('rocket', { ix: 0, iz: 0 }, 0)).toEqual({ ok: false, reason: 'unknown_asset' });
    expect(w.canPlaceObject('grass', { ix: 0, iz: 0 }, 0)).toEqual({ ok: false, reason: 'wrong_layer' });
    expect(w.canPlaceWall('bench', { ix: 0, iz: 0 })).toEqual({ ok: false, reason: 'wrong_layer' });
  });
});

describe('world tiles: avatar overlap and solidity', () => {
  it('refuses solid placements that touch the 0.85 ft avatar circle', () => {
    expect(PLAYER_RADIUS_FT).toBe(0.85);
    const w = newWorld();
    // Tile (0,0) spans x 0..2, z 1..3.
    const inside = { x: 1, z: 2 };
    const justTouching = { x: -0.84, z: 2 }; // 0.84 ft from the tile's west edge
    const justClear = { x: -0.86, z: 2 };
    expect(w.canPlaceObject('lantern', { ix: 0, iz: 0 }, 0, { player: inside })).toEqual({ ok: false, reason: 'player_overlap', at: { ix: 0, iz: 0 } });
    expect(w.canPlaceObject('lantern', { ix: 0, iz: 0 }, 0, { player: justTouching }).ok).toBe(false);
    expect(w.canPlaceObject('lantern', { ix: 0, iz: 0 }, 0, { player: justClear }).ok).toBe(true);
    // Corner: distance to (0,1) is sqrt(0.5² + 0.5²) ≈ 0.707 < 0.85.
    expect(w.canPlaceObject('lantern', { ix: 0, iz: 0 }, 0, { player: { x: -0.5, z: 0.5 } }).ok).toBe(false);
    // Any tile of a multi-tile footprint counts.
    expect(w.canPlaceObject('bench', { ix: -1, iz: 0 }, 0, { player: inside })).toMatchObject({ reason: 'player_overlap', at: { ix: 0, iz: 0 } });
    expect(w.canPlaceWall('fence_wood', { ix: 0, iz: 0 }, { player: inside })).toMatchObject({ reason: 'player_overlap' });
    // Non-solid objects (a flower patch) can go under the avatar.
    expect(w.canPlaceObject('flower_patch', { ix: 0, iz: 0 }, 0, { player: inside }).ok).toBe(true);
    // Occupied wins over overlap, and out of bounds wins over both.
    w.placeObject('lantern', { ix: 0, iz: 0 }, 0);
    expect(w.canPlaceObject('lantern', { ix: 0, iz: 0 }, 0, { player: inside })).toMatchObject({ reason: 'occupied' });
  });

  it('isSolidAt reports solid walls and objects on every covered tile, never ground or soft objects', () => {
    const w = newWorld();
    w.setGround(0, 0, 'concrete');
    w.setWall('hedge', { ix: 1, iz: 0 });
    w.placeObject('bench', { ix: 3, iz: 0 }, 0);
    w.placeObject('flower_patch', { ix: 6, iz: 0 }, 0);
    expect(w.isSolidAt(...w.tileCenter(0, 0))).toBe(false);
    expect(w.isSolidAt(...w.tileCenter(1, 0))).toBe(true);
    expect(w.isSolidAt(...w.tileCenter(3, 0))).toBe(true);
    expect(w.isSolidAt(...w.tileCenter(4, 0))).toBe(true);
    expect(w.isSolidAt(...w.tileCenter(6, 0))).toBe(false);
    expect(w.isSolidAt(5000, 0)).toBe(false);
  });
});

describe('world tiles: save and load', () => {
  function buildSample(w: WorldTiles) {
    for (let ix = -40; ix < 40; ix++) w.setGround(ix, 3, 'paving');
    w.setGround(-700, 700, 'dirt_path');
    for (const ix of [30, 31, 32, 33]) w.setWall('fence_wood', { ix, iz: -2 });
    w.setWall('hedge', { ix: 0, iz: -1 });
    w.setWall('hedge', { ix: 0, iz: 0 });
    w.placeObject('bench', { ix: 10, iz: 10 }, 1);
    w.placeObject('picnic_table', { ix: -1, iz: -1 }, 2);
    w.placeObject('lantern', { ix: 799, iz: 798 }, 3);
  }

  function snapshot(w: WorldTiles, tiles: [number, number][]) {
    return tiles.map(([ix, iz]) => w.getTile(ix, iz));
  }

  const probe: [number, number][] = [
    [-40, 3], [0, 3], [39, 3], [40, 3], [-700, 700],
    [30, -2], [31, -2], [32, -2], [33, -2], [0, -1], [0, 0],
    [10, 10], [10, 9], [10, 11], [-1, -1], [-2, -1], [-1, -2], [-2, -2], [0, -2], [799, 798],
  ];

  it('round-trips ground, walls, masks, objects, rotations and occupancy', () => {
    const a = newWorld();
    buildSample(a);
    const save = a.serialize();
    const json = JSON.parse(JSON.stringify(save)) as WorldTilesSave; // survives JSON
    const { world: b, missingAssets, skipped } = WorldTiles.deserialize(json, createDefaultTileRegistry());
    expect(missingAssets).toEqual([]);
    expect(skipped).toBe(0);
    expect(b.chunkCount).toBe(a.chunkCount);
    expect(snapshot(b, probe)).toEqual(snapshot(a, probe));
    expect(b.serialize()).toEqual(save);
  });

  it('survives a registry with a different number order (saves store string ids)', () => {
    const a = newWorld();
    buildSample(a);
    const reordered = new TileAssetRegistry([...DEFAULT_TILE_ASSETS].reverse());
    const { world: b } = WorldTiles.deserialize(a.serialize(), reordered);
    expect(reordered.numOf('bench')).not.toBe(a.registry.numOf('bench'));
    for (const [ix, iz] of probe) {
      const ta = a.getTile(ix, iz)!;
      const tb = b.getTile(ix, iz)!;
      const name = (w: WorldTiles, n: number) => w.registry.byNumber(n)?.id ?? null;
      expect([name(b, tb.groundId), name(b, tb.wallId), tb.wallMask, name(b, tb.objectId), tb.rotation, tb.occupiedBy]).toEqual([
        name(a, ta.groundId), name(a, ta.wallId), ta.wallMask, name(a, ta.objectId), ta.rotation, ta.occupiedBy,
      ]);
    }
  });

  it('reports assets the registry no longer has and leaves their tiles empty', () => {
    const a = newWorld();
    buildSample(a);
    const reg = new TileAssetRegistry(DEFAULT_TILE_ASSETS.filter((d) => d.id !== 'bench'));
    const { world: b, missingAssets } = WorldTiles.deserialize(a.serialize(), reg);
    expect(missingAssets).toEqual(['bench']);
    expect(b.getTile(10, 10)!.objectId).toBe(0);
    expect(b.getTile(-1, -1)!.objectId).toBe(reg.numOf('picnic_table'));
  });

  it('keeps an empty world tiny', () => {
    const save = newWorld().serialize();
    expect(save).toMatchObject({ palette: [], ground: [], walls: [], objects: [] });
  });
});

describe('world tiles: registry', () => {
  it('reserves 0 for empty and refuses bad definitions', () => {
    const reg = new TileAssetRegistry();
    expect(reg.register({ id: 'grass', layer: 'ground', solid: false }).num).toBe(1);
    expect(reg.numOf('nope')).toBe(0);
    expect(reg.byNumber(0)).toBeUndefined();
    expect(() => reg.register({ id: 'grass', layer: 'ground', solid: false })).toThrow(/already/);
    expect(() => reg.register({ id: 'magma', layer: 'ground', solid: true })).toThrow(/solid/);
    expect(() => reg.register({ id: 'longfence', layer: 'wall', footprint: '2x1', solid: true })).toThrow(/footprint/);
  });
});
