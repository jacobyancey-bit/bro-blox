import { damp } from './cameraHandoff';

/**
 * Third-Person Spring-Arm Camera Distance Solver.
 * Pulls in rapidly when an obstacle/wall sits between the avatar and camera,
 * then eases back out smoothly once clear to eliminate doorway jitter.
 */
export function solveSpringArmDistance(
  currentDist: number,
  desiredDist: number,
  hitDist: number | null,
  wallPadding: number,
  minDist: number,
  dt: number
): number {
  const safeTarget =
    hitDist !== null
      ? Math.max(minDist, Math.min(desiredDist, hitDist - wallPadding))
      : desiredDist;

  // Fast pull-in prevents clipping; gentler pull-out prevents visual snapping
  const rate = safeTarget < currentDist ? 26 : 8;
  return currentDist + (safeTarget - currentDist) * damp(rate, Math.min(dt, 0.05));
}
