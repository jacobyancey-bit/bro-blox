/**
 * TRANSPORTATION CODE (game side) - the same checks as scripts/transport_code.py, read from the generated
 * src/data/transportStandards.ts (SSOT: assets/standards/transport_standards.json).
 *
 * A truck may leave the yard or dock only when checkTrip() returns no issues: axle / tandem / gross / Bridge Formula B
 * and tire ratings (23 CFR 658.17), width and state height / length limits (658.15), tiedown count and WLL
 * (49 CFR 393.106 / 393.110 / 393.130), lift-gate rating, overhang flags (393.87) and the CDL class (383.91).
 */
import { TRANSPORT_STANDARDS as T } from '../data/transportStandards';

const LIM = T.limits;
const SEC = T.securement;

interface Axle { x_ft: number; kind: string; tire: string; dual: boolean }
interface Vehicle {
  unit: 'straight' | 'tractor' | 'semitrailer' | 'equipment';
  gvwr_lb?: number; tare_lb: number; tare_cg_ft?: number; length_ft: number; width_in: number; height_ft: number;
  axles?: readonly Axle[]; kingpin_ft?: number; fifth_wheel_ft?: number; floor_h_in?: number; payload_cg_ft?: number;
}
export interface Cargo { lb: number; x_ft: number; unit?: number; len_ft?: number; w_in?: number; h_in?: number }
export interface Article { name?: string; lb: number; len_ft?: number; equipment?: boolean; blocked_front?: boolean; devices?: string[] }
export interface AxleLoad extends Axle { unit: number; lb: number }
export interface Trip {
  rig: string[]; cargo?: Cargo[]; securement?: Article[];
  lift?: { gate: string; lb: number; cg_in: number }; driver_cdl?: 'A' | 'B' | 'C' | null;
}

const VEH = T.vehicles as unknown as Record<string, Vehicle>;
const TIRES = T.tires as unknown as Record<string, { single_lb: number; dual_lb: number }>;
const WLL = SEC.wll_lb as unknown as Record<string, number>;
const GATES = T.lift_gates as unknown as Record<string, { capacity_lb: number; load_centre_in: number; platform_in: readonly number[] }>;

export const vehicle = (id: string): Vehicle => {
  const v = VEH[id];
  if (!v) throw new Error(`unknown vehicle ${id}`);
  return v;
};

/** Federal Bridge Formula B; FHWA table rounding (to 500 lb, halves down); tandem and 36 ft two-tandem rules. */
export function bridgeLimit(n: number, lFt: number): number {
  if (n < 2) return LIM.single_axle_lb;
  if (n === 2 && lFt > LIM.tandem_spread_in[0] / 12 && lFt <= LIM.tandem_spread_in[1] / 12) return LIM.tandem_axle_lb;
  const step = LIM.bridge_round_lb;
  let w = Math.floor((500 * ((lFt * n) / (n - 1) + 12 * n + 36)) / step + 0.5 - 1e-9) * step;
  if (n === 4 && lFt >= LIM.two_tandem_exception_ft) w = Math.max(w, LIM.two_tandem_exception_lb);
  return Math.min(w, LIM.gross_lb);
}

function reactions(xa: number, xb: number, loads: [number, number][]): [number, number] {
  const tot = loads.reduce((s, [w]) => s + w, 0);
  const rb = loads.reduce((s, [w, x]) => s + w * (x - xa), 0) / (xb - xa);
  return [tot - rb, rb];
}
const centre = (g: readonly Axle[]) => g.reduce((s, a) => s + a.x_ft, 0) / g.length;
const pick = (a: Axle) => ({ x_ft: a.x_ft, kind: a.kind, tire: a.tire, dual: a.dual });

