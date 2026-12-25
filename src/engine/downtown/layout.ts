/**
 * The downtown demo's map (feet; +x east, +z south). One rectangular block with right-hand traffic: cars on the
 * outer lanes drive counter-clockwise, cars on the inner lanes clockwise, so the two streams never cross.
 */
import type { SolidPiece } from '../assetCollision';
import { HOUSE_SLOTS, HOUSE_MIN } from './housePlan';
import { surfaceY } from './ground';

export interface Rect { x0: number; x1: number; z0: number; z1: number }
export interface Vec { x: number; z: number }

/** The player's 48 x 48 ft lot (the Tile Lab ground in this mode). */
export const LOT: Rect = { x0: 160, x1: 208, z0: 40, z1: 88 };
export const LOT_TILE = { ix: LOT.x0, iz: LOT.z0 } as const;

export const ROADS: readonly (Rect & { name: string })[] = [
  { name: 'Main Street', x0: 104, x1: 336, z0: 97, z1: 137 },
  { name: 'Central Avenue', x0: 314, x1: 336, z0: -36, z1: 97 },
  { name: 'Oak Street', x0: 104, x1: 336, z0: -36, z1: -14 },
  { name: 'West Street', x0: 104, x1: 126, z0: -14, z1: 97 },
];
export const SIDEWALKS: readonly Rect[] = [
  { x0: 126, x1: 314, z0: 88, z1: 97 }, { x0: 126, x1: 314, z0: -14, z1: -6 },
  { x0: 126, x1: 134, z0: -6, z1: 88 }, { x0: 306, x1: 314, z0: -6, z1: 88 },
  { x0: 96, x1: 344, z0: 137, z1: 148 }, { x0: 96, x1: 344, z0: -44, z1: -36 },
  { x0: 96, x1: 104, z0: -36, z1: 137 }, { x0: 336, x1: 344, z0: -36, z1: 137 },
];
export const PARK: Rect = { x0: 222, x1: 304, z0: 34, z1: 86 };

// ── Lanes ──
export type LoopId = 'outer' | 'inner';
export const LOOPS: Record<LoopId, Rect & { r: number }> = {
  outer: { x0: 110.5, x1: 329.5, z0: -29.5, z1: 121.5, r: 17 },
  inner: { x0: 119.5, x1: 320.5, z0: -20.5, z1: 112.5, r: 10 },
};
type Box4 = Rect & { r: number };
export const pathLength = ({ x0, x1, z0, z1, r }: Box4): number => {
  return 2 * (x1 - x0 - 2 * r) + 2 * (z1 - z0 - 2 * r) + 2 * Math.PI * r;
};
export const LOOP_LEN: Record<LoopId, number> = { outer: pathLength(LOOPS.outer), inner: pathLength(LOOPS.inner) };

/**
 * Pose `s` feet along a loop. s = 0 is the start of the Main Street straight (west end for the eastbound outer
 * lane, east end for the westbound inner lane). yaw: forward = (sin yaw, cos yaw).
 */
