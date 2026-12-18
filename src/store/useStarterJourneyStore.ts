import { create } from 'zustand';
import { hmrSingleton } from '../utils/hmrSingleton';
import { useGameStore } from './useGameStore';
import { useLifeStore } from './useLifeStore';
import { useEconomyStore } from './useEconomyStore';
import { soundFX } from '../engine/soundEffects';
import { HouseBlueprint } from '../types/architecture';
import { MaterialId } from '../data/interactions';

export const STARTER_JOURNEY_STORAGE_KEY = 'hearth_and_beam_starter_journey_v1';

export type StarterPhaseId =
  | 'phase1_shell'
  | 'phase2_roof'
  | 'phase3_drywall'
  | 'phase4_paint'
  | 'phase5_furnish'
  | 'phase6_town';

export interface StarterPhaseDef {
  id: StarterPhaseId;
  stepNum: number;
  title: string;
  shortTitle: string;
  icon: string;
  rewardStars: number;
  goalText: string;
  whyScience: string;
  howToHint: string;
  actionLabel: string;
  actionKind: 'shop' | 'play_mode' | 'build_mode' | 'repair_crew' | 'economy' | 'jobs';
}

export const STARTER_PHASES: StarterPhaseDef[] = [
  {
    id: 'phase1_shell',
    stepNum: 1,
    title: 'Close In the Shell (Sheathing & Siding)',
    shortTitle: 'Sheathing & Siding',
    icon: '🪵',
    rewardStars: 150,
    goalText: 'Install OSB sheathing and exterior siding on all 4 exterior walls.',
    whyScience:
      'OSB sheathing ties the 2×4 studs into a rigid box against wind, and exterior siding sheds rain before it can soak the framing!',
    howToHint:
      'In Play Mode, carry OSB Sheathing & Siding from your Supply Pallet to each wall (or hire HearthGuard Crew!).',
    actionLabel: '📦 Supply Shop',
    actionKind: 'shop',
  },
  {
    id: 'phase2_roof',
    stepNum: 2,
    title: 'Seal the Roof with Shingles',
    shortTitle: 'Roof Shingles',
    icon: '🏠',
    rewardStars: 150,
    goalText: 'Install asphalt shingles onto the open roof rafters.',
    whyScience:
      'Overlapping roof shingles channel rainwater off the rafters so your insulation and drywall stay bone-dry in storms.',
    howToHint:
      'Select the Shingles tool (Key 4) in Carpentry and click the glowing open roof rafters (or hire HearthGuard Crew)!',
    actionLabel: '🚐 Or Call Crew',
    actionKind: 'repair_crew',
  },
  {
    id: 'phase3_drywall',
    stepNum: 3,
    title: 'Insulate & Hang 4′×8′ Drywall',
    shortTitle: 'Insulate & Drywall',
    icon: '🧱',
    rewardStars: 120,
    goalText: 'Tuck R-15 insulation and hang drywall sheets across all 4 walls.',
    whyScience:
      'Fiberglass insulation traps warm air between the 16" O.C. studs, while gypsum drywall forms fire-resistant interior rooms.',
    howToHint:
      'Walk inside in Play Mode and use Insulation Rolls & Drywall Sheets from your pallet (or Insulate / Drywall tools).',
    actionLabel: '🚶 Enter Play Mode',
    actionKind: 'play_mode',
  },
  {
    id: 'phase4_paint',
    stepNum: 4,
    title: 'Mud, Prime & Paint Your First Wall',
    shortTitle: 'Mud, Prime & Paint',
    icon: '🎨',
    rewardStars: 160,
    goalText: 'Mud & prime all 4 exterior walls, then paint at least one interior wall (paint is free with Brush/Roller!).',
    whyScience:
      'Joint compound hides seams, primer seals thirsty paper so paint goes on evenly, and satin/eggshell paint protects the finish.',
    howToHint:
      'Use Joint Mud → Primer → Paintbrush or Roller on your drywall walls in Play Mode!',
    actionLabel: '🚶 Paint in Play Mode',
    actionKind: 'play_mode',
  },
  {
    id: 'phase5_furnish',
    stepNum: 5,
    title: 'Furnish Your Cozy Starter Home',
    shortTitle: 'Cozy Furnishings',
    icon: '🛋️',
    rewardStars: 120,
    goalText: 'Place at least 3 furniture or decor pieces inside your home.',
    whyScience:
      'Furniture turns a finished shell into a livable home—click beds, sofas, and counters in Play Mode to fill your daily needs!',
    howToHint:
      'Buy cozy furniture in the Shop (or toggle Creative Mode) and place pieces using the Decorate tool in Build Mode.',
    actionLabel: '🏗️ Open Build Mode',
    actionKind: 'build_mode',
  },
  {
    id: 'phase6_town',
    stepNum: 6,
    title: 'Grow Your Neighborhood & Economy',
    shortTitle: 'Town & Economy',
    icon: '🏘️',
    rewardStars: 200,
    goalText: 'Expand a new street beyond East St (West, South, or Farmstead) and join an Industry Shift or Job.',
    whyScience:
      'As your starter lot thrives, expanding streets and working shifts at 4× NPC pace grows upstream industries that unlock new town businesses!',
    howToHint:
      'Open Town Economy to join a 4× shift, or start a Neighborhood Job to unlock East/West/South streets.',
    actionLabel: '📊 Town Economy',
    actionKind: 'economy',
  },
];

