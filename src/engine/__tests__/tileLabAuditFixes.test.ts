/**
 * Regressions for the Tile Lab audit (Phase 7, "NEEDS FIXES"): collision push-out never launches the
 * avatar, ground trims stay inside their tile with no seam faces, an L of fence that meets diagonally
 * shares one corner post, and the hedge remove sound sits clearly below its place sound.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { LAB_MIN_FT, LAB_SIZE_FT, LAB_TILE_BOUNDS, fromLabTile } from '../tileLab';
import { circleOverlapsSolidTiles, resolveCircleVsSolidTiles } from '../worldTiles/placement';
import { PLAYER_RADIUS_FT, WorldTiles } from '../worldTiles/worldTiles';
import { createDefaultTileRegistry } from '../worldTiles/registry';
import { buildTileInstances, wallMaskReader } from '../worldTiles/tileInstances';
import { diagonalCornerJoins } from '../worldTiles/wallPosts';
import { getTileParts } from '../worldTiles/tileMeshes';
import { TILE_SOUND_SPECS } from '../worldTiles/tileSoundSpecs';
import { useWorldTileStore } from '../../store/useWorldTileStore';

const R = PLAYER_RADIUS_FT;
const newLabWorldForTests = () => new WorldTiles(createDefaultTileRegistry(), { bounds: LAB_TILE_BOUNDS });
const inLab = (p: { x: number; z: number }) =>
  p.x >= LAB_MIN_FT.x + R - 1e-9 && p.x <= LAB_MIN_FT.x + LAB_SIZE_FT - R + 1e-9 && p.z >= LAB_MIN_FT.z + R - 1e-9 && p.z <= LAB_MIN_FT.z + LAB_SIZE_FT - R + 1e-9;

describe('collision push-out (minimum penetration, never an impulse)', () => {
  // The audit's repro: a 4 × 2 bench anchored at lab (13, 14) covers lab x 12..15, z 14..15.
  const w = newLabWorldForTests();
  expect(w.placeObject('bench', fromLabTile(13, 14), 0).ok).toBe(true);
  const [bx0, bz0] = [LAB_MIN_FT.x + 12, LAB_MIN_FT.z + 14];

  it('pushes out of any overlap with the bench by at most 2 ft, clear of it, inside the lab', () => {
    let worst = 0;
    let deep = 0;
    for (let x = bx0 - 1.2; x <= bx0 + 4 + 1.2; x += 0.05) {
      for (let z = bz0 - 1.2; z <= bz0 + 2 + 1.2; z += 0.05) {
        const out = resolveCircleVsSolidTiles(w, x, z, R);
        const d = Math.hypot(out.x - x, out.z - z);
        worst = Math.max(worst, d);
        if (d > R) deep++;
        expect(d, `from (${x.toFixed(2)}, ${z.toFixed(2)})`).toBeLessThanOrEqual(2);
        expect(circleOverlapsSolidTiles(w, out.x, out.z, R), `still inside at (${out.x}, ${out.z})`).toBe(false);
        expect(inLab(out)).toBe(true);
      }
    }
    expect(deep).toBeGreaterThan(0); // the sweep really covered centres deep inside the bench
    expect(worst).toBeLessThanOrEqual(0.9 + R + 1e-9); // half the 0.9-scaled bench depth + the radius
  });

  it('a warp onto the bench tile (the audit repro) lands just beside it, by overlap + radius only', () => {
    // The collider is the footprint at 0.9 scale (x 12.2..15.8, z 14.1..15.9), so the nearest face from a
    // tile centre is 0.3 (east end) or 0.4 (long sides) ft away.
    for (const [lx, lz, face] of [[15, 14, 0.3], [13, 14, 0.4], [14, 15, 0.4]]) {
      const t = fromLabTile(lx, lz);
      const [x, z] = w.tileCenter(t.ix, t.iz);
      const out = resolveCircleVsSolidTiles(w, x, z, R);
      // Nearest face + the 0.85 ft radius (the audit saw ~19 ft and x = -220).
      expect(Math.hypot(out.x - x, out.z - z)).toBeCloseTo(face + R, 6);
      // Mid-bench tiles leave across the short (2 ft) axis, never along the 4 ft length.
      if (lx === 13 || lx === 14) expect(out.x).toBeCloseTo(x, 6);
    }
  });

  it('is idempotent and leaves a clear circle exactly where it is', () => {
    const t = fromLabTile(15, 14);
    const [x, z] = w.tileCenter(t.ix, t.iz);
    const once = resolveCircleVsSolidTiles(w, x, z, R);
    expect(resolveCircleVsSolidTiles(w, once.x, once.z, R)).toMatchObject({ x: once.x, z: once.z, how: 'clear' });
    expect(resolveCircleVsSolidTiles(w, LAB_MIN_FT.x + 4, LAB_MIN_FT.z + 4, R)).toMatchObject({ x: LAB_MIN_FT.x + 4, z: LAB_MIN_FT.z + 4, how: 'clear' });
  });

  it('never pushes the avatar out of the lab, even from a bench against the lab edge', () => {
    const edge = newLabWorldForTests();
    expect(edge.placeObject('bench', fromLabTile(1, 0), 0).ok).toBe(true); // lab x 0..3, z 0..1 (north-west corner)
    for (let x = LAB_MIN_FT.x + 0.9; x <= LAB_MIN_FT.x + 4; x += 0.1) {
      for (let z = LAB_MIN_FT.z + 0.9; z <= LAB_MIN_FT.z + 2; z += 0.1) {
        const out = resolveCircleVsSolidTiles(edge, x, z, R);
        expect(inLab(out), `from (${x.toFixed(2)}, ${z.toFixed(2)}) → (${out.x.toFixed(2)}, ${out.z.toFixed(2)})`).toBe(true);
        expect(Math.hypot(out.x - x, out.z - z)).toBeLessThanOrEqual(2 + 1e-9);
      }
    }
  });
});

describe('ground trims: exact 1 × 1 ft footprint, no seam faces', () => {
  const E = 1e-6;
  for (const id of ['concrete', 'paving', 'dirt_path', 'grass']) {
    it(`${id}: tile, edge and corner pieces never overhang the tile`, () => {
      for (const key of [id, `${id}#edge`, `${id}#outer`, `${id}#inner`]) {
        for (const part of getTileParts(key)) {
          const b = part.geometry.boundingBox!;
          expect(b.min.x, key).toBeGreaterThanOrEqual(-0.5 - E);
          expect(b.max.x, key).toBeLessThanOrEqual(0.5 + E);
          expect(b.min.z, key).toBeGreaterThanOrEqual(-0.5 - E);
          expect(b.max.z, key).toBeLessThanOrEqual(0.5 + E);
        }
      }
    });

    it(`${id}: edge strips are open-ended so strips butting at a tile seam cannot z-fight`, () => {
      for (const part of getTileParts(`${id}#edge`)) {
        const g = part.geometry.clone();
        g.computeVertexNormals();
        const n = g.getAttribute('normal');
        const idx = g.getIndex()!;
        for (let i = 0; i < idx.count; i++) expect(Math.abs(n.getX(idx.getX(i)))).toBeLessThan(0.9);
      }
    });
  }

  it('draws trim only on a patch perimeter, never on seams shared by the same material', () => {
    const w = new WorldTiles(createDefaultTileRegistry());
    // concrete 3 × 3 | paving 3 × 3 to its east | a dirt_path column south of the concrete.
    for (let z = 0; z < 3; z++) for (let x = 0; x < 3; x++) w.setGround(x, z, 'concrete');
    for (let z = 0; z < 3; z++) for (let x = 3; x < 6; x++) w.setGround(x, z, 'paving');
    for (let z = 3; z < 6; z++) w.setGround(1, z, 'dirt_path');
    const m = buildTileInstances(w, () => 0);
    const edgesAt = (id: string, ix: number, iz: number) => (m.get(`${id}#edge`) ?? []).filter((e) => e.ix === ix && e.iz === iz).length;
    expect(edgesAt('concrete', 1, 1)).toBe(0); // interior: no trim
    expect(edgesAt('paving', 4, 1)).toBe(0);
    expect(edgesAt('dirt_path', 1, 4)).toBe(2); // only its W and E sides (bare floor); N/S seams are dirt / dirt
    expect(edgesAt('concrete', 2, 1)).toBe(1); // only the side facing the lower-priority paving
    expect(edgesAt('paving', 3, 1)).toBe(0); // the lower tile never trims the shared border
  });
});

describe('fence_wood L-corner: one shared corner post', () => {
  const s = () => useWorldTileStore.getState();
  const posts = (w: WorldTiles) => {
    const m = buildTileInstances(w, () => 0);
    return [...(m.get('fence_wood#post') ?? []), ...(m.get('fence_wood#end') ?? [])].map((p) => `${p.ix},${p.iz}`).sort();
  };

  beforeEach(() => {
    s().loadSave(null);
    useWorldTileStore.setState({ assetId: 'fence_wood', rotation: 0, active: false });
  });

  it('two runs that meet only diagonally join with one corner post (not two end posts side by side)', () => {
    for (let x = 0; x <= 5; x++) s().place({ ix: x, iz: 0 }); // east-west run ending at (5, 0)
    for (let z = 1; z <= 5; z++) s().place({ ix: 6, iz: z }); // north-south run starting at (6, 1)
    const w = s().world;
    expect(w.getTile(6, 0)?.wallId).toBeTruthy(); // the corner tile was filled
    expect(posts(w).filter((k) => ['5,0', '6,0', '5,1', '6,1'].includes(k))).toEqual(['6,0']);
    expect(posts(w).filter((k) => ['5,0', '6,1'].includes(k))).toEqual([]);
  });

  it('counts the same posts as an L built through its corner, and undoes the corner with its tile', () => {
    for (let x = 0; x <= 5; x++) s().place({ ix: x, iz: 0 });
    for (let z = 1; z <= 5; z++) s().place({ ix: 6, iz: z });
    const joined = posts(s().world);
    s().loadSave(null);
    for (let x = 0; x <= 6; x++) s().place({ ix: x, iz: 0 });
    for (let z = 1; z <= 5; z++) s().place({ ix: 6, iz: z });
    expect(posts(s().world)).toEqual(joined);
    // Back to the diagonal build: one undo of the joining tile takes the corner with it.
    s().loadSave(null);
    for (let x = 0; x <= 5; x++) s().place({ ix: x, iz: 0 });
    s().place({ ix: 6, iz: 1 });
    s().place({ ix: 6, iz: 2 }); // (6, 1) becomes an end → the corner (6, 0) fills
    expect(s().world.getTile(6, 0)?.wallId).toBeTruthy();
    s().undo();
    expect(s().world.getTile(6, 0)?.wallId ?? 0).toBe(0);
    expect(s().world.getTile(6, 2)?.wallId ?? 0).toBe(0);
  });

  it('never joins lone posts on a diagonal, nor runs whose corner does not continue both', () => {
    const w = new WorldTiles(createDefaultTileRegistry());
    for (const [x, z] of [[0, 0], [1, 1], [2, 2]]) w.setWall('fence_wood', { ix: x, iz: z });
    const num = w.registry.numOf('fence_wood')!;
    expect(diagonalCornerJoins(wallMaskReader(w, num), [{ ix: 1, iz: 1 }, { ix: 0, iz: 0 }])).toEqual([]);
    // Two parallel runs offset diagonally (end of one beside the start of the other): no shared corner.
    const p = new WorldTiles(createDefaultTileRegistry());
    for (let x = 0; x <= 3; x++) p.setWall('fence_wood', { ix: x, iz: 0 });
    for (let x = 4; x <= 7; x++) p.setWall('fence_wood', { ix: x, iz: 1 });
    expect(diagonalCornerJoins(wallMaskReader(p, num), [{ ix: 3, iz: 0 }, { ix: 4, iz: 1 }])).toEqual([]);
  });
});

describe('hedge sounds', () => {
  it('removes at ×0.70, clearly below its ×0.85 place pitch', () => {
    expect(TILE_SOUND_SPECS.hedge.place.pitch).toBe(0.85);
    expect(TILE_SOUND_SPECS.hedge.remove.pitch).toBe(0.7);
  });
});
