/**
 * Turns the tile world into draw batches and physics boxes (pure: no three.js, no React).
 *
 * - buildTileInstances: per batch key (see tileMeshes.ts), the transform of every instance.
 * - buildTileColliders: box colliders for solid walls and objects. Ground is visual only. Runs of wall
 *   tiles merge into a few long boxes. These never scale with animations (Step 4 animates visuals only).
 */
import { WALL_E, WALL_FLAG_OPEN, WALL_N, WALL_S, WALL_W, type Rotation, type TileCoord, type WallMask } from '../../types/worldTiles';
import {
  GROUND_CORNER_ROT_Y,
  GROUND_EDGE_ROT_Y,
  computeGroundTransition,
  groundPieceKey,
  type GroundIdAt,
} from './groundTransitions';
import { visualSpecOf } from './tileVisualSpecs';
import { wallHasPost, wallRole, type WallMaskAt } from './wallPosts';
import { TILE_SIZE_FT, type WorldTiles } from './worldTiles';

export type HeightAt = (x: number, z: number) => number;

export interface TileInstance {
  x: number;
  y: number;
  z: number;
  /** rotation.y in radians */
  rotY: number;
  /** The tile that produced this instance (anchor tile for objects). Step 4 uses it for pop-in. */
  ix: number;
  iz: number;
}

/** rotation.y that turns a +Z wall arm to point at each neighbour. */
export const WALL_ARM_ROT_Y: ReadonlyArray<readonly [number, number]> = [
  [WALL_N, Math.PI],
  [WALL_E, Math.PI / 2],
  [WALL_S, 0],
  [WALL_W, -Math.PI / 2],
];

export const GROUND_LIFT_FT = 0.02;

/** Door leaf batch key and its geometry numbers (tileMeshes.ts builds the leaf to match). */
export const DOOR_LEAF_KEY = 'house_door#leaf';
export const DOOR_LEAF_THICK_FT = 0.14;
export const DOOR_LEAF_HEIGHT_FT = 6.9;
/** An open door swings toward +Z (X runs) or +X (Z runs). */
export const DOOR_SWING_SIDE = 1;
/** Wall decor: base height on the wall and how far its back sits from the wall centre line. */
export const WALL_DECOR_Y_FT = 4.1;
export const WALL_DECOR_OFFSET_FT = 0.27;
/**
 * Compass side a piece of wall decor faces (rotation r hangs it toward (sin θ, cos θ)): 0 → S (+Z), 1 → E (+X),
 * 2 → N (−Z), 3 → W (−X).
 */
export function wallDecorFacing(rotation: number): 'S' | 'E' | 'N' | 'W' {
  return (['S', 'E', 'N', 'W'] as const)[rotation & 3];
}

/** Footprint centre and bounds (tile indices) of an object. */
export function objectFootprint(world: WorldTiles, id: string, anchor: TileCoord, rotation: Rotation) {
  const tiles = world.footprintTiles(id, anchor, rotation);
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const t of tiles) {
    minX = Math.min(minX, t.ix);
    maxX = Math.max(maxX, t.ix);
    minZ = Math.min(minZ, t.iz);
    maxZ = Math.max(maxZ, t.iz);
  }
  const [x0, z0] = world.tileCenter(minX, minZ);
  const [x1, z1] = world.tileCenter(maxX, maxZ);
  return { tiles, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, minX, maxX, minZ, maxZ };
}

/** Mask a wall would get at `tile` if `id` were placed there (ghost preview of auto-tiling). */
export function predictedWallMask(world: WorldTiles, id: string, tile: TileCoord): WallMask {
  const num = world.registry.numOf(id);
  if (!num) return 0;
  const same = (ix: number, iz: number) => world.wallsConnect(world.getTile(ix, iz)?.wallId ?? 0, num);
  let mask = 0;
  if (same(tile.ix, tile.iz - 1)) mask |= WALL_N;
  if (same(tile.ix + 1, tile.iz)) mask |= WALL_E;
  if (same(tile.ix, tile.iz + 1)) mask |= WALL_S;
  if (same(tile.ix - 1, tile.iz)) mask |= WALL_W;
  return mask;
}

