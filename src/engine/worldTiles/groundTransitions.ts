/**
 * Pure ground-transition rules for the 1 ft world tile layer (Lab Step 6; no three.js, no React).
 *
 * Precedence order (higher wins borders over lower):
 *   concrete (4) > paving (3) > dirt_path (2) > grass (1) > bare ground (0)
 *
 * For each filled ground tile:
 * - edgeMask (4-bit N/E/S/W): exposed edges where the cardinal neighbour has strictly lower priority.
 * - outerMask (4-bit NE/SE/SW/NW): outer corners where BOTH adjacent cardinal edges are exposed.
 * - innerMask (4-bit NE/SE/SW/NW): inner L-bend corners where BOTH adjacent cardinal neighbours have
 *   priority >= self, AND the diagonal neighbour has priority < self.
 * - Micro-height offsets: each priority tier lifts +0.004 ft above the one below, and transition trim
 *   adds +0.002 ft so borders/feathered skirts never z-fight against adjacent tiles or y = 0.
 */
import { WALL_E, WALL_N, WALL_S, WALL_W } from '../../types/worldTiles';

export const CORNER_NE = 1;
export const CORNER_SE = 2;
export const CORNER_SW = 4;
export const CORNER_NW = 8;

export type GroundTransitionPiece = 'edge' | 'outer' | 'inner';

export const groundPieceKey = (assetId: string, piece: GroundTransitionPiece) => `${assetId}#${piece}`;

/** Precedence table: higher-priority ground draws borders/edges over lower-priority ground or bare floor. */
export const GROUND_PRIORITY: Readonly<Record<string, number>> = {
  concrete: 4,
  paving: 3,
  dirt_path: 2,
  grass: 1,
};

/** Thickness of the 1×1 ft ground slab mesh (feet, matches groundSlab in tileMeshes.ts). */
export const GROUND_SLAB_THICKNESS_FT = 0.05;
/** Vertical separation (feet) between consecutive ground priority tiers (prevents coplanar z-fighting). */
export const GROUND_PRIORITY_STEP_FT = 0.004;
/** Extra micro-lift (feet) for border strips / corner caps above their own tile's base. */
export const GROUND_TRIM_LIFT_FT = 0.002;

export function groundPriorityOf(id: string | null | undefined): number {
  if (!id) return 0;
  return GROUND_PRIORITY[id] ?? 0;
}

/** Per-priority micro-lift (feet) above GROUND_LIFT_FT so higher-priority tiles never z-fight lower ones. */
export function groundPriorityLiftFt(id: string | null | undefined): number {
  const p = groundPriorityOf(id);
  return p > 0 ? (p - 1) * GROUND_PRIORITY_STEP_FT : 0;
}

/**
 * Exact top surface offset (feet) of any placed ground tile at world (x, z), or 0 on bare ground.
 * Used by BuilderController so avatar boots rest flush on top of grass/dirt/paving/concrete tiles
 * instead of sinking ~1 inch into them.
 */
export function groundSurfaceOffsetAt(
  world: { tileAt: (x: number, z: number) => { groundId: number } | null; registry: { byNumber: (n: number) => { id: string } | undefined } },
  x: number,
  z: number,
  baseLiftFt = 0.02
): number {
  const t = world.tileAt(x, z);
  if (!t?.groundId) return 0;
  const id = world.registry.byNumber(t.groundId)?.id;
  if (!id || groundPriorityOf(id) === 0) return 0;
  return baseLiftFt + groundPriorityLiftFt(id) + GROUND_SLAB_THICKNESS_FT;
}

/**
 * rotation.y that turns a +Z (south) edge piece to face each cardinal direction.
 * Matches WALL_ARM_ROT_Y in tileInstances.ts.
 */
export const GROUND_EDGE_ROT_Y: ReadonlyArray<readonly [number, number]> = [
  [WALL_N, Math.PI],
  [WALL_E, Math.PI / 2],
  [WALL_S, 0],
  [WALL_W, -Math.PI / 2],
];

