import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { CharacterAppearance } from '../../types/character';
import { BuilderTool } from '../../types/architecture';
import type { Pose } from '../../data/interactions';
import { useAvatarTextures } from '../../engine/avatarTextures';
import { COZY_AVATAR_FACE, COZY_AVATAR_HEAD } from '../../engine/avatarFaceLayout';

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
}

const SEATED: Pose[] = ['sit', 'floorsit', 'read'];

/** Target joint angles (radians) for a pose at time t. Arms/legs: negative x = forward/up. */
function poseTargets(
  pose: Pose,
  t: number,
  seated: boolean,
  carryKind: string | null | undefined
): { lLeg: number; rLeg: number; lArm: number; rArm: number; torsoY: number; lean: number; rArmZ: number } {
  const base = { lLeg: 0, rLeg: 0, lArm: -0.1, rArm: -0.1, torsoY: 0, lean: 0, rArmZ: 0 };
  const sitLegs = { lLeg: -1.5, rLeg: -1.5 };
  switch (pose) {
    case 'sit':
      return { ...base, ...sitLegs, lArm: -0.35, rArm: -0.35 };
    case 'floorsit':
      return { ...base, lLeg: -1.55, rLeg: -1.55, lArm: -0.45, rArm: -0.45 };
    case 'read':
      return { ...base, lLeg: -1.55, rLeg: -1.55, lArm: -1.25, rArm: -1.25, lean: 0.12 };
    case 'eat':
      return {
        ...base,
        ...(seated ? sitLegs : {}),
        lArm: -0.45,
        rArm: -2.05 + 0.35 * Math.sin(t * 6),
      };
    case 'lie':
      return { ...base, lArm: -0.05, rArm: -0.05 };
    case 'work':
      return { ...base, lArm: -1.05, rArm: -1.15 + 0.12 * Math.sin(t * 7), lean: 0.12 };
    case 'shower':
      return { ...base, lArm: -2.7 + 0.18 * Math.sin(t * 8), rArm: -2.7 + 0.18 * Math.sin(t * 8 + Math.PI) };
    case 'wash':
      return { ...base, lArm: -1.2 + 0.14 * Math.sin(t * 10), rArm: -1.2 + 0.14 * Math.sin(t * 10 + Math.PI), lean: 0.1 };
    case 'cook':
      return { ...base, lArm: -1.0, rArm: -1.3 + 0.25 * Math.sin(t * 5), lean: 0.08 };
    case 'pet':
      return { ...base, torsoY: -0.45, lean: 0.35, lArm: -0.6, rArm: -1.3 + 0.22 * Math.sin(t * 6) };
    case 'hammer':
      return { ...base, lArm: -1.05, rArm: -2.45 + 1.25 * Math.max(0, Math.sin(t * 9)), lean: 0.12 };
    case 'roll':
      return { ...base, torsoY: -0.45, lean: 0.45, lArm: -1.4 + 0.25 * Math.sin(t * 4), rArm: -1.4 + 0.25 * Math.sin(t * 4) };
    case 'hang':
      return { ...base, lArm: -2.75, rArm: -2.75 + 0.1 * Math.sin(t * 6) };
    case 'trowel':
      return { ...base, lArm: -1.1, rArm: -1.7 + 0.45 * Math.sin(t * 5) };
    case 'prime':
      return { ...base, lArm: -0.6, rArm: -2.0 + 0.65 * Math.sin(t * 3) };
    case 'fold':
      return { ...base, torsoY: -0.45, lean: 0.4, lArm: -1.3 + 0.3 * Math.sin(t * 5), rArm: -1.3 + 0.3 * Math.sin(t * 5 + 0.6) };
    case 'pull':
      // Gripping the chair back and leaning back to slide it out
      return { ...base, lArm: -1.35, rArm: -1.35, lean: -0.12 };
    case 'carry':
      if (carryKind === 'lumber') return { ...base, lArm: -1.0, rArm: -2.85 };
      if (carryKind === 'drywall') return { ...base, lArm: -1.05, rArm: -0.25, rArmZ: 0.12 };
      if (carryKind === 'mud' || carryKind === 'primer') return { ...base, lArm: -0.1, rArm: 0, rArmZ: 0.18 };
      return { ...base, lArm: -1.25, rArm: -1.25 };
    case 'stand':
    default:
      return base;
  }
}

