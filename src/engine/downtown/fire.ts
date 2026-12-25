/** The park campfire: where it is, whether it burns, and lighting or putting it out by hand. */
import { useLifeStore } from '../../store/useLifeStore';
import { playerFire } from './townLights';

export const CAMPFIRE = { x: 263, z: 61 } as const;
/** `goal` is what someone last did to it; `level` is how well it burns right now. */
export const campfire = { goal: 0, level: 0, act: 'light' as 'light' | 'out', /** Someone else is kneeling at it. */ taken: false };
/** Where people kneel (feet from the middle), when the kindling catches, and when they stand up again. */
export const KNEEL_FT = 2.5, CATCH_S = 2.45, FIRE_DONE_S = 3.7;
/** Log seats round the fire, by angle. */
export const LOGS = [0, 1.75, -1.75].map((a) => ({ a, x: CAMPFIRE.x + Math.sin(a + Math.PI / 2) * 4.9, z: CAMPFIRE.z + Math.cos(a + Math.PI / 2) * 4.9 }));
export const LOG_TOP_FT = 1.35;
export const atFire = (x: number, z: number) => Math.hypot(x - CAMPFIRE.x, z - CAMPFIRE.z) < 5.4;
/** The player kneels where they came from, facing the wood. */
export function tendFire(px: number, pz: number): boolean {
  if (campfire.taken || playerFire.t >= 0) return false;
  let dx = px - CAMPFIRE.x, dz = pz - CAMPFIRE.z; const d = Math.hypot(dx, dz) || 1;
  if (d < 0.2) dz = 1; dx /= d; dz /= d;
  const x = CAMPFIRE.x + dx * KNEEL_FT, z = CAMPFIRE.z + dz * KNEEL_FT;
  campfire.act = campfire.goal ? 'out' : 'light';
  playerFire.t = 0; playerFire.out = campfire.act === 'out';
  useLifeStore.getState().startActivity({ actionId: 'campfire', label: 'Campfire', status: campfire.goal ? 'Putting out the fire' : 'Lighting the fire', icon: '', pose: 'trowel', anchor: [x, 0, z], yaw: Math.atan2(-dx, -dz), stand: [x, z] });
  return true;
}
/** Runs the player's kneeling; says 'lit' or 'out' on the frame it takes. */
export function stepPlayerFire(dt: number): 'lit' | 'out' | null {
  if (playerFire.t < 0) return null;
  const life = useLifeStore.getState();
  if (life.activity?.actionId !== 'campfire') { playerFire.t = -1; return null; }
  const was = playerFire.t; playerFire.t += dt;
  if (playerFire.t > FIRE_DONE_S) { playerFire.t = -1; life.endActivity(undefined, true); return null; }
  if (was < CATCH_S && playerFire.t >= CATCH_S) { campfire.goal = campfire.act === 'light' ? 1 : 0; return campfire.goal ? 'lit' : 'out'; }
  return null;
}
