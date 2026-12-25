/**
 * The vehicle golden rules, and the only vehicles the downtown demo may show.
 * "locked" = approved by the owner in the blueprint gate. "agreed" = the owner said yes to its look sheet in chat, and
 * the gate lock is still waiting for them. Town copies are made from the approved files by scripts/town_cars.mjs.
 */
import cars from '../data/townCars.json';

export interface TownCarInfo { source: string; sourceSha256: string; size: number[]; driver: number[]; /** Steering wheel: middle, axis pointing at the driver, rim radius. */ wheel: { c: number[]; n: number[]; r: number }; doors: string[]; /** Its trunk lid is cut out and opens. */ trunk?: boolean; triangles: number; draws: number }
export const APPROVED_VEHICLES = [
  { id: 'car_sedan_4door', name: 'Four-door sedan', status: 'agreed' },
  { id: 'car_liftback_5door', name: 'Five-door liftback', status: 'agreed' },
  { id: 'car_coupe_2plus2', name: 'Two-plus-two coupe', status: 'agreed' },
  { id: 'car_coupe_sport2', name: 'Two-seat sport coupe', status: 'agreed' },
  { id: 'car_coupe_midengine', name: 'Mid-engine coupe', status: 'agreed' },
  { id: 'car_roadster_gt', name: 'Grand touring roadster', status: 'agreed' },
] as const;
export type ApprovedVehicleId = (typeof APPROVED_VEHICLES)[number]['id'];
const CARS = cars as unknown as Record<ApprovedVehicleId, TownCarInfo>;
export const isApprovedVehicle = (id: string): id is ApprovedVehicleId => APPROVED_VEHICLES.some((v) => v.id === id);
export const townCar = (id: ApprovedVehicleId): TownCarInfo => CARS[id];
export const townCarUrl = (id: ApprovedVehicleId): string => `/models/town_cars/${id}.glb`;

/** Cars the player can own and drive: a placed item whose model is an approved car. */
export const TOWN_CAR_PREFIX = 'base_chassis_town_';
export const townCarOf = (specId: string): ApprovedVehicleId | null => {
  const id = specId.startsWith(TOWN_CAR_PREFIX) ? specId.slice(TOWN_CAR_PREFIX.length) : '';
  return isApprovedVehicle(id) ? id : null;
};
/** Pieces of the retired put-together vehicles. They stay out of the demo's menu, shops and streets. */
export const isRetiredVehicleItem = (id: string): boolean =>
  !townCarOf(id) && /^(base_chassis_|veh_|mod_(truck|car|van|sedan|wheel|light|interior|cab|bumper|grille|ev|battery|engine|drive|fuel|exhaust|rear|front|motor|body|antenna)_)/.test(id);

export interface VehicleRule { id: string; rule: string; how: string }
export const VEHICLE_GOLDEN_RULES: readonly VehicleRule[] = [
  { id: 'V1', rule: 'Only approved vehicles appear.', how: 'Every car in town, parked or driven, is on the approved list. The old put-together truck, sedan and van are retired from the demo.' },
  { id: 'V2', rule: 'A car in town is the approved car.', how: 'Its shape and colours come straight from the approved file, and the fingerprint of that file is kept and checked. No point moves more than an eighth of an inch, apart from front seats slid forward and a wheel pulled out so the driver can reach it.' },
  { id: 'V3', rule: 'Its status is shown honestly.', how: 'Locked means you approved it in the blueprint gate. Agreed means you said yes in chat and the lock is still waiting for you.' },
  { id: 'V4', rule: 'It works like a car.', how: 'Doors really open onto the cabin, all four wheels roll, the front wheels steer, two headlight beams shine from the front, and brake lights and signals light up.' },
  { id: 'V5', rule: 'The driver fits.', how: 'People sit on the seat with hands on the wheel and feet on the floor. Hair stays under the roof, and a hat too big for the car rides on the passenger seat.' },
  { id: 'V6', rule: 'It runs smoothly.', how: 'Under 130,000 triangles and 50 draw calls each, so the whole town stays fast.' },
  { id: 'V7', rule: 'No real brands.', how: 'No badges, names or copied designs.' },
  { id: 'V9', rule: 'You open the door in front of you.', how: 'People duck in at the door they are standing at. Get in by another door first and you slide over the console to the driver\'s seat.' },
  { id: 'V10', rule: 'Every vehicle performs like itself.', how: 'Speed, acceleration, handling and grip are worked out from its engine, weight, driven wheels and tyres, and the car drives by those same numbers.' },
  { id: 'V11', rule: 'A door is one piece, window and all.', how: 'Glass, window frame, mirror and trim turn with the door and stay in the same place on it, and they show from inside and outside whether it is open or shut.' },
  { id: 'V12', rule: 'Every wheel works by itself.', how: 'Each wheel has its own spring, damper and tyre. Meet a curb at an angle and one wheel climbs it while the others stay down. Weight moves as you brake, pull away and turn, and sports cars lean less.' },
  { id: 'V13', rule: 'Tyres and wheel tilt matter.', how: 'Each tyre has its own air pressure and each axle its own tilt. Low air sags, drags, grips less and pulls to one side; hit a curb hard enough to touch the rim and it loses air. A little inward tilt helps corners, too much hurts.' },
  { id: 'V14', rule: 'Parts that work are real parts.', how: 'Trunk lids, doors, handles, lamps and mirrors are separate solid pieces with gaps and seals. Nothing that opens is only a drawn line.' },
  { id: 'V8', rule: 'A new vehicle joins only with your approval.', how: 'It has to pass every other rule first. Then you see its look sheet.' },
];
