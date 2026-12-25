import { WallSegment } from '../types/architecture';
import { REAL_TERRAIN_AREA } from '../world/heightmapFormat';
import { TERRAIN_HALF } from '../world/terrain';
import { TOWN_LAYOUT } from '../data/townLayout';
import { ACTIVE_WORLD_SQUARES, HOME_SQUARE_INCLUDED, IS_SQUARE_MODE, SQUARE_STREAM_ACTIVE, clampToSquares } from '../world/worldSquare';
import { DOWNTOWN_ACTIVE, DOWNTOWN_BOUNDS } from './downtown/flag';
import { STREAM_LIMIT_CORNERS } from '../world/squareStream';

export interface CollisionResult {
  x: number;
  z: number;
}

/**
 * Resolves a circular player footprint (radius in feet) against all house walls,
 * allowing smooth passage through open doorways while blocking solid wall segments
 * and closed doors.
 */
export function resolvePlayerWallCollision(
  nextX: number,
  nextZ: number,
  radiusFt: number,
  walls: WallSegment[],
  closedDoorIds: Record<string, boolean>
): CollisionResult {
  let px = nextX;
  let pz = nextZ;

  // Run 2 iterations to handle corners cleanly
  for (let iter = 0; iter < 2; iter++) {
    for (const wall of walls) {
      // Skip walls that have been stripped of framing AND drywall
      if (!wall.layers.hasFraming && !wall.layers.drywallPanels.some(Boolean)) continue;

      const x1 = wall.start[0];
      const z1 = wall.start[1];
      const x2 = wall.end[0];
      const z2 = wall.end[1];
      const dx = x2 - x1;
      const dz = z2 - z1;
      const lenSq = dx * dx + dz * dz;
      if (lenSq < 0.01) continue;
      const len = Math.sqrt(lenSq);

      // Project player onto wall line segment
      const tRaw = ((px - x1) * dx + (pz - z1) * dz) / lenSq;
      const t = Math.max(0, Math.min(1, tRaw));
      const closestX = x1 + t * dx;
      const closestZ = z1 + t * dz;

      const distAlong = t * len;

      // Check if player is aligned with an OPEN doorway
      const inOpenDoorway = wall.openings.some((op) => {
        if (op.type !== 'door') return false;
        if (closedDoorIds[op.id]) return false; // Closed door blocks passage!
        const margin = 0.35;
        return distAlong > op.offsetFt + margin && distAlong < op.offsetFt + op.widthFt - margin;
      });

      if (inOpenDoorway) continue;

      const offX = px - closestX;
      const offZ = pz - closestZ;
      const distSq = offX * offX + offZ * offZ;
      const minDist = radiusFt + 0.25; // half wall thickness + player radius

      if (distSq < minDist * minDist) {
        const dist = Math.sqrt(distSq);
        if (dist > 0.0001) {
          const push = minDist - dist;
          px += (offX / dist) * push;
          pz += (offZ / dist) * push;
        } else {
          // Exact overlap fallback: push along wall normal
          px += (-dz / len) * minDist;
          pz += (dx / len) * minDist;
        }
      }
    }
  }

  // Resolve against the 3× Home Lot cedar perimeter fence (only when home square (0,0) is mounted)
  if (HOME_SQUARE_INCLUDED) {
    const fence = TOWN_LAYOUT.LOT_FENCE;
    const fenceSegs: [number, number, number, number][] = [
      [fence.westX, fence.backZ, fence.eastX, fence.backZ],
      [fence.westX, fence.backZ, fence.westX, fence.frontEndZ],
      [fence.eastX, fence.backZ, fence.eastX, fence.frontEndZ],
    ];
    const fenceMinDist = radiusFt + 0.35;
    for (const [x1, z1, x2, z2] of fenceSegs) {
      const dx = x2 - x1;
      const dz = z2 - z1;
      const lenSq = dx * dx + dz * dz;
      const t = Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / lenSq));
      const cx = x1 + t * dx;
      const cz = z1 + t * dz;
      const ox = px - cx;
      const oz = pz - cz;
      const dSq = ox * ox + oz * oz;
      if (dSq < fenceMinDist * fenceMinDist) {
        const d = Math.sqrt(dSq);
        if (d > 0.0001) {
          const push = fenceMinDist - d;
          px += (ox / d) * push;
          pz += (oz / d) * push;
        }
      }
    }
  }

  // Clamp to active ?square= bounds (single square or streamed strip), else full neighborhood perimeter
  if (IS_SQUARE_MODE) {
    // Stream mode: the 3 × 3 window recentres on her as she walks (and after warps), so the only hard
    // edge is the stream limit; single-square mode: that square.
    const squares = SQUARE_STREAM_ACTIVE ? STREAM_LIMIT_CORNERS : ACTIVE_WORLD_SQUARES;
    const clamped = clampToSquares(px, pz, squares, radiusFt);
    px = clamped.x;
    pz = clamped.z;
  } else if (DOWNTOWN_ACTIVE) {
    const b = DOWNTOWN_BOUNDS;
    px = Math.max(b.minX, Math.min(b.maxX, px));
    pz = Math.max(b.minZ, Math.min(b.maxZ, pz));
  } else if (REAL_TERRAIN_AREA) {
    // ?map=<area>: real terrain covers the whole 3,200 ft heightmap; the edge of the data is the edge of the world
    const lim = TERRAIN_HALF - 10;
    px = Math.max(-lim, Math.min(lim, px));
    pz = Math.max(-lim, Math.min(lim, pz));
  } else {
    px = Math.max(TOWN_LAYOUT.WORLD_BOUNDS.minX, Math.min(TOWN_LAYOUT.WORLD_BOUNDS.maxX, px));
    pz = Math.max(TOWN_LAYOUT.WORLD_BOUNDS.minZ, Math.min(TOWN_LAYOUT.WORLD_BOUNDS.maxZ, pz));
  }

  return { x: px, z: pz };
}

/** Finds the nearest door within `maxDistFt` of the player for pressing [E] to open/close */
export function findNearestDoor(
  px: number,
  pz: number,
  walls: WallSegment[],
  maxDistFt = 6.5
): { wallId: string; openingId: string; dist: number } | null {
  let best: { wallId: string; openingId: string; dist: number } | null = null;

  for (const wall of walls) {
    const dx = wall.end[0] - wall.start[0];
    const dz = wall.end[1] - wall.start[1];
    const len = Math.hypot(dx, dz);
    if (len < 0.1) continue;

    for (const op of wall.openings) {
      if (op.type !== 'door') continue;
      const t = (op.offsetFt + op.widthFt / 2) / len;
      const doorX = wall.start[0] + dx * t;
      const doorZ = wall.start[1] + dz * t;
      const dist = Math.hypot(px - doorX, pz - doorZ);
      if (dist <= maxDistFt && (!best || dist < best.dist)) {
        best = { wallId: wall.id, openingId: op.id, dist };
      }
    }
  }

  return best;
}
