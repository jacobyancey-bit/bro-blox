/**
 * Wall auto-tiling roles and the post rule (pure: no three.js, no React).
 *
 * Every wall tile draws an arm toward each neighbour holding the same wall (its 4-bit mask), so rails and
 * wall sections always run through. Posts are sparser:
 *
 * - Anchors always get a post: a single tile, a run's end, a corner, a T and a cross.
 * - A straight tile gets a post on the world-aligned lattice (its along-run coordinate is a multiple of
 *   `postEvery`), so parallel fences line up with each other and with the 4 ft floor strips.
 * - ...unless the tile right next to it along the run is an anchor (that would make a doubled post).
 * - postEvery 0: anchors only (a hedge reads as one smooth block); postEvery 1: every tile.
 *
 * The rule only looks at a tile and its two along-run neighbours, so extending a fence never moves the
 * posts further down the line. Gaps between posts are 2 to 5 ft (4 ft along the lattice).
 */
import { WALL_E, WALL_N, WALL_S, WALL_W, type WallMask } from '../../types/worldTiles';

export type WallRole = 'single' | 'end' | 'straight' | 'corner' | 'tee' | 'cross';

const NS = WALL_N | WALL_S;
const EW = WALL_E | WALL_W;

function bits(mask: WallMask): number {
  let n = 0;
  for (let m = mask & 15; m; m &= m - 1) n++;
  return n;
}

/** What a wall tile is, from its mask. */
export function wallRole(mask: WallMask): WallRole {
  const n = bits(mask);
  if (n === 0) return 'single';
  if (n === 1) return 'end';
  if (n === 3) return 'tee';
  if (n === 4) return 'cross';
  return (mask & 15) === NS || (mask & 15) === EW ? 'straight' : 'corner';
}

/** Mask of the same wall at (ix, iz), or -1 when that tile holds no such wall. */
export type WallMaskAt = (ix: number, iz: number) => number;

/**
 * Whether the wall tile at (ix, iz) gets a post. postEvery 1 gives every tile a post, 0 (or less) only
 * the anchors. Negative coordinates work: the lattice is ..., -4, 0, 4, ...
 */
export function wallHasPost(ix: number, iz: number, maskAt: WallMaskAt, postEvery: number): boolean {
  const mask = maskAt(ix, iz);
  if (mask < 0) return false;
  if (postEvery === 1 || wallRole(mask) !== 'straight') return true;
  if (postEvery <= 0) return false;
  const alongX = (mask & 15) === EW;
  const a = alongX ? ix : iz;
  if (((a % postEvery) + postEvery) % postEvery !== 0) return false;
  const [n0, n1] = alongX
    ? [maskAt(ix - 1, iz), maskAt(ix + 1, iz)]
    : [maskAt(ix, iz - 1), maskAt(ix, iz + 1)];
  // Both neighbours exist (the mask says so); an anchor next door already stands here.
  return wallRole(n0) === 'straight' && wallRole(n1) === 'straight';
}

/** Short label for HUDs: which neighbours, e.g. "N·E·–·–". */
export function wallMaskLabel(mask: WallMask): string {
  return [
    mask & WALL_N ? 'N' : '–',
    mask & WALL_E ? 'E' : '–',
    mask & WALL_S ? 'S' : '–',
    mask & WALL_W ? 'W' : '–',
  ].join('·');
}
