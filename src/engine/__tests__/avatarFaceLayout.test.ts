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
import { ANIMATED_CHARACTER_OPTIONS, HAIR_STYLES, OUTFIT_STYLES } from '../../types/character';
import { BIOME_RESIDENTS } from '../../data/biomeResidents';
import { buildResidentAppearance } from '../residentAppearance';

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

  it('keeps the eye/brow rectangle clear while covering the upper forehead with distinct front silhouettes', () => {
    // Verify crown dome bottom stays above browTopY
    const crownBottomY =
      COZY_HAIR_CROWN.position[1] +
      COZY_HAIR_CROWN.radius * COZY_HAIR_CROWN.scale[1] * Math.cos(COZY_HAIR_CROWN.thetaLength);
    expect(crownBottomY).toBeGreaterThan(COZY_AVATAR_FACE_BOUNDS.browTopY);

    // Protected front eye & eyebrow rectangle only (side/temple framing outside ±eyeBrowHalfWidth is allowed!)
    const eyeBrowBox = new THREE.Box3(
      new THREE.Vector3(
        -COZY_AVATAR_FACE_BOUNDS.eyeBrowHalfWidth,
        COZY_AVATAR_FACE_BOUNDS.eyeBottomY,
        COZY_AVATAR_FACE_BOUNDS.eyeBrowMinZ
      ),
      new THREE.Vector3(
        COZY_AVATAR_FACE_BOUNDS.eyeBrowHalfWidth,
        COZY_AVATAR_FACE_BOUNDS.browTopY,
        0.9
      )
    );

    const signatures = new Set<string>();
    for (const style of HAIR_STYLES) {
      const bangs = COZY_HAIRSTYLE_BANGS[style.id];
      expect(bangs.length, `${style.id} should define front hairline & framing pieces`).toBeGreaterThan(0);

      signatures.add(JSON.stringify(bangs));

      let lowestForeheadY = Infinity;

      for (const piece of bangs) {
        const geo = new THREE.SphereGeometry(piece.radius, 12, 10);
        const mesh = new THREE.Mesh(geo);
        mesh.position.set(...piece.position);
        if (piece.rotation) mesh.rotation.set(...piece.rotation);
        mesh.scale.set(...piece.scale);
        mesh.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(mesh);
        geo.dispose();

        // Check that no bang/framing piece intrudes into the protected eye & eyebrow rectangle
        expect(
          box.intersectsBox(eyeBrowBox),
          `${style.id} piece at [${piece.position.join(', ')}] (box x:[${box.min.x.toFixed(2)},${box.max.x.toFixed(2)}] y:[${box.min.y.toFixed(2)},${box.max.y.toFixed(2)}] z:[${box.min.z.toFixed(2)},${box.max.z.toFixed(2)}]) must not cover the eye/brow rectangle`
        ).toBe(false);

        // Track how low the front forehead hair reaches (pieces overlapping the center forehead X span)
        if (box.min.x < COZY_AVATAR_FACE_BOUNDS.eyeBrowHalfWidth && box.max.x > -COZY_AVATAR_FACE_BOUNDS.eyeBrowHalfWidth) {
          lowestForeheadY = Math.min(lowestForeheadY, box.min.y);
        }
      }

      // Every style must cover the upper forehead (within ~0.09 above browTopY — no bare/bald forehead!)
      expect(
        lowestForeheadY,
        `${style.id} forehead hairline (${lowestForeheadY.toFixed(3)}) should sit close above browTopY (${COZY_AVATAR_FACE_BOUNDS.browTopY.toFixed(3)})`
      ).toBeLessThanOrEqual(COZY_AVATAR_FACE_BOUNDS.browTopY + 0.09);
    }

    // All 8 hairstyles must have unique front silhouettes
    expect(signatures.size).toBe(HAIR_STYLES.length);
  });

  it('maps all 14 town & biome residents onto valid kid-safe CozyAvatar v2 appearances', () => {
    expect(BIOME_RESIDENTS.length).toBe(14);
    const validHairs = new Set(HAIR_STYLES.map((h) => h.id));
    const validOutfits = new Set(OUTFIT_STYLES.map((o) => o.id));
    const seenHairs = new Set<string>();
    const seenOutfits = new Set<string>();

    for (const resident of BIOME_RESIDENTS) {
      const app = buildResidentAppearance(resident);
      expect(app.animatedModelId).toBe('custom');
      expect(app.skinTone).toBe(resident.palette.skinTone);
      expect(app.topColor).toBe(resident.palette.topColor);
      expect(app.bottomColor).toBe(resident.palette.bottomColor);
      expect(validHairs.has(app.hairStyle)).toBe(true);
      expect(validOutfits.has(app.outfitStyle)).toBe(true);
      seenHairs.add(app.hairStyle);
      seenOutfits.add(app.outfitStyle);
    }

    expect(seenHairs.size).toBeGreaterThanOrEqual(6);
    expect(seenOutfits.size).toBeGreaterThanOrEqual(5);
  });
});
