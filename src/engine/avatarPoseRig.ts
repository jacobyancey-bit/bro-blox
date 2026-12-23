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
  /** Knee bend (rotation.x of the lower leg relative to the thigh; 0 = straight, >0 = backward flex) */
  lKnee: number;
  rKnee: number;
  /** Elbow bend (rotation.x of the forearm relative to the upper arm; 0 = straight, <0 = forward flex) */
  lElbow: number;
  rElbow: number;
  /** Wrist pitch/roll (rotation.x / rotation.z of hand relative to forearm) */
  lWristX: number;
  lWristZ: number;
  rWristX: number;
  rWristZ: number;
  /** Ankle pitch (rotation.x of shoe relative to shin; <0 = dorsiflex / toes up, >0 = plantarflex / toes down) */
  lAnkle: number;
  rAnkle: number;
  /** Subtle figure-8 hip yaw & roll (radians, hips drive first) */
  hipYaw?: number;
  hipRoll?: number;
  /** Subtle torso counter-rotation against hip yaw (radians) */
  torsoYaw?: number;
  /** Side-to-side shoulder/torso sway countering hip roll (radians) */
  torsoRoll?: number;
  /** Lagged vertical-bounce head pitch bob (radians) */
  headBobPitch?: number;
  /** Counter-roll on head so eyes stay level against torso sway (radians) */
  headCounterRoll?: number;
}

/** Anatomical joint limits (radians) preventing unnatural backward elbow/knee hyperextension. */
export const JOINT_LIMITS = {
  /** Elbow bends forward only (negative X): 0° straight to ~128° forward flex */
  elbowMin: -2.24,
  elbowMax: 0,
  /** Knee bends backward only (positive X): 0° straight to ~125° backward flex */
  kneeMin: 0,
  kneeMax: 2.18,
  /** Wrist pitch & roll */
  wristXMin: -0.9,
  wristXMax: 0.9,
  wristZMin: -0.6,
  wristZMax: 0.6,
  /** Ankle dorsiflexion / plantarflexion (wide enough for flat-sole deep crouch) */
  ankleMin: -1.1,
  ankleMax: 0.85,
} as const;

