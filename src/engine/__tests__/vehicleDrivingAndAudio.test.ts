import { describe, it, expect, beforeEach } from 'vitest';
import { getInteractiveAssetSpec } from '../../data/assets';
import {
  getCustomizerBlueprintForAsset,
  getStructuralPartsByKind,
} from '../../data/assets/structuralTypes';
import {
  computeFuelBurnPct,
  computeVehicleTransitionPose,
  getVehicleDoorStandLocal,
  getVehicleDriverSeatLocal,
  isDrivableVehicleSpec,
  stepVehicleKinematics,
  vehicleLocalToWorld,
  type VehicleKinematicsState,
} from '../vehicleDrive';
import { getRadioStation } from '../vehicleRadio';
import {
  computeVehicleAudioParams,
  resolveTireProfile,
  resolveVehicleEngineProfile,
  resolveVehicleTerrain,
} from '../vehicleAudio';
import {
  CAB_DOME_AUTO_OFF_MS,
  findExpiredCabDomeLights,
  findExpiredParkedVehicleLights,
  VEHICLE_LIGHTS_AUTO_OFF_MS,
} from '../vehicleLedSymbols';
import { useInteractiveAssetsStore } from '../../store/useInteractiveAssetsStore';

describe('Vehicle Doors, Swappable Interiors, Driving & Audio', () => {
  beforeEach(() => {
    useInteractiveAssetsStore.getState().clearAll();
    useInteractiveAssetsStore.setState({ drivingVehicleUid: null, vehicleTransition: null });
  });

  it('registers all 4 swappable vehicle interiors and wires them into chassis blueprints', () => {
    const interiors = getStructuralPartsByKind('vehicle_interior');
    expect(interiors.map((i) => i.id)).toEqual([
      'mod_interior_classic_bench',
      'mod_interior_sport_bucket',
      'mod_interior_luxury_lounge',
      'mod_interior_work_utility',
    ]);
    for (const part of interiors) {
      expect(part.allowedSockets).toContain('Socket_Interior');
      expect(getInteractiveAssetSpec(part.id)).toBeDefined();
    }
    for (const chassis of ['base_chassis_truck', 'base_chassis_car_sedan', 'base_chassis_van']) {
      const bp = getCustomizerBlueprintForAsset(chassis);
      expect(bp.steps.some((s) => s.partKind === 'vehicle_interior')).toBe(true);
    }
  });

  it('exposes dual hinged driver & passenger doors on all chassis and cabs', () => {
    const ids = [
      'base_chassis_truck',
      'base_chassis_car_sedan',
      'base_chassis_van',
      'mod_truck_cab_crew',
      'mod_truck_cab_regular',
      'mod_truck_cab_extended',
    ];
    for (const id of ids) {
      const spec = getInteractiveAssetSpec(id);
      expect(spec).toBeDefined();
      const names = spec!.parts.map((p) => p.nodeName);
      expect(names).toContain('Door_Leaf_Driver');
      expect(names).toContain('Door_Leaf_Passenger');
    }
  });

  it('animates enter and exit poses with door open, step interpolation, seat latch, and door close', () => {
    const origin: [number, number, number] = [0, 0, 0];
    const doorLocal = getVehicleDoorStandLocal('base_chassis_truck');
    const seatLocal = getVehicleDriverSeatLocal('base_chassis_truck');
    // Left-hand drive: +X is the left side of the vehicle when facing +Z forward
    expect(seatLocal[0]).toBeGreaterThan(0);
    expect(doorLocal[0]).toBeGreaterThan(seatLocal[0]);
    const standW = vehicleLocalToWorld(origin, 0, doorLocal);
    const seatW = vehicleLocalToWorld(origin, 0, seatLocal);

    const enterStart = computeVehicleTransitionPose('entering', 0.1, standW, seatW, 0);
    expect(enterStart.driverDoorOpen).toBe(true);
    expect(enterStart.seated).toBe(false);

    const enterEnd = computeVehicleTransitionPose('entering', 0.95, standW, seatW, 0);
    expect(enterEnd.driverDoorOpen).toBe(false);
    expect(enterEnd.seated).toBe(true);
    expect(enterEnd.avatarPos[0]).toBeCloseTo(seatW[0], 2);

    const exitEnd = computeVehicleTransitionPose('exiting', 0.95, standW, seatW, 0);
    expect(exitEnd.driverDoorOpen).toBe(false);
    expect(exitEnd.seated).toBe(false);
    expect(exitEnd.avatarPos[0]).toBeCloseTo(standW[0], 2);
  });

  it('steps vehicle kinematics forward, steers, and triggers peel-out wheelspin on Space+W', () => {
    expect(isDrivableVehicleSpec('base_chassis_truck')).toBe(true);
    expect(isDrivableVehicleSpec('base_wall_drywall_flat')).toBe(false);

    let k: VehicleKinematicsState = {
      x: 0,
      y: 0,
      z: 0,
      rotationY: 0,
      speedFtS: 0,
      steerAngleRad: 0,
      wheelSpinRad: 0,
      isPeelingOut: false,
    };

    // Peel-out burnout (handbrake + forward)
    k = stepVehicleKinematics(
      k,
      { forward: true, backward: false, left: false, right: false, handbrake: true, terrain: 'asphalt' },
      0.05
    );
    expect(k.isPeelingOut).toBe(true);
    expect(k.wheelSpinRad).toBeGreaterThan(0.5);

    // Accelerate & steer forward on dirt
    for (let i = 0; i < 10; i++) {
      k = stepVehicleKinematics(
        k,
        { forward: true, backward: false, left: true, right: false, handbrake: false, terrain: 'dirt' },
        0.05
      );
    }
    expect(k.speedFtS).toBeGreaterThan(5);
    expect(k.z).toBeGreaterThan(1);
    expect(k.rotationY).toBeGreaterThan(0);
    // Suspension spring-damper reacts with outward centripetal body roll (+Z rot on left turn)
    // and launch squat (-X rot = nose up, rear down), plus subtle pneumatic tire deflate under load
    expect(k.bodyRollRad ?? 0).toBeGreaterThan(0.005);
    expect(k.bodyPitchRad ?? 0).toBeLessThan(-0.005);
    expect(Math.abs(k.rollRad ?? 0)).toBeGreaterThan(0.005);
    expect(k.tireSquashY ?? 1).toBeLessThan(0.98);
    expect(k.tireSquashY ?? 0).toBeGreaterThan(0.9);
    // Automatic gearbox & RPM update with speed
    expect(['1', '2', '3', '4']).toContain(k.gear);
    expect(k.rpm ?? 0).toBeGreaterThan(1000);
    expect(k.turnSignal).toBe(1);

    // 4-wheel slope height sampling pitches chassis on an uphill grade & wall collision blocks forward travel
    const sloped = stepVehicleKinematics(
      { ...k, x: 0, y: 0, z: 0, rotationY: 0, speedFtS: 10 },
      {
        forward: true,
        backward: false,
        left: false,
        right: false,
        handbrake: false,
        terrain: 'asphalt',
        groundHeightAt: (_wx, wz) => wz * 0.1,
      },
      0.05
    );
    expect(sloped.pitchRad ?? 0).toBeLessThan(0);

    const blocked = stepVehicleKinematics(
      { ...k, x: 0, y: 0, z: 0, rotationY: 0, speedFtS: 12 },
      {
        forward: true,
        backward: false,
        left: false,
        right: false,
        handbrake: false,
        terrain: 'asphalt',
        isSolidAt: (_wx, wz) => wz > 4,
      },
      0.05
    );
    expect(blocked.z).toBe(0);
  });

  it('produces distinct engine sounds and terrain/tire-specific peel-out frequencies', () => {
    expect(resolveVehicleEngineProfile('base_chassis_truck', 'mod_truck_engine_v8')).toBe('v8');
    expect(resolveVehicleEngineProfile('base_chassis_car_sedan', 'mod_engine_inline4')).toBe('inline4');
    expect(resolveVehicleEngineProfile('base_chassis_van', 'mod_engine_ev_dual')).toBe('ev_dual');
    expect(resolveTireProfile('mod_wheel_offroad')).toBe('offroad');
    expect(resolveTireProfile('mod_wheel_street')).toBe('street');

    const v8 = computeVehicleAudioParams({
      engineProfile: 'v8',
      tireProfile: 'offroad',
      terrain: 'asphalt',
      speedFtS: 20,
      throttle: 1,
      isPeelingOut: false,
    });
    const i4 = computeVehicleAudioParams({
      engineProfile: 'inline4',
      tireProfile: 'street',
      terrain: 'asphalt',
      speedFtS: 20,
      throttle: 1,
      isPeelingOut: false,
    });
    const ev = computeVehicleAudioParams({
      engineProfile: 'ev_dual',
      tireProfile: 'street',
      terrain: 'asphalt',
      speedFtS: 20,
      throttle: 1,
      isPeelingOut: false,
    });

    // V8 is deepest, inline4 mid, EV highest harmonic whine
    expect(v8.engineHz).toBeLessThan(i4.engineHz);
    expect(i4.engineHz).toBeLessThan(ev.engineHz);

    // Peel-out on asphalt vs dirt vs grass produces distinct frequencies & gains
    const peelAsphaltStreet = computeVehicleAudioParams({
      engineProfile: 'inline4',
      tireProfile: 'street',
      terrain: 'asphalt',
      speedFtS: 2,
      throttle: 1,
      isPeelingOut: true,
    });
    const peelAsphaltOffroad = computeVehicleAudioParams({
      engineProfile: 'v8',
      tireProfile: 'offroad',
      terrain: 'asphalt',
      speedFtS: 2,
      throttle: 1,
      isPeelingOut: true,
    });
    const peelDirt = computeVehicleAudioParams({
      engineProfile: 'v8',
      tireProfile: 'offroad',
      terrain: 'dirt',
      speedFtS: 2,
      throttle: 1,
      isPeelingOut: true,
    });

    expect(peelAsphaltStreet.peelOutGain).toBeGreaterThan(0);
    expect(peelAsphaltStreet.peelOutHz).toBeGreaterThan(peelAsphaltOffroad.peelOutHz);
    expect(peelAsphaltOffroad.peelOutHz).toBeGreaterThan(peelDirt.peelOutHz);

    // Terrain resolver detects concrete/asphalt vs dirt vs default grass
    const fakeWorld = {
      tileAt: (x: number) => {
        if (x < 4) return { groundId: 1 };
        if (x < 8) return { groundId: 2 };
        return { groundId: 3 };
      },
      registry: {
        byNumber: (n: number) =>
          n === 1 ? { id: 'concrete' } : n === 2 ? { id: 'dirt_path' } : { id: 'grass' },
      },
    };
    expect(resolveVehicleTerrain(fakeWorld, 1, 1)).toBe('asphalt');
    expect(resolveVehicleTerrain(fakeWorld, 5, 1)).toBe('dirt');
    expect(resolveVehicleTerrain(fakeWorld, 20, 20)).toBe('grass');
  });

  it('transitions store cleanly through enter -> drive -> exit lifecycle', () => {
    const st = useInteractiveAssetsStore.getState();
    const uid = st.placeAsset('base_chassis_truck', [0, 0, 0], 0);
    expect(uid).toBeTruthy();

    st.startEnterVehicle(uid!);
    expect(useInteractiveAssetsStore.getState().vehicleTransition?.phase).toBe('entering');
    expect(useInteractiveAssetsStore.getState().items.find((i) => i.uid === uid)?.partStates.Door_Leaf_Driver).toBe(true);
    expect(useInteractiveAssetsStore.getState().items.find((i) => i.uid === uid)?.cabLightOn).toBe(true);

    useInteractiveAssetsStore.getState().finishEnterVehicle(uid!);
    const driven = useInteractiveAssetsStore.getState().items.find((i) => i.uid === uid)!;
    expect(useInteractiveAssetsStore.getState().drivingVehicleUid).toBe(uid);
    expect(driven.partStates.Door_Leaf_Driver).toBe(false);
    expect(driven.seatbeltOn).toBe(true);
    expect(driven.cabLightOn).toBe(true);
    expect(driven.cabLightAutoOffAtMs).toBeDefined();
    // Cab dome light stays ON before 5s and expires at >= 5s after engine start
    expect(findExpiredCabDomeLights([driven], driven.cabLightAutoOffAtMs! - 1000)).toEqual([]);
    expect(findExpiredCabDomeLights([driven], driven.cabLightAutoOffAtMs!)).toEqual([uid]);
    expect(CAB_DOME_AUTO_OFF_MS).toBe(5000);

    useInteractiveAssetsStore.getState().startExitVehicle();
    expect(useInteractiveAssetsStore.getState().drivingVehicleUid).toBeNull();
    expect(useInteractiveAssetsStore.getState().vehicleTransition?.phase).toBe('exiting');
    expect(useInteractiveAssetsStore.getState().items.find((i) => i.uid === uid)?.seatbeltOn).toBe(false);
    expect(useInteractiveAssetsStore.getState().items.find((i) => i.uid === uid)?.cabLightOn).toBe(true);

    useInteractiveAssetsStore.getState().finishExitVehicle();
    expect(useInteractiveAssetsStore.getState().vehicleTransition).toBeNull();
    expect(useInteractiveAssetsStore.getState().items.find((i) => i.uid === uid)?.partStates.Lamp_Bulb_Emissive).toBeUndefined();

    // Cycle LED brightness: Off -> Low (0.35) -> High (0.75) -> Max (1.25) -> Off
    useInteractiveAssetsStore.getState().cycleVehicleLights(uid!);
    expect(useInteractiveAssetsStore.getState().items.find((i) => i.uid === uid)?.partStates.Lamp_Bulb_Emissive).toBe(true);
    expect(useInteractiveAssetsStore.getState().items.find((i) => i.uid === uid)?.dimmerLevel).toBeCloseTo(0.35, 2);

    useInteractiveAssetsStore.getState().cycleVehicleLights(uid!);
    expect(useInteractiveAssetsStore.getState().items.find((i) => i.uid === uid)?.dimmerLevel).toBeCloseTo(0.75, 2);

    useInteractiveAssetsStore.getState().cycleVehicleLights(uid!);
    expect(useInteractiveAssetsStore.getState().items.find((i) => i.uid === uid)?.dimmerLevel).toBeCloseTo(1.25, 2);

    useInteractiveAssetsStore.getState().cycleVehicleLights(uid!);
    expect(useInteractiveAssetsStore.getState().items.find((i) => i.uid === uid)?.partStates.Lamp_Bulb_Emissive).toBe(false);

    // Cycle LED symbol (auto-turns LEDs on and advances symbol)
    useInteractiveAssetsStore.getState().cycleVehicleLedSymbol(uid!);
    const afterSym = useInteractiveAssetsStore.getState().items.find((i) => i.uid === uid);
    expect(afterSym?.partStates.Lamp_Bulb_Emissive).toBe(true);
    expect(afterSym?.ledSymbol).toBe('halo');

    // Load nearby portable cargo into the truck bed and verify it moves rigidly with the truck
    const cargoUid = useInteractiveAssetsStore.getState().placeAsset('base_tool_chest', [2, 0, -3], 0)!;
    const loadedCount = useInteractiveAssetsStore.getState().loadNearbyCargoIntoVehicle(uid!);
    expect(loadedCount).toBe(1);
    useInteractiveAssetsStore.getState().updateVehicleTransform(uid!, [20, 0, 35], Math.PI / 2);
    const carried = useInteractiveAssetsStore.getState().items.find((i) => i.uid === cargoUid)!;
    expect(carried.carriedByVehicleUid).toBe(uid);
    // Cargo stayed locked inside the moved truck bed
    expect(Math.hypot(carried.position[0] - 20, carried.position[2] - 35)).toBeLessThan(6);

    const unloadedCount = useInteractiveAssetsStore.getState().unloadVehicleCargo(uid!);
    expect(unloadedCount).toBe(1);
    expect(useInteractiveAssetsStore.getState().items.find((i) => i.uid === cargoUid)?.carriedByVehicleUid).toBeUndefined();

    // 1-minute auto-shutoff when parked: stays ON before 60s, expires at >= 60s, never expires while driving
    const parkedItem = useInteractiveAssetsStore.getState().items.find((i) => i.uid === uid)!;
    const t0 = 1_000_000;
    const withLights = [{ ...parkedItem, partStates: { Lamp_Bulb_Emissive: true }, engineOffAtMs: t0 }];
    expect(findExpiredParkedVehicleLights(withLights, null, t0 + VEHICLE_LIGHTS_AUTO_OFF_MS - 1000)).toEqual([]);
    expect(findExpiredParkedVehicleLights(withLights, uid, t0 + VEHICLE_LIGHTS_AUTO_OFF_MS + 5000)).toEqual([]);
    expect(findExpiredParkedVehicleLights(withLights, null, t0 + VEHICLE_LIGHTS_AUTO_OFF_MS)).toEqual([uid]);
  });

  it('supports accessory/bed lights, car radio stations, rear-door-only opening, and gas fuel/refuel', () => {
    const uid = useInteractiveAssetsStore.getState().placeAsset('base_chassis_truck', [0, 0, 0], 0)!;

    // Accessory lights also turn on truck bed work light on trucks
    useInteractiveAssetsStore.getState().toggleVehicleAccessoryLights(uid);
    let item = useInteractiveAssetsStore.getState().items.find((i) => i.uid === uid)!;
    expect(item.accessoryLightsOn).toBe(true);
    expect(item.bedLightOn).toBe(true);

    // Car radio station cycling
    useInteractiveAssetsStore.getState().cycleVehicleRadioStation(uid, 1);
    item = useInteractiveAssetsStore.getState().items.find((i) => i.uid === uid)!;
    expect(item.radioStationIndex).toBe(1);
    expect(getRadioStation(item.radioStationIndex!).freq).toBe('88.5 FM');

    // Fuel consumption & empty-tank zero-throttle coasting
    expect(computeFuelBurnPct(25, true, false, 1)).toBeGreaterThan(0);
    const emptyK = stepVehicleKinematics(
      { x: 0, y: 0, z: 0, rotationY: 0, speedFtS: 0, steerAngleRad: 0, wheelSpinRad: 0, isPeelingOut: false },
      { forward: true, backward: false, left: false, right: false, handbrake: false, terrain: 'asphalt', hasFuel: false },
      0.05
    );
    expect(emptyK.speedFtS).toBe(0);

    // Refuel via Gas Can (+45%) and Gas Station Pump (to 100%)
    useInteractiveAssetsStore.setState((s) => ({
      items: s.items.map((it) => (it.uid === uid ? { ...it, fuelPct: 20 } : it)),
    }));
    useInteractiveAssetsStore.getState().refuelVehicle(uid, 'gas_can');
    expect(useInteractiveAssetsStore.getState().items.find((i) => i.uid === uid)?.fuelPct).toBe(65);
    useInteractiveAssetsStore.getState().refuelVehicle(uid, 'gas_pump');
    expect(useInteractiveAssetsStore.getState().items.find((i) => i.uid === uid)?.fuelPct).toBe(100);

    // Rear door opens ONLY when entering that specific rear door, and closes once inside
    useInteractiveAssetsStore.getState().startEnterVehicle(uid, 'rear_left');
    item = useInteractiveAssetsStore.getState().items.find((i) => i.uid === uid)!;
    expect(item.partStates.Door_Leaf_Rear_L).toBe(true);
    expect(item.partStates.Door_Leaf_Driver).not.toBe(true);
    useInteractiveAssetsStore.getState().finishEnterVehicle(uid);
    item = useInteractiveAssetsStore.getState().items.find((i) => i.uid === uid)!;
    expect(item.partStates.Door_Leaf_Rear_L).toBe(false);
  });
});