export interface PhaseProgressEval {
  done: boolean;
  progressText: string;
  pct: number;
}

export interface PhaseMaterialNeed {
  id: MaterialId;
  label: string;
  needed: number;
  onPallet: number;
  inTransit: number;
  missing: number;
}

export interface PhaseWallStatus {
  id: string;
  label: string;
  shortLabel: string;
  done: boolean;
  status: string;
}

export interface PhaseMaterialPlan {
  items: PhaseMaterialNeed[];
  shortfall: Partial<Record<MaterialId, number>>;
  hasMissing: boolean;
  walls: PhaseWallStatus[];
}

function shortenWallLabel(label: string): string {
  const first = label.split(/\s+/)[0] || label;
  return first.length > 8 ? first.slice(0, 8) : first;
}

export function computePhaseMaterialPlan(
  phaseId: StarterPhaseId,
  blueprint: HouseBlueprint,
  pallet: Record<MaterialId, number>,
  realismAssist: boolean,
  wallPaintProgress: Record<string, number>,
  orders: { status: string; items: Partial<Record<MaterialId, number>> }[] = []
): PhaseMaterialPlan {
  const items: PhaseMaterialNeed[] = [];
  const shortfall: Partial<Record<MaterialId, number>> = {};
  const walls: PhaseWallStatus[] = [];

  const inTransitByMat: Partial<Record<MaterialId, number>> = {};
  for (const o of orders) {
    if (o.status === 'delivered') continue;
    for (const [k, qty] of Object.entries(o.items)) {
      const m = k as MaterialId;
      inTransitByMat[m] = (inTransitByMat[m] ?? 0) + (qty ?? 0);
    }
  }

  const pushNeed = (id: MaterialId, label: string, needed: number) => {
    if (needed <= 0) return;
    const onPallet = pallet[id] ?? 0;
    const inTransit = inTransitByMat[id] ?? 0;
    const missing = Math.max(0, needed - onPallet - inTransit);
    items.push({ id, label, needed, onPallet, inTransit, missing });
    if (missing > 0) shortfall[id] = missing;
  };

  if (phaseId === 'phase1_shell') {
    const ext = blueprint.walls.filter((w) => w.isExterior);
    let needSheath = 0;
    let needSiding = 0;
    for (const w of ext) {
      if (!w.layers.hasSheathing) needSheath++;
      if (!w.layers.hasExteriorSiding) needSiding++;
      const done = w.layers.hasSheathing && w.layers.hasExteriorSiding;
      walls.push({
        id: w.id,
        label: w.label,
        shortLabel: shortenWallLabel(w.label),
        done,
        status: done ? '✓' : w.layers.hasSheathing ? '1/2' : '0/2',
      });
    }
    pushNeed('sheathing', 'OSB', needSheath);
    pushNeed('siding', 'Siding', needSiding);
  } else if (phaseId === 'phase2_roof') {
    if (!blueprint.roof?.hasShingles) {
      pushNeed('shingles', 'Shingles', 1);
    }
  } else if (phaseId === 'phase3_drywall') {
    let needInsul = 0;
    let needDrywall = 0;
    for (const w of blueprint.walls) {
      if (!w.layers.hasInsulation) needInsul++;
      const missingSheets = w.layers.drywallPanels.filter((p) => !p).length;
      if (missingSheets > 0) {
        needDrywall += realismAssist ? 1 : missingSheets;
      }
      const hung = w.layers.drywallPanels.length - missingSheets;
      const done = w.layers.hasInsulation && missingSheets === 0;
      walls.push({
        id: w.id,
        label: w.label,
        shortLabel: shortenWallLabel(w.label),
        done,
        status: done ? '✓' : `${hung}/${w.layers.drywallPanels.length}`,
      });
    }
    pushNeed('insulation', 'Insulation', needInsul);
    pushNeed('drywall', 'Drywall', needDrywall);
  } else if (phaseId === 'phase4_paint') {
    const ext = blueprint.walls.filter((w) => w.isExterior);
    const needMud = ext.filter((w) => !w.layers.isMudded).length;
    const needPrime = ext.filter((w) => !w.layers.isPrimed).length;
    pushNeed('mud', 'Joint Mud', needMud);
    pushNeed('primer', 'Primer', needPrime);
    for (const w of ext) {
      const painted = (wallPaintProgress[w.id] ?? 0) >= 5;
      const done = w.layers.isMudded && w.layers.isPrimed && painted;
      walls.push({
        id: w.id,
        label: w.label,
        shortLabel: shortenWallLabel(w.label),
        done,
        status: done ? '✓' : w.layers.isPrimed ? 'Paint' : w.layers.isMudded ? 'Prime' : 'Mud',
      });
    }
  }

  return {
    items,
    shortfall,
    hasMissing: Object.keys(shortfall).length > 0,
    walls,
  };
}

