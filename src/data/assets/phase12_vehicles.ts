import type { AssetSocketSpec, InteractiveAssetSpec } from './types';

const mkPart = (
  id: string,
  name: string,
  w: number,
  d: number,
  h: number,
  sockets: AssetSocketSpec[] = []
): InteractiveAssetSpec => ({
  id,
  name,
  phase: 'outdoor',
  modelUrl: `/models/phase12_vehicles/${id}.glb`,
  footprintFt: [w, d],
  heightFt: h,
  parts: [],
  sockets,
  colliders: [{ center: [0, h / 2, 0], size: [w, h, d] }],
});

export const PHASE12_VEHICLES_BATCH1: readonly InteractiveAssetSpec[] = [
  {
    ...mkPart('base_chassis_car_sedan', 'Sedan Unibody Chassis', 5.6, 14.2, 2.9, [
      { nodeName: 'Socket_Cab', kind: 'item_place', localPos: [0, 1.26, 0] },
      { nodeName: 'Socket_Engine', kind: 'item_place', localPos: [0, 1.26, 4.8] },
      { nodeName: 'Socket_Transmission', kind: 'item_place', localPos: [0, 1.02, 2.6] },
      { nodeName: 'Socket_Headlights', kind: 'item_place', localPos: [0, 1.75, 6.82] },
      { nodeName: 'Socket_Wheel_FL', kind: 'item_place', localPos: [-2.6, 0.96, 4.4] },
      { nodeName: 'Socket_Wheel_FR', kind: 'item_place', localPos: [2.6, 0.96, 4.4] },
      { nodeName: 'Socket_Wheel_BL', kind: 'item_place', localPos: [-2.6, 0.96, -4.2] },
      { nodeName: 'Socket_Wheel_BR', kind: 'item_place', localPos: [2.6, 0.96, -4.2] },
      { nodeName: 'Socket_StandUse_01', kind: 'stand_use', localPos: [3.5, 0, 4.8] },
    ]),
    parts: [
      { nodeName: 'Lid_Hinge_Hood', label: 'Open / Close Hood', motion: 'hinge', axis: 'x', openValue: -0.95 },
      { nodeName: 'Door_Leaf_Driver', label: 'Open / Close Driver Door', motion: 'hinge', axis: 'y', openValue: -1.15 },
      { nodeName: 'Door_Leaf_Passenger', label: 'Open / Close Passenger Door', motion: 'hinge', axis: 'y', openValue: 1.15 },
    ],
  },
  {
    ...mkPart('base_chassis_van', 'Cargo Van Chassis', 6.4, 18.2, 3.65, [
      { nodeName: 'Socket_Cab', kind: 'item_place', localPos: [0, 1.67, 3.5] },
      { nodeName: 'Socket_Bed', kind: 'item_place', localPos: [0, 1.67, -2.5] },
      { nodeName: 'Socket_Engine', kind: 'item_place', localPos: [0, 1.67, 6.2] },
      { nodeName: 'Socket_Headlights', kind: 'item_place', localPos: [0, 2.15, 8.82] },
      { nodeName: 'Socket_Wheel_FL', kind: 'item_place', localPos: [-2.9, 1.06, 5.8] },
      { nodeName: 'Socket_Wheel_FR', kind: 'item_place', localPos: [2.9, 1.06, 5.8] },
      { nodeName: 'Socket_Wheel_BL', kind: 'item_place', localPos: [-2.9, 1.06, -5.4] },
      { nodeName: 'Socket_Wheel_BR', kind: 'item_place', localPos: [2.9, 1.06, -5.4] },
      { nodeName: 'Socket_StandUse_01', kind: 'stand_use', localPos: [4.0, 0, 6.5] },
    ]),
    parts: [
      { nodeName: 'Lid_Hinge_Hood', label: 'Open / Close Hood', motion: 'hinge', axis: 'x', openValue: -0.95 },
      { nodeName: 'Door_Leaf_Driver', label: 'Open / Close Driver Door', motion: 'hinge', axis: 'y', openValue: -1.15 },
      { nodeName: 'Door_Leaf_Passenger', label: 'Open / Close Passenger Door', motion: 'hinge', axis: 'y', openValue: 1.15 },
    ],
  },
  mkPart('mod_engine_inline4', 'Turbo I4 Engine', 1.75, 2.25, 1.62),
  mkPart('mod_engine_ev_dual', 'Dual-Motor EV Drive', 4.5, 7.2, 0.92),
  mkPart('mod_trans_manual_6spd', '6-Speed Manual Gearbox', 1.38, 2.55, 1.48),
  mkPart('mod_trans_transfer_4wd', '4WD Transfer Case', 1.35, 2.25, 0.96),
  mkPart('mod_wheel_steelie_work', 'Heavy Work Steel Wheel', 0.98, 2.64, 2.64),
  mkPart('mod_wheel_classic_mesh', 'Classic Mesh Wheel', 0.90, 2.48, 2.48),
];

