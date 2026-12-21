import fs from 'fs';
import path from 'path';
import { describe, it, expect, beforeEach } from 'vitest';
import {
  evaluateGarageAutoSensor,
  GARAGE_AUTO_OPEN_RADIUS_FT,
  GARAGE_DOOR_PANEL_NODE,
} from '../garageDoorRules';
import { useInteractiveAssetsStore } from '../../store/useInteractiveAssetsStore';

describe('Garage Door Styles & Rulesets (10ft Auto-Sensor, Wall Power Switch, Car Remote)', () => {
  beforeEach(() => {
    useInteractiveAssetsStore.getState().clearAll();
  });

  it('ships all 4 garage door style GLBs and the wall power switch GLB', () => {
    const publicDir = path.resolve(process.cwd(), 'public');
    for (const file of [
      'models/structural/arch_garage_door_classic.glb',
      'models/structural/arch_garage_door_carriage.glb',
      'models/structural/arch_garage_door_modern_glass.glb',
      'models/structural/arch_garage_door_roll.glb',
      'models/structural/arch_garage_switch_wall.glb',
    ]) {
      expect(fs.existsSync(path.join(publicDir, file))).toBe(true);
    }
  });

  it('auto-opens within 10 ft radius, holds open with hysteresis, and closes past 13.5 ft', () => {
    const items = [
      {
        uid: 'gd1',
        specId: 'arch_garage_door_classic',
        position: [0, 0, 0] as [number, number, number],
        partStates: {} as Record<string, boolean>,
      },
    ];

    // Outside 10 ft (12 ft away): stays closed
    const far = evaluateGarageAutoSensor(items, [0, 12], true, new Set());
    expect(far.toOpen).toEqual([]);

    // Approaching within 10 ft (9.5 ft away): auto-opens!
    expect(GARAGE_AUTO_OPEN_RADIUS_FT).toBe(10);
    const near = evaluateGarageAutoSensor(items, [0, 9.5], true, far.nextSensorOpenUids);
    expect(near.toOpen).toEqual(['gd1']);
    items[0].partStates[GARAGE_DOOR_PANEL_NODE] = true;

    // At 11.5 ft (inside hysteresis band): stays open, does not flicker
    const mid = evaluateGarageAutoSensor(items, [0, 11.5], true, near.nextSensorOpenUids);
    expect(mid.toClose).toEqual([]);

    // Past 13.5 ft (15 ft away): auto-closes cleanly
    const away = evaluateGarageAutoSensor(items, [0, 15], true, mid.nextSensorOpenUids);
    expect(away.toClose).toEqual(['gd1']);
  });

  it('toggles linked garage door via Wall Power Switch and In-Car Remote', () => {
    const store = useInteractiveAssetsStore.getState();
    const doorUid = store.placeAsset('arch_garage_door_modern_glass', [0, 0, 0], 0)!;
    const swUid = store.placeAsset('arch_garage_switch_wall', [6, 4, 1], 0)!;

    // 1. Wall Power Switch opens the linked garage door and illuminates its LED
    useInteractiveAssetsStore.getState().togglePart(swUid, 'Switch_LED_Emissive', 'Toggle Garage Power Switch');
    const afterSwitch = useInteractiveAssetsStore.getState().items;
    expect(afterSwitch.find((i) => i.uid === doorUid)?.partStates[GARAGE_DOOR_PANEL_NODE]).toBe(true);
    expect(afterSwitch.find((i) => i.uid === swUid)?.partStates['Switch_LED_Emissive']).toBe(true);

    // 2. In-Car Remote closes the garage door from 25 ft away
    const ok = useInteractiveAssetsStore.getState().triggerCarGarageRemote([0, 25]);
    expect(ok).toBe(true);
    expect(
      useInteractiveAssetsStore.getState().items.find((i) => i.uid === doorUid)?.partStates[GARAGE_DOOR_PANEL_NODE]
    ).toBe(false);

    // 3. Out of Car Remote range (60 ft away) returns false
    expect(useInteractiveAssetsStore.getState().triggerCarGarageRemote([0, 60])).toBe(false);
  });
});
