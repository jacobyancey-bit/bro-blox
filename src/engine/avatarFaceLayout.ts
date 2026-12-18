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
  /** Curved 2D face patch radius (sits proud of the head sphere on +Z) */
  facePatchRadius: 0.548,
  /** Front plane of the head (+Z) */
  frontZ: 0.54,
  /** Back plane of the head (-Z) */
  backZ: -0.54,
} as const;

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
