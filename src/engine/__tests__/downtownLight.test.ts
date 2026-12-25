/** Every light in town against the blueprint light levels, and lamps against daylight. */
import { describe, expect, it } from 'vitest';
import { BUILD_CATALOG_CATEGORIES } from '../../data/assets/buildCatalogMenu';
import { lightAudit, misplacedLamps } from '../downtown/lightAudit';
import { LIGHT_ITEMS, LIGHT_WORD, NOT_A_LAMP } from '../downtown/lightItems';
import { INDOOR_SEEN, lampSeen } from '../downtown/townLights';

const ASSET_IDS_IN_MENU = [...new Set(BUILD_CATALOG_CATEGORIES.flatMap((c) => c.subcategories.flatMap((s) => [...s.specIds])))];
describe('town lighting', () => {
  it('meets the blueprint light levels everywhere people walk, drive, shop and live', () => {
    const all = lightAudit(), bad = all.filter((r) => !r.ok).map((r) => `${r.place}: ${r.avg.toFixed(2)} fc of ${r.want}, ${r.min.toFixed(2)} to ${r.max.toFixed(2)}`);
    expect(bad).toEqual([]);
  });
  it('stands every lamp where it belongs', () => { expect(misplacedLamps()).toEqual([]); });
  it('no beam shows by day, and it only ever grows as the sun goes down', () => {
    expect(lampSeen(0)).toBe(0); expect(lampSeen(1)).toBe(1); expect(INDOOR_SEEN).toBeLessThan(1);
    for (let l = 0; l < 1; l += 0.05) expect(lampSeen(l + 0.05)).toBeGreaterThanOrEqual(lampSeen(l));
  });
  it('every light in the build menu has a light rule', () => {
    expect(ASSET_IDS_IN_MENU.filter((id) => LIGHT_WORD.test(id) && !NOT_A_LAMP.test(id) && !LIGHT_ITEMS[id])).toEqual([]);
  });
});
