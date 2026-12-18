import { describe, it, expect } from 'vitest';
import { computeDrivewaySnap, computeObjectSnap } from '../snapEngine';
import { TOWN_LAYOUT } from '../../data/townLayout';

describe('snapEngine (3x Home Lot aligned)', () => {
  it('snaps driveway flush to Maple Street north curb', () => {
    const lengthFt = 22;
    const targetZ = TOWN_LAYOUT.MAPLE_ST.northCurbZ - lengthFt / 2; // 34 - 11 = 23
    const res = computeDrivewaySnap(24.4, targetZ + 1.1, 14, lengthFt, 0);
    expect(res.snapped).toBe(true);
    expect(res.z).toBeCloseTo(targetZ, 3);
    expect(res.x).toBe(TOWN_LAYOUT.DRIVEWAY_DEFAULT.x);
    expect(res.snapLabel).toContain('Maple St Curb');
  });

  it('snaps driveway flush to front sidewalk inner edge', () => {
    const lengthFt = 22;
    const targetZ = TOWN_LAYOUT.SIDEWALK.innerEdgeZ - lengthFt / 2; // 29.5 - 11 = 18.5
    const res = computeDrivewaySnap(10, targetZ - 0.8, 14, lengthFt, 0);
    expect(res.snapped).toBe(true);
    expect(res.z).toBeCloseTo(targetZ, 3);
    expect(res.snapLabel).toContain('Front Sidewalk');
  });

  it('snaps picket fences end-to-end (6ft segments)', () => {
    const res = computeObjectSnap(
      'picketfence',
      6.4,
      10.2,
      0,
      [{ id: 'f1', type: 'picketfence', position: [0, 0, 10], rotationY: 0, color: '#fff' }]
    );
    expect(res.snapped).toBe(true);
    expect(res.x).toBeCloseTo(6, 3);
    expect(res.z).toBeCloseTo(10, 3);
  });

  it('snaps stone walkway cleanly to front sidewalk inner edge centered with door', () => {
    const res = computeObjectSnap('walkway', 0.4, TOWN_LAYOUT.SIDEWALK.innerEdgeZ - 3.2, 0, []);
    expect(res.snapped).toBe(true);
    expect(res.x).toBe(0);
    expect(res.z).toBeCloseTo(TOWN_LAYOUT.SIDEWALK.innerEdgeZ - 3.0, 3);
  });
});
