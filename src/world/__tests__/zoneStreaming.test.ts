import { beforeAll, describe, expect, it } from 'vitest';
import {
  AssetCache,
  assetUrlForTier,
  ZoneTracker,
  cellAt,
  exteriorTier,
  neighbours,
  planLoads,
  segmentThroughPortal,
  viewCone,
  visibleCells,
  type CellMap,
  type Vec3,
} from '../zoneStreaming';

interface NodeFs {
  readFileSync: (p: string, enc: string) => string;
}

let map: CellMap;
beforeAll(async () => {
  const fsMod = 'node:fs';
  const fs = (await import(/* @vite-ignore */ fsMod)) as NodeFs;
  const root = (globalThis as unknown as { process?: { cwd: () => string } }).process?.cwd() ?? '.';
  map = JSON.parse(fs.readFileSync(`${root}/public/houses/starter_home.cells.json`, 'utf8')) as CellMap;
});

// eye of a 5 ft tall-eyed player standing on the lawn (grade is 2 ft below the first floor)
const LAWN_EYE_Z = -2 + 5;

describe('starter home cell map', () => {
  it('has every room as a cell and openings joining them', () => {
    expect(map.cells.length).toBe(23);
    expect(map.portals.some((p) => p.kind === 'stair')).toBe(true);
    expect(cellAt(map, [7, 8, 1])).toBe('l1_living');
    expect(cellAt(map, [7, 8, 12])).toBe('l2_kid_a');
    expect(cellAt(map, [7, 8, -7])).toBe('b_rec');
    expect(cellAt(map, [7, -10, 1])).toBeNull();
    expect(neighbours(map, 'l1_entry')).toEqual(expect.arrayContaining(['l1_living', 'l1_family', 'l1_pass', 'l2_hall']));
  });
});

describe('portal culling', () => {
  it('from the front lawn, the living room shows through its window but the kitchen at the back does not', () => {
    const eye: Vec3 = [3.5, -15, LAWN_EYE_Z];
    const vis = visibleCells(map, eye, viewCone(eye, [0, 1, 0], 45));
    expect(vis.get('l1_living')).toBe(1);
    expect(vis.has('l1_kitchen')).toBe(false);
    expect(vis.has('b_mech')).toBe(false);
  });

  it('looking away from the house shows nothing inside', () => {
    const eye: Vec3 = [3.5, -15, LAWN_EYE_Z];
    expect(visibleCells(map, eye, viewCone(eye, [0, -1, 0], 45)).size).toBe(0);
  });

  it('from across the street (past 40 ft) windows show no interiors', () => {
    const eye: Vec3 = [3.5, -60, LAWN_EYE_Z];
    expect(visibleCells(map, eye, viewCone(eye, [0, 1, 0], 45)).size).toBe(0);
  });

  it('inside the living room looking at the cased opening sees the entry, at most two openings deep', () => {
    const eye: Vec3 = [5, 7, 5];
    const vis = visibleCells(map, eye, viewCone(eye, [1, 0, 0], 40));
    expect(vis.get('l1_living')).toBe(0);
    expect(vis.get('l1_entry')).toBe(1);
    for (const d of vis.values()) expect(d).toBeLessThanOrEqual(2);
    expect(vis.has('l2_primary')).toBe(false);
  });

  it('a sight line must pass through the opening', () => {
    const door = map.portals.find((p) => p.id === 'D-front')!;
    expect(segmentThroughPortal([16.1, -5, 4], [16.1, 5, 4], door)).toBe(true);
    expect(segmentThroughPortal([5, -5, 4], [5, 5, 4], door)).toBe(false);
  });
});

describe('inside / outside zones', () => {
  it('walking up to the front door preloads the entry, steps in, and the doorway does not flicker', () => {
    const z = new ZoneTracker(map);
    expect(z.update([16.1, -40, LAWN_EYE_Z]).mode).toBe('outside');
    const near = z.update([16.1, -12, LAWN_EYE_Z]);
    expect(near.mode).toBe('approach');
    expect(near.preload).toContain('l1_entry');
    const inside = z.update([16.1, 1.0, 5]);
    expect(inside.mode).toBe('inside');
    expect(inside.cell).toBe('l1_entry');
    expect(z.update([16.1, -1.0, 5]).mode).toBe('inside'); // in the doorway: still inside
    expect(z.update([16.1, -4.0, LAWN_EYE_Z]).mode).not.toBe('inside');
  });

  it('inside, the room and its neighbours load in full and the outdoors drops to lod unless seen', () => {
    const z = new ZoneTracker(map);
    const st = z.update([25, 22, 5]); // kitchen
    const eye: Vec3 = [25, 22, 5];
    const plan = planLoads(map, st, eye, viewCone(eye, [0, -1, 0], 40)); // facing the family room
    expect(plan.full.has('l1_kitchen')).toBe(true);
    expect(plan.full.has('l1_family')).toBe(true);
    expect(plan.full.has('l2_primary')).toBe(false);
    expect(plan.exterior).toBe('lod');
    const toWindow = planLoads(map, st, eye, viewCone(eye, [0.4, 1, 0], 35)); // kitchen window over the sink
    expect(toWindow.exterior).toBe('full');
  });

  it('outdoor items fall into distance rings', () => {
    expect(exteriorTier(10)).toBe('full');
    expect(exteriorTier(120)).toBe('lod');
    expect(exteriorTier(400)).toBe('none');
  });
});

describe('asset cache', () => {
  it('keeps a released asset for the delay, reuses it, then disposes it', () => {
    let loads = 0;
    const disposed: string[] = [];
    const cache = new AssetCache<number>(() => ++loads, (k) => disposed.push(k), 20_000);
    cache.acquire('sofa');
    cache.acquire('sofa');
    cache.release('sofa', 0);
    cache.release('sofa', 0);
    expect(cache.tick(10_000)).toEqual([]);
    cache.acquire('sofa'); // turned back around: no reload
    expect(loads).toBe(1);
    cache.release('sofa', 15_000);
    expect(cache.tick(30_000)).toEqual([]);
    expect(cache.tick(35_000)).toEqual(['sofa']);
    expect(disposed).toEqual(['sofa']);
    expect(cache.size).toBe(0);
  });
});

describe('LOD tier', () => {
  const lods = { land_tree_oak_old: { lod1: '/models/lod/land_tree_oak_old_lod1.glb', tris_full: 566660, tris_lod1: 134862, budget: 150000 } };
  it('serves the LOD1 in the mid ring, the full model near, nothing far', () => {
    const full = '/models/phase12_vehicles/land_tree_oak_old.glb';
    expect(assetUrlForTier('land_tree_oak_old', full, 'full', lods)).toBe(full);
    expect(assetUrlForTier('land_tree_oak_old', full, 'lod', lods)).toBe('/models/lod/land_tree_oak_old_lod1.glb');
    expect(assetUrlForTier('land_tree_oak_old', full, 'none', lods)).toBeNull();
    expect(assetUrlForTier('sport_ball_tennis', '/x.glb', 'lod', lods)).toBe('/x.glb');
  });
});
