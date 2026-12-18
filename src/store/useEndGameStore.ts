import { create } from 'zustand';
import { hmrSingleton } from '../utils/hmrSingleton';
import { useGameStore } from './useGameStore';
import { useWeatherStore } from './useWeatherStore';
import { useEconomyStore } from './useEconomyStore';
import { useStarterJourneyStore, STARTER_PHASES } from './useStarterJourneyStore';
import { INDUSTRY_ORDER } from '../data/economySchema';
import { getMinWallCondition } from './useRepairCrewStore';
import { soundFX } from '../engine/soundEffects';
import { ambientSoundEngine } from '../engine/ambientSoundEngine';
import type { HouseBlueprint } from '../types/architecture';
import type { WallWeatherHealth } from './useWeatherStore';
import type { IndustryRuntime } from './useEconomyStore';
import type { IndustryId } from '../data/economySchema';

export const ENDGAME_STORAGE_KEY = 'hearth_and_beam_endgame_v1';

export type CharterPillarId =
  | 'starter_home'
  | 'storm_ready'
  | 'booming_economy'
  | 'full_town_map'
  | 'master_architect';

export interface CharterPillarEval {
  id: CharterPillarId;
  title: string;
  icon: string;
  description: string;
  progressText: string;
  pct: number;
  done: boolean;
  actionLabel: string;
}

export interface EndGameSnapshot {
  pillars: CharterPillarEval[];
  completedCount: number;
  allPillarsDone: boolean;
  overallPct: number;
}

/**
 * Pure, testable evaluator for the 5 Maple Creek Grand Charter End-Game Pillars.
 */
export function evaluateGrandCharter(input: {
  blueprint: HouseBlueprint;
  showRoof: boolean;
  roleplayCoins: number;
  unlockedStreets: { west: boolean; east: boolean; south: boolean; farm: boolean };
  wallHealth: Record<string, WallWeatherHealth>;
  industries: Record<IndustryId, IndustryRuntime>;
  claimedStarterPhases: string[];
}): EndGameSnapshot {
  const {
    blueprint,
    showRoof,
    roleplayCoins,
    unlockedStreets,
    wallHealth,
    industries,
    claimedStarterPhases,
  } = input;

  // Pillar 1: Starter Cottage Journey (at least 5 of 6 starter phases claimed, or fully finished house)
  const starterDoneCount = Math.min(STARTER_PHASES.length, claimedStarterPhases.length);
  const starterDone = starterDoneCount >= 5;

  // Pillar 2: Storm-Ready Home (all exterior walls have sheathing+siding, roof shingled, 0 failed walls)
  const extWalls = blueprint.walls.filter((w) => w.isExterior);
  const wrappedWalls = extWalls.filter(
    (w) => w.layers.hasSheathing && w.layers.hasExteriorSiding
  ).length;
  const roofSealed = showRoof && !!blueprint.roof?.hasShingles;
  const failedWalls = Object.entries(wallHealth).filter(
    ([k, h]) => k.startsWith(`${blueprint.id}::`) && getMinWallCondition(h) < 30
  ).length;
  const stormTotal = Math.max(1, extWalls.length) + 1;
  const stormCurrent = wrappedWalls + (roofSealed ? 1 : 0);
  const stormDone = extWalls.length > 0 && wrappedWalls === extWalls.length && roofSealed && failedWalls === 0;

  // Pillar 3: Booming Town Economy (all 6 industries unlocked across Tiers 1-3)
  const unlockedInd = INDUSTRY_ORDER.filter((id) => industries[id]?.unlocked).length;
  const economyDone = unlockedInd >= INDUSTRY_ORDER.length;

  // Pillar 4: Full Maple Creek Map (all 4 neighborhood streets expanded)
  const streetCount =
    (unlockedStreets.west ? 1 : 0) +
    (unlockedStreets.east ? 1 : 0) +
    (unlockedStreets.south ? 1 : 0) +
    (unlockedStreets.farm ? 1 : 0);
  const mapDone = streetCount >= 4;

  // Pillar 5: Master Town Architect (500+ Roleplay Stars)
  const starsTarget = 500;
  const starsDone = roleplayCoins >= starsTarget;

  const pillars: CharterPillarEval[] = [
    {
      id: 'starter_home',
      title: '1. Complete Your Starter Cottage',
      icon: '🏡',
      description: 'Finish at least 5 of the 6 Starter Cottage construction & furnishing phases.',
      progressText: `${starterDoneCount}/6 phases claimed`,
      pct: Math.min(100, Math.round((starterDoneCount / 5) * 100)),
      done: starterDone,
      actionLabel: 'View Starter Tracker',
    },
    {
      id: 'storm_ready',
      title: '2. Storm-Ready Master Build',
      icon: '⛈️',
      description: 'Close in sheathing & siding, shingle the roof, and keep zero failed walls.',
      progressText:
        failedWalls > 0
          ? `${failedWalls} failed wall(s) need repair`
          : `${wrappedWalls}/${extWalls.length} walls · Roof ${roofSealed ? 'Shingled' : 'Open'}`,
      pct: Math.min(100, Math.round((stormCurrent / stormTotal) * 100)),
      done: stormDone,
      actionLabel: 'Call Repair Crew',
    },
    {
      id: 'booming_economy',
      title: '3. Thriving 3-Tier Town Economy',
      icon: '📈',
      description: 'Grow upstream businesses at 4× pace until all 6 town industries are active.',
      progressText: `${unlockedInd}/${INDUSTRY_ORDER.length} industries open`,
      pct: Math.round((unlockedInd / INDUSTRY_ORDER.length) * 100),
      done: economyDone,
      actionLabel: 'Open Town Economy',
    },
    {
      id: 'full_town_map',
      title: '4. Full Maple Creek Neighborhood',
      icon: '🚦',
      description: 'Expand East, West, South & Farmstead streets (upgrading Maple St to Traffic Lights).',
      progressText: `${streetCount}/4 streets expanded`,
      pct: Math.round((streetCount / 4) * 100),
      done: mapDone,
      actionLabel: 'Open Jobs & Streets',
    },
    {
      id: 'master_architect',
      title: '5. Master Town Architect Rank',
      icon: '⭐',
      description: 'Reach 500 Roleplay Stars through builds, shifts, jobs, and milestones.',
      progressText: `${Math.min(starsTarget, roleplayCoins)}/${starsTarget} ⭐`,
      pct: Math.min(100, Math.round((roleplayCoins / starsTarget) * 100)),
      done: starsDone,
      actionLabel: 'Earn Stars in Jobs',
    },
  ];

  const completedCount = pillars.filter((p) => p.done).length;
  const overallPct = Math.round(pillars.reduce((s, p) => s + p.pct, 0) / pillars.length);

  return {
    pillars,
    completedCount,
    allPillarsDone: completedCount === pillars.length,
    overallPct,
  };
}

