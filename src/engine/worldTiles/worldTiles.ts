/**
 * Outdoor world tile layer: ground, auto-connecting walls/fences and multi-tile objects on a 1 ft grid.
 * Sits beside the house system (houseGrid.ts and the free-angle walls are untouched).
 *
 * Coordinates: tile (ix, iz) covers x ∈ [ox + ix, ox + ix + 1) and z ∈ [oz + iz, oz + iz + 1), in feet.
 * The grid origin is (0, 0), the same lines as houseGrid.ts at 1 ft (worldToCell = floor(x / 1)), and the
 * 76′ × 62′ Home Lot (edges at x = ±38, z = ±31) sits exactly on tile lines.
 * Bounds default to every tile fully inside the 3,200 × 3,200 ft terrain (−1600…+1600 on both axes).
 *
 * Every lookup is O(1): chunk map lookup + typed-array read (objects add one hop through occupiedBy).
 */
import {
  WALL_E,
  WALL_N,
  WALL_S,
  WALL_W,
  type PlaceCheck,
  type PlayerCircle,
  type Rotation,
  type TileCoord,
  type TileData,
  WALL_FLAG_OPEN,
} from '../../types/worldTiles';
import { CHUNK_AREA, CHUNK_TILES, NO_ANCHOR, TileChunk, chunkKey, chunkOf, localIndex } from './chunk';
import { type TileAsset, type TileAssetRegistry } from './registry';

export const TILE_SIZE_FT = 1;
/** World position (feet) of the corner of tile (0, 0). Matches houseGrid.ts. */
export const GRID_ORIGIN_FT: readonly [number, number] = [0, 0];
/** Half of the terrain size (TERRAIN_HALF in world/terrain.ts; a test keeps the two equal). */
export const WORLD_HALF_FT = 1600;
/** Same as the avatar's radius in BuilderController.tsx. */
export const PLAYER_RADIUS_FT = 0.85;

const EPS = 1e-9;

export interface WorldTilesOptions {
  /** Half the square world size in feet. Default WORLD_HALF_FT. */
  halfSizeFt?: number;
  origin?: readonly [number, number];
  /** Tile-index bounds (inclusive) inside that world, e.g. the Tile Lab's single chunk. Default: every tile within halfSizeFt. */
  bounds?: WorldTilesBounds;
}

export interface WorldTilesBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface RemovedObject {
  id: string;
  anchor: TileCoord;
  rotation: Rotation;
  tiles: TileCoord[];
}

/** Save format. Palette entry i is save-local number i + 1 (0 = empty), so registry order can change freely. */
export interface WorldTilesSave {
  version: 2;
  tileSizeFt: number;
  origin: [number, number];
  halfSizeFt: number;
  palette: string[];
  /** Per non-empty chunk: run-length pairs [paletteNumber, runLength, …] over its 1024 ground cells. */
  ground: { cx: number; cz: number; rle: number[] }[];
  /** [paletteNumber, ix, iz] or [paletteNumber, ix, iz, wallFlags] (flags only when non-zero: an open door). */
  walls: ([number, number, number] | [number, number, number, number])[];
  /** [paletteNumber, anchorIx, anchorIz, rotation] */
  objects: [number, number, number, number][];
  /**
   * Top layer (optional; older saves have none): [paletteNumber, ix, iz, rotation] for every stackable prop
   * seated on a surface and every wall-mounted decor. Heights are not stored: they follow from the surface
   * under the prop, so a load seats them exactly where they were.
   */
  tops?: [number, number, number, number][];
}

/** Where a top-layer prop goes on a tile, if it can go there at all. */
export type TopPlacement =
  | { kind: 'surface'; heightFt: number }
  | { kind: 'wall' };

export interface LoadResult {
  world: WorldTiles;
  /** Asset ids in the save that the registry no longer knows; their tiles were left empty. */
  missingAssets: string[];
  /** Saved walls/objects that could not be restored (out of bounds or overlapping). */
  skipped: number;
}

export class WorldTiles {
  readonly origin: readonly [number, number];
  readonly halfSizeFt: number;
  readonly bounds: WorldTilesBounds;
  /** Increments on every change, so renderers can tell when to rebuild. */
  version = 0;

  private readonly widthTiles: number;
  private readonly chunks = new Map<string, TileChunk>();

