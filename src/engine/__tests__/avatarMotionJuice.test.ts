import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AvatarMotionJuice, JUICE_LIMITS } from '../avatarMotionJuice';
import { JOINT_LIMITS, computeAvatarJoints, computeLegJoints, locomotionPoseTargets } from '../avatarPoseRig';

describe('AvatarMotionJuice squash-and-stretch & volume conservation', () => {
  it('conserves volume (x * y * z ≈ 1) during build pop, jump, landing, and sit/stand, and settles back to (1, 1, 1)', () => {
    const juice = new AvatarMotionJuice();
    const pos = new THREE.Vector3(0, 0, 0);
    const dt = 1 / 60;

    const base = {
      worldPos: pos,
      worldYaw: 0,
      dt,
      time: 0,
      isMoving: false,
      isRunning: false,
      isJumping: false,
      isCrouching: false,
      isSeated: false,
      walkPhase: 0,
    };

    juice.step(base);

    // 1. Build/place downward stamp pop -> rebound -> settle
    juice.triggerBuildPop();
    let minBuildY = 1;
    let maxBuildY = 1;
    for (let i = 1; i <= 90; i++) {
      const out = juice.step({ ...base, time: i * dt });
      const vol = out.scale[0] * out.scale[1] * out.scale[2];
      expect(vol).toBeCloseTo(1, 4);
      minBuildY = Math.min(minBuildY, out.scale[1]);
      maxBuildY = Math.max(maxBuildY, out.scale[1]);
    }
    expect(minBuildY).toBeLessThan(0.992);
    expect(minBuildY).toBeGreaterThan(0.97);
    expect(maxBuildY).toBeLessThan(1.01);
    const settled = juice.snapshot();
    expect(settled.settleY).toBeCloseTo(0, 3);
    expect(settled.scale[0]).toBeCloseTo(1, 2);
    expect(settled.scale[1]).toBeCloseTo(1, 2);
    expect(settled.scale[2]).toBeCloseTo(1, 2);

    // 2. Jump stretch -> landing squash -> settle
    juice.triggerJumpStretch();
    const afterJump = juice.step({ ...base, time: 2, isJumping: true });
    expect(afterJump.scale[1]).toBeGreaterThan(1.02);
    expect(afterJump.scale[0] * afterJump.scale[1] * afterJump.scale[2]).toBeCloseTo(1, 4);

    juice.triggerLandingSquash(1);
    const afterLand = juice.step({ ...base, time: 2.05, isJumping: false });
    expect(afterLand.scale[1]).toBeLessThan(0.95);
    expect(afterLand.scale[0]).toBeGreaterThan(1.02);
    expect(afterLand.scale[0] * afterLand.scale[1] * afterLand.scale[2]).toBeCloseTo(1, 4);

    for (let i = 1; i <= 120; i++) {
      juice.step({ ...base, time: 2.05 + i * dt });
    }
    const rest = juice.snapshot();
    expect(rest.scale[1]).toBeCloseTo(1, 2);

    // 3. Sit settle squash & stand-up stretch pop
    const sitOut = juice.step({ ...base, time: 5, isSeated: true });
    expect(sitOut.scale[1]).toBeLessThan(0.98);
    const standOut = juice.step({ ...base, time: 5.1, isSeated: false });
    expect(standOut.scale[1]).toBeGreaterThan(1.02);
  });
});