export const loopPose = (loop: LoopId, s: number) => loopPath(LOOPS[loop], loop === 'outer' ? 1 : -1, s);
export function loopPath(box: Box4, m: 1 | -1, s0: number): { x: number; z: number; yaw: number; curve: boolean } {
  const { x0, x1, z0, z1, r } = box;
  const L = pathLength(box), w = x1 - x0 - 2 * r, h = z1 - z0 - 2 * r, q = (Math.PI / 2) * r;
  let s = ((s0 % L) + L) % L;
  // Work in the outer (east → north → west → south) direction, mirrored in x for the inner loop.
  const cx = (x0 + x1) / 2;
  const X0 = -(x1 - x0) / 2, X1 = -X0;
  const done = (lx: number, z: number, dx: number, dz: number, curve: boolean) => ({ x: cx + m * lx, z, yaw: Math.atan2(m * dx, dz), curve });
  if (s < w) return done(X0 + r + s, z1, 1, 0, false);
  s -= w;
  if (s < q) { const a = s / r; return done(X1 - r + Math.sin(a) * r, z1 - r + Math.cos(a) * r, Math.cos(a), -Math.sin(a), true); }
  s -= q;
  if (s < h) return done(X1, z1 - r - s, 0, -1, false);
  s -= h;
  if (s < q) { const a = s / r; return done(X1 - r + Math.cos(a) * r, z0 + r - Math.sin(a) * r, -Math.sin(a), -Math.cos(a), true); }
  s -= q;
  if (s < w) return done(X1 - r - s, z0, -1, 0, false);
  s -= w;
  if (s < q) { const a = s / r; return done(X0 + r - Math.sin(a) * r, z0 + r - Math.cos(a) * r, -Math.cos(a), Math.sin(a), true); }
  s -= q;
  if (s < h) return done(X0, z0 + r + s, 0, 1, false);
  s -= h;
  const a = s / r;
  return done(X0 + r - Math.cos(a) * r, z1 - r + Math.sin(a) * r, Math.sin(a), Math.cos(a), true);
}
/** Distance along a loop's Main Street straight for a world x. */
export const mainS = (loop: LoopId, x: number) =>
  loop === 'outer' ? x - (LOOPS.outer.x0 + LOOPS.outer.r) : LOOPS.inner.x1 - LOOPS.inner.r - x;

// ── Parking ──
export interface Stall { id: string; loop: LoopId; x: number; z: number; yaw: number; s: number; near: string; player?: boolean }
const stall = (id: string, loop: LoopId, x: number, near: string, player = false): Stall => ({
  id, loop, x, z: loop === 'outer' ? 132.5 : 101.5, yaw: loop === 'outer' ? Math.PI / 2 : -Math.PI / 2, s: mainS(loop, x), near, player,
});
export const STALLS: readonly Stall[] = [
  stall('S1', 'outer', 142, 'hardware'), stall('S2', 'outer', 168, 'cafe'),
  stall('S3', 'outer', 236, 'furniture'), stall('S4', 'outer', 260, 'furniture'), stall('S5', 'outer', 284, 'furniture'),
  stall('N1', 'inner', 288, 'park'), stall('N2', 'inner', 262, 'park'), stall('N3', 'inner', 156, 'home'),
  stall('HOME', 'inner', 184, 'home', true),
];
/** How far past a stall a car stops before backing in. */
export const PULL_PAST_FT = 22;

// ── Crossing ──
export const CROSSWALK = { x: 212, halfW: 5, z0: 97, z1: 137 } as const;
export const STOP_S: Record<LoopId, number> = { outer: mainS('outer', CROSSWALK.x - 8), inner: mainS('inner', CROSSWALK.x + 8) };

// ── Buildings (fronts face Main Street, −z) ──
export interface Shop {
  id: 'hardware' | 'cafe' | 'townhall' | 'furniture';
  name: string; x0: number; modules: number; doorIndex: number; color: string; wall: string;
}
export const SHOP_FRONT_Z = 148;
export const SHOP_DEPTH_FT = 20;
export const SHOPS: readonly Shop[] = [
  { id: 'hardware', name: 'Sunny Hammer Hardware', x0: 130, modules: 7, doorIndex: 3, color: '#d98b3a', wall: 'base_wall_brick_exposed' },
  { id: 'cafe', name: 'Copper Kettle Café', x0: 162, modules: 5, doorIndex: 2, color: '#7a9c74', wall: 'base_wall_shiplap_horiz' },
  { id: 'townhall', name: 'Town Hall', x0: 188, modules: 7, doorIndex: 3, color: '#6d86a8', wall: 'base_wall_stone_stacked' },
  { id: 'furniture', name: 'Cozy Nook Furniture', x0: 234, modules: 8, doorIndex: 3, color: '#b0708a', wall: 'base_wall_board_batten' },
];
export const shopById = (id: Shop['id']) => SHOPS.find((s) => s.id === id)!;
export const shopDoor = (s: Shop): Vec => ({ x: s.x0 + s.doorIndex * 4 + 2, z: SHOP_FRONT_Z });
/** Where the keeper stands, and where customers stand facing them. */
export const shopKeeperSpot = (s: Shop): Vec => ({ x: shopDoor(s).x, z: SHOP_FRONT_Z + 14.6 });
export const shopCustomerSpots = (s: Shop): Vec[] => [-3, 0, 3].map((d) => ({ x: shopDoor(s).x + d, z: SHOP_FRONT_Z + 10 }));

