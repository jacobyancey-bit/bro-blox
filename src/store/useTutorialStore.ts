import { create } from 'zustand';
import { hmrSingleton } from '../utils/hmrSingleton';
import { useGameStore } from './useGameStore';
import { useLifeStore } from './useLifeStore';
import { useEconomyStore } from './useEconomyStore';
import { EMPLOYEE_SCHEMA_RULESET } from '../data/economySchema';
import { soundFX } from '../engine/soundEffects';

export const TUTORIAL_STORAGE_KEY = 'hearth_and_beam_tutorial_v1';

export type TutorialStep =
  | 'wake_up'
  | 'first_wall'
  | 'supply_shop'
  | 'meet_townsperson'
  | 'unlock_shop_and_npc'
  | 'free_play_ready'
  | 'done';

interface PersistedTutorial {
  step: TutorialStep;
  shopUnlockedByDemo: boolean;
  npcUnlockedName: string | null;
}

function loadTutorial(): PersistedTutorial {
  try {
    const raw = localStorage.getItem(TUTORIAL_STORAGE_KEY);
    if (!raw) {
      return {
        step: 'wake_up',
        shopUnlockedByDemo: false,
        npcUnlockedName: null,
      };
    }
    const p = JSON.parse(raw) as Partial<PersistedTutorial>;
    return {
      step: p.step ?? 'wake_up',
      shopUnlockedByDemo: !!p.shopUnlockedByDemo,
      npcUnlockedName: p.npcUnlockedName ?? null,
    };
  } catch {
    return {
      step: 'wake_up',
      shopUnlockedByDemo: false,
      npcUnlockedName: null,
    };
  }
}

