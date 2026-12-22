import { describe, expect, it } from 'vitest';
import {
  axleLoads, bridgeLimit, cdlClass, checkLiftGate, checkSecurement, checkTrip, maxLegalPayload, tiedownsRequired,
} from '../transportCode';

// Same cases as scripts/transport_code.py --selftest, so the plant audit and the game agree.
describe('transportation code', () => {
  it('bridge formula B with FHWA rounding, tandem and 36 ft exceptions', () => {
    expect(bridgeLimit(2, 4.25)).toBe(34000);
    expect(bridgeLimit(3, 9)).toBe(42500);
    expect(bridgeLimit(4, 36)).toBe(68000);
    expect(bridgeLimit(5, 51)).toBe(80000);
  });
  it('393.110 / 393.130 tiedown counts and WLL', () => {
    expect(tiedownsRequired({ lb: 900, len_ft: 4 })).toBe(1);
    expect(tiedownsRequired({ lb: 1500, len_ft: 4 })).toBe(2);
    expect(tiedownsRequired({ lb: 3000, len_ft: 21 })).toBe(4);
    expect(tiedownsRequired({ lb: 36000, len_ft: 20, equipment: true })).toBe(4);
    expect(checkSecurement({ lb: 36000, equipment: true, len_ft: 20 }, Array(4).fill('web_4in'))).toHaveLength(2);
    expect(checkSecurement({ lb: 36000, equipment: true, len_ft: 20 }, Array(4).fill('chain_g70_3_8'))).toEqual([]);
  });
  it('legal 53 ft van: axle loads sum to gross, 44,000 lb passes, 52,000 lb fails', () => {
    const rig = ['fleet_tractor_daycab', 'fleet_trailer_van_53'];
    const ok = checkTrip({ rig, cargo: [{ lb: 44000, x_ft: 26, len_ft: 48, w_in: 96, h_in: 96 }] });
    expect(ok.issues).toEqual([]);
    expect(Math.round(axleLoads(rig, [{ lb: 44000, x_ft: 26 }]).reduce((s, a) => s + a.lb, 0))).toBe(17800 + 14800 + 44000);
    expect(checkTrip({ rig, cargo: [{ lb: 52000, x_ft: 26 }] }).issues.some((m) => m.includes('gross'))).toBe(true);
    expect(maxLegalPayload(rig, 26)).toBeGreaterThanOrEqual(44000);
    expect(cdlClass(rig)).toBe('A');
  });
  it('paver on the lowboy needs an oversize permit; overloaded dump and overhang are caught', () => {
    const pv = checkTrip({
      rig: ['fleet_tractor_daycab', 'fleet_trailer_lowboy'],
      cargo: [{ lb: 36000, x_ft: 22, len_ft: 20, w_in: 120, h_in: 126 }],
      securement: [{ name: 'paver', lb: 36000, len_ft: 20, equipment: true, devices: Array(4).fill('chain_g70_3_8') }],
    });
    expect(pv.issues).toEqual([]);
    expect(pv.permits.some((p) => p.includes('oversize'))).toBe(true);
    expect(checkTrip({ rig: ['fleet_truck_dump_tandem'], cargo: [{ lb: 39200, x_ft: 20.2 }] }).issues.some((m) => m.includes('tandem'))).toBe(true);
    expect(checkTrip({ rig: ['fleet_truck_flatbed_26'], cargo: [{ lb: 2000, x_ft: 34, len_ft: 20 }] }).issues.some((m) => m.includes('red flags'))).toBe(true);
    expect(cdlClass(['fleet_truck_box_26_liftgate'])).toBe('C/none');
    expect(cdlClass(['fleet_truck_dump_tandem'])).toBe('B');
  });
  it('lift gate derates past its 24 in load centre', () => {
    expect(checkLiftGate('rail_3000', 2800, 24)).toEqual([]);
    expect(checkLiftGate('rail_3000', 2800, 36)).toHaveLength(1);
  });
});
