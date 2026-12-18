import { describe, it, expect } from 'vitest';
import {
  appearanceV2ToLegacyV1,
  isAppearanceV2,
  migrateAppearanceV1ToV2,
} from '../appearanceMigration';
import { APPEARANCE_SCHEMA_VERSION, DEFAULT_APPEARANCE_V2 } from '../../types/appearanceV2';
import { DEFAULT_CHARACTER, type CharacterAppearance } from '../../types/character';

describe('AppearanceV2 schema & lossless v1 -> v2 migration', () => {
  it('migrates legacy CharacterAppearance preserving all colors, face toggles, hair, and accessories', () => {
    const legacy: CharacterAppearance = {
      ...DEFAULT_CHARACTER,
      name: 'Maya',
      animatedModelId: 'Worker_Male',
      skinTone: '#c68652',
      eyeColor: '#3e7b58',
      hasBlush: true,
      hasFreckles: true,
      hairStyle: 'curly',
      hairColor: '#2e1f18',
      outfitStyle: 'hoodie',
      topColor: '#8ba88e',
      bottomColor: '#4a5568',
      shoeColor: '#c97a5b',
      accessory: 'glasses',
      backItem: 'backpack',
      hasToolbelt: false,
    };

    const migrated = migrateAppearanceV1ToV2(legacy);
    expect(isAppearanceV2(migrated)).toBe(true);
    expect(migrated.version).toBe(APPEARANCE_SCHEMA_VERSION);
    expect(migrated.name).toBe('Maya');
    expect(migrated.bodyType).toBe('regular_male');
    expect(migrated.skinTone).toBe('#c68652');
    expect(migrated.hairStyle).toBe('curly');
    expect(migrated.hairColor).toBe('#2e1f18');
    expect(migrated.face.eyeColor).toBe('#3e7b58');
    expect(migrated.face.hasBlush).toBe(true);
    expect(migrated.face.hasFreckles).toBe(true);
    expect(migrated.outfit.topId).toBe('hoodie_cozy');
    expect(migrated.outfit.bottomId).toBe('sweatpants');
    expect(migrated.outfit.primaryColor).toBe('#8ba88e');
    expect(migrated.outfit.secondaryColor).toBe('#4a5568');
    expect(migrated.outfit.accentColor).toBe('#c97a5b');
    expect(migrated.accessory).toBe('glasses');
    expect(migrated.backItem).toBe('backpack');
    expect(migrated.hasToolbelt).toBe(false);
  });

  it('passes through valid v2 appearances idempotently and fills defaults for null/empty input', () => {
    const fromNull = migrateAppearanceV1ToV2(null);
    expect(fromNull).toEqual(DEFAULT_APPEARANCE_V2);

    const customV2 = {
      ...DEFAULT_APPEARANCE_V2,
      face: {
        ...DEFAULT_APPEARANCE_V2.face,
        eyeStyle: 'sparkle_oval' as const,
        browStyle: 'cheerful_lift' as const,
        mouthStyle: 'cozy_grin' as const,
      },
    };
    expect(migrateAppearanceV1ToV2(customV2)).toEqual(customV2);
  });

  it('round-trips key player fields back through appearanceV2ToLegacyV1 cleanly', () => {
    const v2 = migrateAppearanceV1ToV2(DEFAULT_CHARACTER);
    const back = appearanceV2ToLegacyV1(v2);
    expect(back.skinTone).toBe(DEFAULT_CHARACTER.skinTone);
    expect(back.eyeColor).toBe(DEFAULT_CHARACTER.eyeColor);
    expect(back.hasBlush).toBe(DEFAULT_CHARACTER.hasBlush);
    expect(back.hairColor).toBe(DEFAULT_CHARACTER.hairColor);
    expect(back.topColor).toBe(DEFAULT_CHARACTER.topColor);
    expect(back.bottomColor).toBe(DEFAULT_CHARACTER.bottomColor);
    expect(back.shoeColor).toBe(DEFAULT_CHARACTER.shoeColor);
  });
});
