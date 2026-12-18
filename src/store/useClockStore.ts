import { create } from 'zustand';
import { hmrSingleton } from '../utils/hmrSingleton';
import {
  SEASON_CONFIGS,
  SEASON_ORDER,
  SeasonId,
  seasonFromMonth,
  timeOfDayFromHour,
} from '../data/seasons';
import { useGameStore } from './useGameStore';

export const CLOCK_STORAGE_KEY = 'hearth_and_beam_clock_v1';

/**
 * Clock Mode:
 * - 'true_time': Restricts the game world to your PC's real local wall-clock time & real calendar season!
 * - 'game_time': Cozy accelerated cycle (1 game hour = 60 real seconds; 3 game days per season).
 */
export type ClockMode = 'true_time' | 'game_time';

interface PersistedClock {
  clockMode: ClockMode;
  /** Decimal 24-hour clock [0, 24) used in game_time mode */
  gameHour: number;
  dayNumber: number;
  season: SeasonId;
}

function getRealClockSnapshot(): { hour: number; season: SeasonId } {
  const now = new Date();
  return {
    hour: now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600,
    season: seasonFromMonth(now.getMonth()),
  };
}

function loadClock(): PersistedClock {
  const real = getRealClockSnapshot();
  const fallback: PersistedClock = {
    clockMode: 'game_time',
    gameHour: 9.5, // Cozy 9:30 AM morning start
    dayNumber: 1,
    season: real.season,
  };
  try {
    const raw = localStorage.getItem(CLOCK_STORAGE_KEY);
    if (!raw) return fallback;
    const p = JSON.parse(raw) as Partial<PersistedClock>;
    return {
      clockMode: p.clockMode === 'true_time' ? 'true_time' : 'game_time',
      gameHour: typeof p.gameHour === 'number' ? ((p.gameHour % 24) + 24) % 24 : fallback.gameHour,
      dayNumber: typeof p.dayNumber === 'number' && p.dayNumber >= 1 ? p.dayNumber : 1,
      season: p.season && SEASON_CONFIGS[p.season] ? p.season : fallback.season,
    };
  } catch {
    return fallback;
  }
}

function saveClock(data: PersistedClock) {
  try {
    localStorage.setItem(CLOCK_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // ignore
  }
}

interface ClockState extends PersistedClock {
  /** Effective hour currently displayed & driving lighting */
  currentHour: number;
  setClockMode: (mode: ClockMode) => void;
  setSeason: (season: SeasonId) => void;
  jumpToTimeOfDay: (tod: 'day' | 'sunset' | 'night') => void;
  tickClock: (dtSeconds: number) => void;
}

const initial = loadClock();
const initialReal = getRealClockSnapshot();
const startHour = initial.clockMode === 'true_time' ? initialReal.hour : initial.gameHour;
const startSeason = initial.clockMode === 'true_time' ? initialReal.season : initial.season;

export const useClockStore = hmrSingleton('useClockStore', () => create<ClockState>((set, get) => ({
  ...initial,
  season: startSeason,
  currentHour: startHour,

  jumpToTimeOfDay: (tod) => {
    const state = get();
    const nextHour = tod === 'day' ? 9.5 : tod === 'sunset' ? 18.2 : 22.5;
    const next: PersistedClock = {
      clockMode: 'game_time',
      gameHour: nextHour,
      dayNumber: state.dayNumber,
      season: state.season,
    };
    saveClock(next);
    set({ ...next, currentHour: nextHour });
    useGameStore.getState().setTimeOfDay(tod);
  },

  setClockMode: (clockMode) => {
    const state = get();
    const real = getRealClockSnapshot();
    const currentHour = clockMode === 'true_time' ? real.hour : state.gameHour;
    const season = clockMode === 'true_time' ? real.season : state.season;

    const tod = timeOfDayFromHour(currentHour, season);
    if (useGameStore.getState().timeOfDay !== tod) {
      useGameStore.getState().setTimeOfDay(tod);
    }

    const next: PersistedClock = {
      clockMode,
      gameHour: state.gameHour,
      dayNumber: state.dayNumber,
      season,
    };
    saveClock(next);
    set({ ...next, currentHour });
    useGameStore
      .getState()
      .showToast(
        clockMode === 'true_time'
          ? `🕒 True-Time Clock ON — synced to your real local time & ${SEASON_CONFIGS[season].name}!`
          : '⏩ Game-Time Cycle ON — 24-minute cozy day/night & seasonal cycle!'
      );
  },

  setSeason: (season) => {
    const state = get();
    if (state.clockMode === 'true_time') {
      useGameStore
        .getState()
        .showToast('🕒 Switch to Game-Time mode to change seasons manually (True-Time follows real calendar).');
      return;
    }
    const next: PersistedClock = {
      clockMode: state.clockMode,
      gameHour: state.gameHour,
      dayNumber: state.dayNumber,
      season,
    };
    saveClock(next);
    set({ season });
    const cfg = SEASON_CONFIGS[season];
    useGameStore.getState().showToast(`${cfg.icon} Season changed to ${cfg.name} — ${cfg.advantage}`);
  },

  tickClock: (dtSeconds) => {
    const state = get();
    let currentHour = state.currentHour;
    let gameHour = state.gameHour;
    let dayNumber = state.dayNumber;
    let season = state.season;

    if (state.clockMode === 'true_time') {
      const real = getRealClockSnapshot();
      currentHour = real.hour;
      season = real.season;
    } else {
      // 1 game hour per 60 real seconds -> full 24h day every 24 real minutes
      gameHour += dtSeconds / 60;
      if (gameHour >= 24) {
        gameHour -= 24;
        dayNumber += 1;
        // Advance season every 3 in-game days
        if ((dayNumber - 1) % 3 === 0) {
          const nextIdx = (SEASON_ORDER.indexOf(season) + 1) % SEASON_ORDER.length;
          season = SEASON_ORDER[nextIdx];
          const cfg = SEASON_CONFIGS[season];
          useGameStore
            .getState()
            .showToast(`${cfg.icon} Welcome to ${cfg.name} (Day ${dayNumber})! ${cfg.advantage}`);
        }
      }
      currentHour = gameHour;
    }

    // Sync time-of-day lighting smoothly
    const desiredTod = timeOfDayFromHour(currentHour, season);
    if (useGameStore.getState().timeOfDay !== desiredTod) {
      useGameStore.setState({ timeOfDay: desiredTod });
    }

    set({ currentHour, gameHour, dayNumber, season });
  },
})));

// Periodic persistence for game_time progress
let clockSaveTimer: number | null = null;
useClockStore.subscribe((s) => {
  if (clockSaveTimer) return;
  clockSaveTimer = window.setTimeout(() => {
    clockSaveTimer = null;
    saveClock({
      clockMode: s.clockMode,
      gameHour: s.gameHour,
      dayNumber: s.dayNumber,
      season: s.season,
    });
  }, 5000);
});
