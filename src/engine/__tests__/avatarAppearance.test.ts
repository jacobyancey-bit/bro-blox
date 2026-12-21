import { describe, expect, it } from 'vitest';
import {
  AVATAR_ACCESSORIES,
  AVATAR_BLUSH_STYLES,
  AVATAR_BROW_STYLES,
  AVATAR_EYE_STYLES,
  AVATAR_MOUTH_STYLES,
  AVATAR_PRESETS,
  AVATAR_STORAGE_KEY,
  DEFAULT_AVATAR_APPEARANCE,
  HAIR_BACKS,
  HAIR_BASES,
  applyAvatarToCharacter,
  characterToAvatar,
  exportAvatarAppearance,
  importAvatarAppearance,
  legacyHairStyleFor,
  loadAvatarAppearance,
  normalizeHexColor,
  patchAvatarAppearance,
  randomAvatarAppearance,
  saveAvatarAppearance,
  syncAvatarWithLegacyPatch,
  validateAvatarAppearance,
  type AvatarAppearance,
  type KeyValueStorage,
} from '../avatarAppearance';
import { DEFAULT_CHARACTER, type CharacterAppearance } from '../../types/character';
import { resolveModularLoadout } from '../avatarSockets';
import { HAIR_BACK_PIECES, HAIR_BASE_BANGS, HAIR_BASE_VOLUMES, HAT_CROWN_Y, visibleBaseVolumes } from '../avatarModularHair';

