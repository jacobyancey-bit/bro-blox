/**
 * Roofs and rain: which roof each home wears, how its gutters drain, what stands on the flat shop roofs, the fuel canopy
 * and the concrete waterway south of the shops. Drawn by TownRoofs; people walk on and bump into the same numbers.
 * Sizes follow assets/standards/roofing_standards.json. Feet; house coordinates are measured from the middle of the walls.
 */
import type { Obb } from '../assetCollision';
import { WATERWAY, channelY, surfaceY } from './ground';
import { ROOF_Y } from './heights';
import { HOUSE_D_FT, HOUSE_MIN, HOUSE_W_FT } from './housePlan';
import { GAS_PUMP, NEIGHBOUR_HOUSES, SHOPS, SHOP_DEPTH_FT, SHOP_FRONT_Z } from './layout';

export type RoofId = 'gable' | 'hip' | 'gambrel' | 'shed' | 'tile' | 'butterfly';
export type Cover = 'shingle' | 'slate' | 'metal' | 'tile';
export interface RoofStyle {
  id: RoofId; name: string; note: string; cover: Cover; color: string;
  /** Underside of the roof across the house, front to back: feet from the middle, feet above the wall tops. Null for a hip roof. */
  line: readonly (readonly [number, number])[] | null;
  /** Which edges carry a gutter: back (-1), front (1). */
  gutters: readonly (1 | -1)[];
}
export const EAVE_FT = 1, HIP_RISE = 6, THICK_FT = 0.42;
export const ROOF_STYLES: readonly RoofStyle[] = [
  { id: 'gable', name: 'Gable, shingle', note: 'Two slopes that meet at a ridge. Two dormers and a brick chimney.', cover: 'shingle', color: '#4d4f55', line: [[-13, -0.5], [0, 6], [13, -0.5]], gutters: [-1, 1] },
  { id: 'hip', name: 'Hip, slate', note: 'Slopes on all four sides, with a cupola and weather vane on top.', cover: 'slate', color: '#5d6b7c', line: null, gutters: [-1, 1] },
  { id: 'gambrel', name: 'Barn roof, shingle', note: 'Steep sides and a gentle top: the most room upstairs.', cover: 'shingle', color: '#7a4436', line: [[-13, -1.1], [-8.2, 5.4], [0, 9], [8.2, 5.4], [13, -1.1]], gutters: [-1, 1] },
  { id: 'shed', name: 'Single slope, metal', note: 'One long slope that faces the sun and carries solar panels.', cover: 'metal', color: '#59666b', line: [[-13, 5.2], [13, -0.3]], gutters: [1] },
  { id: 'tile', name: 'Hip, clay tile', note: 'Round clay tiles on four slopes.', cover: 'tile', color: '#b4613c', line: null, gutters: [-1, 1] },
  { id: 'butterfly', name: 'Butterfly, metal', note: 'Two wings tip inward, so all the rain runs to one valley and into the barrels.', cover: 'metal', color: '#7c8a80', line: [[-13.5, 3.7], [0, 0.5], [13.5, 3.7]], gutters: [] },
];
export const roofStyle = (id: RoofId): RoofStyle => ROOF_STYLES.find((r) => r.id === id) ?? ROOF_STYLES[0];
/** Underside height over the wall tops at a point of the house. */
export function roofHeight(r: RoofStyle, x: number, z: number): number {
  if (!r.line) return Math.min((HOUSE_D_FT / 2 - Math.abs(z)), (HOUSE_W_FT / 2 - Math.abs(x))) * (HIP_RISE / (HOUSE_D_FT / 2));
  for (let i = 0; i + 1 < r.line.length; i++) { const [a, ha] = r.line[i], [b, hb] = r.line[i + 1]; if (z <= b || i + 2 === r.line.length) return ha + ((hb - ha) * (z - a)) / (b - a); }
  return 0;
}

/** Height for a piece set on the player's roof: its low side meets the slope, so nothing hangs in the air. Null off the house. */
export function onMyRoof(style: RoofId, x: number, z: number, halfW: number, halfD: number): number | null {
  const lx = x - MY_ROOF.x, lz = z - MY_ROOF.z, r = roofStyle(style); if (Math.abs(lx) > HOUSE_W_FT / 2 || Math.abs(lz) > HOUSE_D_FT / 2) return null;
  return MY_ROOF.y + THICK_FT + Math.min(...[-1, 1].flatMap((a) => [-1, 1].map((b) => roofHeight(r, lx + a * halfW, lz + b * halfD))));
}

