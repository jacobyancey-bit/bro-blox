/**
 * The house the player builds on the empty lot: the starter ranch shell (assets/houses/starter_ranch_24x32.json,
 * same walls per side) laid out on the 4 ft build-menu modules, plus rooms, roof, porch and furniture.
 *
 * Everything (blueprint ghosts, snapping, progress, inspection, the parts list and the printed documents) reads
 * these slots, so the plan can never drift from what the game checks.
 */
import type { SolidPiece } from '../assetCollision';

export type StageId = 'floor' | 'walls' | 'rooms' | 'roof' | 'outside' | 'furnish';

export interface HouseSlot {
  id: string;
  stage: StageId;
  /** What the slot asks for, in plain words. */
  part: string;
  /** Suggested piece first; every id here fills the slot. */
  accepts: readonly string[];
  position: [number, number, number];
  rotationY: number;
  /** Parallel pieces fit either way round (walls, floors, roof). */
  flip?: boolean;
  /** How far off the marked spot still counts (ft). Furniture may stand anywhere near its corner of the room. */
  tolFt: number;
}

export const HOUSE_MIN = { x: 168, z: 52 } as const;
export const HOUSE_W_FT = 32;
export const HOUSE_D_FT = 24;
export const WALL_H_FT = 8;
/** Sits the gable's eave just under the wall top (the model's eave is 0.67 ft above its origin). */
export const ROOF_Y_FT = 6.9;

export const PLAIN_WALLS = [
  'arch_wall_straight_4', 'base_wall_shiplap_horiz', 'base_wall_board_batten', 'base_wall_drywall_flat',
  'base_wall_brick_exposed', 'base_wall_stone_stacked', 'base_wall_slat_wood',
] as const;
export const WINDOWS = [
  'arch_window_casement', 'arch_window_sash', 'base_win_single_hung', 'base_win_casement', 'base_win_picture_fixed',
  'base_win_arched_transom', 'base_win_awning_high', 'base_win_mullion_grid',
] as const;
export const DOORS = ['arch_door_frame_entry', 'arch_door_modular'] as const;

const H = Math.PI / 2;
const X0 = HOUSE_MIN.x, Z0 = HOUSE_MIN.z, X1 = X0 + HOUSE_W_FT, Z1 = Z0 + HOUSE_D_FT;
const at = (x: number, z: number, y = 0): [number, number, number] => [x, y, z];

function floorSlots(): HouseSlot[] {
  const out: HouseSlot[] = [];
  for (let r = 0; r < HOUSE_D_FT / 4; r++) for (let c = 0; c < HOUSE_W_FT / 4; c++) {
    out.push({ id: `floor_${r}_${c}`, stage: 'floor', part: 'Floor square', accepts: ['arch_floor_tile_4x4'], position: at(X0 + 2 + c * 4, Z0 + 2 + r * 4), rotationY: 0, flip: true, tolFt: 0.6 });
  }
  return out;
}

type Mod = 'wall' | 'win' | 'door';
const MOD_PART: Record<Mod, { part: string; accepts: readonly string[] }> = {
  wall: { part: 'Wall', accepts: PLAIN_WALLS },
  win: { part: 'Window wall', accepts: WINDOWS },
  door: { part: 'Door', accepts: DOORS },
};
const wallSlot = (id: string, stage: StageId, m: Mod, x: number, z: number, rotationY: number, part = MOD_PART[m].part): HouseSlot => ({
  id, stage, part, accepts: MOD_PART[m].accepts, position: at(x, z), rotationY, flip: true, tolFt: 0.6,
});

/** 4 ft modules per side, seen from outside, left to right. Counts match starter_ranch_24x32.json. */
export const SHELL_SIDES: Record<'front' | 'back' | 'left' | 'right', readonly Mod[]> = {
  front: ['wall', 'door', 'wall', 'wall', 'win', 'wall', 'wall', 'wall'],
  back: ['wall', 'win', 'wall', 'wall', 'win', 'wall', 'wall', 'wall'],
  left: ['wall', 'win', 'wall', 'wall', 'wall', 'wall'],
  right: ['wall', 'win', 'wall', 'wall', 'wall', 'wall'],
};

