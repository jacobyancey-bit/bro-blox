/**
 * One 32 × 32-tile chunk stored as flat typed arrays (struct of arrays), indexed by lz * 32 + lx.
 * Chunks are created lazily the first time something is written into them.
 */
export const CHUNK_TILES = 32;
export const CHUNK_AREA = CHUNK_TILES * CHUNK_TILES;

/** occupiedBy value for a tile no object covers. */
export const NO_ANCHOR = -1;

export class TileChunk {
  readonly ground = new Uint16Array(CHUNK_AREA);
  readonly wall = new Uint16Array(CHUNK_AREA);
  readonly wallMask = new Uint8Array(CHUNK_AREA);
  /** Object id, stored on the anchor tile only. */
  readonly object = new Uint16Array(CHUNK_AREA);
  /** Object rotation (0–3), stored on the anchor tile only. */
  readonly rotation = new Uint8Array(CHUNK_AREA);
  /** World-linear index of the covering object's anchor tile, or NO_ANCHOR. The anchor points to itself. */
  readonly occupiedBy = new Int32Array(CHUNK_AREA).fill(NO_ANCHOR);
  /** Top layer: stackable prop on a surface, or decor on a wall (asset id, 0 = none). */
  readonly top = new Uint16Array(CHUNK_AREA);
  /** Top layer rotation (0–3). */
  readonly topRotation = new Uint8Array(CHUNK_AREA);
  /** Wall state bits (WALL_FLAG_OPEN). */
  readonly wallFlags = new Uint8Array(CHUNK_AREA);
  /** Floor cover (rug) id and rotation, on the anchor tile only. */
  readonly cover = new Uint16Array(CHUNK_AREA);
  readonly coverRotation = new Uint8Array(CHUNK_AREA);
  /** World-linear index of the covering rug's anchor tile, or NO_ANCHOR. */
  readonly coverBy = new Int32Array(CHUNK_AREA).fill(NO_ANCHOR);

  constructor(
    readonly cx: number,
    readonly cz: number
  ) {}

  isEmpty(): boolean {
    for (let i = 0; i < CHUNK_AREA; i++) {
      if (this.ground[i] || this.wall[i] || this.top[i] || this.occupiedBy[i] !== NO_ANCHOR || this.coverBy[i] !== NO_ANCHOR) return false;
    }
    return true;
  }
}

export const localIndex = (lx: number, lz: number): number => lz * CHUNK_TILES + lx;

/** Chunk coordinate for a tile coordinate (works for negatives). */
export const chunkOf = (i: number): number => Math.floor(i / CHUNK_TILES);

export const chunkKey = (cx: number, cz: number): string => `${cx},${cz}`;
