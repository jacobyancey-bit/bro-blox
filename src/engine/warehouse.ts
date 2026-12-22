/**
 * WAREHOUSE (game side) - the same slotting + safety rules as scripts/warehouse_code.py, read from the generated
 * src/data/warehouseStandards.ts (SSOT: assets/standards/warehouse_standards.json). Forklift lift heights and aisle
 * widths come from dockStandards (the same trucks the dock procedures use).
 *
 *  storageClass(dims, lb)   bin / shelf / pallet / long / floor / yard / hangar (first class that fits)
 *  unitLoad(dims, lb, cls)  units per stock unit (bin, shelf, pallet) + its weight and height
 *  checkRackLevel(...)      beam pair plaque rating, pallet racked rating, 6 in lift-off, NFPA 13 sprinkler clearance
 *  checkAisle(truck, ...)   right-angle stacking aisle + 12 in, top beam within the truck's lift
 *  Warehouse                live inventory: put() finds the first legal slot (heavy loads low), take() frees it,
 *                           every slot change re-checks the rules, so the game can never stack illegally
 */
import { WAREHOUSE_STANDARDS as W } from '../data/warehouseStandards';
import { DOCK_STANDARDS as D } from '../data/dockStandards';

type Dims = [number, number, number];
export type StorageClass = 'bin' | 'shelf' | 'pallet' | 'long' | 'floor' | 'yard' | 'hangar' | 'site' | 'oversize';
interface ClassRow { id: string; max_in: readonly number[]; max_lb: number; store: string }
interface Bin { l_in: number; w_in: number; h_in: number; lb: number }
export interface UnitLoad { units: number; lb: number; h_in: number; holder: string | null }
export interface Slot { loc: string; cls: StorageClass; item: string; load: UnitLoad }

const CL = W.clearance;
const P = W.pallet;
const RACK = W.rack;
const SH = W.shelving;
const CLASSES = W.slotting.classes as unknown as ClassRow[];
const BINS = W.bins as unknown as Record<string, Bin>;
const BEAMS = RACK.beams as unknown as Record<string, { face_in: number; pair_lb: number }>;
const TRUCKS = D.forklifts as unknown as Record<string, { ra_aisle_in: number; lift_in: number }>;
const sprinklerIn = () => (CL.sprinkler_in as unknown as Record<string, number>)[W.building.sprinkler];
export const sprinklerLimitIn = () => W.building.clear_height_in - W.building.deflector_below_roof_in - sprinklerIn();

export function storageClass(dims: Dims, lb: number): StorageClass {
  const d = [...dims].sort((a, b) => b - a);
  for (const c of CLASSES) {
    const m = [...c.max_in].sort((a, b) => b - a);
    if (d.every((v, i) => v <= m[i]) && lb <= c.max_lb) return c.id as StorageClass;
  }
  return 'oversize';
}

export function unitLoad(dims: Dims, lb: number, cls: StorageClass): UnitLoad {
  const [l, w, h] = [...dims].sort((a, b) => b - a);
  if (cls === 'bin') {
    const entry = Object.entries(BINS).find(([, b]) => l <= b.l_in && w <= b.w_in && h <= b.h_in) ?? ['wh_bin_large', BINS.wh_bin_large];
    const b = entry[1];
    const n = Math.max(1, Math.min(Math.floor(b.lb / Math.max(lb, 0.01)), Math.floor(b.l_in / l) * Math.floor(b.w_in / w) * Math.floor(b.h_in / h)));
    return { units: n, lb: n * lb, h_in: b.h_in, holder: entry[0] };
  }
  if (cls === 'shelf') {
    const n = Math.max(1, Math.min(Math.floor(SH.shelf_lb / 4 / Math.max(lb, 0.01)), 1 + Math.floor(SH.w_in / 4 / l)));
    return { units: n, lb: n * lb, h_in: h, holder: SH.id };
  }
  if (cls === 'pallet') {
    const perLayer = Math.max(1, Math.floor(P.l_in / l) * Math.floor(P.w_in / w));
    const layers = Math.max(1, Math.floor(60 / h));
    const n = Math.max(1, Math.min(perLayer * layers, Math.floor((P.racked_lb - P.tare_lb) / Math.max(lb, 0.01))));
    return { units: n, lb: n * lb + P.tare_lb, h_in: Math.ceil(n / perLayer) * h + P.h_in, holder: P.id };
  }
  return { units: 1, lb, h_in: h, holder: null };
}

/** gapIn = clear opening above this level (beam top -> next beam underside). beam null = floor level. */
export function checkRackLevel(beam: string | null, loadsLb: number[], loadHIn: number, gapIn: number, topLevel = false, levelBeamIn = 0): string[] {
  const issues: string[] = [];
  const sum = loadsLb.reduce((s, x) => s + x, 0);
  if (beam && sum > BEAMS[beam].pair_lb + 0.5) issues.push(`beam pair ${beam} in: ${Math.round(sum)} lb > ${BEAMS[beam].pair_lb} lb plaque rating`);
  if (loadsLb.some((x) => x > P.racked_lb + 0.5)) issues.push(`pallet over its ${P.racked_lb} lb racked rating`);
  if (loadHIn + CL.lift_off_in > gapIn + 1e-6) issues.push(`load ${Math.round(loadHIn)} in + ${CL.lift_off_in} in lift-off > ${Math.round(gapIn)} in opening`);
  if (topLevel && levelBeamIn + loadHIn > sprinklerLimitIn() + 1e-6) issues.push(`top load breaks the ${sprinklerIn()} in sprinkler clearance (NFPA 13)`);
  return issues;
}

