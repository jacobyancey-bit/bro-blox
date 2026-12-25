/** Crashes and repairs, run through the real simulation from the first knock to the reopening. */
import { describe, expect, it } from 'vitest';
import { circleHitsObb, obbOverlap, pieceBoxes, type Obb } from '../assetCollision';
import { TOWN_PIECES } from '../downtown/layout';
import { MPH } from '../downtown/roadRules';
import { KINDS, crash, crewOnFoot, makeThings, thingBox, thump, type Stage } from '../downtown/repairs';
import { carBox, createDowntownSim, serviceBoxes, stepDowntown, type DowntownSim, type PlayerView } from '../downtown/sim';

const solids = TOWN_PIECES.flatMap(pieceBoxes).filter((b) => b.y0 < 5.9 && b.y1 > 0.7);
const me = (): PlayerView => ({ x: 184, z: 70, yaw: 0, vehicle: null, driving: false });
const body = (x: number, z: number, yaw = 0): Obb => ({ x, z, yaw, hx: 3, hz: 7.7, y0: 0, y1: 6 });
function finish(s: DowntownSim, p: PlayerView, max = 600) {
  const seen: Stage[] = [], bad = new Set<string>(); let t = 0;
  for (; t < max && (s.repairs.incidents.length || s.repairs.crew.some((c) => c.at !== 'yard')); t += 1 / 30) {
    stepDowntown(s, 1 / 30, p);
    for (const i of s.repairs.incidents) if (seen[seen.length - 1] !== i.stage) seen.push(i.stage);
    const vs = [...s.cars.map((c) => ({ id: c.id, b: [carBox(c)] })), ...s.service.map((c) => ({ id: c.id, b: serviceBoxes(c) }))];
    for (let a = 0; a < vs.length; a++) for (let b = a + 1; b < vs.length; b++) if (vs[a].b.some((q) => vs[b].b.some((k) => obbOverlap(q, k)))) bad.add(`${vs[a].id} touches ${vs[b].id} at ${s.t.toFixed(0)}`);
    for (const w of crewOnFoot(s.repairs)) for (const c of s.cars) if (c.v > 1 && circleHitsObb(carBox(c), w.x, w.z, 0.4)) bad.add(`${c.id} hits a worker`);
  }
  return { seen, t, bad: [...bad] };
}
describe('crashes and repairs', () => {
  it('nothing stands inside something else or in the road', () => {
    const all = makeThings();
    expect(all.filter((t) => t.kind === 'bollard').length).toBeGreaterThan(7);
    for (const t of all) expect(solids.some((b) => obbOverlap(b, thingBox(t))), `${t.id} ${t.x},${t.z}`).toBe(false);
  });
  it('iron stops a car at any speed; wood holds a nudge and breaks at speed', () => {
    const s = createDowntownSim(7, solids), r = s.repairs, iron = r.things.find((t) => t.kind === 'bollard')!, wood = r.things.find((t) => t.kind === 'fence')!;
    expect(crash(r, body(iron.x, iron.z), 80 * MPH, 0)).toBe(true); expect(iron.state).toBe('whole');
    expect(crash(r, body(wood.x, wood.z), 3 * MPH, 0)).toBe(true); expect(wood.state).toBe('whole');
    expect(crash(r, body(wood.x, wood.z), 20 * MPH, 0)).toBe(false); expect(wood.state).toBe('broken'); expect(r.bill).toBeGreaterThanOrEqual(KINDS.fence.cost);
  });
  it.each(['fence', 'sign', 'hydrant', 'bin'] as const)('a broken %s goes through every step in order and is whole again', (kind) => {
    const s = createDowntownSim(7, solids), p = me(), q = s.repairs.things.find((t) => t.kind === kind)!;
    for (let i = 0; i < 200; i++) stepDowntown(s, 1 / 30, p);
    crash(s.repairs, body(q.x, q.z), 25 * MPH, s.t);
    const f = finish(s, p);
    expect(f.seen).toEqual(['called', 'closing', 'clearing', 'repairing', 'opening', 'done']);
    expect(s.repairs.things.every((t) => t.state === 'whole' && t.fix === 1)).toBe(true);
    expect(s.repairs.crew.every((c) => c.at === 'yard')).toBe(true); expect(f.t).toBeLessThan(420); expect(f.bad).toEqual([]);
  }, 60000);
  it('a neighbour mends their own mailbox without trucks', () => {
    const s = createDowntownSim(7, solids), p = me(), q = s.repairs.things.find((t) => t.kind === 'mailbox')!;
    crash(s.repairs, body(q.x, q.z), 15 * MPH, 0); const f = finish(s, p);
    expect(f.seen.slice(-1)).toEqual(['done']); expect(q.state).toBe('whole'); expect(s.service.length).toBe(1);
  });
  it('a wrecked car is towed to the yard and comes back fixed', () => {
    const s = createDowntownSim(7, solids), p = me(); p.vehicle = body(300, 143, 1.57);
    for (let i = 0; i < 12; i++) thump(s.repairs, 14 * MPH, p.vehicle); expect(s.repairs.incidents.length).toBe(0); expect(s.repairs.car.damage).toBeLessThanOrEqual(0.7);
    thump(s.repairs, 40 * MPH, p.vehicle); expect(s.repairs.incidents[0].tow).toBe(true);
    let hooked = false; for (let i = 0; i < 30 * 500 && !s.repairs.car.fixedAt; i++) { stepDowntown(s, 1 / 30, p); if (s.repairs.car.hooked) { hooked = true; const t = s.repairs.crew[1].trailer; if (t) { p.vehicle.x = t.x; p.vehicle.z = t.z; p.vehicle.yaw = t.yaw; } } }
    expect(hooked).toBe(true); expect(s.repairs.car.fixedAt).toBeGreaterThan(0);
  }, 60000);
});
