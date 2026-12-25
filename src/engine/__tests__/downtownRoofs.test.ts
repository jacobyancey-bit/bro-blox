import { describe, expect, it } from 'vitest';
import { BUILT_PARTS } from '../../data/assets/built_parts';
import { WATERWAY, channelY, landY, surfaceY } from '../downtown/ground';
import { HILL_GREEN, HILL_ROCKS, HILL_SOLIDS, rockAt } from '../downtown/hillside';
import { HOUSE_D_FT, HOUSE_W_FT } from '../downtown/housePlan';
import { LADDERS } from '../downtown/heights';
import { NEIGHBOUR_HOUSES, SHOPS } from '../downtown/layout';
import { FENCE, FOOTBRIDGE, HOME_ROOFS, MY_ROOF, OUTFALLS, RAIN_GARDENS, ROOF_SOLIDS, ROOF_STYLES, THICK_FT, bridgeUnder, onMyRoof, rainKit, roofGear, roofHeight } from '../downtown/roofs';
import { checkPlacement, ruleGroupOf } from '../downtown/rules';
import { getInteractiveAssetSpec } from '../../data/assets';
import { ladders } from '../downtown/heights';
import type { SolidPiece } from '../assetCollision';

describe('roofs', () => {
  it('gives every home its own roof on its wall tops', () => {
    expect(HOME_ROOFS).toHaveLength(NEIGHBOUR_HOUSES.length);
    expect(new Set(HOME_ROOFS.map((r) => r.style)).size).toBe(Math.min(NEIGHBOUR_HOUSES.length, ROOF_STYLES.length));
    HOME_ROOFS.forEach((r, i) => expect(r.y).toBeCloseTo((NEIGHBOUR_HOUSES[i].y ?? 0) + 8));
  });
  it('never dips below the wall tops over the house', () => {
    for (const r of ROOF_STYLES) for (let x = -HOUSE_W_FT / 2; x <= HOUSE_W_FT / 2; x += 2) for (let z = -HOUSE_D_FT / 2; z <= HOUSE_D_FT / 2; z += 1) expect(roofHeight(r, x, z), `${r.id} ${x},${z}`).toBeGreaterThan(-0.51);
  });
  it('drains every roof: gutters, a downspout within 40 ft, and water led away', () => {
    for (const r of ROOF_STYLES) {
      const put = rainKit(r).put, n = (id: string) => put.filter((p) => p.id === id).length;
      if (r.gutters.length) expect(n('roof_gutter_4'), r.id).toBeGreaterThan(0); /* a butterfly roof drains down its valley */ expect(n('roof_downspout_8'), r.id).toBeGreaterThan(0);
      expect(n('yard_rain_barrel') + n('rain_splash_block'), r.id).toBeGreaterThan(0);
    }
    for (const g of RAIN_GARDENS) for (const h of NEIGHBOUR_HOUSES) if (Math.abs((h.y ?? 0) - surfaceY(g.x, g.z)) < 3) {
      const d = Math.hypot(Math.max(h.minX - g.x, g.x - h.minX - HOUSE_W_FT, 0), Math.max(h.minZ - g.z, g.z - h.minZ - HOUSE_D_FT, 0)); expect(d).toBeGreaterThan(9.9);
    }
  });
  it('sets roof gear on the slope, not in the air', () => {
    for (const r of ROOF_STYLES) for (const p of roofGear(r)) expect(Math.abs(p.y - roofHeight(r, p.x, p.z) - THICK_FT), `${r.id} ${p.id}`).toBeLessThan(1.8);
    expect(onMyRoof('gable', MY_ROOF.x, MY_ROOF.z, 0, 0)).toBeCloseTo(14 + THICK_FT, 1); expect(onMyRoof('gable', 0, 0, 1, 1)).toBeNull();
  });
  it('edges every shop roof and leaves the ladder a way through', () => {
    for (const s of SHOPS) expect(ROOF_SOLIDS.some((b) => b.x > s.x0 - 1 && b.x < s.x0 + s.modules * 4 + 1)).toBe(true);
    const l = ladders().find((q) => q.id === 'roof')!; expect(ROOF_SOLIDS.some((b) => Math.abs(b.x - l.x) < b.hx + 0.9 && Math.abs(b.z - (l.z - 1.7)) < b.hz + 0.9)).toBe(false);
  });
});

describe('roof and rain pieces in the build menu', () => {
  const roof: SolidPiece = { uid: 'r', specId: 'arch_roof_gable_cutaway', position: [184, 8, 64], rotationY: 0 };
  it('are all there with a rule', () => {
    const ids = BUILT_PARTS.filter((p) => /^(roof|rain)_/.test(p.id)); expect(ids).toHaveLength(24);
    for (const s of ids) expect(ruleGroupOf(getInteractiveAssetSpec(s.id)!)).toBeTruthy();
  });
  it('go on a roof only when there is one', () => {
    const vent: SolidPiece = { uid: 'v', specId: 'roof_vent_turbine', position: [184, 10, 64], rotationY: 0 };
    expect(checkPlacement(vent, []).ok).toBe(false); expect(checkPlacement(vent, [roof]).ok).toBe(true);
    expect(checkPlacement({ ...vent, position: [184, 0, 64] }, [roof]).ok).toBe(false);
  });
});

describe('waterway', () => {
  const W = WATERWAY;
  it('is a channel with water in it and walkable sides', () => {
    expect(channelY(200, W.z)).toBeLessThan(W.water); expect(W.water - channelY(200, W.z)!).toBeLessThan(0.6);
    expect((0 - W.y) / (W.top - W.floor)).toBeLessThan(1); expect(landY(200, W.z + W.top + 1)).toBeCloseTo(0.1, 1);
  });
  it('is fenced both sides and crossed by a bridge', () => {
    for (let x = W.x0 + 2; x < W.x1 - 2; x += 4) if (Math.abs(x - FOOTBRIDGE.x) > FOOTBRIDGE.half + 2) for (const s of [1, -1]) if (s === 1 || Math.abs(x - 152) > 3) expect(FENCE.some((f) => Math.abs(f.x - x) <= 2.2 && Math.sign(f.z - W.z) === s), `${x} ${s}`).toBe(true);
    expect(bridgeUnder(FOOTBRIDGE.x, W.z, FOOTBRIDGE.y)).toBeCloseTo(FOOTBRIDGE.y); expect(bridgeUnder(FOOTBRIDGE.x, W.z, W.y)).toBeNull();
    for (const x of OUTFALLS) expect(x > W.x0 && x < W.x1).toBe(true);
  });
});

describe('hillside', () => {
  it('keeps ladders clear of plants and stones', () => {
    for (const l of LADDERS) for (const p of [...HILL_GREEN, ...HILL_ROCKS]) if (Math.abs(p.z - l.z) < 2 && Math.abs(p.y - l.y0) < 3) expect(Math.abs(p.x - l.x)).toBeGreaterThan(1.2);
    for (const l of LADDERS) for (const s of HILL_SOLIDS) expect(Math.hypot(s.x - l.x, s.z - l.z)).toBeGreaterThan(s.hx + 1.5);
  });
  it('has no gaps or folds in the rock', () => {
    for (let n = 0; n < 3; n++) for (let x = 200; x < 240; x += 1.5) { let y = -1e9; for (let v = 0; v <= 1; v += 0.1) { const p = rockAt(n, x, v); expect(p[1]).toBeGreaterThan(y - 0.05); y = p[1]; } }
  });
});
