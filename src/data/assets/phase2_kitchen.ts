import type { InteractiveAssetSpec } from './types';

const DEG = Math.PI / 180;

export const kit_cabinet_base_2: InteractiveAssetSpec = {
  id: 'kit_cabinet_base_2',
  name: 'Base Kitchen Cabinet (2 ft)',
  phase: 'kitchen',
  modelUrl: '/models/kitchen/kit_cabinet_base_2.glb',
  footprintFt: [2.0, 2.0],
  heightFt: 3.0,
  parts: [
    {
      nodeName: 'Drawer_01',
      label: 'Open / Close Drawer',
      motion: 'slide',
      axis: 'z',
      openValue: 1.15,
    },
    {
      nodeName: 'Cabinet_Door_L',
      label: 'Open / Close Cabinet',
      motion: 'hinge',
      axis: 'y',
      openValue: -95 * DEG,
    },
  ],
  sockets: [
    { nodeName: 'Socket_StandUse', kind: 'stand_use', localPos: [0, 0, 2.0], yaw: Math.PI },
    { nodeName: 'Socket_ItemPlace_01', kind: 'item_place', localPos: [0, 3.0, 0] },
  ],
  colliders: [
    { center: [0.0, 1.5, 0.0], size: [2.0, 3.0, 2.0] },
  ],
};

export const kit_stove_oven_2_5: InteractiveAssetSpec = {
  id: 'kit_stove_oven_2_5',
  name: 'Cozy Stove & Oven Range (2.5 ft)',
  phase: 'kitchen',
  modelUrl: '/models/kitchen/kit_stove_oven_2_5.glb',
  footprintFt: [2.5, 2.1],
  heightFt: 3.6,
  parts: [
    {
      nodeName: 'Oven_Door',
      label: 'Open / Close Oven',
      motion: 'hinge',
      axis: 'x',
      openValue: 85 * DEG,
    },
    { nodeName: 'Stove_Burner_01', label: 'Toggle Front-Left Burner', motion: 'emissive', emissiveOnIntensity: 1.8 },
    { nodeName: 'Stove_Burner_02', label: 'Toggle Front-Right Burner', motion: 'emissive', emissiveOnIntensity: 1.8 },
    { nodeName: 'Stove_Burner_03', label: 'Toggle Back-Left Burner', motion: 'emissive', emissiveOnIntensity: 1.8 },
    { nodeName: 'Stove_Burner_04', label: 'Toggle Back-Right Burner', motion: 'emissive', emissiveOnIntensity: 1.8 },
  ],
  sockets: [
    { nodeName: 'Socket_StandUse', kind: 'stand_use', localPos: [0, 0, 2.2], yaw: Math.PI },
    { nodeName: 'Socket_ItemPlace_01', kind: 'item_place', localPos: [-0.6, 3.1, 0.45] },
    { nodeName: 'Socket_ItemPlace_02', kind: 'item_place', localPos: [0.6, 3.1, 0.45] },
    { nodeName: 'Socket_ItemPlace_03', kind: 'item_place', localPos: [-0.6, 3.1, -0.35] },
    { nodeName: 'Socket_ItemPlace_04', kind: 'item_place', localPos: [0.6, 3.1, -0.35] },
  ],
  colliders: [
    { center: [0.0, 1.8, 0.0], size: [2.5, 3.6, 2.1] },
  ],
};

export const kit_fridge_retro_2_5: InteractiveAssetSpec = {
  id: 'kit_fridge_retro_2_5',
  name: 'Retro Mint Fridge & Freezer (2.5 ft)',
  phase: 'kitchen',
  modelUrl: '/models/kitchen/kit_fridge_retro_2_5.glb',
  footprintFt: [2.5, 2.2],
  heightFt: 6.0,
  parts: [
    {
      nodeName: 'Fridge_Door_Top',
      label: 'Open / Close Freezer',
      motion: 'hinge',
      axis: 'y',
      openValue: -100 * DEG,
    },
    {
      nodeName: 'Fridge_Door_Bottom',
      label: 'Open / Close Fridge',
      motion: 'hinge',
      axis: 'y',
      openValue: -100 * DEG,
    },
  ],
  sockets: [
    { nodeName: 'Socket_StandUse', kind: 'stand_use', localPos: [0, 0, 2.2], yaw: Math.PI },
    { nodeName: 'Socket_ItemPlace_01', kind: 'item_place', localPos: [0, 1.85, 0] },
    { nodeName: 'Socket_ItemPlace_02', kind: 'item_place', localPos: [0, 3.15, 0] },
    { nodeName: 'Socket_ItemPlace_03', kind: 'item_place', localPos: [0, 4.65, 0] },
  ],
  colliders: [
    { center: [0.0, 3.0, 0.0], size: [2.5, 6.0, 2.2] },
  ],
};

export const kit_cabinet_upper_2: InteractiveAssetSpec = {
  id: 'kit_cabinet_upper_2',
  name: 'Upper Wall Cabinet (2 ft)',
  phase: 'kitchen',
  modelUrl: '/models/kitchen/kit_cabinet_upper_2.glb',
  footprintFt: [2.0, 1.1],
  heightFt: 2.5,
  parts: [
    { nodeName: 'Cabinet_Door_L', label: 'Open Left Door', motion: 'hinge', axis: 'y', openValue: -95 * DEG },
    { nodeName: 'Cabinet_Door_R', label: 'Open Right Door', motion: 'hinge', axis: 'y', openValue: 95 * DEG },
  ],
  sockets: [
    { nodeName: 'Socket_ItemPlace_01', kind: 'item_place', localPos: [-0.45, 1.25, 0] },
    { nodeName: 'Socket_ItemPlace_02', kind: 'item_place', localPos: [0.45, 1.25, 0] },
  ],
  colliders: [],
};

