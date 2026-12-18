import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import {
  AVATAR_FACE_FORWARD_Z,
  COZY_AVATAR_FACE,
  COZY_AVATAR_HEAD,
  computePackFaceOverlayLayout,
} from '../avatarFaceLayout';

describe('CozyAvatar & AnimatedPackAvatar face orientation & runtime overlay placement', () => {
  it('places CozyAvatar eyes, blush, freckles, and glasses on the same +Z forward side as the face', () => {
    expect(AVATAR_FACE_FORWARD_Z).toBeGreaterThan(0);

    expect(COZY_AVATAR_FACE.leftEye[2] * AVATAR_FACE_FORWARD_Z).toBeGreaterThan(COZY_AVATAR_HEAD.frontZ);
    expect(COZY_AVATAR_FACE.rightEye[2] * AVATAR_FACE_FORWARD_Z).toBeGreaterThan(COZY_AVATAR_HEAD.frontZ);
    expect(COZY_AVATAR_FACE.eyeIrisRotation).toEqual([0, 0, 0]);

    // Blush sits below the eyes and proud of the front face
    expect(COZY_AVATAR_FACE.leftBlush[1]).toBeLessThan(COZY_AVATAR_FACE.leftEye[1]);
    expect(COZY_AVATAR_FACE.rightBlush[1]).toBeLessThan(COZY_AVATAR_FACE.rightEye[1]);
    expect(COZY_AVATAR_FACE.leftBlush[2] * AVATAR_FACE_FORWARD_Z).toBeGreaterThan(COZY_AVATAR_HEAD.frontZ);
    expect(COZY_AVATAR_FACE.frecklesZ * AVATAR_FACE_FORWARD_Z).toBeGreaterThan(COZY_AVATAR_HEAD.frontZ);

    // Glasses sit in front of the eyes on +Z
    expect(COZY_AVATAR_FACE.glassesZ * AVATAR_FACE_FORWARD_Z).toBeGreaterThan(COZY_AVATAR_FACE.leftEye[2]);
  });

  it('places CozyAvatar back hair and ponytail on the opposite (-Z) side of the head from the face', () => {
    expect(COZY_AVATAR_FACE.backHairZ * AVATAR_FACE_FORWARD_Z).toBeLessThan(0);
    expect(COZY_AVATAR_FACE.ponytailZ * AVATAR_FACE_FORWARD_Z).toBeLessThan(COZY_AVATAR_HEAD.backZ);
  });

  it('computes runtime pack overlay in Head-bone space: irises in front of Face mesh, blush strictly below & outside eyes', () => {
    // Build a scaled character rig with a Head bone and a two-oval Face mesh (matching Quaternius rigs)
    const root = new THREE.Group();
    const character = new THREE.Group();
    character.scale.setScalar(1.45); // non-unit scale to verify inverse(headBone.matrixWorld) invariance
    root.add(character);

    const headBone = new THREE.Bone();
    headBone.name = 'Head';
    headBone.position.set(0, 2.02, 0.05);
    character.add(headBone);

    // Create a multi-material mesh containing two white eye ovals on the 'Face' material
    const geo = new THREE.BufferGeometry();
    const verts = new Float32Array([
      // Left eye oval bounds in character space: x in [-0.36, -0.08], y in [2.47, 2.75], z in [0.40, 0.50]
      -0.36, 2.47, 0.40,
      -0.08, 2.75, 0.50,
      -0.22, 2.61, 0.50,
      // Right eye oval bounds in character space: x in [0.08, 0.36], y in [2.47, 2.75], z in [0.40, 0.50]
      0.08, 2.47, 0.40,
      0.36, 2.75, 0.50,
      0.22, 2.61, 0.50,
    ]);
    geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    const faceMat = new THREE.MeshStandardMaterial({ name: 'Face', color: '#fffff0' });
    const faceMesh = new THREE.Mesh(geo, faceMat);
    character.add(faceMesh);

    const layout = computePackFaceOverlayLayout(root, headBone);
    expect(layout).not.toBeNull();
    if (!layout) return;

    // Irises sit strictly in front of the measured Face frontZ (+Z)
    expect(layout.leftEye[2]).toBeGreaterThan(layout.faceFrontZ);
    expect(layout.rightEye[2]).toBeGreaterThan(layout.faceFrontZ);
    expect(layout.eyeIrisRotation).toEqual([0, 0, 0]);

    // Blush sits strictly below the eyes (on the cheeks) and outside the eye centers, in front of Face
    expect(layout.leftBlush[1]).toBeLessThan(layout.leftEye[1]);
    expect(layout.rightBlush[1]).toBeLessThan(layout.rightEye[1]);
    expect(Math.abs(layout.leftBlush[0])).toBeGreaterThan(Math.abs(layout.leftEye[0]));
    expect(Math.abs(layout.rightBlush[0])).toBeGreaterThan(Math.abs(layout.rightEye[0]));
    expect(layout.leftBlush[2]).toBeGreaterThan(layout.faceFrontZ);

    // Freckles sit below the eyes and in front of Face
    expect(layout.frecklesY).toBeLessThan(layout.leftEye[1]);
    expect(layout.frecklesZ).toBeGreaterThan(layout.faceFrontZ);
  });
});
