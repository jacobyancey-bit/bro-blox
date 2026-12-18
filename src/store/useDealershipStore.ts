import { create } from 'zustand';
import { hmrSingleton } from '../utils/hmrSingleton';
import { useGameStore } from './useGameStore';
import { useLifeStore } from './useLifeStore';
import { soundFX } from '../engine/soundEffects';

export const DEALERSHIP_STORAGE_KEY = 'hearth_and_beam_dealership_v1';

export type VehicleId = 'bicycle' | 'hatchback' | 'pickup';

export interface VehicleCatalogEntry {
  id: VehicleId;
  name: string;
  icon: string;
  price: number;
  topSpeedLabel: string;
  cargoLabel: string;
  tagline: string;
  accentColor: string;
  starterFree?: boolean;
}

export const DEALERSHIP_CATALOG: VehicleCatalogEntry[] = [
  {
    id: 'bicycle',
    name: 'Mint Cruiser Bicycle',
    icon: '🚲',
    price: 0,
    topSpeedLabel: '16 mph · Nimble',
    cargoLabel: 'Basket (Personal)',
    tagline: 'Your free Day-1 starter ride! Zip around Maple Creek, ring the bell [H], and save up for your first car.',
    accentColor: '#5c7c66',
    starterFree: true,
  },
  {
    id: 'hatchback',
    name: 'Pastel City Hatchback',
    icon: '🚗',
    price: 160,
    topSpeedLabel: '36 mph · Fastest',
    cargoLabel: 'Cozy Commuter',
    tagline: 'Zippy pastel hatchback — perfect for cruising between Maple Street Bakery, Garden Shop & Farmstead!',
    accentColor: '#d9778c',
  },
  {
    id: 'pickup',
    name: "Builder's Pickup Truck",
    icon: '🛻',
    price: 220,
    topSpeedLabel: '30 mph · Heavy-Duty',
    cargoLabel: 'Roof Lumber Rack (6–20 slots)',
    tagline: 'Haul lumber, drywall, siding, shingles & furniture straight from Oak & Beam Lumber Yard with zero delivery fee!',
    accentColor: '#c8714e',
  },
];

interface PersistedDealership {
  ownedVehicles: Record<VehicleId, boolean>;
}

function loadDealership(): PersistedDealership {
  const fallback: PersistedDealership = {
    ownedVehicles: {
      bicycle: true,
      hatchback: false,
      pickup: false,
    },
  };
  try {
    const raw = localStorage.getItem(DEALERSHIP_STORAGE_KEY);
    if (!raw) return fallback;
    const p = JSON.parse(raw) as Partial<PersistedDealership>;
    return {
      ownedVehicles: {
        bicycle: true, // starter bicycle is always unlocked
        hatchback: !!p.ownedVehicles?.hatchback,
        pickup: !!p.ownedVehicles?.pickup,
      },
    };
  } catch {
    return fallback;
  }
}

function saveDealership(data: PersistedDealership) {
  try {
    localStorage.setItem(DEALERSHIP_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // ignore
  }
}

interface DealershipState extends PersistedDealership {
  modalOpen: boolean;
  setModalOpen: (open: boolean) => void;
  isVehicleOwned: (id: VehicleId) => boolean;
  buyVehicle: (id: VehicleId) => { ok: boolean; message: string };
}

const initial = loadDealership();

export const useDealershipStore = hmrSingleton('useDealershipStore', () => create<DealershipState>((set, get) => ({
  ...initial,
  modalOpen: false,

  setModalOpen: (open) => set({ modalOpen: open }),

  isVehicleOwned: (id) => {
    if (id === 'bicycle') return true;
    if (useLifeStore.getState().creative) return true;
    return !!get().ownedVehicles[id];
  },

  buyVehicle: (id) => {
    const entry = DEALERSHIP_CATALOG.find((v) => v.id === id);
    if (!entry) return { ok: false, message: 'Vehicle not found.' };
    if (get().ownedVehicles[id]) {
      return { ok: true, message: `You already own the ${entry.name}!` };
    }

    const life = useLifeStore.getState();
    const game = useGameStore.getState();
    const cost = life.creative ? 0 : entry.price;

    if (!life.creative && game.roleplayCoins < cost) {
      return {
        ok: false,
        message: `You need ${cost} ⭐ to buy the ${entry.name} (you have ${game.roleplayCoins} ⭐). Earn Stars in Jobs or 4× Industry Shifts!`,
      };
    }

    if (cost > 0 && !life.spendCoins(cost)) {
      return { ok: false, message: `Not enough Stars (${cost} ⭐ needed).` };
    }

    const nextOwned: Record<VehicleId, boolean> = {
      ...get().ownedVehicles,
      [id]: true,
    };
    saveDealership({ ownedVehicles: nextOwned });
    set({ ownedVehicles: nextOwned });

    soundFX.playRewardChime();
    soundFX.playHorn();
    game.showToast(
      `🔑 Congratulations! You bought the ${entry.icon} ${entry.name}! Walk up and press [F] to drive!`
    );
    return { ok: true, message: `Unlocked ${entry.name}!` };
  },
})));
