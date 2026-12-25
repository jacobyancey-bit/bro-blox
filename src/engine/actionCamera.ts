/**
 * Action camera presets (docs/GAME_FEEL_MATH.md section 7), pure and framework-free.
 *
 * Each action frames the shot differently: sitting pulls in low and level, opening a door leans in,
 * a jump pulls back to show the landing, building rises for an overview, talking comes in close over
 * the shoulder. The controller springs every shape value toward the active preset, so changes are
 * blends, never cuts. Driving keeps its own chase camera.
 */

export type ActionPreset = 'walk' | 'sit' | 'door' | 'jump' | 'build' | 'talk';

export interface PresetShape {
  /** Boom length multiplier on the player's zoom. */
  dist: number;
  /** Added to the boom pitch (rad): negative = higher camera looking down, positive = lower and level. */
  pitch: number;
  /** Over-the-shoulder offset multiplier. */
  shoulder: number;
  /** Added field of view (degrees). */
  fov: number;
  /** Look target drop (ft): positive looks further down at the ground ahead. */
  lookDrop: number;
}

export const PRESETS: Record<ActionPreset, PresetShape> = {
  walk: { dist: 1, pitch: 0, shoulder: 1, fov: 0, lookDrop: 0 },
  sit: { dist: 0.8, pitch: 0.12, shoulder: 0.6, fov: -2, lookDrop: -0.6 },
  door: { dist: 0.85, pitch: 0.05, shoulder: 0.5, fov: -1, lookDrop: -0.3 },
  jump: { dist: 1.12, pitch: -0.06, shoulder: 1, fov: 2, lookDrop: 0.6 },
  build: { dist: 1.25, pitch: -0.22, shoulder: 0.4, fov: 0, lookDrop: 1.2 },
  talk: { dist: 0.72, pitch: 0.08, shoulder: 1.35, fov: -4, lookDrop: -0.5 },
};

export const PRESET_KEYS: readonly (keyof PresetShape)[] = ['dist', 'pitch', 'shoulder', 'fov', 'lookDrop'];

/** Timed actions (door, talk): until when each one holds the shot (ms timestamps). */
const timed: Partial<Record<ActionPreset, number>> = {};

/** Holds a timed preset (door opened, conversation line) for `ms`. */
export function triggerAction(preset: 'door' | 'talk', ms: number, now = nowMs()): void {
  timed[preset] = Math.max(timed[preset] ?? 0, now + ms);
}

export function clearActions(): void {
  for (const k of Object.keys(timed)) delete timed[k as ActionPreset];
}

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

export interface ActionState {
  sitting: boolean;
  airborne: boolean;
  building: boolean;
  now: number;
}

/** Priority: talk > door > sit > build > jump > walk (a conversation or a door beats everything else). */
export function choosePreset(s: ActionState): ActionPreset {
  if ((timed.talk ?? 0) > s.now) return 'talk';
  if ((timed.door ?? 0) > s.now) return 'door';
  if (s.sitting) return 'sit';
  if (s.building) return 'build';
  if (s.airborne) return 'jump';
  return 'walk';
}
