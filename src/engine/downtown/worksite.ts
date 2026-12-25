/** The street light repair on West Street: where the bucket truck stands, its cones, and what is solid there. */
import type { Obb } from '../assetCollision';
import { STREET_LAMPS } from './layout';

const post = STREET_LAMPS.find((l) => l.kind === 'cobra' && l.x < 110 && l.z === 68)!;
/** The truck stands on the closed outside walk, nose to the north; its arm turns at the back. */
const truck = { x: 98.9, z: 47.7, yaw: Math.PI };
export const WORKSITE = {
  truck, turret: { x: truck.x, z: truck.z - 15.75 + 28 }, lamp: { x: post.x + 9, z: post.z }, lampIndex: STREET_LAMPS.indexOf(post),
  spotter: { x: 101.6, z: 72.5, yaw: 2.9 }, sign: { x: 100, z: 24, yaw: Math.PI },
  cones: [[103.2, 30], [103.2, 38], [103.2, 46], [103.2, 54], [103.2, 61.5], [103.2, 74.5], [97, 77], [100, 77.5], [97, 29]] as [number, number][],
} as const;
export const WORKSITE_BOXES: readonly Obb[] = [{ x: truck.x, z: truck.z, yaw: truck.yaw, hx: 4.2, hz: 15.8, y0: 0, y1: 9 }];
export const WORKSITE_CIRCLES = [...WORKSITE.cones.map(([x, z]) => ({ x, z, r: 0.6 })), { x: WORKSITE.spotter.x, z: WORKSITE.spotter.z, r: 0.75 }];
