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
    ...mkPart('mod_body_front_clip_sedan', 'Sedan Front Body (Hood & Fenders)', 5.45, 4.74, 2.14, [
      { nodeName: 'Socket_Grille', kind: 'item_place', localPos: [0, 0.83, 4.3] },
      { nodeName: 'Socket_ChargePort', kind: 'item_place', localPos: [-2.96, 1.42, 3.08] },
    ]),
    parts: [{ nodeName: 'Lid_Hinge_Hood', label: 'Open / Close Hood', motion: 'hinge', axis: 'x', openValue: -0.95 }],
  },
  {
    ...mkPart('mod_body_front_clip_van', 'Van Front Body (Hood & Fenders)', 6.0, 3.24, 2.18, [
      { nodeName: 'Socket_Grille', kind: 'item_place', localPos: [0, 0.49, 5.41] },
      { nodeName: 'Socket_ChargePort', kind: 'item_place', localPos: [-3.33, 1.42, 4.37] },
    ]),
    parts: [{ nodeName: 'Lid_Hinge_Hood', label: 'Open / Close Hood', motion: 'hinge', axis: 'x', openValue: -0.95 }],
  },
  {
    ...mkPart('mod_body_rear_deck_sedan', 'Sedan Rear Deck & Trunk', 5.24, 4.49, 1.73, [
      { nodeName: 'Socket_Taillights', kind: 'item_place', localPos: [0, 1.05, -6.15] },
      { nodeName: 'Socket_ItemPlace_01', kind: 'item_place', localPos: [0, 0.12, -3.02] },
    ]),
    parts: [{ nodeName: 'Lid_Hinge_Trunk', label: 'Open / Close Trunk', motion: 'hinge', axis: 'x', openValue: -1.1 }],
  },
  {
    ...mkPart('base_chassis_car_sedan', 'Sedan Unibody Chassis', 5.6, 14.2, 2.9, [
      { nodeName: 'Socket_Cab', kind: 'item_place', localPos: [0, 1.39, 1.01] },
      { nodeName: 'Socket_Engine', kind: 'item_place', localPos: [0, 1.62, 3.71] },
      { nodeName: 'Socket_Transmission', kind: 'item_place', localPos: [0, 1.93, 1.26] },
      { nodeName: 'Socket_Headlights', kind: 'item_place', localPos: [0, 1.81, 7.46] },
      { nodeName: 'Socket_Wheel_FL', kind: 'item_place', localPos: [-2.56, 1.04, 4.42] },
      { nodeName: 'Socket_Wheel_FR', kind: 'item_place', localPos: [2.56, 1.04, 4.42] },
      { nodeName: 'Socket_Wheel_BL', kind: 'item_place', localPos: [-2.56, 1.04, -4.42] },
      { nodeName: 'Socket_Wheel_BR', kind: 'item_place', localPos: [2.56, 1.04, -4.42] },
      { nodeName: 'Socket_StandUse_01', kind: 'stand_use', localPos: [3.66, 0, 3.71] },
      { nodeName: 'Socket_Exhaust', kind: 'item_place', localPos: [0, 0.45, -0.53] },
      { nodeName: 'Socket_FrontClip', kind: 'item_place', localPos: [0, 1.39, 3.13] },
      { nodeName: 'Socket_FuelTank', kind: 'item_place', localPos: [-0.5, 0.6, -2.88] },
      { nodeName: 'Socket_RearBody', kind: 'item_place', localPos: [0, 1.39, -1.13] },
      { nodeName: 'Socket_Battery', kind: 'item_place', localPos: [0, 0.95, 0] },
      { nodeName: 'Socket_DriveUnit_F', kind: 'item_place', localPos: [0, 0.71, 4.42] },
      { nodeName: 'Socket_DriveUnit_R', kind: 'item_place', localPos: [0, 0.71, -4.42] },
    ]),
    parts: [
      { nodeName: 'Door_Leaf_Driver', label: 'Open / Close Driver Door', motion: 'hinge', axis: 'y', openValue: -1.15 },
      { nodeName: 'Door_Leaf_Passenger', label: 'Open / Close Passenger Door', motion: 'hinge', axis: 'y', openValue: 1.15 },
    ],
  },
  {
    ...mkPart('base_chassis_van', 'Cargo Van Chassis', 6.4, 18.2, 3.65, [
      { nodeName: 'Socket_Cab', kind: 'item_place', localPos: [0, 2.17, 1.23] },
      { nodeName: 'Socket_Bed', kind: 'item_place', localPos: [0, 2.64, -5.34] },
      { nodeName: 'Socket_Engine', kind: 'item_place', localPos: [0, 2.4, 3.93] },
      { nodeName: 'Socket_Headlights', kind: 'item_place', localPos: [0, 2.24, 8.79] },
      { nodeName: 'Socket_Wheel_FL', kind: 'item_place', localPos: [-2.83, 1.32, 5.83] },
      { nodeName: 'Socket_Wheel_FR', kind: 'item_place', localPos: [2.83, 1.32, 5.83] },
      { nodeName: 'Socket_Wheel_BL', kind: 'item_place', localPos: [-2.83, 1.32, -5.83] },
      { nodeName: 'Socket_Wheel_BR', kind: 'item_place', localPos: [2.83, 1.32, -5.83] },
      { nodeName: 'Socket_StandUse_01', kind: 'stand_use', localPos: [4.03, 0, 3.93] },
      { nodeName: 'Socket_Transmission', kind: 'item_place', localPos: [0, 2.71, 1.48] },
      { nodeName: 'Socket_Exhaust', kind: 'item_place', localPos: [0, 0.76, -0.87] },
      { nodeName: 'Socket_FrontClip', kind: 'item_place', localPos: [0, 2.17, 3.35] },
      { nodeName: 'Socket_FuelTank', kind: 'item_place', localPos: [0.12, 1.1, -7.61] },
      { nodeName: 'Socket_Battery', kind: 'item_place', localPos: [0, 1.89, 0.01] },
      { nodeName: 'Socket_DriveUnit_F', kind: 'item_place', localPos: [0, 1.54, 5.17] },
      { nodeName: 'Socket_DriveUnit_R', kind: 'item_place', localPos: [0, 1.54, -5.15] },
    ]),
    parts: [
      { nodeName: 'Door_Leaf_Driver', label: 'Open / Close Driver Door', motion: 'hinge', axis: 'y', openValue: -1.15 },
      { nodeName: 'Door_Leaf_Passenger', label: 'Open / Close Passenger Door', motion: 'hinge', axis: 'y', openValue: 1.15 },
    ],
  },
  mkPart('mod_engine_inline4', 'Turbo I4 Engine', 1.75, 2.25, 1.62),
  mkPart('mod_engine_ev_dual', 'Dual-Motor EV Drive', 4.5, 7.2, 0.92),
  mkPart('mod_trans_manual_6spd', '6-Speed Manual Gearbox', 1.38, 2.55, 1.48),
  mkPart('mod_trans_transfer_4wd', '4WD Transfer Case', 1.35, 2.25, 0.96),
  mkPart('mod_wheel_steelie_work', 'Heavy Work Steel Wheel (A/T)', 0.98, 2.64, 2.64),
  mkPart('mod_wheel_classic_mesh', 'Classic Open-Mesh Wheel', 0.90, 2.48, 2.48),
  mkPart('mod_wheel_mud_beadlock', '37" Mud-Terrain Beadlock Wheel', 1.14, 2.88, 2.88),
  mkPart('mod_wheel_sport_split_y', 'Sport Split-Y Open Alloy Wheel', 0.98, 2.48, 2.48),
  mkPart('mod_wheel_steelie_car16', 'Compact Car Steel Wheel 205/55R16', 0.74, 2.07, 2.07),
  // EV powertrain factory (multi-energy platform): sizes come from platform_layout; sockets synced by sync_sockets.py
  mkPart('mod_ev_battery_pack_u1', 'EV Battery Pack (Compact Sedan Floor)', 3.22, 7.83, 0.5),
  mkPart('mod_ev_battery_pack_t1', 'EV Battery Pack (Pickup Frame)', 2.4, 9.32, 0.53),
  mkPart('mod_ev_drive_unit_compact', 'EV Drive Unit (Compact)', 3.31, 1.0, 0.47),
  mkPart('mod_ev_drive_unit_heavy', 'EV Drive Unit (Heavy)', 1.2, 1.0, 0.7),
  mkPart('mod_ev_charge_port_ccs1', 'EV Charge Port (CCS1)', 0.12, 0.42, 0.32),
  // Residential line - wall framing factory (2x6 @ 16 in o.c., 97-1/8 in walls, built by math from lumber-yard SKUs)
  mkPart('res_wall_2x6_h8_l8_plain', 'Framed Wall 8 ft (2x6)', 8.0, 0.46, 8.09),
  mkPart('res_wall_2x6_h8_l12_plain', 'Framed Wall 12 ft (2x6)', 12.0, 0.46, 8.09),
  mkPart('res_wall_2x6_h8_l12_win36', 'Framed Wall 12 ft with 36x48 Window Opening', 12.0, 0.46, 8.09),
  mkPart('res_wall_2x6_h8_l12_door36', 'Framed Wall 12 ft with 36x80 Door Opening', 12.0, 0.46, 8.09),
  // Retail line - consumer lighting / batteries / packaged goods factories (RT1-RT6): one geometry per standard size class,
  // makes and models are material variants (retail_standards.json -> retail_catalog.py)
  mkPart('ret_batt_9v', 'Battery 9V', 0.0878, 0.058, 0.158),
  mkPart('ret_batt_aa', 'Battery AA', 0.0478, 0.0478, 0.166),
  mkPart('ret_batt_aaa', 'Battery AAA', 0.0346, 0.0346, 0.146),
  mkPart('ret_batt_c', 'Battery C', 0.0863, 0.0863, 0.164),
  mkPart('ret_batt_cr2032', 'Battery CR2032', 0.0656, 0.0656, 0.0105),
  mkPart('ret_batt_d', 'Battery D', 0.113, 0.113, 0.202),
  mkPart('ret_bulb_a19_e26', 'Light Bulb A19 (E26)', 0.198, 0.198, 0.361),
  mkPart('ret_bulb_a21_e26', 'Light Bulb A21 (E26)', 0.219, 0.219, 0.437),
  mkPart('ret_bulb_b11_e12', 'Light Bulb B11 (E12)', 0.115, 0.115, 0.318),
  mkPart('ret_bulb_br30_e26', 'Light Bulb BR30 (E26)', 0.312, 0.312, 0.446),
  mkPart('ret_bulb_g25_e26', 'Light Bulb G25 (E26)', 0.26, 0.26, 0.375),
  mkPart('ret_bulb_mr16_gu10', 'Light Bulb MR16 (GU10)', 0.167, 0.167, 0.158),
  mkPart('ret_bulb_par38_e26', 'Light Bulb PAR38 (E26)', 0.396, 0.396, 0.44),
  mkPart('ret_bulb_st19_e26', 'Light Bulb ST19 (E26)', 0.198, 0.198, 0.458),
  mkPart('ret_bulb_t8_48_g13', 'Light Bulb T8 48 in (G13)', 3.99, 0.085, 0.085),
  mkPart('ret_pkg_bev_bottle_pet_2l', 'PET Bottle 2L', 0.359, 0.359, 1.03),
  mkPart('ret_pkg_bev_bottle_pet_500ml', 'PET Bottle 500ML', 0.218, 0.218, 0.675),
  mkPart('ret_pkg_bev_can_12oz', 'Beverage Can 12 oz', 0.225, 0.225, 0.401),
  mkPart('ret_pkg_box_cereal', 'Cereal Box', 0.646, 0.231, 1),
  mkPart('ret_pkg_box_crackers', 'Crackers Box', 0.625, 0.21, 0.729),
  mkPart('ret_pkg_box_pasta', 'Pasta Box', 0.825, 0.23, 0.125),
  mkPart('ret_pkg_can_202x214', 'Food Can 202x214', 0.177, 0.177, 0.24),
  mkPart('ret_pkg_can_211x400', 'Food Can 211x400', 0.224, 0.224, 0.333),
  mkPart('ret_pkg_can_300x407', 'Food Can 300x407', 0.25, 0.25, 0.37),
  mkPart('ret_pkg_can_303x406', 'Food Can 303x406', 0.266, 0.266, 0.365),
  mkPart('ret_pkg_can_401x411', 'Food Can 401x411', 0.339, 0.339, 0.391),
  mkPart('ret_pkg_can_404x414', 'Paint Can 404x414', 0.379, 0.354, 0.495),
  mkPart('ret_pkg_can_603x700', 'Food Can 603x700', 0.516, 0.516, 0.583),
  mkPart('ret_pkg_can_610x711', 'Paint Can 610x711', 0.577, 0.552, 0.771),
  mkPart('ret_pkg_carton_egg_12', 'Egg Carton (dozen)', 1, 0.333, 0.229),
  mkPart('ret_pkg_jug_detergent_100oz', 'Jug detergent 100oz', 0.583, 0.367, 0.917),
  mkPart('ret_pkg_jug_gallon_hdpe', 'Jug gallon hdpe', 0.505, 0.506, 0.854),
  mkPart('ret_pkg_roll_bath_tissue', 'Bath Tissue Roll', 0.378, 0.378, 0.333),
  mkPart('ret_pkg_roll_paper_towel', 'Paper Towel Roll', 0.494, 0.494, 0.917),
  // Retail line - hardware goods factory (NEMA 5-15 cords, duct tape)
  mkPart('ret_hw_ext_cord_12awg', 'Extension Cord 12/3 (coiled, NEMA 5-15)', 1.21, 0.948, 0.154),
  mkPart('ret_hw_ext_cord_14awg', 'Extension Cord 14/3 (coiled, NEMA 5-15)', 1.21, 0.948, 0.129),
  mkPart('ret_hw_ext_cord_16awg', 'Extension Cord 16/3 (coiled, NEMA 5-15)', 1.2, 0.948, 0.111),
  mkPart('ret_hw_roll_duct_tape', 'Duct Tape Roll', 0.383, 0.383, 0.157),
  // linen factory (night backlog 'linen'): bed, bath, window, floor and table textiles
  mkPart('ret_lin_curtain_108', 'Curtain Panel 50x108 in', 2.2917, 0.3317, 9.0),
  mkPart('ret_lin_curtain_63', 'Curtain Panel 50x63 in', 2.2917, 0.3317, 5.25),
  mkPart('ret_lin_curtain_84', 'Curtain Panel 50x84 in', 2.2917, 0.3317, 7.0),
  mkPart('ret_lin_curtain_95', 'Curtain Panel 50x95 in', 2.2917, 0.3317, 7.9167),
  mkPart('ret_lin_duvet_full_queen', 'Duvet (full queen)', 1.55, 1.3833, 0.5308),
  mkPart('ret_lin_duvet_king', 'Duvet (king)', 1.55, 1.3833, 0.5583),
  mkPart('ret_lin_duvet_twin', 'Duvet (twin)', 1.55, 1.3833, 0.5308),
  mkPart('ret_lin_pillow_king', 'Pillow (king)', 3.0, 1.6667, 0.525),
  mkPart('ret_lin_pillow_queen', 'Pillow (queen)', 2.5, 1.6667, 0.525),
  mkPart('ret_lin_pillow_standard', 'Pillow (standard)', 2.1667, 1.6667, 0.525),
  mkPart('ret_lin_rug_5x8', 'Area Rug 5x8', 8.0, 5.0, 0.0408),
  mkPart('ret_lin_rug_8x10', 'Area Rug 8x10', 10.0, 8.0, 0.0408),
  mkPart('ret_lin_rug_runner_2x8', 'Area Rug runner 2x8', 8.0, 2.5, 0.0408),
  mkPart('ret_lin_sheets_cal_king', 'Sheet Set (cal king)', 1.05, 0.8833, 0.295),
  mkPart('ret_lin_sheets_full', 'Sheet Set (full)', 1.05, 0.8833, 0.27),
  mkPart('ret_lin_sheets_king', 'Sheet Set (king)', 1.05, 0.8833, 0.295),
  mkPart('ret_lin_sheets_queen', 'Sheet Set (queen)', 1.05, 0.8833, 0.3092),
  mkPart('ret_lin_sheets_twin', 'Sheet Set (twin)', 1.05, 0.8833, 0.2458),
  mkPart('ret_lin_sheets_twin_xl', 'Sheet Set (twin xl)', 1.05, 0.8833, 0.2458),
  mkPart('ret_lin_tablecloth_rect_52x70', 'Tablecloth (rect 52x70)', 0.9667, 0.8, 0.2383),
  mkPart('ret_lin_tablecloth_rect_60x84', 'Tablecloth (rect 60x84)', 0.9667, 0.8, 0.2275),
  mkPart('ret_lin_tablecloth_round_60', 'Tablecloth (round 60)', 0.9667, 0.8, 0.2275),
  mkPart('ret_lin_towel_bath', 'Towel Stack (bath)', 1.4858, 0.7917, 0.2775),
  mkPart('ret_lin_towel_bath_sheet', 'Towel Stack (bath sheet)', 1.7083, 1.0142, 0.185),
  mkPart('ret_lin_towel_hand', 'Towel Stack (hand)', 0.875, 0.4858, 0.3708),
  mkPart('ret_lin_towel_washcloth', 'Towel Stack (washcloth)', 0.4025, 0.4025, 0.5558),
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
      { nodeName: 'Socket_Interior', kind: 'item_place', localPos: [0, 0.24, -0.35] },
      { nodeName: 'Socket_Seat_01', kind: 'seat', localPos: [1.3, 0.85, 0.09] },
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
      { nodeName: 'Socket_Interior', kind: 'item_place', localPos: [0, 0.24, 0.1] },
      { nodeName: 'Socket_Seat_01', kind: 'seat', localPos: [1.3, 0.85, 0.54] },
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
    sockets: [{ nodeName: 'Socket_ItemPlace_01', kind: 'item_place', localPos: [0, 0.28, 0] },
{ nodeName: 'Socket_Taillights', kind: 'item_place', localPos: [0, 0.3, -4.52] }],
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
    sockets: [{ nodeName: 'Socket_ItemPlace_01', kind: 'item_place', localPos: [0, 0.34, 0] }],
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
    sockets: [{ nodeName: 'Socket_ItemPlace_01', kind: 'item_place', localPos: [0, 3.88, -0.3] }],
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

