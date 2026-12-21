import type { VehicleTerrainKind } from './vehicleAudio';

export type VehicleGear = 'P' | 'R' | 'N' | '1' | '2' | '3' | '4';

export interface VehicleKinematicsState {
  x: number;
  y: number;
  z: number;
  rotationY: number;
  speedFtS: number;
  steerAngleRad: number;
  wheelSpinRad: number;
  isPeelingOut: boolean;
  /** Spring-damper chassis suspension pitch (rad: +nose down / -nose up squat) */
  pitchRad?: number;
  pitchVel?: number;
  /** Spring-damper chassis body roll (rad: +leans right/-X on left turn, -leans left/+X on right turn) */
  rollRad?: number;
  rollVel?: number;
  /** Dynamic sprung-body-only pitch (launch squat / brake dive, separate from road slope) */
  bodyPitchRad?: number;
  /** Dynamic sprung-body-only roll (centripetal corner lean, separate from road slope) */
  bodyRollRad?: number;
  /** Spring-damper vertical chassis heave (ft) */
  heaveFt?: number;
  heaveVel?: number;
  /** Subtle pneumatic tire vertical deflate factor (~0.955 at rest, ~0.935 under load) */
  tireSquashY?: number;
  /** Smoothed throttle pedal [0..1] for silky weight transfer */
  throttleSmooth?: number;
  /** Lateral drift velocity (ft/s) damped by per-terrain tire grip */
  lateralVel?: number;
  /** Current automatic transmission gear */
  gear?: VehicleGear;
  /** Live engine RPM (750..6800) */
  rpm?: number;
  /** Live speed in MPH */
  mph?: number;
  /** Live exterior signal states */
  braking?: boolean;
  reversing?: boolean;
  turnSignal?: -1 | 0 | 1;
}

export interface VehicleDriveInput {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  handbrake: boolean;
  terrain: VehicleTerrainKind;
  /** Whether the fuel tank has gas remaining (defaults to true) */
  hasFuel?: boolean;
  /** Optional 4-wheel ground height sampler for real slope pitch/roll */
  groundHeightAt?: (wx: number, wz: number) => number;
  /** Optional solid-wall collision check for the 4 vehicle corners */
  isSolidAt?: (wx: number, wz: number) => boolean;
}

export type VehicleSeatId = 'driver' | 'rear_left' | 'rear_right';

export function getVehicleSeatDoorNode(seat: VehicleSeatId): string {
  if (seat === 'rear_left') return 'Door_Leaf_Rear_L';
  if (seat === 'rear_right') return 'Door_Leaf_Rear_R';
  return 'Door_Leaf_Driver';
}

/** Local-space seated anchor for front driver or rear passenger seats. */
export function getVehicleSeatLocal(specId: string, seat: VehicleSeatId = 'driver'): [number, number, number] {
  const drv = getVehicleDriverSeatLocal(specId);
  if (seat === 'rear_left') return [drv[0], drv[1], drv[2] - 2.10];
  if (seat === 'rear_right') return [-drv[0], drv[1], drv[2] - 2.10];
  return drv;
}

/** Local-space stand-by-door position right outside the chosen door. */
export function getVehicleDoorStandForSeat(specId: string, seat: VehicleSeatId = 'driver'): [number, number, number] {
  const s = getVehicleSeatLocal(specId, seat);
  const sideX = seat === 'rear_right' ? -4.25 : 4.25;
  return [sideX, 0, s[2] + 0.10];
}

/** Fuel burned (percentage points out of 100) during a simulation step. */
export function computeFuelBurnPct(
  speedFtS: number,
  throttleActive: boolean,
  isPeelingOut: boolean,
  dt: number
): number {
  if (dt <= 0) return 0;
  const idleBurn = 0.04;
  const speedBurn = Math.min(0.45, Math.abs(speedFtS) * 0.011);
  const loadBurn = isPeelingOut ? 0.42 : throttleActive ? 0.16 : 0;
  return (idleBurn + speedBurn + loadBurn) * Math.min(dt, 0.1);
}

export interface VehicleTransitionPose {
  avatarPos: [number, number, number];
  avatarYaw: number;
  seated: boolean;
  seatLiftY: number;
  driverDoorOpen: boolean;
}

export function isDrivableVehicleSpec(specId: string): boolean {
  return specId.startsWith('base_chassis_');
}

