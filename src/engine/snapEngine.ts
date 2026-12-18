import { FurnitureItem, FurnitureType } from '../types/architecture';
import { TOWN_LAYOUT } from '../data/townLayout';

export interface SnapResult {
  x: number;
  z: number;
  rotationY: number;
  snapped: boolean;
  snapPoint?: [number, number];
  snapLabel?: string;
}

/**
 * Automatic Fit-Point / Magnetic Snap Engine.
 * Detects compatible connection sockets between:
 * - Driveway <-> Maple Street Road Curb (z = 23) & Front Sidewalk (z = 18)
 * - Picket / Wood Fence <-> Fence End-to-End (6' segments)
 * - Stone Walkway <-> Walkway End-to-End (6' segments), Front Sidewalk & Porch
 */
export function computeDrivewaySnap(
  rawX: number,
  rawZ: number,
  widthFt: number,
  lengthFt: number,
  rotationY: number
): SnapResult {
  let x = Math.round(rawX * 2) / 2;
  let z = Math.round(rawZ * 2) / 2;
  let snapped = false;
  let snapPoint: [number, number] | undefined;
  let snapLabel: string | undefined;

  const halfLen = lengthFt / 2;
  const frontEdgeZ = rawZ + halfLen;
  const curbZ = TOWN_LAYOUT.MAPLE_ST.northCurbZ;
  const sidewalkInnerZ = TOWN_LAYOUT.SIDEWALK.innerEdgeZ;

  // Fit Point 1: Flush with Maple Street North Curb (z = 34)
  if (Math.abs(frontEdgeZ - curbZ) < 3.2) {
    z = curbZ - halfLen;
    snapped = true;
    snapPoint = [x, curbZ];
    snapLabel = 'Snapped to Maple St Curb';
  }
  // Fit Point 2: Flush with Front Sidewalk inner edge (z = 29.5)
  else if (Math.abs(frontEdgeZ - sidewalkInnerZ) < 2.4) {
    z = sidewalkInnerZ - halfLen;
    snapped = true;
    snapPoint = [x, sidewalkInnerZ];
    snapLabel = 'Snapped to Front Sidewalk';
  }

  // Optional clean lateral snap to default driveway lanes (x = ±24)
  const laneX = TOWN_LAYOUT.DRIVEWAY_DEFAULT.x;
  if (Math.abs(rawX - laneX) < 1.8) {
    x = laneX;
  } else if (Math.abs(rawX + laneX) < 1.8) {
    x = -laneX;
  }

  return { x, z, rotationY, snapped, snapPoint, snapLabel };
}

export function computeObjectSnap(
  type: FurnitureType,
  rawX: number,
  rawZ: number,
  rotationY: number,
  existingFurniture: FurnitureItem[],
  excludeId?: string
): SnapResult {
  let x = Math.round(rawX * 2) / 2;
  let z = Math.round(rawZ * 2) / 2;
  let rot = rotationY;

  // === FENCE END-TO-END FIT POINTS (6' wide segments) ===
  if (type === 'picketfence' || type === 'fence') {
    const segLen = 6.0;
    let bestDist = 2.6;
    let bestMatch: SnapResult | null = null;

    for (const item of existingFurniture) {
      if (item.id === excludeId) continue;
      if (item.type !== 'picketfence' && item.type !== 'fence') continue;

      const cos = Math.cos(item.rotationY);
      const sin = Math.sin(item.rotationY);
      // Two candidate end-to-end continuation centers (±segLen along local X axis)
      for (const dir of [-1, 1]) {
        const cx = item.position[0] + cos * segLen * dir;
        const cz = item.position[2] - sin * segLen * dir;
        const d = Math.hypot(rawX - cx, rawZ - cz);
        if (d < bestDist) {
          bestDist = d;
          const jointX = item.position[0] + cos * (segLen / 2) * dir;
          const jointZ = item.position[2] - sin * (segLen / 2) * dir;
          bestMatch = {
            x: cx,
            z: cz,
            rotationY: item.rotationY,
            snapped: true,
            snapPoint: [jointX, jointZ],
            snapLabel: 'Snapped Fence End-to-End',
          };
        }
      }
    }

    if (bestMatch) return bestMatch;

    // Also snap fences cleanly along the Front Sidewalk inner edge (z = 29.1)
    const fenceSidewalkZ = TOWN_LAYOUT.SIDEWALK.innerEdgeZ - 0.4;
    if (Math.abs(rawZ - fenceSidewalkZ) < 2.0) {
      return {
        x,
        z: fenceSidewalkZ,
        rotationY: 0,
        snapped: true,
        snapPoint: [x, fenceSidewalkZ],
        snapLabel: 'Snapped Along Front Sidewalk',
      };
    }
  }

  // === STONE WALKWAY FIT POINTS (6' long segments along local Z) ===
  if (type === 'walkway') {
    const segLen = 6.0;
    let bestDist = 2.6;
    let bestMatch: SnapResult | null = null;

    for (const item of existingFurniture) {
      if (item.id === excludeId || item.type !== 'walkway') continue;
      const sin = Math.sin(item.rotationY);
      const cos = Math.cos(item.rotationY);
      for (const dir of [-1, 1]) {
        const cx = item.position[0] + sin * segLen * dir;
        const cz = item.position[2] + cos * segLen * dir;
        const d = Math.hypot(rawX - cx, rawZ - cz);
        if (d < bestDist) {
          bestDist = d;
          const jointX = item.position[0] + sin * (segLen / 2) * dir;
          const jointZ = item.position[2] + cos * (segLen / 2) * dir;
          bestMatch = {
            x: cx,
            z: cz,
            rotationY: item.rotationY,
            snapped: true,
            snapPoint: [jointX, jointZ],
            snapLabel: 'Snapped Walkway End-to-End',
          };
        }
      }
    }

    if (bestMatch) return bestMatch;

    // Snap walkway cleanly to Front Sidewalk inner edge (z = 29.5 -> center at z = 26.5)
    const walkwayCenterZ = TOWN_LAYOUT.SIDEWALK.innerEdgeZ - 3.0;
    if (Math.abs(rawZ - walkwayCenterZ) < 2.4) {
      return {
        x: Math.abs(rawX) < 1.5 ? 0 : x, // Center with front door if near x = 0!
        z: walkwayCenterZ,
        rotationY: 0,
        snapped: true,
        snapPoint: [Math.abs(rawX) < 1.5 ? 0 : x, TOWN_LAYOUT.SIDEWALK.innerEdgeZ],
        snapLabel: 'Snapped to Front Sidewalk',
      };
    }
  }

  return { x, z, rotationY: rot, snapped: false };
}