  constructor(
    readonly registry: TileAssetRegistry,
    opts: WorldTilesOptions = {}
  ) {
    this.halfSizeFt = opts.halfSizeFt ?? WORLD_HALF_FT;
    this.origin = opts.origin ?? GRID_ORIGIN_FT;
    const [ox, oz] = this.origin;
    const h = this.halfSizeFt;
    // Only tiles that lie fully inside [-h, h] on both axes.
    const full: WorldTilesBounds = {
      minX: Math.ceil((-h - ox) / TILE_SIZE_FT - EPS),
      maxX: Math.floor((h - ox) / TILE_SIZE_FT + EPS) - 1,
      minZ: Math.ceil((-h - oz) / TILE_SIZE_FT - EPS),
      maxZ: Math.floor((h - oz) / TILE_SIZE_FT + EPS) - 1,
    };
    const b = opts.bounds;
    this.bounds = b
      ? {
          minX: Math.max(full.minX, b.minX),
          maxX: Math.min(full.maxX, b.maxX),
          minZ: Math.max(full.minZ, b.minZ),
          maxZ: Math.min(full.maxZ, b.maxZ),
        }
      : full;
    if (this.bounds.minX > this.bounds.maxX || this.bounds.minZ > this.bounds.maxZ) throw new Error('World tile bounds are empty');
    this.widthTiles = this.bounds.maxX - this.bounds.minX + 1;
  }

  // ── Coordinates ──────────────────────────────────────────────────────────

  worldToTile(x: number, z: number): TileCoord {
    return {
      ix: Math.floor((x - this.origin[0]) / TILE_SIZE_FT + EPS),
      iz: Math.floor((z - this.origin[1]) / TILE_SIZE_FT + EPS),
    };
  }

  tileCenter(ix: number, iz: number): [number, number] {
    return [this.origin[0] + (ix + 0.5) * TILE_SIZE_FT, this.origin[1] + (iz + 0.5) * TILE_SIZE_FT];
  }

  inBounds(ix: number, iz: number): boolean {
    const b = this.bounds;
    return ix >= b.minX && ix <= b.maxX && iz >= b.minZ && iz <= b.maxZ;
  }

  get chunkCount(): number {
    return this.chunks.size;
  }

  // ── Lookups ──────────────────────────────────────────────────────────────

  /** Everything on one tile, or null outside the world. */
  getTile(ix: number, iz: number): TileData | null {
    if (!this.inBounds(ix, iz)) return null;
    const c = this.chunkAt(ix, iz, false);
    const out: TileData = {
      ix,
      iz,
      groundId: 0,
      wallId: 0,
      wallMask: 0,
      objectId: 0,
      rotation: 0,
      occupiedBy: null,
      topId: 0,
      topRotation: 0,
      wallFlags: 0,
      coverId: 0,
      coverRotation: 0,
      coverAnchor: null,
    };
    if (!c) return out;
    const i = this.local(ix, iz);
    out.groundId = c.ground[i];
    out.wallId = c.wall[i];
    out.wallMask = c.wallMask[i];
    out.topId = c.top[i];
    out.topRotation = c.topRotation[i] as Rotation;
    out.wallFlags = c.wallFlags[i];
    const anchorLin = c.occupiedBy[i];
    if (anchorLin !== NO_ANCHOR) {
      const a = this.fromLinear(anchorLin);
      const ac = a.ix === ix && a.iz === iz ? c : this.chunkAt(a.ix, a.iz, false)!;
      const ai = this.local(a.ix, a.iz);
      out.objectId = ac.object[ai];
      out.rotation = ac.rotation[ai] as Rotation;
      out.occupiedBy = a;
    }
    const coverLin = c.coverBy[i];
    if (coverLin !== NO_ANCHOR) {
      const a = this.fromLinear(coverLin);
      const ac = a.ix === ix && a.iz === iz ? c : this.chunkAt(a.ix, a.iz, false)!;
      const ai = this.local(a.ix, a.iz);
      out.coverId = ac.cover[ai];
      out.coverRotation = ac.coverRotation[ai] as Rotation;
      out.coverAnchor = a;
    }
    return out;
  }

  tileAt(x: number, z: number): TileData | null {
    const t = this.worldToTile(x, z);
    return this.getTile(t.ix, t.iz);
  }

  /** True when a solid wall or a solid object stands on the tile under (x, z). Outside the world: false. */
  isSolidAt(x: number, z: number): boolean {
    const { ix, iz } = this.worldToTile(x, z);
    return this.isSolidTile(ix, iz);
  }