function shellSlots(): HouseSlot[] {
  const out: HouseSlot[] = [];
  SHELL_SIDES.front.forEach((m, i) => out.push(wallSlot(`front_${i}`, 'walls', m, X0 + 2 + i * 4, Z1, 0, m === 'door' ? 'Front door' : undefined)));
  SHELL_SIDES.back.forEach((m, i) => out.push(wallSlot(`back_${i}`, 'walls', m, X1 - 2 - i * 4, Z0, Math.PI)));
  SHELL_SIDES.left.forEach((m, i) => out.push(wallSlot(`left_${i}`, 'walls', m, X0, Z0 + 2 + i * 4, -H)));
  SHELL_SIDES.right.forEach((m, i) => out.push(wallSlot(`right_${i}`, 'walls', m, X1, Z1 - 2 - i * 4, H)));
  return out;
}

/** Bathroom (8 x 8, back right) and bedroom (16 x 16, front right); the rest is kitchen and living room. */
const roomSlots = (): HouseSlot[] => [
  wallSlot('bath_w0', 'rooms', 'wall', X0 + 24, Z0 + 2, H, 'Inside wall'),
  wallSlot('bath_door', 'rooms', 'door', X0 + 24, Z0 + 6, H, 'Bathroom door'),
  wallSlot('bed_n0', 'rooms', 'wall', X0 + 18, Z0 + 8, 0, 'Inside wall'),
  wallSlot('bed_n1', 'rooms', 'wall', X0 + 22, Z0 + 8, 0, 'Inside wall'),
  wallSlot('bed_n2', 'rooms', 'wall', X0 + 26, Z0 + 8, 0, 'Inside wall'),
  wallSlot('bed_n3', 'rooms', 'wall', X0 + 30, Z0 + 8, 0, 'Inside wall'),
  wallSlot('bed_door', 'rooms', 'door', X0 + 16, Z0 + 10, H, 'Bedroom door'),
  wallSlot('bed_w1', 'rooms', 'wall', X0 + 16, Z0 + 14, H, 'Inside wall'),
  wallSlot('bed_w2', 'rooms', 'wall', X0 + 16, Z0 + 18, H, 'Inside wall'),
  wallSlot('bed_w3', 'rooms', 'wall', X0 + 16, Z0 + 22, H, 'Inside wall'),
];

function roofSlots(): HouseSlot[] {
  const out: HouseSlot[] = [];
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
    out.push({ id: `roof_${r}_${c}`, stage: 'roof', part: 'Roof section', accepts: ['arch_roof_gable_cutaway'], position: at(X0 + 4 + c * 8, Z0 + 3 + r * 6, ROOF_Y_FT), rotationY: 0, flip: true, tolFt: 0.8 });
  }
  return out;
}

const f = (id: string, part: string, accepts: readonly string[], x: number, z: number, rotationY: number, y = 0, tolFt = 3): HouseSlot => ({
  id, stage: 'furnish', part, accepts, position: at(X0 + x, Z0 + z, y), rotationY, tolFt,
});

const outsideSlots = (): HouseSlot[] => [
  { id: 'porch_0', stage: 'outside', part: 'Porch deck', accepts: ['arch_porch_deck_4x4'], position: at(X0 + 4, Z1 + 2.3), rotationY: 0, flip: true, tolFt: 0.8 },
  { id: 'porch_1', stage: 'outside', part: 'Porch deck', accepts: ['arch_porch_deck_4x4'], position: at(X0 + 8, Z1 + 2.3), rotationY: 0, flip: true, tolFt: 0.8 },
  { id: 'mailbox', stage: 'outside', part: 'Mailbox', accepts: ['ext_mailbox_post'], position: at(X0 + 12, Z1 + 9), rotationY: 0, tolFt: 5 },
  { id: 'yard_lamp', stage: 'outside', part: 'Yard lantern', accepts: ['ext_lantern_post'], position: at(X0 + 1.5, Z1 + 7), rotationY: 0, tolFt: 5 },
];

