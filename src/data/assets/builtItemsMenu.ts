/**
 * Menu groups for everything the factories build. The hand-written lists in buildCatalogMenu.ts come first; every
 * other item lands here by the start of its id, so a newly built item shows in the menu without anyone listing it.
 * `build` and `dock` are the category each group joins in the two menus.
 */
import type { InteractiveAssetSpec } from './types';

export interface BuiltGroup { id: string; label: string; icon: string; build: string; dock: string; match: RegExp }
export const BUILT_GROUPS: readonly BuiltGroup[] = [
  { id: 'framed_walls', label: 'Framed Walls', icon: '🪚', build: 'build_arch', dock: 'walls', match: /^res_wall_/ },
  { id: 'wall_finishes', label: 'Wall Finishes', icon: '🎨', build: 'build_arch', dock: 'walls', match: /^pat_wall_/ },
  { id: 'electrical', label: 'Electrical', icon: '🔌', build: 'build_arch', dock: 'walls', match: /^elec_/ },
  { id: 'plumbing', label: 'Plumbing', icon: '🔧', build: 'build_arch', dock: 'walls', match: /^plumb_/ },
  { id: 'floor_finishes', label: 'Floor Finishes', icon: '🟫', build: 'floors', dock: 'floors', match: /^pat_floor_/ },
  { id: 'bath_tile', label: 'Bathroom Tile', icon: '🛁', build: 'floors', dock: 'floors', match: /^pat_bath_/ },
  { id: 'home_more', label: 'More Furniture', icon: '🛋️', build: 'furniture', dock: 'furniture', match: /^home_/ },
  { id: 'linens', label: 'Linens & Curtains', icon: '🧺', build: 'furniture', dock: 'furniture', match: /^ret_lin_/ },
  { id: 'groceries', label: 'Groceries', icon: '🛒', build: 'kitchen', dock: 'props', match: /^ret_pkg_/ },
  { id: 'hardware_goods', label: 'Bulbs, Batteries & Cords', icon: '🔋', build: 'build_arch', dock: 'props', match: /^ret_(batt|bulb|hw)_/ },
  { id: 'hand_lights', label: 'Flashlights & Lanterns', icon: '🔦', build: 'build_arch', dock: 'props', match: /^light_/ },
  { id: 'bags', label: 'Bags & Tool Belts', icon: '🎒', build: 'build_arch', dock: 'props', match: /^carry_/ },
  { id: 'body_parts', label: 'Mannequin Parts', icon: '🧍', build: 'furniture', dock: 'props', match: /^ava_/ },
  { id: 'trees', label: 'Trees', icon: '🌳', build: 'outdoor', dock: 'outdoors', match: /^land_tree_/ },
  { id: 'plants', label: 'Shrubs & Leaves', icon: '🌿', build: 'outdoor', dock: 'outdoors', match: /^land_(shrub|leaf)_/ },
  { id: 'ground_rocks', label: 'Ground, Rocks & Logs', icon: '🪨', build: 'outdoor', dock: 'outdoors', match: /^land_/ },
  { id: 'sports', label: 'Sports', icon: '🏀', build: 'outdoor', dock: 'outdoors', match: /^sport_/ },
  { id: 'bikes', label: 'Bikes', icon: '🚲', build: 'outdoor', dock: 'outdoors', match: /^bike_/ },
  { id: 'street', label: 'Street Signs & Lights', icon: '🚏', build: 'outdoor', dock: 'outdoors', match: /^street_/ },
  { id: 'utilities', label: 'Power & Water Lines', icon: '⚡', build: 'outdoor', dock: 'outdoors', match: /^util_/ },
  { id: 'warehouse', label: 'Warehouse & Dock', icon: '📦', build: 'outdoor', dock: 'outdoors', match: /^(wh|dock|forklift)_/ },
  { id: 'tires_wheels', label: 'Tires & Wheels', icon: '🛞', build: 'outdoor', dock: 'outdoors', match: /^(tire|rim|wheel)_/ },
  { id: 'vehicle_more', label: 'More Vehicle Parts', icon: '⚙️', build: 'outdoor', dock: 'outdoors', match: /^mod_/ },
  { id: 'trucks', label: 'Cars, Trucks & Trailers', icon: '🚚', build: 'outdoor', dock: 'outdoors', match: /^(car|fleet|golf|trl)_/ },
  { id: 'boats', label: 'Boats', icon: '🚤', build: 'outdoor', dock: 'outdoors', match: /^mar_/ },
  { id: 'aircraft', label: 'Aircraft', icon: '🛩️', build: 'outdoor', dock: 'outdoors', match: /^aero_/ },
];
export const groupOf = (id: string): BuiltGroup | undefined => BUILT_GROUPS.find((g) => g.match.test(id));

type Sub = { id: string; label: string; icon: string; specIds: readonly string[] };
/** Adds a group for every built item that the hand-written lists leave out. */
export function withBuiltItems<S extends Sub, C extends { id: string; subcategories: readonly S[] }>(menu: readonly C[], which: 'build' | 'dock', all: readonly InteractiveAssetSpec[]): readonly C[] {
  const listed = new Set(menu.flatMap((c) => c.subcategories.flatMap((s) => [...s.specIds])));
  const rest = new Map<BuiltGroup, string[]>();
  for (const { id } of all) {
    const g = listed.has(id) ? undefined : groupOf(id);
    if (g) rest.set(g, [...(rest.get(g) ?? []), id]);
  }
  return menu.map((c) => ({
    ...c,
    subcategories: [...c.subcategories, ...BUILT_GROUPS.filter((g) => g[which] === c.id && rest.has(g)).map((g) => ({ id: g.id, label: g.label, icon: g.icon, specIds: rest.get(g)! }) as unknown as S)],
  }));
}
