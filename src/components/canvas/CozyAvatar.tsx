import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { CharacterAppearance, type StudioPoseId } from '../../types/character';
import { BuilderTool } from '../../types/architecture';
import type { Pose } from '../../data/interactions';
import { useAvatarTextures } from '../../engine/avatarTextures';
import {
  COZY_AVATAR_FACE,
  COZY_AVATAR_HEAD,
  COZY_HAIR_CROWN,
  COZY_HAIRSTYLE_BANGS,
} from '../../engine/avatarFaceLayout';
import { getCompositedFaceTexture } from '../../engine/faceCompositor';
import { getFashionPatternTexture } from '../../engine/fashionPatternTextures';
import {
  AVATAR_HEAD_SCALE,
  AVATAR_RIG,
  AVATAR_RIG_DIMENSIONS,
  LEG_MESH,
  capsuleSpan,
  clampAvatarJointTargets,
  gamePoseTargets,
  locomotionPoseTargets,
  studioPoseTargets,
} from '../../engine/avatarPoseRig';
import {
  AVATAR_LAYER_OFFSET,
  AVATAR_LIMB_PIVOTS,
  AVATAR_SOCKETS,
  resolveModularLoadout,
} from '../../engine/avatarSockets';
import {
  SHAWL_DEPTH,
  SHAWL_PANEL,
  VEST_SHAPE,
  buildSubdividedFabricShell,
  getShawlDrapeGeometry,
  shawlPanelProfile,
  vestProfile,
} from '../../engine/fashionLayerShapes';
import {
  BlinkClock,
  avatarExpressionSignals,
  expressionBlinks,
  pulseExpression,
  quantizeBlink,
  restKindOf,
  selectExpression,
  type AvatarExpression,
} from '../../engine/avatarExpression';
import { AvatarMotionJuice } from '../../engine/avatarMotionJuice';
import { gameEvents } from '../../engine/gameEvents';
import { faceStateKey, renderExpressiveFace } from '../../engine/avatarFaceV1';
import {
  HAIR_BACK_ANCHORS,
  HAIR_BACK_PIECES,
  HAIR_BASE_BANGS,
  visibleBaseVolumes,
  type HairPiece,
} from '../../engine/avatarModularHair';
import { useAvatarCreatorStore } from '../../store/useAvatarCreatorStore';
import { HairModelMesh, type HairLivePhysicsBridge } from './HairModelMesh';
import { DeformableFabricMesh, type FabricLivePhysicsBridge } from './DeformableFabricMesh';
import { createStylizedHairMaterial } from '../../engine/hairMaterial';
import { createStylizedFabricMaterial, fabricPresetForGarment } from '../../engine/fabricMaterial';
import {
  NintendoHairSpringRig,
  buildAvatarHairColliders,
  collectNearbyWorldHairObstacles,
  type WorldBoxObstacle,
} from '../../engine/hairPhysics';
import {
  NintendoFabricSpringRig,
  buildAvatarFabricColliders,
} from '../../engine/fabricPhysics';
import { useGameStore } from '../../store/useGameStore';
import { useLifeStore } from '../../store/useLifeStore';
import { avatarTileWorld, useWorldTileStore } from '../../store/useWorldTileStore';
import { avatarFloor, levelOffsetFt } from '../../engine/worldTiles/levels';
import { ToonHand, ToonShoe, type HandCurlState, type ToeState } from './AvatarDetailParts';
import { DETAIL_LIMITS, NECK, SHOE_SHELLS, groundToeBend, handCurl, toeFromAnkle, type HandAction, type ShoeId } from '../../engine/avatarBaseSkeleton';
import { computeLegJoints } from '../../engine/avatarPoseRig';
import { cameraInterestState } from '../../engine/cameraInterest';

/** Poses where the right hand grips a tool or object (finger curl 'grip'). */
const GRIP_POSES: ReadonlySet<string> = new Set(['carry', 'hammer', 'roll', 'trowel', 'prime', 'pull', 'cook', 'eat', 'read', 'wash']);
const _neckOffset = new THREE.Vector3();
import { tileColliderRects, type ColliderRect } from '../../engine/worldTiles/tileColliders';
import { visualSpecOf } from '../../engine/worldTiles/tileVisualSpecs';
import { tileGroundHeight } from '../../engine/worldTiles/tileGround';
import { TILE_SIZE_FT } from '../../engine/worldTiles/worldTiles';
import { tileDrag } from '../../store/worldTileAim';

/** What the avatar holds in its right hand during an activity (overrides the active tool) */
export type HeldOverride = BuilderTool | 'trowel' | 'book' | 'snack' | 'none';

interface CozyAvatarProps {
  appearance: CharacterAppearance;
  activeTool?: BuilderTool;
  paintColor?: string;
  /** Optional ref driven by BuilderController for smooth walk/swing/pose animation */
  animStateRef?: React.MutableRefObject<{
    walkPhase: number;
    isMoving: boolean;
    isRunning?: boolean;
    isJumping?: boolean;
    isCrouching: boolean;
    moveBlend?: number;
    runBlend?: number;
    crouchBlend?: number;
    airBlend?: number;
    vy?: number;
    skidding?: boolean;
    skidBlend?: number;
    swing: number;
    steerAngle?: number;
    pose?: Pose;
    /** Material / item being carried (changes how the arms hold it) */
    carryKind?: string | null;
    /** True while the avatar is sitting on a seat (bends the legs for eat/sit poses) */
    seated?: boolean;
    /** Incremented on interact (E) / door toggle to trigger crisp reach gesture */
    interactSeq?: number;
    /** Optional world-space yaw for head-lead look toward a targeted build tile or interactable */
    lookTargetYaw?: number | null;
    /** A standing gesture (NPC wave / cheer) played while not moving. */
    gesture?: StudioPoseId | null;
  }>;
  /** Replaces the hand-held tool (e.g. hammer while framing, book while reading) */
  heldOverride?: HeldOverride;
  /** Slow turntable spin when rendered inside the Character Creator preview */
  previewSpin?: boolean;
  /** Dress-to-Impress inspired live runway pose in Character Studio */
  studioPose?: StudioPoseId;
  /** Dev gallery / snapshots: freeze the animation clock at this time and snap joints to their targets */
  frozenTime?: number;
  /** Shows this expression instead of the live one (snapshots / galleries; needs `appearance.avatar`). */
  forcedExpression?: AvatarExpression;
}

const FACE_CANVAS_PX = 512;

/** One hair piece (modular hair); `mirror` flips it to the other side (right twin tail). */
function HairPieceMesh({
  p,
  hairMaterial,
  tieColor,
  mirror = false,
}: {
  p: HairPiece;
  hairMaterial: THREE.MeshStandardMaterial;
  tieColor: string;
  mirror?: boolean;
}) {
  const m = mirror ? -1 : 1;
  const pos: [number, number, number] = [p.position[0] * m, p.position[1], p.position[2]];
  const rot: [number, number, number] | undefined = p.rotation && [p.rotation[0], p.rotation[1] * m, p.rotation[2] * m];
  const g = p.geo;
  return (
    <mesh position={pos} rotation={rot} scale={p.scale} material={p.tie ? undefined : hairMaterial} castShadow>
      {g.kind === 'sphere' && <sphereGeometry args={[g.radius, 16, 14]} />}
      {g.kind === 'capsule' && <capsuleGeometry args={[g.radius, g.length, 10, 14]} />}
      {g.kind === 'cone' && <coneGeometry args={[g.radius, g.height, 10]} />}
      {g.kind === 'torus' && <torusGeometry args={[g.radius, g.tube, 10, 18]} />}
      {p.tie && <meshStandardMaterial color={tieColor} roughness={0.78} />}
    </mesh>
  );
}

const SEATED: Pose[] = ['sit', 'floorsit', 'read'];
/** Baseball cap (head-local): crown rim height and radius. */
const CAP_RIM_Y = 0.2;
const CAP_CROWN_R = 0.6;
/** Shoulder sphere offset inside each arm group: in towards the torso and a touch down (was ±0.02, −0.06). */
export const SHOULDER_TUCK = {
  l: [0.045, -0.075, -0.005] as [number, number, number],
  r: [-0.045, -0.075, -0.005] as [number, number, number],
  scale: [1.02, 1.1, 1.0] as [number, number, number],
};
const thighSpan = capsuleSpan(LEG_MESH.thighCylTop, LEG_MESH.thighCylBottom);
const shinSpan = capsuleSpan(LEG_MESH.shinCylTop, LEG_MESH.shinCylBottom);

/** Lazily cached subdivided procedural garment base shells (shared read-only templates). */
let _garmentShells: {
  shirtHem: THREE.BufferGeometry;
  sweaterHem: THREE.BufferGeometry;
  blazerHem: THREE.BufferGeometry;
  pantCuffJeans: THREE.BufferGeometry;
  pantCuffJoggers: THREE.BufferGeometry;
  shortsHem: THREE.BufferGeometry;
  skirt: THREE.BufferGeometry;
  gownSkirt: THREE.BufferGeometry;
  raincoat: THREE.BufferGeometry;
  capelet: THREE.BufferGeometry;
  apron: THREE.BufferGeometry;
} | null = null;

function getGarmentShells() {
  if (_garmentShells) return _garmentShells;
  const D = AVATAR_RIG_DIMENSIONS;
  _garmentShells = {
    shirtHem: buildSubdividedFabricShell({
      radiusTop: D.torsoRadius + AVATAR_LAYER_OFFSET.TORSO_INNER,
      radiusBottom: D.torsoRadius + AVATAR_LAYER_OFFSET.TORSO_INNER + 0.032,
      height: 0.3,
      radialSegments: 22,
      heightSegments: 5,
      bellFlare: 0.02,
    }),
    sweaterHem: buildSubdividedFabricShell({
      radiusTop: D.torsoRadius + 0.024,
      radiusBottom: D.torsoRadius + 0.04,
      height: 0.22,
      radialSegments: 22,
      heightSegments: 4,
      bellFlare: 0.015,
    }),
    blazerHem: buildSubdividedFabricShell({
      radiusTop: 0.475,
      radiusBottom: 0.53,
      height: 0.42,
      radialSegments: 22,
      heightSegments: 6,
      bellFlare: 0.02,
    }),
    pantCuffJeans: buildSubdividedFabricShell({
      radiusTop: LEG_MESH.radius + 0.008,
      radiusBottom: LEG_MESH.radius + 0.024,
      height: 0.14,
      radialSegments: 16,
      heightSegments: 4,
      bellFlare: 0.01,
    }),
    pantCuffJoggers: buildSubdividedFabricShell({
      radiusTop: LEG_MESH.radius * 0.94,
      radiusBottom: LEG_MESH.radius * 0.86,
      height: 0.12,
      radialSegments: 16,
      heightSegments: 4,
      bellFlare: 0,
    }),
    shortsHem: buildSubdividedFabricShell({
      radiusTop: LEG_MESH.radius + 0.008,
      radiusBottom: LEG_MESH.radius + 0.032,
      height: 0.16,
      radialSegments: 16,
      heightSegments: 4,
      bellFlare: 0.015,
    }),
    skirt: buildSubdividedFabricShell({
      radiusTop: 0.465,
      radiusBottom: 0.88,
      height: 1.06,
      radialSegments: 24,
      heightSegments: 8,
      bellFlare: 0.04,
    }),
    gownSkirt: buildSubdividedFabricShell({
      radiusTop: 0.48,
      radiusBottom: 1.12,
      height: 1.94,
      radialSegments: 26,
      heightSegments: 10,
      bellFlare: 0.05,
    }),
    raincoat: buildSubdividedFabricShell({
      radiusTop: 0.46,
      radiusBottom: 0.6,
      height: 1.36,
      radialSegments: 22,
      heightSegments: 8,
      bellFlare: 0.02,
    }),
    capelet: buildSubdividedFabricShell({
      radiusTop: 0.32,
      radiusBottom: 0.84,
      height: 0.64,
      radialSegments: 22,
      heightSegments: 6,
      bellFlare: 0.04,
    }),
    apron: buildSubdividedFabricShell({
      radiusTop: 0.45,
      radiusBottom: 0.64,
      height: 0.78,
      radialSegments: 18,
      heightSegments: 7,
      bellFlare: 0.02,
      phiStart: -Math.PI * 0.42,
      phiLength: Math.PI * 0.84,
    }),
  };
  return _garmentShells;
}

