/**
 * Building floors for the tile world (pure, framework-free).
 *
 * A building is a stack of tile worlds, one per floor, each FLOOR_HEIGHT_FT above the one below. Level 0 is
 * the ground; on levels 1+ a ground tile is a floor slab the avatar can stand on. House walls are 8 ft, so
 * the next slab rests right on them: six floors (0-5) fill the 48 ft test-lot height exactly.
 *
 * Stairs are an object ('stairs') that climbs one floor along its depth. Heights here are relative to the
 * level-0 walk surface (add getWalkHeight for terrain feet).
 */
import type { Rotation } from '../../types/worldTiles';
import { objectTileBounds } from './tileColliders';
import { TILE_SIZE_FT, WorldTiles } from './worldTiles';

export const FLOOR_HEIGHT_FT = 8;
export const LEVEL_COUNT = 6;
/** Visual thickness of an upper floor's slab (hangs under the walk surface). */
export const FLOOR_SLAB_FT = 0.75;
/** Highest rise (ft) the feet snap up onto: more than one stair riser (8/12 ft), less than a table. */
export const FLOOR_STEP_UP_FT = 1.0;
/** Stair objects that climb one floor. */
export const STAIR_IDS: ReadonlySet<string> = new Set(['stairs']);

/** The floor the avatar's feet are on (BuilderController updates it every frame). */
export const avatarFloor = { level: 0, /** Feet height above the level-0 walk surface (ft). */ feetRel: 0 };

export const levelOffsetFt = (level: number): number => level * FLOOR_HEIGHT_FT;

/** Which floor a height (relative to the level-0 walk surface) belongs to: the slab at or below it. */
export function levelOfHeight(relY: number): number {
  return Math.max(0, Math.min(LEVEL_COUNT - 1, Math.floor((relY + 0.5) / FLOOR_HEIGHT_FT)));
}

/** An empty world with the same registry, size, origin and bounds (a new floor). */
export function emptyLevelLike(world: WorldTiles): WorldTiles {
  return new WorldTiles(world.registry, { halfSizeFt: world.halfSizeFt, origin: world.origin, bounds: world.bounds });
}

/**
 * Height (ft above this level's slab) of the stair ramp under (x, z), or null when no stair covers it.
 * At rotation 0 the stair climbs toward -Z (north); each quarter turn rotates that CCW seen from above.
 */
export function stairHeightAt(world: WorldTiles, x: number, z: number): number | null {
  const [ox, oz] = world.origin;
  const ix = Math.floor((x - ox) / TILE_SIZE_FT);
  const iz = Math.floor((z - oz) / TILE_SIZE_FT);
  const t = world.getTile(ix, iz);
  if (!t?.objectId || !t.occupiedBy) return null;
  const asset = world.registry.byNumber(t.objectId);
  if (!asset || !STAIR_IDS.has(asset.id)) return null;
  const rotation = (world.getTile(t.occupiedBy.ix, t.occupiedBy.iz)?.rotation ?? 0) as Rotation;
  const b = objectTileBounds(asset.footprint.w, asset.footprint.d, t.occupiedBy, rotation);
  const x0 = ox + b.ix0 * TILE_SIZE_FT;
  const x1 = ox + (b.ix1 + 1) * TILE_SIZE_FT;
  const z0 = oz + b.iz0 * TILE_SIZE_FT;
  const z1 = oz + (b.iz1 + 1) * TILE_SIZE_FT;
  let u: number;
  if (rotation === 0) u = (z1 - z) / (z1 - z0);
  else if (rotation === 1) u = (x1 - x) / (x1 - x0);
  else if (rotation === 2) u = (z - z0) / (z1 - z0);
  else u = (x - x0) / (x1 - x0);
  return Math.max(0, Math.min(1, u)) * FLOOR_HEIGHT_FT;
}

/**
 * Surfaces under (x, z) from every floor: the slab of each level 1+ that has a ground tile there, and any
 * stair ramp. Returns the highest one the feet can reach (at most FLOOR_STEP_UP_FT above `feetRelY`), or
 * 0 (the level-0 ground) when none.
 */
export function floorSupportAt(levels: readonly WorldTiles[], x: number, z: number, feetRelY: number): number {
  let best = 0;
  const reach = feetRelY + FLOOR_STEP_UP_FT;
  for (let level = 0; level < levels.length; level++) {
    const w = levels[level];
    const base = levelOffsetFt(level);
    if (base > reach) break;
    if (level > 0) {
      const [ox, oz] = w.origin;
      const t = w.getTile(Math.floor((x - ox) / TILE_SIZE_FT), Math.floor((z - oz) / TILE_SIZE_FT));
      if (t?.groundId && base <= reach && base > best) best = base;
    }
    const ramp = stairHeightAt(w, x, z);
    if (ramp !== null) {
      const h = base + ramp;
      if (h <= reach && h > best) best = h;
    }
  }
  return best;
}
