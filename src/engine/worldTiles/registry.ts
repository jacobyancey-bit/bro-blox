/**
 * Asset registry for the world tile layer: string asset id ↔ small integer (Uint16, 0 = empty).
 * One shared number space across ground, wall and object assets, so a number alone says what it is.
 * Saves store string ids (see worldTiles.ts), so reordering or adding assets never breaks old saves.
 */
import type { Footprint, TileLayer } from '../../types/worldTiles';

/**
 * How the avatar meets an asset (see tileColliders.ts):
 * - none: walk straight through (rugs, decals, dirt paths, flowers).
 * - step_over: walk over it, feet rising smoothly onto its top (slabs, paving, thresholds; up to 0.5 ft).
 * - soft_push: walk through at 0.75× speed, with a rustle and a sway (hedges, bushes, light foliage).
 * - interact_use: blocks like solid, and can be used (sat on) from next to it (bench, sofa, chair, bed).
 * - solid: blocks, with smooth wall-sliding (walls, fences, tables, counters, large props).
 */
export type CollisionTier = 'none' | 'step_over' | 'soft_push' | 'interact_use' | 'solid';

/** Tiers that stop the avatar (and refuse a build over her). */
export const BLOCKING_TIERS: ReadonlySet<CollisionTier> = new Set(['solid', 'interact_use']);

export interface TileAssetDef {
  id: string;
  layer: TileLayer;
  /** Objects only: size in tiles (= feet). Defaults to 1 × 1. */
  footprint?: Footprint;
  /** How the avatar meets it. Defaults to 'solid' when `solid` is true, else 'none'. */
  collisionTier?: CollisionTier;
  /** Legacy shorthand: true = 'solid'. When collisionTier is given this is derived from it. */
  solid?: boolean;
  /**
   * Objects: stackable props can be seated on it. Height of the usable top in feet above the ground
   * (surfaceRegions refines it per part, e.g. a picnic table's top vs its bench planks).
   */
  surfaceHeightFt?: number;
  /** Parts of the footprint with their own surface height (local feet, rotation 0, footprint centre = 0). */
  surfaceRegions?: readonly SurfaceRegion[];
  /** Objects (1 × 1 only): may sit on a surface instead of the floor (lamp, vase, lantern). */
  stackable?: boolean;
  /** Objects (1 × 1 only): hangs on a wall of `wallGroup` 'house' instead of standing on the floor (painting). */
  wallMount?: boolean;
  /** Walls: walls of the same group connect to each other (house wall, window, door). */
  wallGroup?: string;
  /** Walls: placing it lays a whole opening this many tiles wide along the wall (a 3 ft door). */
  openingTiles?: number;
  /** Walking over it softens footsteps (rugs). */
  softFootsteps?: boolean;
  /**
   * Objects: a flat floor cover (rug) on its own layer under the furniture, so furniture can stand on it.
   * Must be walk-through (tier none).
   */
  floorCover?: boolean;
}

/** A rectangle of an object's footprint (local feet at rotation 0, centred on the footprint) and its top height. */
export interface SurfaceRegion {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  heightFt: number;
}

export interface TileAsset {
  id: string;
  layer: TileLayer;
  footprint: Readonly<Footprint>;
  num: number;
  collisionTier: CollisionTier;
  /** Blocks the avatar: collisionTier is solid or interact_use. */
  solid: boolean;
  surfaceHeightFt?: number;
  surfaceRegions?: readonly SurfaceRegion[];
  stackable: boolean;
  wallMount: boolean;
  wallGroup?: string;
  openingTiles: number;
  softFootsteps: boolean;
  floorCover: boolean;
}

export const UNIT_FOOTPRINT: Readonly<Footprint> = Object.freeze({ w: 1, d: 1 });
/** Largest footprint side, in tiles. */
export const MAX_FOOTPRINT_TILES = 16;

const MAX_ASSETS = 0xffff; // Uint16, with 0 reserved for empty

export class TileAssetRegistry {
  private readonly byId = new Map<string, TileAsset>();
  private readonly byNum: (TileAsset | undefined)[] = [undefined];

  constructor(defs: readonly TileAssetDef[] = []) {
    for (const d of defs) this.register(d);
  }

