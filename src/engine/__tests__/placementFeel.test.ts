import { describe, expect, it } from 'vitest';
import {
  GROUND_SLAB_THICKNESS_FT,
  groundSurfaceOffsetAt,
} from '../worldTiles/groundTransitions';
import { createDefaultTileRegistry } from '../worldTiles/registry';
import { GROUND_LIFT_FT } from '../worldTiles/tileInstances';
import { WorldTiles } from '../worldTiles/worldTiles';
import { useWorldTileStore } from '../../store/useWorldTileStore';
import { DEFAULT_CURSOR_REACH_FT } from '../worldTiles/pointerAim';

describe('placement feel (Lab Step 7)', () => {
  it('seats avatar feet cleanly on top of every ground tile tier and returns 0 on bare ground', () => {
    const w = new WorldTiles(createDefaultTileRegistry());
    w.setGround(0, 0, 'grass');
    w.setGround(1, 0, 'dirt_path');
    w.setGround(2, 0, 'paving');
    w.setGround(3, 0, 'concrete');

    const topAt = (ix: number) => {
      const [x, z] = w.tileCenter(ix, 0);
      return groundSurfaceOffsetAt(w, x, z, GROUND_LIFT_FT);
    };

    // Bare ground: 0 offset
    expect(topAt(10)).toBe(0);
    // Placed ground tiles: exact top surface (lift + priority micro-lift + 0.05 ft slab)
    expect(topAt(0)).toBeCloseTo(GROUND_LIFT_FT + GROUND_SLAB_THICKNESS_FT, 6); // 0.070 ft
    expect(topAt(1)).toBeCloseTo(GROUND_LIFT_FT + 0.004 + GROUND_SLAB_THICKNESS_FT, 6); // 0.074 ft
    expect(topAt(2)).toBeCloseTo(GROUND_LIFT_FT + 0.008 + GROUND_SLAB_THICKNESS_FT, 6); // 0.078 ft
    expect(topAt(3)).toBeCloseTo(GROUND_LIFT_FT + 0.012 + GROUND_SLAB_THICKNESS_FT, 6); // 0.082 ft
  });

  it('defaults Builder Mode Tile Build to cursor aim with 12 ft reach', () => {
    const st = useWorldTileStore.getState();
    expect(st.aimSource).toBe('cursor');
    expect(st.reachFt).toBe(DEFAULT_CURSOR_REACH_FT);
    expect(st.reachFt).toBe(12);
  });
});
