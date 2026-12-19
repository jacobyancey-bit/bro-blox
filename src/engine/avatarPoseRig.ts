import * as THREE from 'three';
import type { StudioPoseId } from '../types/character';
import type { Pose } from '../data/interactions';
import { COZY_AVATAR_HEAD, COZY_HAIR_CROWN } from './avatarFaceLayout';

/**
 * Pure pose rig for CozyAvatar v2. CozyAvatar.tsx reads its joint targets from here,
 * and the numeric pose tests use the same functions to check hand and elbow world
 * positions, so the tests check the angles the avatar actually renders.
 *
 * Conventions (avatar-local, root at the origin, front face is +Z, avatar's left is -X):
 * - Each arm is a group pivoting at its shoulder, hanging along -Y.
 * - Arm Euler order is three.js default 'XYZ', so Z (spread) is applied to the hanging
 *   arm first, then X (raise). With X near -PI (arm overhead), a negative Z on the left
 *   arm and a positive Z on the right arm push the hands OUTWARD.
 * - Each leg pivots at its hip; the lower leg is a child group pivoting at the knee.
 *   Positive knee X folds the shin backward (chair sit: thigh -PI/2, knee +PI/2).
 */

export interface AvatarJointTargets {
  lLeg: number;
  rLeg: number;
  lArm: number;
  rArm: number;
  lArmZ: number;
  rArmZ: number;
  /** Torso group vertical offset (crouch / bounce) */
  torsoY: number;
  /** Torso group forward lean (rotation.x) */
  lean: number;
  /** Knee bend (rotation.x of the lower leg relative to the thigh; 0 = straight) */
  lKnee: number;
  rKnee: number;
}

/** Stylized preteen head scale (~4.35 heads tall relative to 2 ft benches & 7 ft doors) */
export const AVATAR_HEAD_SCALE = [1.06, 1.04, 1.04] as const;

/**
 * Single source of truth for stylized preteen avatar proportions (~4.79 ft tall, ~4.35 heads tall).
 * All garment sockets, pose rig joints, and fashion layers derive from these dimensions so rescaling
 * the body moves every garment and accessory with it automatically.
 */
export const AVATAR_RIG_DIMENSIONS = {
  /** Hip pivot height above ground (feet bottom sits at exact y = 0.000) */
  hipY: 2.12,
  hipHalfSpreadX: 0.24,
  thighLength: 0.92,
  shinLength: 1.02,
  legRadius: 0.215,
  /** Compact tapered torso spanning y ~ 2.05..3.67 */
  torsoCenterY: 2.86,
  torsoRadius: 0.44,
  torsoCylLength: 0.74,
  torsoScaleX: 1.06,
  torsoScaleZ: 0.8,
  waistY: 2.38,
  collarY: 3.56,
  neckY: 3.68,
  shoulderY: 3.38,
  shoulderHalfSpreadX: 0.54,
  shoulderRadius: 0.185,
  armLength: 1.24,
  sleeveRadius: 0.145,
  handRadius: 0.145,
  headCenterY: 4.24,
  headScale: AVATAR_HEAD_SCALE,
} as const;

