import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  AVATAR_HEAD_SCALE,
  AVATAR_RIG,
  HAIR_TOP_Y,
  HEAD_HALF_WIDTH,
  HEAD_HEIGHT,
  JOINT_LIMITS,
  LEG_MESH,
  SEATED_THIGH_BOTTOM_Y,
  clampAvatarJointTargets,
  seatRootY,
  straightLegRadiusAt,
  computeAvatarJoints,
  computeLegJoints,
  gamePoseTargets,
  insideHead,
  insideTorso,
  locomotionPoseTargets,
  studioPoseTargets,
  toTorsoLocal,
  type AvatarJointTargets,
} from '../avatarPoseRig';
import { STUDIO_POSES } from '../../types/character';
import type { Pose } from '../../data/interactions';

/** Sample a full cycle of every oscillating pose */
const TIMES = Array.from({ length: 48 }, (_, i) => (i / 48) * Math.PI * 2);

function localJoints(j: AvatarJointTargets) {
  const w = computeAvatarJoints(j);
  const L = (p: THREE.Vector3) => toTorsoLocal(p, w.torsoMatrix);
  return {
    world: w,
    left: { shoulder: L(w.left.shoulder), elbow: L(w.left.elbow), hand: L(w.left.hand) },
    right: { shoulder: L(w.right.shoulder), elbow: L(w.right.elbow), hand: L(w.right.hand) },
  };
}

function fmt(v: THREE.Vector3) {
  return `(${v.x.toFixed(2)}, ${v.y.toFixed(2)}, ${v.z.toFixed(2)})`;
}

/** Hands and elbows never sit inside the head/hair volume; hands never inside the torso core. */
function expectNoBodyClipping(label: string, j: AvatarJointTargets) {
  const { left, right } = localJoints(j);
  for (const [side, arm] of [['left', left], ['right', right]] as const) {
    expect(insideHead(arm.hand), `${label}: ${side} hand ${fmt(arm.hand)} inside head`).toBe(false);
    expect(insideHead(arm.elbow), `${label}: ${side} elbow ${fmt(arm.elbow)} inside head`).toBe(false);
    expect(insideTorso(arm.hand), `${label}: ${side} hand ${fmt(arm.hand)} inside torso`).toBe(false);
  }
}

describe('CozyAvatar v2 pose rig geometry', () => {
  it('derives head/hair bounds from the face layout and keeps ~4.2-4.5 heads stylized preteen proportions', () => {
    expect(HAIR_TOP_Y).toBeCloseTo(
      AVATAR_RIG.head.center[1] + (0.14 + 0.55 * 0.99) * AVATAR_HEAD_SCALE[1],
      5
    );
    expect(HEAD_HALF_WIDTH).toBeCloseTo(0.55 * 1.11 * AVATAR_HEAD_SCALE[0], 5);
    const headTopY = AVATAR_RIG.head.center[1] + AVATAR_RIG.head.radii[1];
    const headsTall = headTopY / HEAD_HEIGHT;
    expect(headsTall).toBeGreaterThanOrEqual(4.2);
    expect(headsTall).toBeLessThanOrEqual(4.5);
  });

  it('keeps every arm attached at its shoulder pivot with a constant length', () => {
    const poses: AvatarJointTargets[] = [
      ...STUDIO_POSES.map((p) => studioPoseTargets(p.id, 0.7)),
      gamePoseTargets('hammer', 0.3, false, null),
      gamePoseTargets('sit', 0, true, null),
    ];
    for (const j of poses) {
      const { left, right } = localJoints(j);
      expect(left.shoulder.distanceTo(new THREE.Vector3(...AVATAR_RIG.shoulderL))).toBeLessThan(1e-6);
      expect(right.shoulder.distanceTo(new THREE.Vector3(...AVATAR_RIG.shoulderR))).toBeLessThan(1e-6);
      // normal-length articulated upperArm + forearm in every pose (no toon stretch)
      expect(left.elbow.distanceTo(left.shoulder)).toBeCloseTo(AVATAR_RIG.upperArmLength, 6);
      expect(left.hand.distanceTo(left.elbow)).toBeCloseTo(AVATAR_RIG.forearmLength, 6);
      expect(right.elbow.distanceTo(right.shoulder)).toBeCloseTo(AVATAR_RIG.upperArmLength, 6);
      expect(right.hand.distanceTo(right.elbow)).toBeCloseTo(AVATAR_RIG.forearmLength, 6);
    }
  });
});

