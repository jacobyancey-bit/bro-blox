import { getInteractiveAssetSpec } from '../data/assets';
import type { InteractiveAssetSpec } from '../data/assets/types';

export interface BuildFamily {
  id: string;
  label: string;
  specIds: readonly string[];
}

/**
 * Curated sequential families of related 3D build assets for quick mouse-wheel cycling
 * while Ghost Placement Mode is active.
 */
export const INTERACTIVE_BUILD_FAMILIES: readonly BuildFamily[] = [
  {
    id: 'walls_openings',
    label: 'Walls, Windows, Doors & Trim',
    specIds: [
      'arch_wall_straight_4',
      'arch_window_casement',
      'arch_window_sash',
      'arch_door_frame_entry',
      'arch_wall_corner_l',
      'arch_wall_tee',
      'arch_trim_wainscot_4',
      'arch_trim_foundation_4',
      'arch_beam_vertical_post',
      'arch_beam_horizontal_4',
    ],
  },
  {
    id: 'garage_doors',
    label: 'Garage Doors & Opener',
    specIds: [
      'arch_garage_door_classic',
      'arch_garage_door_carriage',
      'arch_garage_door_modern_glass',
      'arch_garage_door_roll',
      'arch_garage_switch_wall',
    ],
  },
  {
    id: 'roofs_floors',
    label: 'Roofs, Floors & Porches',
    specIds: [
      'arch_roof_gable_cutaway',
      'arch_floor_tile_4x4',
      'arch_porch_deck_4x4',
      'arch_staircase_straight',
    ],
  },
  {
    id: 'kitchen_counters',
    label: 'Kitchen Counters & Appliances',
    specIds: [
      'cab_carcass_base_2',
      'cab_carcass_upper_2',
      'kit_cabinet_base_2',
      'kit_counter_sink_3',
      'kit_stove_oven_2_5',
      'kit_fridge_retro_2_5',
      'kit_cabinet_upper_2',
      'town_counter_shop_4',
    ],
  },
  {
    id: 'seating_tables',
    label: 'Seating & Tables',
    specIds: [
      'kit_table_dining_4',
      'kit_chair_dining',
      'liv_sofa_loveseat',
      'liv_armchair_plush',
      'liv_table_coffee',
      'liv_desk_study',
      'liv_bookshelf_tall',
    ],
  },
  {
    id: 'lighting_hearth',
    label: 'Lighting & Hearth',
    specIds: [
      'liv_lamp_table',
      'liv_lamp_floor',
      'liv_fireplace_hearth',
      'liv_switch_wall',
      'ext_lantern_post',
    ],
  },
  {
    id: 'bedroom',
    label: 'Bedroom Furniture',
    specIds: [
      'bed_double_cozy',
      'bed_nightstand',
      'bed_dresser_3drawer',
      'bed_wardrobe_double',
      'bed_desk_vanity',
    ],
  },
  {
    id: 'bathroom',
    label: 'Bathroom Fixtures',
    specIds: [
      'bath_vanity_sink',
      'bath_mirror_cabinet',
      'bath_tub_clawfoot',
      'bath_toilet_ceramic',
      'bath_shower_stall',
      'bath_towel_rack',
    ],
  },
  {
    id: 'fences_yard',
    label: 'Fences, Gates & Yard',
    specIds: [
      'ext_fence_picket_4',
      'ext_gate_picket_3_5',
      'ext_bench_park',
      'ext_mailbox_post',
      'ext_planter_box',
    ],
  },
  {
    id: 'tabletop_props',
    label: 'Tabletop & Shop Props',
    specIds: [
      'prop_frying_pan',
      'prop_soup_pot',
      'prop_teapot_ceramic',
      'prop_coffee_mug',
      'prop_cutting_board_bread',
      'prop_plate_stack',
      'prop_potted_fern',
      'prop_book_stack',
      'prop_retro_radio',
      'prop_laptop_desk',
      'prop_cash_register',
      'prop_cafe_espresso',
    ],
  },
];

/** Find the build family containing `specId` (filtering to specs that actually exist). */
export function getBuildFamilyForSpec(specId: string): {
  family: BuildFamily;
  specs: InteractiveAssetSpec[];
  index: number;
} | null {
  for (const family of INTERACTIVE_BUILD_FAMILIES) {
    const specs = family.specIds
      .map((id) => getInteractiveAssetSpec(id))
      .filter((s): s is InteractiveAssetSpec => s !== undefined);
    const index = specs.findIndex((s) => s.id === specId);
    if (index >= 0) {
      return { family, specs, index };
    }
  }
  return null;
}

/** Cycle forward (+1) or backward (-1) within the similar-item family for `specId`. */
export function cycleSimilarSpec(specId: string, delta: 1 | -1): InteractiveAssetSpec | null {
  const found = getBuildFamilyForSpec(specId);
  if (!found || found.specs.length <= 1) return null;
  const nextIndex = (found.index + delta + found.specs.length) % found.specs.length;
  return found.specs[nextIndex];
}