export const PHASE12_FUEL_PROPS: readonly InteractiveAssetSpec[] = [
  mkPart('prop_gas_can', 'Red Gas Can (5 Gal)', 1.05, 0.65, 1.55),
  {
    id: 'prop_gas_pump',
    name: 'Vintage Gas Station Pump',
    phase: 'outdoor',
    modelUrl: '/models/phase12_vehicles/prop_gas_pump.glb',
    footprintFt: [2.4, 1.8],
    heightFt: 6.4,
    parts: [
      { nodeName: 'Lamp_Bulb_Emissive_Top', label: 'Toggle Pump Globe', motion: 'emissive', emissiveOnIntensity: 2.2 },
    ],
    sockets: [{ nodeName: 'Socket_StandUse_01', kind: 'stand_use', localPos: [0, 0, 2.5] }],
    colliders: [{ center: [0, 3.2, 0], size: [2.4, 6.4, 1.8] }],
  },
];

export const PHASE12_INTERIOR_BATCH_B: readonly InteractiveAssetSpec[] = [
  // Front Seats (4)
  mkPart('mod_seat_front_bench', 'Classic Front Bench Seat', 4.70, 1.80, 2.00),
  mkPart('mod_seat_front_bucket_cloth', 'Cloth Front Bucket Seat', 1.72, 1.75, 2.40),
  mkPart('mod_seat_front_sport_bolster', 'Sport Bolster Bucket Seat', 1.80, 1.80, 2.38),
  mkPart('mod_seat_front_luxury_leather', 'Luxury Leather Captain Seat', 2.05, 1.85, 2.52),
  // Back Seats (4)
  mkPart('mod_seat_rear_bench', 'Full Rear Bench Seat', 4.82, 1.75, 2.34),
  mkPart('mod_seat_rear_split_6040', '60/40 Split Rear Seat', 4.78, 1.75, 2.05),
  mkPart('mod_seat_rear_captain_pair', 'Rear Captain Chairs Pair', 4.65, 1.80, 2.42),
  mkPart('mod_seat_rear_fold_storage', 'Fold-Flat Rear Storage Deck', 4.76, 1.58, 0.72),
  // Seatbelts (2)
  mkPart('mod_seatbelt_3pt_standard', '3-Point Retractor Seatbelt', 1.42, 0.56, 2.22),
  mkPart('mod_seatbelt_racing_harness', '4-Point Racing Harness', 1.12, 0.34, 2.10),
  // Center Consoles (4)
  {
    id: 'mod_console_armrest_storage',
    name: 'Armrest Storage Console',
    phase: 'outdoor',
    modelUrl: '/models/phase12_vehicles/mod_console_armrest_storage.glb',
    footprintFt: [0.92, 2.65],
    heightFt: 1.38,
    parts: [
      { nodeName: 'Lid_Hinge_Armrest', label: 'Open Armrest Storage', motion: 'hinge', axis: 'x', openValue: -1.35 },
    ],
    sockets: [],
    colliders: [{ center: [0, 0.69, 0.05], size: [0.92, 1.38, 2.65] }],
  },
  mkPart('mod_console_cupholder_tray', 'Low Cupholder Tray Console', 0.88, 1.92, 0.44),
  mkPart('mod_console_sport_tunnel', 'Sculpted Sport Tunnel Console', 0.86, 2.45, 1.42),
  mkPart('mod_console_work_desk', 'Mobile Work Desk Console', 1.02, 1.94, 0.98),
  // Steering Wheels (3)
  mkPart('mod_wheel_steer_classic_wood', 'Classic Walnut Steering Wheel', 0.92, 0.92, 0.18),
  mkPart('mod_wheel_steer_sport_flat', 'Flat-Bottom Sport Wheel', 0.88, 0.88, 0.18),
  mkPart('mod_wheel_steer_utility_grip', 'Heavy Utility Grip Wheel', 0.94, 0.94, 0.18),
  // Shifters & Pedals (5)
  mkPart('mod_shifter_auto_console', 'Automatic T-Bar Shifter', 0.38, 0.60, 0.54),
  mkPart('mod_shifter_manual_stick', 'Manual Stick Shifter', 0.38, 0.38, 0.74),
  mkPart('mod_shifter_4wd_twin', '4WD Twin-Stick Shifter', 0.50, 0.48, 0.76),
  mkPart('mod_pedals_rubber', 'Rubber Foot Pedals', 0.56, 0.24, 0.66),
  mkPart('mod_pedals_alloy_sport', 'Alloy Sport 3-Pedal Set', 0.76, 0.16, 0.48),
];

