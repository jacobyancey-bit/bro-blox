/**
 * Base NPC factory: every NPC is the base avatar (CozyAvatar + the base skeleton) with a seeded look.
 *
 *  - Identity (skin, hair, face, body, height) comes ONLY from the seed. A role never changes who someone is,
 *    so no job is tied to a skin tone, body or hairstyle (owner rule: no bias, no stereotypes).
 *  - Wardrobe comes from the role's clothing pool, drawn with a role-salted seed. Every role offers every
 *    bottom (jeans, shorts, skirt, joggers); work roles only add their safety/work items.
 *  - Motion and sound come from the body and shoes through the shared rig (avatarLocomotionFx), so NPC steps
 *    land on contact and sound like their shoes, the same as the player.
 */
import { DEFAULT_CHARACTER, type CharacterAppearance, type ModularLoadout } from '../types/character';
import { applyAvatarToCharacter, randomAvatarAppearance, type AvatarAppearance } from './avatarAppearance';
import { resolveModularLoadout } from './avatarSockets';
import { footstepVoice, shoeIdFor, type StepVoice } from './avatarLocomotionFx';
import type { ShoeId } from './avatarBaseSkeleton';

export const NPC_ROLES = ['neighbor', 'shopper', 'builder', 'gardener', 'shopkeeper', 'courier', 'park_visitor'] as const;
export type NpcRole = (typeof NPC_ROLES)[number];

interface Wardrobe {
  top: string[];
  outer: string[];
  bottom: string[];
  shoes: string[];
  /** Work hats are drawn with `hatChance`; otherwise the seed's own accessory stays. */
  hat?: { ids: string[]; chance: number; colors?: string[] };
  back: string[];
  belt: string[];
  neck: string[];
}

const ALL_BOTTOMS = ['jeans', 'shorts', 'skirt', 'joggers'];
const EVERYDAY_TOPS = ['crewneck', 'tshirt', 'sweater', 'pajamas'];

export const NPC_WARDROBES: Record<NpcRole, Wardrobe> = {
  neighbor: { top: EVERYDAY_TOPS, outer: ['none', 'hoodie', 'vest', 'none'], bottom: ALL_BOTTOMS, shoes: ['sneakers', 'loafers'], back: ['none'], belt: ['none'], neck: ['none', 'scarf', 'necklace', 'none'] },
  shopper: { top: EVERYDAY_TOPS, outer: ['none', 'raincoat', 'hoodie', 'blazer'], bottom: ALL_BOTTOMS, shoes: ['sneakers', 'loafers', 'boots'], back: ['none', 'backpack'], belt: ['none', 'satchel'], neck: ['none', 'scarf'] },
  builder: { top: ['tshirt', 'crewneck'], outer: ['overalls', 'vest', 'apron'], bottom: ['jeans', 'joggers', 'shorts'], shoes: ['boots'], hat: { ids: ['hardhat'], chance: 0.85, colors: ['#f2c230', '#f08a24', '#f5f1e8'] }, back: ['none', 'toolpack'], belt: ['toolbelt'], neck: ['none'] },
  gardener: { top: ['tshirt', 'crewneck'], outer: ['overalls', 'apron', 'none'], bottom: ALL_BOTTOMS, shoes: ['boots', 'sneakers'], hat: { ids: ['sunhat'], chance: 0.6, colors: ['#e8d3a0', '#d9c08a'] }, back: ['none'], belt: ['none', 'toolbelt'], neck: ['none', 'scarf'] },
  shopkeeper: { top: ['crewneck', 'pajamas', 'sweater'], outer: ['apron', 'vest', 'blazer'], bottom: ALL_BOTTOMS, shoes: ['loafers', 'sneakers'], back: ['none'], belt: ['none'], neck: ['none', 'bowtie', 'necklace'] },
  courier: { top: ['tshirt', 'crewneck'], outer: ['vest', 'raincoat', 'none'], bottom: ALL_BOTTOMS, shoes: ['sneakers'], hat: { ids: ['beanie'], chance: 0.35 }, back: ['backpack'], belt: ['satchel', 'none'], neck: ['none'] },
  park_visitor: { top: EVERYDAY_TOPS, outer: ['none', 'hoodie', 'capelet', 'raincoat'], bottom: ALL_BOTTOMS, shoes: ['sneakers', 'boots', 'loafers'], back: ['none', 'backpack'], belt: ['none'], neck: ['none', 'scarf'] },
};

