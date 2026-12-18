import { create } from 'zustand';
import { hmrSingleton } from '../utils/hmrSingleton';
import {
  EMPLOYEE_SCHEMA_RULESET,
  INDUSTRY_ORDER,
  INDUSTRY_ROLES,
  INDUSTRY_SCHEMAS,
  IndustryId,
  NPC_NAME_POOL,
  NpcEmployee,
  computeEmployeeEffectivePace,
  computePriceMultiplier,
} from '../data/economySchema';
import { MATERIAL_ORDER, MaterialId } from '../data/interactions';
import { JobId } from '../data/jobs';
import { useGameStore } from './useGameStore';
import { useLifeStore } from './useLifeStore';
import { useTutorialStore } from './useTutorialStore';

export const ECONOMY_STORAGE_KEY = 'hearth_and_beam_economy_v1';
export const SHIFT_DURATION_SEC = 75;
export const ECONOMY_TICK_SEC = 5;

export interface IndustryRuntime {
  id: IndustryId;
  unlocked: boolean;
  level: number;
  xp: number;
  stock: number;
  demand: number;
  priceMultiplier: number;
  lastOutputPerTick: number;
  npcPace: number;
  playerPace: number;
  totalProduced: number;
}

interface PersistedEconomy {
  industries: Record<IndustryId, IndustryRuntime>;
  employees: NpcEmployee[];
  nextNpcIdx: number;
  playerShiftIndustryId: IndustryId | null;
  shiftSecondsLeft: number;
  recentEvents: string[];
  playerWageCarry: number;
}

function createNpc(industryId: IndustryId, idx: number): NpcEmployee {
  const roles = INDUSTRY_ROLES[industryId];
  return {
    id: `npc-${industryId}-${idx}`,
    name: NPC_NAME_POOL[idx % NPC_NAME_POOL.length],
    role: roles[idx % roles.length],
    industryId,
    basePace: EMPLOYEE_SCHEMA_RULESET.npcBasePace,
    wallet: 14 + (idx % 4) * 4,
    needs: {
      food: 72 + (idx % 5) * 4,
      rest: 76 + (idx % 4) * 5,
      comfort: 68 + (idx % 6) * 4,
      housing: 74 + (idx % 3) * 6,
    },
    lastAction: 'Just started shift',
  };
}

function createInitialEconomy(): PersistedEconomy {
  const industries = {} as Record<IndustryId, IndustryRuntime>;
  const employees: NpcEmployee[] = [];
  let nextNpcIdx = 0;

  for (const id of INDUSTRY_ORDER) {
    const def = INDUSTRY_SCHEMAS[id];
    const unlocked = def.tier === 1;
    industries[id] = {
      id,
      unlocked,
      level: unlocked ? 1 : 0,
      xp: 0,
      stock: unlocked ? 24 : 0,
      demand: unlocked ? def.baseDemandPerTick : 0,
      priceMultiplier: 1.0,
      lastOutputPerTick: 0,
      npcPace: unlocked ? def.starterNpcs * EMPLOYEE_SCHEMA_RULESET.npcBasePace : 0,
      playerPace: 0,
      totalProduced: 0,
    };
    if (unlocked) {
      for (let i = 0; i < def.starterNpcs; i++) {
        employees.push(createNpc(id, nextNpcIdx++));
      }
    }
  }

  return {
    industries,
    employees,
    nextNpcIdx,
    playerShiftIndustryId: null,
    shiftSecondsLeft: 0,
    recentEvents: [
      '🏘️ Oak & Beam Timber Mill and Maple Street Bakery opened for business!',
    ],
    playerWageCarry: 0,
  };
}