  register(def: TileAssetDef): TileAsset {
    if (!def.id) throw new Error('Tile asset id must be a non-empty string');
    if (this.byId.has(def.id)) throw new Error(`Tile asset "${def.id}" is already registered`);
    if (this.byNum.length > MAX_ASSETS) throw new Error('Tile asset registry is full');
    const tier: CollisionTier = def.collisionTier ?? (def.solid ? 'solid' : 'none');
    const solid = BLOCKING_TIERS.has(tier);
    if (def.solid !== undefined && def.collisionTier !== undefined && def.solid !== solid) {
      throw new Error(`Tile asset "${def.id}": solid ${def.solid} contradicts collisionTier "${tier}"`);
    }
    if (def.layer === 'ground' && tier !== 'none' && tier !== 'step_over') {
      throw new Error(`Ground asset "${def.id}" can only be none or step_over (got "${tier}")`);
    }
    const fp = def.footprint ?? UNIT_FOOTPRINT;
    for (const side of [fp.w, fp.d]) {
      if (!Number.isInteger(side) || side < 1 || side > MAX_FOOTPRINT_TILES) {
        throw new Error(`Footprint sides must be whole tiles from 1 to ${MAX_FOOTPRINT_TILES} ("${def.id}": ${fp.w}×${fp.d})`);
      }
    }
    if (def.layer !== 'object' && (fp.w !== 1 || fp.d !== 1)) {
      throw new Error(`Only objects can have a ${fp.w}×${fp.d} footprint ("${def.id}")`);
    }
    if ((def.stackable || def.wallMount) && (def.layer !== 'object' || fp.w !== 1 || fp.d !== 1)) {
      throw new Error(`Stackable / wall-mounted assets must be 1×1 objects ("${def.id}")`);
    }
    if (def.floorCover && (def.layer !== 'object' || tier !== 'none' || def.stackable || def.wallMount || def.surfaceHeightFt !== undefined)) {
      throw new Error(`Floor covers must be plain walk-through objects ("${def.id}")`);
    }
    if (def.surfaceHeightFt !== undefined && def.layer !== 'object') {
      throw new Error(`Only objects can be surfaces ("${def.id}")`);
    }
    const asset: TileAsset = {
      id: def.id,
      layer: def.layer,
      footprint: Object.freeze({ w: fp.w, d: fp.d }),
      collisionTier: tier,
      solid,
      surfaceHeightFt: def.surfaceHeightFt,
      surfaceRegions: def.surfaceRegions,
      stackable: !!def.stackable,
      wallMount: !!def.wallMount,
      wallGroup: def.wallGroup,
      openingTiles: Math.max(1, def.openingTiles ?? 1),
      softFootsteps: !!def.softFootsteps,
      floorCover: !!def.floorCover,
      num: this.byNum.length,
    };
    this.byId.set(asset.id, asset);
    this.byNum.push(asset);
    return asset;
  }

  /** Number for an id, or 0 when unknown. */
  numOf(id: string): number {
    return this.byId.get(id)?.num ?? 0;
  }

  get(id: string): TileAsset | undefined {
    return this.byId.get(id);
  }

  /** Asset for a number; undefined for 0 or an unknown number. */
  byNumber(num: number): TileAsset | undefined {
    return this.byNum[num];
  }

  get size(): number {
    return this.byNum.length - 1;
  }
}

