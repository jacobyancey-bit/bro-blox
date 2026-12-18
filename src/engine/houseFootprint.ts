import { HouseBlueprint } from '../types/architecture';

/**
 * Computes whether a world point (x, z) is inside the house footprint
 * directly from the exterior walls (falling back to the foundation rectangle
 * if the user hasn't placed exterior walls yet).
 */
export function isPointInsideHouse(
  x: number,
  z: number,
  blueprint: HouseBlueprint
): boolean {
  const extWalls = blueprint.walls.filter((w) => w.isExterior);

  if (extWalls.length >= 3) {
    // Ray-casting point-in-polygon using the exterior wall segments
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;

    for (const w of extWalls) {
      minX = Math.min(minX, w.start[0], w.end[0]);
      maxX = Math.max(maxX, w.start[0], w.end[0]);
      minZ = Math.min(minZ, w.start[1], w.end[1]);
      maxZ = Math.max(maxZ, w.start[1], w.end[1]);
    }

    if (x < minX || x > maxX || z < minZ || z > maxZ) {
      return false;
    }

    // Ray cast along +X from (x, z) against exterior wall segments
    let crossings = 0;
    for (const w of extWalls) {
      const x1 = w.start[0];
      const z1 = w.start[1];
      const x2 = w.end[0];
      const z2 = w.end[1];

      const cond1 = z1 > z;
      const cond2 = z2 > z;
      if (cond1 !== cond2) {
        const intersectX = x1 + ((z - z1) * (x2 - x1)) / (z2 - z1);
        if (x < intersectX) {
          crossings++;
        }
      }
    }

    if (crossings % 2 === 1) return true;
    return false;
  }

  // Fallback to foundation slab bounds
  const { center, widthFt, depthFt } = blueprint.foundation;
  const halfW = widthFt / 2;
  const halfD = depthFt / 2;
  return (
    x > center[0] - halfW &&
    x < center[0] + halfW &&
    z > center[1] - halfD &&
    z < center[1] + halfD
  );
}
