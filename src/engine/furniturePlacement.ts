import { FurnitureItem, FurnitureType, HouseBlueprint, WallSegment } from '../types/architecture';
import { getFurnitureRule } from '../data/furnitureRules';
import { isPointInsideHouse } from './houseFootprint';
import { gridFootprint } from './gridCompliance';

const TWO_PI = Math.PI * 2;
const WALL_HALF_THICK_FT = 0.25;
const WALL_SNAP_DIST_FT = 1.5;
const DOOR_CLEARANCE_FT = 3.0;

const PORCH_DECK_Y_FT = 0.22;
const PORCH_DISALLOWED_TYPES = new Set<FurnitureType>([
  'barn',
  'silo',
  'windmill',
  'coop',
  'well',
  'mapletree',
  'birchtree',
  'sakuratree',
  'bamboo',
  'fence',
  'picketfence',
  'streetlight',
  'doublestreetlight',
  'stopsign',
  'yieldsign',
  'noparkingsign',
  'firehydrant',
  'horse',
  'cow',
  'zebra',
  'llama',
]);
const CURBSIDE_ALLOWED_TYPES = new Set<FurnitureType>([
  'mailbox',
  'trashbin',
  'firehydrant',
  'streetlight',
  'doublestreetlight',
  'stopsign',
  'yieldsign',
  'noparkingsign',
  'parkbench',
]);

function isOnFrontPorch(x: number, z: number, blueprint: HouseBlueprint): boolean {
  const f = blueprint.foundation;
  if (!f || !f.porchDepthFt || f.porchDepthFt <= 0) return false;
  const [cx, cz] = f.center;
  const halfW = f.widthFt / 2 + 0.2;
  const porchMinZ = cz + f.depthFt / 2;
  const porchMaxZ = porchMinZ + f.porchDepthFt;
  return x >= cx - halfW && x <= cx + halfW && z >= porchMinZ && z <= porchMaxZ;
}

export interface PlacementResult {
  position: [number, number, number];
  rotationY: number;
  valid: boolean;
  reason: string | null;
  warning: string | null;
  snappedWallLabel: string | null;
  snappedSurfaceLabel: string | null;
}

/** Wraps any radian angle cleanly into [0, 2π), snapping values near 2π back to 0. */
export function wrapAngle(rad: number): number {
  let a = rad % TWO_PI;
  if (a < 0) a += TWO_PI;
  if (a < 1e-4 || TWO_PI - a < 1e-4) return 0;
  return Number(a.toFixed(6));
}

/** Computes axis-aligned world half-extents [hx, hz] of a w × d footprint rotated by rotationY. */
export function getRotatedHalfExtents(w: number, d: number, rotationY: number): [number, number] {
  const c = Math.abs(Math.cos(rotationY));
  const s = Math.abs(Math.sin(rotationY));
  return [(w * c + d * s) / 2, (w * s + d * c) / 2];
}

/** Snaps center (x, z) so the footprint's minX/minZ edges land cleanly on the grid step (1' or 0.5'). */
export function snapEdgesToGrid(
  x: number,
  z: number,
  hx: number,
  hz: number,
  step: number
): [number, number] {
  const minX = x - hx;
  const minZ = z - hz;
  const snappedMinX = Math.round(minX / step) * step;
  const snappedMinZ = Math.round(minZ / step) * step;
  return [
    Number((snappedMinX + hx).toFixed(3)),
    Number((snappedMinZ + hz).toFixed(3)),
  ];
}

interface WallGeom {
  wall: WallSegment;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  len: number;
  tx: number;
  tz: number;
  /** Unit normal pointing INTO the house interior (toward house center) */
  inNx: number;
  inNz: number;
}

function getHouseCenter(blueprint: HouseBlueprint): [number, number] {
  return blueprint.foundation?.center ?? [0, 0];
}

