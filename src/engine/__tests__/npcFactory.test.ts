import { describe, expect, it } from 'vitest';
import { IDENTITY_KEYS, NPC_ROLES, NPC_WARDROBES, makeCrowd, makeNpc, npcIdentity } from '../npcFactory';
import { AVATAR_ACCESSORIES, AVATAR_SKIN_TONES, AVATAR_BODY_TYPES, validateAvatarAppearance } from '../avatarAppearance';
import { resolveModularLoadout } from '../avatarSockets';
import { checkOutfitAnatomy } from '../avatarAnatomy';
import { SHOE_SHELLS } from '../avatarBaseSkeleton';
import {
  MODULAR_BELTS, MODULAR_BOTTOMS, MODULAR_HEAD_TOPS, MODULAR_NECK_ITEMS, MODULAR_OUTERWEAR, MODULAR_SHOES, MODULAR_TOPS,
} from '../../types/character';

const ids = (xs: { id: string }[]) => new Set(xs.map((x) => x.id));
const VALID = {
  top: ids(MODULAR_TOPS), outer: ids(MODULAR_OUTERWEAR), bottom: ids(MODULAR_BOTTOMS), shoes: ids(MODULAR_SHOES),
  headTop: new Set([...ids(MODULAR_HEAD_TOPS), ...AVATAR_ACCESSORIES]), neck: ids(MODULAR_NECK_ITEMS), belt: ids(MODULAR_BELTS),
  back: new Set(['none', 'toolpack', 'backpack', 'wings']),
};
const SEEDS = Array.from({ length: 1200 }, (_, i) => 1000 + i * 7919);

describe('base NPC factory', () => {
  it('is deterministic per seed and role', () => {
    expect(makeNpc(42, 'builder')).toEqual(makeNpc(42, 'builder'));
    expect(makeNpc(42, 'builder').appearance).not.toEqual(makeNpc(43, 'builder').appearance);
  });

  it('a role never changes identity (no job tied to skin, hair, face or body)', () => {
    for (const seed of SEEDS.slice(0, 200)) {
      const want = npcIdentity(seed);
      for (const role of NPC_ROLES) {
        const av = makeNpc(seed, role).appearance.avatar!;
        for (const k of IDENTITY_KEYS) expect(av[k], `${role} ${seed} ${k}`).toEqual(want[k]);
      }
    }
  });

  it('every NPC is a valid base avatar with real items, shoes that fit, hair that caps the head', () => {
    expect(checkOutfitAnatomy()).toEqual([]);
    for (const npc of makeCrowd(7, 700)) {
      const v = validateAvatarAppearance(npc.appearance.avatar);
      expect(v.errors, npc.id).toEqual([]);
      const lo = resolveModularLoadout(npc.appearance);
      for (const slot of Object.keys(VALID) as (keyof typeof VALID)[]) {
        expect(VALID[slot].has(lo[slot].itemId), `${npc.id} ${slot}=${lo[slot].itemId}`).toBe(true);
      }
      expect(SHOE_SHELLS[npc.motion.shoe]).toBeDefined();
      expect(npc.motion.voice.pitch).toBeGreaterThan(0.7);
      expect(npc.motion.voice.pitch).toBeLessThan(1.3);
      expect(npc.motion.walkSpeedMul).toBeGreaterThan(0.8);
      expect(npc.motion.walkSpeedMul).toBeLessThan(1.25);
    }
  });

  it('every role pool offers skirts and trousers alike (except work-safety pools) and crowds are diverse', () => {
    for (const role of NPC_ROLES) {
      const b = NPC_WARDROBES[role].bottom;
      expect(b).toContain('jeans');
      if (role !== 'builder') expect(b).toContain('skirt');
    }
    const skin = new Map<string, number>();
    const body = new Map<string, number>();
    for (const s of SEEDS) {
      const a = npcIdentity(s);
      skin.set(a.skinTone, (skin.get(a.skinTone) ?? 0) + 1);
      body.set(a.bodyType!, (body.get(a.bodyType!) ?? 0) + 1);
    }
    for (const t of AVATAR_SKIN_TONES) expect((skin.get(t) ?? 0) / SEEDS.length, t).toBeGreaterThan(0.11);
    for (const t of AVATAR_BODY_TYPES) expect((body.get(t) ?? 0) / SEEDS.length, t).toBeGreaterThan(0.12);
  });
});
