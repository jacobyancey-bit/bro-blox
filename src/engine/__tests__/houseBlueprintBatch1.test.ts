/**
 * Regressions for the Full House Blueprint Buildout QA, Batch 1: wall-safe and nearest-edge push-out,
 * Tile Lab persistence and blueprint round-trip, batched fills as one undo step, wall colliders as thick
 * as their mesh, the lattice post next to an end cap, and the 5-tier collision rules.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { LAB_MIN_FT, LAB_SIZE_FT, fromLabTile, toLabTile } from '../tileLab';
import {
  TILE_LAB_STORAGE_KEY,
  clearLabSave,
  flushLabSave,
  labBlueprintOf,
  labWorldFromBlueprint,
  loadLabWorld,
  newEmptyLabWorld,
  scheduleLabSave,
} from '../tileLabSave';
import { circleOverlapsSolidTiles, moveCircleVsTiles, resolveCircleVsSolidTiles } from '../worldTiles/placement';
import { PLAYER_RADIUS_FT, type WorldTiles } from '../worldTiles/worldTiles';
import { createDefaultTileRegistry } from '../worldTiles/registry';
import { wallTileHasPost } from '../worldTiles/tileInstances';
import { SOFT_PUSH_SPEED_MULT, WALL_COLLIDER_FT, tileTierAt } from '../worldTiles/tileColliders';
import {
  avatarTileBody,
  ghostTilesUnderAvatar,
  releaseGhostTiles,
  resetAvatarTileBody,
  softPushSpeed,
} from '../worldTiles/avatarTileBody';
import { findTileSeat } from '../worldTiles/tileSeats';
import { useWorldTileStore } from '../../store/useWorldTileStore';
import type { Rotation } from '../../types/worldTiles';

const R = PLAYER_RADIUS_FT;
const X0 = LAB_MIN_FT.x;
const Z0 = LAB_MIN_FT.z;
/** Lab tile centre in world feet (what __tileLab.warp(lx, lz) aims at). */
const centre = (w: WorldTiles, lx: number, lz: number) => {
  const t = fromLabTile(lx, lz);
  return w.tileCenter(t.ix, t.iz);
};
const wallRun = (w: WorldTiles, id: string, from: [number, number], to: [number, number]) => {
  const [ax, az] = from;
  const [bx, bz] = to;
  for (let lz = Math.min(az, bz); lz <= Math.max(az, bz); lz++) {
    for (let lx = Math.min(ax, bx); lx <= Math.max(ax, bx); lx++) expect(w.setWall(id, fromLabTile(lx, lz)).ok).toBe(true);
  }
};

/**
 * A slice of the QA house: front garden wall z = 0 from x 0..5 (end cap at 5), west wall x = 0 and the
 * east wall x = 15 (z 0..15), a 6 × 6 picnic table at (4, 4) and planters lining the east wall at x 12..13
 * with a 1 ft gap (x = 14) between them and the wall.
 */
function qaHouse(): WorldTiles {
  const w = newEmptyLabWorld();
  wallRun(w, 'garden_wall', [0, 0], [5, 0]);
  wallRun(w, 'garden_wall', [0, 1], [0, 15]);
  wallRun(w, 'garden_wall', [15, 0], [15, 15]);
  expect(w.placeObject('picnic_table', fromLabTile(4, 4), 0).ok).toBe(true); // tiles 2..7
  for (const lz of [1, 3, 7]) expect(w.placeObject('planter', fromLabTile(12, lz), 0).ok).toBe(true); // x 12..13
  return w;
}

