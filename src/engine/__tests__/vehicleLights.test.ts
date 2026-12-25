import { describe, expect, it } from 'vitest';
import { VehicleLights } from '../vehicleLights';

const NODES = [
  'Lamp_Head_L', 'Lamp_Head_L_Housing', 'Lamp_Head_R_HighBeam', 'Lamp_Tail_Stop_Rear_L', 'Lamp_Turn_Rear_L', 'Lamp_Fog_L',
  'Lamp_Clearance_F_1', 'Lamp_SideMarker_Rear_L', 'Lightbar_Amber_Lenses', 'Lamp_Work_Rear_L', 'Lamp_Dome', 'Reflector_Rear_L',
];

describe('vehicle lights follow their switches', () => {
  it('maps lamp nodes to circuits (housings and reflectors excluded)', () => {
    const L = new VehicleLights(NODES);
    expect(L.lampCircuits.has('Lamp_Head_L_Housing')).toBe(false);
    expect(L.lampCircuits.has('Reflector_Rear_L')).toBe(false);
    expect(L.switchNames).toEqual(['Switch_Beacon', 'Switch_Dome', 'Switch_Fog', 'Switch_Hazard', 'Switch_Headlamp', 'Switch_Work']);
  });
  it('headlamp switch: park lights markers, head lights both', () => {
    const L = new VehicleLights(NODES);
    expect(L.isLit('Lamp_Clearance_F_1')).toBe(false);
    L.setSwitch('Switch_Headlamp', 'park');
    expect(L.isLit('Lamp_Clearance_F_1')).toBe(true);
    expect(L.isLit('Lamp_Head_L')).toBe(false);
    L.setSwitch('Switch_Headlamp', 'head');
    expect(L.isLit('Lamp_Head_L')).toBe(true);
    expect(L.isLit('Lamp_Head_R_HighBeam')).toBe(true);
  });
  it('brake lights the stop lamp; hazards flash; fog needs the markers on', () => {
    const L = new VehicleLights(NODES);
    L.setInput('brake', true);
    expect(L.isLit('Lamp_Tail_Stop_Rear_L')).toBe(true);
    L.setSwitch('Switch_Hazard', true);
    expect(L.isLit('Lamp_Turn_Rear_L', 0)).not.toBe(L.isLit('Lamp_Turn_Rear_L', 400));
    L.setSwitch('Switch_Fog', true);
    expect(L.isLit('Lamp_Fog_L')).toBe(false);
    L.setSwitch('Switch_Headlamp', 'park');
    expect(L.isLit('Lamp_Fog_L')).toBe(true);
  });
  it('dome lamp on its switch or when a door opens', () => {
    const L = new VehicleLights(NODES);
    L.setInput('door_open', true);
    expect(L.isLit('Lamp_Dome')).toBe(true);
  });
});