export const PHASE12_VEHICLES_BATCH2: readonly InteractiveAssetSpec[] = [
  {
    id: 'mod_truck_cab_regular',
    name: 'Regular Truck Cab',
    phase: 'outdoor',
    modelUrl: '/models/phase12_vehicles/mod_truck_cab_regular.glb',
    footprintFt: [6.1, 4.3],
    heightFt: 4.1,
    parts: [
      { nodeName: 'Door_Leaf_Driver', label: 'Open Driver Door', motion: 'hinge', axis: 'y', openValue: -1.15 },
      { nodeName: 'Door_Leaf_Passenger', label: 'Open Passenger Door', motion: 'hinge', axis: 'y', openValue: 1.15 },
    ],
    sockets: [
      { nodeName: 'Socket_Interior', kind: 'item_place', localPos: [0, 0.24, -0.05] },
      { nodeName: 'Socket_Seat_01', kind: 'seat', localPos: [-1.30, 0.85, 0.05] },
    ],
    colliders: [{ center: [0, 2.05, 0], size: [6.1, 4.1, 4.3] }],
  },
  {
    id: 'mod_truck_cab_extended',
    name: 'Extended Truck Cab',
    phase: 'outdoor',
    modelUrl: '/models/phase12_vehicles/mod_truck_cab_extended.glb',
    footprintFt: [6.1, 5.1],
    heightFt: 4.1,
    parts: [
      { nodeName: 'Door_Leaf_Driver', label: 'Open Driver Door', motion: 'hinge', axis: 'y', openValue: -1.15 },
      { nodeName: 'Door_Leaf_Passenger', label: 'Open Passenger Door', motion: 'hinge', axis: 'y', openValue: 1.15 },
    ],
    sockets: [
      { nodeName: 'Socket_Interior', kind: 'item_place', localPos: [0, 0.24, 0.45] },
      { nodeName: 'Socket_Seat_01', kind: 'seat', localPos: [-1.30, 0.85, 0.55] },
    ],
    colliders: [{ center: [0, 2.05, 0], size: [6.1, 4.1, 5.1] }],
  },
  {
    id: 'mod_truck_bed_long',
    name: 'Long 8ft Pickup Bed',
    phase: 'outdoor',
    modelUrl: '/models/phase12_vehicles/mod_truck_bed_long.glb',
    footprintFt: [6.05, 8.1],
    heightFt: 1.98,
    parts: [{ nodeName: 'Door_Leaf_Tailgate', label: 'Drop Tailgate', motion: 'hinge', axis: 'x', openValue: 1.57 }],
    sockets: [{ nodeName: 'Socket_ItemPlace_01', kind: 'item_place', localPos: [0, 0.28, 0] }],
    colliders: [{ center: [0, 0.99, 0], size: [6.05, 1.98, 8.1] }],
  },
  {
    id: 'mod_truck_bed_flatbed',
    name: 'Utility Stake Flatbed',
    phase: 'outdoor',
    modelUrl: '/models/phase12_vehicles/mod_truck_bed_flatbed.glb',
    footprintFt: [6.5, 8.1],
    heightFt: 3.12,
    parts: [],
    sockets: [{ nodeName: 'Socket_ItemPlace_01', kind: 'item_place', localPos: [0, 0.32, 0] }],
    colliders: [{ center: [0, 1.56, 0], size: [6.5, 3.12, 8.1] }],
  },
  {
    id: 'mod_suv_rear_canopy',
    name: 'Camper Shell Topper',
    phase: 'outdoor',
    modelUrl: '/models/phase12_vehicles/mod_suv_rear_canopy.glb',
    footprintFt: [5.9, 6.3],
    heightFt: 2.25,
    parts: [{ nodeName: 'Lid_Hinge_Liftgate', label: 'Open Liftgate', motion: 'hinge', axis: 'x', openValue: -1.45 }],
    sockets: [{ nodeName: 'Socket_ItemPlace_01', kind: 'item_place', localPos: [0, 3.90, 0] }],
    colliders: [{ center: [0, 2.82, 0], size: [5.9, 2.25, 6.3] }],
  },
];

