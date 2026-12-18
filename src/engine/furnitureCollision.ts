/**
 * Furniture footprints, player-vs-furniture collision, dining-chair "pull out" offsets,
 * and the live phase of the current activity (walking up → sitting down → doing it → getting up).
 *
 * Footprints are MEASURED from the real 3D models each second by InteractionController,
 * so sofas, beds and tables block the avatar at their true size (no hand-typed numbers).
 */

export interface Footprint {
  /** World center of the footprint box */
  cx: number;
  cz: number;
  /** Half sizes along the furniture's own X (width) and Z (depth) axes */
  hx: number;
  hz: number;
  /** Furniture yaw */
  rot: number;
  /** Height of the top of the model (ft) */
  top: number;
  /** Offset of the box center from the furniture origin, in furniture-local X/Z */
  lx: number;
  lz: number;
}

/** furnitureId → measured footprint */
export const furnitureFootprints = new Map<string, Footprint>();

/** Extra solid boxes that aren't furniture (e.g. the supply pallet) */
export const extraObstacles = new Map<string, Footprint>();

/** "diningId:seatIndex" → how far (ft) that chair is pulled out from the table right now */
export const chairPull = new Map<string, number>();

/** Furniture that never blocks walking (flat or hanging things, food, rugs) */
export const NON_BLOCKING_TYPES = new Set([
  'rug',
  'roundrug',
  'walkway',
  'curtains',
  'chandelier',
  'mirror',
  'cake',
  'cupcake',
  'donut',
  'milkshake',
  'icecream',
  'burger',
  'ramen',
  'sushi',
  'dango',
  'flowerclump',
  'pug',
]);

/**
 * Pushes a circle (the player) out of every furniture box.
 * `ignoreId` lets the avatar walk into the piece she's about to use.
 */
export function resolveFurnitureCollision(
  x: number,
  z: number,
  radius: number,
  ignoreId: string | null = null
): { x: number; z: number } {
  let px = x;
  let pz = z;
  const check = (id: string, f: Footprint) => {
    if (id === ignoreId) return;
    const c = Math.cos(f.rot);
    const s = Math.sin(f.rot);
    // World → furniture-local (inverse of localToWorld in lifeActions)
    const dx = px - f.cx;
    const dz = pz - f.cz;
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    const qx = Math.max(-f.hx, Math.min(f.hx, lx));
    const qz = Math.max(-f.hz, Math.min(f.hz, lz));
    let ox = lx - qx;
    let oz = lz - qz;
    let d = Math.hypot(ox, oz);
    if (d >= radius) return;
    if (d < 1e-4) {
      // Center is inside the box: push out through the nearest side
      const toX = f.hx - Math.abs(lx);
      const toZ = f.hz - Math.abs(lz);
      if (toX < toZ) {
        ox = Math.sign(lx || 1);
        oz = 0;
      } else {
        ox = 0;
        oz = Math.sign(lz || 1);
      }
      d = 0;
      const push = (toX < toZ ? toX : toZ) + radius;
      const nlx = lx + ox * push;
      const nlz = lz + oz * push;
      px = f.cx + nlx * c + nlz * s;
      pz = f.cz - nlx * s + nlz * c;
      return;
    }
    const push = radius - d;
    const nlx = lx + (ox / d) * push;
    const nlz = lz + (oz / d) * push;
    px = f.cx + nlx * c + nlz * s;
    pz = f.cz - nlx * s + nlz * c;
  };
  for (let iter = 0; iter < 2; iter++) {
    furnitureFootprints.forEach((f, id) => check(id, f));
    extraObstacles.forEach((f, id) => check(id, f));
  }
  return { x: px, z: pz };
}

/** One pose the avatar passes through while sitting down / lying down (and back up, in reverse) */
export interface Keyframe {
  x: number;
  z: number;
  /** Avatar root height offset (sit/lie) */
  y: number;
  yaw: number;
  pose: string;
  /** 0 = upright, 1 = lying flat */
  lie: number;
  /** Seconds to blend INTO this keyframe from the previous one */
  dur: number;
  /** Dining chair that moves with her at this keyframe */
  chair?: { key: string; pull: number };
}

export type ActivityPhase = 'approach' | 'enter' | 'active' | 'exit' | 'none';

/** Shared between BuilderController (moves the avatar) and InteractionController (ticks needs) */
export const activityRuntime: { key: number; phase: ActivityPhase } = { key: 0, phase: 'none' };