  /** Tile version of isSolidAt. */
  isSolidTile(ix: number, iz: number): boolean {
    if (!this.inBounds(ix, iz)) return false;
    const c = this.chunkAt(ix, iz, false);
    if (!c) return false;
    const i = this.local(ix, iz);
    if (c.wall[i] && this.registry.byNumber(c.wall[i])?.solid) return true;
    const anchorLin = c.occupiedBy[i];
    if (anchorLin === NO_ANCHOR) return false;
    const a = this.fromLinear(anchorLin);
    const ac = this.chunkAt(a.ix, a.iz, false)!;
    return !!this.registry.byNumber(ac.object[this.local(a.ix, a.iz)])?.solid;
  }

  /** Calls fn for every tile that holds ground, a wall or an object (renderers use this; cost grows with chunks, not world size). */
  forEachFilledTile(fn: (tile: TileData) => void): void {
    for (const c of this.chunks.values()) {
      for (let i = 0; i < CHUNK_AREA; i++) {
        if (!c.ground[i] && !c.wall[i] && !c.top[i] && c.occupiedBy[i] === NO_ANCHOR && c.coverBy[i] === NO_ANCHOR) continue;
        const t = this.getTile(c.cx * CHUNK_TILES + (i % CHUNK_TILES), c.cz * CHUNK_TILES + Math.floor(i / CHUNK_TILES));
        if (t) fn(t);
      }
    }
  }

  // ── Ground ───────────────────────────────────────────────────────────────

  /** Sets (or with null clears) the ground of one tile. Ground can sit under walls and objects. */
  setGround(ix: number, iz: number, id: string | null): PlaceCheck {
    let num = 0;
    if (id !== null) {
      const asset = this.registry.get(id);
      if (!asset) return { ok: false, reason: 'unknown_asset' };
      if (asset.layer !== 'ground') return { ok: false, reason: 'wrong_layer' };
      num = asset.num;
    }
    if (!this.inBounds(ix, iz)) return { ok: false, reason: 'out_of_bounds', at: { ix, iz } };
    const c = this.chunkAt(ix, iz, num !== 0);
    if (!c) return { ok: true }; // clearing a tile in a chunk that was never created
    const i = this.local(ix, iz);
    if (c.ground[i] !== num) {
      c.ground[i] = num;
      this.version++;
    }
    return { ok: true };
  }

  // ── Walls ────────────────────────────────────────────────────────────────

  canPlaceWall(id: string, tile: TileCoord, opts: { player?: PlayerCircle } = {}): PlaceCheck {
    const asset = this.registry.get(id);
    if (!asset) return { ok: false, reason: 'unknown_asset' };
    if (asset.layer !== 'wall') return { ok: false, reason: 'wrong_layer' };
    return this.checkTiles([tile], asset.solid ? opts.player : undefined, true);
  }

  /**
   * Puts a wall on a tile (replacing a different wall there) and re-tiles it and its 4 neighbours,
   * across chunk edges. A wall connects to neighbours holding the same wall id.
   */
  setWall(id: string, tile: TileCoord, opts: { player?: PlayerCircle } = {}): PlaceCheck {
    const check = this.canPlaceWall(id, tile, opts);
    if (!check.ok) return check;
    const num = this.registry.numOf(id);
    const c = this.chunkAt(tile.ix, tile.iz, true)!;
    const i = this.local(tile.ix, tile.iz);
    if (c.wall[i] === num) return { ok: true };
    c.wall[i] = num;
    c.wallFlags[i] = 0; // a new wall starts closed
    if (c.top[i] && !this.canHangOn(this.registry.byNumber(num)!)) {
      c.top[i] = 0; // a painting cannot stay on a door or window
      c.topRotation[i] = 0;
    }
    this.retileAround(tile.ix, tile.iz);
    this.version++;
    return { ok: true };
  }

  /** Removes the wall on a tile and re-tiles its neighbours. Returns the removed wall id, or null. */
  removeWall(tile: TileCoord): string | null {
    if (!this.inBounds(tile.ix, tile.iz)) return null;
    const c = this.chunkAt(tile.ix, tile.iz, false);
    if (!c) return null;
    const i = this.local(tile.ix, tile.iz);
    const num = c.wall[i];
    if (!num) return null;
    c.wall[i] = 0;
    c.wallMask[i] = 0;
    c.wallFlags[i] = 0;
    c.top[i] = 0; // a painting never hangs on air
    c.topRotation[i] = 0;
    this.retileAround(tile.ix, tile.iz);
    this.version++;
    return this.registry.byNumber(num)?.id ?? null;
  }

  // ── Objects ──────────────────────────────────────────────────────────────

