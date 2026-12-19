import { create } from 'zustand';
import { hmrSingleton } from '../utils/hmrSingleton';
import { useGameStore, registerPalletConsumer } from './useGameStore';
import { soundFX } from '../engine/soundEffects';
import { cameraHandoff } from '../engine/cameraHandoff';
import type { Keyframe } from '../engine/furnitureCollision';
import {
  DELIVERY_FEE,
  DELIVERY_SECONDS,
  MATERIALS,
  MaterialId,
  NEED_INFO,
  NeedKey,
  Needs,
  Pose,
  STARTER_GRANT,
  FurnitureActionDef,
  FURNITURE_BOX_SLOTS,
  MATERIAL_SLOTS,
  TRUCK_LEVELS,
  furniturePrice,
} from '../data/interactions';
import { DECOR_PACKS } from '../data/decorPacks';

/**
 * "Life" store: needs bars, what the avatar is doing right now, what she's carrying,
 * the supply pallet, dropped materials and delivery orders.
 * Kept separate from useGameStore so the house/blueprint logic stays untouched.
 */

const LIFE_STORAGE_KEY = 'hearth_and_beam_life_v1';
const COINS_STORAGE_KEY = 'hearth_and_beam_coins_v1'; // same key useGameStore uses

export type CarriedFurniture = {
  id: string;
  type: string;
  position: [number, number, number];
  rotationY: number;
  color: string;
  customGlbUrl?: string;
  customHeightFt?: number;
  customName?: string;
};

export type Carry =
  | { kind: 'material'; material: MaterialId }
  | { kind: 'furniture'; item: CarriedFurniture; rolled?: boolean; dropLabel: string; name: string };

export interface DroppedItem {
  id: string;
  material: MaterialId;
  x: number;
  z: number;
  yaw: number;
  /** Drop cloth spread flat on the floor */
  spread?: boolean;
}

export interface Order {
  id: string;
  items: Partial<Record<MaterialId, number>>;
  /** Furniture & appliances (type → count), delivered into storage */
  furniture?: Record<string, number>;
  /** Date.now() when the truck should arrive */
  eta: number;
  status: 'scheduled' | 'arriving' | 'delivered';
}

export interface Activity {
  key: number;
  actionId: string;
  label: string;
  status: string;
  icon: string;
  pose: Pose;
  /** World x, avatar root height offset, world z */
  anchor: [number, number, number];
  yaw: number;
  /** Where the avatar steps out to when done */
  stand: [number, number];
  duration?: number;
  perSecond?: Partial<Needs>;
  onFinish?: Partial<Needs>;
  endWhenFull?: NeedKey;
  prop?: FurnitureActionDef['prop'];
  propPos?: [number, number, number];
  /** Runs when a timed action completes (e.g. installs the drywall sheet) */
  onComplete?: () => void;
  /**
   * How she gets into position: path[0] is where she walks to first (standing),
   * the last keyframe is the activity pose. Getting up plays it in reverse.
   */
  path?: Keyframe[];
  /** Waypoints (world x, z) she walks through, in order, on the way to path[0] (a route around furniture). */
  approach?: [number, number][];
  /** Furniture being used (she may walk into its footprint) */
  furnitureId?: string;
  /** True while she's getting up (BuilderController plays the path backwards) */
  exiting?: boolean;
  /** Message to show once she's back on her feet */
  exitMessage?: string;
}

export type PickTarget =
  | { kind: 'furniture'; id: string; point: [number, number, number] }
  | { kind: 'wall'; wallId: string; point: [number, number, number]; panelIndex: number }
  | { kind: 'pallet'; point: [number, number, number] }
  | { kind: 'dropped'; id: string; point: [number, number, number] }
  | { kind: 'truck'; point: [number, number, number] }
  | { kind: 'counter'; store: 'lumber' | 'electronics'; point: [number, number, number] };

export interface MenuAction {
  key: string;
  label: string;
  icon: string;
  /** If set, the bubble is greyed out and shows this hint */
  disabledReason?: string;
  run: () => void;
}

export interface ActionMenu {
  target: PickTarget;
  title: string;
  icon: string;
  subtitle?: string;
  anchor: [number, number, number];
  actions: MenuAction[];
}

export interface HoverInfo {
  key: string;
  label: string;
  icon: string;
  anchor: [number, number, number];
  inReach: boolean;
}

