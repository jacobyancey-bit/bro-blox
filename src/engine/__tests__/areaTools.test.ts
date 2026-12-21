import { describe, expect, it } from 'vitest';
import { MAX_RECT_SIDE, brushTiles, rectBounds, rectCorners, rectOutline, rectTiles, stepBrushSize } from '../worldTiles/areaTools';

const key = (t: { ix: number; iz: number }) => `${t.ix},${t.iz}`;

describe('brushTiles', () => {
  it('centres odd brushes on the aim and grows even ones toward +X/+Z', () => {
    expect(brushTiles({ ix: 5, iz: 5 }, 1)).toEqual([{ ix: 5, iz: 5 }]);
    const b3 = brushTiles({ ix: 5, iz: 5 }, 3);
    expect(b3).toHaveLength(9);
    expect(b3.map(key)).toContain('4,4');
    expect(b3.map(key)).toContain('6,6');
    const b2 = brushTiles({ ix: 5, iz: 5 }, 2).map(key).sort();
    expect(b2).toEqual(['5,5', '5,6', '6,5', '6,6']);
    expect(brushTiles({ ix: 0, iz: 0 }, 5)).toHaveLength(25);
  });

  it('steps brush size up and down across 1, 2, 3, 5 with clamping', () => {
    expect(stepBrushSize(1, -1)).toBe(1);
    expect(stepBrushSize(1, 1)).toBe(2);
    expect(stepBrushSize(2, 1)).toBe(3);
    expect(stepBrushSize(3, 1)).toBe(5);
    expect(stepBrushSize(5, 1)).toBe(5);
    expect(stepBrushSize(5, -1)).toBe(3);
  });
});

describe('rectangles', () => {
  it('covers every tile between the corners in any drag direction', () => {
    const a = rectTiles({ ix: 2, iz: 3 }, { ix: 5, iz: 1 });
    expect(a).toHaveLength(4 * 3);
    expect(new Set(a.map(key)).size).toBe(12);
    expect(rectTiles({ ix: 5, iz: 1 }, { ix: 2, iz: 3 }).map(key).sort()).toEqual(a.map(key).sort());
  });

  it('caps each side at one chunk, pulling the far end back toward the start', () => {
    const b = rectBounds({ ix: 0, iz: 0 }, { ix: 100, iz: -50 });
    expect(b).toMatchObject({ w: MAX_RECT_SIDE, d: MAX_RECT_SIDE, minX: 0, maxX: 31, minZ: -31, maxZ: 0 });
    expect(rectTiles({ ix: 0, iz: 0 }, { ix: 100, iz: 100 })).toHaveLength(32 * 32);
  });

  it('outlines a rectangle once around, and falls back to the line for 1-wide drags', () => {
    const o = rectOutline({ ix: 0, iz: 0 }, { ix: 9, iz: 9 });
    expect(o).toHaveLength(36);
    expect(new Set(o.map(key)).size).toBe(36);
    expect(o.map(key)).not.toContain('5,5');
    expect(rectOutline({ ix: 0, iz: 0 }, { ix: 4, iz: 0 })).toHaveLength(5);
  });

  it('gives the 4 corners for reach checks', () => {
    expect(rectCorners({ ix: 3, iz: 7 }, { ix: 1, iz: 2 }).map(key).sort()).toEqual(['1,2', '1,7', '3,2', '3,7']);
  });
});
