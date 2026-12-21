import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { WALL_E, WALL_N, WALL_S } from '../../types/worldTiles';
import { DEFAULT_TILE_ASSETS, createDefaultTileRegistry } from '../worldTiles/registry';
import { TILE_SIZE_FT, WorldTiles } from '../worldTiles/worldTiles';
import { getTileParts, hasCustomMesh, tileMeshCacheSize, wallPieceKey } from '../worldTiles/tileMeshes';
import { TILE_VISUAL_SPECS } from '../worldTiles/tileVisualSpecs';
import {
  GROUND_LIFT_FT,
  buildTileColliders,
  buildTileInstances,
  predictedWallMask,
  type TileInstance,
} from '../worldTiles/tileInstances';

const flat = () => 0;
const newWorld = () => new WorldTiles(createDefaultTileRegistry());
const batchKeysFor = (id: string, layer: string) =>
  layer === 'wall'
    ? [wallPieceKey(id, 'post'), wallPieceKey(id, 'arm'), ...(TILE_VISUAL_SPECS[id]?.endCap ? [wallPieceKey(id, 'end')] : [])]
    : [id];

describe('tile mesh cache (flyweight)', () => {
  it('has a hand-built mesh and a visual spec for every starter asset', () => {
    for (const a of DEFAULT_TILE_ASSETS) {
      expect(TILE_VISUAL_SPECS[a.id], a.id).toBeDefined();
      for (const key of batchKeysFor(a.id, a.layer)) expect(hasCustomMesh(key), key).toBe(true);
    }
  });

  it('builds each batch key once and returns the same geometry and material objects after', () => {
    const a = getTileParts('bench');
    const before = tileMeshCacheSize();
    const b = getTileParts('bench');
    expect(b).toBe(a);
    expect(b[0].geometry).toBe(a[0].geometry);
    expect(tileMeshCacheSize()).toBe(before);
    // All solid props share one material (fewer shader programs).
    expect(getTileParts('planter')[0].material).toBe(getTileParts('bench')[0].material);
  });

  it('pivots every mesh at the bottom centre and keeps it inside its footprint', () => {
    for (const a of DEFAULT_TILE_ASSETS) {
      const fp = a.footprint ?? { w: 1, d: 1 };
      for (const key of batchKeysFor(a.id, a.layer)) {
        const bb = new THREE.Box3();
        for (const p of getTileParts(key)) bb.union(p.geometry.boundingBox!);
        // Pivot at ground level: nothing dips below it, and everything but rails (fence arms) starts on it.
        expect(bb.min.y, key).toBeGreaterThanOrEqual(-1e-6);
        if (!key.endsWith('#arm')) expect(bb.min.y, key).toBeCloseTo(0, 5);
        expect(bb.max.y, key).toBeLessThanOrEqual(TILE_VISUAL_SPECS[a.id].heightFt + 1e-6);
        const halfW = (fp.w * TILE_SIZE_FT) / 2 + 1e-6;
        const halfD = (fp.d * TILE_SIZE_FT) / 2 + 1e-6;
        expect(Math.max(-bb.min.x, bb.max.x), key).toBeLessThanOrEqual(halfW);
        expect(Math.max(-bb.min.z, bb.max.z), key).toBeLessThanOrEqual(halfD);
        if (key.endsWith('#arm')) {
          // Arms run from the centre to the +Z edge.
          expect(bb.min.z, key).toBeCloseTo(0, 5);
          expect(bb.max.z, key).toBeCloseTo(TILE_SIZE_FT / 2, 5);
        } else {
          expect((bb.min.x + bb.max.x) / 2, key).toBeCloseTo(0, 5);
        }
      }
    }
  });

  it('falls back to a spec-height box for an unknown asset id', () => {
    const parts = getTileParts('mystery_statue');
    expect(parts).toHaveLength(1);
    expect(parts[0].geometry.boundingBox!.min.y).toBeCloseTo(0);
  });
});

