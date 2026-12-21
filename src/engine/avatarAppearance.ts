/**
 * AvatarAppearance: the data-driven look of the player's Cozy avatar (face styles, modular hair,
 * accessory, outfit colours), saved under `hearth_and_beam_avatar_v1` and exportable as JSON.
 *
 * It rides on the game's CharacterAppearance as `character.avatar`: `applyAvatarToCharacter` copies its
 * colours and slots onto the legacy fields (so everything that reads those keeps working), and
 * `syncAvatarWithLegacyPatch` keeps it in step when the older Character Studio edits the character.
 * Pure: no DOM, no three.js; storage is passed in.
 */
import type {
  CharacterAppearance,
  HairStyleId,
  ModularLoadout,
} from '../types/character';
import type { BrowStyleId, EyeStyleId, MouthStyleId } from '../types/appearanceV2';
import { resolveModularLoadout } from './avatarSockets';
import { HAIR_MODEL_IDS, isHairModelId, type HairModelId } from './hairModels';

export const AVATAR_STORAGE_KEY = 'hearth_and_beam_avatar_v1';
export const AVATAR_EXPORT_FORMAT = 'hearth_and_beam_avatar';
export const AVATAR_SCHEMA_VERSION = 1;

export const HAIR_BASES = ['none', 'parted', 'bob', 'short', 'curly'] as const;
export const HAIR_BACKS = ['ponytail', 'bun', 'twin_tails', 'none'] as const;
export const AVATAR_ACCESSORIES = ['bow', 'beanie', 'cap', 'none'] as const;
export const AVATAR_EYE_STYLES = ['round', 'sparkle', 'happy', 'sleepy', 'glasses'] as const;
export const AVATAR_BROW_STYLES = ['soft', 'arched', 'determined', 'none'] as const;
export const AVATAR_MOUTH_STYLES = ['smile', 'grin', 'cat', 'neutral'] as const;
export const AVATAR_BLUSH_STYLES = ['soft', 'freckles', 'none'] as const;
export const AVATAR_BODY_TYPES = ['balanced', 'petite', 'athletic', 'broad', 'tall'] as const;
export const AVATAR_HEAD_SHAPES = ['round', 'oval', 'heart', 'square'] as const;
export const AVATAR_EAR_STYLES = ['round', 'pointed', 'cat', 'bear'] as const;
export const AVATAR_NOSE_STYLES = ['button', 'soft', 'perky', 'none'] as const;

export type HairBase = (typeof HAIR_BASES)[number];
export type HairBack = (typeof HAIR_BACKS)[number];
export type AvatarAccessory = (typeof AVATAR_ACCESSORIES)[number];
export type AvatarEyeStyle = (typeof AVATAR_EYE_STYLES)[number];
export type AvatarBrowStyle = (typeof AVATAR_BROW_STYLES)[number];
export type AvatarMouthStyle = (typeof AVATAR_MOUTH_STYLES)[number];
export type AvatarBlushStyle = (typeof AVATAR_BLUSH_STYLES)[number];
export type AvatarBodyType = (typeof AVATAR_BODY_TYPES)[number];
export type AvatarHeadShape = (typeof AVATAR_HEAD_SHAPES)[number];
export type AvatarEarStyle = (typeof AVATAR_EAR_STYLES)[number];
export type AvatarNoseStyle = (typeof AVATAR_NOSE_STYLES)[number];

