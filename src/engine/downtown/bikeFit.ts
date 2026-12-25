/** Where a rider touches each bike, read off the models (feet, at the size they are drawn). */
export type BikeModel = 'bike_cruiser_26' | 'bike_mtb_m' | 'bike_road_54';
export interface Ride { model: BikeModel; pedal: number }
/** The town's people are 5 ft 3 with short legs, so their bikes are the small frame size. */
export const BIKE_SCALE = 0.84;
export interface BikeFit { /** top and middle: y, z */ saddle: [number, number]; grip: [number, number, number]; crank: [number, number]; crankR: number; pedalX: number; front: [number, number]; rear: [number, number]; wheelR: number; lean: number; /** Along the bar toward the thumb, left side. */ along: [number, number, number] }
const K = BIKE_SCALE, s = <T extends number[]>(v: T) => v.map((q) => q * K) as T;
const fit = (saddle: [number, number], grip: [number, number, number], crank: [number, number], front: [number, number], rear: [number, number], wheelR: number, lean: number, along: [number, number, number] = [-1, 0, 0]): BikeFit => ({ saddle: s(saddle), grip: s(grip), crank: s(crank), crankR: 0.558 * K, pedalX: 0.41 * K, front: s(front), rear: s(rear), wheelR: wheelR * K, lean, along });
const FITS: Record<BikeModel, BikeFit> = {
  bike_cruiser_26: fit([3.08, -0.85], [0.95, 3.29, 1.08], [0.917, 0], [1.1141, 2.171], [1.1141, -1.5265], 1.11, 6, [-0.64, 0.06, 0.77]),
  bike_mtb_m: fit([3.36, -0.62], [1.06, 3.18, 1.53], [1.075, 0], [1.161, 2.49], [1.161, -1.43], 1.16, 12),
  bike_road_54: fit([3.16, -0.72], [0.44, 2.74, 1.55], [0.881, 0], [1.1, 1.9], [1.1, -1.32], 1.1, 20),
};
export const bikeFit = (m: BikeModel): BikeFit => FITS[m];
