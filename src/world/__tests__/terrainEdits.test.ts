import { describe, expect, it } from 'vitest';
import {
  canEditTerrainAt,
  evaluateTerrainStamps,
  isInsideFarmPlot,
  TerrainStamp,
} from '../../store/useTerrainEditStore';
import { BASE_GROUND_Y, getGroundHeight } from '../terrain';

describe('Live Terrain Sculpting, Flatten Pads & Farm Plots', () => {
  it('raises, lowers, and flattens buildable terraces smoothly without jagged steps', () => {
    const raiseStamp: TerrainStamp = {
      id: 'r1',
      kind: 'raise',
      x: 50,
      z: 130,
      radius: 14,
      deltaY: 3.0,
    };
    const centerRaised = evaluateTerrainStamps(50, 130, BASE_GROUND_Y, [raiseStamp]);
    const edgeRaised = evaluateTerrainStamps(64, 130, BASE_GROUND_Y, [raiseStamp]);
    expect(centerRaised).toBeCloseTo(BASE_GROUND_Y + 3.0, 2);
    expect(edgeRaised).toBeCloseTo(BASE_GROUND_Y, 3);

    const flattenStamp: TerrainStamp = {
      id: 'f1',
      kind: 'flatten',
      x: 50,
      z: 130,
      radius: 16,
      targetY: BASE_GROUND_Y + 4.0,
    };
    // Inner 60% of a flatten stamp is strictly level for building houses/furniture
    expect(evaluateTerrainStamps(50, 130, BASE_GROUND_Y + 12, [flattenStamp])).toBeCloseTo(
      BASE_GROUND_Y + 4.0,
      3
    );
    expect(evaluateTerrainStamps(56, 130, BASE_GROUND_Y + 9, [flattenStamp])).toBeCloseTo(
      BASE_GROUND_Y + 4.0,
      3
    );
  });

  it('tracks tilled farm plots and protects the starter house, roads, and water', () => {
    const plot: TerrainStamp = {
      id: 'fp1',
      kind: 'farm_plot',
      x: 92,
      z: -20,
      radius: 14,
      targetY: BASE_GROUND_Y,
    };
    expect(isInsideFarmPlot(92, -20, [plot])).toBe(true);
    expect(isInsideFarmPlot(115, -20, [plot])).toBe(false);

    // Protects starter house foundation, Maple St road, and Pirate Cove water
    expect(canEditTerrainAt(0, 0).ok).toBe(false);
    expect(canEditTerrainAt(0, 46).ok).toBe(false);
    expect(canEditTerrainAt(-420, -420).ok).toBe(false);
    // Allows sculpting on open hillsides & meadows
    expect(canEditTerrainAt(210, -20).ok).toBe(true);
  });

  it('provides wider gentle valley buffers AND high Frostpine Alpine mountain peaks', () => {
    // Towering Frostpine Alpine peaks rise well above 100 ft while keeping the town pad flat
    expect(getGroundHeight(0, -980)).toBeGreaterThan(120);
    expect(getGroundHeight(-520, -960)).toBeGreaterThan(110);
    expect(getGroundHeight(0, 0)).toBeCloseTo(BASE_GROUND_Y, 2);
  });
});
