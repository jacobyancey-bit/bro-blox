import * as THREE from 'three';
import { GLTFLoader, GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

/**
 * Maps Unreal/Quaternius 2024+ Universal Animation Library (UAL1_Standard.glb)
 * bone names to the 2019 Ultimate Animated Character Pack skeleton bone names.
 */
export const UAL1_TO_CHARACTER_PACK_BONE_MAP: Record<string, string> = {
  pelvis: 'Hips',
  spine_01: 'Abdomen',
  spine_02: 'Torso',
  spine_03: 'Torso',
  neck_01: 'Neck',
  Head: 'Head',
  clavicle_l: 'Shoulder.L',
  clavicle_r: 'Shoulder.R',
  upperarm_l: 'UpperArm.L',
  upperarm_r: 'UpperArm.R',
  lowerarm_l: 'LowerArm.L',
  lowerarm_r: 'LowerArm.R',
  hand_l: 'Fist.L',
  hand_r: 'Fist.R',
  thigh_l: 'UpperLeg.L',
  thigh_r: 'UpperLeg.R',
  calf_l: 'LowerLeg.L',
  calf_r: 'LowerLeg.R',
  foot_l: 'Foot.L',
  foot_r: 'Foot.R',
};

/** Subset of UAL1 clips that enrich Hearth & Beam movement, driving & cozy life actions */
export const CURATED_UAL1_CLIPS = [
  'Crouch_Idle_Loop',
  'Crouch_Fwd_Loop',
  'Driving_Loop',
  'Fixing_Kneeling',
  'Interact',
  'PickUp_Table',
  'Sitting_Idle_Loop',
  'Dance_Loop',
  'Swim_Idle_Loop',
  'Swim_Fwd_Loop',
] as const;

export type Ual1ClipName = (typeof CURATED_UAL1_CLIPS)[number];

const ualLoader = new GLTFLoader();
ualLoader.setMeshoptDecoder(MeshoptDecoder);
let cachedUalPromise: Promise<THREE.AnimationClip[]> | null = null;

/**
 * Loads `/packs/animations/UAL1_Standard.glb` once and caches its raw AnimationClips.
 */
export function loadUal1LibraryClips(): Promise<THREE.AnimationClip[]> {
  if (cachedUalPromise) return cachedUalPromise;
  cachedUalPromise = new Promise<THREE.AnimationClip[]>((resolve) => {
    ualLoader.load(
      '/packs/animations/UAL1_Standard.glb',
      (gltf: GLTF) => resolve(gltf.animations ?? []),
      undefined,
      () => resolve([])
    );
  });
  return cachedUalPromise;
}

/**
 * Retargets a UAL1 AnimationClip's quaternion tracks onto a target character skeleton.
 * Keeps only rotation tracks targeting bones that actually exist on the destination rig
 * (preventing root-motion drift and missing-bone console warnings).
 */
export function retargetUalClipForPackRig(
  sourceClip: THREE.AnimationClip,
  targetBoneNames: Set<string>
): THREE.AnimationClip | null {
  const mappedTracks: THREE.KeyframeTrack[] = [];
  const seenTargets = new Set<string>();

  for (const track of sourceClip.tracks) {
    const dotIdx = track.name.lastIndexOf('.');
    if (dotIdx <= 0) continue;

    const srcBone = track.name.slice(0, dotIdx);
    const property = track.name.slice(dotIdx + 1);

    // Only retarget rotations so the character stays anchored to its Rapier physics capsule
    if (property !== 'quaternion') continue;

    const dstBone = UAL1_TO_CHARACTER_PACK_BONE_MAP[srcBone] ?? srcBone;
    if (!targetBoneNames.has(dstBone)) continue;

    const trackKey = `${dstBone}.${property}`;
    if (seenTargets.has(trackKey)) continue;
    seenTargets.add(trackKey);

    const cloned = track.clone();
    cloned.name = trackKey;
    mappedTracks.push(cloned);
  }

  if (mappedTracks.length === 0) return null;
  return new THREE.AnimationClip(sourceClip.name, sourceClip.duration, mappedTracks);
}

/**
 * Collects all bone / node names in an Object3D hierarchy.
 */
export function collectBoneNames(root: THREE.Object3D): Set<string> {
  const names = new Set<string>();
  root.traverse((obj) => {
    if (obj.name) names.add(obj.name);
  });
  return names;
}

/**
 * Loads and retargets the curated UAL1 clips for a specific rigged character instance.
 */
export async function loadRetargetedUalClipsForCharacter(
  root: THREE.Object3D
): Promise<THREE.AnimationClip[]> {
  const rawClips = await loadUal1LibraryClips();
  if (rawClips.length === 0) return [];

  const targetBones = collectBoneNames(root);
  const wanted = new Set<string>(CURATED_UAL1_CLIPS);
  const out: THREE.AnimationClip[] = [];

  for (const clip of rawClips) {
    if (!wanted.has(clip.name)) continue;
    const retargeted = retargetUalClipForPackRig(clip, targetBones);
    if (retargeted) out.push(retargeted);
  }
  return out;
}
