import { getGroundHeight } from '../world/terrain';

/**
 * Keeps a driven vehicle on the terrain going downhill (shared by DrivableVehicles and
 * terrainTraversal.test.ts). The driving code sets horizontal velocity directly, so without
 * this a car crossing a crest at speed only falls at gravity's pace and flies off the slope.
 *
 * While the body is close to the ground ahead, its vertical speed is pulled down to the rate the
 * ground falls away along the heading. Climbing is left to the collider, and a real drop (more
 * than `reach` below the body) still falls freely.
 */
export function terrainFollowVelocityY(
  x: number,
  z: number,
  bodyY: number,
  yaw: number,
  speed: number,
  currentVy: number,
  halfLength: number
): number {
  const look = Math.max(1.5, halfLength);
  const fx = Math.sin(yaw) * Math.sign(speed || 1);
  const fz = Math.cos(yaw) * Math.sign(speed || 1);
  const hHere = getGroundHeight(x, z);
  const hAhead = getGroundHeight(x + fx * look, z + fz * look);
  const slope = (hAhead - hHere) / look;
  const groundRate = slope * Math.abs(speed);
  // A yaw-only box on a slope rests on its uphill corners: halfLength × slope above the centre
  const restY = hHere + Math.abs(slope) * halfLength;
  if (groundRate < 0 && currentVy > groundRate && bodyY - restY < 1.0) {
    return groundRate;
  }
  return currentVy;
}