export const GAS_PUMP: Vec = { x: 303, z: 152 };
/** Paved pad off Main Street where the player pulls up to the pump. */
export const GAS_PAD: Rect = { x0: 278, x1: 314, z0: 137, z1: 166 };
export const PLAYER_START = { x: 184, z: 82, yaw: 0 } as const;
export const TRUCK_START = { x: 184, z: 101.5, yaw: -Math.PI / 2 } as const;

const H = Math.PI / 2;
const p = (specId: string, x: number, z: number, rotationY = 0, y = 0, scaleX?: number): SolidPiece => ({
  specId, position: [x, y, z], rotationY, ...(scaleX ? { scaleX } : {}),
});

function shopPieces(s: Shop): SolidPiece[] {
  const out: SolidPiece[] = [];
  const x1 = s.x0 + s.modules * 4, z0 = SHOP_FRONT_Z, z1 = z0 + SHOP_DEPTH_FT;
  for (let i = 0; i < s.modules; i++) {
    const x = s.x0 + 2 + i * 4;
    out.push(p(i === s.doorIndex ? 'base_wall_arch_opening' : i === 0 || i === s.modules - 1 ? s.wall : 'base_win_picture_fixed', x, z0, Math.PI));
    out.push(p(s.wall, x, z1, 0));
    if (i !== s.doorIndex) out.push(p('town_awning_stripe_4', x, z0 - 0.3, Math.PI, 8.6));
  }
  for (let i = 0; i < SHOP_DEPTH_FT / 4; i++) {
    out.push(p(s.wall, s.x0, z0 + 2 + i * 4, -H), p(s.wall, x1, z0 + 2 + i * 4, H));
  }
  const c = shopDoor(s).x, zc = z0 + 12.4;
  out.push(p('town_counter_shop_4', c - 2, zc, Math.PI), p('town_counter_shop_4', c + 2, zc, Math.PI), p('prop_cash_register', c + 2.2, zc, Math.PI, 3));
  const wallZ = z1 - 1.5;
  if (s.id === 'hardware') out.push(p('base_workbench', s.x0 + 4, z0 + 8, H), p('base_tool_chest', s.x0 + 3, z0 + 14, H), p('base_tablesaw', x1 - 4, z0 + 7, -H), p('home_pantry_shelving', x1 - 4, wallZ + 0.2, Math.PI), p('home_pantry_shelving', s.x0 + 5, wallZ + 0.2, Math.PI));
  if (s.id === 'cafe') out.push(p('cc0_coffee_maker', c - 2.4, zc, Math.PI, 3), p('cc0_bistro_table', s.x0 + 4, z0 + 5), p('cc0_chair_painted', s.x0 + 4, z0 + 7.3, Math.PI), p('cc0_bistro_table', x1 - 4, z0 + 5), p('cc0_chair_painted', x1 - 4, z0 + 7.3, Math.PI));
  // The café's roof deck, up the ladder at the back.
  if (s.id === 'cafe') out.push(p('cc0_bistro_table', c - 3.4, z0 + 9, 0, 8.5), p('cc0_chair_painted', c - 3.4, z0 + 6.8, 0, 8.5), p('cc0_chair_painted', c - 3.4, z0 + 11.3, Math.PI, 8.5), p('ext_planter_box', c + 5, z0 + 4, 0, 8.5), p('ext_planter_box', c - 5, z0 + 3, 0, 8.5));
  if (s.id === 'townhall') out.push(p('cc0_bookshelf_metal', s.x0 + 5, wallZ + 0.6, Math.PI), p('cc0_bookshelf_metal', x1 - 5, wallZ + 0.6, Math.PI), p('cc0_filing_cabinet', x1 - 9, wallZ, Math.PI), p('cc0_park_bench', s.x0 + 2, z0 + 7, H), p('cc0_park_bench', x1 - 2, z0 + 7, -H));
  if (s.id === 'furniture') out.push(p('cc0_sofa_beige', s.x0 + 3, z0 + 7, H), p('cc0_wingback', s.x0 + 3, z0 + 13.5, H), p('home_bed_queen', x1 - 5, z0 + 6, -H), p('cc0_drawers_wood', x1 - 2, z0 + 13, -H), p('cc0_floor_lamp', s.x0 + 2, z0 + 17.5), p('home_bookcase_36', x1 - 8, wallZ + 0.6, Math.PI));
  return out;
}

