/**
 * Single source of truth for CozyAvatar & AvatarAccessories head-local face layout.
 * Convention: +Z is face forward; -Z is the back of the head (hair cap / ponytail).
 */
export const AVATAR_FACE_FORWARD_Z = 1 as const;

export const COZY_AVATAR_HEAD = {
  width: 1.05,
  height: 1.02,
  depth: 0.98,
  /** Front plane of the head box (+Z) */
  frontZ: 0.49,
  /** Back plane of the head box (-Z) */
  backZ: -0.49,
} as const;

export const COZY_AVATAR_FACE = {
  /** Left & right forward-facing iris circle positions (+Z, in front of head frontZ) */
  leftEye: [-0.22, 0.06, 0.504] as [number, number, number],
  rightEye: [0.22, 0.06, 0.504] as [number, number, number],
  /** CircleGeometry natively faces +Z with undistorted planar UVs at rotation [0, 0, 0] */
  eyeIrisRotation: [0, 0, 0] as [number, number, number],
  /** Soft rosy cheek blush positions (+Z, proud of head frontZ) */
  leftBlush: [-0.32, -0.09, 0.497] as [number, number, number],
  rightBlush: [0.32, -0.09, 0.497] as [number, number, number],
  /** Freckle dots (+Z, proud of head frontZ) */
  frecklesZ: 0.499,
  /** Glasses group Z (+Z, in front of eyes) */
  glassesZ: 0.53,
  /** Back hair block Z (-Z, behind head center) */
  backHairZ: -0.44,
  /** Ponytail Z (-Z, behind back hair) */
  ponytailZ: -0.68,
} as const;

/**
 * Head-bone-local face overlay coordinates for Quaternius AnimatedPackAvatar models
 * (Head bind-pose at y=2.022, z=0.052; Face white ovals at y=2.47..2.758, z=0.385..0.502).
 * All features sit strictly on +Z proud of the Face front surface (z=0.450).
 */
export const PACK_AVATAR_HEAD_FRONT_Z = 0.45;

export const PACK_AVATAR_FACE = {
  leftEye: [-0.2, 0.592, 0.456] as [number, number, number],
  rightEye: [0.2, 0.592, 0.456] as [number, number, number],
  eyeRadius: 0.105,
  eyeIrisRotation: [0, 0, 0] as [number, number, number],
  leftBlush: [-0.28, 0.455, 0.452] as [number, number, number],
  rightBlush: [0.28, 0.455, 0.452] as [number, number, number],
  blushRadius: 0.088,
  frecklesY: 0.495,
  frecklesZ: 0.454,
  freckleXs: [-0.24, -0.17, 0.17, 0.24] as const,
} as const;
