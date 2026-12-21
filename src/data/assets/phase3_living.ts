import type { InteractiveAssetSpec } from './types';

export const liv_sofa_loveseat: InteractiveAssetSpec = {
  id: 'liv_sofa_loveseat',
  name: 'Cozy Terracotta Loveseat',
  phase: 'living',
  modelUrl: '/models/living/liv_sofa_loveseat.glb',
  footprintFt: [5.5, 2.8],
  heightFt: 2.8,
  parts: [],
  sockets: [
    { nodeName: 'Socket_Seat_01', kind: 'seat', localPos: [-1.06, 1.55, 0.35], yaw: 0 },
    { nodeName: 'Socket_Seat_02', kind: 'seat', localPos: [1.06, 1.55, 0.35], yaw: 0 },
  ],
  colliders: [
    { center: [0.0, 1.4, 0.0], size: [5.5, 2.8, 2.8] },
  ],
};

export const liv_fireplace_hearth: InteractiveAssetSpec = {
  id: 'liv_fireplace_hearth',
  name: 'Stone Hearth Fireplace',
  phase: 'living',
  modelUrl: '/models/living/liv_fireplace_hearth.glb',
  footprintFt: [4.5, 2.0],
  heightFt: 8.0,
  parts: [
    {
      nodeName: 'Fire_Emissive_Toggle',
      label: 'Light / Extinguish Fireplace',
      motion: 'emissive',
      emissiveOnIntensity: 2.5,
    },
  ],
  sockets: [
    { nodeName: 'Fire_Light_Socket', kind: 'fire', localPos: [0, 1.3, -0.1] },
    { nodeName: 'Socket_StandUse', kind: 'stand_use', localPos: [0, 0, 2.0], yaw: Math.PI },
    { nodeName: 'Socket_ItemPlace_01', kind: 'item_place', localPos: [-1.15, 4.32, -0.05] },
    { nodeName: 'Socket_ItemPlace_02', kind: 'item_place', localPos: [1.15, 4.32, -0.05] },
  ],
  colliders: [
    { center: [0.0, 4.0, 0.0], size: [4.5, 8.0, 2.0] },
  ],
};

export const liv_lamp_table: InteractiveAssetSpec = {
  id: 'liv_lamp_table',
  name: 'Ceramic Table Lamp',
  phase: 'living',
  modelUrl: '/models/living/liv_lamp_table.glb',
  footprintFt: [0.9, 0.9],
  heightFt: 1.6,
  parts: [
    {
      nodeName: 'Lamp_Bulb_Emissive',
      label: 'Turn Lamp On / Off',
      motion: 'emissive',
      emissiveOnIntensity: 2.0,
    },
  ],
  sockets: [],
  colliders: [],
};

const DEG = Math.PI / 180;

export const liv_armchair_cozy: InteractiveAssetSpec = {
  id: 'liv_armchair_cozy',
  name: 'Sage Cozy Armchair',
  phase: 'living',
  modelUrl: '/models/living/liv_armchair_cozy.glb',
  footprintFt: [2.8, 2.8],
  heightFt: 2.9,
  parts: [],
  sockets: [
    { nodeName: 'Socket_Seat_01', kind: 'seat', localPos: [0, 1.55, 0.32], yaw: 0 },
  ],
  colliders: [{ center: [0, 1.45, 0], size: [2.8, 2.9, 2.8] }],
};

export const liv_table_coffee: InteractiveAssetSpec = {
  id: 'liv_table_coffee',
  name: 'Oak Coffee Table',
  phase: 'living',
  modelUrl: '/models/living/liv_table_coffee.glb',
  footprintFt: [3.5, 2.0],
  heightFt: 1.4,
  parts: [
    { nodeName: 'Drawer_01', label: 'Open / Close Drawer', motion: 'slide', axis: 'z', openValue: 0.75 },
  ],
  sockets: [
    { nodeName: 'Socket_ItemPlace_01', kind: 'item_place', localPos: [-0.8, 1.4, 0] },
    { nodeName: 'Socket_ItemPlace_02', kind: 'item_place', localPos: [0.8, 1.4, 0] },
  ],
  colliders: [{ center: [0, 0.7, 0], size: [3.5, 1.4, 2.0] }],
};

export const liv_bookshelf_tall: InteractiveAssetSpec = {
  id: 'liv_bookshelf_tall',
  name: 'Tall Oak Bookshelf',
  phase: 'living',
  modelUrl: '/models/living/liv_bookshelf_tall.glb',
  footprintFt: [3.0, 1.1],
  heightFt: 6.5,
  parts: [],
  sockets: [
    { nodeName: 'Socket_ItemPlace_01', kind: 'item_place', localPos: [0, 0.32, 0] },
    { nodeName: 'Socket_ItemPlace_02', kind: 'item_place', localPos: [0, 1.72, 0] },
    { nodeName: 'Socket_ItemPlace_03', kind: 'item_place', localPos: [0, 3.12, 0] },
    { nodeName: 'Socket_ItemPlace_04', kind: 'item_place', localPos: [0, 4.52, 0] },
  ],
  colliders: [{ center: [0, 3.25, 0], size: [3.0, 6.5, 1.1] }],
};