describe('Articulated joint clamps & ankle floor grounding', () => {
  it('strictly clamps elbows forward-only and knees backward-only across all studio, game, and locomotion poses', () => {
    // Explicit out-of-range clamp test
    const bad = clampAvatarJointTargets({
      ...studioPoseTargets('idle', 0),
      lElbow: 0.9, // backward hyperextension!
      rElbow: -4.0,
      lKnee: -0.7, // forward hyperextension!
      rKnee: 3.5,
      lAnkle: 2.0,
      rAnkle: -2.0,
    });
    expect(bad.lElbow).toBe(0);
    expect(bad.rElbow).toBe(JOINT_LIMITS.elbowMin);
    expect(bad.lKnee).toBe(0);
    expect(bad.rKnee).toBe(JOINT_LIMITS.kneeMax);
    expect(bad.lAnkle).toBe(JOINT_LIMITS.ankleMax);
    expect(bad.rAnkle).toBe(JOINT_LIMITS.ankleMin);

    const samples: AvatarJointTargets[] = [
      ...STUDIO_POSES.flatMap((p) => [studioPoseTargets(p.id, 0), studioPoseTargets(p.id, 0.5)]),
      ...TIMES.map((ph) => locomotionPoseTargets({ phase: ph, isMoving: true, isRunning: false })),
      ...TIMES.map((ph) => locomotionPoseTargets({ phase: ph, isMoving: true, isRunning: true })),
      locomotionPoseTargets({ phase: 0, isMoving: false }),
      locomotionPoseTargets({ phase: 0, isMoving: false, swing: 0.8 }),
      gamePoseTargets('sit', 0, true, null),
      gamePoseTargets('hammer', 0.4, false, null),
    ];
    for (const j of samples) {
      expect(j.lElbow).toBeLessThanOrEqual(JOINT_LIMITS.elbowMax);
      expect(j.lElbow).toBeGreaterThanOrEqual(JOINT_LIMITS.elbowMin);
      expect(j.rElbow).toBeLessThanOrEqual(JOINT_LIMITS.elbowMax);
      expect(j.rElbow).toBeGreaterThanOrEqual(JOINT_LIMITS.elbowMin);
      expect(j.lKnee).toBeGreaterThanOrEqual(JOINT_LIMITS.kneeMin);
      expect(j.lKnee).toBeLessThanOrEqual(JOINT_LIMITS.kneeMax);
      expect(j.rKnee).toBeGreaterThanOrEqual(JOINT_LIMITS.kneeMin);
      expect(j.rKnee).toBeLessThanOrEqual(JOINT_LIMITS.kneeMax);
      expect(j.lAnkle).toBeGreaterThanOrEqual(JOINT_LIMITS.ankleMin);
      expect(j.lAnkle).toBeLessThanOrEqual(JOINT_LIMITS.ankleMax);
      expect(j.rAnkle).toBeGreaterThanOrEqual(JOINT_LIMITS.ankleMin);
      expect(j.rAnkle).toBeLessThanOrEqual(JOINT_LIMITS.ankleMax);
    }
  });

  it('keeps idle/standing boot soles grounded at y = 0.000 ft and ankle/foot heights valid across walk, run, sit, and twirl', () => {
    const idleLegs = computeLegJoints(studioPoseTargets('idle', 0));
    expect(idleLegs.left.soleBottom.y).toBeCloseTo(0, 5);
    expect(idleLegs.right.soleBottom.y).toBeCloseTo(0, 5);
    expect(idleLegs.left.ankle.y).toBeCloseTo(AVATAR_RIG.ankleHeightFt, 5);

    // Sit pose: ankles stay flat (lAnkle === 0), shins vertical, and seatRootY seats thighs flush on the chair
    const sit = gamePoseTargets('sit', 0, true, null);
    expect(sit.lAnkle).toBe(0);
    expect(sit.rAnkle).toBe(0);
    const sitLegs = computeLegJoints(sit);
    expect(Math.abs(sitLegs.left.soleBottom.y - sitLegs.right.soleBottom.y)).toBeLessThan(1e-5);
    for (const seatY of [1.43, 1.32, 1.5, 0.05]) {
      const thighBottomWorldY = seatRootY(seatY) + SEATED_THIGH_BOTTOM_Y;
      expect(thighBottomWorldY).toBeCloseTo(seatY, 5);
    }

    // Walk, run, and twirl: at least one foot stays near ground and neither plunges far underground
    for (const isRunning of [false, true]) {
      for (const ph of TIMES) {
        const legs = computeLegJoints(locomotionPoseTargets({ phase: ph, isMoving: true, isRunning }));
        expect(legs.left.soleBottom.y).toBeGreaterThan(-0.08);
        expect(legs.right.soleBottom.y).toBeGreaterThan(-0.08);
      }
    }
    for (const t of TIMES) {
      const legs = computeLegJoints(studioPoseTargets('twirl', t));
      expect(legs.left.soleBottom.y).toBeGreaterThan(-0.08);
      expect(legs.right.soleBottom.y).toBeGreaterThan(-0.08);
    }
  });
});

