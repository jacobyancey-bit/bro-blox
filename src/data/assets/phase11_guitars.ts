import type { InteractiveAssetSpec } from './types';

const mkBody = (
  id: string,
  name: string,
  w: number,
  d: number,
  h: number,
  neckY = 1.28,
  pNeckY = 1.06,
  pBridgeY = 0.74,
  zFace = 0.10
): InteractiveAssetSpec => ({
  id,
  name,
  phase: 'props',
  modelUrl: `/models/phase11_guitars/${id}.glb`,
  footprintFt: [w, d],
  heightFt: h,
  parts: [],
  sockets: [
    { nodeName: 'Socket_Neck', kind: 'item_place', localPos: [0, neckY, 0] },
    { nodeName: 'Socket_Pickup_Neck', kind: 'item_place', localPos: [0, pNeckY, zFace] },
    { nodeName: 'Socket_Pickup_Bridge', kind: 'item_place', localPos: [0, pBridgeY, zFace] },
    { nodeName: 'Socket_Bridge', kind: 'item_place', localPos: [0, 0.56, zFace] },
    { nodeName: 'Socket_StandUse_01', kind: 'stand_use', localPos: [0, 0, 1.2] },
  ],
  colliders: [{ center: [0, h / 2, 0], size: [w, h, d] }],
});

export const PHASE11_GUITARS_BATCH2: readonly InteractiveAssetSpec[] = [
  mkBody('base_guitar_body_offset', 'Offset Guitar Body', 1.22, 0.28, 1.48, 1.28, 1.06, 0.74, 0.095),
  mkBody('base_guitar_body_superstrat', 'Superstrat Guitar Body', 1.10, 0.24, 1.54, 1.26, 1.06, 0.74, 0.085),
  mkBody('base_guitar_body_acoustic_dread', 'Dreadnought Acoustic Body', 1.52, 0.46, 1.82, 1.48, 1.04, 0.72, 0.21),
  mkBody('base_guitar_body_acoustic_parlor', 'Parlor Acoustic Body', 1.28, 0.40, 1.56, 1.32, 0.92, 0.64, 0.18),
];

const mkNeck = (id: string, name: string, w: number, d: number, h: number): InteractiveAssetSpec => ({
  id,
  name,
  phase: 'props',
  modelUrl: `/models/phase11_guitars/${id}.glb`,
  footprintFt: [w, d],
  heightFt: h,
  parts: [],
  sockets: [],
  colliders: [{ center: [0, h / 2, 0], size: [w, h, d] }],
});

export const PHASE11_GUITAR_NECKS: readonly InteractiveAssetSpec[] = [
  mkNeck('mod_guitar_neck_3x3_rosewood', '3x3 Angled Rosewood Neck', 0.42, 0.18, 1.92),
  mkNeck('mod_guitar_neck_4x2_maple', '4x2 Roasted Maple Neck', 0.40, 0.16, 1.84),
  mkNeck('mod_guitar_neck_headless', 'Headless Locking Neck', 0.24, 0.14, 1.60),
  mkNeck('mod_guitar_neck_7string', '7-String Extended Neck', 0.40, 0.16, 2.08),
  mkNeck('mod_guitar_neck_baritone', 'Long-Scale Baritone Neck', 0.38, 0.16, 2.26),
  mkNeck('mod_guitar_neck_classical', 'Slotted Classical Neck', 0.34, 0.16, 1.88),
];

export const PHASE11_GUITAR_HARDWARE: readonly InteractiveAssetSpec[] = [
  mkNeck('mod_guitar_pickup_p90', 'P-90 Soapbar Pickup', 0.32, 0.07, 0.12),
  mkNeck('mod_guitar_pickup_active', 'Active Humbucker Pickup', 0.30, 0.07, 0.14),
  mkNeck('mod_guitar_pickup_piezo', 'Acoustic Piezo Pickup', 0.40, 0.05, 0.09),
  mkNeck('mod_guitar_bridge_hardtail', 'Hardtail Fixed Bridge', 0.34, 0.07, 0.18),
  mkNeck('mod_guitar_bridge_trem_2pt', '2-Point Tremolo Bridge', 0.38, 0.18, 0.56),
  mkNeck('mod_guitar_bridge_floyd', 'Double-Locking Tremolo', 0.42, 0.18, 0.58),
  mkNeck('mod_guitar_bridge_tuneomatic', 'Tune-O-Matic & Stopbar', 0.36, 0.07, 0.24),
  mkNeck('mod_strings_nickel_light', 'Nickel Roundwound Strings', 0.18, 0.03, 2.06),
  mkNeck('mod_strings_flatwound', 'Flatwound Jazz Strings', 0.18, 0.03, 2.06),
  mkNeck('mod_strings_bronze', 'Phosphor Bronze Strings', 0.18, 0.03, 2.06),
  mkNeck('mod_strings_nylon', 'Classical Nylon Strings', 0.18, 0.03, 2.06),
];

/**
 * Phase 11 Modular Guitars: Bodies, Necks, Pickups, Bridges & Strings.
 * Exported to public/models/phase11_guitars/.
 */
export const PHASE11_GUITARS: readonly InteractiveAssetSpec[] = [
  mkBody('base_guitar_body_t', 'T-Style Guitar Body', 1.16, 0.26, 1.44, 1.28, 1.06, 0.74, 0.095),
  mkBody('base_guitar_body_lp', 'LP-Style Guitar Body', 1.20, 0.34, 1.48, 1.30, 1.06, 0.74, 0.13),
  mkBody('base_guitar_body_semi_hollow', 'Semi-Hollow Guitar Body', 1.40, 0.28, 1.62, 1.36, 1.10, 0.76, 0.10),
  mkBody('base_guitar_body_hollow_archtop', 'Hollow Archtop Jazz Body', 1.52, 0.44, 1.72, 1.40, 1.14, 0.78, 0.18),
  ...PHASE11_GUITARS_BATCH2,
  ...PHASE11_GUITAR_NECKS,
  ...PHASE11_GUITAR_HARDWARE,
];
