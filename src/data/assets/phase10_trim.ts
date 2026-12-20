import type { InteractiveAssetSpec } from './types';

const mkTrim = (id: string, name: string, d: number, h: number): InteractiveAssetSpec => ({
  id,
  name,
  phase: 'arch',
  modelUrl: `/models/arch/${id}.glb`,
  footprintFt: [4.0, d],
  heightFt: h,
  parts: [],
  sockets: [],
  colliders: [{ center: [0, h / 2, d / 2], size: [4.0, h, d] }],
});

/**
 * Phase 10 Architecture: 12 Interior & Exterior Trim Profiles
 * (Baseboards, Crown Moldings, Chair Rails, and Door/Window Casings).
 * Exported by blender/scripts/phase10_architecture/build_trim_profiles.py -> public/models/arch/.
 */
export const PHASE10_TRIM: readonly InteractiveAssetSpec[] = [
  mkTrim('mod_trim_baseboard_colonial', 'Colonial Baseboard', 0.11, 0.40),
  mkTrim('mod_trim_baseboard_modern', 'Modern Flat Baseboard', 0.07, 0.38),
  mkTrim('mod_trim_baseboard_craftsman', 'Craftsman Baseboard', 0.12, 0.48),
  mkTrim('mod_trim_crown_cove', 'Cove Crown Molding', 0.28, 0.36),
  mkTrim('mod_trim_crown_stepped', 'Stepped Crown Molding', 0.30, 0.36),
  mkTrim('mod_trim_crown_dentil', 'Dentil Crown Molding', 0.28, 0.36),
  mkTrim('mod_trim_chair_rail_bevel', 'Beveled Chair Rail', 0.10, 0.24),
  mkTrim('mod_trim_chair_rail_bullnose', 'Bullnose Chair Rail', 0.11, 0.20),
  mkTrim('mod_trim_chair_rail_flat', 'Flat Chair Rail', 0.08, 0.26),
  mkTrim('mod_trim_casing_colonial', 'Colonial Door/Window Casing', 0.10, 0.26),
  mkTrim('mod_trim_casing_craftsman', 'Craftsman Casing', 0.13, 0.36),
  mkTrim('mod_trim_casing_minimal', 'Minimal Slim Casing', 0.05, 0.18),
];