/** Reads the mask of wall `num` around the world (-1 where another wall or none stands). */
export function wallMaskReader(world: WorldTiles, num: number): WallMaskAt {
  return (ix, iz) => {
    const t = world.getTile(ix, iz);
    return t && world.wallsConnect(t.wallId, num) ? t.wallMask : -1;
  };
}

/** Whether the placed wall tile at (ix, iz) draws a post (see wallPosts.ts). */
export function wallTileHasPost(world: WorldTiles, ix: number, iz: number): boolean {
  const t = world.getTile(ix, iz);
  if (!t?.wallId) return false;
  const id = world.registry.byNumber(t.wallId)?.id;
  return wallHasPost(ix, iz, wallMaskReader(world, t.wallId), visualSpecOf(id).postEvery ?? 1);
}

/**
 * Whether a ghost of wall `id` at `tile` would show a post: the world as it would be after placing it
 * (the tile gets the predicted mask and each neighbour gains the arm back toward it).
 */
export function predictedWallPost(world: WorldTiles, id: string, tile: TileCoord): boolean {
  const num = world.registry.numOf(id);
  if (!num) return true;
  const base = wallMaskReader(world, num);
  const mask = predictedWallMask(world, id, tile);
  const at: WallMaskAt = (ix, iz) => {
    if (ix === tile.ix && iz === tile.iz) return mask;
    const m = base(ix, iz);
    if (m < 0) return m;
    if (ix === tile.ix && iz === tile.iz - 1) return m | WALL_S;
    if (ix === tile.ix && iz === tile.iz + 1) return m | WALL_N;
    if (iz === tile.iz && ix === tile.ix - 1) return m | WALL_E;
    if (iz === tile.iz && ix === tile.ix + 1) return m | WALL_W;
    return m;
  };
  return wallHasPost(tile.ix, tile.iz, at, visualSpecOf(id).postEvery ?? 1);
}

/**
 * Instances grouped by batch key: `<groundId>`, `<wallId>#post`, `<wallId>#end`, `<wallId>#arm`, `<objectId>`.
 * Wall arms go toward every same-wall neighbour; posts follow the post rule (wallPosts.ts). Ends and lone
 * posts of walls with endCap draw the taller `#end` post instead.
 */