interface Persisted {
  needs: Needs;
  pallet: Record<MaterialId, number>;
  dropped: DroppedItem[];
  orders: Order[];
  creative: boolean;
  starterGranted: boolean;
  /** Pickup truck cargo rack level (index into TRUCK_LEVELS) */
  truckLevel: number;
  truckCargo: Partial<Record<MaterialId, number>>;
  truckFurniture: Record<string, number>;
  /** Furniture you own but haven't placed yet (type → count) */
  storage: Record<string, number>;
}

const EMPTY_PALLET: Record<MaterialId, number> = {
  lumber: 0,
  sheathing: 0,
  insulation: 0,
  drywall: 0,
  mud: 0,
  primer: 0,
  siding: 0,
  shingles: 0,
  tarp: 0,
  dropcloth: 0,
};

function loadPersisted(): Persisted {
  const fallback: Persisted = {
    needs: { hunger: 85, energy: 90, fun: 80, hygiene: 90 },
    pallet: { ...EMPTY_PALLET },
    dropped: [],
    orders: [],
    creative: false,
    starterGranted: false,
    truckLevel: 0,
    truckCargo: {},
    truckFurniture: {},
    storage: {},
  };
  try {
    const raw = localStorage.getItem(LIFE_STORAGE_KEY);
    if (!raw) return fallback;
    const p = JSON.parse(raw) as Partial<Persisted>;
    return {
      needs: { ...fallback.needs, ...(p.needs ?? {}) },
      pallet: { ...EMPTY_PALLET, ...(p.pallet ?? {}) },
      dropped: Array.isArray(p.dropped) ? p.dropped : [],
      // A truck that was mid-drive when the page closed simply comes again
      orders: Array.isArray(p.orders)
        ? p.orders
            .filter((o) => o.status !== 'delivered')
            .map((o) => ({ ...o, status: 'scheduled' as const }))
        : [],
      creative: !!p.creative,
      starterGranted: !!p.starterGranted,
      truckLevel: Math.max(0, Math.min(TRUCK_LEVELS.length - 1, p.truckLevel ?? 0)),
      truckCargo: p.truckCargo ?? {},
      truckFurniture: p.truckFurniture ?? {},
      storage: p.storage ?? {},
    };
  } catch {
    return fallback;
  }
}

const clamp100 = (v: number) => Math.max(0, Math.min(100, v));

function setCoins(next: number) {
  try {
    localStorage.setItem(COINS_STORAGE_KEY, String(next));
  } catch {
    // ignore
  }
  useGameStore.setState({ roleplayCoins: next });
}

