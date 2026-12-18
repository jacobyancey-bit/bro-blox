import { create } from 'zustand';
import { hmrSingleton } from '../utils/hmrSingleton';
import {
  ExposedLayerKey,
  LAYER_BASE_DAMAGE_PER_SEC,
  WEATHER_CONFIGS,
  WeatherMode,
  WeatherType,
  getDamageStage,
  pickNextWeather,
  randomCycleDurationSec,
} from '../data/weather';
import { HouseBlueprint, WallSegment } from '../types/architecture';
import { soundFX } from '../engine/soundEffects';
import { SEASON_CONFIGS } from '../data/seasons';
import { useClockStore } from './useClockStore';

export const WEATHER_STORAGE_KEY = 'hearth_and_beam_weather_v1';

export interface WallWeatherHealth {
  wetness: number; // 0–100
  condition: Record<ExposedLayerKey, number>; // 0–100 per layer
  lastInstalled: Record<ExposedLayerKey, boolean>;
}

export function makeFreshWallHealth(wall?: WallSegment): WallWeatherHealth {
  return {
    wetness: 0,
    condition: {
      framing: 100,
      sheathing: 100,
      insulation: 100,
      drywall: 100,
    },
    lastInstalled: {
      framing: wall ? wall.layers.hasFraming : true,
      sheathing: wall ? wall.layers.hasSheathing : false,
      insulation: wall ? wall.layers.hasInsulation : false,
      drywall: wall ? wall.layers.drywallPanels.some(Boolean) : false,
    },
  };
}

export function wallHealthKey(blueprintId: string, wallId: string): string {
  return `${blueprintId}::${wallId}`;
}

/**
 * Determines which installed layers on a wall are currently exposed to rain:
 * - Open roof exposes every installed layer on every wall
 * - Siding protects everything when roof is closed
 * - Sheathing alone takes the rain and shields framing/insulation/drywall
 * - Bare framing exposes studs, insulation, and drywall
 */
export function getExposedLayers(
  wall: WallSegment,
  roofClosed: boolean,
  isTarped = false
): ExposedLayerKey[] {
  if (isTarped) return [];
  const hasDrywall = wall.layers.drywallPanels.some(Boolean);
  const exposed: ExposedLayerKey[] = [];

  if (!roofClosed) {
    if (wall.layers.hasFraming) exposed.push('framing');
    if (wall.layers.hasSheathing) exposed.push('sheathing');
    if (wall.layers.hasInsulation) exposed.push('insulation');
    if (hasDrywall) exposed.push('drywall');
    return exposed;
  }

  // Roof is closed: interior walls and sided exterior walls are completely protected
  if (!wall.isExterior || wall.layers.hasExteriorSiding) {
    return exposed;
  }

  // Sheathing shields framing/insulation/drywall, taking the rain itself
  if (wall.layers.hasSheathing) {
    return ['sheathing'];
  }

  // Bare framing: studs, insulation, and drywall are all exposed
  if (wall.layers.hasFraming) exposed.push('framing');
  if (wall.layers.hasInsulation) exposed.push('insulation');
  if (hasDrywall) exposed.push('drywall');
  return exposed;
}

interface PersistedWeather {
  mode: WeatherMode;
  weather: WeatherType;
  calmWeather: boolean;
  wallHealth: Record<string, WallWeatherHealth>;
  tarpedWalls?: Record<string, boolean>;
}