describe('buildTileInstances', () => {
  const byKey = (m: Map<string, TileInstance[]>, k: string) => m.get(k) ?? [];

  it('emits one instance per ground tile, lifted off the terrain height', () => {
    const w = newWorld();
    for (let ix = 0; ix < 10; ix++) w.setGround(ix, 0, 'paving');
    w.setGround(0, 1, 'grass');
    const inst = buildTileInstances(w, (x, z) => x * 0.1 + z * 0.01);
    expect(byKey(inst, 'paving')).toHaveLength(10);
    expect(byKey(inst, 'grass')).toHaveLength(1);
    const g = byKey(inst, 'grass')[0];
    const [cx, cz] = w.tileCenter(0, 1);
    expect(g).toMatchObject({ x: cx, z: cz, rotY: 0 });
    expect(g.y).toBeCloseTo(cx * 0.1 + cz * 0.01 + GROUND_LIFT_FT);
  });

  it('gives each wall a post (end posts at its ends) plus one arm per connected neighbour, turned to face it', () => {
    const w = newWorld();
    w.setWall('fence_wood', { ix: 0, iz: 0 });
    w.setWall('fence_wood', { ix: 1, iz: 0 });
    w.setWall('fence_wood', { ix: 0, iz: 1 });
    const inst = buildTileInstances(w, flat);
    expect(byKey(inst, 'fence_wood#post')).toHaveLength(1); // the corner
    expect(byKey(inst, 'fence_wood#end')).toHaveLength(2); // the two ends
    const arms = byKey(inst, 'fence_wood#arm');
    expect(arms).toHaveLength(4); // (0,0)→E,S ; (1,0)→W ; (0,1)→N
    const armsAt = (ix: number, iz: number) => arms.filter((a) => a.ix === ix && a.iz === iz).map((a) => a.rotY).sort();
    expect(armsAt(0, 0)).toEqual([0, Math.PI / 2].sort()); // S, E
    expect(armsAt(1, 0)).toEqual([-Math.PI / 2]); // W
    expect(armsAt(0, 1)).toEqual([Math.PI]); // N
    // An arm at rotY θ points along (sin θ, cos θ): E arm → +X.
    const e = arms.find((a) => a.ix === 0 && a.iz === 0 && a.rotY === Math.PI / 2)!;
    expect(Math.sin(e.rotY)).toBeCloseTo(1);
  });

  it('emits one object instance at the footprint centre with the rotation applied', () => {
    const w = newWorld();
    w.placeObject('bench', { ix: 4, iz: 4 }, 1); // 4 × 2 turned: x 4..5, z 3..6 tiles → feet x 4..6, z 3..7
    w.placeObject('picnic_table', { ix: 10, iz: 10 }, 0); // x/z 8..13 tiles → feet 8..14
    const inst = buildTileInstances(w, flat);
    const bench = byKey(inst, 'bench');
    expect(bench).toHaveLength(1);
    expect(bench[0]).toMatchObject({ x: 5, z: 5, rotY: Math.PI / 2, ix: 4, iz: 4 });
    expect(byKey(inst, 'picnic_table')[0]).toMatchObject({ x: 11, z: 11 }); // feet 8..14
    expect(byKey(inst, 'picnic_table')).toHaveLength(1);
  });

  it('predicts the auto-tiling mask for the ghost before a wall is placed', () => {
    const w = newWorld();
    w.setWall('hedge', { ix: 5, iz: 4 });
    w.setWall('hedge', { ix: 6, iz: 5 });
    w.setWall('fence_wood', { ix: 5, iz: 6 });
    expect(predictedWallMask(w, 'hedge', { ix: 5, iz: 5 })).toBe(WALL_N | WALL_E);
    expect(predictedWallMask(w, 'fence_wood', { ix: 5, iz: 5 })).toBe(WALL_S);
    expect(predictedWallMask(w, 'bench', { ix: 5, iz: 5 })).toBe(0);
    void WALL_E;
  });
});

describe('buildTileColliders', () => {
  it('gives ground and non-solid objects no colliders', () => {
    const w = newWorld();
    for (let ix = 0; ix < 20; ix++) w.setGround(ix, 0, 'concrete');
    w.placeObject('flower_patch', { ix: 0, iz: 5 }, 0);
    expect(buildTileColliders(w, flat)).toEqual([]);
  });

  it('merges a straight 10-tile fence into one box covering the whole run', () => {
    const w = newWorld();
    for (let ix = 0; ix < 10; ix++) w.setWall('fence_wood', { ix, iz: 0 });
    const boxes = buildTileColliders(w, flat);
    expect(boxes).toHaveLength(1);
    const b = boxes[0];
    expect(b.hx).toBeCloseTo(5); // 10 tiles × 1 ft / 2
    expect(b.hz).toBeCloseTo(0.5);
    expect(b.x).toBeCloseTo(5); // x 0..10
    expect(b.z).toBeCloseTo(0.5); // z 0..1
    expect(b.hy * 2).toBeCloseTo(TILE_VISUAL_SPECS.fence_wood.heightFt);
    expect(b.y - b.hy).toBeCloseTo(0);
  });

  it('merges a vertical run too, and keeps an L-shape to two boxes', () => {
    const w = newWorld();
    for (let iz = 0; iz < 8; iz++) w.setWall('garden_wall', { ix: 0, iz });
    expect(buildTileColliders(w, flat)).toHaveLength(1);
    for (let ix = 1; ix < 6; ix++) w.setWall('garden_wall', { ix, iz: 0 });
    const boxes = buildTileColliders(w, flat);
    expect(boxes).toHaveLength(2);
    // Total covered area equals the 13 wall tiles.
    const area = boxes.reduce((s, b) => s + b.hx * 2 * b.hz * 2, 0);
    expect(area).toBeCloseTo(13 * TILE_SIZE_FT * TILE_SIZE_FT);
  });

  it('does not merge walls of different heights, and boxes each solid object over its footprint', () => {
    const w = newWorld();
    w.setWall('fence_wood', { ix: 0, iz: 0 });
    w.setWall('garden_wall', { ix: 1, iz: 0 });
    w.setWall('hedge', { ix: 2, iz: 0 }); // soft_push: no physics box
    w.placeObject('picnic_table', { ix: 5, iz: 5 }, 0);
    const boxes = buildTileColliders(w, flat);
    expect(boxes).toHaveLength(3);
    const table = boxes.find((b) => b.hx === 3 && b.hz === 3); // 6 × 6 ft
    expect(table).toBeDefined();
  });

  it('sits each box on the lowest ground under it', () => {
    const w = newWorld();
    w.setWall('garden_wall', { ix: 0, iz: 0 });
    const slope = (x: number) => x * 0.5; // tile spans x 0..1 → lowest 0
    const [b] = buildTileColliders(w, slope);
    expect(b.y - b.hy).toBeCloseTo(0);
  });
});
