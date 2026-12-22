/**
 * UTILITY CODE (game side) - the same checks as scripts/utility_code.py, read from the generated
 * src/data/utilityStandards.ts (SSOT: assets/standards/utility_standards.json).
 *
 * The utility crew installs poles, transformers, service drops, URD cable and water / sewer / gas mains; an install
 * only counts once checkInstall() returns no issues. Values: NEC 310.16 / 240.4 / 230.24 / 300.5, NESC 232,
 * Ten States separations and sewer slopes, 49 CFR 192 cover, APWA colours.
 */
import { UTILITY_STANDARDS as U } from '../data/utilityStandards';

type Metal = 'cu' | 'al';
type Row = readonly [number, number, number];
const C = U.conductors;
const LIM = U.limits;

export const STD_OCPD = [15, 20, 25, 30, 35, 40, 45, 50, 60, 70, 80, 90, 100, 110, 125, 150, 175, 200, 225, 250, 300, 350, 400,
  450, 500, 600, 700, 800];

const amps = (metal: Metal) => C.ampacity[metal] as unknown as Record<string, Row | undefined>;
const smallCap = (metal: Metal, size: string) =>
  (C.small_conductor_max_ocpd[metal] as unknown as Record<string, number | undefined>)[size];

/** NEC 310.16 column for the insulation rating, never above the 75 C terminal column, capped by 240.4(D). */
export function ampacity(size: string, metal: Metal, tempC: 60 | 75 | 90 = 75): number {
  const row = amps(metal)[size];
  if (!row) throw new Error(`no ${metal} ampacity for ${size}`);
  const col = tempC === 60 ? 0 : tempC === 75 ? 1 : 2;
  const a = Math.min(row[col], row[1]);
  const cap = smallCap(metal, size);
  return cap ? Math.min(a, cap) : a;
}

/** NEC 240.4(B): next standard breaker size up (<= 800 A), except the 240.4(D) small conductors. */
export function nextStandardOcpd(amp: number, size: string, metal: Metal): number {
  if (smallCap(metal, size)) return amp;
  return amp <= 800 ? STD_OCPD.find((o) => o >= amp) ?? amp : amp;
}

export function vdropPct(size: string, metal: Metal, a: number, oneWayFt: number, volts: number, phases = 1): number {
  const k = C.k_vd[metal];
  const cmil = (C.cmil as Record<string, number>)[size];
  return (100 * (phases === 1 ? 2 : Math.sqrt(3)) * k * a * oneWayFt) / cmil / volts;
}

export function minConductor(a: number, oneWayFt: number, volts: number, metal: Metal = 'cu', vd: number = LIM.vd_branch_pct): string | null {
  for (const s of C.sizes) {
    if (!amps(metal)[s]) continue;
    if (ampacity(s, metal) >= a && vdropPct(s, metal, a, oneWayFt, volts) <= vd) return s;
  }
  return null;
}

export type Area = 'pedestrian' | 'residential_driveway' | 'street_truck' | 'roof';
export type Install =
  | { id: string; kind: 'branch' | 'feeder' | 'urd'; type?: keyof typeof C.types; metal?: Metal; size: string; load_a: number; ocpd_a?: number; length_ft: number; volts?: number; cover_in?: number }
  | { id: string; kind: 'service_drop'; over: Area; low_point_ft: number }
  | { id: string; kind: 'primary_span'; over: Exclude<Area, 'roof'>; low_point_ft: number }
  | { id: string; kind: 'transformer'; product: keyof typeof U.transformers; homes?: number; home_type?: keyof typeof U.home_demand_kva; diversity?: number; demand_kva?: number }
  | { id: string; kind: 'pole'; product: keyof typeof U.poles; setting_depth_ft: number }
  | { id: string; kind: 'water_main' | 'gas_main' | 'gas_service'; cover_in: number; in_street?: boolean; system?: string; color?: string }
  | { id: string; kind: 'sewer_main'; nominal_in: number; slope_pct: number; manhole_spacing_ft?: number; cover_in: number; system?: string; color?: string };

const cover = (id: string, got: number | undefined, key: keyof typeof LIM.cover_in): string[] => {
  const need = LIM.cover_in[key];
  return got !== undefined && got >= need ? [] : [`${id}: cover ${got} in < ${need} in (${key})`];
};

