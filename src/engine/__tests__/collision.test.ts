import { describe, it, expect } from 'vitest';
import { resolvePlayerWallCollision } from '../collision';
import { TOWN_LAYOUT } from '../../data/townLayout';
import type { WallSegment } from '../../types/architecture';

const sampleWall: WallSegment = {
  id: 'w1',
  label: 'Test Wall',
  start: [-10, 0],
  end: [10, 0],
  heightFt: 8,
  isExterior: true,
  isLoadBearing: true,
  interiorColor: '#fff',
  exteriorColor: '#8ba88e',
  sidingStyle: 'clapboard',
  openings: [
    { id: 'd1', type: 'door', offsetFt: 8.5, widthFt: 3, heightFt: 6.8, sillHeightFt: 0, hasHeader: true },
  ],
  layers: {
    hasFraming: true,
    removedStudIndices: [],
    hasSheathing: true,
    hasInsulation: false,
    drywallPanels: [true, true, true, true, true],
    isMudded: false,
    isPrimed: false,
    hasBaseboard: false,
    hasExteriorSiding: true,
  },
};

describe('collision engine', () => {
  it('blocks player from walking through solid wall segment', () => {
    const res = resolvePlayerWallCollision(-5, 0.2, 0.85, [sampleWall], {});
    expect(res.z).toBeGreaterThanOrEqual(1.05);
  });

  it('allows player to walk through an open doorway', () => {
    const res = resolvePlayerWallCollision(0, 0.1, 0.85, [sampleWall], {});
    expect(res.z).toBeCloseTo(0.1, 3);
  });

  it('blocks player when the doorway is closed', () => {
    const res = resolvePlayerWallCollision(0, 0.1, 0.85, [sampleWall], { d1: true });
    expect(res.z).toBeGreaterThanOrEqual(1.05);
  });

  it('blocks player from walking through the 3x lot cedar perimeter fence', () => {
    const res = resolvePlayerWallCollision(0, TOWN_LAYOUT.LOT_FENCE.backZ + 0.2, 0.85, [], {});
    expect(res.z).toBeGreaterThanOrEqual(TOWN_LAYOUT.LOT_FENCE.backZ + 1.15);
  });

  it('allows walking out to the Farmstead Meadow without premature clamp', () => {
    const res = resolvePlayerWallCollision(105, 72, 0.85, [], {});
    expect(res.x).toBe(105);
    expect(res.z).toBe(72);
  });
});