export interface TownRoof { x: number; z: number; y: number; style: RoofId; walls: string }
export const HOME_ROOFS: readonly TownRoof[] = NEIGHBOUR_HOUSES.map((h, i) => ({ x: h.minX + HOUSE_W_FT / 2, z: h.minZ + HOUSE_D_FT / 2, y: (h.y ?? 0) + 8, style: ROOF_STYLES[i % ROOF_STYLES.length].id, walls: h.walls }));
export const MY_ROOF = { x: HOUSE_MIN.x + HOUSE_W_FT / 2, z: HOUSE_MIN.z + HOUSE_D_FT / 2, y: 8 } as const;

/** One copy of a kit piece: where, which way, and how much it is stretched. */
export interface Put { id: string; x: number; y: number; z: number; yaw: number; sx?: number; sy?: number; sz?: number; pitch?: number }

/** Gutters, downspouts and where each one lets its water go, for one house. Coordinates from the middle of the house, y from the ground. */
export function rainKit(r: RoofStyle): { put: Put[]; spouts: { x: number; z: number; to: 'barrel' | 'splash'; endsFt: number }[] } {
  const put: Put[] = [], spouts: { x: number; z: number; to: 'barrel' | 'splash'; endsFt: number }[] = [], hw = HOUSE_W_FT / 2, hd = HOUSE_D_FT / 2;
  const edgeY = 8 + (r.line ? Math.min(...r.line.map((p) => p[1])) : -EAVE_FT * (HIP_RISE / hd)) - 0.12;
  const run = (len: number, at: (t: number) => [number, number], yaw: number) => { const n = Math.round(len / 4); for (let i = 0; i < n; i++) { const [x, z] = at((i + 0.5) / n - 0.5); put.push({ id: 'roof_gutter_4', x, y: edgeY - 0.1, z, yaw, sx: len / n / 4 }); } };
  const spout = (x: number, side: 1 | -1, to: 'barrel' | 'splash') => {
    const z = side * (hd + 0.32), yaw = side > 0 ? 0 : Math.PI;
    if (to === 'splash') {
      put.push({ id: 'roof_downspout_8', x, y: 0, z, yaw, sy: (edgeY - 0.05) / 7.92 });
      for (const k of [2.35, 4.75]) put.push({ id: 'rain_splash_block', x, y: 0, z: z + side * k, yaw });
      spouts.push({ x, z, to, endsFt: 0.32 + 4.75 + 1.25 });
    } else {
      // The pipe stops over the barrel; the barrel's overflow hose takes the rest away from the wall.
      put.push({ id: 'roof_downspout_8', x, y: 3.6, z, yaw, sy: (edgeY - 3.65) / 7.92 }, { id: 'yard_rain_barrel', x, y: 0, z: z + side * 1.35, yaw });
      spouts.push({ x, z, to, endsFt: 5 });
    }
  };
  if (r.id === 'butterfly') {
    // The valley drains out of both ends into barrels.
    for (const s of [1, -1] as const) { put.push({ id: 'roof_downspout_8', x: s * (hw + 0.32), y: 3.6, z: 0, yaw: (s * Math.PI) / 2, sy: (8.35 - 3.6) / 7.92 }, { id: 'yard_rain_barrel', x: s * (hw + 1.7), y: 0, z: 0, yaw: (s * Math.PI) / 2 }); spouts.push({ x: s * hw, z: 0, to: 'barrel', endsFt: 5 }); }
    return { put, spouts };
  }
  const L = HOUSE_W_FT + EAVE_FT * 2;
  for (const s of r.gutters) { run(L, (t) => [t * L, s * (hd + EAVE_FT + 0.06)], s > 0 ? 0 : Math.PI); spout(-hw + 1, s, s > 0 ? 'splash' : 'barrel'); spout(hw - 1, s, 'splash'); }
  if (!r.line) for (const s of [1, -1]) run(HOUSE_D_FT + 2, (t) => [s * (hw + EAVE_FT + 0.06), t * (HOUSE_D_FT + 2)], (s * Math.PI) / 2);
  return { put, spouts };
}
/** Things that stand on a home's roof. y is above the wall tops. */
export function roofGear(r: RoofStyle): Put[] {
  const on = (id: string, x: number, z: number, sink = 0, yaw = 0, extra: Partial<Put> = {}): Put => ({ id, x, z, y: roofHeight(r, x, z) + THICK_FT - sink, yaw, ...extra });
  const lie = (id: string, x: number, z: number): Put => { const e = 0.2, s = (roofHeight(r, x, z + e) - roofHeight(r, x, z - e)) / (2 * e); return { id, x, z, y: roofHeight(r, x, z) + THICK_FT * 1.1, yaw: 0, pitch: -Math.atan(s) }; };
  switch (r.id) {
    case 'gable': return [on('roof_dormer_gable', -8, 7.2, 1.55), on('roof_dormer_gable', 6, 7.2, 1.55), on('roof_chimney_brick', 11.5, -2.4, 1.3), lie('roof_vent_box', -4, -4), lie('roof_vent_box', 3, -4), lie('roof_skylight_2x4', -10, -7)];
    case 'hip': return [on('roof_cupola_vane', 0, 0, 0.9), lie('roof_vent_box', -5, -5), lie('roof_skylight_2x4', 5, 7), on('roof_dish_24', -9.5, -7.5, 0.35, Math.PI)];
    case 'gambrel': return [on('roof_chimney_brick', -11, -3, 1.4), on('roof_vent_turbine', 5, -3, 0.35), on('roof_vent_turbine', 9.5, -3, 0.35), lie('roof_skylight_2x4', -3, 4.2)];
    case 'shed': return [...[-9.9, -6.5, -3.1, 0.3, 3.7, 7.1].flatMap((x) => [lie('roof_solar_panel', x, 0.5), lie('roof_solar_panel', x, 6.3)]), lie('roof_vent_box', 12.5, -7)];
    case 'tile': return [on('roof_chimney_brick', 8.5, -3.2, 1.6), lie('roof_vent_box', -5, -6), on('roof_vent_turbine', -7, 4.5, 0.5)];
    default: return [lie('roof_solar_panel', -8, -7.5), lie('roof_solar_panel', -4.6, -7.5), lie('roof_solar_panel', -1.2, -7.5), lie('roof_skylight_2x4', 8, 7), on('roof_vent_turbine', 11, -5, 0.2)];
  }
}
/** A planted dip that soaks up roof water, a safe 10 ft or more from the walls. */
export const RAIN_GARDENS = NEIGHBOUR_HOUSES.map((h, i) => (h.y ? { x: h.minX + HOUSE_W_FT + 14.4, z: h.minZ + 9 } : { x: h.minX + [26, 26, 38][i], z: h.minZ + HOUSE_D_FT + 13.6 }));

