import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { createPortal, useFrame } from '@react-three/fiber';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { AppearanceV2 } from '../../types/appearanceV2';
import type { HairStyleId } from '../../types/character';
import { harmonizeObjectMaterials } from '../../engine/materialHarmonizer';
import {
  getUniversalBodyTexture,
  getUniversalEyeTexture,
} from '../../engine/universalCharacterCompositor';
import { AvatarBackItem, AvatarHeadAccessory } from './AvatarAccessories';
import { Mp3Headphones3D } from './Mp3Headphones3D';
import { useMusicPlayerStore } from '../../store/useMusicPlayerStore';

const gltfLoader = new GLTFLoader();
gltfLoader.setMeshoptDecoder(MeshoptDecoder);

const glbCache = new Map<string, Promise<GLTF | null>>();

function loadCachedGlb(url: string): Promise<GLTF | null> {
  const existing = glbCache.get(url);
  if (existing) return existing;
  const p = new Promise<GLTF | null>((resolve) => {
    gltfLoader.load(
      url,
      (gltf) => resolve(gltf),
      undefined,
      () => resolve(null)
    );
  });
  glbCache.set(url, p);
  return p;
}

/** Pre-warms Universal Base Characters + UAL1_Standard.glb behind the loading screen */
export function prewarmModularAvatarAssets(): void {
  void loadCachedGlb('/packs/universal-characters/Base_Female.glb');
  void loadCachedGlb('/packs/universal-characters/Base_Male.glb');
  void loadCachedGlb('/packs/animations/UAL1_Standard.glb');
}

const HAIR_STYLE_TO_GLB: Record<HairStyleId, string> = {
  none: '',
  ponytail: '/packs/universal-characters/Hair_Long.glb',
  bob: '/packs/universal-characters/Hair_SimpleParted.glb',
  bun: '/packs/universal-characters/Hair_Buns.glb',
  long: '/packs/universal-characters/Hair_Long.glb',
  short: '/packs/universal-characters/Hair_Buzzed.glb',
  spacebuns: '/packs/universal-characters/Hair_Buns.glb',
  braids: '/packs/universal-characters/Hair_Long.glb',
  curly: '/packs/universal-characters/Hair_BuzzedFemale.glb',
};

const SITTING_POSES = new Set(['sit', 'floorsit', 'read']);
const BUSY_POSES = new Set([
  'hammer',
  'roll',
  'hang',
  'trowel',
  'prime',
  'fold',
  'cook',
  'wash',
  'shower',
  'pet',
  'work',
]);

export interface ModularAvatarProps {
  appearance: AppearanceV2;
  targetHeightFt?: number;
  animStateRef?: React.MutableRefObject<{
    isMoving: boolean;
    isRunning?: boolean;
    isJumping?: boolean;
    isCrouching: boolean;
    swing: number;
    pose?: string;
    seated?: boolean;
  }>;
  forcedClip?: string;
  previewSpin?: boolean;
}

/**
 * Phase 3 Shared-Rig Modular Character Renderer:
 * - Uses Quaternius Universal Base Characters (CC0-1.0) with native 65-bone UAL1_Standard.glb animations
 * - Swappable 3D hairstyles & accessories attached to Head/spine_03 sockets
 * - Single composited CanvasTexture for skin tone + blush + freckles + cozy outfit (1 draw call!)
 * - Tinted eye iris CanvasTexture on dedicated MI_Eyes mesh
 */