describe('AvatarMotionJuice banking, lean, head-lead & teleport safety', () => {
  it('leans forward on acceleration, banks smoothly on sharp turns, and stays clamped across teleport spikes', () => {
    const juice = new AvatarMotionJuice();
    const pos = new THREE.Vector3(0, 0, 0);
    const dt = 1 / 60;

    juice.step({
      worldPos: pos, worldYaw: 0, dt, time: 0,
      isMoving: false, isRunning: false, isJumping: false, isCrouching: false, isSeated: false, walkPhase: 0,
    });

    // Accelerate into a run while turning left (+yaw)
    let yaw = 0;
    let maxLean = 0;
    let minBank = 0;
    let maxHeadLead = 0;
    for (let i = 1; i <= 40; i++) {
      yaw += 3.2 * dt;
      pos.x += Math.sin(yaw) * 12 * dt;
      pos.z += Math.cos(yaw) * 12 * dt;
      const out = juice.step({
        worldPos: pos, worldYaw: yaw, dt, time: i * dt,
        isMoving: true, isRunning: true, isJumping: false, isCrouching: false, isSeated: false, walkPhase: i * 0.25,
      });
      maxLean = Math.max(maxLean, out.accelLean);
      minBank = Math.min(minBank, out.turnBank);
      maxHeadLead = Math.max(maxHeadLead, out.headLeadYaw);
      expect(out.accelLean).toBeLessThanOrEqual(JUICE_LIMITS.maxLeanForward + 1e-6);
      expect(out.accelLean).toBeGreaterThanOrEqual(JUICE_LIMITS.maxLeanBack - 1e-6);
      expect(Math.abs(out.turnBank)).toBeLessThanOrEqual(JUICE_LIMITS.maxTurnBank + 1e-6);
      expect(Math.abs(out.headLeadYaw)).toBeLessThanOrEqual(JUICE_LIMITS.maxHeadLeadYaw + 1e-6);
    }
    expect(maxLean).toBeGreaterThan(0.05);
    expect(minBank).toBeLessThan(-0.04); // inward bank on left turn
    expect(maxHeadLead).toBeGreaterThan(0.08); // head leads into turn

    // Sudden stop triggers cushioned settle dip
    const stopOut = juice.step({
      worldPos: pos, worldYaw: yaw, dt, time: 1.0,
      isMoving: false, isRunning: false, isJumping: false, isCrouching: false, isSeated: false, walkPhase: 10,
    });
    expect(stopOut.scale[1]).toBeLessThan(0.99);

    // Teleport spike stays finite and clamped
    pos.set(500, 10, -400);
    const afterTeleport = juice.step({
      worldPos: pos, worldYaw: yaw, dt, time: 1.02,
      isMoving: false, isRunning: false, isJumping: false, isCrouching: false, isSeated: false, walkPhase: 10,
    });
    expect(Number.isFinite(afterTeleport.accelLean)).toBe(true);
    expect(Number.isFinite(afterTeleport.turnBank)).toBe(true);
    expect(Math.abs(afterTeleport.turnBank)).toBeLessThanOrEqual(JUICE_LIMITS.maxTurnBank);

    // Frozen mode snaps cleanly to neutral (1, 1, 1)
    const frozen = juice.step({
      worldPos: pos, worldYaw: yaw, dt, time: 2,
      isMoving: false, isRunning: false, isJumping: false, isCrouching: false, isSeated: false, walkPhase: 0,
      frozen: true,
    });
    expect(frozen.scale).toEqual([1, 1, 1]);
    expect(frozen.accelLean).toBe(0);
    expect(frozen.turnBank).toBe(0);
    expect(frozen.headLeadYaw).toBe(0);
  });
});

