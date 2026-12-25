import { tuningFor } from '../../engine/vehicleRatings';
import type { DriveTuning } from '../../engine/vehicleRatings';
import { townCar, townCarOf } from '../../engine/vehicleRules';
import { getGroundHeight, getWalkHeight } from '../../world/terrain';
import { type FeetState, settleFeetOnGround } from '../../engine/terrainWalk';
import { evaluateTerrainRuleset } from '../../data/terrainRulesets';
import { useBiomeProgressionStore } from '../../store/useBiomeProgressionStore';
import { useWeatherStore } from '../../store/useWeatherStore';
import { useClockStore } from '../../store/useClockStore';
import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { useGameStore } from '../../store/useGameStore';
import { findNearestDoor, resolvePlayerWallCollision } from '../../engine/collision';
import { findWalkPath, moveCircleVsTiles, resolveCircleVsSolidTiles } from '../../engine/worldTiles/placement';
import { groundSurfaceOffsetAt } from '../../engine/worldTiles/groundTransitions';
import { GROUND_LIFT_FT } from '../../engine/worldTiles/tileInstances';
import { clampCameraBoomToTileWalls } from '../../engine/worldTiles/tileColliders';
import { visualSpecOf } from '../../engine/worldTiles/tileVisualSpecs';
import { blowsOut, carHealth } from '../../engine/downtown/garage';
import { garageSound } from '../../engine/downtown/garageAudio';
import { newLiveRig, rimDamage, WHEEL_NAMES } from '../../engine/suspension';
import { tyreY } from '../../engine/downtown/ground';
import { tileGroundHeight } from '../../engine/worldTiles/tileGround';
import {
  avatarTileBody,
  easeStepLift,
  ghostTilesUnderAvatar,
  releaseGhostTiles,
  resetAvatarTileBody,
  softFootstepsAt,
  softPushSpeed,
} from '../../engine/worldTiles/avatarTileBody';
import { playTileSound } from '../../engine/juice/tileSfx';
import { findTileDoor, findTileSeat } from '../../engine/worldTiles/tileSeats';
import { kenneySamples } from '../../engine/kenneySamplePlayer';
import { avatarTileWorld, useWorldTileStore } from '../../store/useWorldTileStore';
import { avatarFloor, floorSupportAt, levelOfHeight } from '../../engine/worldTiles/levels';

/** Surface lift of the ground tile under (x, z): step_over slabs, paving and thresholds (eased per frame). */
function tileStepTargetAt(wx: number, wz: number): number {
  return Math.max(
    groundSurfaceOffsetAt(avatarTileWorld(), wx, wz, GROUND_LIFT_FT),
    assetStepAt(wx, wz, useInteractiveAssetsStore.getState().items),
    assetStepAt(wx, wz, townPiecesNear(wx, wz))
  );
}

/** Body size of each drivable vehicle [length, width] ft, from its model. */
/** Body length and width, for bumping into things. */
const tiltV = new THREE.Vector3(), tiltE = new THREE.Euler();
const VEHICLE_BODY_FT: Record<string, [number, number]> = {
  base_chassis_car_sedan: [14.2, 6],
  base_chassis_van: [18.2, 6.6],
  base_chassis_truck: [16.2, 6.8],
};

/**
 * E next to an interact_use tile (a bench): walk up, turn and sit (getting up plays it back). Returns
 * false when no seat is in reach.
 */
function sitOnTileSeat(): boolean {
  const p = cameraHandoff.playerPos;
  const world = avatarTileWorld();
  const seat = findTileSeat(world, p.x, p.z, PLAYER_RADIUS_FT);
  if (!seat) return false;
  const lie = seat.pose === 'lie';
  // Walk around the furniture to the front approach point (never through the sofa / table).
  const route = findWalkPath(world, p.x, p.z, seat.stand[0], seat.stand[1], PLAYER_RADIUS_FT);
  useLifeStore.getState().startActivity({
    actionId: `tile-${seat.pose}-${seat.assetId}`,
    label: lie ? 'Rest' : 'Sit',
    status: lie ? `Resting on the ${seat.assetId}` : `Sitting on the ${seat.assetId.replace(/_/g, ' ')}`,
    icon: lie ? '🛏️' : '🪑',
    pose: seat.pose,
    anchor: [seat.seat[0], seat.rootY, seat.seat[1]],
    yaw: seat.yaw,
    stand: seat.stand,
    path: seat.path,
    approach: route && route.length > 1 ? route.slice(0, -1) : undefined,
  });
  return true;
}

/** E next to a house door: open or close its whole run (and play the door sound). */
function toggleNearbyTileDoor(): boolean {
  const p = cameraHandoff.playerPos;
  const st = useWorldTileStore.getState();
  const door = findTileDoor(avatarTileWorld(), p.x, p.z);
  if (!door) return false;
  const open = st.toggleDoor(door.tile);
  if (open === null) return false;
  triggerAction('door', 1400);
  if (open) pulseExpression('happy');
  kenneySamples.playBank(open ? 'doorOpen' : 'doorClose', { volume: 0.5, pitchMin: 0.97, pitchMax: 1.03 });
  return true;
}

/** Below this boom length (ft) inside tile walls, the camera tilts up over the walls instead of hiding her. */
const INDOOR_VIEW_FT = 6;
/** How steep (radians) the indoor tilt may go: ~83° down, past the 69° manual limit, for tight rooms. */
const INDOOR_MAX_PITCH = -1.45;
/** Visual height of a tile wall (camera boom clamp). */
const tileWallHeightFt = (id: string) => visualSpecOf(id).heightFt;
/** ...plus a margin, for the feet sightline (so the wall top does not graze her shoes). */
const tileWallHeightPadded = (id: string) => visualSpecOf(id).heightFt + 0.5;

/** Terrain under the feet plus the eased step_over lift of the ground tile she stands on. */
function walkGroundAt(wx: number, wz: number, feetY: number): number {
  const base = getWalkHeight(wx, wz);
  if (DOWNTOWN_ACTIVE) { const roof = roofUnder(wx, wz, feetY); if (roof !== null) return roof; const deck = bridgeUnder(wx, wz, feetY); if (deck !== null) return deck; }
  // Building floors and stairs (levels.ts): the highest slab or ramp her feet can reach.
  const support = floorSupportAt(useWorldTileStore.getState().levels, wx, wz, feetY - base);
  avatarFloor.feetRel = feetY - base;
  avatarFloor.level = levelOfHeight(Math.max(support, feetY - base));
  return support > 0 ? base + support : base + avatarTileBody.stepLift;
}
import { bridgeUnder } from '../../engine/downtown/roofs';
import { BARS, LEDGES, barsNear, bumpInto, gapAhead, isClear, landingFor, planStunt, startLanding, startStunt, stepStunt, stunt, updateTouch, type Block } from '../../engine/downtown/parkour';
import { blocksNear, roomToBend } from '../../engine/downtown/parkourWorld';
import { playerHold } from '../../engine/downtown/townLights';
import { carried, climb, roofUnder, RUNG_FT, stepClimb } from '../../engine/downtown/heights';
import { tilePointerDown, tilePointerUp } from '../../store/worldTileAim';
import {
  interactiveGhostAim,
  interactiveGhostPointerDown,
  interactiveGhostPointerUp,
  interactiveGhostRightClick,
  liveAssetGroups,
  liveVehicleMotion,
  useInteractiveAssetsStore,
} from '../../store/useInteractiveAssetsStore';
import {
  computeFuelBurnPct,
  computeVehicleTransitionPose,
  enterSeconds,
  getVehicleDoorStandForSeat,
  getVehicleDriverEyeLocal,
  getVehicleDriverSeatLocal,
  getVehicleSeatLocal,
  stepVehicleKinematics,
  type LiveRig,
  vehicleLocalToWorld,
} from '../../engine/vehicleDrive';
import {
  computeVehicleAudioParams,
  resolveTireProfile,
  resolveVehicleEngineProfile,
  resolveVehicleTerrain,
  vehicleAudioEngine,
} from '../../engine/vehicleAudio';
import { isPointInsideHouse } from '../../engine/houseFootprint';
import { paintCanvasManager } from '../../engine/paintCanvasManager';
import { soundFX } from '../../engine/soundEffects';
import { terrainFoley, type StepCadence } from '../../engine/terrainFoley';
import { BuilderTool } from '../../types/architecture';
import { Person } from './Person';
import { AnimatedPackAvatar } from './AnimatedPackAvatar';
import { isModularRigModelId } from '../../engine/appearanceMigration';
import { NEIGHBORHOOD_JOBS } from '../../data/jobs';
import { air, sheltered, windPace } from '../../engine/downtown/weather';
import { angleDelta, cameraHandoff, damp, easeInOutCubic } from '../../engine/cameraHandoff';
import { springQuat, springStep, springStepAngle } from '../../engine/spring';
import CAM_TUNING from '../../data/tuning/camera.json';
import { cameraInterestState, clearInterest, leanToward, pickInterest, setInterest } from '../../engine/cameraInterest';
import { footstepVoice, type StepVoice } from '../../engine/avatarLocomotionFx';
import { onFootfall } from '../../engine/footfall';
import { useAvatarLook } from '../../store/useAvatarLook';
import { SHOE_SOUND } from '../../engine/avatarRules';
import { assetStepAt, clampBoomToAssets, resolveAssetCollision, resolveWorldSolids, townPiecesNear, vehicleBlocked, worldSolids } from '../../engine/assetCollision';
import { onPavement } from '../../engine/downtown/layout';
import { DOWNTOWN_ACTIVE } from '../../engine/downtown/flag';
import { careNow, useDowntownStore } from '../../store/useDowntownStore';
import { resolveTrafficCollision } from '../../engine/traffic/trafficRuntime';
import { PRESETS, PRESET_KEYS, choosePreset, triggerAction, type PresetShape } from '../../engine/actionCamera';

import MOVE_TUNING from '../../data/tuning/movement.json';
import { useLifeStore } from '../../store/useLifeStore';
import {
  handleInteractKey,
  handleSetDown,
  handleToolOnWall,
  handleWorldClick,
} from '../../engine/lifeActions';
import { MATERIALS, Pose } from '../../data/interactions';
import { getFurnitureRule } from '../../data/furnitureRules';
import {
  activityRuntime,
  chairPull,
  Keyframe,
  resolveFurnitureCollision,
} from '../../engine/furnitureCollision';
import { CarriedMaterial, Stud, DrywallSheet, InsulationRoll, Bucket } from './MaterialModels';
import { FurnitureGeometry } from './FurnitureGeometry';
import type { HeldOverride } from './CozyAvatar';
import { BumpDetector, pulseExpression } from '../../engine/avatarExpression';
import { gameEvents } from '../../engine/gameEvents';
import { useAvatarCreatorStore } from '../../store/useAvatarCreatorStore';
/** The car as it drives today: old oil, low brake fluid and bald tyres take their share. */
const worn = (t: DriveTuning | null): DriveTuning | null => (t && { ...t, launch: t.launch * carHealth.pull, topFtS: t.topFtS * (0.6 + 0.4 * carHealth.pull), brake: t.brake * carHealth.brake * carHealth.grip, grip: t.grip * carHealth.grip });

// ---------- Body ----------
const STAND_EYE_HEIGHT = 5.3;
const CROUCH_EYE_HEIGHT = 3.1;
const PLAYER_RADIUS_FT = 0.85;

// ---------- Movement physics (feet, seconds) ----------
const WALK_SPEED = 5.15; // natural walk (~3.51 mph, +0.1 mph)
const RUN_SPEED = 11.8; // energetic sprint contrast (+0.1 mph)
const CROUCH_SPEED = 3.1;
const GROUND_ACCEL = 26; // natural forward ramp-up with slight inertia
const GROUND_FRICTION = 19; // soft inertia coast on walk stop, weighty brake from sprint
const AIR_ACCEL = 20; // a little steering while in the air
const GRAVITY = 34;
const FALL_GRAVITY_MULT = 1.55; // falls faster than it rises = snappy, not floaty
const JUMP_VELOCITY = 12.5;
const JUMP_CUT = 0.5; // let go of Space early = smaller hop
const MAX_FALL_SPEED = 60;
const COYOTE_TIME = 0.12; // can still jump just after stepping off an edge
const JUMP_BUFFER = 0.14; // Space pressed just before landing still counts

// ---------- Third-person camera ----------
const CAM_MIN_DIST = 3.5;
const CAM_MAX_DIST = 22;
const CAM_WALL_PADDING = 0.45;
const CAM_BASE_PITCH = DOWNTOWN_ACTIVE ? -0.27 : -0.56;
/** Chase view: downtown cars are seen whole from behind; the old truck view looks over the bed. */
const CHASE = DOWNTOWN_ACTIVE ? { side: 0, pitch: -0.3, dist: 20, ahead: 1.5, min: 13, max: 32 } : { side: 0.25, pitch: -0.2, dist: 11.8, ahead: 5.5, min: 9.5, max: 24 };
const CAM_SHOULDER_RIGHT_FT = 1.65;
/** At the wheel the dashboard is inches away, so the view may start closer; everywhere else it keeps its usual start. */
let usualNear = 0;
function cockpitNear(camera: THREE.Camera, on: boolean): void {
  const c = camera as THREE.PerspectiveCamera;
  if (!c.isPerspectiveCamera) return;
  usualNear ||= c.near;
  const near = on ? 0.12 : usualNear;
  if (c.near !== near) { c.near = near; c.updateProjectionMatrix(); }
}
const CAM_GROUND_LOOK_AHEAD_FT = 2.4;
const CAM_GROUND_LOOK_DROP_FT = 1.75;
const MODE_BLEND_SECONDS = 0.8;

const BUILDER_QUICK_TOOLS: BuilderTool[] = [
  'hammer',
  'sheathing',
  'siding',
  'shingles',
  'insulate',
  'drywall',
  'mud',
  'primer',
  'paintbrush',
];

/**
 * Dual-Perspective Roblox / Bloxburg-style Builder Controller:
 * - Third-person avatar by default. Scroll to zoom; zoom all the way in for first-person, out to leave it.
 * - [V] still toggles first/third person.
 * - Click canvas to engage Pointer-Lock look (Esc to release), or hold right-drag to look.
 * - 1-9 swap tools.
 * - WASD walk with momentum, Shift run, Space jump (tap = small hop, hold = full jump), C crouch, E doors.
 * - Camera glides in from Build mode and never clips through walls.
 */
/** A furniture item shrunk to fit in her arms (measures itself once its model has loaded) */
const FittedFurniture: React.FC<{
  item: { type: string; color: string; customGlbUrl?: string; customHeightFt?: number };
  maxSize: number;
}> = ({ item, maxSize }) => {
  const outer = useRef<THREE.Group>(null);
  const inner = useRef<THREE.Group>(null);
  const box = useRef(new THREE.Box3());
  const size = useRef(new THREE.Vector3());
  const checks = useRef(0);
  useFrame(() => {
    if (!outer.current || !inner.current || checks.current > 90) return;
    checks.current += 1;
    inner.current.scale.setScalar(1);
    box.current.setFromObject(inner.current);
    box.current.getSize(size.current);
    const biggest = Math.max(size.current.x, size.current.y, size.current.z);
    if (biggest > 0.01) outer.current.scale.setScalar(Math.min(1, maxSize / biggest));
  });
  return (
    <group ref={outer}>
      <group ref={inner}>
        <FurnitureGeometry
          type={item.type as never}
          color={item.color}
          customGlbUrl={item.customGlbUrl}
          customHeightFt={item.customHeightFt}
        />
      </group>
    </group>
  );
};

/** Whatever the avatar is carrying, posed to match what she's doing with it */
const CarriedThing: React.FC<{
  carry: NonNullable<ReturnType<typeof useLifeStore.getState>['carry']>;
  activityPose: Pose | null;
}> = ({ carry, activityPose }) => {
  if (carry.kind === 'furniture') {
    if (carry.rolled) {
      return (
        <mesh position={[0, 2.35, 0.95]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.32, 0.32, 4.2, 16]} />
          <meshStandardMaterial color={carry.item.color} roughness={0.95} />
        </mesh>
      );
    }
    return (
      <group position={[0, 1.7, 1.0]}>
        <FittedFurniture item={carry.item} maxSize={1.9} />
      </group>
    );
  }

  // Building in progress: the material is at the wall instead of in her arms
  switch (activityPose) {
    case 'hammer':
      // A stud stood up against the wall, getting nailed in
      return <Stud position={[0.2, 4.0, 1.55]} rotation={[Math.PI / 2, 0, 0]} />;
    case 'hang':
      // Drywall sheet lifted up flat against the wall
      return (
        <group position={[0, 2.6, 1.65]} rotation={[Math.PI / 2, Math.PI / 2, 0]}>
          <DrywallSheet y={-0.021} />
        </group>
      );
    case 'roll':
      return (
        <group position={[0, 0, 1.6]}>
          <InsulationRoll />
        </group>
      );
    case 'trowel':
      return (
        <group position={[1.3, 0, 0.6]}>
          <Bucket kind="mud" />
        </group>
      );
    case 'prime':
      return (
        <group position={[1.3, 0, 0.6]}>
          <Bucket kind="primer" />
        </group>
      );
    default:
      // Sitting or doing other things with full hands isn't possible, so this is plain carrying
      return <CarriedMaterial material={carry.material} />;
  }
};

