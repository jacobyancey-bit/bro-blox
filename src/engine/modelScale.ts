/**
 * Computes normalized [sx, sy, sz] scale factors for an OBJ/GLB pack model:
 * 1. Uniformly scales so height equals `targetHeightFt`.
 * 2. If `maxFootprintFt` is set and the horizontal extent exceeds it,
 *    clamps ONLY X and Z (never Y!) so tables, counters, and desks keep their
 *    exact `topHeight` and food/surface items never float!
 */
export function computePackModelScale(
  rawSize: { x: number; y: number; z: number },
  targetHeightFt: number,
  maxFootprintFt?: number
): { sx: number; sy: number; sz: number; finalSize: { x: number; y: number; z: number } } {
  const baseScale = targetHeightFt / Math.max(rawSize.y, 0.001);
  let sx = baseScale;
  const sy = baseScale;
  let sz = baseScale;

  if (maxFootprintFt && maxFootprintFt > 0) {
    const horiz = Math.max(rawSize.x * sx, rawSize.z * sz);
    if (horiz > maxFootprintFt) {
      const k = maxFootprintFt / horiz;
      sx *= k;
      sz *= k;
    }
  }

  return {
    sx,
    sy,
    sz,
    finalSize: {
      x: rawSize.x * sx,
      y: rawSize.y * sy,
      z: rawSize.z * sz,
    },
  };
}