const furnishSlots = (): HouseSlot[] => [
  f('fridge', 'Fridge', ['cc0_fridge_white', 'kit_fridge_retro_2_5'], 1.8, 1.6, 0),
  f('counter', 'Kitchen cupboard', ['kit_cabinet_base_2', 'cab_carcass_base_2'], 4.4, 1.5, 0),
  f('stove', 'Stove', ['cc0_stove_gas', 'kit_stove_oven_2_5'], 6.9, 1.6, 0),
  f('sink', 'Kitchen sink', ['kit_counter_sink_3'], 9.9, 1.5, 0),
  f('table', 'Dining table', ['cc0_marble_table', 'kit_table_dining_4', 'home_table_dining_72', 'cc0_bistro_table'], 6, 8.2, 0),
  f('chair_a', 'Dining chair', ['cc0_chair_painted', 'kit_chair_dining', 'home_chair_dining', 'cc0_ladder_chair'], 6, 5.7, 0),
  f('chair_b', 'Dining chair', ['cc0_chair_painted', 'kit_chair_dining', 'home_chair_dining', 'cc0_ladder_chair'], 6, 10.8, Math.PI),
  f('rug', 'Rug', ['liv_rug_woven_6x4'], 10, 18, H),
  f('sofa', 'Sofa', ['cc0_loveseat_blue', 'liv_sofa_loveseat', 'cc0_sofa_carved', 'cc0_sofa_chesterfield'], 14.1, 17.6, -H),
  f('coffee_table', 'Coffee table', ['cc0_glass_table', 'liv_table_coffee', 'cc0_round_coffee_table'], 10.7, 17.6, H),
  f('living_light', 'Ceiling light', ['cc0_pendant_dome', 'cc0_globe_pendant', 'cc0_pendant_industrial', 'cc0_chandelier_brass', 'cc0_chandelier_crystal'], 10.7, 17.6, 0, 0, 5),
  f('bed', 'Bed', ['cc0_sleigh_bed', 'bed_double_cozy', 'home_bed_queen', 'cc0_bed_gothic', 'bed_single_cozy'], 26, 12.15, 0, 0, 4),
  f('nightstand', 'Nightstand', ['bed_nightstand', 'home_table_end'], 30.2, 9.3, 0),
  f('dresser', 'Dresser', ['cc0_drawers_wood', 'bed_dresser_3drawer', 'home_dresser_6drawer'], 26, 22.8, Math.PI),
  f('bed_light', 'Ceiling light', ['cc0_pendant_dome', 'cc0_globe_pendant', 'cc0_pendant_industrial', 'cc0_chandelier_brass', 'cc0_chandelier_crystal'], 26, 13, 0, 0, 5),
  f('tub', 'Bathtub', ['bath_tub_clawfoot'], 30.35, 2.9, H, 0, 2.5),
  f('toilet', 'Toilet', ['bath_toilet_ceramic'], 30.5, 6.5, Math.PI, 0, 2.5),
  f('vanity', 'Bathroom sink', ['bath_vanity_sink'], 26.6, 1.3, 0, 0, 2.5),
];

export const STAGES: readonly { id: StageId; title: string; hint: string }[] = [
  { id: 'floor', title: 'Floor', hint: 'Cover the marked rectangle with 4 ft floor squares.' },
  { id: 'walls', title: 'Outside walls', hint: 'Walls all the way round, with the front door and windows where marked.' },
  { id: 'rooms', title: 'Rooms', hint: 'Inside walls and doors for the bedroom and bathroom.' },
  { id: 'roof', title: 'Roof', hint: 'Lift the roof sections onto the walls.' },
  { id: 'outside', title: 'Porch and yard', hint: 'Two porch decks, a mailbox and a lantern.' },
  { id: 'furnish', title: 'Furniture', hint: 'Fill the kitchen, living room, bedroom and bathroom.' },
];