export const BuilderController: React.FC = () => {
  const { camera, gl, scene } = useThree();
  const mode = useGameStore((s) => s.mode);
  const activeTool = useGameStore((s) => s.activeTool);
  const paintColor = useGameStore((s) => s.paintColor);
  const character = useGameStore((s) => s.character);
  const playerShoe = SHOE_SOUND[useAvatarLook((q) => q.look.outfit)];
  const cameraPerspective = useGameStore((s) => s.cameraPerspective);
  const inCar = useInteractiveAssetsStore((s) => !!s.drivingVehicleUid || !!s.vehicleTransition);
  const drivingVehicleId = useGameStore((s) => s.drivingVehicleId);
  const builderWarpRequest = useGameStore((s) => s.builderWarpRequest);
  const activityPose = useLifeStore((s) => s.activity?.pose ?? null);
  const carryState = useLifeStore((s) => s.carry);

  const keysRef = useRef<Record<string, boolean>>({});
  const tappedKeysRef = useRef<Record<string, number>>({});
  const isRightDragRef = useRef(false);
  const lastDriveCamInputRef = useRef(0);
  const isActionRef = useRef(false);

  // Player world position, velocity & facing
  const playerPosRef = useRef(new THREE.Vector3(0, 0, 4.5));
  const velRef = useRef(new THREE.Vector3()); // horizontal velocity (x, z)
  const accRef = useRef(new THREE.Vector3()); // horizontal acceleration (x, z): the velocity spring's state
  const avatarYawRef = useRef(Math.PI);
  const camYawRef = useRef(0);
  const carBlendRef = useRef({ id: '', pos: new THREE.Vector3(), quat: new THREE.Quaternion() });
  const camPitchRef = useRef(CAM_BASE_PITCH);

  // Vertical physics
  const feetYRef = useRef(0);
  const velYRef = useRef(0);
  const coyoteRef = useRef(0);
  const jumpBufferRef = useRef(0);
  const wasGroundedRef = useRef(true);
  const landDipRef = useRef(0);
  const feetStateRef = useRef<FeetState>({ feetY: 0, velY: 0, grounded: true });
  const eyeHeightRef = useRef(STAND_EYE_HEIGHT);

  const walkBobRef = useRef(0);
  const swingRef = useRef(0);
  const turnInPlaceRef = useRef(false);
  const lastBuildSeqRef = useRef(cameraHandoff.buildGesture.seq);
  const bumpRef = useRef(new BumpDetector());
  /** Highest point since the feet last left the ground. */
  const fallFromRef = useRef(0);
  /** Going down a rock face: falling, not standing. */
  const onSteepRef = useRef(false);

  // Placing a tile makes her happy for a moment (the live face reads the pulse).
  useEffect(() => gameEvents.on('tilePlaced', () => pulseExpression('happy')), []);
  const buildFaceYawRef = useRef(0);
  const buildFaceUntilRef = useRef(0);

  // Camera smoothing, zoom & collision
  const camDistTargetRef = useRef(cameraHandoff.camDist);
  const camDistRef = useRef(cameraHandoff.camDist);
  const camClampedDistRef = useRef(cameraHandoff.camDist);
  const shoulderOffsetRef = useRef(CAM_SHOULDER_RIGHT_FT);
  const liftRef = useRef(0);
  /** Extra boom pitch (radians, negative = higher) eased in when tile walls box the camera in (roofless rooms). */
  const indoorPitchRef = useRef(0);
  const focusRef = useRef(new THREE.Vector3());
  // Interest camera (cameraInterest.ts): spring-smoothed look-target lean and motion lead, speed FOV.
  const leanRef = useRef(new THREE.Vector3());
  const leanVelRef = useRef(new THREE.Vector3());
  const leadRef = useRef(new THREE.Vector3());
  const leadVelRef = useRef(new THREE.Vector3());
  const fovRef = useRef<number | null>(null);
  const fovVelRef = useRef(0);
  // Action camera presets (actionCamera.ts): springed shot shape.
  const presetShapeRef = useRef<PresetShape>({ ...PRESETS.walk });
  const presetVelRef = useRef<PresetShape>({ dist: 0, pitch: 0, shoulder: 0, fov: 0, lookDrop: 0 });
  const focusInitRef = useRef(false);
  const camBlockersRef = useRef<THREE.Object3D[]>([]);
  const lastBlockerScanRef = useRef(0);

  // Mode-switch blend (glide from wherever the camera was)
  const blendTRef = useRef(1);
  // Third-person view springs (docs/GAME_FEEL_MATH.md): input yaw (camYawRef) stays instant for movement,
  // the boom follows it through a critically damped spring, and the final view rotation is springed too,
  // so A/D turns and wall pull-ins ease in and out instead of jerking.
  const viewYawRef = useRef<number | null>(null);
  const viewYawVelRef = useRef(0);
  const camAngVelRef = useRef(new THREE.Vector3());
  const blendFromPos = useRef(new THREE.Vector3());
  const blendFromQuat = useRef(new THREE.Quaternion());

  const avatarGroupRef = useRef<THREE.Group>(null);
  const poseGroupRef = useRef<THREE.Group>(null);
  const lastStandSeqRef = useRef(0);
  // ---- Activity transitions (walk up → sit down → … → get up) ----
  const phaseRef = useRef<'none' | 'approach' | 'enter' | 'active' | 'exit'>('none');
  const actKeyRef = useRef(0);
  /** Camera view of the last driving frame: changing view starts it looking straight ahead. */
  const driveViewRef = useRef<'first' | 'third' | null>(null);
  const segIdxRef = useRef(0);
  const segTRef = useRef(0);
  const segFromRef = useRef<{ x: number; z: number; y: number; yaw: number; lie: number; chair: number }>({
    x: 0,
    z: 0,
    y: 0,
    yaw: 0,
    lie: 0,
    chair: 0,
  });
  const poseStateRef = useRef({ y: 0, lie: 0, pose: 'stand' as string });
  const approachRef = useRef({ t: 0, best: Infinity, stuck: 0, wp: 0 });
  const handGroupRef = useRef<THREE.Group>(null);
  const avatarAnimRef = useRef({
    walkPhase: 0,
    isMoving: false,
    isRunning: false,
    isJumping: false,
    isCrouching: false,
    moveBlend: 0,
    runBlend: 0,
    crouchBlend: 0,
    airBlend: 0,
    vy: 0,
    skidding: false,
    skidBlend: 0,
    swing: 0,
    pose: 'stand' as Pose,
    carryKind: null as string | null,
    seated: false,
    interactSeq: 0,
    climb: undefined as { up: number; rung: number; top: number; slope: number } | undefined, lookTargetYaw: null as number | null,
  });

  // Pre-allocated vectors (zero GC in useFrame!)
  const raycasterRef = useRef(new THREE.Raycaster());
  const camRayRef = useRef(new THREE.Raycaster());
  const centerNDC = useRef(new THREE.Vector2(0, 0));
  const forwardVec = useRef(new THREE.Vector3());
  const rightVec = useRef(new THREE.Vector3());
  const moveVec = useRef(new THREE.Vector3());
  const targetVelVec = useRef(new THREE.Vector3());
  const handOffsetVec = useRef(new THREE.Vector3());
  const desiredPos = useRef(new THREE.Vector3());
  const desiredQuat = useRef(new THREE.Quaternion());
  const camDirVec = useRef(new THREE.Vector3());
  const camProbeVec = useRef(new THREE.Vector3());
  const lookTargetVec = useRef(new THREE.Vector3());
  const lookMatrix = useRef(new THREE.Matrix4());
  const lookEuler = useRef(new THREE.Euler(0, 0, 0, 'YXZ'));
  const prevPaintUVRef = useRef<[number, number] | null>(null);
  const lastSoundRef = useRef(0);
  const lastParticleRef = useRef(0);
  const lastStudBeepRef = useRef(0);
  const lastHoverCheckRef = useRef(0);
  const lastTerrainHudRef = useRef(0);
  /** What a step would sound like right now; null when no foot can land. */
  const stepSoundRef = useRef<(() => { terrain: Parameters<typeof terrainFoley.playFootstep>[0]; inside: boolean; cadence: StepCadence; voice: StepVoice }) | null>(null);
  useEffect(() => onFootfall((foot) => { const q = stepSoundRef.current?.(); if (q) terrainFoley.playFootstep(q.terrain, q.cadence, q.inside, q.voice, foot); }), []);
  const wasGlidingRef = useRef(false);
  const moveBlendRef = useRef(0);
  const runBlendRef = useRef(0);
  const crouchBlendRef = useRef(0);
  const airBlendRef = useRef(0);
  const skidUntilRef = useRef(0);
  const skidBlendRef = useRef(0);
  const skidDirRef = useRef({ x: 0, z: 1 });
  const wasSkiddingRef = useRef(false);

  const startCameraBlend = () => {
    blendFromPos.current.copy(camera.position);
    blendFromQuat.current.copy(camera.quaternion);
    blendTRef.current = 0;
  };

  // Entering Builder Mode: resume where the player left off, camera glides down from Build view
  useEffect(() => {
    if (mode !== 'builder') return;

    if (cameraHandoff.hasPlayer) {
      playerPosRef.current.copy(cameraHandoff.playerPos);
      avatarYawRef.current = cameraHandoff.avatarYaw;
    } else {
      // Spawn outside on the sunny front porch walkway facing the house (never trapped inside walls!)
      playerPosRef.current.set(0, 0, 14.5);
      avatarYawRef.current = Math.PI;
    }
    playerPosRef.current.y = 0;
    feetYRef.current = 0;
    velYRef.current = 0;
    velRef.current.set(0, 0, 0);
    accRef.current.set(0, 0, 0);
    eyeHeightRef.current = STAND_EYE_HEIGHT;

    // Put the follow camera on the same side the Build camera was looking from,
    // so the glide is a short swoop instead of a spin around the house.
    const dx = camera.position.x - playerPosRef.current.x;
    const dz = camera.position.z - playerPosRef.current.z;
    camYawRef.current = Math.hypot(dx, dz) > 0.5 ? Math.atan2(dx, dz) : 0;
    camPitchRef.current = CAM_BASE_PITCH;
    // Ignore any "step out of the chair" request left over from before
    lastStandSeqRef.current = useLifeStore.getState().standRequest?.seq ?? lastStandSeqRef.current;
    camDistTargetRef.current = cameraHandoff.camDist;
    camDistRef.current = cameraHandoff.camDist;
    camClampedDistRef.current = cameraHandoff.camDist;
    focusInitRef.current = false;
    lastBlockerScanRef.current = 0;

    startCameraBlend();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  // One-click Room Warp requests (also glide)
  useEffect(() => {
    if (mode !== 'builder' || !builderWarpRequest) return;
    pulseExpression('surprised');
    const [wx, wy, wz] = builderWarpRequest.position;
    // Never land inside a wall or a piece of furniture, and stay on the same side of the house (never jump outside!)
    const game0 = useGameStore.getState();
    const startInside = isPointInsideHouse(wx, wz, game0.blueprint);
    let bestX = wx;
    let bestZ = wz;
    const isClearSpot = (cx: number, cz: number) => {
      if (isPointInsideHouse(cx, cz, game0.blueprint) !== startInside) return false;
      const w = resolvePlayerWallCollision(cx, cz, PLAYER_RADIUS_FT, game0.blueprint.walls, game0.closedDoorIds);
      const f = resolveFurnitureCollision(w.x, w.z, PLAYER_RADIUS_FT);
      return Math.hypot(f.x - cx, f.z - cz) < 0.25;
    };
    if (!isClearSpot(wx, wz)) {
      let found = false;
      for (const r of [1.5, 2.8, 4.2, 5.8]) {
        for (let a = 0; a < 8; a++) {
          const ang = (a * Math.PI) / 4;
          const cx = wx + Math.cos(ang) * r;
          const cz = wz + Math.sin(ang) * r;
          if (isClearSpot(cx, cz)) {
            bestX = cx;
            bestZ = cz;
            found = true;
            break;
          }
        }
        if (found) break;
      }
      if (!found) {
        const w0 = resolvePlayerWallCollision(wx, wz, PLAYER_RADIUS_FT, game0.blueprint.walls, game0.closedDoorIds);
        const f0 = resolveFurnitureCollision(w0.x, w0.z, PLAYER_RADIUS_FT);
        bestX = f0.x;
        bestZ = f0.z;
      }
    }
    // Never land inside a solid world tile (fence, bench...): the nearest exit she could walk to without
    // crossing a wall, kept inside the lab / square; with none in reach she stays and walks out (ghosted).
    const tileSafe = resolveCircleVsSolidTiles(avatarTileWorld(), bestX, bestZ, PLAYER_RADIUS_FT);
    bestX = tileSafe.x;
    bestZ = tileSafe.z;
    resetAvatarTileBody(tileSafe.ghost);
    avatarTileBody.stepLift = tileStepTargetAt(bestX, bestZ);
    playerPosRef.current.set(bestX, wy, bestZ);
    feetYRef.current = wy;
    velYRef.current = 0;
    velRef.current.set(0, 0, 0);
    accRef.current.set(0, 0, 0);
    camYawRef.current = builderWarpRequest.yaw;
    camPitchRef.current = CAM_BASE_PITCH;
    avatarYawRef.current = builderWarpRequest.yaw + Math.PI;
    focusInitRef.current = false;
    // A warp ends whatever she was doing, without snapping her back to the old seat
    if (useLifeStore.getState().activity) useLifeStore.getState().endActivity(undefined, true);
    lastStandSeqRef.current = useLifeStore.getState().standRequest?.seq ?? lastStandSeqRef.current;
    phaseRef.current = 'none';
    poseStateRef.current = { y: 0, lie: 0, pose: 'stand' };
    chairPull.forEach((_, key) => chairPull.set(key, 0));
    startCameraBlend();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [builderWarpRequest, mode]);

  // Glide when switching first <-> third person too
  useEffect(() => {
    if (mode !== 'builder') return;
    startCameraBlend();
    blendTRef.current = 0.35; // shorter blend for perspective swaps
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraPerspective]);

  const runCrosshairAction = (isInitialClick: boolean) => {
    const state = useGameStore.getState();
    const raycaster = raycasterRef.current;
    raycaster.setFromCamera(centerNDC.current, camera);
    raycaster.far =
      state.activeTool === 'shingles'
        ? camClampedDistRef.current + 28
        : state.cameraPerspective === 'third'
        ? camClampedDistRef.current + 12
        : 12;

    const hits = raycaster.intersectObjects(scene.children, true);
    const hit = hits.find(
      (h) =>
        h.object.userData &&
        (h.object.userData.wallId ||
          h.object.userData.doorOpeningId ||
          (state.activeTool === 'shingles' && h.object.userData.roofShingleHit))
    );
    if (!hit) return;

    const data = hit.object.userData as {
      wallId?: string;
      isPaintableDrywall?: boolean;
      doorOpeningId?: string;
      roofShingleHit?: boolean;
      specId?: string;
    };

    if (data.roofShingleHit && isInitialClick && state.activeTool === 'shingles') {
      state.applyRoofShinglesTool();
      state.triggerParticles([hit.point.x, hit.point.y, hit.point.z], '#57534e');
      return;
    }

    if (data.doorOpeningId && isInitialClick && state.activeTool === 'inspect') {
      // closedDoorIds[id] true = closed, so a door that was closed is opening now
      if (state.closedDoorIds[data.doorOpeningId]) pulseExpression('happy');
      state.toggleDoor(data.doorOpeningId);
      triggerAction('door', 1400);
      return;
    }

    if (!data.wallId) return;
    const wall = state.blueprint.walls.find((w) => w.id === data.wallId);
    if (!wall) return;

    const tool = state.activeTool;

    // Priming now uses a real bucket of primer (unless Creative mode is on)
    if (tool === 'primer' && !useLifeStore.getState().creative) {
      if (isInitialClick) {
        const dx0 = wall.end[0] - wall.start[0];
        const dz0 = wall.end[1] - wall.start[1];
        const len0 = Math.max(0.1, Math.hypot(dx0, dz0));
        const along0 = ((hit.point.x - wall.start[0]) * dx0 + (hit.point.z - wall.start[1]) * dz0) / len0;
        const idx0 = Math.max(0, Math.min(wall.layers.drywallPanels.length - 1, Math.floor(along0 / 4)));
        handleToolOnWall('primer', wall.id, idx0, [hit.point.x, hit.point.y, hit.point.z]);
      }
      return;
    }

    if ((tool === 'paintbrush' || tool === 'roller' || tool === 'primer') && data.isPaintableDrywall && hit.uv) {
      if (state.realismAssist && isInitialClick) {
        state.interactWithWallTool(wall.id);
        state.setWallPaintProgress(wall.id, 100);
        state.triggerParticles(
          [hit.point.x, hit.point.y, hit.point.z],
          tool === 'primer' ? '#f6f4ef' : state.paintColor
        );
        return;
      }

      const u = 1 - hit.uv.x;
      const v = hit.uv.y;
      const pct = paintCanvasManager.paintStroke(
        wall.id,
        u,
        v,
        state.paintColor,
        tool,
        wall.layers.isPrimed,
        isInitialClick ? null : prevPaintUVRef.current
      );
      prevPaintUVRef.current = [u, v];

      if (tool === 'paintbrush' || tool === 'roller') {
        state.setWallPaintProgress(wall.id, pct);
      } else if (tool === 'primer' && !wall.layers.isPrimed && isInitialClick) {
        state.interactWithWallTool(wall.id);
      }

      const now = performance.now();
      if (now - lastSoundRef.current > 140) {
        lastSoundRef.current = now;
        soundFX.playBrush();
      }
      if (now - lastParticleRef.current > 240) {
        lastParticleRef.current = now;
        state.triggerParticles(
          [hit.point.x, hit.point.y, hit.point.z],
          tool === 'primer' ? '#f6f4ef' : state.paintColor
        );
      }
      return;
    }

    if (isInitialClick) {
      const dx = wall.end[0] - wall.start[0];
      const dz = wall.end[1] - wall.start[1];
      const len = Math.max(0.1, Math.hypot(dx, dz));
      const distAlong = ((hit.point.x - wall.start[0]) * dx + (hit.point.z - wall.start[1]) * dz) / len;
      const panelIndex = Math.max(
        0,
        Math.min(wall.layers.drywallPanels.length - 1, Math.floor(distAlong / 4))
      );

      // Framing, insulation, drywall & mud need the real material in your hands (see lifeActions)
      if (handleToolOnWall(tool, wall.id, panelIndex, [hit.point.x, hit.point.y, hit.point.z])) return;

      state.interactWithWallTool(wall.id, panelIndex);

      const particleColor =
        tool === 'hammer'
          ? '#deb887'
          : tool === 'insulate'
          ? '#f2b5c4'
          : tool === 'drywall' || tool === 'mud'
          ? '#f2efe9'
          : '#d98a6c';
      state.triggerParticles([hit.point.x, hit.point.y, hit.point.z], particleColor);
    }
  };

  useEffect(() => {
    if (mode !== 'builder') return;
    const dom = gl.domElement;

    const onPointerLockChange = () => {
      const locked = document.pointerLockElement === dom;
      useGameStore.getState().setPointerLocked(locked);
      if (!locked) {
        isActionRef.current = false;
        prevPaintUVRef.current = null;
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      // Ignore hotkeys while typing (e.g. character name)
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      // She stands still for the Character Creator (Escape closes it).
      if (useAvatarCreatorStore.getState().open) {
        if (e.code === 'Escape') useAvatarCreatorStore.getState().setOpen(false);
        return;
      }

      keysRef.current[e.code] = true;
      // Latch short taps so quick key presses always produce at least a small step (~0.11s)
      if (
        e.code === 'KeyW' ||
        e.code === 'KeyS' ||
        e.code === 'KeyA' ||
        e.code === 'KeyD' ||
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight'
      ) {
        tappedKeysRef.current[e.code] = 0.11;
      }

      if (e.code === 'Space') {
        e.preventDefault(); // stop the page from scrolling / pressing a focused button
        // Space gets you up from a chair / bed instead of jumping
        if (useLifeStore.getState().activity) {
          if (!e.repeat) useLifeStore.getState().endActivity();
          return;
        }
        if (!e.repeat) jumpBufferRef.current = JUMP_BUFFER;
      }

      // G = set down whatever you're carrying
      if (e.code === 'KeyG' && !e.repeat) {
        handleSetDown();
      }

      if (e.code === 'KeyE' && !e.repeat) {
        // Action bubbles first (what you're looking at), then doors, then the nearest furniture
        let interacted = false;
        if (handleInteractKey('primary')) {
          interacted = true;
        } else {
          const state = useGameStore.getState();
          if (state.nearbyDoorId) {
            state.toggleDoor(state.nearbyDoorId);
            triggerAction('door', 1400);
            interacted = true;
          } else if (toggleNearbyTileDoor()) {
            interacted = true;
          } else if (sitOnTileSeat()) {
            interacted = true;
          } else if (handleInteractKey('fallback')) {
            interacted = true;
          }
        }
        if (interacted) avatarAnimRef.current.interactSeq += 1;
      }

      // Behind the wheel V belongs to the car (chase or cockpit); the walking view stays as it was.
      if (e.code === 'KeyV' && !e.repeat && !useInteractiveAssetsStore.getState().drivingVehicleUid) {
        useGameStore.getState().toggleCameraPerspective();
      }

      if (e.code === 'KeyC' || e.code === 'ControlLeft') {
        useGameStore.getState().setCrouching(true);
      }

      if (e.key >= '1' && e.key <= '9') {
        const idx = Number(e.key) - 1;
        const nextTool = BUILDER_QUICK_TOOLS[idx];
        if (nextTool) {
          useGameStore.getState().setActiveTool(nextTool);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
      if (e.code === 'Space' && velYRef.current > 0) {
        velYRef.current *= JUMP_CUT; // short hop when Space is tapped
      }
      if (e.code === 'KeyC' || e.code === 'ControlLeft') {
        useGameStore.getState().setCrouching(false);
      }
    };

    // Window lost focus (alt-tab, clicked a menu): stop walking so the player doesn't run off forever
    const onBlur = () => {
      keysRef.current = {};
      isRightDragRef.current = false;
      isActionRef.current = false;
      useGameStore.getState().setCrouching(false);
    };

    // Controller-separated wheel ruleset:
    // 1. Driving Mode: scroll zooms chase camera and transitions seamlessly into/out of 1st-person cockpit (never touches tiles).
    // 2. Build Mode: scroll cycles similar 3D placement items or resizes ground/flooring tile brush (Shift+Scroll still zooms camera).
    // 3. On-Foot Avatar Mode: Roblox-style 3rd <-> 1st person camera zoom.
    const onWheel = (e: WheelEvent) => {
      if (useAvatarCreatorStore.getState().open) return; // the creator zooms its own camera

      // --- 1. Driving Mode Controller Ruleset (completely isolated from Build Mode) ---
      const ia = useInteractiveAssetsStore.getState();
      if (ia.drivingVehicleUid || ia.vehicleTransition) {
        if (!ia.drivingVehicleUid || Math.abs(e.deltaY) < 2) return;
        const DRIVE_MIN_DIST = CHASE.min;
        const DRIVE_MAX_DIST = CHASE.max;
        const zoomingIn = e.deltaY < 0;
        if (ia.drivingCameraMode === 'first') {
          if (!zoomingIn) {
            camDistTargetRef.current = CHASE.dist;
            camDistRef.current = DRIVE_MIN_DIST;
            ia.setDrivingCameraMode('third');
          }
          return;
        }
        if (zoomingIn && camDistTargetRef.current <= DRIVE_MIN_DIST + 0.15) {
          ia.setDrivingCameraMode('first');
          return;
        }
        const factor = zoomingIn ? 0.86 : 1.16;
        camDistTargetRef.current = THREE.MathUtils.clamp(
          camDistTargetRef.current * factor,
          DRIVE_MIN_DIST,
          DRIVE_MAX_DIST
        );
        return;
      }

      // --- 2. Build Mode Controller Ruleset ---
      if (ia.placingSpecId && !e.shiftKey) {
        if (Math.abs(e.deltaY) >= 4) {
          ia.cyclePlacingSimilar(e.deltaY > 0 ? 1 : -1);
        }
        return;
      }
      const wt = useWorldTileStore.getState();
      const isGroundTileBrush =
        wt.active && !wt.demolish && wt.world.registry.get(wt.assetId)?.layer === 'ground';
      if (isGroundTileBrush && !e.shiftKey) {
        if (Math.abs(e.deltaY) >= 4) {
          // Scroll up (deltaY < 0) = more tiles; scroll down (deltaY > 0) = fewer tiles
          wt.stepBrushSize(e.deltaY < 0 ? 1 : -1);
        }
        return;
      }

      // --- 3. On-Foot Avatar Mode Camera Zoom ---
      const state = useGameStore.getState();
      const zoomingIn = e.deltaY < 0;
      if (state.cameraPerspective === 'first') {
        if (!zoomingIn) {
          camDistTargetRef.current = CAM_MIN_DIST + 1.5;
          camDistRef.current = 0.5;
          state.setCameraPerspective('third');
        }
        return;
      }
      if (zoomingIn && camDistTargetRef.current <= CAM_MIN_DIST + 0.01) {
        state.setCameraPerspective('first');
        return;
      }
      const factor = zoomingIn ? 0.86 : 1.16;
      camDistTargetRef.current = THREE.MathUtils.clamp(
        camDistTargetRef.current * factor,
        CAM_MIN_DIST,
        CAM_MAX_DIST
      );
      cameraHandoff.camDist = camDistTargetRef.current;
    };

    let rightDownX = 0;
    let rightDownY = 0;
    let rightCancelledDrag = false;

    const onMouseDown = (e: MouseEvent) => {
      if (useGameStore.getState().characterCreatorOpen) return;
      if (useAvatarCreatorStore.getState().open) return; // the creator drags to orbit instead
      if ((e.target as HTMLElement | null)?.closest?.('[data-hud]')) return;
      if (e.button === 2) {
        rightDownX = e.clientX;
        rightDownY = e.clientY;
        rightCancelledDrag = false;
        // Right-clicking mid-drag immediately cancels the in-progress long wall/counter run
        if (interactiveGhostAim.dragging && interactiveGhostRightClick()) {
          rightCancelledDrag = true;
          return;
        }
        isRightDragRef.current = true;
        return;
      }
      if (e.button === 0) {
        const locked = document.pointerLockElement === dom;
        // 3D Interactive Ghost Placement (walls, beams, trim, furniture & props): click/drag places the ghost
        if (interactiveGhostPointerDown()) return;
        // Tile Build (T): left click places on the tile in front of the avatar instead of using the tool.
        if (useWorldTileStore.getState().active && !useGameStore.getState().drivingVehicleId) {
          // Click places; press-drag-release fills a rectangle or paints a brush stroke (worldTileAim.ts).
          tilePointerDown(e.shiftKey);
          // Cursor aim keeps the mouse free (right-drag turns the camera); ahead aim uses mouse-look.
          const cursorAim = useWorldTileStore.getState().aimSource === 'cursor';
          if (!cursorAim && !locked && dom.isConnected && typeof dom.requestPointerLock === 'function') {
            try {
              Promise.resolve(dom.requestPointerLock()).catch(() => {});
            } catch {
              // ignore pointer lock rejections when focus changes
            }
          }
          return;
        }
        // Clicked furniture, the supply pallet, a dropped item, or a wall while carrying?
        if (handleWorldClick(locked, e.clientX, e.clientY)) return;
        if (!locked) {
          if (dom.isConnected && typeof dom.requestPointerLock === 'function') {
            try {
              Promise.resolve(dom.requestPointerLock()).catch(() => {});
            } catch {
              // ignore pointer lock rejections when focus changes
            }
          }
          return;
        }
        isActionRef.current = true;
        swingRef.current = 1;
        prevPaintUVRef.current = null;
        runCrosshairAction(true);
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 2) {
        isRightDragRef.current = false;
        if (!rightCancelledDrag) {
          const moved = Math.hypot(e.clientX - rightDownX, e.clientY - rightDownY);
          if (moved < 6) {
            interactiveGhostRightClick();
          }
        }
        rightCancelledDrag = false;
      } else if (e.button === 0) {
        isActionRef.current = false;
        prevPaintUVRef.current = null;
        if (!interactiveGhostPointerUp()) {
          tilePointerUp();
        }
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      const locked = document.pointerLockElement === dom;
      if (!locked && !isRightDragRef.current) return;
      if (Math.abs(e.movementX) > 0 || Math.abs(e.movementY) > 0) {
        lastDriveCamInputRef.current = performance.now();
      }
      camYawRef.current -= e.movementX * 0.0028;
      camPitchRef.current = Math.max(
        -Math.PI / 2.4,
        Math.min(Math.PI / 2.6, camPitchRef.current - e.movementY * 0.0028)
      );
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();

    document.addEventListener('pointerlockchange', onPointerLockChange);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    dom.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('mousemove', onMouseMove);
    dom.addEventListener('wheel', onWheel, { passive: true });
    dom.addEventListener('contextmenu', onContextMenu);

    return () => {
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      dom.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('mousemove', onMouseMove);
      dom.removeEventListener('wheel', onWheel);
      dom.removeEventListener('contextmenu', onContextMenu);
      keysRef.current = {};
      isRightDragRef.current = false;
      isActionRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, gl, camera, scene]);

  /** Collects walls, columns & TALL furniture (>= 4.5') the follow-camera should not pass through. */
  const refreshCameraBlockers = (now: number) => {
    if (now - lastBlockerScanRef.current < 500) return;
    lastBlockerScanRef.current = now;
    const furnById = new Map(
      useGameStore.getState().blueprint.furniture.map((f) => [f.id, f])
    );
    const list: THREE.Object3D[] = [];
    scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.visible) return;
      let cur: THREE.Object3D | null = mesh;
      let isBlocker = false;
      while (cur) {
        const ud = cur.userData || {};
        if (ud.isPlayerAvatar) {
          isBlocker = false;
          break;
        }
        if (ud.wallId || ud.doorOpeningId || ud.camBlock) {
          isBlocker = true;
          break;
        }
        if (ud.lifeFurnitureId) {
          const f = furnById.get(ud.lifeFurnitureId as string);
          // Only tall furniture (bookshelves, bunk beds, wardrobes, fridges, showers) blocks the camera;
          // low tables/chairs/sofas never yank the camera forward!
          isBlocker = !f || getFurnitureRule(f.type).footprint[2] >= 4.5;
          break;
        }
        cur = cur.parent;
      }
      if (isBlocker) list.push(mesh);
    });
    camBlockersRef.current = list;
  };

  /**
   * Treats every wall in the blueprint as solid for the camera — windows included — so the
   * camera can never end up outside the house peeking in through a window. Only OPEN doorways
   * let the camera through. Works on the floor plan (2D), so it's cheap and never misses.
   * Returns the furthest the camera may go along its ray (in feet), or `maxDist` if clear.
   */
  const clampCameraToWalls = (
    fx: number,
    fz: number,
    dirX: number,
    dirZ: number,
    dirHoriz: number, // horizontal length of the (unit) 3D direction
    maxDist: number,
    walls: ReturnType<typeof useGameStore.getState>['blueprint']['walls'],
    closedDoorIds: Record<string, boolean>
  ): number => {
    if (dirHoriz < 0.05) return maxDist; // looking straight down: walls can't be in the way
    const dx = dirX * maxDist;
    const dz = dirZ * maxDist;
    let bestT = 1;
    for (const wall of walls) {
      if (!wall.layers.hasFraming && !wall.layers.drywallPanels.some(Boolean)) continue;
      const ax = wall.start[0];
      const az = wall.start[1];
      const ex = wall.end[0] - ax;
      const ez = wall.end[1] - az;
      const denom = dx * ez - dz * ex;
      if (Math.abs(denom) < 1e-6) continue; // parallel
      const apx = ax - fx;
      const apz = az - fz;
      const t = (apx * ez - apz * ex) / denom; // along camera ray
      const u = (apx * dz - apz * dx) / denom; // along wall
      if (t <= 0 || t >= bestT || u < 0 || u > 1) continue;
      const along = u * Math.hypot(ex, ez);
      const throughOpenDoor = wall.openings.some(
        (op: { type: string; id: string; offsetFt: number; widthFt: number }) =>
          op.type === 'door' &&
          !closedDoorIds[op.id] &&
          along > op.offsetFt + 0.3 &&
          along < op.offsetFt + op.widthFt - 0.3
      );
      if (throughOpenDoor) continue;
      bestT = t;
    }
    if (bestT >= 1) return maxDist;
    // Stop short of the wall (half wall thickness + padding), measured along the 3D ray
    return Math.max(1.2, bestT * maxDist - (0.25 + CAM_WALL_PADDING) / dirHoriz);
  };

  useFrame((_, delta) => {
    const seated = useInteractiveAssetsStore.getState();
    cockpitNear(camera, mode === 'builder' && !!seated.drivingVehicleUid && seated.drivingCameraMode === 'first');
    if (!seated.drivingVehicleUid) driveViewRef.current = null;
    if (mode !== 'builder') return;
    const state = useGameStore.getState();
    // While driving a vehicle, DrivableVehicles controls camera & avatar seat
    if (state.drivingVehicleId) return;

    // --- Interactive Modular Vehicle Enter/Exit Animation & Live Driving ---
    const ia = useInteractiveAssetsStore.getState();
    const dtVeh = Math.min(delta, 0.05);
    if (ia.vehicleTransition) {
      const tr = ia.vehicleTransition;
      const veh = ia.items.find((it) => it.uid === tr.uid);
      if (!veh) {
        ia.finishExitVehicle();
        return;
      }
      const seatSlot = tr.seat ?? 'driver', slides = tr.phase === 'entering' && seatSlot !== 'driver' && !!townCarOf(veh.specId);
      const nextP = Math.min(1, tr.progress + dtVeh / (townCarOf(veh.specId) ? enterSeconds(slides ? seatSlot : 'driver') : 1.05));
      ia.setVehicleTransitionProgress(nextP);
      const standW = vehicleLocalToWorld(veh.position, veh.rotationY, getVehicleDoorStandForSeat(veh.specId, seatSlot));
      const seatW = vehicleLocalToWorld(veh.position, veh.rotationY, getVehicleSeatLocal(veh.specId, seatSlot));
      const pose = computeVehicleTransitionPose(tr.phase, nextP, standW, seatW, veh.rotationY, slides ? vehicleLocalToWorld(veh.position, veh.rotationY, getVehicleSeatLocal(veh.specId)) : null);

      playerPosRef.current.set(pose.avatarPos[0], pose.avatarPos[1], pose.avatarPos[2]);
      feetYRef.current = pose.avatarPos[1];
      velYRef.current = 0;
      avatarYawRef.current = pose.avatarYaw;
      cameraHandoff.playerPos.copy(playerPosRef.current);
      avatarAnimRef.current.pose = pose.seated ? 'sit' : 'stand';
      avatarAnimRef.current.seated = pose.seated;
      avatarAnimRef.current.isMoving = !pose.seated;
      avatarAnimRef.current.isRunning = false;
      avatarAnimRef.current.isJumping = false;
      // Ducks under the roof on the way in and out.
      avatarAnimRef.current.isCrouching = !!pose.ducking && !pose.seated;
      avatarAnimRef.current.airBlend = 0;
      avatarAnimRef.current.crouchBlend = avatarAnimRef.current.isCrouching ? 1 : 0;
      avatarAnimRef.current.moveBlend = pose.seated ? 0 : 0.45;
      if (avatarGroupRef.current) {
        avatarGroupRef.current.position.copy(playerPosRef.current);
        avatarGroupRef.current.rotation.y = avatarYawRef.current;
      }
      if (poseGroupRef.current) {
        poseGroupRef.current.position.y = 0;
        poseGroupRef.current.rotation.x = 0;
        poseGroupRef.current.rotation.z = 0;
      }
      // Smoothly glide into the left-side rear-windshield view during enter/exit transition
      const trYaw = veh.rotationY + Math.PI - CHASE.side;
      const trPitch = CHASE.pitch;
      const trDist = CHASE.dist;
      const trHoriz = Math.cos(trPitch) * trDist;
      const trFocusX = veh.position[0] + Math.sin(veh.rotationY) * CHASE.ahead;
      const trFocusY = veh.position[1] + 3.35;
      const trFocusZ = veh.position[2] + Math.cos(veh.rotationY) * CHASE.ahead;
      const camX = trFocusX + Math.sin(trYaw) * trHoriz;
      const camZ = trFocusZ + Math.cos(trYaw) * trHoriz;
      const camY = trFocusY - Math.sin(trPitch) * trDist;
      // One eased move from wherever the camera was to the driving view, arcing over the car. Getting out holds the
      // view, then the walking camera eases in from it.
      const cb = carBlendRef.current, id = `${tr.uid}:${tr.phase}`;
      if (cb.id !== id) { cb.id = id; cb.pos.copy(camera.position); cb.quat.copy(camera.quaternion); }
      if (tr.phase === 'entering') {
        const e = nextP * nextP * nextP * (nextP * (nextP * 6 - 15) + 10);
        camProbeVec.current.set(camX, camY, camZ);
        lookMatrix.current.lookAt(camProbeVec.current, lookTargetVec.current.set(trFocusX, trFocusY, trFocusZ), camera.up);
        desiredQuat.current.setFromRotationMatrix(lookMatrix.current);
        camera.position.lerpVectors(cb.pos, camProbeVec.current, e);
        camera.position.y += Math.sin(e * Math.PI) * 1.6;
        camera.quaternion.slerpQuaternions(cb.quat, desiredQuat.current, e);
      }

      if (nextP >= 1) {
        cb.id = '';
        if (tr.phase === 'entering') {
          camYawRef.current = trYaw;
          camPitchRef.current = trPitch;
          camDistTargetRef.current = trDist;
          camDistRef.current = trDist;
          focusRef.current.set(trFocusX, trFocusY, trFocusZ);
          ia.finishEnterVehicle(tr.uid);
        } else {
          ia.finishExitVehicle();
          camDistTargetRef.current = cameraHandoff.camDist;
          camDistRef.current = cameraHandoff.camDist;
          camClampedDistRef.current = cameraHandoff.camDist;
          camPitchRef.current = CAM_BASE_PITCH;
          focusInitRef.current = false;
          startCameraBlend();
        }
      }
      return;
    }

    // Ensure avatar visibility & driving hand pose are restored whenever not driving
    if (!ia.drivingVehicleUid) {
      if (avatarGroupRef.current) avatarGroupRef.current.visible = true;
      (avatarAnimRef.current as { steerAngle?: number }).steerAngle = undefined;
    }

    if (ia.drivingVehicleUid) {
      const uid = ia.drivingVehicleUid;
      const veh = ia.items.find((it) => it.uid === uid);
      if (!veh) {
        ia.startExitVehicle();
        return;
      }
      const keys = keysRef.current;
      const forward = Boolean(keys['KeyW'] || keys['ArrowUp']);
      const backward = Boolean(keys['KeyS'] || keys['ArrowDown']);
      const left = Boolean(keys['KeyA'] || keys['ArrowLeft']);
      const right = Boolean(keys['KeyD'] || keys['ArrowRight']);
      const handbrake = Boolean(keys['Space']);

      const tileWorld = useWorldTileStore.getState().world;
      const terrain = DOWNTOWN_ACTIVE && onPavement(veh.position[0], veh.position[2]) ? 'asphalt' : resolveVehicleTerrain(tileWorld, veh.position[0], veh.position[2]);
      const prevM = liveVehicleMotion[uid] ?? {
        wheelSpinRad: 0,
        steerAngleRad: 0,
        speedFtS: 0,
        isPeelingOut: false,
        terrain,
      };
      const curFuelPct = prevM.fuelPct ?? veh.fuelPct ?? 100;
      const hasFuel = curFuelPct > 0.05;
      const townId = townCarOf(veh.specId), rig = townId ? (prevM as { rig?: LiveRig }).rig ?? newLiveRig(townId, veh) : null;
      const nextK = stepVehicleKinematics(
        {
          x: veh.position[0],
          y: veh.position[1],
          z: veh.position[2],
          rotationY: veh.rotationY,
          speedFtS: prevM.speedFtS,
          steerAngleRad: prevM.steerAngleRad,
          wheelSpinRad: prevM.wheelSpinRad,
          isPeelingOut: prevM.isPeelingOut,
          pitchRad: prevM.pitchRad,
          pitchVel: prevM.pitchVel,
          rollRad: prevM.rollRad,
          rollVel: prevM.rollVel,
          bodyPitchRad: prevM.bodyPitchRad,
          bodyRollRad: prevM.bodyRollRad,
          heaveFt: prevM.heaveFt,
          heaveVel: prevM.heaveVel,
          tireSquashY: prevM.tireSquashY,
          throttleSmooth: prevM.throttleSmooth,
          lateralVel: prevM.lateralVel,
          rpm: prevM.rpm,
        },
        {
          forward,
          backward,
          left,
          right,
          handbrake,
          terrain,
          hasFuel,
          tuning: townId ? worn(tuningFor(townId)) : null,
          rig,
          wind: rig && DOWNTOWN_ACTIVE ? air : undefined,
          groundHeightAt: rig && DOWNTOWN_ACTIVE ? tyreY : tileGroundHeight,
          isSolidAt: (wx, wz) => tileWorld.isSolidAt(wx, wz),
          isBlockedPose: (wx, wz, yaw) => {
            const town = townCarOf(veh.specId), [bl, bw] = town ? [townCar(town).size[2], townCar(town).size[0] - 0.9] : VEHICLE_BODY_FT[veh.specId] ?? VEHICLE_BODY_FT.base_chassis_truck;
            return vehicleBlocked(wx, wz, yaw, bl, bw, ia.items, uid);
          },
        },
        dtVeh
      );
      const nextFuelPct = Math.max(
        0,
        curFuelPct - computeFuelBurnPct(nextK.speedFtS, forward || backward, nextK.isPeelingOut, dtVeh)
      );
      veh.fuelPct = nextFuelPct;
      liveVehicleMotion[uid] = {
        wheelSpinRad: nextK.wheelSpinRad,
        steerAngleRad: nextK.steerAngleRad,
        speedFtS: nextK.speedFtS,
        isPeelingOut: nextK.isPeelingOut,
        terrain,
        pitchRad: nextK.pitchRad,
        pitchVel: nextK.pitchVel,
        rollRad: nextK.rollRad,
        rollVel: nextK.rollVel,
        bodyPitchRad: nextK.bodyPitchRad,
        bodyRollRad: nextK.bodyRollRad,
        heaveFt: nextK.heaveFt,
        heaveVel: nextK.heaveVel,
        tireSquashY: nextK.tireSquashY,
        throttleSmooth: nextK.throttleSmooth,
        lateralVel: nextK.lateralVel,
        gear: nextK.gear,
        rpm: nextK.rpm,
        mph: nextK.mph,
        braking: nextK.braking,
        reversing: nextK.reversing,
        turnSignal: nextK.turnSignal,
        fuelPct: nextFuelPct,
        rig: rig ?? undefined,
      };
      if (rig) { const hurt = rimDamage(rig.g, rig.setup); if (hurt !== null && DOWNTOWN_ACTIVE && blowsOut(careNow().tread[hurt], true, 0, 0, Math.random())) { rig.setup.psi[hurt] = 0; veh.wheelSetup = rig.setup; garageSound('burst', 1); useDowntownStore.getState().emit('blowout'); useDowntownStore.getState().say(`${WHEEL_NAMES[hurt]} tyre burst on the curb. Drive gently to Tread & Torque Garage for a new one.`); }
        else if (hurt !== null) { veh.wheelSetup = rig.setup; useDowntownStore.getState().say?.(`${WHEEL_NAMES[hurt]} tyre hit the rim: ${Math.round(rig.setup.psi[hurt])} psi left. Take curbs slowly.`); } }

      const groundY = nextK.y;

      // Move the entire vehicle (and any carried cargo) synchronously via direct Three.js Group refs
      // in the exact same frame as the avatar & camera — ZERO 60fps React re-render vibration!
      const vehGroup = liveAssetGroups[uid];
      if (vehGroup) {
        vehGroup.position.set(nextK.x, groundY, nextK.z);
        if (rig) vehGroup.rotation.set(nextK.pitchRad ?? 0, nextK.rotationY, nextK.rollRad ?? 0, 'YXZ');
        else vehGroup.rotation.y = nextK.rotationY;
      }
      // Keep store item's position/rotationY mutated in place for synchronous reads without triggering React re-renders
      veh.position[0] = nextK.x;
      veh.position[1] = groundY;
      veh.position[2] = nextK.z;
      veh.rotationY = nextK.rotationY;

      for (const cargo of ia.items) {
        if (cargo.carriedByVehicleUid !== uid || !cargo.cargoLocalOffset) continue;
        const cw = vehicleLocalToWorld([nextK.x, groundY, nextK.z], nextK.rotationY, cargo.cargoLocalOffset);
        const cRot = nextK.rotationY + (cargo.cargoLocalRotY ?? 0);
        cargo.position[0] = cw[0];
        cargo.position[1] = cw[1];
        cargo.position[2] = cw[2];
        cargo.rotationY = cRot;
        const cGroup = liveAssetGroups[cargo.uid];
        if (cGroup) {
          cGroup.position.set(cw[0], cw[1], cw[2]);
          cGroup.rotation.y = cRot;
        }
      }

      // Update procedural engine + terrain/peel-out tire audio
      const engineProfile = resolveVehicleEngineProfile(veh.specId, veh.assembly?.slots?.Socket_Engine);
      const tireProfile = resolveTireProfile(veh.assembly?.slots?.Socket_Wheel_FL);
      vehicleAudioEngine.update(
        computeVehicleAudioParams({
          engineProfile,
          tireProfile,
          terrain,
          speedFtS: nextK.speedFtS,
          throttle: forward || backward ? 1 : 0,
          isPeelingOut: nextK.isPeelingOut,
        })
      );

      // Keep avatar seated inside the driver's seat facing forward
      const tilted = (l: readonly [number, number, number]): [number, number, number] => { if (!rig) return vehicleLocalToWorld([nextK.x, groundY, nextK.z], nextK.rotationY, l); tiltV.set(...l).applyEuler(tiltE.set(nextK.pitchRad ?? 0, nextK.rotationY, nextK.rollRad ?? 0, 'YXZ')); return [nextK.x + tiltV.x, groundY + tiltV.y, nextK.z + tiltV.z]; };
      const seatW = tilted(getVehicleDriverSeatLocal(veh.specId));
      playerPosRef.current.set(seatW[0], seatW[1], seatW[2]);
      feetYRef.current = seatW[1];
      velYRef.current = 0;
      avatarYawRef.current = nextK.rotationY;
      cameraHandoff.playerPos.copy(playerPosRef.current);
      avatarAnimRef.current.pose = 'sit';
      avatarAnimRef.current.seated = true;
      avatarAnimRef.current.isMoving = false;
      avatarAnimRef.current.isRunning = false;
      avatarAnimRef.current.isJumping = false;
      avatarAnimRef.current.isCrouching = false;
      avatarAnimRef.current.airBlend = 0;
      avatarAnimRef.current.crouchBlend = 0;
      avatarAnimRef.current.moveBlend = 0;
      // Avatar's head looks in the exact direction they are driving (leaning gaze into turns)
      const headDriveYaw = nextK.rotationY + nextK.steerAngleRad * 0.65;
      avatarAnimRef.current.lookTargetYaw = headDriveYaw;
      (avatarAnimRef.current as { steerAngle?: number }).steerAngle = nextK.steerAngleRad;
      if (avatarGroupRef.current) {
        avatarGroupRef.current.visible = ia.drivingCameraMode !== 'first' || !!townCarOf(veh.specId); // in a town car your own arms are on the wheel
        avatarGroupRef.current.position.copy(playerPosRef.current);
        avatarGroupRef.current.rotation.set(rig ? nextK.pitchRad ?? 0 : 0, avatarYawRef.current, rig ? nextK.rollRad ?? 0 : 0, 'YXZ');
      }
      if (poseGroupRef.current) {
        // On real springs the seat itself moves, and the driver with it.
        poseGroupRef.current.position.y = rig ? 0 : nextK.heaveFt ?? 0;
        poseGroupRef.current.rotation.x = rig ? 0 : (nextK.bodyPitchRad ?? 0) * 0.45;
        poseGroupRef.current.rotation.z = rig ? 0 : (nextK.bodyRollRad ?? 0) * 0.5;
      }

      const camIdleMs = performance.now() - lastDriveCamInputRef.current;
      const shouldAutoRecenter = !isRightDragRef.current && camIdleMs > 1350;

      if (driveViewRef.current !== ia.drivingCameraMode) {
        // The two views measure yaw from opposite ends, so carrying it over would face the side window.
        if (ia.drivingCameraMode === 'first') { camYawRef.current = headDriveYaw; camPitchRef.current = -0.08; }
        else if (driveViewRef.current === 'first') { camYawRef.current = headDriveYaw + Math.PI - CHASE.side; camPitchRef.current = CHASE.pitch; }
        driveViewRef.current = ia.drivingCameraMode;
      }
      if (ia.drivingCameraMode === 'first') {
        // 1st-Person Cockpit View: wide ±110° head-look (right-drag, pointer-lock, or Q/Z quick mirror glances)
        // Only auto-recenters after 3.2s idle while moving so parked head-look stays completely free!
        const eyeW = tilted(getVehicleDriverEyeLocal(veh.specId));
        const forwardYaw = headDriveYaw;
        const glanceLeft = Boolean(keys['KeyQ']);
        const glanceRight = Boolean(keys['KeyZ']);
        if (glanceLeft || glanceRight) {
          const targetGlance = nextK.rotationY + (glanceLeft ? 1.15 : -1.15);
          camYawRef.current += angleDelta(camYawRef.current, targetGlance) * damp(10, dtVeh);
          lastDriveCamInputRef.current = performance.now();
        } else if (!isRightDragRef.current && Math.abs(nextK.speedFtS) > 1.5 && camIdleMs > 3200) {
          camYawRef.current += angleDelta(camYawRef.current, forwardYaw) * damp(3.6, dtVeh);
          camPitchRef.current += (-0.08 - camPitchRef.current) * damp(3.6, dtVeh);
        }
        // Allow looking ±110° left/right relative to truck heading (check both side mirrors & windows!)
        const relYaw = THREE.MathUtils.clamp(angleDelta(nextK.rotationY, camYawRef.current), -1.92, 1.92);
        const lookYaw = nextK.rotationY + relYaw;
        const lookPitch = THREE.MathUtils.clamp(camPitchRef.current - (nextK.bodyPitchRad ?? 0) * 0.25, -0.62, 0.50);
        camera.position.set(eyeW[0], eyeW[1] + (rig ? 0 : nextK.heaveFt ?? 0), eyeW[2]);
        const lookX = eyeW[0] + Math.sin(lookYaw) * Math.cos(lookPitch) * 20;
        const lookY = eyeW[1] + Math.sin(lookPitch) * 20 - 0.5;
        const lookZ = eyeW[2] + Math.cos(lookYaw) * Math.cos(lookPitch) * 20;
        camera.lookAt(lookX, lookY, lookZ);
        camera.rotateZ(-(rig ? (nextK.rollRad ?? 0) * 0.85 : (nextK.bodyRollRad ?? 0) * 0.2));
        cameraHandoff.camYaw = lookYaw;
        cameraHandoff.camPitch = camPitchRef.current;
        return;
      }

      // Default 3rd-person driving view: dictated by the avatar's head direction, positioned on the
      // LEFT side looking downward through the back windshield toward the center line ahead.
      const defaultDriveYaw = headDriveYaw + Math.PI - CHASE.side;
      const defaultDrivePitch = CHASE.pitch;
      if (shouldAutoRecenter) {
        camYawRef.current += angleDelta(camYawRef.current, defaultDriveYaw) * damp(4.8, dtVeh);
        camPitchRef.current += (defaultDrivePitch - camPitchRef.current) * damp(4.2, dtVeh);
      }
      camDistRef.current += (THREE.MathUtils.clamp(camDistTargetRef.current, CHASE.min, CHASE.max) - camDistRef.current) * damp(8, dtVeh);
      const chaseDist = THREE.MathUtils.clamp(camDistRef.current, CHASE.min, CHASE.max) + Math.min(1.6, Math.abs(nextK.speedFtS) * 0.05);
      const drivePitch = THREE.MathUtils.clamp(camPitchRef.current, -0.95, 0.25);
      const horiz = Math.cos(drivePitch) * chaseDist;
      const focus = focusRef.current;
      const targetFocusX = nextK.x + Math.sin(headDriveYaw) * CHASE.ahead;
      const targetFocusZ = nextK.z + Math.cos(headDriveYaw) * CHASE.ahead;
      focus.x += (targetFocusX - focus.x) * damp(14, dtVeh);
      focus.y += (groundY + 3.35 - focus.y) * damp(10, dtVeh);
      focus.z += (targetFocusZ - focus.z) * damp(14, dtVeh);
      const targetCamX = focus.x + Math.sin(camYawRef.current) * horiz;
      const targetCamZ = focus.z + Math.cos(camYawRef.current) * horiz;
      const targetCamY = Math.max(groundY + 2.2, focus.y - Math.sin(drivePitch) * chaseDist);
      camera.position.lerp(camProbeVec.current.set(targetCamX, targetCamY, targetCamZ), damp(12, dtVeh));
      camera.lookAt(focus.x, focus.y, focus.z);
      cameraHandoff.camYaw = camYawRef.current;
      cameraHandoff.camPitch = camPitchRef.current;
      return;
    }

    const dt = Math.min(delta, 0.05);
    const keys = keysRef.current;
    const now = performance.now();
    const life = useLifeStore.getState();
    const act = life.activity;
    const carry = life.carry;

    // An activity just ended: step out of the chair / bed onto the floor
    if (life.standRequest && life.standRequest.seq !== lastStandSeqRef.current) {
      lastStandSeqRef.current = life.standRequest.seq;
      const out = resolvePlayerWallCollision(
        life.standRequest.x,
        life.standRequest.z,
        PLAYER_RADIUS_FT,
        state.blueprint.walls,
        state.closedDoorIds
      );
      playerPosRef.current.set(out.x, 0, out.z);
      velRef.current.set(0, 0, 0);
    accRef.current.set(0, 0, 0);
      feetYRef.current = 0;
      velYRef.current = 0;
    }

    if (keys['KeyQ'] && !useInteractiveAssetsStore.getState().placingSpecId) camYawRef.current += 1.8 * dt;

    const tapped = tappedKeysRef.current;
    const isPressed = (code: string) => {
      if (keys[code]) return true;
      if ((tapped[code] ?? 0) > 0) {
        tapped[code] = Math.max(0, tapped[code] - dt);
        return true;
      }
      return false;
    };

    const pressingLeft = isPressed('KeyA') || isPressed('ArrowLeft');
    const pressingRight = isPressed('KeyD') || isPressed('ArrowRight');
    // Turning the camera is look input: the interest lean yields to it at once.
    if (pressingLeft || pressingRight) lastDriveCamInputRef.current = performance.now();
    const pressingFwd = isPressed('KeyW') || isPressed('ArrowUp');
    const pressingBack = isPressed('KeyS') || isPressed('ArrowDown');

    // Pressing A / D smoothly rotates the over-the-shoulder camera in that direction (unless right-dragging)
    if (!isRightDragRef.current) {
      const camTurnSpeed = pressingFwd || pressingBack ? 1.75 : 2.1;
      if (pressingLeft && !pressingRight) camYawRef.current += camTurnSpeed * dt;
      if (pressingRight && !pressingLeft) camYawRef.current -= camTurnSpeed * dt;
    }

    // ---------- Input direction relative to camera ----------
    const forward = forwardVec.current.set(-Math.sin(camYawRef.current), 0, -Math.cos(camYawRef.current));
    const right = rightVec.current.set(Math.cos(camYawRef.current), 0, -Math.sin(camYawRef.current));
    const move = moveVec.current.set(0, 0, 0);

    if (pressingFwd) move.add(forward);
    if (pressingBack) move.sub(forward);
    if (pressingRight) move.add(right);
    if (pressingLeft) move.sub(right);

    // ---------- Live Biome & Terrain Ruleset Evaluation ----------
    const biomeProg = useBiomeProgressionStore.getState();
    // The demo town is all pavement and lawn: normal walking speed everywhere, no biomes.
    const terrainAt = evaluateTerrainRuleset(
      DOWNTOWN_ACTIVE ? 0 : playerPosRef.current.x,
      DOWNTOWN_ACTIVE ? 0 : playerPosRef.current.z,
      useWeatherStore.getState().weather,
      useClockStore.getState().season,
      biomeProg.equippedGear,
      biomeProg.equippedVehicleKits
    );
    const terrainEval = DOWNTOWN_ACTIVE ? { ...terrainAt, walkSpeedMult: 1, jumpBoostMult: 1, gliderActive: false, insideBiomeRadius: false } : terrainAt;
    if (terrainEval.insideBiomeRadius && !DOWNTOWN_ACTIVE) {
      biomeProg.discoverBiome(terrainEval.biome.id);
    }
    if (now - lastTerrainHudRef.current > 350) {
      lastTerrainHudRef.current = now;
      biomeProg.setLiveStatus({
        biomeId: terrainEval.biome.id,
        biomeName: terrainEval.biome.name,
        biomeIcon: terrainEval.biome.icon,
        terrainLabel: terrainEval.rule.label,
        terrainIcon: terrainEval.rule.icon,
        hazardHint: terrainEval.hazardHint,
        speedPct: Math.round(terrainEval.walkSpeedMult * 100),
        isDriving: false,
      });
    }

    const isCrouching = !!(keys['KeyC'] || keys['ControlLeft']);
    const wantsRun = !!(keys['ShiftLeft'] || keys['ShiftRight']);
    const heavyLoad = carry?.kind === 'material' && MATERIALS[carry.material].heavy;
    const hasInput = move.lengthSq() > 0.001;
    // Brushing a hedge (soft_push): 0.75× speed, a rustle and a sway.
    const softMult = act
      ? 1
      : softPushSpeed(
          avatarTileWorld(),
          playerPosRef.current.x,
          playerPosRef.current.z,
          PLAYER_RADIUS_FT,
          hasInput,
          now,
          (id) => playTileSound(id, 'place', 1.12, 0, 1, 'tick')
        );
    const baseSpeed = wantsRun && !heavyLoad ? RUN_SPEED : WALK_SPEED;
    const maxSpeed =
      THREE.MathUtils.lerp(baseSpeed, CROUCH_SPEED, crouchBlendRef.current) *
      (heavyLoad ? 0.8 : 1) *
      softMult *
      terrainEval.walkSpeedMult *
      (DOWNTOWN_ACTIVE && hasInput && !sheltered(playerPosRef.current.x, feetYRef.current, playerPosRef.current.z) ? windPace(move.x / move.length(), move.z / move.length(), wantsRun) : 1);
    if (hasInput) move.normalize();

    let speed = 0;
    let isMoving = false;
    let skidding = false;

    if (act && act.path && act.path.length > 0) {
      // ---------- Activity with a movement path (sit, sleep, eat, build…) ----------
      const path = act.path;
      if (act.key !== actKeyRef.current) {
        actKeyRef.current = act.key;
        phaseRef.current = 'approach';
        approachRef.current = { t: 0, best: Infinity, stuck: 0, wp: 0 };
        segIdxRef.current = 0;
        segTRef.current = 0;
      }
      const ps = poseStateRef.current;
      const beginSegments = (fromIdx: number) => {
        segIdxRef.current = fromIdx;
        segTRef.current = 0;
        segFromRef.current = {
          x: playerPosRef.current.x,
          z: playerPosRef.current.z,
          y: ps.y,
          yaw: avatarYawRef.current,
          lie: ps.lie,
          chair: 0,
        };
        const k = path[fromIdx];
        if (k?.chair) segFromRef.current.chair = chairPull.get(k.chair.key) ?? 0;
      };
      const stopActivityNow = () => {
        // Cancelled before she sat down: no stand-up teleport
        lastStandSeqRef.current = act.key;
        life.endActivity(undefined, true);
        phaseRef.current = 'none';
        chairPull.forEach((_, key) => chairPull.set(key, 0));
      };

      if (phaseRef.current === 'approach') {
        if (hasInput || act.exiting) {
          stopActivityNow();
        } else {
          // Walk to the first keyframe, going around furniture (but into the piece being used); tile
          // furniture: through the approach waypoints first.
          const ap = approachRef.current;
          const wps = act.approach;
          const onWaypoint = !!wps && ap.wp < wps.length;
          const target = onWaypoint ? { x: wps![ap.wp][0], z: wps![ap.wp][1] } : path[0];
          const dx = target.x - playerPosRef.current.x;
          const dz = target.z - playerPosRef.current.z;
          const dist = Math.hypot(dx, dz);
          ap.t += dt;
          const reachedWaypoint = onWaypoint && dist < 0.3;
          if (reachedWaypoint) {
            ap.wp++;
            ap.best = Infinity;
            ap.stuck = 0;
          } else if (dist < ap.best - 0.05) {
            ap.best = dist;
            ap.stuck = 0;
          } else {
            ap.stuck += dt;
          }
          if (reachedWaypoint) {
            // next frame heads for the next waypoint (or path[0])
          } else if (dist < 0.3) {
            playerPosRef.current.x = target.x;
            playerPosRef.current.z = target.z;
            phaseRef.current = 'enter';
            beginSegments(1);
          } else if (ap.stuck > 0.9 || ap.t > (wps ? 12 : 7)) {
            // Blocked (e.g. tight corner): glide the last bit instead of getting stuck
            phaseRef.current = 'enter';
            beginSegments(0);
          } else {
            const step = Math.min(dist, WALK_SPEED * dt);
            let nx = playerPosRef.current.x + (dx / dist) * step;
            let nz = playerPosRef.current.z + (dz / dist) * step;
            const w = resolvePlayerWallCollision(nx, nz, PLAYER_RADIUS_FT, state.blueprint.walls, state.closedDoorIds);
            const f = resolveFurnitureCollision(w.x, w.z, PLAYER_RADIUS_FT, act.furnitureId ?? null);
            nx = f.x;
            nz = f.z;
            if (wps) {
              // Tile seats: the route already avoids tile furniture; slide along it if a corner is clipped.
              const tiled = moveCircleVsTiles(avatarTileWorld(), playerPosRef.current.x, playerPosRef.current.z, nx, nz, PLAYER_RADIUS_FT, avatarTileBody.ghost);
              nx = tiled.x;
              nz = tiled.z;
            }
            const movedX = nx - playerPosRef.current.x;
            const movedZ = nz - playerPosRef.current.z;
            playerPosRef.current.x = nx;
            playerPosRef.current.z = nz;
            speed = Math.hypot(movedX, movedZ) / Math.max(dt, 1e-4);
            isMoving = speed > 0.6;
            if (isMoving) {
              avatarYawRef.current += angleDelta(avatarYawRef.current, Math.atan2(movedX, movedZ)) * damp(12, dt);
              walkBobRef.current += dt * (speed / 7.6) * Math.PI * 2;
            }
          }
        }
      }

      if (phaseRef.current === 'active') {
        if (hasInput) life.endActivity();
        if (act.exiting) {
          phaseRef.current = 'exit';
          beginSegments(path.length - 2);
        }
      } else if (phaseRef.current === 'enter' && act.exiting) {
        // Changed her mind halfway down: stand back up from here
        phaseRef.current = 'exit';
        beginSegments(Math.max(-1, segIdxRef.current - 1));
      }

      if (phaseRef.current === 'enter' || phaseRef.current === 'exit') {
        const forward = phaseRef.current === 'enter';
        const idx = segIdxRef.current;
        if (idx < 0 || idx >= path.length) {
          if (forward) {
            phaseRef.current = 'active';
          } else {
            phaseRef.current = 'none';
            chairPull.forEach((_, key) => chairPull.set(key, 0));
            life.finishActivity();
          }
        } else {
          const to: Keyframe = path[idx];
          // Going up uses the duration of the segment it reverses
          const durRaw = forward ? to.dur : path[idx + 1]?.dur ?? 0.4;
          const dur = Math.max(0.25, durRaw || 0.5);
          segTRef.current = Math.min(1, segTRef.current + dt / dur);
          const e = easeInOutCubic(segTRef.current);
          const from = segFromRef.current;
          playerPosRef.current.x = from.x + (to.x - from.x) * e;
          playerPosRef.current.z = from.z + (to.z - from.z) * e;
          ps.y = from.y + (to.y - from.y) * e;
          ps.lie = from.lie + (to.lie - from.lie) * e;
          avatarYawRef.current = from.yaw + angleDelta(from.yaw, to.yaw) * e;
          // Getting up: switch to the pose of where she's going (legs straighten as she rises)
          ps.pose = to.pose;
          if (to.chair) chairPull.set(to.chair.key, from.chair + (to.chair.pull - from.chair) * e);
          if (segTRef.current >= 1) {
            if (forward) {
              if (idx + 1 >= path.length) phaseRef.current = 'active';
              else beginSegments(idx + 1);
            } else if (idx - 1 < 0) {
              phaseRef.current = 'none';
              chairPull.forEach((_, key) => chairPull.set(key, 0));
              life.finishActivity();
            } else {
              beginSegments(idx - 1);
            }
          }
        }
      }

      if (phaseRef.current === 'active') {
        const last = path[path.length - 1];
        playerPosRef.current.x = last.x;
        playerPosRef.current.z = last.z;
        ps.y = last.y;
        ps.lie = last.lie;
        ps.pose = act.pose;
        avatarYawRef.current += angleDelta(avatarYawRef.current, last.yaw) * damp(12, dt);
        // If the avatar just sat/lied down facing straight into the camera, gently swing the camera behind them
        const facingDiff = Math.abs(angleDelta(camYawRef.current, last.yaw));
        if (facingDiff < 0.7 && !isRightDragRef.current && document.pointerLockElement !== gl.domElement) {
          camYawRef.current += angleDelta(camYawRef.current, last.yaw + Math.PI) * damp(3.5, dt);
        }
      }

      activityRuntime.key = act.key;
      activityRuntime.phase = phaseRef.current;
      playerPosRef.current.y = 0;
      feetYRef.current = 0;
      velYRef.current = 0;
      velRef.current.set(0, 0, 0);
    accRef.current.set(0, 0, 0);
      jumpBufferRef.current = 0;
    } else if (act) {
      // ---------- Activity without a path (fallback: glide into place) ----------
      if (hasInput) life.endActivity();
      const k = damp(10, dt);
      playerPosRef.current.x += (act.anchor[0] - playerPosRef.current.x) * k;
      playerPosRef.current.z += (act.anchor[2] - playerPosRef.current.z) * k;
      playerPosRef.current.y = 0;
      feetYRef.current = 0;
      velYRef.current = 0;
      velRef.current.set(0, 0, 0);
    accRef.current.set(0, 0, 0);
      avatarYawRef.current += angleDelta(avatarYawRef.current, act.yaw) * damp(10, dt);
      jumpBufferRef.current = 0;
      poseStateRef.current = { y: act.anchor[1], lie: act.pose === 'lie' ? 1 : 0, pose: act.pose };
      activityRuntime.key = act.key;
      activityRuntime.phase = 'active';
    } else if (DOWNTOWN_ACTIVE && climb.on) {
      // ---------- On a ladder ----------
      const q = stepClimb(dt, (keys['KeyW'] || keys['ArrowUp'] ? 1 : 0) - (keys['KeyS'] || keys['ArrowDown'] ? 1 : 0), !!keys['Space']);
      if (q) { playerPosRef.current.set(q.x, q.y, q.z); feetYRef.current = q.y; avatarYawRef.current = q.yaw; }
      avatarAnimRef.current.climb = q && q.grip > 0.02 ? { up: climb.up, rung: RUNG_FT, top: climb.on ? climb.on.y1 - climb.on.y0 + 2.6 : 99, slope: climb.on ? climb.on.run / (climb.on.y1 - climb.on.y0) : 0.15 } : undefined;
      if (!climb.on) avatarAnimRef.current.climb = undefined;
      velYRef.current = 0; velRef.current.set(0, 0, 0); accRef.current.set(0, 0, 0);
      jumpBufferRef.current = 0; wasGroundedRef.current = true; phaseRef.current = 'none'; activityRuntime.phase = 'none';
      isMoving = false; speed = 0;
    } else if (DOWNTOWN_ACTIVE && stunt.on) {
      // ---------- Over, under, along, or landing ----------
      const key = (a: string, b: string) => (keys[a] || keys[b] ? 1 : 0), here = playerPosRef.current;
      const q = stepStunt(dt, key('KeyW', 'ArrowUp') - key('KeyS', 'ArrowDown'), key('KeyD', 'ArrowRight') - key('KeyA', 'ArrowLeft'), jumpBufferRef.current > 0, isCrouching, walkGroundAt);
      jumpBufferRef.current = 0; velRef.current.set(0, 0, 0); accRef.current.set(0, 0, 0);
      if (q) {
        here.set(q.x, q.y, q.z); feetYRef.current = q.y; avatarYawRef.current = q.yaw;
        if (q.out) velRef.current.set(Math.sin(q.yaw) * q.out, 0, Math.cos(q.yaw) * q.out);
        if (q.next) { startStunt(startLanding(q.next, { x: q.x, y: q.y, z: q.z }, q.yaw, 0, walkGroundAt, () => true)); terrainFoley.playLanding(terrainEval.terrainCategory, 8, false); }
      }
      velYRef.current = 0; wasGroundedRef.current = true; fallFromRef.current = feetYRef.current; phaseRef.current = 'none'; activityRuntime.phase = 'none';
      updateTouch([], here.x, here.y, here.z, avatarYawRef.current, dt, { free: false, pushing: false, moving: false, freeHands: { l: false, r: false }, crouch: false });
      isMoving = false; speed = 0;
    } else {

    // ---------- Grounded / coyote / jump buffer ----------
    // Ground = terrain under the feet + the placed ground tile's surface (step_over: eased, never snapped)
    easeStepLift(tileStepTargetAt(playerPosRef.current.x, playerPosRef.current.z), dt);
    const groundHere = walkGroundAt(playerPosRef.current.x, playerPosRef.current.z, feetYRef.current);
    const grounded = feetYRef.current <= groundHere + 0.001 && velYRef.current <= 0;
    coyoteRef.current = grounded ? COYOTE_TIME : coyoteRef.current - dt;
    jumpBufferRef.current -= dt;
    const insideHouseNow = isPointInsideHouse(
      playerPosRef.current.x,
      playerPosRef.current.z,
      state.blueprint
    );

    // What is ahead decides: a jump, or a way over, under, up or through (engine/downtown/parkour).
    const solidNear: Block[] = DOWNTOWN_ACTIVE ? blocksNear(playerPosRef.current.x, playerPosRef.current.z, feetYRef.current, useInteractiveAssetsStore.getState().items) : [];
    const handsFull = carried.place === 'hands' || !!carry, placing = !!useInteractiveAssetsStore.getState().placingSpecId;
    if (DOWNTOWN_ACTIVE && grounded && !handsFull && !placing && !stunt.on) {
      const p = playerPosRef.current, jump = jumpBufferRef.current > 0, sp = Math.hypot(velRef.current.x, velRef.current.z), yaw = hasInput ? Math.atan2(move.x, move.z) : avatarYawRef.current;
      const ask = { x: p.x, y: feetYRef.current, z: p.z, yaw, speed: hasInput ? (isCrouching && wantsRun ? Math.max(sp, 6.5) : sp) : 0, jump, crouch: isCrouching };
      let next = planStunt(ask, solidNear, walkGroundAt, (x, z) => !!worldSolids.current?.steep?.(x, z));
      if (jump) { const hang = barsNear(BARS, p.x, feetYRef.current, p.z, avatarYawRef.current), side = keys['KeyA'] || keys['KeyD'] || keys['ArrowLeft'] || keys['ArrowRight'] ? barsNear(LEDGES, p.x, feetYRef.current, p.z, avatarYawRef.current) : null; next = side ?? hang ?? next; }
      if (!next && hasInput && !isCrouching && sp < 7.5) next = gapAhead(ask, solidNear);
      if (next) { startStunt(next); jumpBufferRef.current = 0; velRef.current.set(0, 0, 0); terrainFoley.playJump(terrainEval.terrainCategory, insideHouseNow, false); }
    }

    if (jumpBufferRef.current > 0 && coyoteRef.current > 0) {
      velYRef.current = JUMP_VELOCITY * terrainEval.jumpBoostMult;
      jumpBufferRef.current = 0;
      coyoteRef.current = 0;
      // Start airborne tuck immediately on the takeoff frame (eliminates 1-frame straight legs)
      airBlendRef.current = Math.max(airBlendRef.current, 0.85);
      terrainFoley.playJump(
        terrainEval.terrainCategory,
        insideHouseNow,
        terrainEval.jumpBoostMult > 1.05
      );
    }

    // ---------- Horizontal momentum (turn-first steering + reversal skid slide) ----------
    const vel = velRef.current;
    const curHorizSpeed = Math.hypot(vel.x, vel.z);
    const fx = Math.sin(avatarYawRef.current);
    const fz = Math.cos(avatarYawRef.current);
    const facingDot = hasInput ? fx * move.x + fz * move.z : 1;

    // Trigger reversal skid on sharp 180° turn OR sudden-stop brake when releasing movement at sprint speed
    const isHardReversal = hasInput && facingDot < -0.4 && curHorizSpeed > WALK_SPEED * 1.1 && grounded;
    const isSuddenFastStop = !hasInput && curHorizSpeed > WALK_SPEED * 1.95 && grounded;
    if (isHardReversal || isSuddenFastStop) {
      if (now >= skidUntilRef.current) {
        skidDirRef.current =
          curHorizSpeed > 0.5 ? { x: vel.x / curHorizSpeed, z: vel.z / curHorizSpeed } : { x: fx, z: fz };
      }
      skidUntilRef.current = now + (isSuddenFastStop ? 260 : 240);
    }
    skidding = now < skidUntilRef.current;
    if (skidding && !wasSkiddingRef.current) {
      pulseExpression('surprised', now);
    }
    wasSkiddingRef.current = skidding;

    const targetVel = targetVelVec.current;
    if (skidding) {
      // Carry ~28% forward inertia along the old travel direction so stops & reversals read as a true slide/brace
      targetVel.set(skidDirRef.current.x, 0, skidDirRef.current.z).multiplyScalar(maxSpeed * 0.28);
    } else if (hasInput) {
      // Blend toward avatar facing so rounding a corner arcs naturally with forward inertia
      const steerX = THREE.MathUtils.lerp(move.x, fx, 0.55);
      const steerZ = THREE.MathUtils.lerp(move.z, fz, 0.55);
      const steerLen = Math.hypot(steerX, steerZ);
      if (steerLen > 1e-4) {
        targetVel.set(steerX / steerLen, 0, steerZ / steerLen);
      } else {
        targetVel.copy(move);
      }
      targetVel.multiplyScalar(maxSpeed * Math.max(0.42, facingDot));
    } else {
      targetVel.set(0, 0, 0);
    }
    const acc = accRef.current;
    if (skidding) {
      // Skids keep the old constant brace (a deliberate, readable slide)
      const dvx = targetVel.x - vel.x;
      const dvz = targetVel.z - vel.z;
      const dvLen = Math.hypot(dvx, dvz);
      const maxStep = 26 * dt;
      if (dvLen <= maxStep) { vel.x = targetVel.x; vel.z = targetVel.z; }
      else { vel.x += (dvx / dvLen) * maxStep; vel.z += (dvz / dvLen) * maxStep; }
      acc.set(0, 0, 0);
    } else {
      // Critically damped velocity spring (movement.json): smooth acceleration on start, stop and turns.
      const omega = !grounded ? MOVE_TUNING.air_omega : hasInput ? MOVE_TUNING.start_omega : MOVE_TUNING.stop_omega;
      const [nvx, nax] = springStep(vel.x, acc.x, targetVel.x, omega, dt);
      const [nvz, naz] = springStep(vel.z, acc.z, targetVel.z, omega, dt);
      // Safety cap: never push harder than the old maximum (GROUND_ACCEL/FRICTION tier, a bit of headroom)
      let dvx = nvx - vel.x, dvz = nvz - vel.z;
      const cap = (grounded ? MOVE_TUNING.accel_cap_ftps2 : AIR_ACCEL) * dt;
      const dvLen = Math.hypot(dvx, dvz);
      if (dvLen > cap) { dvx *= cap / dvLen; dvz *= cap / dvLen; acc.set(dvx / dt, 0, dvz / dt); }
      else acc.set(nax, 0, naz);
      vel.x += dvx;
      vel.z += dvz;
      if (!hasInput && Math.hypot(vel.x, vel.z) < 0.02 && Math.hypot(acc.x, acc.z) < 0.05) { vel.x = 0; vel.z = 0; acc.set(0, 0, 0); }
    }

    // Move in 2 sub-steps so running into thin walls never tunnels through
    const startX = playerPosRef.current.x;
    const startZ = playerPosRef.current.z;
    const intendedSpeed = Math.hypot(vel.x, vel.z);
    const tileWorld = avatarTileWorld();
    // A blocking tile she already overlaps appeared under her (built, undone, imported): walk out of it.
    ghostTilesUnderAvatar(tileWorld, startX, startZ, PLAYER_RADIUS_FT);
    for (let i = 0; i < 2; i++) {
      const fromX = playerPosRef.current.x;
      const fromZ = playerPosRef.current.z;
      const resolved = resolvePlayerWallCollision(
        playerPosRef.current.x + vel.x * dt * 0.5,
        playerPosRef.current.z + vel.z * dt * 0.5,
        PLAYER_RADIUS_FT,
        state.blueprint.walls,
        state.closedDoorIds
      );
      // ...and around furniture (measured from the real models)
      const solid = resolveFurnitureCollision(resolved.x, resolved.z, PLAYER_RADIUS_FT);
      const again = resolvePlayerWallCollision(solid.x, solid.z, PLAYER_RADIUS_FT, state.blueprint.walls, state.closedDoorIds);
      // ...and around solid world tiles (fences, garden walls, benches): slides, keeping the tangential part
      const tiled = moveCircleVsTiles(tileWorld, fromX, fromZ, again.x, again.z, PLAYER_RADIUS_FT, avatarTileBody.ghost);
      // ...and around town traffic (car bodies, walkers): she can't walk through them, they push her aside.
      const traffic = resolveTrafficCollision(tiled.x, tiled.z, PLAYER_RADIUS_FT);
      // ...and around placed 3D pieces (walls, closed doors, furniture, parked vehicles) and the demo town.
      const placed = resolveAssetCollision(fromX, fromZ, traffic.x, traffic.z, PLAYER_RADIUS_FT, useInteractiveAssetsStore.getState().items, feetYRef.current - getWalkHeight(traffic.x, traffic.z));
      let clear = resolveWorldSolids(fromX, fromZ, placed.x, placed.z, PLAYER_RADIUS_FT, DOWNTOWN_ACTIVE ? feetYRef.current : 0);
      if (crouchBlendRef.current > 0.2 && solidNear.length) clear = roomToBend(solidNear, clear.x, clear.z, avatarYawRef.current, feetYRef.current, crouchBlendRef.current);
      playerPosRef.current.x = clear.x;
      playerPosRef.current.z = clear.z;
    }
    releaseGhostTiles(tileWorld, playerPosRef.current.x, playerPosRef.current.z, PLAYER_RADIUS_FT);
    // Real velocity after wall sliding (so you don't keep "pushing" into a wall)
    if (dt > 0) {
      vel.x = (playerPosRef.current.x - startX) / dt;
      vel.z = (playerPosRef.current.z - startZ) / dt;
      // Sliding may only slow her down. A push-out (overlap resolved this frame) is a position fix, not an
      // impulse: without this cap a 1 ft push in a 16 ms frame became ~60 ft/s of momentum and threw
      // her right off the Tile Lab.
      const real = Math.hypot(vel.x, vel.z);
      // Expressions: a push-out (moved far faster than she walked) or walking smack into something.
      if (real > intendedSpeed + 3) pulseExpression('surprised', now);
      else if (bumpRef.current.update(intendedSpeed, real, now)) {
        pulseExpression('surprised', now);
        const p = playerPosRef.current;
        if (DOWNTOWN_ACTIVE && intendedSpeed > 9 && wasGroundedRef.current && !stunt.on) startStunt(startLanding(bumpInto(now / 1000), { x: p.x, y: feetYRef.current, z: p.z }, avatarYawRef.current, 0, walkGroundAt, (x, z) => isClear(solidNear, x, z, feetYRef.current, 0.8)));
      }
      if (real > intendedSpeed + 1e-6) {
        const k = intendedSpeed / real;
        vel.x *= k;
        vel.z *= k;
      }
    }
    speed = Math.hypot(vel.x, vel.z);
    isMoving = speed > 0.35;

    // Tile Build gesture: light wrist flick (simple pop, not a heavy hammer smash).
    const gesture = cameraHandoff.buildGesture;
    if (gesture.seq !== lastBuildSeqRef.current) {
      lastBuildSeqRef.current = gesture.seq;
      swingRef.current = 0.45;
      if (gesture.face) {
        const dx = gesture.x - playerPosRef.current.x;
        const dz = gesture.z - playerPosRef.current.z;
        if (Math.hypot(dx, dz) > 0.3) {
          buildFaceYawRef.current = Math.atan2(dx, dz);
          buildFaceUntilRef.current = now + 650;
        }
      }
    }

    if (cameraHandoff.faceTo !== null) { buildFaceYawRef.current = cameraHandoff.faceTo; buildFaceUntilRef.current = now + 120; }
    // Face the camera look direction when idle/turning camera, or steer smoothly along movement
    if (!isMoving && !hasInput) {
      const idleTargetYaw =
        buildFaceUntilRef.current > now ? buildFaceYawRef.current : camYawRef.current + Math.PI;
      // In town the head goes first: the feet stay put until the player looks well past a shoulder, then the body steps round.
      const past = Math.abs(angleDelta(avatarYawRef.current, idleTargetYaw));
      if (past > 1.35 || buildFaceUntilRef.current > now) turnInPlaceRef.current = true; else if (past < 0.12) turnInPlaceRef.current = false;
      if (!DOWNTOWN_ACTIVE || turnInPlaceRef.current) avatarYawRef.current += angleDelta(avatarYawRef.current, idleTargetYaw) * damp(DOWNTOWN_ACTIVE ? 5 : 10, dt);
    }
    if (hasInput || isMoving) {
      const targetAvatarYaw = hasInput ? Math.atan2(move.x, move.z) : Math.atan2(vel.x, vel.z);
      // Weightier cornering arcs so turning visibly banks and leans like a real person rounding a corner
      const turnRate = THREE.MathUtils.lerp(11.5, 6.2, runBlendRef.current);
      avatarYawRef.current += angleDelta(avatarYawRef.current, targetAvatarYaw) * damp(turnRate, dt);
    }
    if (isMoving) {
      // One full cycle = two steps: shortened by 1 in/step (~4.73 ft/cycle walk, ~7.83 ft/cycle run)
      const strideFt =
        THREE.MathUtils.lerp(4.73, 7.83, runBlendRef.current) *
        THREE.MathUtils.lerp(1, 0.72, crouchBlendRef.current);
      const prevBob = walkBobRef.current;
      walkBobRef.current += dt * (speed / strideFt) * Math.PI * 2;
      // The step itself is heard when the drawn shoe lands (engine/footfall, called by the avatar).
      stepSoundRef.current = grounded
        ? () => {
            const onRug = softFootstepsAt(avatarTileWorld(), playerPosRef.current.x, playerPosRef.current.z); // a rug softens steps
            const av = character.avatar;
            return { terrain: terrainEval.terrainCategory, inside: insideHouseNow, cadence: isCrouching || onRug ? 'crouch' : wantsRun && !heavyLoad ? 'run' : 'walk', voice: footstepVoice(playerShoe, av?.bodyType, av?.heightScale) };
          }
        : null;
    } else stepSoundRef.current = null;

    // ---------- Vertical: gravity, Wind-Glider slow-fall, landing ----------
    const g = velYRef.current < 0 ? GRAVITY * FALL_GRAVITY_MULT : GRAVITY;
    velYRef.current = Math.max(-MAX_FALL_SPEED, velYRef.current - g * dt);
    const isGlidingNow = terrainEval.gliderActive && !!keys['Space'] && velYRef.current < -3.5;
    if (isGlidingNow) {
      velYRef.current = -3.5;
      if (!wasGlidingRef.current) terrainFoley.playGliderOpen();
    }
    wasGlidingRef.current = isGlidingNow;
    feetYRef.current += velYRef.current * dt;
    // Land on the terrain, or stay glued to it walking downhill (engine/terrainWalk)
    const feet = feetStateRef.current;
    feet.feetY = feetYRef.current;
    feet.velY = velYRef.current;
    feet.grounded = wasGroundedRef.current;
    const impact = settleFeetOnGround(feet, walkGroundAt(playerPosRef.current.x, playerPosRef.current.z, feetYRef.current));
    if (DOWNTOWN_ACTIVE) {
      const p = playerPosRef.current, drop = fallFromRef.current - feet.feetY;
      onSteepRef.current = !!worldSolids.current?.steep?.(p.x, p.z);
      if (feet.grounded && !onSteepRef.current && (!wasGroundedRef.current || drop > 3) && !stunt.on) { const kind = landingFor(drop, Math.hypot(vel.x, vel.z)); if (kind) startStunt(startLanding(kind, { x: p.x, y: feet.feetY, z: p.z }, avatarYawRef.current, 0, walkGroundAt, (x, z) => isClear(solidNear, x, z, feet.feetY, 0.8))); }
      fallFromRef.current = feet.grounded && !onSteepRef.current ? feet.feetY : Math.max(fallFromRef.current, feet.feetY);
      const lit = playerHold.kind !== null;
      updateTouch(solidNear, p.x, feet.feetY, p.z, avatarYawRef.current, dt, { free: feet.grounded && !handsFull && !placing && !stunt.on, pushing: hasInput, moving: speed > 1.2, freeHands: { l: true, r: !lit }, crouch: isCrouching });
    }
    if (impact > 1.8) {
      terrainFoley.playLanding(terrainEval.terrainCategory, impact, insideHouseNow);
    }
    if (impact > 8) {
      landDipRef.current = Math.min(0.55, impact * 0.022); // little camera "oomph" on landing
    }
    feetYRef.current = feet.feetY;
    velYRef.current = feet.velY;
    wasGroundedRef.current = feet.grounded;
    playerPosRef.current.y = feetYRef.current;
    phaseRef.current = 'none';
    activityRuntime.phase = 'none';
    poseStateRef.current.y += (0 - poseStateRef.current.y) * damp(10, dt);
    poseStateRef.current.lie += (0 - poseStateRef.current.lie) * damp(8, dt);
    poseStateRef.current.pose = carry ? 'carry' : 'stand';
    } // end normal movement
    landDipRef.current = Math.max(0, landDipRef.current - dt * 2.4);

    const isAirborneNow =
      feetYRef.current - walkGroundAt(playerPosRef.current.x, playerPosRef.current.z, feetYRef.current) > 0.15 ||
      velYRef.current > 2.5;
    const moveTarget = THREE.MathUtils.clamp(speed / (WALK_SPEED * 0.45), 0, 1);
    moveBlendRef.current += (moveTarget - moveBlendRef.current) * damp(isMoving ? 18 : 14, dt);
    const runTarget = THREE.MathUtils.clamp((speed - WALK_SPEED) / (RUN_SPEED - WALK_SPEED), 0, 1);
    runBlendRef.current += (runTarget - runBlendRef.current) * damp(8, dt);
    crouchBlendRef.current +=
      ((isCrouching ? 1 : 0) - crouchBlendRef.current) * damp(isCrouching ? 14 : 10, dt);
    airBlendRef.current +=
      ((isAirborneNow ? 1 : 0) - airBlendRef.current) * damp(isAirborneNow ? 26 : 18, dt);
    // Ease skid pose in over ~40 ms and out over ~120 ms (zero snap)
    if (skidding) {
      skidBlendRef.current = Math.min(1, skidBlendRef.current + dt / 0.04);
    } else {
      skidBlendRef.current = Math.max(0, skidBlendRef.current - dt / 0.12);
    }

    const targetEye = THREE.MathUtils.lerp(STAND_EYE_HEIGHT, CROUCH_EYE_HEIGHT, crouchBlendRef.current);
    eyeHeightRef.current += (targetEye - eyeHeightRef.current) * damp(10, dt);

    // Share with Architect Mode so the Build camera flies out from here
    cameraHandoff.hasPlayer = true;
    cameraHandoff.playerPos.copy(playerPosRef.current);
    cameraHandoff.avatarYaw = avatarYawRef.current;
    cameraHandoff.camYaw = camYawRef.current;
    cameraHandoff.camPitch = camPitchRef.current;

    // ---------- Tool swing ----------
    if (
      isActionRef.current &&
      (activeTool === 'paintbrush' || activeTool === 'roller' || activeTool === 'primer')
    ) {
      swingRef.current = 0.5 + 0.5 * Math.sin(now * 0.018);
    } else {
      swingRef.current = Math.max(0, swingRef.current - dt * 7.5);
    }

    // ---------- Avatar ----------
    avatarAnimRef.current.walkPhase = walkBobRef.current;
    avatarAnimRef.current.isMoving = isMoving;
    avatarAnimRef.current.isRunning = speed > (WALK_SPEED + RUN_SPEED) / 2;
    avatarAnimRef.current.isJumping = (isAirborneNow || (DOWNTOWN_ACTIVE && onSteepRef.current)) && !climb.on && !stunt.on;
    avatarAnimRef.current.isCrouching = isCrouching;
    avatarAnimRef.current.moveBlend = moveBlendRef.current;
    avatarAnimRef.current.runBlend = runBlendRef.current;
    avatarAnimRef.current.crouchBlend = crouchBlendRef.current;
    avatarAnimRef.current.airBlend = airBlendRef.current;
    avatarAnimRef.current.vy = velYRef.current;
    avatarAnimRef.current.skidding = skidding;
    avatarAnimRef.current.skidBlend = skidBlendRef.current;
    avatarAnimRef.current.swing = swingRef.current;
    // The head turns to where the player looks. Looking straight behind, it comes back to the front.
    if (DOWNTOWN_ACTIVE) { const q = angleDelta(avatarYawRef.current, camYawRef.current + Math.PI), back = THREE.MathUtils.smoothstep(Math.abs(q), 1.9, 2.6); (avatarAnimRef.current as { gaze?: { yaw: number; pitch: number } }).gaze = { yaw: THREE.MathUtils.clamp(q, -1.3, 1.3) * (1 - back), pitch: THREE.MathUtils.clamp(-(camPitchRef.current + 0.28) * 0.8, -0.45, 0.4) * (1 - back) }; }

    const ps = poseStateRef.current;
    const pose = (
      act && phaseRef.current !== 'approach' ? ps.pose : carry ? 'carry' : 'stand'
    ) as Pose;
    avatarAnimRef.current.pose = pose;
    avatarAnimRef.current.carryKind = carry ? (carry.kind === 'material' ? carry.material : 'furniture') : null;
    avatarAnimRef.current.seated = ps.lie < 0.5 && Math.abs(ps.y) > 0.05;
    avatarAnimRef.current.lookTargetYaw = buildFaceUntilRef.current > now ? buildFaceYawRef.current : null;

    if (avatarGroupRef.current) {
      avatarGroupRef.current.position.copy(playerPosRef.current);
      avatarGroupRef.current.rotation.set(0, avatarYawRef.current, 0);
    }
    // Sit / lie offsets live on an inner group so they never fight the walking yaw
    if (poseGroupRef.current) {
      poseGroupRef.current.position.y = ps.y;
      poseGroupRef.current.rotation.x = -ps.lie * (Math.PI / 2);
    }

    // ---------- Camera ----------
    if (state.cameraPerspective === 'third') {
      if (viewYawRef.current === null || Math.abs(angleDelta(viewYawRef.current, camYawRef.current)) > CAM_TUNING.view_rot_snap_rad) {
        viewYawRef.current = camYawRef.current; // first frame, warp or big jump: no slow swing
        viewYawVelRef.current = 0;
      } else {
        [viewYawRef.current, viewYawVelRef.current] = springStepAngle(
          viewYawRef.current, viewYawVelRef.current, camYawRef.current, CAM_TUNING.yaw_omega, dt);
      }
      const viewYaw = viewYawRef.current;
      // Action preset for this frame (sit, door, jump, build, talk) and its springed shot shape.
      const preset = choosePreset({
        sitting: poseStateRef.current.pose === 'sit' || poseStateRef.current.pose === 'lie',
        airborne: !wasGroundedRef.current && coyoteRef.current <= 0,
        building: useWorldTileStore.getState().active,
        now: performance.now(),
      });
      const shape = presetShapeRef.current;
      {
        const sv = presetVelRef.current, goal = PRESETS[preset];
        for (const k of PRESET_KEYS) [shape[k], sv[k]] = springStep(shape[k], sv[k], goal[k], CAM_TUNING.preset_omega, dt);
      }
      cameraInterestState.preset = preset;
      cameraInterestState.presetDist = shape.dist;
      // Smoothed focus point: quick sideways, softer vertically so jumps don't jolt the view
      const focusTargetY =
        playerPosRef.current.y + THREE.MathUtils.lerp(3.9, 2.8, crouchBlendRef.current) - landDipRef.current;
      const focus = focusRef.current;
      if (!focusInitRef.current) {
        focus.set(playerPosRef.current.x, focusTargetY, playerPosRef.current.z);
        focusInitRef.current = true;
      } else {
        const kH = damp(16, dt);
        const kV = damp(7, dt);
        focus.x += (playerPosRef.current.x - focus.x) * kH;
        focus.z += (playerPosRef.current.z - focus.z) * kH;
        focus.y += (focusTargetY - focus.y) * kV;
      }

      // Smooth zoom
      camDistRef.current += (camDistTargetRef.current * shape.dist - camDistRef.current) * damp(10, dt);

      // Over-the-right-shoulder framing: shift the camera pivot to the avatar's right shoulder
      // (clamped against nearby tile walls on the right so it never clips through a wall).
      const rightX = Math.cos(viewYaw);
      const rightZ = -Math.sin(viewYaw);
      const tileWorld = useWorldTileStore.getState().world;
      const tileGroundY = tileGroundHeight(focus.x, focus.z);
      const wallClearRight = clampCameraBoomToTileWalls(
        tileWorld,
        focus.x,
        focus.y,
        focus.z,
        rightX,
        0,
        rightZ,
        CAM_SHOULDER_RIGHT_FT * Math.max(1, shape.shoulder) + CAM_WALL_PADDING,
        tileGroundY,
        tileWallHeightFt
      );
      const targetShoulder = Math.max(0, Math.min(CAM_SHOULDER_RIGHT_FT * shape.shoulder, wallClearRight - CAM_WALL_PADDING));
      shoulderOffsetRef.current += (targetShoulder - shoulderOffsetRef.current) * damp(10, dt);
      const shoulderX = rightX * shoulderOffsetRef.current;
      const shoulderZ = rightZ * shoulderOffsetRef.current;
      const shoulderFocusX = focus.x + shoulderX;
      const shoulderFocusZ = focus.z + shoulderZ;

      // Direction from focus to camera
      const basePitch = THREE.MathUtils.clamp(camPitchRef.current + shape.pitch, -1.2, 0.55);
      const boomDir = (p: number, out: THREE.Vector3) =>
        out
          .set(
            Math.sin(viewYaw) * Math.cos(p),
            -Math.sin(p) + 1.0 / Math.max(camDistRef.current, 1),
            Math.cos(viewYaw) * Math.cos(p)
          )
          .normalize();
      // Hills and rock faces: march the boom and stop short of the first point that dips under the ground
      const hillBoom = (d: THREE.Vector3) => {
        for (let l = 1.5; l < camDistRef.current; l += 1) {
          if (focus.y + d.y * l < getGroundHeight(focus.x + d.x * l, focus.z + d.z * l) + 0.8) return Math.max(1.2, l - 1);
        }
        return camDistRef.current;
      };
      // Landed at the foot of a drop with the rock right behind the camera: swing round to the open side so the landing is seen.
      const act = stunt.on;
      if (act && (act.kind === 'hero' || act.kind === 'land' || act.kind === 'roll' || act.kind === 'fall') && hillBoom(boomDir(basePitch, camProbeVec.current)) < 8) {
        const open = (k: number) => {
          let n = 0;
          for (const a of [0.6, 1.1, 1.6]) n += hillBoom(boomDir(basePitch, camProbeVec.current).applyAxisAngle(camera.up, a * k));
          return n;
        };
        camYawRef.current += (open(1) >= open(-1) ? 1 : -1) * 2 * dt;
      }
      const tileBoom = (d: THREE.Vector3) =>
        Math.min(
          hillBoom(d),
          clampCameraBoomToTileWalls(tileWorld, shoulderFocusX, focus.y, shoulderFocusZ, d.x, d.y, d.z, camDistRef.current, tileGroundY, tileWallHeightFt),
          clampBoomToAssets(shoulderFocusX, focus.y, shoulderFocusZ, d.x, d.y, d.z, camDistRef.current, useInteractiveAssetsStore.getState().items),
          clampBoomToAssets(shoulderFocusX, focus.y, shoulderFocusZ, d.x, d.y, d.z, camDistRef.current, townPiecesNear(focus.x, focus.z))
        );
      // Roofless rooms (tile house walls): when the walls would squeeze the boom so close that she is hidden,
      // tilt it up over the wall tops instead, so the view looks down into the room at her.
      const needFt = Math.min(camDistRef.current, INDOOR_VIEW_FT);
      // A boom angle works when it is long enough and the sightline from her feet to the camera clears the
      // walls too (so the near wall top does not cut her off at the waist).
      const viewOk = (d: THREE.Vector3) => {
        const len = Math.min(camDistRef.current, tileBoom(d));
        if (len < needFt - 0.05) return false;
        const fx = focus.x, fz = focus.z, fy = tileGroundY + 0.05;
        const cx = focus.x + d.x * len - fx;
        const cy = focus.y + d.y * len - fy;
        const cz = focus.z + d.z * len - fz;
        const l = Math.hypot(cx, cy, cz);
        if (l < 1e-3) return true;
        return clampCameraBoomToTileWalls(tileWorld, fx, fy, fz, cx / l, cy / l, cz / l, l, tileGroundY, tileWallHeightPadded, 0, 0) >= l - 1e-3;
      };
      let pitchLift = 0;
      if (tileBoom(boomDir(basePitch, camProbeVec.current)) < needFt - 0.05) {
        pitchLift = INDOOR_MAX_PITCH - basePitch;
        for (let p = basePitch - 0.1; p > INDOOR_MAX_PITCH; p -= 0.1) {
          if (viewOk(boomDir(p, camProbeVec.current))) {
            pitchLift = p - basePitch;
            break;
          }
        }
      }
      indoorPitchRef.current += (pitchLift - indoorPitchRef.current) * damp(pitchLift < indoorPitchRef.current ? 9 : 4, dt);
      const pitch = Math.max(INDOOR_MAX_PITCH, basePitch + indoorPitchRef.current);
      const dir = boomDir(pitch, camDirVec.current);

      // Camera collision: pull in when a wall is between you and the camera
      refreshCameraBlockers(now);
      let allowed = camDistRef.current;
      const ray = camRayRef.current;
      ray.set(focus, dir);
      ray.near = 0;
      ray.far = camDistRef.current + CAM_WALL_PADDING;
      const hits = ray.intersectObjects(camBlockersRef.current, false);
      if (hits.length > 0) {
        allowed = Math.max(1.2, hits[0].distance - CAM_WALL_PADDING);
      }
      allowed = Math.min(
        allowed,
        clampCameraToWalls(
          focus.x,
          focus.z,
          dir.x,
          dir.z,
          Math.hypot(dir.x, dir.z),
          camDistRef.current,
          state.blueprint.walls,
          state.closedDoorIds
        )
      );
      // ...and tile walls (house shells, garden walls, fences, closed doors): stop just before the first face.
      allowed = Math.min(
        allowed,
        tileBoom(dir)
      );
      // Snap in instantly (no clipping), ease back out gently
      if (allowed < camClampedDistRef.current) {
        camClampedDistRef.current = allowed;
      } else {
        camClampedDistRef.current += (allowed - camClampedDistRef.current) * damp(5, dt);
      }

      desiredPos.current
        .set(shoulderFocusX, focus.y, shoulderFocusZ)
        .addScaledVector(dir, camClampedDistRef.current);

      // Backed into a wall? Lift the camera up to look over her head instead of
      // ending up inside the avatar (Roblox does the same thing).
      const closeness = THREE.MathUtils.clamp((4 - camClampedDistRef.current) / 2.8, 0, 1);
      liftRef.current += (closeness * 1.6 - liftRef.current) * damp(9, dt);
      desiredPos.current.y += liftRef.current;
      // Never below the ground under the camera (0.6 on the pads, as before)
      desiredPos.current.y = Math.max(
        getGroundHeight(desiredPos.current.x, desiredPos.current.z) + 1.08,
        desiredPos.current.y
      );

      // Hide the avatar whenever the camera is close to her head (including mid-blend or indoors)
      if (avatarGroupRef.current) {
        const headDist = Math.hypot(
          camera.position.x - playerPosRef.current.x,
          camera.position.y - (playerPosRef.current.y + 3.8),
          camera.position.z - playerPosRef.current.z
        );
        avatarGroupRef.current.visible =
          camClampedDistRef.current > 3.8 && headDist > 3.3;
      }
      // Over-the-right-shoulder ground-look: aim past the right shoulder forward and slightly down
      // toward the ground ahead so walking, building, and snapping read clearly.
      const lookT = lookTargetVec.current.set(
        shoulderFocusX,
        focus.y - CAM_GROUND_LOOK_DROP_FT - shape.lookDrop,
        shoulderFocusZ
      );
      const lookAhead = CAM_GROUND_LOOK_AHEAD_FT + (liftRef.current / 1.6) * 7;
      const dh = Math.hypot(dir.x, dir.z);
      if (dh > 0.05) {
        lookT.x -= (dir.x / dh) * lookAhead;
        lookT.z -= (dir.z / dh) * lookAhead;
      }
      // Interest lean (doors, NPCs, cars, sounds) and lead ahead of motion; mouse / A-D input always wins.
      {
        const nowMs = performance.now();
        const inputRecent = nowMs - lastDriveCamInputRef.current < CAM_TUNING.input_hold_s * 1000;
        const pick = inputRecent ? null : pickInterest(playerPosRef.current.x, playerPosRef.current.z, -Math.sin(viewYaw), -Math.cos(viewYaw), nowMs);
        const lean = pick ? leanToward(pick.point, focus, pick.score, CAM_TUNING.interest_strength, CAM_TUNING.interest_max_ft) : { x: 0, y: 0, z: 0 };
        const om = inputRecent ? CAM_TUNING.interest_override_omega : CAM_TUNING.interest_omega;
        const L = leanRef.current, LV = leanVelRef.current;
        [L.x, LV.x] = springStep(L.x, LV.x, lean.x, om, dt);
        [L.y, LV.y] = springStep(L.y, LV.y, lean.y, om, dt);
        [L.z, LV.z] = springStep(L.z, LV.z, lean.z, om, dt);
        const v = velRef.current;
        let ldx = v.x * CAM_TUNING.lead_s, ldz = v.z * CAM_TUNING.lead_s;
        const lh = Math.hypot(ldx, ldz);
        if (lh > CAM_TUNING.lead_max_ft) { ldx *= CAM_TUNING.lead_max_ft / lh; ldz *= CAM_TUNING.lead_max_ft / lh; }
        const D = leadRef.current, DV = leadVelRef.current;
        [D.x, DV.x] = springStep(D.x, DV.x, ldx, CAM_TUNING.lead_omega, dt);
        [D.z, DV.z] = springStep(D.z, DV.z, ldz, CAM_TUNING.lead_omega, dt);
        lookT.x += L.x + D.x;
        lookT.y += L.y;
        lookT.z += L.z + D.z;
        cameraInterestState.target = pick?.point.id ?? null;
        cameraInterestState.point = pick ? { x: pick.point.x, y: pick.point.y, z: pick.point.z } : null;
        cameraInterestState.leanFt = Math.hypot(L.x, L.z);
        cameraInterestState.leadFt = Math.hypot(D.x, D.z);
      }
      lookMatrix.current.lookAt(desiredPos.current, lookT, camera.up);
      desiredQuat.current.setFromRotationMatrix(lookMatrix.current);
    } else {
      desiredPos.current.set(
        playerPosRef.current.x,
        playerPosRef.current.y +
          eyeHeightRef.current +
          Math.sin(walkBobRef.current) * 0.05 * Math.min(1, speed / WALK_SPEED) -
          landDipRef.current * 0.5,
        playerPosRef.current.z
      );
      lookEuler.current.set(camPitchRef.current, camYawRef.current, 0, 'YXZ');
      desiredQuat.current.setFromEuler(lookEuler.current);
    }

    // Glide from previous view (mode switch / warp / perspective swap)
    if (blendTRef.current < 1) {
      blendTRef.current = Math.min(1, blendTRef.current + dt / MODE_BLEND_SECONDS);
      const e = easeInOutCubic(blendTRef.current);
      camera.position.lerpVectors(blendFromPos.current, desiredPos.current, e);
      camera.quaternion.slerpQuaternions(blendFromQuat.current, desiredQuat.current, e);
      camAngVelRef.current.set(0, 0, 0);
    } else {
      camera.position.copy(desiredPos.current);
      if (state.cameraPerspective === 'third') {
        // Position stays hard-clamped (never inside a wall); only the rotation is springed.
        springQuat(camera.quaternion, camAngVelRef.current, desiredQuat.current, CAM_TUNING.view_rot_omega, dt, CAM_TUNING.view_rot_snap_rad);
      } else {
        camera.quaternion.copy(desiredQuat.current); // first-person mouse look stays 1:1
      }
    }

    // Field of view widens a little with speed (springed; first person and blends keep the base).
    if (camera instanceof THREE.PerspectiveCamera) {
      if (fovRef.current === null) fovRef.current = camera.fov;
      const horiz = Math.hypot(velRef.current.x, velRef.current.z);
      const fovTarget = CAM_TUNING.fov_base + (state.cameraPerspective === 'third' && blendTRef.current >= 1
        ? Math.min(CAM_TUNING.fov_max_add, horiz * CAM_TUNING.fov_per_ftps) + presetShapeRef.current.fov : 0);
      [fovRef.current, fovVelRef.current] = springStep(fovRef.current, fovVelRef.current, fovTarget, CAM_TUNING.fov_omega, dt);
      if (Math.abs(camera.fov - fovRef.current) > 0.01) {
        camera.fov = fovRef.current;
        camera.updateProjectionMatrix();
      }
      cameraInterestState.fov = camera.fov;
    }

    // First-Person In-Hand Tool Viewmodel
    if (state.cameraPerspective === 'first' && handGroupRef.current) {
      const bobX = Math.cos(walkBobRef.current * 0.5) * 0.025;
      const bobY = Math.abs(Math.sin(walkBobRef.current * 0.5)) * 0.025;

      const offset = handOffsetVec.current.set(
        0.52 + bobX - swingRef.current * 0.06,
        -0.42 - bobY + swingRef.current * 0.07,
        -0.95 - swingRef.current * 0.12
      );
      offset.applyQuaternion(camera.quaternion);
      handGroupRef.current.position.copy(camera.position).add(offset);
      handGroupRef.current.quaternion.copy(camera.quaternion);
      handGroupRef.current.rotateX(-swingRef.current * 0.32);
      handGroupRef.current.rotateZ(swingRef.current * 0.14);
    }

    // Detect nearby door for [E] Open/Close prompt
    const nearDoor = findNearestDoor(playerPosRef.current.x, playerPosRef.current.z, state.blueprint.walls);
    // ...and offer doors to the interest camera (house door opening centre, or the nearest tile door).
    {
      const wall = nearDoor ? state.blueprint.walls.find((w) => w.id === nearDoor.wallId) : undefined;
      const op = wall?.openings.find((o) => o.id === nearDoor!.openingId);
      if (wall && op) {
        const wx = wall.end[0] - wall.start[0], wz = wall.end[1] - wall.start[1];
        const wl = Math.hypot(wx, wz) || 1;
        const t = op.offsetFt + op.widthFt / 2;
        setInterest({ id: 'door:house', kind: 'door', x: wall.start[0] + (wx / wl) * t, y: playerPosRef.current.y + 3.5, z: wall.start[1] + (wz / wl) * t, weight: 0.8 });
      } else clearInterest('door:house');
      const tw = avatarTileWorld();
      const td = findTileDoor(tw, playerPosRef.current.x, playerPosRef.current.z);
      if (td) {
        const [tx, tz] = tw.tileCenter(td.tile.ix, td.tile.iz);
        setInterest({ id: 'door:tile', kind: 'door', x: tx, y: playerPosRef.current.y + 3.5, z: tz, weight: 0.8 });
      } else clearInterest('door:tile');
    }
    const nearId = nearDoor ? nearDoor.openingId : null;
    if (nearId !== state.nearbyDoorId) {
      state.setNearbyDoorId(nearId);
    }

    // Detect nearby parked vehicle for [F] Ride / Drive / Dealership prompt (never through house walls!)
    let nearVeh: 'bicycle' | 'pickup' | 'hatchback' | null = null;
    const playerIndoors = isPointInsideHouse(
      playerPosRef.current.x,
      playerPosRef.current.z,
      state.blueprint
    );
    if (!playerIndoors) {
      let bestVehDist = 6.2;
      for (const vid of ['bicycle', 'pickup', 'hatchback'] as const) {
        const vp = state.vehiclePositions[vid];
        if (!vp) continue;
        const d = Math.hypot(playerPosRef.current.x - vp.x, playerPosRef.current.z - vp.z);
        const maxD = vid === 'bicycle' ? 4.8 : 6.2;
        if (d < maxD && d < bestVehDist) {
          bestVehDist = d;
          nearVeh = vid;
        }
      }
    }
    if (nearVeh !== state.nearbyVehicleId) {
      state.setNearbyVehicleId(nearVeh);
    }

    // Check if walking into an Active Job Waypoint Beacon!
    if (state.activeJob && state.activeJob.id !== 'home_painter') {
      const def = NEIGHBORHOOD_JOBS.find((j) => j.id === state.activeJob!.id);
      if (def) {
        const [tx, tz] = state.activeJob.stage === 1 ? def.pickupPos : def.dropoffPos;
        if (Math.hypot(playerPosRef.current.x - tx, playerPosRef.current.z - tz) < 6.5) {
          state.advanceOrCompleteJob();
        }
      }
    }

    // Pointer-Lock Continuous Painting & Crosshair Hover
    const locked = document.pointerLockElement === gl.domElement;
    if (locked) {
      if (
        isActionRef.current &&
        (state.activeTool === 'paintbrush' || state.activeTool === 'roller' || state.activeTool === 'primer')
      ) {
        runCrosshairAction(false);
      }

      if (now - lastHoverCheckRef.current > 110) {
        lastHoverCheckRef.current = now;
        const raycaster = raycasterRef.current;
        raycaster.setFromCamera(centerNDC.current, camera);
        raycaster.far = state.cameraPerspective === 'third' ? camClampedDistRef.current + 12 : 12;
        const hits = raycaster.intersectObjects(scene.children, true);
        const hit = hits.find((h) => h.object.userData && h.object.userData.specId);
        if (hit) {
          const ud = hit.object.userData as {
            specId: string;
            wallId?: string;
            detailNote?: string;
            isPaintableDrywall?: boolean;
          };
          state.setHoveredPart({
            specId: ud.specId,
            wallId: ud.wallId,
            detailNote: ud.detailNote,
          });

          if (state.activeTool === 'studfinder' && ud.isPaintableDrywall && ud.wallId && hit.uv) {
            const wall = state.blueprint.walls.find((w) => w.id === ud.wallId);
            if (wall) {
              const len = Math.hypot(wall.end[0] - wall.start[0], wall.end[1] - wall.start[1]);
              const distFt = (1 - hit.uv.x) * len;
              const spacing = 16 / 12;
              const rem = distFt % spacing;
              if (rem < 0.14 || spacing - rem < 0.14) {
                if (now - lastStudBeepRef.current > 450) {
                  lastStudBeepRef.current = now;
                  soundFX.playStudBeep();
                  state.showToast(`Stud Finder BEEP! Solid 2×4 stud at ${distFt.toFixed(1)}'`);
                }
              }
            }
          }
        }
      }
    }
  });

  if (mode !== 'builder' || drivingVehicleId) return null;

  const bristleColor = activeTool === 'primer' ? '#f6f4ef' : paintColor;

  // What's in her hand during an activity (hammer while framing, book while reading…)
  const heldOverride: HeldOverride | undefined =
    activityPose === 'hammer'
      ? 'hammer'
      : activityPose === 'trowel'
      ? 'trowel'
      : activityPose === 'prime'
      ? 'primer'
      : activityPose === 'read'
      ? 'book'
      : activityPose === 'eat'
      ? 'snack'
      : activityPose || carryState
      ? 'none'
      : undefined;

  return (
    <>
      {/* === THIRD-PERSON CUSTOMIZABLE AVATAR === */}
      {(cameraPerspective === 'third' || inCar) && (
        <group ref={avatarGroupRef} userData={{ isPlayerAvatar: true, noGlow: true }}>
          <group ref={poseGroupRef}>
            <Person
                appearance={character}
                activeTool={activeTool}
                paintColor={paintColor}
                animStateRef={avatarAnimRef}
                heldOverride={heldOverride}
              />
            {carryState && <CarriedThing carry={carryState} activityPose={activityPose} />}
          </group>
        </group>
      )}

      {/* === FIRST-PERSON IN-HAND TOOL VIEWMODEL (when toggled via V or full zoom-in) === */}
      {cameraPerspective === 'first' && !inCar && (
        <group ref={handGroupRef} renderOrder={999} userData={{ noGlow: true }}>
          {activeTool === 'paintbrush' && (
            <group rotation={[0.35, -0.25, 0.18]} scale={0.95}>
              <mesh position={[0, -0.22, 0]}>
                <cylinderGeometry args={[0.028, 0.042, 0.42, 12]} />
                <meshStandardMaterial color="#c88a55" roughness={0.6} />
              </mesh>
              <mesh position={[0, 0.04, 0]}>
                <boxGeometry args={[0.13, 0.11, 0.042]} />
                <meshStandardMaterial color="#d1d5db" metalness={0.75} roughness={0.28} />
              </mesh>
              <mesh position={[0, 0.15, 0]}>
                <boxGeometry args={[0.125, 0.13, 0.036]} />
                <meshStandardMaterial color="#e6d3b3" roughness={0.95} />
              </mesh>
              <mesh position={[0, 0.23, 0]}>
                <boxGeometry args={[0.128, 0.08, 0.04]} />
                <meshStandardMaterial color={bristleColor} roughness={0.45} />
              </mesh>
            </group>
          )}

          {(activeTool === 'roller' || activeTool === 'primer') && (
            <group rotation={[0.3, -0.15, 0.12]} scale={0.95}>
              <mesh position={[0, -0.24, 0]}>
                <cylinderGeometry args={[0.035, 0.038, 0.34, 12]} />
                <meshStandardMaterial color="#4a6fa5" roughness={0.65} />
              </mesh>
              <mesh position={[0, 0.02, 0]}>
                <cylinderGeometry args={[0.012, 0.012, 0.24, 8]} />
                <meshStandardMaterial color="#cbd5e1" metalness={0.8} roughness={0.2} />
              </mesh>
              <mesh position={[0.02, 0.16, 0]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.068, 0.068, 0.34, 16]} />
                <meshStandardMaterial color={bristleColor} roughness={0.85} />
              </mesh>
            </group>
          )}

          {activeTool === 'hammer' && (
            <group rotation={[0.25, -0.2, 0.15]} scale={0.95}>
              <mesh position={[0, -0.15, 0]}>
                <cylinderGeometry args={[0.028, 0.036, 0.52, 10]} />
                <meshStandardMaterial color="#b07d4f" roughness={0.7} />
              </mesh>
              <mesh position={[0, 0.13, -0.05]}>
                <boxGeometry args={[0.07, 0.075, 0.24]} />
                <meshStandardMaterial color="#64748b" metalness={0.75} roughness={0.35} />
              </mesh>
            </group>
          )}

          {activeTool === 'drywall' && (
            <group rotation={[0.1, -0.35, 0.05]} position={[-0.08, 0.04, 0]}>
              <mesh>
                <boxGeometry args={[0.36, 0.44, 0.024]} />
                <meshStandardMaterial color="#ddd7cc" roughness={0.92} />
              </mesh>
              <mesh position={[0, 0, 0.014]}>
                <boxGeometry args={[0.32, 0.03, 0.005]} />
                <meshStandardMaterial color="#94a3b8" />
              </mesh>
            </group>
          )}

          {activeTool === 'mud' && (
            <group rotation={[0.35, -0.25, 0.15]}>
              <mesh position={[0, -0.16, 0]}>
                <cylinderGeometry args={[0.028, 0.032, 0.24, 10]} />
                <meshStandardMaterial color="#d97706" roughness={0.6} />
              </mesh>
              <mesh position={[0, 0.06, 0]}>
                <boxGeometry args={[0.24, 0.2, 0.01]} />
                <meshStandardMaterial color="#cbd5e1" metalness={0.8} roughness={0.25} />
              </mesh>
              <mesh position={[0, 0.14, 0.012]}>
                <boxGeometry args={[0.2, 0.06, 0.025]} />
                <meshStandardMaterial color="#f8f6f0" roughness={0.9} />
              </mesh>
            </group>
          )}

          {activeTool === 'insulate' && (
            <group rotation={[0.15, -0.3, 0.1]}>
              <mesh>
                <boxGeometry args={[0.28, 0.36, 0.11]} />
                <meshStandardMaterial color="#f2b5c4" roughness={0.98} />
              </mesh>
            </group>
          )}

          {activeTool === 'studfinder' && (
            <group rotation={[0.2, -0.2, 0.08]}>
              <mesh>
                <boxGeometry args={[0.14, 0.26, 0.055]} />
                <meshStandardMaterial color="#f59e0b" roughness={0.45} />
              </mesh>
              <mesh position={[0, 0.05, 0.03]}>
                <boxGeometry args={[0.09, 0.07, 0.01]} />
                <meshStandardMaterial color="#10b981" emissive="#10b981" emissiveIntensity={0.6} />
              </mesh>
            </group>
          )}
        </group>
      )}
    </>
  );
};
