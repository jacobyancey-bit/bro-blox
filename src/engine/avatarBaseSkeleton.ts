/**
 * The BASE avatar skeleton: the one body every player avatar and NPC is built from (owner spec 2026-12-23).
 *
 * The core limbs (hips, knees, ankles, shoulders, elbows, wrists) live in avatarPoseRig.ts. This module
 * adds the detail joints the owner asked to be part of testing and motion: the neck, the fingers and thumb,
 * the toes (ball of the foot), plus the shoe socket and the hair root. Dimensions are in feet, in the rig's
 * frames (hand frame = wrist pivot, foot frame = ankle pivot). The look is a chunky toon hand: a rounded palm,
 * a thumb and three fingers of two segments each.
 *
 * Every NPC is the base skeleton plus appearance and outfit data (see avatarAnatomy.ts for the gate all
 * of them must pass); nothing here is a copy of any existing character.
 */
import * as THREE from 'three';
import { AVATAR_RIG, AVATAR_RIG_DIMENSIONS, type AvatarJointTargets } from './avatarPoseRig';

/** Detail joints on top of AvatarJointTargets. Curl values are 0 (open) .. 1 (fist). */
export interface DetailJointTargets {
  /** Head relative to the torso through the neck (radians): pitch >0 looks down. */
  neckPitch: number;
  neckYaw: number;
  neckRoll: number;
  lFingerCurl: number;
  rFingerCurl: number;
  lThumbCurl: number;
  rThumbCurl: number;
  /** Toe bend at the ball of the foot (radians, >0 = toes bend up relative to the foot, as at toe-off). */
  lToe: number;
  rToe: number;
}

export const DETAIL_LIMITS = {
  neckPitch: [-0.5, 0.6],
  neckYaw: [-1.0, 1.0],
  neckRoll: [-0.35, 0.35],
  fingerCurl: [0, 1],
  thumbCurl: [0, 1],
  toe: [-0.1, 0.75],
} as const;

export const NECK = {
  /** Neck pivot (torso frame): at the collar, under the head. */
  pivot: [0, AVATAR_RIG_DIMENSIONS.collarY, 0] as const,
  radius: 0.13,
  /** Head centre above the neck pivot. */
  headOffset: AVATAR_RIG_DIMENSIONS.headCenterY - AVATAR_RIG_DIMENSIONS.collarY,
} as const;

export const HAND = {
  /** Palm: flattened ball at the wrist pivot (palm faces the body midline at rest). */
  palmRadii: [AVATAR_RIG.handRadius * 0.82, AVATAR_RIG.handRadius * 1.0, AVATAR_RIG.handRadius * 0.95] as const,
  fingerRadius: 0.034,
  /** Two segments per finger (proximal, distal), ft. */
  fingerSegs: [0.07, 0.055] as const,
  /** Finger roots under the palm, spread front-to-back (z) in the hand frame. */
  fingerRootsZ: [0.07, 0.0, -0.07] as const,
  fingerRootY: -AVATAR_RIG.handRadius * 0.78,
  thumbRadius: 0.038,
  thumbSegs: [0.06, 0.05] as const,
  /** Thumb root on the front of the palm, angled forward and down. */
  thumbRoot: [0, -0.02, AVATAR_RIG.handRadius * 0.82] as const,
  /** Max curl angle per segment at curl = 1 (radians). */
  curlPerSeg: 1.25,
  thumbCurlPerSeg: 0.85,
} as const;

export const FOOT = {
  /** Sole below the ankle pivot. */
  soleY: -AVATAR_RIG.ankleHeightFt,
  heelZ: -0.14,
  /** Ball-of-foot (toe) joint, forward of the ankle. */
  ballZ: 0.16,
  toeTipZ: 0.3,
  halfWidth: 0.12,
  /** Bare foot height at the ball (the shoe must cover this). */
  height: 0.16,
} as const;

/**
 * Shoe meshes (foot frame, sole at FOOT.soleY): a capsule upper lying along z over a flatter sole capsule,
 * boots add a shaft. CozyAvatar renders from these numbers, and SHOE_SHELLS derives the boxes the gate uses.
 */
