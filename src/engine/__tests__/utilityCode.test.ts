import { describe, expect, it } from 'vitest';
import { ampacity, checkInstall, minConductor, sizeTransformer, vdropPct, waterSewerSeparation } from '../utilityCode';

// Same cases as scripts/utility_code.py --selftest, so the plant audit and the game agree.
describe('utility code', () => {
  it('ampacity follows NEC 310.16 with the 75 C terminal cap and 240.4(D)', () => {
    expect(ampacity('12', 'cu')).toBe(20);
    expect(ampacity('4/0', 'al')).toBe(180);
    expect(ampacity('14', 'cu', 90)).toBe(15);
  });
  it('voltage drop and minimum conductor', () => {
    expect(vdropPct('12', 'cu', 16, 50, 120)).toBeCloseTo(2.63, 1);
    expect(minConductor(16, 50, 120)).toBe('12');
    expect(minConductor(16, 100, 120)).toBe('8');
  });
  it('passes a good site', () => {
    const good = [
      checkInstall({ id: 'drop1', kind: 'service_drop', over: 'residential_driveway', low_point_ft: 12.5 }),
      checkInstall({ id: 'x1', kind: 'transformer', product: 'util_xfmr_pole_25kva', homes: 5 }),
      checkInstall({ id: 'p1', kind: 'pole', product: 'util_pole_wood_40_c4', setting_depth_ft: 6 }),
      checkInstall({ id: 's1', kind: 'sewer_main', nominal_in: 8, slope_pct: 0.5, manhole_spacing_ft: 350, cover_in: 96 }),
      checkInstall({ id: 'f1', kind: 'feeder', type: 'SER', size: '4/0', load_a: 150, ocpd_a: 175, length_ft: 60, volts: 240 }),
    ];
    expect(good.flat()).toEqual([]);
    expect(waterSewerSeparation(12, null)).toBeNull();
  });
  it('catches a bad site', () => {
    expect(checkInstall({ id: 'drop2', kind: 'service_drop', over: 'street_truck', low_point_ft: 15 })).toHaveLength(1);
    expect(checkInstall({ id: 'x2', kind: 'transformer', product: 'util_xfmr_pole_25kva', homes: 9, home_type: 'all_electric' })).toHaveLength(1);
    expect(checkInstall({ id: 'w2', kind: 'water_main', cover_in: 30, system: 'water', color: 'sewer' })).toHaveLength(2);
    expect(checkInstall({ id: 's2', kind: 'sewer_main', nominal_in: 8, slope_pct: 0.2, cover_in: 96 })[0]).toContain('slope');
    const b1 = checkInstall({ id: 'b1', kind: 'branch', type: 'THHN', size: '14', load_a: 16, ocpd_a: 20, length_ft: 40, volts: 120 });
    expect(b1.some((m) => m.includes('carries'))).toBe(true);
    expect(b1.some((m) => m.includes('breaker'))).toBe(true);
    expect(waterSewerSeparation(5, 6)).toContain('needs 10 ft');
  });
  it('sizes transformers from the standard ratings', () => {
    expect(sizeTransformer('pole', 5)).toBe(25);
    expect(sizeTransformer('pole', 10)).toBe(50);
  });
});