export const CozyAvatar: React.FC<CozyAvatarProps> = ({
  appearance,
  activeTool = 'paintbrush',
  paintColor = '#9db59b',
  animStateRef,
  heldOverride,
  previewSpin = false,
}) => {
  const rootRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const torsoRef = useRef<THREE.Group>(null);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const k = (rate: number) => Math.min(1, dt * rate);

    if (rootRef.current) {
      if (previewSpin) {
        rootRef.current.rotation.y += dt * 0.55;
      } else if (!animStateRef) {
        // Face Close-Up mode in Character Studio: smoothly face the +Z preview camera
        rootRef.current.rotation.y *= Math.max(0, 1 - dt * 10);
      }
    }

    const anim = animStateRef?.current;
    const phase = anim ? anim.walkPhase : 0;
    const moving = anim ? anim.isMoving : false;
    const crouching = anim ? anim.isCrouching : false;
    const swing = anim ? anim.swing : 0;
    const pose: Pose = anim?.pose ?? 'stand';
    const t = state.clock.elapsedTime;

    let lLeg: number;
    let rLeg: number;
    let lArm: number;
    let rArm: number;
    let torsoY: number;
    let lean = 0;
    let rArmZ = 0;

    if (pose === 'stand' || (pose === 'carry' && moving)) {
      // Walking / idle (carrying keeps the arms in the carry pose but legs still walk)
      const legSwing = moving ? Math.sin(phase) * 0.55 : 0;
      const armSwing = moving ? Math.sin(phase) * 0.45 : 0;
      lLeg = legSwing;
      rLeg = -legSwing;
      if (pose === 'carry') {
        const c = poseTargets('carry', t, false, anim?.carryKind);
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
      const p = poseTargets(pose, t, SEATED.includes(pose) || !!anim?.seated, anim?.carryKind);
      lLeg = p.lLeg;
      rLeg = p.rLeg;
      lArm = p.lArm;
      rArm = p.rArm;
      torsoY = p.torsoY;
      lean = p.lean;
      rArmZ = p.rArmZ;
    }

    if (leftLegRef.current) leftLegRef.current.rotation.x += (lLeg - leftLegRef.current.rotation.x) * k(14);
    if (rightLegRef.current) rightLegRef.current.rotation.x += (rLeg - rightLegRef.current.rotation.x) * k(14);
    if (leftArmRef.current) leftArmRef.current.rotation.x += (lArm - leftArmRef.current.rotation.x) * k(14);
    if (rightArmRef.current) {
      rightArmRef.current.rotation.x += (rArm - rightArmRef.current.rotation.x) * k(16);
      rightArmRef.current.rotation.z += (rArmZ - rightArmRef.current.rotation.z) * k(12);
    }
    if (torsoRef.current) {
      torsoRef.current.position.y += (torsoY - torsoRef.current.position.y) * k(12);
      torsoRef.current.rotation.x += (lean - torsoRef.current.rotation.x) * k(10);
    }
  });

  const {
    skinTone,
    eyeColor = '#3b2c22',
    hasBlush = true,
    hasFreckles = false,
    hairStyle,
    hairColor,
    outfitStyle,
    topColor,
    bottomColor,
    shoeColor,
    accessory,
    backItem = 'none',
    hasToolbelt,
  } = appearance;

  const held: HeldOverride = heldOverride ?? activeTool;
  const heldColor = held === 'primer' ? '#f6f4ef' : paintColor;
  const { fabricMap, fabricNormal, skinMap, eyeMap } = useAvatarTextures();
  const fabricNormalScale = useMemo(() => new THREE.Vector2(0.35, 0.35), []);

  return (
    <group ref={rootRef} userData={{ noGlow: true }}>
      <group ref={torsoRef}>
        {/* === LEGS & SHOES === */}
        <group ref={leftLegRef} position={[-0.3, 1.55, 0]}>
          <mesh position={[0, -0.65, 0]} castShadow>
            <boxGeometry args={[0.42, 1.25, 0.44]} />
            <meshStandardMaterial
              color={bottomColor}
              map={fabricMap ?? undefined}
              normalMap={fabricNormal ?? undefined}
              normalScale={fabricNormalScale}
              roughness={0.82}
            />
          </mesh>
          <mesh position={[0, -1.38, 0.08]} castShadow>
            <boxGeometry args={[0.46, 0.3, 0.62]} />
            <meshStandardMaterial color={shoeColor} roughness={0.65} />
          </mesh>
        </group>

        <group ref={rightLegRef} position={[0.3, 1.55, 0]}>
          <mesh position={[0, -0.65, 0]} castShadow>
            <boxGeometry args={[0.42, 1.25, 0.44]} />
            <meshStandardMaterial
              color={bottomColor}
              map={fabricMap ?? undefined}
              normalMap={fabricNormal ?? undefined}
              normalScale={fabricNormalScale}
              roughness={0.82}
            />
          </mesh>
          <mesh position={[0, -1.38, 0.08]} castShadow>
            <boxGeometry args={[0.46, 0.3, 0.62]} />
            <meshStandardMaterial color={shoeColor} roughness={0.65} />
          </mesh>
        </group>

        {/* === TORSO & OUTFIT STYLE === */}
        <mesh position={[0, 2.38, 0]} castShadow>
          <boxGeometry args={[1.08, 1.55, 0.62]} />
          <meshStandardMaterial
            color={topColor}
            map={fabricMap ?? undefined}
            normalMap={fabricNormal ?? undefined}
            normalScale={fabricNormalScale}
            roughness={0.82}
          />
        </mesh>

        {/* Overalls Bib & Straps (centered at z=0 with depth 0.66 so front AND back match!) */}
        {outfitStyle === 'overalls' && (
          <group>
            <mesh position={[0, 2.22, 0]} castShadow>
              <boxGeometry args={[1.11, 1.06, 0.66]} />
              <meshStandardMaterial
                color={bottomColor}
                map={fabricMap ?? undefined}
                normalMap={fabricNormal ?? undefined}
                normalScale={fabricNormalScale}
                roughness={0.84}
              />
            </mesh>
            <mesh position={[-0.32, 2.95, 0]}>
              <boxGeometry args={[0.18, 0.48, 0.67]} />
              <meshStandardMaterial color={bottomColor} map={fabricMap ?? undefined} roughness={0.84} />
            </mesh>
            <mesh position={[0.32, 2.95, 0]}>
              <boxGeometry args={[0.18, 0.48, 0.67]} />
              <meshStandardMaterial color={bottomColor} map={fabricMap ?? undefined} roughness={0.84} />
            </mesh>
            {/* Brass overall buttons */}
            <mesh position={[-0.32, 2.75, 0.35]}>
              <sphereGeometry args={[0.05, 8, 8]} />
              <meshStandardMaterial color="#e6b85c" metalness={0.7} roughness={0.3} />
            </mesh>
            <mesh position={[0.32, 2.75, 0.35]}>
              <sphereGeometry args={[0.05, 8, 8]} />
              <meshStandardMaterial color="#e6b85c" metalness={0.7} roughness={0.3} />
            </mesh>
          </group>
        )}

        {/* Cozy Hoodie Hood & Pocket */}
        {outfitStyle === 'hoodie' && (
          <group>
            <mesh position={[0, 1.98, 0.33]}>
              <boxGeometry args={[0.72, 0.42, 0.1]} />
              <meshStandardMaterial color={topColor} roughness={0.9} />
            </mesh>
            <mesh position={[0, 3.08, -0.25]}>
              <boxGeometry args={[0.85, 0.35, 0.35]} />
              <meshStandardMaterial color={topColor} roughness={0.9} />
            </mesh>
          </group>
        )}

        {/* Boutique Outfit: Cozy Pajamas (collar & pearl buttons) */}
        {outfitStyle === 'pajamas' && (
          <group>
            <mesh position={[0, 3.06, 0.28]}>
              <boxGeometry args={[0.68, 0.18, 0.14]} />
              <meshStandardMaterial color="#faf6f0" roughness={0.85} />
            </mesh>
            {[2.72, 2.38, 2.04].map((by, i) => (
              <mesh key={`pjb-${i}`} position={[0, by, 0.35]}>
                <sphereGeometry args={[0.055, 8, 8]} />
                <meshStandardMaterial color="#faf6f0" roughness={0.5} />
              </mesh>
            ))}
          </group>
        )}

        {/* Boutique Outfit: Sundress & Cardigan */}
        {outfitStyle === 'sundress' && (
          <group>
            {/* Flared pleated skirt */}
            <mesh position={[0, 1.38, 0]} castShadow>
              <cylinderGeometry args={[0.58, 0.92, 1.15, 16]} />
              <meshStandardMaterial color={bottomColor} roughness={0.82} />
            </mesh>
            {/* Waist ribbon */}
            <mesh position={[0, 1.94, 0]}>
              <cylinderGeometry args={[0.59, 0.6, 0.16, 16]} />
              <meshStandardMaterial color="#f5e6d3" roughness={0.7} />
            </mesh>
            {/* Open cardigan side panels */}
            {[-0.36, 0.36].map((cx, i) => (
              <mesh key={`card-${i}`} position={[cx, 2.48, 0.32]}>
                <boxGeometry args={[0.32, 1.18, 0.08]} />
                <meshStandardMaterial color={topColor} roughness={0.9} />
              </mesh>
            ))}
          </group>
        )}

        {/* Boutique Outfit: Glossy Raincoat & Storm Collar */}
        {outfitStyle === 'raincoat' && (
          <group>
            <mesh position={[0, 1.55, 0]} castShadow>
              <cylinderGeometry args={[0.62, 0.82, 1.1, 14]} />
              <meshStandardMaterial color={topColor} roughness={0.25} metalness={0.08} />
            </mesh>
            <mesh position={[0, 3.08, 0]} castShadow>
              <cylinderGeometry args={[0.56, 0.62, 0.24, 14]} />
              <meshStandardMaterial color={topColor} roughness={0.25} />
            </mesh>
            {[2.72, 2.32, 1.92].map((by, i) => (
              <mesh key={`rcb-${i}`} position={[0, by, 0.36]}>
                <sphereGeometry args={[0.06, 8, 8]} />
                <meshStandardMaterial color="#3b4252" roughness={0.4} />
              </mesh>
            ))}
          </group>
        )}

        {/* Boutique Outfit: Tailored Architect Blazer */}
        {outfitStyle === 'blazer' && (
          <group>
            {/* Crisp white inner V-shirt */}
            <mesh position={[0, 2.6, 0.33]}>
              <boxGeometry args={[0.38, 0.92, 0.05]} />
              <meshStandardMaterial color="#ffffff" roughness={0.7} />
            </mesh>
            {/* Gold architect lapel pin */}
            <mesh position={[0.28, 2.75, 0.36]}>
              <sphereGeometry args={[0.06, 8, 8]} />
              <meshStandardMaterial color="#d4a037" metalness={0.8} roughness={0.2} />
            </mesh>
            {/* Structured blazer coat tail */}
            <mesh position={[0, 1.68, 0]} castShadow>
              <boxGeometry args={[1.14, 0.42, 0.66]} />
              <meshStandardMaterial color={topColor} roughness={0.68} />
            </mesh>
          </group>
        )}

        {/* Boutique Outfit: Starlight Evening Gown */}
        {outfitStyle === 'gown' && (
          <group>
            <mesh position={[0, 1.05, 0]} castShadow>
              <cylinderGeometry args={[0.58, 1.18, 1.95, 20]} />
              <meshStandardMaterial color={bottomColor} roughness={0.42} metalness={0.14} />
            </mesh>
            {/* Golden waist sash */}
            <mesh position={[0, 1.96, 0]}>
              <cylinderGeometry args={[0.6, 0.62, 0.18, 18]} />
              <meshStandardMaterial color="#f0c048" metalness={0.75} roughness={0.25} />
            </mesh>
          </group>
        )}

        {/* === BACK SLOT (Tool Pack, Canvas Backpack, Cozy Fairy Wings) === */}
        {backItem === 'backpack' && (
          <group position={[0, 2.38, -0.48]}>
            <mesh castShadow>
              <boxGeometry args={[0.84, 0.98, 0.36]} />
              <meshStandardMaterial color={bottomColor} roughness={0.85} />
            </mesh>
            <mesh position={[0, -0.18, -0.2]} castShadow>
              <boxGeometry args={[0.66, 0.44, 0.14]} />
              <meshStandardMaterial color="#d4a373" roughness={0.82} />
            </mesh>
            <mesh position={[0, 0.12, -0.22]}>
              <boxGeometry args={[0.16, 0.14, 0.06]} />
              <meshStandardMaterial color="#d4a037" metalness={0.75} roughness={0.25} />
            </mesh>
          </group>
        )}

        {backItem === 'toolpack' && (
          <group position={[0, 2.35, -0.45]}>
            <mesh castShadow>
              <boxGeometry args={[0.82, 0.78, 0.32]} />
              <meshStandardMaterial color="#8c5830" roughness={0.78} />
            </mesh>
            <mesh position={[-0.22, 0.48, 0]} rotation={[0, 0, 0.2]}>
              <cylinderGeometry args={[0.04, 0.04, 0.55, 8]} />
              <meshStandardMaterial color="#d4a373" roughness={0.7} />
            </mesh>
            <mesh position={[0.22, 0.45, 0]} rotation={[0, 0, -0.2]}>
              <boxGeometry args={[0.14, 0.55, 0.04]} />
              <meshStandardMaterial color="#f5b82e" roughness={0.5} />
            </mesh>
          </group>
        )}

        {backItem === 'wings' && (
          <group position={[0, 2.55, -0.4]}>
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

        {/* Carpenter's Leather Toolbelt */}
        {hasToolbelt && (
          <group position={[0, 1.72, 0]}>
            <mesh castShadow>
              <boxGeometry args={[1.16, 0.24, 0.7]} />
              <meshStandardMaterial color="#8c5830" roughness={0.75} />
            </mesh>
            <mesh position={[-0.48, -0.1, 0.22]} castShadow>
              <boxGeometry args={[0.32, 0.36, 0.26]} />
              <meshStandardMaterial color="#734522" roughness={0.8} />
            </mesh>
            <mesh position={[0.48, -0.1, 0.22]} castShadow>
              <boxGeometry args={[0.32, 0.36, 0.26]} />
              <meshStandardMaterial color="#734522" roughness={0.8} />
            </mesh>
            <mesh position={[0, 0, 0.36]}>
              <boxGeometry args={[0.24, 0.2, 0.06]} />
              <meshStandardMaterial color="#d4af37" metalness={0.75} roughness={0.25} />
            </mesh>
          </group>
        )}

        {/* === LEFT ARM (holds the book's other side when reading) === */}
        <group ref={leftArmRef} position={[-0.74, 2.95, 0]}>
          <mesh position={[0, -0.52, 0]} castShadow>
            <boxGeometry args={[0.36, 1.15, 0.38]} />
            <meshStandardMaterial color={topColor} roughness={0.8} />
          </mesh>
          <mesh position={[0, -1.16, 0]} castShadow>
            <sphereGeometry args={[0.18, 10, 10]} />
            <meshStandardMaterial color={skinTone} roughness={0.7} />
          </mesh>
        </group>

        {/* === RIGHT ARM + HELD TOOL / ITEM === */}
        <group ref={rightArmRef} position={[0.74, 2.95, 0]}>
          <mesh position={[0, -0.52, 0]} castShadow>
            <boxGeometry args={[0.36, 1.15, 0.38]} />
            <meshStandardMaterial color={topColor} roughness={0.8} />
          </mesh>
          <mesh position={[0, -1.16, 0]} castShadow>
            <sphereGeometry args={[0.18, 10, 10]} />
            <meshStandardMaterial color={skinTone} roughness={0.7} />
          </mesh>

          {/* Item Held in Hand */}
          <group position={[0, -1.18, 0.24]} rotation={[Math.PI * 0.35, 0, 0]}>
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

        {/* === HEAD, FACE & HAIRSTYLE === */}
        <group position={[0, 3.72, 0]}>
          {/* Cozy Rounded Head (with subtle soft skin texture; front face is +Z) */}
          <mesh castShadow>
            <boxGeometry args={[COZY_AVATAR_HEAD.width, COZY_AVATAR_HEAD.height, COZY_AVATAR_HEAD.depth]} />
            <meshStandardMaterial color={skinTone} map={skinMap ?? undefined} roughness={0.68} />
          </mesh>

          {/* Friendly Forward-Facing Eyes (planar +Z CircleGeometry keeps iris & catchlight undistorted!) */}
          <mesh position={COZY_AVATAR_FACE.leftEye} rotation={COZY_AVATAR_FACE.eyeIrisRotation}>
            <circleGeometry args={[0.092, 20]} />
            <meshStandardMaterial color={eyeColor} map={eyeMap ?? undefined} roughness={0.22} />
          </mesh>
          <mesh position={COZY_AVATAR_FACE.rightEye} rotation={COZY_AVATAR_FACE.eyeIrisRotation}>
            <circleGeometry args={[0.092, 20]} />
            <meshStandardMaterial color={eyeColor} map={eyeMap ?? undefined} roughness={0.22} />
          </mesh>
          {hasBlush && (
            <>
              <mesh position={COZY_AVATAR_FACE.leftBlush}>
                <circleGeometry args={[0.095, 16]} />
                <meshStandardMaterial color="#f2a7a7" transparent opacity={0.82} roughness={0.9} />
              </mesh>
              <mesh position={COZY_AVATAR_FACE.rightBlush}>
                <circleGeometry args={[0.095, 16]} />
                <meshStandardMaterial color="#f2a7a7" transparent opacity={0.82} roughness={0.9} />
              </mesh>
            </>
          )}
          {hasFreckles && (
            <>
              {[-0.26, -0.18, 0.18, 0.26].map((fx, i) => (
                <mesh key={`fr-${i}`} position={[fx, -0.04 - (i % 2) * 0.04, COZY_AVATAR_FACE.frecklesZ]}>
                  <circleGeometry args={[0.024, 10]} />
                  <meshStandardMaterial color="#9c6b4e" roughness={0.9} />
                </mesh>
              ))}
            </>
          )}

          {/* Hair Cap (Base for all hairstyles; back hair sits on -Z) */}
          <mesh position={[0, 0.34, -0.04]} castShadow>
            <boxGeometry args={[1.14, 0.45, 1.08]} />
            <meshStandardMaterial color={hairColor} roughness={0.78} />
          </mesh>
          <mesh position={[0, 0.05, COZY_AVATAR_FACE.backHairZ]} castShadow>
            <boxGeometry args={[1.12, 0.95, 0.28]} />
            <meshStandardMaterial color={hairColor} roughness={0.78} />
          </mesh>

          {/* Hairstyle-Specific Sculpted Volumes */}
          {hairStyle === 'ponytail' && (
            <group position={[0, 0.1, COZY_AVATAR_FACE.ponytailZ]}>
              <mesh rotation={[0.35, 0, 0]} castShadow>
                <capsuleGeometry args={[0.22, 0.65, 8, 12]} />
                <meshStandardMaterial color={hairColor} roughness={0.78} />
              </mesh>
            </group>
          )}

          {hairStyle === 'bun' && (
            <mesh position={[0, 0.72, -0.15]} castShadow>
              <sphereGeometry args={[0.36, 14, 14]} />
              <meshStandardMaterial color={hairColor} roughness={0.78} />
            </mesh>
          )}

          {hairStyle === 'bob' && (
            <group>
              <mesh position={[-0.56, -0.08, 0.02]} castShadow>
                <boxGeometry args={[0.2, 0.95, 0.95]} />
                <meshStandardMaterial color={hairColor} roughness={0.78} />
              </mesh>
              <mesh position={[0.56, -0.08, 0.02]} castShadow>
                <boxGeometry args={[0.2, 0.95, 0.95]} />
                <meshStandardMaterial color={hairColor} roughness={0.78} />
              </mesh>
            </group>
          )}

          {hairStyle === 'long' && (
            <group>
              <mesh position={[0, -0.58, -0.46]} castShadow>
                <boxGeometry args={[1.14, 1.2, 0.32]} />
                <meshStandardMaterial color={hairColor} roughness={0.78} />
              </mesh>
              <mesh position={[-0.55, -0.25, -0.05]} castShadow>
                <boxGeometry args={[0.22, 1.35, 0.82]} />
                <meshStandardMaterial color={hairColor} roughness={0.78} />
              </mesh>
              <mesh position={[0.55, -0.25, -0.05]} castShadow>
                <boxGeometry args={[0.22, 1.35, 0.82]} />
                <meshStandardMaterial color={hairColor} roughness={0.78} />
              </mesh>
            </group>
          )}

          {hairStyle === 'spacebuns' && (
            <group>
              <mesh position={[-0.46, 0.66, -0.05]} castShadow>
                <sphereGeometry args={[0.3, 14, 14]} />
                <meshStandardMaterial color={hairColor} roughness={0.78} />
              </mesh>
              <mesh position={[0.46, 0.66, -0.05]} castShadow>
                <sphereGeometry args={[0.3, 14, 14]} />
                <meshStandardMaterial color={hairColor} roughness={0.78} />
              </mesh>
            </group>
          )}

          {hairStyle === 'braids' && (
            <group>
              {[-0.58, 0.58].map((bx, i) => (
                <group key={`br-${i}`} position={[bx, -0.15, -0.2]}>
                  {[0, -0.32, -0.64].map((by, j) => (
                    <mesh key={j} position={[0, by, 0]} castShadow>
                      <sphereGeometry args={[0.19 - j * 0.02, 10, 10]} />
                      <meshStandardMaterial color={hairColor} roughness={0.78} />
                    </mesh>
                  ))}
                  <mesh position={[0, -0.82, 0]}>
                    <sphereGeometry args={[0.09, 8, 8]} />
                    <meshStandardMaterial color="#e87a90" roughness={0.6} />
                  </mesh>
                </group>
              ))}
            </group>
          )}

          {hairStyle === 'curly' && (
            <group>
              {[
                [0, 0.64, -0.08, 0.42],
                [-0.44, 0.48, -0.06, 0.34],
                [0.44, 0.48, -0.06, 0.34],
                [-0.55, 0.08, -0.12, 0.3],
                [0.55, 0.08, -0.12, 0.3],
                [0, 0.25, -0.55, 0.38],
              ].map(([cx, cy, cz, cr], i) => (
                <mesh key={`cp-${i}`} position={[cx, cy, cz]} castShadow>
                  <sphereGeometry args={[cr, 12, 12]} />
                  <meshStandardMaterial color={hairColor} roughness={0.85} />
                </mesh>
              ))}
            </group>
          )}

          {/* === WEARABLE ACCESSORIES === */}
          {accessory === 'hardhat' && (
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

          {accessory === 'beret' && (
            <group position={[0.08, 0.62, -0.02]} rotation={[0.1, 0, -0.18]}>
              <mesh castShadow>
                <cylinderGeometry args={[0.66, 0.58, 0.24, 16]} />
                <meshStandardMaterial color="#c85a5a" roughness={0.88} />
              </mesh>
              <mesh position={[0, 0.16, 0]}>
                <cylinderGeometry args={[0.05, 0.05, 0.14, 8]} />
                <meshStandardMaterial color="#c85a5a" roughness={0.88} />
              </mesh>
            </group>
          )}

          {accessory === 'bow' && (
            <group position={[0.38, 0.58, 0.22]} rotation={[0, 0.2, -0.25]}>
              <mesh position={[-0.18, 0, 0]}>
                <boxGeometry args={[0.26, 0.18, 0.1]} />
                <meshStandardMaterial color="#e87a90" roughness={0.7} />
              </mesh>
              <mesh position={[0.18, 0, 0]}>
                <boxGeometry args={[0.26, 0.18, 0.1]} />
                <meshStandardMaterial color="#e87a90" roughness={0.7} />
              </mesh>
              <mesh>
                <sphereGeometry args={[0.09, 8, 8]} />
                <meshStandardMaterial color="#d65c75" roughness={0.7} />
              </mesh>
            </group>
          )}

          {accessory === 'glasses' && (
            <group position={[0, 0.06, 0.53]}>
              <mesh position={[-0.22, 0, 0]}>
                <torusGeometry args={[0.16, 0.03, 8, 18]} />
                <meshStandardMaterial color="#3c2f2f" metalness={0.5} roughness={0.3} />
              </mesh>
              <mesh position={[0.22, 0, 0]}>
                <torusGeometry args={[0.16, 0.03, 8, 18]} />
                <meshStandardMaterial color="#3c2f2f" metalness={0.5} roughness={0.3} />
              </mesh>
              <mesh position={[0, 0, 0]}>
                <boxGeometry args={[0.14, 0.03, 0.03]} />
                <meshStandardMaterial color="#3c2f2f" metalness={0.5} roughness={0.3} />
              </mesh>
            </group>
          )}

          {accessory === 'sunhat' && (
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
                <meshStandardMaterial color="#e07a6b" roughness={0.7} />
              </mesh>
            </group>
          )}

          {accessory === 'catears' && (
            <group position={[0, 0.58, 0.05]}>
              <mesh position={[-0.36, 0.18, 0]} rotation={[0, 0, 0.22]} castShadow>
                <coneGeometry args={[0.22, 0.42, 4]} />
                <meshStandardMaterial color="#3c2f2f" roughness={0.75} />
              </mesh>
              <mesh position={[0.36, 0.18, 0]} rotation={[0, 0, -0.22]} castShadow>
                <coneGeometry args={[0.22, 0.42, 4]} />
                <meshStandardMaterial color="#3c2f2f" roughness={0.75} />
              </mesh>
              <mesh position={[-0.36, 0.16, 0.08]} rotation={[0, 0, 0.22]}>
                <coneGeometry args={[0.12, 0.26, 4]} />
                <meshStandardMaterial color="#f2a7b8" roughness={0.8} />
              </mesh>
              <mesh position={[0.36, 0.16, 0.08]} rotation={[0, 0, -0.22]}>
                <coneGeometry args={[0.12, 0.26, 4]} />
                <meshStandardMaterial color="#f2a7b8" roughness={0.8} />
              </mesh>
            </group>
          )}

          {accessory === 'flowercrown' && (
            <group position={[0, 0.56, 0]}>
              {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
                const a = (i / 8) * Math.PI * 2;
                const colors = ['#f2a7b8', '#f7d58b', '#c7b8d9', '#9fd4a3'];
                return (
                  <mesh key={i} position={[Math.cos(a) * 0.58, 0.05, Math.sin(a) * 0.56]}>
                    <sphereGeometry args={[0.13, 8, 8]} />
                    <meshStandardMaterial color={colors[i % colors.length]} roughness={0.65} />
                  </mesh>
                );
              })}
            </group>
          )}

          {accessory === 'crown' && (
            <group position={[0, 0.62, 0]}>
              <mesh castShadow>
                <cylinderGeometry args={[0.52, 0.46, 0.26, 16]} />
                <meshStandardMaterial color="#f0c048" metalness={0.85} roughness={0.2} />
              </mesh>
              {[0, 1, 2, 3, 4, 5].map((i) => {
                const a = (i / 6) * Math.PI * 2;
                return (
                  <mesh key={i} position={[Math.cos(a) * 0.46, 0.22, Math.sin(a) * 0.46]} castShadow>
                    <coneGeometry args={[0.12, 0.28, 4]} />
                    <meshStandardMaterial color="#f5c542" metalness={0.85} roughness={0.2} />
                  </mesh>
                );
              })}
              <mesh position={[0, 0.04, 0.48]}>
                <octahedronGeometry args={[0.1, 0]} />
                <meshStandardMaterial color="#e11d48" emissive="#e11d48" emissiveIntensity={0.45} />
              </mesh>
            </group>
          )}
        </group>
      </group>
    </group>
  );
};