export const AVATAR_RIG = {
  shoulderL: [-AVATAR_RIG_DIMENSIONS.shoulderHalfSpreadX, AVATAR_RIG_DIMENSIONS.shoulderY, 0] as const,
  shoulderR: [AVATAR_RIG_DIMENSIONS.shoulderHalfSpreadX, AVATAR_RIG_DIMENSIONS.shoulderY, 0] as const,
  shoulderRadius: AVATAR_RIG_DIMENSIONS.shoulderRadius,
  /** Distance shoulder -> hand centre */
  armLength: AVATAR_RIG_DIMENSIONS.armLength,
  hipL: [-AVATAR_RIG_DIMENSIONS.hipHalfSpreadX, AVATAR_RIG_DIMENSIONS.hipY, 0] as const,
  hipR: [AVATAR_RIG_DIMENSIONS.hipHalfSpreadX, AVATAR_RIG_DIMENSIONS.hipY, 0] as const,
  /** Hip -> knee pivot */
  thighLength: AVATAR_RIG_DIMENSIONS.thighLength,
  /** Knee -> ankle (shoe centre) */
  shinLength: AVATAR_RIG_DIMENSIONS.shinLength,
  /** No real elbow joint: the elbow is the middle of the straight arm */
  elbowFraction: 0.5,
  handRadius: AVATAR_RIG_DIMENSIONS.handRadius,
  sleeveRadius: AVATAR_RIG_DIMENSIONS.sleeveRadius,
  head: {
    center: [0, AVATAR_RIG_DIMENSIONS.headCenterY, 0] as const,
    radii: [
      COZY_AVATAR_HEAD.radius * 1.06 * AVATAR_HEAD_SCALE[0],
      COZY_AVATAR_HEAD.radius * 0.98 * AVATAR_HEAD_SCALE[1],
      COZY_AVATAR_HEAD.radius * AVATAR_HEAD_SCALE[2],
    ] as const,
  },
  hair: {
    center: [
      0,
      AVATAR_RIG_DIMENSIONS.headCenterY + COZY_HAIR_CROWN.position[1] * AVATAR_HEAD_SCALE[1],
      COZY_HAIR_CROWN.position[2] * AVATAR_HEAD_SCALE[2],
    ] as const,
    radii: [
      COZY_HAIR_CROWN.radius * COZY_HAIR_CROWN.scale[0] * AVATAR_HEAD_SCALE[0],
      COZY_HAIR_CROWN.radius * COZY_HAIR_CROWN.scale[1] * AVATAR_HEAD_SCALE[1],
      COZY_HAIR_CROWN.radius * COZY_HAIR_CROWN.scale[2] * AVATAR_HEAD_SCALE[2],
    ] as const,
  },
  /** Torso core capsule */
  torso: {
    radius: AVATAR_RIG_DIMENSIONS.torsoRadius,
    yMin: AVATAR_RIG_DIMENSIONS.torsoCenterY - AVATAR_RIG_DIMENSIONS.torsoCylLength / 2,
    yMax: AVATAR_RIG_DIMENSIONS.torsoCenterY + AVATAR_RIG_DIMENSIONS.torsoCylLength / 2,
    scaleX: AVATAR_RIG_DIMENSIONS.torsoScaleX,
    scaleZ: AVATAR_RIG_DIMENSIONS.torsoScaleZ,
  },
} as const;

/**
 * Leg capsule meshes. The thigh's cylinder runs from just below the hip exactly to the knee pivot,
 * and the shin's from the knee pivot down, so a straight leg is one unbroken cylinder (no pinch
 * where two end caps would otherwise meet). When bent, each end cap sits inside the other segment.
 */
export const LEG_MESH = {
  radius: AVATAR_RIG_DIMENSIONS.legRadius,
  /** Thigh cylinder, in hip-local Y */
  thighCylTop: -0.08,
  thighCylBottom: -AVATAR_RIG.thighLength,
  /** Shin cylinder, in knee-local Y */
  shinCylTop: 0,
  shinCylBottom: -0.78,
} as const;

/** capsuleGeometry args + centre Y for a cylinder span (top > bottom) */
export function capsuleSpan(top: number, bottom: number) {
  return { centerY: (top + bottom) / 2, length: top - bottom };
}

/** Radius of a straight (unbent) leg at hip-local height y: union of both capsules. */
export function straightLegRadiusAt(y: number): number {
  const r = LEG_MESH.radius;
  const capsule = (top: number, bottom: number) => {
    if (y <= top && y >= bottom) return r;
    const d = y > top ? y - top : bottom - y;
    return d >= r ? 0 : Math.sqrt(r * r - d * d);
  };
  const knee = -AVATAR_RIG.thighLength;
  return Math.max(
    capsule(LEG_MESH.thighCylTop, LEG_MESH.thighCylBottom),
    capsule(knee + LEG_MESH.shinCylTop, knee + LEG_MESH.shinCylBottom)
  );
}

