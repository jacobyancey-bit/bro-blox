/** Prices, shop shelves and the café's delivery pay. Coins only; nothing here costs real money. */
import { getInteractiveAssetSpec } from '../../data/assets';
import { BUILD_CATALOG_CATEGORIES } from '../../data/assets/buildCatalogMenu';
import type { InteractiveAssetSpec } from '../../data/assets/types';
import { isDrivableVehicleSpec } from '../vehicleDrive';
import { HOUSE_SLOTS } from './housePlan';
import { notInDemo } from './demoItems';
import type { Shop } from './layout';

export const START_COINS = 150;
export const PERMIT_GRANT = 1500;
export const DELIVERY_PAY = 90;
export const INSPECTION_BONUS = 1200;
export const PLACE_MARKUP = 1.15;
export const SELL_BACK = 0.5;

/** Set prices for the pieces a house needs in bulk; everything else is priced from its size. */
const FIXED: Record<string, number> = {
  arch_floor_tile_4x4: 6, arch_wall_straight_4: 16, arch_door_frame_entry: 40, arch_door_modular: 40,
  arch_window_casement: 32, arch_window_sash: 30, arch_roof_gable_cutaway: 30, arch_porch_deck_4x4: 15,
  ext_mailbox_post: 20, ext_lantern_post: 25,
};

/** Shop price of an item in coins. */
export function listPrice(specId: string): number {
  if (FIXED[specId] !== undefined) return FIXED[specId];
  const s = getInteractiveAssetSpec(specId);
  if (!s) return 0;
  if (isDrivableVehicleSpec(specId)) return 2500;
  const vol = s.footprintFt[0] * s.footprintFt[1] * Math.max(0.3, Math.min(8, s.heightFt));
  const base = 6 + Math.sqrt(vol) * 9 + (s.parts.length ? 6 : 0);
  if (s.phase === 'arch') return Math.max(3, Math.round(Math.min(base, 18 + s.footprintFt[0] * 4)));
  return Math.max(3, Math.round(Math.min(base, 240)));
}
/** Placing straight from the build menu costs a delivery fee on top; buying at a shop first is cheaper. */
export const deliveredPrice = (specId: string) => Math.ceil(listPrice(specId) * PLACE_MARKUP);
export const sellPrice = (specId: string) => Math.max(1, Math.floor(listPrice(specId) * SELL_BACK));

const menuIds = (catId: string, not: readonly string[] = []): string[] => {
  const c = BUILD_CATALOG_CATEGORIES.find((x) => x.id === catId);
  return c ? c.subcategories.filter((s) => !not.includes(s.id)).flatMap((s) => [...(s.specIds ?? [])]) : [];
};
const uniq = (xs: string[]) => [...new Set(xs)].filter((i) => getInteractiveAssetSpec(i) && !notInDemo(i) && !isDrivableVehicleSpec(i));

let cache: Record<Shop['id'], string[]> | null = null;
/** What each shop sells: together they cover the whole build menu, so nothing is out of reach. */
export function shopStock(id: Shop['id']): string[] {
  cache ??= {
    hardware: uniq(['arch_floor_tile_4x4', 'arch_wall_straight_4', 'arch_door_frame_entry', 'arch_window_casement', 'arch_roof_gable_cutaway', 'arch_porch_deck_4x4', 'ext_mailbox_post', 'ext_lantern_post', 'base_tool_chest', 'base_workbench', 'ret_hw_roll_duct_tape', ...menuIds('build_arch'), ...menuIds('floors'), ...menuIds('outdoor', ['town_shop'])]),
    // What the house plan needs comes first, so nobody hunts for the bathtub.
    furniture: uniq([...HOUSE_SLOTS.filter((h) => h.stage === 'furnish').flatMap((h) => h.accepts), ...menuIds('furniture'), ...menuIds('kitchen'), ...menuIds('bathroom'), ...menuIds('instruments')]),
    // The café market: Marco's and Denise's groceries first.
    cafe: uniq([...menuIds('kitchen').filter((i) => i.startsWith('ret_pkg_')), ...menuIds('outdoor').filter((i) => /^(town_|prop_)/.test(i)), 'prop_coffee_mug', 'prop_teapot_ceramic', 'cc0_coffee_maker', 'cc0_bistro_table', 'cc0_set_cafe']),
    townhall: [],
  };
  return cache[id];
}

/** Every item in the build menu, once. */
export function allMenuSpecs(): InteractiveAssetSpec[] {
  const ids = new Set(BUILD_CATALOG_CATEGORIES.flatMap((c) => c.subcategories.flatMap((s) => [...(s.specIds ?? [])])));
  return [...ids].map((i) => getInteractiveAssetSpec(i)).filter((s): s is InteractiveAssetSpec => !!s);
}
