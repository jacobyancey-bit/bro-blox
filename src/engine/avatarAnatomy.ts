/**
 * Base-avatar anatomy gate (owner spec 2026-12-23): fingers, toes, hair, shoes, feet, ankles, wrists, elbows
 * and neck are all checked for every pose the game plays. The base avatar and every NPC built from it must
 * return no issues. Pure (three.js math only); swept by src/engine/__tests__/avatarAnatomy.test.ts.
 */
import * as THREE from 'three';
import {
  AVATAR_RIG,
  JOINT_LIMITS,
  computeAvatarJoints,
  computeLegJoints,
  insideHead,
  insideTorso,
  toTorsoLocal,
  type AvatarJointTargets,
} from './avatarPoseRig';
import {
  DETAIL_LIMITS,
  FOOT,
  HAIR_ROOT,
  NECK,
  SHOE_SHELLS,
  fingerTips,
  footSolePoints,
  headCenterAfterNeck,
  type DetailJointTargets,
  type ShoeId,
} from './avatarBaseSkeleton';

export type AnatomyPart = 'fingers' | 'toes' | 'hair' | 'shoes' | 'feet' | 'ankles' | 'wrists' | 'elbows' | 'neck';

export interface AnatomyIssue {
  part: AnatomyPart;
  detail: string;
}

export interface AnatomyContext {
  /** Feet are expected on the ground (standing, walking): at least one sole touches y = 0. */
  grounded: boolean;
  /** Hands may touch the face (eating, phone): fingertips may graze the head surface. */
  handsNearFace?: boolean;
  /** Running has a flight phase: both feet may leave the floor. */
  flightAllowed?: boolean;
  /** Shoes worn (default sneakers); null = barefoot. */
  shoe?: ShoeId | null;
}

/** Ground tolerance (ft): soles and toes may sit this far below y = 0 (shoe rubber), no more. */
export const GROUND_TOL_FT = 0.04;
/** A grounded pose has a sole within this of the floor. */
export const SUPPORT_TOL_FT = 0.08;

const within = (v: number, lo: number, hi: number, eps = 1e-6) => v >= lo - eps && v <= hi + eps;

