import { describe, expect, it } from 'vitest';
import { WALL_E, WALL_N, WALL_S, WALL_W } from '../../types/worldTiles';
import {
  CORNER_NE,
  CORNER_NW,
  CORNER_SE,
  CORNER_SW,
  GROUND_PRIORITY,
  GROUND_PRIORITY_STEP_FT,
  GROUND_TRIM_LIFT_FT,
  computeGroundTransition,
  groundPriorityOf,
} from '../worldTiles/groundTransitions';
import { createDefaultTileRegistry } from '../worldTiles/registry';
import { GROUND_LIFT_FT, buildTileInstances } from '../worldTiles/tileInstances';
import { WorldTiles } from '../worldTiles/worldTiles';

function gridReader(cells: Record<string, string>) {
  return (ix: number, iz: number) => cells[`${ix},${iz}`] ?? null;
}

describe('ground transitions (Lab Step 6)', () => {
  it('enforces exact precedence: concrete > paving > dirt_path > grass > bare', () => {
    expect(groundPriorityOf('concrete')).toBeGreaterThan(groundPriorityOf('paving'));
    expect(groundPriorityOf('paving')).toBeGreaterThan(groundPriorityOf('dirt_path'));
    expect(groundPriorityOf('dirt_path')).toBeGreaterThan(groundPriorityOf('grass'));
    expect(groundPriorityOf('grass')).toBeGreaterThan(groundPriorityOf(null));
    expect(GROUND_PRIORITY).toEqual({ concrete: 4, paving: 3, dirt_path: 2, grass: 1 });
  });

  it('gives an isolated tile all 4 exposed edges and all 4 outer corners, with zero inner corners', () => {
    const info = computeGroundTransition(0, 0, gridReader({ '0,0': 'paving' }))!;
    expect(info.edgeMask).toBe(WALL_N | WALL_E | WALL_S | WALL_W);
    expect(info.outerMask).toBe(CORNER_NE | CORNER_SE | CORNER_SW | CORNER_NW);
    expect(info.innerMask).toBe(0);
  });

  it('gives higher-priority material the exposed edge and lower-priority material zero edge on pairwise borders', () => {
    const pairs: Array<[string, string]> = [
      ['concrete', 'paving'],
      ['concrete', 'dirt_path'],
      ['concrete', 'grass'],
      ['paving', 'dirt_path'],
      ['paving', 'grass'],
      ['dirt_path', 'grass'],
    ];
    for (const [hi, lo] of pairs) {
      const read = gridReader({ '0,0': hi, '1,0': lo });
      const hiInfo = computeGroundTransition(0, 0, read)!;
      const loInfo = computeGroundTransition(1, 0, read)!;
      // High-priority tile exposes its east edge toward low-priority; low-priority does NOT expose west toward high.
      expect(hiInfo.edgeMask & WALL_E, `${hi}|${lo} hi east`).toBe(WALL_E);
      expect(loInfo.edgeMask & WALL_W, `${hi}|${lo} lo west`).toBe(0);
      // Strict micro-height separation prevents z-fighting between adjacent tiers.
      expect(hiInfo.tileLiftFt - loInfo.tileLiftFt).toBeGreaterThanOrEqual(GROUND_PRIORITY_STEP_FT - 1e-9);
      expect(hiInfo.trimLiftFt - hiInfo.tileLiftFt).toBeCloseTo(GROUND_TRIM_LIFT_FT, 6);
      expect(loInfo.tileLiftFt).toBeGreaterThan(0);
    }
  });

  it('detects inner L-bend corners when two cardinal neighbours match and the diagonal is lower', () => {
    // L-shape of paving: (0,0), (1,0), (0,1); diagonal (1,1) is grass.
    const read = gridReader({
      '0,0': 'paving',
      '1,0': 'paving',
      '0,1': 'paving',
      '1,1': 'grass',
    });
    const pivot = computeGroundTransition(0, 0, read)!;
    expect(pivot.edgeMask).toBe(WALL_N | WALL_W);
    expect(pivot.outerMask).toBe(CORNER_NW);
    expect(pivot.innerMask).toBe(CORNER_SE);
  });

  it('emits instanced #edge, #outer, #inner batches with strict micro-height offsets above y = 0', () => {
    const w = new WorldTiles(createDefaultTileRegistry());
    // 3x3 concrete plaza surrounded by grass
    for (let ix = 0; ix < 5; ix++) {
      for (let iz = 0; iz < 5; iz++) {
        w.setGround(ix, iz, ix >= 1 && ix <= 3 && iz >= 1 && iz <= 3 ? 'concrete' : 'grass');
      }
    }
    const batches = buildTileInstances(w, () => 0);
    expect(batches.get('concrete')?.length).toBe(9);
    // 3x3 perimeter has 12 exposed edges, 4 outer corners, 0 inner corners
    expect(batches.get('concrete#edge')?.length).toBe(12);
    expect(batches.get('concrete#outer')?.length).toBe(4);
    expect(batches.get('concrete#inner')).toBeUndefined();

    // Every concrete tile sits strictly above every grass tile, and trims sit strictly above tiles
    const concreteY = batches.get('concrete')![0].y;
    const concreteEdgeY = batches.get('concrete#edge')![0].y;
    const grassY = batches.get('grass')![0].y;
    expect(grassY).toBeCloseTo(GROUND_LIFT_FT, 6);
    expect(concreteY).toBeGreaterThan(grassY);
    expect(concreteEdgeY).toBeGreaterThan(concreteY);
  });
});