// ── Flat shop roofs ──
/** Heights are from the street. `solid` is the half size people bump into up there. */
interface RoofThing extends Put { solid?: [number, number] }
const shopX = (id: string) => SHOPS.find((s) => s.id === id)!;
export const EDGE: Record<string, { id: string; wall: number }> = { hardware: { id: 'roof_parapet_brick_4', wall: 0.5 }, cafe: { id: 'roof_rail_iron_4', wall: 0.2 }, townhall: { id: 'roof_parapet_cornice_4', wall: 0.5 }, furniture: { id: 'roof_parapet_brick_4', wall: 0.5 } };
export const SHOP_ROOF: readonly RoofThing[] = SHOPS.flatMap((s): RoofThing[] => {
  const x1 = s.x0 + s.modules * 4, z0 = SHOP_FRONT_Z, z1 = z0 + SHOP_DEPTH_FT, e = EDGE[s.id], out: RoofThing[] = [], y = ROOF_Y;
  for (let i = 0; i < 5; i++) { const z = z0 + 2 + i * 4; out.push({ id: e.id, x: s.x0, y, z, yaw: -Math.PI / 2, solid: [2, e.wall] }, { id: e.id, x: x1, y, z, yaw: Math.PI / 2, solid: [2, e.wall] }); }
  // The back edge stays open where the café's ladder comes up.
  for (let i = 0; i < s.modules; i++) { const x = s.x0 + 2 + i * 4; if (s.id !== 'cafe' || Math.abs(x - 172) > 1) out.push({ id: e.id, x, y, z: z1, yaw: 0, solid: [2, e.wall] }); }
  for (const x of [s.x0 + 0.9, x1 - 0.9]) out.push({ id: 'roof_downspout_8', x, y: 0, z: z1 + 0.32, yaw: 0, sy: 8.3 / 7.92 }, { id: 'rain_trench_drain_4', x, y: -0.22, z: z1 + 2.1, yaw: 0 });
  return out;
}).concat(<RoofThing[]>[
  { id: 'roof_hvac_unit', x: shopX('hardware').x0 + 8, y: ROOF_Y, z: 159, yaw: 0, solid: [4.4, 2.6] }, { id: 'roof_exhaust_fan', x: shopX('hardware').x0 + 19, y: ROOF_Y, z: 155, yaw: 0, solid: [1.4, 1.4] },
  { id: 'roof_hatch_30x36', x: shopX('hardware').x0 + 22, y: ROOF_Y, z: 162.5, yaw: 0, solid: [2, 1.75] }, { id: 'roof_vent_turbine', x: shopX('hardware').x0 + 15, y: ROOF_Y, z: 164, yaw: 0, solid: [0.8, 0.8] },
  { id: 'roof_exhaust_fan', x: shopX('cafe').x0 + 3.4, y: ROOF_Y, z: 164, yaw: 0, solid: [1.4, 1.4] },
  { id: 'roof_cupola_vane', x: shopX('townhall').x0 + 14, y: ROOF_Y, z: 153, yaw: 0, sx: 1.6, sy: 1.6, sz: 1.6, solid: [2.5, 2.5] }, { id: 'roof_skylight_2x4', x: shopX('townhall').x0 + 6, y: ROOF_Y, z: 157, yaw: 0, solid: [1.6, 2.6] }, { id: 'roof_skylight_2x4', x: shopX('townhall').x0 + 22, y: ROOF_Y, z: 157, yaw: 0, solid: [1.6, 2.6] },
  { id: 'roof_hvac_unit', x: shopX('townhall').x0 + 14, y: ROOF_Y, z: 162.5, yaw: 0, solid: [4.4, 2.6] }, { id: 'roof_dish_24', x: shopX('townhall').x0 + 24.5, y: ROOF_Y, z: 164.5, yaw: 0, solid: [1, 1] },
  ...[0, 1, 2, 3, 4].flatMap((i) => [153, 158.6].map((z): RoofThing => ({ id: 'roof_solar_panel', x: shopX('furniture').x0 + 4 + i * 3.5, y: ROOF_Y, z, yaw: 0, solid: [1.6, 2.7] }))),
  { id: 'roof_water_tank', x: shopX('furniture').x0 + 27, y: ROOF_Y, z: 161.5, yaw: 0, solid: [3.4, 3.4] }, { id: 'roof_vent_box', x: shopX('furniture').x0 + 22, y: ROOF_Y, z: 152, yaw: 0 }, { id: 'roof_hatch_30x36', x: shopX('furniture').x0 + 14, y: ROOF_Y, z: 164.6, yaw: 0, solid: [2, 1.75] },
]);
const TALL: Record<string, number> = { roof_solar_panel: 1.9, roof_skylight_2x4: 0.8, roof_vent_turbine: 1.7 };
/** What stops someone walking about on the shop roofs, sign boards included. */
export const ROOF_SOLIDS: readonly Obb[] = [
  ...SHOP_ROOF.filter((p) => p.solid).map((p): Obb => ({ x: p.x, z: p.z, yaw: p.yaw, hx: p.solid![0], hz: p.solid![1], y0: p.y, y1: p.y + (TALL[p.id] ?? 3.2) })),
  ...SHOPS.map((s): Obb => ({ x: s.x0 + s.modules * 2, z: SHOP_FRONT_Z, yaw: 0, hx: s.modules * 2 + 0.3, hz: 0.4, y0: ROOF_Y, y1: 11.7 })),
];

