import { describe, expect, it } from 'vitest';
import { createDefaultTileRegistry } from '../worldTiles/registry';
import { PLAYER_RADIUS_FT, WorldTiles } from '../worldTiles/worldTiles';
import {
  PLACE_REACH_FT,
  circleOverlapsSolidTiles,
  forwardFromYaw,
  moveCircleVsTiles,
  resolveCircleVsSolidTiles,
  targetTileAhead,
} from '../worldTiles/placement';

const R = PLAYER_RADIUS_FT;
const newWorld = () => new WorldTiles(createDefaultTileRegistry());

describe('targetTileAhead', () => {
  it('picks the tile 5.5 ft in front of the avatar for each facing', () => {
    expect(PLACE_REACH_FT).toBeGreaterThanOrEqual(5);
    expect(PLACE_REACH_FT).toBeLessThanOrEqual(6.5);
    const w = newWorld();
    const [px, pz] = w.tileCenter(0, 0); // (0.5, 0.5)
    // yaw 0 faces +Z, π/2 faces +X, π faces −Z, −π/2 faces −X (yaw = atan2(vx, vz))
    expect(targetTileAhead(w, px, pz, 0)).toEqual(w.worldToTile(px, pz + 5.5));
    expect(targetTileAhead(w, px, pz, Math.PI / 2)).toEqual(w.worldToTile(px + 5.5, pz));
    expect(targetTileAhead(w, px, pz, Math.PI)).toEqual(w.worldToTile(px, pz - 5.5));
    expect(targetTileAhead(w, px, pz, -Math.PI / 2)).toEqual(w.worldToTile(px - 5.5, pz));
    expect(targetTileAhead(w, px, pz, Math.PI / 2)).toEqual({ ix: 6, iz: 0 }); // x = 6.0
  });

  it('never targets a tile that the avatar circle overlaps', () => {
    const w = newWorld();
    for (let k = 0; k < 64; k++) {
      const yaw = (k / 64) * Math.PI * 2;
      const px = 0.37 + k * 0.11;
      const pz = -3.2 + k * 0.07;
      const t = targetTileAhead(w, px, pz, yaw);
      expect(w.canPlaceObject('lantern', t, 0, { player: { x: px, z: pz } }).ok, `yaw ${yaw}`).toBe(true);
    }
  });

  it('forwardFromYaw matches the avatar facing convention', () => {
    const [fx, fz] = forwardFromYaw(Math.atan2(3, 4));
    expect(fx).toBeCloseTo(0.6);
    expect(fz).toBeCloseTo(0.8);
  });
});

describe('tile collision (colliders match the visible meshes)', () => {
  it('stops the avatar at the face of a lone fence post (0.3 ft, not the whole tile)', () => {
    const w = newWorld();
    w.setWall('fence_wood', { ix: 0, iz: 0 }); // post x/z 0.35..0.65
    const out = resolveCircleVsSolidTiles(w, -0.2, 0.5, R); // overlapping the post's west face by 0.3
    expect(out.x).toBeCloseTo(0.35 - R);
    expect(out.z).toBeCloseTo(0.5);
  });

  it('slides along a straight garden wall run, keeping the tangential motion (no snag at seams)', () => {
    const w = newWorld();
    for (let ix = -6; ix <= 6; ix++) w.setWall('garden_wall', { ix, iz: 0 }); // section z 0.15..0.85, piers 0.1..0.9
    let x = -5;
    let z = -0.7;
    let lastX = x;
    for (let step = 0; step < 50; step++) {
      const nx = x + 0.2;
      const nz = z + 0.05; // keep pushing diagonally into the wall
      ({ x, z } = moveCircleVsTiles(w, x, z, nx, nz, R));
      // The along-wall part survives every step (rounding a 0.8 ft pier, 0.05 ft proud of the section, costs a hair).
      expect(x).toBeGreaterThan(lastX + 0.15);
      lastX = x;
      expect(circleOverlapsSolidTiles(w, x, z, R)).toBe(false);
    }
    expect(x).toBeGreaterThan(4.95); // 10 ft of 10.0 asked; the piers cost ~0.02 ft in total
    expect(z).toBeGreaterThanOrEqual(0.1 - R - 0.01);
    expect(z).toBeLessThanOrEqual(0.15 - R + 1e-6);
  });

  it('pushes out of a prop corner and out of a prop the centre ended up inside (0.9 scale)', () => {
    const w = newWorld();
    w.placeObject('lantern', { ix: 0, iz: 0 }, 0); // collider 0.05..0.95
    const corner = resolveCircleVsSolidTiles(w, -0.3, -0.3, R);
    expect(Math.hypot(corner.x - 0.05, corner.z - 0.05)).toBeCloseTo(R, 5);
    const inside = resolveCircleVsSolidTiles(w, 0.3, 0.5, R); // 0.25 from the west face
    expect(inside.x).toBeCloseTo(0.05 - R, 9);
    expect(inside.z).toBeCloseTo(0.5, 9);
  });

  it('blocks on a multi-tile object at 0.9 scale, and ignores ground, soft objects and hedges', () => {
    const w = newWorld();
    w.placeObject('picnic_table', { ix: 2, iz: 2 }, 0); // tiles x 0..6 → collider 0.3..5.7
    expect(resolveCircleVsSolidTiles(w, 3, 6.3, R).z).toBeCloseTo(5.7 + R);
    w.setGround(8, 0, 'concrete');
    w.placeObject('flower_patch', { ix: 10, iz: 0 }, 0);
    w.setWall('hedge', { ix: 12, iz: 0 });
    for (const [ix, iz] of [
      [8, 0],
      [10, 0],
      [12, 0],
    ]) {
      const [x, z] = w.tileCenter(ix, iz);
      expect(resolveCircleVsSolidTiles(w, x, z, R)).toMatchObject({ x, z, how: 'clear' });
    }
  });

  it('leaves the avatar alone in an empty world (no chunks created)', () => {
    const w = newWorld();
    expect(resolveCircleVsSolidTiles(w, 12.3, -4.5, R)).toMatchObject({ x: 12.3, z: -4.5, how: 'clear', ghost: [] });
    expect(w.chunkCount).toBe(0);
  });
});