describe('Cheer pose', () => {
  it('raises both hands at least half a head above the shoulders, outside the head width, on their own side', () => {
    for (const t of TIMES) {
      const { left, right } = localJoints(studioPoseTargets('cheer', t));
      const msg = `t=${t.toFixed(2)} L${fmt(left.hand)} R${fmt(right.hand)}`;
      expect(left.hand.y, `left hand height ${msg}`).toBeGreaterThan(left.shoulder.y + HEAD_HEIGHT / 2);
      expect(right.hand.y, `right hand height ${msg}`).toBeGreaterThan(right.shoulder.y + HEAD_HEIGHT / 2);
      // a "V" at about head height: not above the hair
      expect(left.hand.y).toBeLessThan(HAIR_TOP_Y);
      expect(right.hand.y).toBeLessThan(HAIR_TOP_Y);
      // outward: left hand on -X, right on +X, clear of the head silhouette including the hand radius
      expect(left.hand.x, `left hand outside head ${msg}`).toBeLessThan(-(HEAD_HALF_WIDTH + AVATAR_RIG.handRadius));
      expect(right.hand.x, `right hand outside head ${msg}`).toBeGreaterThan(HEAD_HALF_WIDTH + AVATAR_RIG.handRadius);
      // spread wider at the hands than at the shoulders (a "Y", not arms leaning inward)
      expect(Math.abs(left.hand.x)).toBeGreaterThan(Math.abs(left.shoulder.x));
      expect(Math.abs(right.hand.x)).toBeGreaterThan(Math.abs(right.shoulder.x));
      // never behind the head
      expect(left.hand.z).toBeGreaterThan(-0.2);
      expect(right.hand.z).toBeGreaterThan(-0.2);
    }
  });

  it('keeps the whole arm out of the head and hair', () => {
    for (const t of TIMES) {
      const j = studioPoseTargets('cheer', t);
      const { left, right } = localJoints(j);
      for (const arm of [left, right]) {
        for (let s = 0; s <= 20; s++) {
          const p = arm.shoulder.clone().lerp(arm.hand, s / 20);
          expect(insideHead(p, AVATAR_RIG.sleeveRadius * 0.5), `arm sample ${fmt(p)} in head`).toBe(false);
        }
      }
    }
  });

  it('would have failed with the old flipped spread sign (regression guard)', () => {
    const old = { ...studioPoseTargets('cheer', 0), lArmZ: 0.38, rArmZ: -0.38 };
    const { left } = localJoints(old);
    expect(Math.abs(left.hand.x)).toBeLessThan(Math.abs(left.shoulder.x));
  });
});