/**
 * Local-space avatar root anchor [x, y, z] for sitting flush in the LEFT-hand driver's seat
 * (Three.js Y-up, +Z forward => +X is driver's left side). Since CozyAvatar's seated thighs
 * sit 1.905 ft above the avatar root, root Y = seatCushionY - 1.905 keeps her seated inside
 * the cab cleanly below the roof line.
 */
export function getVehicleDriverSeatLocal(specId: string): [number, number, number] {
  if (specId === 'base_chassis_car_sedan') return [1.30, 0.16, 0.20];
  if (specId === 'base_chassis_van') return [1.30, 0.56, 3.70];
  return [1.30, 0.64, 2.00];
}

/** Local-space 1st-person cockpit eye position [x, y, z] behind the steering wheel & windshield. */
export function getVehicleDriverEyeLocal(specId: string): [number, number, number] {
  const seat = getVehicleDriverSeatLocal(specId);
  return [seat[0], seat[1] + 4.18, seat[2] + 0.22];
}

/** Local-space stand-by-door position [x, y, z] right next to the left driver's door (+X side). */
export function getVehicleDoorStandLocal(specId: string): [number, number, number] {
  const seat = getVehicleDriverSeatLocal(specId);
  return [4.25, 0, seat[2] + 0.15];
}

export function vehicleLocalToWorld(
  origin: readonly [number, number, number],
  rotationY: number,
  local: readonly [number, number, number]
): [number, number, number] {
  const cos = Math.cos(rotationY);
  const sin = Math.sin(rotationY);
  return [
    origin[0] + local[0] * cos + local[2] * sin,
    origin[1] + local[1],
    origin[2] - local[0] * sin + local[2] * cos,
  ];
}