/** Static axle loads (lb) for a rig: the semitrailer's kingpin load rides the tractor's fifth wheel. */
export function axleLoads(rig: string[], cargo: Cargo[] = []): AxleLoad[] {
  const units = rig.map(vehicle);
  const per: [number, number][][] = units.map((u) => [[u.tare_lb, u.tare_cg_ft ?? u.length_ft / 2]]);
  for (const c of cargo) per[c.unit ?? units.length - 1].push([c.lb, c.x_ft]);
  const out: AxleLoad[] = [];
  let kp = 0;
  if (units.length === 2) {
    const tr = units[1];
    const g = tr.axles!;
    const [rkp, rg] = reactions(tr.kingpin_ft!, centre(g), per[1]);
    kp = rkp;
    const off = units[0].fifth_wheel_ft! - tr.kingpin_ft!;
    for (const a of g) out.push({ ...pick(a), x_ft: a.x_ft + off, unit: 1, lb: rg / g.length });
  }
  const u0 = units[0];
  if (u0.unit === 'equipment') throw new Error('equipment rides on a trailer; it is cargo, not a rig unit');
  const loads = kp ? [...per[0], [kp, u0.fifth_wheel_ft!] as [number, number]] : per[0];
  const s = u0.axles!.filter((a) => a.kind === 'steer');
  const r = u0.axles!.filter((a) => a.kind !== 'steer');
  const [rs, rr] = reactions(centre(s), centre(r), loads);
  for (const a of s) out.push({ ...pick(a), unit: 0, lb: rs / s.length });
  for (const a of r) out.push({ ...pick(a), unit: 0, lb: rr / r.length });
  return out.sort((a, b) => a.x_ft - b.x_ft);
}

function axleGroups(ax: AxleLoad[]): AxleLoad[][] {
  const groups: AxleLoad[][] = [];
  let cur = [ax[0]];
  for (const a of ax.slice(1)) {
    if ((a.x_ft - cur[cur.length - 1].x_ft) * 12 <= LIM.tandem_spread_in[1] + 1) cur.push(a);
    else { groups.push(cur); cur = [a]; }
  }
  return [...groups, cur];
}

const fmt = (n: number) => Math.round(n).toLocaleString('en-US');

export function checkWeights(rig: string[], cargo: Cargo[] = []): string[] {
  const ax = axleLoads(rig, cargo);
  const issues: string[] = [];
  const gross = ax.reduce((s, a) => s + a.lb, 0);
  if (gross > LIM.gross_lb + 0.5) issues.push(`gross ${fmt(gross)} lb over the ${fmt(LIM.gross_lb)} lb federal limit`);
  for (const g of axleGroups(ax)) {
    const w = g.reduce((s, a) => s + a.lb, 0);
    if (g.length === 1 && w > LIM.single_axle_lb + 0.5) issues.push(`single axle at ${g[0].x_ft.toFixed(1)} ft carries ${fmt(w)} lb`);
    if (g.length === 2 && w > LIM.tandem_axle_lb + 0.5) issues.push(`tandem at ${g[0].x_ft.toFixed(1)} ft carries ${fmt(w)} lb`);
  }
  for (let i = 0; i < ax.length; i++) {
    for (let j = i + 2; j < ax.length; j++) {
      const run = ax.slice(i, j + 1);
      const lFt = run[run.length - 1].x_ft - run[0].x_ft;
      const w = run.reduce((s, a) => s + a.lb, 0);
      const lim = bridgeLimit(run.length, lFt);
      if (w > lim + 0.5) issues.push(`bridge formula: axles ${i + 1}-${j + 1} carry ${fmt(w)} lb > ${fmt(lim)}`);
    }
  }
  for (const a of ax) {
    const t = TIRES[a.tire];
    const cap = a.dual ? 4 * t.dual_lb : 2 * t.single_lb;
    if (a.lb > cap + 0.5) issues.push(`axle at ${a.x_ft.toFixed(1)} ft over its ${a.tire} tire rating ${fmt(cap)} lb`);
  }
  rig.forEach((id, i) => {
    const own = ax.filter((a) => a.unit === i).reduce((s, a) => s + a.lb, 0);
    const gv = vehicle(id).gvwr_lb ?? Infinity;
    if (own > gv + 0.5) issues.push(`${id}: ${fmt(own)} lb over its ${fmt(gv)} lb GVWR`);
  });
  return issues;
}

/** Heaviest payload (100 lb steps) at xFt on the carrying unit that passes every weight check. */
export function maxLegalPayload(rig: string[], xFt: number, unit = rig.length - 1): number {
  if (checkWeights(rig).length) return 0;
  let lo = 0;
  let hi: number = LIM.gross_lb;
  while (hi - lo > 100) {
    const mid = Math.floor((lo + hi) / 2);
    if (checkWeights(rig, [{ lb: mid, x_ft: xFt, unit }]).length) hi = mid;
    else lo = mid;
  }
  return Math.floor(lo / 100) * 100;
}

