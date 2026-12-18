import { create } from 'zustand';
import { hmrSingleton } from '../utils/hmrSingleton';
import { CharacterAppearance } from '../types/character';
import { WARDROBE_BY_ID, WardrobeCategory, wardrobeKey } from '../data/wardrobeCatalog';
import { useGameStore } from './useGameStore';
import { useLifeStore } from './useLifeStore';
import { useEndGameStore } from './useEndGameStore';
import { soundFX } from '../engine/soundEffects';
import { migrateToCozyDefault } from '../engine/cozyDefaultMigration';

export const WARDROBE_STORAGE_KEY = 'hearth_and_beam_wardrobe_v1';

export interface OutfitPreset {
  id: string;
  name: string;
  appearance: CharacterAppearance;
}

interface PersistedWardrobe {
  ownedIds: Record<string, boolean>;
  savedPresets: OutfitPreset[];
}

function loadWardrobe(): PersistedWardrobe {
  try {
    const raw = localStorage.getItem(WARDROBE_STORAGE_KEY);
    if (!raw) return { ownedIds: {}, savedPresets: [] };
    const p = JSON.parse(raw) as Partial<PersistedWardrobe>;
    return {
      ownedIds: p.ownedIds ?? {},
      savedPresets: Array.isArray(p.savedPresets)
        ? p.savedPresets.slice(0, 6).map((preset) => ({
            ...preset,
            appearance: migrateToCozyDefault(preset.appearance) as CharacterAppearance,
          }))
        : [],
    };
  } catch {
    return { ownedIds: {}, savedPresets: [] };
  }
}

function saveWardrobe(data: PersistedWardrobe) {
  try {
    localStorage.setItem(WARDROBE_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // ignore
  }
}

interface WardrobeState extends PersistedWardrobe {
  isOwned: (category: WardrobeCategory, value: string) => boolean;
  buyItem: (category: WardrobeCategory, value: string) => { ok: boolean; message: string };
  savePreset: (name: string, appearance: CharacterAppearance) => { ok: boolean; message: string };
  deletePreset: (id: string) => void;
}

const initial = loadWardrobe();

export const useWardrobeStore = hmrSingleton('useWardrobeStore', () => create<WardrobeState>((set, get) => ({
  ...initial,

  isOwned: (category, value) => {
    const key = wardrobeKey(category, value);
    const def = WARDROBE_BY_ID[key];
    if (!def || def.price <= 0) return true;
    if (useLifeStore.getState().creative) return true;
    // Golden Mayor Crown is auto-unlocked free once Maple Creek Grand Charter is claimed!
    if (key === 'accessory:crown' && useEndGameStore.getState().charterClaimed) return true;
    return !!get().ownedIds[key];
  },

  buyItem: (category, value) => {
    const key = wardrobeKey(category, value);
    const def = WARDROBE_BY_ID[key];
    if (!def) return { ok: false, message: 'Item not found in boutique.' };
    if (get().isOwned(category, value)) {
      return { ok: true, message: `You already own ${def.label}!` };
    }

    const life = useLifeStore.getState();
    const game = useGameStore.getState();
    const cost = life.creative ? 0 : def.price;

    if (!life.creative && game.roleplayCoins < cost) {
      return {
        ok: false,
        message: `You need ${cost} ⭐ for ${def.label} (you have ${game.roleplayCoins} ⭐). Earn Stars in Jobs or 4× Shifts!`,
      };
    }

    if (cost > 0 && !life.spendCoins(cost)) {
      return { ok: false, message: `Not enough Stars (${cost} ⭐ needed).` };
    }

    const nextOwned = { ...get().ownedIds, [key]: true };
    const nextState: PersistedWardrobe = {
      ownedIds: nextOwned,
      savedPresets: get().savedPresets,
    };
    saveWardrobe(nextState);
    set({ ownedIds: nextOwned });

    soundFX.playRewardChime();
    game.showToast(`🛍️ Bought ${def.icon} ${def.label}! Now unlocked in your closet forever.`);
    return { ok: true, message: `Unlocked ${def.label}!` };
  },

  savePreset: (name, appearance) => {
    const trimmed = name.trim().slice(0, 22) || `Look #${get().savedPresets.length + 1}`;
    const existing = get().savedPresets;
    if (existing.length >= 6) {
      return { ok: false, message: 'Closet holds up to 6 saved looks — delete one to save a new look!' };
    }
    const preset: OutfitPreset = {
      id: `preset-${Date.now().toString(36)}`,
      name: trimmed,
      appearance: { ...appearance },
    };
    const nextPresets = [preset, ...existing];
    saveWardrobe({ ownedIds: get().ownedIds, savedPresets: nextPresets });
    set({ savedPresets: nextPresets });
    soundFX.playPop();
    return { ok: true, message: `Saved outfit "${trimmed}" to your closet!` };
  },

  deletePreset: (id) => {
    const nextPresets = get().savedPresets.filter((p) => p.id !== id);
    saveWardrobe({ ownedIds: get().ownedIds, savedPresets: nextPresets });
    set({ savedPresets: nextPresets });
  },
})));
