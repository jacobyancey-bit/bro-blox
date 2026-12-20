import type { InteractiveAssetSpec } from './types';

const DEG = Math.PI / 180;

export const prop_frying_pan: InteractiveAssetSpec = {
  id: 'prop_frying_pan',
  name: 'Cast Iron Frying Pan',
  phase: 'props',
  modelUrl: '/models/props/prop_frying_pan.glb',
  footprintFt: [0.9, 1.4],
  heightFt: 0.2,
  parts: [],
  sockets: [{ nodeName: 'Socket_ItemPlace_01', kind: 'item_place', localPos: [0, 0.14, 0] }],
  colliders: [],
};

export const prop_soup_pot: InteractiveAssetSpec = {
  id: 'prop_soup_pot',
  name: 'Enamel Soup Pot',
  phase: 'props',
  modelUrl: '/models/props/prop_soup_pot.glb',
  footprintFt: [1.0, 0.8],
  heightFt: 0.65,
  parts: [{ nodeName: 'Pot_Lid_Toggle', label: 'Remove / Replace Lid', motion: 'visibility' }],
  sockets: [],
  colliders: [],
};

export const prop_teapot_ceramic: InteractiveAssetSpec = {
  id: 'prop_teapot_ceramic',
  name: 'Sage Ceramic Teapot',
  phase: 'props',
  modelUrl: '/models/props/prop_teapot_ceramic.glb',
  footprintFt: [0.7, 0.6],
  heightFt: 0.55,
  parts: [],
  sockets: [],
  colliders: [],
};

export const prop_coffee_mug: InteractiveAssetSpec = {
  id: 'prop_coffee_mug',
  name: 'Cream Coffee Mug',
  phase: 'props',
  modelUrl: '/models/props/prop_coffee_mug.glb',
  footprintFt: [0.4, 0.35],
  heightFt: 0.35,
  parts: [],
  sockets: [],
  colliders: [],
};

export const prop_cutting_board_bread: InteractiveAssetSpec = {
  id: 'prop_cutting_board_bread',
  name: 'Cutting Board & Bread Loaf',
  phase: 'props',
  modelUrl: '/models/props/prop_cutting_board_bread.glb',
  footprintFt: [0.95, 0.65],
  heightFt: 0.35,
  parts: [],
  sockets: [],
  colliders: [],
};

export const prop_plate_stack: InteractiveAssetSpec = {
  id: 'prop_plate_stack',
  name: 'Stack of Ceramic Plates',
  phase: 'props',
  modelUrl: '/models/props/prop_plate_stack.glb',
  footprintFt: [0.75, 0.75],
  heightFt: 0.25,
  parts: [],
  sockets: [],
  colliders: [],
};

export const prop_potted_fern: InteractiveAssetSpec = {
  id: 'prop_potted_fern',
  name: 'Terracotta Potted Fern',
  phase: 'props',
  modelUrl: '/models/props/prop_potted_fern.glb',
  footprintFt: [0.7, 0.7],
  heightFt: 0.8,
  parts: [],
  sockets: [],
  colliders: [],
};

export const prop_book_stack: InteractiveAssetSpec = {
  id: 'prop_book_stack',
  name: 'Cozy Book Stack',
  phase: 'props',
  modelUrl: '/models/props/prop_book_stack.glb',
  footprintFt: [0.75, 0.55],
  heightFt: 0.4,
  parts: [],
  sockets: [],
  colliders: [],
};

export const prop_retro_radio: InteractiveAssetSpec = {
  id: 'prop_retro_radio',
  name: 'Walnut Retro Radio',
  phase: 'props',
  modelUrl: '/models/props/prop_retro_radio.glb',
  footprintFt: [0.95, 0.5],
  heightFt: 0.6,
  parts: [
    { nodeName: 'Radio_Dial_Emissive', label: 'Play / Stop Radio', motion: 'emissive', emissiveOnIntensity: 1.6 },
  ],
  sockets: [],
  colliders: [],
};

export const prop_laptop_desk: InteractiveAssetSpec = {
  id: 'prop_laptop_desk',
  name: 'Desk Laptop',
  phase: 'props',
  modelUrl: '/models/props/prop_laptop_desk.glb',
  footprintFt: [1.1, 0.8],
  heightFt: 0.8,
  parts: [
    { nodeName: 'Laptop_Lid', label: 'Open / Close Laptop', motion: 'hinge', axis: 'x', openValue: -85 * DEG },
    { nodeName: 'Laptop_Screen_Emissive', label: 'Toggle Screen', motion: 'emissive', emissiveOnIntensity: 1.5 },
  ],
  sockets: [],
  colliders: [],
};

export const prop_cash_register: InteractiveAssetSpec = {
  id: 'prop_cash_register',
  name: 'Brass Shop Cash Register',
  phase: 'props',
  modelUrl: '/models/props/prop_cash_register.glb',
  footprintFt: [1.05, 0.95],
  heightFt: 0.9,
  parts: [
    { nodeName: 'Drawer_01', label: 'Open / Close Cash Till', motion: 'slide', axis: 'z', openValue: 0.65 },
  ],
  sockets: [],
  colliders: [],
};

export const prop_cafe_espresso: InteractiveAssetSpec = {
  id: 'prop_cafe_espresso',
  name: 'Sage Cafe Espresso Machine',
  phase: 'props',
  modelUrl: '/models/props/prop_cafe_espresso.glb',
  footprintFt: [1.15, 0.95],
  heightFt: 0.95,
  parts: [],
  sockets: [],
  colliders: [],
};

/** Phase 7: Interactive tabletop, cooking, cozy clutter & town shop props. */
export const PHASE7_PROPS_ASSETS: readonly InteractiveAssetSpec[] = [
  prop_frying_pan,
  prop_soup_pot,
  prop_teapot_ceramic,
  prop_coffee_mug,
  prop_cutting_board_bread,
  prop_plate_stack,
  prop_potted_fern,
  prop_book_stack,
  prop_retro_radio,
  prop_laptop_desk,
  prop_cash_register,
  prop_cafe_espresso,
];