export function checkDims(rig: string[], cargo: Cargo[] = []): { issues: string[]; permits: string[] } {
  const issues: string[] = [];
  const permits: string[] = [];
  const units = rig.map(vehicle);
  units.forEach((u, i) => {
    if (u.width_in > LIM.width_in) issues.push(`${rig[i]}: body width ${u.width_in} in > ${LIM.width_in} in`);
    if (u.height_ft > LIM.height_ft_state_typical + 1e-6) issues.push(`${rig[i]}: height ${u.height_ft} ft`);
  });
  const last = units[units.length - 1];
  if (last.unit === 'semitrailer') {
    if (last.length_ft > LIM.semitrailer_len_ft_state_typical) issues.push(`semitrailer ${last.length_ft} ft`);
    const kcra = centre(last.axles!) - last.kingpin_ft!;
    if (kcra > LIM.kcra_ft_state_typical) issues.push(`kingpin to rear axle ${kcra.toFixed(1)} ft`);
  } else if (units[0].length_ft > LIM.straight_truck_len_ft_state_typical) {
    issues.push(`straight truck ${units[0].length_ft} ft`);
  }
  for (const c of cargo) {
    const cu = units[c.unit ?? units.length - 1];
    if ((c.w_in ?? 0) > LIM.width_in) permits.push(`oversize width ${c.w_in} in: state permit, '${LIM.oversize_banner}' banners, flags`);
    const top = ((cu.floor_h_in ?? 48) + (c.h_in ?? 0)) / 12;
    if (top > LIM.height_ft_state_typical + 1e-6) permits.push(`over-height ${top.toFixed(1)} ft: route survey + state permit`);
    const over = c.x_ft + (c.len_ft ?? 0) / 2 - cu.length_ft;
    if (over > LIM.rear_overhang_flag_ft) issues.push(`load projects ${over.toFixed(1)} ft past the rear: needs red flags`);
  }
  return { issues, permits };
}

/** 49 CFR 393.110 (unblocked articles) and 393.130 (heavy equipment >= 10,000 lb). */
export function tiedownsRequired(a: Article): number {
  const len = a.len_ft ?? 0;
  if (a.equipment && a.lb >= SEC.heavy_equipment_lb) return SEC.heavy_equipment_min_tiedowns;
  if (a.blocked_front) return Math.max(1, Math.ceil(len / SEC.extra_per_ft));
  if (len <= SEC.one_tiedown_max_len_ft && a.lb <= SEC.one_tiedown_max_lb) return 1;
  if (len <= SEC.two_tiedown_max_len_ft) return 2;
  return 2 + Math.ceil((len - SEC.two_tiedown_max_len_ft) / SEC.extra_per_ft);
}

export function checkSecurement(a: Article, devices: string[] = a.devices ?? []): string[] {
  const issues: string[] = [];
  const need = tiedownsRequired(a);
  if (devices.length < need) issues.push(`${devices.length} tiedowns < ${need} required`);
  const total = devices.reduce((s, d) => s + WLL[d], 0);
  if (total < SEC.aggregate_wll_frac * a.lb) issues.push(`aggregate WLL ${fmt(total)} lb < 1/2 of ${fmt(a.lb)} lb`);
  if (a.equipment && a.lb >= SEC.heavy_equipment_lb && devices.some((d) => WLL[d] < SEC.heavy_equipment_min_wll_lb)) {
    issues.push(`heavy equipment tiedowns must each be >= ${fmt(SEC.heavy_equipment_min_wll_lb)} lb WLL`);
  }
  return issues;
}

export function liftGateCapacity(gate: string, cgFromEdgeIn: number): number {
  const g = GATES[gate];
  return cgFromEdgeIn <= g.load_centre_in ? g.capacity_lb : (g.capacity_lb * g.load_centre_in) / cgFromEdgeIn;
}

