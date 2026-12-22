/**
 * HANDLING PHYSICS (game side) - how the avatar holds, lifts, carries, pushes, drags and uses ANY item, and what a
 * cleaning pass does to a surface. Read from the generated src/data/choreStandards.ts
 * (SSOT: assets/standards/chore_standards.json: handling.profile = average 16-year-old girl per category
 * (push, pull, squat, raise, extend, grip), handling.skill = per-category multipliers; floor friction tables).
 *
 * Every carried thing goes through grip() / liftLimitKg() / moveFactor(); chore tools add stroke and soil rules.
 * Strength is read ONLY through strength(skills), so the coming skill system just supplies levels.
 */
import { CHORE_STANDARDS as C } from '../data/choreStandards';

const H = C.handling;
const P = H.profile;
const S = H.skill;
const G = 9.81;

export type Surface = keyof typeof H.surfaces;
export type Grip = 'one_hand' | 'two_hand' | 'shoulder' | 'team';
export type LiftFrom = 'waist' | 'floor' | 'overhead';

export interface Item { massKg: number; dimsIn: [number, number, number]; wheeled?: boolean; pads?: boolean }

/** Strength categories (owner rule: every avatar starts at the average 16-year-old girl in each one). */
export type Category = keyof typeof P.categories;
/** Skill level 0..levels per category; missing = 0 (baseline). */
export type Skills = Partial<Record<Category, number>>;

/** Strength multiplier for a skill level: 1 at level 0, max_mult at the top level. */
export function skillMult(level = 0): number {
  const l = Math.min(S.levels, Math.max(0, level));
  return 1 + (S.max_mult - 1) * (l / S.levels) ** 0.8;
}

/** XP needed to reach level n in a category. */
export function xpForLevel(n: number): number {
  return n <= 0 ? 0 : 100 * n ** 1.5;
}

const mult = (sk: Skills, c: Category) => skillMult(sk[c] ?? 0);

/** Every limit the avatar has right now, after skill multipliers. */
export function strength(sk: Skills = {}) {
  const c = P.categories;
  return {
    pushInitialN: c.push.initial_N * mult(sk, 'push'),
    pushSustainedN: c.push.sustained_N * mult(sk, 'push'),
    pullInitialN: c.pull.initial_N * mult(sk, 'pull'),
    pullSustainedN: c.pull.sustained_N * mult(sk, 'pull'),
    squatKg: c.squat.lift_kg * mult(sk, 'squat'),
    raiseKg: c.raise.lift_kg * mult(sk, 'raise'),
    extendKg: c.extend.lift_kg * mult(sk, 'extend'),
    oneHandKg: c.grip.one_hand_kg * mult(sk, 'grip'),
    carryKg: c.grip.carry_kg * mult(sk, 'grip'),
    holdSecondsAtMax: c.grip.hold_s_at_max * mult(sk, 'grip'),
  };
}

/** Heaviest thing the avatar can manage with two hands alone (beyond it: team, dolly or drag). */
export function twoHandMaxKg(sk: Skills = {}): number {
  return strength(sk).squatKg * 2;
}

/** How the avatar must hold an item, from its mass and bulk. */
export function grip(it: Item, sk: Skills = {}): Grip {
  const g = H.grip;
  const st = strength(sk);
  const [a, b, c] = [...it.dimsIn].sort((x, y) => y - x);
  if (it.massKg > twoHandMaxKg(sk)) return 'team';
  if (a > g.one_hand_max_len_in && b <= 8 && c <= 8 && it.massKg <= st.carryKg) return 'shoulder';
  if (it.massKg <= st.oneHandKg && a <= g.one_hand_max_len_in && b <= g.bulky_dims_in) return 'one_hand';
  return 'two_hand';
}

/** Can the avatar walk with it without stopping to rest? Over carryKg it can only be lifted briefly. */
export function canCarry(massKg: number, sk: Skills = {}): boolean {
  return massKg <= strength(sk).carryKg;
}

/** Allowed lift mass from where the item starts: floor = squat, waist/shoulder = raise, overhead = extend. */
export function liftLimitKg(from: LiftFrom, twist = false, sk: Skills = {}): number {
  const st = strength(sk);
  const base = from === 'floor' ? st.squatKg : from === 'overhead' ? st.extendKg : st.raiseKg;
  return base * (twist ? H.lift.twist_factor : 1);
}

