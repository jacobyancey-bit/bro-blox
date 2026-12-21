import { describe, expect, it } from 'vitest';
import {
  SQUARE_CHUNKS_PER_SIDE,
  SQUARE_SIZE_FT,
  clampToSquare,
  isInSquareBounds,
  parseSquareParam,
  squareTileBounds,
  squareWorldBounds,
} from '../worldSquare';
import { createDefaultTileRegistry } from '../../engine/worldTiles/registry';
import { WorldTiles } from '../../engine/worldTiles/worldTiles';

describe('worldSquare (?square=0,0 single-square mode)', () => {
  it('parses ?square=sx,sz query parameters and returns null when absent or malformed', () => {
    expect(parseSquareParam('?square=0,0')).toEqual({ sx: 0, sz: 0 });
    expect(parseSquareParam('?foo=1&square=2,-1')).toEqual({ sx: 2, sz: -1 });
    expect(parseSquareParam('')).toBeNull();
    expect(parseSquareParam('?tile-lab')).toBeNull();
    expect(parseSquareParam('?square=0.5,0')).toBeNull();
    expect(parseSquareParam('?square=abc,0')).toBeNull();
  });

  it('defines home square (0,0) as exact 128 × 128 ft (x: -64..64, z: -63..65) = 16 chunks', () => {
    const b = squareWorldBounds({ sx: 0, sz: 0 });
    expect(b.minX).toBe(-64);
    expect(b.maxX).toBe(64);
    expect(b.minZ).toBe(-63);
    expect(b.maxZ).toBe(65);
    expect(b.maxX - b.minX).toBe(SQUARE_SIZE_FT);
    expect(b.maxZ - b.minZ).toBe(SQUARE_SIZE_FT);
    expect(SQUARE_CHUNKS_PER_SIDE * SQUARE_CHUNKS_PER_SIDE).toBe(16);

    expect(isInSquareBounds(0, 0, { sx: 0, sz: 0 })).toBe(true);
    expect(isInSquareBounds(-64, -63, { sx: 0, sz: 0 })).toBe(true);
    expect(isInSquareBounds(64, 65, { sx: 0, sz: 0 })).toBe(true);
    expect(isInSquareBounds(64.1, 0, { sx: 0, sz: 0 })).toBe(false);
    expect(isInSquareBounds(0, -63.1, { sx: 0, sz: 0 })).toBe(false);
  });

  it('clamps avatar movement and WorldTiles placement strictly inside square (0,0)', () => {
    const sq = { sx: 0, sz: 0 };
    expect(clampToSquare(-100, 120, sq, 0.85)).toEqual({ x: -63.15, z: 64.15 });
    expect(clampToSquare(100, -100, sq, 0.85)).toEqual({ x: 63.15, z: -62.15 });
    expect(clampToSquare(10, 20, sq, 0.85)).toEqual({ x: 10, z: 20 });

    const tb = squareTileBounds(sq);
    expect(tb).toEqual({ minX: -64, maxX: 63, minZ: -63, maxZ: 64 });
    const w = new WorldTiles(createDefaultTileRegistry(), { bounds: tb });
    expect(w.setGround(-64, -63, 'grass').ok).toBe(true);
    expect(w.setGround(63, 64, 'grass').ok).toBe(true);
    expect(w.setGround(-65, 0, 'grass')).toMatchObject({ ok: false, reason: 'out_of_bounds' });
    expect(w.setGround(64, 0, 'grass')).toMatchObject({ ok: false, reason: 'out_of_bounds' });
    expect(w.setGround(0, -64, 'grass')).toMatchObject({ ok: false, reason: 'out_of_bounds' });
    expect(w.setGround(0, 65, 'grass')).toMatchObject({ ok: false, reason: 'out_of_bounds' });
  });
});
