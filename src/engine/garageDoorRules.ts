/**
 * Pure Garage Door Ruleset Engine for Hearth & Beam:
 *  1. 10 ft Auto-Open Proximity Sensor (opens when driving/approaching within 10 ft, closes cleanly past 13.5 ft)
 *  2. Wall Power Switch Linking (clicking/pressing E on a wall switch toggles linked garage door(s) within 24 ft)
 *  3. In-Car Remote Opener (toggles nearest garage door(s) within 36 ft from inside the car or HUD)
 */

export const GARAGE_DOOR_PANEL_NODE = 'Garage_Door_Panel';
export const GARAGE_AUTO_OPEN_RADIUS_FT = 10.0;
export const GARAGE_AUTO_CLOSE_RADIUS_FT = 13.5;
export const GARAGE_WALL_SWITCH_RANGE_FT = 24.0;
export const GARAGE_CAR_REMOTE_RANGE_FT = 36.0;

export const GARAGE_DOOR_SPEC_IDS = new Set([
  'arch_garage_door_classic',
  'arch_garage_door_carriage',
  'arch_garage_door_modern_glass',
  'arch_garage_door_roll',
]);

export const GARAGE_SWITCH_SPEC_IDS = new Set([
  'arch_garage_switch_wall',
]);

export interface GarageItemLite {
  uid: string;
  specId: string;
  position: [number, number, number];
  partStates: Record<string, boolean>;
}

export function isGarageDoorSpecId(specId: string): boolean {
  return GARAGE_DOOR_SPEC_IDS.has(specId);
}

export function isGarageWallSwitchSpecId(specId: string): boolean {
  return GARAGE_SWITCH_SPEC_IDS.has(specId);
}

/** Find all placed garage doors within `maxDistFt` of `originXZ`, sorted nearest-first. */
export function findGarageDoorsInRange<T extends GarageItemLite>(
  items: readonly T[],
  originXZ: [number, number],
  maxDistFt: number
): { item: T; distFt: number }[] {
  const hits: { item: T; distFt: number }[] = [];
  for (const item of items) {
    if (!isGarageDoorSpecId(item.specId)) continue;
    const distFt = Math.hypot(item.position[0] - originXZ[0], item.position[2] - originXZ[1]);
    if (distFt <= maxDistFt) {
      hits.push({ item, distFt });
    }
  }
  hits.sort((a, b) => a.distFt - b.distFt);
  return hits;
}

export interface GarageAutoSensorResult {
  toOpen: string[];
  toClose: string[];
  nextSensorOpenUids: Set<string>;
}

/**
 * Evaluates the 10 ft drive-up proximity sensor for all placed garage doors.
 * Uses hysteresis (open <= 10 ft, auto-close > 13.5 ft) so doors never jitter at the boundary.
 */
export function evaluateGarageAutoSensor(
  items: readonly GarageItemLite[],
  approacherXZ: [number, number],
  sensorActive: boolean,
  prevSensorOpenUids: ReadonlySet<string>
): GarageAutoSensorResult {
  const toOpen: string[] = [];
  const toClose: string[] = [];
  const nextSensorOpenUids = new Set<string>(prevSensorOpenUids);

  if (!sensorActive) {
    return { toOpen, toClose, nextSensorOpenUids };
  }

  for (const item of items) {
    if (!isGarageDoorSpecId(item.specId)) continue;
    const dist = Math.hypot(item.position[0] - approacherXZ[0], item.position[2] - approacherXZ[1]);
    const isOpen = !!item.partStates[GARAGE_DOOR_PANEL_NODE];

    if (dist <= GARAGE_AUTO_OPEN_RADIUS_FT) {
      if (!isOpen) {
        toOpen.push(item.uid);
        nextSensorOpenUids.add(item.uid);
      }
    } else if (dist > GARAGE_AUTO_CLOSE_RADIUS_FT && prevSensorOpenUids.has(item.uid)) {
      if (isOpen) {
        toClose.push(item.uid);
      }
      nextSensorOpenUids.delete(item.uid);
    }
  }

  return { toOpen, toClose, nextSensorOpenUids };
}