export function buildTileInstances(world: WorldTiles, heightAt: HeightAt): Map<string, TileInstance[]> {
  const out = new Map<string, TileInstance[]>();
  const push = (key: string, inst: TileInstance) => {
    const list = out.get(key);
    if (list) list.push(inst);
    else out.set(key, [inst]);
  };
  const reg = world.registry;
  const readers = new Map<number, WallMaskAt>();
  const groundAt: GroundIdAt = (ix, iz) => {
    const g = world.getTile(ix, iz)?.groundId;
    return g ? (reg.byNumber(g)?.id ?? null) : null;
  };
  world.forEachFilledTile((t) => {
    const [cx, cz] = world.tileCenter(t.ix, t.iz);
    const base = heightAt(cx, cz);
    if (t.groundId) {
      const tr = computeGroundTransition(t.ix, t.iz, groundAt, GROUND_LIFT_FT);
      if (tr) {
        push(tr.id, { x: cx, y: base + tr.tileLiftFt, z: cz, rotY: 0, ix: t.ix, iz: t.iz });
        for (const [bit, rotY] of GROUND_EDGE_ROT_Y) {
          if (tr.edgeMask & bit) push(groundPieceKey(tr.id, 'edge'), { x: cx, y: base + tr.trimLiftFt, z: cz, rotY, ix: t.ix, iz: t.iz });
        }
        for (const [bit, rotY] of GROUND_CORNER_ROT_Y) {
          if (tr.outerMask & bit) push(groundPieceKey(tr.id, 'outer'), { x: cx, y: base + tr.trimLiftFt, z: cz, rotY, ix: t.ix, iz: t.iz });
          if (tr.innerMask & bit) push(groundPieceKey(tr.id, 'inner'), { x: cx, y: base + tr.trimLiftFt, z: cz, rotY, ix: t.ix, iz: t.iz });
        }
      }
    }
    if (t.wallId) {
      const id = reg.byNumber(t.wallId)?.id;
      if (id) {
        let read = readers.get(t.wallId);
        if (!read) readers.set(t.wallId, (read = wallMaskReader(world, t.wallId)));
        const spec = visualSpecOf(id);
        if (wallHasPost(t.ix, t.iz, read, spec.postEvery ?? 1)) {
          const role = wallRole(t.wallMask);
          const piece = spec.endCap && (role === 'end' || role === 'single') ? 'end' : 'post';
          push(`${id}#${piece}`, { x: cx, y: base, z: cz, rotY: 0, ix: t.ix, iz: t.iz });
        }
        for (const [bit, rotY] of WALL_ARM_ROT_Y) {
          if (t.wallMask & bit) push(`${id}#arm`, { x: cx, y: base, z: cz, rotY, ix: t.ix, iz: t.iz });
        }
        // Doors: a 1 ft leaf slice per tile, in the frame when closed, swung 90° about the run's first edge
        // when open (slice i stands i + ½ ft out from the hinge, so the slices form one leaf).
        if (reg.byNumber(t.wallId)?.openingTiles && reg.byNumber(t.wallId)!.openingTiles > 1) {
          const run = world.wallRunAt(t);
          const i = run.tiles.findIndex((c) => c.ix === t.ix && c.iz === t.iz);
          const open = !!(t.wallFlags & WALL_FLAG_OPEN);
          const [ox, oz] = world.origin;
          if (!open) push(DOOR_LEAF_KEY, { x: cx, y: base, z: cz, rotY: run.alongX ? 0 : Math.PI / 2, ix: t.ix, iz: t.iz });
          else if (run.alongX) {
            const hx = ox + run.tiles[0].ix * TILE_SIZE_FT + DOOR_LEAF_THICK_FT / 2;
            push(DOOR_LEAF_KEY, { x: hx, y: base, z: cz + DOOR_SWING_SIDE * (i + 0.5 + DOOR_LEAF_THICK_FT / 2), rotY: Math.PI / 2, ix: t.ix, iz: t.iz });
          } else {
            const hz = oz + run.tiles[0].iz * TILE_SIZE_FT + DOOR_LEAF_THICK_FT / 2;
            push(DOOR_LEAF_KEY, { x: cx + DOOR_SWING_SIDE * (i + 0.5 + DOOR_LEAF_THICK_FT / 2), y: base, z: hz, rotY: 0, ix: t.ix, iz: t.iz });
          }
        }
      }
    }
    // Top layer: a stackable prop seated on the surface under it, or decor hung on a wall face.
    if (t.topId) {
      const id = reg.byNumber(t.topId)?.id;
      const asset = reg.byNumber(t.topId);
      if (id && asset) {
        const rotY = (t.topRotation * Math.PI) / 2;
        if (asset.wallMount) {
          const off = WALL_DECOR_OFFSET_FT;
          push(id, { x: cx + Math.sin(rotY) * off, y: base + WALL_DECOR_Y_FT, z: cz + Math.cos(rotY) * off, rotY, ix: t.ix, iz: t.iz });
        } else {
          const h = world.surfaceHeightAt(t) ?? 0;
          push(id, { x: cx, y: base + h, z: cz, rotY, ix: t.ix, iz: t.iz });
        }
      }
    }
    if (t.objectId && t.occupiedBy && t.occupiedBy.ix === t.ix && t.occupiedBy.iz === t.iz) {
      const id = reg.byNumber(t.objectId)?.id;
      if (id) {
        const fp = objectFootprint(world, id, t.occupiedBy, t.rotation);
        push(id, { x: fp.cx, y: heightAt(fp.cx, fp.cz), z: fp.cz, rotY: (t.rotation * Math.PI) / 2, ix: t.ix, iz: t.iz });
      }
    }
    // Floor covers (rugs) render from their anchor like objects; furniture on top stands on them.
    if (t.coverId && t.coverAnchor && t.coverAnchor.ix === t.ix && t.coverAnchor.iz === t.iz) {
      const id = reg.byNumber(t.coverId)?.id;
      if (id) {
        const fp = objectFootprint(world, id, t.coverAnchor, t.coverRotation);
        push(id, { x: fp.cx, y: heightAt(fp.cx, fp.cz), z: fp.cz, rotY: (t.coverRotation * Math.PI) / 2, ix: t.ix, iz: t.iz });
      }
    }
  });
  return out;
}

