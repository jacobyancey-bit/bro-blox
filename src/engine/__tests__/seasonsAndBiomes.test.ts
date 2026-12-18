import { describe, it, expect } from 'vitest';
import {
  SEASON_CONFIGS,
  formatGameTime,
  seasonFromMonth,
  timeOfDayFromHour,
} from '../../data/seasons';
import { computeEmergentBiomes } from '../biomeEngine';
import type { FurnitureItem } from '../../types/architecture';

describe('internal game clock, seasons & emergent biomes', () => {
  it('maps real calendar months to true-time seasons accurately', () => {
    expect(seasonFromMonth(3)).toBe('spring'); // April
    expect(seasonFromMonth(6)).toBe('summer'); // July
    expect(seasonFromMonth(9)).toBe('autumn'); // October
    expect(seasonFromMonth(0)).toBe('winter'); // January
  });

  it('derives day, sunset, and night lighting from hour & season', () => {
    expect(timeOfDayFromHour(12, 'summer')).toBe('day');
    expect(timeOfDayFromHour(19.6, 'summer')).toBe('sunset');
    expect(timeOfDayFromHour(23, 'summer')).toBe('night');
    expect(formatGameTime(14.5)).toBe('2:30 PM');
    expect(formatGameTime(0.25)).toBe('12:15 AM');
  });

  it('gives Summer faster drying and Winter stronger frost-thaw weather damage', () => {
    expect(SEASON_CONFIGS.summer.dryRateMult).toBeGreaterThan(SEASON_CONFIGS.winter.dryRateMult);
    expect(SEASON_CONFIGS.winter.damageRateMult).toBeGreaterThan(SEASON_CONFIGS.summer.damageRateMult);
  });

  it('shapes emergent biomes dynamically from what the player plants in the area', () => {
    const emptyStreets = { west: false, east: false, south: false, farm: false };
    const defaultBiome = computeEmergentBiomes([], emptyStreets, 'summer');
    expect(defaultBiome.primaryBiomeName).toBe('Whispering Maple Valley');

    const blossomItems: FurnitureItem[] = [
      { id: 's1', type: 'sakuratree', position: [0, 0, 0], rotationY: 0, color: '#f2b5c4' },
      { id: 's2', type: 'flowerbush', position: [2, 0, 0], rotationY: 0, color: '#e894a6' },
    ];
    const blossomBiome = computeEmergentBiomes(blossomItems, emptyStreets, 'summer');
    expect(blossomBiome.blossomGladeActive).toBe(true);
    expect(blossomBiome.primaryBiomeName).toBe('Sakura Blossom Glade');

    const bambooItems: FurnitureItem[] = [
      { id: 'b1', type: 'bamboo', position: [0, 0, 0], rotationY: 0, color: '#74a57f' },
    ];
    const bambooBiome = computeEmergentBiomes(bambooItems, emptyStreets, 'summer');
    expect(bambooBiome.bambooSanctuaryActive).toBe(true);
    expect(bambooBiome.primaryBiomeName).toBe('Bamboo Creek Sanctuary');
  });
});
