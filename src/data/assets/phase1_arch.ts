import type { InteractiveAssetSpec } from './types';

const DEG = Math.PI / 180;

export const arch_wall_straight_4: InteractiveAssetSpec = {
  id: 'arch_wall_straight_4',
  name: 'Straight Modular Wall (4 ft)',
  phase: 'arch',
  modelUrl: '/models/arch/arch_wall_straight_4.glb',
  footprintFt: [4.0, 0.5],
  heightFt: 8.0,
  parts: [],
  sockets: [],
  colliders: [
    { center: [0, 4.0, 0], size: [4.0, 8.0, 0.5] },
  ],
};

export const arch_door_frame_entry: InteractiveAssetSpec = {
  id: 'arch_door_frame_entry',
  name: 'Enterable Entry Door Frame',
  phase: 'arch',
  modelUrl: '/models/arch/arch_door_frame_entry.glb',
  footprintFt: [4.0, 0.6],
  heightFt: 8.0,
  enterable: true,
  parts: [
    {
      nodeName: 'Door_Leaf',
      label: 'Open / Close Door',
      motion: 'hinge',
      axis: 'y',
      openValue: -95 * DEG,
    },
    {
      nodeName: 'Door_Handle',
      label: 'Turn Handle',
      motion: 'hinge',
      axis: 'z',
      openValue: -25 * DEG,
    },
  ],
  sockets: [
    { nodeName: 'Socket_StandUse_Out', kind: 'stand_use', localPos: [0, 0, 1.6], yaw: 0 },
    { nodeName: 'Socket_StandUse_In', kind: 'stand_use', localPos: [0, 0, -1.6], yaw: Math.PI },
  ],
  colliders: [
    { center: [-1.8, 4.0, 0], size: [0.4, 8.0, 0.5] },
    { center: [1.8, 4.0, 0], size: [0.4, 8.0, 0.5] },
    { center: [0.0, 7.45, 0], size: [3.2, 1.1, 0.5] },
  ],
};

export const arch_window_casement: InteractiveAssetSpec = {
  id: 'arch_window_casement',
  name: 'Operable Casement Window',
  phase: 'arch',
  modelUrl: '/models/arch/arch_window_casement.glb',
  footprintFt: [4.0, 0.6],
  heightFt: 8.0,
  parts: [
    {
      nodeName: 'Window_Sash_L',
      label: 'Open / Close Left Window',
      motion: 'hinge',
      axis: 'y',
      openValue: -85 * DEG,
    },
    {
      nodeName: 'Window_Sash_R',
      label: 'Open / Close Right Window',
      motion: 'hinge',
      axis: 'y',
      openValue: 85 * DEG,
    },
  ],
  sockets: [
    { nodeName: 'Socket_ItemPlace_01', kind: 'item_place', localPos: [0, 2.7, -0.22] },
  ],
  colliders: [
    { center: [0.0, 1.3, 0], size: [4.0, 2.6, 0.5] },
    { center: [0.0, 7.1, 0], size: [4.0, 1.8, 0.5] },
    { center: [-1.7, 4.4, 0], size: [0.6, 3.6, 0.5] },
    { center: [1.7, 4.4, 0], size: [0.6, 3.6, 0.5] },
  ],
};

export const arch_wall_corner_l: InteractiveAssetSpec = {
  id: 'arch_wall_corner_l',
  name: 'L-Corner Modular Wall',
  phase: 'arch',
  modelUrl: '/models/arch/arch_wall_corner_l.glb',
  footprintFt: [1.0, 1.0],
  heightFt: 8.0,
  parts: [],
  sockets: [],
  colliders: [
    { center: [0.0, 4.0, -0.25], size: [1.0, 8.0, 0.5] },
    { center: [-0.25, 4.0, 0.25], size: [0.5, 8.0, 0.5] },
  ],
};

export const arch_wall_tee: InteractiveAssetSpec = {
  id: 'arch_wall_tee',
  name: 'T-Junction Modular Wall',
  phase: 'arch',
  modelUrl: '/models/arch/arch_wall_tee.glb',
  footprintFt: [4.0, 1.0],
  heightFt: 8.0,
  parts: [],
  sockets: [],
  colliders: [
    { center: [0.0, 4.0, -0.25], size: [4.0, 8.0, 0.5] },
    { center: [0.0, 4.0, 0.25], size: [0.5, 8.0, 0.5] },
  ],
};

