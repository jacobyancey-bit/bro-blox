/**
 * Carry / inventory rules (assets/standards/carry_standards.json via src/data/lightCarryStandards.ts).
 *
 * No unlimited inventory: an avatar carries what real life allows.
 *  - 2 hands; worn slots BACK, HIP_BELT, HIP_FRONT, CROSSBODY, SHOULDER x2, HEAD_TOP, WRIST x2 (one item each).
 *  - Outfit pockets come from the garments worn (garment_pockets).
 *  - An item fits a container when its sorted bounding box fits the sorted interior and the packed volume stays
 *    under volume * packing efficiency; the container's load rating caps the mass inside.
 *  - Belts take attachments by length (inches) and PALS/MOLLE columns; clips need a clip spot; carabiners hang from
 *    D-rings.
 *  - All mass counts toward the wearer; over the comfortable share of body mass the avatar slows, past the max it
 *    cannot pick up more. Reaching into a backpack takes longer than a pocket or holster (access seconds).
 */
import { CARRY_STANDARDS } from '../data/lightCarryStandards';

const R = CARRY_STANDARDS.rules;

export type Slot = keyof typeof R.slots;

export interface Item {
  id: string;
  dimsIn: [number, number, number];    // bounding box, inches
  massKg: number;
  volumeL?: number;                    // defaults to the bbox volume
  mounts?: readonly string[];          // clip, lanyard, holster, molle_clip, hook, magnet, headband ...
}

export interface Container {
  id: string;
  kind: string;
  label: string;
  interiorIn?: [number, number, number];
  volumeL: number;
  loadKg: number;
  massKg: number;
  slot?: Slot;
  hands?: number;
  access: string;
  usableIn?: number;                   // belts: length available for attachments
  pals?: { cols: number; rows: number };
  palsUse?: { cols: number; rows: number };
  beltIn?: number;
  fitsDiaMm?: [number, number];
  maxLenMm?: number;
  dRings?: number;
  contents: Item[];
  attached: Container[];
}

const L_PER_IN3 = 0.0163871;

export function itemVolumeL(it: Item): number {
  return it.volumeL ?? it.dimsIn[0] * it.dimsIn[1] * it.dimsIn[2] * L_PER_IN3;
}

const sorted = (d: readonly number[]) => [...d].sort((a, b) => b - a);

/** Make an empty container from a carry product id or a pocket kind. */
export function makeContainer(id: string): Container {
  const p = (CARRY_STANDARDS.products as Record<string, any>)[id];
  const k = (CARRY_STANDARDS.pockets as Record<string, any>)[id];
  const s = p ?? k;
  if (!s) throw new Error(`unknown container ${id}`);
  return {
    id, kind: p ? p.kind : 'pocket', label: p ? p.label : id.replace(/_/g, ' '),
    interiorIn: s.interior_in ? [...s.interior_in] as [number, number, number] : undefined,
    volumeL: s.volume_l ?? 0, loadKg: s.load_kg ?? 0, massKg: (s.mass_g ?? 0) / 1000,
    slot: s.slot, hands: s.hands, access: s.access ?? 'pocket', usableIn: s.usable_in,
    pals: s.pals ? { ...s.pals } : undefined, palsUse: s.pals_use ? { ...s.pals_use } : undefined,
    beltIn: s.belt_in, fitsDiaMm: s.fits_dia_mm, maxLenMm: s.max_len_mm, dRings: s.d_rings,
    contents: [], attached: [],
  };
}

export function contentMass(c: Container): number {
  return c.contents.reduce((m, i) => m + i.massKg, 0) + c.attached.reduce((m, a) => m + a.massKg + contentMass(a), 0);
}

export function contentVolume(c: Container): number {
  return c.contents.reduce((v, i) => v + itemVolumeL(i), 0);
}

/** Why an item cannot go into a container, or null when it fits. */
export function whyNotFit(c: Container, it: Item): string | null {
  if (c.kind === 'holster') {
    const dia = sorted(it.dimsIn)[1] * 25.4;
    const len = sorted(it.dimsIn)[0] * 25.4;
    if (!c.fitsDiaMm || dia < c.fitsDiaMm[0] || dia > c.fitsDiaMm[1]) return `body ${dia.toFixed(0)} mm does not fit the holster`;
    if (c.maxLenMm && len > c.maxLenMm) return 'too long for the holster';
    if (c.contents.length) return 'holster already holds something';
    return null;
  }
  if (!c.interiorIn) return `${c.label} has no inside`;
  const a = sorted(it.dimsIn);
  const b = sorted(c.interiorIn);
  if (a.some((v, i) => v > b[i] + 1e-6)) return `${it.id} (${a.map((v) => v.toFixed(1)).join(' x ')} in) is too big for ${c.label}`;
  if (contentVolume(c) + itemVolumeL(it) > c.volumeL * R.packing_eff + 1e-9) return `${c.label} is full`;
  if (contentMass(c) + it.massKg > c.loadKg + 1e-9) return `${c.label} cannot hold that much weight`;
  return null;
}

