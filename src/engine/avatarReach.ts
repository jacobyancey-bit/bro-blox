/** Puts a hand or a foot on a spot: bends the middle joint to the right length, then swings the whole limb over. */
import * as THREE from 'three';

const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3(), axis = new THREE.Vector3(), q = new THREE.Quaternion(), pq = new THREE.Quaternion(), keep = new THREE.Quaternion();
/** Turns a bone by a world-space rotation. */
export function turnWorld(bone: THREE.Object3D, world: THREE.Quaternion): void {
  bone.parent!.getWorldQuaternion(pq);
  bone.quaternion.premultiply(pq).premultiply(world).premultiply(pq.invert());
  bone.updateWorldMatrix(false, true);
}
/** `bend` is the way the middle joint should point (world). `level` keeps the end's own world turn (a flat foot). */
export function reach(top: THREE.Object3D, mid: THREE.Object3D, end: THREE.Object3D, target: THREE.Vector3, bend: THREE.Vector3, level = false): void {
  top.updateWorldMatrix(true, true);
  if (level) end.getWorldQuaternion(keep);
  top.getWorldPosition(a); mid.getWorldPosition(b); end.getWorldPosition(c);
  const l1 = a.distanceTo(b), l2 = b.distanceTo(c), d = Math.min(l1 + l2 - 0.004, Math.max(Math.abs(l1 - l2) + 0.01, a.distanceTo(target)));
  // Bend the middle joint until the end is as far from the top as the target is.
  const now = u.subVectors(a, b).angleTo(v.subVectors(c, b)), want = Math.acos(THREE.MathUtils.clamp((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1));
  axis.crossVectors(u, v);
  if (axis.lengthSq() < 1e-8) axis.crossVectors(u, bend);
  if (axis.lengthSq() > 1e-10) turnWorld(mid, q.setFromAxisAngle(axis.normalize(), want - now));
  // Point the limb at the target.
  end.getWorldPosition(c);
  turnWorld(top, q.setFromUnitVectors(u.subVectors(c, a).normalize(), v.subVectors(target, a).normalize()));
  // Roll it so the elbow or knee points the way it should.
  mid.getWorldPosition(b); end.getWorldPosition(c);
  axis.subVectors(c, a).normalize();
  u.subVectors(b, a).addScaledVector(axis, -u.dot(axis)); v.copy(bend).addScaledVector(axis, -v.dot(axis));
  if (u.lengthSq() > 1e-6 && v.lengthSq() > 1e-6) {
    u.normalize(); v.normalize();
    turnWorld(top, q.setFromAxisAngle(axis, Math.atan2(c.crossVectors(u, v).dot(axis), u.dot(v))));
  }
  if (level) turnWorld(end, q.copy(keep).multiply(end.getWorldQuaternion(pq).invert()));
}

/** Hands sit this far round from the top of a steering wheel (radians). */
export const HAND_SPREAD = 1.25;
/** Where a hand is on the rim, as an angle from the driver's left (0) over the top (90 deg). A left turn (+ steer) takes both hands to the left, with the rim. */
export const handOnRim = (side: 1 | -1, turned: number): number => Math.PI / 2 - side * HAND_SPREAD - THREE.MathUtils.clamp(turned, -0.8, 0.8);
const d0 = new THREE.Vector3(), d1 = new THREE.Vector3(), swing = new THREE.Quaternion(), twist = new THREE.Quaternion(), hold = new THREE.Quaternion(), away = new THREE.Quaternion();
/** Moves part of a limb bone's own spin on to the bone below it, whose place and turn in the world stay as they are. */
export function shareSpin(bone: THREE.Object3D, rest: THREE.Quaternion, below: THREE.Object3D, part: number): void {
  below.getWorldQuaternion(hold);
  d0.set(0, 1, 0).applyQuaternion(rest); d1.set(0, 1, 0).applyQuaternion(bone.quaternion);
  swing.setFromUnitVectors(d0, d1);
  // What is left after the swing is spin about the bone itself.
  twist.copy(swing).invert().multiply(bone.quaternion).multiply(away.copy(rest).invert());
  if (twist.w < 0) twist.set(-twist.x, -twist.y, -twist.z, -twist.w);
  bone.quaternion.copy(swing).multiply(twist.slerp(IDENT, part)).multiply(rest);
  bone.updateWorldMatrix(false, true);
  below.quaternion.copy(below.parent!.getWorldQuaternion(pq).invert().multiply(hold));
  below.updateWorldMatrix(false, true);
}
const IDENT = new THREE.Quaternion(), up3 = new THREE.Vector3(), fw3 = new THREE.Vector3(), arm3 = new THREE.Vector3();
export interface ArmBones { clavicle: THREE.Object3D; upper: THREE.Object3D; fore: THREE.Object3D; hand: THREE.Object3D; restUpper: THREE.Quaternion }
/**
 * A whole arm to a spot. The collarbone lifts and slides forward with the arm the way a real shoulder does, and the
 * spin the elbow needs is shared down the arm so the sleeve never wrings at the shoulder. `side` is 1 for the left.
 */
export function reachArm(a4: ArmBones, side: 1 | -1, chest: THREE.Quaternion, target: THREE.Vector3, bend: THREE.Vector3): void {
  reach(a4.upper, a4.fore, a4.hand, target, bend);
  up3.set(0, 1, 0).applyQuaternion(chest); fw3.set(0, 0, 1).applyQuaternion(chest);
  a4.fore.getWorldPosition(arm3).sub(a4.upper.getWorldPosition(d0)).normalize();
  const far = target.distanceTo(d0) / Math.max(0.01, d0.distanceTo(a4.fore.getWorldPosition(d1)) + d1.distanceTo(a4.hand.getWorldPosition(axis)));
  const high = Math.acos(THREE.MathUtils.clamp(-arm3.dot(up3), -1, 1)), lift = THREE.MathUtils.clamp((high - 0.7) * 0.32, 0, 0.45);
  const fore = THREE.MathUtils.clamp(arm3.dot(fw3), -0.4, 1) * 0.2 + THREE.MathUtils.smoothstep(far, 0.94, 1.12) * 0.2 * Math.max(0, arm3.dot(fw3));
  if (lift > 0.01 || Math.abs(fore) > 0.01) {
    turnWorld(a4.clavicle, twist.setFromAxisAngle(fw3, side * lift)); turnWorld(a4.clavicle, twist.setFromAxisAngle(up3, -side * fore));
    reach(a4.upper, a4.fore, a4.hand, target, bend);
  }
  shareSpin(a4.upper, a4.restUpper, a4.fore, 0.6);
}