export const PHASE12_COCKPIT_BATCH_C: readonly InteractiveAssetSpec[] = [
  // Dash Shells (3)
  mkPart('mod_dash_classic_wood', 'Classic Wood Dash Shell', 5.05, 1.05, 0.78),
  mkPart('mod_dash_modern_soft', 'Modern Soft-Touch Dash', 5.05, 1.05, 0.78),
  mkPart('mod_dash_utility_rugged', 'Rugged Utility Dash w/ Grab Bar', 5.05, 1.05, 0.78),
  // Gauge Clusters (3)
  mkPart('mod_gauges_analog_triple', 'Analog Triple Gauge Cluster', 1.56, 0.52, 0.50),
  mkPart('mod_gauges_digital_hud', 'Digital Cockpit HUD Cluster', 1.60, 0.42, 0.46),
  mkPart('mod_gauges_retro_chrome', 'Retro Chrome Pod Gauges', 1.52, 0.32, 0.46),
  // Radios / Head Units (4)
  mkPart('mod_radio_retro_amfm', 'Retro Chrome AM/FM Radio', 1.02, 0.24, 0.34),
  mkPart('mod_radio_modern_din', 'Modern DIN Stereo Head Unit', 1.20, 0.28, 0.46),
  mkPart('mod_radio_touchscreen_nav', 'Touchscreen Nav Infotainment', 1.42, 0.16, 0.72),
  mkPart('mod_radio_cb_trucker', 'Trucker CB Radio w/ Mic', 1.32, 0.72, 0.36),
  // Door Interior Panels (3)
  mkPart('mod_doorpanel_classic', 'Classic Vinyl Door Card', 0.30, 2.42, 1.66),
  mkPart('mod_doorpanel_luxury_wood', 'Luxury Wood-Inlay Door Card', 0.30, 2.42, 1.66),
  mkPart('mod_doorpanel_sport_stitch', 'Sport Stitched Door Card', 0.30, 2.42, 1.66),
  // Floor Mats & Overhead (4)
  mkPart('mod_floormat_carpet', 'Plush Carpet Floor Mats', 4.65, 3.60, 0.08),
  mkPart('mod_floormat_allweather', 'All-Weather Rubber Floor Mats', 4.68, 3.65, 0.12),
  mkPart('mod_overhead_dome_console', 'Overhead Dome & Sunglass Console', 1.10, 1.60, 0.24),
  mkPart('mod_sunvisors_pair', 'Hinged Sun Visors Pair', 4.20, 0.58, 0.10),
];

