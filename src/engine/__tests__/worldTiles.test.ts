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
import { cellCenter, worldToCell } from '../houseGrid';

const newWorld = () => new WorldTiles(createDefaultTileRegistry());

describe('world tiles: grid, bounds and alignment', () => {
  it('spans the whole terrain with 1 ft tiles on the house grid lines', () => {
    expect(WORLD_HALF_FT).toBe(TERRAIN_HALF);
    const w = newWorld();
    expect(TILE_SIZE_FT).toBe(1);
    expect(GRID_ORIGIN_FT).toEqual([0, 0]);
    expect(w.bounds).toEqual({ minX: -1600, maxX: 1599, minZ: -1600, maxZ: 1599 });
    // Every in-bounds tile lies inside the terrain.
    const [x0] = w.tileCenter(w.bounds.minX, 0);
    const [x1] = w.tileCenter(w.bounds.maxX, 0);
    expect(x0 - 0.5).toBeGreaterThanOrEqual(-TERRAIN_HALF);
    expect(x1 + 0.5).toBeLessThanOrEqual(TERRAIN_HALF);
  });

  it('matches houseGrid.ts cells at 1 ft resolution', () => {
    const w = newWorld();
    for (const [x, z] of [[0, 0], [0.5, -0.5], [37.99, -31], [-12.4, 18.7], [-0.001, 0.999]]) {
      const [hx, hz] = worldToCell(x, z, 1);
      expect(w.worldToTile(x, z), `${x},${z}`).toEqual({ ix: hx, iz: hz });
      expect(w.tileCenter(hx, hz)).toEqual(cellCenter(hx, hz, 1));
    }
  });

  it('puts the Home Lot edges exactly on tile lines', () => {
    const { halfW, halfD } = TOWN_LAYOUT.HOME_LOT;
    for (const x of [-halfW, halfW]) expect(Number.isInteger((x - GRID_ORIGIN_FT[0]) / TILE_SIZE_FT), `x=${x}`).toBe(true);
    for (const z of [-halfD, halfD]) expect(Number.isInteger((z - GRID_ORIGIN_FT[1]) / TILE_SIZE_FT), `z=${z}`).toBe(true);
  });

  it('converts world feet to tiles and back', () => {
    const w = newWorld();
    expect(w.worldToTile(0, 0)).toEqual({ ix: 0, iz: 0 });
    expect(w.worldToTile(0.99, 0.99)).toEqual({ ix: 0, iz: 0 });
    expect(w.worldToTile(1, 1)).toEqual({ ix: 1, iz: 1 });
    expect(w.worldToTile(-0.01, -0.01)).toEqual({ ix: -1, iz: -1 });
    expect(w.tileCenter(0, 0)).toEqual([0.5, 0.5]);
    expect(w.tileCenter(-1, -1)).toEqual([-0.5, -0.5]);
    const t = w.worldToTile(37.3, -12.6);
    const [cx, cz] = w.tileCenter(t.ix, t.iz);
    expect(w.worldToTile(cx, cz)).toEqual(t);
  });
});