export const kit_counter_sink_3: InteractiveAssetSpec = {
  id: 'kit_counter_sink_3',
  name: 'Kitchen Sink Counter (3 ft)',
  phase: 'kitchen',
  modelUrl: '/models/kitchen/kit_counter_sink_3.glb',
  footprintFt: [3.0, 2.0],
  heightFt: 3.6,
  parts: [
    { nodeName: 'Cabinet_Door_L', label: 'Open Left Door', motion: 'hinge', axis: 'y', openValue: -95 * DEG },
    { nodeName: 'Cabinet_Door_R', label: 'Open Right Door', motion: 'hinge', axis: 'y', openValue: 95 * DEG },
    { nodeName: 'Faucet_Handle', label: 'Turn Faucet On / Off', motion: 'hinge', axis: 'z', openValue: 35 * DEG },
  ],
  sockets: [
    { nodeName: 'Faucet_Water_Socket', kind: 'water', localPos: [0, 3.42, -0.16] },
    { nodeName: 'Socket_StandUse', kind: 'stand_use', localPos: [0, 0, 2.0], yaw: Math.PI },
    { nodeName: 'Socket_ItemPlace_01', kind: 'item_place', localPos: [1.1, 3.0, 0] },
  ],
  colliders: [
    { center: [0, 1.5, 0], size: [3.0, 3.0, 2.0] },
  ],
};

export const kit_table_dining_4: InteractiveAssetSpec = {
  id: 'kit_table_dining_4',
  name: 'Oak Dining Table (4-Seat)',
  phase: 'kitchen',
  modelUrl: '/models/kitchen/kit_table_dining_4.glb',
  footprintFt: [5.0, 3.0],
  heightFt: 2.5,
  parts: [],
  sockets: [
    { nodeName: 'Socket_ItemPlace_01', kind: 'item_place', localPos: [-1.2, 2.5, 0.6] },
    { nodeName: 'Socket_ItemPlace_02', kind: 'item_place', localPos: [1.2, 2.5, 0.6] },
    { nodeName: 'Socket_ItemPlace_03', kind: 'item_place', localPos: [-1.2, 2.5, -0.6] },
    { nodeName: 'Socket_ItemPlace_04', kind: 'item_place', localPos: [1.2, 2.5, -0.6] },
  ],
  colliders: [
    { center: [0, 1.25, 0], size: [5.0, 2.5, 3.0] },
  ],
};

export const kit_chair_dining: InteractiveAssetSpec = {
  id: 'kit_chair_dining',
  name: 'Oak Dining Chair',
  phase: 'kitchen',
  modelUrl: '/models/kitchen/kit_chair_dining.glb',
  footprintFt: [1.5, 1.6],
  heightFt: 2.9,
  parts: [],
  sockets: [
    { nodeName: 'Socket_Seat_01', kind: 'seat', localPos: [0, 1.5, 0], yaw: 0 },
  ],
  colliders: [
    { center: [0, 1.45, 0], size: [1.5, 2.9, 1.6] },
  ],
};

export const cab_carcass_base_2: InteractiveAssetSpec = {
  id: 'cab_carcass_base_2',
  name: 'Modular Base Cabinet Box (Doorless)',
  phase: 'kitchen',
  modelUrl: '/models/structural/cab_carcass_base_2.glb',
  footprintFt: [2.0, 2.0],
  heightFt: 3.0,
  parts: [
    { nodeName: 'Socket_Door_L', label: 'Open / Close Cabinet Door', motion: 'hinge', axis: 'y', openValue: -95 * DEG },
  ],
  sockets: [
    { nodeName: 'Socket_StandUse', kind: 'stand_use', localPos: [0, 0, 2.0], yaw: Math.PI },
    { nodeName: 'Socket_ItemPlace_01', kind: 'item_place', localPos: [0, 3.0, 0] },
  ],
  colliders: [
    { center: [0, 1.5, 0], size: [2.0, 3.0, 2.0] },
  ],
};

export const cab_carcass_upper_2: InteractiveAssetSpec = {
  id: 'cab_carcass_upper_2',
  name: 'Modular Upper Cabinet Box (Doorless)',
  phase: 'kitchen',
  modelUrl: '/models/structural/cab_carcass_upper_2.glb',
  footprintFt: [2.0, 1.12],
  heightFt: 2.46,
  parts: [
    { nodeName: 'Socket_Door_L', label: 'Open / Close Upper Door', motion: 'hinge', axis: 'y', openValue: -95 * DEG },
  ],
  sockets: [],
  colliders: [],
};

/** Phase 2: Interactive kitchen (cabinets, modular doorless carcasses, sink counter, stove, fridge, dining). */
export const PHASE2_KITCHEN_ASSETS: readonly InteractiveAssetSpec[] = [
  cab_carcass_base_2,
  cab_carcass_upper_2,
  kit_cabinet_base_2,
  kit_stove_oven_2_5,
  kit_fridge_retro_2_5,
  kit_cabinet_upper_2,
  kit_counter_sink_3,
  kit_table_dining_4,
  kit_chair_dining,
];
