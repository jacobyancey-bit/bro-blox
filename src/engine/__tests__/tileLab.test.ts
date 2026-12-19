import { describe, expect, it } from 'vitest';
import { LAB_CENTER_FT, LAB_MIN_FT, LAB_SIZE_FT, LAB_STEPS, LAB_TILE_BOUNDS, TILE_LAB_ACTIVE, fromLabTile, toLabTile } from '../tileLab';
import { CHUNK_TILES, chunkOf } from '../worldTiles/chunk';
import { createDefaultTileRegistry } from '../worldTiles/registry';
import { WorldTiles } from '../worldTiles/worldTiles';
import { TOWN_LAYOUT } from '../../data/townLayout';

describe('Tile Lab layout', () => {
  it('is off without ?tile-lab', () => {
    expect(TILE_LAB_ACTIVE).toBe(false);
  });

  it('is exactly one 32 × 32 ft chunk', () => {
    expect(LAB_SIZE_FT).toBe(32);
    expect(LAB_TILE_BOUNDS.maxX - LAB_TILE_BOUNDS.minX + 1).toBe(CHUNK_TILES);
    expect(chunkOf(LAB_TILE_BOUNDS.minX)).toBe(chunkOf(LAB_TILE_BOUNDS.maxX));
    expect(chunkOf(LAB_TILE_BOUNDS.minZ)).toBe(chunkOf(LAB_TILE_BOUNDS.maxZ));
  });

  it('sits inside the avatar clamp and clear of the lot fence', () => {
    const b = TOWN_LAYOUT.WORLD_BOUNDS;
    const f = TOWN_LAYOUT.LOT_FENCE;
    expect(LAB_MIN_FT.x).toBeGreaterThan(f.eastX + 2);
    expect(LAB_MIN_FT.z).toBeGreaterThan(f.frontEndZ + 2);
    expect(LAB_MIN_FT.x + LAB_SIZE_FT).toBeLessThanOrEqual(b.maxX);
    expect(LAB_MIN_FT.z + LAB_SIZE_FT).toBeLessThanOrEqual(b.maxZ);
    expect(LAB_CENTER_FT).toEqual({ x: LAB_MIN_FT.x + 16, z: LAB_MIN_FT.z + 16 });
  });

  it('round-trips lab-local tiles and refuses placement outside the chunk', () => {
    expect(toLabTile(fromLabTile(5, 31).ix, fromLabTile(5, 31).iz)).toEqual({ lx: 5, lz: 31 });
    const w = new WorldTiles(createDefaultTileRegistry(), { bounds: LAB_TILE_BOUNDS });
    const inside = fromLabTile(0, 0);
    const outside = fromLabTile(32, 0);
    expect(w.setGround(inside.ix, inside.iz, 'grass').ok).toBe(true);
    expect(w.setGround(outside.ix, outside.iz, 'grass')).toMatchObject({ ok: false, reason: 'out_of_bounds' });
    expect(w.canPlaceObject('bench', fromLabTile(30, 0), 0)).toMatchObject({ ok: false, reason: 'out_of_bounds' });
    expect(w.canPlaceObject('bench', fromLabTile(29, 0), 0).ok).toBe(true); // covers lx 28..31
  });

  it('opens with ground only and adds a layer per step', () => {
    expect(LAB_STEPS[1].layers).toEqual(['ground']);
    expect(LAB_STEPS[2].title).toMatch(/pointer/i);
    expect(LAB_STEPS[3].title).toMatch(/placement/i);
    expect(LAB_STEPS[4].title).toMatch(/walls/i);
    expect(LAB_STEPS[4].layers).toContain('wall');
    expect(LAB_STEPS[5].title).toMatch(/props/i);
    expect(LAB_STEPS[5].layers).toContain('object');
  });
});