describe('wall-safe push-out (warp next to the east garden wall)', () => {
  const w = qaHouse();
  const eastWallInnerFace = X0 + 15.5 - WALL_COLLIDER_FT.garden_wall.arm / 2;

  it('never carries the avatar across the east wall from the 1 ft gap: warp(14,1) / (14,4) / (14,8)', () => {
    for (const [lx, lz] of [
      [14, 1],
      [14, 4],
      [14, 8],
    ]) {
      const [x, z] = centre(w, lx, lz);
      expect(circleOverlapsSolidTiles(w, x, z, R)).toBe(true); // the repro really starts overlapping
      const out = resolveCircleVsSolidTiles(w, x, z, R);
      const label = `warp(${lx},${lz}) → lab (${(out.x - X0).toFixed(2)}, ${(out.z - Z0).toFixed(2)}) via ${out.how}`;
      expect(out.x + R, label).toBeLessThanOrEqual(eastWallInnerFace + 1e-9); // the QA saw x ≈ 16.85 (outside)
      expect(out.how, label).not.toBe('ghost');
      expect(circleOverlapsSolidTiles(w, out.x, out.z, R), label).toBe(false);
      expect(out.x - X0, label).toBeGreaterThanOrEqual(R - 1e-9);
      expect(out.x - X0, label).toBeLessThanOrEqual(LAB_SIZE_FT - R + 1e-9);
    }
  });

  it('with no reachable spot (a 1 ft slot sealed by walls) she stays put and the overlapped tiles are ghosted', () => {
    const slot = newEmptyLabWorld();
    wallRun(slot, 'garden_wall', [10, 0], [10, 20]);
    wallRun(slot, 'garden_wall', [12, 0], [12, 20]);
    wallRun(slot, 'garden_wall', [11, 0], [11, 0]);
    wallRun(slot, 'garden_wall', [11, 20], [11, 20]);
    const [x, z] = centre(slot, 11, 10);
    const out = resolveCircleVsSolidTiles(slot, x, z, R);
    expect(out).toMatchObject({ x, z, how: 'ghost' });
    expect(out.ghost.map((k) => {
      const [ix, iz] = k.split(',').map(Number);
      const l = toLabTile(ix, iz);
      return `${l.lx},${l.lz}`;
    })).toEqual(expect.arrayContaining(['10,10', '12,10']));
  });
});

describe('nearest-edge push-out (minimum-overlap exit, not the first free cell)', () => {
  it('warp(3,3) onto the picnic table at (4,4) leaves along one axis by the shortest open exit', () => {
    const w = qaHouse();
    const [x, z] = centre(w, 3, 3);
    const out = resolveCircleVsSolidTiles(w, x, z, R);
    // The table's collider is tiles 2..7 at 0.9 scale: x/z 2.3..7.7. West and north exits land in the
    // 1 ft gaps against the walls (shut), so the nearest open exits are east / south at 7.7 + R.
    expect(out.how).toBe('exit');
    const moved = [Math.abs(out.x - x), Math.abs(out.z - z)];
    expect(Math.min(...moved)).toBeCloseTo(0, 9); // a straight exit, not the old diagonal (6.85, 1.15)
    expect(Math.max(...moved)).toBeCloseTo(7.7 + R - 3.5, 6);
    expect([out.x - X0, out.z - Z0]).not.toEqual([6.85, 1.15]);
    expect(circleOverlapsSolidTiles(w, out.x, out.z, R)).toBe(false);
  });

  it('without the walls the same warp takes the closest edge (west / north, 2.05 ft)', () => {
    const w = newEmptyLabWorld();
    expect(w.placeObject('picnic_table', fromLabTile(4, 4), 0).ok).toBe(true);
    const [x, z] = centre(w, 3, 3);
    const out = resolveCircleVsSolidTiles(w, x, z, R);
    expect(out.how).toBe('exit');
    expect(Math.hypot(out.x - x, out.z - z)).toBeCloseTo(3.5 - (2.3 - R), 6);
  });

  it('picks the minimum of all four exits wherever she lands inside the table', () => {
    const w = newEmptyLabWorld();
    expect(w.placeObject('picnic_table', fromLabTile(8, 8), 0).ok).toBe(true); // tiles 6..11 → 6.3..11.7
    for (let lx = 6.4; lx < 11.7; lx += 0.37) {
      for (let lz = 6.4; lz < 11.7; lz += 0.41) {
        const out = resolveCircleVsSolidTiles(w, X0 + lx, Z0 + lz, R);
        const best = Math.min(lx - 6.3, 11.7 - lx, lz - 6.3, 11.7 - lz) + R;
        expect(Math.hypot(out.x - X0 - lx, out.z - Z0 - lz), `from ${lx.toFixed(2)},${lz.toFixed(2)}`).toBeCloseTo(best, 6);
      }
    }
  });
});

