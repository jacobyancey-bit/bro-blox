import { beforeEach, describe, expect, it } from 'vitest';
import { BAYS, GARAGE, GARAGE_RULES, GARAGE_SOLIDS, HOME, SERVICES, bayOf, blowsOut, brakePull, enginePull, garage, needOf, plan, priceOf, resetGarage, startJob, stepGarage, treadGrip, usedCare, way, wear, type CarCare, type ServiceId } from '../downtown/garage';
import { doorPsi, factorySetup } from '../suspension';
import { surfaceY } from '../downtown/ground';
import { APPROVED_VEHICLES } from '../vehicleRules';
import { ROOMS, GARAGE_ROOM } from '../downtown/townLights';
import { lightAudit, misplacedLamps } from '../downtown/lightAudit';

const CAR = 'car_sedan_4door';
const run = (ids: ServiceId[], bay: 'lift' | 'quick', care: CarCare, setup = factorySetup(CAR), car = CAR, yaw = 0) => {
  const seen = { up: 0, offWhileDown: false, inside: false }; const job = startJob(ids, car, bay, yaw)!; expect(job).not.toBeNull();
  for (let t = 0; t < 400; t += 1 / 30) {
    const done = stepGarage(1 / 30, care, setup); seen.up = Math.max(seen.up, garage.lift);
    if (garage.off.some(Boolean) && garage.lift < 1) seen.offWhileDown = true;
    const w = garage.who; if (Math.abs(w.x - BAYS[bay].x) < 3 && Math.abs(w.z - BAYS[bay].z) < 7) seen.inside = true;
    if (done) return { done, secs: t, seen, setup };
  }
  throw new Error('never finished');
};
describe('mechanic shop', () => {
  beforeEach(resetGarage);
  it('stands on level ground with a clear way in from the street', () => {
    for (let x = GARAGE.x0; x <= GARAGE.x1; x += 3) for (let z = GARAGE.z0; z <= GARAGE.z1; z += 3) expect(Math.abs(surfaceY(x, z))).toBeLessThan(1e-9);
    // No step taller than an inch or so on the way into either bay.
    for (const b of Object.values(BAYS)) for (let z = 130; z < 158; z += 0.5) expect(Math.abs(surfaceY(b.x, z + 0.5) - surfaceY(b.x, z))).toBeLessThan(b.id === 'quick' ? 0.12 : 0.5);
    for (const b of Object.values(BAYS)) for (const s of GARAGE_SOLIDS) expect(Math.abs(s.x - b.x) < s.hx + 3.1 && Math.abs(s.z - b.z) < s.hz + 8 && s.hx < 5).toBe(false);
  });
  it('is lit well enough for close work, by its own lamps', () => {
    expect(ROOMS[GARAGE_ROOM].top).toBe(GARAGE.top); expect(misplacedLamps()).toEqual([]);
    const g = lightAudit().find((r) => r.place === GARAGE.name)!; expect(g.ok, JSON.stringify(g)).toBe(true);
  });
  it('fits a new tyre: only with the car up, and it comes all the way down', () => {
    const care = usedCare(), setup = factorySetup(CAR); setup.psi[3] = 0; expect(needOf('tyre3', care, setup, 0, CAR)).toBe('now');
    const r = run(['tyre3'], 'lift', care, setup);
    expect(care.tread[3]).toBe(1); expect(setup.psi[3]).toBe(doorPsi(CAR)); expect(r.seen.up).toBe(1); expect(r.seen.offWhileDown).toBe(false); expect(r.seen.inside).toBe(false); expect(garage.lift).toBe(0); expect(garage.arms).toBe(0); expect(r.secs).toBeLessThan(60);
  });
  it('does four tyres on every approved car, nose in or backed in', () => {
    for (const v of APPROVED_VEHICLES) for (const yaw of [0, Math.PI]) { resetGarage(); const care = usedCare(), r = run(['tyres'], 'lift', care, factorySetup(v.id), v.id, yaw); expect(care.tread).toEqual([1, 1, 1, 1]); expect(r.seen.inside).toBe(false); }
  });
  it('quick service fills everything and fits both wipers', () => {
    const care = usedCare(), r = run(['works'], 'quick', care);
    expect([care.oil, care.washer, care.coolant, care.brake, care.blades]).toEqual([1, 1, 1, 1, 1]); expect(care.tread[3]).toBeLessThan(0.2); expect(r.done.paid).toBe(60); expect(garage.pan).toBe(0);
  });
  it('keeps each job to its bay and never charges twice', () => {
    expect(startJob(['oil'], CAR, 'lift', 0)).toBeNull(); expect(startJob(['tyre0'], CAR, 'quick', 0)).toBeNull();
    expect(startJob(['works', 'oil', 'wipers'], CAR, 'quick', 0)!.paid).toBe(60); resetGarage();
    expect(startJob(['tyres', 'tyre1'], CAR, 'lift', 0)!.steps.filter((s) => s.kind === 'swap')).toHaveLength(4);
    expect(priceOf(['works'])).toBeLessThan(priceOf(['oil', 'fluids', 'wipers'])); expect(priceOf(['tyres'])).toBeLessThan(4 * 36);
  });
  it('knows when a car is parked in a bay', () => { expect(bayOf(109, 158, 0.1)).toBe('lift'); expect(bayOf(122.6, 160, Math.PI)).toBe('quick'); expect(bayOf(116, 158, 0)).toBeNull(); expect(bayOf(109, 158, 0.8)).toBeNull(); });
  it('wears parts with driving, and worn parts change the drive', () => {
    const c = usedCare(); c.oil = 1; c.tread = [1, 1, 1, 1]; for (let i = 0; i < 3600; i++) wear(c, 0.1, 30, 0, false, true);
    expect(c.oil).toBeLessThan(0.8); expect(c.oil).toBeGreaterThan(0.6); expect(c.tread[0]).toBeLessThan(0.9); expect(c.blades).toBeLessThan(0.1);
    expect(enginePull({ ...c, oil: 0.05 })).toBeLessThan(0.8); expect(enginePull(c)).toBe(1); expect(brakePull({ ...c, brake: 0.05 })).toBeLessThan(0.8);
    expect(treadGrip(0, 1)).toBeLessThan(0.65); expect(treadGrip(0, 0)).toBeGreaterThan(0.9); expect(treadGrip(1, 1)).toBe(1);
  });
  it('bursts only thin tyres', () => { expect(blowsOut(0.9, true, 40, 1, 0)).toBe(false); expect(blowsOut(0.1, true, 10, 1, 0.5)).toBe(true); expect(blowsOut(0.1, false, 60, 1, 0)).toBe(false); expect(blowsOut(0.02, false, 40, 1, 0.01)).toBe(true); });
  it('routes, prices and rules are all filled in', () => {
    expect(way(HOME, { x: 104.6, z: 155 }).length).toBe(3); expect(SERVICES.every((s) => s.name && s.what && s.price >= 0)).toBe(true); expect(new Set(GARAGE_RULES.map((r) => r.id)).size).toBe(7);
    expect(plan(['tyre0', 'dents'], CAR, 'lift', 0)[0].kind).toBe('arms');
  });
});