/**
 * rotation.y that turns a +X/+Z (south-east) corner piece to each of the four corners.
 * Three.js rotation.y maps (+x, +z) → (x cosθ + z sinθ, −x sinθ + z cosθ):
 *   0       → (+, +) SE
 *   +π/2    → (+, −) NE
 *   π       → (−, −) NW
 *   −π/2    → (−, +) SW
 */
export const GROUND_CORNER_ROT_Y: ReadonlyArray<readonly [number, number]> = [
  [CORNER_SE, 0],
  [CORNER_NE, Math.PI / 2],
  [CORNER_NW, Math.PI],
  [CORNER_SW, -Math.PI / 2],
];

export type GroundIdAt = (ix: number, iz: number) => string | null;

export interface GroundTransitionInfo {
  id: string;
  priority: number;
  /** 4-bit N/E/S/W mask of exposed edges (neighbour priority < self). */
  edgeMask: number;
  /** 4-bit NE/SE/SW/NW mask of outer corners (both adjacent cardinal edges exposed). */
  outerMask: number;
  /** 4-bit NE/SE/SW/NW mask of inner L-bend corners (both adjacent edges covered, diagonal lower). */
  innerMask: number;
  /** Tile base lift above ground height (feet). */
  tileLiftFt: number;
  /** Trim (edge/corner) base lift above ground height (feet). */
  trimLiftFt: number;
}

/** Computes exposed edges, outer corners, inner corners and micro-height lifts for tile (ix, iz). */
export function computeGroundTransition(
  ix: number,
  iz: number,
  groundIdAt: GroundIdAt,
  baseLiftFt = 0.02
): GroundTransitionInfo | null {
  const id = groundIdAt(ix, iz);
  const p = groundPriorityOf(id);
  if (!id || p === 0) return null;

  const lower = (dx: number, dz: number) => groundPriorityOf(groundIdAt(ix + dx, iz + dz)) < p;

  const n = lower(0, -1);
  const e = lower(1, 0);
  const s = lower(0, 1);
  const w = lower(-1, 0);

  let edgeMask = 0;
  if (n) edgeMask |= WALL_N;
  if (e) edgeMask |= WALL_E;
  if (s) edgeMask |= WALL_S;
  if (w) edgeMask |= WALL_W;

  let outerMask = 0;
  if (n && e) outerMask |= CORNER_NE;
  if (s && e) outerMask |= CORNER_SE;
  if (s && w) outerMask |= CORNER_SW;
  if (n && w) outerMask |= CORNER_NW;

  let innerMask = 0;
  if (!n && !e && lower(1, -1)) innerMask |= CORNER_NE;
  if (!s && !e && lower(1, 1)) innerMask |= CORNER_SE;
  if (!s && !w && lower(-1, 1)) innerMask |= CORNER_SW;
  if (!n && !w && lower(-1, -1)) innerMask |= CORNER_NW;

  const tileLiftFt = baseLiftFt + groundPriorityLiftFt(id);
  const trimLiftFt = tileLiftFt + GROUND_TRIM_LIFT_FT;

  return { id, priority: p, edgeMask, outerMask, innerMask, tileLiftFt, trimLiftFt };
}

/** Human-readable bit summary for the Tile Lab panel (e.g. "N E · ·"). */
export function formatEdgeMask(mask: number): string {
  return [
    mask & WALL_N ? 'N' : '·',
    mask & WALL_E ? 'E' : '·',
    mask & WALL_S ? 'S' : '·',
    mask & WALL_W ? 'W' : '·',
  ].join(' ');
}

export function formatCornerMask(mask: number): string {
  const out: string[] = [];
  if (mask & CORNER_NE) out.push('NE');
  if (mask & CORNER_SE) out.push('SE');
  if (mask & CORNER_SW) out.push('SW');
  if (mask & CORNER_NW) out.push('NW');
  return out.length ? out.join(' ') : 'none';
}
