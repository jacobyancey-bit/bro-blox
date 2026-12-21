import { describe, expect, it } from 'vitest';
import { SPRING_PRESETS, Spring, squashScale } from '../juice/spring';
import { PopAnimator, staggerDelays } from '../juice/popAnimator';
import { DustSystem } from '../juice/dustBurst';
import { PlacementStreak, semitonesToRate, streakSemitones } from '../juice/placementStreak';

/** Runs a spring at 60 fps until settled; returns [peak value, seconds to settle]. */
function run(cfg: { stiffness: number; damping: number }, from = 0, to = 1) {
  const s = new Spring(from, to, cfg);
  let peak = from;
  let t = 0;
  while (!s.isSettled() && t < 10) {
    s.step(1 / 60);
    peak = Math.max(peak, s.value);
    t += 1 / 60;
  }
  return { peak, t, s };
}

describe('Spring', () => {
  it('settles on its target for every preset', () => {
    for (const cfg of Object.values(SPRING_PRESETS)) {
      const { s, t } = run(cfg);
      expect(s.value).toBeCloseTo(1, 2);
      expect(t).toBeLessThan(3);
    }
  });

  it('overshoots according to its feel: bouncy > crisp > heavy', () => {
    const crisp = run(SPRING_PRESETS.crisp).peak - 1;
    const heavy = run(SPRING_PRESETS.heavy).peak - 1;
    const bouncy = run(SPRING_PRESETS.bouncy).peak - 1;
    expect(bouncy).toBeGreaterThan(crisp);
    expect(crisp).toBeGreaterThan(heavy);
    expect(heavy).toBeGreaterThan(0);
    expect(heavy).toBeLessThan(0.06);
    expect(crisp).toBeGreaterThan(0.1);
    expect(crisp).toBeLessThan(0.25);
    expect(bouncy).toBeGreaterThan(0.25);
  });

  it('gives the same result at 30, 60 and 144 fps (sub-stepped)', () => {
    const at = (fps: number) => {
      const s = new Spring(0, 1, SPRING_PRESETS.crisp);
      for (let i = 0; i < Math.round(0.2 * fps); i++) s.step(1 / fps);
      return s.value;
    };
    expect(at(30)).toBeCloseTo(at(144), 2);
    expect(at(60)).toBeCloseTo(at(144), 2);
  });

  it('survives a long frame hitch without blowing up', () => {
    const s = new Spring(0, 1, SPRING_PRESETS.bouncy);
    s.step(5);
    expect(Number.isFinite(s.value)).toBe(true);
    expect(Math.abs(s.value)).toBeLessThan(3);
  });
});

describe('squashScale', () => {
  it('preserves volume and keeps x = z', () => {
    for (const q of [0.5, 0.8, 1, 1.3, 2]) {
      const [x, y, z] = squashScale(q);
      expect(x * y * z).toBeCloseTo(1, 10);
      expect(x).toBe(z);
      expect(y).toBe(q);
    }
    expect(squashScale(1)).toEqual([1, 1, 1]);
    expect(squashScale(-1)[1]).toBeGreaterThan(0);
  });
});

