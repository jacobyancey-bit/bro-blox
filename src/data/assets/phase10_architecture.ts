import type { InteractiveAssetSpec } from './types';

const DEG = Math.PI / 180;

function wallDecorSockets(thick: number, y = 5.0): InteractiveAssetSpec['sockets'] {
  const ht = thick / 2;
  return [
    { nodeName: 'Socket_WallDecor_F_01', kind: 'item_place', localPos: [-1.0, y, ht] },
    { nodeName: 'Socket_WallDecor_F_02', kind: 'item_place', localPos: [1.0, y, ht] },
    { nodeName: 'Socket_WallDecor_B_01', kind: 'item_place', localPos: [-1.0, y, -ht] },
    { nodeName: 'Socket_WallDecor_B_02', kind: 'item_place', localPos: [1.0, y, -ht] },
  ];
}

function windowColliders(
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  width = 4.0,
  thick = 0.5,
  height = 8.0
): InteractiveAssetSpec['colliders'] {
  const jw = width / 2 - x1;
  return [
    { center: [0, y0 / 2, 0], size: [width, y0, thick] },
    { center: [0, y1 + (height - y1) / 2, 0], size: [width, height - y1, thick] },
    { center: [-width / 2 + jw / 2, (y0 + y1) / 2, 0], size: [jw, y1 - y0, thick] },
    { center: [width / 2 - jw / 2, (y0 + y1) / 2, 0], size: [jw, y1 - y0, thick] },
  ];
}

/**
 * Phase 10 Architecture: 10 Modular Wall Profiles + 7 Window Wall Modules.
 * Exported by blender/scripts/phase10_architecture/build_walls_windows.py -> public/models/arch/.
 */
