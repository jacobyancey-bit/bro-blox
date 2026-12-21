import { afterEach, describe, expect, it } from 'vitest';
import {
  FALLBACK_BLEND_FT,
  FALLBACK_GROUND_Y,
  STREAM_HYSTERESIS_FT,
  STREAM_LIMIT,
  authoredThroughStrips,
  fallbackEdgeStrips,
  fallbackGroundHeight,
  installStreamGround,
  isAuthoredSquare,
  nextStreamCenter,
  squareAt,
  squareBadgeText,
  squareKeyOf,
  streamTileBounds,
  streamWindow,
} from '../squareStream';
import { squareWorldBounds } from '../worldSquare';
import { getGroundHeight, getWalkHeight, setGroundHeightOverride } from '../terrain';
import { buildMergedSquaresWorld, listRegisteredSquares } from '../squares';
import { TOWN_LAYOUT } from '../../data/townLayout';
import { useSquareStreamStore } from '../../store/useSquareStreamStore';
import { dashCentres } from '../../components/canvas/StreamRoads';

/** Raw terrain without any override (the tests never install one except where noted). */
const terrain = (x: number, z: number) => getGroundHeight(x, z);

afterEach(() => setGroundHeightOverride(null));

describe('square streaming window (radius 1)', () => {
  it('finds the square under a point (borders belong to the east / south square)', () => {
    expect(squareAt(0, 0)).toEqual({ sx: 0, sz: 0 });
    expect(squareAt(63.99, 0)).toEqual({ sx: 0, sz: 0 });
    expect(squareAt(64, 0)).toEqual({ sx: 1, sz: 0 });
    expect(squareAt(-64.01, 0)).toEqual({ sx: -1, sz: 0 });
    expect(squareAt(200, 0)).toEqual({ sx: 2, sz: 0 });
    expect(squareAt(0, 65)).toEqual({ sx: 0, sz: 1 });
  });

  it('loads the 3 × 3 squares around the current one, clipped at the stream limit', () => {
    const w = streamWindow({ sx: 2, sz: 0 });
    expect(w.map(squareKeyOf)).toEqual(['1,-1', '2,-1', '3,-1', '1,0', '2,0', '3,0', '1,1', '2,1', '3,1']);
    expect(streamWindow({ sx: STREAM_LIMIT, sz: 0 })).toHaveLength(6);
    expect(streamWindow({ sx: STREAM_LIMIT, sz: STREAM_LIMIT })).toHaveLength(4);
  });

  it('only recentres once the avatar is clearly past a border (no flip-flop on the line)', () => {
    const one = { sx: 1, sz: 0 };
    const eastEdge = squareWorldBounds(one).maxX; // 192
    expect(nextStreamCenter(one, eastEdge + STREAM_HYSTERESIS_FT - 0.1, 0)).toBe(one);
    expect(nextStreamCenter(one, eastEdge + STREAM_HYSTERESIS_FT + 0.1, 0)).toEqual({ sx: 2, sz: 0 });
    // Walking back: (2, 0) stays until she is 2 ft into (1, 0).
    const two = { sx: 2, sz: 0 };
    expect(nextStreamCenter(two, eastEdge - 1, 0)).toBe(two);
    expect(nextStreamCenter(two, eastEdge - 3, 0)).toEqual(one);
  });

  it('the walk (-1,0) → (0,0) → (1,0) → (2,0) recentres three times and always holds her neighbours', () => {
    const st = useSquareStreamStore.getState();
    st.setCenter({ sx: -1, sz: 0 });
    const seq0 = useSquareStreamStore.getState().seq;
    const centres: string[] = [];
    for (let x = -128; x <= 256; x += 0.5) {
      useSquareStreamStore.getState().updateFromPosition(x, 46); // along Maple St
      const s = useSquareStreamStore.getState();
      const here = squareAt(x, 46);
      // The square she stands in is always loaded; once she is past the 2 ft hysteresis band, both
      // squares beside it along the road are too (within the band the far one is still 126 ft away).
      expect(s.loadedKeys.has(squareKeyOf(here))).toBe(true);
      const hb = squareWorldBounds(here);
      const settled = Math.min(x - hb.minX, hb.maxX - x) > STREAM_HYSTERESIS_FT;
      if (settled) for (const dx of [-1, 1]) expect(s.loadedKeys.has(squareKeyOf({ sx: here.sx + dx, sz: here.sz }))).toBe(true);
      const k = squareKeyOf(s.center);
      if (centres[centres.length - 1] !== k) centres.push(k);
    }
    expect(centres).toEqual(['-1,0', '0,0', '1,0', '2,0']);
    expect(useSquareStreamStore.getState().seq - seq0).toBe(3);
    expect(useSquareStreamStore.getState().loaded).toHaveLength(9);
  });
});

