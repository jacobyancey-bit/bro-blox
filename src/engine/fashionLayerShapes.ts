import * as THREE from 'three';
import { AVATAR_RIG } from './avatarPoseRig';

/**
 * Shapes for CozyAvatar fashion layers that must hug the shirt. The shirt core is a capsule
 * (radius 0.5, cylinder y 2.0..2.68, scaled [1.08, 1, 0.78]); these profiles are in the
 * capsule's unscaled space, so the mesh using them takes the same [1.08, 1, 0.78] scale.
 */

/** Unscaled radius of the shirt capsule at height y (0 outside its extent). */
export function shirtRadiusAt(y: number): number {
  const { radius, yMin, yMax } = AVATAR_RIG.torso;
  if (y >= yMin && y <= yMax) return radius;
  const d = y < yMin ? yMin - y : y - yMax;
  return d >= radius ? 0 : Math.sqrt(radius * radius - d * d);
}

/** Quilted vest: hugs the shirt just above the belly curve up to under the collar. */
export const VEST_SHAPE = {
  yBottom: 2.0,
  yTop: 3.0,
  /** Gap over the shirt surface */
  offset: 0.022,
  /** Open front (radians either side of +Z) so the shirt shows through */
  frontOpening: 0.2,
} as const;

/** Lathe profile points (x = radius, y = height) for the vest shell. */
export function vestProfile(steps = 14): THREE.Vector2[] {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= steps; i++) {
    const y = VEST_SHAPE.yBottom + ((VEST_SHAPE.yTop - VEST_SHAPE.yBottom) * i) / steps;
    pts.push(new THREE.Vector2(shirtRadiusAt(y) + VEST_SHAPE.offset, y));
  }
  return pts;
}

/**
 * Starlight Shawl drape (lathe, bottom -> top, x = radius). Shaped like the shoulder line so it
 * lies over the shoulder caps and upper arms, open at the front. Mesh scale [1, 1, SHAWL_DEPTH].
 */
export const SHAWL_PROFILE: [number, number][] = [
  [0.9, 2.2],
  [0.89, 2.45],
  [0.86, 2.68],
  [0.8, 2.86],
  [0.68, 2.98],
  [0.5, 3.05],
  [0.35, 3.08],
];
export const SHAWL_DEPTH = 0.82;
/** Open front (radians either side of +Z) */
export const SHAWL_FRONT_OPENING = 0.42;

/** Drape radius at height y (linear between profile points; 0 outside). */
export function shawlRadiusAt(y: number): number {
  for (let i = 0; i < SHAWL_PROFILE.length - 1; i++) {
    const [r0, y0] = SHAWL_PROFILE[i];
    const [r1, y1] = SHAWL_PROFILE[i + 1];
    if (y >= y0 && y <= y1) return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
  }
  return 0;
}

export function shawlProfile(): THREE.Vector2[] {
  return SHAWL_PROFILE.map(([r, y]) => new THREE.Vector2(r, y));
}

/**
 * Starlight Shawl front panels: thin strips lying flat on the chest (same shirt-hugging lathe
 * as the vest, mesh scale [1.08, 1, 0.78]), running from the drape's neckline down. Their outer
 * edge tucks under the drape's front edge so the two read as one piece of fabric.
 */
export const SHAWL_PANEL = {
  yBottom: 1.98,
  yTop: 3.02,
  offset: 0.035,
  /** Angular span either side of +Z (radians) */
  phiInner: 0.16,
  phiOuter: 0.6,
} as const;

export function shawlPanelProfile(steps = 16): THREE.Vector2[] {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= steps; i++) {
    const y = SHAWL_PANEL.yBottom + ((SHAWL_PANEL.yTop - SHAWL_PANEL.yBottom) * i) / steps;
    pts.push(new THREE.Vector2(shirtRadiusAt(y) + SHAWL_PANEL.offset, y));
  }
  return pts;
}