export const arch_window_sash: InteractiveAssetSpec = {
  id: 'arch_window_sash',
  name: 'Sliding Sash Window',
  phase: 'arch',
  modelUrl: '/models/arch/arch_window_sash.glb',
  footprintFt: [4.0, 0.6],
  heightFt: 8.0,
  parts: [
    { nodeName: 'Window_Sliding', label: 'Slide Window', motion: 'slide', axis: 'y', openValue: 1.75 },
  ],
  sockets: [
    { nodeName: 'Socket_ItemPlace_01', kind: 'item_place', localPos: [0, 2.7, -0.22] },
  ],
  colliders: [
    { center: [0.0, 1.3, 0], size: [4.0, 2.6, 0.5] },
    { center: [0.0, 7.1, 0], size: [4.0, 1.8, 0.5] },
    { center: [-1.7, 4.4, 0], size: [0.6, 3.6, 0.5] },
    { center: [1.7, 4.4, 0], size: [0.6, 3.6, 0.5] },
  ],
};

export const arch_floor_tile_4x4: InteractiveAssetSpec = {
  id: 'arch_floor_tile_4x4',
  name: 'Oak Floor Tile (4×4 ft)',
  phase: 'arch',
  modelUrl: '/models/arch/arch_floor_tile_4x4.glb',
  footprintFt: [4.0, 4.0],
  heightFt: 0.065,
  parts: [],
  sockets: [],
  colliders: [],
};

export const arch_staircase_straight: InteractiveAssetSpec = {
  id: 'arch_staircase_straight',
  name: 'Straight Oak Staircase',
  phase: 'arch',
  modelUrl: '/models/arch/arch_staircase_straight.glb',
  footprintFt: [3.5, 9.0],
  heightFt: 8.0,
  enterable: true,
  parts: [],
  sockets: [],
  colliders: [],
};

export const arch_roof_gable_cutaway: InteractiveAssetSpec = {
  id: 'arch_roof_gable_cutaway',
  name: 'Cutaway Gable Roof',
  phase: 'arch',
  modelUrl: '/models/arch/arch_roof_gable_cutaway.glb',
  footprintFt: [8.0, 6.0],
  heightFt: 4.5,
  parts: [
    { nodeName: 'Roof_Cutaway_Group', label: 'Toggle Roof', motion: 'visibility' },
  ],
  sockets: [],
  colliders: [],
};

export const arch_porch_deck_4x4: InteractiveAssetSpec = {
  id: 'arch_porch_deck_4x4',
  name: 'Cedar Porch Deck (4×4 ft)',
  phase: 'arch',
  modelUrl: '/models/arch/arch_porch_deck_4x4.glb',
  footprintFt: [4.0, 4.0],
  heightFt: 0.5,
  parts: [],
  sockets: [],
  colliders: [],
};

export const arch_trim_foundation_4: InteractiveAssetSpec = {
  id: 'arch_trim_foundation_4',
  name: 'Stone Foundation Trim (4 ft)',
  phase: 'arch',
  modelUrl: '/models/arch/arch_trim_foundation_4.glb',
  footprintFt: [4.0, 0.6],
  heightFt: 0.5,
  parts: [],
  sockets: [],
  colliders: [
    { center: [0, 0.25, 0], size: [4.0, 0.5, 0.6] },
  ],
};

export const arch_beam_vertical_post: InteractiveAssetSpec = {
  id: 'arch_beam_vertical_post',
  name: 'Timber Structural Post / Pilaster',
  phase: 'arch',
  modelUrl: '/models/arch/arch_beam_vertical_post.glb',
  footprintFt: [0.45, 0.45],
  heightFt: 8.0,
  parts: [],
  sockets: [],
  colliders: [
    { center: [0, 4.0, 0], size: [0.45, 8.0, 0.45] },
  ],
};

export const arch_beam_horizontal_4: InteractiveAssetSpec = {
  id: 'arch_beam_horizontal_4',
  name: 'Overhead Timber Beam (4 ft)',
  phase: 'arch',
  modelUrl: '/models/arch/arch_beam_horizontal_4.glb',
  footprintFt: [4.0, 0.46],
  heightFt: 0.55,
  parts: [],
  sockets: [],
  colliders: [],
};

export const arch_trim_wainscot_4: InteractiveAssetSpec = {
  id: 'arch_trim_wainscot_4',
  name: 'Oak Wainscot Wall Trim (4 ft)',
  phase: 'arch',
  modelUrl: '/models/arch/arch_trim_wainscot_4.glb',
  footprintFt: [4.0, 0.16],
  heightFt: 3.2,
  parts: [],
  sockets: [],
  colliders: [],
};

export const arch_door_modular: InteractiveAssetSpec = {
  id: 'arch_door_modular',
  name: 'Modular Entry Door Frame (Customizable)',
  phase: 'arch',
  modelUrl: '/models/structural/arch_door_modular.glb',
  footprintFt: [4.0, 0.6],
  heightFt: 8.0,
  enterable: true,
  parts: [
    { nodeName: 'Socket_Door_Leaf', label: 'Open / Close Custom Door', motion: 'hinge', axis: 'y', openValue: -95 * DEG },
  ],
  sockets: [],
  colliders: [
    { center: [-1.8, 4.0, 0], size: [0.4, 8.0, 0.5] },
    { center: [1.8, 4.0, 0], size: [0.4, 8.0, 0.5] },
  ],
};