describe('world tiles: lookups and setGround', () => {
  it('returns empty data for untouched tiles without creating chunks, and null outside the world', () => {
    const w = newWorld();
    expect(w.getTile(10, -4)).toEqual({
      ix: 10,
      iz: -4,
      groundId: 0,
      wallId: 0,
      wallMask: 0,
      objectId: 0,
      rotation: 0,
      occupiedBy: null,
      topId: 0,
      topRotation: 0,
      wallFlags: 0,
      coverId: 0,
      coverRotation: 0,
      coverAnchor: null,
    });
    expect(w.chunkCount).toBe(0);
    expect(w.getTile(1600, 0)).toBeNull();
    expect(w.getTile(0, -1601)).toBeNull();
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
    expect(w.setGround(1600, 0, 'grass')).toMatchObject({ ok: false, reason: 'out_of_bounds' });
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

/** Bounding rectangle and count of a footprint's tiles. */
function rectOf(tiles: { ix: number; iz: number }[]) {
  const xs = tiles.map((t) => t.ix);
  const zs = tiles.map((t) => t.iz);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs), n: tiles.length };
}

describe('world tiles: objects and footprints', () => {
  it('places a 4 × 2 ft bench at all four rotations, centred on the anchor tile and swapping width/depth', () => {
    const w = newWorld();
    const anchor = { ix: 10, iz: 10 };
    expect(w.footprintTiles('bench', anchor, 0)).toContainEqual(anchor);
    expect(rectOf(w.footprintTiles('bench', anchor, 0))).toEqual({ minX: 9, maxX: 12, minZ: 10, maxZ: 11, n: 8 });
    expect(rectOf(w.footprintTiles('bench', anchor, 1))).toEqual({ minX: 10, maxX: 11, minZ: 9, maxZ: 12, n: 8 });
    expect(rectOf(w.footprintTiles('bench', anchor, 2))).toEqual({ minX: 9, maxX: 12, minZ: 10, maxZ: 11, n: 8 });
    expect(rectOf(w.footprintTiles('bench', anchor, 3))).toEqual({ minX: 10, maxX: 11, minZ: 9, maxZ: 12, n: 8 });
    expect(rectOf(w.footprintTiles('picnic_table', anchor, 0))).toEqual({ minX: 8, maxX: 13, minZ: 8, maxZ: 13, n: 36 });
    expect(rectOf(w.footprintTiles('picnic_table', anchor, 1))).toEqual({ minX: 8, maxX: 13, minZ: 8, maxZ: 13, n: 36 });
    expect(w.footprintTiles('lantern', anchor, 1)).toEqual([anchor]);
  });

  it('marks every covered tile of a rotated bench with the object, rotation and anchor', () => {
    const w = newWorld();
    const bench = w.registry.numOf('bench');
    expect(w.placeObject('bench', { ix: 4, iz: 1 }, 3)).toEqual({ ok: true }); // x 4..5, z 0..3
    for (let ix = 4; ix <= 5; ix++) {
      for (let iz = 0; iz <= 3; iz++) {
        const t = w.getTile(ix, iz)!;
        expect(t.objectId, `${ix},${iz}`).toBe(bench);
        expect(t.rotation).toBe(3);
        expect(t.occupiedBy).toEqual({ ix: 4, iz: 1 });
      }
    }
    expect(w.getTile(6, 1)!.objectId).toBe(0);
    expect(w.getTile(3, 1)!.objectId).toBe(0);
    expect(w.getTile(4, -1)!.objectId).toBe(0);
    expect(w.getTile(4, 4)!.objectId).toBe(0);
    // Overlapping placements are refused, with the first blocking tile.
    expect(w.canPlaceObject('bench', { ix: 2, iz: 1 }, 0)).toEqual({ ok: false, reason: 'occupied', at: { ix: 4, iz: 1 } });
    expect(w.canPlaceObject('bench', { ix: 1, iz: 1 }, 2).ok).toBe(true); // x 0..3
  });

  it('keeps a footprint that straddles a chunk corner consistent', () => {
    const w = newWorld();
    expect(w.placeObject('planter', { ix: -1, iz: -1 }, 0).ok).toBe(true); // covers 4 different chunks
    expect(w.chunkCount).toBe(4);
    for (const [ix, iz] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) expect(w.getTile(ix, iz)!.occupiedBy).toEqual({ ix: -1, iz: -1 });
  });

  it('removing from a non-anchor tile clears the whole object and all its pointers', () => {
    const w = newWorld();
    w.placeObject('picnic_table', { ix: 31, iz: 31 }, 0); // x/z 29..34: spans chunks (0,0),(1,0),(0,1),(1,1)
    const removed = w.removeObject({ ix: 33, iz: 34 });
    expect(removed).toMatchObject({ id: 'picnic_table', anchor: { ix: 31, iz: 31 }, rotation: 0 });
    expect(removed!.tiles).toHaveLength(36);
    for (const t of removed!.tiles) {
      const d = w.getTile(t.ix, t.iz)!;
      expect(d.objectId).toBe(0);
      expect(d.occupiedBy).toBeNull();
    }
    expect(w.isSolidAt(...w.tileCenter(31, 31))).toBe(false);
    expect(w.removeObject({ ix: 33, iz: 34 })).toBeNull();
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
    expect(w.canPlaceObject('bench', { ix: maxX - 1, iz: 0 }, 0)).toEqual({ ok: false, reason: 'out_of_bounds', at: { ix: maxX + 1, iz: 0 } });
    expect(w.canPlaceObject('bench', { ix: maxX - 1, iz: 0 }, 1).ok).toBe(true); // turned 2×4 fits x maxX-1..maxX
    expect(w.canPlaceObject('bench', { ix: maxX - 2, iz: 0 }, 0).ok).toBe(true); // 4×2 covers maxX-3..maxX
    expect(w.canPlaceObject('rocket', { ix: 0, iz: 0 }, 0)).toEqual({ ok: false, reason: 'unknown_asset' });
    expect(w.canPlaceObject('grass', { ix: 0, iz: 0 }, 0)).toEqual({ ok: false, reason: 'wrong_layer' });
    expect(w.canPlaceWall('bench', { ix: 0, iz: 0 })).toEqual({ ok: false, reason: 'wrong_layer' });
  });
});

describe('world tiles: avatar overlap and solidity', () => {
  it('refuses solid placements that touch the 0.85 ft avatar circle', () => {
    expect(PLAYER_RADIUS_FT).toBe(0.85);
    const w = newWorld();
    // Tile (0,0) spans x 0..1, z 0..1.
    const inside = { x: 0.5, z: 0.5 };
    const justTouching = { x: -0.84, z: 0.5 }; // 0.84 ft from the tile's west edge
    const justClear = { x: -0.86, z: 0.5 };
    expect(w.canPlaceObject('lantern', { ix: 0, iz: 0 }, 0, { player: inside })).toEqual({ ok: false, reason: 'player_overlap', at: { ix: 0, iz: 0 } });
    expect(w.canPlaceObject('lantern', { ix: 0, iz: 0 }, 0, { player: justTouching }).ok).toBe(false);
    expect(w.canPlaceObject('lantern', { ix: 0, iz: 0 }, 0, { player: justClear }).ok).toBe(true);
    // Corner: distance to (0,0) is sqrt(0.5² + 0.5²) ≈ 0.707 < 0.85, but sqrt(0.62² + 0.62²) ≈ 0.877 clears it.
    expect(w.canPlaceObject('lantern', { ix: 0, iz: 0 }, 0, { player: { x: -0.5, z: -0.5 } }).ok).toBe(false);
    expect(w.canPlaceObject('lantern', { ix: 0, iz: 0 }, 0, { player: { x: -0.62, z: -0.62 } }).ok).toBe(true);
    // Any tile of a multi-tile footprint counts (bench at -2,0 covers x -3..0).
    expect(w.canPlaceObject('bench', { ix: -2, iz: 0 }, 0, { player: inside })).toMatchObject({ reason: 'player_overlap', at: { ix: -1, iz: 0 } });
    expect(w.canPlaceWall('fence_wood', { ix: 0, iz: 0 }, { player: inside })).toMatchObject({ reason: 'player_overlap' });
    // Non-solid objects (a flower patch) can go under the avatar.
    expect(w.canPlaceObject('flower_patch', { ix: 0, iz: 0 }, 0, { player: inside }).ok).toBe(true);
    // Occupied wins over overlap, and out of bounds wins over both.
    w.placeObject('lantern', { ix: 0, iz: 0 }, 0);
    expect(w.canPlaceObject('lantern', { ix: 0, iz: 0 }, 0, { player: inside })).toMatchObject({ reason: 'occupied' });
  });

  it('isSolidAt reports solid walls and objects on every covered tile, never ground, soft objects or hedges', () => {
    const w = newWorld();
    w.setGround(0, 0, 'concrete');
    w.setWall('garden_wall', { ix: 1, iz: 0 });
    w.setWall('hedge', { ix: 1, iz: 2 }); // soft_push: walked through at 0.75×
    expect(w.isSolidAt(...w.tileCenter(1, 2))).toBe(false);
    w.placeObject('bench', { ix: 4, iz: 0 }, 0); // x 3..6, z 0..1
    w.placeObject('flower_patch', { ix: 8, iz: 0 }, 0);
    expect(w.isSolidAt(...w.tileCenter(0, 0))).toBe(false);
    expect(w.isSolidAt(...w.tileCenter(1, 0))).toBe(true);
    expect(w.isSolidAt(...w.tileCenter(3, 0))).toBe(true);
    expect(w.isSolidAt(...w.tileCenter(6, 1))).toBe(true); // far corner of the 4 × 2 bench
    expect(w.isSolidAt(...w.tileCenter(7, 0))).toBe(false);
    expect(w.isSolidAt(...w.tileCenter(8, 0))).toBe(false);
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
    w.placeObject('picnic_table', { ix: -5, iz: -5 }, 2);
    w.placeObject('lantern', { ix: 1599, iz: 1599 }, 3);
  }

  function snapshot(w: WorldTiles, tiles: [number, number][]) {
    return tiles.map(([ix, iz]) => w.getTile(ix, iz));
  }

  const probe: [number, number][] = [
    [-40, 3], [0, 3], [39, 3], [40, 3], [-700, 700],
    [30, -2], [31, -2], [32, -2], [33, -2], [0, -1], [0, 0],
    [10, 10], [10, 9], [10, 11], [-1, -1], [-2, -1], [-1, -2], [-2, -2], [0, -2], [-6, -6], [-7, -6], [11, 7], [1599, 1599],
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
    expect(b.getTile(-5, -5)!.objectId).toBe(reg.numOf('picnic_table'));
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
    expect(() => reg.register({ id: 'longfence', layer: 'wall', footprint: { w: 2, d: 1 }, solid: true })).toThrow(/footprint/);
    expect(() => reg.register({ id: 'halfbench', layer: 'object', footprint: { w: 1.5, d: 1 }, solid: true })).toThrow(/whole tiles/);
    expect(() => reg.register({ id: 'flat', layer: 'object', footprint: { w: 0, d: 1 }, solid: true })).toThrow(/whole tiles/);
  });

  it('gives starter props real sizes in feet', () => {
    const reg = createDefaultTileRegistry();
    const fp = (id: string) => reg.get(id)!.footprint;
    expect(fp('lantern')).toEqual({ w: 1, d: 1 });
    expect(fp('planter')).toEqual({ w: 2, d: 2 });
    expect(fp('bench')).toEqual({ w: 4, d: 2 });
    expect(fp('picnic_table')).toEqual({ w: 6, d: 6 });
    expect(fp('grass')).toEqual({ w: 1, d: 1 });
  });
});