/** The finished starter house (outside only) as a neighbour's house, so players see what they are building. */
/** What stands in a neighbour's lit rooms, seen through the windows. */
const AT_HOME = /^(rug|sofa|coffee_table|table|chair_a|chair_b|fridge|counter|stove|sink|bed|nightstand|dresser)$/;
/** A window you can see the lamplight through. */
const CLEAR_WINDOW = 'base_win_mullion_grid';
export function neighbourHouse(minX: number, minZ: number, walls: string, y = 0): SolidPiece[] {
  return HOUSE_SLOTS.filter((s) => s.stage === 'walls' || s.stage === 'rooms' || AT_HOME.test(s.id) || s.id.startsWith('porch')).map((s) => ({
    specId: s.part === 'Wall' ? walls : s.part === 'Window wall' ? CLEAR_WINDOW : s.accepts[0],
    position: [s.position[0] - HOUSE_MIN.x + minX, s.position[1] + y, s.position[2] - HOUSE_MIN.z + minZ],
    rotationY: s.rotationY,
  }));
}
/** `y` is the shelf a house stands on: three on Oak Street, three up on the hill. */
export const NEIGHBOUR_HOUSES: readonly { minX: number; minZ: number; walls: string; y?: number }[] = [
  { minX: 142, minZ: -2, walls: 'base_wall_board_batten' },
  { minX: 196, minZ: -2, walls: 'base_wall_shiplap_horiz' },
  { minX: 250, minZ: -2, walls: 'base_wall_brick_exposed' },
  { minX: 164, minZ: -100, walls: 'base_wall_shiplap_horiz', y: 10 }, { minX: 232, minZ: -100, walls: 'base_wall_stone_stacked', y: 10 }, { minX: 180, minZ: -145, walls: 'base_wall_board_batten', y: 20 },
];

/**
 * Street lighting, by the street standard: 12 ft post-tops along the shopping walks, 30 ft cobra heads over the traffic
 * lanes (arm out over the road), and small lanterns only on the park path. `yaw` is the way a cobra's arm points.
 */
export interface StreetLamp { kind: 'cobra' | 'post' | 'lantern'; x: number; z: number; yaw: number }
const N_ = Math.PI, E_ = Math.PI / 2;
export const STREET_LAMPS: readonly StreetLamp[] = [
  ...[128, 155, 178, 226, 248, 272].map((x): StreetLamp => ({ kind: 'post', x, z: 138.7, yaw: 0 })), ...[140, 170, 200, 226, 254, 282].map((x): StreetLamp => ({ kind: 'post', x, z: 95.3, yaw: 0 })),
  ...[108, 334].map((x): StreetLamp => ({ kind: 'cobra', x, z: 138.7, yaw: N_ })), { kind: 'cobra', x: 196, z: 138.7, yaw: N_ },
  ...[68, 14].map((z): StreetLamp => ({ kind: 'cobra', x: 102.3, z, yaw: E_ })), ...[68, 14].map((z): StreetLamp => ({ kind: 'cobra', x: 337.7, z, yaw: -E_ })),
  ...[116, 168, 222, 274, 326].map((x): StreetLamp => ({ kind: 'cobra', x, z: -37.7, yaw: 0 })),
  ...[234, 268, 292].map((x): StreetLamp => ({ kind: 'lantern', x, z: 66, yaw: 0 })), { kind: 'lantern', x: 251, z: 80, yaw: 0 }, { kind: 'lantern', x: 273, z: 80, yaw: 0 },
  ...[[181, -62.5], [214, -66], [257, -62.5], [227, -108], [262, -112], [225, -152], [204, -160]].map(([x, z]): StreetLamp => ({ kind: 'lantern', x, z, yaw: 0 })), ...[22, 52, 80].map((z): StreetLamp => ({ kind: 'cobra', x: 408, z, yaw: -E_ })),
];

