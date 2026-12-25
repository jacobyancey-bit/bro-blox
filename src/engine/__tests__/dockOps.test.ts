import { describe, expect, it } from 'vitest';
import { checkGrade, checkLift, DockProcedure, forkliftCapacity, levelerGradePct } from '../dockOps';

// Same cases as scripts/dock_code.py --selftest.
describe('forklift + dock operations', () => {
  it('B56.1 load-centre and plate height derates', () => {
    expect(Math.round(forkliftCapacity('forklift_lpg_5000', 24))).toBe(5000);
    expect(Math.round(forkliftCapacity('forklift_lpg_5000', 30))).toBe(Math.round((5000 * 42.5) / 48.5));
    expect(Math.round(forkliftCapacity('forklift_reach_4500', 24, 366))).toBe(2800);
    expect(checkLift('forklift_electric_3w_4000', 4000, 36)).not.toEqual([]);
    expect(checkLift('forklift_lpg_5000', 2000, 24, 120)).toEqual([]);
  });
  it('leveler grade by truck power and service range', () => {
    expect(levelerGradePct(56)).toBeCloseTo(8.33, 2);
    expect(checkGrade('forklift_pallet_jack_electric_4500', 56)).not.toEqual([]);
    expect(checkGrade('forklift_lpg_5000', 56)).toEqual([]);
    expect(checkGrade('forklift_lpg_5000', 64)).not.toEqual([]);
  });
  it('dock load runs in order and refuses an open door before the restraint', () => {
    const ctx = {
      forklift: 'forklift_lpg_5000', bed_h_in: 50, loads: [{ lb: 2200, lc_in: 24, lift_in: 6 }],
      securement: [{ lb: 2200, len_ft: 4, devices: ['web_2in', 'web_2in'] }],
    };
    const p = new DockProcedure('dock_load', ctx);
    expect(p.do('open')).not.toEqual([]);
    for (const s of ['spot', 'secure_vehicle', 'restrain', 'trailer_stand', 'open', 'leveler', 'inspect', 'move_loads',
      'secure_load', 'store_leveler', 'close', 'release', 'depart']) {
      expect(p.do(s), s).toEqual([]);
    }
    expect(p.done).toBe(true);
  });
  it('lift-gate delivery checks the plate rating with the pallet jack aboard', () => {
    const steps = ['park', 'secure_vehicle', 'unfold', 'raise_to_bed', 'load_platform', 'lower', 'move_off', 'stow', 'release', 'depart'];
    const ok = new DockProcedure('lift_gate', { gate: 'rail_3000', jack_lb: 160, forklift: 'forklift_pallet_jack_manual_5500', loads: [{ lb: 2400 }] });
    steps.forEach((s) => expect(ok.do(s), s).toEqual([]));
    expect(ok.done).toBe(true);
    const heavy = new DockProcedure('lift_gate', { gate: 'rail_3000', jack_lb: 160, forklift: 'forklift_pallet_jack_manual_5500', loads: [{ lb: 2900, gate_cg_in: 30 }] });
    steps.slice(0, 4).forEach((s) => heavy.do(s));
    expect(heavy.do('load_platform')).not.toEqual([]);
    expect(heavy.available()).toContain('load_platform');
  });
});
