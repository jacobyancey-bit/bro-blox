import type { InteractiveAssetSpec } from './types';

const figure = (id: string, name: string, w: number, d: number, h: number): InteractiveAssetSpec => ({
  id,
  name,
  phase: 'props',
  modelUrl: `/models/figures/${id}.glb`,
  footprintFt: [w, d],
  heightFt: h,
  parts: [],
  sockets: [],
  colliders: [],
});

/**
 * Display figures for shelves, desks and tables. CC0 source models, sized by
 * assets/standards/imported_part_standards.json and built by build_factory_imported_parts.py.
 */
export const DISPLAY_FIGURES: readonly InteractiveAssetSpec[] = [
  figure('figure_boy_jacket', 'Boy in Jacket Figure', 0.29, 0.24, 0.86),
  figure('figure_angel', 'Angel Figure', 0.83, 0.60, 0.86),
  figure('figure_cyber', 'Future City Girl Figure', 0.37, 0.27, 0.86),
  figure('figure_imp', 'Girl in Imp Costume Figure', 0.30, 0.24, 0.86),
  figure('figure_dragon', 'Dragon Girl Figure', 0.40, 0.38, 0.86),
  figure('figure_fox', 'Fox Girl in Kimono Figure', 0.59, 0.43, 0.87),
  figure('figure_gamer', 'Gamer Girl Figure', 0.34, 0.37, 0.87),
  figure('figure_ghost', 'Friendly Ghost Figure', 0.58, 0.42, 0.86),
  figure('figure_pilot', 'Airline Pilot Figure', 0.30, 0.24, 0.87),
  figure('figure_boy_red_hair', 'Boy with Red Hair Figure', 0.47, 0.47, 0.84),
  figure('figure_bust_boy', 'Boy Head Bust', 0.42, 0.47, 0.67),
  figure('figure_pose_a_arms_crossed', 'Pose Figure, Arms Crossed', 0.25, 0.24, 0.86),
  figure('figure_pose_a_chin_in_hands', 'Pose Figure, Chin in Hands', 0.48, 0.48, 0.64),
  figure('figure_pose_a_crane_stance', 'Pose Figure, Crane Balance', 0.63, 0.45, 0.85),
  figure('figure_pose_a_crouching', 'Pose Figure, Crouching', 0.27, 0.35, 0.55),
  figure('figure_pose_a_fighting', 'Pose Figure, Boxing Stance', 0.29, 0.39, 0.83),
  figure('figure_pose_a_hands_behind_head', 'Pose Figure, Hands Behind Head', 0.31, 0.24, 0.85),
  figure('figure_pose_a_handstand', 'Pose Figure, Handstand', 0.30, 0.24, 1.02),
  figure('figure_pose_a_hero', 'Pose Figure, Hero Stance', 0.33, 0.24, 0.83),
  figure('figure_pose_a_hugging_knees', 'Pose Figure, Hugging Knees', 0.24, 0.28, 0.50),
  figure('figure_pose_a_meditation', 'Pose Figure, Meditating', 0.40, 0.29, 0.51),
  figure('figure_pose_a_out_of_breath', 'Pose Figure, Out of Breath', 0.28, 0.39, 0.71),
  figure('figure_pose_a_punching', 'Pose Figure, Punching', 0.41, 0.57, 0.83),
  figure('figure_pose_a_pushing', 'Pose Figure, Pushing', 0.46, 0.63, 0.75),
  figure('figure_pose_a_saluting', 'Pose Figure, Saluting', 0.34, 0.25, 0.86),
  figure('figure_pose_a_sitting_on_block', 'Pose Figure, Sitting', 0.47, 0.47, 0.68),
  figure('figure_pose_a_superhero_landing', 'Pose Figure, Hero Landing', 0.51, 0.51, 0.58),
  figure('figure_pose_a_thinking', 'Pose Figure, Thinking', 0.24, 0.24, 0.85),
  figure('figure_pose_a_throwing', 'Pose Figure, Throwing', 0.38, 0.53, 0.82),
  figure('figure_pose_a_walking', 'Pose Figure, Walking', 0.29, 0.41, 0.86),
  figure('figure_pose_a_standing', 'Pose Figure, Standing', 0.36, 0.26, 0.87),
  figure('figure_pose_b_ballet', 'Pose Figure B, Ballet Kick', 0.59, 0.82, 0.85),
  figure('figure_pose_b_bowing', 'Pose Figure B, Bowing', 0.29, 0.40, 0.69),
  figure('figure_pose_b_crossed_legs', 'Pose Figure B, Sitting, Legs Crossed', 0.52, 0.52, 0.68),
  figure('figure_pose_b_fighting', 'Pose Figure B, Boxing Stance', 0.28, 0.38, 0.83),
  figure('figure_pose_b_running', 'Pose Figure B, Running', 0.39, 0.54, 0.81),
  figure('figure_pose_b_standing', 'Pose Figure B, Standing', 0.32, 0.24, 0.87),
  figure('figure_police_officer', 'Police Officer Figure', 0.42, 0.30, 0.87),
];

export const DISPLAY_FIGURE_IDS: readonly string[] = DISPLAY_FIGURES.map((spec) => spec.id);