export function checkAisle(truck: string, aisleIn: number, topBeamIn: number): string[] {
  const t = TRUCKS[truck];
  const issues: string[] = [];
  const need = t.ra_aisle_in + CL.aisle_operating_in;
  if (aisleIn < need) issues.push(`aisle ${aisleIn} in < ${need} in for ${truck}`);
  if (topBeamIn > t.lift_in) issues.push(`top beam ${topBeamIn} in is above ${truck}'s ${t.lift_in} in lift`);
  return issues;
}

export function levelTops(uprightH: number): number[] {
  const out = [0];
  for (let z = RACK.first_beam_in; z <= uprightH && z + 30 <= sprinklerLimitIn(); z += RACK.level_pitch_in) out.push(z);
  return out;
}

/** Live warehouse inventory: racks (rows x bays x levels x 2 positions), shelving units, cantilever, floor, yard. */
export class Warehouse {
  readonly tops: number[];
  readonly slots = new Map<string, Slot>();
  private readonly rackLoads = new Map<string, number[]>();

  constructor(readonly opts: { rows: number; bays: number; beam: '96' | '108' | '144'; uprightH: number; truck: string; aisleIn: number;
    shelvingUnits: number; floorSpots: number; yardSpots: number }) {
    this.tops = levelTops(opts.uprightH);
    const errs = checkAisle(opts.truck, opts.aisleIn, this.tops[this.tops.length - 1]);
    if (errs.length) throw new Error(`illegal layout: ${errs.join('; ')}`);
  }

  private gap(lev: number) {
    return lev + 1 < this.tops.length ? this.tops[lev + 1] - this.tops[lev] - BEAMS[this.opts.beam].face_in : W.building.clear_height_in - this.tops[lev];
  }

  /** Stock one product (dims in inches, unit weight lb): returns the slot or the reason it cannot be stocked. */
  put(item: string, dims: Dims, lb: number): Slot | { error: string } {
    const cls = storageClass(dims, lb);
    const load = unitLoad(dims, lb, cls);
    const take = (loc: string): Slot => { const s = { loc, cls, item, load }; this.slots.set(loc, s); return s; };
    if (cls === 'pallet') {
      const levels = this.tops.length;
      for (let lev = 0; lev < levels; lev++) {
        if (load.lb >= W.slotting.heavy_low_lb && lev > 1) break;              // heavy loads stay low
        for (let row = 0; row < this.opts.rows; row++) {
          for (let bay = 0; bay < this.opts.bays; bay++) {
            const key = `R${String(row + 1).padStart(2, '0')}-B${String(bay + 1).padStart(2, '0')}-L${lev + 1}`;
            const cur = this.rackLoads.get(key) ?? [];
            if (cur.length >= 2) continue;
            if (checkRackLevel(lev ? this.opts.beam : null, [...cur, load.lb], load.h_in, this.gap(lev), lev === levels - 1, this.tops[lev]).length) continue;
            for (const pos of [1, 2]) {
              const loc = `${key}-P${pos}`;
              if (!this.slots.has(loc)) { this.rackLoads.set(key, [...cur, load.lb]); return take(loc); }
            }
          }
        }
      }
      return { error: `${item}: no legal rack position (capacity, clearance or heavy-low rule)` };
    }
    const prefix = { bin: 'S', shelf: 'S', long: 'C', floor: 'F', yard: 'Y', hangar: 'H' }[cls as string];
    if (!prefix) return { error: `${item}: ${dims.join(' x ')} in / ${lb} lb fits no storage class` };
    const limit = cls === 'bin' || cls === 'shelf' ? this.opts.shelvingUnits * SH.shelves : cls === 'floor' || cls === 'long' ? this.opts.floorSpots : this.opts.yardSpots;
    for (let i = 0; i < limit; i++) {
      const loc = cls === 'bin' || cls === 'shelf'
        ? `S-U${String(Math.floor(i / SH.shelves) + 1).padStart(2, '0')}-SH${(i % SH.shelves) + 1}` : `${prefix}${String(i + 1).padStart(3, '0')}`;
      if (!this.slots.has(loc)) return take(loc);
    }
    return { error: `${item}: ${cls} storage is full` };
  }

  take(loc: string): Slot | undefined {
    const s = this.slots.get(loc);
    if (!s) return undefined;
    this.slots.delete(loc);
    if (s.cls === 'pallet') {
      const key = loc.replace(/-P\d$/, '');
      const cur = [...(this.rackLoads.get(key) ?? [])];
      cur.splice(cur.indexOf(s.load.lb), 1);
      this.rackLoads.set(key, cur);
    }
    return s;
  }

  find(item: string): Slot[] { return [...this.slots.values()].filter((s) => s.item === item); }
}