export interface AvatarAppearance {
  skinTone: string;
  hairColor: string;
  eyeColor: string;
  topColor: string;
  bottomColor: string;
  shoeColor: string;
  accessoryColor: string;
  hairBase: HairBase;
  hairBack: HairBack;
  accessory: AvatarAccessory;
  eyeStyle: AvatarEyeStyle;
  browStyle: AvatarBrowStyle;
  mouthStyle: AvatarMouthStyle;
  blushStyle: AvatarBlushStyle;
  beltVisible: boolean;
  /** Optional 3D hairstyle (GLB) that replaces the procedural hair once loaded; 'none' = procedural. */
  hairModel: HairModelId;
  /** Body silhouette preset (optional in v1 saves; defaults to 'balanced'). */
  bodyType?: AvatarBodyType;
  /** Head silhouette shape (optional in v1 saves; defaults to 'round'). */
  headShape?: AvatarHeadShape;
  /** Ear shape batch (optional in v1 saves; defaults to 'round'). */
  earStyle?: AvatarEarStyle;
  /** Nose shape batch (optional in v1 saves; defaults to 'button'). */
  noseStyle?: AvatarNoseStyle;
  /** Overall height multiplier (0.85..1.18, default 1.0). */
  heightScale?: number;
  /** Shoulder/torso breadth multiplier (0.85..1.20, default 1.0). */
  shoulderScale?: number;
}

export const AVATAR_COLOR_KEYS = [
  'skinTone',
  'hairColor',
  'eyeColor',
  'topColor',
  'bottomColor',
  'shoeColor',
  'accessoryColor',
] as const satisfies readonly (keyof AvatarAppearance)[];

const ENUM_FIELDS = {
  hairBase: HAIR_BASES,
  hairBack: HAIR_BACKS,
  accessory: AVATAR_ACCESSORIES,
  eyeStyle: AVATAR_EYE_STYLES,
  browStyle: AVATAR_BROW_STYLES,
  mouthStyle: AVATAR_MOUTH_STYLES,
  blushStyle: AVATAR_BLUSH_STYLES,
} as const;

/** The game's default architect (clean bald base head ready for custom hairstyles, overalls). */
export const DEFAULT_AVATAR_APPEARANCE: AvatarAppearance = {
  skinTone: '#f3cfb3',
  hairColor: '#5c3c28',
  eyeColor: '#3b2c22',
  topColor: '#f7efe3',
  bottomColor: '#5b7fa6',
  shoeColor: '#d98a6c',
  accessoryColor: '#ec7f97',
  hairBase: 'none',
  hairBack: 'none',
  accessory: 'none',
  eyeStyle: 'round',
  browStyle: 'soft',
  mouthStyle: 'smile',
  blushStyle: 'soft',
  beltVisible: true,
  hairModel: 'none',
  bodyType: 'balanced',
  headShape: 'round',
  earStyle: 'round',
  noseStyle: 'button',
  heightScale: 1.0,
  shoulderScale: 1.0,
};

// ── Validation ─────────────────────────────────────────────────────────────

