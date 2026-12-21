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
  mkPart('mod_wheel_steelie_work', 'Heavy Work Steel Wheel (A/T)', 0.98, 2.64, 2.64),
  mkPart('mod_wheel_classic_mesh', 'Classic Open-Mesh Wheel', 0.90, 2.48, 2.48),
  mkPart('mod_wheel_mud_beadlock', '37" Mud-Terrain Beadlock Wheel', 1.14, 2.88, 2.88),
  mkPart('mod_wheel_sport_split_y', 'Sport Split-Y Open Alloy Wheel', 0.98, 2.48, 2.48),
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