describe('Tile Lab persistence and blueprint export / import', () => {
  const mem = new Map<string, string>();
  beforeEach(() => {
    mem.clear();
    (globalThis as unknown as { localStorage: Storage }).localStorage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
      clear: () => mem.clear(),
      key: (i: number) => Array.from(mem.keys())[i] ?? null,
      get length() {
        return mem.size;
      },
    };
  });

  /** 192 floor tiles, a ring of walls, 8 props in every rotation. */
  function fullHouse(): WorldTiles {
    const w = newEmptyLabWorld();
    for (let lz = 2; lz < 14; lz++) for (let lx = 2; lx < 18; lx++) w.setGround(fromLabTile(lx, lz).ix, fromLabTile(lx, lz).iz, lz < 8 ? 'concrete' : 'paving');
    wallRun(w, 'garden_wall', [1, 1], [18, 1]);
    wallRun(w, 'fence_wood', [1, 14], [18, 14]);
    wallRun(w, 'hedge', [1, 2], [1, 13]);
    wallRun(w, 'garden_wall', [18, 2], [18, 9]);
    const props: [string, number, number, Rotation][] = [
      ['bench', 5, 4, 0],
      ['bench', 10, 4, 1],
      ['planter', 14, 3, 2],
      ['lantern', 3, 3, 3],
      ['picnic_table', 8, 10, 1],
      ['flower_patch', 3, 12, 0],
      ['planter', 15, 11, 1],
      ['lantern', 16, 6, 2],
    ];
    for (const [id, lx, lz, rot] of props) expect(w.placeObject(id, fromLabTile(lx, lz), rot).ok, id).toBe(true);
    return w;
  }

  const census = (w: WorldTiles) => {
    const out: string[] = [];
    w.forEachFilledTile((t) => {
      const id = (n: number) => w.registry.byNumber(n)?.id ?? '';
      const anchor = t.occupiedBy && t.occupiedBy.ix === t.ix && t.occupiedBy.iz === t.iz;
      out.push(`${t.ix},${t.iz}:${id(t.groundId)}|${id(t.wallId)}:${t.wallMask}|${anchor ? `${id(t.objectId)}@${t.rotation}` : t.occupiedBy ? 'covered' : ''}`);
    });
    return out.sort();
  };

  it('export() → JSON → import(json) round-trips ground, walls (with masks), objects and rotation exactly', () => {
    const w = fullHouse();
    let ground = 0;
    w.forEachFilledTile((t) => void (t.groundId && ground++));
    expect(ground).toBe(192);
    const json = JSON.stringify(labBlueprintOf(w));
    const back = labWorldFromBlueprint(json);
    expect(back.skipped).toBe(0);
    expect(back.missingAssets).toEqual([]);
    expect(census(back.world)).toEqual(census(w));
    expect(back.world.serialize()).toEqual(w.serialize());
    // Objects keep their rotation on every covered tile.
    const pt = fromLabTile(8, 10);
    expect(back.world.getTile(pt.ix, pt.iz)?.rotation).toBe(1);
    // A bare tiles save (no wrapper) imports too; garbage is refused.
    expect(census(labWorldFromBlueprint(w.serialize()).world)).toEqual(census(w));
    expect(() => labWorldFromBlueprint('{"nope":1}')).toThrow();
  });

  it('every mutation persists to hearth_and_beam_tilelab_v1; the lot boots EMPTY unless keep (?keep=1) hydrates it', () => {
    const w = fullHouse();
    scheduleLabSave(w);
    expect(mem.has(TILE_LAB_STORAGE_KEY)).toBe(false); // debounced…
    flushLabSave(); // …and flushed on unload / HMR dispose
    expect(mem.has(TILE_LAB_STORAGE_KEY)).toBe(true);
    expect(census(loadLabWorld())).toEqual([]); // owner spec: empty test lot on every load
    const reloaded = loadLabWorld({ keep: true });
    expect(census(reloaded)).toEqual(census(w));
    clearLabSave(); // Reset lab
    expect(mem.has(TILE_LAB_STORAGE_KEY)).toBe(false);
    expect(census(loadLabWorld({ keep: true }))).toEqual([]);
  });

  it('an unreadable save boots an empty lab instead of crashing', () => {
    mem.set(TILE_LAB_STORAGE_KEY, '{broken');
    expect(census(loadLabWorld({ keep: true }))).toEqual([]);
  });
});

