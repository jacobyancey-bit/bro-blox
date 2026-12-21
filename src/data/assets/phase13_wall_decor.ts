import type { InteractiveAssetSpec } from './types';

const DEG = Math.PI / 180;

/**
 * Phase 13 Wall Decor & Architectural Electrical Fixtures (20 items).
 * Origin (0,0,0) lies on the back mounting face (Z=0 in Three.js, front projects +Z).
 * Exported by blender/scripts/phase13_wall_decor/build_wall_decor.py -> public/models/phase13_wall_decor/.
 */
export const PHASE13_WALL_DECOR_ASSETS: readonly InteractiveAssetSpec[] = [
  // --- Paintings (4) ---
  {
    id: 'decor_painting_sm',
    name: 'Small Framed Painting',
    phase: 'living',
    modelUrl: '/models/phase13_wall_decor/decor_painting_sm.glb',
    footprintFt: [1.5, 0.12],
    heightFt: 2.0,
    parts: [],
    sockets: [],
    colliders: [{ center: [0, 0, 0.055], size: [1.5, 2.0, 0.11] }],
  },
  {
    id: 'decor_painting_md',
    name: 'Medium Landscape Painting',
    phase: 'living',
    modelUrl: '/models/phase13_wall_decor/decor_painting_md.glb',
    footprintFt: [2.5, 0.12],
    heightFt: 2.0,
    parts: [],
    sockets: [],
    colliders: [{ center: [0, 0, 0.06], size: [2.5, 2.0, 0.12] }],
  },
  {
    id: 'decor_painting_lg',
    name: 'Large Statement Painting',
    phase: 'living',
    modelUrl: '/models/phase13_wall_decor/decor_painting_lg.glb',
    footprintFt: [4.0, 0.14],
    heightFt: 2.8,
    parts: [],
    sockets: [],
    colliders: [{ center: [0, 0, 0.07], size: [4.0, 2.8, 0.14] }],
  },
  {
    id: 'decor_painting_triptych',
    name: '3-Panel Triptych Canvas Set',
    phase: 'living',
    modelUrl: '/models/phase13_wall_decor/decor_painting_triptych.glb',
    footprintFt: [3.51, 0.10],
    heightFt: 1.85,
    parts: [],
    sockets: [],
    colliders: [{ center: [0, 0, 0.05], size: [3.51, 1.85, 0.10] }],
  },

  // --- Mirrors (3) ---
  {
    id: 'decor_mirror_round',
    name: 'Round Brass Wall Mirror',
    phase: 'living',
    modelUrl: '/models/phase13_wall_decor/decor_mirror_round.glb',
    footprintFt: [2.3, 0.11],
    heightFt: 2.3,
    parts: [],
    sockets: [],
    colliders: [{ center: [0, 0, 0.055], size: [2.3, 2.3, 0.11] }],
  },
  {
    id: 'decor_mirror_arched',
    name: 'Arched Vanity Wall Mirror',
    phase: 'living',
    modelUrl: '/models/phase13_wall_decor/decor_mirror_arched.glb',
    footprintFt: [2.0, 0.11],
    heightFt: 3.2,
    parts: [],
    sockets: [],
    colliders: [{ center: [0, 0, 0.055], size: [2.0, 3.2, 0.11] }],
  },
  {
    id: 'decor_mirror_full',
    name: 'Full-Length Wall Mirror',
    phase: 'bedroom',
    modelUrl: '/models/phase13_wall_decor/decor_mirror_full.glb',
    footprintFt: [1.9, 0.12],
    heightFt: 5.2,
    parts: [],
    sockets: [],
    colliders: [{ center: [0, 0, 0.06], size: [1.9, 5.2, 0.12] }],
  },

  // --- Shelves (3) ---
  {
    id: 'decor_shelf_floating',
    name: 'Floating Oak Wall Shelf',
    phase: 'living',
    modelUrl: '/models/phase13_wall_decor/decor_shelf_floating.glb',
    footprintFt: [3.0, 0.72],
    heightFt: 0.20,
    parts: [],
    sockets: [
      { nodeName: 'Socket_ItemPlace_01', kind: 'item_place', localPos: [-0.85, 0.08, 0.35] },
      { nodeName: 'Socket_ItemPlace_02', kind: 'item_place', localPos: [0.85, 0.08, 0.35] },
    ],
    colliders: [{ center: [0, 0, 0.36], size: [3.0, 0.16, 0.72] }],
  },
  {
    id: 'decor_shelf_bracket',
    name: 'Bracketed Timber Wall Shelf',
    phase: 'living',
    modelUrl: '/models/phase13_wall_decor/decor_shelf_bracket.glb',
    footprintFt: [3.0, 0.76],
    heightFt: 0.68,
    parts: [],
    sockets: [
      { nodeName: 'Socket_ItemPlace_01', kind: 'item_place', localPos: [-0.85, 0.06, 0.36] },
      { nodeName: 'Socket_ItemPlace_02', kind: 'item_place', localPos: [0.85, 0.06, 0.36] },
    ],
    colliders: [{ center: [0, -0.28, 0.38], size: [3.0, 0.68, 0.76] }],
  },
  {
    id: 'decor_shelf_cubby',
    name: '3-Cubby Wall Display Shelf',
    phase: 'living',
    modelUrl: '/models/phase13_wall_decor/decor_shelf_cubby.glb',
    footprintFt: [3.2, 0.68],
    heightFt: 1.1,
    parts: [],
    sockets: [
      { nodeName: 'Socket_ItemPlace_01', kind: 'item_place', localPos: [-1.07, -0.475, 0.34] },
      { nodeName: 'Socket_ItemPlace_02', kind: 'item_place', localPos: [0, -0.475, 0.34] },
      { nodeName: 'Socket_ItemPlace_03', kind: 'item_place', localPos: [1.07, -0.475, 0.34] },
    ],
    colliders: [{ center: [0, 0, 0.34], size: [3.2, 1.1, 0.68] }],
  },

  // --- Clocks (2) ---
  {
    id: 'decor_clock_modern',
    name: 'Modern Minimalist Wall Clock',
    phase: 'living',
    modelUrl: '/models/phase13_wall_decor/decor_clock_modern.glb',
    footprintFt: [1.24, 0.17],
    heightFt: 1.24,
    parts: [],
    sockets: [],
    colliders: [{ center: [0, 0, 0.07], size: [1.24, 1.24, 0.17] }],
  },
  {
    id: 'decor_clock_pendulum',
    name: 'Heritage Pendulum Wall Clock',
    phase: 'living',
    modelUrl: '/models/phase13_wall_decor/decor_clock_pendulum.glb',
    footprintFt: [1.26, 0.40],
    heightFt: 2.35,
    parts: [
      { nodeName: 'Hardware_Pendulum', label: 'Swing Pendulum', motion: 'hinge', axis: 'z', openValue: 18 * DEG },
    ],
    sockets: [],
    colliders: [{ center: [0, 0, 0.20], size: [1.26, 2.35, 0.40] }],
  },

  // --- Sconces (3) ---
  {
    id: 'decor_sconce_globe',
    name: 'Brass Globe Wall Sconce',
    phase: 'living',
    modelUrl: '/models/phase13_wall_decor/decor_sconce_globe.glb',
    footprintFt: [0.52, 0.65],
    heightFt: 1.05,
    parts: [
      { nodeName: 'Lamp_Bulb_Emissive', label: 'Toggle Globe Sconce', motion: 'emissive', emissiveOnIntensity: 2.2 },
    ],
    sockets: [],
    colliders: [{ center: [0, 0.12, 0.32], size: [0.52, 1.05, 0.65] }],
  },
  {
    id: 'decor_sconce_lantern',
    name: 'Farmhouse Lantern Sconce',
    phase: 'living',
    modelUrl: '/models/phase13_wall_decor/decor_sconce_lantern.glb',
    footprintFt: [0.50, 0.66],
    heightFt: 0.90,
    parts: [
      { nodeName: 'Lamp_Bulb_Emissive', label: 'Toggle Lantern Sconce', motion: 'emissive', emissiveOnIntensity: 2.2 },
    ],
    sockets: [],
    colliders: [{ center: [0, -0.14, 0.33], size: [0.50, 0.90, 0.66] }],
  },
  {
    id: 'decor_sconce_picture_light',
    name: 'Brass Gallery Picture Light',
    phase: 'living',
    modelUrl: '/models/phase13_wall_decor/decor_sconce_picture_light.glb',
    footprintFt: [1.65, 0.66],
    heightFt: 0.24,
    parts: [
      { nodeName: 'Lamp_Bulb_Emissive', label: 'Toggle Picture Light', motion: 'emissive', emissiveOnIntensity: 2.0 },
    ],
    sockets: [],
    colliders: [{ center: [0, 0, 0.33], size: [1.65, 0.24, 0.66] }],
  },

  // --- Specialty Wall Decor (2) ---
  {
    id: 'decor_guitar_hanger',
    name: 'Hardwood Wall Guitar Hanger',
    phase: 'living',
    modelUrl: '/models/phase13_wall_decor/decor_guitar_hanger.glb',
    footprintFt: [0.54, 0.62],
    heightFt: 0.72,
    parts: [],
    sockets: [{ nodeName: 'Socket_ItemPlace_01', kind: 'item_place', localPos: [0, 0.02, 0.46] }],
    colliders: [{ center: [0, 0, 0.31], size: [0.54, 0.72, 0.62] }],
  },
  {
    id: 'decor_tv_wall_55',
    name: '55" Wall-Mounted Smart TV',
    phase: 'living',
    modelUrl: '/models/phase13_wall_decor/decor_tv_wall_55.glb',
    footprintFt: [4.2, 0.20],
    heightFt: 2.4,
    parts: [
      { nodeName: 'TV_Screen_Emissive', label: 'Power TV On / Off', motion: 'emissive', emissiveOnIntensity: 1.8 },
    ],
    sockets: [],
    colliders: [{ center: [0, 0, 0.10], size: [4.2, 2.4, 0.20] }],
  },

  // --- Fancy Architectural Electrical Fixtures (3) ---
  {
    id: 'decor_switch_single_fancy',
    name: 'Brass Single Toggle Switch',
    phase: 'arch',
    modelUrl: '/models/phase13_wall_decor/decor_switch_single_fancy.glb',
    footprintFt: [0.38, 0.14],
    heightFt: 0.56,
    parts: [
      { nodeName: 'Switch_Toggle', label: 'Flip Light Switch', motion: 'hinge', axis: 'x', openValue: 44 * DEG },
    ],
    sockets: [],
    colliders: [],
  },
  {
    id: 'decor_switch_double_fancy',
    name: 'Brass Double Toggle Switch',
    phase: 'arch',
    modelUrl: '/models/phase13_wall_decor/decor_switch_double_fancy.glb',
    footprintFt: [0.62, 0.14],
    heightFt: 0.56,
    parts: [
      { nodeName: 'Switch_Toggle_L', label: 'Flip Left Switch', motion: 'hinge', axis: 'x', openValue: 44 * DEG },
      { nodeName: 'Switch_Toggle_R', label: 'Flip Right Switch', motion: 'hinge', axis: 'x', openValue: 44 * DEG },
    ],
    sockets: [],
    colliders: [],
  },
  {
    id: 'decor_outlet_duplex_fancy',
    name: 'Brass Duplex Wall Outlet',
    phase: 'arch',
    modelUrl: '/models/phase13_wall_decor/decor_outlet_duplex_fancy.glb',
    footprintFt: [0.38, 0.08],
    heightFt: 0.56,
    parts: [],
    sockets: [],
    colliders: [],
  },
];
