/** The Duskhollow week: every day can be finished, by talking to people who are there and doing things the game counts. */
import { beforeEach, describe, expect, it } from 'vitest';
import { getInteractiveAssetSpec } from '../../data/assets';
import { ALL_INTERACTIVE_ASSETS } from '../../data/assets';
import { BUILD_CATALOG_CATEGORIES, COZY_DOCK_CATEGORIES } from '../../data/assets/buildCatalogMenu';
import { groupOf } from '../../data/assets/builtItemsMenu';
import { pieceBoxes, pushCircleOut } from '../assetCollision';
import { CAST, castLook } from '../downtown/cast';
import { notInDemo } from '../downtown/demoItems';
import { newDrivingLog, stepDriving, type SkillId } from '../downtown/drivingTests';
import { shopStock } from '../downtown/economy';
import { TOWN_PIECES } from '../downtown/layout';
import { BUILDING_MISSIONS, COOKOUT_GUESTS, MISSIONS, type ActionId } from '../downtown/missions';
import { MPH } from '../downtown/roadRules';
import { missionNow, stepState, useDowntownStore } from '../../store/useDowntownStore';

const g = () => useDowntownStore.getState();
const at = (id: string) => useDowntownStore.setState({ mission: MISSIONS.findIndex((m) => m.id === id), base: { ...g().events } });
/** Talk to someone and take the reply that does `action`. */
const talk = (npc: Parameters<ReturnType<typeof g>['startTalk']>[0], action?: ActionId) => {
  g().startTalk(npc);
  if (action) { expect(g().talk!.beat.choices.map((c) => c.action), `${npc}: ${g().talk!.beat.id}`).toContain(action); g().choose(action); }
  g().closeTalk();
};

describe('the build menus', () => {
  it('put every built item in a group in both menus', () => {
    for (const menu of [BUILD_CATALOG_CATEGORIES, COZY_DOCK_CATEGORIES]) {
      const on = new Set(menu.flatMap((c) => c.subcategories.flatMap((s) => [...s.specIds])));
      expect(ALL_INTERACTIVE_ASSETS.map((a) => a.id).filter((id) => !on.has(id) && groupOf(id))).toEqual([]);
    }
  });
  it('keep vehicles you have not approved, and the old avatar, out of the demo', () => {
    for (const id of ['fleet_truck_dump_tandem', 'golf_car_fleet_2p', 'aero_plane_glider', 'mar_boat_jon_12', 'car_sedan_4door', 'forklift_reach_4500', 'ava_kid_head', 'mod_body_front_clip_sedan']) expect(notInDemo(id), id).toBe(true);
    for (const id of ['ret_batt_aa', 'land_tree_oak_young', 'tire_winter_205_55r16', 'golf_wheel_18x850_8', 'bike_road_54']) expect(notInDemo(id), id).toBe(false);
  });
});

