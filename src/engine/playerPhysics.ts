/**
 * Pure, framework-independent Player Kinematics Engine (feet & seconds).
 * Supports smooth ground acceleration/friction, coyote time, jump buffering,
 * variable jump cut on early Space release, and snappy fall gravity.
 */
export interface PlayerKinematicsConfig {
  walkSpeed: number;
  runSpeed: number;
  crouchSpeed: number;
  groundAccel: number;
  groundFriction: number;
  airAccel: number;
  gravity: number;
  fallGravityMult: number;
  jumpVelocity: number;
  jumpCut: number;
  maxFallSpeed: number;
  coyoteTime: number;
  jumpBuffer: number;
}

export const DEFAULT_PLAYER_KINEMATICS: PlayerKinematicsConfig = {
  walkSpeed: 8.2,
  runSpeed: 13.5,
  crouchSpeed: 4.8,
  groundAccel: 70,
  groundFriction: 55,
  airAccel: 22,
  gravity: 34,
  fallGravityMult: 1.55,
  jumpVelocity: 12.5,
  jumpCut: 0.5,
  maxFallSpeed: 60,
  coyoteTime: 0.12,
  jumpBuffer: 0.14,
};

export interface PlayerKinematicsState {
  vx: number;
  vy: number;
  vz: number;
  y: number;
  grounded: boolean;
  coyoteTimer: number;
  jumpBufferTimer: number;
}

export interface PlayerKinematicsInput {
  /** Normalized horizontal wish direction in world XZ */
  wishX: number;
  wishZ: number;
  running: boolean;
  crouching: boolean;
  jumpPressed: boolean;
  jumpHeld: boolean;
  dt: number;
}

export interface KinematicsStepResult {
  dx: number;
  dz: number;
  jumped: boolean;
  landed: boolean;
  horizSpeed: number;
}

/**
 * Advances player velocity & vertical state by `dt` seconds without allocations.
 */
export function stepPlayerKinematics(
  state: PlayerKinematicsState,
  input: PlayerKinematicsInput,
  cfg: PlayerKinematicsConfig = DEFAULT_PLAYER_KINEMATICS
): KinematicsStepResult {
  const dt = Math.min(Math.max(input.dt, 0), 0.05);
  const maxSpeed = input.crouching
    ? cfg.crouchSpeed
    : input.running
    ? cfg.runSpeed
    : cfg.walkSpeed;

  const wishMag = Math.hypot(input.wishX, input.wishZ);
  const targetVx = wishMag > 0.001 ? (input.wishX / wishMag) * maxSpeed : 0;
  const targetVz = wishMag > 0.001 ? (input.wishZ / wishMag) * maxSpeed : 0;

  // Horizontal acceleration or friction
  const rate = state.grounded
    ? wishMag > 0.001
      ? cfg.groundAccel
      : cfg.groundFriction
    : cfg.airAccel;

  const maxDelta = rate * dt;
  const dvx = targetVx - state.vx;
  const dvz = targetVz - state.vz;
  const dvMag = Math.hypot(dvx, dvz);
  if (dvMag <= maxDelta || dvMag < 0.0001) {
    state.vx = targetVx;
    state.vz = targetVz;
  } else {
    state.vx += (dvx / dvMag) * maxDelta;
    state.vz += (dvz / dvMag) * maxDelta;
  }

  // Coyote time & jump buffer timers
  if (state.grounded) {
    state.coyoteTimer = cfg.coyoteTime;
  } else {
    state.coyoteTimer = Math.max(0, state.coyoteTimer - dt);
  }

  if (input.jumpPressed) {
    state.jumpBufferTimer = cfg.jumpBuffer;
  } else {
    state.jumpBufferTimer = Math.max(0, state.jumpBufferTimer - dt);
  }

  let jumped = false;
  if (state.jumpBufferTimer > 0 && state.coyoteTimer > 0) {
    state.vy = cfg.jumpVelocity;
    state.grounded = false;
    state.coyoteTimer = 0;
    state.jumpBufferTimer = 0;
    jumped = true;
  }

  // Variable jump height cut when player releases Space early while ascending
  if (!input.jumpHeld && state.vy > 0) {
    state.vy *= Math.pow(cfg.jumpCut, dt * 12);
  }

  // Gravity & landing
  const grav = state.vy < 0 ? cfg.gravity * cfg.fallGravityMult : cfg.gravity;
  state.vy = Math.max(-cfg.maxFallSpeed, state.vy - grav * dt);
  state.y += state.vy * dt;

  let landed = false;
  if (state.y <= 0) {
    if (!state.grounded && state.vy < -1.5) landed = true;
    state.y = 0;
    state.vy = 0;
    state.grounded = true;
  }

  return {
    dx: state.vx * dt,
    dz: state.vz * dt,
    jumped,
    landed,
    horizSpeed: Math.hypot(state.vx, state.vz),
  };
}