/** Top of the hair crown in avatar-local space (no torso bounce) */
export const HAIR_TOP_Y = AVATAR_RIG.hair.center[1] + AVATAR_RIG.hair.radii[1];
/** Half-width of head + hair silhouette */
export const HEAD_HALF_WIDTH = Math.max(AVATAR_RIG.head.radii[0], AVATAR_RIG.hair.radii[0]);
/** Full height of the head sphere */
export const HEAD_HEIGHT = AVATAR_RIG.head.radii[1] * 2;

const BASE: AvatarJointTargets = {
  lLeg: 0,
  rLeg: 0,
  lArm: -0.1,
  rArm: -0.1,
  lArmZ: 0,
  rArmZ: 0,
  torsoY: 0,
  lean: 0,
  lKnee: 0,
  rKnee: 0,
};

/** Chair sit: thighs forward (horizontal), knees bent ~90 degrees so the shins hang down */
const CHAIR_SIT_LEGS = { lLeg: -1.5, rLeg: -1.5, lKnee: 1.5, rKnee: 1.5 };

/** Character Studio poses (Idle, Wave, Cheer, Runway, Twirl) at time t. */
export function studioPoseTargets(pose: StudioPoseId, t: number): AvatarJointTargets {
  switch (pose) {
    case 'wave':
      // Right arm raised up and OUT to the side (never in front of the face), waving at the wrist line.
      return {
        ...BASE,
        lArm: -0.12,
        lArmZ: -0.08,
        rArm: -2.62,
        rArmZ: 0.72 + Math.sin(t * 7) * 0.12,
        torsoY: Math.sin(t * 3) * 0.02,
      };
    case 'cheer':
      // Joyful wide "V": normal-length arms raised and spread outward, hands at about
      // head height beside (never behind or through) the head.
      return {
        ...BASE,
        lLeg: 0.05,
        rLeg: -0.05,
        lArm: -3.02 + Math.sin(t * 6) * 0.04,
        rArm: -3.02 - Math.sin(t * 6) * 0.04,
        lArmZ: -0.66,
        rArmZ: 0.66,
        torsoY: Math.abs(Math.sin(t * 5)) * 0.08,
      };
    case 'runway':
      return {
        ...BASE,
        lLeg: -0.16,
        rLeg: 0.14,
        lArm: -0.35,
        lArmZ: -0.32,
        rArm: -0.18,
        rArmZ: 0.14,
        torsoY: Math.sin(t * 2.2) * 0.018,
      };
    case 'twirl':
      return {
        ...BASE,
        lLeg: Math.sin(t * 5) * 0.12,
        rLeg: -Math.sin(t * 5) * 0.12,
        lArm: -0.35,
        rArm: -0.35,
        lArmZ: -0.62,
        rArmZ: 0.62,
        torsoY: Math.abs(Math.sin(t * 5)) * 0.04,
      };
    case 'idle':
    default:
      return { ...BASE, lArm: 0, rArm: -0.35 };
  }
}

