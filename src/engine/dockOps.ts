/**
 * FORKLIFT + DOCK OPERATIONS (game side) - the same rules as scripts/dock_code.py, read from the generated
 * src/data/dockStandards.ts (SSOT: assets/standards/dock_standards.json).
 *
 *  forkliftCapacity / checkLift   ANSI B56.1 load-centre moment derate + plate height derate, 1910.178(m)(5)
 *  levelerGradePct / checkGrade   leveler service range + max grade by truck power (ANSI MH30.1)
 *  DockProcedure                  step-by-step loading / unloading (dock or lift gate) and the pre-shift inspection:
 *                                 a step runs only when the flags it requires are set; `check` steps run the
 *                                 capacity / grade / lift-gate / securement / trip rules and refuse on any issue
 */
import { DOCK_STANDARDS as D } from '../data/dockStandards';
import { checkLiftGate, checkSecurement, checkTrip, type Article, type Trip } from './transportCode';

interface Forklift {
  capacity_lb: number; lc_in: number; axle_to_fork_in: number; lift_in: number; full_cap_lift_in: number;
  cap_at_max_lift_lb: number; fork_len_in: number; power: string;
}
interface Step { id: string; do: string; requires: readonly string[]; sets: readonly string[]; check?: string; when?: string; repeat?: boolean; rule?: string }
export type ProcedureName = keyof typeof D.procedures;
export interface Load { lb: number; lc_in?: number; lift_in?: number; h_in?: number; gate_cg_in?: number }
export interface DockContext {
  forklift?: string; bed_h_in?: number; dock_h_in?: number; edge?: boolean; loads?: Load[]; gate?: string; jack_lb?: number;
  securement?: Article[]; trip?: Trip; uncoupled?: boolean;
}

const FL = D.forklifts as unknown as Record<string, Forklift>;
const GRADE = D.grade_pct as unknown as Record<string, number>;

export function forkliftCapacity(id: string, lcIn = 24, liftIn = 0): number {
  const f = FL[id];
  if (!f) throw new Error(`unknown forklift ${id}`);
  let cap = f.capacity_lb;
  if (lcIn > f.lc_in) cap *= (f.axle_to_fork_in + f.lc_in) / (f.axle_to_fork_in + lcIn);
  if (liftIn > f.full_cap_lift_in) {
    const t = Math.min(1, (liftIn - f.full_cap_lift_in) / Math.max(1e-6, f.lift_in - f.full_cap_lift_in));
    cap *= 1 - t * (1 - f.cap_at_max_lift_lb / f.capacity_lb);
  }
  return cap;
}

export function checkLift(id: string, lb: number, lcIn = 24, liftIn = 0, loadHIn = 0): string[] {
  const f = FL[id];
  const issues: string[] = [];
  if (liftIn > f.lift_in) issues.push(`${id}: lift ${liftIn} in above its ${f.lift_in} in maximum`);
  const cap = forkliftCapacity(id, lcIn, liftIn);
  if (lb > cap + 0.5) issues.push(`${id}: ${Math.round(lb)} lb over its ${Math.round(cap)} lb capacity at ${lcIn} in / ${liftIn} in lift`);
  if (lcIn > f.fork_len_in) issues.push(`${id}: load centre ${lcIn} in is past the ${f.fork_len_in} in forks`);
  if (loadHIn > D.pallet.max_stack_in + 12) issues.push('load blocks the view: travel in reverse with a spotter');
  return issues;
}

export function levelerGradePct(bedHIn: number, dockHIn: number = D.dock.dock_height_in, lengthIn: number = D.dock.leveler.l_in): number {
  return (Math.abs(bedHIn - dockHIn) / lengthIn) * 100;
}

export function checkGrade(id: string, bedHIn: number, dockHIn: number = D.dock.dock_height_in, edge = false): string[] {
  const lev = edge ? D.dock.edge_of_dock : D.dock.leveler;
  const issues: string[] = [];
  const diff = bedHIn - dockHIn;
  if (diff > lev.service_above_in || -diff > lev.service_below_in) issues.push(`bed ${bedHIn} in is outside the ${lev.id} service range`);
  if (!edge) {
    const g = levelerGradePct(bedHIn, dockHIn);
    const lim = GRADE[FL[id].power];
    if (g > lim + 1e-9) issues.push(`leveler grade ${g.toFixed(1)}% > ${lim}% for a ${FL[id].power} truck`);
  }
  return issues;
}

function runCheck(kind: string, ctx: DockContext): string[] {
  const loads = ctx.loads ?? [];
  switch (kind) {
    case 'grade': return checkGrade(ctx.forklift!, ctx.bed_h_in!, ctx.dock_h_in, ctx.edge);
    case 'capacity': return loads.flatMap((l) => checkLift(ctx.forklift!, l.lb, l.lc_in, l.lift_in, l.h_in));
    case 'lift_gate': return loads.flatMap((l) => checkLiftGate(ctx.gate!, l.lb + (ctx.jack_lb ?? 0), l.gate_cg_in ?? 24));
    case 'securement': return (ctx.securement ?? []).flatMap((a) => checkSecurement(a));
    case 'trip': return ctx.trip ? checkTrip(ctx.trip).issues : [];
    default: return [`unknown check ${kind}`];
  }
}

/** One live procedure (a dock door, a lift-gate drop, a forklift's shift start). */
export class DockProcedure {
  readonly steps: readonly Step[];
  readonly flags = new Set<string>();
  readonly log: { step: string; ok: boolean; issues: string[] }[] = [];

  constructor(readonly name: ProcedureName, public ctx: DockContext = {}) {
    this.steps = D.procedures[name].steps as unknown as Step[];
  }

  private applies(s: Step) { return !s.when || Boolean((this.ctx as Record<string, unknown>)[s.when]); }

  /** Steps the player may do now (requirements met, not yet done or repeatable). */
  available(): string[] {
    return this.steps.filter((s) => this.applies(s) && s.requires.every((r) => this.flags.has(r))
      && (s.repeat || !s.sets.every((f) => this.flags.has(f)))).map((s) => s.id);
  }

  /** Try a step; returns the issues that stop it (empty = done, its flags are set). */
  do(id: string): string[] {
    const s = this.steps.find((x) => x.id === id);
    let issues: string[];
    if (!s) issues = [`${id}: not a step of ${this.name}`];
    else if (!this.applies(s)) issues = [];
    else {
      const miss = s.requires.filter((r) => !this.flags.has(r));
      issues = miss.length ? [`out of order - needs ${miss.join(', ')} first`] : s.check ? runCheck(s.check, this.ctx) : [];
      if (!issues.length) s.sets.forEach((f) => this.flags.add(f));
    }
    this.log.push({ step: id, ok: issues.length === 0, issues });
    return issues;
  }

  remaining(): string[] {
    return this.steps.filter((s) => this.applies(s) && !s.sets.every((f) => this.flags.has(f))).map((s) => s.id);
  }

  get done(): boolean { return this.remaining().length === 0; }
}
