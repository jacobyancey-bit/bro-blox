import { describe, expect, it } from 'vitest';
import { checkAisle, checkRackLevel, sprinklerLimitIn, storageClass, unitLoad, Warehouse } from '../warehouse';

// Same cases as scripts/warehouse_code.py --selftest.
describe('warehouse rules', () => {
  it('storage classes', () => {
    expect(storageClass([6, 4, 2], 1)).toBe('bin');
    expect(storageClass([30, 20, 12], 40)).toBe('shelf');
    expect(storageClass([48, 40, 50], 1500)).toBe('pallet');
    expect(storageClass([120, 6, 6], 200)).toBe('long');
    expect(storageClass([400, 102, 140], 30000)).toBe('yard');
  });
  it('rack level: plaque rating, lift-off, sprinkler clearance; aisle by truck', () => {
    expect(checkRackLevel('96', [2000, 2000], 50, 56)).toEqual([]);
    expect(checkRackLevel('96', [2600, 2600], 50, 56)).not.toEqual([]);
    expect(checkRackLevel('96', [1000], 52, 56)).not.toEqual([]);
    expect(checkRackLevel('96', [1000], 60, 200, true, sprinklerLimitIn() - 40)).not.toEqual([]);
    expect(checkAisle('forklift_lpg_5000', 120, 150)).not.toEqual([]);
    expect(checkAisle('forklift_reach_4500', 120, 234)).toEqual([]);
    expect(unitLoad([10, 8, 6], 3, 'pallet').lb).toBeLessThanOrEqual(2800);
  });
  it('live inventory keeps heavy loads low, frees slots, sends trucks to the yard', () => {
    const wh = new Warehouse({ rows: 2, bays: 4, beam: '96', uprightH: 240, truck: 'forklift_reach_4500', aisleIn: 120,
      shelvingUnits: 4, floorSpots: 4, yardSpots: 4 });
    const heavy = Array.from({ length: 10 }, (_, i) => wh.put(`h${i}`, [40, 30, 30], 2400));
    for (const s of heavy) {
      expect('loc' in s).toBe(true);
      if ('loc' in s) expect(Number(s.loc.split('-L')[1][0])).toBeLessThanOrEqual(2);
    }
    const nut = wh.put('nut', [1, 1, 1], 0.1);
    expect('loc' in nut && nut.loc.startsWith('S-')).toBe(true);
    const truck = wh.put('fleet_tractor_daycab', [252, 102, 139], 17800);
    expect('loc' in truck && truck.loc.startsWith('Y')).toBe(true);
    const first = heavy[0] as { loc: string };
    expect(wh.take(first.loc)?.item).toBe('h0');
    expect(wh.find('h0')).toEqual([]);
    expect(() => new Warehouse({ rows: 1, bays: 1, beam: '96', uprightH: 240, truck: 'forklift_lpg_5000', aisleIn: 120,
      shelvingUnits: 1, floorSpots: 1, yardSpots: 1 })).toThrow(/illegal layout/);
  });
});
