import type { InteractiveAssetSpec } from './types';

export const bed_double_cozy: InteractiveAssetSpec = {
  id: 'bed_double_cozy',
  name: 'Cozy Double Bed',
  phase: 'bedroom',
  modelUrl: '/models/bedroom/bed_double_cozy.glb',
  footprintFt: [5.0, 6.5],
  heightFt: 3.5,
  parts: [
    {
      nodeName: 'Blanket_Fold_Toggle',
      label: 'Fold / Unfold Blanket',
      motion: 'visibility',
    },
  ],
  sockets: [
    { nodeName: 'Socket_Lie_01', kind: 'lie', localPos: [-1.1, 1.65, 0.25], yaw: 0 },
    { nodeName: 'Socket_Lie_02', kind: 'lie', localPos: [1.1, 1.65, 0.25], yaw: 0 },
  ],
  colliders: [
    { center: [0.0, 1.0, 0.0], size: [5.0, 2.0, 6.5] },
  ],
};

export const bed_dresser_3drawer: InteractiveAssetSpec = {
  id: 'bed_dresser_3drawer',
  name: '3-Drawer Oak Dresser',
  phase: 'bedroom',
  modelUrl: '/models/bedroom/bed_dresser_3drawer.glb',
  footprintFt: [3.5, 1.6],
  heightFt: 3.0,
  parts: [
    { nodeName: 'Drawer_01', label: 'Open Bottom Drawer', motion: 'slide', axis: 'z', openValue: 0.95 },
    { nodeName: 'Drawer_02', label: 'Open Middle Drawer', motion: 'slide', axis: 'z', openValue: 0.95 },
    { nodeName: 'Drawer_03', label: 'Open Top Drawer', motion: 'slide', axis: 'z', openValue: 0.95 },
  ],
  sockets: [
    { nodeName: 'Socket_StandUse', kind: 'stand_use', localPos: [0, 0, 1.8], yaw: Math.PI },
    { nodeName: 'Socket_ItemPlace_01', kind: 'item_place', localPos: [-0.9, 3.0, 0] },
    { nodeName: 'Socket_ItemPlace_02', kind: 'item_place', localPos: [0.9, 3.0, 0] },
  ],
  colliders: [
    { center: [0.0, 1.5, 0.0], size: [3.5, 3.0, 1.6] },
  ],
};

export const bed_nightstand: InteractiveAssetSpec = {
  id: 'bed_nightstand',
  name: 'Cozy Nightstand',
  phase: 'bedroom',
  modelUrl: '/models/bedroom/bed_nightstand.glb',
  footprintFt: [1.6, 1.5],
  heightFt: 2.0,
  parts: [
    { nodeName: 'Drawer_01', label: 'Open / Close Drawer', motion: 'slide', axis: 'z', openValue: 0.85 },
  ],
  sockets: [
    { nodeName: 'Socket_ItemPlace_01', kind: 'item_place', localPos: [0, 2.0, 0] },
  ],
  colliders: [
    { center: [0.0, 1.0, 0.0], size: [1.6, 2.0, 1.5] },
  ],
};

const DEG = Math.PI / 180;

export const bed_single_cozy: InteractiveAssetSpec = {
  id: 'bed_single_cozy',
  name: 'Cozy Single Bed',
  phase: 'bedroom',
  modelUrl: '/models/bedroom/bed_single_cozy.glb',
  footprintFt: [3.5, 6.5],
  heightFt: 3.2,
  parts: [
    { nodeName: 'Blanket_Fold_Toggle', label: 'Fold / Unfold Blanket', motion: 'visibility' },
  ],
  sockets: [
    { nodeName: 'Socket_Lie_01', kind: 'lie', localPos: [0, 1.65, 0.25], yaw: 0 },
  ],
  colliders: [{ center: [0, 1.0, 0], size: [3.5, 2.0, 6.5] }],
};

export const bed_wardrobe_double: InteractiveAssetSpec = {
  id: 'bed_wardrobe_double',
  name: 'Double Oak Wardrobe',
  phase: 'bedroom',
  modelUrl: '/models/bedroom/bed_wardrobe_double.glb',
  footprintFt: [3.8, 2.0],
  heightFt: 6.5,
  parts: [
    { nodeName: 'Cabinet_Door_L', label: 'Open Left Door', motion: 'hinge', axis: 'y', openValue: -95 * DEG },
    { nodeName: 'Cabinet_Door_R', label: 'Open Right Door', motion: 'hinge', axis: 'y', openValue: 95 * DEG },
  ],
  sockets: [
    { nodeName: 'Socket_StandUse', kind: 'stand_use', localPos: [0, 0, 2.1], yaw: Math.PI },
    { nodeName: 'Socket_ItemPlace_01', kind: 'item_place', localPos: [0, 1.4, 0] },
  ],
  colliders: [{ center: [0, 3.25, 0], size: [3.8, 6.5, 2.0] }],
};

/** Phase 4: Bedroom (beds, dresser, nightstand, wardrobe). */
export const PHASE4_BEDROOM_ASSETS: readonly InteractiveAssetSpec[] = [
  bed_double_cozy,
  bed_dresser_3drawer,
  bed_nightstand,
  bed_single_cozy,
  bed_wardrobe_double,
];