let activityKey = 0;
let idCounter = 0;
const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(idCounter++).toString(36)}`;

interface LifeState extends Persisted {
  activity: Activity | null;
  /** Elapsed seconds of the current activity (updated ~10×/sec for the progress bar) */
  activityElapsed: number;
  /** BuilderController moves the avatar here when an activity ends */
  standRequest: { x: number; z: number; seq: number } | null;
  carry: Carry | null;
  menu: ActionMenu | null;
  hover: HoverInfo | null;
  shopOpen: boolean;
  /** delivery = order online; lumber / electronics = buying at that store's counter (loads the truck) */
  shopMode: 'delivery' | 'lumber' | 'electronics';
  shopPrefill: Partial<Record<MaterialId, number>> | null;
  shopInitialTab: 'materials' | 'furniture' | null;
  lowWarned: Partial<Record<NeedKey, boolean>>;
  /**
   * Market price multipliers (1 = normal price). Stage 3 (supply & demand) will move these
   * up when the town runs short of a material and down when there's plenty.
   */
  market: Record<MaterialId, number>;

  addNeeds: (delta: Partial<Needs>) => void;
  startActivity: (a: Omit<Activity, 'key'>) => void;
  /** Ask her to get up (plays the stand-up animation). `immediate` skips the animation. */
  endActivity: (message?: string, immediate?: boolean) => void;
  /** Called by BuilderController when the stand-up animation has finished */
  finishActivity: () => void;
  finishActivityWith: (act: Activity, message?: string) => void;
  setActivityElapsed: (s: number) => void;
  setCarry: (c: Carry | null) => void;
  openMenu: (m: ActionMenu) => void;
  closeMenu: () => void;
  setHover: (h: HoverInfo | null) => void;
  setShopOpen: (
    open: boolean,
    mode?: 'delivery' | 'lumber' | 'electronics',
    prefill?: Partial<Record<MaterialId, number>> | null,
    initialTab?: 'materials' | 'furniture' | null
  ) => void;
  setCreative: (on: boolean) => void;
  takeFromPallet: (m: MaterialId) => boolean;
  addToPallet: (items: Partial<Record<MaterialId, number>>) => void;
  dropItem: (d: Omit<DroppedItem, 'id'>) => void;
  removeDropped: (id: string) => void;
  updateDropped: (id: string, patch: Partial<DroppedItem>) => void;
  placeOrder: (
    items: Partial<Record<MaterialId, number>>,
    furniture?: Record<string, number>
  ) => { ok: boolean; message: string };
  setOrderStatus: (id: string, status: Order['status']) => void;
  spendCoins: (n: number) => boolean;
  grantStarterIfNeeded: () => void;
  /** Buy at a store counter and load it straight into the pickup (no delivery fee) */
  loadTruck: (
    items: Partial<Record<MaterialId, number>>,
    furniture: Record<string, number>
  ) => { ok: boolean; message: string };
  unloadTruck: () => string;
  takeFromTruck: (m: MaterialId) => boolean;
  upgradeTruck: (level: number) => { ok: boolean; message: string };
  addToStorage: (furniture: Record<string, number>) => void;
  takeFromStorage: (type: string) => boolean;
}

const persisted = loadPersisted();

export const useLifeStore = hmrSingleton('useLifeStore', () => create<LifeState>((set, get) => ({
  ...persisted,
  activity: null,
  activityElapsed: 0,
  standRequest: null,
  carry: null,
  menu: null,
  hover: null,
  shopOpen: false,
  shopMode: 'delivery',
  shopPrefill: null,
  shopInitialTab: null,
  lowWarned: {},
  market: {
    lumber: 1,
    sheathing: 1,
    insulation: 1,
    drywall: 1,
    mud: 1,
    primer: 1,
    siding: 1,
    shingles: 1,
    tarp: 1,
    dropcloth: 1,
  },

  addNeeds: (delta) => {
    const cur = get().needs;
    const next: Needs = { ...cur };
    (Object.keys(delta) as NeedKey[]).forEach((k) => {
      next[k] = clamp100(cur[k] + (delta[k] ?? 0));
    });
    // Gentle reminder the first time a need gets low (resets once it's topped up again)
    const lowWarned = { ...get().lowWarned };
    (Object.keys(next) as NeedKey[]).forEach((k) => {
      if (next[k] < 20 && !lowWarned[k]) {
        lowWarned[k] = true;
        useGameStore.getState().showToast(`${NEED_INFO[k].icon} ${NEED_INFO[k].lowTip}`);
      } else if (next[k] > 45 && lowWarned[k]) {
        lowWarned[k] = false;
      }
    });
    set({ needs: next, lowWarned });
  },

  startActivity: (a) => {
    activityKey += 1;
    set({ activity: { ...a, key: activityKey }, activityElapsed: 0, menu: null, hover: null });
  },

  endActivity: (message, immediate) => {
    const act = get().activity;
    if (!act) return;
    if (act.exiting && !immediate) return;
    // Animated stand-up (BuilderController calls finishActivity when she's on her feet)
    if (!immediate && act.path && act.path.length > 1) {
      set({ activity: { ...act, exiting: true, exitMessage: message } });
      return;
    }
    get().finishActivityWith(act, message);
  },

  finishActivity: () => {
    const act = get().activity;
    if (!act) return;
    get().finishActivityWith(act, act.exitMessage);
  },

  finishActivityWith: (act: Activity, message?: string) => {
    // Also update the remembered position, so leaving Play mode mid-activity
    // doesn't bring her back standing inside the sofa
    cameraHandoff.playerPos.x = act.stand[0];
    cameraHandoff.playerPos.z = act.stand[1];

    // Consume edible food items placed on a table/counter once finished eating!
    if (act.actionId === 'eat' && act.furnitureId) {
      const FOOD_IDS = new Set([
        'cake', 'cupcake', 'donut', 'milkshake', 'icecream', 'burger', 'ramen', 'sushi', 'dango',
      ]);
      const g = useGameStore.getState();
      const eaten = g.blueprint.furniture.find((f) => f.id === act.furnitureId);
      if (eaten && FOOD_IDS.has(eaten.type)) {
        const nextBp = {
          ...g.blueprint,
          furniture: g.blueprint.furniture.filter((f) => f.id !== eaten.id),
        };
        useGameStore.setState({ blueprint: nextBp });
        try {
          const raw = localStorage.getItem('hearth_and_beam_active_session_v1');
          if (raw) {
            const parsed = JSON.parse(raw);
            parsed.blueprint = nextBp;
            localStorage.setItem('hearth_and_beam_active_session_v1', JSON.stringify(parsed));
          }
        } catch {
          // ignore
        }
      }
    }

    set({
      activity: null,
      activityElapsed: 0,
      standRequest: { x: act.stand[0], z: act.stand[1], seq: act.key },
    });
    if (message) useGameStore.getState().showToast(message);
  },

  setActivityElapsed: (activityElapsed) => set({ activityElapsed }),

  setCarry: (carry) => set({ carry }),

  openMenu: (menu) => {
    if (document.pointerLockElement) document.exitPointerLock();
    soundFX.playPop();
    set({ menu, hover: null });
  },
  closeMenu: () => set({ menu: null }),
  setHover: (hover) => {
    const cur = get().hover;
    if (cur?.key === hover?.key && cur?.inReach === hover?.inReach) return;
    set({ hover });
  },
  setShopOpen: (shopOpen, mode = 'delivery', prefill = null, initialTab = null) => {
    if (shopOpen && document.pointerLockElement) document.exitPointerLock();
    set({
      shopOpen,
      shopMode: shopOpen ? mode : get().shopMode,
      shopPrefill: shopOpen ? prefill : null,
      shopInitialTab: shopOpen ? initialTab : null,
      menu: null,
    });
  },
  setCreative: (creative) => set({ creative }),

  takeFromPallet: (m) => {
    const { pallet, creative } = get();
    if (creative) return true; // free materials in Creative mode
    if ((pallet[m] ?? 0) <= 0) return false;
    set({ pallet: { ...pallet, [m]: pallet[m] - 1 } });
    return true;
  },

  addToPallet: (items) => {
    const pallet = { ...get().pallet };
    (Object.keys(items) as MaterialId[]).forEach((k) => {
      pallet[k] = (pallet[k] ?? 0) + (items[k] ?? 0);
    });
    set({ pallet });
  },

  dropItem: (d) => set({ dropped: [...get().dropped, { ...d, id: newId('drop') }] }),
  removeDropped: (id) => set({ dropped: get().dropped.filter((d) => d.id !== id) }),
  updateDropped: (id, patch) =>
    set({ dropped: get().dropped.map((d) => (d.id === id ? { ...d, ...patch } : d)) }),

  placeOrder: (items, furniture = {}) => {
    const count =
      Object.values(items).reduce((a, b) => a + (b ?? 0), 0) +
      Object.values(furniture).reduce((a, b) => a + (b ?? 0), 0);
    if (count <= 0) return { ok: false, message: 'Add something to your order first!' };
    const subtotal = (Object.keys(items) as MaterialId[]).reduce(
      (sum, k) => sum + materialPrice(k) * (items[k] ?? 0),
      0
    );
    const furnTotal = Object.keys(furniture).reduce((sum, t) => sum + furniturePrice(t) * (furniture[t] ?? 0), 0);
    const total = subtotal + furnTotal + DELIVERY_FEE;
    if (!get().spendCoins(total)) {
      return {
        ok: false,
        message: `Not enough ⭐ stars — this order costs ${total}. Do a Job to earn more!`,
      };
    }
    // Back-to-back orders queue up behind each other
    const lastEta = get().orders.reduce((m, o) => Math.max(m, o.eta), 0);
    const eta = Math.max(Date.now() + DELIVERY_SECONDS * 1000, lastEta + 12000);
    set({ orders: [...get().orders, { id: newId('order'), items, furniture, eta, status: 'scheduled' }] });
    soundFX.playRewardChime();
    return {
      ok: true,
      message: `Order placed! 🚚 The delivery truck will drop it at your supply pallet in about 20 seconds.`,
    };
  },

  setOrderStatus: (id, status) => {
    const orders = get()
      .orders.map((o) => (o.id === id ? { ...o, status } : o))
      .filter((o) => o.status !== 'delivered');
    set({ orders });
  },

  spendCoins: (n) => {
    if (get().creative) return true;
    const coins = useGameStore.getState().roleplayCoins ?? 0;
    if (coins < n) return false;
    setCoins(coins - n);
    return true;
  },

  loadTruck: (items, furniture) => {
    const L = get();
    const cap = TRUCK_LEVELS[L.truckLevel].slots;
    const need =
      (Object.keys(items) as MaterialId[]).reduce((s2, k) => s2 + MATERIAL_SLOTS[k] * (items[k] ?? 0), 0) +
      Object.values(furniture).reduce((s2, n) => s2 + FURNITURE_BOX_SLOTS * n, 0);
    if (need === 0) return { ok: false, message: 'Add something first!' };
    const used = truckSlotsUsed();
    if (used + need > cap) {
      return {
        ok: false,
        message: `🛻 That won't fit! Your ${TRUCK_LEVELS[L.truckLevel].name} holds ${cap} slots and ${used} are already full. Unload at home, or upgrade the rack.`,
      };
    }
    const cost =
      (Object.keys(items) as MaterialId[]).reduce((s2, k) => s2 + materialPrice(k) * (items[k] ?? 0), 0) +
      Object.keys(furniture).reduce((s2, t) => s2 + furniturePrice(t) * furniture[t], 0);
    if (!L.spendCoins(cost)) return { ok: false, message: `Not enough ⭐ stars — this costs ${cost}.` };
    const cargo = { ...L.truckCargo };
    (Object.keys(items) as MaterialId[]).forEach((k) => {
      cargo[k] = (cargo[k] ?? 0) + (items[k] ?? 0);
    });
    const furn = { ...L.truckFurniture };
    Object.keys(furniture).forEach((t) => {
      furn[t] = (furn[t] ?? 0) + furniture[t];
    });
    set({ truckCargo: cargo, truckFurniture: furn });
    soundFX.playRewardChime();
    return { ok: true, message: `Loaded into your pickup! 🛻 Drive home and unload it at your supply pallet.` };
  },

  unloadTruck: () => {
    const L = get();
    const mats = L.truckCargo;
    const furn = L.truckFurniture;
    const matCount = Object.values(mats).reduce((a, b) => a + (b ?? 0), 0);
    const furnCount = Object.values(furn).reduce((a, b) => a + b, 0);
    if (matCount + furnCount === 0) return 'The truck rack is empty.';
    get().addToPallet(mats);
    get().addToStorage(furn);
    set({ truckCargo: {}, truckFurniture: {} });
    soundFX.playRewardChime();
    const parts: string[] = [];
    if (matCount) parts.push(`${matCount} material${matCount > 1 ? 's' : ''} onto your pallet`);
    if (furnCount) parts.push(`${furnCount} furniture box${furnCount > 1 ? 'es' : ''} into storage (place them from the Decorate tab)`);
    return `📦 Unloaded ${parts.join(' and ')}!`;
  },

  takeFromTruck: (m) => {
    const cargo = { ...get().truckCargo };
    if ((cargo[m] ?? 0) <= 0) return false;
    cargo[m] = (cargo[m] ?? 0) - 1;
    set({ truckCargo: cargo });
    return true;
  },

  upgradeTruck: (level) => {
    const L = get();
    if (level <= L.truckLevel || level >= TRUCK_LEVELS.length) return { ok: false, message: 'Already installed!' };
    const def = TRUCK_LEVELS[level];
    if (!L.spendCoins(def.price)) return { ok: false, message: `Not enough ⭐ — the ${def.name} costs ${def.price}.` };
    set({ truckLevel: level });
    soundFX.playRewardChime();
    return { ok: true, message: `🔧 Installed the ${def.name}! Your truck now holds ${def.slots} slots.` };
  },

  addToStorage: (furniture) => {
    const storage = { ...get().storage };
    Object.keys(furniture).forEach((t) => {
      storage[t] = (storage[t] ?? 0) + furniture[t];
    });
    set({ storage });
  },

  takeFromStorage: (type) => {
    const storage = { ...get().storage };
    if ((storage[type] ?? 0) <= 0) return false;
    storage[type] -= 1;
    set({ storage });
    return true;
  },

  grantStarterIfNeeded: () => {
    if (get().starterGranted) return;
    const coins = useGameStore.getState().roleplayCoins ?? 0;
    setCoins(coins + STARTER_GRANT);
    set({ starterGranted: true });
    useGameStore
      .getState()
      .showToast(`🎉 Welcome, builder! Here are ${STARTER_GRANT} ⭐ stars to buy your first materials. Open the 🛒 Shop!`);
  },
})));

