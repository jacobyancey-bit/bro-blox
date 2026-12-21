import { describe, expect, it } from 'vitest';
import { WALL_E, WALL_N, WALL_S, WALL_W } from '../../types/worldTiles';
import { createDefaultTileRegistry } from '../worldTiles/registry';
import { buildTileInstances, predictedWallPost, wallTileHasPost } from '../worldTiles/tileInstances';
import { wallMaskLabel, wallRole } from '../worldTiles/wallPosts';
import { WorldTiles } from '../worldTiles/worldTiles';

const flat = () => 0;

function world() {
  return new WorldTiles(createDefaultTileRegistry());
}

function run(w: WorldTiles, id: string, x0: number, x1: number, z = 0) {
  for (let x = x0; x <= x1; x++) expect(w.setWall(id, { ix: x, iz: z }).ok).toBe(true);
}

/** Every post instance (plain and end posts) of a wall. */
function posts(w: WorldTiles, id: string) {
  const m = buildTileInstances(w, flat);
  return [...(m.get(`${id}#post`) ?? []), ...(m.get(`${id}#end`) ?? [])];
}

function postXs(w: WorldTiles, id: string): string[] {
  return posts(w, id).map((p) => `${p.ix},${p.iz}`).sort();
}

const xsOnRow = (w: WorldTiles, id: string, z = 0) =>
  posts(w, id).filter((p) => p.iz === z).map((p) => p.ix).sort((a, b) => a - b);

describe('wall roles', () => {
  it('names every mask', () => {
    expect(wallRole(0)).toBe('single');
    expect(wallRole(WALL_E)).toBe('end');
    expect(wallRole(WALL_E | WALL_W)).toBe('straight');
    expect(wallRole(WALL_N | WALL_S)).toBe('straight');
    expect(wallRole(WALL_N | WALL_E)).toBe('corner');
    expect(wallRole(WALL_N | WALL_E | WALL_S)).toBe('tee');
    expect(wallRole(15)).toBe('cross');
    expect(wallMaskLabel(WALL_N | WALL_W)).toBe('N·–·–·W');
  });
});