  /**
   * Tiles an object covers when its anchor is `anchor`. Footprint w × d is centred on the anchor
   * tile (x0 = anchor.ix − floor((rw − 1)/2), z0 = anchor.iz − floor((rd − 1)/2)) so pressing R
   * rotates a prop in place under the cursor instead of swinging it around one corner.
   */
  footprintTiles(id: string, anchor: TileCoord, rotation: Rotation): TileCoord[] {
    const asset = this.registry.get(id);
    if (!asset) return [];
    return footprintOf(asset, anchor, rotation);
  }

  canPlaceObject(id: string, tile: TileCoord, rotation: Rotation, opts: { player?: PlayerCircle } = {}): PlaceCheck {
    const asset = this.registry.get(id);
    if (!asset) return { ok: false, reason: 'unknown_asset' };
    if (asset.layer !== 'object') return { ok: false, reason: 'wrong_layer' };
    if (asset.floorCover) return this.checkCoverTiles(footprintOf(asset, tile, rotation));
    return this.checkTiles(footprintOf(asset, tile, rotation), asset.solid ? opts.player : undefined, false);
  }

  placeObject(id: string, tile: TileCoord, rotation: Rotation, opts: { player?: PlayerCircle } = {}): PlaceCheck {
    const check = this.canPlaceObject(id, tile, rotation, opts);
    if (!check.ok) return check;
    const asset = this.registry.get(id)!;
    const anchorLin = this.linear(tile.ix, tile.iz);
    if (asset.floorCover) {
      // Rugs go on the floor-cover layer, under any furniture.
      for (const t of footprintOf(asset, tile, rotation)) this.chunkAt(t.ix, t.iz, true)!.coverBy[this.local(t.ix, t.iz)] = anchorLin;
      const cc = this.chunkAt(tile.ix, tile.iz, true)!;
      const ci = this.local(tile.ix, tile.iz);
      cc.cover[ci] = asset.num;
      cc.coverRotation[ci] = rotation;
      this.version++;
      return { ok: true };
    }
    for (const t of footprintOf(asset, tile, rotation)) {
      this.chunkAt(t.ix, t.iz, true)!.occupiedBy[this.local(t.ix, t.iz)] = anchorLin;
    }
    const ac = this.chunkAt(tile.ix, tile.iz, true)!;
    const ai = this.local(tile.ix, tile.iz);
    ac.object[ai] = asset.num;
    ac.rotation[ai] = rotation;
    this.version++;
    return { ok: true };
  }

  /** Removes the object covering `tile` (any of its tiles, not only the anchor). Returns what was removed. */
  removeObject(tile: TileCoord): RemovedObject | null {
    if (!this.inBounds(tile.ix, tile.iz)) return null;
    const c = this.chunkAt(tile.ix, tile.iz, false);
    if (!c) return null;
    const anchorLin = c.occupiedBy[this.local(tile.ix, tile.iz)];
    if (anchorLin === NO_ANCHOR) return null;
    const anchor = this.fromLinear(anchorLin);
    const ac = this.chunkAt(anchor.ix, anchor.iz, false)!;
    const ai = this.local(anchor.ix, anchor.iz);
    const asset = this.registry.byNumber(ac.object[ai]);
    const rotation = ac.rotation[ai] as Rotation;
    const tiles = asset ? footprintOf(asset, anchor, rotation) : [anchor];
    for (const t of tiles) {
      const tc = this.chunkAt(t.ix, t.iz, false);
      const ti = this.local(t.ix, t.iz);
      if (tc && tc.occupiedBy[ti] === anchorLin) {
        tc.occupiedBy[ti] = NO_ANCHOR;
        tc.top[ti] = 0; // nothing floats where the table was (callers remove tops first; this is the safety net)
        tc.topRotation[ti] = 0;
      }
    }
    ac.object[ai] = 0;
    ac.rotation[ai] = 0;
    this.version++;
    return { id: asset?.id ?? '', anchor, rotation, tiles };
  }

  /** Removes the floor cover (rug) covering `tile` (any of its tiles). Returns what was removed. */
  removeCover(tile: TileCoord): RemovedObject | null {
    if (!this.inBounds(tile.ix, tile.iz)) return null;
    const c = this.chunkAt(tile.ix, tile.iz, false);
    if (!c) return null;
    const anchorLin = c.coverBy[this.local(tile.ix, tile.iz)];
    if (anchorLin === NO_ANCHOR) return null;
    const anchor = this.fromLinear(anchorLin);
    const ac = this.chunkAt(anchor.ix, anchor.iz, false)!;
    const ai = this.local(anchor.ix, anchor.iz);
    const asset = this.registry.byNumber(ac.cover[ai]);
    const rotation = ac.coverRotation[ai] as Rotation;
    const tiles = asset ? footprintOf(asset, anchor, rotation) : [anchor];
    for (const t of tiles) {
      const tc = this.chunkAt(t.ix, t.iz, false);
      const ti = this.local(t.ix, t.iz);
      if (tc && tc.coverBy[ti] === anchorLin) tc.coverBy[ti] = NO_ANCHOR;
    }
    ac.cover[ai] = 0;
    ac.coverRotation[ai] = 0;
    this.version++;
    return { id: asset?.id ?? '', anchor, rotation, tiles };
  }