export function checkLiftGate(gate: string, lb: number, cgFromEdgeIn: number): string[] {
  const g = GATES[gate];
  const issues: string[] = [];
  if (cgFromEdgeIn > g.platform_in[1]) issues.push(`load centre ${cgFromEdgeIn} in is off the platform`);
  const cap = liftGateCapacity(gate, cgFromEdgeIn);
  if (lb > cap + 0.5) issues.push(`${fmt(lb)} lb > lift gate ${gate} capacity ${fmt(cap)} lb`);
  return issues;
}

export function cdlClass(rig: string[]): 'A' | 'B' | 'C/none' {
  const gv = rig.map((r) => vehicle(r).gvwr_lb ?? 0);
  if (rig.length > 1 && gv.reduce((s, x) => s + x, 0) >= LIM.cdl_lb && gv[gv.length - 1] > LIM.cdl_towed_lb) return 'A';
  return gv[0] >= LIM.cdl_lb ? 'B' : 'C/none';
}

export function checkTrip(trip: Trip) {
  const cargo = trip.cargo ?? [];
  const dims = checkDims(trip.rig, cargo);
  const issues = [...checkWeights(trip.rig, cargo), ...dims.issues];
  for (const a of trip.securement ?? []) issues.push(...checkSecurement(a).map((m) => `${a.name ?? 'article'}: ${m}`));
  if (trip.lift) issues.push(...checkLiftGate(trip.lift.gate, trip.lift.lb, trip.lift.cg_in));
  const cdl = cdlClass(trip.rig);
  const rank = { A: 0, B: 1, C: 2 } as const;
  if (trip.driver_cdl !== undefined && cdl !== 'C/none' && (trip.driver_cdl == null || rank[trip.driver_cdl] > rank[cdl])) {
    issues.push(`driver holds CDL ${trip.driver_cdl ?? 'none'}, rig needs Class ${cdl}`);
  }
  return { issues, ok: issues.length === 0, permits: dims.permits, cdl, axles: axleLoads(trip.rig, cargo) };
}

// ---------------------------------------------------------------------------- vehicle build audit + storage
interface Compartment {
  id: string; side: string; w_in: number; h_in: number; d_in: number; door: string; shelves?: number; max_lb: number; underbody?: boolean;
}
export interface KitItem { id: string; label: string; dims_in: readonly number[]; lb: number; for?: readonly string[] }
interface FullVehicle extends Vehicle {
  cab_style?: string; step_tread?: string; tread?: string; body?: string; storage?: readonly Compartment[]; fuel?: { type?: string };
}
const FULL = T.vehicles as unknown as Record<string, FullVehicle>;
const STYLES = T.cab_styles as unknown as Record<string, { cab_floor_in: number; step_tread: string }>;
const ACC = T.access as unknown as { first_step_max_in: number; rise_max_in: number; treads: Record<string, string> };
const KIT = T.onboard_kit as unknown as {
  required: readonly KitItem[]; fleet: readonly KitItem[]; equipment: readonly string[];
  securement: { strap: Omit<KitItem, 'id'>; chain: Omit<KitItem, 'id'> };
};
const TREADS = T.tread_families as unknown as Record<string, unknown>;

/** 49 CFR 399.207: no steps up to the first-step limit, then ceil(floor / rise_max) - 1 evenly spaced steps. */
export function stepPlan(floorIn: number): { steps: number; riseIn: number } {
  if (floorIn <= ACC.first_step_max_in) return { steps: 0, riseIn: 0 };
  const steps = Math.max(1, Math.ceil(floorIn / ACC.rise_max_in) - 1);
  return { steps, riseIn: floorIn / (steps + 1) };
}

export function checkAccess(id: string): string[] {
  const v = FULL[id];
  if (!v || (v.unit !== 'straight' && v.unit !== 'tractor') || !v.cab_style) return [];
  const st = STYLES[v.cab_style];
  const { steps, riseIn } = stepPlan(st.cab_floor_in);
  const out: string[] = [];
  if (riseIn > ACC.first_step_max_in) out.push(`${id}: first step ${riseIn.toFixed(1)} in above ground (399.207)`);
  if (steps && riseIn > ACC.rise_max_in) out.push(`${id}: step rise ${riseIn.toFixed(1)} in > ${ACC.rise_max_in} in`);
  if (!(v.step_tread ?? st.step_tread) || !ACC.treads[v.step_tread ?? st.step_tread]) out.push(`${id}: unknown step tread`);
  return out;
}

