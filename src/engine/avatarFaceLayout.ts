import type { HairStyleId } from '../types/character';

/**
 * Single source of truth for CozyAvatar & AvatarAccessories head-local face layout.
 * Convention: +Z is face forward; -Z is the back of the head (hair cap / ponytail).
 */
export const AVATAR_FACE_FORWARD_Z = 1 as const;

export const COZY_AVATAR_HEAD = {
  width: 1.05,
  height: 1.02,
  depth: 0.98,
  /** Smooth rounded head sphere radius (scaled [1.06, 0.98, 1.0]) */
  radius: 0.54,
  /** Head Y scale applied to the sphere and face patch */
  scaleY: 0.98,
  /** Curved 2D face patch radius (sits proud of the head sphere on +Z) */
  facePatchRadius: 0.548,
  /** Curved face patch polar angle range (thetaStart..thetaStart+thetaLength) */
  facePatchThetaStart: Math.PI * 0.25,
  facePatchThetaLength: Math.PI * 0.5,
  /** Front plane of the head (+Z) */
  frontZ: 0.54,
  /** Back plane of the head (-Z) */
  backZ: -0.54,
} as const;

/**
 * Computes head-local Y on the curved face patch for a normalized 2D canvas V coordinate (0=top, 1=bottom).
 */
export function faceCanvasVToHeadY(v: number): number {
  const theta = COZY_AVATAR_HEAD.facePatchThetaStart + v * COZY_AVATAR_HEAD.facePatchThetaLength;
  return COZY_AVATAR_HEAD.facePatchRadius * COZY_AVATAR_HEAD.scaleY * Math.cos(theta);
}

/**
 * Exact head-local vertical bounds of the 2D face features (matches faceCompositor.ts).
 * All hair caps and front bang meshes must stay strictly above `browTopY` on the front (+Z) face.
 */
export const COZY_AVATAR_FACE_BOUNDS = {
  /** Top edge of eyebrows on the curved face patch (v ≈ 0.28) */
  browTopY: faceCanvasVToHeadY(0.28),
  /** Center of eyebrows (v = 0.32) */
  browCenterY: faceCanvasVToHeadY(0.32),
  /** Top edge of eyes (v ≈ 0.37) */
  eyeTopY: faceCanvasVToHeadY(0.37),
  /** Center of eyes (v = 0.44) */
  eyeCenterY: faceCanvasVToHeadY(0.44),
  /** Center of rosy blush (v = 0.59) */
  blushCenterY: faceCanvasVToHeadY(0.59),
  /** Center of mouth (v = 0.67) */
  mouthCenterY: faceCanvasVToHeadY(0.67),
} as const;

/**
 * Shared top hair crown dome spec (sits strictly above the forehead so brows & eyes are never occluded).
 */
export const COZY_HAIR_CROWN = {
  position: [0, 0.14, -0.05] as [number, number, number],
  scale: [1.1, 0.95, 1.05] as [number, number, number],
  radius: 0.55,
  thetaLength: Math.PI * 0.34,
} as const;

export interface HairBangPiece {
  position: [number, number, number];
  rotation?: [number, number, number];
  scale: [number, number, number];
  radius: number;
}

/**
 * Distinct front-facing bang / fringe silhouettes for each of the 8 hairstyles.
 * Every piece sits above COZY_AVATAR_FACE_BOUNDS.browTopY so eyes & eyebrows are 100% visible.
 */