function buildWallGeoms(blueprint: HouseBlueprint): WallGeom[] {
  const [hcX, hcZ] = getHouseCenter(blueprint);
  return blueprint.walls.map((wall) => {
    const [ax, az] = wall.start;
    const [bx, bz] = wall.end;
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.max(0.01, Math.hypot(dx, dz));
    const tx = dx / len;
    const tz = dz / len;
    let inNx = -tz;
    let inNz = tx;
    const mx = (ax + bx) / 2;
    const mz = (az + bz) / 2;
    // Flip normal so it points toward the house center (into the room)
    if (inNx * (hcX - mx) + inNz * (hcZ - mz) < 0) {
      inNx = -inNx;
      inNz = -inNz;
    }
    return { wall, ax, az, bx, bz, len, tx, tz, inNx, inNz };
  });
}

function projectOnWall(g: WallGeom, x: number, z: number): { along: number; signedDist: number; px: number; pz: number } {
  const rx = x - g.ax;
  const rz = z - g.az;
  const along = rx * g.tx + rz * g.tz;
  const signedDist = rx * g.inNx + rz * g.inNz;
  const clamped = Math.max(0, Math.min(g.len, along));
  return {
    along,
    signedDist,
    px: g.ax + g.tx * clamped,
    pz: g.az + g.tz * clamped,
  };
}

/** RotationY so a piece whose local front is `+z` faces direction (nx, nz). */
function rotationFacing(nx: number, nz: number): number {
  return wrapAngle(Math.atan2(nx, nz));
}

function aabbOverlaps(
  ax: number,
  az: number,
  ahx: number,
  ahz: number,
  bx: number,
  bz: number,
  bhx: number,
  bhz: number,
  eps = 0.08
): boolean {
  return Math.abs(ax - bx) < ahx + bhx - eps && Math.abs(az - bz) < ahz + bhz - eps;
}

/**
 * Evaluates a candidate furniture placement against every placement rule:
 * grid edge snap, wall/window/ceiling/surface mounts, wall-backed auto-turn & corner clamping,
 * indoor/outdoor zone, ceiling height, wall crossing, 3' doorway clearance, and overlaps.
 */
