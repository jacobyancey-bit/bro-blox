import { describe, expect, it } from 'vitest';
import { createDefaultTileRegistry } from '../worldTiles/registry';
import { WorldTiles } from '../worldTiles/worldTiles';
import { DEFAULT_CURSOR_REACH_FT, cursorAimAt, rayToGround } from '../worldTiles/pointerAim';

const newWorld = () => new WorldTiles(createDefaultTileRegistry());

describe('rayToGround', () => {
  it('meets the ground plane in front of the camera', () => {
    // From 10 ft up, looking 45° down along +X: hits 10 ft ahead.
    const hit = rayToGround({ x: 0, y: 10, z: 0 }, { x: Math.SQRT1_2, y: -Math.SQRT1_2, z: 0 }, 0)!;
    expect(hit.x).toBeCloseTo(10);
    expect(hit.z).toBeCloseTo(0);
    expect(rayToGround({ x: 0, y: 10, z: 0 }, { x: 0, y: -1, z: 0 }, 2)).toEqual({ x: 0, z: 0 });
  });

  it('returns null for rays that never reach the plane', () => {
    expect(rayToGround({ x: 0, y: 10, z: 0 }, { x: 0, y: 1, z: 0 }, 0)).toBeNull(); // looking up
    expect(rayToGround({ x: 0, y: 10, z: 0 }, { x: 1, y: 0, z: 0 }, 0)).toBeNull(); // parallel
    expect(rayToGround({ x: 0, y: -1, z: 0 }, { x: 0, y: -1, z: 0 }, 0)).toBeNull(); // plane behind
  });
});

describe('cursorAimAt', () => {
  it('snaps the cursor point to the 1 ft tile under it', () => {
    const w = newWorld();
    expect(cursorAimAt(w, { x: 3.2, z: -0.4 }).tile).toEqual({ ix: 3, iz: -1 });
    expect(cursorAimAt(w, { x: 3.99, z: 0 }).tile).toEqual({ ix: 3, iz: 0 });
  });

  it('architect aim (no player) has no reach limit', () => {
    const a = cursorAimAt(newWorld(), { x: 500.5, z: -300.5 });
    expect(a).toMatchObject({ distance: null, inReach: true });
  });

  it('measures reach from the avatar to the snapped tile centre, inclusive', () => {
    const w = newWorld();
    const player = { x: 0.5, z: 0.5 };
    expect(DEFAULT_CURSOR_REACH_FT).toBe(12);
    const at12 = cursorAimAt(w, { x: 12.3, z: 0.7 }, player, 12); // tile (12, 0), centre 12 ft away
    expect(at12.distance).toBeCloseTo(12);
    expect(at12.inReach).toBe(true);
    const at13 = cursorAimAt(w, { x: 13.1, z: 0.2 }, player, 12);
    expect(at13.inReach).toBe(false);
    // Anywhere inside one tile gives the same answer (no flicker near the edge of reach).
    expect(cursorAimAt(w, { x: 12.01, z: 0.01 }, player, 12).inReach).toBe(true);
    expect(cursorAimAt(w, { x: 12.99, z: 0.99 }, player, 12).inReach).toBe(true);
  });
});