/** Starter outdoor set. Steps 2–3 attach meshes to these ids; the data layer only needs layer, footprint and solid. */
export const DEFAULT_TILE_ASSETS: readonly TileAssetDef[] = [
  { id: 'grass', layer: 'ground', collisionTier: 'none' },
  { id: 'concrete', layer: 'ground', collisionTier: 'step_over' },
  { id: 'paving', layer: 'ground', collisionTier: 'step_over' },
  { id: 'dirt_path', layer: 'ground', collisionTier: 'none' },
  { id: 'fence_wood', layer: 'wall', collisionTier: 'solid' },
  { id: 'garden_wall', layer: 'wall', collisionTier: 'solid' },
  { id: 'hedge', layer: 'wall', collisionTier: 'soft_push' },
  // Footprints are real sizes in feet (1 ft tiles).
  { id: 'lantern', layer: 'object', footprint: { w: 1, d: 1 }, collisionTier: 'solid', stackable: true },
  { id: 'planter', layer: 'object', footprint: { w: 2, d: 2 }, collisionTier: 'solid' },
  { id: 'flower_patch', layer: 'object', footprint: { w: 1, d: 1 }, collisionTier: 'none' },
  { id: 'bench', layer: 'object', footprint: { w: 4, d: 2 }, collisionTier: 'interact_use', surfaceHeightFt: 1.43 },
  {
    id: 'picnic_table',
    layer: 'object',
    footprint: { w: 6, d: 6 },
    collisionTier: 'solid',
    surfaceHeightFt: 2.46,
    // The table top (z ±1.3) and the two bench planks (z ±1.9…2.8) on either side.
    surfaceRegions: [
      { x0: -2.8, x1: 2.8, z0: -1.3, z1: 1.3, heightFt: 2.46 },
      { x0: -2.8, x1: 2.8, z0: 1.9, z1: 2.8, heightFt: 1.54 },
      { x0: -2.8, x1: 2.8, z0: -2.8, z1: -1.9, heightFt: 1.54 },
    ],
  },

  // ── House interior pack (Batch 2) ─────────────────────────────────────────
  // Structure: ~8 ft walls that connect as one 'house' group (wall, window, door).
  { id: 'house_wall', layer: 'wall', collisionTier: 'solid', wallGroup: 'house' },
  { id: 'house_window', layer: 'wall', collisionTier: 'solid', wallGroup: 'house' },
  // Closed: blocks (interact_use: E toggles it). Open: walk-through (see tileColliders.ts).
  { id: 'house_door', layer: 'wall', collisionTier: 'interact_use', wallGroup: 'house', openingTiles: 3 },
  // Living & kitchen
  { id: 'sofa', layer: 'object', footprint: { w: 3, d: 2 }, collisionTier: 'interact_use' },
  { id: 'coffee_table', layer: 'object', footprint: { w: 2, d: 1 }, collisionTier: 'solid', surfaceHeightFt: 1.35 },
  { id: 'dining_table', layer: 'object', footprint: { w: 4, d: 2 }, collisionTier: 'solid', surfaceHeightFt: 2.5 },
  { id: 'counter', layer: 'object', footprint: { w: 2, d: 1 }, collisionTier: 'solid', surfaceHeightFt: 3.0 },
  { id: 'stove', layer: 'object', footprint: { w: 2, d: 1 }, collisionTier: 'solid' },
  { id: 'fridge', layer: 'object', footprint: { w: 2, d: 2 }, collisionTier: 'solid' },
  // Bedroom & bath
  { id: 'bed', layer: 'object', footprint: { w: 4, d: 5 }, collisionTier: 'interact_use' },
  { id: 'dresser', layer: 'object', footprint: { w: 2, d: 1 }, collisionTier: 'solid', surfaceHeightFt: 2.8 },
  { id: 'toilet', layer: 'object', footprint: { w: 1, d: 2 }, collisionTier: 'solid' },
  { id: 'vanity', layer: 'object', footprint: { w: 2, d: 1 }, collisionTier: 'solid', surfaceHeightFt: 2.75 },
  { id: 'tub', layer: 'object', footprint: { w: 2, d: 4 }, collisionTier: 'solid' },
  // Decor & tabletop
  { id: 'rug', layer: 'object', footprint: { w: 4, d: 3 }, collisionTier: 'none', softFootsteps: true, floorCover: true },
  { id: 'table_lamp', layer: 'object', footprint: { w: 1, d: 1 }, collisionTier: 'solid', stackable: true },
  { id: 'vase', layer: 'object', footprint: { w: 1, d: 1 }, collisionTier: 'solid', stackable: true },
  { id: 'painting', layer: 'object', footprint: { w: 1, d: 1 }, collisionTier: 'none', wallMount: true },
  // Building floors (levels.ts): climbs one 8 ft floor over 12 ft toward -Z at rotation 0; walked on, not a wall.
  { id: 'stairs', layer: 'object', footprint: { w: 3, d: 12 }, collisionTier: 'none' },
];

export function createDefaultTileRegistry(): TileAssetRegistry {
  return new TileAssetRegistry(DEFAULT_TILE_ASSETS);
}
