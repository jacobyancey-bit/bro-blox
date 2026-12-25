/** Four independent wheels: curbs, corners, air and wheel tilt. */
import { describe, expect, it } from 'vitest';
import { factorySetup, newRig, stepRig, suspensionFor, tyreGrip, wheelGround, type WheelSetup } from '../suspension';
import { stepVehicleKinematics, type LiveRig, type VehicleKinematicsState } from '../vehicleDrive';
import { ratingsFor, tuningFor } from '../vehicleRatings';
import { APPROVED_VEHICLES } from '../vehicleRules';
import { tyreY, curbDist } from '../downtown/ground';

const make = (id: string, over: Partial<WheelSetup> = {}): LiveRig => { const setup = { ...factorySetup(id), ...over }; return { g: newRig(), spec: suspensionFor(id, setup)!, setup, out: null }; };
const start = (x: number, z: number, rotationY: number, speedFtS: number): VehicleKinematicsState => ({ x, y: 0, z, rotationY, speedFtS, steerAngleRad: 0, wheelSpinRad: 0, isPeelingOut: false });
const keys = { forward: false, backward: false, left: false, right: false, handbrake: false, terrain: 'asphalt' as const };
const drive = (id: string, rig: LiveRig, s: VehicleKinematicsState, input: Partial<typeof keys>, sec: number, at: (x: number, z: number) => number, each?: (s: VehicleKinematicsState, t: number) => void) => {
  for (let t = 0; t < sec; t += 1 / 60) { s = stepVehicleKinematics(s, { ...keys, ...input, tuning: tuningFor(id), rig, groundHeightAt: at }, 1 / 60); each?.(s, t); }
  return s;
};
const flat = () => 0, cars = APPROVED_VEHICLES.map((v) => v.id), curb = (z: number) => (_x: number, q: number) => (q > z ? 0.5 : 0);

