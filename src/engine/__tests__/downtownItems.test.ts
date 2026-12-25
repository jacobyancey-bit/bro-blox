import { describe, expect, it } from 'vitest';
import { getInteractiveAssetSpec } from '../../data/assets';
import { shopStock } from '../downtown/economy';
import { HOUSE_SLOTS } from '../downtown/housePlan';
import { BETTER_ITEM, isReplacedItem, KEPT_FOR_PARTS } from '../downtown/itemSwaps';
import { TOWN_PIECES } from '../downtown/layout';
import { findSeat, SEAT_IDS } from '../downtown/seats';

describe('demo items use the best model we have', () => {
  it('every swap is between real items, and only models without moving parts are dropped', () => {
    for (const [a, b] of Object.entries(BETTER_ITEM)) {
      const thin = getInteractiveAssetSpec(a), good = getInteractiveAssetSpec(b);
      expect(thin && good, `${a} > ${b}`).toBeTruthy();
      if (thin!.parts.length > good!.parts.length) expect(KEPT_FOR_PARTS, a).toContain(a);
    }
  });
  it('the town, the plan and the shops never lead with a thin model', () => {
    expect(TOWN_PIECES.filter((p) => p.specId in BETTER_ITEM).map((p) => p.specId)).toEqual([]);
    expect(HOUSE_SLOTS.filter((s) => s.accepts[0] in BETTER_ITEM).map((s) => s.id)).toEqual([]);
    for (const s of ['hardware', 'furniture', 'cafe'] as const) expect(shopStock(s).filter(isReplacedItem)).toEqual([]);
  });
});

describe('sitting', () => {
  const at = (specId: string, rotationY = 0) => [{ specId, position: [10, 0, 10] as [number, number, number], rotationY }];
  it('every listed seat works from the front, facing out, whichever way it is turned', () => {
    for (const id of SEAT_IDS) for (const r of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      const spec = getInteractiveAssetSpec(id)!, bed = /bed/.test(id) && !/bench/.test(id), d = (bed ? spec.footprintFt[0] : spec.footprintFt[1]) / 2 + 1;
      const x = bed ? Math.cos(r) * d : Math.sin(r) * d, z = bed ? -Math.sin(r) * d : Math.cos(r) * d;
      const s = findSeat(at(id, r), 10 + x, 10 + z, () => false);
      expect(s, `${id} ${r}`).toBeTruthy();
      // Faces the way she came from.
      expect(Math.sin(s!.yaw) * x + Math.cos(s!.yaw) * z, id).toBeGreaterThan(0.5);
      expect(s!.path[s!.path.length - 1]).toMatchObject({ pose: 'sit', x: s!.seat[0], z: s!.seat[1] });
    }
  });
  it('slides in from the side when a table is in front', () => {
    const s = findSeat(at('cc0_chair_painted'), 11.6, 10, (_x, z) => z > 10.7)!;
    expect(s.stand[0]).toBeGreaterThan(11);
    expect(Math.abs(s.stand[1] - 10)).toBeLessThan(0.7);
  });
  it('needs you close, and somewhere to stand', () => {
    expect(findSeat(at('cc0_chair_painted'), 10, 14, () => false)).toBeNull();
    expect(findSeat(at('cc0_chair_painted'), 10, 8.6, () => true)).toBeNull();
  });
});
