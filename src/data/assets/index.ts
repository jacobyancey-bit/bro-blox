export * from './types';
export { PHASE1_ARCH_ASSETS } from './phase1_arch';
export { PHASE2_KITCHEN_ASSETS } from './phase2_kitchen';
export { PHASE3_LIVING_ASSETS } from './phase3_living';
export { PHASE4_BEDROOM_ASSETS } from './phase4_bedroom';
export { PHASE5_BATHROOM_ASSETS } from './phase5_bathroom';
export { PHASE6_OUTDOOR_ASSETS } from './phase6_outdoor';
export { PHASE7_PROPS_ASSETS } from './phase7_props';
export { PHASE9_WORKSHOP_ASSETS } from './phase9_workshop';
export { PHASE10_ARCHITECTURE_ASSETS } from './phase10_architecture';
export { PHASE10_BEAMS } from './phase10_beams';
export { PHASE10_TRIM } from './phase10_trim';
export { PHASE10_INSTRUMENT_ASSETS } from './phase10_instruments';
export { PHASE11_GUITARS } from './phase11_guitars';
export { PHASE12_VEHICLES } from './phase12_vehicles';
export { CAR_PARTS } from './car_parts';
export { DISPLAY_FIGURES } from './figures';
export { BUILT_PARTS } from './built_parts';
export { HOME_ITEMS, MINI_ROOMS } from './home_items';
export { PHASE13_WALL_DECOR_ASSETS } from './phase13_wall_decor';
export { PHASE14_HEARTH_ASSETS } from './phase14_hearth';
export { avatar_base_blended } from './phase8_avatar';
export type { AvatarBaseBlendedSpec } from './phase8_avatar';

import { PHASE1_ARCH_ASSETS } from './phase1_arch';
import { PHASE2_KITCHEN_ASSETS } from './phase2_kitchen';
import { PHASE3_LIVING_ASSETS } from './phase3_living';
import { PHASE4_BEDROOM_ASSETS } from './phase4_bedroom';
import { PHASE5_BATHROOM_ASSETS } from './phase5_bathroom';
import { PHASE6_OUTDOOR_ASSETS } from './phase6_outdoor';
import { PHASE7_PROPS_ASSETS } from './phase7_props';
import { PHASE9_WORKSHOP_ASSETS } from './phase9_workshop';
import { PHASE10_ARCHITECTURE_ASSETS } from './phase10_architecture';
import { PHASE10_BEAMS } from './phase10_beams';
import { PHASE10_TRIM } from './phase10_trim';
import { PHASE10_INSTRUMENT_ASSETS } from './phase10_instruments';
import { PHASE11_GUITARS } from './phase11_guitars';
import { PHASE12_VEHICLES } from './phase12_vehicles';
import { CAR_PARTS } from './car_parts';
import { DISPLAY_FIGURES } from './figures';
import { BUILT_PARTS } from './built_parts';
import { HOME_ITEMS, MINI_ROOMS } from './home_items';
import { PHASE13_WALL_DECOR_ASSETS } from './phase13_wall_decor';
import { PHASE14_HEARTH_ASSETS } from './phase14_hearth';
import { APPROVED_VEHICLES, TOWN_CAR_PREFIX, townCar, townCarUrl } from '../../engine/vehicleRules';
import type { InteractiveAssetSpec } from './types';

export const ALL_INTERACTIVE_ASSETS: readonly InteractiveAssetSpec[] = [
  ...PHASE1_ARCH_ASSETS,
  ...PHASE10_ARCHITECTURE_ASSETS,
  ...PHASE10_BEAMS,
  ...PHASE10_TRIM,
  ...PHASE2_KITCHEN_ASSETS,
  ...PHASE3_LIVING_ASSETS,
  ...PHASE4_BEDROOM_ASSETS,
  ...PHASE5_BATHROOM_ASSETS,
  ...PHASE6_OUTDOOR_ASSETS,
  ...PHASE7_PROPS_ASSETS,
  ...PHASE9_WORKSHOP_ASSETS,
  ...PHASE10_INSTRUMENT_ASSETS,
  ...PHASE11_GUITARS,
  ...PHASE12_VEHICLES,
  ...CAR_PARTS,
  ...DISPLAY_FIGURES,
  ...BUILT_PARTS,
  ...HOME_ITEMS,
  ...MINI_ROOMS,
  ...PHASE13_WALL_DECOR_ASSETS,
];

/** Approved cars as something the player can own. They are given, not built, so they stay off the menu. */
export const TOWN_CARS: readonly InteractiveAssetSpec[] = APPROVED_VEHICLES.map((v) => {
  const [w, h, l] = townCar(v.id).size;
  return { id: `${TOWN_CAR_PREFIX}${v.id}`, name: v.name, phase: 'outdoor', modelUrl: townCarUrl(v.id), footprintFt: [w, l], heightFt: h, sockets: [], colliders: [{ center: [0, h / 2, 0], size: [w, h, l] }],
    parts: [
      { nodeName: 'Door_Leaf_Driver', label: 'Open / Close Driver Door', motion: 'hinge', axis: 'y', openValue: -1.15 },
      { nodeName: 'Door_Leaf_Passenger', label: 'Open / Close Passenger Door', motion: 'hinge', axis: 'y', openValue: 1.15 },
    ] };
});

const BY_ID = new Map<string, InteractiveAssetSpec>(
  [...ALL_INTERACTIVE_ASSETS, ...TOWN_CARS].map((spec) => [spec.id, spec])
);

export function getInteractiveAssetSpec(id: string): InteractiveAssetSpec | undefined {
  return BY_ID.get(id);
}