// ── Fuel canopy ──
export const CANOPY = { x: GAS_PUMP.x, z: 151, w: 24, d: 17, under: 13.5, thick: 1.7, posts: [GAS_PUMP.x - 8, GAS_PUMP.x + 8] } as const;

// ── Waterway ──
export const FOOTBRIDGE = { x: 212, half: 4, y: 0.35 } as const;
/** Where storm pipes from the street drains empty into the channel. */
export const OUTFALLS = [122, 140, 199, 248, 274] as const;
/** A fence keeps people off the edge; the gap by the bridge and one gate for the works crew stay open. */
export const FENCE = (() => {
  const out: { x: number; z: number; yaw: number }[] = [], n = WATERWAY.z - WATERWAY.top - 1.4, s = WATERWAY.z + WATERWAY.top + 1.4;
  for (let x = WATERWAY.x0 + 2; x < WATERWAY.x1; x += 4) for (const z of [n, s]) if (Math.abs(x - FOOTBRIDGE.x) > FOOTBRIDGE.half + 1.4 && !(z === n && Math.abs(x - 152) < 3)) out.push({ x, z, yaw: 0 });
  // Along the tops of the end walls.
  for (const x of [WATERWAY.x0 - 0.3, WATERWAY.x1 + 0.3]) for (let z = n + 2; z < s; z += 4) out.push({ x, z, yaw: Math.PI / 2 });
  // Rails along the bridge.
  for (let z = n + 2; z < s; z += 4) for (const k of [-1, 1]) out.push({ x: FOOTBRIDGE.x + k * FOOTBRIDGE.half, z, yaw: Math.PI / 2 });
  return out;
})();
const onBridge = (x: number, z: number) => Math.abs(x - FOOTBRIDGE.x) < FOOTBRIDGE.half && Math.abs(z - WATERWAY.z) < WATERWAY.top + 2.4;
/** The bridge deck carries whoever is on it; someone down in the channel walks under it. */
export const bridgeUnder = (x: number, z: number, feetY: number): number | null => (onBridge(x, z) && feetY > FOOTBRIDGE.y - 1.6 ? Math.max(FOOTBRIDGE.y, surfaceY(x, z)) : null);
export const WATER_SOLIDS: readonly Obb[] = [
  ...FENCE.map((f): Obb => ({ x: f.x, z: f.z, yaw: f.yaw, hx: 2, hz: 0.15, y0: -0.5, y1: 3.8 })),
  ...CANOPY.posts.map((x): Obb => ({ x, z: CANOPY.z, yaw: 0, hx: 0.55, hz: 0.55, y0: 0, y1: CANOPY.under })),
];
export const waterDepthAt = (x: number, z: number): number => { const y = channelY(x, z); return y === null ? 0 : Math.max(0, WATERWAY.water - y); };

