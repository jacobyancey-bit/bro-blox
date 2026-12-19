import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { Rotation, TileCoord } from '../../types/worldTiles';
import { createDefaultTileRegistry } from '../worldTiles/registry';
import { buildTileColliders, buildTileInstances } from '../worldTiles/tileInstances';
import { getTileParts } from '../worldTiles/tileMeshes';
import { moveCircleVsTiles } from '../worldTiles/placement';
import { SOLID_COLLIDER_SCALE } from '../worldTiles/tileColliders';
import { PLAYER_RADIUS_FT, WorldTiles } from '../worldTiles/worldTiles';

/** Lab Step 5 checklist: foot-based footprints on the 1 ft grid. */
const PROPS = [
  { id: 'lantern', w: 1, d: 1, solid: true },
  { id: 'planter', w: 2, d: 2, solid: true },
  { id: 'flower_patch', w: 1, d: 1, solid: false },
  { id: 'bench', w: 4, d: 2, solid: true },
  { id: 'picnic_table', w: 6, d: 6, solid: true },
] as const;
const ROTS: Rotation[] = [0, 1, 2, 3];
const flat = () => 0;
const world = () => new WorldTiles(createDefaultTileRegistry());

function extent(tiles: TileCoord[]) {
  const xs = tiles.map((t) => t.ix);
  const zs = tiles.map((t) => t.iz);
  return { w: Math.max(...xs) - Math.min(...xs) + 1, d: Math.max(...zs) - Math.min(...zs) + 1, minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
}

describe('prop footprints (feet on the 1 ft grid)', () => {
  it('covers exactly w × d tiles, and a quarter turn swaps width and depth', () => {
    for (const p of PROPS) {
      for (const r of ROTS) {
        const w = world();
        expect(w.placeObject(p.id, { ix: 20, iz: 20 }, r).ok, `${p.id}@${r}`).toBe(true);
        const tiles = w.footprintTiles(p.id, { ix: 20, iz: 20 }, r);
        const e = extent(tiles);
        expect(tiles).toHaveLength(p.w * p.d);
        expect([e.w, e.d], `${p.id}@${r * 90}°`).toEqual(r % 2 ? [p.d, p.w] : [p.w, p.d]);
        // Every covered tile points back at the anchor.
        for (const t of tiles) expect(w.getTile(t.ix, t.iz)?.occupiedBy).toEqual({ ix: 20, iz: 20 });
      }
    }
  });

  it('pivots every prop mesh at the bottom centre of its footprint, and the instance sits there', () => {
    for (const p of PROPS) {
      const bb = new THREE.Box3();
      for (const part of getTileParts(p.id)) bb.union(part.geometry.boundingBox!);
      expect(bb.min.y, p.id).toBeCloseTo(0, 5);
      expect(Math.abs(bb.max.x + bb.min.x) / 2, p.id).toBeLessThan(0.05);
      expect(bb.max.x - bb.min.x, p.id).toBeLessThanOrEqual(p.w + 1e-6);
      expect(bb.max.z - bb.min.z, p.id).toBeLessThanOrEqual(p.d + 1e-6);
      for (const r of ROTS) {
        const w = world();
        w.placeObject(p.id, { ix: 10, iz: 10 }, r);
        const inst = buildTileInstances(w, flat).get(p.id)!;
        expect(inst).toHaveLength(1);
        const e = extent(w.footprintTiles(p.id, { ix: 10, iz: 10 }, r));
        // Centre of the covered rectangle in feet (tile i spans i..i+1).
        expect(inst[0].x).toBeCloseTo((e.minX + e.maxX + 1) / 2);
        expect(inst[0].z).toBeCloseTo((e.minZ + e.maxZ + 1) / 2);
        expect(inst[0].y).toBe(0);
        expect(inst[0].rotY).toBeCloseTo((r * Math.PI) / 2);
      }
    }
  });

  it('blocks placement on every covered tile with "occupied" and the tile that blocks it', () => {
    const w = world();
    w.placeObject('picnic_table', { ix: 2, iz: 2 }, 0); // x 0..5, z 0..5
    for (const t of w.footprintTiles('picnic_table', { ix: 2, iz: 2 }, 0)) {
      expect(w.canPlaceObject('lantern', t, 0)).toMatchObject({ ok: false, reason: 'occupied', at: t });
    }
    // A bench overlapping by one column is refused too; one tile clear of it fits.
    expect(w.canPlaceObject('bench', { ix: 5, iz: 7 }, 0).ok).toBe(true);
    expect(w.canPlaceObject('bench', { ix: -2, iz: 0 }, 0)).toMatchObject({ ok: false, reason: 'occupied', at: { ix: 0, iz: 0 } });
    expect(w.canPlaceObject('bench', { ix: -3, iz: 0 }, 0).ok).toBe(true);
  });

  it('removes the whole prop from any tile it covers', () => {
    for (const p of PROPS) {
      for (const t of world().footprintTiles(p.id, { ix: 3, iz: 3 }, 1)) {
        const w = world();
        w.placeObject(p.id, { ix: 3, iz: 3 }, 1);
        expect(w.removeObject(t), `${p.id} from ${t.ix},${t.iz}`).toMatchObject({ id: p.id });
        let left = 0;
        w.forEachFilledTile((d) => (left += d.objectId ? 1 : 0));
        expect(left, `${p.id} from ${t.ix},${t.iz}`).toBe(0);
      }
    }
  });

  it('refuses a prop that would overlap the avatar (0.85 ft radius)', () => {
    const w = world();
    // Avatar centred on tile (5, 5): a bench whose rectangle reaches within 0.85 ft is refused.
    const player = { x: 5.5, z: 5.5, radius: PLAYER_RADIUS_FT };
    expect(w.canPlaceObject('bench', { ix: 3, iz: 5 }, 0, { player })).toMatchObject({ ok: false, reason: 'player_overlap' });
    expect(w.canPlaceObject('bench', { ix: 8, iz: 5 }, 0, { player }).ok).toBe(true); // x 7..10, 1.5 ft clear
  });

  it('keeps the 0.85 ft avatar out of solid props, and lets it walk over flower patches', () => {
    for (const p of PROPS) {
      const w = world();
      w.placeObject(p.id, { ix: 0, iz: 0 }, 0);
      const e = extent(w.footprintTiles(p.id, { ix: 0, iz: 0 }, 0));
      // Walk from below the prop straight up into it, in small steps like the controller does.
      const cx = (e.minX + e.maxX + 1) / 2;
      let pos = { x: cx, z: e.maxZ + 4 };
      for (let i = 0; i < 200; i++) pos = moveCircleVsTiles(w, pos.x, pos.z, pos.x, pos.z - 0.05, PLAYER_RADIUS_FT);
      // The prop's +Z edge in feet, pulled in by the forgiving 0.9 collider scale.
      const depth = e.maxZ - e.minZ + 1;
      const front = e.maxZ + 1 - (depth * (1 - SOLID_COLLIDER_SCALE)) / 2;
      if (p.solid) expect(pos.z, p.id).toBeCloseTo(front + PLAYER_RADIUS_FT, 2);
      else expect(pos.z, p.id).toBeLessThan(e.minZ); // walked straight through
    }
  });

  it('gives each solid prop one collider box over its rotated footprint, at its spec height', () => {
    const w = world();
    w.placeObject('bench', { ix: 0, iz: 0 }, 1);
    w.placeObject('flower_patch', { ix: 10, iz: 10 }, 0);
    const boxes = buildTileColliders(w, flat);
    expect(boxes).toHaveLength(1);
    const e = extent(w.footprintTiles('bench', { ix: 0, iz: 0 }, 1));
    expect([boxes[0].hx * 2, boxes[0].hz * 2]).toEqual([e.w, e.d]);
    expect([e.w, e.d]).toEqual([2, 4]);
  });

  it('rotates every prop around its centre so the anchor stays inside and square props stay on the exact same tiles', () => {
    const w = world();
    const anchor = { ix: 12, iz: 12 };
    for (const p of PROPS) {
      const r0 = extent(w.footprintTiles(p.id, anchor, 0));
      for (const r of ROTS) {
        const tiles = w.footprintTiles(p.id, anchor, r);
        expect(tiles, `${p.id}@${r}`).toContainEqual(anchor);
        if (p.w === p.d) {
          expect(extent(tiles), `${p.id}@${r}`).toEqual(r0);
        }
      }
    }
  });
});