/** Fields that make up who someone is: drawn from the seed alone, never from the role. */
export const IDENTITY_KEYS = [
  'skinTone', 'hairColor', 'eyeColor', 'hairBase', 'hairBack', 'hairModel', 'eyeStyle', 'browStyle', 'mouthStyle',
  'blushStyle', 'bodyType', 'headShape', 'earStyle', 'noseStyle', 'heightScale', 'shoulderScale',
] as const satisfies readonly (keyof AvatarAppearance)[];

export interface NpcMotion {
  shoe: ShoeId;
  voice: StepVoice;
  /** Taller NPCs take longer strides at the same cadence; walk speed follows. */
  strideMul: number;
  walkSpeedMul: number;
  /** Idle fidget offset (s) so a crowd never breathes in step. */
  idlePhase: number;
}

export interface NpcSpec {
  id: string;
  seed: number;
  role: NpcRole;
  appearance: CharacterAppearance;
  motion: NpcMotion;
}

/** mulberry32: small, fast, good enough for looks. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hashStr = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

/** The seed's look on the base avatar (identity plus default colours), before any role clothing. */
export function npcIdentity(seed: number): AvatarAppearance {
  return randomAvatarAppearance(seededRandom(seed));
}

export function makeNpc(seed: number, role: NpcRole = 'neighbor'): NpcSpec {
  const avatar = npcIdentity(seed);
  const rand = seededRandom(seed ^ hashStr(role));
  const pick = <T,>(xs: readonly T[]): T => xs[Math.min(xs.length - 1, Math.floor(rand() * xs.length))];
  const w = NPC_WARDROBES[role];

  const base = applyAvatarToCharacter({ ...DEFAULT_CHARACTER, name: `${role}-${seed}` }, avatar);
  const lo = resolveModularLoadout(base);
  // Work hats wear work colours (safety yellow/orange/white), not the accessory tint.
  const hat = w.hat && rand() < w.hat.chance ? { itemId: pick(w.hat.ids), color: w.hat.colors ? pick(w.hat.colors) : lo.headTop.color } : lo.headTop;
  const loadout: ModularLoadout = {
    ...lo,
    top: { itemId: pick(w.top), color: avatar.topColor },
    outer: { itemId: pick(w.outer), color: avatar.accessoryColor },
    bottom: { itemId: pick(w.bottom), color: avatar.bottomColor },
    shoes: { itemId: pick(w.shoes), color: avatar.shoeColor },
    headTop: hat,
    back: { itemId: pick(w.back), color: avatar.accessoryColor },
    belt: { itemId: pick(w.belt), color: lo.belt.color },
    neck: { itemId: pick(w.neck), color: avatar.accessoryColor },
  };
  const appearance: CharacterAppearance = {
    ...base,
    modularLoadout: loadout,
    hasToolbelt: loadout.belt.itemId === 'toolbelt',
    avatar: { ...avatar, beltVisible: loadout.belt.itemId === 'toolbelt' },
  };

  const shoe = shoeIdFor(loadout.shoes.itemId);
  const h = avatar.heightScale ?? 1;
  return {
    id: `npc-${role}-${seed}`,
    seed,
    role,
    appearance,
    motion: {
      shoe,
      voice: footstepVoice(shoe, avatar.bodyType, h),
      strideMul: h,
      walkSpeedMul: +(h * (0.95 + rand() * 0.1)).toFixed(3),
      idlePhase: +(rand() * 4).toFixed(2),
    },
  };
}

/** A crowd: `count` NPCs from a seed, roles round-robin so every pool is used. */
export function makeCrowd(seed: number, count: number, roles: readonly NpcRole[] = NPC_ROLES): NpcSpec[] {
  const r = seededRandom(seed);
  return Array.from({ length: count }, (_, i) => makeNpc(Math.floor(r() * 2 ** 31), roles[i % roles.length]));
}