export const COZY_HAIRSTYLE_BANGS: Record<HairStyleId, readonly HairBangPiece[]> = {
  ponytail: [
    // Swept-back open hairline with soft wispy side framing swoops
    { position: [-0.34, 0.42, 0.34], rotation: [0.15, -0.35, -0.38], scale: [1.0, 0.44, 0.55], radius: 0.19 },
    { position: [0.34, 0.42, 0.34], rotation: [0.15, 0.35, 0.38], scale: [1.0, 0.44, 0.55], radius: 0.19 },
  ],
  bob: [
    // Classic straight full blunt fringe across the forehead
    { position: [0, 0.4, 0.42], rotation: [0.18, 0, 0], scale: [2.25, 0.44, 0.56], radius: 0.2 },
    { position: [-0.36, 0.39, 0.35], rotation: [0.14, -0.25, -0.14], scale: [0.88, 0.46, 0.54], radius: 0.18 },
    { position: [0.36, 0.39, 0.35], rotation: [0.14, 0.25, 0.14], scale: [0.88, 0.46, 0.54], radius: 0.18 },
  ],
  bun: [
    // Center-parted soft curtain bangs sweeping outward
    { position: [-0.24, 0.42, 0.41], rotation: [0.18, -0.22, -0.34], scale: [1.2, 0.44, 0.52], radius: 0.2 },
    { position: [0.24, 0.42, 0.41], rotation: [0.18, 0.22, 0.34], scale: [1.2, 0.44, 0.52], radius: 0.2 },
  ],
  long: [
    // Asymmetric side-parted sweeping bangs (sweeps left-to-right across forehead)
    { position: [-0.14, 0.41, 0.43], rotation: [0.2, -0.12, -0.22], scale: [1.6, 0.44, 0.54], radius: 0.2 },
    { position: [0.32, 0.42, 0.36], rotation: [0.16, 0.3, 0.3], scale: [1.0, 0.44, 0.52], radius: 0.19 },
  ],
  short: [
    // Playful tousled textured crop tufts along the upper hairline
    { position: [-0.26, 0.45, 0.38], rotation: [0.32, -0.2, 0.3], scale: [0.88, 0.56, 0.62], radius: 0.18 },
    { position: [-0.04, 0.47, 0.4], rotation: [0.35, 0, -0.16], scale: [0.92, 0.58, 0.64], radius: 0.19 },
    { position: [0.2, 0.45, 0.39], rotation: [0.32, 0.18, -0.3], scale: [0.88, 0.56, 0.62], radius: 0.18 },
    { position: [0.38, 0.42, 0.3], rotation: [0.18, 0.35, -0.35], scale: [0.72, 0.46, 0.54], radius: 0.16 },
  ],
  spacebuns: [
    // Cute wispy micro-fringe tufts centered on the upper forehead
    { position: [-0.16, 0.42, 0.42], rotation: [0.2, -0.1, -0.12], scale: [0.85, 0.42, 0.5], radius: 0.18 },
    { position: [0.02, 0.43, 0.43], rotation: [0.2, 0, 0], scale: [0.85, 0.42, 0.5], radius: 0.18 },
    { position: [0.2, 0.42, 0.42], rotation: [0.2, 0.1, 0.12], scale: [0.85, 0.42, 0.5], radius: 0.18 },
  ],
  braids: [
    // Clean center part with twin curved arches framing the brow
    { position: [-0.27, 0.41, 0.39], rotation: [0.16, -0.28, -0.26], scale: [1.14, 0.44, 0.52], radius: 0.19 },
    { position: [0.27, 0.41, 0.39], rotation: [0.16, 0.28, 0.26], scale: [1.14, 0.44, 0.52], radius: 0.19 },
  ],
  curly: [
    // Fluffy curly puff curls across the top hairline
    { position: [-0.32, 0.44, 0.35], scale: [1, 0.74, 0.78], radius: 0.18 },
    { position: [-0.11, 0.47, 0.4], scale: [1, 0.74, 0.78], radius: 0.19 },
    { position: [0.12, 0.47, 0.4], scale: [1, 0.74, 0.78], radius: 0.19 },
    { position: [0.33, 0.44, 0.35], scale: [1, 0.74, 0.78], radius: 0.18 },
  ],
};

export const COZY_AVATAR_FACE = {
  /** Left & right forward-facing iris circle positions (+Z, in front of head frontZ) */
  leftEye: [-0.22, 0.06, 0.554] as [number, number, number],
  rightEye: [0.22, 0.06, 0.554] as [number, number, number],
  /** CircleGeometry natively faces +Z with undistorted planar UVs at rotation [0, 0, 0] */
  eyeIrisRotation: [0, 0, 0] as [number, number, number],
  /** Soft rosy cheek blush positions (+Z, proud of head frontZ) */
  leftBlush: [-0.32, -0.09, 0.547] as [number, number, number],
  rightBlush: [0.32, -0.09, 0.547] as [number, number, number],
  /** Freckle dots (+Z, proud of head frontZ) */
  frecklesZ: 0.549,
  /** Glasses group Z (+Z, in front of eyes) */
  glassesZ: 0.58,
  /** Back hair block Z (-Z, behind head center) */
  backHairZ: -0.44,
  /** Ponytail Z (-Z, behind back hair) */
  ponytailZ: -0.68,
} as const;
