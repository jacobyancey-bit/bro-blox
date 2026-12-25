/** The town's road and collision rules, measured on a long run of the real simulation. */
import { describe, expect, it } from 'vitest';
import { circleHitsObb, obbOverlap, pieceBoxes } from '../assetCollision';
import { TOWN_PIECES } from '../downtown/layout';
import { COLLISION_RULES, MPH, ROAD_RULES, SPEED_LIMITS, SPEED_SIGNS, speedLimitAt, streetAt } from '../downtown/roadRules';
import { carBox, createDowntownSim, serviceBoxes, stepDowntown } from '../downtown/sim';

const solids = TOWN_PIECES.flatMap(pieceBoxes).filter((b) => b.y0 < 5.9 && b.y1 > 0.7);
const run = (seed: number, minutes: number) => {
  const s = createDowntownSim(seed, solids), me = { x: 184, z: 70, yaw: 0, vehicle: null, driving: false }, bad = new Map<string, number>(), over = new Map<string, number>();
  let stillMax = 0; const still = new Map<string, number>(), far = new Map<string, number>(), prev = new Map(s.bikes.map((b) => [b.id, b.rolled]));
  const hit = (k: string) => { if (!bad.has(k)) bad.set(k, Math.round(s.t)); };
  for (let i = 0; i < 30 * 60 * minutes; i++) {
    stepDowntown(s, 1 / 30, me);
    if (i % 2) continue;
    const cars = s.cars.map((c) => ({ id: c.id, b: [carBox(c)], v: c.v, x: c.x, z: c.z, moving: c.phase === 'drive' })), svc = s.service.map((c) => ({ id: c.id, b: serviceBoxes(c), v: c.v, x: c.x, z: c.z, moving: c.stay <= 0 })), all = [...cars, ...svc];
    for (let a = 0; a < all.length; a++) {
      for (let b = a + 1; b < all.length; b++) if (all[a].b.some((p) => all[b].b.some((q) => obbOverlap(p, q)))) hit(`${all[a].id} touches ${all[b].id}`);
      const lim = speedLimitAt(all[a].x, all[a].z);
      if (lim && all[a].v > lim * MPH + 0.3) over.set(all[a].id, Math.max(over.get(all[a].id) ?? 0, all[a].v / MPH - lim));
      for (const k of s.bikes) if (all[a].b.some((p) => circleHitsObb(p, k.x, k.z, 0.45))) hit(`${all[a].id} touches ${k.name}`);
      if (all[a].moving) for (const n of s.npcs) if (n.seat < 0.5 && n.mode !== 'driving' && all[a].b.some((p) => circleHitsObb(p, n.x, n.z, 0.4))) hit(`${all[a].id} touches ${n.id}`);
      const w = all[a].moving && all[a].v < 0.3 ? (still.get(all[a].id) ?? 0) + 1 / 15 : 0; still.set(all[a].id, w); stillMax = Math.max(stillMax, w);
    }
    for (let a = 0; a < s.bikes.length; a++) for (let b = a + 1; b < s.bikes.length; b++) if (Math.hypot(s.bikes[a].x - s.bikes[b].x, s.bikes[a].z - s.bikes[b].z) < 2) hit(`${s.bikes[a].name} touches ${s.bikes[b].name}`);
    for (const k of s.bikes) for (const n of s.npcs) if (n.seat < 0.5 && n.mode !== 'driving' && Math.hypot(k.x - n.x, k.z - n.z) < 1.1) hit(`${k.name} touches ${n.id}`);
  }
  for (const b of s.bikes) far.set(b.name, b.rolled - (prev.get(b.id) ?? 0));
  return { s, bad: [...bad].map(([k, t]) => `${k} at ${t}s`), over: [...over].map(([k, v]) => `${k} +${v.toFixed(1)} mph`), stillMax, slowest: Math.min(...far.values()) };
};
describe('road and collision rules', () => {
  it('every street has a limit and a sign, and every sign stands on its own street\'s kerb', () => {
    expect(ROAD_RULES.length + COLLISION_RULES.length).toBeGreaterThan(9);
    for (const st of Object.keys(SPEED_LIMITS)) expect(SPEED_SIGNS.filter((s) => s.street === st).length, st).toBe(2);
    for (const s of SPEED_SIGNS) expect([[4, 0], [-4, 0], [0, 4], [0, -4]].some(([x, z]) => streetAt(s.x + x, s.z + z) === s.street), JSON.stringify(s)).toBe(true);
  });
  it.each([7, 21])('six minutes, seed %i: nobody touches anybody, nobody speeds, nobody gets stuck', (seed) => {
    const r = run(seed, 6);
    expect(r.bad).toEqual([]);
    expect(r.over).toEqual([]);
    expect(r.s.bikes.length).toBeGreaterThanOrEqual(8);
    expect(r.s.service[0].done, 'jobs done by the plumbing truck').toBeGreaterThan(1);
    expect(r.stillMax, 'longest wait').toBeLessThan(75);
    expect(r.slowest, 'feet ridden by the slowest bike').toBeGreaterThan(900);
  }, 60000);
});
