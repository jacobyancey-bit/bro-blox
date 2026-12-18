export type WeatherType = 'clear' | 'cloudy' | 'rain' | 'storm';
export type WeatherMode = 'auto' | 'clear' | 'rain' | 'storm';
export type DamageStage = 'new' | 'weathered' | 'damaged' | 'failed';
export type ExposedLayerKey = 'framing' | 'sheathing' | 'insulation' | 'drywall';

export interface WeatherConfig {
  id: WeatherType;
  label: string;
  icon: string;
  /** Wind speed range (0–1 normalized) */
  windMin: number;
  windMax: number;
  /** Rain particle density (0–1) */
  rainIntensity: number;
  /** Wetting rate per second (0–100 scale) for exposed layers */
  wetRatePerSec: number;
  /** Drying rate per second (0–100 scale) when not getting rained on */
  dryRatePerSec: number;
  /** Multiplier for gentle moisture damage while wet */
  damageMultiplier: number;
  /** Cloud cover opacity (0–1) */
  cloudOpacity: number;
  /** Ambient / sun dimming multiplier (0–1) */
  lightDim: number;
  /** Fog tint hex when active */
  fogTint: string;
}

export const WEATHER_CONFIGS: Record<WeatherType, WeatherConfig> = {
  clear: {
    id: 'clear',
    label: 'Clear',
    icon: '☀️',
    windMin: 0.05,
    windMax: 0.18,
    rainIntensity: 0,
    wetRatePerSec: 0,
    dryRatePerSec: 2.2,
    damageMultiplier: 0,
    cloudOpacity: 0,
    lightDim: 1.0,
    fogTint: '#e8f3fa',
  },
  cloudy: {
    id: 'cloudy',
    label: 'Cloudy',
    icon: '☁️',
    windMin: 0.18,
    windMax: 0.4,
    rainIntensity: 0,
    wetRatePerSec: 0,
    dryRatePerSec: 1.1,
    damageMultiplier: 0,
    cloudOpacity: 0.52,
    lightDim: 0.82,
    fogTint: '#cdd8e2',
  },
  rain: {
    id: 'rain',
    label: 'Rain',
    icon: '🌧️',
    windMin: 0.3,
    windMax: 0.58,
    rainIntensity: 0.65,
    wetRatePerSec: 4.5,
    dryRatePerSec: 0.35,
    damageMultiplier: 1.0,
    cloudOpacity: 0.78,
    lightDim: 0.65,
    fogTint: '#9fb0bf',
  },
  storm: {
    id: 'storm',
    label: 'Storm',
    icon: '⛈️',
    windMin: 0.62,
    windMax: 1.0,
    rainIntensity: 1.0,
    wetRatePerSec: 8.5,
    dryRatePerSec: 0.2,
    damageMultiplier: 1.75,
    cloudOpacity: 0.94,
    lightDim: 0.46,
    fogTint: '#6c7c8c',
  },
};

/** 3–6 minute weather cycle duration (seconds) */
export const WEATHER_CYCLE_MIN_SEC = 180;
export const WEATHER_CYCLE_MAX_SEC = 360;

/**
 * Gentle per-second condition loss when a layer is soaked (wetness > 30).
 * Drywall & insulation are more moisture-sensitive than OSB sheathing & framing lumber.
 */
export const LAYER_BASE_DAMAGE_PER_SEC: Record<ExposedLayerKey, number> = {
  framing: 0.16,
  sheathing: 0.22,
  insulation: 0.38,
  drywall: 0.45,
};

/** Stage thresholds: weathered 70+, damaged 30–69, failed under 30 */
export function getDamageStage(condition: number): DamageStage {
  if (condition < 30) return 'failed';
  if (condition < 70) return 'damaged';
  if (condition < 96) return 'weathered';
  return 'new';
}

/** Pick next weather state in Auto cycle (~10% chance of storm, ~25% rain, ~25% cloudy, ~40% clear) */
export function pickNextWeather(current: WeatherType, calmWeather: boolean): WeatherType {
  if (calmWeather) {
    return current === 'clear' ? 'cloudy' : 'clear';
  }
  const r = Math.random();
  let candidate: WeatherType;
  if (r < 0.1) candidate = 'storm';
  else if (r < 0.35) candidate = 'rain';
  else if (r < 0.6) candidate = 'cloudy';
  else candidate = 'clear';

  // Avoid repeating identical weather twice in a row when possible
  if (candidate === current) {
    return current === 'clear' ? 'cloudy' : 'clear';
  }
  return candidate;
}

export function randomCycleDurationSec(): number {
  return (
    WEATHER_CYCLE_MIN_SEC +
    Math.floor(Math.random() * (WEATHER_CYCLE_MAX_SEC - WEATHER_CYCLE_MIN_SEC + 1))
  );
}

export function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}
