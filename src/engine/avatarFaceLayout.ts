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
 * Exact head-local vertical & horizontal bounds of the 2D face features (matches faceCompositor.ts).
 * Only the front eye & eyebrow rectangle (`|x| <= eyeBrowHalfWidth`, `eyeBottomY..browTopY`, `z > 0.25`)
 * must stay clear — hair is encouraged to cover the upper forehead and frame the temples/sides!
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
  /** Bottom edge of eyes (v ≈ 0.51) */
  eyeBottomY: faceCanvasVToHeadY(0.51),
  /** Half-width of the protected eye & eyebrow span on the front face */
  eyeBrowHalfWidth: 0.21,
  /** Front Z threshold for the protected eye/brow zone */
  eyeBrowMinZ: 0.28,
  /** Center of rosy blush (v = 0.59) */
  blushCenterY: faceCanvasVToHeadY(0.59),
  /** Center of mouth (v = 0.67) */
  mouthCenterY: faceCanvasVToHeadY(0.67),
} as const;

/**
 * Shared top hair crown dome spec: covers the full top of the skull & upper forehead
 * (front rim sits around y ≈ +0.259, cleanly above browTopY ≈ +0.182 so there is zero bald gap).
 */
export const COZY_HAIR_CROWN = {
  position: [0, 0.14, -0.06] as [number, number, number],
  scale: [1.11, 0.99, 1.06] as [number, number, number],
  radius: 0.55,
  thetaLength: Math.PI * 0.43,
} as const;

export interface HairBangPiece {
  position: [number, number, number];
  rotation?: [number, number, number];
  scale: [number, number, number];
  radius: number;
}

/**
 * Distinct front-facing hairline, forehead bangs & temple framing for all 8 hairstyles.
 * Forehead hair comes down right to ~0.02–0.05 above browTopY; temple/side strands frame
 * the face outside |x| > eyeBrowHalfWidth so every style looks full and clearly unique from the front.
 */