export const SHOE_MESH = {
  upperRadius: 0.185,
  upperLength: 0.24,
  centerZ: 0.08,
  sneakers: { lift: 0.095, scaleX: 1.08, scaleH: 0.76 },
  loafers: { lift: 0.08, scaleX: 1.02, scaleH: 0.64 },
  boots: { lift: 0.095, scaleX: 1.08, scaleH: 0.76, shaftRadius: 0.235, shaftHeight: 0.36, shaftLift: 0.24 },
} as const;

export type ShoeId = 'sneakers' | 'loafers' | 'boots';

function shellOf(id: ShoeId) {
  const m = SHOE_MESH[id];
  const half = SHOE_MESH.upperLength / 2 + SHOE_MESH.upperRadius;
  const top = 'shaftHeight' in m ? m.shaftLift + m.shaftHeight / 2 : m.lift + SHOE_MESH.upperRadius * m.scaleH;
  return { heelZ: SHOE_MESH.centerZ - half, toeZ: SHOE_MESH.centerZ + half, halfWidth: SHOE_MESH.upperRadius * m.scaleX, height: top };
}

/** Shoe shells by item id (ft, foot frame, above the sole). Every shoe must contain the bare foot. */
export const SHOE_SHELLS: Record<ShoeId, { heelZ: number; toeZ: number; halfWidth: number; height: number }> = {
  sneakers: shellOf('sneakers'),
  loafers: shellOf('loafers'),
  boots: shellOf('boots'),
};

export const HAIR_ROOT = {
  /** Hair crown attaches to the head frame here (torso frame at rest). */
  center: AVATAR_RIG.hair.center,
  radii: AVATAR_RIG.hair.radii,
} as const;

export type HandAction = 'relaxed' | 'walk' | 'run' | 'grip' | 'open' | 'point';

const FINGER_CURL: Record<HandAction, [number, number]> = {
  relaxed: [0.3, 0.2],
  walk: [0.38, 0.25],
  run: [0.62, 0.45],
  grip: [0.88, 0.7],
  open: [0.04, 0.02],
  point: [0.7, 0.55],
};

/** Finger and thumb curl for an action (owner: actions and movements dialled in per joint). */
export function handCurl(action: HandAction): { finger: number; thumb: number } {
  const [finger, thumb] = FINGER_CURL[action];
  return { finger, thumb };
}

/**
 * Toe bend from the ankle: when the ankle plantarflexes (heel up, as at toe-off) the toes stay on the
 * ground, so the toe joint bends up by about that much (capped). Flat or dorsiflexed: toes straight.
 */
export function toeFromAnkle(ankle: number): number {
  return Math.max(0, Math.min(DETAIL_LIMITS.toe[1], ankle * 0.9));
}

/**
 * Toe bend that keeps the toe tip on (not through) the floor: at toe-off and heel-strike the toes flex
 * instead of digging in. Bisects the bend in [0, max] against the world foot frame (cheap: ~12 steps).
 */
export function groundToeBend(ankle: THREE.Matrix4, shoe?: { heelZ: number; toeZ: number }, floorY = 0): number {
  const tipY = (toe: number) => footSolePoints(ankle, toe, shoe).toeTip.y;
  if (tipY(0) >= floorY) return 0;
  let lo = 0;
  let hi: number = DETAIL_LIMITS.toe[1];
  if (tipY(hi) < floorY) return hi;
  for (let k = 0; k < 12; k++) {
    const mid = (lo + hi) / 2;
    if (tipY(mid) < floorY) lo = mid;
    else hi = mid;
  }
  return hi;
}