export const PHASE10_ARCHITECTURE_ASSETS: readonly InteractiveAssetSpec[] = [
  // --- Wall Profiles ---
  {
    id: 'base_wall_drywall_flat',
    name: 'Flat Drywall Wall (4 ft)',
    phase: 'arch',
    modelUrl: '/models/arch/base_wall_drywall_flat.glb',
    footprintFt: [4.0, 0.5],
    heightFt: 8.0,
    parts: [],
    sockets: wallDecorSockets(0.5),
    colliders: [{ center: [0, 4.0, 0], size: [4.0, 8.0, 0.5] }],
  },
  {
    id: 'base_wall_shiplap_horiz',
    name: 'Horizontal Shiplap Wall (4 ft)',
    phase: 'arch',
    modelUrl: '/models/arch/base_wall_shiplap_horiz.glb',
    footprintFt: [4.0, 0.5],
    heightFt: 8.0,
    parts: [],
    sockets: wallDecorSockets(0.5),
    colliders: [{ center: [0, 4.0, 0], size: [4.0, 8.0, 0.5] }],
  },
  {
    id: 'base_wall_board_batten',
    name: 'Board & Batten Wall (4 ft)',
    phase: 'arch',
    modelUrl: '/models/arch/base_wall_board_batten.glb',
    footprintFt: [4.0, 0.5],
    heightFt: 8.0,
    parts: [],
    sockets: wallDecorSockets(0.5),
    colliders: [{ center: [0, 4.0, 0], size: [4.0, 8.0, 0.5] }],
  },
  {
    id: 'base_wall_brick_exposed',
    name: 'Exposed Brick Wall (4 ft)',
    phase: 'arch',
    modelUrl: '/models/arch/base_wall_brick_exposed.glb',
    footprintFt: [4.0, 0.6],
    heightFt: 8.0,
    parts: [],
    sockets: wallDecorSockets(0.6),
    colliders: [{ center: [0, 4.0, 0], size: [4.0, 8.0, 0.6] }],
  },
  {
    id: 'base_wall_stone_stacked',
    name: 'Stacked Fieldstone Wall (4 ft)',
    phase: 'arch',
    modelUrl: '/models/arch/base_wall_stone_stacked.glb',
    footprintFt: [4.0, 0.8],
    heightFt: 8.0,
    parts: [],
    sockets: wallDecorSockets(0.8),
    colliders: [{ center: [0, 4.0, 0], size: [4.0, 8.0, 0.8] }],
  },
  {
    id: 'base_wall_half_pony',
    name: 'Half Pony Wall with Oak Cap (4 ft)',
    phase: 'arch',
    modelUrl: '/models/arch/base_wall_half_pony.glb',
    footprintFt: [4.0, 0.5],
    heightFt: 3.62,
    parts: [],
    sockets: [{ nodeName: 'Socket_ItemPlace_01', kind: 'item_place', localPos: [0, 3.62, 0] }],
    colliders: [{ center: [0, 1.81, 0], size: [4.0, 3.62, 0.5] }],
  },
  {
    id: 'base_wall_slat_wood',
    name: 'Acoustic Walnut Slat Wall (4 ft)',
    phase: 'arch',
    modelUrl: '/models/arch/base_wall_slat_wood.glb',
    footprintFt: [4.0, 0.6],
    heightFt: 8.0,
    parts: [],
    sockets: wallDecorSockets(0.6),
    colliders: [{ center: [0, 4.0, 0], size: [4.0, 8.0, 0.6] }],
  },
  {
    id: 'base_wall_arch_opening',
    name: 'Arched Walkthrough Opening (4 ft)',
    phase: 'arch',
    modelUrl: '/models/arch/base_wall_arch_opening.glb',
    footprintFt: [4.0, 0.5],
    heightFt: 8.0,
    enterable: true,
    parts: [],
    sockets: [],
    colliders: [
      { center: [-1.825, 4.0, 0], size: [0.35, 8.0, 0.5] },
      { center: [1.825, 4.0, 0], size: [0.35, 8.0, 0.5] },
      { center: [0, 7.5, 0], size: [3.3, 1.0, 0.5] },
    ],
  },
  {
    id: 'base_wall_corner_post',
    name: 'Architectural Corner Column Post',
    phase: 'arch',
    modelUrl: '/models/arch/base_wall_corner_post.glb',
    footprintFt: [1.0, 1.0],
    heightFt: 8.0,
    parts: [],
    sockets: [],
    colliders: [{ center: [0, 4.0, 0], size: [1.0, 8.0, 1.0] }],
  },
  {
    id: 'base_wall_partition_glass',
    name: 'Steel & Glass Office Partition (4 ft)',
    phase: 'arch',
    modelUrl: '/models/arch/base_wall_partition_glass.glb',
    footprintFt: [4.0, 0.25],
    heightFt: 8.0,
    parts: [],
    sockets: [],
    colliders: [{ center: [0, 4.0, 0], size: [4.0, 8.0, 0.25] }],
  },

  // --- Window Wall Modules ---
  {
    id: 'base_win_single_hung',
    name: 'Single-Hung Sash Window Wall (4 ft)',
    phase: 'arch',
    modelUrl: '/models/arch/base_win_single_hung.glb',
    footprintFt: [4.0, 0.5],
    heightFt: 8.0,
    parts: [
      { nodeName: 'Slide_Sash', label: 'Slide Window Sash', motion: 'slide', axis: 'y', openValue: 1.6 },
    ],
    sockets: [{ nodeName: 'Socket_ItemPlace_01', kind: 'item_place', localPos: [0, 2.6, -0.41] }],
    colliders: windowColliders(-1.4, 1.4, 2.6, 6.2),
  },
  {
    id: 'base_win_casement',
    name: 'Hinged Casement Window Wall (4 ft)',
    phase: 'arch',
    modelUrl: '/models/arch/base_win_casement.glb',
    footprintFt: [4.0, 0.5],
    heightFt: 8.0,
    parts: [
      { nodeName: 'Door_Leaf_Sash', label: 'Open / Close Casement', motion: 'hinge', axis: 'y', openValue: -85 * DEG },
    ],
    sockets: [{ nodeName: 'Socket_ItemPlace_01', kind: 'item_place', localPos: [0, 2.6, -0.41] }],
    colliders: windowColliders(-1.4, 1.4, 2.6, 6.2),
  },
  {
    id: 'base_win_picture_fixed',
    name: 'Fixed Picture Window Wall (4 ft)',
    phase: 'arch',
    modelUrl: '/models/arch/base_win_picture_fixed.glb',
    footprintFt: [4.0, 0.5],
    heightFt: 8.0,
    parts: [],
    sockets: [{ nodeName: 'Socket_ItemPlace_01', kind: 'item_place', localPos: [0, 1.6, -0.41] }],
    colliders: windowColliders(-1.7, 1.7, 1.6, 7.0),
  },
  {
    id: 'base_win_bay_3panel',
    name: '3-Panel Bay Window Seat (8 ft)',
    phase: 'arch',
    modelUrl: '/models/arch/base_win_bay_3panel.glb',
    footprintFt: [8.0, 2.1],
    heightFt: 8.0,
    parts: [],
    sockets: [
      { nodeName: 'Socket_Seat_01', kind: 'seat', localPos: [0, 2.0, 0.5], yaw: Math.PI },
      { nodeName: 'Socket_ItemPlace_01', kind: 'item_place', localPos: [2.2, 2.0, 0.6] },
    ],
    colliders: [
      ...windowColliders(-3.0, 3.0, 2.0, 6.6, 8.0, 0.5, 8.0),
      { center: [0, 0.925, 1.05], size: [6.0, 1.85, 1.6] },
    ],
  },
  {
    id: 'base_win_arched_transom',
    name: 'Arched Transom Window Wall (4 ft)',
    phase: 'arch',
    modelUrl: '/models/arch/base_win_arched_transom.glb',
    footprintFt: [4.0, 0.5],
    heightFt: 8.0,
    parts: [],
    sockets: wallDecorSockets(0.5, 3.6),
    colliders: [{ center: [0, 4.0, 0], size: [4.0, 8.0, 0.5] }],
  },
  {
    id: 'base_win_awning_high',
    name: 'High Awning Window Wall (4 ft)',
    phase: 'arch',
    modelUrl: '/models/arch/base_win_awning_high.glb',
    footprintFt: [4.0, 0.5],
    heightFt: 8.0,
    parts: [
      { nodeName: 'Lid_Hinge_Sash', label: 'Open / Close Awning', motion: 'hinge', axis: 'x', openValue: -45 * DEG },
    ],
    sockets: wallDecorSockets(0.5, 3.2),
    colliders: windowColliders(-1.4, 1.4, 5.0, 6.6),
  },
  {
    id: 'base_win_mullion_grid',
    name: 'Colonial Mullion Grid Window (4 ft)',
    phase: 'arch',
    modelUrl: '/models/arch/base_win_mullion_grid.glb',
    footprintFt: [4.0, 0.5],
    heightFt: 8.0,
    parts: [],
    sockets: [{ nodeName: 'Socket_ItemPlace_01', kind: 'item_place', localPos: [0, 2.6, -0.41] }],
    colliders: windowColliders(-1.4, 1.4, 2.6, 6.2),
  },
];