function memoryStorage(seed: Record<string, string> = {}): KeyValueStorage & { data: Map<string, string> } {
  const data = new Map(Object.entries(seed));
  return {
    data,
    getItem: (k) => (data.has(k) ? data.get(k)! : null),
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

/** Deterministic [0, 1) sequence. */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

describe('AvatarAppearance validation', () => {
  it('accepts the default, every preset and a complete hand-written look', () => {
    expect(validateAvatarAppearance(DEFAULT_AVATAR_APPEARANCE).ok).toBe(true);
    for (const p of AVATAR_PRESETS) {
      const v = validateAvatarAppearance(p.appearance);
      expect(v.errors, p.id).toEqual([]);
    }
  });

  it('has the documented option sets', () => {
    expect([...HAIR_BASES]).toEqual(['none', 'parted', 'bob', 'short', 'curly']);
    expect([...HAIR_BACKS]).toEqual(['ponytail', 'bun', 'twin_tails', 'none']);
    expect([...AVATAR_ACCESSORIES]).toEqual(['bow', 'beanie', 'cap', 'none']);
    expect([...AVATAR_EYE_STYLES]).toEqual(['round', 'sparkle', 'happy', 'sleepy', 'glasses']);
    expect([...AVATAR_BROW_STYLES]).toEqual(['soft', 'arched', 'determined', 'none']);
    expect([...AVATAR_MOUTH_STYLES]).toEqual(['smile', 'grin', 'cat', 'neutral']);
    expect([...AVATAR_BLUSH_STYLES]).toEqual(['soft', 'freckles', 'none']);
  });

  it('reports each bad field and falls back to a valid value for it, keeping the good ones', () => {
    const v = validateAvatarAppearance({
      ...DEFAULT_AVATAR_APPEARANCE,
      hairColor: 'brown',
      hairBack: 'mohawk',
      beltVisible: 'yes',
      eyeColor: '#ABC',
    });
    expect(v.ok).toBe(false);
    expect(v.errors.map((e) => e.split(':')[0]).sort()).toEqual(['beltVisible', 'hairBack', 'hairColor']);
    expect(v.value.hairColor).toBe(DEFAULT_AVATAR_APPEARANCE.hairColor);
    expect(v.value.hairBack).toBe(DEFAULT_AVATAR_APPEARANCE.hairBack);
    expect(v.value.beltVisible).toBe(DEFAULT_AVATAR_APPEARANCE.beltVisible);
    expect(v.value.eyeColor).toBe('#aabbcc'); // short hex is normalised, not rejected
  });

  it('refuses non-objects with a complete default value', () => {
    for (const bad of [null, 42, 'x', [1, 2]]) {
      const v = validateAvatarAppearance(bad);
      expect(v.ok).toBe(false);
      expect(validateAvatarAppearance(v.value).ok).toBe(true);
    }
  });

  it('normalises hex colours', () => {
    expect(normalizeHexColor('#A1B2C3')).toBe('#a1b2c3');
    expect(normalizeHexColor(' #fff ')).toBe('#ffffff');
    expect(normalizeHexColor('#12345')).toBeNull();
    expect(normalizeHexColor('red')).toBeNull();
    expect(normalizeHexColor(undefined)).toBeNull();
  });

  it('patching ignores invalid edits instead of breaking the look', () => {
    const next = patchAvatarAppearance(DEFAULT_AVATAR_APPEARANCE, {
      hairBase: 'curly',
      accessory: 'tiara' as never,
      topColor: 'nope',
    });
    expect(next.hairBase).toBe('curly');
    expect(next.accessory).toBe(DEFAULT_AVATAR_APPEARANCE.accessory);
    expect(next.topColor).toBe(DEFAULT_AVATAR_APPEARANCE.topColor);
  });

  it('randomize always produces a valid look and covers the options', () => {
    const rand = seeded(7);
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const a = randomAvatarAppearance(rand);
      expect(validateAvatarAppearance(a).ok).toBe(true);
      seen.add(`base:${a.hairBase}`);
      seen.add(`back:${a.hairBack}`);
      seen.add(`acc:${a.accessory}`);
    }
    for (const b of HAIR_BASES) expect(seen.has(`base:${b}`)).toBe(true);
    for (const b of HAIR_BACKS) expect(seen.has(`back:${b}`)).toBe(true);
    for (const b of AVATAR_ACCESSORIES) expect(seen.has(`acc:${b}`)).toBe(true);
    // Edge of the random range stays in bounds
    expect(validateAvatarAppearance(randomAvatarAppearance(() => 0.9999999)).ok).toBe(true);
  });
});

describe('AvatarAppearance persistence (localStorage hearth_and_beam_avatar_v1)', () => {
  it('uses the agreed storage key', () => {
    expect(AVATAR_STORAGE_KEY).toBe('hearth_and_beam_avatar_v1');
  });

  it('round-trips through storage', () => {
    const store = memoryStorage();
    const look: AvatarAppearance = { ...AVATAR_PRESETS[2].appearance };
    expect(saveAvatarAppearance(store, look)).toBe(true);
    expect(store.data.has(AVATAR_STORAGE_KEY)).toBe(true);
    expect(loadAvatarAppearance(store)).toEqual(look);
  });

  it('returns null for missing, corrupt or foreign data, and when storage throws', () => {
    expect(loadAvatarAppearance(memoryStorage())).toBeNull();
    expect(loadAvatarAppearance(memoryStorage({ [AVATAR_STORAGE_KEY]: '{oops' }))).toBeNull();
    expect(loadAvatarAppearance(memoryStorage({ [AVATAR_STORAGE_KEY]: '{"format":"other","appearance":{}}' }))).toBeNull();
    expect(loadAvatarAppearance(null)).toBeNull();
    const throwing: KeyValueStorage = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(loadAvatarAppearance(throwing)).toBeNull();
    expect(saveAvatarAppearance(throwing, DEFAULT_AVATAR_APPEARANCE)).toBe(false);
  });

  it('export → import gives back the same look; a bare object imports too', () => {
    const look = { ...AVATAR_PRESETS[3].appearance };
    const text = exportAvatarAppearance(look);
    expect(JSON.parse(text)).toMatchObject({ format: 'hearth_and_beam_avatar', version: 1 });
    const res = importAvatarAppearance(text);
    expect(res.ok && res.value).toEqual(look);
    const bare = importAvatarAppearance(JSON.stringify(look));
    expect(bare.ok && bare.value).toEqual(look);
  });

  it('import fills missing fields from the current look with warnings, and refuses junk', () => {
    const cur = AVATAR_PRESETS[1].appearance;
    const partial = importAvatarAppearance(JSON.stringify({ hairBase: 'short', hairColor: '#123456' }), cur);
    expect(partial.ok).toBe(true);
    if (partial.ok) {
      expect(partial.value.hairBase).toBe('short');
      expect(partial.value.hairColor).toBe('#123456');
      expect(partial.value.eyeStyle).toBe(cur.eyeStyle);
      expect(partial.warnings.length).toBeGreaterThan(0);
    }
    expect(importAvatarAppearance('not json').ok).toBe(false);
    expect(importAvatarAppearance('[1,2]').ok).toBe(false);
    expect(importAvatarAppearance('{"unrelated":true}').ok).toBe(false);
    expect(importAvatarAppearance(JSON.stringify({ format: 'hearth_and_beam_avatar', version: 99, appearance: cur })).ok).toBe(false);
  });
});

describe('AvatarAppearance ↔ CharacterAppearance', () => {
  it('seeds the default character as the default avatar (same look as before)', () => {
    expect(characterToAvatar(DEFAULT_CHARACTER)).toEqual(DEFAULT_AVATAR_APPEARANCE);
  });

  it('applies colours, hair, face, accessory and belt onto the legacy fields and slots', () => {
    const a = AVATAR_PRESETS[2].appearance; // night owl: curly, beanie, glasses, belt off
    const c = applyAvatarToCharacter(DEFAULT_CHARACTER, a);
    const lo = resolveModularLoadout(c);
    expect(c.avatar).toEqual(a);
    expect(c.skinTone).toBe(a.skinTone);
    expect(c.hairStyle).toBe('curly');
    expect(lo.hair).toEqual({ itemId: 'curly', color: a.hairColor });
    expect(lo.headTop).toEqual({ itemId: 'beanie', color: a.accessoryColor });
    expect(lo.belt.itemId).toBe('none');
    expect(c.hasToolbelt).toBe(false);
    expect(lo.top.color).toBe(a.topColor);
    expect(lo.bottom.color).toBe(a.bottomColor);
    // Outfit pieces the avatar does not own are kept (the default overalls), recoloured with the bottoms
    expect(lo.outer.itemId).toBe('overalls');
    expect(lo.outer.color).toBe(a.bottomColor);
    expect(c.name).toBe(DEFAULT_CHARACTER.name);
  });

  it('round-trips every hair combination and keeps a Character Studio hard hat until an accessory is picked', () => {
    for (const hairBase of HAIR_BASES) {
      for (const hairBack of HAIR_BACKS) {
        const a = { ...DEFAULT_AVATAR_APPEARANCE, hairBase, hairBack };
        expect(characterToAvatar(applyAvatarToCharacter(DEFAULT_CHARACTER, a)).hairBack).toBe(hairBack === 'none' ? 'none' : hairBack);
        expect(legacyHairStyleFor(hairBase, hairBack)).toBeTruthy();
      }
    }
    const hardhat: CharacterAppearance = {
      ...DEFAULT_CHARACTER,
      modularLoadout: { ...resolveModularLoadout(DEFAULT_CHARACTER), headTop: { itemId: 'hardhat', color: '#f5b82e' } },
    };
    const kept = applyAvatarToCharacter(hardhat, { ...DEFAULT_AVATAR_APPEARANCE, accessory: 'none' });
    expect(resolveModularLoadout(kept).headTop.itemId).toBe('hardhat');
    const replaced = applyAvatarToCharacter(hardhat, { ...DEFAULT_AVATAR_APPEARANCE, accessory: 'cap' });
    expect(resolveModularLoadout(replaced).headTop.itemId).toBe('cap');
  });

  it('carries Character Studio edits into the avatar without losing finer avatar choices', () => {
    const a: AvatarAppearance = { ...DEFAULT_AVATAR_APPEARANCE, hairBase: 'bob', hairBack: 'ponytail', eyeStyle: 'glasses', mouthStyle: 'cat' };
    // Same legacy ids re-sent (e.g. a hair colour change) → bob base, glasses and cat mouth survive
    const recolor = syncAvatarWithLegacyPatch(a, { hairStyle: 'ponytail', hairColor: '#7ba7cc', eyeStyle: 'cozy_round', mouthStyle: 'warm_smile' });
    expect(recolor).toMatchObject({ hairBase: 'bob', hairBack: 'ponytail', hairColor: '#7ba7cc', eyeStyle: 'glasses', mouthStyle: 'cat' });
    // A real change of the legacy id moves the avatar
    expect(syncAvatarWithLegacyPatch(a, { hairStyle: 'braids' })).toMatchObject({ hairBase: 'parted', hairBack: 'twin_tails' });
    expect(syncAvatarWithLegacyPatch(a, { hasFreckles: true }).blushStyle).toBe('freckles');
    expect(syncAvatarWithLegacyPatch(a, { hasToolbelt: false }).beltVisible).toBe(false);
    // A patch that sets the avatar itself wins as is
    const explicit = { ...a, hairBase: 'curly' as const };
    expect(syncAvatarWithLegacyPatch(a, { avatar: explicit, hairStyle: 'bob' })).toBe(explicit);
  });
});

describe('modular hair layout', () => {
  it('has fringe pieces for every base and pieces for every back but none', () => {
    for (const b of HAIR_BASES) {
      if (b === 'none') expect(HAIR_BASE_BANGS[b].length).toBe(0);
      else expect(HAIR_BASE_BANGS[b].length).toBeGreaterThan(0);
      expect(Array.isArray(HAIR_BASE_VOLUMES[b])).toBe(true);
    }
    for (const b of ['ponytail', 'bun', 'twin_tails'] as const) expect(HAIR_BACK_PIECES[b].length).toBeGreaterThan(0);
  });

  it('hides crown volumes (crop spikes, curly top puffs) under caps and hats, keeps them otherwise', () => {
    expect(visibleBaseVolumes('short', 'none')).toHaveLength(HAIR_BASE_VOLUMES.short.length);
    expect(visibleBaseVolumes('short', 'bow')).toHaveLength(HAIR_BASE_VOLUMES.short.length);
    expect(visibleBaseVolumes('short', 'cap')).toHaveLength(0);
    for (const hat of ['cap', 'beanie', 'hardhat']) {
      for (const p of visibleBaseVolumes('curly', hat)) expect(p.position[1]).toBeLessThanOrEqual(HAT_CROWN_Y);
    }
    // The bob's side curtains and back stay under a beanie
    expect(visibleBaseVolumes('bob', 'beanie')).toHaveLength(HAIR_BASE_VOLUMES.bob.length);
  });
});
