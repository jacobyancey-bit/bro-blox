import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { springQuat, springStep, springStepAngle } from '../spring';

describe('critically damped springs', () => {
  it('scalar spring settles with no overshoot and continuous velocity', () => {
    let x = 0, v = 0, peak = 0, maxDv = 0;
    for (let i = 0; i < 120; i++) {
      const pv = v;
      [x, v] = springStep(x, v, 1, 9, 1 / 60);
      peak = Math.max(peak, x);
      maxDv = Math.max(maxDv, Math.abs(v - pv));
    }
    expect(Math.abs(x - 1)).toBeLessThan(1e-3);
    expect(peak).toBeLessThanOrEqual(1 + 1e-9);
    expect(maxDv).toBeLessThan(1.5); // no velocity jump bigger than omega^2*dt-ish
  });
  it('angle spring takes the short way round', () => {
    let x = 3.0, v = 0;
    for (let i = 0; i < 120; i++) [x, v] = springStepAngle(x, v, -3.0, 9, 1 / 60);
    expect(Math.abs(Math.atan2(Math.sin(x + 3.0), Math.cos(x + 3.0)))).toBeLessThan(1e-3);
    expect(x).toBeGreaterThan(3.0); // went up through PI, not down through 0
  });
  it('quaternion spring converges, caps rate and snaps big jumps', () => {
    const q = new THREE.Quaternion(), w = new THREE.Vector3();
    const t = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 1.0);
    let peak = 0;
    const prev = q.clone();
    for (let i = 0; i < 120; i++) {
      springQuat(q, w, t, 14, 1 / 60, 1.2);
      peak = Math.max(peak, prev.angleTo(q) * 60);
      prev.copy(q);
    }
    expect(q.angleTo(t)).toBeLessThan(1e-3);
    expect(peak).toBeLessThan(1.0 * 14 / Math.E + 0.2); // critically damped peak rate = omega*err/e
    const far = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 2.5);
    springQuat(q, w, far, 14, 1 / 60, 1.2);
    expect(q.angleTo(far)).toBeLessThan(1e-6);
  });
});
