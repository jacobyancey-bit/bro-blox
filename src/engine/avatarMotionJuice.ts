/**
 * Pure Nintendo-style locomotion juice, squash-and-stretch, banking, head-lead look,
 * cushioned stop settle, long-idle weight shift, and sit/interact pulses for CozyAvatar.
 *
 * Strictly visual-only (applied to `visualRoot` anchored at y = 0.000 ft, torso lean/bank,
 * and head lead) so collision radius (0.85 ft), boot grounding (y = 0.082 ft), and
 * AvatarPhysicsFrame colliders remain 100% accurate.
 */
import * as THREE from 'three';
import { Spring, squashScale } from './juice/spring';

export interface AvatarMotionJuiceInput {
  /** Avatar root world position (feet at y = 0) */
  worldPos: THREE.Vector3;
  /** Avatar facing yaw in world space (radians) */
  worldYaw: number;
  dt: number;
  time: number;
  isMoving: boolean;
  isRunning: boolean;
  isJumping: boolean;
  isCrouching: boolean;
  isSeated: boolean;
  walkPhase: number;
  /** Optional desired look-ahead yaw in world space (e.g. targeted build tile or interactable) */
  lookTargetYaw?: number | null;
  /** Frozen gallery snapshot mode: resets all dynamic springs/impulses to deterministic neutral */
  frozen?: boolean;
}

export interface AvatarMotionJuiceOutput {
  /** Volume-preserving squash & stretch scale [x, y, z] for `visualRoot` (anchored at y = 0) */
  scale: [number, number, number];
  /** Forward/back pitch lean from acceleration & cushioned run-stop settle (radians) */
  accelLean: number;
  /** Inward roll bank during turns (radians) */
  turnBank: number;
  /** Vertical settle/cushioned dip offset (feet) */
  settleY: number;
  /** Head yaw leading ahead of torso toward turn or targeted tile/interactable (radians) */
  headLeadYaw: number;
  /** Subtle head pitch responding to lean/bounce (radians) */
  headPitch: number;
  /** Long-idle weight shift [-1..1] (0 while moving or short idle) */
  idleWeightShift: number;
  /** Active interact/door-toggle reach blend [0..1] */
  interactReach: number;
}

export const JUICE_LIMITS = {
  maxLeanForward: 0.2,
  maxLeanBack: -0.12,
  maxTurnBank: 0.16,
  maxHeadLeadYaw: 0.42,
  minSquashY: 0.86,
  maxStretchY: 1.12,
} as const;

const TELEPORT_RESET_DIST = 2.5;
const MAX_DT = 0.08;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function wrapAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

/**
 * Stateful Nintendo motion-juice controller (one instance per live CozyAvatar).
 */
export class AvatarMotionJuice {
  private initialized = false;
  private prevPos = new THREE.Vector3();
  private prevYaw = 0;
  private prevForwardSpeed = 0;
  private prevWorldVy = 0;
  private wasAirborne = false;
  private wasRunning = false;
  private wasSeated = false;
  private wasCrouching = false;
  private idleSeconds = 0;
  private interactTimer = 0;

  // Volume-preserving vertical stretch spring (ζ ≈ 0.45: readable Nintendo pop with crisp settle)
  private squashSpring = new Spring(1, 1, { stiffness: 190, damping: 12.5 });
  // Cushioned stop-overshoot dip spring (settled at 0)
  private settleSpring = new Spring(0, 0, { stiffness: 155, damping: 12 });
  // Smooth damped lean, bank, and head-lead states
  private leanVal = 0;
  private bankVal = 0;
  private headYawVal = 0;
  private headPitchVal = 0;
  private weightShiftVal = 0;

  reset(): void {
    this.initialized = false;
    this.prevForwardSpeed = 0;
    this.prevWorldVy = 0;
    this.wasAirborne = false;
    this.wasRunning = false;
    this.wasSeated = false;
    this.wasCrouching = false;
    this.idleSeconds = 0;
    this.interactTimer = 0;
    this.squashSpring.target = 1;
    this.squashSpring.snap();
    this.settleSpring.target = 0;
    this.settleSpring.snap();
    this.leanVal = 0;
    this.bankVal = 0;
    this.headYawVal = 0;
    this.headPitchVal = 0;
    this.weightShiftVal = 0;
  }

  /** Trigger a subtle, cozy build/place micro-tap (`~0.975 -> 1.015 -> 1.0`). */
  triggerBuildPop(intensity = 1): void {
    const k = clamp(intensity, 0.25, 1);
    this.squashSpring.value = Math.min(this.squashSpring.value, 1 - 0.025 * k);
    this.squashSpring.velocity = Math.max(this.squashSpring.velocity, 0.42 * k);
    this.settleSpring.velocity = Math.min(this.settleSpring.velocity, -0.12 * k);
  }

