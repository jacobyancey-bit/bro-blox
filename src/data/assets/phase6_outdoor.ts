import type { InteractiveAssetSpec } from './types';

const DEG = Math.PI / 180;

export const ext_gate_picket_3_5: InteractiveAssetSpec = {
  id: 'ext_gate_picket_3_5',
  name: 'Whitewash Picket Gate (3.5 ft)',
  phase: 'outdoor',
  modelUrl: '/models/outdoor/ext_gate_picket_3_5.glb',
  footprintFt: [3.5, 0.25],
  heightFt: 3.0,
  enterable: true,
  parts: [
    {
      nodeName: 'Door_Leaf',
      label: 'Open / Close Gate',
      motion: 'hinge',
      axis: 'y',
      openValue: -95 * DEG,
    },
  ],
  sockets: [
    { nodeName: 'Socket_StandUse', kind: 'stand_use', localPos: [0, 0, 1.6], yaw: Math.PI },
  ],
  colliders: [
    { center: [-1.75, 1.575, 0.0], size: [0.3, 3.15, 0.3] },
    { center: [1.75, 1.575, 0.0], size: [0.3, 3.15, 0.3] },
  ],
};

export const ext_bench_park: InteractiveAssetSpec = {
  id: 'ext_bench_park',
  name: 'Cedar & Iron Park Bench',
  phase: 'outdoor',
  modelUrl: '/models/outdoor/ext_bench_park.glb',
  footprintFt: [4.5, 2.0],
  heightFt: 2.8,
  parts: [],
  sockets: [
    { nodeName: 'Socket_Seat_01', kind: 'seat', localPos: [-1.05, 1.5, 0.05], yaw: 0 },
    { nodeName: 'Socket_Seat_02', kind: 'seat', localPos: [1.05, 1.5, 0.05], yaw: 0 },
  ],
  colliders: [
    { center: [0.0, 1.4, 0.0], size: [4.5, 2.8, 2.0] },
  ],
};

export const ext_mailbox_post: InteractiveAssetSpec = {
  id: 'ext_mailbox_post',
  name: 'Cozy Post Mailbox',
  phase: 'outdoor',
  modelUrl: '/models/outdoor/ext_mailbox_post.glb',
  footprintFt: [1.0, 1.4],
  heightFt: 3.8,
  parts: [
    { nodeName: 'Mailbox_Flap', label: 'Open / Close Mailbox', motion: 'hinge', axis: 'x', openValue: 95 * DEG },
    { nodeName: 'Flag_Toggle', label: 'Raise / Lower Mail Flag', motion: 'hinge', axis: 'x', openValue: -90 * DEG },
  ],
  sockets: [
    { nodeName: 'Socket_StandUse', kind: 'stand_use', localPos: [0, 0, 1.5], yaw: Math.PI },
  ],
  colliders: [
    { center: [0.0, 1.9, 0.0], size: [1.0, 3.8, 1.4] },
  ],
};

export const ext_fence_picket_4: InteractiveAssetSpec = {
  id: 'ext_fence_picket_4',
  name: 'Whitewash Picket Fence (4 ft)',
  phase: 'outdoor',
  modelUrl: '/models/outdoor/ext_fence_picket_4.glb',
  footprintFt: [4.0, 0.25],
  heightFt: 3.0,
  parts: [],
  sockets: [],
  colliders: [{ center: [0, 1.5, 0], size: [4.0, 3.0, 0.25] }],
};

export const ext_wall_garden_stone_4: InteractiveAssetSpec = {
  id: 'ext_wall_garden_stone_4',
  name: 'Stone Garden Wall (4 ft)',
  phase: 'outdoor',
  modelUrl: '/models/outdoor/ext_wall_garden_stone_4.glb',
  footprintFt: [4.0, 0.8],
  heightFt: 2.5,
  parts: [],
  sockets: [],
  colliders: [{ center: [0, 1.25, 0], size: [4.0, 2.5, 0.8] }],
};

export const ext_table_picnic: InteractiveAssetSpec = {
  id: 'ext_table_picnic',
  name: 'Cedar Picnic Table',
  phase: 'outdoor',
  modelUrl: '/models/outdoor/ext_table_picnic.glb',
  footprintFt: [6.0, 5.0],
  heightFt: 2.5,
  parts: [],
  sockets: [
    { nodeName: 'Socket_Seat_01', kind: 'seat', localPos: [-1.5, 1.5, 2.02], yaw: Math.PI },
    { nodeName: 'Socket_Seat_02', kind: 'seat', localPos: [1.5, 1.5, 2.02], yaw: Math.PI },
    { nodeName: 'Socket_Seat_03', kind: 'seat', localPos: [-1.5, 1.5, -2.02], yaw: 0 },
    { nodeName: 'Socket_Seat_04', kind: 'seat', localPos: [1.5, 1.5, -2.02], yaw: 0 },
    { nodeName: 'Socket_ItemPlace_01', kind: 'item_place', localPos: [-1.8, 2.5, 0] },
    { nodeName: 'Socket_ItemPlace_02', kind: 'item_place', localPos: [0, 2.5, 0] },
    { nodeName: 'Socket_ItemPlace_03', kind: 'item_place', localPos: [1.8, 2.5, 0] },
  ],
  colliders: [{ center: [0, 1.25, 0], size: [6.0, 2.5, 5.0] }],
};