// Wire pallet material consumption for Carpentry tools outside Creative mode
registerPalletConsumer((mat) => useLifeStore.getState().takeFromPallet(mat as MaterialId));

// ---------- Save to this computer (throttled) ----------
let saveTimer: ReturnType<typeof setTimeout> | null = null;
useLifeStore.subscribe((s, prev) => {
  if (
    s.needs === prev.needs &&
    s.pallet === prev.pallet &&
    s.dropped === prev.dropped &&
    s.orders === prev.orders &&
    s.creative === prev.creative &&
    s.starterGranted === prev.starterGranted &&
    s.truckLevel === prev.truckLevel &&
    s.truckCargo === prev.truckCargo &&
    s.truckFurniture === prev.truckFurniture &&
    s.storage === prev.storage
  ) {
    return;
  }
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    const { needs, pallet, dropped, orders, creative, starterGranted, truckLevel, truckCargo, truckFurniture, storage } =
      useLifeStore.getState();
    try {
      localStorage.setItem(
        LIFE_STORAGE_KEY,
        JSON.stringify({ needs, pallet, dropped, orders, creative, starterGranted, truckLevel, truckCargo, truckFurniture, storage })
      );
    } catch {
      // ignore (private browsing, full storage)
    }
  }, 1500);
});

/** Today's price for one unit of a material (base price × market multiplier). */
export function materialPrice(id: MaterialId): number {
  const mult = useLifeStore.getState().market[id] ?? 1;
  return Math.max(1, Math.round(MATERIALS[id].price * mult));
}