describe('PopAnimator', () => {
  it('starts hidden, pops cleanly to full scale without heavy squash wobble, then settles and lets go', () => {
    const a = new PopAnimator();
    const out: [number, number, number] = [1, 1, 1];
    a.start('k', 'crisp');
    expect(a.scaleOf('k', out)).toBe(true);
    expect(out).toEqual([0, 0, 0]);
    expect(a.step(0)).toEqual(['k']);
    let sawPopGrow = false;
    let maxRatio = 1;
    let minRatio = 1;
    for (let i = 0; i < 240 && a.isAnimating('k'); i++) {
      a.step(1 / 60);
      if (!a.scaleOf('k', out)) break;
      if (out[1] > 0.5) sawPopGrow = true;
      const ratio = out[1] / Math.max(1e-4, out[0]);
      maxRatio = Math.max(maxRatio, ratio);
      minRatio = Math.min(minRatio, ratio);
    }
    expect(sawPopGrow).toBe(true);
    expect(maxRatio).toBeGreaterThan(1.01);
    expect(maxRatio).toBeLessThan(1.15);
    expect(minRatio).toBeGreaterThan(0.95);
    expect(a.isAnimating('k')).toBe(false);
    expect(a.scaleOf('k', out)).toBe(false);
    expect(a.activeCount).toBe(0);
  });

  it('waits out its delay (staying at scale 0) and reports when it begins', () => {
    const a = new PopAnimator();
    const out: [number, number, number] = [1, 1, 1];
    a.start('late', 'heavy', 100);
    expect(a.step(0.05)).toEqual([]);
    a.scaleOf('late', out);
    expect(out[1]).toBe(0);
    expect(a.step(0.06)).toEqual(['late']);
    a.scaleOf('late', out);
    expect(out[1]).toBeGreaterThan(0); // the leftover 10 ms was spent growing
  });
});

describe('staggerDelays', () => {
  it('ripples outward ~40 ms per 2 ft tile from the nearest piece, capped', () => {
    const row = Array.from({ length: 6 }, (_, i) => ({ x: 4 + i * 2, z: 0 }));
    const d = staggerDelays(row, { x: 0, z: 0 });
    expect(d[0]).toBe(0);
    for (let i = 1; i < d.length; i++) expect(d[i] - d[i - 1]).toBeCloseTo(40);
    const far = staggerDelays([{ x: 0, z: 0 }, { x: 500, z: 0 }], { x: 0, z: 0 });
    expect(far[1]).toBe(900);
    expect(staggerDelays([], { x: 0, z: 0 })).toEqual([]);
  });
});

describe('DustSystem', () => {
  it('spawns a ring of puffs at the base that drift outward, rise, puff up and fade away', () => {
    let seed = 1;
    const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const d = new DustSystem(32, rng);
    d.burst(10, 0, 5, { radius: 1, count: 8 });
    expect(d.aliveCount).toBe(8);
    const p0 = d.particles.filter((p) => p.alive).map((p) => ({ r: Math.hypot(p.x - 10, p.z - 5), y: p.y }));
    for (const p of p0) {
      expect(p.r).toBeCloseTo(1, 5);
      expect(p.y).toBeCloseTo(0.08, 5);
    }
    d.step(0.1);
    const alive = d.particles.filter((p) => p.alive);
    for (const p of alive) {
      expect(Math.hypot(p.x - 10, p.z - 5)).toBeGreaterThan(1);
      expect(p.y).toBeGreaterThan(0.08);
      expect(DustSystem.sizeOf(p)).toBeGreaterThan(0);
    }
    for (let i = 0; i < 60; i++) d.step(1 / 60);
    expect(d.aliveCount).toBe(0);
  });

  it('recycles the oldest puffs instead of growing past its pool', () => {
    const d = new DustSystem(16);
    for (let i = 0; i < 10; i++) d.burst(0, 0, 0);
    expect(d.particles).toHaveLength(16);
    expect(d.aliveCount).toBe(16);
  });
});

describe('PlacementStreak', () => {
  it('extends within 1.5 s and restarts after a pause', () => {
    const s = new PlacementStreak();
    expect(s.register(0)).toBe(1);
    expect(s.register(800)).toBe(2);
    expect(s.register(2300)).toBe(3); // exactly 1500 ms later still counts
    expect(s.register(3801)).toBe(1);
  });

  it('climbs a major scale and holds at the octave', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 20].map(streakSemitones)).toEqual([0, 2, 4, 5, 7, 9, 11, 12, 12]);
    expect(semitonesToRate(12)).toBeCloseTo(2);
    expect(semitonesToRate(0)).toBe(1);
  });
});