  // ── Top layer (tabletop props, wall decor) and wall state ─────────────────

  /**
   * Surface height (feet above the ground) of the object on a tile, or null when the tile holds no
   * surface there. surfaceRegions pick the part under the tile centre (a picnic table's top or a plank).
   */
  surfaceHeightAt(tile: TileCoord): number | null {
    const t = this.getTile(tile.ix, tile.iz);
    if (!t?.objectId || !t.occupiedBy) return null;
    const asset = this.registry.byNumber(t.objectId);
    if (!asset || asset.surfaceHeightFt === undefined) return null;
    if (!asset.surfaceRegions?.length) return asset.surfaceHeightFt;
    const rotation = (this.getTile(t.occupiedBy.ix, t.occupiedBy.iz)?.rotation ?? 0) as Rotation;
    const tiles = footprintOf(asset, t.occupiedBy, rotation);
    let sx = 0;
    let sz = 0;
    for (const c of tiles) {
      sx += c.ix;
      sz += c.iz;
    }
    // Tile centre relative to the footprint centre, turned back to the asset's rotation-0 frame.
    const dx = (tile.ix - sx / tiles.length) * TILE_SIZE_FT;
    const dz = (tile.iz - sz / tiles.length) * TILE_SIZE_FT;
    const a = (rotation * Math.PI) / 2;
    const lx = dx * Math.cos(a) - dz * Math.sin(a);
    const lz = dx * Math.sin(a) + dz * Math.cos(a);
    for (const r of asset.surfaceRegions) {
      if (lx >= r.x0 - 1e-6 && lx <= r.x1 + 1e-6 && lz >= r.z0 - 1e-6 && lz <= r.z1 + 1e-6) return r.heightFt;
    }
    return null;
  }

  /**
   * Where a stackable / wall-mounted asset would go on a tile: onto the surface there, onto the wall there,
   * or null when it should be placed as a normal object (a lamp on the bare floor).
   */
  topPlacementFor(id: string, tile: TileCoord): TopPlacement | null {
    const asset = this.registry.get(id);
    if (!asset || asset.layer !== 'object') return null;
    const t = this.getTile(tile.ix, tile.iz);
    if (asset.wallMount) {
      const wall = t?.wallId ? this.registry.byNumber(t.wallId) : undefined;
      return wall && this.canHangOn(wall) ? { kind: 'wall' } : null;
    }
    if (!asset.stackable) return null;
    const h = this.surfaceHeightAt(tile);
    return h === null ? null : { kind: 'surface', heightFt: h };
  }

  /** Can a stackable / wall-mounted asset go on this tile's top layer? */
  canPlaceTop(id: string, tile: TileCoord): PlaceCheck {
    const asset = this.registry.get(id);
    if (!asset) return { ok: false, reason: 'unknown_asset' };
    if (asset.layer !== 'object' || (!asset.stackable && !asset.wallMount)) return { ok: false, reason: 'wrong_layer' };
    if (!this.inBounds(tile.ix, tile.iz)) return { ok: false, reason: 'out_of_bounds', at: tile };
    const where = this.topPlacementFor(id, tile);
    if (!where) return { ok: false, reason: asset.wallMount ? 'needs_wall' : 'occupied', at: tile };
    if (this.getTile(tile.ix, tile.iz)!.topId) return { ok: false, reason: 'top_occupied', at: tile };
    return { ok: true };
  }

  /** Seats a stackable prop on a surface, or hangs wall decor (rotation = which wall face it shows on). */
  placeTop(id: string, tile: TileCoord, rotation: Rotation): PlaceCheck {
    const check = this.canPlaceTop(id, tile);
    if (!check.ok) return check;
    const c = this.chunkAt(tile.ix, tile.iz, true)!;
    const i = this.local(tile.ix, tile.iz);
    c.top[i] = this.registry.numOf(id);
    c.topRotation[i] = rotation & 3;
    this.version++;
    return { ok: true };
  }

