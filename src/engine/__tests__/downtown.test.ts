import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getInteractiveAssetSpec } from '../../data/assets';
import { BUILD_CATALOG_CATEGORIES, COZY_DOCK_CATEGORIES } from '../../data/assets/buildCatalogMenu';
import { circleHitsObb, obbOverlap, pieceBoxes, resolveAssetCollision, resetAssetGhosts, type SolidPiece } from '../assetCollision';
import { allMenuSpecs, deliveredPrice, listPrice, shopStock, DELIVERY_PAY, INSPECTION_BONUS, PERMIT_GRANT, START_COINS } from '../downtown/economy';
import { billOfMaterials, HOUSE_SLOTS, matchSlots, slotsOf, stageProgress, STAGES } from '../downtown/housePlan';
import { TOWN_PIECES } from '../downtown/layout';
import { BEATS, LUNCH_ORDERS, MECHANICS, MISSIONS } from '../downtown/missions';
import { checkPlacement, ruleGroupOf, RULE_TEXT } from '../downtown/rules';
import { carBox, createDowntownSim, stepDowntown } from '../downtown/sim';
import { CAST } from '../downtown/cast';
import { isRetiredVehicleItem } from '../vehicleRules';
import { notInDemo } from '../downtown/demoItems';
import { isDrivableVehicleSpec } from '../vehicleDrive';
import { slotPose } from '../../store/useDowntownStore';

const pub = (u: string) => join(process.cwd(), 'public', u.split('?')[0]);
const menuIds = [...new Set([...BUILD_CATALOG_CATEGORIES, ...COZY_DOCK_CATEGORIES].flatMap((c) => c.subcategories.flatMap((s) => [...(s.specIds ?? [])])))];
const piece = (uid: string, specId: string, slot: (typeof HOUSE_SLOTS)[number]): SolidPiece => {
  const p = slotPose(slot, specId);
  return { uid, specId, position: p.position as [number, number, number], rotationY: p.rotationY };
};
const housePieces = () => HOUSE_SLOTS.map((s, i) => piece(`h${i}`, s.accepts[0], s));

describe('downtown demo: every build item', () => {
  it('has a spec, a model file, a picture and a rule', () => {
    const bad: string[] = [];
    for (const id of menuIds) {
      const s = getInteractiveAssetSpec(id);
      if (!s) { bad.push(`${id}: no spec`); continue; }
      const url = s.modelUrl;
      if (!url || !existsSync(pub(url))) bad.push(`${id}: model ${url}`);
      if (!existsSync(pub(`/thumbnails/assets/${id}.png`))) bad.push(`${id}: no picture`);
      if (!RULE_TEXT[ruleGroupOf(s)]) bad.push(`${id}: no rule`);
      if (!(listPrice(id) > 0)) bad.push(`${id}: no price`);
    }
    expect(bad).toEqual([]);
  });
  it('is sold by a shop (whole vehicles are not for sale, old vehicle pieces are retired)', () => {
    const sold = new Set([...shopStock('hardware'), ...shopStock('furniture'), ...shopStock('cafe')]);
    // Everything the plan needs for its rooms is on the first screenful at Cozy Nook.
    const top = new Set(shopStock('furniture').slice(0, 60));
    expect(HOUSE_SLOTS.filter((h) => h.stage === 'furnish' && !h.accepts.some((a) => top.has(a))).map((h) => h.id)).toEqual([]);
    expect(menuIds.filter((i) => !sold.has(i) && !notInDemo(i) && !isDrivableVehicleSpec(i))).toEqual([]);
    for (const i of sold) expect(isRetiredVehicleItem(i) || notInDemo(i), i).toBe(false);
    expect(allMenuSpecs().length).toBeGreaterThan(500);
  });
});

