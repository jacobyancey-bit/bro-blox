import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  AVATAR_RIG,
  HAIR_TOP_Y,
  HEAD_HALF_WIDTH,
  computeAvatarJoints,
  gamePoseTargets,
  insideHead,
  insideTorso,
  sleeveLayout,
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
  it('derives head/hair bounds from the face layout', () => {
    expect(HAIR_TOP_Y).toBeCloseTo(3.74 + 0.14 + 0.55 * 0.99, 5);
    expect(HEAD_HALF_WIDTH).toBeCloseTo(0.55 * 1.11, 5);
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
      expect(left.hand.distanceTo(left.shoulder)).toBeCloseTo(AVATAR_RIG.armLength * j.lReach, 6);
      expect(right.hand.distanceTo(right.shoulder)).toBeCloseTo(AVATAR_RIG.armLength * j.rReach, 6);
    }
  });

  it('stretches the sleeve from the shoulder to the hand for any reach', () => {
    for (const reach of [1, 1.4, 1.8]) {
      const s = sleeveLayout(reach);
      const top = s.centerY + 0.51 * s.scaleY;
      const bottom = s.centerY - 0.51 * s.scaleY;
      expect(top).toBeCloseTo(0.09, 6);
      // the hand (radius 0.16 at -reach) overlaps the sleeve end, so the wrist never gaps
      expect(bottom).toBeLessThan(-reach + 0.16);
      expect(-1.0 + s.handOffsetY).toBeCloseTo(-reach, 6);
    }
  });
});

describe('Cheer pose', () => {
  it('raises both hands above the hair and outside the head width, on their own side', () => {
    for (const t of TIMES) {
      const { left, right } = localJoints(studioPoseTargets('cheer', t));
      const msg = `t=${t.toFixed(2)} L${fmt(left.hand)} R${fmt(right.hand)}`;
      expect(left.hand.y, `left hand above hair ${msg}`).toBeGreaterThan(HAIR_TOP_Y);
      expect(right.hand.y, `right hand above hair ${msg}`).toBeGreaterThan(HAIR_TOP_Y);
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
    expect(left.hand.y).toBeLessThan(left.shoulder.y - 0.8);
    expect(left.hand.x).toBeLessThan(-0.5);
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