export const ModularAvatar: React.FC<ModularAvatarProps> = ({
  appearance,
  targetHeightFt,
  animStateRef,
  forcedClip,
  previewSpin = false,
}) => {
  const rootRef = useRef<THREE.Group>(null);
  const cloneRef = useRef<THREE.Object3D | null>(null);
  const origMapsRef = useRef<{ body: THREE.Texture | null; eye: THREE.Texture | null }>({
    body: null,
    eye: null,
  });

  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const actionsRef = useRef<Record<string, THREE.AnimationAction>>({});
  const currentClipRef = useRef<string>('');

  const [sceneObj, setSceneObj] = useState<THREE.Object3D | null>(null);
  const [hairObj, setHairObj] = useState<THREE.Object3D | null>(null);
  const [bones, setBones] = useState<{
    headBone: THREE.Object3D | null;
    torsoBone: THREE.Object3D | null;
  }>({ headBone: null, torsoBone: null });

  const mp3Playing = useMusicPlayerStore((s) => s.isPlaying);
  const mp3SpatialMode = useMusicPlayerStore((s) => s.spatialMode);
  const mp3Customization = useMusicPlayerStore((s) => s.mp3Customization);

  const baseUrl =
    appearance.bodyType === 'regular_male'
      ? '/packs/universal-characters/Base_Male.glb'
      : '/packs/universal-characters/Base_Female.glb';
  const heightFt = targetHeightFt ?? (appearance.bodyType === 'teen' ? 4.85 : 5.25);

  // Load base rig + native 65-bone UAL1_Standard animations
  useEffect(() => {
    let active = true;
    Promise.all([
      loadCachedGlb(baseUrl),
      loadCachedGlb('/packs/animations/UAL1_Standard.glb'),
    ]).then(([baseGltf, ualGltf]) => {
      if (!active || !baseGltf) return;

      const clone = SkeletonUtils.clone(baseGltf.scene);
      harmonizeObjectMaterials(clone, { warmTint: false });

      // Locate Head & spine_03 sockets + snapshot original maps for live compositing
      let headBone: THREE.Object3D | null = null;
      let torsoBone: THREE.Object3D | null = null;
      let origBody: THREE.Texture | null = null;
      let origEye: THREE.Texture | null = null;

      clone.traverse((obj) => {
        if ((obj as THREE.Bone).isBone) {
          if (obj.name === 'Head') headBone = obj;
          if (obj.name === 'spine_03') torsoBone = obj;
        }
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh || !mesh.material) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const clonedMats = mats.map((m) => {
          const c = m.clone() as THREE.MeshStandardMaterial;
          if (c.name.startsWith('MI_Superhero') && c.map && !origBody) origBody = c.map;
          if (c.name === 'MI_Eyes' && c.map && !origEye) origEye = c.map;
          return c;
        });
        mesh.material = Array.isArray(mesh.material) ? clonedMats : clonedMats[0];
      });

      origMapsRef.current = { body: origBody, eye: origEye };
      cloneRef.current = clone;
      setBones({ headBone, torsoBone });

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

      // Attach native 1:1 UAL1_Standard.glb animations (zero bone retargeting needed!)
      const mixer = new THREE.AnimationMixer(clone);
      const actions: Record<string, THREE.AnimationAction> = {};
      for (const clip of ualGltf?.animations ?? []) {
        actions[clip.name] = mixer.clipAction(clip);
      }
      mixerRef.current = mixer;
      actionsRef.current = actions;
      currentClipRef.current = '';

      const startClip = forcedClip ?? 'Idle_Loop';
      const initial = actions[startClip] ?? actions['Idle_Loop'] ?? Object.values(actions)[0];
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
      mixerRef.current?.stopAllAction();
      mixerRef.current = null;
    };
  }, [baseUrl, heightFt, forcedClip]);

  // Load swappable 3D hairstyle GLB whenever hairStyle changes
  const hairUrl = HAIR_STYLE_TO_GLB[appearance.hairStyle] ?? HAIR_STYLE_TO_GLB.long;
  useEffect(() => {
    let active = true;
    loadCachedGlb(hairUrl).then((gltf) => {
      if (!active || !gltf) return;
      const hClone = gltf.scene.clone(true);
      harmonizeObjectMaterials(hClone, { warmTint: false });
      hClone.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh || !mesh.material) return;
        const m = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material).clone() as THREE.MeshStandardMaterial;
        m.color.set(appearance.hairColor);
        m.roughness = 0.72;
        m.needsUpdate = true;
        mesh.material = m;
      });
      setHairObj(hClone);
    });
    return () => {
      active = false;
    };
  }, [hairUrl]);

  // Live re-tint hair, eyebrows, eyes, and composited body/face/outfit texture (zero geometry rebuild!)
  useEffect(() => {
    if (hairObj) {
      hairObj.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh || !mesh.material) return;
        const m = mesh.material as THREE.MeshStandardMaterial;
        if (m.color) {
          m.color.set(appearance.hairColor);
          m.needsUpdate = true;
        }
      });
    }

    if (!cloneRef.current) return;
    const eyeTex = getUniversalEyeTexture(
      origMapsRef.current.eye,
      appearance.face.eyeColor,
      appearance.face.eyeStyle
    );
    const bodyTex = getUniversalBodyTexture(origMapsRef.current.body, appearance);

    cloneRef.current.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        if (std.name.startsWith('MI_Hair')) {
          std.color.set(appearance.hairColor);
          std.needsUpdate = true;
        } else if (std.name === 'MI_Eyes' && eyeTex) {
          std.map = eyeTex;
          std.color.set('#ffffff');
          std.roughness = 0.18;
          std.needsUpdate = true;
        } else if (std.name.startsWith('MI_Superhero') && bodyTex) {
          std.map = bodyTex;
          std.color.set('#ffffff');
          std.needsUpdate = true;
        }
      }
    });
  }, [
    sceneObj,
    hairObj,
    appearance.bodyType,
    appearance.skinTone,
    appearance.hairColor,
    appearance.face.eyeColor,
    appearance.face.eyeStyle,
    appearance.face.hasBlush,
    appearance.face.hasFreckles,
    appearance.outfit.topId,
    appearance.outfit.primaryColor,
    appearance.outfit.secondaryColor,
    appearance.outfit.accentColor,
  ]);

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.05);
    mixerRef.current?.update(dt);

    if (rootRef.current) {
      if (previewSpin) {
        rootRef.current.rotation.y += dt * 0.55;
      } else if (forcedClip) {
        rootRef.current.rotation.y *= Math.max(0, 1 - dt * 10);
      }
    }

    if (rootRef.current && !previewSpin && !forcedClip) {
      const mp3 = useMusicPlayerStore.getState();
      const stCheck = animStateRef?.current;
      const grooving =
        mp3.isPlaying && mp3.spatialMode === 'headphones' && !stCheck?.isMoving && !stCheck?.seated;
      const targetBob = grooving ? Math.abs(Math.sin(clock.elapsedTime * 3.6)) * 0.14 : 0;
      const targetSway = grooving ? Math.sin(clock.elapsedTime * 3.6) * 0.045 : 0;
      rootRef.current.position.y += (targetBob - rootRef.current.position.y) * Math.min(1, dt * 10);
      rootRef.current.rotation.z += (targetSway - rootRef.current.rotation.z) * Math.min(1, dt * 10);
    }

    if (forcedClip || !animStateRef?.current) return;
    const st = animStateRef.current;
    const pose = st.pose ?? 'stand';

    let desired = 'Idle_Loop';
    if (SITTING_POSES.has(pose) || ((pose === 'eat' || pose === 'sit') && st.seated)) {
      desired = actionsRef.current['Sitting_Idle_Loop'] ? 'Sitting_Idle_Loop' : 'Idle_Loop';
    } else if (BUSY_POSES.has(pose)) {
      desired = actionsRef.current['Fixing_Kneeling'] ? 'Fixing_Kneeling' : 'Interact';
    } else if (st.isJumping) {
      desired = actionsRef.current['Jump_Loop'] ? 'Jump_Loop' : 'Jump_Start';
    } else if (st.isCrouching) {
      desired = st.isMoving ? 'Crouch_Fwd_Loop' : 'Crouch_Idle_Loop';
    } else if (st.isMoving) {
      desired = st.isRunning ? 'Jog_Fwd_Loop' : 'Walk_Loop';
    }

    if (desired !== currentClipRef.current) {
      const actions = actionsRef.current;
      const next = actions[desired] ?? actions['Jog_Fwd_Loop'] ?? actions['Idle_Loop'];
      const prev = actions[currentClipRef.current];
      if (next) {
        if (prev && prev !== next) prev.fadeOut(0.18);
        next.reset().fadeIn(0.18).play();
        currentClipRef.current = desired;
      }
    }
  });

  const wearingHeadphones = useMemo(
    () => !forcedClip && mp3Playing && mp3SpatialMode === 'headphones',
    [forcedClip, mp3Playing, mp3SpatialMode]
  );

  if (!sceneObj) return null;

  return (
    <group ref={rootRef} userData={{ noGlow: true }}>
      <primitive object={sceneObj} />
      {hairObj &&
        bones.headBone &&
        createPortal(
          <group position={[0, 0.02, 0]}>
            <primitive object={hairObj} />
          </group>,
          bones.headBone
        )}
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
      {bones.headBone &&
        appearance.accessory &&
        appearance.accessory !== 'none' &&
        createPortal(
          <group position={[0, 0.12, 0.01]} scale={0.22}>
            <AvatarHeadAccessory accessory={appearance.accessory} />
          </group>,
          bones.headBone
        )}
      {bones.torsoBone &&
        appearance.backItem &&
        appearance.backItem !== 'none' &&
        createPortal(
          <group position={[0, 0.08, -0.14]} scale={0.18}>
            <AvatarBackItem
              backItem={appearance.backItem}
              accentColor={appearance.outfit.secondaryColor}
            />
          </group>,
          bones.torsoBone
        )}
    </group>
  );
};
