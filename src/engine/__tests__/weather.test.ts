import { describe, it, expect } from 'vitest';
import { getExposedLayers } from '../../store/useWeatherStore';
import { getDamageStage } from '../../data/weather';
import type { WallSegment } from '../../types/architecture';

function makeWall(overrides: Partial<WallSegment['layers']> = {}): WallSegment {
  return {
    id: 'w-ext',
    label: 'Exterior',
    start: [-10, 8],
    end: [10, 8],
    heightFt: 8,
    isExterior: true,
    isLoadBearing: true,
    interiorColor: '#fff',
    exteriorColor: '#8ba88e',
    sidingStyle: 'clapboard',
    openings: [],
    layers: {
      hasFraming: true,
      removedStudIndices: [],
      hasSheathing: false,
      hasInsulation: false,
      drywallPanels: [false, false, false, false, false],
      isMudded: false,
      isPrimed: false,
      hasBaseboard: false,
      hasExteriorSiding: false,
      ...overrides,
    },
  };
}

describe('weather exposure & damage rules', () => {
  it('protects every layer when a blue tarp is draped', () => {
    const bare = makeWall();
    expect(getExposedLayers(bare, false, true)).toEqual([]);
  });

  it('protects everything when roof is closed and siding is installed', () => {
    const sided = makeWall({ hasSheathing: true, hasExteriorSiding: true, hasInsulation: true });
    expect(getExposedLayers(sided, true, false)).toEqual([]);
  });

  it('exposes only sheathing when sheathing is installed without siding', () => {
    const sheathed = makeWall({ hasSheathing: true, hasInsulation: true, drywallPanels: [true] });
    expect(getExposedLayers(sheathed, true, false)).toEqual(['sheathing']);
  });

  it('exposes all installed layers when roof is open', () => {
    const openRoofWall = makeWall({ hasSheathing: true, hasInsulation: true, drywallPanels: [true] });
    expect(getExposedLayers(openRoofWall, false, false)).toEqual([
      'framing',
      'sheathing',
      'insulation',
      'drywall',
    ]);
  });

  it('classifies damage stages accurately', () => {
    expect(getDamageStage(100)).toBe('new');
    expect(getDamageStage(80)).toBe('weathered');
    expect(getDamageStage(50)).toBe('damaged');
    expect(getDamageStage(20)).toBe('failed');
  });
});
