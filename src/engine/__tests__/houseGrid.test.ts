import { describe, expect, it } from 'vitest';
import { SHOWCASE_BLUEPRINTS } from '../../data/blueprints';
import { GENERATED_SHOWCASE_BLUEPRINTS } from '../../data/houseRecipes';
import type { HouseBlueprint } from '../../types/architecture';
import { applyAutoFlooring, finalizeGridEdit, resolveRenderGrid } from '../flooringAutoRules';
import {
  cellKey,
  deriveGridFromFoundation,
  materializeGrid,
  paintFloorRect,
  paintSlabRect,
  setGridResolution,
  worldToCell,
} from '../houseGrid';
import { auditBlueprint, normalizeBlueprintToGrid } from '../gridCompliance';

const clone = (bp: HouseBlueprint): HouseBlueprint => JSON.parse(JSON.stringify(bp));
const byId = (id: string) => clone([...SHOWCASE_BLUEPRINTS, ...GENERATED_SHOWCASE_BLUEPRINTS].find((b) => b.id === id)!);
const ALL_HOMES = [...SHOWCASE_BLUEPRINTS, ...GENERATED_SHOWCASE_BLUEPRINTS];

function cellAt(bp: HouseBlueprint, x: number, z: number) {
  const g = bp.grid!;
  const [ix, iz] = worldToCell(x, z, g.resolutionFt);
  const k = cellKey(ix, iz);
  return { kind: g.slab[k], floor: g.floor[k] };
}

describe('House grid squares: migration of every home', () => {
  it('turns each home slab (and porch) into whole squares with the same area, no rounding', () => {
    for (const home of ALL_HOMES) {
      const { widthFt, depthFt, porchDepthFt = 0 } = home.foundation;
      const grid = deriveGridFromFoundation(home);
      const kinds = Object.values(grid.slab);
      // every square foot of slab + porch is covered exactly once
      expect(kinds.length, home.id).toBe(widthFt * (depthFt + porchDepthFt));
      // the house slab is never smaller; it only gains walled porch squares (bay windows)
      const slab = kinds.filter((k) => k === 'slab').length;
      expect(slab, home.id).toBeGreaterThanOrEqual(widthFt * depthFt);
      if (home.id !== 'victorian-painted-lady') expect(slab, home.id).toBe(widthFt * depthFt);
    }
  });

  it('leaves blueprints without a grid untouched on commit (old saves keep working)', () => {
    const bp = byId('starter-home-phase1');
    const before = JSON.stringify(bp);
    finalizeGridEdit(bp);
    expect(JSON.stringify(bp)).toBe(before);
  });
});

describe('Auto flooring', () => {
  it('Victorian: bedroom carpet, parlor/bay hardwood, open porch decking', () => {
    const bp = byId('victorian-painted-lady');
    materializeGrid(bp);
    applyAutoFlooring(bp);
    expect(cellAt(bp, 8, -7).floor?.flooring).toBe('carpet_cream'); // twin bed room
    expect(cellAt(bp, -6, -1.5).floor?.flooring).toBe('hardwood_oak'); // parlor
    expect(cellAt(bp, -7, 13.5).floor?.flooring).toBe('hardwood_oak'); // inside the bay window
    expect(cellAt(bp, 6, 15).floor?.flooring).toBe('porch_decking'); // open porch
  });

  it('keeps the bay window level with the parlor (enclosed porch squares become slab)', () => {
    const bp = byId('victorian-painted-lady');
    materializeGrid(bp);
    finalizeGridEdit(bp);
    expect(cellAt(bp, -7, 13.5).kind).toBe('slab');
    expect(cellAt(bp, 6, 15).kind).toBe('porch');
  });

  it('never overwrites squares painted by hand, and re-floors a room when a bed is added', () => {
    const bp = byId('victorian-painted-lady');
    const g = materializeGrid(bp);
    const [ix, iz] = worldToCell(-6, -6, 1);
    paintFloorRect(g, [ix, iz], [ix, iz], 'tile_slate');
    finalizeGridEdit(bp);
    expect(cellAt(bp, -6, -6).floor).toMatchObject({ flooring: 'tile_slate', source: 'manual' });
    expect(cellAt(bp, -8, -8).floor?.flooring).toBe('hardwood_oak');

    bp.furniture.push({ id: 'qa-bed', type: 'bed', position: [-8, 0, -8], rotationY: 0, color: '#fff' });
    finalizeGridEdit(bp);
    expect(cellAt(bp, -8, -8).floor?.flooring).toBe('carpet_cream');
    expect(cellAt(bp, -6, -6).floor?.flooring).toBe('tile_slate');
  });

  it('floors a one-room studio with a bed, stove and toilet as hardwood, not bathroom tile', () => {
    const bp = byId('starter-home-phase1');
    bp.furniture = [
      { id: 'b', type: 'bed', position: [-6, 0, -4], rotationY: 0, color: '#fff' },
      { id: 's', type: 'stove', position: [6, 0, -6], rotationY: 0, color: '#fff' },
      { id: 't', type: 'toilet', position: [-8, 0, -6], rotationY: 0, color: '#fff' },
    ];
    materializeGrid(bp);
    applyAutoFlooring(bp);
    expect(cellAt(bp, 0, 0).floor?.flooring).toBe('hardwood_oak');
  });

  it('still tiles a walled room that only has bath fixtures', () => {
    const bp = byId('victorian-painted-lady');
    bp.furniture = bp.furniture.filter((f) => f.type !== 'twinbed');
    bp.furniture.push({ id: 'tub', type: 'bathtub', position: [8, 0, -7], rotationY: 0, color: '#fff' });
    materializeGrid(bp);
    applyAutoFlooring(bp);
    expect(cellAt(bp, 8, -7).floor?.flooring).toBe('tile_white');
  });

  it('draws un-edited homes with auto flooring without mutating the blueprint', () => {
    const bp = byId('starter-home-phase1');
    const g = resolveRenderGrid(bp);
    expect(bp.grid).toBeUndefined();
    expect(Object.keys(g.floor).length).toBeGreaterThan(0);
  });
});

describe('Resolution and foundation/roof sync', () => {
  it('splits 1 ft squares into four 1/2 ft squares and back without loss', () => {
    const bp = byId('starter-home-phase1');
    const g = materializeGrid(bp);
    const n = Object.keys(g.slab).length;
    const half = setGridResolution(g, 0.5).grid;
    expect(Object.keys(half.slab).length).toBe(n * 4);
    const back = setGridResolution(half, 1);
    expect(back.reshaped).toBe(0);
    expect(Object.keys(back.grid.slab).length).toBe(n);
  });

  it('grows the foundation and roof together when squares are poured, keeping the overhang', () => {
    const bp = byId('victorian-painted-lady');
    const overhangW = bp.roof!.widthFt - bp.foundation.widthFt;
    const g = materializeGrid(bp);
    // pour a 2 ft strip along the east side
    paintSlabRect(g, [13, -12], [14, 11], 'slab');
    finalizeGridEdit(bp);
    expect(bp.foundation.widthFt).toBe(28);
    expect(bp.roof!.widthFt - bp.foundation.widthFt).toBeCloseTo(overhangW, 6);
  });
});

describe('Snap everything to 1/2 ft', () => {
  it('puts every wall, opening, column and floor item of every home on the grid', () => {
    for (const home of ALL_HOMES) {
      const bp = clone(home);
      materializeGrid(bp);
      normalizeBlueprintToGrid(bp);
      const off = auditBlueprint(bp).filter((r) => r.status !== 'ok');
      expect(off.map((r) => `${r.category}:${r.id}`), home.id).toEqual([]);
    }
  });
});