/** Gameplay activity poses at time t. Arms/legs: negative x = forward/up. */
export function gamePoseTargets(
  pose: Pose,
  t: number,
  seated: boolean,
  carryKind: string | null | undefined
): AvatarJointTargets {
  const base = BASE;
  switch (pose) {
    case 'sit':
      return { ...base, ...CHAIR_SIT_LEGS, lArm: -0.35, rArm: -0.35 };
    // Floor poses (fireplace, TV fallback, reading spot) keep straight legs out in front
    case 'floorsit':
      return { ...base, lLeg: -1.55, rLeg: -1.55, lArm: -0.45, rArm: -0.45 };
    case 'read':
      return { ...base, lLeg: -1.55, rLeg: -1.55, lArm: -1.25, rArm: -1.25, lean: 0.12 };
    case 'eat':
      return {
        ...base,
        ...(seated ? CHAIR_SIT_LEGS : {}),
        lArm: -0.45,
        rArm: -2.05 + 0.35 * Math.sin(t * 6),
        rArmZ: 0.3,
      };
    case 'lie':
      return { ...base, lArm: -0.05, rArm: -0.05 };
    case 'work':
      return { ...base, lArm: -1.05, rArm: -1.15 + 0.12 * Math.sin(t * 7), lean: 0.12 };
    case 'shower':
      return {
        ...base,
        lArm: -2.7 + 0.18 * Math.sin(t * 8),
        rArm: -2.7 + 0.18 * Math.sin(t * 8 + Math.PI),
        lArmZ: -0.5,
        rArmZ: 0.5,
      };
    case 'wash':
      return { ...base, lArm: -1.2 + 0.14 * Math.sin(t * 10), rArm: -1.2 + 0.14 * Math.sin(t * 10 + Math.PI), lean: 0.1 };
    case 'cook':
      return { ...base, lArm: -1.0, rArm: -1.3 + 0.25 * Math.sin(t * 5), lean: 0.08 };
    case 'pet':
      return { ...base, torsoY: -0.45, lean: 0.35, lArm: -0.6, rArm: -1.3 + 0.22 * Math.sin(t * 6) };
    case 'hammer':
      return { ...base, lArm: -1.05, rArm: -2.45 + 1.25 * Math.max(0, Math.sin(t * 9)), rArmZ: 0.36, lean: 0.12 };
    case 'roll':
      return { ...base, torsoY: -0.45, lean: 0.45, lArm: -1.4 + 0.25 * Math.sin(t * 4), rArm: -1.4 + 0.25 * Math.sin(t * 4) };
    case 'hang':
      return { ...base, lArm: -2.75, rArm: -2.75 + 0.1 * Math.sin(t * 6), lArmZ: -0.5, rArmZ: 0.5 };
    case 'trowel':
      return { ...base, lArm: -1.1, rArm: -1.7 + 0.45 * Math.sin(t * 5) };
    case 'prime':
      return { ...base, lArm: -0.6, rArm: -2.0 + 0.65 * Math.sin(t * 3), rArmZ: 0.38 };
    case 'fold':
      return { ...base, torsoY: -0.45, lean: 0.4, lArm: -1.3 + 0.3 * Math.sin(t * 5), rArm: -1.3 + 0.3 * Math.sin(t * 5 + 0.6) };
    case 'pull':
      // Gripping the chair back and leaning back to slide it out
      return { ...base, lArm: -1.35, rArm: -1.35, lean: -0.12 };
    case 'carry':
      if (carryKind === 'lumber') return { ...base, lArm: -1.0, rArm: -2.85, rArmZ: 0.52 };
      if (carryKind === 'drywall') return { ...base, lArm: -1.05, rArm: -0.25, rArmZ: 0.12 };
      if (carryKind === 'mud' || carryKind === 'primer') return { ...base, lArm: -0.1, rArm: 0, rArmZ: 0.18 };
      return { ...base, lArm: -1.25, rArm: -1.25 };
    case 'stand':
    default:
      return base;
  }
}

export interface ArmJointsWorld {
  shoulder: THREE.Vector3;
  elbow: THREE.Vector3;
  hand: THREE.Vector3;
}

export interface AvatarJointsWorld {
  left: ArmJointsWorld;
  right: ArmJointsWorld;
  /** Torso group matrix (bounce + lean) used to place body parts in world space */
  torsoMatrix: THREE.Matrix4;
}

function armJoints(
  shoulderLocal: readonly [number, number, number],
  rotX: number,
  rotZ: number,
  torso: THREE.Matrix4
): ArmJointsWorld {
  const armMatrix = new THREE.Matrix4().compose(
    new THREE.Vector3(...shoulderLocal),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, 0, rotZ, 'XYZ')),
    new THREE.Vector3(1, 1, 1)
  );
  const world = torso.clone().multiply(armMatrix);
  const len = AVATAR_RIG.armLength;
  return {
    shoulder: new THREE.Vector3(0, 0, 0).applyMatrix4(world),
    elbow: new THREE.Vector3(0, -len * AVATAR_RIG.elbowFraction, 0).applyMatrix4(world),
    hand: new THREE.Vector3(0, -len, 0).applyMatrix4(world),
  };
}