describe('batched fills: one undo step', () => {
  it('a 192-tile slab fill is ONE undo entry, and undo clears all of it', () => {
    const st = useWorldTileStore.getState();
    st.setWorld(newEmptyLabWorld());
    useWorldTileStore.setState({ assetId: 'concrete', rotation: 0 });
    const tiles = [];
    for (let lz = 0; lz < 12; lz++) for (let lx = 0; lx < 16; lx++) tiles.push(fromLabTile(lx, lz));
    const res = useWorldTileStore.getState().placeArea(tiles);
    expect(res.tiles).toHaveLength(192);
    expect(useWorldTileStore.getState().history).toHaveLength(1);
    expect(useWorldTileStore.getState().undo()).toBe(true);
    let left = 0;
    useWorldTileStore.getState().world.forEachFilledTile((t) => void (t.groundId && left++));
    expect(left).toBe(0);
  });

  it('192 single place() calls inside a batch (beginStroke / endStroke) are one undo entry too', () => {
    const st = useWorldTileStore.getState();
    st.setWorld(newEmptyLabWorld());
    useWorldTileStore.setState({ assetId: 'paving', rotation: 0 });
    st.beginStroke();
    for (let lz = 0; lz < 12; lz++) for (let lx = 0; lx < 16; lx++) useWorldTileStore.getState().place(fromLabTile(lx, lz));
    useWorldTileStore.getState().endStroke();
    expect(useWorldTileStore.getState().history).toHaveLength(1);
  });
});

describe('wall colliders match the visible mesh', () => {
  it('a garden wall partition at x = 10 stops her at the face of its 0.7 ft section, not the tile edge', () => {
    const w = newEmptyLabWorld();
    wallRun(w, 'garden_wall', [10, 0], [10, 20]);
    let x = X0 + 13;
    const z = Z0 + 10.5;
    for (let i = 0; i < 80; i++) ({ x } = moveCircleVsTiles(w, x, z, x - 0.1, z, R));
    const visibleFace = X0 + 10.5 + 0.7 / 2; // tileMeshes garden_wall#arm is 0.7 ft thick
    // Piers (0.8 ft) stand on the lattice; mid-run she rests on the section itself.
    expect(x - R).toBeCloseTo(visibleFace, 6); // the QA saw a 0.15 ft gap (full-tile collider)
  });
});

describe('lattice post next to an end cap', () => {
  it('the front garden wall run 0..5 keeps its grid post at (4,0) beside the end cap at (5,0)', () => {
    const w = qaHouse();
    const at = (lx: number, lz: number) => wallTileHasPost(w, fromLabTile(lx, lz).ix, fromLabTile(lx, lz).iz);
    expect(at(5, 0)).toBe(true); // end cap
    expect(at(4, 0)).toBe(true); // the regular post (was missing)
    expect(at(0, 0)).toBe(true); // corner with the west wall
    expect([1, 2, 3].map((lx) => at(lx, 0))).toEqual([false, false, false]);
  });
});

