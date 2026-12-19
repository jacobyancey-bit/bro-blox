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
  yBottom: AVATAR_RIG.torso.yMin,
  yTop: AVATAR_RIG.torso.yMax + AVATAR_RIG.torso.radius - 0.14,
  /** Gap over the shirt surface */
  offset: 0.024,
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
  [0.9, 2.86],
  [0.88, 3.06],
  [0.85, 3.26],
  [0.8, 3.42],
  [0.74, 3.52],
  [0.58, 3.58],
  [0.34, 3.62],
];
export const SHAWL_DEPTH = 0.84;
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
  yBottom: AVATAR_RIG.torso.yMin,
  yTop: 3.56,
  offset: 0.036,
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

/** Angular band (radians) over which the drape curves in to lie flush on the front panels */
export const SHAWL_EDGE_BLEND = 0.55;
/** Gap left between the blended drape edge and the panel surface */
const SHAWL_EDGE_GAP = 0.012;
const PANEL_SCALE_X = AVATAR_RIG.torso.scaleX;
const PANEL_SCALE_Z = AVATAR_RIG.torso.scaleZ;

/** Panel surface point (world, avatar-local) at height y and lathe angle phi. */
export function shawlPanelSurface(y: number, phi: number, extra = 0): THREE.Vector3 {
  const r = shirtRadiusAt(y) + SHAWL_PANEL.offset + extra;
  return new THREE.Vector3(PANEL_SCALE_X * r * Math.sin(phi), y, PANEL_SCALE_Z * r * Math.cos(phi));
}

/**
 * Drape geometry (local space, to be drawn with scale [1, 1, SHAWL_DEPTH]). Near each front edge
 * the drape curves inward with a smoothstep so its edge lies just on top of the front panel:
 * no floating cut edge, so no hard fold line where the drape crosses the panels.
 */
export function buildShawlDrapeGeometry(segments = 40): THREE.BufferGeometry {
  const geo = new THREE.LatheGeometry(
    shawlProfile(),
    segments,
    SHAWL_FRONT_OPENING,
    Math.PI * 2 - SHAWL_FRONT_OPENING * 2
  );
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const phi = Math.atan2(v.x, v.z);
    const d = Math.abs(phi) - SHAWL_FRONT_OPENING; // 0 at the front edge
    if (d >= SHAWL_EDGE_BLEND) continue;
    const s = 1 - Math.max(0, d) / SHAWL_EDGE_BLEND;
    const w = s * s * (3 - 2 * s); // smoothstep
    const target = shawlPanelSurface(v.y, phi, SHAWL_EDGE_GAP);
    target.z /= SHAWL_DEPTH; // undo the drape mesh's z scale
    v.lerp(target, w);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

let cachedDrape: THREE.BufferGeometry | null = null;
/** Shared drape geometry for every avatar wearing the shawl (built once). */
export function getShawlDrapeGeometry(): THREE.BufferGeometry {
  if (!cachedDrape) cachedDrape = buildShawlDrapeGeometry();
  return cachedDrape;
}
