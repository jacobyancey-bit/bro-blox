import { beforeEach, describe, expect, it } from 'vitest';
import { interestScore, leanToward, pickInterest, pingSound, resetInterest, setInterest, type InterestPoint } from '../cameraInterest';

const pt = (o: Partial<InterestPoint>): InterestPoint => ({ id: 'p', kind: 'npc', x: 0, y: 0, z: -10, weight: 1, ...o });

describe('camera interest points', () => {
  beforeEach(() => resetInterest());

  it('scores nearer and in-front points higher; too near or too far score 0', () => {
    const ahead = interestScore(pt({ z: -10 }), 0, 0, 0, -1, 0);
    const behind = interestScore(pt({ z: 10 }), 0, 0, 0, -1, 0);
    const far = interestScore(pt({ z: -30 }), 0, 0, 0, -1, 0);
    expect(ahead).toBeGreaterThan(behind);
    expect(ahead).toBeGreaterThan(far);
    expect(interestScore(pt({ z: -1 }), 0, 0, 0, -1, 0)).toBe(0);
    expect(interestScore(pt({ z: -100 }), 0, 0, 0, -1, 0)).toBe(0);
  });

  it('sounds glance even from behind, then fade out and expire', () => {
    pingSound('s', 0, 0, 10, 1, 1000, 0);
    const early = pickInterest(0, 0, 0, -1, 100);
    expect(early?.point.id).toBe('s');
    const late = pickInterest(0, 0, 0, -1, 900);
    expect(late === null || late.score < early!.score).toBe(true);
    expect(pickInterest(0, 0, 0, -1, 1200)).toBeNull();
  });

  it('picks the best point and leans a capped fraction of the way', () => {
    setInterest(pt({ id: 'weak', x: 20, z: -20, weight: 0.5 }));
    setInterest(pt({ id: 'strong', x: 3, z: -8, weight: 1 }));
    const best = pickInterest(0, 0, 0, -1, 0)!;
    expect(best.point.id).toBe('strong');
    const lean = leanToward({ x: 40, y: 10, z: 0 }, { x: 0, y: 0, z: 0 }, 1, 0.35, 4);
    expect(Math.hypot(lean.x, lean.z)).toBeCloseTo(4, 5);
    expect(Math.abs(lean.y)).toBeLessThanOrEqual(1);
  });
});
