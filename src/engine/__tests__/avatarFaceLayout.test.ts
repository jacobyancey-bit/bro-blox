import * as THREE from 'three';
import { describe, it, expect } from 'vitest';
import {
  AVATAR_FACE_FORWARD_Z,
  COZY_AVATAR_FACE,
  COZY_AVATAR_FACE_BOUNDS,
  COZY_AVATAR_HEAD,
  COZY_HAIR_CROWN,
  COZY_HAIRSTYLE_BANGS,
} from '../avatarFaceLayout';
import { ANIMATED_CHARACTER_OPTIONS, HAIR_STYLES } from '../../types/character';

describe('CozyAvatar face orientation & feature placement', () => {
  it('places eyes, blush, freckles, and glasses on the same +Z forward side as the face', () => {
    expect(AVATAR_FACE_FORWARD_Z).toBeGreaterThan(0);

    // Eyes sit strictly in front of the head's front plane (+Z) and face outward with zero Y-turn distortion
    expect(COZY_AVATAR_FACE.leftEye[2] * AVATAR_FACE_FORWARD_Z).toBeGreaterThan(COZY_AVATAR_HEAD.frontZ);
    expect(COZY_AVATAR_FACE.rightEye[2] * AVATAR_FACE_FORWARD_Z).toBeGreaterThan(COZY_AVATAR_HEAD.frontZ);
    expect(COZY_AVATAR_FACE.eyeIrisRotation).toEqual([0, 0, 0]);

    // Blush & freckles sit proud of the front face on +Z
    expect(COZY_AVATAR_FACE.leftBlush[2] * AVATAR_FACE_FORWARD_Z).toBeGreaterThan(COZY_AVATAR_HEAD.frontZ);
    expect(COZY_AVATAR_FACE.rightBlush[2] * AVATAR_FACE_FORWARD_Z).toBeGreaterThan(COZY_AVATAR_HEAD.frontZ);
    expect(COZY_AVATAR_FACE.frecklesZ * AVATAR_FACE_FORWARD_Z).toBeGreaterThan(COZY_AVATAR_HEAD.frontZ);

    // Glasses sit in front of the eyes on +Z
    expect(COZY_AVATAR_FACE.glassesZ * AVATAR_FACE_FORWARD_Z).toBeGreaterThan(COZY_AVATAR_FACE.leftEye[2]);
  });

  it('places back hair and ponytail on the opposite (-Z) side of the head from the face', () => {
    expect(COZY_AVATAR_FACE.backHairZ * AVATAR_FACE_FORWARD_Z).toBeLessThan(0);
    expect(COZY_AVATAR_FACE.ponytailZ * AVATAR_FACE_FORWARD_Z).toBeLessThan(COZY_AVATAR_HEAD.backZ);
  });

  it('places the curved 2D face patch strictly proud of the rounded head sphere and keeps kid-safe options only', () => {
    expect(COZY_AVATAR_HEAD.facePatchRadius).toBeGreaterThan(COZY_AVATAR_HEAD.radius);
    expect(ANIMATED_CHARACTER_OPTIONS.some((o) => o.id.startsWith('universal_'))).toBe(false);
    expect(ANIMATED_CHARACTER_OPTIONS.some((o) => o.id === 'custom')).toBe(true);
  });

  it('keeps the hair crown and every hairstyle bang mesh strictly above the eyebrow & eye region', () => {
    // Verify crown dome bottom stays above browTopY & eyeTopY
    const crownBottomY =
      COZY_HAIR_CROWN.position[1] +
      COZY_HAIR_CROWN.radius * COZY_HAIR_CROWN.scale[1] * Math.cos(COZY_HAIR_CROWN.thetaLength);
    expect(crownBottomY).toBeGreaterThan(COZY_AVATAR_FACE_BOUNDS.browTopY);
    expect(crownBottomY).toBeGreaterThan(COZY_AVATAR_FACE_BOUNDS.eyeTopY);

    // Verify every hairstyle's actual 3D bang meshes stay above browTopY and have distinct front silhouettes
    const signatures = new Set<string>();
    for (const style of HAIR_STYLES) {
      const bangs = COZY_HAIRSTYLE_BANGS[style.id];
      expect(bangs.length, `${style.id} should define front bang pieces`).toBeGreaterThan(0);

      signatures.add(JSON.stringify(bangs));

      for (const piece of bangs) {
        const geo = new THREE.SphereGeometry(piece.radius, 8, 8);
        const mesh = new THREE.Mesh(geo);
        mesh.position.set(...piece.position);
        if (piece.rotation) mesh.rotation.set(...piece.rotation);
        mesh.scale.set(...piece.scale);
        mesh.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(mesh);
        geo.dispose();

        expect(
          box.min.y,
          `${style.id} bang mesh min.y (${box.min.y.toFixed(3)}) must stay above browTopY (${COZY_AVATAR_FACE_BOUNDS.browTopY.toFixed(3)})`
        ).toBeGreaterThan(COZY_AVATAR_FACE_BOUNDS.browTopY);
      }
    }

    // All 8 hairstyles must have unique front silhouettes
    expect(signatures.size).toBe(HAIR_STYLES.length);
  });
});