export const PHASE12_VEHICLES_BATCH3: readonly InteractiveAssetSpec[] = [
  mkPart('mod_light_truck_halogen_dual', 'Dual Halogen Truck Headlights', 5.45, 0.40, 0.96),
  mkPart('mod_light_truck_projector_black', 'Smoked Projector Headlights', 5.52, 0.42, 0.76),
  mkPart('mod_light_car_sedan_sleek', 'Sleek Sedan LED Headlights', 5.10, 0.46, 0.40),
  mkPart('mod_light_car_round_classic', 'Classic Round Sealed-Beam', 4.68, 0.34, 0.74),
  {
    id: 'mod_light_car_popup',
    name: 'Pop-Up Sports Headlights',
    phase: 'outdoor',
    modelUrl: '/models/phase12_vehicles/mod_light_car_popup.glb',
    footprintFt: [4.62, 0.76],
    heightFt: 0.46,
    parts: [
      { nodeName: 'Lid_Hinge_Pod_-1', label: 'Flip Left Pop-Up', motion: 'hinge', axis: 'x', openValue: -0.78 },
      { nodeName: 'Lid_Hinge_Pod_1', label: 'Flip Right Pop-Up', motion: 'hinge', axis: 'x', openValue: -0.78 },
    ],
    sockets: [],
    colliders: [{ center: [0, 0.23, 0.04], size: [4.62, 0.46, 0.76] }],
  },
  mkPart('mod_light_suv_matrix', 'Stacked SUV LED Matrix', 5.16, 0.42, 1.18),
  mkPart('mod_light_suv_fog_bumper', 'Amber Bumper Fog Pods', 4.46, 0.38, 0.46),
  mkPart('mod_light_roof_lightbar', 'Roof LED Off-Road Lightbar', 4.86, 0.40, 0.38),
  mkPart('mod_taillight_truck_blade', 'Vertical Blade Truck Taillights', 5.62, 0.36, 1.52),
  mkPart('mod_taillight_car_bar', 'Full-Width LED Car Taillight', 5.16, 0.32, 0.36),
  mkPart('mod_taillight_suv_wrap', 'Wraparound SUV Taillights', 5.78, 0.54, 0.92),
];

export const PHASE12_VEHICLE_INTERIORS: readonly InteractiveAssetSpec[] = [
  mkPart('mod_interior_classic_bench', 'Classic Bench Interior', 4.9, 3.2, 2.3),
  mkPart('mod_interior_sport_bucket', 'Sport Bucket Interior', 4.9, 3.2, 2.3),
  mkPart('mod_interior_luxury_lounge', 'Luxury Lounge Interior', 4.9, 3.2, 2.3),
  mkPart('mod_interior_work_utility', 'Work Utility Interior', 4.9, 3.2, 2.3),
];

/**
 * Phase 12 Modular Vehicles & Lighting.
 * Exported to public/models/phase12_vehicles/.
 */
export const PHASE12_VEHICLES: readonly InteractiveAssetSpec[] = [
  ...PHASE12_VEHICLES_BATCH1,
  ...PHASE12_VEHICLES_BATCH2,
  ...PHASE12_VEHICLES_BATCH3,
  ...PHASE12_VEHICLE_INTERIORS,
];
