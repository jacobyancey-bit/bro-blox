import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { createPortal, useFrame } from '@react-three/fiber';
import { GLTFLoader, GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { harmonizeObjectMaterials } from '../../engine/materialHarmonizer';
import {
  applyAppearanceToGltfScene,
  findSkeletonBones,
} from '../../engine/characterPackCustomizer';
import { loadRetargetedUalClipsForCharacter } from '../../engine/animationRetargeter';
import type { CharacterAppearance } from '../../types/character';
import { AvatarBackItem, AvatarHeadAccessory } from './AvatarAccessories';
import { Mp3Headphones3D } from './Mp3Headphones3D';
import { useMusicPlayerStore } from '../../store/useMusicPlayerStore';
import { useAvatarTextures } from '../../engine/avatarTextures';
import {
  computePackFaceOverlayLayout,
  type PackFaceOverlayLayout,
} from '../../engine/avatarFaceLayout';

const loader = new GLTFLoader();
const rawGltfCache = new Map<string, Promise<GLTF | null>>();

function loadCharacterGltf(url: string): Promise<GLTF | null> {
  const existing = rawGltfCache.get(url);
  if (existing) return existing;
  const p = new Promise<GLTF | null>((resolve) => {
    loader.load(
      url,
      (gltf) => resolve(gltf),
      undefined,
      () => resolve(null)
    );
  });
  rawGltfCache.set(url, p);
  return p;
}

export type CharacterAnimState =
  | 'Idle'
  | 'Walk'
  | 'Run'
  | 'Jump'
  | 'SitDown'
  | 'Victory'
  | 'Crouch_Idle_Loop'
  | 'Crouch_Fwd_Loop'
  | 'Driving_Loop'
  | 'Fixing_Kneeling'
  | 'Sitting_Idle_Loop'
  | 'Dance_Loop';

/** Life-system poses that play the pack's SitDown clip (and hold the last frame) */
const SITTING_POSES = new Set(['sit', 'floorsit', 'read']);
/** Busy poses that play the pack's Victory clip if it has one (cheerful "working" motion) */
const BUSY_POSES = new Set(['hammer', 'roll', 'hang', 'trowel', 'prime', 'fold', 'cook', 'wash', 'shower', 'pet', 'work']);

interface AnimatedPackAvatarProps {
  modelId: string;
  targetHeightFt?: number;
  /** Optional player appearance for live material recoloring + bone-attached 3D accessories */
  appearance?: CharacterAppearance;
  animStateRef?: React.MutableRefObject<{
    isMoving: boolean;
    isRunning?: boolean;
    isJumping?: boolean;
    isCrouching: boolean;
    swing: number;
    pose?: string;
    seated?: boolean;
  }>;
  /** Fixed clip name for NPCs, driving seat, or Character Creator preview */
  forcedClip?: CharacterAnimState;
  previewSpin?: boolean;
}

/**
 * Renders any rigged & animated .gltf character from /packs/characters/,
 * harmonized to our cozy PBR art direction with smooth Idle/Walk/Run/Jump crossfading,
 * real-time custom material colors, and bone-attached headwear & backpacks!
 */
export const AnimatedPackAvatar: React.FC<AnimatedPackAvatarProps> = ({
  modelId,
  targetHeightFt,
  appearance,
  animStateRef,
  forcedClip,
  previewSpin = false,
}) => {
  const rootRef = useRef<THREE.Group>(null);
  const cloneRef = useRef<THREE.Object3D | null>(null);
  const appearanceRef = useRef<CharacterAppearance | undefined>(appearance);
  appearanceRef.current = appearance;

  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const actionsRef = useRef<Record<string, THREE.AnimationAction>>({});
  const currentClipRef = useRef<string>('');
  const [sceneObj, setSceneObj] = useState<THREE.Object3D | null>(null);
  const [bones, setBones] = useState<{
    headBone: THREE.Object3D | null;
    torsoBone: THREE.Object3D | null;
  }>({ headBone: null, torsoBone: null });
  const [faceLayout, setFaceLayout] = useState<PackFaceOverlayLayout | null>(null);

  const mp3Playing = useMusicPlayerStore((s) => s.isPlaying);
  const mp3SpatialMode = useMusicPlayerStore((s) => s.spatialMode);
  const mp3Customization = useMusicPlayerStore((s) => s.mp3Customization);
  const { eyeMap } = useAvatarTextures();

  const heightFt = targetHeightFt ?? (modelId === 'Pug' ? 2.4 : 5.2);

  useEffect(() => {
    let active = true;
    const url = `/packs/characters/${modelId}.gltf`;

    loadCharacterGltf(url).then((gltf) => {
      if (!active || !gltf) return;

      const clone = SkeletonUtils.clone(gltf.scene);
      harmonizeObjectMaterials(clone, { warmTint: true });
      if (appearanceRef.current) {
        applyAppearanceToGltfScene(clone, appearanceRef.current, modelId);
      }
      cloneRef.current = clone;
      const foundBones = findSkeletonBones(clone);
      setBones(foundBones);

      // Auto-scale to real-world feet with feet planted at y = 0
      const box = new THREE.Box3().setFromObject(clone);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      const scale = heightFt / Math.max(size.y, 0.001);
      const wrapper = new THREE.Group();
      clone.scale.setScalar(scale);
      clone.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
      wrapper.add(clone);

      // Measure real Face primitive bounds in Head-bone local space after scaling
      setFaceLayout(
        foundBones.headBone && modelId !== 'Pug'
          ? computePackFaceOverlayLayout(wrapper, foundBones.headBone)
          : null
      );

      // Build independent skeletal AnimationMixer
      const mixer = new THREE.AnimationMixer(clone);
      const actions: Record<string, THREE.AnimationAction> = {};
      for (const clip of gltf.animations) {
        actions[clip.name] = mixer.clipAction(clip);
      }
      // Sitting down plays once and holds the seated frame
      if (actions['SitDown']) {
        actions['SitDown'].setLoop(THREE.LoopOnce, 1);
        actions['SitDown'].clampWhenFinished = true;
      }

      // Enrich humanoid rigs with retargeted Universal Animation Library clips (Crouch, Drive, Fixing, Dance)
      if (modelId !== 'Pug') {
        void loadRetargetedUalClipsForCharacter(clone).then((extraClips) => {
          if (!active || mixerRef.current !== mixer) return;
          for (const clip of extraClips) {
            if (!actionsRef.current[clip.name]) {
              actionsRef.current[clip.name] = mixer.clipAction(clip);
            }
          }
          if (forcedClip && actionsRef.current[forcedClip] && currentClipRef.current !== forcedClip) {
            const prev = actionsRef.current[currentClipRef.current];
            const next = actionsRef.current[forcedClip];
            if (prev && prev !== next) prev.fadeOut(0.18);
            next.reset().fadeIn(0.18).play();
            currentClipRef.current = forcedClip;
          }
        });
      }

      mixerRef.current = mixer;
      actionsRef.current = actions;
      currentClipRef.current = '';

      const startClip = forcedClip ?? 'Idle';
      const initial = actions[startClip] ?? actions['Idle'] ?? Object.values(actions)[0];
      if (initial) {
        initial.reset().play();
        currentClipRef.current = startClip;
      }

      setSceneObj(wrapper);
    });

    return () => {
      active = false;
      cloneRef.current = null;
      setBones({ headBone: null, torsoBone: null });
      setFaceLayout(null);
      mixerRef.current?.stopAllAction();
      mixerRef.current = null;
    };
  }, [modelId, heightFt, forcedClip]);

  // Live material recoloring whenever the player changes skin, hair, top, bottom, or accent color
  useEffect(() => {
    if (!cloneRef.current || !appearance) return;
    applyAppearanceToGltfScene(cloneRef.current, appearance, modelId);
  }, [
    modelId,
    sceneObj,
    appearance?.skinTone,
    appearance?.hairColor,
    appearance?.topColor,
    appearance?.bottomColor,
    appearance?.shoeColor,
  ]);

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.05);
    mixerRef.current?.update(dt);

    if (rootRef.current) {
      if (previewSpin) {
        rootRef.current.rotation.y += dt * 0.55;
      } else if (forcedClip) {
        // Face Close-Up in Character Studio: smoothly face the +Z preview camera
        rootRef.current.rotation.y *= Math.max(0, 1 - dt * 10);
      }
    }

    // Subtle rhythmic headphone groove when listening to Pocket MP3 on foot
    if (rootRef.current && !previewSpin && !forcedClip) {
      const mp3 = useMusicPlayerStore.getState();
      const stCheck = animStateRef?.current;
      const grooving = mp3.isPlaying && mp3.spatialMode === 'headphones' && !stCheck?.isMoving && !stCheck?.seated;
      const targetBob = grooving ? Math.abs(Math.sin(clock.elapsedTime * 3.6)) * 0.14 : 0;
      const targetSway = grooving ? Math.sin(clock.elapsedTime * 3.6) * 0.045 : 0;
      rootRef.current.position.y += (targetBob - rootRef.current.position.y) * Math.min(1, dt * 10);
      rootRef.current.rotation.z += (targetSway - rootRef.current.rotation.z) * Math.min(1, dt * 10);
    }

    if (forcedClip || !animStateRef?.current) return;
    const st = animStateRef.current;
    const pose = st.pose ?? 'stand';

    let desired: CharacterAnimState = 'Idle';
    if (SITTING_POSES.has(pose) || ((pose === 'eat' || pose === 'sit') && st.seated)) {
      desired = actionsRef.current['Sitting_Idle_Loop'] ? 'Sitting_Idle_Loop' : 'SitDown';
    } else if (BUSY_POSES.has(pose)) {
      desired = actionsRef.current['Fixing_Kneeling']
        ? 'Fixing_Kneeling'
        : actionsRef.current['Victory']
        ? 'Victory'
        : 'Idle';
    } else if (st.isJumping) {
      desired = 'Jump';
    } else if (st.isCrouching) {
      desired = st.isMoving
        ? actionsRef.current['Crouch_Fwd_Loop']
          ? 'Crouch_Fwd_Loop'
          : 'Walk'
        : actionsRef.current['Crouch_Idle_Loop']
        ? 'Crouch_Idle_Loop'
        : 'Idle';
    } else if (st.isMoving) {
      desired = st.isRunning ? 'Run' : 'Walk';
    }

    if (desired !== currentClipRef.current) {
      const actions = actionsRef.current;
      const nextAction = actions[desired] ?? actions['Walk'] ?? actions['Idle'];
      const prevAction = actions[currentClipRef.current];
      if (nextAction) {
        if (prevAction && prevAction !== nextAction) {
          prevAction.fadeOut(0.18);
        }
        nextAction.reset().fadeIn(0.18).play();
        currentClipRef.current = desired;
      }
    }
  });

  if (!sceneObj) return null;

  const showWearables = Boolean(appearance) && modelId !== 'Pug';
  const wearingHeadphones = showWearables && !forcedClip && mp3Playing && mp3SpatialMode === 'headphones';

  return (
    <group ref={rootRef} userData={{ noGlow: true }}>
      <primitive object={sceneObj} />
      {wearingHeadphones &&
        bones.headBone &&
        createPortal(
          <Mp3Headphones3D
            style={mp3Customization.headphoneStyle}
            color={mp3Customization.headphoneColor}
            animateBeat={true}
          />,
          bones.headBone
        )}
      {/* Live customizable Face overlay (eye color iris, rosy blush, freckles) derived from real Face mesh bounds */}
      {showWearables &&
        bones.headBone &&
        faceLayout &&
        appearance &&
        createPortal(
          <group name="pack-avatar-face-overlay" userData={{ noGlow: true }}>
            <mesh position={faceLayout.leftEye} rotation={faceLayout.eyeIrisRotation} renderOrder={5}>
              <circleGeometry args={[faceLayout.eyeRadius, 20]} />
              <meshStandardMaterial
                color={appearance.eyeColor}
                map={eyeMap ?? undefined}
                roughness={0.22}
                depthWrite={false}
                polygonOffset
                polygonOffsetFactor={-4}
                polygonOffsetUnits={-4}
              />
            </mesh>
            <mesh position={faceLayout.rightEye} rotation={faceLayout.eyeIrisRotation} renderOrder={5}>
              <circleGeometry args={[faceLayout.eyeRadius, 20]} />
              <meshStandardMaterial
                color={appearance.eyeColor}
                map={eyeMap ?? undefined}
                roughness={0.22}
                depthWrite={false}
                polygonOffset
                polygonOffsetFactor={-4}
                polygonOffsetUnits={-4}
              />
            </mesh>
            {appearance.hasBlush && (
              <>
                <mesh position={faceLayout.leftBlush} renderOrder={5}>
                  <circleGeometry args={[faceLayout.blushRadius, 16]} />
                  <meshStandardMaterial
                    color="#f2a7a7"
                    transparent
                    opacity={0.82}
                    roughness={0.9}
                    depthWrite={false}
                    polygonOffset
                    polygonOffsetFactor={-4}
                    polygonOffsetUnits={-4}
                  />
                </mesh>
                <mesh position={faceLayout.rightBlush} renderOrder={5}>
                  <circleGeometry args={[faceLayout.blushRadius, 16]} />
                  <meshStandardMaterial
                    color="#f2a7a7"
                    transparent
                    opacity={0.82}
                    roughness={0.9}
                    depthWrite={false}
                    polygonOffset
                    polygonOffsetFactor={-4}
                    polygonOffsetUnits={-4}
                  />
                </mesh>
              </>
            )}
            {appearance.hasFreckles &&
              faceLayout.freckleXs.map((fx, i) => (
                <mesh
                  key={`pk-fr-${i}`}
                  position={[fx, faceLayout.frecklesY - (i % 2) * 0.025, faceLayout.frecklesZ]}
                  renderOrder={5}
                >
                  <circleGeometry args={[faceLayout.freckleRadius, 10]} />
                  <meshStandardMaterial
                    color="#9c6b4e"
                    roughness={0.9}
                    depthWrite={false}
                    polygonOffset
                    polygonOffsetFactor={-4}
                    polygonOffsetUnits={-4}
                  />
                </mesh>
              ))}
          </group>,
          bones.headBone
        )}
      {showWearables &&
        bones.headBone &&
        appearance?.accessory &&
        appearance.accessory !== 'none' &&
        createPortal(
          <group position={[0, 0.54, 0.04]} scale={0.82}>
            <AvatarHeadAccessory accessory={appearance.accessory} />
          </group>,
          bones.headBone
        )}
      {showWearables &&
        bones.torsoBone &&
        appearance?.backItem &&
        appearance.backItem !== 'none' &&
        createPortal(
          <group position={[0, 0.22, -0.28]} scale={0.56}>
            <AvatarBackItem
              backItem={appearance.backItem}
              accentColor={appearance.bottomColor}
            />
          </group>,
          bones.torsoBone
        )}
    </group>
  );
};