export const ext_planter_box: InteractiveAssetSpec = {
  id: 'ext_planter_box',
  name: 'Cedar Planter Box',
  phase: 'outdoor',
  modelUrl: '/models/outdoor/ext_planter_box.glb',
  footprintFt: [2.5, 1.2],
  heightFt: 1.5,
  parts: [],
  sockets: [
    { nodeName: 'Socket_ItemPlace_01', kind: 'item_place', localPos: [-0.6, 1.51, 0] },
    { nodeName: 'Socket_ItemPlace_02', kind: 'item_place', localPos: [0.6, 1.51, 0] },
  ],
  colliders: [{ center: [0, 0.75, 0], size: [2.5, 1.5, 1.2] }],
};

export const ext_lantern_post: InteractiveAssetSpec = {
  id: 'ext_lantern_post',
  name: 'Iron Street Lantern Post',
  phase: 'outdoor',
  modelUrl: '/models/outdoor/ext_lantern_post.glb',
  footprintFt: [1.0, 1.0],
  heightFt: 7.5,
  parts: [
    { nodeName: 'Lamp_Bulb_Emissive', label: 'Toggle Street Lantern', motion: 'emissive', emissiveOnIntensity: 2.5 },
  ],
  sockets: [],
  colliders: [{ center: [0, 3.75, 0], size: [1.0, 7.5, 1.0] }],
};

export const town_counter_shop_4: InteractiveAssetSpec = {
  id: 'town_counter_shop_4',
  name: 'Town Shop Counter (4 ft)',
  phase: 'outdoor',
  modelUrl: '/models/outdoor/town_counter_shop_4.glb',
  footprintFt: [4.0, 2.0],
  heightFt: 3.0,
  parts: [
    { nodeName: 'Drawer_01', label: 'Open Register Drawer', motion: 'slide', axis: 'z', openValue: 0.9 },
  ],
  sockets: [
    { nodeName: 'Socket_StandUse', kind: 'stand_use', localPos: [0, 0, 2.0], yaw: Math.PI },
    { nodeName: 'Socket_ItemPlace_01', kind: 'item_place', localPos: [-1.2, 3.0, 0] },
    { nodeName: 'Socket_ItemPlace_02', kind: 'item_place', localPos: [0, 3.0, 0] },
    { nodeName: 'Socket_ItemPlace_03', kind: 'item_place', localPos: [1.2, 3.0, 0] },
  ],
  colliders: [{ center: [0, 1.5, 0], size: [4.0, 3.0, 2.0] }],
};

export const town_awning_stripe_4: InteractiveAssetSpec = {
  id: 'town_awning_stripe_4',
  name: 'Town Shop Awning (4 ft)',
  phase: 'outdoor',
  modelUrl: '/models/outdoor/town_awning_stripe_4.glb',
  footprintFt: [4.0, 2.8],
  heightFt: 1.5,
  parts: [],
  sockets: [],
  colliders: [],
};

export const town_sign_hanging: InteractiveAssetSpec = {
  id: 'town_sign_hanging',
  name: 'Hanging Wooden Shop Sign',
  phase: 'outdoor',
  modelUrl: '/models/outdoor/town_sign_hanging.glb',
  footprintFt: [2.5, 0.25],
  heightFt: 1.6,
  parts: [
    { nodeName: 'Sign_Board', label: 'Nudge Sign', motion: 'hinge', axis: 'x', openValue: 10 * DEG },
  ],
  sockets: [],
  colliders: [],
};

export const veh_coupe_modular: InteractiveAssetSpec = {
  id: 'veh_coupe_modular',
  name: 'Customizable Cozy Coupe (Tires/Body/Sunroof)',
  phase: 'outdoor',
  modelUrl: '/models/structural/veh_coupe_modular.glb',
  footprintFt: [6.2, 13.2],
  heightFt: 4.8,
  parts: [],
  sockets: [],
  colliders: [{ center: [0, 2.4, 0], size: [6.2, 4.8, 13.2] }],
};

/** Phase 6: Outdoor, yard & enterable town shops (fences, gates, benches, awnings, signage, vehicles). */
export const PHASE6_OUTDOOR_ASSETS: readonly InteractiveAssetSpec[] = [
  veh_coupe_modular,
  ext_gate_picket_3_5,
  ext_bench_park,
  ext_mailbox_post,
  ext_fence_picket_4,
  ext_wall_garden_stone_4,
  ext_table_picnic,
  ext_planter_box,
  ext_lantern_post,
  town_counter_shop_4,
  town_awning_stripe_4,
  town_sign_hanging,
];