function clampAngle(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/** Enforces anatomical joint clamps on all hinge/ball joints (no backward elbows or forward knees). */
export function clampAvatarJointTargets(j: AvatarJointTargets): AvatarJointTargets {
  return {
    ...j,
    lElbow: clampAngle(j.lElbow, JOINT_LIMITS.elbowMin, JOINT_LIMITS.elbowMax),
    rElbow: clampAngle(j.rElbow, JOINT_LIMITS.elbowMin, JOINT_LIMITS.elbowMax),
    lKnee: clampAngle(j.lKnee, JOINT_LIMITS.kneeMin, JOINT_LIMITS.kneeMax),
    rKnee: clampAngle(j.rKnee, JOINT_LIMITS.kneeMin, JOINT_LIMITS.kneeMax),
    lWristX: clampAngle(j.lWristX, JOINT_LIMITS.wristXMin, JOINT_LIMITS.wristXMax),
    lWristZ: clampAngle(j.lWristZ, JOINT_LIMITS.wristZMin, JOINT_LIMITS.wristZMax),
    rWristX: clampAngle(j.rWristX, JOINT_LIMITS.wristXMin, JOINT_LIMITS.wristXMax),
    rWristZ: clampAngle(j.rWristZ, JOINT_LIMITS.wristZMin, JOINT_LIMITS.wristZMax),
    lAnkle: clampAngle(j.lAnkle, JOINT_LIMITS.ankleMin, JOINT_LIMITS.ankleMax),
    rAnkle: clampAngle(j.rAnkle, JOINT_LIMITS.ankleMin, JOINT_LIMITS.ankleMax),
  };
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
  /** Shoulder -> elbow pivot */
  upperArmLength: AVATAR_RIG_DIMENSIONS.armLength * 0.5,
  /** Elbow pivot -> wrist/hand centre */
  forearmLength: AVATAR_RIG_DIMENSIONS.armLength * 0.5,
  hipL: [-AVATAR_RIG_DIMENSIONS.hipHalfSpreadX, AVATAR_RIG_DIMENSIONS.hipY, 0] as const,
  hipR: [AVATAR_RIG_DIMENSIONS.hipHalfSpreadX, AVATAR_RIG_DIMENSIONS.hipY, 0] as const,
  /** Hip -> knee pivot */
  thighLength: AVATAR_RIG_DIMENSIONS.thighLength,
  /** Knee -> ankle (shoe centre) */
  shinLength: AVATAR_RIG_DIMENSIONS.shinLength,
  /** Fraction of armLength from shoulder to elbow pivot */
  elbowFraction: 0.5,
  /** Boot sole bottom offset below ankle pivot (ankle sits at y = 0.18 ft, boot sole bottom at y = 0.000 ft) */
  ankleHeightFt: AVATAR_RIG_DIMENSIONS.hipY - AVATAR_RIG_DIMENSIONS.thighLength - AVATAR_RIG_DIMENSIONS.shinLength,
  /** Grounded shoe center Y (matches 0.082 ft boot grounding spec) */
  bootGroundY: 0.082,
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

/** Underside of the horizontal seated thighs in avatar-local Y (hipY - legRadius = 1.905 ft). */
export const SEATED_THIGH_BOTTOM_Y = AVATAR_RIG_DIMENSIONS.hipY - AVATAR_RIG_DIMENSIONS.legRadius;

/** Avatar root Y offset so the seated thighs rest flush on a seat surface of height `seatY` (feet). */
export const seatRootY = (seatY: number): number => seatY - SEATED_THIGH_BOTTOM_Y;

/** Top of the hair crown in avatar-local space (no torso bounce) */
export const HAIR_TOP_Y = AVATAR_RIG.hair.center[1] + AVATAR_RIG.hair.radii[1];
/** Half-width of head + hair silhouette */
export const HEAD_HALF_WIDTH = Math.max(AVATAR_RIG.head.radii[0], AVATAR_RIG.hair.radii[0]);
/** Full height of the head sphere */
export const HEAD_HEIGHT = AVATAR_RIG.head.radii[1] * 2;

const BASE: AvatarJointTargets = {
  lLeg: 0,
  rLeg: 0,
  lArm: -0.06,
  rArm: -0.06,
  lArmZ: 0,
  rArmZ: 0,
  torsoY: 0,
  lean: 0,
  lKnee: 0,
  rKnee: 0,
  /** Natural ~11° forward elbow relaxation at idle */
  lElbow: -0.19,
  rElbow: -0.19,
  lWristX: 0.05,
  lWristZ: 0.03,
  rWristX: 0.05,
  rWristZ: -0.03,
  lAnkle: 0,
  rAnkle: 0,
};

/** Chair sit: thighs forward (horizontal), knees bent ~90 degrees so shins hang vertically & feet stay flat */
const CHAIR_SIT_LEGS = { lLeg: -1.5, rLeg: -1.5, lKnee: 1.5, rKnee: 1.5, lAnkle: 0, rAnkle: 0 };

/**
 * Procedural walk / run / idle / tool-swing locomotion pose targets driving all 12 limb joints:
 * shoulder → elbow → wrist and hip → knee → ankle.
 */
export function locomotionPoseTargets(options: {
  phase: number;
  isMoving: boolean;
  isRunning?: boolean;
  isCrouching?: boolean;
  isJumping?: boolean;
  /** Smooth 0..1 locomotion speed blend (tapers smoothly on stop instead of snapping) */
  moveBlend?: number;
  /** Smooth 0..1 run blend (defaults to isRunning ? 1 : 0) */
  runBlend?: number;
  /** Smooth 0..1 crouch blend (defaults to isCrouching ? 1 : 0) */
  crouchBlend?: number;
  /** Smooth 0..1 airborne blend (defaults to isJumping ? 1 : 0) */
  airBlend?: number;
  /** Vertical velocity in ft/s for rise/fall jump pose blending */
  vy?: number;
  /** True during a sharp reversal skid-turn */
  skidding?: boolean;
  /** Continuous eased reversal skid blend [0..1] (eases in ~40ms, out ~120ms) */
  skidBlend?: number;
  /** Brief knee-dip settle [0..1] on stop (~250ms) */
  stopSettleDip?: number;
  /** Staggered stop stance [-1..1] that relaxes to idle over ~0.6s */
  stopStagger?: number;
  /** Brief knee-dip on jump landing [0..1] (keeps boots planted on y = 0) */
  landingKneeDip?: number;
  swing?: number;
  carryKind?: string | null;
  isCarrying?: boolean;
  time?: number;
  /** Interact (E) / door-toggle reach blend [0..1] */
  interactReach?: number;
  /** Long-idle stance weight shift [-1..1] */
  idleWeightShift?: number;
}): AvatarJointTargets {
  const {
    phase,
    isMoving,
    isRunning = false,
    isCrouching = false,
    isJumping = false,
    moveBlend = isMoving ? 1 : 0,
    runBlend = isRunning ? 1 : 0,
    crouchBlend = isCrouching ? 1 : 0,
    airBlend = isJumping ? 1 : 0,
    vy = isJumping ? 6 : 0,
    skidding = false,
    skidBlend = skidding ? 1 : 0,
    stopSettleDip = 0,
    stopStagger = 0,
    landingKneeDip = 0,
    swing = 0,
    carryKind = null,
    isCarrying = false,
    time = 0,
    interactReach = 0,
    idleWeightShift = 0,
  } = options;

  const L = THREE.MathUtils.lerp;
  const r = clampAngle(runBlend, 0, 1);
  const c = clampAngle(crouchBlend, 0, 1);
  const air = clampAngle(airBlend, 0, 1);
  const move = clampAngle(moveBlend, 0, 1);

  // 1. Smoothly blended stride, knee, and arm parameters (zero binary pops)
  // Gait knees shrink as crouch deepens because the crouch itself supplies the bend
  const gaitKneeScale = 1 - 0.65 * c;
  const strideAmp = move * L(0.6, 0.81, r) * L(1, 0.72, c);
  const armAmp = move * L(0.5, 0.68, r);
  // Subtle climbing-a-ladder knee drive as the back foot pushes off during walking
  const kneePeak = L(0.76, 1.28, r) * gaitKneeScale;
  const landFlex = L(0.16, 0.24, r) * gaitKneeScale;
  const trailFlex = L(0.32, 0.52, r) * gaitKneeScale;
  const runHipBias = move * L(-0.07, -0.15, r);
  const baseFlex = move * L(0.08, 0.14, r) * gaitKneeScale;

  // Hips drive first (phase): true belt-line split lets upperBody counter-twist & shoulders counter-sway
  const sinP = Math.sin(phase);
  const cosP = Math.cos(phase);
  const groundFactor = 1 - air;
  const hipYaw =
    move * groundFactor * sinP * L(0.055, 0.1, r) * L(1, 0.7, c) + (1 - move) * idleWeightShift * 0.03;
  const hipRoll =
    move * groundFactor * cosP * L(0.025, 0.045, r) * L(1, 0.7, c) + (1 - move) * idleWeightShift * 0.025;
  // Upper-body pivot is a child of hip root: -1.7 * hipYaw in local space => -0.7 * hipYaw in world space
  const torsoYaw = -hipYaw * 1.7;
  // Shoulder roll relative to hips: -1.4 * hipRoll => gentle counter-sway in world space
  const torsoRoll = -hipRoll * 1.4;
  // Head counters net body roll so the eyes stay level
  const headCounterRoll = -(hipRoll + torsoRoll) * 0.8;
  // Fallback phase-lagged head pitch bob (CozyAvatar pairs this with damped spring lag in AvatarMotionJuice)
  const bounceLag = Math.abs(Math.sin(phase - 0.55)) - 0.6366;
  const headBobPitch = move * groundFactor * bounceLag * L(0.009, 0.018, r) * L(1, 0.7, c);

  // Staggered stop stance (front foot ~0.25 ft ahead) relaxes smoothly to idle over ~0.6s
  const stagger = clampAngle(stopStagger, -1, 1) * (1 - move) * groundFactor * (1 - c);
  let lLeg = move * (sinP * strideAmp + runHipBias) + stagger * 0.13;
  let rLeg = move * (-sinP * strideAmp + runHipBias) - stagger * 0.13;

  const idleSoftKneeL = (1 - move) * groundFactor * (1 - c) * Math.max(0, idleWeightShift) * 0.05;
  const idleSoftKneeR = (1 - move) * groundFactor * (1 - c) * Math.max(0, -idleWeightShift) * 0.05;
  // In Three.js (+Z forward, -Y down), lLeg < 0 is FORWARD and lLeg > 0 is BACKWARD.
  // As phase advances: cosP < 0 means lLeg is swinging FORWARD (knee lifts high to clear ground),
  // cosP > 0 means lLeg is sweeping BACKWARD in stance (leg planted straight pushing off ground),
  // sinP > 0 is trailing behind (trailFlex heel kick), sinP < 0 is front strike (landFlex).
  const gaitKneeL = Math.max(0, -cosP) * kneePeak + (sinP > 0 ? sinP * trailFlex : -sinP * landFlex) + baseFlex;
  const gaitKneeR = Math.max(0, cosP) * kneePeak + (sinP < 0 ? -sinP * trailFlex : sinP * landFlex) + baseFlex;
  const settleKnee = (clampAngle(stopSettleDip, 0, 1) * 0.16 + clampAngle(landingKneeDip, 0, 1) * 0.22) * groundFactor;
  let lKnee = L(idleSoftKneeL, gaitKneeL, move) + settleKnee;
  let rKnee = L(idleSoftKneeR, gaitKneeR, move) + settleKnee;
  // Slight hip counter-pitch during stop/landing knee dip keeps torso centered over soles
  lLeg -= settleKnee * 0.5;
  rLeg -= settleKnee * 0.5;

  // 2. Real crouch layered smoothly on top of both idle and crouch-walk
  // Slightly shallower crouch while moving so the trailing leg has room
  if (c > 1e-4) {
    const crouchThigh = c * L(0.72, 0.55, move);
    const crouchKnee = c * L(1.35, 1.05, move);
    lLeg -= crouchThigh;
    rLeg -= crouchThigh;
    lKnee += crouchKnee;
    rKnee += crouchKnee;
  }

  // 3. Arms trail behind torso by ~0.10 rad per joint (shoulder -> elbow -> wrist Nintendo overlap)
  const sinArm = Math.sin(phase - 0.1);
  const sinElbow = Math.sin(phase - 0.22);
  const cosWrist = Math.cos(phase - 0.34);

  let lArm: number;
  let rArm: number;
  // Outward shoulder spread keeps fists >= 0.80 ft from center when below chest height (clear of 0.64 ft belt + 0.15 ft fist)
  // Slight Nintendo cross-body inward arc engages ONLY on the high forward punch
  const armOutSpread = move * L(0.12, 0.44, r) * L(1, 0.8, c);
  const lCrossHigh = move * Math.max(0, sinArm) * 0.12 * r;
  const rCrossHigh = move * Math.max(0, -sinArm) * 0.12 * r;
  let lArmZ = idleWeightShift * -0.025 - armOutSpread + lCrossHigh;
  let rArmZ = idleWeightShift * -0.025 + armOutSpread - rCrossHigh;
  let lElbow: number;
  let rElbow: number;
  let lWristX: number;
  let rWristX: number;
  const lWristZ = 0.03;
  const rWristZ = -0.03;

  if (isCarrying) {
    const carryPose = gamePoseTargets('carry', time, false, carryKind);
    lArm = carryPose.lArm;
    rArm = carryPose.rArm;
    lArmZ = carryPose.lArmZ;
    rArmZ = carryPose.rArmZ;
    lElbow = carryPose.lElbow;
    rElbow = carryPose.rElbow;
    lWristX = carryPose.lWristX;
    rWristX = carryPose.rWristX;
  } else {
    const lSwing = -sinArm * armAmp;
    const rSwing = sinArm * armAmp;
    const idleArmWave = (1 - move) * Math.sin(time * 1.9) * 0.025;
    const swingShoulder = swing * 0.52;
    const swingElbow = swing * 0.44;
    const swingWrist = Math.sin(swing * Math.PI) * 0.36;

    // Smoothly blend symmetric walk arms <-> matched ~75-90° run arms via `r` (and calm 11.5° idle elbows)
    const walkLArm = L(-0.05 + idleArmWave, lSwing, move);
    const walkRArm = L(-0.08 - idleArmWave, rSwing, move);
    const runLArm = lSwing - 0.08;
    const runRArm = rSwing - 0.08;
    lArm = L(walkLArm, runLArm, r) - 0.25 * c;
    rArm = L(walkRArm, runRArm, r) - swingShoulder - 0.25 * c;

    const walkLElbow = L(-0.2 + idleArmWave * 0.6, -0.34 - Math.max(0, sinElbow) * 0.3, move);
    const walkRElbow = L(-0.2 - idleArmWave * 0.6, -0.34 - Math.max(0, -sinElbow) * 0.28, move);
    const runLElbow = -1.32 - Math.max(0, sinElbow) * 0.22;
    const runRElbow = -1.32 - Math.max(0, -sinElbow) * 0.22;
    lElbow = L(walkLElbow, runLElbow, r) - 0.4 * c;
    rElbow = L(walkRElbow, runRElbow, r) - swingElbow - 0.4 * c;

    lWristX = L(0.05 + idleArmWave * 0.8, cosWrist * L(0.12, 0.22, r), move);
    rWristX = L(0.04, -cosWrist * L(0.1, 0.18, r), move) - swingWrist;
  }

  // 4. Jump rise, apex, and fall poses blended smoothly via `airBlend` and vertical velocity `vy`
  let airRise = 0;
  let airTuck = 0;
  let airReach = 0;
  let airApex = 0;
  if (air > 1e-4) {
    airRise = clampAngle(vy / (12.5 * 0.55), -1, 1); // stays tucked longer on the way up
    airTuck = Math.max(0, airRise);
    airReach = Math.max(0, -airRise);
    airApex = 1 - Math.abs(airRise); // 1 at the top of the arc so legs stay bent
    const jLegL = -0.78 * airTuck - 0.25 * airReach - 0.45 * airApex;
    const jLegR = -0.44 * airTuck + 0.1 * airReach - 0.2 * airApex;
    const jKneeL = 1.22 * airTuck + 0.3 * airReach + 0.8 * airApex;
    const jKneeR = 0.94 * airTuck + 0.25 * airReach + 0.55 * airApex;
    lLeg = L(lLeg, jLegL, air);
    rLeg = L(rLeg, jLegR, air);
    lKnee = L(lKnee, jKneeL, air);
    rKnee = L(rKnee, jKneeR, air);
    if (!isCarrying) {
      lArm = L(lArm, -0.9 * airTuck - 0.55 * airApex - 0.22 * airReach, air);
      rArm = L(rArm, -1.0 * airTuck - 0.62 * airApex - 0.22 * airReach, air);
      lArmZ = L(lArmZ, -0.3 - 0.18 * airApex - 0.4 * airReach, air);
      rArmZ = L(rArmZ, 0.3 + 0.18 * airApex + 0.4 * airReach, air);
      lElbow = L(lElbow, -0.78 * airTuck - 0.58 * airApex - 0.28 * airReach, air);
      rElbow = L(rElbow, -0.82 * airTuck - 0.62 * airApex - 0.28 * airReach, air);
    }
  }

  // 5. Mario-style reversal skid pose (eased smoothly: ~40ms in, ~120ms out; clean non-crossing brace)
  const skid = clampAngle(skidBlend ?? (skidding ? 1 : 0), 0, 1) * (air < 0.3 ? 1 - air / 0.3 : 0);
  if (skid > 1e-4) {
    lLeg = L(lLeg, -0.45, skid);
    rLeg = L(rLeg, 0.28, skid);
    lKnee = L(lKnee, 0.3, skid);
    rKnee = L(rKnee, 0.48, skid);
    if (!isCarrying) {
      lArm = L(lArm, -0.95, skid);
      rArm = L(rArm, -0.95, skid);
      lArmZ = L(lArmZ, -0.32, skid);
      rArmZ = L(rArmZ, 0.32, skid);
      lElbow = L(lElbow, -0.22, skid);
      rElbow = L(rElbow, -0.22, skid);
    }
  }

  // After all leg angles are final (gait + crouch + air + skid), cap knees so crouch-walk never kneels
  lKnee = Math.min(lKnee, 1.6);
  rKnee = Math.min(rKnee, 1.6);

  // 6. Interact (E) / Door toggle crisp right-arm reach gesture
  let interactLean = 0;
  if (interactReach > 0.001 && !isCarrying) {
    const w = clampAngle(interactReach, 0, 1);
    rArm = L(rArm, -1.18, w);
    rArmZ = L(rArmZ, 0.14, w);
    rElbow = L(rElbow, -0.34, w);
    rWristX = L(rWristX, -0.26, w);
    interactLean = 0.09 * w;
  }

  // Upper body leans forward slightly while walking, deepening naturally when running
  const finalLean = L(L(0.08 * move, 0.15, r), -0.4, skid) + 0.32 * c + interactLean;

  // Recompute ankles from final world-space leg/knee/lean angles so planted boots stay 100% flat in crouch & settle
  const ankleAmp = L(0.18, 0.28, r);
  const flatAnkleL = clampAngle(-(finalLean + lLeg + lKnee), JOINT_LIMITS.ankleMin, JOINT_LIMITS.ankleMax);
  const flatAnkleR = clampAngle(-(finalLean + rLeg + rKnee), JOINT_LIMITS.ankleMin, JOINT_LIMITS.ankleMax);
  const crouchAnkleL = clampAngle(
    flatAnkleL + (move > 0.05 ? Math.max(0, -sinP) * ankleAmp * 0.25 * move : 0),
    JOINT_LIMITS.ankleMin,
    JOINT_LIMITS.ankleMax
  );
  const crouchAnkleR = clampAngle(
    flatAnkleR + (move > 0.05 ? Math.max(0, sinP) * ankleAmp * 0.25 * move : 0),
    JOINT_LIMITS.ankleMin,
    JOINT_LIMITS.ankleMax
  );
  const standAnkleL = L(
    clampAngle(-(finalLean + lLeg + lKnee), JOINT_LIMITS.ankleMin, JOINT_LIMITS.ankleMax),
    clampAngle(-(lLeg + lKnee) * 0.35 + sinP * ankleAmp, JOINT_LIMITS.ankleMin, JOINT_LIMITS.ankleMax),
    move
  );
  const standAnkleR = L(
    clampAngle(-(finalLean + rLeg + rKnee), JOINT_LIMITS.ankleMin, JOINT_LIMITS.ankleMax),
    clampAngle(-(rLeg + rKnee) * 0.35 - sinP * ankleAmp, JOINT_LIMITS.ankleMin, JOINT_LIMITS.ankleMax),
    move
  );
  let lAnkle = L(standAnkleL, crouchAnkleL, c);
  let rAnkle = L(standAnkleR, crouchAnkleR, c);
  if (air > 1e-4) {
    lAnkle = L(lAnkle, 0.28 * airTuck + 0.16 * airApex - 0.14 * airReach, air);
    rAnkle = L(rAnkle, 0.28 * airTuck + 0.16 * airApex - 0.14 * airReach, air);
  }

  // Foot-planting step: compute exact lowest boot point (including heel/toe half-length 0.22 ft when tilted)
  // so boots land flush on y = 0.000 ft with zero floor sink in crouch idle, crouch-walk, stop dip, and landing
  const T = AVATAR_RIG_DIMENSIONS.thighLength;
  const S = AVATAR_RIG_DIMENSIONS.shinLength;
  const hipY = AVATAR_RIG.hipL[1];
  const ankleH = AVATAR_RIG.ankleHeightFt;
  const bootLowestYAtZeroTorso = (leg: number, knee: number, ankle: number) => {
    const soleCenterY =
      hipY * Math.cos(finalLean) -
      T * Math.cos(finalLean + leg) -
      S * Math.cos(finalLean + leg + knee) -
      ankleH * Math.cos(finalLean + leg + knee + ankle);
    const tiltDrop = 0.22 * Math.abs(Math.sin(finalLean + leg + knee + ankle));
    return soleCenterY - tiltDrop;
  };
  const lowestBootY = Math.min(
    bootLowestYAtZeroTorso(lLeg, lKnee, lAnkle),
    bootLowestYAtZeroTorso(rLeg, rKnee, rAnkle)
  );
  // Apply exact foot-planting drop for crouch, stop/landing knee dips, and any pose where boots would dip below y = 0
  // Walking keeps a foot on the floor (no hover at mid-stride); crouches, dips and sinks plant as before.
  const plantWeight = Math.max(c, settleKnee > 1e-4 ? 1 : 0, lowestBootY < 0 ? 1 : 0, move * (1 - r)) * groundFactor;
  const bodyDrop = lowestBootY * plantWeight;

  return clampAvatarJointTargets({
    lLeg,
    rLeg,
    lArm,
    rArm,
    lArmZ,
    rArmZ,
    torsoY: -bodyDrop,
    lean: finalLean,
    lKnee,
    rKnee,
    lElbow,
    rElbow,
    lWristX,
    lWristZ,
    rWristX,
    rWristZ,
    lAnkle,
    rAnkle,
    hipYaw,
    hipRoll,
    torsoYaw,
    torsoRoll,
    headBobPitch,
    headCounterRoll,
  });
}

/** Character Studio poses (Idle, Wave, Cheer, Runway, Twirl) at time t. */
export function studioPoseTargets(pose: StudioPoseId, t: number): AvatarJointTargets {
  switch (pose) {
    case 'wave':
      // Right arm raised up and OUT to the side with a lively elbow wave & wrist flick
      return clampAvatarJointTargets({
        ...BASE,
        lArm: -0.08,
        lArmZ: -0.08,
        lElbow: -0.22,
        rArm: -2.62,
        rArmZ: 0.72 + Math.sin(t * 7) * 0.1,
        rElbow: -0.24 - Math.max(0, Math.sin(t * 7 - 0.35)) * 0.16,
        rWristZ: Math.sin(t * 7 - 0.6) * 0.22,
        torsoY: Math.sin(t * 3) * 0.02,
      });
    case 'cheer':
      // Joyful wide "V": arms raised slightly forward & well outside head silhouette in front and side views
      return clampAvatarJointTargets({
        ...BASE,
        lLeg: 0.05,
        rLeg: -0.05,
        lArm: -2.86 + Math.sin(t * 6) * 0.04,
        rArm: -2.86 - Math.sin(t * 6) * 0.04,
        lArmZ: -0.72,
        rArmZ: 0.72,
        lElbow: -0.08,
        rElbow: -0.08,
        lWristZ: -0.1,
        rWristZ: 0.1,
        torsoY: Math.abs(Math.sin(t * 5)) * 0.08,
      });
    case 'runway':
      return clampAvatarJointTargets({
        ...BASE,
        lLeg: -0.16,
        rLeg: 0.14,
        lKnee: 0.08,
        rKnee: 0.14,
        lAnkle: 0.08,
        rAnkle: -0.14,
        lArm: -0.25,
        lArmZ: -0.32,
        lElbow: -0.45,
        rArm: -0.14,
        rArmZ: 0.14,
        rElbow: -0.24,
        torsoY: Math.sin(t * 2.2) * 0.018,
      });
    case 'twirl':
      return clampAvatarJointTargets({
        ...BASE,
        lLeg: Math.sin(t * 5) * 0.12,
        rLeg: -Math.sin(t * 5) * 0.12,
        lKnee: Math.max(0, Math.cos(t * 5)) * 0.18,
        rKnee: Math.max(0, -Math.cos(t * 5)) * 0.18,
        lArm: -0.32,
        rArm: -0.32,
        lArmZ: -0.62,
        rArmZ: 0.62,
        lElbow: -0.24,
        rElbow: -0.24,
        lWristZ: -0.14,
        rWristZ: 0.14,
        torsoY: Math.abs(Math.sin(t * 5)) * 0.04,
      });
    case 'idle':
    default:
      return clampAvatarJointTargets({
        ...BASE,
        lArm: -0.04,
        rArm: -0.24,
        lElbow: -0.18,
        rElbow: -0.24,
      });
  }
}

/** Gameplay activity poses at time t. Arms/legs: negative x = forward/up. */
/**
 * Plants both soles flat on y = 0 (owner spec: feet, ankles and toes never through the floor, never
 * hovering). Analytic two-link IK per leg in the sagittal plane: from the hip (after torso drop and lean)
 * to an ankle at sole height under the rest stance; the ankle then levels the sole. If the floor is out of
 * reach the torso drops just enough. Used by every standing game pose.
 */
export function plantFeetOnGround(j: AvatarJointTargets): AvatarJointTargets {
  const T = AVATAR_RIG.thighLength;
  const S = AVATAR_RIG.shinLength;
  const ankleH = AVATAR_RIG.ankleHeightFt;
  const hipY = AVATAR_RIG.hipL[1];
  let torsoY = j.torsoY;
  const lean = j.lean;
  // Hip in world (y, z): torso translates by torsoY then rotates by lean about the origin.
  const hipAt = (ty: number) => ({ y: (hipY + ty) * Math.cos(lean), z: (hipY + ty) * Math.sin(lean) });
  for (let iter = 0; iter < 4; iter++) {
    const h = hipAt(torsoY);
    const d = Math.hypot(h.y - ankleH, h.z);
    const reach = T + S - 1e-7;
    if (d <= reach) break;
    torsoY -= (d - reach) / Math.max(0.2, Math.cos(lean));
  }
  const solve = (ty: number) => {
    const h = hipAt(ty);
    // Target ankle at (y = ankleH, z = 0): u = forward offset (as -z), v = downward drop.
    const u = h.z;
    const v = h.y - ankleH;
    const cosK = Math.max(-1, Math.min(1, (u * u + v * v - T * T - S * S) / (2 * T * S)));
    // At full reach the leg is exactly straight (no float residue bend).
    const knee = cosK > 1 - 1e-5 ? 0 : Math.acos(cosK);
    const phi1 = Math.atan2(u, v) - Math.atan2(S * Math.sin(knee), T + S * Math.cos(knee));
    return { leg: phi1 - lean, knee, ankle: -(phi1 + knee) };
  };
  let sol = solve(torsoY);
  // A squat deeper than the ankle can level: rise a little instead of tipping the toes into the floor.
  for (let iter = 0; iter < 24 && sol.ankle < JOINT_LIMITS.ankleMin; iter++) {
    torsoY += 0.02;
    sol = solve(torsoY);
  }
  const { leg, knee, ankle } = sol;
  return clampAvatarJointTargets({ ...j, torsoY, lLeg: leg, rLeg: leg, lKnee: knee, rKnee: knee, lAnkle: ankle, rAnkle: ankle });
}

/** Game poses where she stands (feet planted); the rest are seated, lying or on the floor. */
const STANDING_GAME_POSES = new Set<Pose>(['stand', 'eat', 'work', 'shower', 'wash', 'cook', 'pet', 'carry', 'hammer', 'roll', 'hang', 'trowel', 'prime', 'fold', 'pull']);

export function gamePoseTargets(
  pose: Pose,
  t: number,
  seated: boolean,
  carryKind: string | null | undefined
): AvatarJointTargets {
  const raw = rawGamePoseTargets(pose, t, seated, carryKind);
  return !seated && STANDING_GAME_POSES.has(pose) ? plantFeetOnGround(raw) : raw;
}

function rawGamePoseTargets(
  pose: Pose,
  t: number,
  seated: boolean,
  carryKind: string | null | undefined
): AvatarJointTargets {
  const base = BASE;
  switch (pose) {
    case 'sit':
      return clampAvatarJointTargets({
        ...base,
        ...CHAIR_SIT_LEGS,
        lArm: -0.22,
        rArm: -0.22,
        lElbow: -0.58,
        rElbow: -0.58,
        lWristX: 0.12,
        rWristX: 0.12,
      });
    // Floor poses (fireplace, TV fallback, reading spot) keep straight legs out in front
    case 'floorsit':
      return clampAvatarJointTargets({
        ...base,
        lLeg: -1.55,
        rLeg: -1.55,
        lArm: -0.3,
        rArm: -0.3,
        lElbow: -0.45,
        rElbow: -0.45,
      });
    case 'read':
      return clampAvatarJointTargets({
        ...base,
        lLeg: -1.55,
        rLeg: -1.55,
        lArm: -0.82,
        rArm: -0.82,
        lElbow: -0.78,
        rElbow: -0.78,
        lWristX: -0.15,
        rWristX: -0.15,
        lean: 0.12,
      });
    case 'eat':
      return clampAvatarJointTargets({
        ...base,
        ...(seated ? CHAIR_SIT_LEGS : {}),
        lArm: -0.28,
        lElbow: -0.52,
        rArm: -1.35 + 0.22 * Math.sin(t * 6),
        rElbow: -0.95 + 0.25 * Math.sin(t * 6 - 0.3),
        rArmZ: 0.3,
      });
    case 'lie':
      return clampAvatarJointTargets({ ...base, lArm: -0.05, rArm: -0.05, lElbow: -0.12, rElbow: -0.12 });
    case 'work':
      return clampAvatarJointTargets({
        ...base,
        lArm: -0.68,
        rArm: -0.76 + 0.1 * Math.sin(t * 7),
        lElbow: -0.62,
        rElbow: -0.68 + 0.14 * Math.sin(t * 7 - 0.3),
        lean: 0.12,
      });
    case 'shower':
      return clampAvatarJointTargets({
        ...base,
        lArm: -2.55 + 0.16 * Math.sin(t * 8),
        rArm: -2.55 + 0.16 * Math.sin(t * 8 + Math.PI),
        lArmZ: -0.5,
        rArmZ: 0.5,
        lElbow: -0.38,
        rElbow: -0.38,
      });
    case 'wash':
      return clampAvatarJointTargets({
        ...base,
        lArm: -0.82 + 0.12 * Math.sin(t * 10),
        rArm: -0.82 + 0.12 * Math.sin(t * 10 + Math.PI),
        lElbow: -0.65,
        rElbow: -0.65,
        lean: 0.1,
      });
    case 'cook':
      return clampAvatarJointTargets({
        ...base,
        lArm: -0.66,
        rArm: -0.86 + 0.2 * Math.sin(t * 5),
        lElbow: -0.58,
        rElbow: -0.68 + 0.18 * Math.sin(t * 5 - 0.3),
        lean: 0.08,
      });
    case 'pet':
      return clampAvatarJointTargets({
        ...base,
        torsoY: -0.45,
        lean: 0.35,
        lKnee: 0.32,
        rKnee: 0.32,
        lArm: -0.45,
        rArm: -0.95 + 0.18 * Math.sin(t * 6),
        lElbow: -0.35,
        rElbow: -0.52,
      });
    case 'hammer':
      return clampAvatarJointTargets({
        ...base,
        lArm: -0.65,
        lElbow: -0.48,
        rArm: -1.32 + 0.55 * Math.max(0, Math.sin(t * 9)),
        rElbow: -0.34 - 0.24 * Math.max(0, Math.sin(t * 9 - 0.28)),
        rWristX: -0.16 * Math.max(0, Math.sin(t * 9 - 0.5)),
        rArmZ: 0.48,
        lean: 0.08,
      });
    case 'roll':
      return clampAvatarJointTargets({
        ...base,
        torsoY: -0.45,
        lean: 0.45,
        lArm: -1.05 + 0.2 * Math.sin(t * 4),
        rArm: -1.05 + 0.2 * Math.sin(t * 4),
        lElbow: -0.55,
        rElbow: -0.55,
      });
    case 'hang':
      return clampAvatarJointTargets({
        ...base,
        lArm: -2.6,
        rArm: -2.6 + 0.1 * Math.sin(t * 6),
        lArmZ: -0.5,
        rArmZ: 0.5,
        lElbow: -0.24,
        rElbow: -0.24,
      });
    case 'trowel':
      return clampAvatarJointTargets({
        ...base,
        lArm: -0.78,
        lElbow: -0.55,
        rArm: -1.25 + 0.38 * Math.sin(t * 5),
        rElbow: -0.68 + 0.22 * Math.sin(t * 5 - 0.3),
      });
    case 'prime':
      return clampAvatarJointTargets({
        ...base,
        lArm: -0.45,
        lElbow: -0.35,
        rArm: -1.65 + 0.55 * Math.sin(t * 3),
        rElbow: -0.52 + 0.2 * Math.sin(t * 3 - 0.3),
        rArmZ: 0.38,
      });
    case 'fold':
      return clampAvatarJointTargets({
        ...base,
        torsoY: -0.45,
        lean: 0.4,
        lArm: -0.95 + 0.24 * Math.sin(t * 5),
        rArm: -0.95 + 0.24 * Math.sin(t * 5 + 0.6),
        lElbow: -0.62,
        rElbow: -0.62,
      });
    case 'pull':
      // Gripping the chair back and leaning back to slide it out
      return clampAvatarJointTargets({
        ...base,
        lArm: -1.1,
        rArm: -1.1,
        lElbow: -0.42,
        rElbow: -0.42,
        lean: -0.12,
      });
    case 'carry':
      if (carryKind === 'lumber') {
        return clampAvatarJointTargets({ ...base, lArm: -0.72, lElbow: -0.48, rArm: -2.55, rElbow: -0.45, rArmZ: 0.52 });
      }
      if (carryKind === 'drywall') {
        return clampAvatarJointTargets({ ...base, lArm: -0.75, lElbow: -0.52, rArm: -0.18, rElbow: -0.24, rArmZ: 0.12 });
      }
      if (carryKind === 'mud' || carryKind === 'primer') {
        return clampAvatarJointTargets({ ...base, lArm: -0.08, lElbow: -0.18, rArm: 0, rElbow: -0.16, rArmZ: 0.18 });
      }
      return clampAvatarJointTargets({ ...base, lArm: -0.82, rArm: -0.82, lElbow: -0.75, rElbow: -0.75 });
    case 'stand':
    default:
      return clampAvatarJointTargets(base);
  }
}

export interface ArmJointsWorld {
  shoulder: THREE.Vector3;
  elbow: THREE.Vector3;
  wrist: THREE.Vector3;
  hand: THREE.Vector3;
  /** Hand frame (wrist pivot): fingers and held items hang from it. */
  wristMatrix: THREE.Matrix4;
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
  elbowX: number,
  wristX: number,
  wristZ: number,
  torso: THREE.Matrix4
): ArmJointsWorld {
  const upperLen = AVATAR_RIG.upperArmLength;
  const foreLen = AVATAR_RIG.forearmLength;
  const shoulderM = torso.clone().multiply(
    new THREE.Matrix4().compose(
      new THREE.Vector3(...shoulderLocal),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, 0, rotZ, 'XYZ')),
      new THREE.Vector3(1, 1, 1)
    )
  );
  const elbowM = shoulderM.clone().multiply(
    new THREE.Matrix4().compose(
      new THREE.Vector3(0, -upperLen, 0),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(elbowX, 0, 0, 'XYZ')),
      new THREE.Vector3(1, 1, 1)
    )
  );
  const wristM = elbowM.clone().multiply(
    new THREE.Matrix4().compose(
      new THREE.Vector3(0, -foreLen, 0),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(wristX, 0, wristZ, 'XYZ')),
      new THREE.Vector3(1, 1, 1)
    )
  );
  const wrist = new THREE.Vector3(0, 0, 0).applyMatrix4(wristM);
  return {
    shoulder: new THREE.Vector3(0, 0, 0).applyMatrix4(shoulderM),
    elbow: new THREE.Vector3(0, 0, 0).applyMatrix4(elbowM),
    wrist,
    hand: wrist.clone(),
    wristMatrix: wristM,
  };
}