export const liv_desk_study: InteractiveAssetSpec = {
  id: 'liv_desk_study',
  name: 'Oak Study Desk',
  phase: 'living',
  modelUrl: '/models/living/liv_desk_study.glb',
  footprintFt: [4.0, 2.0],
  heightFt: 2.5,
  parts: [
    { nodeName: 'Drawer_01', label: 'Open Left Drawer', motion: 'slide', axis: 'z', openValue: 0.9 },
    { nodeName: 'Drawer_02', label: 'Open Right Drawer', motion: 'slide', axis: 'z', openValue: 0.9 },
  ],
  sockets: [
    { nodeName: 'Socket_ItemPlace_01', kind: 'item_place', localPos: [-1.0, 2.5, 0] },
    { nodeName: 'Socket_ItemPlace_02', kind: 'item_place', localPos: [1.0, 2.5, 0] },
  ],
  colliders: [{ center: [0, 1.25, 0], size: [4.0, 2.5, 2.0] }],
};

export const liv_lamp_floor: InteractiveAssetSpec = {
  id: 'liv_lamp_floor',
  name: 'Brass Floor Lamp',
  phase: 'living',
  modelUrl: '/models/living/liv_lamp_floor.glb',
  footprintFt: [1.2, 1.2],
  heightFt: 5.2,
  parts: [
    { nodeName: 'Lamp_Bulb_Emissive', label: 'Turn Floor Lamp On / Off', motion: 'emissive', emissiveOnIntensity: 2.2 },
  ],
  sockets: [],
  colliders: [{ center: [0, 2.6, 0], size: [1.2, 5.2, 1.2] }],
};

export const liv_switch_wall: InteractiveAssetSpec = {
  id: 'liv_switch_wall',
  name: 'Wall Light Switch',
  phase: 'living',
  modelUrl: '/models/living/liv_switch_wall.glb',
  footprintFt: [0.25, 0.1],
  heightFt: 0.4,
  parts: [
    { nodeName: 'Switch_Toggle', label: 'Flip Light Switch', motion: 'hinge', axis: 'x', openValue: 25 * DEG },
  ],
  sockets: [],
  colliders: [],
};

export const liv_frame_art: InteractiveAssetSpec = {
  id: 'liv_frame_art',
  name: 'Framed Wall Art',
  phase: 'living',
  modelUrl: '/models/living/liv_frame_art.glb',
  footprintFt: [2.0, 0.12],
  heightFt: 1.5,
  parts: [],
  sockets: [],
  colliders: [],
};

export const liv_rug_woven_6x4: InteractiveAssetSpec = {
  id: 'liv_rug_woven_6x4',
  name: 'Woven Area Rug (6×4 ft)',
  phase: 'living',
  modelUrl: '/models/living/liv_rug_woven_6x4.glb',
  footprintFt: [6.0, 4.0],
  heightFt: 0.04,
  parts: [],
  sockets: [],
  colliders: [],
};

export const furn_office_chair_mod: InteractiveAssetSpec = {
  id: 'furn_office_chair_mod',
  name: 'Modular Office Chair (Wheels/Arms/Fabric)',
  phase: 'living',
  modelUrl: '/models/structural/furn_office_chair_mod.glb',
  footprintFt: [2.0, 2.0],
  heightFt: 3.3,
  parts: [],
  sockets: [{ nodeName: 'Socket_Seat_01', kind: 'seat', localPos: [0, 1.65, 0.05], yaw: 0 }],
  colliders: [{ center: [0, 1.6, 0], size: [1.9, 3.2, 1.9] }],
};

export const furn_rocking_chair_mod: InteractiveAssetSpec = {
  id: 'furn_rocking_chair_mod',
  name: 'Modular Rocking Chair (Runners/Back/Fabric)',
  phase: 'living',
  modelUrl: '/models/structural/furn_rocking_chair_mod.glb',
  footprintFt: [2.0, 2.4],
  heightFt: 3.4,
  parts: [],
  sockets: [{ nodeName: 'Socket_Seat_01', kind: 'seat', localPos: [0, 1.76, 0.05], yaw: 0 }],
  colliders: [{ center: [0, 1.7, 0], size: [2.0, 3.4, 2.4] }],
};

export const furn_storage_chest_mod: InteractiveAssetSpec = {
  id: 'furn_storage_chest_mod',
  name: 'Modular Storage Chest (Lid/Hardware/Tray)',
  phase: 'living',
  modelUrl: '/models/structural/furn_storage_chest_mod.glb',
  footprintFt: [3.3, 1.8],
  heightFt: 1.8,
  parts: [
    { nodeName: 'Socket_Chest_Lid', label: 'Open / Close Chest Lid', motion: 'hinge', axis: 'x', openValue: -85 * (Math.PI / 180) },
  ],
  sockets: [],
  colliders: [{ center: [0, 0.9, 0], size: [3.3, 1.8, 1.8] }],
};

/** Phase 3: Living room & study (sofa, armchair, modular chairs, chest, coffee table, fireplace, lamps, switches). */
export const PHASE3_LIVING_ASSETS: readonly InteractiveAssetSpec[] = [
  furn_office_chair_mod,
  furn_rocking_chair_mod,
  furn_storage_chest_mod,
  liv_sofa_loveseat,
  liv_fireplace_hearth,
  liv_lamp_table,
  liv_armchair_cozy,
  liv_table_coffee,
  liv_bookshelf_tall,
  liv_desk_study,
  liv_lamp_floor,
  liv_switch_wall,
  liv_frame_art,
  liv_rug_woven_6x4,
];