function loadPersistedEconomy(): PersistedEconomy {
  const fallback = createInitialEconomy();
  try {
    const raw = localStorage.getItem(ECONOMY_STORAGE_KEY);
    if (!raw) return fallback;
    const p = JSON.parse(raw) as Partial<PersistedEconomy>;
    if (!p.industries || !Array.isArray(p.employees)) return fallback;

    const mergedIndustries = { ...fallback.industries };
    for (const id of INDUSTRY_ORDER) {
      if (p.industries[id]) {
        mergedIndustries[id] = { ...fallback.industries[id], ...p.industries[id] };
      }
    }

    return {
      industries: mergedIndustries,
      employees: p.employees.length > 0 ? p.employees : fallback.employees,
      nextNpcIdx: typeof p.nextNpcIdx === 'number' ? p.nextNpcIdx : fallback.nextNpcIdx,
      playerShiftIndustryId: p.playerShiftIndustryId ?? null,
      shiftSecondsLeft:
        typeof p.shiftSecondsLeft === 'number'
          ? p.shiftSecondsLeft
          : p.playerShiftIndustryId
          ? SHIFT_DURATION_SEC
          : 0,
      recentEvents: Array.isArray(p.recentEvents) ? p.recentEvents.slice(0, 8) : fallback.recentEvents,
      playerWageCarry: typeof p.playerWageCarry === 'number' ? p.playerWageCarry : 0,
    };
  } catch {
    return fallback;
  }
}

function syncMarketToLifeStore(industries: Record<IndustryId, IndustryRuntime>) {
  const nextMarket = {} as Record<MaterialId, number>;
  for (const mat of MATERIAL_ORDER) {
    nextMarket[mat] = 1.0;
  }
  for (const id of INDUSTRY_ORDER) {
    const def = INDUSTRY_SCHEMAS[id];
    const rt = industries[id];
    const mult = rt.unlocked ? rt.priceMultiplier : 1.0;
    for (const mat of def.outputsMaterials) {
      nextMarket[mat] = mult;
    }
  }
  useLifeStore.setState({ market: nextMarket });
}

interface EconomyState extends PersistedEconomy {
  modalOpen: boolean;
  setModalOpen: (open: boolean) => void;
  joinShift: (industryId: IndustryId) => void;
  leaveShift: () => void;
  tick: () => void;
  resetEconomy: () => void;
}

const initial = loadPersistedEconomy();