/** All issues for one body pose plus its detail joints. Empty = passes. */
export function checkAnatomy(j: AvatarJointTargets, d: DetailJointTargets, ctx: AnatomyContext): AnatomyIssue[] {
  const out: AnatomyIssue[] = [];
  const add = (part: AnatomyPart, detail: string) => out.push({ part, detail });
  const fmt = (v: number) => v.toFixed(3);

  // Joint limits.
  for (const side of ['l', 'r'] as const) {
    const elbow = j[`${side}Elbow`];
    if (!within(elbow, JOINT_LIMITS.elbowMin, JOINT_LIMITS.elbowMax)) add('elbows', `${side} elbow ${fmt(elbow)} outside limits`);
    const wx = j[`${side}WristX`], wz = j[`${side}WristZ`];
    if (!within(wx, JOINT_LIMITS.wristXMin, JOINT_LIMITS.wristXMax) || !within(wz, JOINT_LIMITS.wristZMin, JOINT_LIMITS.wristZMax))
      add('wrists', `${side} wrist ${fmt(wx)}/${fmt(wz)} outside limits`);
    const ankle = j[`${side}Ankle`];
    if (!within(ankle, JOINT_LIMITS.ankleMin, JOINT_LIMITS.ankleMax)) add('ankles', `${side} ankle ${fmt(ankle)} outside limits`);
    const curl = d[`${side}FingerCurl`], thumb = d[`${side}ThumbCurl`];
    if (!within(curl, ...DETAIL_LIMITS.fingerCurl) || !within(thumb, ...DETAIL_LIMITS.thumbCurl)) add('fingers', `${side} curl ${fmt(curl)}/${fmt(thumb)} outside 0..1`);
    const toe = d[`${side}Toe`];
    if (!within(toe, ...DETAIL_LIMITS.toe)) add('toes', `${side} toe ${fmt(toe)} outside limits`);
  }
  if (!within(d.neckPitch, ...DETAIL_LIMITS.neckPitch) || !within(d.neckYaw, ...DETAIL_LIMITS.neckYaw) || !within(d.neckRoll, ...DETAIL_LIMITS.neckRoll))
    add('neck', `neck ${fmt(d.neckPitch)}/${fmt(d.neckYaw)}/${fmt(d.neckRoll)} outside limits`);

  // Arms: elbows, palms and fingertips never inside the torso or head.
  const arms = computeAvatarJoints(j);
  const torso = arms.torsoMatrix;
  for (const [side, arm, sign] of [['l', arms.left, -1], ['r', arms.right, 1]] as const) {
    const elbowL = toTorsoLocal(arm.elbow.clone(), torso);
    if (insideTorso(elbowL)) add('elbows', `${side} elbow inside the torso`);
    if (insideHead(elbowL)) add('elbows', `${side} elbow inside the head`);
    const palmL = toTorsoLocal(arm.wrist.clone(), torso);
    if (insideTorso(palmL)) add('wrists', `${side} palm inside the torso`);
    if (insideHead(palmL, ctx.handsNearFace ? -0.06 : 0)) add('wrists', `${side} palm inside the head`);
    const tips = fingerTips(arm.wristMatrix, sign, d[`${side}FingerCurl`], d[`${side}ThumbCurl`]);
    tips.forEach((tip, k) => {
      const tl = toTorsoLocal(tip.clone(), torso);
      const name = k === tips.length - 1 ? 'thumb' : `finger ${k + 1}`;
      if (insideTorso(tl)) add('fingers', `${side} ${name} inside the torso`);
      if (insideHead(tl, ctx.handsNearFace ? -0.06 : 0)) add('fingers', `${side} ${name} inside the head`);
      if (tip.y < -GROUND_TOL_FT) add('fingers', `${side} ${name} below the ground (${fmt(tip.y)})`);
    });
  }

  // Legs: ankles above ground, heel/ball/toe never through the floor, a sole on the floor when grounded.
  const legs = computeLegJoints(j);
  let lowestSole = Infinity;
  for (const [side, leg] of [['l', legs.left], ['r', legs.right]] as const) {
    if (leg.ankle.y < FOOT.soleY * -1 - GROUND_TOL_FT - 0.2) add('ankles', `${side} ankle pivot too low (${fmt(leg.ankle.y)})`);
    const shoe = ctx.shoe === null ? undefined : SHOE_SHELLS[ctx.shoe ?? 'sneakers'];
    const sole = footSolePoints(leg.ankleMatrix, d[`${side}Toe`], shoe);
    for (const [name, p] of [['heel', sole.heel], ['ball', sole.ball]] as const) {
      if (p.y < -GROUND_TOL_FT) add('feet', `${side} ${name} below the ground (${fmt(p.y)})`);
      lowestSole = Math.min(lowestSole, p.y);
    }
    if (sole.toeTip.y < -GROUND_TOL_FT) add('toes', `${side} toe tip below the ground (${fmt(sole.toeTip.y)})`);
  }
  if (ctx.grounded && !ctx.flightAllowed && lowestSole > SUPPORT_TOL_FT) add('feet', `no sole on the floor (lowest ${fmt(lowestSole)})`);

  // Neck: the chin stays above the collar and the head clear of the chest.
  const head = headCenterAfterNeck(d);
  const chinY = head.y - AVATAR_RIG.head.radii[1] * Math.cos(d.neckPitch);
  if (chinY < NECK.pivot[1] - 0.12) add('neck', `chin sinks into the collar (${fmt(chinY)} vs ${fmt(NECK.pivot[1])})`);
  if (head.distanceTo(new THREE.Vector3(...NECK.pivot)) < NECK.headOffset - 1e-3) add('neck', 'neck compressed');
  return out;
}

/** Static checks that do not depend on the pose: every shoe holds the bare foot, the hair crown caps the head. */
export function checkOutfitAnatomy(): AnatomyIssue[] {
  const out: AnatomyIssue[] = [];
  for (const [id, s] of Object.entries(SHOE_SHELLS) as [ShoeId, (typeof SHOE_SHELLS)[ShoeId]][]) {
    if (s.heelZ > FOOT.heelZ) out.push({ part: 'shoes', detail: `${id}: heel ${s.heelZ.toFixed(3)} short of the foot ${FOOT.heelZ}` });
    if (s.toeZ < FOOT.toeTipZ) out.push({ part: 'shoes', detail: `${id}: toe ${s.toeZ.toFixed(3)} short of the toes ${FOOT.toeTipZ}` });
    if (s.halfWidth < FOOT.halfWidth) out.push({ part: 'shoes', detail: `${id}: narrower than the foot` });
    if (s.height < FOOT.height) out.push({ part: 'shoes', detail: `${id}: lower than the foot` });
  }
  const h = HAIR_ROOT, hd = AVATAR_RIG.head;
  const hairTop = h.center[1] + h.radii[1];
  const headTop = hd.center[1] + hd.radii[1];
  if (hairTop < headTop) out.push({ part: 'hair', detail: `crown top ${hairTop.toFixed(3)} under the head top ${headTop.toFixed(3)}` });
  if (h.radii[0] < hd.radii[0] * 0.95) out.push({ part: 'hair', detail: 'crown narrower than the head' });
  if (h.center[2] < -0.2) out.push({ part: 'hair', detail: 'crown sits too far back' });
  return out;
}