/** Ceiling lights hang at their own height, which depends on the model: the engine's default is used. */
export const HOUSE_SLOTS: readonly HouseSlot[] = [
  ...floorSlots(), ...shellSlots(), ...roomSlots(), ...roofSlots(), ...outsideSlots(), ...furnishSlots(),
];
export const slotsOf = (stage: StageId) => HOUSE_SLOTS.filter((s) => s.stage === stage);

const angleOff = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

function fits(slot: HouseSlot, it: SolidPiece): number {
  if (!slot.accepts.includes(it.specId) || it.carriedByVehicleUid) return Infinity;
  const d = Math.hypot(it.position[0] - slot.position[0], it.position[2] - slot.position[2]);
  if (d > slot.tolFt) return Infinity;
  if (slot.flip) {
    const off = angleOff(it.rotationY, slot.rotationY);
    if (Math.min(off, Math.abs(Math.PI - off)) > 0.1) return Infinity;
    // Square pieces look the same at every quarter turn; walls and roofs do not, and are caught above.
  }
  if (it.scaleX !== undefined && Math.abs(it.scaleX - 1) > 0.05) return Infinity;
  return d;
}

/** slot id → uid filling it. Each piece fills at most one slot; exact positions win. */
export function matchSlots(items: readonly SolidPiece[]): Map<string, string> {
  const pairs: { s: HouseSlot; uid: string; d: number }[] = [];
  for (const s of HOUSE_SLOTS) for (const it of items) {
    const d = fits(s, it);
    if (d < Infinity && it.uid) pairs.push({ s, uid: it.uid, d });
  }
  pairs.sort((a, b) => a.d - b.d);
  const out = new Map<string, string>(), used = new Set<string>();
  for (const p of pairs) {
    if (out.has(p.s.id) || used.has(p.uid)) continue;
    out.set(p.s.id, p.uid);
    used.add(p.uid);
  }
  return out;
}

export type StageProgress = Record<StageId, { done: number; total: number }>;
export function stageProgress(filled: ReadonlyMap<string, string>): StageProgress {
  const out = {} as StageProgress;
  for (const st of STAGES) out[st.id] = { done: 0, total: 0 };
  for (const s of HOUSE_SLOTS) { out[s.stage].total++; if (filled.has(s.id)) out[s.stage].done++; }
  return out;
}

/** The first stage that still has empty slots (null: the house is finished). */
export function currentStage(p: StageProgress): StageId | null {
  return STAGES.find((s) => p[s.id].done < p[s.id].total)?.id ?? null;
}

/** Nearest empty slot that takes this piece, within reach of the aim point. */
export function snapToSlot(specId: string, x: number, z: number, filled: ReadonlyMap<string, string>, reachFt = 3.2): HouseSlot | null {
  let best: HouseSlot | null = null, bd = reachFt;
  for (const s of HOUSE_SLOTS) {
    if (filled.has(s.id) || !s.accepts.includes(specId)) continue;
    const d = Math.hypot(s.position[0] - x, s.position[2] - z);
    if (d < bd) { bd = d; best = s; }
  }
  return best;
}

/** True inside the outer walls (used for ceiling lights, hiding the roof and "in the house" checks). */
export function insideHouse(x: number, z: number, pad = 0): boolean {
  return x > X0 - pad && x < X1 + pad && z > Z0 - pad && z < Z1 + pad;
}

/** Bill of materials with the suggested piece for each slot. */
export function billOfMaterials(): { part: string; specId: string; count: number; stage: StageId; alternatives: readonly string[] }[] {
  const m = new Map<string, { part: string; specId: string; count: number; stage: StageId; alternatives: readonly string[] }>();
  for (const s of HOUSE_SLOTS) {
    const k = `${s.stage}|${s.part}|${s.accepts[0]}`;
    const e = m.get(k);
    if (e) e.count++;
    else m.set(k, { part: s.part, specId: s.accepts[0], count: 1, stage: s.stage, alternatives: s.accepts.slice(1) });
  }
  return [...m.values()];
}
