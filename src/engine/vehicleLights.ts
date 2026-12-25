/**
 * Vehicle lights (game side): every lamp on a built vehicle belongs to a circuit in transport_standards.light_circuits
 * (lamp nodes matched by name), and circuits are driven by the cab switches (Switch_* nodes) or vehicle inputs
 * (brake pedal, engine running, door open). The plant's lamp inspection (scripts/lamp_audit.py) guarantees every
 * powered lamp is on a circuit whose switch exists, so this controller can light any fleet vehicle by node name.
 *
 *   const L = new VehicleLights(nodeNames);
 *   L.setSwitch('Switch_Headlamp', 'head'); L.setInput('brake', true);
 *   L.isLit('Lamp_Tail_Stop_Rear_L', tMs)  // -> true
 */
import { TRANSPORT_STANDARDS as T } from '../data/transportStandards';

export interface Circuit {
  match: string; switch?: string; positions?: readonly string[]; input?: string; flash_hz?: number;
  requires?: string; engine?: boolean; door_open?: boolean;
}
const CIRCUITS = (T as unknown as { light_circuits: Record<string, Circuit> }).light_circuits;

export type SwitchValue = boolean | string;

export class VehicleLights {
  private switches = new Map<string, SwitchValue>();
  private inputs = new Map<string, boolean>();
  /** lamp node name -> circuit ids it belongs to */
  readonly lampCircuits = new Map<string, string[]>();

  constructor(nodeNames: readonly string[]) {
    for (const n of nodeNames) {
      if (!/^Lamp_|^Lightbar_.*Lenses$/i.test(n) || /_Housing$|_Bezel$|_Bases?$/i.test(n)) continue;
      const ids = Object.entries(CIRCUITS).filter(([, c]) => new RegExp(c.match, 'i').test(n)).map(([id]) => id);
      if (ids.length) this.lampCircuits.set(n, ids);
    }
  }

  /** Switches the vehicle actually has (from its circuits), for the cab UI. */
  get switchNames(): string[] {
    const s = new Set<string>();
    for (const ids of this.lampCircuits.values()) for (const id of ids) if (CIRCUITS[id].switch) s.add(CIRCUITS[id].switch!);
    return [...s].sort();
  }

  setSwitch(name: string, value: SwitchValue): void {
    this.switches.set(name, value);
  }

  setInput(name: 'brake' | 'engine' | 'door_open' | string, on: boolean): void {
    this.inputs.set(name, on);
  }

  circuitOn(id: string, tMs = 0): boolean {
    const c = CIRCUITS[id];
    if (!c) return false;
    let on = false;
    if (c.switch) {
      const v = this.switches.get(c.switch);
      on = c.positions ? typeof v === 'string' && c.positions.includes(v) : v === true;
    }
    if (c.input && this.inputs.get(c.input)) on = true;
    if (c.engine && this.inputs.get('engine')) on = true;
    if (c.door_open && this.inputs.get('door_open')) on = true;
    if (on && c.requires && !this.circuitOn(c.requires, tMs)) on = false;
    if (on && c.flash_hz) on = Math.floor((tMs / 1000) * c.flash_hz * 2) % 2 === 0;
    return on;
  }

  isLit(node: string, tMs = 0): boolean {
    return (this.lampCircuits.get(node) ?? []).some((id) => this.circuitOn(id, tMs));
  }
}