export const PHASE12_UNDERBODY_BATCH_A: readonly InteractiveAssetSpec[] = [
  // Suspension Kits (4)
  mkPart('mod_susp_stock_coil', 'Stock Coilover Suspension', 5.20, 0.90, 1.30),
  mkPart('mod_susp_offroad_lift', 'Off-Road Lift Suspension', 5.20, 0.90, 1.70),
  mkPart('mod_susp_sport_lowered', 'Sport Lowered Coilovers', 5.20, 0.90, 1.07),
  mkPart('mod_susp_heavy_leaf', 'Heavy-Duty Leaf Springs', 5.00, 3.90, 1.40),
  // Brakes (3)
  mkPart('mod_brake_disc_stock', 'Stock Disc Brake Kit', 0.30, 1.15, 1.15),
  mkPart('mod_brake_slotted_sport', 'Slotted Sport Red Calipers', 0.30, 1.30, 1.30),
  mkPart('mod_brake_heavy_caliper', 'Heavy 6-Piston Brake Kit', 0.30, 1.40, 1.40),
  // Exhaust Systems (4)
  mkPart('mod_exhaust_stock_single', 'Stock Single Exhaust', 1.60, 12.20, 0.55),
  mkPart('mod_exhaust_downpipe_sedan', 'Exhaust Downpipe (Car Platform)', 0.60, 0.50, 2.30),
  mkPart('mod_exhaust_downpipe_van', 'Exhaust Downpipe (Truck Platform)', 0.60, 1.90, 2.70),
  mkPart('mod_exhaust_dual_chrome', 'Dual Chrome Rear Exhaust', 3.00, 12.20, 0.55),
  mkPart('mod_exhaust_side_exit', 'Dual Side-Exit Sport Exhaust', 6.20, 6.50, 0.50),
  mkPart('mod_exhaust_offroad_stack', 'Twin Chrome Bed Exhaust Stacks', 4.80, 5.20, 5.20),
  // Engine Bay (4)
  mkPart('mod_engine_radiator', 'Aluminum Performance Radiator', 3.40, 0.52, 1.65),
  mkPart('mod_engine_battery', '12V Heavy-Duty Battery', 0.98, 0.70, 0.92),
  mkPart('mod_engine_cold_air_intake', 'Cold Air Cone Intake', 2.30, 0.54, 0.58),
  mkPart('mod_engine_supercharger', 'Chrome Blower Supercharger', 1.35, 1.85, 1.10),
  // Driveline & Fuel Tanks (3)
  mkPart('mod_driveline_driveshaft', 'Steel Driveshaft w/ U-Joints', 0.36, 6.85, 0.36),
  mkPart('mod_fuel_tank_std', 'Standard Steel Fuel Tank', 2.20, 3.00, 1.25),
  mkPart('mod_fuel_tank_extended', 'Extended Long-Range Fuel Tank', 2.20, 4.60, 1.25),
];

