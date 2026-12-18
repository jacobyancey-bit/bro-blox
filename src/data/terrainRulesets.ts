import {
  BASE_GROUND_Y,
  getGroundHeight,
  getGroundNormal,
  getSurface,
  type SurfaceType,
} from '../world/terrain';
import type { SeasonId } from './seasons';
import type { WeatherType } from './weather';
import {
  getBiomeAt,
  TRAVERSAL_GEAR,
  VEHICLE_TERRAIN_KITS,
  type BiomeRuleset,
  type TerrainCategory,
  type TraversalGearId,
  type VehicleKitId,
} from './biomeRulesets';

export interface TerrainCategoryRule {
  id: TerrainCategory;
  label: string;
  icon: string;
  color: string;
  /** Base on-foot movement multiplier without matching traversal gear */
  baseWalkSpeedMult: number;
  /** Base vehicle speed multiplier without matching vehicle kit */
  baseVehicleSpeedMult: number;
  /** Base vehicle steering/traction grip (1 = crisp, 0.55 = slippery) */
  baseVehicleGrip: number;
  /** Recommended traversal gear to master this terrain on foot */
  recommendedGear: TraversalGearId | null;
  /** Recommended vehicle terrain kit for driving here */
  recommendedVehicleKit: VehicleKitId | null;
  hazardNote: string | null;
}

export const TERRAIN_RULESETS: Record<TerrainCategory, TerrainCategoryRule> = {
  paved_road: {
    id: 'paved_road',
    label: 'Paved Road',
    icon: '🛣️',
    color: '#64748b',
    baseWalkSpeedMult: 1.05,
    baseVehicleSpeedMult: 1.05,
    baseVehicleGrip: 1.0,
    recommendedGear: null,
    recommendedVehicleKit: 'rain_hydro_tread',
    hazardNote: null,
  },
  meadow_grass: {
    id: 'meadow_grass',
    label: 'Valley Meadow',
    icon: '🌿',
    color: '#5c8a56',
    baseWalkSpeedMult: 1.0,
    baseVehicleSpeedMult: 0.94,
    baseVehicleGrip: 0.92,
    recommendedGear: 'woodsman_axe',
    recommendedVehicleKit: 'woodland_winch',
    hazardNote: null,
  },
  dirt_trail: {
    id: 'dirt_trail',
    label: 'Dirt Trail',
    icon: '🥾',
    color: '#a17c56',
    baseWalkSpeedMult: 1.02,
    baseVehicleSpeedMult: 0.96,
    baseVehicleGrip: 0.9,
    recommendedGear: 'woodsman_axe',
    recommendedVehicleKit: 'mud_tires',
    hazardNote: null,
  },
  coastal_sand: {
    id: 'coastal_sand',
    label: 'Coastal Sand',
    icon: '🏖️',
    color: '#d9b578',
    baseWalkSpeedMult: 0.86,
    baseVehicleSpeedMult: 0.72,
    baseVehicleGrip: 0.74,
    recommendedGear: 'cutlass_machete',
    recommendedVehicleKit: 'sand_paddles',
    hazardNote: 'Soft sand slows regular tires — unlock Dune Sand-Paddle Tires at Pirate Cove!',
  },
  steep_rock: {
    id: 'steep_rock',
    label: 'Steep Alpine Rock',
    icon: '🪨',
    color: '#78716c',
    baseWalkSpeedMult: 0.74,
    baseVehicleSpeedMult: 0.65,
    baseVehicleGrip: 0.7,
    recommendedGear: 'climbing_icepick',
    recommendedVehicleKit: 'snow_chains',
    hazardNote: 'Steep rocky slope — equip Frostpine Climbing Pick or Grappling Hook!',
  },
  muddy_ground: {
    id: 'muddy_ground',
    label: 'Rain-Soaked Mud',
    icon: '🌧️',
    color: '#7c5333',
    baseWalkSpeedMult: 0.78,
    baseVehicleSpeedMult: 0.64,
    baseVehicleGrip: 0.64,
    recommendedGear: 'harvest_scythe',
    recommendedVehicleKit: 'mud_tires',
    hazardNote: 'Muddy terrain! Unlock Heavy Mud-Terrain Tires at Sunlit Farmstead.',
  },
  snow_ice: {
    id: 'snow_ice',
    label: 'Snow & Alpine Ice',
    icon: '❄️',
    color: '#7dd3fc',
    baseWalkSpeedMult: 0.8,
    baseVehicleSpeedMult: 0.62,
    baseVehicleGrip: 0.58,
    recommendedGear: 'climbing_icepick',
    recommendedVehicleKit: 'snow_chains',
    hazardNote: 'Slippery snow & ice! Unlock Studded Snow Chains at Frostpine Alpine Outpost.',
  },
  shallow_water: {
    id: 'shallow_water',
    label: 'Creek & Tidal Shallows',
    icon: '💧',
    color: '#38bdf8',
    baseWalkSpeedMult: 0.72,
    baseVehicleSpeedMult: 0.58,
    baseVehicleGrip: 0.62,
    recommendedGear: 'storm_lantern',
    recommendedVehicleKit: 'rain_hydro_tread',
    hazardNote: 'Shallow water drags tires — Hydro-Grip Rain Kit or Sand Paddles help!',
  },
};

export interface TerrainEvaluation {
  biome: BiomeRuleset;
  insideBiomeRadius: boolean;
  surface: SurfaceType;
  terrainCategory: TerrainCategory;
  rule: TerrainCategoryRule;
  slopeDeg: number;
  elevationFt: number;
  walkSpeedMult: number;
  jumpBoostMult: number;
  gliderActive: boolean;
  vehicleSpeedMult: number;
  vehicleGrip: number;
  activeGearHelped: TraversalGearId | null;
  activeVehicleKitHelped: VehicleKitId | null;
  /** Non-null when the player is feeling a weather/terrain penalty that an unlockable kit would fix */
  hazardHint: string | null;
}

