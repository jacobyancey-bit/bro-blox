/** The vehicle golden rules, enforced. */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import cars from '../../data/townCars.json';
import { hatStaysOn, roofAt, underRoof } from '../carCabin';
import { computeVehicleTransitionPose, getVehicleDoorStandForSeat, getVehicleSeatLocal, seatForDoorAt, seatsWithDoors, stepVehicleKinematics, vehicleLocalToWorld } from '../vehicleDrive';
import { figuresFor, RATED_VEHICLES, ratingsFor, tuningFor, vehicleSpec } from '../vehicleRatings';
import { CAST } from '../downtown/cast';
import { APPROVED_VEHICLES, isApprovedVehicle, isRetiredVehicleItem, townCar, townCarOf, TOWN_CAR_PREFIX, VEHICLE_GOLDEN_RULES } from '../vehicleRules';

const DIR = 'public/models/town_cars';
const gltf = (id: string) => { const b = readFileSync(`${DIR}/${id}.glb`); return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()); };
const ids = APPROVED_VEHICLES.map((v) => v.id);

describe('vehicle golden rules', () => {
  it('V1: only approved cars have a town copy, and everyone in town drives one', () => {
    expect(readdirSync(DIR).sort()).toEqual(ids.map((i) => `${i}.glb`).sort());
    expect(Object.keys(cars).sort()).toEqual([...ids].sort());
    const driven = CAST.flatMap((c) => (c.car ? [c.car.model] : []));
    expect(driven.length).toBeGreaterThanOrEqual(5);
    for (const m of driven) expect(isApprovedVehicle(m), m).toBe(true);
  });
  it('V1: pieces of the old vehicles are retired, approved cars are not', () => {
    for (const id of ['base_chassis_truck', 'mod_truck_cab', 'veh_van']) expect(isRetiredVehicleItem(id), id).toBe(true);
    for (const id of ids) { expect(townCarOf(TOWN_CAR_PREFIX + id)).toBe(id); expect(isRetiredVehicleItem(TOWN_CAR_PREFIX + id)).toBe(false); }
    expect(townCarOf(`${TOWN_CAR_PREFIX}old_truck`)).toBeNull();
  });
  it('V2: each copy was made from the approved file as it is now', () => {
    for (const id of ids) {
      const { source, sourceSha256 } = townCar(id);
      // Files waiting for their lock live in the owner's working folder, which is not in every checkout.
      if (existsSync(source)) expect(createHash('sha256').update(readFileSync(source)).digest('hex'), id).toBe(sourceSha256);
    }
  });
  it('V3: "locked" is claimed only for what the blueprint gate has locked', () => {
    const lock = JSON.stringify(JSON.parse(readFileSync('assets/plant/blueprint_lock.json', 'utf8')).slots ?? JSON.parse(readFileSync('assets/plant/blueprint_lock.json', 'utf8')));
    for (const v of APPROVED_VEHICLES) if ((v.status as string) === 'locked') { expect(lock).toContain(`vehicle.${v.id}.look`); expect(existsSync(`assets/blueprints/locked/vehicle.${v.id}.look.png`)).toBe(true); }
  });
  it('V4: doors, wheels, steering wheel and lamps are separate working parts', () => {
    for (const id of ids) {
      const g = gltf(id), names = g.nodes.map((n: any) => n.name), mats = g.materials.map((m: any) => m.name);
      for (const n of ['Door_Leaf_Driver', 'Door_Leaf_Passenger', 'Steering_Wheel', 'Wheel_Front_L', 'Wheel_Front_R', 'Wheel_Rear_L', 'Wheel_Rear_R']) expect(names, id).toContain(n);
      for (const n of ['lamp_head', 'lamp_stop', 'lamp_turn_L', 'lamp_turn_R']) expect(mats, id).toContain(n);
      for (const n of g.nodes) if (n.name.startsWith('Wheel_')) expect(n.translation[1], `${id} ${n.name} rests on the ground`).toBeCloseTo(n.extras.r, 0);
    }
  });
  it('V5: the driver sits inside, on the left', () => {
    for (const id of ids) { const { size, driver } = townCar(id); expect(driver[0]).toBeGreaterThan(0.6); expect(driver[0]).toBeLessThan(size[0] / 2 - 1); expect(size[1] - driver[1], `${id} headroom`).toBeGreaterThan(3.1); }
  });
  it('V6: light enough for a whole town', () => {
    for (const id of ids) { expect(townCar(id).triangles, id).toBeLessThanOrEqual(130000); expect(townCar(id).draws, id).toBeLessThanOrEqual(50); }
  });
  it('V5: hands can reach the wheel, and there is headroom above every driver', () => {
    for (const id of ids) {
      const { wheel, driver } = townCar(id);
      expect(wheel.c[2] - driver[2], `${id} reach`).toBeLessThan(1.45);
      // A bald head tops out 2.89 ft above the seat; its middle sits 0.3 ft behind the seat's.
      for (const dx of [-0.35, 0, 0.35]) expect(roofAt(id, driver[0] + dx, driver[2] - 0.2) - driver[1], `${id} roof`).toBeGreaterThan(2.7);
    }
  });
  it('V5: hair is always eased below the roof, in order', () => {
    let last = -1;
    for (let y = 3; y < 7; y += 0.01) { const u = underRoof(y, 4.5); expect(u).toBeLessThan(4.5); expect(u).toBeGreaterThanOrEqual(last); last = u; }
    expect(underRoof(3.5, 4.5)).toBe(3.5);
    expect(hatStaysOn({ rise: 0.6, reach: 0.6 })).toBe(false);
    expect(hatStaysOn({ rise: 0.05, reach: 0.6 })).toBe(true);
  });
  it('V9: people use the door they stand at, and slide across to drive', () => {
    for (const id of ids) for (const yaw of [0, 1.2, -2.5]) {
      const spec = TOWN_CAR_PREFIX + id, at: [number, number, number] = [10, 0, 20];
      expect(seatsWithDoors(spec)).toEqual(townCar(id).doors.length === 4 ? ['driver', 'passenger', 'rear_left', 'rear_right'] : ['driver', 'passenger']);
      for (const s of seatsWithDoors(spec)) { const p = vehicleLocalToWorld(at, yaw, getVehicleDoorStandForSeat(spec, s)); expect(seatForDoorAt(spec, at, yaw, p[0], p[2])).toBe(s); }
      const stand = vehicleLocalToWorld(at, yaw, getVehicleDoorStandForSeat(spec, 'passenger')), seat = vehicleLocalToWorld(at, yaw, getVehicleSeatLocal(spec, 'passenger')), drv = vehicleLocalToWorld(at, yaw, getVehicleSeatLocal(spec));
      const mid = computeVehicleTransitionPose('entering', 0.5, stand, seat, yaw, drv), end = computeVehicleTransitionPose('entering', 1, stand, seat, yaw, drv);
      expect(Math.hypot(mid.avatarPos[0] - seat[0], mid.avatarPos[2] - seat[2])).toBeLessThan(0.1);
      for (let k = 0; k < 3; k++) expect(end.avatarPos[k]).toBeCloseTo(drv[k], 4);
      expect(computeVehicleTransitionPose('entering', 0.2, stand, seat, yaw, drv).ducking).toBe(true);
    }
  });
  it('V10: every vehicle in the blueprint library is rated from its own figures', () => {
    expect(RATED_VEHICLES.length).toBe(96);
    for (const id of RATED_VEHICLES) { const r = ratingsFor(id)!; for (const v of [r.speed, r.acceleration, r.handling, r.grip]) if (v !== null) { expect(v).toBeGreaterThanOrEqual(1); expect(v).toBeLessThanOrEqual(10); } }
    expect(ratingsFor('fleet_trailer_van_53')!.speed).toBeNull();
    expect(new Set(ids.map((i) => JSON.stringify(ratingsFor(i)))).size).toBe(ids.length);
  });
  it('V10: wheelbase and track in the figures are the ones on the finished car', () => {
    for (const id of ids) {
      const at = (n: string) => gltf(id).nodes.find((q: { name: string }) => q.name === n).translation as number[], s = vehicleSpec(id)!;
      expect(Math.abs((at('Wheel_Front_L')[2] - at('Wheel_Rear_L')[2]) * 12 - s.wheelbaseIn), id).toBeLessThan(1.5);
      expect(Math.abs((at('Wheel_Front_L')[0] - at('Wheel_Front_R')[0]) * 12 - s.trackIn), id).toBeLessThan(1.5);
    }
  });
  it('V10: cars drive by their own numbers', () => {
    const run = (id: string, secs: number, turn = false) => { let k: any = { x: 0, y: 0, z: 0, rotationY: 0, speedFtS: turn ? 35 : 0, steerAngleRad: 0, wheelSpinRad: 0, isPeelingOut: false }, a = 0; for (let t = 0; t < secs; t += 1 / 60) { const n = stepVehicleKinematics(k, { forward: true, backward: false, left: turn, right: false, handbrake: false, terrain: 'asphalt', tuning: tuningFor(id) }, 1 / 60); a = Math.max(a, (Math.abs(n.rotationY - k.rotationY) * 60 * n.speedFtS) / 32.174); k = n; } return { k, g: a }; };
    const quick = run('car_coupe_midengine', 1.5).k, slow = run('car_sedan_4door', 1.5).k;
    expect(quick.z).toBeGreaterThan(slow.z * 1.5);
    for (const id of ids) { expect(run(id, 12).k.speedFtS).toBeCloseTo(tuningFor(id)!.topFtS, 0); expect(run(id, 3, true).g).toBeLessThanOrEqual(figuresFor(id)!.cornerG + 0.01); }
  });
  it('V11: door glass and frames belong to the door and show from both sides', () => {
    for (const id of ids) {
      const g = gltf(id), mats = g.materials as { name: string; doubleSided?: boolean }[];
      for (const m of mats) if (!m.name.endsWith('in')) expect(m.doubleSided, `${id} ${m.name}`).toBe(true);
      for (const door of cars[id].doors) {
        const node = g.nodes.find((n: { name: string }) => n.name === door), used = g.meshes[node.mesh].primitives.map((q: { material: number }) => mats[q.material].name);
        expect(used, `${id} ${door}`).toContain('glass');
        expect(used.some((n: string) => n.endsWith('in')), `${id} ${door}`).toBe(false);
      }
    }
  });
  it('has fourteen rules, each once', () => expect(VEHICLE_GOLDEN_RULES.map((r) => r.id).sort()).toEqual(['V1', 'V10', 'V11', 'V12', 'V13', 'V14', 'V2', 'V3', 'V4', 'V5', 'V6', 'V7', 'V8', 'V9']));
});