/** '#abc' / '#AABBCC' → '#aabbcc'; anything else → null. */
export function normalizeHexColor(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  if (/^#[0-9a-f]{3}$/.test(s)) return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  return null;
}

export interface AvatarValidation {
  /** True when every field was present and valid. */
  ok: boolean;
  /** Always a complete, valid appearance: bad or missing fields fall back to `fallback`. */
  value: AvatarAppearance;
  /** One line per field that was missing or invalid. */
  errors: string[];
}

/** Checks an unknown value field by field; unknown extra fields are ignored. */
export function validateAvatarAppearance(
  raw: unknown,
  fallback: AvatarAppearance = DEFAULT_AVATAR_APPEARANCE
): AvatarValidation {
  const errors: string[] = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, value: { ...fallback }, errors: ['appearance must be an object'] };
  }
  const r = raw as Record<string, unknown>;
  const value = { ...fallback };
  for (const key of AVATAR_COLOR_KEYS) {
    const c = normalizeHexColor(r[key]);
    if (c) value[key] = c;
    else errors.push(`${key}: expected a hex colour like #a1b2c3, got ${JSON.stringify(r[key])}`);
  }
  for (const key of Object.keys(ENUM_FIELDS) as (keyof typeof ENUM_FIELDS)[]) {
    const allowed = ENUM_FIELDS[key] as readonly string[];
    const v = r[key];
    if (typeof v === 'string' && allowed.includes(v)) (value as Record<string, unknown>)[key] = v;
    else errors.push(`${key}: expected one of ${allowed.join(' | ')}, got ${JSON.stringify(v)}`);
  }
  if (typeof r.beltVisible === 'boolean') value.beltVisible = r.beltVisible;
  else errors.push(`beltVisible: expected true or false, got ${JSON.stringify(r.beltVisible)}`);
  // Added after v1 shipped: a save without it is still valid and means "procedural hair".
  if (r.hairModel === undefined) value.hairModel = 'none';
  else if (isHairModelId(r.hairModel)) value.hairModel = r.hairModel;
  else errors.push(`hairModel: expected one of ${HAIR_MODEL_IDS.join(' | ')}, got ${JSON.stringify(r.hairModel)}`);
  // Optional body & head shape batches (backward-compatible with v1 saves).
  if (r.bodyType === undefined) value.bodyType = fallback.bodyType ?? 'balanced';
  else if (typeof r.bodyType === 'string' && (AVATAR_BODY_TYPES as readonly string[]).includes(r.bodyType)) value.bodyType = r.bodyType as AvatarBodyType;
  else errors.push(`bodyType: expected one of ${AVATAR_BODY_TYPES.join(' | ')}, got ${JSON.stringify(r.bodyType)}`);
  if (r.headShape === undefined) value.headShape = fallback.headShape ?? 'round';
  else if (typeof r.headShape === 'string' && (AVATAR_HEAD_SHAPES as readonly string[]).includes(r.headShape)) value.headShape = r.headShape as AvatarHeadShape;
  else errors.push(`headShape: expected one of ${AVATAR_HEAD_SHAPES.join(' | ')}, got ${JSON.stringify(r.headShape)}`);
  if (r.earStyle === undefined) value.earStyle = fallback.earStyle ?? 'round';
  else if (typeof r.earStyle === 'string' && (AVATAR_EAR_STYLES as readonly string[]).includes(r.earStyle)) value.earStyle = r.earStyle as AvatarEarStyle;
  else errors.push(`earStyle: expected one of ${AVATAR_EAR_STYLES.join(' | ')}, got ${JSON.stringify(r.earStyle)}`);
  if (r.noseStyle === undefined) value.noseStyle = fallback.noseStyle ?? 'button';
  else if (typeof r.noseStyle === 'string' && (AVATAR_NOSE_STYLES as readonly string[]).includes(r.noseStyle)) value.noseStyle = r.noseStyle as AvatarNoseStyle;
  else errors.push(`noseStyle: expected one of ${AVATAR_NOSE_STYLES.join(' | ')}, got ${JSON.stringify(r.noseStyle)}`);
  if (r.heightScale === undefined) value.heightScale = fallback.heightScale ?? 1.0;
  else if (typeof r.heightScale === 'number' && Number.isFinite(r.heightScale)) value.heightScale = Math.min(1.18, Math.max(0.85, r.heightScale));
  else errors.push(`heightScale: expected a number, got ${JSON.stringify(r.heightScale)}`);
  if (r.shoulderScale === undefined) value.shoulderScale = fallback.shoulderScale ?? 1.0;
  else if (typeof r.shoulderScale === 'number' && Number.isFinite(r.shoulderScale)) value.shoulderScale = Math.min(1.2, Math.max(0.85, r.shoulderScale));
  else errors.push(`shoulderScale: expected a number, got ${JSON.stringify(r.shoulderScale)}`);
  return { ok: errors.length === 0, value, errors };
}

/** Merges a partial edit and returns a valid appearance (invalid edited fields keep their old value). */
export function patchAvatarAppearance(cur: AvatarAppearance, patch: Partial<AvatarAppearance>): AvatarAppearance {
  return validateAvatarAppearance({ ...cur, ...patch }, cur).value;
}

// ── Storage, export & import ───────────────────────────────────────────────

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

interface AvatarEnvelope {
  format: typeof AVATAR_EXPORT_FORMAT;
  version: number;
  appearance: AvatarAppearance;
}