/**
 * Classifies live world terrain into a TerrainCategory based on ground surface,
 * slope steepness, alpine altitude, season, and active weather.
 */
export function classifyTerrainCategory(
  surface: SurfaceType,
  slopeDeg: number,
  elevationFt: number,
  weather: WeatherType,
  season: SeasonId
): TerrainCategory {
  if (surface === 'water') return 'shallow_water';
  if (surface === 'road') {
    // Winter roads glaze over with snow/ice unless cleared; rain makes roads slick (handled in weather modifier)
    if (season === 'winter') return 'snow_ice';
    return 'paved_road';
  }
  if (season === 'winter' || elevationFt >= 52) {
    return 'snow_ice';
  }
  if (surface === 'rock' || slopeDeg >= 27) {
    return 'steep_rock';
  }
  if (surface === 'sand') {
    return 'coastal_sand';
  }
  if ((weather === 'rain' || weather === 'storm') && (surface === 'path' || surface === 'grass')) {
    return 'muddy_ground';
  }
  if (surface === 'path') return 'dirt_trail';
  return 'meadow_grass';
}

/**
 * Pure Terrain & Biome Ruleset evaluator used by BuilderController, DrivableVehicles,
 * HUD status pill, and unit tests.
 */
export function evaluateTerrainRuleset(
  x: number,
  z: number,
  weather: WeatherType,
  season: SeasonId,
  equippedGear: TraversalGearId | null,
  equippedVehicleKits: readonly VehicleKitId[]
): TerrainEvaluation {
  const { biome, insideRadius } = getBiomeAt(x, z);
  const surface = getSurface(x, z);
  const n = getGroundNormal(x, z);
  const slopeDeg = (Math.acos(Math.max(-1, Math.min(1, n.y))) * 180) / Math.PI;
  const elevationFt = getGroundHeight(x, z) - BASE_GROUND_Y;

  const terrainCategory = classifyTerrainCategory(surface, slopeDeg, elevationFt, weather, season);
  const rule = TERRAIN_RULESETS[terrainCategory];

  // --- On-Foot Evaluation ---
  let walkSpeedMult = rule.baseWalkSpeedMult;
  let jumpBoostMult = 1.0;
  let activeGearHelped: TraversalGearId | null = null;
  const gliderActive = equippedGear === 'wind_glider';

  if (equippedGear) {
    const gear = TRAVERSAL_GEAR[equippedGear];
    if (gear) {
      if (gear.countersTerrains.includes(terrainCategory)) {
        // Negates terrain drag and applies the gear's traversal speed bonus
        walkSpeedMult = Math.max(1.0, walkSpeedMult) * gear.speedBonus;
        activeGearHelped = equippedGear;
      } else if (equippedGear === 'hover_boots') {
        walkSpeedMult = Math.max(1.0, walkSpeedMult) * gear.speedBonus;
        activeGearHelped = equippedGear;
      }
      if (equippedGear === 'grappling_hook') jumpBoostMult = 1.35;
      else if (equippedGear === 'hover_boots') jumpBoostMult = 1.2;
      else if (equippedGear === 'climbing_icepick' && slopeDeg >= 20) jumpBoostMult = 1.18;
    }
  }

  // --- Vehicle Evaluation ---
  let vehicleSpeedMult = rule.baseVehicleSpeedMult;
  let vehicleGrip = rule.baseVehicleGrip;
  let activeVehicleKitHelped: VehicleKitId | null = null;

  // Extra rain/storm hydroplaning penalty even on paved roads
  const isWetWeather = weather === 'rain' || weather === 'storm';
  if (isWetWeather && terrainCategory === 'paved_road') {
    vehicleSpeedMult *= weather === 'storm' ? 0.84 : 0.91;
    vehicleGrip *= weather === 'storm' ? 0.72 : 0.84;
  }

  // Check if any equipped vehicle kit counters the current terrain or weather
  for (const kitId of equippedVehicleKits) {
    const kit = VEHICLE_TERRAIN_KITS[kitId];
    if (!kit) continue;
    const helpsTerrain = kit.countersTerrains.includes(terrainCategory);
    const helpsWeather =
      (weather === 'rain' && kit.countersWeather.includes('rain')) ||
      (weather === 'storm' && kit.countersWeather.includes('storm')) ||
      (season === 'winter' && kit.countersWeather.includes('winter'));

    if (helpsTerrain || helpsWeather) {
      vehicleSpeedMult = Math.max(vehicleSpeedMult, Math.max(1.0, rule.baseVehicleSpeedMult) * kit.speedBonus);
      vehicleGrip = Math.min(1.05, Math.max(vehicleGrip, rule.baseVehicleGrip + kit.gripBonus));
      activeVehicleKitHelped = kitId;
    }
  }

  // Friendly hint only when experiencing a real terrain/weather penalty without the right kit
  let hazardHint: string | null = null;
  if (!activeVehicleKitHelped && !activeGearHelped && rule.hazardNote) {
    hazardHint = rule.hazardNote;
  } else if (isWetWeather && terrainCategory === 'paved_road' && !activeVehicleKitHelped) {
    hazardHint = 'Wet roads! Unlock Hydro-Grip Rain Kit at Westwind Lighthouse.';
  }

  return {
    biome,
    insideBiomeRadius: insideRadius,
    surface,
    terrainCategory,
    rule,
    slopeDeg,
    elevationFt,
    walkSpeedMult,
    jumpBoostMult,
    gliderActive,
    vehicleSpeedMult,
    vehicleGrip,
    activeGearHelped,
    activeVehicleKitHelped,
    hazardHint,
  };
}
