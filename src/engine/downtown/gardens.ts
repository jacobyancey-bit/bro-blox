/**
 * Gardens round every home, and the things fixed to walls in town. A path runs right round each house, with planted beds
 * against the walls, a hose joined to its tap, sprinklers, a pool or a fountain, and lights along the walk.
 */
import type { Obb } from '../assetCollision';
import { surfaceY } from './ground';
import { DROPS, LADDERS } from './heights';
import { HOUSE_D_FT as D, HOUSE_W_FT as W } from './housePlan';
import { NEIGHBOUR_HOUSES, SHOPS, SHOP_DEPTH_FT, SHOP_FRONT_Z } from './layout';
import { HOME_ROOFS, type Put } from './roofs';

const H = Math.PI / 2;
export interface GardenRule { id: string; rule: string; how: string }
export const GARDEN_RULES: readonly GardenRule[] = [
  { id: 'Y1', rule: 'You can walk right round every house.', how: 'A stone or brick path circles each home, about 3 ft wide, level with the grass so nobody trips.' },
  { id: 'Y2', rule: 'A hose is joined to a tap.', how: 'Each house has a frost-free tap with a vacuum breaker, about 18 in up, and the hose hangs beside it.' },
  { id: 'Y3', rule: 'Plants keep off the walls.', how: 'Beds sit clear of the siding: tall plants at the back, low flowers in front, stone along the edge.' },
  { id: 'Y4', rule: 'Pools are shallow.', how: 'The raised pools hold 17 in of water. Pools up to 24 in deep need no safety fence.' },
  { id: 'Y5', rule: 'Sprinklers run by day.', how: 'They take turns, water only grass and beds, and stop after dark.' },
  { id: 'Y6', rule: 'Signs and pictures hang at eye height.', how: 'The middle of a menu, notice or picture is about 57 in from the floor, and its words can be read.' },
];
/** Where a wall's outside face is, measured from its middle line. */
const FACE = 0.3;
export type ArtId = 'menu_breakfast' | 'menu_lunch' | 'chalk_specials' | 'notice_board' | 'shop_hours' | 'mural_downtown' | 'picture_hills' | 'picture_boat' | 'picture_flowers';
/** The picture on a wall item: which one, its size, how far out from the wall and how high up its middle is (ft). */
export const ART_ON: Readonly<Record<string, { art: ArtId; w: number; h: number; out: number; mid: number }>> = {
  wallart_menu_breakfast: { art: 'menu_breakfast', w: 1.9, h: 2.733, out: 0.08, mid: 1.542 }, wallart_menu_lunch: { art: 'menu_lunch', w: 1.9, h: 2.733, out: 0.08, mid: 1.542 },
  wallart_chalk_specials: { art: 'chalk_specials', w: 2.083, h: 2.583, out: 0.055, mid: 1.5 }, wallart_notice_board: { art: 'notice_board', w: 3.5, h: 2.417, out: 0.08, mid: 1.375 },
  wallart_shop_hours: { art: 'shop_hours', w: 1.217, h: 1.467, out: 0.09, mid: 0.792 }, wallart_mural_downtown: { art: 'mural_downtown', w: 11.75, h: 6.167, out: 0.118, mid: 3.208 },
  wallart_picture_hills: { art: 'picture_hills', w: 2.583, h: 1.583, out: 0.055, mid: 1.083 }, wallart_picture_boat: { art: 'picture_boat', w: 1.583, h: 2, out: 0.055, mid: 1.292 }, wallart_picture_flowers: { art: 'picture_flowers', w: 1.583, h: 2, out: 0.055, mid: 1.292 },
};
export interface Pool { x: number; z: number; y: number; hx: number; hz: number; water: number }
export interface Fountain { x: number; z: number; y: number }
export interface Fall { x: number; z: number; y: number; yaw: number }
export interface Sprinkler { x: number; z: number; y: number; kind: 'impact' | 'oscillating' | 'popup'; yaw: number; /** Furthest the water lands (ft). */ reach: number; phase: number }
export interface HouseNumber { x: number; y: number; z: number; yaw: number; text: string }