export const COZY_HAIRSTYLE_BANGS: Record<HairStyleId, readonly HairBangPiece[]> = {
  none: [],
  ponytail: [
    // Swept, smoothly overlapped head-hugging curved bangs rooted flush inside the hair dome
    { position: [-0.19, 0.33, 0.34], rotation: [0.22, -0.26, -0.12], scale: [1.45, 0.36, 0.38], radius: 0.19 },
    { position: [0.04, 0.34, 0.36], rotation: [0.24, 0.04, 0.05], scale: [1.56, 0.36, 0.37], radius: 0.19 },
    { position: [0.24, 0.32, 0.32], rotation: [0.2, 0.28, 0.14], scale: [1.32, 0.36, 0.38], radius: 0.18 },
    // Continuous temple / sideburn locks tucked directly into the scalp above the ears, tapering toward cheeks
    { position: [-0.51, 0.18, 0.1], rotation: [0.06, -0.18, 0.1], scale: [0.42, 1.12, 0.52], radius: 0.17 },
    { position: [-0.49, 0.04, 0.16], rotation: [0.08, -0.15, 0.14], scale: [0.32, 0.78, 0.38], radius: 0.13 },
    { position: [0.51, 0.18, 0.1], rotation: [0.06, 0.18, -0.1], scale: [0.42, 1.12, 0.52], radius: 0.17 },
    { position: [0.49, 0.04, 0.16], rotation: [0.08, 0.15, -0.14], scale: [0.32, 0.78, 0.38], radius: 0.13 },
  ],
  bob: [
    // Thick, classic straight blunt fringe right above the brows + rounded chin-length cheek curtains
    { position: [0, 0.32, 0.45], rotation: [0.1, 0, 0], scale: [2.4, 0.44, 0.54], radius: 0.2 },
    { position: [-0.4, 0.26, 0.34], rotation: [0.08, -0.2, -0.08], scale: [0.78, 0.62, 0.58], radius: 0.18 },
    { position: [0.4, 0.26, 0.34], rotation: [0.08, 0.2, 0.08], scale: [0.78, 0.62, 0.58], radius: 0.18 },
    // Rounded bob cheek tuck framing the lower face
    { position: [-0.5, -0.02, 0.2], rotation: [0, 0, 0.1], scale: [0.68, 1.65, 0.7], radius: 0.18 },
    { position: [0.5, -0.02, 0.2], rotation: [0, 0, -0.1], scale: [0.68, 1.65, 0.7], radius: 0.18 },
  ],
  bun: [
    // Center-parted soft curtain bangs sweeping smoothly down toward the temples
    { position: [-0.23, 0.34, 0.44], rotation: [0.12, -0.18, -0.22], scale: [1.3, 0.44, 0.52], radius: 0.19 },
    { position: [0.23, 0.34, 0.44], rotation: [0.12, 0.18, 0.22], scale: [1.3, 0.44, 0.52], radius: 0.19 },
    // Sleek pulled-back temple waves
    { position: [-0.46, 0.14, 0.24], rotation: [0.05, -0.22, 0.1], scale: [0.6, 1.15, 0.62], radius: 0.17 },
    { position: [0.46, 0.14, 0.24], rotation: [0.05, 0.22, -0.1], scale: [0.6, 1.15, 0.62], radius: 0.17 },
  ],
  long: [
    // Dramatic asymmetric side-parted swoop sweeping from left temple across the forehead
    { position: [-0.14, 0.34, 0.45], rotation: [0.12, -0.1, -0.14], scale: [1.85, 0.44, 0.54], radius: 0.19 },
    { position: [0.32, 0.33, 0.39], rotation: [0.1, 0.22, 0.22], scale: [1.1, 0.44, 0.52], radius: 0.18 },
    // Long flowing front face-framing locks down past the chin (outside eyeBrowHalfWidth)
    { position: [-0.48, -0.14, 0.22], rotation: [0.04, 0, 0.05], scale: [0.65, 2.25, 0.62], radius: 0.18 },
    { position: [0.48, -0.14, 0.22], rotation: [0.04, 0, -0.05], scale: [0.65, 2.25, 0.62], radius: 0.18 },
  ],
  short: [
    // Distinct sporty side-parted spiky fringe + layered upper tufts (unmistakable from ponytail)
    { position: [-0.3, 0.37, 0.4], rotation: [0.22, -0.25, 0.42], scale: [0.85, 0.56, 0.58], radius: 0.17 },
    { position: [-0.1, 0.41, 0.43], rotation: [0.28, -0.1, 0.28], scale: [0.9, 0.64, 0.62], radius: 0.18 },
    { position: [0.14, 0.4, 0.44], rotation: [0.26, 0.12, -0.32], scale: [1.05, 0.62, 0.62], radius: 0.18 },
    { position: [0.34, 0.36, 0.37], rotation: [0.2, 0.28, -0.42], scale: [0.82, 0.54, 0.56], radius: 0.17 },
    // Crisp short tapered sideburns (shorter & tighter than ponytail's cheek strands)
    { position: [-0.48, 0.18, 0.18], rotation: [0, 0, 0.04], scale: [0.48, 0.72, 0.52], radius: 0.15 },
    { position: [0.48, 0.18, 0.18], rotation: [0, 0, -0.04], scale: [0.48, 0.72, 0.52], radius: 0.15 },
  ],
  spacebuns: [
    // Playful wispy choppy bangs across the upper forehead + cute cheek-hugging side locks
    { position: [-0.2, 0.34, 0.45], rotation: [0.12, -0.1, -0.08], scale: [1.0, 0.44, 0.52], radius: 0.19 },
    { position: [0.0, 0.35, 0.46], rotation: [0.12, 0, 0], scale: [0.95, 0.42, 0.52], radius: 0.19 },
    { position: [0.2, 0.34, 0.45], rotation: [0.12, 0.1, 0.08], scale: [1.0, 0.44, 0.52], radius: 0.19 },
    { position: [-0.47, 0.05, 0.25], rotation: [0.05, 0, 0.06], scale: [0.55, 1.55, 0.55], radius: 0.16 },
    { position: [0.47, 0.05, 0.25], rotation: [0.05, 0, -0.06], scale: [0.55, 1.55, 0.55], radius: 0.16 },
  ],
  braids: [
    // Clean center part with smooth twin forehead arches sweeping into the side braids
    { position: [-0.25, 0.35, 0.43], rotation: [0.12, -0.22, -0.2], scale: [1.22, 0.46, 0.54], radius: 0.19 },
    { position: [0.25, 0.35, 0.43], rotation: [0.12, 0.22, 0.2], scale: [1.22, 0.46, 0.54], radius: 0.19 },
    { position: [-0.47, 0.12, 0.2], rotation: [0, 0, 0.1], scale: [0.64, 1.25, 0.65], radius: 0.18 },
    { position: [0.47, 0.12, 0.2], rotation: [0, 0, -0.1], scale: [0.64, 1.25, 0.65], radius: 0.18 },
  ],
  curly: [
    // Full fluffy curly puff halo framing the entire forehead and temples
    { position: [-0.34, 0.37, 0.38], scale: [1.02, 0.68, 0.74], radius: 0.19 },
    { position: [-0.12, 0.39, 0.43], scale: [1.02, 0.66, 0.74], radius: 0.19 },
    { position: [0.12, 0.39, 0.43], scale: [1.02, 0.66, 0.74], radius: 0.19 },
    { position: [0.34, 0.37, 0.38], scale: [1.02, 0.68, 0.74], radius: 0.19 },
    // Lower temple curls framing the cheeks
    { position: [-0.52, 0.12, 0.2], scale: [0.85, 1.05, 0.82], radius: 0.21 },
    { position: [0.52, 0.12, 0.2], scale: [0.85, 1.05, 0.82], radius: 0.21 },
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