/** Cargo slots currently used on the pickup's rack */
export function truckSlotsUsed(): number {
  const { truckCargo, truckFurniture } = useLifeStore.getState();
  return (
    (Object.keys(truckCargo) as MaterialId[]).reduce((s2, k) => s2 + MATERIAL_SLOTS[k] * (truckCargo[k] ?? 0), 0) +
    Object.values(truckFurniture).reduce((s2, n) => s2 + FURNITURE_BOX_SLOTS * n, 0)
  );
}

/** Display name of a furniture type (from the decor packs) */
export function furnitureName(type: string): string {
  for (const pack of DECOR_PACKS) {
    const item = pack.items.find((i) => i.type === type);
    if (item) return item.label;
  }
  return type;
}

// ---------------------------------------------------------------------------
// Furniture must be bought before it can be placed (unless Creative mode is on).
// Wraps the existing place / remove actions without changing useGameStore itself.
// Furniture that came with the house is already yours; removing a piece puts it in storage.
// ---------------------------------------------------------------------------
{
  const game = useGameStore.getState();
  const originalPlace = game.placeFurniture;
  const originalRemove = game.removeFurniture;
  useGameStore.setState({
    placeFurniture: (position: [number, number, number], overrideRotationY?: number) => {
      const g = useGameStore.getState();
      const L = useLifeStore.getState();
      // Creative mode and your own imported .glb models stay free
      if (L.creative || g.furnishCustomGlb) return originalPlace(position, overrideRotationY);
      const type = g.furnishType as string;
      if ((L.storage[type] ?? 0) <= 0) {
        g.showToast(
          `🛒 You don't own a ${furnitureName(type)} yet! Buy one in the Supply Shop → Furniture tab (${furniturePrice(type)} ⭐), or at the store on East Street, then place it.`
        );
        return;
      }
      const beforeCount = g.blueprint.furniture.length;
      originalPlace(position, overrideRotationY);
      // Only deduct from storage if placement was valid and actually added the piece!
      if (useGameStore.getState().blueprint.furniture.length > beforeCount) {
        L.takeFromStorage(type);
      }
    },
    removeFurniture: (id: string) => {
      const item = (useGameStore.getState().blueprint.furniture as unknown as { id: string; type: string; customGlbUrl?: string }[]).find(
        (f) => f.id === id
      );
      originalRemove(id);
      if (item && !item.customGlbUrl && !useLifeStore.getState().creative) {
        useLifeStore.getState().addToStorage({ [item.type]: 1 });
        useGameStore.getState().showToast(`Moved the ${furnitureName(item.type)} into storage — place it again from the Decorate tab.`);
      }
    },
  } as never);
}