export const PHASE12_EXTERIOR_LIGHTS_BATCH_DE: readonly InteractiveAssetSpec[] = [
  // Batch D — Exterior Armor, Trim, Wipers & Bed Add-Ons (17)
  mkPart('mod_bumper_chrome_stock', 'Chrome Stock Bumper', 6.25, 0.78, 0.68),
  mkPart('mod_bumper_offroad_bullbar', 'Off-Road Bullbar Bumper', 6.28, 1.05, 1.48),
  mkPart('mod_bumper_winch_steel', 'Steel Winch Bumper', 6.34, 1.22, 0.96),
  mkPart('mod_bumper_rear_step_hitch', 'Rear Step Bumper w/ Tow Hitch', 6.20, 1.05, 0.85),
  mkPart('mod_grille_chrome_slat', 'Chrome Slat Grille', 3.36, 0.28, 1.18),
  mkPart('mod_grille_honeycomb_black', 'Black Honeycomb Grille', 3.36, 0.30, 1.18),
  mkPart('mod_mirror_aero_paint', 'Painted Aero Side Mirror', 0.90, 0.22, 0.42),
  mkPart('mod_mirror_tow_extended', 'Extended Tow Side Mirror', 1.16, 0.24, 0.82),
  mkPart('mod_wipers_front_pair', 'Front Windshield Wipers', 4.20, 0.14, 0.24),
  mkPart('mod_mudflaps_heavy_set', 'Heavy-Duty Mud Flaps', 7.40, 0.18, 1.38),
  mkPart('mod_bed_tonneau_roll', 'Roll-Up Tonneau Bed Cover', 5.70, 6.16, 0.18),
  {
    id: 'mod_bed_toolbox_chrome',
    name: 'Chrome Diamond Bed Toolbox',
    phase: 'outdoor',
    modelUrl: '/models/phase12_vehicles/mod_bed_toolbox_chrome.glb',
    footprintFt: [5.76, 1.78],
    heightFt: 1.52,
    parts: [
      { nodeName: 'Lid_Hinge_Toolbox', label: 'Open Bed Toolbox', motion: 'hinge', axis: 'x', openValue: -1.35 },
    ],
    sockets: [],
    colliders: [{ center: [0, 0.76, 0], size: [5.76, 1.52, 1.78] }],
  },
  mkPart('mod_bed_headache_rack', 'Steel Bed Headache Rack', 5.80, 0.32, 2.10),
  mkPart('mod_bed_spare_carrier', 'Bed Spare Tire Carrier', 2.60, 2.60, 1.45),
  mkPart('mod_roof_rack_basket', 'Expedition Roof Rack Basket', 4.65, 4.60, 0.48),
  mkPart('mod_sidesteps_tubular', 'Chrome Tubular Side Steps', 6.75, 5.50, 0.34),
  mkPart('mod_fender_flares_pocket', 'Pocket-Style Fender Flares', 6.95, 12.50, 0.40),
  // Batch E — Complete Light Packages & Cabin Accessories (12)
  mkPart('mod_lightpkg_grille_amber3', '3-Amber Grille Marker Kit', 1.88, 0.14, 0.14),
  mkPart('mod_lightpkg_roof_clearance5', '5-Amber Roof Clearance Lights', 4.65, 0.42, 0.18),
  mkPart('mod_lightpkg_bed_led_strip', 'Truck Bed LED Strip Light Kit', 5.30, 5.70, 0.16),
  mkPart('mod_lightpkg_rock_underbody', 'Underbody Rock Glow Light Kit', 4.85, 8.90, 0.14),
  mkPart('mod_lightpkg_ditch_apillar', 'A-Pillar Ditch Light Pods', 5.75, 0.42, 0.38),
  mkPart('mod_lightpkg_chase_bar', 'Rear Off-Road Chase Light Bar', 3.90, 0.28, 0.24),
  mkPart('mod_acc_mirror_pine_freshener', 'Pine Air Freshener Charm', 0.30, 0.06, 0.62),
  mkPart('mod_acc_mirror_fuzzy_dice', 'Retro Fuzzy Dice Charm', 0.46, 0.26, 0.56),
  mkPart('mod_acc_dash_phone_mount', 'Dash Phone Mount', 0.28, 0.22, 0.58),
  mkPart('mod_acc_dash_bobblehead', 'Cozy Dash Bobblehead', 0.24, 0.24, 0.44),
  mkPart('mod_acc_subwoofer_box', 'Dual Subwoofer & Amp Box', 2.70, 1.18, 1.34),
  mkPart('mod_acc_cb_antenna', 'Medium CB Coil Antenna', 0.16, 0.16, 4.00),
  mkPart('mod_antenna_whip_thin', 'Thin 8 ft Flexible Whip Antenna', 0.14, 0.14, 5.10),
  mkPart('mod_antenna_stubby_thick', 'Thick Billet Stubby Antenna', 0.18, 0.18, 1.38),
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
  ...PHASE12_FUEL_PROPS,
  ...PHASE12_INTERIOR_BATCH_B,
  ...PHASE12_COCKPIT_BATCH_C,
  ...PHASE12_UNDERBODY_BATCH_A,
  ...PHASE12_EXTERIOR_LIGHTS_BATCH_DE,
];