/** The old egg-headed doll. Retired by avatar golden rule A1: only the dev galleries may draw it. */
export const RetiredDoll: React.FC<CozyAvatarProps> = ({
  appearance,
  activeTool = 'paintbrush',
  paintColor = '#9db59b',
  animStateRef,
  heldOverride,
  previewSpin = false,
  studioPose = 'idle',
  frozenTime,
  forcedExpression,
}) => {
  const rootRef = useRef<THREE.Group>(null);
  const visualRootRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const leftElbowRef = useRef<THREE.Group>(null);
  const rightElbowRef = useRef<THREE.Group>(null);
  const leftWristRef = useRef<THREE.Group>(null);
  const rightWristRef = useRef<THREE.Group>(null);
  // Base-avatar detail joints (avatarBaseSkeleton.ts): finger/thumb curl, toe bend, neck look.
  const lHandCurl = useRef<HandCurlState>({ ...handCurl('relaxed') });
  const rHandCurl = useRef<HandCurlState>({ ...handCurl('relaxed') });
  const lToe = useRef<ToeState>({ bend: 0 });
  const rToe = useRef<ToeState>({ bend: 0 });
  const neckLook = useRef({ yaw: 0, pitch: 0 });
  const torsoRef = useRef<THREE.Group>(null);
  const upperBodyRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const ponytailRef = useRef<THREE.Group>(null);
  /** The 3D hairstyle currently on screen (procedural hair hides only once it has actually loaded). */
  const [shownHairModel, setShownHairModel] = useState<string | null>(null);
  const bowRef = useRef<THREE.Group>(null);
  const modularHairVolumesRef = useRef<THREE.Group>(null);
  const leftShinRef = useRef<THREE.Group>(null);
  const rightShinRef = useRef<THREE.Group>(null);
  const leftAnkleRef = useRef<THREE.Group>(null);
  const rightAnkleRef = useRef<THREE.Group>(null);
  const twinLRef = useRef<THREE.Group>(null);
  const twinRRef = useRef<THREE.Group>(null);
  const legacyLongBackRef = useRef<THREE.Group>(null);
  const legacyLongLRef = useRef<THREE.Group>(null);
  const legacyLongRRef = useRef<THREE.Group>(null);
  const legacyBraidLRef = useRef<THREE.Group>(null);
  const legacyBraidRRef = useRef<THREE.Group>(null);
  const scarfTail0Ref = useRef<THREE.Group>(null);
  const scarfTail1Ref = useRef<THREE.Group>(null);
  const hoodieStr0Ref = useRef<THREE.Group>(null);
  const hoodieStr1Ref = useRef<THREE.Group>(null);
  const leftSleeveCuffRef = useRef<THREE.Mesh>(null);
  const rightSleeveCuffRef = useRef<THREE.Mesh>(null);

  // Nintendo spring physics rigs & live anti-clipping bridges shared with hair + fabric
  const hairSpringRigRef = useRef<NintendoHairSpringRig | null>(null);
  if (!hairSpringRigRef.current) hairSpringRigRef.current = new NintendoHairSpringRig();
  const fabricSpringRigRef = useRef<NintendoFabricSpringRig | null>(null);
  if (!fabricSpringRigRef.current) fabricSpringRigRef.current = new NintendoFabricSpringRig();
  const motionJuiceRef = useRef<AvatarMotionJuice | null>(null);
  if (!motionJuiceRef.current) motionJuiceRef.current = new AvatarMotionJuice();
  const lastInteractSeqRef = useRef(0);
  const rootWorldQuatRef = useRef(new THREE.Quaternion());
  const rootWorldFwdRef = useRef(new THREE.Vector3(0, 0, 1));

  // Trigger a subtle cozy micro-tap + happy face whenever the player places a tile
  useEffect(() => {
    if (!animStateRef) return;
    return gameEvents.on('tilePlaced', (ev) => {
      motionJuiceRef.current?.triggerBuildPop(ev.stroke === 'tick' ? 0.45 : 1);
      pulseExpression('happy');
    });
  }, [animStateRef]);
  const headWorldPosRef = useRef(new THREE.Vector3());
  const headWorldQuatRef = useRef(new THREE.Quaternion());
  const torsoWorldPosRef = useRef(new THREE.Vector3());
  const torsoWorldQuatRef = useRef(new THREE.Quaternion());
  const rootWorldPosRef = useRef(new THREE.Vector3());
  const tileRectScratchRef = useRef<ColliderRect[]>([]);
  const outfitForHairRef = useRef({
    outerItem: 'none',
    neckItem: 'none',
    backItem: 'none',
    headTopItem: 'none',
    beltItem: 'none',
  });
  const hairPhysicsBridgeRef = useRef<HairLivePhysicsBridge>({
    spring: hairSpringRigRef.current.snapshot(),
    colliders: buildAvatarHairColliders({ lArmX: 0, lArmZ: 0, rArmX: -0.35, rArmZ: 0 }),
    frozen: frozenTime !== undefined,
    poseSignature: '',
  });
  const fabricPhysicsBridgeRef = useRef<FabricLivePhysicsBridge>({
    spring: fabricSpringRigRef.current.snapshot(),
    colliders: buildAvatarFabricColliders({
      lLegX: 0, rLegX: 0, lKneeX: 0, rKneeX: 0,
      lArmX: 0, lArmZ: 0, rArmX: -0.35, rArmZ: 0,
    }),
    frozen: frozenTime !== undefined,
    poseSignature: '',
  });

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const frozen = frozenTime !== undefined;
    const k = (rate: number) => (frozen ? 1 : Math.min(1, dt * rate));

    if (rootRef.current && frozen) {
      if (!animStateRef) rootRef.current.rotation.y = studioPose === 'runway' ? 0.24 : 0;
    } else if (rootRef.current) {
      if (studioPose === 'twirl') {
        rootRef.current.rotation.y += dt * 2.2;
      } else if (previewSpin) {
        rootRef.current.rotation.y += dt * 0.55;
      } else if (!animStateRef) {
        // Face Close-Up / Runway Pose mode in Character Studio: face the +Z preview camera
        const targetRotY = studioPose === 'runway' ? 0.24 : 0;
        rootRef.current.rotation.y += (targetRotY - rootRef.current.rotation.y) * Math.min(1, dt * 10);
      }
    }

    const anim = animStateRef?.current;
    const phase = anim ? anim.walkPhase : 0;
    const moving = anim ? anim.isMoving : false;
    const running = anim ? !!anim.isRunning : false;
    const jumping = anim ? !!anim.isJumping : false;
    const crouching = anim ? anim.isCrouching : false;
    const swing = anim ? anim.swing : 0;
    const pose: Pose = anim?.pose ?? 'stand';
    const seatedNow = SEATED.includes(pose) || !!anim?.seated;
    const t = frozen ? frozenTime : state.clock.elapsedTime;

    // Trigger crisp interact (E) / door-toggle reach gesture when interactSeq increments
    if (anim?.interactSeq !== undefined && anim.interactSeq !== lastInteractSeqRef.current) {
      lastInteractSeqRef.current = anim.interactSeq;
      if (!frozen) motionJuiceRef.current?.triggerInteract();
    }

    // Step Nintendo motion juice (acceleration lean, turn bank, squash-and-stretch, head-lead look)
    let rootWorldYaw = 0;
    if (rootRef.current) {
      rootRef.current.updateWorldMatrix(true, false);
      rootRef.current.getWorldPosition(rootWorldPosRef.current);
      rootRef.current.getWorldQuaternion(rootWorldQuatRef.current);
      rootWorldFwdRef.current.set(0, 0, 1).applyQuaternion(rootWorldQuatRef.current);
      rootWorldYaw = Math.atan2(rootWorldFwdRef.current.x, rootWorldFwdRef.current.z);
    }
    const runBlendNow = anim?.runBlend ?? (running ? 1 : 0);
    const moveBlendNow = anim?.moveBlend ?? (moving ? 1 : 0);
    const walkBounceNow =
      moveBlendNow > 0.01 && pose === 'stand' && !jumping
        ? Math.abs(Math.sin(phase)) * THREE.MathUtils.lerp(0.025, 0.055, runBlendNow) * moveBlendNow
        : 0;
    const juice = motionJuiceRef.current!.step({
      worldPos: rootWorldPosRef.current,
      worldYaw: rootWorldYaw,
      dt,
      time: t,
      isMoving: moving,
      isRunning: running,
      isJumping: jumping,
      isCrouching: crouching,
      isSeated: seatedNow,
      walkPhase: phase,
      runBlend: runBlendNow,
      bodyBounceY: walkBounceNow,
      lookTargetYaw: anim?.lookTargetYaw ?? null,
      frozen,
    });

    // Apply volume-preserving squash & stretch on visualRoot (anchored at y = 0 so boot grounding stays exact)
    if (visualRootRef.current) {
      visualRootRef.current.scale.set(juice.scale[0], juice.scale[1], juice.scale[2]);
    }

    const targets = clampAvatarJointTargets(
      !animStateRef && studioPose !== 'idle'
        ? studioPoseTargets(studioPose, t)
        : anim?.gesture && !moving
        ? studioPoseTargets(anim.gesture, t)
        : pose === 'stand' || (pose === 'carry' && moving)
        ? locomotionPoseTargets({
            phase,
            isMoving: moving,
            isRunning: running,
            isCrouching: crouching,
            isJumping: jumping,
            moveBlend: anim?.moveBlend,
            runBlend: anim?.runBlend,
            crouchBlend: anim?.crouchBlend,
            airBlend: anim?.airBlend,
            vy: anim?.vy,
            skidding: anim?.skidding,
            skidBlend: anim?.skidBlend,
            stopSettleDip: frozen ? 0 : juice.stopSettleDip,
            stopStagger: frozen ? 0 : juice.stopStagger,
            landingKneeDip: frozen ? 0 : juice.landingKneeDip,
            swing,
            carryKind: anim?.carryKind,
            isCarrying: pose === 'carry',
            time: t,
            interactReach: juice.interactReach,
            idleWeightShift: frozen ? 0 : juice.idleWeightShift,
          })
        : gamePoseTargets(pose, t, seatedNow, anim?.carryKind)
    );

    const {
      lLeg, rLeg, lArm, rArm, lArmZ, rArmZ, torsoY, lean, lKnee, rKnee,
      lElbow, rElbow, lWristX, lWristZ, rWristX, rWristZ, lAnkle, rAnkle,
      hipYaw = 0, hipRoll = 0, torsoYaw = 0, torsoRoll = 0, headBobPitch = 0, headCounterRoll = 0,
    } = targets;

    // When driving a vehicle, place both hands forward on the steering wheel rim and turn with steerAngle,
    // and tuck legs forward toward the pedals so boots rest cleanly above the cab floor (zero floor clipping!)
    const drivingSteer = seatedNow && typeof anim?.steerAngle === 'number' ? anim.steerAngle : null;
    const finalLArm = drivingSteer !== null ? -1.12 + drivingSteer * 0.42 : lArm;
    const finalRArm = drivingSteer !== null ? -1.12 - drivingSteer * 0.42 : rArm;
    const finalLElbow = drivingSteer !== null ? -0.32 : lElbow;
    const finalRElbow = drivingSteer !== null ? -0.32 : rElbow;
    const finalLLeg = drivingSteer !== null ? -1.36 : lLeg;
    const finalRLeg = drivingSteer !== null ? -1.36 : rLeg;
    const finalLKnee = drivingSteer !== null ? 0.72 : lKnee;
    const finalRKnee = drivingSteer !== null ? 0.72 : rKnee;
    const finalLAnkle = drivingSteer !== null ? -0.18 : lAnkle;
    const finalRAnkle = drivingSteer !== null ? -0.18 : rAnkle;

    // Symmetric outward arm clearance when wearing the raincoat so both sleeves & hands stay outside the bell
    const isRaincoat = outfitForHairRef.current.outerItem === 'raincoat';
    const targetLArmZ = drivingSteer !== null ? 0.16 : isRaincoat ? Math.min(lArmZ, -0.14) : lArmZ;
    const targetRArmZ = drivingSteer !== null ? -0.16 : isRaincoat ? Math.max(rArmZ, 0.14) : rArmZ;

    if (leftLegRef.current) leftLegRef.current.rotation.x += (finalLLeg - leftLegRef.current.rotation.x) * k(14);
    if (rightLegRef.current) rightLegRef.current.rotation.x += (finalRLeg - rightLegRef.current.rotation.x) * k(14);
    if (leftShinRef.current) leftShinRef.current.rotation.x += (finalLKnee - leftShinRef.current.rotation.x) * k(14);
    if (rightShinRef.current) rightShinRef.current.rotation.x += (finalRKnee - rightShinRef.current.rotation.x) * k(14);
    if (leftAnkleRef.current) leftAnkleRef.current.rotation.x += (finalLAnkle - leftAnkleRef.current.rotation.x) * k(16);
    if (rightAnkleRef.current) rightAnkleRef.current.rotation.x += (finalRAnkle - rightAnkleRef.current.rotation.x) * k(16);
    if (leftArmRef.current) {
      leftArmRef.current.rotation.x += (finalLArm - leftArmRef.current.rotation.x) * k(14);
      leftArmRef.current.rotation.z += (targetLArmZ - leftArmRef.current.rotation.z) * k(12);
    }
    if (rightArmRef.current) {
      rightArmRef.current.rotation.x += (finalRArm - rightArmRef.current.rotation.x) * k(16);
      rightArmRef.current.rotation.z += (targetRArmZ - rightArmRef.current.rotation.z) * k(12);
    }
    if (leftElbowRef.current) leftElbowRef.current.rotation.x += (finalLElbow - leftElbowRef.current.rotation.x) * k(16);
    if (rightElbowRef.current) rightElbowRef.current.rotation.x += (finalRElbow - rightElbowRef.current.rotation.x) * k(18);
    if (leftWristRef.current) {
      leftWristRef.current.rotation.x += (lWristX - leftWristRef.current.rotation.x) * k(18);
      leftWristRef.current.rotation.z += (lWristZ - leftWristRef.current.rotation.z) * k(16);
    }
    if (rightWristRef.current) {
      rightWristRef.current.rotation.x += (rWristX - rightWristRef.current.rotation.x) * k(20);
      rightWristRef.current.rotation.z += (rWristZ - rightWristRef.current.rotation.z) * k(16);
    }
    const idleStand = pose === 'stand' && !moving && !crouching && !jumping;
    const breathWave = idleStand && !frozen ? Math.sin(t * 2.2) : 0;
    const idleBreath = breathWave * 0.015;
    if (torsoRef.current) {
      // Hip root: holds legs + upperBodyRef; never applies idle breathing scale so boots stay locked on y = 0
      const targetY = torsoY + walkBounceNow + juice.settleY;
      // Snappy lean response during reversal skid (~40ms in, ~120ms out)
      const skidNow = anim?.skidBlend ?? (anim?.skidding ? 1 : 0);
      const leanRate = anim?.skidding ? 36 : skidNow > 0.05 ? 18 : 10;
      torsoRef.current.position.y += (targetY - torsoRef.current.position.y) * k(14);
      torsoRef.current.rotation.x += (lean + juice.accelLean - torsoRef.current.rotation.x) * k(leanRate);
      torsoRef.current.rotation.y += (hipYaw - torsoRef.current.rotation.y) * k(14);
      torsoRef.current.rotation.z += (juice.turnBank + hipRoll - torsoRef.current.rotation.z) * k(12);
    }
    if (upperBodyRef.current) {
      // Belt-line upper-body pivot: true torso counter-twist, shoulder counter-sway, and boot-safe idle breathing
      upperBodyRef.current.position.y += (D.waistY + idleBreath - upperBodyRef.current.position.y) * k(12);
      upperBodyRef.current.rotation.y += (torsoYaw - upperBodyRef.current.rotation.y) * k(14);
      upperBodyRef.current.rotation.z += (torsoRoll - upperBodyRef.current.rotation.z) * k(12);
      const targetScaleY = 1 + breathWave * 0.016;
      const targetScaleXZ = 1 - breathWave * 0.009;
      upperBodyRef.current.scale.x += (targetScaleXZ - upperBodyRef.current.scale.x) * k(10);
      upperBodyRef.current.scale.y += (targetScaleY - upperBodyRef.current.scale.y) * k(10);
      upperBodyRef.current.scale.z += (targetScaleXZ - upperBodyRef.current.scale.z) * k(10);
    }
    if (headRef.current) {
      const targetHeadZ =
        pose === 'stand' && !moving && !jumping
          ? Math.sin(t * 1.4) * 0.025 - juice.idleWeightShift * 0.03
          : -juice.turnBank * 0.35 + headCounterRoll;
      // Neck look: the live avatar turns her head toward what the interest camera is looking at (doors, sounds).
      const look = neckLook.current;
      let lookYaw = 0, lookPitch = 0;
      const ip = animStateRef && !frozen ? cameraInterestState.point : null;
      if (ip && rootRef.current) {
        const hx = rootWorldPosRef.current.x, hz = rootWorldPosRef.current.z;
        const dyaw = Math.atan2(ip.x - hx, ip.z - hz) - rootWorldYaw;
        const wrapped = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
        if (Math.abs(wrapped) < 2.0) {
          lookYaw = Math.max(DETAIL_LIMITS.neckYaw[0], Math.min(DETAIL_LIMITS.neckYaw[1], wrapped * 0.75));
          const dist = Math.hypot(ip.x - hx, ip.z - hz);
          lookPitch = Math.max(-0.3, Math.min(0.3, -Math.atan2(ip.y - (rootWorldPosRef.current.y + D.headCenterY), Math.max(1, dist)) * 0.6));
        }
      }
      look.yaw += (lookYaw - look.yaw) * k(5);
      look.pitch += (lookPitch - look.pitch) * k(5);
      headRef.current.rotation.x += (juice.headPitch + headBobPitch + look.pitch - headRef.current.rotation.x) * k(12);
      headRef.current.rotation.y += (juice.headLeadYaw + look.yaw - headRef.current.rotation.y) * k(12);
      headRef.current.rotation.z += (targetHeadZ - headRef.current.rotation.z) * k(12);
      // The head turns about the neck pivot at the collar, not its own centre.
      _neckOffset.set(0, NECK.headOffset, 0).applyEuler(headRef.current.rotation);
      headRef.current.position.set(_neckOffset.x, NECK.pivot[1] + _neckOffset.y + (frozen ? 0 : juice.headBobY), _neckOffset.z);
    }

    // Base-avatar detail joints: finger/thumb curl from the action, toe bend from ankle + floor contact.
    {
      const activeHeld = !!held;
      const studioOpen = !animStateRef && (studioPose === 'wave' || studioPose === 'cheer');
      const gait: HandAction = jumping ? 'open' : running ? 'run' : moving ? 'walk' : studioOpen ? 'open' : 'relaxed';
      const rightAction: HandAction = activeHeld || GRIP_POSES.has(pose) ? 'grip' : gait;
      const leftAction: HandAction = pose === 'carry' ? 'grip' : gait;
      const lc = handCurl(leftAction), rc = handCurl(rightAction);
      const kc = k(10);
      lHandCurl.current.finger += (lc.finger - lHandCurl.current.finger) * kc;
      lHandCurl.current.thumb += (lc.thumb - lHandCurl.current.thumb) * kc;
      rHandCurl.current.finger += (rc.finger - rHandCurl.current.finger) * kc;
      rHandCurl.current.thumb += (rc.thumb - rHandCurl.current.thumb) * kc;
      if (!seatedNow) {
        const legs = computeLegJoints({ ...targets, lLeg: finalLLeg, rLeg: finalRLeg, lKnee: finalLKnee, rKnee: finalRKnee, lAnkle: finalLAnkle, rAnkle: finalRAnkle });
        const shell = SHOE_SHELLS[shoeId];
        const lt = Math.max(toeFromAnkle(finalLAnkle), groundToeBend(legs.left.ankleMatrix, shell));
        const rt = Math.max(toeFromAnkle(finalRAnkle), groundToeBend(legs.right.ankleMatrix, shell));
        lToe.current.bend += (lt - lToe.current.bend) * k(18);
        rToe.current.bend += (rt - rToe.current.bend) * k(18);
      } else {
        lToe.current.bend += (0 - lToe.current.bend) * k(8);
        rToe.current.bend += (0 - rToe.current.bend) * k(8);
      }
    }

    // === NINTENDO HAIR SPRING PHYSICS & LIVE BODY/WORLD ANTI-CLIPPING ===
    const outfitH = outfitForHairRef.current;
    const curLArmX = leftArmRef.current ? leftArmRef.current.rotation.x : lArm;
    const curLArmZ = leftArmRef.current ? leftArmRef.current.rotation.z : lArmZ;
    const curRArmX = rightArmRef.current ? rightArmRef.current.rotation.x : rArm;
    const curRArmZ = rightArmRef.current ? rightArmRef.current.rotation.z : rArmZ;
    const curLElbowX = leftElbowRef.current ? leftElbowRef.current.rotation.x : lElbow;
    const curRElbowX = rightElbowRef.current ? rightElbowRef.current.rotation.x : rElbow;
    const curHeadRotZ = headRef.current ? headRef.current.rotation.z : 0;

    let headWorldMat: THREE.Matrix4 | null = null;
    let groundWorldY: number | null = null;
    let worldObstacles: WorldBoxObstacle[] | undefined;

    if (headRef.current) {
      headRef.current.updateWorldMatrix(true, false);
      headWorldMat = headRef.current.matrixWorld;
      headRef.current.getWorldPosition(headWorldPosRef.current);
      headRef.current.getWorldQuaternion(headWorldQuatRef.current);
      if (rootRef.current) {
        rootRef.current.getWorldPosition(rootWorldPosRef.current);
        groundWorldY = rootWorldPosRef.current.y;
      }

      // Live gameplay avatar: query nearby tile walls/props & house walls so hair deflects off objects
      if (animStateRef && !frozen) {
        const wx = headWorldPosRef.current.x;
        const wy = rootWorldPosRef.current.y;
        const wz = headWorldPosRef.current.z;
        const world = avatarTileWorld();
        const [ox, oz] = world.origin;
        const cix = Math.floor((wx - ox) / TILE_SIZE_FT);
        const ciz = Math.floor((wz - oz) / TILE_SIZE_FT);
        const rects = tileRectScratchRef.current;
        rects.length = 0;
        const sizedTileRects: { x0: number; z0: number; x1: number; z1: number; topY: number; bottomY?: number }[] = [];
        const baseY = tileGroundHeight(wx, wz) + levelOffsetFt(avatarFloor.level);

        for (let ix = cix - 2; ix <= cix + 2; ix++) {
          for (let iz = ciz - 2; iz <= ciz + 2; iz++) {
            const startLen = rects.length;
            tileColliderRects(world, ix, iz, rects);
            if (rects.length === startLen) continue;
            const tile = world.getTile(ix, iz);
            const wallAsset = tile?.wallId ? world.registry.byNumber(tile.wallId) : undefined;
            const objAsset = tile?.objectId ? world.registry.byNumber(tile.objectId) : undefined;
            const wallH = wallAsset ? visualSpecOf(wallAsset.id).heightFt : 0;
            const objH = objAsset ? visualSpecOf(objAsset.id).heightFt : 0;
            for (let ri = startLen; ri < rects.length; ri++) {
              const r = rects[ri];
              const hFt = r.wall ? wallH : objH;
              if (hFt > 0.5) {
                sizedTileRects.push({ x0: r.x0, z0: r.z0, x1: r.x1, z1: r.z1, topY: baseY + hFt, bottomY: baseY });
              }
            }
          }
        }

        const gameSt = useGameStore.getState();
        const closedDoors = gameSt.closedDoorIds;
        const houseWalls = gameSt.blueprint.walls
          .filter((w) => w.layers.hasFraming || w.layers.drywallPanels.some(Boolean))
          .map((w) => ({
            start: w.start,
            end: w.end,
            heightFt: w.heightFt,
            openDoors: w.openings
              .filter((op) => op.type === 'door' && !closedDoors[op.id])
              .map((op) => ({ offsetFt: op.offsetFt, widthFt: op.widthFt })),
          }));

        worldObstacles = collectNearbyWorldHairObstacles(wx, wy, wz, sizedTileRects, houseWalls);
      }
    }

    const isShortHair =
      shownHairModel === 'mint_bob' ||
      shownHairModel === 'mint_short_shag' ||
      shownHairModel === 'mint_spiky' ||
      (!shownHairModel &&
        (appearance.hairStyle === 'short' ||
          appearance.hairStyle === 'bob' ||
          appearance.avatar?.hairBack === 'none'));

    const spring = hairSpringRigRef.current!.step({
      headPos: headWorldPosRef.current,
      headQuat: headWorldQuatRef.current,
      dt,
      time: t,
      isMoving: moving,
      isRunning: running,
      isJumping: jumping,
      walkPhase: phase,
      runBlend: anim?.runBlend,
      styleLength: isShortHair ? 'short' : 'long',
      frozen,
    });

    const colliders = buildAvatarHairColliders(
      {
        lArmX: curLArmX,
        lArmZ: curLArmZ,
        rArmX: curRArmX,
        rArmZ: curRArmZ,
        lElbowX: curLElbowX,
        rElbowX: curRElbowX,
        headRotZ: curHeadRotZ,
        outerItem: outfitH.outerItem,
        neckItem: outfitH.neckItem,
        backItem: outfitH.backItem,
        headTopItem: outfitH.headTopItem,
      },
      worldObstacles,
      headWorldMat,
      groundWorldY
    );

    const bridge = hairPhysicsBridgeRef.current;
    bridge.spring = spring;
    bridge.colliders = colliders;
    bridge.frozen = frozen;
    if (frozen) {
      bridge.poseSignature = `${curLArmX.toFixed(3)}_${curLArmZ.toFixed(3)}_${curRArmX.toFixed(3)}_${curRArmZ.toFixed(3)}_${outfitH.outerItem}_${outfitH.neckItem}_${outfitH.backItem}_${outfitH.headTopItem}`;
    }

    // Drive procedural modular hair volumes (bob, shag, pixie) with crisp, clip-safe Nintendo secondary motion
    if (modularHairVolumesRef.current) {
      const bobPitch = THREE.MathUtils.clamp(spring.backPitch * 0.16, -0.05, 0.08);
      const bobRoll = THREE.MathUtils.clamp(spring.backRoll * 0.18, -0.075, 0.075);
      const bobLift = THREE.MathUtils.clamp(spring.backLift * 0.14, -0.012, 0.028);
      modularHairVolumesRef.current.rotation.x = bobPitch;
      modularHairVolumesRef.current.rotation.z = bobRoll;
      modularHairVolumesRef.current.position.y = 0.22 + bobLift;
      const sxz = 1 + spring.fluff * 0.06;
      const sy = 1 - spring.fluff * 0.03;
      modularHairVolumesRef.current.scale.set(sxz, sy, sxz);
    }

    // Drive procedural ponytail with Nintendo spring physics (soft springy rebound near back/backpack instead of hard stop)
    if (ponytailRef.current) {
      const minPitch = outfitH.backItem === 'backpack' || outfitH.backItem === 'toolpack' ? 0.14 : -0.06;
      const delta = spring.backPitch - minPitch;
      ponytailRef.current.rotation.x = delta >= 0 ? spring.backPitch : minPitch + Math.tanh(delta * 4) * 0.04;
      ponytailRef.current.rotation.z = spring.backRoll;
      const sxz = 1 + spring.fluff * 0.16;
      const sy = 1 - spring.fluff * 0.08;
      ponytailRef.current.scale.set(sxz, sy, sxz);
    }
    // Drive procedural twin tails with outward shoulder-clearance clamp & playful Nintendo bounce
    if (twinLRef.current) {
      twinLRef.current.rotation.x = spring.leftPitch;
      twinLRef.current.rotation.z = Math.min(-0.04, spring.leftRoll);
      const s = 1 + spring.fluff * 0.14;
      twinLRef.current.scale.set(s, 1 - spring.fluff * 0.06, s);
    }
    if (twinRRef.current) {
      twinRRef.current.rotation.x = spring.rightPitch;
      twinRRef.current.rotation.z = Math.max(0.04, spring.rightRoll);
      const s = 1 + spring.fluff * 0.14;
      twinRRef.current.scale.set(s, 1 - spring.fluff * 0.06, s);
    }
    // Drive legacy long hair & braids with the same spring physics
    if (legacyLongBackRef.current) {
      const minPitch = outfitH.backItem === 'backpack' || outfitH.backItem === 'toolpack' ? 0.18 : 0;
      legacyLongBackRef.current.rotation.x = Math.max(minPitch, spring.backPitch * 0.72);
      legacyLongBackRef.current.rotation.z = spring.backRoll * 0.55;
    }
    if (legacyLongLRef.current) {
      legacyLongLRef.current.rotation.x = spring.leftPitch * 0.65;
      legacyLongLRef.current.rotation.z = Math.min(-0.02, spring.leftRoll * 0.65);
    }
    if (legacyLongRRef.current) {
      legacyLongRRef.current.rotation.x = spring.rightPitch * 0.65;
      legacyLongRRef.current.rotation.z = Math.max(0.02, spring.rightRoll * 0.65);
    }
    if (legacyBraidLRef.current) {
      legacyBraidLRef.current.rotation.x = spring.leftPitch * 0.75;
      legacyBraidLRef.current.rotation.z = Math.min(-0.03, spring.leftRoll * 0.75);
    }
    if (legacyBraidRRef.current) {
      legacyBraidRRef.current.rotation.x = spring.rightPitch * 0.75;
      legacyBraidRRef.current.rotation.z = Math.max(0.03, spring.rightRoll * 0.75);
    }
    // Drive hair bow with snappy Nintendo spring bounce & cute squash-and-stretch
    if (bowRef.current) {
      bowRef.current.rotation.x = 0.18 + spring.bowPitch;
      bowRef.current.rotation.z = -0.46 + spring.bowRoll;
      const bowSq = 1 + spring.fluff * 0.16;
      bowRef.current.scale.set(bowSq, 1 - spring.fluff * 0.1, bowSq);
    }

    // === NINTENDO FABRIC SPRING PHYSICS & LIVE LIMB/BELT/WORLD ANTI-CLIPPING ===
    const curLLegX = leftLegRef.current ? leftLegRef.current.rotation.x : lLeg;
    const curRLegX = rightLegRef.current ? rightLegRef.current.rotation.x : rLeg;
    const curLKneeX = leftShinRef.current ? leftShinRef.current.rotation.x : lKnee;
    const curRKneeX = rightShinRef.current ? rightShinRef.current.rotation.x : rKnee;
    const curLAnkleX = leftAnkleRef.current ? leftAnkleRef.current.rotation.x : lAnkle;
    const curRAnkleX = rightAnkleRef.current ? rightAnkleRef.current.rotation.x : rAnkle;
    const curLWristX = leftWristRef.current ? leftWristRef.current.rotation.x : lWristX;
    const curLWristZ = leftWristRef.current ? leftWristRef.current.rotation.z : lWristZ;
    const curRWristX = rightWristRef.current ? rightWristRef.current.rotation.x : rWristX;
    const curRWristZ = rightWristRef.current ? rightWristRef.current.rotation.z : rWristZ;

    let torsoWorldMat: THREE.Matrix4 | null = null;
    if (torsoRef.current) {
      torsoRef.current.updateWorldMatrix(true, false);
      torsoWorldMat = torsoRef.current.matrixWorld;
      torsoRef.current.getWorldPosition(torsoWorldPosRef.current);
      torsoRef.current.getWorldQuaternion(torsoWorldQuatRef.current);
    }

    const fabricSpring = fabricSpringRigRef.current!.step({
      torsoPos: torsoWorldPosRef.current,
      torsoQuat: torsoWorldQuatRef.current,
      dt,
      time: t,
      isMoving: moving,
      isRunning: running,
      isJumping: jumping,
      walkPhase: phase,
      frozen,
    });

    const fabricColliders = buildAvatarFabricColliders(
      {
        lLegX: curLLegX,
        rLegX: curRLegX,
        lKneeX: curLKneeX,
        rKneeX: curRKneeX,
        lAnkleX: curLAnkleX,
        rAnkleX: curRAnkleX,
        lArmX: curLArmX,
        lArmZ: curLArmZ,
        rArmX: curRArmX,
        rArmZ: curRArmZ,
        lElbowX: curLElbowX,
        rElbowX: curRElbowX,
        lWristX: curLWristX,
        lWristZ: curLWristZ,
        rWristX: curRWristX,
        rWristZ: curRWristZ,
        beltItem: outfitH.beltItem,
        outerItem: outfitH.outerItem,
      },
      worldObstacles,
      torsoWorldMat,
      groundWorldY
    );

    const fBridge = fabricPhysicsBridgeRef.current;
    fBridge.spring = fabricSpring;
    fBridge.colliders = fabricColliders;
    fBridge.frozen = frozen;
    if (frozen) {
      fBridge.poseSignature = `${curLLegX.toFixed(3)}_${curRLegX.toFixed(3)}_${curLKneeX.toFixed(3)}_${curRKneeX.toFixed(3)}_${curLArmX.toFixed(3)}_${curRArmX.toFixed(3)}_${curLElbowX.toFixed(3)}_${curRElbowX.toFixed(3)}_${outfitH.beltItem}_${outfitH.outerItem}`;
    }

    // Lively scarf tails (clamped forward >= 0.08 so they rest cleanly OUTSIDE the chest/sweater)
    if (scarfTail0Ref.current) {
      scarfTail0Ref.current.rotation.x = Math.max(0.06, 0.12 - fabricSpring.danglePitch * 0.55 + fabricSpring.dangleLift * 0.4);
      scarfTail0Ref.current.rotation.z = 0.1 + fabricSpring.dangleRoll * 0.72;
    }
    if (scarfTail1Ref.current) {
      scarfTail1Ref.current.rotation.x = Math.max(0.06, 0.12 - fabricSpring.danglePitch * 0.48 + fabricSpring.dangleLift * 0.35);
      scarfTail1Ref.current.rotation.z = -0.2 + fabricSpring.dangleRoll * 0.82;
    }
    // Lively hoodie drawstrings (clamped forward so they never clip into the hoodie chest)
    if (hoodieStr0Ref.current) {
      hoodieStr0Ref.current.rotation.x = Math.max(0, -fabricSpring.danglePitch * 0.45 + fabricSpring.dangleLift * 0.3);
      hoodieStr0Ref.current.rotation.z = fabricSpring.dangleRoll * 0.6;
    }
    if (hoodieStr1Ref.current) {
      hoodieStr1Ref.current.rotation.x = Math.max(0, -fabricSpring.danglePitch * 0.45 + fabricSpring.dangleLift * 0.3);
      hoodieStr1Ref.current.rotation.z = fabricSpring.dangleRoll * 0.65;
    }
    // Subtle weighted sleeve cuff follow-through
    if (leftSleeveCuffRef.current) {
      leftSleeveCuffRef.current.rotation.x = fabricSpring.sleevePitch * 0.35;
      leftSleeveCuffRef.current.rotation.z = fabricSpring.sleeveRoll * 0.35;
    }
    if (rightSleeveCuffRef.current) {
      rightSleeveCuffRef.current.rotation.x = fabricSpring.sleevePitch * 0.35;
      rightSleeveCuffRef.current.rotation.z = fabricSpring.sleeveRoll * 0.35;
    }
  });

  const {
    skinTone,
    eyeColor = '#3b2c22',
    eyeStyle = 'cozy_round',
    browStyle = 'soft_arc',
    mouthStyle = 'warm_smile',
    hasBlush = true,
    hasFreckles = false,
    hasLashes = false,
    cheekDecal = 'none',
    lipColor,
    fabricPattern = 'solid',
  } = appearance;

  const loadout = useMemo(() => resolveModularLoadout(appearance), [appearance]);
  const hairStyle = (loadout.hair.itemId || appearance.hairStyle) as CharacterAppearance['hairStyle'];
  const hairColor = loadout.hair.color || appearance.hairColor;
  const topItem = loadout.top.itemId;
  const topColor = loadout.top.color || appearance.topColor;
  const outerItem = loadout.outer.itemId;
  const outerColor = loadout.outer.color || appearance.topColor;
  const bottomItem = loadout.bottom.itemId;
  const bottomColor = loadout.bottom.color || appearance.bottomColor;
  const shoeItem = loadout.shoes.itemId;
  const shoeColor = loadout.shoes.color || appearance.shoeColor;
  const shoeId: ShoeId = shoeItem === 'boots' || shoeItem === 'loafers' ? shoeItem : 'sneakers';
  const shoeUpperMat = useMemo(() => new THREE.MeshStandardMaterial({ color: shoeColor, roughness: shoeId === 'loafers' ? 0.68 : 0.78 }), [shoeColor, shoeId]);
  const shoeSoleMat = useMemo(() => new THREE.MeshStandardMaterial({ color: shoeId === 'boots' ? '#3f352e' : '#f5f0e6', roughness: 0.88 }), [shoeId]);
  const headTopItem = loadout.headTop.itemId;
  const headTopColor = loadout.headTop.color || '#ec7f97';
  const faceItem = loadout.face.itemId;
  const faceItemColor = loadout.face.color || '#3c2f2f';
  const neckItem = loadout.neck.itemId;
  const neckColor = loadout.neck.color || shoeColor;
  const backItem = loadout.back.itemId;
  const backColor = loadout.back.color || bottomColor;
  const beltItem = loadout.belt.itemId;
  const beltColor = loadout.belt.color || '#8a5630';
  outfitForHairRef.current = { outerItem, neckItem, backItem, headTopItem, beltItem };

  // Shared Nintendo stylized hair material for all procedural hair pieces (live colour synced)
  const hairMaterial = useMemo(() => createStylizedHairMaterial({ color: hairColor, doubleSide: false }), []);
  useEffect(() => () => hairMaterial.dispose(), [hairMaterial]);
  useLayoutEffect(() => {
    hairMaterial.color.set(hairColor);
  }, [hairMaterial, hairColor]);

  const sleeveSourceItem =
    outerItem === 'hoodie' || outerItem === 'blazer' || outerItem === 'raincoat' ? outerItem : topItem;
  const sleeveColor =
    outerItem === 'hoodie' || outerItem === 'blazer' || outerItem === 'raincoat' ? outerColor : topColor;
  const D = AVATAR_RIG_DIMENSIONS;
  const shinBaseY = D.hipY - D.thighLength; // 1.20 ft above ground
  const soleCenterY = -(shinBaseY - 0.185 * 0.34); // places sole bottom at exact y = 0.000 ft

  const held: HeldOverride = heldOverride ?? activeTool;
  const heldColor = held === 'primer' ? '#f6f4ef' : paintColor;
  const { fabricMap, fabricNormal, skinMap } = useAvatarTextures();
  const skinMat = useMemo(() => new THREE.MeshStandardMaterial({ color: skinTone, map: skinMap ?? null, roughness: 0.78 }), [skinTone, skinMap]);
  const fabricNormalScale = useMemo(() => new THREE.Vector2(0.35, 0.35), []);
  const vestGeometryProfile = useMemo(() => vestProfile(), []);
  const shawlPanelGeometryProfile = useMemo(() => shawlPanelProfile(), []);
  const garmentShells = useMemo(() => getGarmentShells(), []);

  // Optional Dress-to-Impress clothing fabric pattern texture (stripes, polka, plaid, stars, hearts)
  const patternMap = useMemo(
    () => getFashionPatternTexture(fabricPattern, bottomColor),
    [fabricPattern, bottomColor]
  );
  const activeTopMap = patternMap ?? fabricMap ?? undefined;

  // Shared Nintendo stylized fabric materials per garment layer (rebuilt only if preset/sidedness changes)
  const topPreset = fabricPresetForGarment(topItem);
  const topFabricMat = useMemo(
    () => createStylizedFabricMaterial({ preset: topPreset, color: topColor, normalScale: fabricNormalScale, doubleSide: true }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [topPreset, fabricNormalScale]
  );
  useEffect(() => () => topFabricMat.dispose(), [topFabricMat]);
  useLayoutEffect(() => {
    topFabricMat.color.set(topColor);
    topFabricMat.map = activeTopMap ?? null;
    topFabricMat.normalMap = fabricNormal ?? null;
    topFabricMat.needsUpdate = true;
  }, [topFabricMat, topColor, activeTopMap, fabricNormal]);

  const sleevePreset = fabricPresetForGarment(sleeveSourceItem);
  const sleeveFabricMat = useMemo(
    () => createStylizedFabricMaterial({ preset: sleevePreset, color: sleeveColor, normalScale: fabricNormalScale }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sleevePreset, fabricNormalScale]
  );
  useEffect(() => () => sleeveFabricMat.dispose(), [sleeveFabricMat]);
  useLayoutEffect(() => {
    sleeveFabricMat.color.set(sleeveColor);
    sleeveFabricMat.map = sleeveSourceItem === 'raincoat' ? null : activeTopMap ?? null;
    sleeveFabricMat.normalMap = sleeveSourceItem === 'raincoat' ? null : fabricNormal ?? null;
    sleeveFabricMat.needsUpdate = true;
  }, [sleeveFabricMat, sleeveColor, sleeveSourceItem, activeTopMap, fabricNormal]);

  const bottomPreset = fabricPresetForGarment(bottomItem);
  const bottomFabricMat = useMemo(
    () =>
      createStylizedFabricMaterial({
        preset: bottomPreset,
        color: bottomColor,
        normalScale: fabricNormalScale,
        doubleSide: bottomItem === 'skirt' || bottomItem === 'gown_skirt' || bottomItem === 'shorts' || bottomItem === 'jeans' || bottomItem === 'joggers',
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bottomPreset, bottomItem, fabricNormalScale]
  );
  useEffect(() => () => bottomFabricMat.dispose(), [bottomFabricMat]);
  useLayoutEffect(() => {
    bottomFabricMat.color.set(bottomColor);
    bottomFabricMat.map = bottomItem === 'gown_skirt' ? patternMap ?? null : fabricMap ?? null;
    bottomFabricMat.normalMap = bottomItem === 'gown_skirt' ? null : fabricNormal ?? null;
    bottomFabricMat.needsUpdate = true;
  }, [bottomFabricMat, bottomColor, bottomItem, patternMap, fabricMap, fabricNormal]);

  const outerPreset = fabricPresetForGarment(outerItem);
  const outerFabricMat = useMemo(
    () =>
      createStylizedFabricMaterial({
        preset: outerPreset,
        color: outerColor,
        normalScale: fabricNormalScale,
        doubleSide: true,
        emissive: outerItem === 'shawl' ? outerColor : undefined,
        emissiveIntensity: outerItem === 'shawl' ? 0.12 : 0,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [outerPreset, outerItem, fabricNormalScale]
  );
  useEffect(() => () => outerFabricMat.dispose(), [outerFabricMat]);
  useLayoutEffect(() => {
    outerFabricMat.color.set(outerColor);
    if (outerItem === 'shawl') {
      outerFabricMat.emissive.set(outerColor);
      outerFabricMat.emissiveIntensity = 0.12;
      outerFabricMat.map = null;
      outerFabricMat.normalMap = null;
    } else if (outerItem === 'raincoat') {
      outerFabricMat.emissiveIntensity = 0;
      outerFabricMat.map = null;
      outerFabricMat.normalMap = null;
    } else {
      outerFabricMat.emissiveIntensity = 0;
      outerFabricMat.map = outerItem === 'capelet' ? patternMap ?? fabricMap ?? null : fabricMap ?? null;
      outerFabricMat.normalMap = fabricNormal ?? null;
    }
    outerFabricMat.needsUpdate = true;
  }, [outerFabricMat, outerColor, outerItem, patternMap, fabricMap, fabricNormal]);

  const neckPreset = fabricPresetForGarment(neckItem);
  const neckFabricMat = useMemo(
    () => createStylizedFabricMaterial({ preset: neckPreset, color: neckColor, normalScale: fabricNormalScale }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [neckPreset, fabricNormalScale]
  );
  useEffect(() => () => neckFabricMat.dispose(), [neckFabricMat]);
  useLayoutEffect(() => {
    neckFabricMat.color.set(neckColor);
    neckFabricMat.map = neckItem === 'scarf' ? fabricMap ?? null : null;
    neckFabricMat.normalMap = neckItem === 'scarf' ? fabricNormal ?? null : null;
    neckFabricMat.needsUpdate = true;
  }, [neckFabricMat, neckColor, neckItem, fabricMap, fabricNormal]);

  const apronFabricMat = useMemo(
    () => createStylizedFabricMaterial({ preset: 'cotton', color: '#fffaf2', normalScale: fabricNormalScale, doubleSide: true }),
    [fabricNormalScale]
  );
  useEffect(() => () => apronFabricMat.dispose(), [apronFabricMat]);
  useLayoutEffect(() => {
    apronFabricMat.map = fabricMap ?? null;
    apronFabricMat.normalMap = fabricNormal ?? null;
    apronFabricMat.needsUpdate = true;
  }, [apronFabricMat, fabricMap, fabricNormal]);

  const av = appearance.avatar;
  const hairModelId = av && av.hairModel && av.hairModel !== 'none' ? av.hairModel : null;
  const hairModelShown = !!hairModelId && shownHairModel === hairModelId;
  const onHairModelReady = useCallback(
    (shown: boolean) => setShownHairModel(shown ? hairModelId : null),
    [hairModelId]
  );
  const hasAvatar = !!av;

  // Layered 2D face texture composited onto a seamless transparent curved spherical face patch
  // (legacy characters; the modular avatar paints its own live expression canvas below).
  const faceTexture = useMemo(
    () =>
      hasAvatar
        ? null
        : getCompositedFaceTexture(
        {
          eyeStyle,
          eyeColor,
          browStyle,
          mouthStyle,
          hasBlush,
          hasFreckles,
          hasLashes,
          cheekDecal,
          lipColor,
        },
        skinTone,
        hairColor,
        { size: 512, flipY: true, transparentBg: true }
      ),
    [
      hasAvatar,
      eyeStyle,
      eyeColor,
      browStyle,
      mouthStyle,
      hasBlush,
      hasFreckles,
      hasLashes,
      cheekDecal,
      lipColor,
      skinTone,
      hairColor,
    ]
  );

  // Live expression face: one canvas per avatar, repainted only when the expression, blink step or
  // face styles change (a few times per blink, not every frame).
  const expressiveFace = useMemo(() => {
    if (!hasAvatar || typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = FACE_CANVAS_PX;
    canvas.height = FACE_CANVAS_PX;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = true;
    tex.anisotropy = 4;
    return { ctx, tex, key: '' };
  }, [hasAvatar]);
  useEffect(() => () => expressiveFace?.tex.dispose(), [expressiveFace]);
  const blinkRef = useRef<BlinkClock | null>(null);
  const isPlayer = !!animStateRef;

  useFrame(() => {
    if (!expressiveFace || !av) return;
    const now = performance.now();
    const frozen = frozenTime !== undefined;
    const live = isPlayer && !frozen;
    const wt = live ? useWorldTileStore.getState() : null;
    const expr =
      forcedExpression ??
      selectExpression({
        now,
        preview: isPlayer ? useAvatarCreatorStore.getState().preview : null,
        happyUntil: live ? avatarExpressionSignals.happyUntil : 0,
        surprisedUntil: live ? avatarExpressionSignals.surprisedUntil : 0,
        resting: live ? restKindOf(useLifeStore.getState().activity) : null,
        dragging: live && tileDrag.mode !== null,
        demolishing: !!wt && wt.active && wt.demolish,
        swing: live ? animStateRef?.current.swing ?? 0 : 0,
      });
    blinkRef.current ??= new BlinkClock(now);
    const blink = !frozen && expressionBlinks(expr) ? quantizeBlink(blinkRef.current.update(now)) : 0;
    const key = faceStateKey(av, expr, blink);
    if (key === expressiveFace.key) return;
    expressiveFace.key = key;
    renderExpressiveFace(expressiveFace.ctx, FACE_CANVAS_PX, av, expr, blink);
    expressiveFace.tex.needsUpdate = true;
  });
  const faceMap = expressiveFace?.tex ?? faceTexture;

  // Body Build + Height & Shoulder Width proportions (scales root cleanly around y = 0 ground plane)
  const bodyType = av?.bodyType ?? 'balanced';
  const bodyPresetScale: [number, number, number] =
    bodyType === 'petite'
      ? [0.91, 0.93, 0.92]
      : bodyType === 'athletic'
        ? [1.08, 1.03, 0.98]
        : bodyType === 'broad'
          ? [1.14, 1.0, 1.12]
          : bodyType === 'tall'
            ? [0.95, 1.09, 0.95]
            : [1.0, 1.0, 1.0];
  const heightMul = av?.heightScale ?? 1.0;
  const shoulderMul = av?.shoulderScale ?? 1.0;
  const rootBodyScale: [number, number, number] = [
    bodyPresetScale[0] * shoulderMul,
    bodyPresetScale[1] * heightMul,
    bodyPresetScale[2] * (0.5 + 0.5 * shoulderMul),
  ];

  // Head Shape, Ear Style & Nose Style batches
  const headShape = av?.headShape ?? 'round';
  const headShapeScale: [number, number, number] =
    headShape === 'oval'
      ? [0.98, 1.05, 0.97]
      : headShape === 'heart'
        ? [1.08, 1.0, 0.97]
        : headShape === 'square'
          ? [1.1, 0.95, 1.03]
          : [1.06, 0.98, 1.0];
  const earStyle = av?.earStyle ?? 'round';
  const noseStyle = av?.noseStyle ?? 'button';
  const showBaseHairDome = !hairModelShown && !!av && av.hairBase !== 'none';

  return (
    <group ref={rootRef} scale={rootBodyScale} userData={{ noGlow: true }}>
      <group ref={visualRootRef}>
        <group ref={torsoRef}>
        {/* === BOTTOM & SHOES SOCKETS (articulated hip -> knee -> ankle, grounded at exact y = 0.000 ft) === */}
        {([
          ['l', AVATAR_LIMB_PIVOTS.hipL[0], leftLegRef, leftShinRef, leftAnkleRef],
          ['r', AVATAR_LIMB_PIVOTS.hipR[0], rightLegRef, rightShinRef, rightAnkleRef],
        ] as const).map(([side, hx, legRef, shinRef, ankleRef]) => {
          const isDress = bottomItem === 'skirt' || bottomItem === 'gown_skirt';
          const isBareLower = bottomItem === 'shorts' || isDress;
          const lowerLegColor =
            bottomItem === 'gown_skirt' ? '#f2ece4' : bottomItem === 'skirt' ? skinTone : bottomItem === 'shorts' ? '#e8e2d8' : bottomColor;
          const soleInAnkleY = soleCenterY + AVATAR_RIG.shinLength;
          const legR = isDress ? LEG_MESH.radius * 0.84 : LEG_MESH.radius;
          const shinR = isDress ? LEG_MESH.radius * 0.82 : bottomItem === 'joggers' ? LEG_MESH.radius * 0.94 : LEG_MESH.radius;
          const kneeCapR = isDress ? legR * 1.004 : bottomItem === 'joggers' ? LEG_MESH.radius * 0.97 : LEG_MESH.radius * 1.004;
          return (
            <group key={`leg-${side}`} ref={legRef} position={[hx, AVATAR_LIMB_PIVOTS.hipL[1], 0]}>
              {/* Thigh: slim skin/tights under dresses & gowns so base jeans never show through skirts */}
              <mesh position={[0, thighSpan.centerY, 0]} material={isDress ? undefined : bottomFabricMat} castShadow>
                <capsuleGeometry args={[legR, thighSpan.length, 10, 16]} />
                {isDress && <meshStandardMaterial color={lowerLegColor} map={skinMap ?? undefined} roughness={0.78} />}
              </mesh>
              {/* Subtle weighted shorts hem */}
              {bottomItem === 'shorts' && (
                <DeformableFabricMesh
                  baseGeometry={garmentShells.shortsHem}
                  material={bottomFabricMat}
                  kind="pantCuff"
                  physicsRef={fabricPhysicsBridgeRef}
                  position={[0, -AVATAR_RIG.thighLength + 0.14, 0]}
                />
              )}
              <group ref={shinRef} position={AVATAR_LIMB_PIVOTS.knee}>
                {/* Rounded knee joint cap so 90°-125° knee bends never show a crack or gap */}
                <mesh material={isBareLower ? undefined : bottomFabricMat} castShadow>
                  <sphereGeometry args={[kneeCapR, 14, 12]} />
                  {isBareLower && (
                    <meshStandardMaterial color={lowerLegColor} map={skinMap ?? undefined} roughness={0.78} />
                  )}
                </mesh>
                {/* Shin: cylinder starts exactly at the knee pivot, ends inside the ankle cuff */}
                <mesh
                  position={[0, shinSpan.centerY, 0]}
                  material={isBareLower ? undefined : bottomFabricMat}
                  castShadow
                >
                  <capsuleGeometry args={[shinR, shinSpan.length, 10, 16]} />
                  {isBareLower && (
                    <meshStandardMaterial color={lowerLegColor} map={skinMap ?? undefined} roughness={0.78} />
                  )}
                </mesh>
                {/* Weighted deformable ankle cuff (jeans hem or jogger rib; hidden under shorts/dresses) */}
                {!isBareLower && (
                  <DeformableFabricMesh
                    baseGeometry={bottomItem === 'joggers' ? garmentShells.pantCuffJoggers : garmentShells.pantCuffJeans}
                    material={bottomFabricMat}
                    kind="pantCuff"
                    physicsRef={fabricPhysicsBridgeRef}
                    position={[0, soleCenterY + 0.21, 0]}
                    castShadow={false}
                  />
                )}
                {/* Articulated ankle pivot: heel-strike / flat / toe-off shoe compensation */}
                <group ref={ankleRef} position={AVATAR_LIMB_PIVOTS.ankle}>
                  {shoeItem === 'boots' && (
                    <mesh position={[0, soleInAnkleY + 0.24, 0.01]} castShadow>
                      <cylinderGeometry args={[0.235, 0.225, 0.36, 16]} />
                      <meshStandardMaterial color={shoeColor} roughness={0.82} />
                    </mesh>
                  )}
                  {/* Shoe split at the ball of the foot: the toe section bends (avatarBaseSkeleton SHOE_MESH) */}
                  <ToonShoe
                    id={shoeId}
                    soleY={soleInAnkleY}
                    toe={side === 'l' ? lToe.current : rToe.current}
                    upperMaterial={shoeUpperMat}
                    soleMaterial={shoeSoleMat}
                  />
                </group>
              </group>
            </group>
          );
        })}

        {/* === UPPER BODY PIVOT AT BELT LINE (counter-twists & breathes without moving the boots!) === */}
        <group ref={upperBodyRef} position={[0, D.waistY, 0]}>
          <group position={[0, -D.waistY, 0]}>
        {/* === TORSO_INNER SOCKET (t-shirt, crewneck, sweater, pajamas) === */}
        <mesh
          position={AVATAR_SOCKETS.TORSO_INNER.position}
          scale={[D.torsoScaleX, 1.0, D.torsoScaleZ]}
          material={topFabricMat}
          castShadow
        >
          <capsuleGeometry args={[D.torsoRadius + AVATAR_LAYER_OFFSET.TORSO_INNER, D.torsoCylLength, 12, 20]} />
        </mesh>
        {/* Cozy crewneck / sweater collar ring */}
        <mesh position={[0, D.collarY, 0]} rotation={[Math.PI / 2, 0, 0]} material={topFabricMat}>
          <torusGeometry args={[0.23, topItem === 'sweater' ? 0.072 : 0.056, 10, 20]} />
        </mesh>
        {/* Subtle weighted waist hem (tucks cleanly under belts and hidden under full outer coats/overalls) */}
        {outerItem === 'none' && bottomItem !== 'skirt' && bottomItem !== 'gown_skirt' && (
          <DeformableFabricMesh
            baseGeometry={topItem === 'sweater' ? garmentShells.sweaterHem : garmentShells.shirtHem}
            material={topFabricMat}
            kind="shirtHem"
            physicsRef={fabricPhysicsBridgeRef}
            position={[0, D.waistY - 0.14, 0]}
            scale={[D.torsoScaleX, 1.0, D.torsoScaleZ]}
          />
        )}
        {topItem === 'pajamas' && (
          <group>
            <mesh position={[0, D.collarY - 0.02, 0.04]} rotation={[0.18, 0, 0]} scale={[1.06, 1, 0.84]}>
              <cylinderGeometry args={[0.31, 0.41, 0.14, 18]} />
              <meshStandardMaterial color="#faf6f0" roughness={0.88} />
            </mesh>
            {[D.torsoCenterY + 0.42, D.torsoCenterY + 0.12, D.torsoCenterY - 0.18].map((by, i) => (
              <mesh key={`pjb-${i}`} position={[0, by, D.torsoRadius * D.torsoScaleZ + 0.04]}>
                <sphereGeometry args={[0.044, 10, 10]} />
                <meshStandardMaterial color="#faf6f0" roughness={0.6} />
              </mesh>
            ))}
          </group>
        )}
        {/* Soft rounded neck */}
        <mesh position={[0, D.neckY, 0]}>
          <cylinderGeometry args={[0.155, 0.175, 0.24, 16]} />
          <meshStandardMaterial color={skinTone} map={skinMap ?? undefined} roughness={0.78} />
        </mesh>

        {/* === BOTTOM SKIRT / GOWN OVERLAYS (BOTTOM radial layer, deformable over live thighs & knees) === */}
        {bottomItem === 'skirt' && (
          <group position={[0, D.hipY, 0]}>
            <DeformableFabricMesh
              baseGeometry={garmentShells.skirt}
              material={bottomFabricMat}
              kind="skirt"
              physicsRef={fabricPhysicsBridgeRef}
              position={[0, -0.34, 0]}
              torsoOffset={[0, D.hipY - 0.34, 0]}
            />
            <mesh position={[0, 0.18, 0]}>
              <cylinderGeometry args={[0.49, 0.5, 0.13, 22]} />
              <meshStandardMaterial color="#f5e6d3" roughness={0.82} />
            </mesh>
          </group>
        )}
        {bottomItem === 'gown_skirt' && (
          <group position={[0, D.hipY, 0]}>
            <DeformableFabricMesh
              baseGeometry={garmentShells.gownSkirt}
              material={bottomFabricMat}
              kind="skirt"
              physicsRef={fabricPhysicsBridgeRef}
              position={[0, -0.82, 0]}
              torsoOffset={[0, D.hipY - 0.82, 0]}
            />
            <mesh position={[0, 0.16, 0]}>
              <cylinderGeometry args={[0.5, 0.52, 0.14, 22]} />
              <meshStandardMaterial color="#f0c048" metalness={0.5} roughness={0.35} />
            </mesh>
          </group>
        )}

        {/* === TORSO_OUTER SOCKET (radial offset AVATAR_LAYER_OFFSET.TORSO_OUTER > TORSO_INNER & BOTTOM) === */}
        {outerItem === 'overalls' && (
          <group>
            {/* Pear-tapered denim lower torso wrapping outside TORSO_INNER */}
            <mesh position={[0, D.torsoCenterY - 0.18, 0]} scale={[D.torsoScaleX + 0.06, 1.0, D.torsoScaleZ + 0.08]} material={outerFabricMat} castShadow>
              <cylinderGeometry args={[D.torsoRadius + 0.02, D.torsoRadius + 0.06, 0.96, 22]} />
            </mesh>
            {/* Rounded denim hip seat so the crotch reads smoothly in denim */}
            <mesh position={[0, D.hipY + 0.08, 0]} scale={[D.torsoScaleX + 0.05, 0.46, D.torsoScaleZ + 0.07]} material={outerFabricMat} castShadow>
              <sphereGeometry args={[D.torsoRadius + 0.055, 18, 12]} />
            </mesh>
            {/* Smooth flush front & back bib (wraps outside shirt with zero corner poke-through) */}
            <mesh position={[0, D.torsoCenterY + 0.34, 0]} scale={[D.torsoScaleX + 0.06, 1.0, D.torsoScaleZ + 0.085]} material={outerFabricMat} castShadow>
              <cylinderGeometry args={[D.torsoRadius - 0.01, D.torsoRadius + 0.02, 0.32, 24]} />
            </mesh>
            {/* Rounded shoulder straps hugging the shirt cleanly into the bib */}
            {[-0.24, 0.24].map((sx, i) => (
              <mesh key={`strap-${i}`} position={[sx, D.collarY - 0.14, 0]} scale={[1, 1, 1.72]} material={outerFabricMat}>
                <torusGeometry args={[0.185, 0.048, 10, 18]} />
              </mesh>
            ))}
            {/* Warm satin brass overall buttons */}
            <mesh position={[-0.24, D.torsoCenterY + 0.42, (D.torsoRadius + 0.01) * (D.torsoScaleZ + 0.085)]} scale={[1, 1, 0.65]}>
              <sphereGeometry args={[0.044, 12, 10]} />
              <meshStandardMaterial color="#e6b85c" metalness={0.45} roughness={0.42} />
            </mesh>
            <mesh position={[0.24, D.torsoCenterY + 0.42, (D.torsoRadius + 0.01) * (D.torsoScaleZ + 0.085)]} scale={[1, 1, 0.65]}>
              <sphereGeometry args={[0.044, 12, 10]} />
              <meshStandardMaterial color="#e6b85c" metalness={0.45} roughness={0.42} />
            </mesh>
          </group>
        )}

        {outerItem === 'hoodie' && (
          <group>
            {/* Cozy outer hoodie shell (TORSO_OUTER offset over inner top) */}
            <mesh position={[0, D.torsoCenterY - 0.04, 0]} scale={[D.torsoScaleX + 0.05, 1.0, D.torsoScaleZ + 0.07]} material={outerFabricMat} castShadow>
              <capsuleGeometry args={[D.torsoRadius + AVATAR_LAYER_OFFSET.TORSO_OUTER, D.torsoCylLength + 0.06, 12, 20]} />
            </mesh>
            {/* Subtle weighted hoodie waist hem */}
            <DeformableFabricMesh
              baseGeometry={garmentShells.sweaterHem}
              material={outerFabricMat}
              kind="shirtHem"
              physicsRef={fabricPhysicsBridgeRef}
              position={[0, D.waistY - 0.16, 0]}
              scale={[D.torsoScaleX + 0.05, 1.0, D.torsoScaleZ + 0.07]}
            />
            {/* Flat, torso-hugging kangaroo pocket */}
            <mesh
              position={[0, D.waistY + 0.14, (D.torsoRadius + 0.04) * (D.torsoScaleZ + 0.07) - 0.01]}
              rotation={[0, 0, Math.PI / 2]}
              scale={[1.0, 1.0, 0.36]}
              material={outerFabricMat}
            >
              <capsuleGeometry args={[0.145, 0.36, 8, 12]} />
            </mesh>
            {/* Puffed hood resting on back of shoulders */}
            <mesh position={[0, D.collarY - 0.04, -0.26]} scale={[1.12, 0.68, 0.9]} material={outerFabricMat}>
              <sphereGeometry args={[0.35, 16, 12]} />
            </mesh>
            {/* Spring-animated white hoodie drawstrings (hidden when a NECK accessory is equipped) */}
            {neckItem === 'none' &&
              [-0.11, 0.11].map((dx, i) => (
                <group
                  key={`hs-${i}`}
                  ref={i === 0 ? hoodieStr0Ref : hoodieStr1Ref}
                  position={[dx, D.collarY - 0.11, (D.torsoRadius + 0.04) * (D.torsoScaleZ + 0.07)]}
                >
                  <mesh position={[0, -0.13, 0]}>
                    <capsuleGeometry args={[0.018, 0.26, 6, 8]} />
                    <meshStandardMaterial color="#f7f3eb" roughness={0.86} />
                  </mesh>
                </group>
              ))}
          </group>
        )}

        {outerItem === 'raincoat' && (
          <group>
            <DeformableFabricMesh
              baseGeometry={garmentShells.raincoat}
              material={outerFabricMat}
              kind="coat"
              physicsRef={fabricPhysicsBridgeRef}
              position={[0, D.torsoCenterY - 0.34, 0]}
              collisionMask={{ torso: true, legs: true, arms: true, belt: false, world: true }}
            />
            <mesh position={[0, D.collarY, 0]} material={outerFabricMat} castShadow>
              <cylinderGeometry args={[0.38, 0.48, 0.22, 18]} />
            </mesh>
            {[D.torsoCenterY + 0.38, D.torsoCenterY + 0.02, D.torsoCenterY - 0.34].map((by, i) => (
              <mesh key={`rcb-${i}`} position={[0, by, 0.44]}>
                <sphereGeometry args={[0.048, 10, 10]} />
                <meshStandardMaterial color="#3b4252" roughness={0.5} />
              </mesh>
            ))}
          </group>
        )}

        {outerItem === 'blazer' && (
          <group>
            <mesh position={[0, D.torsoCenterY - 0.02, 0]} scale={[D.torsoScaleX + 0.05, 1.0, D.torsoScaleZ + 0.06]} material={outerFabricMat} castShadow>
              <capsuleGeometry args={[D.torsoRadius + AVATAR_LAYER_OFFSET.TORSO_OUTER, D.torsoCylLength + 0.04, 12, 20]} />
            </mesh>
            {/* Crisp white inner shirt V */}
            <mesh position={[0, D.torsoCenterY + 0.26, 0.41]}>
              <capsuleGeometry args={[0.12, 0.48, 8, 12]} />
              <meshStandardMaterial color="#ffffff" roughness={0.78} />
            </mesh>
            {/* Gold architect lapel pin */}
            <mesh position={[0.24, D.torsoCenterY + 0.36, 0.44]}>
              <sphereGeometry args={[0.046, 10, 10]} />
              <meshStandardMaterial color="#d4a037" metalness={0.5} roughness={0.38} />
            </mesh>
            {/* Structured deformable blazer hem */}
            <DeformableFabricMesh
              baseGeometry={garmentShells.blazerHem}
              material={outerFabricMat}
              kind="shirtHem"
              physicsRef={fabricPhysicsBridgeRef}
              position={[0, D.waistY - 0.14, 0]}
              scale={[D.torsoScaleX + 0.06, 1, D.torsoScaleZ + 0.07]}
            />
          </group>
        )}

        {outerItem === 'capelet' && (
          <group>
            <DeformableFabricMesh
              baseGeometry={garmentShells.capelet}
              material={outerFabricMat}
              kind="capelet"
              physicsRef={fabricPhysicsBridgeRef}
              position={[0, D.collarY - 0.26, -0.02]}
            />
            <mesh position={[0, D.collarY - 0.04, 0.35]}>
              <sphereGeometry args={[0.07, 10, 10]} />
              <meshStandardMaterial color="#f0c048" metalness={0.5} roughness={0.35} />
            </mesh>
          </group>
        )}

        {outerItem === 'apron' && (
          <group>
            <mesh position={[0, D.waistY + 0.04, 0]} scale={[D.torsoScaleX + 0.08, 1, D.torsoScaleZ + 0.1]} material={apronFabricMat}>
              <cylinderGeometry args={[0.48, 0.48, 0.11, 20]} />
            </mesh>
            <DeformableFabricMesh
              baseGeometry={garmentShells.apron}
              material={apronFabricMat}
              kind="apron"
              physicsRef={fabricPhysicsBridgeRef}
              position={[0, D.waistY - 0.36, 0.1]}
            />
            <mesh position={[0, D.waistY - 0.3, 0.54]} material={outerFabricMat}>
              <boxGeometry args={[0.3, 0.22, 0.04]} />
            </mesh>
          </group>
        )}

        {outerItem === 'vest' && (
          <group>
            <mesh scale={[D.torsoScaleX, 1, D.torsoScaleZ]} material={outerFabricMat} castShadow>
              <latheGeometry
                args={[
                  vestGeometryProfile,
                  28,
                  VEST_SHAPE.frontOpening,
                  Math.PI * 2 - VEST_SHAPE.frontOpening * 2,
                ]}
              />
            </mesh>
            {[D.torsoCenterY + 0.34, D.torsoCenterY + 0.08, D.torsoCenterY - 0.18].map((vy, i) => (
              <mesh key={`vb-${i}`} position={[0.13, vy, 0.39]}>
                <sphereGeometry args={[0.038, 8, 8]} />
                <meshStandardMaterial color="#e8dcc8" roughness={0.6} />
              </mesh>
            ))}
          </group>
        )}

        {outerItem === 'shawl' && (
          <group>
            <DeformableFabricMesh
              baseGeometry={getShawlDrapeGeometry()}
              material={outerFabricMat}
              kind="shawl"
              physicsRef={fabricPhysicsBridgeRef}
              scale={[1, 1, SHAWL_DEPTH]}
              collisionMask={{ torso: true, legs: false, arms: true, belt: false, world: true }}
            />
            {[-1, 1].map((side) => (
              <mesh key={`shawl-panel-${side}`} scale={[D.torsoScaleX, 1, D.torsoScaleZ]} material={outerFabricMat} castShadow>
                <latheGeometry
                  args={[
                    shawlPanelGeometryProfile,
                    10,
                    side > 0 ? SHAWL_PANEL.phiInner : -SHAWL_PANEL.phiOuter,
                    SHAWL_PANEL.phiOuter - SHAWL_PANEL.phiInner,
                  ]}
                />
              </mesh>
            ))}
          </group>
        )}

        {/* === NECK SOCKET (scarf, bowtie, necklace) === */}
        {neckItem === 'scarf' && (
          <group position={AVATAR_SOCKETS.NECK.position}>
            <mesh rotation={[Math.PI / 2, 0, 0]} scale={[1.06, 1.04, 1]} material={neckFabricMat} castShadow>
              <torusGeometry args={[0.28, 0.13, 14, 24]} />
            </mesh>
            <mesh position={[0.15, -0.1, 0.39]} scale={[1.1, 0.9, 0.8]} material={neckFabricMat} castShadow>
              <sphereGeometry args={[0.12, 14, 12]} />
            </mesh>
            {(
              [
                [0.09, -0.22, 0.44, 0.1, 0.36, -0.18],
                [0.25, -0.2, 0.42, -0.2, 0.26, -0.14],
              ] as const
            ).map(([tx, ty, tz, rz, len, dropY], i) => (
              <group
                key={`scarf-tail-${i}`}
                ref={i === 0 ? scarfTail0Ref : scarfTail1Ref}
                position={[tx, ty, tz]}
                rotation={[0.12, 0, rz]}
              >
                <mesh position={[0, dropY, 0]} scale={[1, 1, 0.45]} material={neckFabricMat} castShadow>
                  <capsuleGeometry args={[0.09, len, 8, 12]} />
                </mesh>
                {[-0.055, 0, 0.055].map((fx) => (
                  <mesh key={fx} position={[fx, dropY - len / 2 - 0.11, 0]} material={neckFabricMat}>
                    <cylinderGeometry args={[0.016, 0.016, 0.08, 6]} />
                  </mesh>
                ))}
              </group>
            ))}
          </group>
        )}

        {neckItem === 'bowtie' && (
          <group position={[0, D.collarY - 0.04, 0.34]}>
            <mesh position={[-0.12, 0, 0]} rotation={[0, 0, 0.16]} scale={[1.2, 0.78, 0.55]} material={neckFabricMat} castShadow>
              <sphereGeometry args={[0.09, 12, 10]} />
            </mesh>
            <mesh position={[0.12, 0, 0]} rotation={[0, 0, -0.16]} scale={[1.2, 0.78, 0.55]} material={neckFabricMat} castShadow>
              <sphereGeometry args={[0.09, 12, 10]} />
            </mesh>
            <mesh scale={[0.8, 0.9, 0.8]} material={neckFabricMat}>
              <sphereGeometry args={[0.055, 10, 10]} />
            </mesh>
          </group>
        )}

        {neckItem === 'necklace' && (
          <group position={AVATAR_SOCKETS.NECK.position}>
            <mesh position={[0, -0.04, 0]} rotation={[Math.PI / 2 + 0.18, 0, 0]}>
              <torusGeometry args={[0.27, 0.018, 8, 22]} />
              <meshStandardMaterial color="#e6b85c" metalness={0.55} roughness={0.35} />
            </mesh>
            <mesh position={[0, -0.14, 0.3]}>
              <sphereGeometry args={[0.055, 10, 10]} />
              <meshStandardMaterial color={neckColor} roughness={0.45} />
            </mesh>
          </group>
        )}

        {/* === BACK SOCKET (backpack, toolpack, wings) === */}
        {backItem === 'backpack' && (
          <group position={AVATAR_SOCKETS.BACK.position}>
            <mesh castShadow>
              <boxGeometry args={[0.78, 0.92, 0.34]} />
              <meshStandardMaterial color={backColor} roughness={0.88} />
            </mesh>
            <mesh position={[0, -0.16, -0.19]} castShadow>
              <boxGeometry args={[0.6, 0.4, 0.14]} />
              <meshStandardMaterial color="#d4a373" roughness={0.86} />
            </mesh>
            <mesh position={[0, 0.12, -0.21]}>
              <boxGeometry args={[0.14, 0.12, 0.05]} />
              <meshStandardMaterial color="#d4a037" metalness={0.5} roughness={0.35} />
            </mesh>
          </group>
        )}

        {backItem === 'toolpack' && (
          <group position={AVATAR_SOCKETS.BACK.position}>
            <mesh castShadow>
              <boxGeometry args={[0.78, 0.74, 0.3]} />
              <meshStandardMaterial color="#8c5830" roughness={0.86} />
            </mesh>
            <mesh position={[-0.2, 0.44, 0]} rotation={[0, 0, 0.2]}>
              <cylinderGeometry args={[0.036, 0.036, 0.5, 8]} />
              <meshStandardMaterial color="#d4a373" roughness={0.78} />
            </mesh>
            <mesh position={[0.2, 0.42, 0]} rotation={[0, 0, -0.2]}>
              <boxGeometry args={[0.12, 0.5, 0.04]} />
              <meshStandardMaterial color="#f5b82e" roughness={0.6} />
            </mesh>
          </group>
        )}

        {backItem === 'wings' && (
          <group position={[0, D.torsoCenterY + 0.18, AVATAR_SOCKETS.BACK.position[2] + 0.06]} scale={0.94}>
            {[-1, 1].map((side) => (
              <group key={side} rotation={[0, side * 0.42, 0]}>
                <mesh position={[side * 0.72, 0.38, -0.15]} rotation={[0, 0, side * 0.25]}>
                  <boxGeometry args={[1.15, 0.72, 0.05]} />
                  <meshStandardMaterial
                    color="#f6d5f7"
                    emissive="#e8b4f8"
                    emissiveIntensity={0.35}
                    transparent
                    opacity={0.78}
                    roughness={0.2}
                  />
                </mesh>
                <mesh position={[side * 0.52, -0.25, -0.15]} rotation={[0, 0, -side * 0.2]}>
                  <boxGeometry args={[0.78, 0.52, 0.05]} />
                  <meshStandardMaterial
                    color="#d6f0ff"
                    emissive="#bae6fd"
                    emissiveIntensity={0.35}
                    transparent
                    opacity={0.78}
                    roughness={0.2}
                  />
                </mesh>
              </group>
            ))}
          </group>
        )}

        {/* === HIP_BELT SOCKET (radial offset AVATAR_LAYER_OFFSET.HIP_BELT > TORSO_OUTER) === */}
        {beltItem === 'toolbelt' && (
          <group position={AVATAR_SOCKETS.HIP_BELT.position}>
            <mesh scale={[D.torsoScaleX + 0.08, 1.0, D.torsoScaleZ + 0.11]} castShadow>
              <cylinderGeometry args={[D.torsoRadius + AVATAR_LAYER_OFFSET.HIP_BELT - 0.015, D.torsoRadius + AVATAR_LAYER_OFFSET.HIP_BELT - 0.005, 0.17, 24]} />
              <meshStandardMaterial color={beltColor} roughness={0.86} />
            </mesh>
            <mesh position={[0, 0.08, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[D.torsoScaleX + 0.08, D.torsoScaleZ + 0.11, 1]}>
              <torusGeometry args={[D.torsoRadius + AVATAR_LAYER_OFFSET.HIP_BELT - 0.015, 0.022, 8, 24]} />
              <meshStandardMaterial color={beltColor} roughness={0.86} />
            </mesh>
            <mesh position={[0, -0.08, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[D.torsoScaleX + 0.08, D.torsoScaleZ + 0.11, 1]}>
              <torusGeometry args={[D.torsoRadius + AVATAR_LAYER_OFFSET.HIP_BELT - 0.005, 0.022, 8, 24]} />
              <meshStandardMaterial color={beltColor} roughness={0.86} />
            </mesh>
            {[-1, 1].map((side) => (
              <group key={`pouch-${side}`} position={[side * 0.49, -0.04, 0.16]} rotation={[0, side * 0.32, 0]}>
                <mesh scale={[0.9, 1.0, 0.72]} castShadow>
                  <capsuleGeometry args={[0.13, 0.12, 8, 14]} />
                  <meshStandardMaterial color="#734424" roughness={0.88} />
                </mesh>
                <mesh position={[0, 0.085, 0.02]} scale={[0.94, 0.5, 0.78]} castShadow>
                  <sphereGeometry args={[0.128, 12, 10]} />
                  <meshStandardMaterial color="#84502c" roughness={0.86} />
                </mesh>
                <mesh position={[0, 0.04, 0.1]}>
                  <sphereGeometry args={[0.025, 8, 8]} />
                  <meshStandardMaterial color="#e0b85c" metalness={0.45} roughness={0.42} />
                </mesh>
              </group>
            ))}
            <mesh position={[0, 0, (D.torsoRadius + AVATAR_LAYER_OFFSET.HIP_BELT) * (D.torsoScaleZ + 0.11)]}>
              <torusGeometry args={[0.072, 0.024, 8, 16]} />
              <meshStandardMaterial color="#e0b85c" metalness={0.45} roughness={0.42} />
            </mesh>
            <mesh position={[0, 0, (D.torsoRadius + AVATAR_LAYER_OFFSET.HIP_BELT) * (D.torsoScaleZ + 0.11) + 0.005]} rotation={[0, 0, Math.PI / 2]}>
              <capsuleGeometry args={[0.015, 0.06, 6, 8]} />
              <meshStandardMaterial color="#e0b85c" metalness={0.45} roughness={0.42} />
            </mesh>
          </group>
        )}

        {beltItem === 'satchel' && (
          <group position={AVATAR_SOCKETS.HIP_BELT.position}>
            <mesh scale={[D.torsoScaleX + 0.08, 1.0, D.torsoScaleZ + 0.11]} castShadow>
              <cylinderGeometry args={[D.torsoRadius + 0.055, D.torsoRadius + 0.06, 0.12, 24]} />
              <meshStandardMaterial color={beltColor} roughness={0.86} />
            </mesh>
            <group position={[0.52, -0.1, 0.06]} rotation={[0, 0.25, 0]}>
              <mesh scale={[0.7, 1.05, 0.95]} castShadow>
                <capsuleGeometry args={[0.18, 0.16, 10, 14]} />
                <meshStandardMaterial color={beltColor} roughness={0.86} />
              </mesh>
              <mesh position={[0.04, 0.06, 0.06]}>
                <sphereGeometry args={[0.032, 8, 8]} />
                <meshStandardMaterial color="#e0b85c" metalness={0.45} roughness={0.42} />
              </mesh>
            </group>
          </group>
        )}

        {/* === LEFT ARM (articulated shoulder -> elbow -> wrist with rounded elbow cap) === */}
        <group ref={leftArmRef} position={AVATAR_LIMB_PIVOTS.shoulderL}>
          {/* Shoulder cap tucked into the torso so the sleeve reads as one smooth line from front and side */}
          <mesh position={SHOULDER_TUCK.l} scale={SHOULDER_TUCK.scale} material={sleeveFabricMat} castShadow>
            <sphereGeometry args={[AVATAR_RIG.shoulderRadius, 16, 14]} />
          </mesh>
          <mesh position={[0, -0.24, 0]} rotation={[Math.PI / 2, 0, 0]} material={sleeveFabricMat}>
            <torusGeometry args={[0.148, 0.038, 10, 18]} />
          </mesh>
          {/* Upper arm segment: ends cleanly on the elbow pivot */}
          <mesh position={[0, -0.38, 0]} material={sleeveFabricMat} castShadow>
            <capsuleGeometry args={[AVATAR_RIG.sleeveRadius, 0.48, 10, 14]} />
          </mesh>
          <group ref={leftElbowRef} position={AVATAR_LIMB_PIVOTS.elbow}>
            {/* Rounded elbow joint cap so forward bends stay seamless with zero cracks */}
            <mesh material={sleeveFabricMat} castShadow>
              <sphereGeometry args={[AVATAR_RIG.sleeveRadius * 1.008, 14, 12]} />
            </mesh>
            {/* Forearm segment + weighted sleeve cuff */}
            <mesh position={[0, -0.22, 0]} material={sleeveFabricMat} castShadow>
              <capsuleGeometry args={[AVATAR_RIG.sleeveRadius * 0.97, 0.44, 10, 14]} />
            </mesh>
            <mesh ref={leftSleeveCuffRef} position={[0, -0.42, 0]} material={sleeveFabricMat}>
              <cylinderGeometry args={[0.148, 0.14, 0.09, 14]} />
            </mesh>
            <group ref={leftWristRef} position={AVATAR_LIMB_PIVOTS.wrist}>
              <ToonHand side={-1} curl={lHandCurl.current} material={skinMat} />
            </group>
          </group>
        </group>

        {/* === RIGHT ARM (articulated shoulder -> elbow -> wrist + heldItemSocket) === */}
        <group ref={rightArmRef} position={AVATAR_LIMB_PIVOTS.shoulderR}>
          <mesh position={SHOULDER_TUCK.r} scale={SHOULDER_TUCK.scale} material={sleeveFabricMat} castShadow>
            <sphereGeometry args={[AVATAR_RIG.shoulderRadius, 16, 14]} />
          </mesh>
          <mesh position={[0, -0.24, 0]} rotation={[Math.PI / 2, 0, 0]} material={sleeveFabricMat}>
            <torusGeometry args={[0.148, 0.038, 10, 18]} />
          </mesh>
          {/* Upper arm segment */}
          <mesh position={[0, -0.38, 0]} material={sleeveFabricMat} castShadow>
            <capsuleGeometry args={[AVATAR_RIG.sleeveRadius, 0.48, 10, 14]} />
          </mesh>
          <group ref={rightElbowRef} position={AVATAR_LIMB_PIVOTS.elbow}>
            {/* Rounded elbow joint cap */}
            <mesh material={sleeveFabricMat} castShadow>
              <sphereGeometry args={[AVATAR_RIG.sleeveRadius * 1.008, 14, 12]} />
            </mesh>
            {/* Forearm segment + weighted sleeve cuff */}
            <mesh position={[0, -0.22, 0]} material={sleeveFabricMat} castShadow>
              <capsuleGeometry args={[AVATAR_RIG.sleeveRadius * 0.97, 0.44, 10, 14]} />
            </mesh>
            <mesh ref={rightSleeveCuffRef} position={[0, -0.42, 0]} material={sleeveFabricMat}>
              <cylinderGeometry args={[0.148, 0.14, 0.09, 14]} />
            </mesh>
            <group ref={rightWristRef} position={AVATAR_LIMB_PIVOTS.wrist}>
              <ToonHand side={1} curl={rHandCurl.current} material={skinMat} />

              {/* Item Held in Hand (heldItemSocket follows shoulder -> elbow -> wrist) */}
              <group position={AVATAR_LIMB_PIVOTS.heldItemSocket} rotation={[Math.PI * 0.35, 0, 0]}>
            {held === 'paintbrush' && (
              <group>
                <mesh position={[0, 0.15, 0]}>
                  <cylinderGeometry args={[0.04, 0.055, 0.55, 10]} />
                  <meshStandardMaterial color="#c88a55" roughness={0.6} />
                </mesh>
                <mesh position={[0, 0.48, 0]}>
                  <boxGeometry args={[0.2, 0.16, 0.06]} />
                  <meshStandardMaterial color="#cbd5e1" metalness={0.75} roughness={0.3} />
                </mesh>
                <mesh position={[0, 0.65, 0]}>
                  <boxGeometry args={[0.2, 0.2, 0.06]} />
                  <meshStandardMaterial color={heldColor} roughness={0.5} />
                </mesh>
              </group>
            )}
            {(held === 'roller' || held === 'primer') && (
              <group>
                <mesh position={[0, 0.15, 0]}>
                  <cylinderGeometry args={[0.045, 0.045, 0.48, 10]} />
                  <meshStandardMaterial color="#4a6fa5" roughness={0.65} />
                </mesh>
                <mesh position={[0, 0.5, 0]} rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry args={[0.1, 0.1, 0.48, 14]} />
                  <meshStandardMaterial color={heldColor} roughness={0.85} />
                </mesh>
              </group>
            )}
            {held === 'hammer' && (
              <group>
                <mesh position={[0, 0.2, 0]}>
                  <cylinderGeometry args={[0.04, 0.05, 0.68, 8]} />
                  <meshStandardMaterial color="#b07d4f" roughness={0.7} />
                </mesh>
                <mesh position={[0, 0.56, 0]}>
                  <boxGeometry args={[0.12, 0.14, 0.38]} />
                  <meshStandardMaterial color="#64748b" metalness={0.75} roughness={0.3} />
                </mesh>
              </group>
            )}
            {held === 'drywall' && (
              <mesh position={[0.12, 0.4, 0.1]}>
                <boxGeometry args={[0.55, 0.65, 0.05]} />
                <meshStandardMaterial color="#ddd7cc" roughness={0.9} />
              </mesh>
            )}
            {held === 'trowel' && (
              <group>
                <mesh position={[0, 0.12, 0]}>
                  <cylinderGeometry args={[0.04, 0.045, 0.28, 8]} />
                  <meshStandardMaterial color="#d97706" roughness={0.6} />
                </mesh>
                <mesh position={[0, 0.32, 0.05]}>
                  <boxGeometry args={[0.36, 0.22, 0.015]} />
                  <meshStandardMaterial color="#cbd5e1" metalness={0.8} roughness={0.25} />
                </mesh>
                <mesh position={[0, 0.36, 0.065]}>
                  <boxGeometry args={[0.3, 0.1, 0.03]} />
                  <meshStandardMaterial color="#f4f2ec" roughness={0.9} />
                </mesh>
              </group>
            )}
            {held === 'book' && (
              <group position={[-0.35, 0.2, 0.1]} rotation={[0.3, 0, 0]}>
                <mesh>
                  <boxGeometry args={[0.75, 0.55, 0.08]} />
                  <meshStandardMaterial color="#c8714e" roughness={0.7} />
                </mesh>
                <mesh position={[0, 0, 0.045]}>
                  <boxGeometry args={[0.7, 0.5, 0.02]} />
                  <meshStandardMaterial color="#fbf6ea" roughness={0.9} />
                </mesh>
              </group>
            )}
            {held === 'snack' && (
              <group position={[0, 0.2, 0.05]}>
                <mesh>
                  <sphereGeometry args={[0.16, 12, 10]} />
                  <meshStandardMaterial color="#d9443a" roughness={0.45} />
                </mesh>
                <mesh position={[0, 0.17, 0]}>
                  <cylinderGeometry args={[0.015, 0.015, 0.1, 6]} />
                  <meshStandardMaterial color="#6b4a2b" />
                </mesh>
                <mesh position={[0.06, 0.2, 0]} rotation={[0, 0, -0.8]}>
                  <boxGeometry args={[0.1, 0.03, 0.05]} />
                  <meshStandardMaterial color="#5c9c6e" />
                </mesh>
              </group>
            )}
              </group>
            </group>
          </group>
        </group>

        {/* === HEAD, 2D LAYERED FACE & SCULPTED HAIRSTYLE (Animal Crossing chibi scale) === */}
        <group ref={headRef} position={AVATAR_RIG.head.center} scale={AVATAR_HEAD_SCALE}>
          {/* Cozy Smooth Rounded Head Sphere shaped by headShape (round / oval / heart / square) */}
          <mesh scale={headShapeScale} castShadow>
            <sphereGeometry args={[COZY_AVATAR_HEAD.radius, 24, 20]} />
            <meshStandardMaterial color={skinTone} map={skinMap ?? undefined} roughness={0.78} />
          </mesh>
          {/* Subtle lower jaw/chin sculpt for Heart & Square head shapes */}
          {headShape === 'heart' && (
            <mesh position={[0, -0.34, 0.12]} scale={[0.72, 0.68, 0.72]} castShadow>
              <sphereGeometry args={[0.26, 16, 12]} />
              <meshStandardMaterial color={skinTone} map={skinMap ?? undefined} roughness={0.78} />
            </mesh>
          )}
          {headShape === 'square' && (
            <mesh position={[0, -0.26, 0.04]} scale={[1.02, 0.56, 0.92]} castShadow>
              <boxGeometry args={[0.74, 0.42, 0.68]} />
              <meshStandardMaterial color={skinTone} map={skinMap ?? undefined} roughness={0.78} />
            </mesh>
          )}

          {/* Sculpted 3D Nose Batch (button / soft / perky / none) */}
          {noseStyle === 'button' && (
            <mesh position={[0, -0.055, 0.545]} scale={[1.05, 0.85, 0.78]}>
              <sphereGeometry args={[0.042, 12, 10]} />
              <meshStandardMaterial color={skinTone} map={skinMap ?? undefined} roughness={0.78} />
            </mesh>
          )}
          {noseStyle === 'soft' && (
            <mesh position={[0, -0.045, 0.548]} rotation={[-0.22, 0, 0]} scale={[0.82, 1.35, 0.82]}>
              <capsuleGeometry args={[0.032, 0.055, 8, 12]} />
              <meshStandardMaterial color={skinTone} map={skinMap ?? undefined} roughness={0.78} />
            </mesh>
          )}
          {noseStyle === 'perky' && (
            <mesh position={[0, -0.048, 0.556]} rotation={[0.42, 0, 0]} scale={[0.92, 1.05, 1.15]}>
              <coneGeometry args={[0.038, 0.085, 12]} />
              <meshStandardMaterial color={skinTone} map={skinMap ?? undefined} roughness={0.78} />
            </mesh>
          )}

          {/* Ear Shape Batch (round / pointed elf / cat / bear) */}
          {earStyle === 'round' && (
            <>
              <mesh position={[-0.55, -0.02, -0.02]} scale={[0.55, 0.85, 0.65]}>
                <sphereGeometry args={[0.15, 12, 10]} />
                <meshStandardMaterial color={skinTone} map={skinMap ?? undefined} roughness={0.78} />
              </mesh>
              <mesh position={[0.55, -0.02, -0.02]} scale={[0.55, 0.85, 0.65]}>
                <sphereGeometry args={[0.15, 12, 10]} />
                <meshStandardMaterial color={skinTone} map={skinMap ?? undefined} roughness={0.78} />
              </mesh>
            </>
          )}
          {earStyle === 'pointed' && (
            <>
              {([-1, 1] as const).map((side) => (
                <mesh key={`elf-ear-${side}`} position={[side * 0.62, 0.02, -0.04]} rotation={[0.08, -side * 0.25, -side * 1.18]}>
                  <coneGeometry args={[0.105, 0.34, 14]} />
                  <meshStandardMaterial color={skinTone} map={skinMap ?? undefined} roughness={0.78} />
                </mesh>
              ))}
            </>
          )}
          {earStyle === 'cat' && (
            <>
              {([-1, 1] as const).map((side) => (
                <group key={`cat-ear-${side}`} position={[side * 0.36, 0.52, -0.02]} rotation={[0.1, 0, -side * 0.32]}>
                  <mesh castShadow>
                    <coneGeometry args={[0.17, 0.34, 14]} />
                    <meshStandardMaterial color={hairColor} roughness={0.74} />
                  </mesh>
                  <mesh position={[0, -0.02, 0.045]} scale={[0.62, 0.68, 0.55]}>
                    <coneGeometry args={[0.14, 0.28, 12]} />
                    <meshStandardMaterial color="#f2b5c4" roughness={0.82} />
                  </mesh>
                </group>
              ))}
            </>
          )}
          {earStyle === 'bear' && (
            <>
              {([-1, 1] as const).map((side) => (
                <group key={`bear-ear-${side}`} position={[side * 0.41, 0.48, -0.04]}>
                  <mesh scale={[1.0, 0.96, 0.58]} castShadow>
                    <sphereGeometry args={[0.18, 14, 12]} />
                    <meshStandardMaterial color={hairColor} roughness={0.78} />
                  </mesh>
                  <mesh position={[0, -0.01, 0.065]} scale={[0.62, 0.6, 0.42]}>
                    <sphereGeometry args={[0.14, 12, 10]} />
                    <meshStandardMaterial color="#e8c3a9" roughness={0.84} />
                  </mesh>
                </group>
              ))}
            </>
          )}

          {/* Seamless Curved 2D Layered Face Patch (+Z, zero floating 3D eyes/blush/freckles) */}
          {faceMap && (
            <mesh scale={[headShapeScale[0], COZY_AVATAR_HEAD.scaleY * (headShapeScale[1] / 0.98), headShapeScale[2]]}>
              <sphereGeometry
                args={[
                  COZY_AVATAR_HEAD.facePatchRadius,
                  20,
                  16,
                  Math.PI / 2 - 0.58,
                  1.16,
                  COZY_AVATAR_HEAD.facePatchThetaStart,
                  COZY_AVATAR_HEAD.facePatchThetaLength,
                ]}
              />
              <meshStandardMaterial
                map={faceMap}
                transparent
                alphaTest={0.02}
                depthWrite={false}
                roughness={0.72}
                polygonOffset
                polygonOffsetFactor={-1}
              />
            </mesh>
          )}

          {/* Optional procedural hair dome: completely omitted when base hair is removed ('none') or when a 3D hairstyle is active! */}
          {showBaseHairDome && (
            <>
              <mesh position={[0, 0.04, -0.05]} scale={[1.11, 1.03, 1.06]} material={hairMaterial} castShadow>
                <sphereGeometry args={[0.562, 28, 20, 0, Math.PI, 0, Math.PI * 0.42]} />
              </mesh>
              <mesh position={[0, 0.04, -0.05]} scale={[1.11, 1.03, 1.06]} material={hairMaterial} castShadow>
                <sphereGeometry args={[0.562, 28, 22, Math.PI, Math.PI, 0, Math.PI * 0.86]} />
              </mesh>
            </>
          )}
          {/* === MODULAR HAIR (avatar): base fringe + volumes, then an independent back piece === */}
          {hairModelId && (
            <HairModelMesh
              key={hairModelId}
              id={hairModelId}
              color={hairColor}
              onReady={onHairModelReady}
              physicsRef={hairPhysicsBridgeRef}
            />
          )}
          {av && !hairModelShown && (
            <group>
              {HAIR_BASE_BANGS[av.hairBase].map((bang, idx) => (
                <mesh
                  key={`mbang-${av.hairBase}-${idx}`}
                  position={bang.position}
                  rotation={bang.rotation}
                  scale={bang.scale}
                  material={hairMaterial}
                  castShadow
                >
                  <sphereGeometry args={[bang.radius, 12, 10]} />
                </mesh>
              ))}
              <group ref={modularHairVolumesRef} position={[0, 0.22, 0]}>
                <group position={[0, -0.22, 0]}>
                  {visibleBaseVolumes(av.hairBase, headTopItem).map((p, idx) => (
                    <HairPieceMesh key={`mvol-${av.hairBase}-${idx}`} p={p} hairMaterial={hairMaterial} tieColor={av.accessoryColor} />
                  ))}
                </group>
              </group>
              {av.hairBack === 'ponytail' && (
                <group ref={ponytailRef} position={HAIR_BACK_ANCHORS.ponytail[0]}>
                  {HAIR_BACK_PIECES.ponytail.map((p, idx) => (
                    <HairPieceMesh key={`mpony-${idx}`} p={p} hairMaterial={hairMaterial} tieColor={av.accessoryColor} />
                  ))}
                </group>
              )}
              {av.hairBack === 'bun' && (
                <group position={HAIR_BACK_ANCHORS.bun[0]}>
                  {HAIR_BACK_PIECES.bun.map((p, idx) => (
                    <HairPieceMesh key={`mbun-${idx}`} p={p} hairMaterial={hairMaterial} tieColor={av.accessoryColor} />
                  ))}
                </group>
              )}
              {av.hairBack === 'twin_tails' &&
                HAIR_BACK_ANCHORS.twin_tails.map((anchor, side) => (
                  <group key={`mtwin-${side}`} ref={side === 0 ? twinLRef : twinRRef} position={anchor}>
                    {HAIR_BACK_PIECES.twin_tails.map((p, idx) => (
                      <HairPieceMesh key={`mtwin-${side}-${idx}`} p={p} hairMaterial={hairMaterial} tieColor={av.accessoryColor} mirror={side === 1} />
                    ))}
                  </group>
                ))}
            </group>
          )}

          {/* Legacy fallback bangs omitted so characters without a chosen hairstyle have a clean bald scalp */}

          {/* Hairstyle-Specific Smooth Sculpted Volumes */}
          {!av && hairStyle === 'short' && (
            <group>
              {/* Playful sporty quiff & spiky crown tufts visible head-on */}
              <mesh position={[-0.18, 0.62, 0.14]} rotation={[0.25, 0, 0.32]} material={hairMaterial} castShadow>
                <coneGeometry args={[0.17, 0.38, 10]} />
              </mesh>
              <mesh position={[0.04, 0.66, 0.18]} rotation={[0.32, 0, -0.16]} material={hairMaterial} castShadow>
                <coneGeometry args={[0.19, 0.42, 10]} />
              </mesh>
              <mesh position={[0.25, 0.6, 0.12]} rotation={[0.22, 0, -0.42]} material={hairMaterial} castShadow>
                <coneGeometry args={[0.16, 0.36, 10]} />
              </mesh>
            </group>
          )}

          {!av && hairStyle === 'ponytail' && (
            <group ref={ponytailRef} position={[0, 0.18, -0.58]}>
              {/* Rounded pink scrunchie ring right at the root where the ponytail exits the back hair dome */}
              <mesh position={[0, -0.01, -0.05]} rotation={[0.42, 0, 0]} castShadow>
                <torusGeometry args={[0.195, 0.068, 12, 18]} />
                <meshStandardMaterial color="#ec7f97" roughness={0.8} />
              </mesh>
              {/* Soft, fuller teardrop ponytail silhouette rooted inside the scrunchie */}
              <mesh position={[0, -0.19, -0.16]} rotation={[0.42, 0, 0]} scale={[1.06, 1.0, 1.04]} material={hairMaterial} castShadow>
                <capsuleGeometry args={[0.215, 0.4, 12, 16]} />
              </mesh>
              <mesh position={[0, -0.44, -0.27]} scale={[1.04, 1.14, 0.98]} material={hairMaterial} castShadow>
                <sphereGeometry args={[0.195, 14, 12]} />
              </mesh>
            </group>
          )}

          {!av && hairStyle === 'bun' && (
            <group position={[0, 0.72, -0.12]}>
              <mesh material={hairMaterial} castShadow>
                <sphereGeometry args={[0.33, 16, 14]} />
              </mesh>
              <mesh position={[0, -0.18, 0]} rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[0.22, 0.045, 8, 16]} />
                <meshStandardMaterial color="#e87a90" roughness={0.6} />
              </mesh>
            </group>
          )}

          {!av && hairStyle === 'bob' && (
            <group>
              {[-0.52, 0.52].map((sx, i) => (
                <mesh key={`bob-${i}`} position={[sx, -0.1, 0.0]} rotation={[0, 0, sx < 0 ? 0.08 : -0.08]} material={hairMaterial} castShadow>
                  <capsuleGeometry args={[0.2, 0.55, 10, 14]} />
                </mesh>
              ))}
              <mesh position={[0, -0.22, -0.44]} scale={[1.15, 0.75, 0.6]} material={hairMaterial} castShadow>
                <sphereGeometry args={[0.45, 16, 12]} />
              </mesh>
            </group>
          )}

          {!av && hairStyle === 'long' && (
            <group>
              <group ref={legacyLongBackRef} position={[0, 0.05, -0.48]}>
                <mesh position={[0, -0.53, 0.02]} scale={[1.15, 1.0, 0.55]} material={hairMaterial} castShadow>
                  <capsuleGeometry args={[0.45, 0.65, 10, 16]} />
                </mesh>
              </group>
              {([-0.54, 0.54] as const).map((sx, i) => (
                <group key={`lng-${i}`} ref={i === 0 ? legacyLongLRef : legacyLongRRef} position={[sx, 0.14, -0.04]}>
                  <mesh position={[sx < 0 ? -0.03 : 0.03, -0.48, -0.02]} rotation={[0, 0, sx < 0 ? -0.06 : 0.06]} material={hairMaterial} castShadow>
                    <capsuleGeometry args={[0.19, 0.92, 10, 14]} />
                  </mesh>
                </group>
              ))}
            </group>
          )}

          {!av && hairStyle === 'spacebuns' && (
            <group>
              <mesh position={[-0.46, 0.64, -0.05]} material={hairMaterial} castShadow>
                <sphereGeometry args={[0.29, 16, 14]} />
              </mesh>
              <mesh position={[0.46, 0.64, -0.05]} material={hairMaterial} castShadow>
                <sphereGeometry args={[0.29, 16, 14]} />
              </mesh>
            </group>
          )}

          {!av && hairStyle === 'braids' && (
            <group>
              {([-0.56, 0.56] as const).map((bx, i) => (
                <group key={`br-${i}`} ref={i === 0 ? legacyBraidLRef : legacyBraidRRef} position={[bx, -0.08, -0.18]}>
                  {[0, -0.3, -0.6].map((by, j) => (
                    <mesh key={j} position={[0, by, 0]} material={hairMaterial} castShadow>
                      <sphereGeometry args={[0.18 - j * 0.02, 12, 12]} />
                    </mesh>
                  ))}
                  <mesh position={[0, -0.78, 0]}>
                    <sphereGeometry args={[0.09, 10, 10]} />
                    <meshStandardMaterial color="#e87a90" roughness={0.6} />
                  </mesh>
                </group>
              ))}
            </group>
          )}

          {!av && hairStyle === 'curly' && (
            <group>
              {[
                [0, 0.62, -0.06, 0.4],
                [-0.44, 0.48, -0.06, 0.34],
                [0.44, 0.48, -0.06, 0.34],
                [-0.54, 0.08, -0.12, 0.3],
                [0.54, 0.08, -0.12, 0.3],
                [0, 0.25, -0.52, 0.36],
              ].map(([cx, cy, cz, cr], i) => (
                <mesh key={`cp-${i}`} position={[cx, cy, cz]} material={hairMaterial} castShadow>
                  <sphereGeometry args={[cr, 14, 14]} />
                </mesh>
              ))}
            </group>
          )}

          {/* === HEAD_TOP SOCKET (hats, bows, beanie, catears, crowns) === */}
          {headTopItem === 'hardhat' && (
            // Fitted like the cap: rim just above the brows, shell a little roomier than the cap so hair sits inside,
            // a ridge over the crown and a short brim all round (longer at the front).
            <group position={[0, CAP_RIM_Y - 0.02, -0.02]}>
              <mesh scale={[1.12, 1.04, 1.1]} castShadow>
                <sphereGeometry args={[CAP_CROWN_R + 0.04, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.5]} />
                <meshStandardMaterial color={loadout.headTop.color || '#f5b82e'} roughness={0.35} side={THREE.DoubleSide} />
              </mesh>
              <mesh position={[0, (CAP_CROWN_R + 0.04) * 1.04 - 0.05, 0]} scale={[0.16, 0.1, 1.05]}>
                <sphereGeometry args={[CAP_CROWN_R, 16, 10]} />
                <meshStandardMaterial color={loadout.headTop.color || '#f5b82e'} roughness={0.35} />
              </mesh>
              <mesh position={[0, 0.01, 0.06]} scale={[1.1, 1, 1.16]} castShadow>
                <cylinderGeometry args={[CAP_CROWN_R + 0.1, CAP_CROWN_R + 0.12, 0.05, 28]} />
                <meshStandardMaterial color={loadout.headTop.color || '#f5b82e'} roughness={0.35} />
              </mesh>
            </group>
          )}

          {headTopItem === 'beanie' && (
            <group position={[0, 0.22, -0.04]}>
              <mesh scale={[1.14, 1.04, 1.1]} castShadow>
                <sphereGeometry args={[0.57, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.46]} />
                <meshStandardMaterial color={headTopColor} roughness={0.92} />
              </mesh>
              <mesh position={[0, 0.08, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[1.14, 1.1, 1]}>
                <torusGeometry args={[0.56, 0.075, 10, 22]} />
                <meshStandardMaterial color={headTopColor} roughness={0.94} />
              </mesh>
              <mesh position={[0, 0.64, -0.04]} castShadow>
                <sphereGeometry args={[0.16, 14, 12]} />
                <meshStandardMaterial color="#f7f3eb" roughness={0.95} />
              </mesh>
            </group>
          )}

          {headTopItem === 'cap' && (
            // Rim just above the brows (browTopY ≈ 0.18), crown roomy enough that every fringe sits inside it.
            <group position={[0, CAP_RIM_Y, -0.02]}>
              <mesh scale={[1.12, 1.0, 1.1]} castShadow>
                <sphereGeometry args={[CAP_CROWN_R, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.5]} />
                <meshStandardMaterial color={headTopColor} roughness={0.8} side={THREE.DoubleSide} />
              </mesh>
              <mesh position={[0, CAP_CROWN_R, 0]}>
                <sphereGeometry args={[0.055, 10, 8]} />
                <meshStandardMaterial color={headTopColor} roughness={0.8} />
              </mesh>
              {/* Front brim (half disc facing +Z), tipped down */}
              <mesh position={[0, 0.01, 0.52]} rotation={[0.26, 0, 0]} scale={[1, 1, 0.85]} castShadow>
                <cylinderGeometry args={[0.44, 0.44, 0.07, 24, 1, false, -Math.PI / 2, Math.PI]} />
                <meshStandardMaterial color={headTopColor} roughness={0.8} />
              </mesh>
            </group>
          )}

          {headTopItem === 'beret' && (
            <group position={[0.08, 0.62, -0.02]} rotation={[0.1, 0, -0.18]}>
              <mesh castShadow>
                <cylinderGeometry args={[0.66, 0.58, 0.24, 16]} />
                <meshStandardMaterial color={headTopColor === '#ec7f97' ? '#c85a5a' : headTopColor} roughness={0.88} />
              </mesh>
              <mesh position={[0, 0.16, 0]}>
                <cylinderGeometry args={[0.05, 0.05, 0.14, 8]} />
                <meshStandardMaterial color={headTopColor === '#ec7f97' ? '#c85a5a' : headTopColor} roughness={0.88} />
              </mesh>
            </group>
          )}

          {headTopItem === 'bow' && (
            <group
              ref={bowRef}
              position={hairModelShown ? [0.35, 0.62, 0.14] : [0.34, 0.56, 0.16]}
              rotation={[0.18, 0.34, -0.46]}
            >
              <mesh position={[-0.175, 0.03, 0]} rotation={[0, 0, 0.18]} scale={[1.28, 0.88, 0.56]} castShadow>
                <sphereGeometry args={[0.14, 16, 12]} />
                <meshStandardMaterial color={headTopColor} roughness={0.85} />
              </mesh>
              <mesh position={[0.175, 0.03, 0]} rotation={[0, 0, -0.18]} scale={[1.28, 0.88, 0.56]} castShadow>
                <sphereGeometry args={[0.14, 16, 12]} />
                <meshStandardMaterial color={headTopColor} roughness={0.85} />
              </mesh>
              <mesh position={[0, 0.02, 0.015]} scale={[0.82, 1.05, 0.9]} castShadow>
                <sphereGeometry args={[0.075, 14, 12]} />
                <meshStandardMaterial color="#d45573" roughness={0.85} />
              </mesh>
              <mesh position={[-0.075, -0.1, -0.01]} rotation={[0, 0, -0.28]} scale={[1, 1, 0.52]}>
                <capsuleGeometry args={[0.038, 0.11, 8, 10]} />
                <meshStandardMaterial color={headTopColor} roughness={0.85} />
              </mesh>
              <mesh position={[0.075, -0.1, -0.01]} rotation={[0, 0, 0.28]} scale={[1, 1, 0.52]}>
                <capsuleGeometry args={[0.038, 0.11, 8, 10]} />
                <meshStandardMaterial color={headTopColor} roughness={0.85} />
              </mesh>
            </group>
          )}

          {headTopItem === 'sunhat' && (
            <group position={[0, 0.56, 0]}>
              <mesh castShadow>
                <cylinderGeometry args={[1.18, 1.22, 0.08, 22]} />
                <meshStandardMaterial color="#e6c992" roughness={0.88} />
              </mesh>
              <mesh position={[0, 0.22, 0]} castShadow>
                <cylinderGeometry args={[0.55, 0.64, 0.42, 18]} />
                <meshStandardMaterial color="#e6c992" roughness={0.88} />
              </mesh>
              <mesh position={[0, 0.08, 0]}>
                <cylinderGeometry args={[0.65, 0.65, 0.1, 18]} />
                <meshStandardMaterial color={headTopColor} roughness={0.8} />
              </mesh>
            </group>
          )}

          {headTopItem === 'catears' && (
            <group position={[0, 0.58, 0.05]}>
              <mesh position={[-0.36, 0.18, 0]} rotation={[0, 0, 0.22]} castShadow>
                <coneGeometry args={[0.22, 0.42, 4]} />
                <meshStandardMaterial color="#3c2f2f" roughness={0.82} />
              </mesh>
              <mesh position={[0.36, 0.18, 0]} rotation={[0, 0, -0.22]} castShadow>
                <coneGeometry args={[0.22, 0.42, 4]} />
                <meshStandardMaterial color="#3c2f2f" roughness={0.82} />
              </mesh>
              <mesh position={[-0.36, 0.16, 0.08]} rotation={[0, 0, 0.22]}>
                <coneGeometry args={[0.12, 0.26, 4]} />
                <meshStandardMaterial color="#f2a7b8" roughness={0.85} />
              </mesh>
              <mesh position={[0.36, 0.16, 0.08]} rotation={[0, 0, -0.22]}>
                <coneGeometry args={[0.12, 0.26, 4]} />
                <meshStandardMaterial color="#f2a7b8" roughness={0.85} />
              </mesh>
            </group>
          )}

          {headTopItem === 'flowercrown' && (
            <group position={[0, 0.56, 0]}>
              {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
                const a = (i / 8) * Math.PI * 2;
                const colors = ['#f2a7b8', '#f7d58b', '#c7b8d9', '#9fd4a3'];
                return (
                  <mesh key={i} position={[Math.cos(a) * 0.58, 0.05, Math.sin(a) * 0.56]}>
                    <sphereGeometry args={[0.13, 8, 8]} />
                    <meshStandardMaterial color={colors[i % colors.length]} roughness={0.75} />
                  </mesh>
                );
              })}
            </group>
          )}

          {headTopItem === 'crown' && (
            <group position={[0, 0.62, 0]}>
              <mesh castShadow>
                <cylinderGeometry args={[0.52, 0.46, 0.26, 16]} />
                <meshStandardMaterial color="#f0c048" metalness={0.6} roughness={0.3} />
              </mesh>
              {[0, 1, 2, 3, 4, 5].map((i) => {
                const a = (i / 6) * Math.PI * 2;
                return (
                  <mesh key={i} position={[Math.cos(a) * 0.46, 0.22, Math.sin(a) * 0.46]} castShadow>
                    <coneGeometry args={[0.12, 0.28, 4]} />
                    <meshStandardMaterial color="#f5c542" metalness={0.6} roughness={0.3} />
                  </mesh>
                );
              })}
              <mesh position={[0, 0.04, 0.48]}>
                <octahedronGeometry args={[0.1, 0]} />
                <meshStandardMaterial color="#e11d48" emissive="#e11d48" emissiveIntensity={0.45} />
              </mesh>
            </group>
          )}

          {/* === FACE SOCKET (glasses, sunglasses, band-aid — stackable with HEAD_TOP!) === */}
          {(faceItem === 'glasses' || faceItem === 'sunglasses') && (
            <group position={[0, 0.03, COZY_AVATAR_FACE.glassesZ + 0.028]}>
              <mesh position={[-0.21, 0, 0]}>
                <torusGeometry args={[0.145, 0.025, 8, 18]} />
                <meshStandardMaterial color={faceItemColor} metalness={0.4} roughness={0.35} />
              </mesh>
              <mesh position={[0.21, 0, 0]}>
                <torusGeometry args={[0.145, 0.025, 8, 18]} />
                <meshStandardMaterial color={faceItemColor} metalness={0.4} roughness={0.35} />
              </mesh>
              {faceItem === 'sunglasses' && (
                <>
                  <mesh position={[-0.21, 0, 0.005]}>
                    <circleGeometry args={[0.132, 16]} />
                    <meshStandardMaterial color="#1f2937" roughness={0.25} transparent opacity={0.85} />
                  </mesh>
                  <mesh position={[0.21, 0, 0.005]}>
                    <circleGeometry args={[0.132, 16]} />
                    <meshStandardMaterial color="#1f2937" roughness={0.25} transparent opacity={0.85} />
                  </mesh>
                </>
              )}
              <mesh position={[0, 0, 0]}>
                <boxGeometry args={[0.14, 0.025, 0.025]} />
                <meshStandardMaterial color={faceItemColor} metalness={0.4} roughness={0.35} />
              </mesh>
            </group>
          )}

          {faceItem === 'bandaid' && (
            <mesh position={[0, -0.02, COZY_AVATAR_FACE.glassesZ - 0.01]} rotation={[0, 0, 0.14]}>
              <boxGeometry args={[0.24, 0.075, 0.02]} />
              <meshStandardMaterial color="#f5d7b7" roughness={0.9} />
            </mesh>
          )}
        </group>
          </group>
        </group>
      </group>
      </group>
    </group>
  );
};