export const useEconomyStore = hmrSingleton('useEconomyStore', () => create<EconomyState>((set, get) => ({
  ...initial,
  modalOpen: false,

  setModalOpen: (open) => set({ modalOpen: open }),

  joinShift: (industryId) => {
    const ind = get().industries[industryId];
    if (!ind || !ind.unlocked) {
      useGameStore
        .getState()
        .showToast('🔒 Grow the upstream industry first to unlock this workplace!');
      return;
    }
    const def = INDUSTRY_SCHEMAS[industryId];
    set({ playerShiftIndustryId: industryId, shiftSecondsLeft: SHIFT_DURATION_SEC });
    useGameStore
      .getState()
      .showToast(
        `${def.icon} Clocked in at ${def.shortName} (${SHIFT_DURATION_SEC}s shift)! Adding +1.00× speed (4× one NPC) & earning ⭐ wages!`
      );
  },

  leaveShift: () => {
    if (!get().playerShiftIndustryId) return;
    set({ playerShiftIndustryId: null, shiftSecondsLeft: 0 });
    useGameStore.getState().showToast('👋 Clocked out of your industry shift.');
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('hb:work-completed'));
    }
  },

  tick: () => {
    const state = get();
    const rules = EMPLOYEE_SCHEMA_RULESET;
    const game = useGameStore.getState();

    // Determine if player is actively helping an industry (via Shift OR linked Neighborhood Job)
    let activePlayerIndustry: IndustryId | null = state.playerShiftIndustryId;
    if (!activePlayerIndustry && game.activeJob) {
      const linked = INDUSTRY_ORDER.find(
        (id) => INDUSTRY_SCHEMAS[id].linkedJobId === game.activeJob?.id
      );
      if (linked && state.industries[linked].unlocked) {
        activePlayerIndustry = linked;
      }
    }

    const nextIndustries: Record<IndustryId, IndustryRuntime> = {} as Record<
      IndustryId,
      IndustryRuntime
    >;
    for (const id of INDUSTRY_ORDER) {
      nextIndustries[id] = { ...state.industries[id] };
    }

    const events = [...state.recentEvents];
    const pushEvent = (msg: string) => {
      events.unshift(msg);
      if (events.length > 8) events.length = 8;
    };

    // Track extra demand generated by employee needs & downstream industries this tick
    const dynamicDemand: Record<IndustryId, number> = {
      timber: 0,
      bakery: 0,
      finishing: 0,
      garden: 0,
      logistics: 0,
      housing: 0,
    };

    // 1. Update NPC Employees: drain needs, earn wages, spend on town wants/needs
    const nextEmployees: NpcEmployee[] = state.employees.map((emp) => {
      const ind = nextIndustries[emp.industryId];
      const needs = { ...emp.needs };
      let wallet = emp.wallet;
      let lastAction = emp.lastAction;

      // Drain needs slightly each tick
      needs.food = Math.max(5, needs.food - rules.needDrainPerTick.food);
      needs.rest = Math.max(5, needs.rest - rules.needDrainPerTick.rest);
      needs.comfort = Math.max(5, needs.comfort - rules.needDrainPerTick.comfort);
      needs.housing = Math.max(5, needs.housing - rules.needDrainPerTick.housing);

      // Earn wage scaled by industry demand multiplier
      const effPace = computeEmployeeEffectivePace({ ...emp, needs });
      const wage = rules.baseNpcWagePerTick * (ind?.priceMultiplier ?? 1.0) * (effPace / rules.npcBasePace);
      wallet = Math.min(250, +(wallet + wage).toFixed(2));

      // Apply spending rules: turn low needs into real demand for town industries!
      let spentThisTick = false;
      for (const rule of rules.spendingRules) {
        if (needs[rule.need] < rule.triggerBelow && wallet >= rule.cost) {
          const target = nextIndustries[rule.targetIndustry];
          // Even if target isn't unlocked yet, employee want registers as latent demand
          dynamicDemand[rule.targetIndustry] += 0.55;
          if (target.unlocked && target.stock >= 0.5) {
            target.stock = Math.max(0, target.stock - 0.65);
            wallet = +(wallet - rule.cost).toFixed(2);
            needs[rule.need] = Math.min(100, needs[rule.need] + rule.restoreAmount);
            lastAction = `${rule.label} (-${rule.cost} ⭐)`;
            spentThisTick = true;
            break;
          }
        }
      }

      if (!spentThisTick) {
        lastAction = `Working at ${INDUSTRY_SCHEMAS[emp.industryId].shortName} (${Math.round(
          (effPace / rules.npcBasePace) * 100
        )}% eff)`;
      }

      return { ...emp, needs, wallet, lastAction };
    });

    // 2. Downstream industries pull supply from upstream industries
    for (const id of INDUSTRY_ORDER) {
      const def = INDUSTRY_SCHEMAS[id];
      const rt = nextIndustries[id];
      if (!rt.unlocked) continue;
      if (def.builtOn) {
        // Active downstream industry creates real demand on its upstream supplier!
        dynamicDemand[def.builtOn.industryId] += 0.45 * rt.level;
      }
    }

    // 3. Calculate production per industry: NPCs (0.25x each) + Player (1.0x = 4x NPC!)
    let nextNpcIdx = state.nextNpcIdx;
    let playerWageCarry = state.playerWageCarry;

    for (const id of INDUSTRY_ORDER) {
      const def = INDUSTRY_SCHEMAS[id];
      const rt = nextIndustries[id];
      if (!rt.unlocked) continue;

      const workers = nextEmployees.filter((e) => e.industryId === id);
      const npcPace = workers.reduce((sum, e) => sum + computeEmployeeEffectivePace(e), 0);
      const playerPace = activePlayerIndustry === id ? rules.playerWorkerPace : 0;
      const totalPace = npcPace + playerPace;

      // Upstream bonus if upstream industry has healthy stock
      let upstreamMult = 1.0;
      if (def.builtOn) {
        const up = nextIndustries[def.builtOn.industryId];
        if (up.stock >= 8) {
          upstreamMult = 1.15;
          up.stock = Math.max(0, up.stock - 0.35 * rt.level);
        } else if (up.stock < 2) {
          upstreamMult = 0.7;
        }
      }

      const output = totalPace * def.baseOutputPerPace * (1 + (rt.level - 1) * 0.2) * upstreamMult;
      const demand = def.baseDemandPerTick * (1 + (rt.level - 1) * 0.25) + dynamicDemand[id];

      rt.npcPace = +npcPace.toFixed(2);
      rt.playerPace = playerPace;
      rt.lastOutputPerTick = +output.toFixed(2);
      rt.demand = +demand.toFixed(2);
      rt.stock = Math.max(0, Math.min(120, +(rt.stock + output - demand * 0.55).toFixed(2)));
      rt.totalProduced = +(rt.totalProduced + output).toFixed(1);
      rt.priceMultiplier = computePriceMultiplier(rt.stock, rt.demand);

      // Slow, cozy industry growth: passive NPCs crawl along gently so the town never runs ahead
      // of the player, while joining a shift or completing jobs gives a clear, rewarding boost!
      const tutorialActive = useTutorialStore.getState().step !== 'done';
      if (!tutorialActive || playerPace > 0) {
        rt.xp += output * (playerPace > 0 ? 0.85 : 0.16);
      }
      const neededXp = def.xpPerLevel * rt.level * rt.level;
      if (rt.level < 4 && rt.xp >= neededXp) {
        rt.xp -= neededXp;
        rt.level += 1;
        pushEvent(`📈 ${def.icon} ${def.shortName} grew to Level ${rt.level}!`);
        if (useTutorialStore.getState().step === 'done') {
          game.showToast(`📈 ${def.icon} ${def.name} grew to Level ${rt.level}!`);
        }

        // Recruit a new NPC worker when the industry expands
        if (workers.length < 5) {
          const newcomer = createNpc(id, nextNpcIdx++);
          nextEmployees.push(newcomer);
          pushEvent(`👷 ${newcomer.name} joined ${def.shortName} as a ${newcomer.role}!`);
        }
      }

      // Pay player live shift wages!
      if (playerPace > 0) {
        playerWageCarry += rules.basePlayerWagePerTick * rt.priceMultiplier;
        if (playerWageCarry >= 5) {
          const payout = Math.floor(playerWageCarry);
          playerWageCarry -= payout;
          const newCoins = game.roleplayCoins + payout;
          try {
            localStorage.setItem('hearth_and_beam_coins_v1', String(newCoins));
          } catch {
            // ignore
          }
          useGameStore.setState({ roleplayCoins: newCoins });
        }
      }
    }

    // 4. Check self-building spinoff unlocks (big upstream industry unlocks downstream industries!)
    for (const id of INDUSTRY_ORDER) {
      const def = INDUSTRY_SCHEMAS[id];
      const rt = nextIndustries[id];
      if (rt.unlocked || !def.builtOn) continue;

      const upstream = nextIndustries[def.builtOn.industryId];
      if (upstream.unlocked && upstream.level >= def.builtOn.minLevel) {
        rt.unlocked = true;
        rt.level = 1;
        rt.stock = 24;
        rt.demand = def.baseDemandPerTick;
        rt.priceMultiplier = 1.0;

        for (let i = 0; i < def.starterNpcs; i++) {
          nextEmployees.push(createNpc(id, nextNpcIdx++));
        }

        const msg = `🎉 New Industry Spawned! ${def.icon} ${def.name} opened because ${INDUSTRY_SCHEMAS[def.builtOn.industryId].shortName} grew big!`;
        pushEvent(msg);
        if (useTutorialStore.getState().step === 'done') {
          game.showToast(msg);
        }
      }
    }

    syncMarketToLifeStore(nextIndustries);

    // Timed shift countdown: auto clock-out after SHIFT_DURATION_SEC so idle Stars don't climb forever
    let nextPlayerShiftId = state.playerShiftIndustryId;
    let nextShiftSecondsLeft = state.shiftSecondsLeft;
    if (nextPlayerShiftId) {
      nextShiftSecondsLeft = Math.max(0, nextShiftSecondsLeft - ECONOMY_TICK_SEC);
      if (nextShiftSecondsLeft <= 0) {
        const finishedDef = INDUSTRY_SCHEMAS[nextPlayerShiftId];
        nextPlayerShiftId = null;
        nextShiftSecondsLeft = 0;
        game.showToast(
          `⏰ Shift complete at ${finishedDef.shortName}! Great hustle — clock back in anytime.`
        );
      }
    }

    set({
      industries: nextIndustries,
      employees: nextEmployees,
      nextNpcIdx,
      playerShiftIndustryId: nextPlayerShiftId,
      shiftSecondsLeft: nextShiftSecondsLeft,
      recentEvents: events,
      playerWageCarry,
    });
  },

  resetEconomy: () => {
    const fresh = createInitialEconomy();
    syncMarketToLifeStore(fresh.industries);
    set(fresh);
  },
})));

