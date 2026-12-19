import { describe, expect, it } from 'vitest';
import { createDefaultTileRegistry } from '../worldTiles/registry';
import { PLAYER_RADIUS_FT, WorldTiles } from '../worldTiles/worldTiles';
import { PLACE_REACH_FT, forwardFromYaw, resolveCircleVsSolidTiles, targetTileAhead } from '../worldTiles/placement';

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

describe('resolveCircleVsSolidTiles', () => {
  it('stops the avatar at the face of a solid wall tile', () => {
    const w = newWorld();
    w.setWall('fence_wood', { ix: 0, iz: 0 }); // x 0..1, z 0..1
    const out = resolveCircleVsSolidTiles(w, -0.5, 0.5, R); // overlapping the west face by 0.35
    expect(out.x).toBeCloseTo(-R);
    expect(out.z).toBeCloseTo(0.5);
  });

  it('slides along a straight run of walls without snagging on tile seams', () => {
    const w = newWorld();
    for (let ix = -6; ix <= 6; ix++) w.setWall('garden_wall', { ix, iz: 0 }); // x −6..7, z 0..1
    let x = -5;
    let z = -0.5; // 0.5 ft from the north face, inside the radius
    for (let step = 0; step < 50; step++) {
      x += 0.2;
      z += 0.05; // keep pushing into the wall
      ({ x, z } = resolveCircleVsSolidTiles(w, x, z, R));
    }
    expect(x).toBeCloseTo(5, 5);
    expect(z).toBeCloseTo(0 - R, 5);
  });

  it('pushes out of corners and out of a tile the center ended up inside', () => {
    const w = newWorld();
    w.placeObject('lantern', { ix: 0, iz: 0 }, 0);
    const corner = resolveCircleVsSolidTiles(w, -0.4, -0.4, R); // near the (0, 0) corner
    expect(Math.hypot(corner.x - 0, corner.z - 0)).toBeCloseTo(R, 5);
    const inside = resolveCircleVsSolidTiles(w, 0.3, 0.5, R); // 0.3 from the west face
    expect(inside).toEqual({ x: -R, z: 0.5 });
  });

  it('blocks on every tile of a multi-tile object, and ignores ground and soft objects', () => {
    const w = newWorld();
    w.placeObject('picnic_table', { ix: 2, iz: 2 }, 0); // x 0..6, z 0..6
    expect(resolveCircleVsSolidTiles(w, 3, 6.5, R).z).toBeCloseTo(6 + R);
    w.setGround(8, 0, 'concrete');
    w.placeObject('flower_patch', { ix: 10, iz: 0 }, 0);
    const [gx, gz] = w.tileCenter(8, 0);
    const [fx, fz] = w.tileCenter(10, 0);
    expect(resolveCircleVsSolidTiles(w, gx, gz, R)).toEqual({ x: gx, z: gz });
    expect(resolveCircleVsSolidTiles(w, fx, fz, R)).toEqual({ x: fx, z: fz });
  });

  it('leaves the avatar alone in an empty world (no chunks created)', () => {
    const w = newWorld();
    expect(resolveCircleVsSolidTiles(w, 12.3, -4.5, R)).toEqual({ x: 12.3, z: -4.5 });
    expect(w.chunkCount).toBe(0);
  });
});
