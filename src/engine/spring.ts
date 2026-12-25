/**
 * Critically damped springs (damping ratio 1): the target is reached as fast as possible with no overshoot,
 * and position AND velocity stay continuous, so there is no sudden jolt when the target starts or stops moving
 * (first-order `damp()` keeps only position continuous). See docs/GAME_FEEL_MATH.md.
 */
import * as THREE from 'three';

/** Exact closed-form step of a critically damped spring. Returns [x, v]. omega = natural frequency (rad/s). */
export function springStep(x: number, v: number, target: number, omega: number, dt: number): [number, number] {
  const d = x - target;
  const e = Math.exp(-omega * dt);
  const t = (v + omega * d) * dt;
  return [target + (d + t) * e, (v - omega * t) * e];
}

/** Same for angles (radians): steps along the shortest way round. */
export function springStepAngle(x: number, v: number, target: number, omega: number, dt: number): [number, number] {
  const shortest = x + Math.atan2(Math.sin(target - x), Math.cos(target - x));
  return springStep(x, v, shortest, omega, dt);
}

const _err = new THREE.Quaternion();
const _axis = new THREE.Vector3();
const _step = new THREE.Quaternion();
const _inv = new THREE.Quaternion();
const _newErr = new THREE.Vector3();
const _newW = new THREE.Vector3();
/**
 * Rotation spring: turns `q` toward `target` with angular velocity `w` (rad/s vector, updated in place).
 * Errors above snapRad jump straight to the target (mode switches, warps) and reset w.
 */
export function springQuat(q: THREE.Quaternion, w: THREE.Vector3, target: THREE.Quaternion, omega: number, dt: number, snapRad = Math.PI) {
  _err.copy(target).multiply(_inv.copy(q).invert()); // rotation taking q to target
  if (_err.w < 0) _err.set(-_err.x, -_err.y, -_err.z, -_err.w);
  const angle = 2 * Math.acos(Math.min(1, _err.w));
  if (angle > snapRad) { q.copy(target); w.set(0, 0, 0); return; }
  const s = Math.sqrt(Math.max(1e-12, 1 - _err.w * _err.w));
  _axis.set(_err.x / s, _err.y / s, _err.z / s).multiplyScalar(angle); // error as a rotation vector
  // exact critically damped step per axis on the error (target fixed within the frame)
  const e = Math.exp(-omega * dt);
  const newErr = _newErr, newW = _newW;
  for (const k of ['x', 'y', 'z'] as const) {
    const d = -_axis[k]; // current minus target, in the error frame
    const t = (w[k] + omega * d) * dt;
    newErr[k] = (d + t) * e;
    newW[k] = (w[k] - omega * t) * e;
  }
  // rotate by (old error - new error): the part of the error closed this frame
  const delta = _axis.add(newErr); // error was axis, remaining error is -newErr: closed this frame = axis + newErr
  const a = delta.length();
  if (a > 1e-9) { _step.setFromAxisAngle(delta.multiplyScalar(1 / a), a); q.premultiply(_step).normalize(); }
  w.copy(newW);
}
