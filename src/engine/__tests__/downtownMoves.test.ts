import { afterEach, describe, expect, it } from 'vitest';
import { BARS, COURSE, COURSE_SOLIDS, LEDGES, MOVE_RULES, REACH_FT, barsNear, bumpInto, crossing, faceNear, gapAhead, hipAt, isClear, landingFor, planStunt, startLanding, startStunt, stepStunt, stunt, touch, updateTouch, type Block } from '../downtown/parkour';
import { surfaceY } from '../downtown/ground';
import { TOWN_PIECES } from '../downtown/layout';
import { pieceBoxes, circleHitsObb } from '../assetCollision';

const flat = () => 0;
const block = (o: Partial<Block>): Block => ({ x: 0, z: 3, yaw: 0, hx: 4, hz: 0.25, y0: 0, y1: 3, ...o });
const go = { x: 0, y: 0, z: 1, yaw: 0, speed: 11, jump: false, crouch: false };
afterEach(() => { stunt.on = null; stunt.lastBump = -9; });

describe('which move fits what is ahead', () => {
  it('jumps a low bar at a run, and only on Space at a walk', () => {
    expect(planStunt(go, [block({})], flat)?.kind).toBe('vault');
    expect(planStunt({ ...go, speed: 4 }, [block({})], flat)).toBeNull();
    expect(planStunt({ ...go, speed: 4, jump: true }, [block({})], flat)?.kind).toBe('vault');
  });
  it('slides across a table and a parked bonnet, never a moving car or its roof', () => {
    expect(planStunt(go, [block({ z: 4, hz: 1.8 })], flat)?.kind).toBe('slide_over');
    const car: Block = { x: 6, z: -3.5, yaw: 0, hx: 3.1, hz: 7.7, y0: 0, y1: 4.7, car: true, bonnet: { y: 3.2, from: 0.36 } }, at = { ...go, x: 1.2, z: 1, yaw: Math.PI / 2 };
    expect(planStunt(at, [car], flat)?.kind).toBe('slide_over');
    expect(planStunt(at, [{ ...car, moving: true }], flat)).toBeNull();
    expect(planStunt({ ...at, z: -4 }, [car], flat)).toBeNull();
  });
  it('climbs a fence on Space, up to the reach limit', () => {
    const w = block({ y1: 6.7 });
    expect(planStunt(go, [w], flat)).toBeNull();
    expect(planStunt({ ...go, jump: true }, [w], flat)?.kind).toBe('fence');
    expect(planStunt({ ...go, jump: true }, [block({ y1: REACH_FT.fence + 0.5 })], flat)).toBeNull();
  });
  it('slides under a bar with a gap, crouched', () => { expect(planStunt({ ...go, crouch: true }, [block({ y0: 2.5, y1: 3.9 })], flat)?.kind).toBe('slide_under'); });
  it('never lands inside something, off a big drop, or on a steep face', () => {
    expect(planStunt(go, [block({}), block({ z: 5 })], flat)).toBeNull();
    expect(planStunt(go, [block({})], (_x, z) => (z > 3.5 ? -6 : 0))).toBeNull();
    expect(planStunt(go, [block({})], flat, (_x, z) => z > 3.5)).toBeNull();
  });
});
describe('the path a body takes', () => {
  it('clears the top while over it and ends on the far side', () => {
    for (const h of [1.5, 2.5, 3.5]) {
      const s = planStunt(go, [block({ y1: h })], flat)!; startStunt(s); let end = null as ReturnType<typeof stepStunt>;
      while (stunt.on) { const q = stepStunt(1 / 60, 1, 0, false, false, flat)!; if (stunt.on && Math.abs(q.z - 3) < 0.25) expect(hipAt(s)).toBeGreaterThan(h + 0.3); end = q; }
      expect(end!.z).toBeGreaterThan(3.25 + 0.8); expect(end!.out).toBeGreaterThan(5);
    }
  });
  it('gets over a wall in under two and a half seconds and lands softly', () => {
    startStunt(planStunt({ ...go, jump: true }, [block({ y1: 6.7 })], flat)!); let t = 0, next: string | undefined;
    while (stunt.on && t < 5) { t += 1 / 60; next = stepStunt(1 / 60, 0, 0, false, false, flat)!.next; }
    expect(t).toBeLessThan(2.5); expect(next).toBe('land');
  });
});
describe('the park course', () => {
  it('stands clear of trees, tables and lamps', () => {
    const near = TOWN_PIECES.filter((p) => Math.abs(p.position[0] - 263) < 40 && Math.abs(p.position[2] - 50) < 12).flatMap(pieceBoxes);
    for (const b of COURSE_SOLIDS) for (const o of near) expect(circleHitsObb(o, b.x, b.z, Math.min(b.hx, b.hz)), `${b.x},${b.z}`).toBe(false);
  });
  it('can be gone over from end to end', () => {
    const ground = (x: number, z: number) => surfaceY(x, z), list = [...COURSE_SOLIDS], ask = (x: number, o: object = {}) => ({ x, y: surfaceY(x, COURSE.z), z: COURSE.z, yaw: Math.PI / 2, speed: 11, jump: false, crouch: false, ...o });
    expect(planStunt(ask(COURSE.hurdles[0].x - 2), list, ground)?.kind).toBe('vault');
    expect(planStunt(ask(COURSE.table.x - 3.2), list, ground)?.kind).toBe('slide_over');
    expect(planStunt(ask(COURSE.under.x - 2.5, { crouch: true }), list, ground)?.kind).toBe('slide_under');
    expect(planStunt(ask(COURSE.wall.x - 1.6, { jump: true, speed: 0 }), list, ground)?.kind).toBe('fence');
    expect(barsNear(BARS, COURSE.bars.x0 + 1, surfaceY(COURSE.bars.x0 + 1, COURSE.z), COURSE.z, Math.PI / 2)?.kind).toBe('bars');
    expect(barsNear(LEDGES, COURSE.wall.x - 1.2, surfaceY(COURSE.wall.x - 1.2, COURSE.z), COURSE.z, Math.PI / 2)?.kind).toBe('ledge');
    const gap = gapAhead({ ...ask(COURSE.gap.x0 - 1), speed: 4 }, list); expect(gap?.kind).toBe('squeeze'); expect(gap!.len).toBeGreaterThan(4);
    startStunt(gap!); let t = 0; while (stunt.on && t < 12) { t += 1 / 60; const q = stepStunt(1 / 60, 1, 0, false, false, ground)!; expect(isClear(list, q.x, q.z, q.y, 0.45)).toBe(true); }
    expect(t).toBeLessThan(6);
  });
});
describe('landing and stumbling', () => {
  it('matches the drop', () => { expect([1, 4, 10, 16].map((d) => landingFor(d, 0))).toEqual([null, 'land', 'hero', 'fall']); expect(landingFor(4, 10)).toBe('roll'); });
  it('sits you down only on the second bump in a row', () => { expect(bumpInto(10)).toBe('stumble'); expect(bumpInto(12)).toBe('fall'); expect(bumpInto(13)).toBe('stumble'); expect(bumpInto(30)).toBe('stumble'); });
  it('always gets back up', () => { startStunt(startLanding('fall', { x: 0, y: 0, z: 0 }, 0, 0, flat, () => true)); let t = 0; while (stunt.on && t < 9) { t += 1 / 60; stepStunt(1 / 60, 0, 0, false, false, flat); } expect(t).toBeLessThan(4); });
});
describe('hands on things', () => {
  it('puts both palms on the wall in front, on its surface, and lets go when walking off', () => {
    const w = block({ z: 1.3, y1: 8 }), s = { free: true, pushing: true, moving: false, freeHands: { l: true, r: true }, crouch: false };
    for (let i = 0; i < 60; i++) updateTouch([w], 0, 0, 0, 0, 1 / 60, s);
    expect(touch.l.w).toBeGreaterThan(0.95); expect(touch.l.z).toBeCloseTo(1.05, 2); expect(touch.l.x).toBeGreaterThan(0.3); expect(touch.r.x).toBeLessThan(-0.3);
    for (let i = 0; i < 90; i++) updateTouch([], 0, 0, 0, 0, 1 / 60, s); expect(touch.l.w).toBeLessThan(0.02);
  });
  it('uses only the near hand beside a wall', () => {
    const w = block({ x: 1.35, z: 0, hx: 0.25, hz: 6, y1: 8 }); for (let i = 0; i < 60; i++) updateTouch([w], 0, 0, 0, 0, 1 / 60, { free: true, pushing: true, moving: true, freeHands: { l: true, r: true }, crouch: false });
    expect(touch.l.w).toBeGreaterThan(0.9); expect(touch.r.w).toBeLessThan(0.05);
  });
  it('finds the face, not a corner', () => { expect(faceNear([block({ z: 1.3, y1: 8 })], 0, 0, 0)!.d).toBeCloseTo(1.05); expect(crossing(block({}), 0, 0, 0, 1)!.t0).toBeCloseTo(2.75); });
});
it('every rule says what and how', () => { expect(MOVE_RULES.length).toBe(10); for (const r of MOVE_RULES) expect(r.how.length).toBeGreaterThan(20); });