describe('Walk vs. Run distinction, interact reach, and joint clamps', () => {
  it('gives run tighter elbows (~75-90°) than walk and respects all joint clamps during run, interact, and idle shift', () => {
    const walk = locomotionPoseTargets({ phase: 1.2, isMoving: true, isRunning: false });
    const run = locomotionPoseTargets({ phase: 1.2, isMoving: true, isRunning: true });
    // Run has tighter elbow flex (~75–90°, i.e. < -1.2 rad) and forward lean
    expect(run.lElbow).toBeLessThan(-1.2);
    expect(run.lElbow).toBeLessThan(walk.lElbow - 0.5);
    expect(run.lean).toBeGreaterThan(walk.lean);

    // Interact reach & long-idle weight shift respect all joint limits
    for (const reach of [0, 0.3, 0.7, 1.0]) {
      for (const shift of [-1, 0, 1]) {
        const j = locomotionPoseTargets({
          phase: 1.1, isMoving: false, isRunning: false, interactReach: reach, idleWeightShift: shift,
        });
        expect(j.lElbow).toBeLessThanOrEqual(JOINT_LIMITS.elbowMax);
        expect(j.lElbow).toBeGreaterThanOrEqual(JOINT_LIMITS.elbowMin);
        expect(j.rElbow).toBeLessThanOrEqual(JOINT_LIMITS.elbowMax);
        expect(j.rElbow).toBeGreaterThanOrEqual(JOINT_LIMITS.elbowMin);
        expect(j.lKnee).toBeGreaterThanOrEqual(JOINT_LIMITS.kneeMin);
        expect(j.lKnee).toBeLessThanOrEqual(JOINT_LIMITS.kneeMax);
        expect(j.rKnee).toBeGreaterThanOrEqual(JOINT_LIMITS.kneeMin);
        expect(j.rKnee).toBeLessThanOrEqual(JOINT_LIMITS.kneeMax);
      }
    }
    const reaching = locomotionPoseTargets({ phase: 0, isMoving: false, interactReach: 1 });
    expect(reaching.rArm).toBeLessThan(-1.0);
  });

  it('blends smoothly across runBlend, lowers torsoY cleanly on real crouch, adapts jump pose to vy, and leans back on skid', () => {
    // 1. Smooth runBlend interpolation (no abrupt jump between walk and run)
    const p0 = locomotionPoseTargets({ phase: 1.2, isMoving: true, runBlend: 0 });
    const pHalf = locomotionPoseTargets({ phase: 1.2, isMoving: true, runBlend: 0.5 });
    const p1 = locomotionPoseTargets({ phase: 1.2, isMoving: true, runBlend: 1 });
    expect(pHalf.lElbow).toBeLessThan(p0.lElbow);
    expect(pHalf.lElbow).toBeGreaterThan(p1.lElbow);
    expect(pHalf.lean).toBeGreaterThan(p0.lean);
    expect(pHalf.lean).toBeLessThan(p1.lean);

    // 2. Real crouch (idle & crouch-walk): deep squat + exact torsoY drop so boots stay grounded
    const crouchIdle = locomotionPoseTargets({ phase: 0, isMoving: false, isCrouching: true, crouchBlend: 1 });
    expect(crouchIdle.lKnee).toBeGreaterThan(1.2);
    expect(crouchIdle.rKnee).toBeGreaterThan(1.2);
    expect(crouchIdle.torsoY).toBeLessThan(-0.3);
    const crouchIdleLegs = computeLegJoints(crouchIdle);
    expect(Math.abs(crouchIdleLegs.left.soleBottom.y)).toBeLessThan(0.06);
    expect(Math.abs(crouchIdleLegs.right.soleBottom.y)).toBeLessThan(0.06);

    const crouchWalk = locomotionPoseTargets({ phase: 1.1, isMoving: true, isCrouching: true, crouchBlend: 1 });
    expect(crouchWalk.lKnee).toBeGreaterThan(1.0);
    expect(crouchWalk.torsoY).toBeLessThan(-0.15);
    // Across a full crouch-walk cycle, knees stay <= 1.6 (no kneeling) and neither boot plunges far underground
    for (let i = 0; i < 12; i++) {
      const cw = locomotionPoseTargets({
        phase: (i / 12) * Math.PI * 2,
        isMoving: true,
        isCrouching: true,
        crouchBlend: 1,
      });
      expect(cw.lKnee).toBeLessThanOrEqual(1.6 + 1e-6);
      expect(cw.rKnee).toBeLessThanOrEqual(1.6 + 1e-6);
      const cwLegs = computeLegJoints(cw);
      expect(Math.min(cwLegs.left.soleBottom.y, cwLegs.right.soleBottom.y)).toBeGreaterThan(-0.1);
    }

    // 3. Jump rise, apex (vy = 0), and fall driven by vy + airBlend
    const rise = locomotionPoseTargets({ phase: 0, isMoving: true, isJumping: true, airBlend: 1, vy: 12.5 });
    const apex = locomotionPoseTargets({ phase: 0, isMoving: true, isJumping: true, airBlend: 1, vy: 0 });
    const fall = locomotionPoseTargets({ phase: 0, isMoving: true, isJumping: true, airBlend: 1, vy: -12.5 });
    expect(rise.lKnee).toBeGreaterThan(fall.lKnee + 0.5);
    expect(apex.lKnee).toBeGreaterThan(0.75);
    expect(apex.rKnee).toBeGreaterThan(0.5);
    expect(rise.lArm).toBeLessThan(fall.lArm - 0.5);
    expect(Math.abs(fall.lArmZ)).toBeGreaterThan(Math.abs(rise.lArmZ) + 0.25);

    // 4. Reversal skid pose eases smoothly via skidBlend and stays within all joint limits
    const skidHalf = locomotionPoseTargets({ phase: 0.7, isMoving: true, runBlend: 0.9, skidBlend: 0.5 });
    const skid = locomotionPoseTargets({ phase: 0.7, isMoving: true, runBlend: 0.9, skidBlend: 1 });
    expect(skidHalf.lean).toBeGreaterThan(skid.lean);
    expect(skid.lean).toBeLessThanOrEqual(-0.35);
    expect(skid.lLeg).toBeCloseTo(-0.45, 2);
    expect(skid.lKnee).toBeCloseTo(0.3, 2);
    expect(skid.lElbow).toBeCloseTo(-0.22, 2);
    expect(skid.lKnee).toBeGreaterThanOrEqual(JOINT_LIMITS.kneeMin);
    expect(skid.lKnee).toBeLessThanOrEqual(JOINT_LIMITS.kneeMax);
    expect(skid.lElbow).toBeGreaterThanOrEqual(JOINT_LIMITS.elbowMin);
    expect(skid.lElbow).toBeLessThanOrEqual(JOINT_LIMITS.elbowMax);
  });

  it('keeps running hands clear of the belt/torso in front view and drives upper-body follow-through smoothly', () => {
    let minLeftSpread = Infinity;
    let maxLeftSpread = -Infinity;
    for (let i = 0; i < 16; i++) {
      const ph = (i / 16) * Math.PI * 2;
      const run = locomotionPoseTargets({ phase: ph, isMoving: true, runBlend: 1 });
      const { left, right } = computeAvatarJoints(run);
      // Both fists must clear the belt half-width (0.64 ft) + fist radius (0.15 ft) across the full run cycle
      expect(left.hand.x).toBeLessThan(-0.74);
      expect(right.hand.x).toBeGreaterThan(0.74);
      expect(run.lElbow).toBeLessThanOrEqual(-1.3);
      expect(run.lElbow).toBeGreaterThanOrEqual(-1.58);
      minLeftSpread = Math.min(minLeftSpread, run.lArmZ);
      maxLeftSpread = Math.max(maxLeftSpread, run.lArmZ);
    }
    // High forward-punch cross-body swing is visibly present from the front
    expect(maxLeftSpread - minLeftSpread).toBeGreaterThan(0.08);

    // Upper-body follow-through: belt-line split lets torso counter-twist opposite to hips and eyes stay level
    const peakTwist = locomotionPoseTargets({ phase: Math.PI / 2, isMoving: true, runBlend: 1 });
    expect(peakTwist.hipYaw).toBeCloseTo(0.1, 3);
    expect(peakTwist.torsoYaw).toBeCloseTo(-peakTwist.hipYaw! * 1.7, 4);

    const peakRoll = locomotionPoseTargets({ phase: 0, isMoving: true, runBlend: 1 });
    expect(peakRoll.hipRoll).toBeCloseTo(0.045, 3);
    expect(peakRoll.torsoRoll).toBeCloseTo(-peakRoll.hipRoll! * 1.4, 4);
    expect(peakRoll.headCounterRoll).toBeCloseTo(-(peakRoll.hipRoll! + peakRoll.torsoRoll!) * 0.8, 4);
    expect(Math.abs(peakRoll.headBobPitch ?? 0)).toBeGreaterThan(0.0015);
  });

  it('triggers stop-settle knee dip & staggered stance on stop and landing squash on running jumps', () => {
    const juice = new AvatarMotionJuice();
    const pos = new THREE.Vector3(0, 0, 0);
    const dt = 1 / 60;
    // Run forward then stop
    juice.step({
      worldPos: pos, worldYaw: 0, dt, time: 0,
      isMoving: true, isRunning: true, isJumping: false, isCrouching: false, isSeated: false, walkPhase: 1.0, runBlend: 1,
    });
    pos.z += 13 * dt;
    juice.step({
      worldPos: pos, worldYaw: 0, dt, time: dt,
      isMoving: true, isRunning: true, isJumping: false, isCrouching: false, isSeated: false, walkPhase: 1.2, runBlend: 1,
    });
    const stopped = juice.step({
      worldPos: pos, worldYaw: 0, dt, time: 2 * dt,
      isMoving: false, isRunning: false, isJumping: false, isCrouching: false, isSeated: false, walkPhase: 1.2, runBlend: 0,
    });
    expect(Math.abs(stopped.stopStagger)).toBeGreaterThan(0.8);
    expect(stopped.stopSettleDip).toBeGreaterThan(0);

    // Running jump takeoff -> landing triggers subtle landing squash & knee dip (and settles >= 0)
    juice.step({
      worldPos: pos, worldYaw: 0, dt, time: 0.5,
      isMoving: true, isRunning: true, isJumping: true, isCrouching: false, isSeated: false, walkPhase: 2.0, runBlend: 1,
    });
    const landed = juice.step({
      worldPos: pos, worldYaw: 0, dt, time: 0.5 + dt,
      isMoving: true, isRunning: true, isJumping: false, isCrouching: false, isSeated: false, walkPhase: 2.2, runBlend: 1,
    });
    expect(landed.scale[1]).toBeLessThan(0.96);
    expect(landed.landingKneeDip).toBeGreaterThan(0);
    expect(landed.settleY).toBeGreaterThanOrEqual(0);
  });

  it('triggers subtle squash on crouch enter and stretch on crouch exit', () => {
    const juice = new AvatarMotionJuice();
    const pos = new THREE.Vector3(0, 0, 0);
    juice.step({
      worldPos: pos, worldYaw: 0, dt: 1 / 60, time: 0,
      isMoving: false, isRunning: false, isJumping: false, isCrouching: false, isSeated: false, walkPhase: 0,
    });
    const down = juice.step({
      worldPos: pos, worldYaw: 0, dt: 1 / 60, time: 1 / 60,
      isMoving: false, isRunning: false, isJumping: false, isCrouching: true, isSeated: false, walkPhase: 0,
    });
    expect(down.scale[1]).toBeLessThan(0.96);

    const up = juice.step({
      worldPos: pos, worldYaw: 0, dt: 1 / 60, time: 2 / 60,
      isMoving: false, isRunning: false, isJumping: false, isCrouching: false, isSeated: false, walkPhase: 0,
    });
    expect(up.scale[1]).toBeGreaterThan(1.02);
  });
});