interface PersistedEndGame {
  charterClaimed: boolean;
  claimedAtIso: string | null;
  architectName: string;
}

function loadEndGame(): PersistedEndGame {
  try {
    const raw = localStorage.getItem(ENDGAME_STORAGE_KEY);
    if (!raw) return { charterClaimed: false, claimedAtIso: null, architectName: 'Master Architect' };
    const p = JSON.parse(raw) as Partial<PersistedEndGame>;
    return {
      charterClaimed: !!p.charterClaimed,
      claimedAtIso: p.claimedAtIso ?? null,
      architectName: p.architectName || 'Master Architect',
    };
  } catch {
    return { charterClaimed: false, claimedAtIso: null, architectName: 'Master Architect' };
  }
}

function saveEndGame(data: PersistedEndGame) {
  try {
    localStorage.setItem(ENDGAME_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // ignore
  }
}

interface EndGameState extends PersistedEndGame {
  modalOpen: boolean;
  setModalOpen: (open: boolean) => void;
  setArchitectName: (name: string) => void;
  claimGrandCharter: () => boolean;
}

const initial = loadEndGame();

export const useEndGameStore = hmrSingleton('useEndGameStore', () => create<EndGameState>((set, get) => ({
  ...initial,
  modalOpen: false,

  setModalOpen: (open) => set({ modalOpen: open }),

  setArchitectName: (architectName) => {
    const next = {
      charterClaimed: get().charterClaimed,
      claimedAtIso: get().claimedAtIso,
      architectName: architectName.slice(0, 32),
    };
    saveEndGame(next);
    set({ architectName: next.architectName });
  },

  claimGrandCharter: () => {
    if (get().charterClaimed) return true;

    const game = useGameStore.getState();
    const weather = useWeatherStore.getState();
    const econ = useEconomyStore.getState();
    const starter = useStarterJourneyStore.getState();

    const snap = evaluateGrandCharter({
      blueprint: game.blueprint,
      showRoof: game.showRoof,
      roleplayCoins: game.roleplayCoins,
      unlockedStreets: game.unlockedStreets,
      wallHealth: weather.wallHealth,
      industries: econ.industries,
      claimedStarterPhases: starter.claimedPhases,
    });

    if (!snap.allPillarsDone) {
      game.showToast(
        `🏆 Complete all 5 Grand Charter pillars first (${snap.completedCount}/5 done)!`
      );
      return false;
    }

    const next: PersistedEndGame = {
      charterClaimed: true,
      claimedAtIso: new Date().toISOString(),
      architectName: get().architectName || 'Master Architect',
    };
    saveEndGame(next);
    set(next);

    soundFX.playRewardChime();
    ambientSoundEngine.playGrandFanfare(game.isMuted);
    game.triggerParticles([0, 6, 62], '#f59e0b');
    game.showToast(
      '🏆 MAPLE CREEK GRAND CHARTER CLAIMED! The Golden Clocktower Plaza has been built across Maple Street!'
    );
    return true;
  },
})));
