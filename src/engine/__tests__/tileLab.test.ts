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

  it('is a 48 × 48 ft test lot (owner spec; spans chunks)', () => {
    expect(LAB_SIZE_FT).toBe(48);
    expect(LAB_TILE_BOUNDS.maxX - LAB_TILE_BOUNDS.minX + 1).toBe(48);
    expect(LAB_TILE_BOUNDS.maxZ - LAB_TILE_BOUNDS.minZ + 1).toBe(48);
    expect(chunkOf(LAB_TILE_BOUNDS.maxX) - chunkOf(LAB_TILE_BOUNDS.minX)).toBeGreaterThanOrEqual(1);
    expect(CHUNK_TILES).toBe(32);
  });

  it('sits inside the avatar clamp and clear of the lot fence', () => {
    const b = TOWN_LAYOUT.WORLD_BOUNDS;
    const f = TOWN_LAYOUT.LOT_FENCE;
    expect(LAB_MIN_FT.x).toBeGreaterThan(f.eastX + 2);
    expect(LAB_MIN_FT.z).toBeGreaterThan(f.frontEndZ + 2);
    expect(LAB_MIN_FT.x + LAB_SIZE_FT).toBeLessThanOrEqual(b.maxX);
    expect(LAB_MIN_FT.z + LAB_SIZE_FT).toBeLessThanOrEqual(b.maxZ);
    expect(LAB_CENTER_FT).toEqual({ x: LAB_MIN_FT.x + 24, z: LAB_MIN_FT.z + 24 });
  });

  it('round-trips lab-local tiles and refuses placement outside the lot', () => {
    expect(toLabTile(fromLabTile(5, 47).ix, fromLabTile(5, 47).iz)).toEqual({ lx: 5, lz: 47 });
    const w = new WorldTiles(createDefaultTileRegistry(), { bounds: LAB_TILE_BOUNDS });
    const inside = fromLabTile(0, 0);
    const outside = fromLabTile(48, 0);
    expect(w.setGround(inside.ix, inside.iz, 'grass').ok).toBe(true);
    expect(w.setGround(outside.ix, outside.iz, 'grass')).toMatchObject({ ok: false, reason: 'out_of_bounds' });
    expect(w.canPlaceObject('bench', fromLabTile(46, 0), 0)).toMatchObject({ ok: false, reason: 'out_of_bounds' });
    expect(w.canPlaceObject('bench', fromLabTile(45, 0), 0).ok).toBe(true); // covers lx 44..47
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
