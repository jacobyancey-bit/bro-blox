import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeFoleyProfile,
  computeLandingIntensity,
  resolveKenneyTerrainBanks,
} from '../terrainFoley';
import { KENNEY_SFX_BANKS } from '../kenneySamplePlayer';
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

  it('ships every Kenney CC0 .ogg clip referenced by KENNEY_SFX_BANKS on disk and maps every terrain', () => {
    const publicDir = path.resolve(process.cwd(), 'public');
    for (const [bankName, urls] of Object.entries(KENNEY_SFX_BANKS)) {
      expect(urls.length, `bank ${bankName}`).toBeGreaterThan(0);
      for (const u of urls) {
        const filePath = path.join(publicDir, u.replace(/^\//, ''));
        expect(fs.existsSync(filePath), `missing Kenney audio file: ${u}`).toBe(true);
      }
    }

    for (const terrain of ALL_TERRAINS) {
      const mapping = resolveKenneyTerrainBanks(terrain, false);
      expect(KENNEY_SFX_BANKS[mapping.stepBank].length).toBeGreaterThan(0);
      expect(KENNEY_SFX_BANKS[mapping.landBank].length).toBeGreaterThan(0);
    }
    expect(resolveKenneyTerrainBanks('meadow_grass', true).stepBank).toBe('stepWood');

    // Verify all 6 curated Sonniss studio environmental ambience loops exist on disk
    for (const amb of [
      'amb_forest_day.ogg',
      'amb_forest_night.ogg',
      'amb_creek.ogg',
      'amb_shore_waves.ogg',
      'amb_rain.ogg',
      'amb_thunder_rain.ogg',
    ]) {
      expect(fs.existsSync(path.join(publicDir, 'audio', 'sonniss', amb)), `missing ${amb}`).toBe(true);
    }
  });
});
