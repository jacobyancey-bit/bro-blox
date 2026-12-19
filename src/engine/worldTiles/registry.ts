/**
 * Asset registry for the world tile layer: string asset id ↔ small integer (Uint16, 0 = empty).
 * One shared number space across ground, wall and object assets, so a number alone says what it is.
 * Saves store string ids (see worldTiles.ts), so reordering or adding assets never breaks old saves.
 */
import type { Footprint, TileLayer } from '../../types/worldTiles';

export interface TileAssetDef {
  id: string;
  layer: TileLayer;
  /** Objects only: size in tiles (= feet). Defaults to 1 × 1. */
  footprint?: Footprint;
  /** Blocks the avatar (walls and objects). Ground is never solid. */
  solid: boolean;
}

export interface TileAsset extends Required<TileAssetDef> {
  num: number;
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
    if (def.layer === 'ground' && def.solid) throw new Error(`Ground asset "${def.id}" cannot be solid`);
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
      solid: def.solid,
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
  { id: 'grass', layer: 'ground', solid: false },
  { id: 'concrete', layer: 'ground', solid: false },
  { id: 'paving', layer: 'ground', solid: false },
  { id: 'dirt_path', layer: 'ground', solid: false },
  { id: 'fence_wood', layer: 'wall', solid: true },
  { id: 'garden_wall', layer: 'wall', solid: true },
  { id: 'hedge', layer: 'wall', solid: true },
  // Footprints are real sizes in feet (1 ft tiles).
  { id: 'lantern', layer: 'object', footprint: { w: 1, d: 1 }, solid: true },
  { id: 'planter', layer: 'object', footprint: { w: 2, d: 2 }, solid: true },
  { id: 'flower_patch', layer: 'object', footprint: { w: 1, d: 1 }, solid: false },
  { id: 'bench', layer: 'object', footprint: { w: 4, d: 2 }, solid: true },
  { id: 'picnic_table', layer: 'object', footprint: { w: 6, d: 6 }, solid: true },
];

export function createDefaultTileRegistry(): TileAssetRegistry {
  return new TileAssetRegistry(DEFAULT_TILE_ASSETS);
}