export function checkInstall(it: Install): string[] {
  const out: string[] = [];
  switch (it.kind) {
    case 'branch':
    case 'feeder':
    case 'urd': {
      const t = it.type ? C.types[it.type] : undefined;
      const metal = (t?.metal ?? it.metal ?? 'cu') as Metal;
      const amp = ampacity(it.size, metal, (t?.temp_c ?? 75) as 60 | 75 | 90);
      if (it.load_a > amp) out.push(`${it.id}: ${it.size} ${metal} carries ${amp} A < load ${it.load_a} A (NEC 310.16)`);
      if (it.ocpd_a && it.ocpd_a > amp && it.ocpd_a > nextStandardOcpd(amp, it.size, metal))
        out.push(`${it.id}: breaker ${it.ocpd_a} A > conductor ${amp} A (NEC 240.4)`);
      const vd = vdropPct(it.size, metal, it.load_a, it.length_ft, it.volts ?? 240);
      if (vd > LIM.vd_branch_pct) out.push(`${it.id}: voltage drop ${vd.toFixed(1)}% > ${LIM.vd_branch_pct}%`);
      if (it.kind === 'urd') out.push(...cover(it.id, it.cover_in, (it.volts ?? 240) > 600 ? 'urd_primary' : 'urd_secondary'));
      break;
    }
    case 'service_drop': {
      const need = LIM.service_drop_clear_ft[it.over];
      if (it.low_point_ft < need) out.push(`${it.id}: service drop ${it.low_point_ft} ft over ${it.over} < ${need} ft (NEC 230.24)`);
      break;
    }
    case 'primary_span': {
      const need = LIM.primary_clear_ft[it.over];
      if (it.low_point_ft < need) out.push(`${it.id}: primary ${it.low_point_ft} ft over ${it.over} < ${need} ft (NESC 232)`);
      break;
    }
    case 'transformer': {
      const x = U.transformers[it.product];
      const demand = it.demand_kva ?? (it.homes ?? 0) * U.home_demand_kva[it.home_type ?? 'typical'] * (it.diversity ?? 0.6);
      const pct = (100 * demand) / x.kva;
      if (pct > LIM.transformer_load_pct_max) out.push(`${it.id}: transformer ${x.kva} kVA loaded ${pct.toFixed(0)}% > ${LIM.transformer_load_pct_max}%`);
      break;
    }
    case 'pole': {
      const p = U.poles[it.product];
      const need = p.length_ft * LIM.pole_setting_depth.fraction + LIM.pole_setting_depth.plus_ft;
      if (it.setting_depth_ft < need) out.push(`${it.id}: pole set ${it.setting_depth_ft} ft < ${need.toFixed(1)} ft`);
      break;
    }
    case 'water_main':
      out.push(...cover(it.id, it.cover_in, 'water_main'));
      break;
    case 'gas_main':
      out.push(...cover(it.id, it.cover_in, 'gas_main'));
      break;
    case 'gas_service':
      out.push(...cover(it.id, it.cover_in, it.in_street ? 'gas_service_street' : 'gas_service_private'));
      break;
    case 'sewer_main': {
      const s = LIM.sewer;
      if (it.nominal_in < s.min_main_in) out.push(`${it.id}: sewer main ${it.nominal_in} in < ${s.min_main_in} in`);
      const need = (s.min_slope_pct as Record<string, number>)[String(it.nominal_in)] ?? 0.2;
      if (it.slope_pct < need) out.push(`${it.id}: sewer slope ${it.slope_pct}% < ${need}%`);
      if ((it.manhole_spacing_ft ?? 0) > s.max_manhole_spacing_ft) out.push(`${it.id}: manholes ${it.manhole_spacing_ft} ft apart > ${s.max_manhole_spacing_ft} ft`);
      out.push(...cover(it.id, it.cover_in, 'sewer_min'));
      break;
    }
  }
  if ('color' in it && it.color && it.system && it.color !== it.system) out.push(`${it.id}: marked ${it.color} but carries ${it.system} (APWA)`);
  return out;
}

/** Ten States: water mains 10 ft horizontal from sewers, or water at least 18 in above the sewer crown. */
export function waterSewerSeparation(horizFt: number, waterAboveSewerIn: number | null): string | null {
  const S = LIM.water_sewer_sep;
  if (horizFt >= S.horizontal_ft) return null;
  if (waterAboveSewerIn !== null && waterAboveSewerIn >= S.vertical_in) return null;
  return `water main ${horizFt.toFixed(1)} ft from sewer (needs ${S.horizontal_ft} ft, or ${S.vertical_in} in above)`;
}

/** Smallest standard transformer that carries the homes at <= 100% (installers pick this). */
export function sizeTransformer(kind: keyof typeof U.kva_ratings, homes: number, homeType: keyof typeof U.home_demand_kva = 'typical', diversity = 0.6): number | null {
  const demand = homes * U.home_demand_kva[homeType] * diversity;
  return (U.kva_ratings[kind] as readonly number[]).find((k) => k >= demand) ?? null;
}
