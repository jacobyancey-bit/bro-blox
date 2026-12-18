import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  applyAppearanceToGltfScene,
  classifyCharacterMaterialSlot,
  findSkeletonBones,
} from '../characterPackCustomizer';
import { DEFAULT_CHARACTER } from '../../types/character';

describe('characterPackCustomizer', () => {
  it('defaults new players to Cozy Stylized (CozyAvatar v2), not a Classic Blocky pack costume', () => {
    expect(DEFAULT_CHARACTER.animatedModelId).toBe('custom');
    expect(DEFAULT_CHARACTER.cozyDefaultMigrated).toBe(true);
  });

  it('classifies all 12 humanoid pack material names to the right customization slots', () => {
    expect(classifyCharacterMaterialSlot('Skin')).toBe('skin');
    expect(classifyCharacterMaterialSlot('Hair')).toBe('hair');

    for (const topMat of ['Shirt', 'Top', 'Clothes', 'Jacket', 'Vest', 'Main', 'Beige']) {
      expect(classifyCharacterMaterialSlot(topMat)).toBe('top');
    }

    for (const bottomMat of ['Pants', 'DarkClothes', 'Black', 'Grey']) {
      expect(classifyCharacterMaterialSlot(bottomMat)).toBe('bottom');
    }

    for (const accentMat of [
      'Belt',
      'Band',
      'Scarf',
      'Details',
      'Brown',
      'Red',
      'Hat',
      'HatBrown',
      'HatLightBrown',
    ]) {
      expect(classifyCharacterMaterialSlot(accentMat)).toBe('accent');
    }

    // Face and Gold must preserve their original authored look
    expect(classifyCharacterMaterialSlot('Face')).toBeNull();
    expect(classifyCharacterMaterialSlot('Gold')).toBeNull();
    expect(classifyCharacterMaterialSlot('UnknownFur')).toBeNull();
  });

  it('clones materials once and recolors humanoid pack meshes live without mutating originals', () => {
    const root = new THREE.Group();
    const sharedShirtMat = new THREE.MeshStandardMaterial({ name: 'Shirt', color: '#ffffff' });
    const sharedFaceMat = new THREE.MeshStandardMaterial({ name: 'Face', color: '#111111' });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), [sharedShirtMat, sharedFaceMat]);
    root.add(mesh);

    const appearance = {
      skinTone: '#e0ac82',
      hairColor: '#c4633e',
      topColor: '#8ba88e',
      bottomColor: '#4a5568',
      shoeColor: '#d98a6c',
    };

    applyAppearanceToGltfScene(root, appearance, 'Casual_Female');

    const mats = mesh.material as THREE.MeshStandardMaterial[];
    // Shirt material was cloned & recolored; original shared material untouched
    expect(mats[0]).not.toBe(sharedShirtMat);
    expect(mats[0].color.getHexString()).toBe(new THREE.Color('#8ba88e').getHexString());
    expect(sharedShirtMat.color.getHexString()).toBe('ffffff');

    // Face material was preserved untouched
    expect(mats[1]).toBe(sharedFaceMat);
    expect(mats[1].color.getHexString()).toBe('111111');

    // Second update reuses the cloned material rather than re-cloning
    const clonedShirtMat = mats[0];
    applyAppearanceToGltfScene(root, { ...appearance, topColor: '#c7b8d9' }, 'Casual_Female');
    expect((mesh.material as THREE.MeshStandardMaterial[])[0]).toBe(clonedShirtMat);
    expect(clonedShirtMat.color.getHexString()).toBe(new THREE.Color('#c7b8d9').getHexString());
  });

  it('skips recoloring for Pug pet models', () => {
    const root = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ name: 'Skin', color: '#d2b48c' });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), mat);
    root.add(mesh);

    applyAppearanceToGltfScene(
      root,
      {
        skinTone: '#5c3818',
        hairColor: '#2e1f18',
        topColor: '#8ba88e',
        bottomColor: '#4a5568',
        shoeColor: '#d98a6c',
      },
      'Pug'
    );

    expect(mesh.material).toBe(mat);
    expect(mat.color.getHexString()).toBe(new THREE.Color('#d2b48c').getHexString());
  });

  it('finds Head and Torso skeleton bones for wearable attachments', () => {
    const root = new THREE.Group();
    const torso = new THREE.Bone();
    torso.name = 'Torso';
    const neck = new THREE.Bone();
    neck.name = 'Neck';
    const head = new THREE.Bone();
    head.name = 'Head';

    torso.add(neck);
    neck.add(head);
    root.add(torso);

    const found = findSkeletonBones(root);
    expect(found.headBone).toBe(head);
    expect(found.torsoBone).toBe(torso);
  });
});
