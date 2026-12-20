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
  /** Smooth 0..1 run blend (avoids boolean snaps in lean/bob) */
  runBlend?: number;
  /** Current vertical stride bounce offset (feet) for spring-lagged head bob */
  bodyBounceY?: number;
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
  /** Vertical settle/cushioned dip offset (feet, clamped >= 0 so boots never sink below floor) */
  settleY: number;
  /** Head yaw leading ahead of torso toward turn or targeted tile/interactable (radians) */
  headLeadYaw: number;
  /** Subtle head pitch responding to lean/bounce (radians) */
  headPitch: number;
  /** Spring-lagged vertical head bob offset relative to torso (~60-80ms lag, feet) */
  headBobY: number;
  /** Brief knee-dip settle [0..1] when stopping from walk/run (~250ms) */
  stopSettleDip: number;
  /** Staggered stop stance [-1..1] that relaxes smoothly to idle over ~0.6s */
  stopStagger: number;
  /** Brief knee-dip [0..1] on jump landing (keeps boots planted on y = 0) */
  landingKneeDip: number;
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
  private wasMoving = false;
  private wasSeated = false;
  private wasCrouching = false;
  private idleSeconds = 0;
  private interactTimer = 0;
  private stopDipTimer = 0;
  private stopDipDuration = 0.25;
  private stopStaggerVal = 0;
  private landingDipTimer = 0;

  // Volume-preserving vertical stretch spring (stiffness 380, damping 28 => crisp, non-bouncy recovery)
  private squashSpring = new Spring(1, 1, { stiffness: 380, damping: 28 });
  // Cushioned stop-overshoot dip spring (settled at 0)
  private settleSpring = new Spring(0, 0, { stiffness: 185, damping: 16 });
  // Spring-lagged head vertical bob (heavily damped for subtle, steady over-the-shoulder motion)
  private headBobSpring = new Spring(0, 0, { stiffness: 260, damping: 28 });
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
    this.wasMoving = false;
    this.wasSeated = false;
    this.wasCrouching = false;
    this.idleSeconds = 0;
    this.interactTimer = 0;
    this.stopDipTimer = 0;
    this.stopStaggerVal = 0;
    this.landingDipTimer = 0;
    this.squashSpring.target = 1;
    this.squashSpring.snap();
    this.settleSpring.target = 0;
    this.settleSpring.snap();
    this.headBobSpring.target = 0;
    this.headBobSpring.snap();
    this.leanVal = 0;
    this.bankVal = 0;
    this.headYawVal = 0;
    this.headPitchVal = 0;
    this.weightShiftVal = 0;
  }

  /** Trigger a light, grounded build/place simple pop (no vertical jump or torso bounce). */
  triggerBuildPop(intensity = 1): void {
    const k = clamp(intensity, 0.25, 1);
    this.squashSpring.value = Math.min(this.squashSpring.value, 1 - 0.016 * k);
    this.squashSpring.velocity = Math.max(this.squashSpring.velocity, 0.28 * k);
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
    this.squashSpring.value = Math.min(this.squashSpring.value, 1 - 0.1 * k);
    this.squashSpring.velocity = Math.max(this.squashSpring.velocity, 0.85 * k);
    this.landingDipTimer = 0.22;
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
      this.wasMoving = input.isMoving;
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

    // 1. Jump takeoff stretch & landing squash (triggers on both idle and running landings!)
    if (!this.wasAirborne && (input.isJumping || vy > 3.5)) {
      this.triggerJumpStretch();
    } else if ((this.wasAirborne && !input.isJumping) || (this.prevWorldVy < -4.2 && vy >= -0.6)) {
      this.triggerLandingSquash(Math.max(0.55, Math.abs(this.prevWorldVy) / 13));
    }
    this.wasAirborne = input.isJumping || vy > 2.5 || vy < -2.2;
    this.prevWorldVy = vy;

    // 2. Cushioned stop settle: knee dip (~260-320ms) + staggered stance relaxing over ~0.6s
    if (this.wasMoving && !input.isMoving && !input.isJumping && !input.isSeated) {
      const fastStop = this.wasRunning || this.prevForwardSpeed > 6.2;
      this.stopDipDuration = fastStop ? 0.32 : 0.25;
      this.stopDipTimer = this.stopDipDuration;
      this.stopStaggerVal = Math.sin(input.walkPhase) >= 0 ? 1 : -1;
      if (fastStop) {
        this.squashSpring.value = Math.min(this.squashSpring.value, 0.945);
        this.squashSpring.velocity = Math.max(this.squashSpring.velocity, 0.85);
        this.leanVal = clamp(this.leanVal + 0.08, JUICE_LIMITS.maxLeanBack, JUICE_LIMITS.maxLeanForward);
      }
    } else if (input.isMoving) {
      this.stopDipTimer = 0;
      this.stopStaggerVal = 0;
    }
    if (this.stopDipTimer > 0) this.stopDipTimer = Math.max(0, this.stopDipTimer - dt);
    if (this.landingDipTimer > 0) this.landingDipTimer = Math.max(0, this.landingDipTimer - dt);
    if (Math.abs(this.stopStaggerVal) > 1e-4 && !input.isMoving) {
      // Relax staggered stance smoothly to neutral idle over ~0.6s
      const step = dt / 0.6;
      this.stopStaggerVal =
        this.stopStaggerVal > 0 ? Math.max(0, this.stopStaggerVal - step) : Math.min(0, this.stopStaggerVal + step);
    }
    this.wasMoving = input.isMoving;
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

    // 4. Acceleration lean & inward turn bank (blended via runBlend, zero boolean snaps)
    const runRatio = input.runBlend !== undefined ? clamp(input.runBlend, 0, 1) : input.isRunning ? 1 : 0;
    const speedLean = input.isMoving ? 0.032 + 0.043 * runRatio : 0;
    const targetLean = clamp(
      speedLean + forwardAccel * 0.0032 + (this.interactTimer > 0 ? 0.07 * (this.interactTimer / 0.36) : 0),
      JUICE_LIMITS.maxLeanBack,
      JUICE_LIMITS.maxLeanForward
    );
    // Turning left (+yawRate) banks inward toward -X (negative Z roll in Three.js)
    const speedFactor = clamp(Math.abs(forwardSpeed) / 7.5, 0.3, 1.15);
    const targetBank = clamp(-yawRate * 0.044 * speedFactor, -JUICE_LIMITS.maxTurnBank, JUICE_LIMITS.maxTurnBank);

    const smoothLean = Math.min(1, dt * 10);
    const smoothBank = Math.min(1, dt * 11);
    this.leanVal += (targetLean - this.leanVal) * smoothLean;
    this.bankVal += (targetBank - this.bankVal) * smoothBank;

    // 5. Head-lead look (turns ahead of torso into corners or toward targeted build tile)
    let targetHeadYaw = clamp(yawRate * 0.085, -JUICE_LIMITS.maxHeadLeadYaw, JUICE_LIMITS.maxHeadLeadYaw);
    if (typeof input.lookTargetYaw === 'number' && Number.isFinite(input.lookTargetYaw)) {
      const rel = wrapAngle(input.lookTargetYaw - input.worldYaw);
      targetHeadYaw = clamp(rel * 0.55, -JUICE_LIMITS.maxHeadLeadYaw, JUICE_LIMITS.maxHeadLeadYaw);
    }
    const targetHeadPitch = clamp(-this.leanVal * 0.22 + (input.isJumping ? -0.04 : 0), -0.12, 0.10);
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

    // 8. Step volume-preserving squash spring, settle spring, and lagged head-bob spring
    this.squashSpring.target = input.isJumping ? 1.04 : 1.0;
    this.squashSpring.step(dt);
    this.squashSpring.value = clamp(this.squashSpring.value, JUICE_LIMITS.minSquashY, JUICE_LIMITS.maxStretchY);

    this.settleSpring.target = 0;
    this.settleSpring.step(dt);
    this.settleSpring.value = clamp(this.settleSpring.value, 0, 0.08);

    // Head lags vertical stride bounce by ~60-80ms via spring
    this.headBobSpring.target = input.bodyBounceY ?? 0;
    this.headBobSpring.step(dt);
    this.headBobSpring.value = clamp(this.headBobSpring.value, -0.06, 0.12);

    return this.snapshot();
  }

  snapshot(): AvatarMotionJuiceOutput {
    const t = this.interactTimer / 0.36;
    // Smooth bell curve for interact reach (quick extend, cushioned retract)
    const reach = t > 0 ? Math.sin(t * Math.PI) : 0;
    const stopDipT = clamp(this.stopDipTimer / Math.max(0.01, this.stopDipDuration), 0, 1);
    const stopSettleDip = stopDipT > 0 ? Math.sin(stopDipT * Math.PI) : 0;
    const landDipT = this.landingDipTimer / 0.22;
    const landingKneeDip = landDipT > 0 ? Math.sin(landDipT * Math.PI) : 0;
    // Subtle relative vertical lag (gentle micro-settle without excessive head bob)
    const headBobY = clamp((this.headBobSpring.value - this.headBobSpring.target) * 0.35, -0.015, 0.015);
    return {
      scale: squashScale(this.squashSpring.value),
      accelLean: this.leanVal,
      turnBank: this.bankVal,
      settleY: this.settleSpring.value,
      headLeadYaw: this.headYawVal,
      headPitch: this.headPitchVal,
      headBobY,
      stopSettleDip,
      stopStagger: this.stopStaggerVal,
      landingKneeDip,
      idleWeightShift: this.weightShiftVal,
      interactReach: reach,
    };
  }
}
