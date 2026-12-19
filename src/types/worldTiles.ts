// Outdoor world tile layer (Animal Crossing–style grid) that sits beside the house system.
// Lightweight data only: every layer stores small integer asset ids, never meshes.

/** Quarter turns. The visual rotation is `rotation.y = rotation * Math.PI / 2` (three.js, CCW seen from above). */
export type Rotation = 0 | 1 | 2 | 3;

/**
 * 4-bit wall auto-tiling mask: which of the 4 neighbours hold the same wall.
 * North is −Z (toward the lot's back fence), East is +X, South is +Z (toward the street), West is −X.
 */
export const WALL_N = 1;
export const WALL_E = 2;
export const WALL_S = 4;
export const WALL_W = 8;
export type WallMask = number; // 0..15

/**
 * Object footprint in tiles. Tiles are 1 ft, so this is also the size in feet: { w: 4, d: 2 } is a 4 ft × 2 ft
 * bench. w runs along +X and d along +Z at rotation 0; a quarter turn swaps them.
 */
export interface Footprint {
  w: number;
  d: number;
}

/** Which array an asset lives in. */
export type TileLayer = 'ground' | 'wall' | 'object';

/** Integer tile coordinates. Tile (ix, iz) covers one 1 ft × 1 ft square; see worldTiles.ts for the origin. */
export interface TileCoord {
  ix: number;
  iz: number;
}

/** What one tile holds, as returned by getTile. Ids are registry numbers; 0 means empty. */
export interface TileData {
  ix: number;
  iz: number;
  groundId: number;
  wallId: number;
  wallMask: WallMask;
  /** Object covering this tile (resolved through occupiedBy, so it is set on every covered tile). */
  objectId: number;
  /** Rotation of that object; 0 when there is none. */
  rotation: Rotation;
  /** Anchor tile of the covering object, or null when no object covers this tile. */
  occupiedBy: TileCoord | null;
  /**
   * Top layer: a small stackable prop seated on a surface (a lamp on a counter) or decor mounted on a wall
   * (a painting). 0 when empty. Always a single 1 × 1 tile.
   */
  topId: number;
  /** Rotation of the top prop (for wall decor: which face of the wall it hangs on). */
  topRotation: Rotation;
  /** Wall state bits (WALL_FLAG_OPEN for an open door). */
  wallFlags: number;
  /**
   * Floor cover (a rug): a flat object under the furniture layer, so a bed or sofa can stand on it.
   * Resolved like occupiedBy: set on every covered tile. 0 / null when uncovered.
   */
  coverId: number;
  coverRotation: Rotation;
  coverAnchor: TileCoord | null;
}

/** wallFlags bit: the door on this tile is open (walk-through). */
export const WALL_FLAG_OPEN = 1;

export type PlaceBlockReason =
  | 'out_of_bounds'
  | 'occupied'
  | 'player_overlap'
  | 'unknown_asset'
  | 'wrong_layer'
  /** Cursor aim in avatar mode: the tile is farther from the avatar than the reach radius. */
  | 'out_of_reach'
  /** A stackable prop aimed at a surface tile that already holds one. */
  | 'top_occupied'
  /** Wall decor aimed at a tile with no wall it can hang on. */
  | 'needs_wall'
  /** A door aimed where its whole opening cannot go (another kind of wall, or an object, in the way). */
  | 'door_blocked';

export type PlaceCheck = { ok: true } | { ok: false; reason: PlaceBlockReason; at?: TileCoord };

/** The avatar as a circle on the ground plane (feet). */
export interface PlayerCircle {
  x: number;
  z: number;
  /** Defaults to PLAYER_RADIUS_FT (0.85). */
  radius?: number;
}
