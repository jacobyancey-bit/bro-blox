/**
 * How people hold a flashlight. Two grips, as in real life: underhand (lens at the thumb) for walking, overhand (lens at
 * the little finger) for searching at shoulder height. Which one depends on where you look and how you move.
 */
export type Stance = 'low' | 'shoulder' | 'high' | 'crouch' | 'run' | 'inspect';
export interface StanceSpec { /** Hand from the shoulder joint, feet: out to the side, up, forward. */ at: [number, number, number]; over: boolean; /** Where the elbow points (out, up, forward). */ elbow: [number, number, number]; what: string }
export const STANCES: Record<Stance, StanceSpec> = {
  low: { at: [0.16, -1.2, 0.62], over: false, elbow: [0.35, -0.3, -1], what: 'Walking: arm loose by the hip, the light on the ground a few steps ahead.' },
  shoulder: { at: [0.2, 0.06, 0.66], over: true, elbow: [0.75, -1, -0.1], what: 'Searching: raised beside the cheek, so the light goes where the eyes go.' },
  high: { at: [0.14, 0.7, 0.72], over: true, elbow: [1, -0.2, 0.3], what: 'Looking up: held above the brow, lighting a roof or a tree.' },
  crouch: { at: [0.02, -0.5, 0.98], over: false, elbow: [0.5, -1, -0.4], what: 'Sneaking: low and in front, elbow tucked in.' },
  run: { at: [0.18, -0.74, 0.62], over: false, elbow: [0.4, -0.3, -1], what: 'Running: the arm pumps and the light swings with the stride.' },
  inspect: { at: [-0.1, -0.62, 1.1], over: false, elbow: [0.5, -1, -0.3], what: 'Looking closely: arm out, light down on the thing in front.' },
};
const D = Math.PI / 180;
/** `pitch` is how far up the player looks (radians). The one in use is kept until the look is clearly past the line. */
export function pickStance(o: { speed: number; pitch: number; crouched: boolean }, was: Stance): Stance {
  const p = o.pitch / D, keep = (s: Stance) => (was === s ? 3 : 0);
  if (o.crouched) return p > 24 - keep('high') ? 'high' : 'crouch';
  if (o.speed > 7.5 - keep('run') * 0.4) return 'run';
  if (p > 16 - keep('high')) return 'high';
  if (p < -38 + keep('inspect') && o.speed < 1.5) return 'inspect';
  if (p > -5 - keep('shoulder')) return 'shoulder';
  return 'low';
}
/** The furthest the arm and light turn away from where the body faces. */
export const LIGHT_YAW = 62 * D;
export const LIGHT_RULES_HAND = [
  { id: 'F1', rule: 'The light goes where you look.', how: 'The beam meets the middle of your view. The head, chest and arm turn with it, up to about 60 degrees, before the feet have to.' },
  { id: 'F2', rule: 'The hold changes with what you do.', how: Object.values(STANCES).map((s) => s.what).join(' ') },
  { id: 'F3', rule: 'The hand is closed round the barrel.', how: 'Four fingers and the thumb wrap it. When the grip changes from underhand to overhand the light turns in the hand; it never jumps.' },
  { id: 'F4', rule: 'The beam is steady.', how: 'It follows your look with a small lag and a little sway from each step, more when you run.' },
] as const;
