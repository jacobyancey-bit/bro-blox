import { describe, it, expect } from 'vitest';
import {
  stepPlayerKinematics,
  PlayerKinematicsState,
  DEFAULT_PLAYER_KINEMATICS,
} from '../playerPhysics';
import { solveSpringArmDistance } from '../springArmCamera';

describe('playerPhysics & springArmCamera', () => {
  it('accelerates smoothly up to walk speed and decelerates on release', () => {
    const s: PlayerKinematicsState = {
      vx: 0,
      vy: 0,
      vz: 0,
      y: 0,
      grounded: true,
      coyoteTimer: 0,
      jumpBufferTimer: 0,
    };

    for (let i = 0; i < 20; i++) {
      stepPlayerKinematics(s, {
        wishX: 1,
        wishZ: 0,
        running: false,
        crouching: false,
        jumpPressed: false,
        jumpHeld: false,
        dt: 0.016,
      });
    }
    expect(s.vx).toBeCloseTo(DEFAULT_PLAYER_KINEMATICS.walkSpeed, 1);

    // Release input -> friction stops player cleanly
    for (let i = 0; i < 30; i++) {
      stepPlayerKinematics(s, {
        wishX: 0,
        wishZ: 0,
        running: false,
        crouching: false,
        jumpPressed: false,
        jumpHeld: false,
        dt: 0.016,
      });
    }
    expect(s.vx).toBeCloseTo(0, 3);
  });

  it('honors jump buffering and lands cleanly back on ground', () => {
    const s: PlayerKinematicsState = {
      vx: 0,
      vy: 0,
      vz: 0,
      y: 0,
      grounded: true,
      coyoteTimer: 0.12,
      jumpBufferTimer: 0,
    };
    const r1 = stepPlayerKinematics(s, {
      wishX: 0,
      wishZ: 0,
      running: false,
      crouching: false,
      jumpPressed: true,
      jumpHeld: true,
      dt: 0.016,
    });
    expect(r1.jumped).toBe(true);
    expect(s.grounded).toBe(false);
    expect(s.y).toBeGreaterThan(0);

    // Step until landed
    let landed = false;
    for (let i = 0; i < 90; i++) {
      const r = stepPlayerKinematics(s, {
        wishX: 0,
        wishZ: 0,
        running: false,
        crouching: false,
        jumpPressed: false,
        jumpHeld: false,
        dt: 0.016,
      });
      if (r.landed) {
        landed = true;
        break;
      }
    }
    expect(landed).toBe(true);
    expect(s.y).toBe(0);
    expect(s.grounded).toBe(true);
  });

  it('springArmCamera pulls in faster than it eases back out', () => {
    const pullIn = solveSpringArmDistance(14, 14, 6, 0.45, 3.5, 0.03);
    const pullOut = solveSpringArmDistance(6, 14, null, 0.45, 3.5, 0.03);
    const inDelta = Math.abs(14 - pullIn);
    const outDelta = Math.abs(pullOut - 6);
    expect(inDelta).toBeGreaterThan(outDelta);
  });
});
