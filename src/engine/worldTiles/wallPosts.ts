/**
 * Wall auto-tiling roles and the post rule (pure: no three.js, no React).
 *
 * Every wall tile draws an arm toward each neighbour holding the same wall (its 4-bit mask), so rails and
 * wall sections always run through. Posts are sparser:
 *
 * - Anchors always get a post: a single tile, a run's end, a corner, a T and a cross.
 * - A straight tile gets a post on the world-aligned lattice (its along-run coordinate is a multiple of
 *   `postEvery`), so parallel fences line up with each other and with the 4 ft floor strips.
 * - ...unless the tile right next to it along the run is a corner, T or cross (a doubled post). An end cap
 *   1 ft away does not suppress it: the run keeps its regular lattice rhythm right up to the opening.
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
  // Both neighbours exist (the mask says so). A corner / T / cross next door already stands here; an end
  // cap does not, so the lattice post stays and the run's rhythm holds up to the opening.
  const joins = (m: number) => {
    const r = wallRole(m);
    return r === 'corner' || r === 'tee' || r === 'cross';
  };
  return !joins(n0) && !joins(n1);
}

const ARM_DIRS: ReadonlyArray<readonly [number, number, number]> = [
  [WALL_N, 0, -1],
  [WALL_E, 1, 0],
  [WALL_S, 0, 1],
  [WALL_W, -1, 0],
];

/**
 * Corner tiles that would join two runs of the same wall meeting only diagonally (an L whose corner tile
 * was skipped). Without it each run ends in its own end post, so the "corner" shows two posts side by
 * side. A corner qualifies only when it continues BOTH runs straight on: run A's end tile points its one
 * arm away from it, and the run B end tile beside it (at 90°) points its one arm away from it too. Lone
 * tiles (no arm) never join, so a deliberate diagonal row of single posts stays as it is.
 *
 * `near` is the tiles whose role may just have changed (a placed tile and its 4 neighbours). The caller
 * checks the corner tile is empty and placeable.
 */
export function diagonalCornerJoins(maskAt: WallMaskAt, near: ReadonlyArray<{ ix: number; iz: number }>): { ix: number; iz: number }[] {
  const out = new Map<string, { ix: number; iz: number }>();
  for (const t of near) {
    const m = maskAt(t.ix, t.iz);
    if (m < 0 || wallRole(m) !== 'end') continue;
    const arm = ARM_DIRS.find(([bit]) => (m & 15) === bit)!;
    // The tile that would continue this run past its end.
    const cx = t.ix - arm[1];
    const cz = t.iz - arm[2];
    if (maskAt(cx, cz) >= 0) continue;
    for (const [bit, dx, dz] of ARM_DIRS) {
      if (dx === arm[1] || dz === arm[2]) continue; // only the two directions at 90° to this run
      const m2 = maskAt(cx + dx, cz + dz);
      // The other run's end sits beside the corner and runs on away from it.
      if (m2 >= 0 && (m2 & 15) === bit) out.set(`${cx},${cz}`, { ix: cx, iz: cz });
    }
  }
  return [...out.values()];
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