const puts: Put[] = [], solids: Obb[] = [], pools: Pool[] = [], fountains: Fountain[] = [], falls: Fall[] = [], sprays: Sprinkler[] = [], numbers: HouseNumber[] = [], lights: { x: number; y: number; z: number }[] = [], clear: { x0: number; x1: number; z0: number; z1: number }[] = [];
const PATH: Record<string, number> = { garden_path_flagstone_4: 0.088, garden_path_brick_4: 0.078, garden_path_round_4: 0.075 };
/** On the ground. Paths are bedded in, so the stone stands half an inch proud. */
const ground = (id: string, x: number, z: number, yaw = 0, extra: Partial<Put> = {}) => { puts.push({ id, x, z, yaw, y: surfaceY(x, z) - (PATH[id] ?? 0.02), ...extra }); };
const box = (x: number, z: number, hx: number, hz: number, tall: number, yaw = 0) => { const y = surfaceY(x, z); solids.push({ x, z, yaw, hx, hz, y0: y - 0.5, y1: y + tall }); };
/** Solid pieces round an oval, so its middle stays open. */
function ovalWall(cx: number, cz: number, hx: number, hz: number, tall: number) {
  for (let i = 0; i < 18; i++) {
    const p = (a: number) => [cx + Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.77 * hx, cz + Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.77 * hz], [x0, z0] = p((i / 18) * 2 * Math.PI), [x1, z1] = p(((i + 1) / 18) * 2 * Math.PI);
    box((x0 + x1) / 2, (z0 + z1) / 2, Math.hypot(x1 - x0, z1 - z0) / 2, 0.42, tall, -Math.atan2(z1 - z0, x1 - x0));
  }
}
function pool(x: number, z: number) { ground('pool_raised_14x9', x, z); ovalWall(x, z, 6.5, 4.0, 1.67); pools.push({ x, z, y: surfaceY(x, z), hx: 6.1, hz: 3.6, water: 17 / 12 }); clear.push({ x0: x - 7.3, x1: x + 7.3, z0: z - 4.8, z1: z + 4.8 }); }
function fountain(x: number, z: number) { ground('garden_fountain_tier', x, z); box(x, z, 1.9, 1.9, 4.4); fountains.push({ x, z, y: surfaceY(x, z) }); }