describe('suspension', () => {
  it('sits level and still on level ground, every car', () => {
    for (const id of cars) { const r = make(id); drive(id, r, start(0, 0, 0, 0), {}, 3, flat); expect(Math.abs(r.g.y), id).toBeLessThan(0.01); expect(Math.abs(r.g.pitch) + Math.abs(r.g.roll), id).toBeLessThan(0.002); r.g.load.forEach((n, i) => expect(n / r.spec.rest[i], id).toBeCloseTo(1, 1)); }
  });
  it('a curb met at an angle lifts one wheel at a time, in the order they reach it', () => {
    for (const id of cars) {
      const r = make(id), up: number[] = [-1, -1, -1, -1]; let alone = 0;
      // The curb runs across at an angle, so the front left meets it first.
      const at = (x: number, z: number) => (z + x * 0.5 > 12 ? 0.5 : 0);
      drive(id, r, start(0, 0, 0, 12), { forward: true }, 2.4, at, (_, t) => { r.g.w.forEach((w, i) => { if (up[i] < 0 && w > 0.25) up[i] = t; }); if (r.g.w[0] > 0.3 && Math.max(r.g.w[1], r.g.w[2], r.g.w[3]) < 0.08) alone++; });
      expect(up.every((t) => t > 0), `${id} ${up}`).toBe(true); expect([up[0] < up[1], up[1] < up[2], up[2] < up[3]], id).toEqual([true, true, true]); expect(alone, id).toBeGreaterThan(4);
    }
  });
  it('the real town curb is climbed too, and nothing shakes or falls through', () => {
    const r = make('car_sedan_4door'); let top = 0;
    const s = drive('car_sedan_4door', r, start(160, 112, Math.PI - 0.5, 12), { forward: true }, 1.6, tyreY, () => { top = Math.max(top, Math.abs(r.g.roll)); r.g.load.forEach((n) => expect(Number.isFinite(n)).toBe(true)); });
    expect(curbDist(s.x, s.z)).toBeLessThan(0); expect(top).toBeGreaterThan(0.03); expect(top).toBeLessThan(0.2);
  });
  it('the body dives when braking, squats pulling away and leans out of a bend; sports cars lean less', () => {
    const lean = (id: string, over = {}) => { const r = make(id, over); drive(id, r, start(0, 0, 0, 24), { forward: true, left: true }, 1.5, flat); return r.g.roll; };
    const a = make('car_sedan_4door'); drive('car_sedan_4door', a, start(0, 0, 0, 30), { backward: true }, 0.5, flat); expect(a.g.pitch).toBeGreaterThan(0.004); expect(a.g.load[0]).toBeGreaterThan(a.g.load[2] * 1.2);
    const b = make('car_sedan_4door'); drive('car_sedan_4door', b, start(0, 0, 0, 0), { forward: true }, 0.5, flat); expect(b.g.pitch).toBeLessThan(-0.002);
    expect(lean('car_sedan_4door')).toBeGreaterThan(0.01); expect(lean('car_sedan_4door')).toBeLessThan(0.12);
    expect(lean('car_sedan_4door', { springs: 'sport' })).toBeLessThan(lean('car_sedan_4door')); expect(lean('car_sedan_4door', { springs: 'comfort' })).toBeGreaterThan(lean('car_sedan_4door'));
    expect(ratingsFor('car_coupe_midengine')!.handling).toBeGreaterThan(ratingsFor('car_sedan_4door')!.handling); expect(lean('car_coupe_midengine') / tuningFor('car_coupe_midengine')!.grip).toBeLessThan(lean('car_sedan_4door') / tuningFor('car_sedan_4door')!.grip);
  });
  it('a soft tyre sags, drags, grips less and pulls to its side; too much air grips less as well', () => {
    const p = factorySetup('car_sedan_4door').psi[0], soft = make('car_sedan_4door', { psi: [10, p, p, p] }), ok = make('car_sedan_4door');
    const s = drive('car_sedan_4door', soft, start(0, 0, 0, 20), { forward: true }, 4, flat), o = drive('car_sedan_4door', ok, start(0, 0, 0, 20), { forward: true }, 4, flat);
    expect(soft.g.w[0]).toBeLessThan(ok.g.w[0] - 0.03); expect(s.x).toBeGreaterThan(o.x + 1); expect(s.speedFtS).toBeLessThan(o.speedFtS);
    expect(tyreGrip(p, p, -1, true)).toBeGreaterThan(tyreGrip(p * 0.5, p, -1, true)); expect(tyreGrip(p, p, -1, true)).toBeGreaterThan(tyreGrip(p * 1.5, p, -1, true));
  });
  it('a little inward tilt helps corners, a lot hurts, and any tilt lengthens stopping', () => {
    expect(tyreGrip(33, 33, -1.5, true)).toBeGreaterThan(tyreGrip(33, 33, 1, true)); expect(tyreGrip(33, 33, -1.5, true)).toBeGreaterThan(tyreGrip(33, 33, -7, true));
    const stop = (c: number) => { const r = make('car_sedan_4door', { camberFront: c, camberRear: c }); return drive('car_sedan_4door', r, start(0, 0, 0, 40), { backward: true }, 1, flat).z; };
    expect(stop(-7)).toBeGreaterThan(stop(0) + 1);
  });
  it('hitting a curb costs speed and a flat tyre does not break the ride', () => {
    const r = make('car_sedan_4door'), s = drive('car_sedan_4door', r, start(0, 0, 0, 18), {}, 0.9, curb(8)), f = drive('car_sedan_4door', make('car_sedan_4door'), start(0, 0, 0, 18), {}, 0.9, flat);
    expect(s.speedFtS).toBeLessThan(f.speedFtS); expect(s.speedFtS).toBeGreaterThan(2);
    const z = make('car_sedan_4door', { psi: [0, 0, 0, 0] }); drive('car_sedan_4door', z, start(0, 0, 0, 10), { forward: true }, 4, flat); expect(z.g.w.every((w) => w < -0.1 && w > -0.4)).toBe(true);
  });
  it('a round wheel starts climbing before its middle reaches the curb', () => { expect(wheelGround(curb(10), 0, 9.6, 0, 1, 1.08)).toBeGreaterThan(0.2); expect(wheelGround(curb(10), 0, 8.5, 0, 1, 1.08)).toBeLessThan(0.01); });
});