describe('Sit pose (chair)', () => {
  it('keeps thighs horizontal and bends the knees ~90 degrees so the shins hang down', () => {
    for (const j of [gamePoseTargets('sit', 0, true, null), gamePoseTargets('eat', 0.4, true, null)]) {
      const legs = computeLegJoints(j);
      for (const leg of [legs.left, legs.right]) {
        const thigh = leg.knee.clone().sub(leg.hip);
        const shin = leg.ankle.clone().sub(leg.knee);
        expect(thigh.z, 'thigh points forward').toBeGreaterThan(AVATAR_RIG.thighLength * 0.88);
        expect(Math.abs(thigh.y), 'thigh roughly horizontal').toBeLessThan(0.1);
        expect(shin.y, 'shin hangs down').toBeLessThan(-AVATAR_RIG.shinLength * 0.88);
        expect(Math.abs(shin.z), 'shin roughly vertical').toBeLessThan(0.1);
        const kneeAngle = thigh.angleTo(shin);
        expect(kneeAngle).toBeGreaterThan(Math.PI / 2 - 0.2);
        expect(kneeAngle).toBeLessThan(Math.PI / 2 + 0.2);
      }
    }
  });

  it('keeps straight legs for floor poses and standing', () => {
    for (const pose of ['floorsit', 'read', 'stand'] as const) {
      const j = gamePoseTargets(pose, 0, pose !== 'stand', null);
      expect(j.lKnee).toBe(0);
      expect(j.rKnee).toBe(0);
    }
  });
});

describe('Standing leg has no knee crease', () => {
  it('keeps the full leg radius through the knee on a straight leg', () => {
    const knee = -AVATAR_RIG.thighLength;
    for (let y = LEG_MESH.thighCylTop; y >= knee + LEG_MESH.shinCylBottom; y -= 0.005) {
      expect(straightLegRadiusAt(y), `radius at hip-local y=${y.toFixed(3)}`).toBeCloseTo(LEG_MESH.radius, 9);
    }
  });

  it('meets the two cylinders exactly at the knee pivot', () => {
    expect(LEG_MESH.thighCylBottom).toBe(-AVATAR_RIG.thighLength);
    expect(LEG_MESH.shinCylTop).toBe(0);
  });
});

describe('Wave pose', () => {
  it('raises the right hand above the shoulder, out to the side, arm attached at the shoulder', () => {
    for (const t of TIMES) {
      const j = studioPoseTargets('wave', t);
      const { right } = localJoints(j);
      expect(right.shoulder.distanceTo(new THREE.Vector3(...AVATAR_RIG.shoulderR))).toBeLessThan(1e-6);
      expect(right.hand.y, `t=${t.toFixed(2)} hand ${fmt(right.hand)}`).toBeGreaterThan(right.shoulder.y + 0.4);
      expect(right.elbow.y).toBeGreaterThan(right.shoulder.y);
      // not covering the face: outside the head width
      expect(right.hand.x, `t=${t.toFixed(2)} hand ${fmt(right.hand)}`).toBeGreaterThan(
        HEAD_HALF_WIDTH + AVATAR_RIG.handRadius
      );
    }
  });

  it('leaves the left arm relaxed at the side', () => {
    const { left } = localJoints(studioPoseTargets('wave', 0));
    expect(left.hand.y).toBeLessThan(left.shoulder.y - AVATAR_RIG.armLength * 0.8);
    expect(left.hand.x).toBeLessThan(-0.45);
  });
});

describe('No hand inside the head or torso, in every pose', () => {
  for (const p of STUDIO_POSES) {
    it(`studio pose ${p.id}`, () => {
      for (const t of TIMES) expectNoBodyClipping(`${p.id} t=${t.toFixed(2)}`, studioPoseTargets(p.id, t));
    });
  }

  const gamePoses: { pose: Pose; seated?: boolean; carry?: string }[] = [
    { pose: 'stand' },
    { pose: 'sit', seated: true },
    { pose: 'floorsit', seated: true },
    { pose: 'read', seated: true },
    { pose: 'eat', seated: true },
    { pose: 'hammer' },
    { pose: 'carry' },
    { pose: 'carry', carry: 'lumber' },
    { pose: 'carry', carry: 'drywall' },
    { pose: 'carry', carry: 'mud' },
    { pose: 'work' },
    { pose: 'shower' },
    { pose: 'cook' },
    { pose: 'hang' },
    { pose: 'trowel' },
    { pose: 'prime' },
  ];
  for (const g of gamePoses) {
    it(`game pose ${g.pose}${g.carry ? `:${g.carry}` : ''}`, () => {
      for (const t of TIMES) {
        expectNoBodyClipping(`${g.pose} t=${t.toFixed(2)}`, gamePoseTargets(g.pose, t, !!g.seated, g.carry));
      }
    });
  }
});