/** Detail joints for a body pose: neck from the head bob / counter-roll, toes from the ankles, hands from the action. */
export function deriveDetailJoints(
  j: AvatarJointTargets,
  hands: { left: HandAction; right: HandAction },
  look?: { yaw?: number; pitch?: number }
): DetailJointTargets {
  const l = handCurl(hands.left);
  const r = handCurl(hands.right);
  const clamp = (v: number, [lo, hi]: readonly [number, number]) => Math.max(lo, Math.min(hi, v));
  return {
    neckPitch: clamp((j.headBobPitch ?? 0) + (look?.pitch ?? 0), DETAIL_LIMITS.neckPitch),
    neckYaw: clamp(look?.yaw ?? 0, DETAIL_LIMITS.neckYaw),
    neckRoll: clamp(j.headCounterRoll ?? 0, DETAIL_LIMITS.neckRoll),
    lFingerCurl: l.finger,
    rFingerCurl: r.finger,
    lThumbCurl: l.thumb,
    rThumbCurl: r.thumb,
    lToe: toeFromAnkle(j.lAnkle),
    rToe: toeFromAnkle(j.rAnkle),
  };
}

const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _one = new THREE.Vector3(1, 1, 1);

/**
 * Fingertip and thumb-tip positions (world) from the hand frame. `side` -1 = left, +1 = right: fingers curl
 * toward the palm, which faces the body midline (left palm +x, right palm -x).
 */
export function fingerTips(wrist: THREE.Matrix4, side: -1 | 1, curl: number, thumbCurl: number): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  const a = HAND.curlPerSeg * curl;
  // Curling rotates about z, toward the palm normal (-side * x).
  const curlZ = side * a;
  for (const z of HAND.fingerRootsZ) {
    const root = wrist.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(0, HAND.fingerRootY, z), _q.identity(), _one));
    const seg1 = root.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(), _q.setFromEuler(_e.set(0, 0, curlZ)), _one));
    const seg2 = seg1.clone().multiply(
      new THREE.Matrix4().compose(new THREE.Vector3(0, -HAND.fingerSegs[0], 0), _q.setFromEuler(_e.set(0, 0, curlZ)), _one)
    );
    out.push(new THREE.Vector3(0, -HAND.fingerSegs[1], 0).applyMatrix4(seg2));
  }
  const t = HAND.thumbCurlPerSeg * thumbCurl;
  const thumbRoot = wrist.clone().multiply(
    new THREE.Matrix4().compose(new THREE.Vector3(...HAND.thumbRoot), _q.setFromEuler(_e.set(0.6, 0, side * t)), _one)
  );
  const thumb2 = thumbRoot.clone().multiply(
    new THREE.Matrix4().compose(new THREE.Vector3(0, -HAND.thumbSegs[0], 0), _q.setFromEuler(_e.set(0, 0, side * t)), _one)
  );
  out.push(new THREE.Vector3(0, -HAND.thumbSegs[1], 0).applyMatrix4(thumb2));
  return out;
}

/** Heel, ball and toe-tip sole points (world) from the foot frame and the toe bend. */
export function footSolePoints(
  ankle: THREE.Matrix4,
  toe: number,
  shoe?: { heelZ: number; toeZ: number }
): { heel: THREE.Vector3; ball: THREE.Vector3; toeTip: THREE.Vector3 } {
  // Shod feet touch the ground with the shoe sole (longer than the bare foot).
  const heelZ = shoe?.heelZ ?? FOOT.heelZ;
  const tipZ = shoe?.toeZ ?? FOOT.toeTipZ;
  const heel = new THREE.Vector3(0, FOOT.soleY, heelZ).applyMatrix4(ankle);
  const ballM = ankle.clone().multiply(
    new THREE.Matrix4().compose(new THREE.Vector3(0, FOOT.soleY, FOOT.ballZ), _q.setFromEuler(_e.set(-toe, 0, 0)), _one)
  );
  const ball = new THREE.Vector3().applyMatrix4(ballM);
  const toeTip = new THREE.Vector3(0, 0, tipZ - FOOT.ballZ).applyMatrix4(ballM);
  return { heel, ball, toeTip };
}

/** Head centre (torso frame) after the neck rotation. */
export function headCenterAfterNeck(d: Pick<DetailJointTargets, 'neckPitch' | 'neckYaw' | 'neckRoll'>): THREE.Vector3 {
  const v = new THREE.Vector3(0, NECK.headOffset, 0).applyEuler(_e.set(d.neckPitch, d.neckYaw, d.neckRoll, 'YXZ'));
  return v.add(new THREE.Vector3(...NECK.pivot));
}