describe('downtown demo: the house plan', () => {
  it('uses only build-menu items', () => {
    const menu = new Set(menuIds);
    expect([...new Set(HOUSE_SLOTS.flatMap((s) => s.accepts))].filter((i) => !menu.has(i))).toEqual([]);
  });
  it('can be built in order without breaking a rule, and fills every outline', () => {
    const on: SolidPiece[] = [], bad: string[] = [];
    HOUSE_SLOTS.forEach((s, i) => {
      const p = piece(`h${i}`, s.accepts[0], s), c = checkPlacement(p, on);
      if (!c.ok) bad.push(`${s.id} ${s.accepts[0]}: ${c.reason}`);
      on.push(p);
    });
    expect(bad).toEqual([]);
    const prog = stageProgress(matchSlots(on));
    for (const st of STAGES) expect(prog[st.id].done, st.id).toBe(prog[st.id].total);
  });
  it('accepts every listed alternative too', () => {
    const base = housePieces(), bad: string[] = [];
    HOUSE_SLOTS.forEach((s, i) => s.accepts.slice(1).forEach((alt) => {
      const p = piece('alt', alt, s), c = checkPlacement(p, base.filter((_, j) => j !== i));
      if (!c.ok) bad.push(`${s.id} ${alt}: ${c.reason}`);
    }));
    expect(bad).toEqual([]);
  });
  it('can be paid for without grinding', () => {
    const cost = (stages: string[]) => billOfMaterials().filter((b) => stages.includes(b.stage)).reduce((a, b) => a + b.count * deliveredPrice(b.specId), 0);
    const reward = (upTo: string) => MISSIONS.slice(0, MISSIONS.findIndex((m) => m.id === upTo)).reduce((a, m) => a + m.reward, 0);
    const shell = cost(['floor', 'walls', 'rooms', 'roof', 'outside']), all = shell + cost(['furnish']);
    const earned = START_COINS + PERMIT_GRANT + 2 * DELIVERY_PAY;
    expect(shell, 'shell').toBeLessThanOrEqual(earned + reward('floor'));
    expect(all, `all ${all}`).toBeLessThanOrEqual(earned + reward('furnish'));
    expect(INSPECTION_BONUS).toBeGreaterThan(0);
  });
  it('blocks bad spots and says why', () => {
    const base = housePieces().slice(0, 48 + 28);
    const why = (specId: string, x: number, z: number, y = 0) => { const c = checkPlacement({ uid: 'q', specId, position: [x, y, z], rotationY: 0 }, base); return c.ok ? 'ok' : c.reason; };
    expect(why('arch_floor_tile_4x4', 150, 60)).toMatch(/outside your lot/);
    expect(why('arch_floor_tile_4x4', 170, 54)).toMatch(/already a floor/);
    expect(why('arch_roof_gable_cutaway', 184, 84, 6.9)).toMatch(/walls under/);
    expect(why('bed_double_cozy', 174, 74)).toMatch(/door|wall/);
    expect(why('cc0_pendant_dome', 184, 64, 6)).toMatch(/roof/);
  });
});

describe('downtown demo: walking', () => {
  it('walls stop her and open doorways let her through', () => {
    const house = housePieces().filter((p) => /wall|door|win/.test(p.specId));
    const walk = (x: number, open: boolean) => {
      resetAssetGhosts();
      const list = house.map((p) => (open && p.specId.startsWith('arch_door') ? { ...p, partStates: Object.fromEntries((getInteractiveAssetSpec(p.specId)?.parts ?? []).map((q) => [q.nodeName, true])) } : p));
      let z = 80, cx = x;
      for (let i = 0; i < 200; i++) { const r = resolveAssetCollision(cx, z, cx, z - 0.12, 0.6, list); cx = r.x; z = r.z; }
      return z;
    };
    expect(walk(182, true)).toBeGreaterThan(75.5);
    expect(walk(174, false)).toBeGreaterThan(75.5);
    expect(walk(174, true)).toBeLessThan(72);
  });
});

describe('downtown demo: story', () => {
  it('every step can happen and every speaker exists', () => {
    const ids = new Set<string>(CAST.map((c) => c.id));
    expect(BEATS.filter((b) => b.npc !== 'anyone' && !ids.has(b.npc))).toEqual([]);
    for (const c of CAST) expect(BEATS.filter((b) => b.npc === c.id).at(-1)!.test({ npc: c.id, mission: null, permit: true, lunchFor: null, giftGiven: true, shellDone: true, inspected: true, inspectorHere: false, invited: [], partyOn: true }), c.id).toBe(true);
    expect(LUNCH_ORDERS.length).toBeGreaterThan(1);
    expect(new Set(MECHANICS.map((m) => m.id)).size).toBe(MECHANICS.length);
    for (const m of MISSIONS) for (const s of m.steps) if (s.kind === 'stage') expect(slotsOf(s.stage).length).toBeGreaterThan(0);
    expect(CAST.length).toBeGreaterThanOrEqual(8);
  });
});

describe('downtown demo: traffic', () => {
  it('runs five minutes with no crash, and drivers park, get out, get in and leave', () => {
    const solids = TOWN_PIECES.flatMap(pieceBoxes).filter((b) => b.y0 < 5.9 && b.y1 > 0.7);
    const s = createDowntownSim(7, solids), me = { x: 184, z: 80, yaw: 0, vehicle: null, driving: false };
    const bad = new Set<string>();
    for (let i = 0; i < 30 * 300; i++) {
      stepDowntown(s, 1 / 30, me);
      for (let a = 0; a < s.cars.length; a++) {
        for (let b = a + 1; b < s.cars.length; b++) if (obbOverlap(carBox(s.cars[a]), carBox(s.cars[b]))) bad.add(`${s.cars[a].id}/${s.cars[b].id}`);
        if (s.cars[a].phase !== 'drive') continue;
        for (const n of s.npcs) if (n.seat < 0.5 && n.mode !== 'driving' && circleHitsObb(carBox(s.cars[a]), n.x, n.z, 0.4)) bad.add(`${n.id} hit by ${s.cars[a].id}`);
      }
    }
    expect([...bad]).toEqual([]);
    expect(s.cars.length).toBeGreaterThanOrEqual(5);
    for (const k of Object.keys(s.stats)) expect((s.stats as unknown as Record<string, number>)[k], k).toBeGreaterThan(0);
  });
});
