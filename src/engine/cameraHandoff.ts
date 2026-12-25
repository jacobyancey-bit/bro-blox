import * as THREE from 'three';
import { DOWNTOWN_ACTIVE } from './downtown/flag';

/**
 * Shared memory between Architect (build) mode and Builder (play) mode, so switching
 * modes feels like one continuous camera move instead of a teleport — Bloxburg style.
 *
 * - BuilderController writes the player's position / facing every frame.
 * - ArchitectCameraRig reads it to fly the orbit camera up and out from the player.
 * - BuilderController reads it to put the player back exactly where they left off.
 */
export const cameraHandoff = {
  /** Has the player ever walked around? (false on first load = use the default spawn) */
  hasPlayer: false,
  playerPos: new THREE.Vector3(0, 0, 4.5),
  avatarYaw: Math.PI,
  camYaw: 0,
  /** Which way the player should turn (talking to someone), or null. */
  faceTo: null as number | null,
  camPitch: DOWNTOWN_ACTIVE ? -0.2 : -0.56,
  /** Third-person zoom distance the player last chose with the scroll wheel (over-the-right-shoulder ground view) */
  camDist: DOWNTOWN_ACTIVE ? 8.4 : 5.4,
  /**
   * Tile Build: bumped (seq) each time the player builds or demolishes, so the avatar swings its tool and,
   * with cursor aim (face), turns toward the spot it built on.
   */
  buildGesture: { x: 0, z: 0, seq: 0, face: false },
};

/** Smooth start + smooth stop. t in [0, 1]. */
export function easeInOutCubic(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

/** Frame-rate independent exponential smoothing factor (use as a lerp alpha). */
export function damp(rate: number, dt: number): number {
  return 1 - Math.exp(-rate * dt);
}

/** Shortest signed angle from a to b, in radians. */
export function angleDelta(a: number, b: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}