/** World positions (root at origin, no root spin) of shoulders, elbows, wrists and hands for joint targets. */
export function computeAvatarJoints(j: AvatarJointTargets): AvatarJointsWorld {
  const torsoMatrix = new THREE.Matrix4().compose(
    new THREE.Vector3(0, j.torsoY, 0),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(j.lean, 0, 0)),
    new THREE.Vector3(1, 1, 1)
  );
  return {
    left: armJoints(AVATAR_RIG.shoulderL, j.lArm, j.lArmZ, j.lElbow, j.lWristX, j.lWristZ, torsoMatrix),
    right: armJoints(AVATAR_RIG.shoulderR, j.rArm, j.rArmZ, j.rElbow, j.rWristX, j.rWristZ, torsoMatrix),
    torsoMatrix,
  };
}

export interface LegJointsWorld {
  hip: THREE.Vector3;
  knee: THREE.Vector3;
  ankle: THREE.Vector3;
  soleBottom: THREE.Vector3;
  /** Foot frame (ankle pivot): heel, ball and toes are placed from it. */
  ankleMatrix: THREE.Matrix4;
}

function legJoints(
  hipLocal: readonly [number, number, number],
  hipX: number,
  knee: number,
  ankleX: number,
  torso: THREE.Matrix4
): LegJointsWorld {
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
  const ankleM = shin.clone().multiply(
    new THREE.Matrix4().compose(
      new THREE.Vector3(0, -AVATAR_RIG.shinLength, 0),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(ankleX, 0, 0)),
      new THREE.Vector3(1, 1, 1)
    )
  );
  return {
    hip: new THREE.Vector3().applyMatrix4(thigh),
    knee: new THREE.Vector3().applyMatrix4(shin),
    ankle: new THREE.Vector3().applyMatrix4(ankleM),
    soleBottom: new THREE.Vector3(0, -AVATAR_RIG.ankleHeightFt, 0).applyMatrix4(ankleM),
    ankleMatrix: ankleM,
  };
}

/** World positions of hips, knees, ankles, and boot soles (legs hang from the torso group, like the mesh). */
export function computeLegJoints(j: AvatarJointTargets): { left: LegJointsWorld; right: LegJointsWorld } {
  const { torsoMatrix } = computeAvatarJoints(j);
  return {
    left: legJoints(AVATAR_RIG.hipL, j.lLeg, j.lKnee, j.lAnkle, torsoMatrix),
    right: legJoints(AVATAR_RIG.hipR, j.rLeg, j.rKnee, j.rAnkle, torsoMatrix),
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