export function evaluateStarterPhase(
  phaseId: StarterPhaseId,
  blueprint: HouseBlueprint,
  showRoof: boolean,
  wallPaintProgress: Record<string, number>,
  unlockedStreets: { west: boolean; east: boolean; south: boolean; farm: boolean },
  playerShiftIndustryId: string | null,
  activeJobId: string | null
): PhaseProgressEval {
  const extWalls = blueprint.walls.filter((w) => w.isExterior);
  const totalExt = Math.max(1, extWalls.length);

  if (phaseId === 'phase1_shell') {
    let stepsDone = 0;
    const totalSteps = totalExt * 2;
    for (const w of extWalls) {
      if (w.layers.hasSheathing) stepsDone++;
      if (w.layers.hasExteriorSiding) stepsDone++;
    }
    return {
      done: extWalls.length > 0 && stepsDone >= totalSteps,
      progressText: `${stepsDone}/${totalSteps} shell layers`,
      pct: Math.round((stepsDone / totalSteps) * 100),
    };
  }

  if (phaseId === 'phase2_roof') {
    const shingled = showRoof && !!blueprint.roof?.hasShingles;
    return {
      done: shingled,
      progressText: shingled ? 'Roof shingled!' : 'Open rafters',
      pct: shingled ? 100 : 0,
    };
  }

  if (phaseId === 'phase3_drywall') {
    let stepsDone = 0;
    const totalSteps = totalExt * 2;
    for (const w of extWalls) {
      if (w.layers.hasInsulation) stepsDone++;
      if (w.layers.drywallPanels.length > 0 && w.layers.drywallPanels.every(Boolean)) {
        stepsDone++;
      }
    }
    return {
      done: extWalls.length > 0 && stepsDone >= totalSteps,
      progressText: `${stepsDone}/${totalSteps} interior layers`,
      pct: Math.round((stepsDone / totalSteps) * 100),
    };
  }

  if (phaseId === 'phase4_paint') {
    const mudded = extWalls.filter((w) => w.layers.isMudded).length;
    const primed = extWalls.filter((w) => w.layers.isPrimed).length;
    const paintedCount = Object.values(wallPaintProgress).filter((p) => p >= 5).length;
    const total = totalExt * 2 + 1;
    const cur = mudded + primed + (paintedCount > 0 ? 1 : 0);
    return {
      done: extWalls.length > 0 && mudded >= totalExt && primed >= totalExt && paintedCount > 0,
      progressText:
        paintedCount > 0
          ? `Mud ${mudded}/${totalExt} · Prime ${primed}/${totalExt} · Painted!`
          : `Mud ${mudded}/${totalExt} · Prime ${primed}/${totalExt}`,
      pct: Math.min(100, Math.round((cur / total) * 100)),
    };
  }

  if (phaseId === 'phase5_furnish') {
    const count = blueprint.furniture.length;
    return {
      done: count >= 3,
      progressText: `${Math.min(3, count)}/3 pieces placed`,
      pct: Math.min(100, Math.round((count / 3) * 100)),
    };
  }

  // phase6_town: require expanding a NEW street beyond East St (unlocked in tutorial Step 5)
  const hasNewStreet =
    unlockedStreets.west || unlockedStreets.south || unlockedStreets.farm;
  const econ = useEconomyStore.getState();
  const hasTier2 = econ.industries.finishing.unlocked || econ.industries.garden.unlocked;
  const working = !!playerShiftIndustryId || !!activeJobId || hasTier2;
  const score = (hasNewStreet ? 1 : 0) + (working ? 1 : 0);
  return {
    done: hasNewStreet && working,
    progressText: `${score}/2 town milestones`,
    pct: score * 50,
  };
}

