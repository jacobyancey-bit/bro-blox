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
 * - `reach` stretches the sleeve and moves the hand to `-reach` (1 = normal length).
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
  lReach: number;
  rReach: number;
}

export const AVATAR_RIG = {
  shoulderL: [-0.56, 2.76, 0] as const,
  shoulderR: [0.56, 2.76, 0] as const,
  shoulderRadius: 0.19,
  /** Distance shoulder -> hand centre at reach 1 */
  armLength: 1.0,
  /** No real elbow joint: the elbow is the middle of the straight arm */
  elbowFraction: 0.5,
  handRadius: 0.16,
  sleeveRadius: 0.17,
  head: {
    center: [0, 3.74, 0] as const,
    radii: [COZY_AVATAR_HEAD.radius * 1.06, COZY_AVATAR_HEAD.radius * 0.98, COZY_AVATAR_HEAD.radius] as const,
  },
  hair: {
    center: [
      0,
      3.74 + COZY_HAIR_CROWN.position[1],
      COZY_HAIR_CROWN.position[2],
    ] as const,
    radii: [
      COZY_HAIR_CROWN.radius * COZY_HAIR_CROWN.scale[0],
      COZY_HAIR_CROWN.radius * COZY_HAIR_CROWN.scale[1],
      COZY_HAIR_CROWN.radius * COZY_HAIR_CROWN.scale[2],
    ] as const,
  },
  /** Torso core capsule: radius 0.5, axis y 2.0..2.68, scaled [1.08, 1, 0.78] */
  torso: { radius: 0.5, yMin: 2.34 - 0.34, yMax: 2.34 + 0.34, scaleX: 1.08, scaleZ: 0.78 },
} as const;

/** Top of the hair crown in avatar-local space (no torso bounce) */
export const HAIR_TOP_Y = AVATAR_RIG.hair.center[1] + AVATAR_RIG.hair.radii[1];
/** Half-width of head + hair silhouette */
export const HEAD_HALF_WIDTH = Math.max(AVATAR_RIG.head.radii[0], AVATAR_RIG.hair.radii[0]);

const BASE: AvatarJointTargets = {
  lLeg: 0,
  rLeg: 0,
  lArm: -0.1,
  rArm: -0.1,
  lArmZ: 0,
  rArmZ: 0,
  torsoY: 0,
  lean: 0,
  lReach: 1,
  rReach: 1,
};

