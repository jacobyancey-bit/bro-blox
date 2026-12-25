import { describe, expect, it } from 'vitest';
import { FORECAST, FT_PER_MPH, SKIES, air, carWind, gustAt, skyOf, snapAir, stepAir, windPace, wiperPace } from '../downtown/weather';
import { factorySetup, newRig, stepRig, suspensionFor } from '../suspension';

describe('the town weather', () => {
  it('slows a runner going into the wind and helps one going with it', () => {
    const w = 40 * FT_PER_MPH;
    expect(windPace(0, 1, true, 0, -w)).toBeCloseTo(0.632, 2); expect(windPace(0, 1, true, 0, w)).toBeCloseTo(1.184, 2);
    expect(windPace(1, 0, true, 0, w)).toBeCloseTo(1); expect(windPace(0, 1, false, 0, -w)).toBeGreaterThan(0.75);
    expect(windPace(0, 1, true, 0, -200)).toBeGreaterThan(0.5); // never a standstill
  });
  it('rocks a car in high wind and leaves it alone in a breeze', () => {
    const id = 'car_sedan_4door', set = factorySetup(id), spec = suspensionFor(id, set)!;
    const lean = (sky: 'clear' | 'windy' | 'storm') => {
      const g = newRig(); let lo = 9, hi = -9; snapAir(skyOf(sky)); air.clock = 0;
      for (let i = 0; i < 60 * 40; i++) { stepAir(skyOf(sky), 1 / 60); stepRig(g, spec, set, { x: 0, z: 0, yaw: 0, along: 0, side: carWind(0, 0, spec.mass * 32.2), speed: 0, at: () => 0 }, 1 / 60); if (i > 120) { lo = Math.min(lo, g.roll); hi = Math.max(hi, g.roll); } }
      return { most: Math.max(Math.abs(lo), Math.abs(hi)) * 57.3, sway: (hi - lo) * 57.3 };
    };
    const calm = lean('clear'), gale = lean('storm'), windy = lean('windy');
    console.log(calm, windy, gale);
    expect(calm.most).toBeLessThan(0.1); expect(gale.sway).toBeGreaterThan(0.5); expect(gale.most).toBeLessThan(6); expect(windy.sway).toBeGreaterThan(calm.sway * 5);
  });
  it('a heavier car is pushed less', () => { expect(Math.abs(carWind(0, 60, 4600, 66, 60, 0))).toBeLessThan(Math.abs(carWind(0, 60, 2600, 66, 60, 0))); expect(carWind(0, 60, 3000, 66, 60, 0)).toBeGreaterThan(0); });
  it('soaks the road in the rain and dries it after', () => {
    snapAir(skyOf('clear')); for (let i = 0; i < 60 * 40; i++) stepAir(skyOf('rain'), 1 / 60); expect(air.wet).toBe(1);
    for (let i = 0; i < 60 * 70; i++) stepAir(skyOf('clear'), 1 / 60); expect(air.wet).toBe(0); expect(air.rain).toBe(0);
  });
  it('keeps every sky in the forecast, gusts between 0 and 1, and thunder far apart', () => {
    for (const s of SKIES) expect(FORECAST.some(([id]) => id === s.id)).toBe(true);
    for (let t = 0; t < 500; t += 0.3) { const g = gustAt(t); expect(g).toBeGreaterThanOrEqual(0); expect(g).toBeLessThanOrEqual(1); }
    snapAir(skyOf('storm')); const at: number[] = []; for (let i = 0; i < 60 * 300; i++) { const was = air.flash; stepAir(skyOf('storm'), 1 / 60); if (air.flash === 1 && was < 1) at.push(i / 60); }
    expect(at.length).toBeGreaterThan(3); at.slice(1).forEach((t, i) => expect(t - at[i]).toBeGreaterThan(23));
    expect(wiperPace(0)).toBe(0); expect(wiperPace(1)).toBeGreaterThan(wiperPace(0.3));
  });
});
