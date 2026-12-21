import type { InteractiveAssetSpec } from './types';

const DEG = Math.PI / 180;

export const bath_vanity_sink: InteractiveAssetSpec = {
  id: 'bath_vanity_sink',
  name: 'Sage Vanity & Sink',
  phase: 'bathroom',
  modelUrl: '/models/bathroom/bath_vanity_sink.glb',
  footprintFt: [2.8, 1.8],
  heightFt: 3.2,
  parts: [
    { nodeName: 'Cabinet_Door_L', label: 'Open Left Door', motion: 'hinge', axis: 'y', openValue: -95 * DEG },
    { nodeName: 'Cabinet_Door_R', label: 'Open Right Door', motion: 'hinge', axis: 'y', openValue: 95 * DEG },
    { nodeName: 'Faucet_Handle', label: 'Turn Faucet On / Off', motion: 'hinge', axis: 'z', openValue: 35 * DEG },
  ],
  sockets: [
    { nodeName: 'Faucet_Water_Socket', kind: 'water', localPos: [0, 3.16, -0.14] },
    { nodeName: 'Socket_StandUse', kind: 'stand_use', localPos: [0, 0, 1.9], yaw: Math.PI },
    { nodeName: 'Socket_ItemPlace_01', kind: 'item_place', localPos: [-1.0, 2.84, -0.25] },
  ],
  colliders: [
    { center: [0.0, 1.6, 0.0], size: [2.8, 3.2, 1.8] },
  ],
};

export const bath_tub_clawfoot: InteractiveAssetSpec = {
  id: 'bath_tub_clawfoot',
  name: 'Clawfoot Ceramic Tub',
  phase: 'bathroom',
  modelUrl: '/models/bathroom/bath_tub_clawfoot.glb',
  footprintFt: [5.0, 2.5],
  heightFt: 2.2,
  parts: [
    { nodeName: 'Faucet_Handle', label: 'Fill / Drain Tub', motion: 'hinge', axis: 'y', openValue: 45 * DEG },
    { nodeName: 'Water_Surface_Toggle', label: 'Toggle Bath Water', motion: 'visibility' },
  ],
  sockets: [
    { nodeName: 'Faucet_Water_Socket', kind: 'water', localPos: [-1.92, 2.3, 0] },
    { nodeName: 'Socket_Lie_01', kind: 'lie', localPos: [0, 1.15, 0], yaw: 0 },
  ],
  colliders: [
    { center: [0.0, 1.1, 0.0], size: [5.0, 2.2, 2.5] },
  ],
};

export const bath_toilet_ceramic: InteractiveAssetSpec = {
  id: 'bath_toilet_ceramic',
  name: 'Ceramic Toilet',
  phase: 'bathroom',
  modelUrl: '/models/bathroom/bath_toilet_ceramic.glb',
  footprintFt: [1.6, 2.3],
  heightFt: 2.6,
  parts: [
    { nodeName: 'Toilet_Lid', label: 'Open / Close Lid', motion: 'hinge', axis: 'x', openValue: -95 * DEG },
    { nodeName: 'Flush_Handle', label: 'Flush Toilet', motion: 'hinge', axis: 'z', openValue: 35 * DEG },
  ],
  sockets: [
    { nodeName: 'Socket_Seat_01', kind: 'seat', localPos: [0, 1.45, 0.28], yaw: 0 },
  ],
  colliders: [
    { center: [0.0, 1.3, 0.0], size: [1.6, 2.6, 2.3] },
  ],
};

export const bath_mirror_cabinet: InteractiveAssetSpec = {
  id: 'bath_mirror_cabinet',
  name: 'Mirrored Medicine Cabinet',
  phase: 'bathroom',
  modelUrl: '/models/bathroom/bath_mirror_cabinet.glb',
  footprintFt: [2.4, 0.5],
  heightFt: 2.6,
  parts: [
    { nodeName: 'Cabinet_Door_L', label: 'Open Left Mirror', motion: 'hinge', axis: 'y', openValue: -95 * DEG },
    { nodeName: 'Cabinet_Door_R', label: 'Open Right Mirror', motion: 'hinge', axis: 'y', openValue: 95 * DEG },
  ],
  sockets: [],
  colliders: [],
};

export const bath_towel_rack: InteractiveAssetSpec = {
  id: 'bath_towel_rack',
  name: 'Brass Towel Rack',
  phase: 'bathroom',
  modelUrl: '/models/bathroom/bath_towel_rack.glb',
  footprintFt: [1.8, 0.35],
  heightFt: 0.4,
  parts: [],
  sockets: [],
  colliders: [],
};

export const bath_trim_tile_4: InteractiveAssetSpec = {
  id: 'bath_trim_tile_4',
  name: 'Sage Tile Wall Panel (4 ft)',
  phase: 'bathroom',
  modelUrl: '/models/bathroom/bath_trim_tile_4.glb',
  footprintFt: [4.0, 0.15],
  heightFt: 4.0,
  parts: [],
  sockets: [],
  colliders: [],
};

/** Phase 5: Bathroom (vanity, mirror cabinet, tub, toilet, towel rack, trim). */
export const PHASE5_BATHROOM_ASSETS: readonly InteractiveAssetSpec[] = [
  bath_vanity_sink,
  bath_tub_clawfoot,
  bath_toilet_ceramic,
  bath_mirror_cabinet,
  bath_towel_rack,
  bath_trim_tile_4,
];