/** Character Studio poses (Idle, Wave, Cheer, Runway, Twirl) at time t. */
export function studioPoseTargets(pose: StudioPoseId, t: number): AvatarJointTargets {
  switch (pose) {
    case 'wave':
      // Right arm raised up and OUT to the side (never in front of the face), waving at the wrist line.
      return {
        ...BASE,
        lArm: -0.12,
        lArmZ: -0.08,
        rArm: -2.6,
        rArmZ: 0.42 + Math.sin(t * 7) * 0.16,
        torsoY: Math.sin(t * 3) * 0.02,
      };
    case 'cheer':
      // Joyful wide "Y": both arms overhead and spread outward, toon-stretched so the
      // hands clear the top of the hair (a rigid 1.0 arm tops out near head centre).
      return {
        ...BASE,
        lLeg: 0.05,
        rLeg: -0.05,
        lArm: -3.04 + Math.sin(t * 6) * 0.05,
        rArm: -3.04 - Math.sin(t * 6) * 0.05,
        lArmZ: -0.3,
        rArmZ: 0.3,
        lReach: 1.85,
        rReach: 1.85,
        torsoY: Math.abs(Math.sin(t * 5)) * 0.09,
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
  const sitLegs = { lLeg: -1.5, rLeg: -1.5 };
  switch (pose) {
    case 'sit':
      return { ...base, ...sitLegs, lArm: -0.35, rArm: -0.35 };
    case 'floorsit':
      return { ...base, lLeg: -1.55, rLeg: -1.55, lArm: -0.45, rArm: -0.45 };
    case 'read':
      return { ...base, lLeg: -1.55, rLeg: -1.55, lArm: -1.25, rArm: -1.25, lean: 0.12 };
    case 'eat':
      return {
        ...base,
        ...(seated ? sitLegs : {}),
        lArm: -0.45,
        rArm: -2.05 + 0.35 * Math.sin(t * 6),
      };
    case 'lie':
      return { ...base, lArm: -0.05, rArm: -0.05 };
    case 'work':
      return { ...base, lArm: -1.05, rArm: -1.15 + 0.12 * Math.sin(t * 7), lean: 0.12 };
    case 'shower':
      return { ...base, lArm: -2.7 + 0.18 * Math.sin(t * 8), rArm: -2.7 + 0.18 * Math.sin(t * 8 + Math.PI) };
    case 'wash':
      return { ...base, lArm: -1.2 + 0.14 * Math.sin(t * 10), rArm: -1.2 + 0.14 * Math.sin(t * 10 + Math.PI), lean: 0.1 };
    case 'cook':
      return { ...base, lArm: -1.0, rArm: -1.3 + 0.25 * Math.sin(t * 5), lean: 0.08 };
    case 'pet':
      return { ...base, torsoY: -0.45, lean: 0.35, lArm: -0.6, rArm: -1.3 + 0.22 * Math.sin(t * 6) };
    case 'hammer':
      return { ...base, lArm: -1.05, rArm: -2.45 + 1.25 * Math.max(0, Math.sin(t * 9)), lean: 0.12 };
    case 'roll':
      return { ...base, torsoY: -0.45, lean: 0.45, lArm: -1.4 + 0.25 * Math.sin(t * 4), rArm: -1.4 + 0.25 * Math.sin(t * 4) };
    case 'hang':
      return { ...base, lArm: -2.75, rArm: -2.75 + 0.1 * Math.sin(t * 6) };
    case 'trowel':
      return { ...base, lArm: -1.1, rArm: -1.7 + 0.45 * Math.sin(t * 5) };
    case 'prime':
      return { ...base, lArm: -0.6, rArm: -2.0 + 0.65 * Math.sin(t * 3) };
    case 'fold':
      return { ...base, torsoY: -0.45, lean: 0.4, lArm: -1.3 + 0.3 * Math.sin(t * 5), rArm: -1.3 + 0.3 * Math.sin(t * 5 + 0.6) };
    case 'pull':
      // Gripping the chair back and leaning back to slide it out
      return { ...base, lArm: -1.35, rArm: -1.35, lean: -0.12 };
    case 'carry':
      if (carryKind === 'lumber') return { ...base, lArm: -1.0, rArm: -2.85 };
      if (carryKind === 'drywall') return { ...base, lArm: -1.05, rArm: -0.25, rArmZ: 0.12 };
      if (carryKind === 'mud' || carryKind === 'primer') return { ...base, lArm: -0.1, rArm: 0, rArmZ: 0.18 };
      return { ...base, lArm: -1.25, rArm: -1.25 };
    case 'stand':
    default:
      return base;
  }
}

/** Sleeve mesh layout for a given reach (sleeve top stays at the shoulder, bottom follows the hand). */
export function sleeveLayout(reach: number): { centerY: number; scaleY: number; handOffsetY: number } {
  // Unstretched sleeve capsule: centre -0.42, total height 0.68 + 2*0.17 = 1.02 -> spans +0.09..-0.93
  const top = 0.09;
  const baseHeight = 1.02;
  const height = baseHeight + (reach - 1) * AVATAR_RIG.armLength;
  return { centerY: top - height / 2, scaleY: height / baseHeight, handOffsetY: -(reach - 1) * AVATAR_RIG.armLength };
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
  reach: number,
  torso: THREE.Matrix4
): ArmJointsWorld {
  const armMatrix = new THREE.Matrix4().compose(
    new THREE.Vector3(...shoulderLocal),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, 0, rotZ, 'XYZ')),
    new THREE.Vector3(1, 1, 1)
  );
  const world = torso.clone().multiply(armMatrix);
  const len = AVATAR_RIG.armLength * reach;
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
    left: armJoints(AVATAR_RIG.shoulderL, j.lArm, j.lArmZ, j.lReach, torsoMatrix),
    right: armJoints(AVATAR_RIG.shoulderR, j.rArm, j.rArmZ, j.rReach, torsoMatrix),
    torsoMatrix,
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