/** Pretty JSON for sharing (the same envelope is what localStorage holds). */
export function exportAvatarAppearance(a: AvatarAppearance): string {
  const env: AvatarEnvelope = { format: AVATAR_EXPORT_FORMAT, version: AVATAR_SCHEMA_VERSION, appearance: a };
  return JSON.stringify(env, null, 2);
}

export type AvatarImportResult =
  | { ok: true; value: AvatarAppearance; warnings: string[] }
  | { ok: false; error: string };

/**
 * Reads exported JSON (the envelope, or a bare appearance object). Missing or bad fields fall back to
 * `fallback` and are listed as warnings; text that is not an avatar at all is refused.
 */
export function importAvatarAppearance(
  text: string,
  fallback: AvatarAppearance = DEFAULT_AVATAR_APPEARANCE
): AvatarImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: 'That is not valid JSON.' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Expected an avatar object.' };
  }
  const obj = parsed as Record<string, unknown>;
  let body: unknown = obj;
  if ('appearance' in obj || 'format' in obj) {
    if (obj.format !== undefined && obj.format !== AVATAR_EXPORT_FORMAT) {
      return { ok: false, error: `Unknown format "${String(obj.format)}".` };
    }
    if (typeof obj.version === 'number' && obj.version > AVATAR_SCHEMA_VERSION) {
      return { ok: false, error: `Saved by a newer version (v${obj.version}).` };
    }
    body = obj.appearance;
  }
  const v = validateAvatarAppearance(body, fallback);
  const hasKnownField =
    !!body && typeof body === 'object' && Object.keys(DEFAULT_AVATAR_APPEARANCE).some((k) => k in (body as object));
  if (!hasKnownField) return { ok: false, error: 'No avatar fields found.' };
  return { ok: true, value: v.value, warnings: v.errors };
}