describe('the Duskhollow week', () => {
  beforeEach(() => g().restart());
  it('follows the twelve building missions, one mission a day', () => {
    expect(BUILDING_MISSIONS).toBe(12);
    expect(MISSIONS.slice(12).map((m) => m.day)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    for (const m of MISSIONS) if (m.gift) { expect(getInteractiveAssetSpec(m.gift), m.gift).toBeDefined(); expect(notInDemo(m.gift), m.gift).toBe(false); }
  });
  it('sells what its steps ask you to buy, in the shop they name', () => {
    expect(shopStock('hardware')).toEqual(expect.arrayContaining(['ret_hw_roll_duct_tape', 'base_tool_chest', 'base_workbench']));
    expect(shopStock('cafe')[0]).toMatch(/^ret_pkg_/);
  });
  it('gives nobody the same name twice, and each story person the face they were given', () => {
    expect(new Set(CAST.map((c) => c.name)).size).toBe(CAST.length);
    for (const c of CAST) if (c.face) expect(castLook(c).head, c.id).toBe(c.face);
  });
  it('stands nobody inside a wall or a shelf', () => {
    const boxes = TOWN_PIECES.flatMap(pieceBoxes).filter((b) => b.y0 < 5 && b.y1 > 0.7);
    for (const c of CAST) if (c.post) {
      for (const b of boxes) { const q = pushCircleOut(b, c.post.x, c.post.z, 0.6); expect(Math.hypot(q.x - c.post.x, q.z - c.post.z), `${c.id} is inside something at ${b.x}, ${b.z}`).toBeLessThan(0.01); }
    }
  });
  it('can be played from day 1 to the cookout', () => {
    useDowntownStore.setState({ coins: 2000 });
    at('day1');
    talk('artie'); talk('tessa'); talk('mom', 'errand_cash'); expect(g().coins).toBe(2120);
    for (const [s, id] of [['cafe', shopStock('cafe')[0]], ['hardware', 'arch_floor_tile_4x4']] as const) { g().openShop(s); expect(g().buy(id, 2)).toBe(true); g().openShop(null); }
    talk('mom', 'errand_done'); expect(missionNow(g())!.id).toBe('day2'); expect(g().bag.bike_cruiser_26).toBe(1);
    talk('omar'); g().emit('place:base_tool_chest'); g().emit('skill:slalom'); g().emit('skill:reverse'); expect(missionNow(g())!.id).toBe('day3');
    g().startTalk('marco'); expect(g().talk!.beat.id).toBe('marco_crate'); g().closeTalk();
    g().openShop('hardware'); expect(g().buy('ret_hw_roll_duct_tape')).toBe(true); g().openShop(null);
    talk('marco', 'fix_crate'); expect(g().bag.ret_hw_roll_duct_tape).toBeUndefined(); talk('kendra', 'belt'); expect(missionNow(g())!.id).toBe('day4');
    talk('bram'); g().emit('skill:turn'); g().emit('skill:launch'); g().emit('service'); expect(missionNow(g())!.id).toBe('day5');
    g().emit('place:base_workbench'); talk('denise', 'take_cold'); g().startTalk('mom'); expect(g().talk!.beat.id).not.toBe('mom_cold'); g().closeTalk();
    g().emit('skill:smooth'); talk('mom', 'hand_cold'); expect(missionNow(g())!.id).toBe('day6');
    g().emit('skill:stop'); g().emit('crash'); g().emit('service:dents'); expect(missionNow(g())!.id).toBe('day7');
    for (const id of COOKOUT_GUESTS) talk(id, 'cookout_invite');
    expect(stepState(missionNow(g())!.steps[0], g())).toEqual({ have: 6, need: 6 });
    g().startTalk('mom'); expect(g().talk!.beat.id).toBe('mom_party_wait'); g().closeTalk();
    g().emit('campfire'); talk('mom', 'cookout'); expect(missionNow(g())).toBeNull(); expect(g().bag.inst_guitar_acoustic).toBe(1);
  });
});

describe('driving tests', () => {
  const run = (secs: number, f: (t: number) => { v: number; turn?: number; crashed?: boolean; curb?: boolean }, l = newDrivingLog()) => {
    const out: SkillId[] = []; let yaw = 3; const dt = 1 / 60;
    for (let t = 0; t < secs; t += dt) { const q = f(t); yaw += (q.turn ?? 0) * dt; out.push(...stepDriving(l, dt, { yaw, speedFtS: q.v * MPH, crashed: q.crashed, curb: q.curb })); }
    return out;
  };
  it('passes a real weave, and not a straight run or one bend', () => {
    expect(run(12, (t) => ({ v: 12, turn: 0.6 * Math.sin((t * Math.PI * 2) / 2.5) }))).toContain('slalom');
    expect(run(12, () => ({ v: 12 }))).not.toContain('slalom');
    expect(run(12, () => ({ v: 12, turn: 0.4 }))).not.toContain('slalom');
  });
  it('counts backing up in one go', () => {
    expect(run(8, () => ({ v: -4 }))).toContain('reverse');
    expect(run(8, (t) => ({ v: Math.floor(t / 2) % 2 ? 4 : -4 }))).not.toContain('reverse');
  });
  it('tells a turn-round from driving round the block', () => {
    expect(run(9, () => ({ v: 7, turn: 0.42 }))).toContain('turn');
    expect(run(40, (t) => ({ v: 15, turn: t % 10 < 1.6 ? 1 : 0 }))).not.toContain('turn');
  });
  it('times pulling away and stopping', () => {
    expect(run(6, (t) => ({ v: Math.min(16, t * 5) }))).toContain('launch');
    expect(run(12, (t) => ({ v: Math.min(16, t * 2) }))).not.toContain('launch');
    expect(run(8, (t) => ({ v: t < 4 ? 16 : Math.max(0, 16 - (t - 4) * 10) }))).toContain('stop');
    expect(run(12, (t) => ({ v: t < 4 ? 16 : Math.max(0, 16 - (t - 4) * 3) }))).not.toContain('stop');
    expect(run(8, (t) => ({ v: t < 4 ? 16 : 0, crashed: t >= 4 && t < 4.02 }))).not.toContain('stop');
  });
  it('starts the smooth ride again after a curb or a crash', () => {
    expect(run(30, () => ({ v: 16 }))).toContain('smooth');
    expect(run(30, (t) => ({ v: 16, curb: t % 10 < 0.1 }))).not.toContain('smooth');
    expect(run(30, (t) => ({ v: 16, crashed: t % 10 < 0.02 }))).not.toContain('smooth');
  });
});