function saveTutorial(data: PersistedTutorial) {
  try {
    localStorage.setItem(TUTORIAL_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // ignore
  }
}

function addCoins(amount: number) {
  const game = useGameStore.getState();
  const nextCoins = game.roleplayCoins + amount;
  try {
    localStorage.setItem('hearth_and_beam_coins_v1', String(nextCoins));
  } catch {
    // ignore
  }
  useGameStore.setState({ roleplayCoins: nextCoins });
}

interface TutorialState extends PersistedTutorial {
  startMorningDemo: () => void;
  wakeUpFromBed: () => void;
  advanceTo: (next: TutorialStep) => void;
  unlockFirstShopAndTownsperson: () => void;
  finishToFreePlay: () => void;
  skipDemo: () => void;
}

const initial = loadTutorial();

export const useTutorialStore = hmrSingleton('useTutorialStore', () => create<TutorialState>((set, get) => ({
  ...initial,

  startMorningDemo: () => {
    const game = useGameStore.getState();
    const life = useLifeStore.getState();

    // Return any player-placed furniture back to storage before resetting the starter lot
    if (!life.creative) {
      const toStore: Record<string, number> = {};
      for (const item of game.blueprint.furniture) {
        if (item.id === 'st-bed' || item.customGlbUrl) continue;
        toStore[item.type] = (toStore[item.type] ?? 0) + 1;
      }
      if (Object.keys(toStore).length > 0) {
        life.addToStorage(toStore);
      }
    }

    game.loadShowcaseBlueprint('starter-home-phase1');
    if (!game.showRoof) game.toggleRoof();
    game.setTimeOfDay('day');
    game.setMode('builder');
    game.requestBuilderWarp([-3.8, 0, -4.5], Math.PI * 0.25, 'Starter Cottage Bed');

    // Ensure starter building materials are waiting on the Supply Pallet
    const starterMats: Partial<Record<keyof typeof life.pallet, number>> = {};
    if ((life.pallet.sheathing ?? 0) < 4) starterMats.sheathing = 4 - (life.pallet.sheathing ?? 0);
    if ((life.pallet.siding ?? 0) < 4) starterMats.siding = 4 - (life.pallet.siding ?? 0);
    if ((life.pallet.shingles ?? 0) < 1) starterMats.shingles = 1;
    if ((life.pallet.tarp ?? 0) < 1) starterMats.tarp = 1;
    if (Object.keys(starterMats).length > 0) {
      life.addToPallet(starterMats);
    }

    const next: PersistedTutorial = {
      step: 'wake_up',
      shopUnlockedByDemo: false,
      npcUnlockedName: null,
    };
    saveTutorial(next);
    set(next);
  },

  wakeUpFromBed: () => {
    const game = useGameStore.getState();
    const life = useLifeStore.getState();

    // Ensure starter home & Play Mode are active, place player standing next to the camp bed
    if (game.mode !== 'builder') game.setMode('builder');
    game.requestBuilderWarp([-3.6, 0, -4.0], 0.35, 'Good Morning!');

    // Stock starter pallet materials if empty
    const starterMats: Partial<Record<keyof typeof life.pallet, number>> = {};
    if ((life.pallet.sheathing ?? 0) < 4) starterMats.sheathing = 4 - (life.pallet.sheathing ?? 0);
    if ((life.pallet.siding ?? 0) < 4) starterMats.siding = 4 - (life.pallet.siding ?? 0);
    if ((life.pallet.shingles ?? 0) < 1) starterMats.shingles = 1;
    if (Object.keys(starterMats).length > 0) {
      life.addToPallet(starterMats);
    }

    // Refresh morning energy and give a cozy +25 star morning allowance
    life.addNeeds({ energy: 100, fun: 20 });
    addCoins(25);
    soundFX.playRewardChime();
    game.showToast(
      '🌅 Good morning! You stretched out of bed (+25 ⭐ Morning Allowance). Head to your Supply Pallet!'
    );

    const next: PersistedTutorial = {
      ...get(),
      step: 'first_wall',
    };
    saveTutorial(next);
    set(next);
  },

  advanceTo: (nextStep) => {
    if (get().step === nextStep || get().step === 'done') return;
    soundFX.playPop();
    const next: PersistedTutorial = {
      step: nextStep,
      shopUnlockedByDemo: get().shopUnlockedByDemo,
      npcUnlockedName: get().npcUnlockedName,
    };
    saveTutorial(next);
    set(next);
  },

  unlockFirstShopAndTownsperson: () => {
    const game = useGameStore.getState();
    const econ = useEconomyStore.getState();

    // 1. Unlock East Street (Oak & Beam Lumber Yard + Bright Spark Electronics!)
    if (!game.unlockedStreets.east) {
      game.toggleStreetExpansion('east');
    }

    // 2. Welcome a brand-new Townsperson ("Maya — Shopkeeper & Finishing Carpenter")
    //    and unlock Millwork, Siding & Paint Co. so the town economy visibly grows!
    const npcName = 'Maya';
    const alreadyHasMaya = econ.employees.some((e) => e.id === 'npc-demo-maya');
    const nextIndustries = { ...econ.industries };
    if (!nextIndustries.finishing.unlocked) {
      nextIndustries.finishing = {
        ...nextIndustries.finishing,
        unlocked: true,
        level: 1,
        stock: 18,
        demand: 1.6,
        priceMultiplier: 1.0,
      };
    }

    const nextEmployees = alreadyHasMaya
      ? econ.employees
      : [
          ...econ.employees,
          {
            id: 'npc-demo-maya',
            name: npcName,
            role: 'Finishing Carpenter & Shopkeeper',
            industryId: 'finishing' as const,
            basePace: EMPLOYEE_SCHEMA_RULESET.npcBasePace,
            wallet: 24,
            needs: { food: 85, rest: 88, comfort: 82, housing: 85 },
            lastAction: 'Just opened Oak & Beam Lumber Shop on East Street!',
          },
        ];

    useEconomyStore.setState({
      industries: nextIndustries,
      employees: nextEmployees,
      recentEvents: [
        '🏪 East Street opened! Oak & Beam Lumber Shop & Maya (Finishing Carpenter) joined Maple Creek!',
        ...econ.recentEvents,
      ].slice(0, 8),
    });

    // 3. Award Welcome Builder Bonus
    addCoins(75);
    soundFX.playRewardChime();
    game.showToast(
      '🎉 Unlocked East Street, Oak & Beam Shop, and new townsperson Maya (+75 ⭐)!'
    );

    const next: PersistedTutorial = {
      step: 'free_play_ready',
      shopUnlockedByDemo: true,
      npcUnlockedName: npcName,
    };
    saveTutorial(next);
    set(next);
  },

  finishToFreePlay: () => {
    soundFX.playRewardChime();
    useGameStore
      .getState()
      .showToast(
        '🌟 Free Play & Roam Unlocked! Build your Starter Cottage, expand streets, drive around town, and create freely!'
      );
    const next: PersistedTutorial = {
      step: 'done',
      shopUnlockedByDemo: true,
      npcUnlockedName: get().npcUnlockedName ?? 'Maya',
    };
    saveTutorial(next);
    set(next);
  },

  skipDemo: () => {
    const next: PersistedTutorial = {
      step: 'done',
      shopUnlockedByDemo: get().shopUnlockedByDemo,
      npcUnlockedName: get().npcUnlockedName,
    };
    saveTutorial(next);
    set(next);
  },
})));