  /** Removes the top-layer prop on a tile. Returns its id and rotation, or null. */
  removeTop(tile: TileCoord): { id: string; rotation: Rotation } | null {
    if (!this.inBounds(tile.ix, tile.iz)) return null;
    const c = this.chunkAt(tile.ix, tile.iz, false);
    if (!c) return null;
    const i = this.local(tile.ix, tile.iz);
    const num = c.top[i];
    if (!num) return null;
    const rotation = c.topRotation[i] as Rotation;
    c.top[i] = 0;
    c.topRotation[i] = 0;
    this.version++;
    return { id: this.registry.byNumber(num)?.id ?? '', rotation };
  }

  /** Every top-layer tile on the object covering `tile` (a table's lamps), in footprint order. */
  topsOnObjectAt(tile: TileCoord): TileCoord[] {
    const t = this.getTile(tile.ix, tile.iz);
    if (!t?.objectId || !t.occupiedBy) return [];
    const asset = this.registry.byNumber(t.objectId);
    if (!asset) return [];
    const rotation = (this.getTile(t.occupiedBy.ix, t.occupiedBy.iz)?.rotation ?? 0) as Rotation;
    return footprintOf(asset, t.occupiedBy, rotation).filter((c) => !!this.getTile(c.ix, c.iz)?.topId);
  }

  /** Sets a wall tile's state bits (an open door). No-op without a wall. */
  setWallFlags(tile: TileCoord, flags: number): boolean {
    if (!this.inBounds(tile.ix, tile.iz)) return false;
    const c = this.chunkAt(tile.ix, tile.iz, false);
    if (!c) return false;
    const i = this.local(tile.ix, tile.iz);
    if (!c.wall[i] || c.wallFlags[i] === (flags & 0xff)) return false;
    c.wallFlags[i] = flags & 0xff;
    this.version++;
    return true;
  }

  /** True when walls a and b (registry numbers) connect: the same wall, or the same wall group. */
  wallsConnect(a: number, b: number): boolean {
    if (!a || !b) return false;
    if (a === b) return true;
    const ga = this.registry.byNumber(a)?.wallGroup;
    return !!ga && ga === this.registry.byNumber(b)?.wallGroup;
  }

  /**
   * The run of same-id wall tiles through `tile` along its axis (a door's 3 tiles), lowest first, with the
   * axis: along X when the tile connects east/west (or connects nowhere), else along Z.
   */
  wallRunAt(tile: TileCoord): { tiles: TileCoord[]; alongX: boolean } {
    const t = this.getTile(tile.ix, tile.iz);
    if (!t?.wallId) return { tiles: [], alongX: true };
    const alongX = !!(t.wallMask & (WALL_E | WALL_W)) || !(t.wallMask & (WALL_N | WALL_S));
    const [dx, dz] = alongX ? [1, 0] : [0, 1];
    const same = (ix: number, iz: number) => this.getTile(ix, iz)?.wallId === t.wallId;
    let k0 = 0;
    while (same(tile.ix - dx * (k0 + 1), tile.iz - dz * (k0 + 1))) k0++;
    const tiles: TileCoord[] = [];
    for (let k = -k0; same(tile.ix + dx * k, tile.iz + dz * k); k++) tiles.push({ ix: tile.ix + dx * k, iz: tile.iz + dz * k });
    return { tiles, alongX };
  }

  /** True when the wall on a tile is an open door. */
  isOpenAt(ix: number, iz: number): boolean {
    return !!((this.getTile(ix, iz)?.wallFlags ?? 0) & WALL_FLAG_OPEN);
  }

  private canHangOn(wall: TileAsset): boolean {
    return wall.wallGroup === 'house' && wall.openingTiles <= 1 && wall.id !== 'house_window';
  }

  // ── Save / load ──────────────────────────────────────────────────────────

