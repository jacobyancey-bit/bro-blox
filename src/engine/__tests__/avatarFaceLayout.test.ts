import { describe, it, expect } from 'vitest';
import {
  AVATAR_FACE_FORWARD_Z,
  COZY_AVATAR_FACE,
  COZY_AVATAR_HEAD,
} from '../avatarFaceLayout';
import { ANIMATED_CHARACTER_OPTIONS } from '../../types/character';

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
});