/** Lift outcome: normal, a slow strain lift (up to 1.3x for 3 s), or not at all. */
export function liftResult(massKg: number, from: LiftFrom, twist = false, sk: Skills = {}): 'lift' | 'strain' | 'no' {
  const lim = liftLimitKg(from, twist, sk);
  return massKg <= lim ? 'lift' : massKg <= lim * 1.3 ? 'strain' : 'no';
}

/** Force (N) to push / drag an item across a surface, uphill by slopeDeg. */
export function moveForceN(it: Item, surface: Surface, slopeDeg = 0): number {
  const s = H.surfaces[surface];
  let k: number = it.wheeled ? s.crr : s.mu;
  if (!it.wheeled && it.pads) k = surface === 'carpet' || surface === 'rug' ? 0.2 : 0.1;
  const rad = (slopeDeg * Math.PI) / 180;
  return k * it.massKg * G * Math.cos(rad) + it.massKg * G * Math.sin(rad);
}

/** Speed multiplier while pushing (or pulling / dragging); 0 = it won't budge. */
export function moveFactor(
  forceN: number,
  sk: Skills = {},
  how: 'push' | 'pull' = 'push',
): { factor: number; mode: 'walk' | 'shuffle' | 'stuck' } {
  const st = strength(sk);
  const sus = how === 'push' ? st.pushSustainedN : st.pullSustainedN;
  const init = how === 'push' ? st.pushInitialN : st.pullInitialN;
  if (forceN > init) return { factor: 0, mode: 'stuck' };
  if (forceN > sus) return { factor: 0.25, mode: 'shuffle' };
  return { factor: Math.max(0.15, 1 - 0.6 * (forceN / sus) ** 2), mode: 'walk' };
}

/** Stamina drained by work (joules), from the profile's pool. */
export function staminaCost(workJ: number): number {
  return (workJ / 1000) * P.stamina.drain_per_kJ;
}

/** Seconds per stroke / swing for a tool of this mass, from a base stroke time. */
export function strokeSeconds(baseS: number, toolKg: number): number {
  return baseS * Math.sqrt(Math.max(toolKg, 0.05) / H.stroke.ref_tool_kg);
}

/** A container's mass as it fills with liquid (1 kg per litre). */
export function filledMassKg(emptyKg: number, litres: number): number {
  return emptyKg + litres;
}

export type SoilLayer = keyof typeof C.soil.layers;
export type SoilState = Partial<Record<SoilLayer, number>>;

/**
 * One cleaning pass: the tool's efficiency per layer, reduced by how dirty the tool already is, times coverage.
 * Wet tools add the wet layer; a dirty wet tool spreads grime and leaves streaks on glass.
 */
export function cleanPass(
  s: SoilState,
  eff: Partial<Record<SoilLayer, number>>,
  opts: { toolDirt?: number; coverage?: number; addWet?: number; glass?: boolean } = {},
): SoilState {
  const dirt = Math.min(1, Math.max(0, opts.toolDirt ?? 0));
  const cov = Math.min(1, Math.max(0, opts.coverage ?? 1));
  const out: SoilState = { ...s };
  for (const [k, e] of Object.entries(eff) as [SoilLayer, number][]) {
    const v = out[k] ?? 0;
    out[k] = Math.max(0, v * (1 - e * (1 - dirt) * cov));
  }
  if (opts.addWet) out.wet = Math.min(1, Math.max(out.wet ?? 0, opts.addWet * cov));
  if (dirt > 0.6 && opts.addWet) out.grime = Math.min(1, (out.grime ?? 0) + 0.1 * cov);
  if (opts.glass && (dirt > 0.3 || (opts.addWet ?? 0) > 0)) out.streak = Math.min(1, (out.streak ?? 0) + 0.2 * cov);
  return out;
}

/** A room is done when every layer on every surface is under the chore threshold. */
export function isClean(surfaces: SoilState[], threshold = 0.15): boolean {
  return surfaces.every((s) => Object.entries(s).every(([k, v]) => k === 'wet' || (v ?? 0) < threshold));
}

/** Wet surfaces are slippery: friction halves while wet > 0.3. */
export function effectiveMu(surface: Surface, wet = 0): number {
  const mu = H.surfaces[surface].mu;
  return wet > 0.3 ? mu * 0.5 : mu;
}