  serialize(): WorldTilesSave {
    const palette: string[] = [];
    const paletteNum = new Map<number, number>();
    const pal = (num: number): number => {
      if (!num) return 0;
      let p = paletteNum.get(num);
      if (p === undefined) {
        palette.push(this.registry.byNumber(num)?.id ?? `#${num}`);
        p = palette.length;
        paletteNum.set(num, p);
      }
      return p;
    };

    const save: WorldTilesSave = {
      version: 2,
      tileSizeFt: TILE_SIZE_FT,
      origin: [this.origin[0], this.origin[1]],
      halfSizeFt: this.halfSizeFt,
      palette,
      ground: [],
      walls: [],
      objects: [],
    };
    const tops: [number, number, number, number][] = [];

    const sorted = [...this.chunks.values()].sort((a, b) => a.cz - b.cz || a.cx - b.cx);
    for (const c of sorted) {
      let hasGround = false;
      const rle: number[] = [];
      let run = 0;
      let prev = -1;
      for (let i = 0; i < CHUNK_AREA; i++) {
        const v = pal(c.ground[i]);
        if (v) hasGround = true;
        if (v === prev) run++;
        else {
          if (run) rle.push(prev, run);
          prev = v;
          run = 1;
        }
        const ix = c.cx * CHUNK_TILES + (i % CHUNK_TILES);
        const iz = c.cz * CHUNK_TILES + Math.floor(i / CHUNK_TILES);
        if (c.wall[i]) save.walls.push(c.wallFlags[i] ? [pal(c.wall[i]), ix, iz, c.wallFlags[i]] : [pal(c.wall[i]), ix, iz]);
        if (c.cover[i]) save.objects.push([pal(c.cover[i]), ix, iz, c.coverRotation[i]]);
        if (c.object[i]) save.objects.push([pal(c.object[i]), ix, iz, c.rotation[i]]);
        if (c.top[i]) tops.push([pal(c.top[i]), ix, iz, c.topRotation[i]]);
      }
      rle.push(prev, run);
      if (hasGround) save.ground.push({ cx: c.cx, cz: c.cz, rle });
    }
    if (tops.length) save.tops = tops;
    return save;
  }

  /** Rebuilds a world from a save. Wall masks and occupancy are recomputed, not trusted from the file. */
  static deserialize(
    save: WorldTilesSave,
    registry: TileAssetRegistry,
    opts?: { bounds?: WorldTilesBounds }
  ): LoadResult {
    if (save.version !== 2) throw new Error(`Unsupported world tiles save version ${String(save.version)}`);
    if (save.tileSizeFt !== TILE_SIZE_FT) throw new Error(`Save uses ${save.tileSizeFt} ft tiles; expected ${TILE_SIZE_FT}`);
    const world = new WorldTiles(registry, {
      halfSizeFt: save.halfSizeFt,
      origin: save.origin,
      bounds: opts?.bounds,
    });
    const missing = new Set<string>();
    const idOf = (p: number): string | null => {
      const id = save.palette[p - 1];
      if (id === undefined) return null;
      if (!registry.get(id)) {
        missing.add(id);
        return null;
      }
      return id;
    };
    let skipped = 0;

    for (const g of save.ground) {
      let i = 0;
      for (let k = 0; k + 1 < g.rle.length; k += 2) {
        const p = g.rle[k];
        const id = p ? idOf(p) : null;
        for (let r = 0; r < g.rle[k + 1] && i < CHUNK_AREA; r++, i++) {
          if (!id) continue;
          const ix = g.cx * CHUNK_TILES + (i % CHUNK_TILES);
          const iz = g.cz * CHUNK_TILES + Math.floor(i / CHUNK_TILES);
          world.setGround(ix, iz, id);
        }
      }
    }
    for (const [p, ix, iz, flags] of save.walls) {
      const id = idOf(p);
      if (!id) continue;
      if (!world.setWall(id, { ix, iz }).ok) skipped++;
      else if (flags) world.setWallFlags({ ix, iz }, flags);
    }
    for (const [p, ix, iz, rot] of save.objects) {
      const id = idOf(p);
      if (!id) continue;
      if (!world.placeObject(id, { ix, iz }, (rot & 3) as Rotation).ok) skipped++;
    }
    for (const [p, ix, iz, rot] of save.tops ?? []) {
      const id = idOf(p);
      if (!id) continue;
      if (!world.placeTop(id, { ix, iz }, (rot & 3) as Rotation).ok) skipped++;
    }
    world.version = 0;
    return { world, missingAssets: [...missing], skipped };
  }

  // ── Internals ────────────────────────────────────────────────────────────

  private chunkAt(ix: number, iz: number, create: boolean): TileChunk | undefined {
    const cx = chunkOf(ix);
    const cz = chunkOf(iz);
    const key = chunkKey(cx, cz);
    let c = this.chunks.get(key);
    if (!c && create) {
      c = new TileChunk(cx, cz);
      this.chunks.set(key, c);
    }
    return c;
  }

  private local(ix: number, iz: number): number {
    return localIndex(ix - chunkOf(ix) * CHUNK_TILES, iz - chunkOf(iz) * CHUNK_TILES);
  }