NEIGHBOUR_HOUSES.forEach((h, n) => {
  const X = h.minX, Z = h.minZ, up = h.y ?? 0, hill = up > 0, style = n % 2 ? 'garden_path_brick_4' : 'garden_path_flagstone_4', barrels = HOME_ROOFS[n].style === 'butterfly', at = (lx: number, lz: number) => [X + lx, Z + lz] as const;
  const wall = (id: string, lx: number, lz: number, yaw: number, y: number, extra: Partial<Put> = {}) => { puts.push({ id, x: X + lx, z: Z + lz, yaw, y: up + y, ...extra }); };
  // ── The path, right round ──
  const L = -4.9, R = W + 4.9, F = D + 7.2, B = hill ? -4.4 : -4, run = (n0: number, a: number, b: number, put: (t: number, s: number) => void) => { for (let i = 0; i < n0; i++) put(a + ((b - a) * (i + 0.5)) / n0, (b - a) / n0 / 4); };
  run(11, L - 1.5, R + 1.5, (t, s) => ground(style, X + t, Z + F, 0, { sx: s }));
  for (const lx of [L, R]) run(8, B, F - 1.5, (t, s) => ground(style, X + lx, Z + t, H, { sx: s }));
  // Up on the hill the back is a run of stepping stones; on Oak Street the sidewalk closes the ring.
  if (hill) for (const lx of [-2, 2, 6, 10, 14, 18, 22, 26, 34]) ground('garden_path_round_4', X + lx, Z - 3.4); // round the barrel and over the splash block
  ground(style, X + 6, Z + D + 4.98, H, { sx: 0.36 });
  clear.push({ x0: X - 7, x1: X + W + 7, z0: Z - 5, z1: Z + D + 9.4 });
  // ── Against the walls ──
  for (const [lx, lz, yaw] of [[14.6, D + 2, 0], [23.4, D + 2, 0], [-1.9, 5, -H], ...(barrels ? [] : [[W + 1.9, 11.6, H]])] as [number, number, number][]) { ground('garden_bed_long_8', ...at(lx, lz), yaw, { sz: 0.9 }); box(...at(lx, lz), 3.9, 1.3, 1.5, yaw); }
  wall('garden_hose_wall_set', -FACE, 16.6, -H, 0.5); wall('garden_trellis_rose', -FACE, 21.8, -H, 0); wall('garden_trellis_rose', W + FACE, 22, H, 0); wall('wallart_electric_meter', W + FACE, 3.6, H, 0.05);
  wall('wallart_window_box', 18, D + FACE, 0, 1.38); wall('wallart_window_box', -FACE, 6, -H, 1.38); wall('wallart_window_box', W + FACE, 18, H, 1.38); wall('wallart_planter_half', 2.4, D + FACE, 0, 4.2);
  wall('light_wall_lantern', 8.15, D + FACE, 0, 6.2);
  wall('wallart_house_number', 9.7, D + FACE, 0, 5.1); numbers.push({ x: X + 9.7, y: up + 5.1 + 3.8 / 12, z: Z + D + FACE + 0.064, yaw: 0, text: String(h.minX) });
  for (const lx of [2.7, 11.1]) { ground('garden_urn_planter', ...at(lx, D + 4.7)); box(...at(lx, D + 4.7), 0.7, 0.7, 2); }
  for (const [lx, lz] of [[-7, F + 1.9], [2.4, F + 1.9], [17.4, F + 1.9], [27, F + 1.9], [W + 7, F + 1.9], [-7, 13], [W + 7, 13], [-7, 1], [W + 7, 1]] as const) { const [x, z] = at(lx, lz); ground('garden_light_path', x, z); lights.push({ x, y: surfaceY(x, z) + 1.32, z }); }
  // Pictures on the inside walls, seen through the windows.
  wall('wallart_picture_hills', 16 - FACE, 17.6, -H, 3.7); wall('wallart_picture_boat', 26, 8 + FACE, 0, 4.4); wall('wallart_picture_flowers', 18.6, FACE, 0, 3.5);
  if (n === 0 || n === 2 || n === 3) { const [x, z] = at(R, 26); ground('garden_arch_vine', x, z); for (const s of [1, -1]) box(x + s * 1.83, z, 0.16, 0.9, 6); }
});

const spray = (kind: Sprinkler['kind'], x: number, z: number, reach: number, yaw = 0) => { ground(`garden_sprinkler_${kind}`, x, z, yaw); sprays.push({ x, z, y: surfaceY(x, z), kind, yaw, reach, phase: sprays.length * 2.7 }); };
const roundBed = (x: number, z: number, k = 1) => { ground('garden_bed_round_5', x, z, 0, { sx: k, sy: k, sz: k }); box(x, z, 2 * k, 2 * k, 1.5); };
const umbrella = (x: number, z: number) => { ground('pool_umbrella_9', x, z); box(x, z, 0.8, 0.8, 6); };
// Oak Street, west: a splash pool behind the first house, with steps, shade and a swim ring.
pool(147, 45.4); ground('pool_steps_wood', 147, 51.6, Math.PI); ground('yard_patio_set', 155.6, 44); box(155.6, 44, 2, 2, 2.6); ground('garden_hose_coil', 138.6, 48.6); ground('pool_float_ring', 144.6, 44.4, 0.4, { y: surfaceY(147, 45.4) + 17 / 12 - 0.2, sx: 0.8, sy: 0.8, sz: 0.8 }); roundBed(138.6, 40); spray('oscillating', 146, 38.4, 6); spray('impact', 145, 66, 16);
// Middle: a fountain between two round beds.
fountain(206.6, 35); roundBed(201.6, 35.4); roundBed(211.6, 35.4); spray('popup', 196, 34, 5);
// East: grill, swings and a bird bath.
ground('yard_grill_gas', 290.2, 12, -H); box(290.2, 12, 1.1, 1.6, 3.4); spray('oscillating', 298, 27, 7, H); ground('yard_bird_bath', 244.4, 28); box(244.4, 28, 0.8, 0.8, 2.4);
// First shelf: a fountain on the west lawn, and a pool fed by a small waterfall on the east.
fountain(197, -66.4); roundBed(171, -66.6); spray('popup', 186, -65.6, 5);
pool(279, -81.6); ground('pool_steps_wood', 279, -75.3, Math.PI); umbrella(271.4, -71.6); falls.push({ x: 279, y: 10 + 1.42, z: -86.2, yaw: 0 }); puts.push({ id: 'pool_waterfall_rock', x: 279, y: 10 + 1.42, z: -86.2, yaw: 0 }); box(279, -86.8, 2.4, 1, 4.2);
/** Boulders that carry the waterfall. */
export const GARDEN_ROCKS = [[276.9, -87, 1.25, 0], [279.2, -87.4, 1.35, 1], [281.4, -87, 1.2, 2]].map(([x, z, r, kind]) => ({ x, y: 10 + 0.32, z, r, yaw: x, tilt: 0.1, kind }));
// Second shelf: a waterfall at the lookout side, with a round bed each side.
{ const x = 194, z = -108.6; ground('pool_waterfall_rock', x, z); falls.push({ x, y: surfaceY(x, z), z, yaw: 0 }); box(x, z - 0.6, 2.4, 0.9, 2.8); roundBed(188.4, -108.6); }