describe('fence posts: every 4 ft on the world lattice, plus ends and corners', () => {
  it('posts a 0..12 run at 0, 4, 8, 12', () => {
    const w = world();
    run(w, 'fence_wood', 0, 12);
    expect(xsOnRow(w, 'fence_wood')).toEqual([0, 4, 8, 12]);
  });

  it('posts a 0..9 run at 0, 4, 8, 9 (a lattice post 1 ft from an end cap stays)', () => {
    const w = world();
    run(w, 'fence_wood', 0, 9);
    expect(xsOnRow(w, 'fence_wood')).toEqual([0, 4, 8, 9]);
  });

  it('keeps the lattice for negative coordinates', () => {
    const w = world();
    run(w, 'fence_wood', -10, -1);
    expect(xsOnRow(w, 'fence_wood')).toEqual([-10, -8, -4, -1]);
  });

  it('never moves existing posts when the run grows', () => {
    const w = world();
    run(w, 'fence_wood', 0, 10);
    const before = xsOnRow(w, 'fence_wood');
    run(w, 'fence_wood', 11, 14);
    const after = xsOnRow(w, 'fence_wood');
    expect(after).toEqual([0, 4, 8, 12, 14]);
    // Every lattice post that was there stays; only the old end post (10) went.
    expect(before.filter((x) => x !== 10).every((x) => after.includes(x))).toBe(true);
  });

  it('gives corners, tees, crosses and singles a post', () => {
    const w = world();
    // An L: x 1..6 on z 1, then z 2..6 down from x 1; plus a T stub off the run at x 3, and a lone post.
    run(w, 'fence_wood', 1, 6, 1);
    for (let z = 2; z <= 6; z++) w.setWall('fence_wood', { ix: 1, iz: z });
    w.setWall('fence_wood', { ix: 3, iz: 0 });
    w.setWall('fence_wood', { ix: 10, iz: 10 });
    expect(wallTileHasPost(w, 1, 1)).toBe(true); // corner
    expect(wallTileHasPost(w, 3, 1)).toBe(true); // tee
    expect(wallTileHasPost(w, 3, 0)).toBe(true); // end of the stub
    expect(wallTileHasPost(w, 6, 1)).toBe(true); // end
    expect(wallTileHasPost(w, 1, 6)).toBe(true); // end
    expect(wallTileHasPost(w, 1, 5)).toBe(false); // straight, off the lattice
    expect(wallTileHasPost(w, 10, 10)).toBe(true); // single
    expect(wallTileHasPost(w, 5, 1)).toBe(false); // straight, off the lattice
    expect(wallTileHasPost(w, 1, 4)).toBe(true); // straight on the lattice (z = 4), neighbours straight
    expect(wallTileHasPost(w, 4, 1)).toBe(false); // on the lattice, but next to the tee at 3
  });

  it('posts a 10 × 10 outline at its corners and the lattice between', () => {
    const w = world();
    for (let i = 0; i <= 9; i++) {
      w.setWall('fence_wood', { ix: i, iz: 0 });
      w.setWall('fence_wood', { ix: i, iz: 9 });
      w.setWall('fence_wood', { ix: 0, iz: i });
      w.setWall('fence_wood', { ix: 9, iz: i });
    }
    expect(xsOnRow(w, 'fence_wood', 0)).toEqual([0, 4, 9]);
    expect(postXs(w, 'fence_wood')).toHaveLength(4 + 4 * 1);
    // Arms still run through every tile: 36 tiles, 2 arms each.
    expect(buildTileInstances(w, flat).get('fence_wood#arm')).toHaveLength(72);
  });

  it('garden walls pier on the same lattice; hedges get blocks only at ends and corners', () => {
    const w = world();
    run(w, 'garden_wall', 0, 12);
    run(w, 'hedge', 0, 5, 3);
    expect(xsOnRow(w, 'garden_wall')).toEqual([0, 4, 8, 12]);
    expect(xsOnRow(w, 'hedge', 3)).toEqual([0, 5]);
    expect(buildTileInstances(w, flat).get('hedge#arm')).toHaveLength(10); // still one continuous hedge
  });

  it('ends and lone posts use the taller end post; hedges have none', () => {
    const w = world();
    run(w, 'fence_wood', 0, 12);
    w.setWall('fence_wood', { ix: 20, iz: 20 });
    run(w, 'hedge', 0, 3, 5);
    const m = buildTileInstances(w, flat);
    expect((m.get('fence_wood#end') ?? []).map((p) => `${p.ix},${p.iz}`).sort()).toEqual(['0,0', '12,0', '20,20']);
    expect((m.get('fence_wood#post') ?? []).map((p) => p.ix).sort((a, b) => a - b)).toEqual([4, 8]);
    expect(m.has('hedge#end')).toBe(false);
    expect(m.get('hedge#post')).toHaveLength(2);
  });

  it('a different wall next door is not a neighbour', () => {
    const w = world();
    run(w, 'fence_wood', 0, 3);
    run(w, 'garden_wall', 4, 8);
    expect(xsOnRow(w, 'fence_wood')).toEqual([0, 3]);
    expect(xsOnRow(w, 'garden_wall')).toEqual([4, 8]);
  });

  it('the ghost predicts the post the placement would build', () => {
    const w = world();
    run(w, 'fence_wood', 0, 5);
    expect(predictedWallPost(w, 'fence_wood', { ix: 6, iz: 0 })).toBe(true); // new end
    run(w, 'fence_wood', 7, 12);
    // Filling the gap at 6 makes it straight, off the lattice: rails only.
    expect(predictedWallPost(w, 'fence_wood', { ix: 6, iz: 0 })).toBe(false);
    // Filling a gap on the lattice (8) between straights: a post.
    w.setWall('fence_wood', { ix: 6, iz: 0 });
    w.removeWall({ ix: 8, iz: 0 });
    expect(predictedWallPost(w, 'fence_wood', { ix: 8, iz: 0 })).toBe(true);
  });
});