  private linear(ix: number, iz: number): number {
    return ix - this.bounds.minX + (iz - this.bounds.minZ) * this.widthTiles;
  }

  private fromLinear(lin: number): TileCoord {
    return { ix: (lin % this.widthTiles) + this.bounds.minX, iz: Math.floor(lin / this.widthTiles) + this.bounds.minZ };
  }

  /** Bounds, then walls/objects on every tile, then the avatar circle. `forWall` lets a wall replace a wall. */
  private checkTiles(tiles: TileCoord[], player: PlayerCircle | undefined, forWall: boolean): PlaceCheck {
    for (const t of tiles) if (!this.inBounds(t.ix, t.iz)) return { ok: false, reason: 'out_of_bounds', at: t };
    for (const t of tiles) {
      const c = this.chunkAt(t.ix, t.iz, false);
      if (!c) continue;
      const i = this.local(t.ix, t.iz);
      if (c.occupiedBy[i] !== NO_ANCHOR || (!forWall && c.wall[i]) || (forWall && c.coverBy[i] !== NO_ANCHOR)) return { ok: false, reason: 'occupied', at: t };
    }
    if (player) {
      const r = player.radius ?? PLAYER_RADIUS_FT;
      for (const t of tiles) {
        if (this.circleHitsTile(player.x, player.z, r, t)) return { ok: false, reason: 'player_overlap', at: t };
      }
    }
    return { ok: true };
  }

  /** Floor covers: in bounds, no wall and no other cover on any tile. Furniture and the avatar are fine. */
  private checkCoverTiles(tiles: TileCoord[]): PlaceCheck {
    for (const t of tiles) if (!this.inBounds(t.ix, t.iz)) return { ok: false, reason: 'out_of_bounds', at: t };
    for (const t of tiles) {
      const c = this.chunkAt(t.ix, t.iz, false);
      if (!c) continue;
      const i = this.local(t.ix, t.iz);
      if (c.wall[i] || c.coverBy[i] !== NO_ANCHOR) return { ok: false, reason: 'occupied', at: t };
    }
    return { ok: true };
  }

  private circleHitsTile(px: number, pz: number, r: number, t: TileCoord): boolean {
    const x0 = this.origin[0] + t.ix * TILE_SIZE_FT;
    const z0 = this.origin[1] + t.iz * TILE_SIZE_FT;
    const dx = Math.max(x0 - px, 0, px - (x0 + TILE_SIZE_FT));
    const dz = Math.max(z0 - pz, 0, pz - (z0 + TILE_SIZE_FT));
    return dx * dx + dz * dz < r * r;
  }

  /** Wall number at a tile (0 when none or out of bounds). */
  private wallAt(ix: number, iz: number): number {
    if (!this.inBounds(ix, iz)) return 0;
    const c = this.chunkAt(ix, iz, false);
    return c ? c.wall[this.local(ix, iz)] : 0;
  }

  private retileAround(ix: number, iz: number): void {
    this.retile(ix, iz);
    this.retile(ix, iz - 1);
    this.retile(ix + 1, iz);
    this.retile(ix, iz + 1);
    this.retile(ix - 1, iz);
  }

  private retile(ix: number, iz: number): void {
    const num = this.wallAt(ix, iz);
    if (!num) return;
    let mask = 0;
    if (this.wallsConnect(this.wallAt(ix, iz - 1), num)) mask |= WALL_N;
    if (this.wallsConnect(this.wallAt(ix + 1, iz), num)) mask |= WALL_E;
    if (this.wallsConnect(this.wallAt(ix, iz + 1), num)) mask |= WALL_S;
    if (this.wallsConnect(this.wallAt(ix - 1, iz), num)) mask |= WALL_W;
    this.chunkAt(ix, iz, false)!.wallMask[this.local(ix, iz)] = mask;
  }
}

/** Footprint tiles for an asset centred on `anchor` at `rotation` (see WorldTiles.footprintTiles). */
function footprintOf(asset: TileAsset, anchor: TileCoord, rotation: Rotation): TileCoord[] {
  const { w, d } = asset.footprint;
  const rw = rotation % 2 ? d : w;
  const rd = rotation % 2 ? w : d;
  const x0 = anchor.ix - Math.floor((rw - 1) / 2);
  const z0 = anchor.iz - Math.floor((rd - 1) / 2);
  const out: TileCoord[] = [];
  for (let dz = 0; dz < rd; dz++) {
    for (let dx = 0; dx < rw; dx++) {
      out.push({ ix: x0 + dx, iz: z0 + dz });
    }
  }
  return out;
}