  /** Trigger a crisp interact (`E`) / door-toggle reach gesture + micro pop. */
  triggerInteract(): void {
    this.interactTimer = 0.36;
    this.squashSpring.velocity += 0.55;
  }

  /** Trigger an explicit jump takeoff stretch or landing squash (also auto-detected from motion). */
  triggerJumpStretch(): void {
    this.squashSpring.value = Math.max(this.squashSpring.value, 1.075);
    this.squashSpring.velocity = Math.max(this.squashSpring.velocity, 0.55);
  }

  triggerLandingSquash(intensity = 1): void {
    const k = clamp(intensity, 0.35, 1.25);
    this.squashSpring.value = Math.min(this.squashSpring.value, 1 - 0.12 * k);
    this.squashSpring.velocity = Math.max(this.squashSpring.velocity, 0.95 * k);
    this.settleSpring.velocity = Math.min(this.settleSpring.velocity, -0.65 * k);
  }

  step(input: AvatarMotionJuiceInput): AvatarMotionJuiceOutput {
    if (input.frozen) {
      this.reset();
      return this.snapshot();
    }

    const dt = clamp(input.dt, 0, MAX_DT);
    if (!this.initialized || dt <= 1e-6) {
      this.prevPos.copy(input.worldPos);
      this.prevYaw = input.worldYaw;
      this.wasAirborne = input.isJumping;
      this.wasRunning = input.isRunning;
      this.wasSeated = input.isSeated;
      this.wasCrouching = input.isCrouching;
      this.initialized = true;
      return this.snapshot();
    }

    // Teleport / warp guard: reset kinematics cleanly without lean/bank/squash spikes
    const dx = input.worldPos.x - this.prevPos.x;
    const dy = input.worldPos.y - this.prevPos.y;
    const dz = input.worldPos.z - this.prevPos.z;
    if (Math.hypot(dx, dy, dz) > TELEPORT_RESET_DIST) {
      this.prevPos.copy(input.worldPos);
      this.prevYaw = input.worldYaw;
      this.prevForwardSpeed = 0;
      this.prevWorldVy = 0;
      this.leanVal *= 0.25;
      this.bankVal *= 0.25;
      return this.snapshot();
    }

    const vx = dx / dt;
    const vy = dy / dt;
    const vz = dz / dt;

    // Forward speed along avatar's facing vector (+sin(yaw), +cos(yaw))
    const fwdX = Math.sin(input.worldYaw);
    const fwdZ = Math.cos(input.worldYaw);
    const forwardSpeed = clamp(vx * fwdX + vz * fwdZ, -18, 18);
    const forwardAccel = clamp((forwardSpeed - this.prevForwardSpeed) / dt, -55, 55);
    const yawRate = clamp(wrapAngle(input.worldYaw - this.prevYaw) / dt, -10, 10);

    this.prevPos.copy(input.worldPos);
    this.prevYaw = input.worldYaw;

    // 1. Jump takeoff stretch & landing squash
    if (!this.wasAirborne && (input.isJumping || vy > 3.5)) {
      this.triggerJumpStretch();
    } else if ((this.wasAirborne && !input.isJumping && this.prevWorldVy < -1.8) || (this.prevWorldVy < -4.2 && vy >= -0.6)) {
      this.triggerLandingSquash(Math.abs(this.prevWorldVy) / 13);
    }
    this.wasAirborne = input.isJumping || vy > 2.5 || vy < -2.2;
    this.prevWorldVy = vy;

    // 2. Cushioned stop overshoot / settle when releasing from a run
    if ((this.wasRunning && !input.isMoving) || (this.prevForwardSpeed > 6.0 && forwardSpeed < 2.2)) {
      this.squashSpring.value = Math.min(this.squashSpring.value, 0.96);
      this.squashSpring.velocity = Math.max(this.squashSpring.velocity, 0.75);
      this.settleSpring.velocity = Math.min(this.settleSpring.velocity, -0.45);
      this.leanVal = clamp(this.leanVal + 0.06, JUICE_LIMITS.maxLeanBack, JUICE_LIMITS.maxLeanForward);
    }
    this.wasRunning = input.isRunning;
    this.prevForwardSpeed = forwardSpeed;

    // 3. Sit / Stand settle squash & stretch pop
    if (!this.wasSeated && input.isSeated) {
      this.squashSpring.value = Math.min(this.squashSpring.value, 0.93);
      this.squashSpring.velocity = Math.max(this.squashSpring.velocity, 0.65);
    } else if (this.wasSeated && !input.isSeated) {
      this.squashSpring.value = Math.max(this.squashSpring.value, 1.05);
      this.squashSpring.velocity = Math.max(this.squashSpring.velocity, 0.5);
    }
    this.wasSeated = input.isSeated;

    // 3b. Crouch enter / exit subtle Nintendo pop (squash on down, stretch on stand)
    if (!this.wasCrouching && input.isCrouching) {
      this.squashSpring.value = Math.min(this.squashSpring.value, 0.92);
      this.squashSpring.velocity = Math.max(this.squashSpring.velocity, 0.55);
    } else if (this.wasCrouching && !input.isCrouching) {
      this.squashSpring.value = Math.max(this.squashSpring.value, 1.05);
      this.squashSpring.velocity = Math.max(this.squashSpring.velocity, 0.45);
    }
    this.wasCrouching = input.isCrouching;

    // 4. Acceleration lean & inward turn bank
    const speedLean = input.isRunning ? 0.075 : input.isMoving ? 0.032 : 0;
    const targetLean = clamp(
      speedLean + forwardAccel * 0.0032 + (this.interactTimer > 0 ? 0.07 * (this.interactTimer / 0.36) : 0),
      JUICE_LIMITS.maxLeanBack,
      JUICE_LIMITS.maxLeanForward
    );
    // Turning left (+yawRate) banks inward toward -X (negative Z roll in Three.js)
    const speedFactor = clamp(Math.abs(forwardSpeed) / 10, 0.25, 1.1);
    const targetBank = clamp(-yawRate * 0.032 * speedFactor, -JUICE_LIMITS.maxTurnBank, JUICE_LIMITS.maxTurnBank);

    const smoothLean = Math.min(1, dt * 10);
    const smoothBank = Math.min(1, dt * 11);
    this.leanVal += (targetLean - this.leanVal) * smoothLean;
    this.bankVal += (targetBank - this.bankVal) * smoothBank;

    // 5. Head-lead look (turns slightly ahead of torso toward turn direction or targeted build tile)
    let targetHeadYaw = clamp(yawRate * 0.065, -JUICE_LIMITS.maxHeadLeadYaw, JUICE_LIMITS.maxHeadLeadYaw);
    if (typeof input.lookTargetYaw === 'number' && Number.isFinite(input.lookTargetYaw)) {
      const rel = wrapAngle(input.lookTargetYaw - input.worldYaw);
      targetHeadYaw = clamp(rel * 0.55, -JUICE_LIMITS.maxHeadLeadYaw, JUICE_LIMITS.maxHeadLeadYaw);
    }
    const targetHeadPitch = clamp(-this.leanVal * 0.35 + (input.isJumping ? -0.06 : 0), -0.18, 0.14);
    this.headYawVal += (targetHeadYaw - this.headYawVal) * Math.min(1, dt * 12);
    this.headPitchVal += (targetHeadPitch - this.headPitchVal) * Math.min(1, dt * 10);

    // 6. Long-idle weight shift (gentle stance sway after > 2s of calm standing)
    const isCalmIdle = !input.isMoving && !input.isJumping && !input.isCrouching && !input.isSeated;
    if (isCalmIdle) {
      this.idleSeconds = Math.min(20, this.idleSeconds + dt);
    } else {
      this.idleSeconds = 0;
    }
    const shiftRamp = clamp((this.idleSeconds - 2.0) / 1.5, 0, 1);
    const targetShift = shiftRamp * Math.sin(input.time * 0.65);
    this.weightShiftVal += (targetShift - this.weightShiftVal) * Math.min(1, dt * 5);

    // 7. Interact (`E`) reach envelope
    if (this.interactTimer > 0) {
      this.interactTimer = Math.max(0, this.interactTimer - dt);
    }

    // 8. Step volume-preserving squash spring & settle dip spring
    this.squashSpring.target = input.isJumping ? 1.04 : 1.0;
    this.squashSpring.step(dt);
    this.squashSpring.value = clamp(this.squashSpring.value, JUICE_LIMITS.minSquashY, JUICE_LIMITS.maxStretchY);

    this.settleSpring.target = 0;
    this.settleSpring.step(dt);
    this.settleSpring.value = clamp(this.settleSpring.value, -0.14, 0.08);

    return this.snapshot();
  }

  snapshot(): AvatarMotionJuiceOutput {
    const t = this.interactTimer / 0.36;
    // Smooth bell curve for interact reach (quick extend, cushioned retract)
    const reach = t > 0 ? Math.sin(t * Math.PI) : 0;
    return {
      scale: squashScale(this.squashSpring.value),
      accelLean: this.leanVal,
      turnBank: this.bankVal,
      settleY: this.settleSpring.value,
      headLeadYaw: this.headYawVal,
      headPitch: this.headPitchVal,
      idleWeightShift: this.weightShiftVal,
      interactReach: reach,
    };
  }
}