export function checkTread(id: string): string[] {
  const v = FULL[id];
  if (!v?.axles) return [];
  return v.tread && TREADS[v.tread] ? [] : [`${id}: tires need one tread family for every position`];
}

/** 393.95 required items + fleet items + securement gear for open decks / tractors; equipment gets its short list. */
export function kitFor(id: string): KitItem[] {
  const v = FULL[id];
  if (v.unit !== 'straight' && v.unit !== 'tractor') return [...KIT.required, ...KIT.fleet].filter((i) => KIT.equipment.includes(i.id));
  const items: KitItem[] = [...KIT.required, ...KIT.fleet.filter((i) => (i.for ?? ['straight', 'tractor']).includes(v.unit))];
  if (v.body === 'flatbed' || v.unit === 'tractor') {
    for (let i = 0; i < (v.unit === 'straight' ? 4 : 2); i++) items.push({ ...KIT.securement.strap, id: `strap_${i + 1}` });
  }
  if (v.unit === 'tractor') for (let i = 0; i < 2; i++) items.push({ ...KIT.securement.chain, id: `chain_${i + 1}` });
  return items;
}

const fits = (item: readonly number[], box: readonly number[]) => {
  const a = [...item].sort((x, y) => x - y);
  const b = [...box].sort((x, y) => x - y);
  return a.every((x, i) => x <= b[i]);
};

/** Live compartment inventory for one truck: put / take / find, volume (85% packing) and weight limits per compartment. */
export class VehicleStorage {
  private left = new Map<string, { ft3: number; lb: number }>();
  private where = new Map<string, string>();
  readonly compartments: readonly Compartment[];

  constructor(readonly vehicleId: string) {
    this.compartments = FULL[vehicleId]?.storage ?? [];
    for (const c of this.compartments) this.left.set(c.id, { ft3: (c.w_in * c.d_in * c.h_in) / 1728 * 0.85, lb: c.max_lb });
  }

  /** Stow an item in the given compartment, or the first one it fits; returns the compartment id or null. */
  put(item: KitItem, compartmentId?: string): string | null {
    const vol = (item.dims_in[0] * item.dims_in[1] * item.dims_in[2]) / 1728;
    for (const c of this.compartments) {
      if (compartmentId && c.id !== compartmentId) continue;
      const l = this.left.get(c.id)!;
      if (fits(item.dims_in, [c.w_in, c.d_in, c.h_in]) && l.ft3 >= vol && l.lb >= item.lb) {
        l.ft3 -= vol;
        l.lb -= item.lb;
        this.where.set(item.id, c.id);
        return c.id;
      }
    }
    return null;
  }

  take(item: KitItem): boolean {
    const cid = this.where.get(item.id);
    if (!cid) return false;
    const l = this.left.get(cid)!;
    l.ft3 += (item.dims_in[0] * item.dims_in[1] * item.dims_in[2]) / 1728;
    l.lb += item.lb;
    this.where.delete(item.id);
    return true;
  }

  find(itemId: string): string | undefined {
    return this.where.get(itemId);
  }
}

/** First-fit-decreasing stow of the vehicle's required kit; issues name every item that has nowhere to go. */
export function stowKit(id: string, items: KitItem[] = kitFor(id)): { placed: Record<string, string>; issues: string[] } {
  const st = new VehicleStorage(id);
  const placed: Record<string, string> = {};
  const issues: string[] = [];
  const vol = (i: KitItem) => i.dims_in[0] * i.dims_in[1] * i.dims_in[2];
  for (const it of [...items].sort((a, b) => vol(b) - vol(a))) {
    const c = st.put(it);
    if (c) placed[it.id] = c;
    else issues.push(`${id}: no compartment takes ${it.id} (${it.label})`);
  }
  return { placed, issues };
}

export function checkVehicle(id: string): string[] {
  const v = FULL[id];
  const issues = [...checkAccess(id), ...checkTread(id)];
  if (v.unit !== 'semitrailer') {
    issues.push(...stowKit(id).issues);
    if (!v.fuel?.type || v.fuel.type === 'none') issues.push(`${id}: powered vehicle without a fuel port`);
  }
  return issues;
}
