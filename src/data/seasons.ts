import { TimeOfDay } from '../types/architecture';

export type SeasonId = 'spring' | 'summer' | 'autumn' | 'winter';

export interface SeasonConfig {
  id: SeasonId;
  name: string;
  icon: string;
  /** Terrain & hill foliage tint */
  grassColor: string;
  hillColor: string;
  foliagePrimary: string;
  foliageSecondary: string;
  waterColor: string;
  skyTint: string;
  /** Weather & gameplay balance modifiers */
  rainChanceMult: number;
  stormChanceMult: number;
  wetRateMult: number;
  dryRateMult: number;
  damageRateMult: number;
  /** Economy & life perks */
  advantage: string;
  disadvantage: string;
  /** Daylight window in 24h hours */
  sunriseHour: number;
  sunsetHour: number;
}

export const SEASON_ORDER: SeasonId[] = ['spring', 'summer', 'autumn', 'winter'];

export const SEASON_CONFIGS: Record<SeasonId, SeasonConfig> = {
  spring: {
    id: 'spring',
    name: 'Spring',
    icon: '🌸',
    grassColor: '#88bc6e',
    hillColor: '#72ab62',
    foliagePrimary: '#6fa863',
    foliageSecondary: '#f2b5c4', // cherry blossoms!
    waterColor: '#58b4d8',
    skyTint: '#dbeefa',
    rainChanceMult: 1.4,
    stormChanceMult: 1.0,
    wetRateMult: 1.15,
    dryRateMult: 1.0,
    damageRateMult: 1.0,
    advantage: 'Garden & Bakery boom (+20% output) and blooming meadows.',
    disadvantage: 'Frequent spring showers soak unsided walls faster (1.15×).',
    sunriseHour: 6.2,
    sunsetHour: 19.0,
  },
  summer: {
    id: 'summer',
    name: 'Summer',
    icon: '☀️',
    grassColor: '#7eb25c',
    hillColor: '#5f9452',
    foliagePrimary: '#4f8c54',
    foliageSecondary: '#74a85d',
    waterColor: '#48b8d0',
    skyTint: '#cfeaff',
    rainChanceMult: 0.7,
    stormChanceMult: 1.35,
    wetRateMult: 1.0,
    dryRateMult: 1.6,
    damageRateMult: 0.95,
    advantage: 'Longest daylight & 1.6× faster wall drying — prime carpentry season!',
    disadvantage: 'Intense summer thunderstorms when clouds roll in.',
    sunriseHour: 5.5,
    sunsetHour: 20.2,
  },
  autumn: {
    id: 'autumn',
    name: 'Autumn',
    icon: '🍂',
    grassColor: '#a6a662',
    hillColor: '#918852',
    foliagePrimary: '#c97843',
    foliageSecondary: '#d9a441',
    waterColor: '#539cb5',
    skyTint: '#f2dfc8',
    rainChanceMult: 1.1,
    stormChanceMult: 1.2,
    wetRateMult: 1.05,
    dryRateMult: 0.9,
    damageRateMult: 1.1,
    advantage: 'Timber & Finishing surge (+15% output) with warm golden light.',
    disadvantage: 'Gusty winds & autumn rain wear exposed framing 1.1× faster.',
    sunriseHour: 6.8,
    sunsetHour: 18.0,
  },
  winter: {
    id: 'winter',
    name: 'Winter',
    icon: '❄️',
    grassColor: '#d7e3eb',
    hillColor: '#c4d6e3',
    foliagePrimary: '#527366',
    foliageSecondary: '#e8f1f7', // snow-dusted pines
    waterColor: '#6aa4bd',
    skyTint: '#dce8f2',
    rainChanceMult: 1.15,
    stormChanceMult: 1.25,
    wetRateMult: 1.2,
    dryRateMult: 0.65,
    damageRateMult: 1.35,
    advantage: 'Cozy indoor shelter bonus & higher Housing economy wages (+20%).',
    disadvantage: 'Frost-thaw wears wet exposed walls 1.35× faster & dries slowly!',
    sunriseHour: 7.5,
    sunsetHour: 17.0,
  },
};

/** Maps a calendar month (0..11) to its true-time real-world season */
export function seasonFromMonth(month0: number): SeasonId {
  if (month0 >= 2 && month0 <= 4) return 'spring';
  if (month0 >= 5 && month0 <= 7) return 'summer';
  if (month0 >= 8 && month0 <= 10) return 'autumn';
  return 'winter';
}

/** Derives TimeOfDay ('day' | 'sunset' | 'night') from a 24h hour and active season */
export function timeOfDayFromHour(hour: number, season: SeasonId): TimeOfDay {
  const cfg = SEASON_CONFIGS[season];
  if (hour >= cfg.sunsetHour - 1.0 && hour < cfg.sunsetHour + 1.2) return 'sunset';
  if (hour >= cfg.sunriseHour && hour < cfg.sunsetHour - 1.0) return 'day';
  return 'night';
}

/** Formats decimal 24h hours (e.g. 14.5) into "2:30 PM" */
export function formatGameTime(hour24: number): string {
  const wrapped = ((hour24 % 24) + 24) % 24;
  const h = Math.floor(wrapped);
  const m = Math.floor((wrapped - h) * 60);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}