function loadWeatherFromStorage(): Partial<PersistedWeather> {
  try {
    const raw = localStorage.getItem(WEATHER_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<PersistedWeather>;
  } catch {
    return {};
  }
}

function saveWeatherToStorage(data: PersistedWeather) {
  try {
    localStorage.setItem(WEATHER_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // ignore storage quota errors
  }
}

interface WeatherState {
  mode: WeatherMode;
  weather: WeatherType;
  nextWeather: WeatherType;
  secondsUntilNext: number;
  calmWeather: boolean;
  windGust: number;
  lightningFlash: number;
  lightningCooldown: number;
  wallHealth: Record<string, WallWeatherHealth>;
  tarpedWalls: Record<string, boolean>;

  setWeatherMode: (mode: WeatherMode) => void;
  toggleCalmWeather: () => void;
  setWallTarped: (blueprintId: string, wallId: string, tarped: boolean) => void;
  repairWall: (blueprintId: string, wallId: string, layer?: ExposedLayerKey) => void;
  getWallHealth: (blueprintId: string, wallId: string) => WallWeatherHealth | undefined;
  /** Called from WeatherEffects useFrame; returns true on frames when thunder should fire */
  tick: (
    dt: number,
    blueprint: HouseBlueprint,
    showRoof: boolean
  ) => { triggeredThunder: boolean };
}

const persisted = loadWeatherFromStorage();
const initialWeather: WeatherType = persisted.weather ?? 'clear';
const initialCalm = persisted.calmWeather ?? false;
let saveAccumulator = 0;
let gustPhase = 0;

export const useWeatherStore = hmrSingleton('useWeatherStore', () => create<WeatherState>((set, get) => ({
  mode: persisted.mode ?? 'auto',
  weather: initialCalm && (initialWeather === 'rain' || initialWeather === 'storm') ? 'clear' : initialWeather,
  nextWeather: pickNextWeather(initialWeather, initialCalm),
  secondsUntilNext: randomCycleDurationSec(),
  calmWeather: initialCalm,
  windGust: 0.1,
  lightningFlash: 0,
  lightningCooldown: 8,
  wallHealth: persisted.wallHealth ?? {},
  tarpedWalls: persisted.tarpedWalls ?? {},

  setWeatherMode: (mode) => {
    soundFX.playPop();
    const state = get();
    const nextW: WeatherType =
      mode === 'auto'
        ? state.weather
        : mode;
    const nextForecast = pickNextWeather(nextW, state.calmWeather);
    set({
      mode,
      weather: nextW,
      nextWeather: nextForecast,
      secondsUntilNext: randomCycleDurationSec(),
      calmWeather: mode === 'rain' || mode === 'storm' ? false : state.calmWeather,
    });
    saveWeatherToStorage({
      mode,
      weather: nextW,
      calmWeather: mode === 'rain' || mode === 'storm' ? false : state.calmWeather,
      wallHealth: get().wallHealth,
    });
  },

  toggleCalmWeather: () => {
    soundFX.playPop();
    const nextCalm = !get().calmWeather;
    const cur = get().weather;
    const safeWeather: WeatherType =
      nextCalm && (cur === 'rain' || cur === 'storm') ? 'clear' : cur;
    const nextForecast = pickNextWeather(safeWeather, nextCalm);
    set({
      calmWeather: nextCalm,
      weather: safeWeather,
      nextWeather: nextForecast,
      mode: nextCalm && (get().mode === 'rain' || get().mode === 'storm') ? 'auto' : get().mode,
    });
    saveWeatherToStorage({
      mode: get().mode,
      weather: safeWeather,
      calmWeather: nextCalm,
      wallHealth: get().wallHealth,
    });
  },

  setWallTarped: (blueprintId, wallId, tarped) => {
    const key = wallHealthKey(blueprintId, wallId);
    const nextTarped = { ...get().tarpedWalls };
    if (tarped) nextTarped[key] = true;
    else delete nextTarped[key];
    set({ tarpedWalls: nextTarped });
    saveWeatherToStorage({
      mode: get().mode,
      weather: get().weather,
      calmWeather: get().calmWeather,
      wallHealth: get().wallHealth,
      tarpedWalls: nextTarped,
    });
  },

  repairWall: (blueprintId, wallId, layer) => {
    const key = wallHealthKey(blueprintId, wallId);
    const cur = get().wallHealth[key] ?? makeFreshWallHealth();
    const nextCond = { ...cur.condition };
    if (layer) {
      nextCond[layer] = 100;
    } else {
      nextCond.framing = 100;
      nextCond.sheathing = 100;
      nextCond.insulation = 100;
      nextCond.drywall = 100;
    }
    const nextMap = {
      ...get().wallHealth,
      [key]: {
        ...cur,
        wetness: 0,
        condition: nextCond,
      },
    };
    set({ wallHealth: nextMap });
    saveWeatherToStorage({
      mode: get().mode,
      weather: get().weather,
      calmWeather: get().calmWeather,
      wallHealth: nextMap,
      tarpedWalls: get().tarpedWalls,
    });
  },

  getWallHealth: (blueprintId, wallId) => get().wallHealth[wallHealthKey(blueprintId, wallId)],

  tick: (dt, blueprint, showRoof) => {
    const state = get();
    const cfg = WEATHER_CONFIGS[state.weather];

    // 1. Advance weather cycle countdown in Auto mode
    let weather = state.weather;
    let nextWeather = state.nextWeather;
    let secondsUntilNext = state.secondsUntilNext;

    if (state.mode === 'auto') {
      secondsUntilNext -= dt;
      if (secondsUntilNext <= 0) {
        weather = state.calmWeather && (nextWeather === 'rain' || nextWeather === 'storm')
          ? 'clear'
          : nextWeather;
        nextWeather = pickNextWeather(weather, state.calmWeather);
        secondsUntilNext = randomCycleDurationSec();
      }
    }

    // 2. Smooth organic wind gust oscillation
    gustPhase += dt * (weather === 'storm' ? 1.6 : 0.7);
    const gustWave = 0.5 + 0.5 * Math.sin(gustPhase) * Math.cos(gustPhase * 0.43);
    const windGust = cfg.windMin + (cfg.windMax - cfg.windMin) * gustWave;

    // 3. Lightning flashes during storms
    let lightningFlash = Math.max(0, state.lightningFlash - dt * 3.2);
    let lightningCooldown = state.lightningCooldown - dt;
    let triggeredThunder = false;

    if (weather === 'storm' && !state.calmWeather && lightningCooldown <= 0) {
      lightningFlash = 1.0;
      lightningCooldown = 7 + Math.random() * 11;
      triggeredThunder = true;
    }

    // 4. Update per-wall wetness & gentle moisture damage (modulated by Season rules!)
    const seasonCfg = SEASON_CONFIGS[useClockStore.getState().season];
    const roofClosed = !!(showRoof && blueprint.roof && blueprint.roof.hasShingles);
    const isRaining = weather === 'rain' || weather === 'storm';
    const nextHealthMap: Record<string, WallWeatherHealth> = { ...state.wallHealth };
    let healthChanged = false;

    for (const wall of blueprint.walls) {
      const key = wallHealthKey(blueprint.id, wall.id);
      const prev = nextHealthMap[key] ?? makeFreshWallHealth(wall);

      const installed: Record<ExposedLayerKey, boolean> = {
        framing: wall.layers.hasFraming,
        sheathing: wall.layers.hasSheathing,
        insulation: wall.layers.hasInsulation,
        drywall: wall.layers.drywallPanels.some(Boolean),
      };

      const condition: Record<ExposedLayerKey, number> = { ...prev.condition };
      let wetness = prev.wetness;
      let mutated = !nextHealthMap[key];

      // Reset any layer that was torn out and rebuilt (false -> true) back to brand new 100%!
      for (const layer of ['framing', 'sheathing', 'insulation', 'drywall'] as ExposedLayerKey[]) {
        if (!prev.lastInstalled[layer] && installed[layer]) {
          condition[layer] = 100;
          wetness = Math.max(0, wetness - 25);
          mutated = true;
        }
      }

      const isTarped = !!state.tarpedWalls[key];
      const exposed = getExposedLayers(wall, roofClosed, isTarped);
      if (isRaining && exposed.length > 0) {
        const nextWet = Math.min(100, wetness + cfg.wetRatePerSec * seasonCfg.wetRateMult * dt);
        if (Math.abs(nextWet - wetness) > 0.001) {
          wetness = nextWet;
          mutated = true;
        }

        // Gentle moisture damage when soaked (paused in Calm Weather; boosted by Winter freeze-thaw!)
        if (!state.calmWeather && wetness > 30) {
          const soakFactor = (wetness - 30) / 70;
          for (const layer of exposed) {
            const loss =
              LAYER_BASE_DAMAGE_PER_SEC[layer] *
              cfg.damageMultiplier *
              seasonCfg.damageRateMult *
              soakFactor *
              dt;
            const nextCond = Math.max(0, condition[layer] - loss);
            if (Math.abs(nextCond - condition[layer]) > 0.0005) {
              condition[layer] = nextCond;
              mutated = true;
            }
          }
        }
      } else if (wetness > 0) {
        const nextWet = Math.max(0, wetness - cfg.dryRatePerSec * seasonCfg.dryRateMult * dt);
        if (Math.abs(nextWet - wetness) > 0.001) {
          wetness = nextWet;
          mutated = true;
        }
      }

      if (mutated) {
        nextHealthMap[key] = {
          wetness,
          condition,
          lastInstalled: installed,
        };
        healthChanged = true;
      }
    }

    set({
      weather,
      nextWeather,
      secondsUntilNext,
      windGust,
      lightningFlash,
      lightningCooldown,
      ...(healthChanged ? { wallHealth: nextHealthMap } : {}),
    });

    // Save weather state to its own localStorage key every ~2.5s
    saveAccumulator += dt;
    if (saveAccumulator >= 2.5) {
      saveAccumulator = 0;
      saveWeatherToStorage({
        mode: state.mode,
        weather,
        calmWeather: state.calmWeather,
        wallHealth: healthChanged ? nextHealthMap : state.wallHealth,
        tarpedWalls: state.tarpedWalls,
      });
    }

    return { triggeredThunder };
  },
})));

/** Helper: returns the worst condition & stage across installed layers on a wall */
export function getWorstWallCondition(
  wall: WallSegment,
  health?: WallWeatherHealth
): { condition: number; stage: ReturnType<typeof getDamageStage>; worstLayer: ExposedLayerKey | null } {
  if (!health) return { condition: 100, stage: 'new', worstLayer: null };
  let minCond = 100;
  let worstLayer: ExposedLayerKey | null = null;
  const checks: [ExposedLayerKey, boolean][] = [
    ['framing', wall.layers.hasFraming],
    ['sheathing', wall.layers.hasSheathing],
    ['insulation', wall.layers.hasInsulation],
    ['drywall', wall.layers.drywallPanels.some(Boolean)],
  ];
  for (const [k, isOn] of checks) {
    if (isOn && health.condition[k] < minCond) {
      minCond = health.condition[k];
      worstLayer = k;
    }
  }
  return { condition: Math.round(minCond), stage: getDamageStage(minCond), worstLayer };
}