describe('unauthored squares', () => {
  it('knows authored squares and labels the HUD badge', () => {
    expect(['-1,0', '0,0', '1,0'].every((k) => isAuthoredSquare({ sx: +k.split(',')[0], sz: +k.split(',')[1] }))).toBe(true);
    expect(isAuthoredSquare({ sx: 2, sz: 0 })).toBe(false);
    expect(squareBadgeText({ sx: 2, sz: 0 })).toBe('Square (2,0) · Unauthored');
    expect(squareBadgeText({ sx: 1, sz: 0 })).toBe('Square (1,0) · Maple St Lumberyard & East Cross');
  });

  it('fallback ground: none in authored squares, pad height away from them, no step at the seam', () => {
    expect(fallbackGroundHeight(0, 0, terrain)).toBeNull();
    expect(fallbackGroundHeight(100, 0, terrain)).toBeNull();
    // Deep inside (2, 0), more than the blend distance from any authored square: pad height.
    expect(fallbackGroundHeight(192 + FALLBACK_BLEND_FT + 10, 0, terrain)).toBe(FALLBACK_GROUND_Y);
    for (let z = -60; z <= 62; z += 3.7) {
      const onEdge = terrain(192, z);
      expect(fallbackGroundHeight(192, z, terrain)).toBeCloseTo(onEdge, 9);
      // Just inside the unauthored side the ground continues smoothly (no cliff).
      expect(Math.abs(fallbackGroundHeight(192.25, z, terrain)! - terrain(191.75, z))).toBeLessThan(0.2);
    }
  });

  it('fallback ground is continuous between two unauthored squares, even near an authored corner', () => {
    // (2, 0) | (2, 1) share z = 65; (1, 0) is authored next to both.
    for (let x = 192; x <= 192 + FALLBACK_BLEND_FT + 4; x += 1.3) {
      const a = fallbackGroundHeight(x, 65 - 1e-4, terrain)!;
      const b = fallbackGroundHeight(x, 65 + 1e-4, terrain)!;
      expect(Math.abs(a - b)).toBeLessThan(1e-3);
    }
  });

  it('installs as the stream ground: walk height in unauthored land is the fallback, authored land unchanged', () => {
    const authoredBefore = getGroundHeight(10, 10);
    installStreamGround();
    expect(getGroundHeight(10, 10)).toBe(authoredBefore);
    expect(getWalkHeight(240, 0)).toBeCloseTo(0, 9); // pad height → feet at y = 0
    expect(getGroundHeight(192, 0)).toBeCloseTo(fallbackGroundHeight(192, 0, terrain)!, 9);
  });

  it('continues the neighbours’ road and sidewalk across unauthored land (Maple St never dead-ends)', () => {
    const through = authoredThroughStrips({ sx: 1, sz: 0 });
    expect(through.map((s) => s.id).sort()).toEqual(['maple_st', 'maple_st_sidewalk']);
    const strips = fallbackEdgeStrips({ sx: 2, sz: 0 });
    const road = strips.find((s) => s.id === 'maple_st')!;
    expect(road).toMatchObject({ kind: 'road', axis: 'x', centerFt: TOWN_LAYOUT.MAPLE_ST.centerZ, widthFt: TOWN_LAYOUT.MAPLE_ST.widthFt });
    expect(strips.find((s) => s.id === 'maple_st_sidewalk')).toMatchObject({ kind: 'sidewalk', axis: 'x' });
    // Squares beyond (no authored neighbour) are plain meadow; authored squares draw their own.
    expect(fallbackEdgeStrips({ sx: 3, sz: 0 })).toEqual([]);
    expect(fallbackEdgeStrips({ sx: 1, sz: 0 })).toEqual([]);
    // South of home: (0, 0)'s south connectors run north–south through (0, 1).
    expect(fallbackEdgeStrips({ sx: 0, sz: 1 }).every((s) => s.axis === 'z')).toBe(true);
  });

  it('centre-line dashes keep one 10 ft rhythm across square borders', () => {
    const a = squareWorldBounds({ sx: 1, sz: 0 });
    const b = squareWorldBounds({ sx: 2, sz: 0 });
    const all = [...dashCentres(a.minX, a.maxX), ...dashCentres(b.minX, b.maxX)];
    for (let i = 1; i < all.length; i++) expect(all[i] - all[i - 1]).toBe(10);
    expect(all.every((c) => c - 2.6 >= a.minX - 1e-9 && c + 2.6 <= b.maxX + 1e-9)).toBe(true);
  });
});

describe('stream tile world', () => {
  it('spans the whole streamable area, keeps the authored tiles, and accepts edits in unauthored squares', () => {
    const bounds = streamTileBounds();
    const w = buildMergedSquaresWorld(listRegisteredSquares(), bounds);
    expect(w.bounds).toEqual(bounds);
    expect(bounds.maxX - bounds.minX + 1).toBe((2 * STREAM_LIMIT + 1) * 128);
    let authoredTiles = 0;
    w.forEachFilledTile(() => authoredTiles++);
    expect(authoredTiles).toBeGreaterThan(0);
    expect(w.setGround(240, 0, 'grass').ok).toBe(true); // inside unauthored (2, 0)
  });
});
