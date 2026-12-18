import * as THREE from 'three';
import type { CharacterAppearance } from '../types/character';

export type CharacterColorSlot = 'skin' | 'hair' | 'top' | 'bottom' | 'accent';

const SKIN_MATS = new Set(['skin']);
const HAIR_MATS = new Set(['hair']);
const TOP_MATS = new Set(['shirt', 'top', 'clothes', 'jacket', 'vest', 'main', 'beige']);
const BOTTOM_MATS = new Set(['pants', 'darkclothes', 'black', 'grey', 'gray']);
const ACCENT_MATS = new Set([
  'belt',
  'band',
  'scarf',
  'details',
  'brown',
  'red',
  'hat',
  'hatbrown',
  'hatlightbrown',
]);
const PRESERVE_MATS = new Set(['face', 'gold']);

/**
 * Maps a material name from the Ultimate Animated Character Pack (.gltf)
 * to one of the player's live-customizable appearance color slots.
 * Returns null for materials that should preserve their original authored look (e.g. Face, Gold).
 */
export function classifyCharacterMaterialSlot(materialName: string): CharacterColorSlot | null {
  const key = materialName.trim().toLowerCase();
  if (!key || PRESERVE_MATS.has(key)) return null;
  if (SKIN_MATS.has(key)) return 'skin';
  if (HAIR_MATS.has(key)) return 'hair';
  if (TOP_MATS.has(key)) return 'top';
  if (BOTTOM_MATS.has(key)) return 'bottom';
  if (ACCENT_MATS.has(key)) return 'accent';
  return null;
}

/**
 * Resolves the target hex color for a given material slot from CharacterAppearance.
 */
export function getSlotColorHex(
  slot: CharacterColorSlot,
  appearance: Pick<
    CharacterAppearance,
    'skinTone' | 'hairColor' | 'topColor' | 'bottomColor' | 'shoeColor'
  >
): string {
  switch (slot) {
    case 'skin':
      return appearance.skinTone;
    case 'hair':
      return appearance.hairColor;
    case 'top':
      return appearance.topColor;
    case 'bottom':
      return appearance.bottomColor;
    case 'accent':
      return appearance.shoeColor;
  }
}

/**
 * Clones materials once per character instance (never mutating shared GLTF cache)
 * and applies the player's chosen colors live across all 12 humanoid pack models.
 */
export function applyAppearanceToGltfScene(
  root: THREE.Object3D,
  appearance: Pick<
    CharacterAppearance,
    'skinTone' | 'hairColor' | 'topColor' | 'bottomColor' | 'shoeColor'
  >,
  modelId?: string
): void {
  // Keep animal pet models (e.g. Pug) in their natural fur colors
  if (modelId === 'Pug') return;

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;

    const applyMat = (mat: THREE.Material): THREE.Material => {
      const slot = classifyCharacterMaterialSlot(mat.name || '');
      if (!slot) return mat;

      let targetMat = mat;
      if (!targetMat.userData?.hbCustomCloned) {
        targetMat = mat.clone();
        targetMat.userData = { ...targetMat.userData, hbCustomCloned: true };
      }

      const stdMat = targetMat as THREE.MeshStandardMaterial;
      if (stdMat.color) {
        stdMat.color.set(getSlotColorHex(slot, appearance));
        stdMat.needsUpdate = true;
      }
      return targetMat;
    };

    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map(applyMat);
    } else {
      mesh.material = applyMat(mesh.material);
    }
  });
}

/**
 * Locates the Head and Torso bones on a rigged Ultimate Animated Character Pack skeleton
 * so 3D accessories (hats, glasses, crowns) and back items (backpacks, wings) move with every animation.
 */
export function findSkeletonBones(root: THREE.Object3D): {
  headBone: THREE.Object3D | null;
  torsoBone: THREE.Object3D | null;
} {
  let headBone: THREE.Object3D | null = null;
  let torsoBone: THREE.Object3D | null = null;

  root.traverse((obj) => {
    if (!headBone && obj.name === 'Head') headBone = obj;
    if (!torsoBone && obj.name === 'Torso') torsoBone = obj;
  });

  return { headBone, torsoBone };
}