export interface TileColliderBox {
  /** Centre (feet) */
  x: number;
  y: number;
  z: number;
  /** Half extents (feet) */
  hx: number;
  hy: number;
  hz: number;
}

/**
 * Box colliders for everything solid. Wall tiles merge: first into runs along X, then runs with the same
 * X span and height stack along Z. Objects get one box over their footprint. Covers whole tiles, matching
 * the avatar's tile collision.
 */
export function buildTileColliders(world: WorldTiles, heightAt: HeightAt): TileColliderBox[] {
  const reg = world.registry;
  const [ox, oz] = world.origin;
  const boxes: TileColliderBox[] = [];

  // 1. Solid wall tiles by row: iz → sorted [ix, height]
  const rows = new Map<number, { ix: number; h: number }[]>();
  world.forEachFilledTile((t) => {
    if (!t.wallId || t.wallFlags & WALL_FLAG_OPEN) return; // an open door is walk-through
    const asset = reg.byNumber(t.wallId);
    if (!asset?.solid) return;
    const list = rows.get(t.iz) ?? [];
    list.push({ ix: t.ix, h: visualSpecOf(asset.id).heightFt });
    rows.set(t.iz, list);
  });

  // 2. Runs along X within each row
  type Run = { x0: number; x1: number; iz0: number; iz1: number; h: number };
  const runs: Run[] = [];
  for (const [iz, list] of rows) {
    list.sort((a, b) => a.ix - b.ix);
    let cur: Run | null = null;
    for (const c of list) {
      if (cur && c.ix === cur.x1 + 1 && c.h === cur.h) cur.x1 = c.ix;
      else {
        if (cur) runs.push(cur);
        cur = { x0: c.ix, x1: c.ix, iz0: iz, iz1: iz, h: c.h };
      }
    }
    if (cur) runs.push(cur);
  }

  // 3. Stack identical runs along Z
  runs.sort((a, b) => a.x0 - b.x0 || a.x1 - b.x1 || a.h - b.h || a.iz0 - b.iz0);
  const merged: Run[] = [];
  for (const r of runs) {
    const last = merged[merged.length - 1];
    if (last && last.x0 === r.x0 && last.x1 === r.x1 && last.h === r.h && r.iz0 === last.iz1 + 1) last.iz1 = r.iz1;
    else merged.push({ ...r });
  }

  const toBox = (minX: number, maxX: number, minZ: number, maxZ: number, h: number): TileColliderBox => {
    const x0 = ox + minX * TILE_SIZE_FT;
    const x1 = ox + (maxX + 1) * TILE_SIZE_FT;
    const z0 = oz + minZ * TILE_SIZE_FT;
    const z1 = oz + (maxZ + 1) * TILE_SIZE_FT;
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    // Sit on the lowest corner so slopes never leave a gap under the box.
    const base = Math.min(heightAt(x0, z0), heightAt(x1, z0), heightAt(x0, z1), heightAt(x1, z1), heightAt(cx, cz));
    return { x: cx, y: base + h / 2, z: cz, hx: (x1 - x0) / 2, hy: h / 2, hz: (z1 - z0) / 2 };
  };

  for (const r of merged) boxes.push(toBox(r.x0, r.x1, r.iz0, r.iz1, r.h));

  // 4. Solid objects: one box per object
  world.forEachFilledTile((t) => {
    if (!t.objectId || !t.occupiedBy || t.occupiedBy.ix !== t.ix || t.occupiedBy.iz !== t.iz) return;
    const asset = reg.byNumber(t.objectId);
    if (!asset?.solid) return;
    const fp = objectFootprint(world, asset.id, t.occupiedBy, t.rotation);
    boxes.push(toBox(fp.minX, fp.maxX, fp.minZ, fp.maxZ, visualSpecOf(asset.id).heightFt));
  });

  return boxes;
}