/** World positions (root at origin, no root spin) of shoulders, elbows and hands for joint targets. */
export function computeAvatarJoints(j: AvatarJointTargets): AvatarJointsWorld {
  const torsoMatrix = new THREE.Matrix4().compose(
    new THREE.Vector3(0, j.torsoY, 0),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(j.lean, 0, 0)),
    new THREE.Vector3(1, 1, 1)
  );
  return {
    left: armJoints(AVATAR_RIG.shoulderL, j.lArm, j.lArmZ, torsoMatrix),
    right: armJoints(AVATAR_RIG.shoulderR, j.rArm, j.rArmZ, torsoMatrix),
    torsoMatrix,
  };
}

export interface LegJointsWorld {
  hip: THREE.Vector3;
  knee: THREE.Vector3;
  ankle: THREE.Vector3;
}

function legJoints(hipLocal: readonly [number, number, number], hipX: number, knee: number, torso: THREE.Matrix4): LegJointsWorld {
  const thigh = torso.clone().multiply(
    new THREE.Matrix4().compose(
      new THREE.Vector3(...hipLocal),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(hipX, 0, 0)),
      new THREE.Vector3(1, 1, 1)
    )
  );
  const shin = thigh.clone().multiply(
    new THREE.Matrix4().compose(
      new THREE.Vector3(0, -AVATAR_RIG.thighLength, 0),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(knee, 0, 0)),
      new THREE.Vector3(1, 1, 1)
    )
  );
  return {
    hip: new THREE.Vector3().applyMatrix4(thigh),
    knee: new THREE.Vector3().applyMatrix4(shin),
    ankle: new THREE.Vector3(0, -AVATAR_RIG.shinLength, 0).applyMatrix4(shin),
  };
}

/** World positions of hips, knees and ankles (legs hang from the torso group, like the mesh). */
export function computeLegJoints(j: AvatarJointTargets): { left: LegJointsWorld; right: LegJointsWorld } {
  const { torsoMatrix } = computeAvatarJoints(j);
  return {
    left: legJoints(AVATAR_RIG.hipL, j.lLeg, j.lKnee, torsoMatrix),
    right: legJoints(AVATAR_RIG.hipR, j.rLeg, j.rKnee, torsoMatrix),
  };
}

/** Express a world point in the torso frame (where head, hair and torso core are fixed). */
export function toTorsoLocal(p: THREE.Vector3, torsoMatrix: THREE.Matrix4): THREE.Vector3 {
  return p.clone().applyMatrix4(torsoMatrix.clone().invert());
}

function insideEllipsoid(
  p: THREE.Vector3,
  center: readonly number[],
  radii: readonly number[],
  inflate = 0
): boolean {
  const dx = (p.x - center[0]) / (radii[0] + inflate);
  const dy = (p.y - center[1]) / (radii[1] + inflate);
  const dz = (p.z - center[2]) / (radii[2] + inflate);
  return dx * dx + dy * dy + dz * dz < 1;
}

/** Point (torso-local) inside the head sphere or the hair crown volume. */
export function insideHead(pLocal: THREE.Vector3, inflate = 0): boolean {
  return (
    insideEllipsoid(pLocal, AVATAR_RIG.head.center, AVATAR_RIG.head.radii, inflate) ||
    insideEllipsoid(pLocal, AVATAR_RIG.hair.center, AVATAR_RIG.hair.radii, inflate)
  );
}

/** Point (torso-local) inside the torso core capsule. */
export function insideTorso(pLocal: THREE.Vector3): boolean {
  const { radius, yMin, yMax, scaleX, scaleZ } = AVATAR_RIG.torso;
  const x = pLocal.x / scaleX;
  const z = pLocal.z / scaleZ;
  const y = Math.min(yMax, Math.max(yMin, pLocal.y));
  const dy = pLocal.y - y;
  return x * x + dy * dy + z * z < radius * radius;
}
