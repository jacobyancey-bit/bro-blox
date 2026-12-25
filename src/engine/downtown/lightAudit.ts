/** Measures the town's light on the ground at night, in foot-candles, against assets/standards/light_standards.json (levels_fc). */
import std from '../../../assets/standards/light_standards.json';
import { STREET_LAMPS, CROSSWALK, GAS_PAD, NEIGHBOUR_HOUSES, ROADS, SHOPS, SHOP_DEPTH_FT, SHOP_FRONT_Z, SIDEWALKS, STALLS, type Rect } from './layout';
import { HOUSE_D_FT, HOUSE_W_FT } from './housePlan';
import { surfaceY } from './ground';
import { GARAGE } from './garage';
import { groundLight, ROOMS, TOWN_LAMPS } from './townLights';

export interface LightReading { place: string; want: number; avg: number; min: number; max: number; darkest: { x: number; z: number }; ok: boolean }
const L = std.levels_fc;
export function measure(place: string, r: Rect, want: number, step = 2): LightReading {
  let sum = 0, n = 0, min = 1e9, max = 0, darkest = { x: r.x0, z: r.z0 };
  for (let x = r.x0 + step / 2; x < r.x1; x += step) for (let z = r.z0 + step / 2; z < r.z1; z += step) { const e = groundLight(x, z); sum += e; n++; if (e < min) { min = e; darkest = { x, z }; } if (e > max) max = e; }
  const avg = sum / Math.max(1, n);
  return { place, want, avg, min, max, darkest, ok: avg >= want && max <= avg * L.max_to_avg + 1 };
}
export function lightAudit(): LightReading[] {
  return [
    ...ROADS.map((r) => measure(r.name, r, L.street)), measure('Crossing', { x0: CROSSWALK.x - CROSSWALK.halfW, x1: CROSSWALK.x + CROSSWALK.halfW, z0: CROSSWALK.z0, z1: CROSSWALK.z1 }, L.crossing, 1),
    ...SIDEWALKS.map((r, i) => measure(`Sidewalk ${i + 1}`, r, L.sidewalk)), ...STALLS.map((s) => measure(`Parking ${s.id}`, { x0: s.x - 11, x1: s.x + 11, z0: s.z - 4, z1: s.z + 4 }, L.parking)), measure('Fuel stop', GAS_PAD, L.parking),
    ...SHOPS.map((s) => measure(s.name, { x0: s.x0 + 1, x1: s.x0 + s.modules * 4 - 1, z0: SHOP_FRONT_Z + 1, z1: SHOP_FRONT_Z + SHOP_DEPTH_FT - 1 }, L.shop_floor)),
    measure(GARAGE.name, { x0: GARAGE.x0 + 1, x1: GARAGE.x1 - 1, z0: GARAGE.z0 + 1, z1: GARAGE.z1 - 1 }, L.shop_floor),
    ...NEIGHBOUR_HOUSES.map((h, i) => measure(`Home ${i + 1}`, { x0: h.minX + 1, x1: h.minX + HOUSE_W_FT - 1, z0: h.minZ + 1, z1: h.minZ + HOUSE_D_FT - 1 }, L.home_floor)),
    ...NEIGHBOUR_HOUSES.map((h, i) => measure(`Front door ${i + 1}`, { x0: h.minX + 4, x1: h.minX + 10, z0: h.minZ + HOUSE_D_FT + 0.5, z1: h.minZ + HOUSE_D_FT + 5 }, L.front_door, 1)),
  ];
}
/** Lamps standing where no lamp belongs: in a road, under the ground, or inside a closed building without being its own. */
export function misplacedLamps(): string[] {
  const inside = (r: Rect, x: number, z: number) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1, out: string[] = [];
  STREET_LAMPS.forEach((l, i) => { if (ROADS.some((r) => inside(r, l.x, l.z))) out.push(`${l.kind} ${i} stands in a road`); });
  TOWN_LAMPS.forEach((l, i) => {
    const room = ROOMS.findIndex((r) => r.top > 0 && inside(r, l.x, l.z));
    if (l.y < surfaceY(l.x, l.z) + 3) out.push(`${l.kind} ${i} is too near the ground`);
    if (l.room < 0 && room >= 0 && l.y < ROOMS[room].top) out.push(`${l.kind} ${i} is inside a building`);
    if (l.room >= 0 && room !== l.room) out.push(`${l.kind} ${i} is outside its own building`);
  });
  return out;
}
