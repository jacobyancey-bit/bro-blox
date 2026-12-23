import { describe, expect, it } from 'vitest';
import { footContactPhases, footstepVoice, soleHeights, stepsBetween } from '../avatarLocomotionFx';

const TWO_PI = Math.PI * 2;
const wrap = (a: number) => ((a % TWO_PI) + TWO_PI) % TWO_PI;

describe('foot contact from the base skeleton', () => {
  for (const gait of ['walk', 'run', 'crouchwalk'] as const) {
    it(`${gait}: each foot strikes once per cycle, about half a cycle apart, on the ground`, () => {
      const c = footContactPhases(gait);
      const gap = wrap(c.r - c.l);
      expect(gap).toBeGreaterThan(Math.PI * 0.75);
      expect(gap).toBeLessThan(Math.PI * 1.25);
      const at = soleHeights(gait, c.l);
      expect(at.l).toBeLessThanOrEqual(0.03);
      // A real strike (not the timer fallback): the foot lifts clear somewhere in the cycle.
      let maxL = 0;
      for (let k = 0; k < 48; k++) maxL = Math.max(maxL, soleHeights(gait, (k / 48) * TWO_PI).l);
      expect(maxL).toBeGreaterThan(0.06);
      expect([c.l, c.r]).toMatchSnapshot();
    });
  }

  it('stepsBetween fires each strike exactly once across many frames', () => {
    const c = footContactPhases('walk');
    const feet: string[] = [];
    let p = 0;
    for (let i = 0; i < 600; i++) {
      const n = p + 0.071;
      feet.push(...stepsBetween(p, n, c));
      p = n;
    }
    const cycles = p / TWO_PI;
    expect(feet.length).toBeGreaterThanOrEqual(Math.floor(cycles) * 2);
    expect(feet.length).toBeLessThanOrEqual(Math.ceil(cycles) * 2);
    for (let i = 1; i < feet.length; i++) expect(feet[i]).not.toBe(feet[i - 1]);
    expect(stepsBetween(1, 1, c)).toEqual([]);
  });

  it('step voice: boots lower and louder than loafers, bigger bodies lower', () => {
    const boot = footstepVoice('boots');
    const loaf = footstepVoice('loafers');
    expect(boot.pitch).toBeLessThan(loaf.pitch);
    expect(boot.volume).toBeGreaterThan(footstepVoice('sneakers').volume);
    expect(footstepVoice('sneakers', 'broad', 1.1).pitch).toBeLessThan(footstepVoice('sneakers', 'petite', 0.92).pitch);
  });
});