function smoothstep(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/**
 * Computes smooth enter / exit animation pose:
 * - entering (0..1): door swings open (0..0.3) -> avatar steps into seat (0.3..0.75) -> door closes (0.75..1.0)
 * - exiting  (0..1): door swings open (0..0.3) -> avatar steps out beside door (0.3..0.75) -> door closes (0.75..1.0)
 */
export function computeVehicleTransitionPose(
  phase: 'entering' | 'exiting',
  progress: number,
  doorStandWorld: readonly [number, number, number],
  seatWorld: readonly [number, number, number],
  vehicleRotY: number
): VehicleTransitionPose {
  const p = Math.max(0, Math.min(1, progress));
  const doorOpen = p < 0.78;
  const moveT = smoothstep((p - 0.25) / 0.5);
  const t = phase === 'entering' ? moveT : 1 - moveT;

  const ax = doorStandWorld[0] + (seatWorld[0] - doorStandWorld[0]) * t;
  const az = doorStandWorld[2] + (seatWorld[2] - doorStandWorld[2]) * t;
  const ay = doorStandWorld[1] + (seatWorld[1] - doorStandWorld[1]) * t;

  // Face into the cab from the left (+X) door, then align forward with vehicle
  const faceInYaw = vehicleRotY - Math.PI * 0.5;
  const yaw = faceInYaw + (vehicleRotY - faceInYaw) * t;

  return {
    avatarPos: [ax, ay, az],
    avatarYaw: yaw,
    seated: t > 0.35,
    seatLiftY: 0,
    driverDoorOpen: doorOpen,
  };
}

/**
 * Advances live vehicle driving physics using a true Ackermann bicycle model,
 * speed-sensitive steering, smooth pedal curves, per-terrain lateral tire grip,
 * and plush touring-damped suspension.
 */
export function stepVehicleKinematics(
  cur: VehicleKinematicsState,
  input: VehicleDriveInput,
  dt: number
): VehicleKinematicsState {
  const clampedDt = Math.min(Math.max(dt, 0), 0.05);
  const maxFwd = input.terrain === 'asphalt' ? 40 : input.terrain === 'dirt' ? 32 : 28;
  const maxRev = -14;

  // Per-terrain tire grip coefficient (1.0 = glued asphalt, 0.85 = grass, 0.72 = loose dirt)
  const terrainGrip =
    input.terrain === 'asphalt' ? 1.0 : input.terrain === 'dirt' ? 0.72 : input.terrain === 'snow' ? 0.62 : 0.86;

  const hasFuel = input.hasFuel !== false;
  const isPeelingOut = hasFuel && input.handbrake && (input.forward || input.backward);

  // Smooth pedal easing so starts and stops feel weighty and planted, never jerky
  const targetThrottle = !hasFuel ? 0 : input.forward ? 1 : input.backward ? -1 : 0;
  const prevThrottle = cur.throttleSmooth ?? 0;
  const throttleSmooth = prevThrottle + (targetThrottle - prevThrottle) * Math.min(1, clampedDt * 7.5);

  let speed = cur.speedFtS;
  const isBraking =
    input.handbrake ||
    (speed > 0.5 && input.backward) ||
    (speed < -0.5 && input.forward);

  if (input.handbrake) {
    const brakeDecel = 32 * terrainGrip * clampedDt;
    if (Math.abs(speed) <= brakeDecel) speed = 0;
    else speed -= Math.sign(speed) * brakeDecel;
  } else if (isBraking) {
    const brakeDecel = 34 * terrainGrip * clampedDt;
    if (Math.abs(speed) <= brakeDecel) speed = 0;
    else speed -= Math.sign(speed) * brakeDecel;
  } else if (Math.abs(throttleSmooth) > 0.02) {
    // Progressive torque curve: strong launch, tapers smoothly near top speed
    const baseAccel = (throttleSmooth > 0 ? 22 : 18) * (0.75 + 0.25 * terrainGrip);
    const speedRatio = Math.min(1, Math.abs(speed) / maxFwd);
    const torqueCurve = 1 - speedRatio * 0.45;
    speed += throttleSmooth * baseAccel * torqueCurve * clampedDt;
    speed = Math.max(maxRev, Math.min(maxFwd, speed));
  } else {
    // Smooth rolling resistance & aerodynamic drag
    const drag = (input.terrain === 'asphalt' ? 7.5 : 11.5) * clampedDt;
    if (Math.abs(speed) <= drag) speed = 0;
    else speed -= Math.sign(speed) * drag;
  }

  // Speed-sensitive Ackermann steering: full ~32° lock at parking speed, steady ~15° at highway speed
  const steerInput = (input.left ? 1 : 0) - (input.right ? 1 : 0);
  const speedFrac = Math.min(1, Math.abs(speed) / 36);
  const maxSteerAtSpeed = 0.56 - speedFrac * 0.30;
  const targetSteer = steerInput * maxSteerAtSpeed;
  // Slightly faster self-centering when releasing A/D, smooth turn-in when steering
  const steerRate = steerInput === 0 ? 8.5 : 6.2;
  const steerAngleRad = cur.steerAngleRad + (targetSteer - cur.steerAngleRad) * Math.min(1, clampedDt * steerRate);

  // True Ackermann bicycle model: angular velocity = (v / L) * tan(steerAngle)
  // Wheelbase L = 9.4 ft matches our truck/sedan/van axle spacing so front tires track the exact road arc!
  const wheelbaseFt = 9.4;
  const yawRate = (speed / wheelbaseFt) * Math.tan(steerAngleRad) * (0.88 + 0.12 * terrainGrip);
  const rotY = cur.rotationY + yawRate * clampedDt;

  // Clean rail-like lateral grip (zero turn oscillation; subtle slide only on handbrake)
  const prevLat = cur.lateralVel ?? 0;
  const targetLat = input.handbrake ? -yawRate * speed * 0.14 : 0;
  const lateralVel = prevLat + (targetLat - prevLat) * Math.min(1, clampedDt * 8);

  // Advance world position along forward (+Z) + controlled handbrake slip,
  // with 4-corner solid wall collision check so vehicles bump cleanly instead of clipping through walls
  const fwdX = Math.sin(rotY);
  const fwdZ = Math.cos(rotY);
  const rightX = -Math.cos(rotY);
  const rightZ = Math.sin(rotY);
  let x = cur.x + (fwdX * speed + rightX * lateralVel) * clampedDt;
  let z = cur.z + (fwdZ * speed + rightZ * lateralVel) * clampedDt;

  if (input.isSolidAt) {
    const halfW = 2.8;
    const halfL = 6.6;
    const corners: [number, number][] = [
      [x + fwdX * halfL + rightX * halfW, z + fwdZ * halfL + rightZ * halfW],
      [x + fwdX * halfL - rightX * halfW, z + fwdZ * halfL - rightZ * halfW],
      [x - fwdX * halfL + rightX * halfW, z - fwdZ * halfL + rightZ * halfW],
      [x - fwdX * halfL - rightX * halfW, z - fwdZ * halfL - rightZ * halfW],
    ];
    if (corners.some(([cx, cz]) => input.isSolidAt!(cx, cz))) {
      // Soft bumper stop & gentle recoil
      x = cur.x;
      z = cur.z;
      speed = -speed * 0.18;
      if (Math.abs(speed) < 0.8) speed = 0;
    }
  }

  // 4-wheel ground height sampling for true slope pitch & roll
  let groundY = cur.y;
  let terrainPitch = 0;
  let terrainRoll = 0;
  if (input.groundHeightAt) {
    const wbHalf = 4.7;
    const trHalf = 3.1;
    const yFL = input.groundHeightAt(x + fwdX * wbHalf - rightX * trHalf, z + fwdZ * wbHalf - rightZ * trHalf);
    const yFR = input.groundHeightAt(x + fwdX * wbHalf + rightX * trHalf, z + fwdZ * wbHalf + rightZ * trHalf);
    const yBL = input.groundHeightAt(x - fwdX * wbHalf - rightX * trHalf, z - fwdZ * wbHalf - rightZ * trHalf);
    const yBR = input.groundHeightAt(x - fwdX * wbHalf + rightX * trHalf, z - fwdZ * wbHalf + rightZ * trHalf);
    const frontY = (yFL + yFR) * 0.5;
    const rearY = (yBL + yBR) * 0.5;
    const leftY = (yFL + yBL) * 0.5;
    const rightY = (yFR + yBR) * 0.5;
    groundY = (frontY + rearY) * 0.5;
    terrainPitch = Math.max(-0.28, Math.min(0.28, -Math.atan2(frontY - rearY, wbHalf * 2)));
    terrainRoll = Math.max(-0.24, Math.min(0.24, Math.atan2(leftY - rightY, trHalf * 2)));
  }

  // Spin tires: exact 1:1 ground roll (zero tire sliding on road), fast spin on burnout
  const wheelRadiusFt = 1.32;
  const spinRate = isPeelingOut ? 22 : speed / wheelRadiusFt;
  const wheelSpinRad = cur.wheelSpinRad + spinRate * clampedDt;

  // Automatic 4-speed gearbox + Reverse/Park + realistic RPM readout
  const mph = Math.abs(speed) * 0.681818;
  let gear: VehicleGear = 'P';
  let gearRatio = 0;
  if (speed < -0.25 || (input.backward && speed <= 0.25)) {
    gear = 'R';
    gearRatio = Math.min(1, Math.abs(speed) / 14);
  } else if (Math.abs(speed) < 0.2 && !input.forward && !isPeelingOut) {
    gear = 'P';
    gearRatio = 0;
  } else if (mph < 9) {
    gear = '1';
    gearRatio = mph / 9;
  } else if (mph < 17) {
    gear = '2';
    gearRatio = (mph - 9) / 8;
  } else if (mph < 24) {
    gear = '3';
    gearRatio = (mph - 17) / 7;
  } else {
    gear = '4';
    gearRatio = Math.min(1, (mph - 24) / 10);
  }
  const targetRpm = !hasFuel
    ? 0
    : isPeelingOut
      ? 5800
      : gear === 'P'
        ? 800
        : 1450 + gearRatio * 4200 + (input.forward || input.backward ? 450 : 0);
  const rpm = (cur.rpm ?? 800) + (targetRpm - (cur.rpm ?? 800)) * Math.min(1, clampedDt * 8);

  // --- Critically-Damped Sprung Body Dynamics (Launch Squat, Brake Dive & Centripetal Corner Roll) ---
  // Longitudinal acceleration: starting off forward (+longAccel) squats the rear down & lifts the nose (-pitch);
  // braking (-longAccel) pitches the nose downward (+pitch).
  const longAccel = clampedDt > 1e-4 ? (speed - cur.speedFtS) / clampedDt : 0;
  const launchBoost =
    input.forward && speed >= 0 && speed < 14
      ? -0.015 * (1 - speed / 14)
      : input.backward && speed <= 0 && speed > -10
        ? 0.012 * (1 + speed / 10)
        : 0;
  const targetBodyPitch = Math.max(
    -0.048,
    Math.min(0.052, -longAccel * 0.0017 + launchBoost + (isPeelingOut ? -0.022 : 0))
  );

  // Centripetal acceleration a_c = v * yawRate (ft/s²). In Three.js (+Z fwd, +X left, +Y up),
  // turning LEFT (yawRate > 0, speed > 0 => latG > 0) produces outward centrifugal force toward RIGHT (-X),
  // which rolls the high vehicle top toward RIGHT (-X) => POSITIVE rotation.z (+bodyRollRad)!
  // Turning RIGHT (latG < 0) rolls the top outward toward LEFT (+X) => NEGATIVE rotation.z (-bodyRollRad)!
  const latG = (yawRate * speed) / 32.2;
  const targetBodyRoll = Math.max(-0.068, Math.min(0.068, latG * 0.095));

  // Critically-damped 2nd-order spring (zeta = 1.0 => weighty body inertia, ZERO oscillation/chatter)
  const omegaP = 8.4;
  const prevBP = cur.bodyPitchRad ?? 0;
  const prevBPV = cur.pitchVel ?? 0;
  const bpAccel = (targetBodyPitch - prevBP) * omegaP * omegaP - 2 * omegaP * prevBPV;
  const pitchVel = prevBPV + bpAccel * clampedDt;
  const bodyPitchRad = prevBP + pitchVel * clampedDt;

  const omegaR = 7.8;
  const prevBR = cur.bodyRollRad ?? 0;
  const prevBRV = cur.rollVel ?? 0;
  const brAccel = (targetBodyRoll - prevBR) * omegaR * omegaR - 2 * omegaR * prevBRV;
  const rollVel = prevBRV + brAccel * clampedDt;
  const bodyRollRad = prevBR + rollVel * clampedDt;

  const smoothSlopeK = Math.min(1, clampedDt * 8.5);
  const prevSlopePitch = (cur.pitchRad ?? 0) - prevBP;
  const prevSlopeRoll = (cur.rollRad ?? 0) - prevBR;
  const slopePitch = prevSlopePitch + (terrainPitch - prevSlopePitch) * smoothSlopeK;
  const slopeRoll = prevSlopeRoll + (terrainRoll - prevSlopeRoll) * smoothSlopeK;

  const pitchRad = slopePitch + bodyPitchRad;
  const rollRad = slopeRoll + bodyRollRad;

  // Suspension compression heave under launch squat & cornering lateral G
  const targetHeave =
    -(Math.abs(latG) * 0.045) - (isPeelingOut ? 0.045 : 0) - Math.max(0, longAccel) * 0.0018;
  const heaveFt = (cur.heaveFt ?? 0) + (targetHeave - (cur.heaveFt ?? 0)) * Math.min(1, clampedDt * 7.5);

  // Subtle steady pneumatic tire contact-patch deflate
  const tireSquashY = 0.972 - Math.min(0.014, Math.abs(latG) * 0.012);

  const turnSignal: -1 | 0 | 1 = input.left ? 1 : input.right ? -1 : 0;

  return {
    x,
    y: groundY,
    z,
    rotationY: rotY,
    speedFtS: speed,
    steerAngleRad,
    wheelSpinRad,
    isPeelingOut,
    pitchRad,
    pitchVel,
    rollRad,
    rollVel,
    bodyPitchRad,
    bodyRollRad,
    heaveFt,
    heaveVel: 0,
    tireSquashY,
    throttleSmooth,
    lateralVel,
    gear,
    rpm,
    mph,
    braking: isBraking,
    reversing: gear === 'R',
    turnSignal,
  };
}

/** Local-space truck bed cargo slots (4 neat positions inside the bed so carried items never overlap or fall out). */
export function getVehicleCargoSlotLocal(specId: string, slotIndex: number): [number, number, number] {
  const baseZ = specId === 'base_chassis_van' ? -2.4 : -4.0;
  const baseY = specId === 'base_chassis_car_sedan' ? 1.8 : 2.38;
  const cols = [-1.25, 1.25];
  const rows = [1.1, -1.1];
  const idx = Math.abs(slotIndex) % 4;
  return [cols[idx % 2], baseY, baseZ + rows[Math.floor(idx / 2)]];
}