/** The saved appearance, or null when nothing (usable) is saved. */
export function loadAvatarAppearance(storage: KeyValueStorage | null | undefined): AvatarAppearance | null {
  if (!storage) return null;
  let raw: string | null = null;
  try {
    raw = storage.getItem(AVATAR_STORAGE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  const res = importAvatarAppearance(raw);
  return res.ok ? res.value : null;
}

export function saveAvatarAppearance(storage: KeyValueStorage | null | undefined, a: AvatarAppearance): boolean {
  if (!storage) return false;
  try {
    storage.setItem(AVATAR_STORAGE_KEY, exportAvatarAppearance(a));
    return true;
  } catch {
    return false;
  }
}

/** localStorage when the page has one (tests and SSR get null). */
export function browserStorage(): KeyValueStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

// ── Presets & randomize ────────────────────────────────────────────────────

export const AVATAR_PRESETS: { id: string; label: string; appearance: AvatarAppearance }[] = [
  { id: 'cozy_builder', label: 'Cozy Builder', appearance: DEFAULT_AVATAR_APPEARANCE },
  {
    id: 'garden_sprout',
    label: 'Garden Sprout',
    appearance: {
      skinTone: '#e0ac82', hairColor: '#c4633e', eyeColor: '#3e7b58', topColor: '#f6e7b4',
      bottomColor: '#6f8f5b', shoeColor: '#8a5630', accessoryColor: '#7eb59e',
      hairBase: 'bob', hairBack: 'twin_tails', accessory: 'none', eyeStyle: 'sparkle',
      browStyle: 'soft', mouthStyle: 'grin', blushStyle: 'freckles', beltVisible: true, hairModel: 'none',
      bodyType: 'petite', headShape: 'round', earStyle: 'pointed', noseStyle: 'button', heightScale: 0.96, shoulderScale: 0.96,
    },
  },
  {
    id: 'night_owl',
    label: 'Night Owl',
    appearance: {
      skinTone: '#8d5524', hairColor: '#2e1f18', eyeColor: '#6c5296', topColor: '#4b4e7a',
      bottomColor: '#2f3550', shoeColor: '#3f352e', accessoryColor: '#a991c7',
      hairBase: 'curly', hairBack: 'none', accessory: 'beanie', eyeStyle: 'glasses',
      browStyle: 'determined', mouthStyle: 'neutral', blushStyle: 'none', beltVisible: false, hairModel: 'none',
      bodyType: 'athletic', headShape: 'oval', earStyle: 'round', noseStyle: 'soft', heightScale: 1.02, shoulderScale: 1.04,
    },
  },
  {
    id: 'sunny_day',
    label: 'Sunny Day',
    appearance: {
      skinTone: '#fde0c8', hairColor: '#d4a359', eyeColor: '#3b6ea5', topColor: '#ffd36e',
      bottomColor: '#7ba7cc', shoeColor: '#f5f0e6', accessoryColor: '#e6735c',
      hairBase: 'short', hairBack: 'none', accessory: 'cap', eyeStyle: 'round',
      browStyle: 'arched', mouthStyle: 'cat', blushStyle: 'soft', beltVisible: false, hairModel: 'none',
      bodyType: 'balanced', headShape: 'heart', earStyle: 'cat', noseStyle: 'perky', heightScale: 1.0, shoulderScale: 1.0,
    },
  },
  {
    id: 'bookworm',
    label: 'Bookworm',
    appearance: {
      skinTone: '#c68652', hairColor: '#a991c7', eyeColor: '#7a5c32', topColor: '#e8d5c4',
      bottomColor: '#8c5a6e', shoeColor: '#5c3818', accessoryColor: '#e295a8',
      hairBase: 'parted', hairBack: 'bun', accessory: 'bow', eyeStyle: 'sleepy',
      browStyle: 'soft', mouthStyle: 'smile', blushStyle: 'soft', beltVisible: false, hairModel: 'none',
      bodyType: 'tall', headShape: 'oval', earStyle: 'round', noseStyle: 'soft', heightScale: 1.05, shoulderScale: 0.96,
    },
  },
];

export const AVATAR_SKIN_TONES = ['#fde0c8', '#f3cfb3', '#e0ac82', '#c68652', '#8d5524', '#5c3818'];
export const AVATAR_HAIR_COLORS = ['#2e1f18', '#5c3c28', '#d4a359', '#c4633e', '#e295a8', '#a991c7', '#7ba7cc', '#7eb59e'];
export const AVATAR_EYE_COLORS = ['#3b2c22', '#7a5c32', '#3b6ea5', '#3e7b58', '#6c5296', '#b8762a', '#262b30', '#a84f6a'];
export const AVATAR_CLOTH_COLORS = [
  '#f7efe3', '#ffd36e', '#e6735c', '#ec7f97', '#a991c7', '#7ba7cc', '#5b7fa6',
  '#6f8f5b', '#7eb59e', '#8c5a6e', '#4b4e7a', '#2f3550', '#8a5630', '#3f352e',
];

/** A random but always-valid look. `rand` returns [0, 1) (Math.random by default; seeded in tests). */
export function randomAvatarAppearance(rand: () => number = Math.random): AvatarAppearance {
  const pick = <T,>(xs: readonly T[]): T => xs[Math.min(xs.length - 1, Math.floor(rand() * xs.length))];
  return {
    skinTone: pick(AVATAR_SKIN_TONES),
    hairColor: pick(AVATAR_HAIR_COLORS),
    eyeColor: pick(AVATAR_EYE_COLORS),
    topColor: pick(AVATAR_CLOTH_COLORS),
    bottomColor: pick(AVATAR_CLOTH_COLORS),
    shoeColor: pick(AVATAR_CLOTH_COLORS),
    accessoryColor: pick(AVATAR_CLOTH_COLORS),
    hairBase: pick(HAIR_BASES),
    hairBack: pick(HAIR_BACKS),
    accessory: pick(AVATAR_ACCESSORIES),
    eyeStyle: pick(AVATAR_EYE_STYLES),
    browStyle: pick(AVATAR_BROW_STYLES),
    mouthStyle: pick(AVATAR_MOUTH_STYLES),
    blushStyle: pick(AVATAR_BLUSH_STYLES),
    beltVisible: rand() < 0.5,
    // A 3D hairstyle about a third of the time; otherwise the procedural base + back combo.
    hairModel: rand() < 0.35 ? pick(HAIR_MODEL_IDS.slice(1)) : 'none',
    bodyType: pick(AVATAR_BODY_TYPES),
    headShape: pick(AVATAR_HEAD_SHAPES),
    earStyle: pick(AVATAR_EAR_STYLES),
    noseStyle: pick(AVATAR_NOSE_STYLES),
    heightScale: Math.round((0.92 + rand() * 0.16) * 20) / 20,
    shoulderScale: Math.round((0.92 + rand() * 0.16) * 20) / 20,
  };
}

// ── Mapping to and from the legacy CharacterAppearance ─────────────────────

const EYE_TO_LEGACY: Record<AvatarEyeStyle, EyeStyleId> = {
  round: 'cozy_round',
  sparkle: 'sparkle_oval',
  happy: 'gentle_arch',
  sleepy: 'sleepy_warm',
  glasses: 'cozy_round',
};
const EYE_FROM_LEGACY: Record<EyeStyleId, AvatarEyeStyle> = {
  cozy_round: 'round',
  sparkle_oval: 'sparkle',
  gentle_arch: 'happy',
  sleepy_warm: 'sleepy',
};
const BROW_TO_LEGACY: Record<AvatarBrowStyle, BrowStyleId> = {
  soft: 'soft_arc',
  arched: 'cheerful_lift',
  determined: 'straight_neat',
  none: 'soft_arc',
};
const BROW_FROM_LEGACY: Record<BrowStyleId, AvatarBrowStyle> = {
  soft_arc: 'soft',
  cheerful_lift: 'arched',
  straight_neat: 'determined',
};
const MOUTH_TO_LEGACY: Record<AvatarMouthStyle, MouthStyleId> = {
  smile: 'warm_smile',
  grin: 'cozy_grin',
  cat: 'warm_smile',
  neutral: 'calm_neutral',
};
const MOUTH_FROM_LEGACY: Record<MouthStyleId, AvatarMouthStyle> = {
  warm_smile: 'smile',
  cozy_grin: 'grin',
  calm_neutral: 'neutral',
  surprised_o: 'neutral',
};
const HAIR_FROM_LEGACY: Record<HairStyleId, { hairBase: HairBase; hairBack: HairBack }> = {
  none: { hairBase: 'none', hairBack: 'none' },
  ponytail: { hairBase: 'parted', hairBack: 'ponytail' },
  bob: { hairBase: 'bob', hairBack: 'none' },
  bun: { hairBase: 'parted', hairBack: 'bun' },
  long: { hairBase: 'parted', hairBack: 'none' },
  short: { hairBase: 'short', hairBack: 'none' },
  spacebuns: { hairBase: 'bob', hairBack: 'bun' },
  braids: { hairBase: 'parted', hairBack: 'twin_tails' },
  curly: { hairBase: 'curly', hairBack: 'none' },
};

/** The closest single legacy hairstyle (for code that only knows `hairStyle`, e.g. thumbnails). */
export function legacyHairStyleFor(base: HairBase, back: HairBack): HairStyleId {
  if (back === 'ponytail') return 'ponytail';
  if (back === 'bun') return 'bun';
  if (back === 'twin_tails') return 'braids';
  if (base === 'none') return 'none';
  return base === 'parted' ? 'long' : base;
}

function blushToLegacy(b: AvatarBlushStyle): { hasBlush: boolean; hasFreckles: boolean } {
  return { hasBlush: b === 'soft', hasFreckles: b === 'freckles' };
}
function blushFromLegacy(hasBlush: boolean | undefined, hasFreckles: boolean | undefined): AvatarBlushStyle {
  if (hasFreckles) return 'freckles';
  return hasBlush === false ? 'none' : 'soft';
}

const isAvatarAccessory = (id: string | undefined): id is AvatarAccessory =>
  !!id && (AVATAR_ACCESSORIES as readonly string[]).includes(id);

/** First-run seed: the closest AvatarAppearance to a character saved before this schema existed. */
export function characterToAvatar(c: CharacterAppearance): AvatarAppearance {
  const loadout = resolveModularLoadout(c);
  const hairStyle = (loadout.hair.itemId || c.hairStyle) as HairStyleId;
  const hair = HAIR_FROM_LEGACY[hairStyle] ?? HAIR_FROM_LEGACY.ponytail;
  const headTop = loadout.headTop.itemId;
  const draft: AvatarAppearance = {
    skinTone: c.skinTone,
    hairColor: loadout.hair.color || c.hairColor,
    eyeColor: c.eyeColor ?? DEFAULT_AVATAR_APPEARANCE.eyeColor,
    topColor: loadout.top.color || c.topColor,
    bottomColor: loadout.bottom.color || c.bottomColor,
    shoeColor: loadout.shoes.color || c.shoeColor,
    accessoryColor: loadout.headTop.color || DEFAULT_AVATAR_APPEARANCE.accessoryColor,
    ...hair,
    accessory: isAvatarAccessory(headTop) ? headTop : 'none',
    eyeStyle: EYE_FROM_LEGACY[c.eyeStyle ?? 'cozy_round'] ?? 'round',
    browStyle: BROW_FROM_LEGACY[c.browStyle ?? 'soft_arc'] ?? 'soft',
    mouthStyle: MOUTH_FROM_LEGACY[c.mouthStyle ?? 'warm_smile'] ?? 'smile',
    blushStyle: blushFromLegacy(c.hasBlush, c.hasFreckles),
    beltVisible: loadout.belt.itemId !== 'none',
    hairModel: 'none',
  };
  return validateAvatarAppearance(draft).value;
}

/**
 * The character with `avatar` attached and every legacy field it governs set to match: colours, hair,
 * face styles, the HEAD_TOP slot (bow / beanie / cap) and the belt. Other slots (outerwear, neck, back…)
 * and non-avatar fields are kept.
 */
export function applyAvatarToCharacter(c: CharacterAppearance, a: AvatarAppearance): CharacterAppearance {
  const base = resolveModularLoadout(c);
  const hairStyle = legacyHairStyleFor(a.hairBase, a.hairBack);
  const headTop = isAvatarAccessory(base.headTop.itemId) || a.accessory !== 'none'
    ? { itemId: a.accessory, color: a.accessoryColor }
    : base.headTop; // a hard hat / crown from the Character Studio stays until an accessory is picked
  // Outerwear tinted like the old top / bottom colour (overalls follow the bottoms) keeps following it.
  const outerColor =
    base.outer.color && base.outer.color.toLowerCase() === c.bottomColor.toLowerCase()
      ? a.bottomColor
      : base.outer.color && base.outer.color.toLowerCase() === c.topColor.toLowerCase()
      ? a.topColor
      : base.outer.color;
  const loadout: ModularLoadout = {
    ...base,
    outer: { ...base.outer, color: outerColor },
    hair: { itemId: hairStyle, color: a.hairColor },
    headTop,
    top: { ...base.top, color: a.topColor },
    bottom: { ...base.bottom, color: a.bottomColor },
    shoes: { ...base.shoes, color: a.shoeColor },
    belt: a.beltVisible
      ? { ...base.belt, itemId: base.belt.itemId === 'none' ? 'toolbelt' : base.belt.itemId }
      : { ...base.belt, itemId: 'none' },
  };
  return {
    ...c,
    avatar: a,
    skinTone: a.skinTone,
    hairColor: a.hairColor,
    eyeColor: a.eyeColor,
    topColor: a.topColor,
    bottomColor: a.bottomColor,
    shoeColor: a.shoeColor,
    hairStyle,
    eyeStyle: EYE_TO_LEGACY[a.eyeStyle],
    browStyle: BROW_TO_LEGACY[a.browStyle],
    mouthStyle: MOUTH_TO_LEGACY[a.mouthStyle],
    ...blushToLegacy(a.blushStyle),
    hasToolbelt: a.beltVisible,
    modularLoadout: loadout,
  };
}

/**
 * The older Character Studio edits legacy fields directly. This carries such a patch into the avatar,
 * field by field, so the two editors never disagree. A patch that already sets `avatar` wins as is.
 */
export function syncAvatarWithLegacyPatch(
  a: AvatarAppearance,
  patch: Partial<CharacterAppearance>
): AvatarAppearance {
  if (patch.avatar) return patch.avatar;
  const next: Partial<AvatarAppearance> = {};
  if (patch.skinTone !== undefined) next.skinTone = patch.skinTone;
  if (patch.hairColor !== undefined) next.hairColor = patch.hairColor;
  if (patch.eyeColor !== undefined) next.eyeColor = patch.eyeColor;
  if (patch.topColor !== undefined) next.topColor = patch.topColor;
  if (patch.bottomColor !== undefined) next.bottomColor = patch.bottomColor;
  if (patch.shoeColor !== undefined) next.shoeColor = patch.shoeColor;
  // Legacy ids are coarser than the avatar's (bob + ponytail and parted + ponytail are both 'ponytail'):
  // only a real change of the legacy id moves the avatar, so re-sending the same id loses nothing.
  if (patch.hairStyle !== undefined && patch.hairStyle !== legacyHairStyleFor(a.hairBase, a.hairBack)) {
    Object.assign(next, HAIR_FROM_LEGACY[patch.hairStyle] ?? {});
    next.hairModel = 'none'; // picking a hairstyle in the older studio means that hairstyle, not the 3D one
  }
  if (patch.eyeStyle !== undefined && patch.eyeStyle !== EYE_TO_LEGACY[a.eyeStyle]) next.eyeStyle = EYE_FROM_LEGACY[patch.eyeStyle];
  if (patch.browStyle !== undefined && patch.browStyle !== BROW_TO_LEGACY[a.browStyle]) next.browStyle = BROW_FROM_LEGACY[patch.browStyle];
  if (patch.mouthStyle !== undefined && patch.mouthStyle !== MOUTH_TO_LEGACY[a.mouthStyle]) next.mouthStyle = MOUTH_FROM_LEGACY[patch.mouthStyle];
  if (patch.hasBlush !== undefined || patch.hasFreckles !== undefined) {
    const cur = blushToLegacy(a.blushStyle);
    const hasBlush = patch.hasBlush ?? cur.hasBlush;
    const hasFreckles = patch.hasFreckles ?? cur.hasFreckles;
    if (hasBlush !== cur.hasBlush || hasFreckles !== cur.hasFreckles) next.blushStyle = blushFromLegacy(hasBlush, hasFreckles);
  }
  if (patch.hasToolbelt !== undefined) next.beltVisible = patch.hasToolbelt;
  const lo = patch.modularLoadout;
  if (lo?.headTop) {
    if (isAvatarAccessory(lo.headTop.itemId)) next.accessory = lo.headTop.itemId;
    if (lo.headTop.color) next.accessoryColor = lo.headTop.color;
  }
  if (lo?.belt) next.beltVisible = lo.belt.itemId !== 'none';
  if (lo?.hair?.color) next.hairColor = lo.hair.color;
  if (lo?.top?.color) next.topColor = lo.top.color;
  if (lo?.bottom?.color) next.bottomColor = lo.bottom.color;
  if (lo?.shoes?.color) next.shoeColor = lo.shoes.color;
  return patchAvatarAppearance(a, next);
}
