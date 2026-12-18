import { create } from 'zustand';
import { hmrSingleton } from '../utils/hmrSingleton';
import {
  BIOME_LIST,
  BIOME_RESOURCES,
  BIOME_RULESETS,
  TRAVERSAL_GEAR,
  VEHICLE_TERRAIN_KITS,
  type BiomeId,
  type BiomeResourceId,
  type TraversalGearId,
  type VehicleKitId,
} from '../data/biomeRulesets';
import { useGameStore } from './useGameStore';
import { useLifeStore } from './useLifeStore';
import { soundFX } from '../engine/soundEffects';

export const BIOME_PROGRESSION_STORAGE_KEY = 'hearth_and_beam_biome_progression_v1';

interface PersistedBiomeProgression {
  discoveredBiomes: Record<BiomeId, boolean>;
  resources: Partial<Record<BiomeResourceId, number>>;
  unlockedGear: Partial<Record<TraversalGearId, boolean>>;
  equippedGear: TraversalGearId | null;
  unlockedVehicleKits: Partial<Record<VehicleKitId, boolean>>;
  equippedVehicleKits: VehicleKitId[];
}

function defaultDiscovered(): Record<BiomeId, boolean> {
  const map = {} as Record<BiomeId, boolean>;
  for (const b of BIOME_LIST) {
    map[b.id] = !!b.starterUnlocked;
  }
  return map;
}