export const arch_garage_door_classic: InteractiveAssetSpec = {
  id: 'arch_garage_door_classic',
  name: 'Classic Sectional Garage Door (10 ft)',
  phase: 'arch',
  modelUrl: '/models/structural/arch_garage_door_classic.glb',
  footprintFt: [10.0, 0.6],
  heightFt: 8.5,
  enterable: true,
  parts: [
    { nodeName: 'Garage_Door_Panel', label: 'Open / Close Garage Door', motion: 'slide', axis: 'y', openValue: 6.4 },
  ],
  sockets: [],
  colliders: [
    { center: [-4.65, 4.25, 0], size: [0.7, 8.5, 0.56] },
    { center: [4.65, 4.25, 0], size: [0.7, 8.5, 0.56] },
  ],
};

export const arch_garage_door_carriage: InteractiveAssetSpec = {
  id: 'arch_garage_door_carriage',
  name: 'Carriage Barn Garage Door (10 ft)',
  phase: 'arch',
  modelUrl: '/models/structural/arch_garage_door_carriage.glb',
  footprintFt: [10.0, 0.6],
  heightFt: 8.5,
  enterable: true,
  parts: [
    { nodeName: 'Garage_Door_Panel', label: 'Open / Close Carriage Garage', motion: 'slide', axis: 'y', openValue: 6.4 },
  ],
  sockets: [],
  colliders: [
    { center: [-4.65, 4.25, 0], size: [0.7, 8.5, 0.56] },
    { center: [4.65, 4.25, 0], size: [0.7, 8.5, 0.56] },
  ],
};

export const arch_garage_door_modern_glass: InteractiveAssetSpec = {
  id: 'arch_garage_door_modern_glass',
  name: 'Modern Full-View Glass Garage Door (10 ft)',
  phase: 'arch',
  modelUrl: '/models/structural/arch_garage_door_modern_glass.glb',
  footprintFt: [10.0, 0.6],
  heightFt: 8.5,
  enterable: true,
  parts: [
    { nodeName: 'Garage_Door_Panel', label: 'Open / Close Glass Garage', motion: 'slide', axis: 'y', openValue: 6.4 },
  ],
  sockets: [],
  colliders: [
    { center: [-4.65, 4.25, 0], size: [0.7, 8.5, 0.56] },
    { center: [4.65, 4.25, 0], size: [0.7, 8.5, 0.56] },
  ],
};

export const arch_garage_door_roll: InteractiveAssetSpec = {
  id: 'arch_garage_door_roll',
  name: 'Industrial Roll-Up Garage Door (10 ft)',
  phase: 'arch',
  modelUrl: '/models/structural/arch_garage_door_roll.glb',
  footprintFt: [10.0, 0.6],
  heightFt: 8.5,
  enterable: true,
  parts: [
    { nodeName: 'Garage_Door_Panel', label: 'Open / Close Roll-Up Garage', motion: 'slide', axis: 'y', openValue: 6.4 },
  ],
  sockets: [],
  colliders: [
    { center: [-4.65, 4.25, 0], size: [0.7, 8.5, 0.56] },
    { center: [4.65, 4.25, 0], size: [0.7, 8.5, 0.56] },
  ],
};

export const arch_garage_switch_wall: InteractiveAssetSpec = {
  id: 'arch_garage_switch_wall',
  name: 'Garage Wall Power Switch',
  phase: 'arch',
  modelUrl: '/models/structural/arch_garage_switch_wall.glb',
  footprintFt: [0.42, 0.14],
  heightFt: 0.68,
  parts: [
    { nodeName: 'Switch_LED_Emissive', label: 'Toggle Garage Power Switch', motion: 'emissive', emissiveOnIntensity: 2.2 },
  ],
  sockets: [],
  colliders: [],
};

/** Phase 1: Modular enterable architecture (walls, doors, garage doors, windows, stairs, roofs, porches, beams & trim). */
export const PHASE1_ARCH_ASSETS: readonly InteractiveAssetSpec[] = [
  arch_wall_straight_4,
  arch_door_frame_entry,
  arch_door_modular,
  arch_garage_door_classic,
  arch_garage_door_carriage,
  arch_garage_door_modern_glass,
  arch_garage_door_roll,
  arch_garage_switch_wall,
  arch_window_casement,
  arch_wall_corner_l,
  arch_wall_tee,
  arch_window_sash,
  arch_floor_tile_4x4,
  arch_staircase_straight,
  arch_roof_gable_cutaway,
  arch_porch_deck_4x4,
  arch_trim_foundation_4,
  arch_beam_vertical_post,
  arch_beam_horizontal_4,
  arch_trim_wainscot_4,
];
