/** Road rules for the town: speed limits by street, how things share the road, and who may never touch whom. */
import { CROSSWALK, LOOPS, ROADS, inRect, loopPath, pathLength, type LoopId, type Rect } from './layout';

export const MPH = 1.4667; // feet per second in one mile per hour
/** Posted limits. Main Street is the shopping street, Oak Street is where the houses are. */
export const SPEED_LIMITS: Readonly<Record<string, number>> = { 'Main Street': 20, 'Oak Street': 15, 'Central Avenue': 25, 'West Street': 25 };
/** Nobody drives a corner faster than this, and big vehicles take it slower still. */
export const CORNER_MPH = { outer: 9.5, inner: 7, truck: 6.5 } as const;
export const BIKE_MPH = 10;
export const streetAt = (x: number, z: number): string | null => ROADS.find((r) => inRect(r, x, z))?.name ?? null;
export const speedLimitAt = (x: number, z: number): number | null => { const s = streetAt(x, z); return s ? SPEED_LIMITS[s] : null; };

export interface SpeedSign { x: number; z: number; yaw: number; street: string }
/** One sign where each stream of traffic enters a street, on the right-hand kerb, facing the drivers. */
export const SPEED_SIGNS: readonly SpeedSign[] = [
  { x: 137, z: 139.2, yaw: -Math.PI / 2, street: 'Main Street' }, { x: 294, z: 94.8, yaw: Math.PI / 2, street: 'Main Street' },
  { x: 338.2, z: 92, yaw: 0, street: 'Central Avenue' }, { x: 311.8, z: 2, yaw: Math.PI, street: 'Central Avenue' },
  { x: 306, z: -38.2, yaw: Math.PI / 2, street: 'Oak Street' }, { x: 136, z: -11.8, yaw: -Math.PI / 2, street: 'Oak Street' },
  { x: 101.8, z: -4, yaw: Math.PI, street: 'West Street' }, { x: 128.2, z: 82, yaw: 0, street: 'West Street' },
];

// ── Bikes: their own lane between the traffic and the kerb ──
const BIKE_OFF = 5.3;
const grow = (r: Rect & { r: number }, k: number) => ({ x0: r.x0 - k, x1: r.x1 + k, z0: r.z0 - k, z1: r.z1 + k, r: r.r + k - Math.max(0, k) * 0.8 });
export const BIKE_LOOPS: Record<LoopId, Rect & { r: number }> = { outer: grow(LOOPS.outer, BIKE_OFF), inner: grow(LOOPS.inner, -BIKE_OFF) };
export const BIKE_LEN: Record<LoopId, number> = { outer: pathLength(BIKE_LOOPS.outer), inner: pathLength(BIKE_LOOPS.inner) };
export const bikePose = (l: LoopId, s: number) => loopPath(BIKE_LOOPS[l], l === 'outer' ? 1 : -1, s);
/** Where a rider's front wheel stops for the crossing. */
export const BIKE_STOP: Record<LoopId, number> = { outer: CROSSWALK.x - 8 - (BIKE_LOOPS.outer.x0 + BIKE_LOOPS.outer.r), inner: BIKE_LOOPS.inner.x1 - BIKE_LOOPS.inner.r - (CROSSWALK.x + 8) };

export interface RoadRule { id: string; rule: string; how: string }
export const ROAD_RULES: readonly RoadRule[] = [
  { id: 'R1', rule: 'Every street has a posted speed limit.', how: 'Main Street 20, Oak Street 15 (houses), Central Avenue and West Street 25 miles an hour. A sign stands where you enter each street.' },
  { id: 'R2', rule: 'Townspeople keep to the limit.', how: 'Drivers slow down before a lower limit starts and never go over it. Corners are taken slower, and trucks slowest.' },
  { id: 'R3', rule: 'You are told when you speed.', how: 'Going more than 3 miles an hour over the limit shows a reminder with the limit for that street.' },
  { id: 'R4', rule: 'Bikes have their own lane.', how: 'Riders keep to the kerb side at about 10 miles an hour, stop at the crossing signal, and wait behind cars that are parking.' },
  { id: 'R5', rule: 'Service vehicles are at work.', how: 'The plumbing truck hauls pipe on its trailer and stops with flashers on. The bucket truck is set up behind cones to repair a street light.' },
];
export const COLLISION_RULES: readonly RoadRule[] = [
  { id: 'C1', rule: 'People stop at anything solid.', how: 'Walls, furniture, posts, parked and moving vehicles push a person back. Open doorways let them through.' },
  { id: 'C2', rule: 'People never walk through each other.', how: 'Townspeople step round each other and round you, and keep at least a shoulder width apart.' },
  { id: 'C3', rule: 'Vehicles stop for people.', how: 'Every driver looks ahead for as far as it takes to stop, and waits for anyone in the lane.' },
  { id: 'C4', rule: 'Vehicles never touch each other.', how: 'Each keeps a gap that grows with speed, gives way to cars that are parking, and lets a truck finish a corner first.' },
  { id: 'C5', rule: 'Your car stops instead of driving through.', how: 'It is checked against buildings, posts, cars, bikes and people every frame, and comes to a stop at the edge.' },
  { id: 'C6', rule: 'Riders and vehicles keep apart.', how: 'Bikes wait for trucks at corners and for cars crossing into a parking space.' },
];
