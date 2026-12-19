import { describe, expect, it } from 'vitest';
import { createDefaultTileRegistry } from '../../engine/worldTiles/registry';
import { WorldTiles } from '../../engine/worldTiles/worldTiles';
import { buildTileColliders, buildTileInstances } from '../../engine/worldTiles/tileInstances';
import {
  MAPLE_ST_STREAM_SQUARES,
  clampToSquares,
  combinedSquareBounds,
  isInSquareBounds,
  isSquareStreamParam,
  squareTileBounds,
  squareWorldBounds,
} from '../worldSquare';
import {
  SQ_0_0,
  SQ_1_0,
  SQ_NEG1_0,
  buildMergedSquaresWorld,
  exportWorldSquareData,
  getWorldSquareData,
  verifySquareEdgeStitch,
} from '../squares';

describe('Phase 2: sq_0_0.ts square data & export loop', () => {
  it('registers (0, 0) baseline data with valid bounds, migrated starter props, and street edge metadata', () => {
    const sq = getWorldSquareData({ sx: 0, sz: 0 });
    expect(sq).toBe(SQ_0_0);
    expect(sq?.bounds).toEqual(squareWorldBounds({ sx: 0, sz: 0 }));
    expect(sq?.props.length).toBe(14);
    for (const p of sq!.props) {
      expect(isInSquareBounds(p.position[0], p.position[2], { sx: 0, sz: 0 })).toBe(true);
    }

    // Verify starter inline props migrated from NeighborhoodWorld live in SQ_0_0.props
    const ids = new Set(sq!.props.map((p) => p.id));
    for (const expectedId of [
      'sq00-park-bench',
      'sq00-fire-hydrant',
      'sq00-lamp-west',
      'sq00-lamp-center',
      'sq00-lamp-east',
      'sq00-stop-west',
      'sq00-stop-east',
      'sq00-pet-pug',
    ]) {
      expect(ids.has(expectedId), `missing starter prop ${expectedId}`).toBe(true);
    }

    // Maple St crosses west & east edges; west/east cross-streets meet the south edge
    const westRoad = sq!.edges.find((e) => e.side === 'west' && e.id === 'maple_st');
    const eastRoad = sq!.edges.find((e) => e.side === 'east' && e.id === 'maple_st');
    const southRoads = sq!.edges.filter((e) => e.side === 'south' && e.kind === 'road');
    expect(westRoad).toEqual({ side: 'west', id: 'maple_st', kind: 'road', centerFt: 46, widthFt: 24 });
    expect(eastRoad).toEqual({ side: 'east', id: 'maple_st', kind: 'road', centerFt: 46, widthFt: 24 });
    expect(southRoads.map((e) => e.centerFt).sort((a, b) => a - b)).toEqual([-49, 49]);
  });

  it('deserializes SQ_0_0 tiles into instanced batches and Rapier colliders cleanly', () => {
    const reg = createDefaultTileRegistry();
    const bounds = squareTileBounds({ sx: 0, sz: 0 });
    const { world } = WorldTiles.deserialize(SQ_0_0.tiles, reg, { bounds });

    const batches = buildTileInstances(world, () => 0);
    expect(batches.size).toBeGreaterThan(0);

    // Solid lanterns in the baseline slice produce merged box colliders
    const colliders = buildTileColliders(world, () => 0);
    expect(colliders.length).toBeGreaterThanOrEqual(2);
  });

  it('exports a clean, clipped, round-trippable square JSON via exportWorldSquareData', () => {
    const reg = createDefaultTileRegistry();
    const world = new WorldTiles(reg);
    // Inside (0, 0)
    world.setGround(0, 20, 'concrete');
    world.placeObject('bench', { ix: 2, iz: 22 }, 0);
    // Outside (0, 0) — must be excluded from the (0, 0) export slice
    world.setGround(90, 90, 'paving');

    const exported = exportWorldSquareData({ sx: 0, sz: 0 }, world);
    const json = JSON.stringify(exported);
    const parsed = JSON.parse(json) as typeof exported;

    expect(parsed.version).toBe(1);
    expect(parsed.sx).toBe(0);
    expect(parsed.sz).toBe(0);
    expect(parsed.props.length).toBe(SQ_0_0.props.length);
    expect(parsed.edges.length).toBe(SQ_0_0.edges.length);

    const { world: reloaded } = WorldTiles.deserialize(parsed.tiles, reg, {
      bounds: squareTileBounds({ sx: 0, sz: 0 }),
    });
    expect(reloaded.getTile(0, 20)?.groundId).toBeGreaterThan(0);
    expect(reloaded.getTile(2, 22)?.objectId).toBeGreaterThan(0);
    // Out-of-square tile was clipped out
    expect(reloaded.getTile(90, 90)).toBeNull();
  });

  it('registers neighboring squares (1, 0) and (-1, 0) with valid bounds, props, colliders, and seamless Maple St edge stitching', () => {
    const reg = createDefaultTileRegistry();
    for (const [coord, expected] of [
      [{ sx: 1, sz: 0 }, SQ_1_0],
      [{ sx: -1, sz: 0 }, SQ_NEG1_0],
    ] as const) {
      const sq = getWorldSquareData(coord);
      expect(sq).toBe(expected);
      expect(sq!.bounds).toEqual(squareWorldBounds(coord));
      expect(sq!.props.length).toBeGreaterThanOrEqual(10);
      for (const p of sq!.props) {
        expect(isInSquareBounds(p.position[0], p.position[2], coord), `${p.id} inside (${coord.sx},${coord.sz})`).toBe(
          true
        );
      }

      const { world } = WorldTiles.deserialize(sq!.tiles, reg, { bounds: squareTileBounds(coord) });
      expect(buildTileInstances(world, () => 0).size).toBeGreaterThan(0);
      expect(buildTileColliders(world, () => 0).length).toBeGreaterThanOrEqual(2);
    }

    // Verify seamless edge stitching across (-1, 0) <-> (0, 0) <-> (1, 0)
    expect(verifySquareEdgeStitch(SQ_NEG1_0, SQ_0_0)).toEqual([]);
    expect(verifySquareEdgeStitch(SQ_0_0, SQ_1_0)).toEqual([]);
  });

  it('merges the 3x1 Maple St stream strip (?square=stream) with continuous bounds, tiles, and colliders', () => {
    expect(isSquareStreamParam('?square=stream')).toBe(true);
    expect(isSquareStreamParam('?square=0,0')).toBe(false);

    const b = combinedSquareBounds(MAPLE_ST_STREAM_SQUARES);
    expect(b).toEqual({
      minX: -192,
      maxX: 192,
      minZ: -63,
      maxZ: 65,
      cx: 0,
      cz: 1,
      sizeX: 384,
      sizeZ: 128,
    });

    // Continuous walk across x = -64 and x = +64 without clamping; clamps only at outer ±192 edges
    expect(clampToSquares(-64, 32, MAPLE_ST_STREAM_SQUARES, 0.85)).toEqual({ x: -64, z: 32 });
    expect(clampToSquares(64, 32, MAPLE_ST_STREAM_SQUARES, 0.85)).toEqual({ x: 64, z: 32 });
    expect(clampToSquares(300, 32, MAPLE_ST_STREAM_SQUARES, 0.85).x).toBeCloseTo(191.15, 2);
    expect(clampToSquares(-300, 32, MAPLE_ST_STREAM_SQUARES, 0.85).x).toBeCloseTo(-191.15, 2);

    const merged = buildMergedSquaresWorld(MAPLE_ST_STREAM_SQUARES);
    expect(merged.bounds).toEqual({ minX: -192, maxX: 191, minZ: -63, maxZ: 64 });
    // Tiles from all 3 squares are present simultaneously
    expect(merged.getTile(-128, 16)?.groundId).toBeGreaterThan(0); // (-1,0) cafe patio
    expect(merged.getTile(0, 24)?.groundId).toBeGreaterThan(0); // (0,0) home walk
    expect(merged.getTile(126, 16)?.groundId).toBeGreaterThan(0); // (1,0) lumberyard apron
    expect(buildTileColliders(merged, () => 0).length).toBeGreaterThanOrEqual(10);
  });
});