// Debounced save to localStorage (hearth_and_beam_economy_v1)
let econSaveTimer: ReturnType<typeof setTimeout> | null = null;
useEconomyStore.subscribe((s) => {
  if (econSaveTimer) clearTimeout(econSaveTimer);
  econSaveTimer = setTimeout(() => {
    try {
      const payload: PersistedEconomy = {
        industries: s.industries,
        employees: s.employees,
        nextNpcIdx: s.nextNpcIdx,
        playerShiftIndustryId: s.playerShiftIndustryId,
        shiftSecondsLeft: s.shiftSecondsLeft,
        recentEvents: s.recentEvents,
        playerWageCarry: s.playerWageCarry,
      };
      localStorage.setItem(ECONOMY_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore
    }
  }, 2000);
});

// Sync initial market multipliers on startup
syncMarketToLifeStore(initial.industries);

/**
 * Returns the live dynamic Star reward for a Neighborhood Job based on its linked industry's demand!
 */
export function getDynamicJobReward(jobId: JobId, baseReward: number): {
  reward: number;
  multiplier: number;
  industryId?: IndustryId;
} {
  const industryId = INDUSTRY_ORDER.find((id) => INDUSTRY_SCHEMAS[id].linkedJobId === jobId);
  if (!industryId) return { reward: baseReward, multiplier: 1.0 };
  const ind = useEconomyStore.getState().industries[industryId];
  if (!ind || !ind.unlocked) return { reward: baseReward, multiplier: 1.0, industryId };
  return {
    reward: Math.max(10, Math.round(baseReward * ind.priceMultiplier)),
    multiplier: ind.priceMultiplier,
    industryId,
  };
}

// Wrap advanceOrCompleteJob so completing a Neighborhood Job awards any dynamic demand bonus
// AND gives a burst of production & XP to its linked town industry!
{
  const originalAdvance = useGameStore.getState().advanceOrCompleteJob;
  useGameStore.setState({
    advanceOrCompleteJob: () => {
      const before = useGameStore.getState().activeJob;
      const coinsBefore = useGameStore.getState().roleplayCoins;
      originalAdvance();
      const after = useGameStore.getState().activeJob;
      // Job just completed!
      if (before && !after) {
        const earnedBase = Math.max(0, useGameStore.getState().roleplayCoins - coinsBefore);
        const dyn = getDynamicJobReward(before.id, earnedBase);
        const bonus = dyn.reward - earnedBase;
        if (bonus > 0) {
          const nextCoins = useGameStore.getState().roleplayCoins + bonus;
          try {
            localStorage.setItem('hearth_and_beam_coins_v1', String(nextCoins));
          } catch {
            // ignore
          }
          useGameStore.setState({ roleplayCoins: nextCoins });
          useGameStore
            .getState()
            .showToast(`Job Complete! Earned +${dyn.reward} ⭐ (includes +${bonus} ⭐ demand bonus)!`);
        }
        if (dyn.industryId) {
          const econ = useEconomyStore.getState();
          const ind = econ.industries[dyn.industryId];
          if (ind && ind.unlocked) {
            useEconomyStore.setState({
              industries: {
                ...econ.industries,
                [dyn.industryId]: {
                  ...ind,
                  stock: Math.min(120, +(ind.stock + 10).toFixed(2)),
                  xp: ind.xp + 22,
                },
              },
            });
          }
        }
      }
    },
  });
}
