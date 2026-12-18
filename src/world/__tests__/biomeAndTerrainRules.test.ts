import { beforeEach, describe, expect, it } from 'vitest';
import {
  BIOME_CATEGORIES,
  BIOME_LIST,
  BIOME_RESOURCES,
  BIOME_RULESETS,
  getBiomeAt,
  TRAVERSAL_GEAR,
  VEHICLE_TERRAIN_KITS,
} from '../../data/biomeRulesets';
import {
  classifyTerrainCategory,
  evaluateTerrainRuleset,
} from '../../data/terrainRulesets';
import { BIOME_RESIDENTS, getResidentsByBiome } from '../../data/biomeResidents';
import { useBiomeProgressionStore } from '../../store/useBiomeProgressionStore';
import { useGameStore } from '../../store/useGameStore';
import { useLifeStore } from '../../store/useLifeStore';

describe('Biome Rulesets, Terrain Rulesets, Unlocks & Residents', () => {
  beforeEach(() => {
    useLifeStore.setState({ creative: false });
    useGameStore.setState({ roleplayCoins: 500 });
    useBiomeProgressionStore.getState().resetProgression();
  });

  it('gives every biome a valid category, specialized resources, store, and both Human + Animal-Folk residents', () => {
    expect(BIOME_LIST.length).toBe(7);

    for (const biome of BIOME_LIST) {
      expect(BIOME_CATEGORIES[biome.category]).toBeDefined();
      expect(biome.resources.length).toBeGreaterThanOrEqual(2);
      for (const resId of biome.resources) {
        expect(BIOME_RESOURCES[resId].biomeId).toBe(biome.id);
      }

      const residents = getResidentsByBiome(biome.id);
      expect(residents.some((r) => r.speciesType === 'human')).toBe(true);
      expect(residents.some((r) => r.speciesType === 'animal_folk' && !!r.animalSpecies)).toBe(true);

      // Each resident's home position lies within their biome's radius
      for (const r of residents) {
        const hit = getBiomeAt(r.homePos[0], r.homePos[1]);
        expect(hit.biome.id).toBe(biome.id);
        expect(hit.insideRadius).toBe(true);
      }
    }

    // 7 Humans + 7 Humanoid Animal-Folk = 14 residents sharing humanoid pack models
    expect(BIOME_RESIDENTS.length).toBe(14);
    expect(BIOME_RESIDENTS.filter((r) => r.speciesType === 'human').length).toBe(7);
    expect(BIOME_RESIDENTS.filter((r) => r.speciesType === 'animal_folk').length).toBe(7);
  });

  it('classifies terrain categories dynamically from surface, slope, altitude, weather & season', () => {
    expect(classifyTerrainCategory('road', 0, 0, 'clear', 'summer')).toBe('paved_road');
    expect(classifyTerrainCategory('road', 0, 0, 'clear', 'winter')).toBe('snow_ice');
    expect(classifyTerrainCategory('grass', 2, 0, 'rain', 'spring')).toBe('muddy_ground');
    expect(classifyTerrainCategory('path', 4, 0, 'storm', 'autumn')).toBe('muddy_ground');
    expect(classifyTerrainCategory('sand', 1, 0, 'clear', 'summer')).toBe('coastal_sand');
    expect(classifyTerrainCategory('rock', 32, 20, 'clear', 'summer')).toBe('steep_rock');
    expect(classifyTerrainCategory('grass', 10, 65, 'clear', 'summer')).toBe('snow_ice');
    expect(classifyTerrainCategory('water', 0, -2, 'clear', 'summer')).toBe('shallow_water');
  });

  it('slows vehicles in snow, mud, and wet storms until the matching Vehicle Terrain Kit is installed', () => {
    // Winter snow in town
    const bareSnow = evaluateTerrainRuleset(0, 10, 'clear', 'winter', null, []);
    const chainedSnow = evaluateTerrainRuleset(0, 10, 'clear', 'winter', null, ['snow_chains']);
    expect(bareSnow.terrainCategory).toBe('snow_ice');
    expect(bareSnow.vehicleSpeedMult).toBeLessThan(0.75);
    expect(bareSnow.hazardHint).toContain('Snow Chains');
    expect(chainedSnow.vehicleSpeedMult).toBeGreaterThan(1.1);
    expect(chainedSnow.vehicleGrip).toBeGreaterThan(bareSnow.vehicleGrip);
    expect(chainedSnow.activeVehicleKitHelped).toBe('snow_chains');

    // Rain-soaked farmstead mud
    const bareMud = evaluateTerrainRuleset(430, -360, 'rain', 'spring', null, []);
    const mudTires = evaluateTerrainRuleset(430, -360, 'rain', 'spring', null, ['mud_tires']);
    expect(bareMud.terrainCategory).toBe('muddy_ground');
    expect(bareMud.vehicleSpeedMult).toBeLessThan(0.75);
    expect(mudTires.vehicleSpeedMult).toBeGreaterThan(1.1);
    expect(mudTires.activeVehicleKitHelped).toBe('mud_tires');
  });

  it('applies traversal gear perks (Ice-Pick, Wind-Glider, Grappling Hook, Hover-Boots)', () => {
    const bareWinter = evaluateTerrainRuleset(0, -280, 'clear', 'winter', null, []);
    const withPick = evaluateTerrainRuleset(0, -280, 'clear', 'winter', 'climbing_icepick', []);
    expect(withPick.walkSpeedMult).toBeGreaterThan(bareWinter.walkSpeedMult);
    expect(withPick.activeGearHelped).toBe('climbing_icepick');

    const withGlider = evaluateTerrainRuleset(0, -280, 'clear', 'summer', 'wind_glider', []);
    expect(withGlider.gliderActive).toBe(true);

    const withHook = evaluateTerrainRuleset(-420, -325, 'clear', 'summer', 'grappling_hook', []);
    expect(withHook.jumpBoostMult).toBeGreaterThan(1.3);

    const withHover = evaluateTerrainRuleset(430, -360, 'storm', 'autumn', 'hover_boots', []);
    expect(withHover.walkSpeedMult).toBeGreaterThan(1.25);
  });

  it('gates biome store gear & vehicle kits behind exploration discovery and supports resource gathering/selling', () => {
    const store = useBiomeProgressionStore.getState();

    // Town starts discovered, Ridge starts undiscovered
    expect(store.isBiomeDiscovered('town')).toBe(true);
    expect(store.isBiomeDiscovered('ridge')).toBe(false);

    // Buying Snow Chains before discovering Lookout Ridge is blocked
    const blocked = store.buyVehicleKit('snow_chains');
    expect(blocked.ok).toBe(false);
    expect(blocked.message).toContain('Lookout Ridge');

    // Discovering Ridge unlocks Frostpine Alpine Outpost & awards +25 Stars
    const coinsBefore = useGameStore.getState().roleplayCoins;
    expect(store.discoverBiome('ridge')).toBe(true);
    expect(useGameStore.getState().roleplayCoins).toBe(coinsBefore + 25);

    // Now Snow Chains & Climbing Pick can be purchased
    const kitRes = useBiomeProgressionStore.getState().buyVehicleKit('snow_chains');
    expect(kitRes.ok).toBe(true);
    expect(useBiomeProgressionStore.getState().equippedVehicleKits).toContain('snow_chains');

    const gearRes = useBiomeProgressionStore.getState().buyGear('climbing_icepick');
    expect(gearRes.ok).toBe(true);
    expect(useBiomeProgressionStore.getState().equippedGear).toBe('climbing_icepick');

    // Gathering & selling specialized biome resources
    const gathered = useBiomeProgressionStore.getState().gatherResource('alpine_granite', 2);
    expect(gathered).toBe(2);
    const sold = useBiomeProgressionStore.getState().sellResource('alpine_granite', 1);
    expect(sold.ok).toBe(true);
    expect(sold.earned).toBe(BIOME_RESOURCES.alpine_granite.sellStars);

    // Sanity check catalog sizes
    expect(Object.keys(TRAVERSAL_GEAR).length).toBe(8);
    expect(Object.keys(VEHICLE_TERRAIN_KITS).length).toBe(6);
    expect(Object.keys(BIOME_RULESETS).length).toBe(7);
  });
});
