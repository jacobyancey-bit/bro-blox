/**
 * Request C, "check against my directory for a better image quality or shape": a thin early model on the left, the
 * better model of the same thing on the right. The town and the house plan use the better one. A thin model that does
 * nothing special also leaves the demo's menu and shops; one with doors, drawers or a switch stays, because the
 * better model does not open.
 */
export const BETTER_ITEM: Readonly<Record<string, string>> = {
  kit_chair_dining: 'cc0_chair_painted',
  kit_table_dining_4: 'cc0_marble_table',
  home_beanbag: 'cc0_bean_bag',
  prop_frying_pan: 'cc0_frying_pan',
  prop_cafe_espresso: 'cc0_coffee_maker',
  bed_wardrobe_double: 'cc0_wardrobe_white',
  ext_bench_park: 'cc0_park_bench',
  liv_bookshelf_tall: 'cc0_bookshelf_metal',
  liv_desk_study: 'cc0_desk_executive',
  decor_mirror_full: 'cc0_mirror_floor',
  liv_table_coffee: 'cc0_glass_table',
  kit_stove_oven_2_5: 'cc0_stove_gas',
  kit_fridge_retro_2_5: 'cc0_fridge_white',
  liv_sofa_loveseat: 'cc0_loveseat_blue',
  bed_double_cozy: 'cc0_sleigh_bed',
  bed_dresser_3drawer: 'cc0_drawers_wood',
  liv_armchair_cozy: 'cc0_barrel_chair',
  furn_office_chair_mod: 'cc0_gaming_chair',
};
export const best = (id: string): string => BETTER_ITEM[id] ?? id;
/** Thin models with moving parts: kept in the menu. */
export const KEPT_FOR_PARTS: readonly string[] = ['bed_wardrobe_double', 'liv_desk_study', 'liv_table_coffee', 'bed_double_cozy', 'kit_stove_oven_2_5', 'kit_fridge_retro_2_5', 'bed_dresser_3drawer'];
export const isReplacedItem = (id: string): boolean => id in BETTER_ITEM && !KEPT_FOR_PARTS.includes(id);
