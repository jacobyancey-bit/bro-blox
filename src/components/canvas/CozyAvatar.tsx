import React, { useMemo, useRef } from 'react';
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
  gamePoseTargets,
  studioPoseTargets,
} from '../../engine/avatarPoseRig';
import {
  AVATAR_LAYER_OFFSET,
  AVATAR_SOCKETS,
  resolveModularLoadout,
} from '../../engine/avatarSockets';
import {
  SHAWL_DEPTH,
  SHAWL_PANEL,
  VEST_SHAPE,
  getShawlDrapeGeometry,
  shawlPanelProfile,
  vestProfile,
} from '../../engine/fashionLayerShapes';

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
    swing: number;
    pose?: Pose;
    /** Material / item being carried (changes how the arms hold it) */
    carryKind?: string | null;
    /** True while the avatar is sitting on a seat (bends the legs for eat/sit poses) */
    seated?: boolean;
  }>;
  /** Replaces the hand-held tool (e.g. hammer while framing, book while reading) */
  heldOverride?: HeldOverride;
  /** Slow turntable spin when rendered inside the Character Creator preview */
  previewSpin?: boolean;
  /** Dress-to-Impress inspired live runway pose in Character Studio */
  studioPose?: StudioPoseId;
  /** Dev gallery / snapshots: freeze the animation clock at this time and snap joints to their targets */
  frozenTime?: number;
}

const SEATED: Pose[] = ['sit', 'floorsit', 'read'];
const thighSpan = capsuleSpan(LEG_MESH.thighCylTop, LEG_MESH.thighCylBottom);
const shinSpan = capsuleSpan(LEG_MESH.shinCylTop, LEG_MESH.shinCylBottom);