// ── Shops ──
const front = (id: string, x: number, y: number) => { puts.push({ id, x, y, z: SHOP_FRONT_Z - FACE - 0.02, yaw: Math.PI }); };
const shop = (id: string) => SHOPS.find((s) => s.id === id)!, backZ = SHOP_FRONT_Z + SHOP_DEPTH_FT - FACE - 0.12;
{
  const hw = shop('hardware'), ca = shop('cafe'), th = shop('townhall'), fu = shop('furniture');
  front('wallart_menu_breakfast', ca.x0 + 2, 3.2); front('wallart_menu_lunch', ca.x0 + ca.modules * 4 - 2, 3.2); front('wallart_notice_board', th.x0 + 26, 3.4);
  for (const s of [hw, th, fu]) front('wallart_shop_hours', s.x0 + 2, 3.9);
  for (const s of [hw, fu]) front('wallart_fire_connection', s.x0 + s.modules * 4 - 2, 1.5);
  puts.push({ id: 'wallart_mural_downtown', x: fu.x0 + fu.modules * 4 + FACE + 0.02, y: 0.95, z: SHOP_FRONT_Z + 10, yaw: H });
  const back = (id: string, x: number, y: number) => puts.push({ id, x, y, z: backZ, yaw: Math.PI });
  back('wallart_chalk_specials', ca.x0 + 10, 3.6); back('wallart_picture_boat', ca.x0 + 5, 3.7); back('wallart_picture_flowers', ca.x0 + 15, 3.7); back('wallart_picture_hills', th.x0 + 14, 3.9); back('wallart_picture_flowers', fu.x0 + 6, 4.4); back('wallart_picture_hills', fu.x0 + 13, 4.4);
  for (const s of [hw, ca, th, fu]) puts.push({ id: 'wallart_fire_extinguisher', x: s.x0 + s.modules * 4 - FACE - 0.12, y: 2.6, z: SHOP_FRONT_Z + 3.4, yaw: -H });
}

export const GARDEN: readonly Put[] = puts;
export const GARDEN_SOLIDS: readonly Obb[] = solids;
/** Grass tufts stay out of these. */
export const GARDEN_CLEAR: readonly { x0: number; x1: number; z0: number; z1: number }[] = clear;
export const POOLS: readonly Pool[] = pools;
export const FOUNTAINS: readonly Fountain[] = fountains;
export const FALLS: readonly Fall[] = falls;
export const SPRINKLERS: readonly Sprinkler[] = sprays;
export const HOUSE_NUMBERS: readonly HouseNumber[] = numbers;
export const PATH_LIGHTS: readonly { x: number; y: number; z: number }[] = lights;
/** Things that must stay clear of the garden. Used by the tests. */
export const KEEP_CLEAR = { ladders: LADDERS, drops: DROPS };
/** Sprinklers take turns: on for 14 s out of every 36, never after dark. */
export const sprinklerOn = (s: Sprinkler, t: number, night: number): number => { if (night > 0.35) return 0; const u = (t + s.phase * 4.1) % 36; return Math.min(1, Math.max(0, Math.min(u / 1.2, (14 - u) / 1.2))); };