export function evaluateFurniturePlacement(params: {
  type: FurnitureType;
  rawX: number;
  rawZ: number;
  rotationY: number;
  blueprint: HouseBlueprint;
  driveway?: { x: number; z: number; widthFt: number; lengthFt: number };
  fineSnap?: boolean;
  ignoreId?: string;
  /**
   * Floor/rug items only: judge the item exactly at (rawX, rawZ) with its given rotation. Skips grid
   * snapping, the pull toward a nearby wall and corner clamping; only the validity checks run.
   * Used by Snap-to-grid to check a candidate spot without the engine moving it.
   */
  exactSpot?: boolean;
}): PlacementResult {
  const { type, rawX, rawZ, blueprint, fineSnap = false, ignoreId, exactSpot = false } = params;
  const driveway = params.driveway ?? { x: 24, z: 24, widthFt: 14, lengthFt: 14 };
  const rule = getFurnitureRule(type);
  const [fw, fd, fh] = gridFootprint(rule.footprint, rule.mount);
  // Compact items (<= 2'×2') and wall/surface accents automatically get 0.5' fine placement!
  const isCompact = fw <= 2.0 && fd <= 2.0;
  const step = fineSnap || isCompact || rule.mount === 'wall' || rule.mount === 'surface' ? 0.5 : 1.0;
  const wallGeoms = buildWallGeoms(blueprint);

  let x = rawX;
  let y = 0;
  let z = rawZ;
  let rot = wrapAngle(params.rotationY);
  let snappedWallLabel: string | null = null;
  let snappedSurfaceLabel: string | null = null;
  let warning: string | null = null;

  // === 1. SPECIAL MOUNTS: WINDOW (curtains) ===
  if (rule.mount === 'window') {
    let bestWin: { g: WallGeom; op: WallSegment['openings'][number]; dist: number } | null = null;
    for (const g of wallGeoms) {
      for (const op of g.wall.openings) {
        if (op.type !== 'window') continue;
        const cx = g.ax + g.tx * (op.offsetFt + op.widthFt / 2);
        const cz = g.az + g.tz * (op.offsetFt + op.widthFt / 2);
        const d = Math.hypot(rawX - cx, rawZ - cz);
        if (!bestWin || d < bestWin.dist) {
          bestWin = { g, op, dist: d };
        }
      }
    }
    if (!bestWin) {
      return {
        position: [rawX, rule.mountHeightFt ?? 2.4, rawZ],
        rotationY: rot,
        valid: false,
        reason: 'Needs a window to hang curtains',
        warning: null,
        snappedWallLabel: null,
        snappedSurfaceLabel: null,
      };
    }
    const { g, op } = bestWin;
    const midAlong = op.offsetFt + op.widthFt / 2;
    const offsetIn = WALL_HALF_THICK_FT + fd / 2 + 0.04;
    x = Number((g.ax + g.tx * midAlong + g.inNx * offsetIn).toFixed(3));
    z = Number((g.az + g.tz * midAlong + g.inNz * offsetIn).toFixed(3));
    y = op.sillHeightFt;
    rot = rotationFacing(g.inNx, g.inNz);
    return {
      position: [x, y, z],
      rotationY: rot,
      valid: true,
      reason: null,
      warning: null,
      snappedWallLabel: `${g.wall.label} Window`,
      snappedSurfaceLabel: null,
    };
  }

  // === 2. SPECIAL MOUNTS: WALL (mirror) ===
  if (rule.mount === 'wall') {
    let bestWall: { g: WallGeom; along: number; dist: number } | null = null;
    for (const g of wallGeoms) {
      const p = projectOnWall(g, rawX, rawZ);
      const dist = Math.hypot(rawX - p.px, rawZ - p.pz);
      if (!bestWall || dist < bestWall.dist) {
        bestWall = { g, along: p.along, dist };
      }
    }
    if (!bestWall) {
      return {
        position: [rawX, rule.mountHeightFt ?? 3.2, rawZ],
        rotationY: rot,
        valid: false,
        reason: 'Needs a wall to hang on',
        warning: null,
        snappedWallLabel: null,
        snappedSurfaceLabel: null,
      };
    }
    const { g } = bestWall;
    const minAlong = fw / 2 + WALL_HALF_THICK_FT + 0.1;
    const maxAlong = Math.max(minAlong, g.len - fw / 2 - WALL_HALF_THICK_FT - 0.1);
    const clampedAlong = Math.max(minAlong, Math.min(maxAlong, Math.round(bestWall.along / 0.5) * 0.5));
    const offsetIn = WALL_HALF_THICK_FT + fd / 2 + 0.03;
    x = Number((g.ax + g.tx * clampedAlong + g.inNx * offsetIn).toFixed(3));
    z = Number((g.az + g.tz * clampedAlong + g.inNz * offsetIn).toFixed(3));
    y = rule.mountHeightFt ?? 3.2;
    rot = rotationFacing(g.inNx, g.inNz);

    // Check overlap ONLY against other wall-mounted items at similar height
    for (const other of blueprint.furniture) {
      if (ignoreId && other.id === ignoreId) continue;
      const otherRule = getFurnitureRule(other.type);
      if (otherRule.mount !== 'wall') continue;
      const horizDist = Math.hypot(x - other.position[0], z - other.position[2]);
      const vertDist = Math.abs(y - other.position[1]);
      if (horizDist < (fw + otherRule.footprint[0]) / 2 - 0.08 && vertDist < (fh + otherRule.footprint[2]) / 2 - 0.08) {
        return {
          position: [x, y, z],
          rotationY: rot,
          valid: false,
          reason: 'Overlaps another wall fixture',
          warning: null,
          snappedWallLabel: g.wall.label,
          snappedSurfaceLabel: null,
        };
      }
    }

    return {
      position: [x, y, z],
      rotationY: rot,
      valid: true,
      reason: null,
      warning: null,
      snappedWallLabel: g.wall.label,
      snappedSurfaceLabel: null,
    };
  }

  // === 3. SPECIAL MOUNTS: SURFACE (food & tabletop items) ===
  if (rule.mount === 'surface') {
    let surfaceHost: { item: FurnitureItem; topY: number; dist: number } | null = null;
    for (const other of blueprint.furniture) {
      if (ignoreId && other.id === ignoreId) continue;
      const otherRule = getFurnitureRule(other.type);
      if (!otherRule.topHeight) continue;
      const [ohx, ohz] = getRotatedHalfExtents(otherRule.footprint[0], otherRule.footprint[1], other.rotationY);
      if (
        Math.abs(rawX - other.position[0]) <= ohx + 0.45 &&
        Math.abs(rawZ - other.position[2]) <= ohz + 0.45
      ) {
        const dist = Math.hypot(rawX - other.position[0], rawZ - other.position[2]);
        if (!surfaceHost || dist < surfaceHost.dist) {
          surfaceHost = { item: other, topY: other.position[1] + otherRule.topHeight, dist };
        }
      }
    }
    if (!surfaceHost) {
      const [hx0, hz0] = getRotatedHalfExtents(fw, fd, rot);
      const [sx, sz] = snapEdgesToGrid(rawX, rawZ, hx0, hz0, step);
      return {
        position: [sx, 0, sz],
        rotationY: rot,
        valid: false,
        reason: 'Place on a table or counter',
        warning: null,
        snappedWallLabel: null,
        snappedSurfaceLabel: null,
      };
    }
    const hostRule = getFurnitureRule(surfaceHost.item.type);
    const [ohx, ohz] = getRotatedHalfExtents(hostRule.footprint[0], hostRule.footprint[1], surfaceHost.item.rotationY);
    const clampedX = Math.max(
      surfaceHost.item.position[0] - Math.max(0, ohx - fw / 2),
      Math.min(surfaceHost.item.position[0] + Math.max(0, ohx - fw / 2), Math.round(rawX * 2) / 2)
    );
    const clampedZ = Math.max(
      surfaceHost.item.position[2] - Math.max(0, ohz - fd / 2),
      Math.min(surfaceHost.item.position[2] + Math.max(0, ohz - fd / 2), Math.round(rawZ * 2) / 2)
    );
    return {
      position: [Number(clampedX.toFixed(3)), Number(surfaceHost.topY.toFixed(3)), Number(clampedZ.toFixed(3))],
      rotationY: rot,
      valid: true,
      reason: null,
      warning: null,
      snappedWallLabel: null,
      snappedSurfaceLabel: surfaceHost.item.type,
    };
  }

  // === 4. SPECIAL MOUNTS: CEILING (chandelier) ===
  if (rule.mount === 'ceiling') {
    const [hx, hz] = getRotatedHalfExtents(fw, fd, rot);
    [x, z] = snapEdgesToGrid(rawX, rawZ, hx, hz, step);
    y = rule.mountHeightFt ?? 5.8;
    const inside = isPointInsideHouse(x, z, blueprint);
    return {
      position: [x, y, z],
      rotationY: rot,
      valid: inside,
      reason: inside ? null : 'Ceiling item — place indoors',
      warning: null,
      snappedWallLabel: null,
      snappedSurfaceLabel: null,
    };
  }

  // === 5. FLOOR & RUG ITEMS: GRID SNAP + WALL-BACKED AUTO-TURN + FENCE/WALKWAY SNAP + CORNER CLAMPING ===
  const insideRaw = isPointInsideHouse(rawX, rawZ, blueprint);

  // Fence-to-fence & walkway-to-walkway magnetic end-to-end snapping outdoors
  if (!exactSpot && !insideRaw && (type === 'fence' || type === 'picketfence' || type === 'walkway')) {
    const snapSpan = type === 'walkway' ? 4.0 : 6.0;
    let bestSnap: { x: number; z: number; rot: number; dist: number; label: string } | null = null;
    for (const other of blueprint.furniture) {
      if (ignoreId && other.id === ignoreId) continue;
      if (other.type !== type) continue;
      const cos = Math.cos(other.rotationY);
      const sin = Math.sin(other.rotationY);
      const dirs: [number, number][] =
        type === 'walkway'
          ? [
              [cos, -sin],
              [-cos, sin],
              [sin, cos],
              [-sin, -cos],
            ]
          : [
              [cos, -sin],
              [-cos, sin],
            ];
      for (const [dx, dz] of dirs) {
        const cx = other.position[0] + dx * snapSpan;
        const cz = other.position[2] + dz * snapSpan;
        const d = Math.hypot(rawX - cx, rawZ - cz);
        if (d < 2.2 && (!bestSnap || d < bestSnap.dist)) {
          bestSnap = {
            x: Number(cx.toFixed(3)),
            z: Number(cz.toFixed(3)),
            rot: wrapAngle(other.rotationY),
            dist: d,
            label: type === 'walkway' ? 'Walkway' : 'Fence',
          };
        }
      }
    }
    if (bestSnap) {
      x = bestSnap.x;
      z = bestSnap.z;
      rot = bestSnap.rot;
      snappedWallLabel = bestSnap.label;
    }
  }

  // Check if a wall-backed indoor item is within WALL_SNAP_DIST_FT of any wall
  let snappedWallGeom: WallGeom | null = null;
  if (!exactSpot && rule.wallBacked && insideRaw) {
    let bestDist = WALL_SNAP_DIST_FT;
    for (const g of wallGeoms) {
      const p = projectOnWall(g, rawX, rawZ);
      if (p.along < -0.5 || p.along > g.len + 0.5) continue;
      // Only snap when cursor is on the interior side of the wall
      if (p.signedDist < -0.25) continue;
      const distFromInnerFace = Math.abs(p.signedDist - WALL_HALF_THICK_FT - fd / 2);
      const distToWall = Math.abs(p.signedDist - WALL_HALF_THICK_FT);
      if (distToWall <= WALL_SNAP_DIST_FT + fd / 2 && distFromInnerFace < bestDist + fd / 2) {
        if (distToWall <= bestDist + fd / 2) {
          bestDist = Math.min(bestDist, distToWall);
          snappedWallGeom = g;
        }
      }
    }
    if (snappedWallGeom) {
      rot = rotationFacing(snappedWallGeom.inNx, snappedWallGeom.inNz);
      snappedWallLabel = snappedWallGeom.wall.label;
    }
  }

  const [hx, hz] = getRotatedHalfExtents(fw, fd, rot);
  if (!snappedWallLabel && !exactSpot) {
    [x, z] = snapEdgesToGrid(rawX, rawZ, hx, hz, step);
  }

  // Flush-snap back to the primary wall
  if (snappedWallGeom) {
    const g = snappedWallGeom;
    const p = projectOnWall(g, x, z);
    // Flush uses the model's REAL depth (not the 1/2'-rounded grid box) so its back touches the wall
    const [rhx, rhz] = getRotatedHalfExtents(rule.footprint[0], rule.footprint[1], rot);
    const halfDepthAlongNormal = Math.abs(g.inNx) * rhx + Math.abs(g.inNz) * rhz;
    const desiredDist = WALL_HALF_THICK_FT + halfDepthAlongNormal + 0.04;
    const push = desiredDist - p.signedDist;
    x = Number((x + g.inNx * push).toFixed(3));
    z = Number((z + g.inNz * push).toFixed(3));
  }

  // Corner clamping on ALL walls when inside the house so nothing pokes through either wall in corners!
  if (insideRaw && !exactSpot) {
    for (let pass = 0; pass < 2; pass++) {
      for (const g of wallGeoms) {
        if (!g.wall.isExterior) continue;
        const p = projectOnWall(g, x, z);
        if (p.along < -hx - hz - 1 || p.along > g.len + hx + hz + 1) continue;
        const halfAlongNormal = Math.abs(g.inNx) * hx + Math.abs(g.inNz) * hz;
        const minSigned = WALL_HALF_THICK_FT + halfAlongNormal + 0.04;
        if (p.signedDist < minSigned && p.signedDist > -2.5) {
          const push = minSigned - p.signedDist;
          x = Number((x + g.inNx * push).toFixed(3));
          z = Number((z + g.inNz * push).toFixed(3));
        }
      }
    }
  }

  // === 6. VALIDITY CHECKS ===
  const inside = isPointInsideHouse(x, z, blueprint);
  const onPorch = !inside && isOnFrontPorch(x, z, blueprint);

  // Lift items cleanly onto the wooden front porch deck!
  if (onPorch) {
    if (PORCH_DISALLOWED_TYPES.has(type)) {
      return {
        position: [x, PORCH_DECK_Y_FT, z],
        rotationY: rot,
        valid: false,
        reason: 'Too large for the front porch — place on the lawn',
        warning: null,
        snappedWallLabel,
        snappedSurfaceLabel,
      };
    }
    y = PORCH_DECK_Y_FT;
  }

  // 6a. Zone check (indoor vs outdoor)
  if (rule.zone === 'outdoor' && inside) {
    return {
      position: [x, y, z],
      rotationY: rot,
      valid: false,
      reason: 'Outdoor only — place in the yard',
      warning: null,
      snappedWallLabel,
      snappedSurfaceLabel,
    };
  }
  if (rule.zone === 'indoor' && !inside && !onPorch) {
    return {
      position: [x, y, z],
      rotationY: rot,
      valid: false,
      reason: 'Indoor item — place inside the house',
      warning: null,
      snappedWallLabel,
      snappedSurfaceLabel,
    };
  }

  // 6b. Lot bounds & driveway / front walkway / sidewalk clearance outdoors
  if (!inside && !onPorch) {
    const isCurbsideProp = CURBSIDE_ALLOWED_TYPES.has(type);
    if (Math.abs(x) > 37 || z < -30 || z > (isCurbsideProp ? 34.5 : 29.5)) {
      return {
        position: [x, y, z],
        rotationY: rot,
        valid: false,
        reason: z > 29.5 ? 'Keep the sidewalk & street clear' : 'Outside your home lot',
        warning: null,
        snappedWallLabel,
        snappedSurfaceLabel,
      };
    }

    // Keep concrete driveway clear for vehicles!
    if (
      rule.mount === 'floor' &&
      aabbOverlaps(x, z, hx, hz, driveway.x, driveway.z, driveway.widthFt / 2, driveway.lengthFt / 2, 0.15)
    ) {
      return {
        position: [x, y, z],
        rotationY: rot,
        valid: false,
        reason: 'Keep the driveway clear for vehicles',
        warning: null,
        snappedWallLabel,
        snappedSurfaceLabel,
      };
    }

    // Keep the centered front concrete walkway clear (except stepping stones)
    if (
      rule.mount === 'floor' &&
      aabbOverlaps(x, z, hx, hz, 0, 21.5, 2.2, 8.5, 0.15)
    ) {
      return {
        position: [x, y, z],
        rotationY: rot,
        valid: false,
        reason: 'Keep the front walkway clear',
        warning: null,
        snappedWallLabel,
        snappedSurfaceLabel,
      };
    }
  }

  // 6c. Ceiling height check indoors
  const ceilingH = blueprint.walls[0]?.heightFt ?? 8;
  if (inside && fh > ceilingH) {
    return {
      position: [x, y, z],
      rotationY: rot,
      valid: false,
      reason: `Too tall (${fh.toFixed(1)}') for ${ceilingH}' ceiling`,
      warning: null,
      snappedWallLabel,
      snappedSurfaceLabel,
    };
  }

  // 6d. Wall crossing check (ensure all 4 corners stay on the same side of exterior walls)
  if (inside) {
    for (const g of wallGeoms) {
      if (!g.wall.isExterior) continue;
      const p = projectOnWall(g, x, z);
      const halfAlongNormal = Math.abs(g.inNx) * hx + Math.abs(g.inNz) * hz;
      if (p.signedDist < WALL_HALF_THICK_FT + halfAlongNormal - 0.05) {
        return {
          position: [x, y, z],
          rotationY: rot,
          valid: false,
          reason: 'Clips through a wall',
          warning: null,
          snappedWallLabel,
          snappedSurfaceLabel,
        };
      }
    }
  }

  // 6e. Doorway 3 ft clear zone check (rugs allowed under doors; solid floor furniture blocked)
  if (rule.mount === 'floor') {
    for (const g of wallGeoms) {
      for (const op of g.wall.openings) {
        if (op.type !== 'door') continue;
        const doorMidAlong = op.offsetFt + op.widthFt / 2;
        const doorCx = g.ax + g.tx * doorMidAlong;
        const doorCz = g.az + g.tz * doorMidAlong;
        // Check interior 3' clear zone in front of the doorway
        const zoneCx = doorCx + g.inNx * (DOOR_CLEARANCE_FT / 2 + WALL_HALF_THICK_FT);
        const zoneCz = doorCz + g.inNz * (DOOR_CLEARANCE_FT / 2 + WALL_HALF_THICK_FT);
        const zoneHx = Math.abs(g.tx) * (op.widthFt / 2) + Math.abs(g.inNx) * (DOOR_CLEARANCE_FT / 2);
        const zoneHz = Math.abs(g.tz) * (op.widthFt / 2) + Math.abs(g.inNz) * (DOOR_CLEARANCE_FT / 2);
        if (aabbOverlaps(x, z, hx, hz, zoneCx, zoneCz, zoneHx, zoneHz, 0.05)) {
          return {
            position: [x, y, z],
            rotationY: rot,
            valid: false,
            reason: "Blocks doorway — keep 3' clear",
            warning: null,
            snappedWallLabel,
            snappedSurfaceLabel,
          };
        }
      }
    }
  }

  // 6f. Furniture overlap check (rugs may sit under furniture; surface items sit on topHeight)
  if (rule.mount === 'floor') {
    for (const other of blueprint.furniture) {
      if (ignoreId && other.id === ignoreId) continue;
      const otherRule = getFurnitureRule(other.type);
      if (otherRule.mount !== 'floor') continue;
      const [ohx, ohz] = getRotatedHalfExtents(otherRule.footprint[0], otherRule.footprint[1], other.rotationY);
      if (aabbOverlaps(x, z, hx, hz, other.position[0], other.position[2], ohx, ohz)) {
        return {
          position: [x, y, z],
          rotationY: rot,
          valid: false,
          reason: 'Overlaps another piece',
          warning: null,
          snappedWallLabel,
          snappedSurfaceLabel,
        };
      }
    }
  }

  // 6g. Non-blocking warning if a tall wall-backed piece covers a window
  if (snappedWallGeom && fh > 3.1) {
    const p = projectOnWall(snappedWallGeom, x, z);
    const halfAlongWall = Math.abs(snappedWallGeom.tx) * hx + Math.abs(snappedWallGeom.tz) * hz;
    for (const op of snappedWallGeom.wall.openings) {
      if (op.type !== 'window') continue;
      if (fh > op.sillHeightFt + 0.15) {
        const pieceMin = p.along - halfAlongWall;
        const pieceMax = p.along + halfAlongWall;
        const winMin = op.offsetFt;
        const winMax = op.offsetFt + op.widthFt;
        if (pieceMax > winMin + 0.2 && pieceMin < winMax - 0.2) {
          warning = 'Covers part of a window';
          break;
        }
      }
    }
  }

  return {
    position: [x, y, z],
    rotationY: rot,
    valid: true,
    reason: null,
    warning,
    snappedWallLabel,
    snappedSurfaceLabel,
  };
}

/**
 * Audits an existing saved blueprint's placed furniture and returns any pieces that
 * violate current placement rules (e.g. legacy overlaps or doorway blocks from older saves).
 */
export function findFurnitureLayoutIssues(
  blueprint: HouseBlueprint
): { id: string; type: FurnitureType; reason: string }[] {
  const issues: { id: string; type: FurnitureType; reason: string }[] = [];
  for (const item of blueprint.furniture) {
    if (item.customGlbUrl) continue;
    const res = evaluateFurniturePlacement({
      type: item.type,
      rawX: item.position[0],
      rawZ: item.position[2],
      rotationY: item.rotationY,
      blueprint,
      fineSnap: true,
      ignoreId: item.id,
    });
    if (!res.valid && res.reason) {
      issues.push({ id: item.id, type: item.type, reason: res.reason });
    }
  }
  return issues;
}