export interface RoofRule { id: string; rule: string; how: string }
export const ROOF_RULES: readonly RoofRule[] = [
  { id: 'R1', rule: 'Every sloped roof has gutters along its low edges.', how: 'Gutters fall a sixteenth of an inch per foot to a downspout, and no downspout is more than 40 feet from the next.' },
  { id: 'R2', rule: 'Roof water is let go away from the walls.', how: 'Each downspout ends in a rain barrel with an overflow hose, or on splash blocks that carry it at least 5 feet out.' },
  { id: 'R3', rule: 'Rain gardens sit at least 10 feet from a house.', how: 'They are a shallow planted dip downhill of the splash blocks, so water soaks in instead of running to the street.' },
  { id: 'R4', rule: 'Flat roofs have an edge.', how: 'A brick or stone wall, or a rail at least 42 inches high, goes round every shop roof, open only where the ladder comes up.' },
  { id: 'R5', rule: 'Flat roofs drain too.', how: 'Outlets through the back wall lead to downspouts, which empty into covered drains in the ground.' },
  { id: 'R6', rule: 'Metal flashing seals every joint.', how: 'Where a chimney, skylight, vent or wall meets the roof, a bent metal strip keeps rain out.' },
  { id: 'R7', rule: 'Street drains lead to the waterway.', how: 'Water in the gutters drops into the drains, runs through pipes and comes out in the concrete channel south of the shops.' },
  { id: 'R8', rule: 'The waterway is fenced.', how: 'One gap behind the hardware store lets the works crew in. Cross by the footbridge. The water is ankle deep and the sides slope gently enough to walk out.' },
];
