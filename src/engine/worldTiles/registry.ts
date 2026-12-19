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
}

export interface TileAsset extends Required<Omit<TileAssetDef, 'solid' | 'collisionTier'>> {
  num: number;
  collisionTier: CollisionTier;
  /** Blocks the avatar: collisionTier is solid or interact_use. */
  solid: boolean;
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
    const asset: TileAsset = {
      id: def.id,
      layer: def.layer,
      footprint: Object.freeze({ w: fp.w, d: fp.d }),
      collisionTier: tier,
      solid,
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
  { id: 'lantern', layer: 'object', footprint: { w: 1, d: 1 }, collisionTier: 'solid' },
  { id: 'planter', layer: 'object', footprint: { w: 2, d: 2 }, collisionTier: 'solid' },
  { id: 'flower_patch', layer: 'object', footprint: { w: 1, d: 1 }, collisionTier: 'none' },
  { id: 'bench', layer: 'object', footprint: { w: 4, d: 2 }, collisionTier: 'interact_use' },
  { id: 'picnic_table', layer: 'object', footprint: { w: 6, d: 6 }, collisionTier: 'solid' },
];

export function createDefaultTileRegistry(): TileAssetRegistry {
  return new TileAssetRegistry(DEFAULT_TILE_ASSETS);
}
