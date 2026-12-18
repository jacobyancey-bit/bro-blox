import { describe, expect, it } from 'vitest';
import { computeFoleyProfile, computeLandingIntensity } from '../terrainFoley';
import type { TerrainCategory } from '../../data/biomeRulesets';

const ALL_TERRAINS: TerrainCategory[] = [
  'paved_road',
  'meadow_grass',
  'dirt_trail',
  'coastal_sand',
  'steep_rock',
  'muddy_ground',
  'snow_ice',
  'shallow_water',
];

describe('Terrain-Reactive Footstep, Jump & Landing Foley', () => {
  it('maps every terrain category + indoor hardwood to distinct acoustic profiles', () => {
    for (const terrain of ALL_TERRAINS) {
      const p = computeFoleyProfile(terrain, false);
      expect(p.surfaceKey).toBe(terrain);
      expect(p.noiseFreqHz).toBeGreaterThan(400);
      expect(p.noiseDurationSec).toBeGreaterThan(0.02);
      expect(p.gainMult).toBeGreaterThan(0.5);
    }

    const wood = computeFoleyProfile('meadow_grass', true);
    expect(wood.surfaceKey).toBe('indoor_wood');

    // Distinct surface signatures
    expect(computeFoleyProfile('muddy_ground').hasSquelch).toBe(true);
    expect(computeFoleyProfile('shallow_water').hasSplash).toBe(true);
    expect(computeFoleyProfile('snow_ice').hasCrispCrunch).toBe(true);
    expect(computeFoleyProfile('steep_rock').gainMult).toBeGreaterThan(
      computeFoleyProfile('meadow_grass').gainMult
    );
  });

  it('scales landing impact intensity smoothly with vertical landing speed', () => {
    const lightHop = computeLandingIntensity(4);
    const mediumDrop = computeLandingIntensity(12);
    const heavyRidgeDrop = computeLandingIntensity(28);

    expect(lightHop).toBeGreaterThanOrEqual(0.25);
    expect(mediumDrop).toBeGreaterThan(lightHop);
    expect(heavyRidgeDrop).toBe(1.0);
  });
});
