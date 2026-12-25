import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { checkAnatomy, checkOutfitAnatomy } from '../avatarAnatomy';
import { FOOT, SHOE_SHELLS, fingerTips, footSolePoints, groundToeBend, handCurl } from '../avatarBaseSkeleton';
import { detailFor, sweepCases } from './avatarAnatomySweep';

describe('base avatar anatomy gate (fingers, toes, hair, shoes, feet, ankles, wrists, elbows, neck)', () => {
  const cases = sweepCases();

  it('sweeps every gait phase, jump, game pose and studio pose', () => {
    expect(cases.length).toBeGreaterThan(200);
  });

  it('every pose passes all nine parts', () => {
    const issues = cases.flatMap((c) => checkAnatomy(c.j, detailFor(c), c.ctx).map((i) => `${c.name} [${i.part}] ${i.detail}`));
    expect(issues).toEqual([]);
  });

  it('every shoe holds the bare foot and the hair crown caps the head', () => {
    expect(checkOutfitAnatomy()).toEqual([]);
  });

  it('fingers curl toward the palm: a fist pulls fingertips closer to the wrist than an open hand', () => {
    const wrist = new THREE.Matrix4();
    const reach = (curl: number) => Math.max(...fingerTips(wrist, 1, curl, curl).map((p) => p.length()));
    expect(reach(handCurl('grip').finger)).toBeLessThan(reach(handCurl('open').finger));
  });

  it('toes bend just enough to stay on the floor when the foot pitches down', () => {
    const pitched = new THREE.Matrix4().compose(
      new THREE.Vector3(0, -FOOT.soleY, 0),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0.5, 0, 0)),
      new THREE.Vector3(1, 1, 1)
    );
    const toe = groundToeBend(pitched, SHOE_SHELLS.sneakers);
    expect(toe).toBeGreaterThan(0);
    expect(footSolePoints(pitched, toe, SHOE_SHELLS.sneakers).toeTip.y).toBeGreaterThanOrEqual(-1e-3);
    expect(groundToeBend(new THREE.Matrix4().makeTranslation(0, -FOOT.soleY, 0), SHOE_SHELLS.sneakers)).toBe(0);
  });
});
