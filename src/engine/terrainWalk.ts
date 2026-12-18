/**
 * Avatar feet vs terrain (shared by BuilderController and terrainTraversal.test.ts).
 * The avatar is kinematic: gravity moves `feetY`, then this settles it on the ground height
 * under the feet (0 on every flat pad, so building and furniture placement are unchanged).
 */

/** Max drop per frame that still counts as walking down a slope (not stepping off a ledge) */
export const GROUND_SNAP_FT = 0.9;

export interface FeetState {
  feetY: number;
  velY: number;
  /** Was on the ground at the end of the previous frame */
  grounded: boolean;
}

/**
 * Call after gravity has been applied to `feetY` / `velY` for this frame.
 * Lands on the ground, or keeps the feet glued to it when walking downhill, and updates
 * `grounded`. Returns the landing impact speed when landing from the air, else 0.
 */
export function settleFeetOnGround(s: FeetState, groundY: number): number {
  let impact = 0;
  if (s.feetY < groundY) {
    if (!s.grounded) impact = -s.velY;
    s.feetY = groundY;
    s.velY = 0;
  } else if (s.grounded && s.velY <= 0 && s.feetY - groundY < GROUND_SNAP_FT) {
    s.feetY = groundY;
    s.velY = 0;
  }
  s.grounded = s.feetY <= groundY + 0.001;
  return impact;
}