describe('5-tier collision rules', () => {
  it('registers every starter asset with its tier', () => {
    const reg = createDefaultTileRegistry();
    const tiers = Object.fromEntries(['grass', 'concrete', 'paving', 'dirt_path', 'fence_wood', 'garden_wall', 'hedge', 'lantern', 'planter', 'flower_patch', 'bench', 'picnic_table'].map((id) => [id, reg.get(id)!.collisionTier]));
    expect(tiers).toEqual({
      grass: 'none',
      concrete: 'step_over',
      paving: 'step_over',
      dirt_path: 'none',
      fence_wood: 'solid',
      garden_wall: 'solid',
      hedge: 'soft_push',
      lantern: 'solid',
      planter: 'solid',
      flower_patch: 'none',
      bench: 'interact_use',
      picnic_table: 'solid',
    });
    expect(reg.get('bench')!.solid).toBe(true); // interact_use blocks casually
    expect(reg.get('hedge')!.solid).toBe(false);
  });

  it('soft_push: walks through a hedge at 0.75× and rustles once per entry (throttled while moving)', () => {
    const w = newEmptyLabWorld();
    wallRun(w, 'hedge', [10, 0], [10, 8]);
    resetAvatarTileBody();
    const [x, z] = centre(w, 10, 4);
    expect(moveCircleVsTiles(w, x - 1, z, x, z, R)).toEqual({ x, z }); // no block
    const rustles: string[] = [];
    expect(softPushSpeed(w, x, z, R, true, 1000, (id) => rustles.push(id))).toBe(SOFT_PUSH_SPEED_MULT);
    expect(softPushSpeed(w, x, z, R, true, 1100, (id) => rustles.push(id))).toBe(0.75);
    expect(softPushSpeed(w, x, z, R, true, 1600, (id) => rustles.push(id))).toBe(0.75);
    expect(rustles).toEqual(['hedge', 'hedge']);
    expect(softPushSpeed(w, x - 3, z, R, true, 1700)).toBe(1);
    expect(tileTierAt(w, fromLabTile(10, 4).ix, fromLabTile(10, 4).iz)).toBe('soft_push');
  });

  it('a solid tile built (or undone) under her is ghosted, never ejecting her, until she walks out', () => {
    const w = newEmptyLabWorld();
    resetAvatarTileBody();
    const [x, z] = centre(w, 10, 10);
    w.setWall('garden_wall', fromLabTile(10, 10)); // bypasses the player check, like an undo would
    const added = ghostTilesUnderAvatar(w, x, z, R);
    expect(added).toHaveLength(1);
    // She walks out freely (no push), and the tile blocks again once she has left it.
    let px = x;
    for (let i = 0; i < 20; i++) ({ x: px } = moveCircleVsTiles(w, px, z, px + 0.1, z, R, avatarTileBody.ghost));
    expect(px).toBeCloseTo(x + 2, 6);
    expect(releaseGhostTiles(w, px, z, R)).toBe(true);
    expect(avatarTileBody.ghost.size).toBe(0);
    for (let i = 0; i < 20; i++) ({ x: px } = moveCircleVsTiles(w, px, z, px - 0.1, z, R, avatarTileBody.ghost));
    expect(px).toBeGreaterThan(x + 0.3); // solid again: she stops at its face walking back
  });

  it('interact_use: a bench in reach offers a seat facing out of its front, with a clear spot to stand', () => {
    const w = newEmptyLabWorld();
    expect(w.placeObject('bench', fromLabTile(10, 10), 0).ok).toBe(true); // x 9..12, z 10..11, front +z
    const [x, z] = centre(w, 10, 13);
    const seat = findTileSeat(w, x, z, R);
    expect(seat?.assetId).toBe('bench');
    expect(seat!.yaw).toBeCloseTo(0);
    expect(circleOverlapsSolidTiles(w, seat!.stand[0], seat!.stand[1], R)).toBe(false);
    expect(findTileSeat(w, x, z + 4, R)).toBeNull(); // out of reach
  });
});