export function put(c: Container, it: Item): boolean {
  if (whyNotFit(c, it)) return false;
  c.contents.push(it);
  return true;
}

/** Why an attachment (pouch, holster, clip) cannot go on a belt / pack, or null. */
export function whyNotAttach(host: Container, part: Container): string | null {
  if (part.palsUse) {
    if (host.pals) {
      const used = host.attached.reduce((n, a) => n + (a.palsUse?.cols ?? 0), 0);
      if (part.palsUse.rows > Math.max(host.pals.rows, 1) && host.kind !== 'belt') return 'not enough PALS rows';
      if (used + part.palsUse.cols > host.pals.cols) return 'no free PALS columns';
      return null;
    }
  }
  if (host.kind === 'belt') {
    const used = host.attached.reduce((n, a) => n + (a.beltIn ?? 1), 0);
    if (used + (part.beltIn ?? 1) > (host.usableIn ?? 0)) return 'no room left on the belt';
    return null;
  }
  if (part.kind === 'clip') {
    const rings = host.dRings ?? 0;
    const used = host.attached.filter((a) => a.kind === 'clip').length;
    return used < rings ? null : `${host.label} has no free D-ring`;
  }
  return `${part.label} cannot attach to ${host.label}`;
}

export function attach(host: Container, part: Container): boolean {
  if (whyNotAttach(host, part)) return false;
  host.attached.push(part);
  return true;
}

export interface Loadout {
  bodyMassKg: number;
  hands: (Item | Container | null)[];
  worn: Partial<Record<Slot, Container[]>>;
  pockets: Container[];
}

export function newLoadout(garments: string[] = [], bodyMassKg: number = R.body_mass_kg_default): Loadout {
  const gp = CARRY_STANDARDS.garment_pockets as Record<string, readonly string[]>;
  return { bodyMassKg, hands: [null, null], worn: {}, pockets: garments.flatMap((g) => (gp[g] ?? []).map((k) => makeContainer(k))) };
}

/** Wear a container in its slot (backpack on BACK, belt on HIP_BELT ...). Hand-carried ones go in free hands. */
export function wear(lo: Loadout, c: Container): string | null {
  const slot = c.slot;
  if (!slot || slot === 'HAND') {
    const need = c.hands ?? 1;
    const free = lo.hands.map((h, i) => (h ? -1 : i)).filter((i) => i >= 0);
    if (free.length < need) return `needs ${need} free hand${need > 1 ? 's' : ''}`;
    free.slice(0, need).forEach((i) => (lo.hands[i] = c));
    return checkLoad(lo, c.massKg + contentMass(c));
  }
  const cap = (R.slots as Record<string, number>)[slot] ?? 1;
  const have = lo.worn[slot] ?? [];
  if (have.length >= cap) return `${slot} is already used`;
  const err = checkLoad(lo, c.massKg + contentMass(c));
  if (err) return err;
  lo.worn[slot] = [...have, c];
  return null;
}

export function carriedMass(lo: Loadout): number {
  const cont = (c: Container) => c.massKg + contentMass(c);
  let m = 0;
  const seen = new Set<unknown>();
  for (const h of lo.hands) {
    if (!h || seen.has(h)) continue;
    seen.add(h);
    m += 'contents' in h ? cont(h) : h.massKg;
  }
  for (const list of Object.values(lo.worn)) for (const c of list ?? []) m += cont(c);
  for (const p of lo.pockets) m += contentMass(p);
  return m;
}

function checkLoad(lo: Loadout, addKg: number): string | null {
  return carriedMass(lo) + addKg > lo.bodyMassKg * R.load_limit_pct_body.max ? 'too heavy to carry any more' : null;
}

/** Walk speed multiplier from the carried mass share (comfortable / heavy / max). */
export function speedFactor(lo: Loadout): { factor: number; canRun: boolean } {
  const share = carriedMass(lo) / lo.bodyMassKg;
  const L = R.load_limit_pct_body;
  if (share <= L.comfortable) return { factor: 1, canRun: true };
  if (share <= L.heavy) return { factor: 0.85, canRun: true };
  return { factor: 0.65, canRun: false };
}

/** Seconds to get an item out, by where it is carried. */
export function accessSeconds(where: string): number {
  return (R.access_s as Record<string, number>)[where] ?? 2;
}

/** Find the quickest-to-reach place an item fits, across pockets, worn containers and their attachments. */
export function bestPlace(lo: Loadout, it: Item): Container | null {
  const all: Container[] = [...lo.pockets];
  for (const list of Object.values(lo.worn)) for (const c of list ?? []) all.push(c, ...c.attached);
  for (const h of lo.hands) if (h && 'contents' in h) all.push(h);
  const ok = all.filter((c) => !whyNotFit(c, it));
  ok.sort((a, b) => accessSeconds(a.access) - accessSeconds(b.access));
  return ok[0] ?? null;
}