interface PersistedJourney {
  claimedPhases: StarterPhaseId[];
  minimized: boolean;
}

function loadJourney(): PersistedJourney {
  try {
    const raw = localStorage.getItem(STARTER_JOURNEY_STORAGE_KEY);
    if (!raw) return { claimedPhases: [], minimized: false };
    const p = JSON.parse(raw) as Partial<PersistedJourney>;
    return {
      claimedPhases: Array.isArray(p.claimedPhases) ? p.claimedPhases : [],
      minimized: !!p.minimized,
    };
  } catch {
    return { claimedPhases: [], minimized: false };
  }
}

function saveJourney(data: PersistedJourney) {
  try {
    localStorage.setItem(STARTER_JOURNEY_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // ignore
  }
}

interface StarterJourneyState extends PersistedJourney {
  claimPhaseReward: (phaseId: StarterPhaseId) => void;
  setMinimized: (min: boolean) => void;
  startStarterHomeBuild: () => void;
}

const initial = loadJourney();

export const useStarterJourneyStore = hmrSingleton('useStarterJourneyStore', () => create<StarterJourneyState>((set, get) => ({
  ...initial,

  claimPhaseReward: (phaseId) => {
    const { claimedPhases, minimized } = get();
    if (claimedPhases.includes(phaseId)) return;

    const def = STARTER_PHASES.find((p) => p.id === phaseId);
    if (!def) return;

    const nextClaimed = [...claimedPhases, phaseId];
    const game = useGameStore.getState();
    const nextCoins = game.roleplayCoins + def.rewardStars;
    try {
      localStorage.setItem('hearth_and_beam_coins_v1', String(nextCoins));
    } catch {
      // ignore
    }
    useGameStore.setState({ roleplayCoins: nextCoins });
    soundFX.playRewardChime();

    const allDone = nextClaimed.length >= STARTER_PHASES.length;
    game.showToast(
      allDone
        ? `🏆 Starter Home Complete! Earned +${def.rewardStars} ⭐ — your whole town is ready to expand!`
        : `✨ Phase ${def.stepNum} Complete! Earned +${def.rewardStars} ⭐ Roleplay Stars!`
    );

    const nextState = { claimedPhases: nextClaimed, minimized };
    saveJourney(nextState);
    set(nextState);
  },

  setMinimized: (minimized) => {
    const nextState = { claimedPhases: get().claimedPhases, minimized };
    saveJourney(nextState);
    set({ minimized });
  },

  startStarterHomeBuild: () => {
    const game = useGameStore.getState();
    const life = useLifeStore.getState();

    // Return any player-placed furniture (anything other than the starter camp daybed) back to storage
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

    // Top up a friendly starter bundle on the pallet if she has 0 sheathing/siding/shingles
    const bonus: Partial<Record<keyof typeof life.pallet, number>> = {};
    if ((life.pallet.sheathing ?? 0) < 4) bonus.sheathing = 4 - (life.pallet.sheathing ?? 0);
    if ((life.pallet.siding ?? 0) < 4) bonus.siding = 4 - (life.pallet.siding ?? 0);
    if ((life.pallet.shingles ?? 0) < 1) bonus.shingles = 1;
    if ((life.pallet.tarp ?? 0) < 1) bonus.tarp = 1;
    if (Object.keys(bonus).length > 0) {
      life.addToPallet(bonus);
    }

    const nextState = { claimedPhases: [], minimized: false };
    saveJourney(nextState);
    set(nextState);
    game.showToast(
      '🏡 Starter Cottage — Phase 1 loaded! Starter sheathing, siding & shingles are waiting on your Supply Pallet.'
    );
  },
})));