export const CozyAvatar: React.FC<CozyAvatarProps> = ({
  appearance,
  activeTool = 'paintbrush',
  paintColor = '#9db59b',
  animStateRef,
  heldOverride,
  previewSpin = false,
  studioPose = 'idle',
  frozenTime,
}) => {
  const rootRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const torsoRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const ponytailRef = useRef<THREE.Group>(null);
  const bowRef = useRef<THREE.Group>(null);
  const leftShinRef = useRef<THREE.Group>(null);
  const rightShinRef = useRef<THREE.Group>(null);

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
    const t = frozen ? frozenTime : state.clock.elapsedTime;

    let lLeg: number;
    let rLeg: number;
    let lArm: number;
    let rArm: number;
    let torsoY: number;
    let lean = 0;
    let lArmZ = 0;
    let rArmZ = 0;
    let lKnee = 0;
    let rKnee = 0;

    if (!animStateRef && studioPose !== 'idle') {
      // Dress-to-Impress studio poses: joint targets live in avatarPoseRig (numerically tested)
      const p = studioPoseTargets(studioPose, t);
      lLeg = p.lLeg;
      rLeg = p.rLeg;
      lArm = p.lArm;
      rArm = p.rArm;
      lArmZ = p.lArmZ;
      rArmZ = p.rArmZ;
      torsoY = p.torsoY;
      lean = p.lean;
      lKnee = p.lKnee;
      rKnee = p.rKnee;
    } else if (pose === 'stand' || (pose === 'carry' && moving)) {
      // Walking / idle (carrying keeps the arms in the carry pose but legs still walk)
      const legSwing = moving ? Math.sin(phase) * 0.55 : 0;
      const armSwing = moving ? Math.sin(phase) * 0.45 : 0;
      lLeg = legSwing;
      rLeg = -legSwing;
      if (pose === 'carry') {
        const c = gamePoseTargets('carry', t, false, anim?.carryKind);
        lArm = c.lArm;
        rArm = c.rArm;
        rArmZ = c.rArmZ;
      } else {
        lArm = -armSwing;
        // Right arm holds tool forward slightly, plus swings when painting/hammering
        rArm = -0.35 + armSwing * 0.4 - swing * 0.65;
      }
      torsoY = crouching ? -0.45 : 0;
    } else {
      const p = gamePoseTargets(pose, t, SEATED.includes(pose) || !!anim?.seated, anim?.carryKind);
      lLeg = p.lLeg;
      rLeg = p.rLeg;
      lArm = p.lArm;
      rArm = p.rArm;
      torsoY = p.torsoY;
      lean = p.lean;
      lArmZ = p.lArmZ;
      rArmZ = p.rArmZ;
      lKnee = p.lKnee;
      rKnee = p.rKnee;
    }

    if (leftLegRef.current) leftLegRef.current.rotation.x += (lLeg - leftLegRef.current.rotation.x) * k(14);
    if (rightLegRef.current) rightLegRef.current.rotation.x += (rLeg - rightLegRef.current.rotation.x) * k(14);
    if (leftShinRef.current) leftShinRef.current.rotation.x += (lKnee - leftShinRef.current.rotation.x) * k(14);
    if (rightShinRef.current) rightShinRef.current.rotation.x += (rKnee - rightShinRef.current.rotation.x) * k(14);
    if (leftArmRef.current) {
      leftArmRef.current.rotation.x += (lArm - leftArmRef.current.rotation.x) * k(14);
      leftArmRef.current.rotation.z += (lArmZ - leftArmRef.current.rotation.z) * k(12);
    }
    if (rightArmRef.current) {
      rightArmRef.current.rotation.x += (rArm - rightArmRef.current.rotation.x) * k(16);
      rightArmRef.current.rotation.z += (rArmZ - rightArmRef.current.rotation.z) * k(12);
    }
    if (torsoRef.current) {
      const idleStand = pose === 'stand' && !moving && !crouching && !jumping;
      const breathWave = idleStand && !frozen ? Math.sin(t * 2.2) : 0;
      const idleBreath = breathWave * 0.015;
      const walkBounce = moving && pose === 'stand' && !jumping ? Math.abs(Math.sin(phase)) * 0.045 : 0;
      const targetY = torsoY + idleBreath + walkBounce;
      torsoRef.current.position.y += (targetY - torsoRef.current.position.y) * k(12);
      torsoRef.current.rotation.x += (lean - torsoRef.current.rotation.x) * k(10);
      // Subtle Nintendo-style idle breathing squash-and-stretch
      const targetScaleY = 1 + breathWave * 0.016;
      const targetScaleXZ = 1 - breathWave * 0.009;
      torsoRef.current.scale.x += (targetScaleXZ - torsoRef.current.scale.x) * k(10);
      torsoRef.current.scale.y += (targetScaleY - torsoRef.current.scale.y) * k(10);
      torsoRef.current.scale.z += (targetScaleXZ - torsoRef.current.scale.z) * k(10);
    }
    if (headRef.current) {
      const targetHeadZ = pose === 'stand' && !moving && !jumping ? Math.sin(t * 1.4) * 0.025 : 0;
      headRef.current.rotation.z += (targetHeadZ - headRef.current.rotation.z) * k(8);
    }
    if (ponytailRef.current) {
      // Spring/sine bounce on the ponytail while walking, jumping, or gently swaying at idle
      const targetPonyX = jumping
        ? 0.28 + Math.sin(t * 9) * 0.06
        : moving
        ? Math.abs(Math.sin(phase - 0.45)) * (running ? 0.28 : 0.18)
        : Math.sin(t * 1.9) * 0.025;
      const targetPonyZ = jumping
        ? Math.sin(t * 5) * 0.04
        : moving
        ? Math.sin(phase - 0.35) * (running ? 0.14 : 0.09)
        : Math.sin(t * 1.3) * 0.018;
      ponytailRef.current.rotation.x += (targetPonyX - ponytailRef.current.rotation.x) * k(12);
      ponytailRef.current.rotation.z += (targetPonyZ - ponytailRef.current.rotation.z) * k(12);
    }
    if (bowRef.current) {
      const targetBowX =
        0.18 +
        (jumping
          ? 0.14
          : moving
          ? Math.abs(Math.sin(phase - 0.3)) * (running ? 0.09 : 0.055)
          : Math.sin(t * 2.1) * 0.015);
      const targetBowZ =
        -0.46 +
        (jumping
          ? Math.sin(t * 8) * 0.06
          : moving
          ? Math.sin(phase - 0.25) * (running ? 0.08 : 0.05)
          : Math.sin(t * 1.5) * 0.015);
      bowRef.current.rotation.x += (targetBowX - bowRef.current.rotation.x) * k(12);
      bowRef.current.rotation.z += (targetBowZ - bowRef.current.rotation.z) * k(12);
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
  const sleeveColor =
    outerItem === 'hoodie' || outerItem === 'blazer' || outerItem === 'raincoat' ? outerColor : topColor;
  const D = AVATAR_RIG_DIMENSIONS;
  const shinBaseY = D.hipY - D.thighLength; // 1.20 ft above ground
  const soleCenterY = -(shinBaseY - 0.185 * 0.34); // places sole bottom at exact y = 0.000 ft

  const held: HeldOverride = heldOverride ?? activeTool;
  const heldColor = held === 'primer' ? '#f6f4ef' : paintColor;
  const { fabricMap, fabricNormal, skinMap } = useAvatarTextures();
  const fabricNormalScale = useMemo(() => new THREE.Vector2(0.35, 0.35), []);
  const vestGeometryProfile = useMemo(() => vestProfile(), []);
  const shawlPanelGeometryProfile = useMemo(() => shawlPanelProfile(), []);

  // Optional Dress-to-Impress clothing fabric pattern texture (stripes, polka, plaid, stars, hearts)
  const patternMap = useMemo(
    () => getFashionPatternTexture(fabricPattern, bottomColor),
    [fabricPattern, bottomColor]
  );
  const activeTopMap = patternMap ?? fabricMap ?? undefined;

  // Layered 2D face texture composited onto a seamless transparent curved spherical face patch
  const faceTexture = useMemo(
    () =>
      getCompositedFaceTexture(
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

  return (
    <group ref={rootRef} userData={{ noGlow: true }}>
      <group ref={torsoRef}>
        {/* === BOTTOM & SHOES SOCKETS (preteen legs grounded at exact y = 0.000 ft) === */}
        {([
          ['l', AVATAR_RIG.hipL[0], leftLegRef, leftShinRef],
          ['r', AVATAR_RIG.hipR[0], rightLegRef, rightShinRef],
        ] as const).map(([side, hx, legRef, shinRef]) => {
          const lowerLegColor = bottomItem === 'shorts' ? '#e8e2d8' : bottomColor;
          return (
            <group key={`leg-${side}`} ref={legRef} position={[hx, AVATAR_RIG.hipL[1], 0]}>
              {/* Thigh: cylinder ends exactly at the knee pivot (no crease when straight) */}
              <mesh position={[0, thighSpan.centerY, 0]} castShadow>
                <capsuleGeometry args={[LEG_MESH.radius, thighSpan.length, 10, 16]} />
                <meshStandardMaterial
                  color={bottomColor}
                  map={fabricMap ?? undefined}
                  normalMap={fabricNormal ?? undefined}
                  normalScale={fabricNormalScale}
                  roughness={0.9}
                />
              </mesh>
              <group ref={shinRef} position={[0, -AVATAR_RIG.thighLength, 0]}>
                {/* Shin: cylinder starts exactly at the knee pivot, ends inside the ankle cuff */}
                <mesh position={[0, shinSpan.centerY, 0]} castShadow>
                  <capsuleGeometry
                    args={[bottomItem === 'joggers' ? LEG_MESH.radius * 0.94 : LEG_MESH.radius, shinSpan.length, 10, 16]}
                  />
                  <meshStandardMaterial
                    color={lowerLegColor}
                    map={fabricMap ?? undefined}
                    normalMap={fabricNormal ?? undefined}
                    normalScale={fabricNormalScale}
                    roughness={0.9}
                  />
                </mesh>
                {/* Ankle cuff (jeans cuff or jogger rib) */}
                {bottomItem !== 'shorts' && (
                  <mesh position={[0, soleCenterY + 0.21, 0]}>
                    <cylinderGeometry
                      args={[
                        bottomItem === 'joggers' ? LEG_MESH.radius * 0.92 : LEG_MESH.radius + 0.012,
                        bottomItem === 'joggers' ? LEG_MESH.radius * 0.86 : LEG_MESH.radius + 0.008,
                        0.1,
                        16,
                      ]}
                    />
                    <meshStandardMaterial color={bottomColor} map={fabricMap ?? undefined} roughness={0.92} />
                  </mesh>
                )}
                {/* SHOES socket: sneakers, boots, or loafers — sole bottom sits at exact y = 0.000 ft */}
                {shoeItem === 'boots' && (
                  <mesh position={[0, soleCenterY + 0.24, 0.01]} castShadow>
                    <cylinderGeometry args={[0.235, 0.225, 0.36, 16]} />
                    <meshStandardMaterial color={shoeColor} roughness={0.82} />
                  </mesh>
                )}
                <mesh
                  position={[0, soleCenterY + (shoeItem === 'loafers' ? 0.08 : 0.095), 0.08]}
                  rotation={[Math.PI / 2, 0, 0]}
                  scale={[shoeItem === 'loafers' ? 1.02 : 1.08, 1.0, shoeItem === 'loafers' ? 0.64 : 0.76]}
                  castShadow
                >
                  <capsuleGeometry args={[0.185, 0.24, 10, 16]} />
                  <meshStandardMaterial color={shoeColor} roughness={shoeItem === 'loafers' ? 0.68 : 0.78} />
                </mesh>
                <mesh
                  position={[0, soleCenterY, 0.08]}
                  rotation={[Math.PI / 2, 0, 0]}
                  scale={[1.14, 1.0, 0.34]}
                  castShadow
                >
                  <capsuleGeometry args={[0.185, 0.26, 8, 14]} />
                  <meshStandardMaterial color={shoeItem === 'boots' ? '#3f352e' : '#f5f0e6'} roughness={0.88} />
                </mesh>
              </group>
            </group>
          );
        })}

        {/* === TORSO_INNER SOCKET (t-shirt, crewneck, sweater, pajamas) === */}
        <mesh
          position={AVATAR_SOCKETS.TORSO_INNER.position}
          scale={[D.torsoScaleX, 1.0, D.torsoScaleZ]}
          castShadow
        >
          <capsuleGeometry args={[D.torsoRadius + AVATAR_LAYER_OFFSET.TORSO_INNER, D.torsoCylLength, 12, 20]} />
          <meshStandardMaterial
            color={topColor}
            map={activeTopMap}
            normalMap={fabricNormal ?? undefined}
            normalScale={fabricNormalScale}
            roughness={0.9}
          />
        </mesh>
        {/* Cozy crewneck / sweater collar ring */}
        <mesh position={[0, D.collarY, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.23, topItem === 'sweater' ? 0.072 : 0.056, 10, 20]} />
          <meshStandardMaterial color={topColor} map={fabricMap ?? undefined} roughness={0.92} />
        </mesh>
        {topItem === 'sweater' && (
          <mesh position={[0, D.waistY - 0.14, 0]} scale={[D.torsoScaleX, 1.0, D.torsoScaleZ]}>
            <cylinderGeometry args={[D.torsoRadius + 0.025, D.torsoRadius + 0.03, 0.16, 20]} />
            <meshStandardMaterial color={topColor} map={fabricMap ?? undefined} roughness={0.94} />
          </mesh>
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

        {/* === BOTTOM SKIRT / GOWN OVERLAYS (BOTTOM radial layer) === */}
        {bottomItem === 'skirt' && (
          <group position={[0, D.hipY, 0]}>
            <mesh position={[0, -0.34, 0]} castShadow>
              <cylinderGeometry args={[0.48, 0.88, 1.06, 24]} />
              <meshStandardMaterial color={bottomColor} map={fabricMap ?? undefined} roughness={0.88} />
            </mesh>
            <mesh position={[0, 0.18, 0]}>
              <cylinderGeometry args={[0.49, 0.5, 0.13, 22]} />
              <meshStandardMaterial color="#f5e6d3" roughness={0.82} />
            </mesh>
          </group>
        )}
        {bottomItem === 'gown_skirt' && (
          <group position={[0, D.hipY, 0]}>
            <mesh position={[0, -0.82, 0]} castShadow>
              <cylinderGeometry args={[0.48, 1.12, 1.94, 24]} />
              <meshStandardMaterial color={bottomColor} map={patternMap ?? undefined} roughness={0.55} metalness={0.12} />
            </mesh>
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
            <mesh position={[0, D.torsoCenterY - 0.18, 0]} scale={[D.torsoScaleX + 0.06, 1.0, D.torsoScaleZ + 0.08]} castShadow>
              <cylinderGeometry args={[D.torsoRadius + 0.02, D.torsoRadius + 0.06, 0.96, 22]} />
              <meshStandardMaterial
                color={outerColor}
                map={fabricMap ?? undefined}
                normalMap={fabricNormal ?? undefined}
                normalScale={fabricNormalScale}
                roughness={0.9}
              />
            </mesh>
            {/* Rounded denim hip seat so the crotch reads smoothly in denim */}
            <mesh position={[0, D.hipY + 0.08, 0]} scale={[D.torsoScaleX + 0.05, 0.46, D.torsoScaleZ + 0.07]} castShadow>
              <sphereGeometry args={[D.torsoRadius + 0.055, 18, 12]} />
              <meshStandardMaterial color={outerColor} map={fabricMap ?? undefined} roughness={0.9} />
            </mesh>
            {/* Smooth flush front & back bib (wraps outside shirt with zero corner poke-through) */}
            <mesh position={[0, D.torsoCenterY + 0.34, 0]} scale={[D.torsoScaleX + 0.06, 1.0, D.torsoScaleZ + 0.085]} castShadow>
              <cylinderGeometry args={[D.torsoRadius - 0.01, D.torsoRadius + 0.02, 0.32, 24]} />
              <meshStandardMaterial color={outerColor} map={fabricMap ?? undefined} roughness={0.9} />
            </mesh>
            {/* Rounded shoulder straps hugging the shirt cleanly into the bib */}
            {[-0.24, 0.24].map((sx, i) => (
              <mesh key={`strap-${i}`} position={[sx, D.collarY - 0.14, 0]} scale={[1, 1, 1.72]}>
                <torusGeometry args={[0.185, 0.048, 10, 18]} />
                <meshStandardMaterial color={outerColor} map={fabricMap ?? undefined} roughness={0.9} />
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
            <mesh position={[0, D.torsoCenterY - 0.04, 0]} scale={[D.torsoScaleX + 0.05, 1.0, D.torsoScaleZ + 0.07]} castShadow>
              <capsuleGeometry args={[D.torsoRadius + AVATAR_LAYER_OFFSET.TORSO_OUTER, D.torsoCylLength + 0.06, 12, 20]} />
              <meshStandardMaterial color={outerColor} map={fabricMap ?? undefined} roughness={0.92} />
            </mesh>
            {/* Flat, torso-hugging kangaroo pocket */}
            <mesh
              position={[0, D.waistY + 0.14, (D.torsoRadius + 0.04) * (D.torsoScaleZ + 0.07) - 0.01]}
              rotation={[0, 0, Math.PI / 2]}
              scale={[1.0, 1.0, 0.36]}
            >
              <capsuleGeometry args={[0.145, 0.36, 8, 12]} />
              <meshStandardMaterial color={outerColor} map={fabricMap ?? undefined} roughness={0.92} />
            </mesh>
            {/* Puffed hood resting on back of shoulders */}
            <mesh position={[0, D.collarY - 0.04, -0.26]} scale={[1.12, 0.68, 0.9]}>
              <sphereGeometry args={[0.35, 16, 12]} />
              <meshStandardMaterial color={outerColor} map={fabricMap ?? undefined} roughness={0.92} />
            </mesh>
            {/* Cozy white hoodie drawstrings (hidden when a NECK accessory is equipped so they never clip) */}
            {neckItem === 'none' &&
              [-0.11, 0.11].map((dx, i) => (
                <mesh key={`hs-${i}`} position={[dx, D.collarY - 0.24, (D.torsoRadius + 0.04) * (D.torsoScaleZ + 0.07)]}>
                  <capsuleGeometry args={[0.018, 0.26, 6, 8]} />
                  <meshStandardMaterial color="#f7f3eb" roughness={0.88} />
                </mesh>
              ))}
          </group>
        )}

        {outerItem === 'raincoat' && (
          <group>
            <mesh position={[0, D.torsoCenterY - 0.34, 0]} castShadow>
              <cylinderGeometry args={[0.52, 0.78, 1.38, 20]} />
              <meshStandardMaterial color={outerColor} roughness={0.32} metalness={0.06} />
            </mesh>
            <mesh position={[0, D.collarY, 0]} castShadow>
              <cylinderGeometry args={[0.38, 0.48, 0.22, 18]} />
              <meshStandardMaterial color={outerColor} roughness={0.32} />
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
            <mesh position={[0, D.torsoCenterY - 0.02, 0]} scale={[D.torsoScaleX + 0.05, 1.0, D.torsoScaleZ + 0.06]} castShadow>
              <capsuleGeometry args={[D.torsoRadius + AVATAR_LAYER_OFFSET.TORSO_OUTER, D.torsoCylLength + 0.04, 12, 20]} />
              <meshStandardMaterial color={outerColor} map={fabricMap ?? undefined} roughness={0.82} />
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
            {/* Structured rounded blazer hem */}
            <mesh position={[0, D.waistY - 0.14, 0]} scale={[D.torsoScaleX + 0.06, 1, D.torsoScaleZ + 0.07]} castShadow>
              <cylinderGeometry args={[0.48, 0.52, 0.42, 20]} />
              <meshStandardMaterial color={outerColor} map={fabricMap ?? undefined} roughness={0.82} />
            </mesh>
          </group>
        )}

        {outerItem === 'capelet' && (
          <group>
            <mesh position={[0, D.collarY - 0.26, -0.02]} castShadow>
              <cylinderGeometry args={[0.32, 0.84, 0.64, 22]} />
              <meshStandardMaterial color={outerColor} map={patternMap ?? fabricMap ?? undefined} roughness={0.85} />
            </mesh>
            <mesh position={[0, D.collarY - 0.04, 0.35]}>
              <sphereGeometry args={[0.07, 10, 10]} />
              <meshStandardMaterial color="#f0c048" metalness={0.5} roughness={0.35} />
            </mesh>
          </group>
        )}

        {outerItem === 'apron' && (
          <group>
            <mesh position={[0, D.waistY + 0.04, 0]} scale={[D.torsoScaleX + 0.08, 1, D.torsoScaleZ + 0.1]}>
              <cylinderGeometry args={[0.48, 0.48, 0.11, 20]} />
              <meshStandardMaterial color="#fffaf2" roughness={0.88} />
            </mesh>
            <mesh position={[0, D.waistY - 0.36, 0.1]} castShadow>
              <cylinderGeometry args={[0.45, 0.64, 0.78, 18, 1, false, -Math.PI * 0.42, Math.PI * 0.84]} />
              <meshStandardMaterial color="#fffaf2" map={fabricMap ?? undefined} roughness={0.88} />
            </mesh>
            <mesh position={[0, D.waistY - 0.3, 0.54]}>
              <boxGeometry args={[0.3, 0.22, 0.04]} />
              <meshStandardMaterial color={outerColor} roughness={0.88} />
            </mesh>
          </group>
        )}

        {outerItem === 'vest' && (
          <group>
            <mesh scale={[D.torsoScaleX, 1, D.torsoScaleZ]} castShadow>
              <latheGeometry
                args={[
                  vestGeometryProfile,
                  28,
                  VEST_SHAPE.frontOpening,
                  Math.PI * 2 - VEST_SHAPE.frontOpening * 2,
                ]}
              />
              <meshStandardMaterial
                color={outerColor}
                map={fabricMap ?? undefined}
                roughness={0.84}
                side={THREE.DoubleSide}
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
            <mesh scale={[1, 1, SHAWL_DEPTH]} castShadow>
              <primitive object={getShawlDrapeGeometry()} attach="geometry" />
              <meshStandardMaterial
                color={outerColor}
                emissive={outerColor}
                emissiveIntensity={0.12}
                roughness={0.55}
                metalness={0.1}
                side={THREE.DoubleSide}
              />
            </mesh>
            {[-1, 1].map((side) => (
              <mesh key={`shawl-panel-${side}`} scale={[D.torsoScaleX, 1, D.torsoScaleZ]} castShadow>
                <latheGeometry
                  args={[
                    shawlPanelGeometryProfile,
                    10,
                    side > 0 ? SHAWL_PANEL.phiInner : -SHAWL_PANEL.phiOuter,
                    SHAWL_PANEL.phiOuter - SHAWL_PANEL.phiInner,
                  ]}
                />
                <meshStandardMaterial
                  color={outerColor}
                  emissive={outerColor}
                  emissiveIntensity={0.12}
                  roughness={0.55}
                  metalness={0.1}
                  side={THREE.DoubleSide}
                />
              </mesh>
            ))}
          </group>
        )}

        {/* === NECK SOCKET (scarf, bowtie, necklace) === */}
        {neckItem === 'scarf' && (
          <group position={AVATAR_SOCKETS.NECK.position}>
            <mesh rotation={[Math.PI / 2, 0, 0]} scale={[1.06, 1.04, 1]} castShadow>
              <torusGeometry args={[0.28, 0.13, 14, 24]} />
              <meshStandardMaterial color={neckColor} map={fabricMap ?? undefined} roughness={0.92} />
            </mesh>
            <mesh position={[0.15, -0.1, 0.39]} scale={[1.1, 0.9, 0.8]} castShadow>
              <sphereGeometry args={[0.12, 14, 12]} />
              <meshStandardMaterial color={neckColor} map={fabricMap ?? undefined} roughness={0.92} />
            </mesh>
            {(
              [
                [0.09, -0.4, 0.44, 0.1, 0.36],
                [0.25, -0.34, 0.42, -0.2, 0.26],
              ] as const
            ).map(([tx, ty, tz, rz, len], i) => (
              <group key={`scarf-tail-${i}`} position={[tx, ty, tz]} rotation={[0.12, 0, rz]}>
                <mesh scale={[1, 1, 0.45]} castShadow>
                  <capsuleGeometry args={[0.09, len, 8, 12]} />
                  <meshStandardMaterial color={neckColor} map={fabricMap ?? undefined} roughness={0.92} />
                </mesh>
                {[-0.055, 0, 0.055].map((fx) => (
                  <mesh key={fx} position={[fx, -len / 2 - 0.11, 0]}>
                    <cylinderGeometry args={[0.016, 0.016, 0.08, 6]} />
                    <meshStandardMaterial color={neckColor} roughness={0.95} />
                  </mesh>
                ))}
              </group>
            ))}
          </group>
        )}

        {neckItem === 'bowtie' && (
          <group position={[0, D.collarY - 0.04, 0.34]}>
            <mesh position={[-0.12, 0, 0]} rotation={[0, 0, 0.16]} scale={[1.2, 0.78, 0.55]} castShadow>
              <sphereGeometry args={[0.09, 12, 10]} />
              <meshStandardMaterial color={neckColor} roughness={0.85} />
            </mesh>
            <mesh position={[0.12, 0, 0]} rotation={[0, 0, -0.16]} scale={[1.2, 0.78, 0.55]} castShadow>
              <sphereGeometry args={[0.09, 12, 10]} />
              <meshStandardMaterial color={neckColor} roughness={0.85} />
            </mesh>
            <mesh scale={[0.8, 0.9, 0.8]}>
              <sphereGeometry args={[0.055, 10, 10]} />
              <meshStandardMaterial color={neckColor} roughness={0.85} />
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

        {/* === LEFT ARM (seamless puffed short sleeve + tapered lower sleeve + soft rounded mitten) === */}
        <group ref={leftArmRef} position={AVATAR_RIG.shoulderL}>
          <mesh position={[0.02, -0.06, 0]} scale={[1.05, 1.14, 1.05]} castShadow>
            <sphereGeometry args={[AVATAR_RIG.shoulderRadius, 16, 14]} />
            <meshStandardMaterial
              color={sleeveColor}
              map={activeTopMap}
              normalMap={fabricNormal ?? undefined}
              normalScale={fabricNormalScale}
              roughness={0.9}
            />
          </mesh>
          <mesh position={[0, -0.24, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.148, 0.038, 10, 18]} />
            <meshStandardMaterial color={sleeveColor} map={activeTopMap} roughness={0.92} />
          </mesh>
          <mesh position={[0, -0.56, 0]} castShadow>
            <capsuleGeometry args={[AVATAR_RIG.sleeveRadius, 0.84, 10, 14]} />
            <meshStandardMaterial
              color={sleeveColor}
              map={activeTopMap}
              normalMap={fabricNormal ?? undefined}
              normalScale={fabricNormalScale}
              roughness={0.9}
            />
          </mesh>
          <group>
            <mesh position={[0, -1.04, 0]}>
              <cylinderGeometry args={[0.148, 0.14, 0.09, 14]} />
              <meshStandardMaterial color={sleeveColor} map={activeTopMap} roughness={0.92} />
            </mesh>
            <mesh position={[0, -AVATAR_RIG.armLength, 0]} scale={[1.0, 1.04, 1.0]} castShadow>
              <sphereGeometry args={[AVATAR_RIG.handRadius, 14, 12]} />
              <meshStandardMaterial color={skinTone} map={skinMap ?? undefined} roughness={0.78} />
            </mesh>
          </group>
        </group>

        {/* === RIGHT ARM + HELD TOOL / ITEM === */}
        <group ref={rightArmRef} position={AVATAR_RIG.shoulderR}>
          <mesh position={[-0.02, -0.06, 0]} scale={[1.05, 1.14, 1.05]} castShadow>
            <sphereGeometry args={[AVATAR_RIG.shoulderRadius, 16, 14]} />
            <meshStandardMaterial
              color={sleeveColor}
              map={activeTopMap}
              normalMap={fabricNormal ?? undefined}
              normalScale={fabricNormalScale}
              roughness={0.9}
            />
          </mesh>
          <mesh position={[0, -0.24, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.148, 0.038, 10, 18]} />
            <meshStandardMaterial color={sleeveColor} map={activeTopMap} roughness={0.92} />
          </mesh>
          <mesh position={[0, -0.56, 0]} castShadow>
            <capsuleGeometry args={[AVATAR_RIG.sleeveRadius, 0.84, 10, 14]} />
            <meshStandardMaterial
              color={sleeveColor}
              map={activeTopMap}
              normalMap={fabricNormal ?? undefined}
              normalScale={fabricNormalScale}
              roughness={0.9}
            />
          </mesh>
          <group>
            <mesh position={[0, -1.04, 0]}>
              <cylinderGeometry args={[0.148, 0.14, 0.09, 14]} />
              <meshStandardMaterial color={sleeveColor} map={activeTopMap} roughness={0.92} />
            </mesh>
            <mesh position={[0, -AVATAR_RIG.armLength, 0]} scale={[1.0, 1.04, 1.0]} castShadow>
              <sphereGeometry args={[AVATAR_RIG.handRadius, 14, 12]} />
              <meshStandardMaterial color={skinTone} map={skinMap ?? undefined} roughness={0.78} />
            </mesh>

            {/* Item Held in Hand */}
            <group position={[0, -(AVATAR_RIG.armLength + 0.08), 0.22]} rotation={[Math.PI * 0.35, 0, 0]}>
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

        {/* === HEAD, 2D LAYERED FACE & SCULPTED HAIRSTYLE (Animal Crossing chibi scale) === */}
        <group ref={headRef} position={AVATAR_RIG.head.center} scale={AVATAR_HEAD_SCALE}>
          {/* Cozy Smooth Rounded Head Sphere (softly widened Nintendo / vinyl-toy proportions; front face is +Z) */}
          <mesh scale={[1.06, 0.98, 1.0]} castShadow>
            <sphereGeometry args={[COZY_AVATAR_HEAD.radius, 24, 20]} />
            <meshStandardMaterial color={skinTone} map={skinMap ?? undefined} roughness={0.78} />
          </mesh>
          {/* Cute Rounded Side Ears */}
          <mesh position={[-0.55, -0.02, -0.02]} scale={[0.55, 0.85, 0.65]}>
            <sphereGeometry args={[0.15, 12, 10]} />
            <meshStandardMaterial color={skinTone} map={skinMap ?? undefined} roughness={0.78} />
          </mesh>
          <mesh position={[0.55, -0.02, -0.02]} scale={[0.55, 0.85, 0.65]}>
            <sphereGeometry args={[0.15, 12, 10]} />
            <meshStandardMaterial color={skinTone} map={skinMap ?? undefined} roughness={0.78} />
          </mesh>

          {/* Seamless Curved 2D Layered Face Patch (+Z, zero floating 3D eyes/blush/freckles) */}
          {faceTexture && (
            <mesh scale={[1.06, COZY_AVATAR_HEAD.scaleY, 1.0]}>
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
                map={faceTexture}
                transparent
                alphaTest={0.02}
                depthWrite={false}
                roughness={0.72}
                polygonOffset
                polygonOffsetFactor={-1}
              />
            </mesh>
          )}

          {/* Unified seamless hair dome: front crown (+Z) and full back shell (-Z) share the exact same center, scale & radius so there is zero horizontal back seam */}
          <mesh position={[0, 0.04, -0.05]} scale={[1.11, 1.03, 1.06]} castShadow>
            <sphereGeometry args={[0.562, 28, 20, 0, Math.PI, 0, Math.PI * 0.42]} />
            <meshStandardMaterial color={hairColor} roughness={0.86} />
          </mesh>
          <mesh position={[0, 0.04, -0.05]} scale={[1.11, 1.03, 1.06]} castShadow>
            <sphereGeometry args={[0.562, 28, 22, Math.PI, Math.PI, 0, Math.PI * 0.86]} />
            <meshStandardMaterial color={hairColor} roughness={0.86} />
          </mesh>
          {/* Per-Hairstyle Unique Front Bangs / Fringe Silhouette (verified above browTopY) */}
          {(COZY_HAIRSTYLE_BANGS[hairStyle] ?? COZY_HAIRSTYLE_BANGS.ponytail).map((bang, idx) => (
            <mesh
              key={`bang-${hairStyle}-${idx}`}
              position={bang.position}
              rotation={bang.rotation}
              scale={bang.scale}
              castShadow
            >
              <sphereGeometry args={[bang.radius, 12, 10]} />
              <meshStandardMaterial color={hairColor} roughness={0.86} />
            </mesh>
          ))}

          {/* Hairstyle-Specific Smooth Sculpted Volumes */}
          {hairStyle === 'short' && (
            <group>
              {/* Playful sporty quiff & spiky crown tufts visible head-on */}
              <mesh position={[-0.18, 0.62, 0.14]} rotation={[0.25, 0, 0.32]} castShadow>
                <coneGeometry args={[0.17, 0.38, 10]} />
                <meshStandardMaterial color={hairColor} roughness={0.78} />
              </mesh>
              <mesh position={[0.04, 0.66, 0.18]} rotation={[0.32, 0, -0.16]} castShadow>
                <coneGeometry args={[0.19, 0.42, 10]} />
                <meshStandardMaterial color={hairColor} roughness={0.78} />
              </mesh>
              <mesh position={[0.25, 0.6, 0.12]} rotation={[0.22, 0, -0.42]} castShadow>
                <coneGeometry args={[0.16, 0.36, 10]} />
                <meshStandardMaterial color={hairColor} roughness={0.78} />
              </mesh>
            </group>
          )}

          {hairStyle === 'ponytail' && (
            <group ref={ponytailRef} position={[0, 0.18, -0.58]}>
              {/* Rounded pink scrunchie ring right at the root where the ponytail exits the back hair dome */}
              <mesh position={[0, -0.01, -0.05]} rotation={[0.42, 0, 0]} castShadow>
                <torusGeometry args={[0.195, 0.068, 12, 18]} />
                <meshStandardMaterial color="#ec7f97" roughness={0.85} />
              </mesh>
              {/* Soft, fuller teardrop ponytail silhouette rooted inside the scrunchie */}
              <mesh position={[0, -0.19, -0.16]} rotation={[0.42, 0, 0]} scale={[1.06, 1.0, 1.04]} castShadow>
                <capsuleGeometry args={[0.215, 0.4, 12, 16]} />
                <meshStandardMaterial color={hairColor} roughness={0.86} />
              </mesh>
              <mesh position={[0, -0.44, -0.27]} scale={[1.04, 1.14, 0.98]} castShadow>
                <sphereGeometry args={[0.195, 14, 12]} />
                <meshStandardMaterial color={hairColor} roughness={0.86} />
              </mesh>
            </group>
          )}

          {hairStyle === 'bun' && (
            <group position={[0, 0.72, -0.12]}>
              <mesh castShadow>
                <sphereGeometry args={[0.33, 16, 14]} />
                <meshStandardMaterial color={hairColor} roughness={0.78} />
              </mesh>
              <mesh position={[0, -0.18, 0]} rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[0.22, 0.045, 8, 16]} />
                <meshStandardMaterial color="#e87a90" roughness={0.6} />
              </mesh>
            </group>
          )}

          {hairStyle === 'bob' && (
            <group>
              {[-0.52, 0.52].map((sx, i) => (
                <mesh key={`bob-${i}`} position={[sx, -0.1, 0.0]} rotation={[0, 0, sx < 0 ? 0.08 : -0.08]} castShadow>
                  <capsuleGeometry args={[0.2, 0.55, 10, 14]} />
                  <meshStandardMaterial color={hairColor} roughness={0.78} />
                </mesh>
              ))}
              <mesh position={[0, -0.22, -0.44]} scale={[1.15, 0.75, 0.6]} castShadow>
                <sphereGeometry args={[0.45, 16, 12]} />
                <meshStandardMaterial color={hairColor} roughness={0.78} />
              </mesh>
            </group>
          )}

          {hairStyle === 'long' && (
            <group>
              <mesh position={[0, -0.48, -0.44]} scale={[1.15, 1.0, 0.55]} castShadow>
                <capsuleGeometry args={[0.45, 0.65, 10, 16]} />
                <meshStandardMaterial color={hairColor} roughness={0.78} />
              </mesh>
              {[-0.51, 0.51].map((sx, i) => (
                <mesh key={`lng-${i}`} position={[sx, -0.34, -0.06]} castShadow>
                  <capsuleGeometry args={[0.19, 0.95, 10, 14]} />
                  <meshStandardMaterial color={hairColor} roughness={0.78} />
                </mesh>
              ))}
            </group>
          )}

          {hairStyle === 'spacebuns' && (
            <group>
              <mesh position={[-0.46, 0.64, -0.05]} castShadow>
                <sphereGeometry args={[0.29, 16, 14]} />
                <meshStandardMaterial color={hairColor} roughness={0.78} />
              </mesh>
              <mesh position={[0.46, 0.64, -0.05]} castShadow>
                <sphereGeometry args={[0.29, 16, 14]} />
                <meshStandardMaterial color={hairColor} roughness={0.78} />
              </mesh>
            </group>
          )}

          {hairStyle === 'braids' && (
            <group>
              {[-0.55, 0.55].map((bx, i) => (
                <group key={`br-${i}`} position={[bx, -0.12, -0.18]}>
                  {[0, -0.3, -0.6].map((by, j) => (
                    <mesh key={j} position={[0, by, 0]} castShadow>
                      <sphereGeometry args={[0.18 - j * 0.02, 12, 12]} />
                      <meshStandardMaterial color={hairColor} roughness={0.78} />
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

          {hairStyle === 'curly' && (
            <group>
              {[
                [0, 0.62, -0.06, 0.4],
                [-0.44, 0.48, -0.06, 0.34],
                [0.44, 0.48, -0.06, 0.34],
                [-0.54, 0.08, -0.12, 0.3],
                [0.54, 0.08, -0.12, 0.3],
                [0, 0.25, -0.52, 0.36],
              ].map(([cx, cy, cz, cr], i) => (
                <mesh key={`cp-${i}`} position={[cx, cy, cz]} castShadow>
                  <sphereGeometry args={[cr, 14, 14]} />
                  <meshStandardMaterial color={hairColor} roughness={0.85} />
                </mesh>
              ))}
            </group>
          )}

          {/* === HEAD_TOP SOCKET (hats, bows, beanie, catears, crowns) === */}
          {headTopItem === 'hardhat' && (
            <group position={[0, 0.56, 0]}>
              <mesh castShadow>
                <sphereGeometry args={[0.64, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
                <meshStandardMaterial color="#f5b82e" roughness={0.35} />
              </mesh>
              <mesh position={[0, 0.02, 0.14]} castShadow>
                <cylinderGeometry args={[0.72, 0.72, 0.08, 18]} />
                <meshStandardMaterial color="#f5b82e" roughness={0.35} />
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
            <group ref={bowRef} position={[0.34, 0.56, 0.16]} rotation={[0.18, 0.34, -0.46]}>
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
  );
};