function loadProgression(): PersistedBiomeProgression {
  const fallback: PersistedBiomeProgression = {
    discoveredBiomes: defaultDiscovered(),
    resources: {},
    unlockedGear: {},
    equippedGear: null,
    unlockedVehicleKits: {},
    equippedVehicleKits: [],
  };
  try {
    const raw = localStorage.getItem(BIOME_PROGRESSION_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistedBiomeProgression>;
    return {
      discoveredBiomes: { ...defaultDiscovered(), ...(parsed.discoveredBiomes ?? {}) },
      resources: parsed.resources ?? {},
      unlockedGear: parsed.unlockedGear ?? {},
      equippedGear: parsed.equippedGear ?? null,
      unlockedVehicleKits: parsed.unlockedVehicleKits ?? {},
      equippedVehicleKits: Array.isArray(parsed.equippedVehicleKits) ? parsed.equippedVehicleKits : [],
    };
  } catch {
    return fallback;
  }
}

function saveProgression(data: PersistedBiomeProgression) {
  try {
    localStorage.setItem(BIOME_PROGRESSION_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // ignore storage quota errors
  }
}

export interface ActiveTerrainHudStatus {
  biomeId: BiomeId;
  biomeName: string;
  biomeIcon: string;
  terrainLabel: string;
  terrainIcon: string;
  hazardHint: string | null;
  speedPct: number;
  isDriving: boolean;
}

export interface BiomeProgressionState extends PersistedBiomeProgression {
  /** Live HUD status updated as player walks or drives */
  liveStatus: ActiveTerrainHudStatus | null;
  setLiveStatus: (status: ActiveTerrainHudStatus | null) => void;

  /** Discovers a biome on exploration, unlocking its specialty store & awarding discovery stars */
  discoverBiome: (biomeId: BiomeId, silent?: boolean) => boolean;
  isBiomeDiscovered: (biomeId: BiomeId) => boolean;

  /** Gather specialized resource from a biome (respects scythe/axe yield bonus) */
  gatherResource: (resourceId: BiomeResourceId, baseQty?: number) => number;
  sellResource: (resourceId: BiomeResourceId, qty?: number) => { ok: boolean; earned: number };

  /** Buy & equip traversal weapon/tool/gadget (requires biome discovered unless Creative mode) */
  buyGear: (gearId: TraversalGearId) => { ok: boolean; message: string };
  equipGear: (gearId: TraversalGearId | null) => void;

  /** Buy & toggle vehicle terrain/weather kit (requires biome discovered unless Creative mode) */
  buyVehicleKit: (kitId: VehicleKitId) => { ok: boolean; message: string };
  toggleVehicleKit: (kitId: VehicleKitId) => void;

  resetProgression: () => void;
}

const initial = loadProgression();

function persistSnapshot(s: BiomeProgressionState) {
  saveProgression({
    discoveredBiomes: s.discoveredBiomes,
    resources: s.resources,
    unlockedGear: s.unlockedGear,
    equippedGear: s.equippedGear,
    unlockedVehicleKits: s.unlockedVehicleKits,
    equippedVehicleKits: s.equippedVehicleKits,
  });
}

function awardStars(amount: number) {
  const next = useGameStore.getState().roleplayCoins + amount;
  useGameStore.setState({ roleplayCoins: next });
  try {
    localStorage.setItem('hearth_and_beam_coins_v1', String(next));
  } catch {
    // ignore
  }
}

export const useBiomeProgressionStore = hmrSingleton('useBiomeProgressionStore', () =>
  create<BiomeProgressionState>((set, get) => ({
    ...initial,
    liveStatus: null,

    setLiveStatus: (liveStatus) => set({ liveStatus }),

    isBiomeDiscovered: (biomeId) => {
      if (useLifeStore.getState().creative) return true;
      return !!get().discoveredBiomes[biomeId];
    },

    discoverBiome: (biomeId, silent = false) => {
      const state = get();
      if (state.discoveredBiomes[biomeId]) return false;
      const biome = BIOME_RULESETS[biomeId];
      if (!biome) return false;

      const nextDiscovered = { ...state.discoveredBiomes, [biomeId]: true };
      set({ discoveredBiomes: nextDiscovered });
      persistSnapshot(get());

      if (!silent) {
        soundFX.playRewardChime();
        awardStars(25);
        useGameStore.getState().showToast(
          `🗺️ Discovered ${biome.icon} ${biome.name}! Unlocked ${biome.store.icon} ${biome.store.name} (+25 ⭐) — Press [M] to browse new gear!`
        );
      }
      return true;
    },

    gatherResource: (resourceId, baseQty = 1) => {
      const def = BIOME_RESOURCES[resourceId];
      if (!def) return 0;
      const state = get();
      // Scythe doubles farm resources; Woodsman Axe doubles woodland resources
      let mult = 1;
      if (state.equippedGear === 'harvest_scythe' && def.biomeId === 'farmstead') mult = 2;
      if (state.equippedGear === 'woodsman_axe' && def.biomeId === 'oldtown') mult = 2;
      const qty = Math.max(1, Math.round(baseQty * mult));

      const nextResources = {
        ...state.resources,
        [resourceId]: (state.resources[resourceId] ?? 0) + qty,
      };
      set({ resources: nextResources });
      persistSnapshot(get());
      soundFX.playPop();
      useGameStore.getState().showToast(`Gathered +${qty} ${def.icon} ${def.name}!`);
      return qty;
    },

    sellResource: (resourceId, qty = 1) => {
      const def = BIOME_RESOURCES[resourceId];
      if (!def) return { ok: false, earned: 0 };
      const have = get().resources[resourceId] ?? 0;
      if (have < qty) return { ok: false, earned: 0 };

      const earned = def.sellStars * qty;
      const nextResources = {
        ...get().resources,
        [resourceId]: have - qty,
      };
      set({ resources: nextResources });
      persistSnapshot(get());
      awardStars(earned);
      soundFX.playRewardChime();
      useGameStore.getState().showToast(`Sold ${qty}× ${def.icon} ${def.name} for +${earned} ⭐!`);
      return { ok: true, earned };
    },

    buyGear: (gearId) => {
      const gear = TRAVERSAL_GEAR[gearId];
      if (!gear) return { ok: false, message: 'Unknown gear.' };
      const state = get();
      const life = useLifeStore.getState();

      if (state.unlockedGear[gearId]) {
        set({ equippedGear: gearId });
        persistSnapshot(get());
        return { ok: true, message: `Equipped ${gear.icon} ${gear.name}!` };
      }

      if (!life.creative && !state.discoveredBiomes[gear.unlockBiomeId]) {
        const biome = BIOME_RULESETS[gear.unlockBiomeId];
        return {
          ok: false,
          message: `Explore ${biome.icon} ${biome.name} first to unlock ${gear.storeName}!`,
        };
      }

      const cost = life.creative ? 0 : gear.priceStars;
      if (cost > 0 && !life.spendCoins(cost)) {
        return {
          ok: false,
          message: `Need ${cost} ⭐ to unlock ${gear.name} (you have ${useGameStore.getState().roleplayCoins} ⭐).`,
        };
      }

      const nextUnlocked = { ...state.unlockedGear, [gearId]: true };
      set({ unlockedGear: nextUnlocked, equippedGear: gearId });
      persistSnapshot(get());
      soundFX.playRewardChime();
      useGameStore.getState().showToast(`✨ Unlocked & equipped ${gear.icon} ${gear.name}! (${gear.perkSummary})`);
      return { ok: true, message: `Unlocked ${gear.name}!` };
    },

    equipGear: (gearId) => {
      if (gearId === null) {
        set({ equippedGear: null });
        persistSnapshot(get());
        return;
      }
      const state = get();
      if (!state.unlockedGear[gearId] && !useLifeStore.getState().creative) return;
      set({ equippedGear: gearId });
      persistSnapshot(get());
    },

    buyVehicleKit: (kitId) => {
      const kit = VEHICLE_TERRAIN_KITS[kitId];
      if (!kit) return { ok: false, message: 'Unknown vehicle kit.' };
      const state = get();
      const life = useLifeStore.getState();

      if (state.unlockedVehicleKits[kitId]) {
        if (!state.equippedVehicleKits.includes(kitId)) {
          set({ equippedVehicleKits: [...state.equippedVehicleKits, kitId] });
          persistSnapshot(get());
        }
        return { ok: true, message: `${kit.icon} ${kit.name} is already installed!` };
      }

      if (!life.creative && !state.discoveredBiomes[kit.unlockBiomeId]) {
        const biome = BIOME_RULESETS[kit.unlockBiomeId];
        return {
          ok: false,
          message: `Explore ${biome.icon} ${biome.name} first to unlock ${kit.storeName}!`,
        };
      }

      const cost = life.creative ? 0 : kit.priceStars;
      if (cost > 0 && !life.spendCoins(cost)) {
        return {
          ok: false,
          message: `Need ${cost} ⭐ to install ${kit.name} (you have ${useGameStore.getState().roleplayCoins} ⭐).`,
        };
      }

      const nextUnlocked = { ...state.unlockedVehicleKits, [kitId]: true };
      const nextEquipped = state.equippedVehicleKits.includes(kitId)
        ? state.equippedVehicleKits
        : [...state.equippedVehicleKits, kitId];
      set({ unlockedVehicleKits: nextUnlocked, equippedVehicleKits: nextEquipped });
      persistSnapshot(get());
      soundFX.playRewardChime();
      useGameStore.getState().showToast(`🔧 Installed ${kit.icon} ${kit.name} on your vehicles!`);
      return { ok: true, message: `Installed ${kit.name}!` };
    },

    toggleVehicleKit: (kitId) => {
      const state = get();
      if (!state.unlockedVehicleKits[kitId] && !useLifeStore.getState().creative) return;
      const exists = state.equippedVehicleKits.includes(kitId);
      const next = exists
        ? state.equippedVehicleKits.filter((k) => k !== kitId)
        : [...state.equippedVehicleKits, kitId];
      set({ equippedVehicleKits: next });
      persistSnapshot(get());
    },

    resetProgression: () => {
      const fresh: PersistedBiomeProgression = {
        discoveredBiomes: defaultDiscovered(),
        resources: {},
        unlockedGear: {},
        equippedGear: null,
        unlockedVehicleKits: {},
        equippedVehicleKits: [],
      };
      set({ ...fresh, liveStatus: null });
      saveProgression(fresh);
    },
  }))
);