const parkPieces: SolidPiece[] = [
  p('cc0_park_bench', 240, 82, Math.PI), p('cc0_park_bench', 262, 82, Math.PI), p('cc0_park_bench', 284, 82, Math.PI),
  p('ext_table_picnic', 250, 58), p('ext_table_picnic', 276, 58), p('cc0_palm', 230, 44), p('cc0_palm', 263, 42), p('cc0_palm', 296, 44),
  // Up on the hill: benches at the edges, a lookout at the top, planters by the doors.
  p('cc0_park_bench', 214, -64, 0), p('cc0_park_bench', 240, -110, 0), p('cc0_park_bench', 212, -154, 0), p('cc0_park_bench', 228, -154, 0), p('ext_table_picnic', 252, -128), p('ext_table_picnic', 220, -168),
  p('cc0_palm', 158, -70), p('cc0_palm', 282, -72), p('cc0_palm', 264, -140), p('ext_planter_box', 190, -64), p('ext_planter_box', 246, -64),
  p('ext_planter_box', 228, 84), p('ext_planter_box', 298, 84),
];
const streetPieces: SolidPiece[] = [
  p('cc0_traffic_light_street', CROSSWALK.x - 8, 139.6, Math.PI), p('cc0_traffic_light_street', CROSSWALK.x + 8, 94.4, 0),
  ...STREET_LAMPS.map((l) => p(l.kind === 'cobra' ? 'street_light_cobra_30ft' : l.kind === 'post' ? 'street_light_post_top_12ft' : 'ext_lantern_post', l.x, l.z, l.yaw)),
  p('cc0_bus_shelter', 320, 143, Math.PI),
];

export const TOWN_PIECES: readonly SolidPiece[] = [
  ...SHOPS.flatMap(shopPieces),
  p('base_workbench', 118.2, 170.2, Math.PI), p('base_tool_chest', 104, 165, H), // the garage
  ...NEIGHBOUR_HOUSES.flatMap((h) => neighbourHouse(h.minX, h.minZ, h.walls, h.y)),
  // Park and street pieces stand on the ground as it is there; buildings stand on level pads.
  ...[...parkPieces, ...streetPieces].map((q): SolidPiece => ({ ...q, position: [q.position[0], q.position[1] + surfaceY(q.position[0], q.position[2]), q.position[2]] })),
];

/** Walkers' route round the block on the inner sidewalk, clockwise from the lot's corner. */
export const RING: readonly Vec[] = [{ x: 130, z: 92 }, { x: 310, z: 92 }, { x: 310, z: -10 }, { x: 130, z: -10 }];
export const NORTH_WALK_Z = 92;
export const SOUTH_WALK_Z = 142.5;
export const inRect = (r: Rect, x: number, z: number, pad = 0) => x >= r.x0 - pad && x <= r.x1 + pad && z >= r.z0 - pad && z <= r.z1 + pad;

/** The mechanic shop's floor and the strip in front of it. Same numbers as GARAGE in garage.ts. */
export const GARAGE_PAD: Rect = { x0: 102, x1: 129, z0: 148, z1: 172 };
export const onPavement = (x: number, z: number) => inRect(GARAGE_PAD, x, z) || ROADS.some((r) => inRect(r, x, z)) || SIDEWALKS.some((r) => inRect(r, x, z)) || inRect(GAS_PAD, x, z);
