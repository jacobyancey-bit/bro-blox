import { PATTERNS, type PatternId, type Weave } from './fabric';
/**
 * The avatar golden rules, and the only looks the game may show.
 *
 * Everyone (the player, townspeople, drivers) is one approved head on one approved outfit body, on one shared
 * skeleton, playing one shared set of motions. Changing outfit swaps the whole body below the neck, so there is
 * never a layer of clothes that could poke through another. Built by blender/scripts/avatars/.
 */
export interface AvatarLook {
  outfit: OutfitId;
  /** The face. It also decides the body and the way of moving: a male face gets the male cut, a female face the female cut. */
  head: HeadId;
  style: HairId; skin: string; hair: string; eyes: string; cloth: string | null;
  /** Trousers. Null follows the outfit, or a colour that goes with a dyed top. */
  legs: string | null;
  hat: HatId | null; hatColor: string | null; hatTrim: string | null; hatPattern: PatternId;
  glasses: GlassesId | null; frame: string; lens: string; shade: ShadeId;
  earrings: EarringId | null; jewelry: JewelryId | null; metal: string; gem: string;
}

export const OUTFITS = [
  { id: 'jacket', name: 'Navy jacket and jeans' },
  { id: 'tee', name: 'T-shirt and shorts' },
  { id: 'leather', name: 'Black jacket and boots' },
  { id: 'pilot', name: 'Pilot uniform' },
  { id: 'police', name: 'Officer uniform' },
] as const;
export type OutfitId = (typeof OUTFITS)[number]['id'];
export const HEADS = [{ id: 'boy', name: 'Male' }, { id: 'girl', name: 'Female' }] as const;
export type HeadId = (typeof HEADS)[number]['id'];
/** Every hairstyle is one closed 3D piece, shaped all the way round the head, and fits either face. */
export const HAIRSTYLES = [
  { id: 'layered', name: 'Short layered' }, { id: 'spiky', name: 'Spiky' }, { id: 'tousled', name: 'Tousled' }, { id: 'bob', name: 'Bob' }, { id: 'long', name: 'Long with fringe' }, { id: 'tails', name: 'Pigtails' },
] as const;
export type HairId = (typeof HAIRSTYLES)[number]['id'];
/** Head wear. Hair is pressed inside it and comes out at its edge (engine/hatFit); a wrap gathers all of it up. `weave` is what it is made of; only cloth takes a pattern. */
export const HATS = [
  { id: 'cap', name: 'Cap', weave: 'cotton' }, { id: 'beanie', name: 'Beanie', weave: 'knit' }, { id: 'buckethat', name: 'Bucket hat', weave: 'denim' }, { id: 'visor', name: 'Sun visor', weave: 'cotton' },
  { id: 'sunhat', name: 'Sun hat', weave: 'straw' }, { id: 'boater', name: 'Boater', weave: 'straw' }, { id: 'westernhat', name: 'Western hat', weave: 'leather' }, { id: 'tophat', name: 'Top hat', weave: 'satin' }, { id: 'beret', name: 'Beret', weave: 'felt' },
  { id: 'hardhat', name: 'Hard hat', weave: 'plastic' }, { id: 'chefhat', name: 'Chef hat', weave: 'cotton' }, { id: 'pilotcap', name: 'Pilot cap', weave: 'felt' }, { id: 'officercap', name: 'Officer cap', weave: 'felt' },
  { id: 'headband', name: 'Sports headband', weave: 'knit' }, { id: 'bowband', name: 'Bow headband', weave: 'satin' }, { id: 'bandana', name: 'Bandana', weave: 'cotton' }, { id: 'headwrap', name: 'Head wrap', weave: 'cotton' },
  { id: 'headphones', name: 'Headphones', weave: 'plastic' }, { id: 'earmuffs', name: 'Earmuffs', weave: 'fur' }, { id: 'catears', name: 'Cat ears', weave: 'fur' }, { id: 'hairclips', name: 'Hair clips', weave: 'metal' }, { id: 'backbow', name: 'Back bow', weave: 'satin' },
  { id: 'crown', name: 'Crown', weave: 'metal' }, { id: 'flowercrown', name: 'Flower crown', weave: 'felt' }, { id: 'partyhat', name: 'Party hat', weave: 'paper' },
] as const satisfies readonly { id: string; name: string; weave: Weave }[];
export type HatId = (typeof HATS)[number]['id'];

/** Uniform caps keep their own colours. */
export const FIXED_HATS: readonly HatId[] = ['pilotcap', 'officercap'];
export const hatWeave = (id: HatId): Weave => HATS.find((h) => h.id === id)!.weave;
export const takesPattern = (id: HatId): boolean => !FIXED_HATS.includes(id) && !['plastic', 'metal', 'straw', 'fur'].includes(hatWeave(id)) && id !== 'flowercrown';
export const HAT_COLORS = ['#7d1f2d', '#b8432f', '#c8811f', '#d9b43c', '#3d6b3a', '#1c4f4a', '#1f5f8a', '#22305c', '#5a2f6e', '#a8446f', '#6b4226', '#24262c', '#8b8f96', '#efe6d4'] as const;

export const GLASSES = [{ id: 'round', name: 'Round' }, { id: 'square', name: 'Square' }, { id: 'teardrop', name: 'Teardrop' }, { id: 'cateye', name: 'Cat eye' }, { id: 'sport', name: 'Sport' }] as const;
export type GlassesId = (typeof GLASSES)[number]['id'];
/** How much you can see through the lenses. */
export const SHADES = [{ id: 'clear', name: 'See-through', opacity: 0.1 }, { id: 'tinted', name: 'Tinted', opacity: 0.5 }, { id: 'dark', name: 'Darkened', opacity: 0.94 }] as const;
export type ShadeId = (typeof SHADES)[number]['id'];
export const LENS_COLORS = ['#16181d', '#5a3a22', '#2f6f8f', '#3f7a4c', '#b0446a', '#c98a24', '#6a4a9c', '#b3372f'] as const;
export const FRAME_COLORS = ['#1b1c20', '#6b3f22', '#c9a13b', '#aab0b8', '#a3283a', '#1f5f8a', '#2f6b5e', '#d77f9e', '#f3efe6'] as const;
export const EARRINGS = [{ id: 'stud', name: 'Studs' }, { id: 'hoop', name: 'Hoops' }, { id: 'drop', name: 'Drops' }, { id: 'star', name: 'Stars' }] as const;
export type EarringId = (typeof EARRINGS)[number]['id'];
export const JEWELRY = [{ id: 'nosestud', name: 'Nose stud' }, { id: 'nosering', name: 'Nose ring' }, { id: 'browbar', name: 'Eyebrow bar' }, { id: 'forehead', name: 'Forehead gems' }, { id: 'cheeks', name: 'Cheek gems' }] as const;
export type JewelryId = (typeof JEWELRY)[number]['id'];
export const METALS = ['#d9ad45', '#c9ced6', '#c98468', '#3a3d44'] as const;
export const GEMS = ['#e8f4ff', '#c22f4a', '#2f62c9', '#2c9a63', '#8a4fc4', '#e59a2f', '#f0ece2', '#1f2126'] as const;
export const EYE_COLORS = ['#5a3216', '#2f1c10', '#8a5a24', '#3f7f4f', '#2f6fb0', '#6b7f92', '#6d4fa3'] as const;
/** What still shows once the hat is on: muffs hide earrings, low bands hide forehead gems. */
export const wornEarrings = (l: AvatarLook): EarringId | null => (l.hat === 'headphones' || l.hat === 'earmuffs' ? null : l.earrings);
export const wornJewelry = (l: AvatarLook): JewelryId | null => (l.jewelry === 'forehead' && l.hat && !['backbow', 'hairclips', 'catears', 'earmuffs', 'headphones', 'bowband', 'partyhat'].includes(l.hat) ? null : l.jewelry);
/** The body cut that goes with the face. */
export const bodyKey = (l: AvatarLook): string => (l.head === 'girl' ? `${l.outfit}_f` : l.outfit);

export const SKIN_TONES = ['#f6cdb6', '#e9b592', '#cf9468', '#a56b43', '#7b4a2c', '#553220'] as const;
export const HAIR_COLORS = ['#23262b', '#4a2f20', '#7a4a28', '#b5803f', '#d9b36a', '#a33a24', '#8d8f94'] as const;
/** Clothes keep their own colours (null) or take one tint. */
export const CLOTH_COLORS = ['#3f6b8f', '#4f7f5a', '#a8483c', '#c08a3a', '#75608f', '#5f6670'] as const;

export const LEG_COLORS = ['#3b5276', '#33363d', '#a58d68', '#5e4937', '#6d7684', '#4c5a45'] as const;
/** What each outfit has on its feet, and the main colour of it. The model is painted to match (shoes.py). */
export const SHOES: Record<OutfitId, { name: string; male: string; female: string }> = {
  jacket: { name: 'White and navy sneakers', male: '#e0e0db', female: '#e0e0db' }, tee: { name: 'Blue or white sneakers', male: '#335280', female: '#edebe6' },
  leather: { name: 'Brown lace-up boots', male: '#784a29', female: '#784a29' }, pilot: { name: 'Chestnut dress shoes', male: '#733c20', female: '#733c20' }, police: { name: 'Grey duty shoes', male: '#80858c', female: '#80858c' },
};
/** How each pair sounds on the ground. */
export const SHOE_SOUND: Record<OutfitId, 'sneakers' | 'boots' | 'loafers'> = { jacket: 'sneakers', tee: 'sneakers', leather: 'boots', pilot: 'loafers', police: 'loafers' };
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export const colorGap = (a: string, b: string): number => { const x = rgb(a), y = rgb(b); return Math.hypot(...x.map((v, i) => v - y[i])); };
const OWN_LEGS: Record<OutfitId, string> = { jacket: '#3d3d3b', tee: '#5c6470', leather: '#5a5a5e', pilot: '#232524', police: '#2c2833' };
/** The trouser colour to dye with, or null to leave the cloth as made. Always one that shows up against the top and the shoes. */
export function trouserColor(l: AvatarLook): string | null {
  if (l.legs) return l.legs;
  const shoe = SHOES[l.outfit][l.head === 'girl' ? 'female' : 'male'];
  if (!l.cloth) return l.outfit === 'tee' ? (l.head === 'girl' ? LEG_COLORS[1] : LEG_COLORS[2]) : null;
  if (l.outfit === 'pilot' || l.outfit === 'police') return null;
  return [...LEG_COLORS].sort((a, b) => Math.min(colorGap(b, l.cloth!), colorGap(b, shoe)) - Math.min(colorGap(a, l.cloth!), colorGap(a, shoe)))[0];
}
/** The colour the trousers end up. */
export const legsLook = (l: AvatarLook): string => trouserColor(l) ?? OWN_LEGS[l.outfit];

/** The owner's pick, number 4 of the eight shown on 25 December 2026. */
export const DEFAULT_LOOK: AvatarLook = { outfit: 'jacket', head: 'boy', style: 'spiky', skin: SKIN_TONES[2], hair: HAIR_COLORS[0], eyes: EYE_COLORS[0], cloth: null, legs: null, hat: null, hatColor: null, hatTrim: null, hatPattern: 'plain', glasses: null, frame: FRAME_COLORS[0], lens: LENS_COLORS[0], shade: 'clear', earrings: null, jewelry: null, metal: METALS[0], gem: GEMS[0] };
export const AVATAR_HEIGHT_FT = 5.25;

/** Every move the game asks for, and the one clip everybody plays for it. */
export const MOVES = {
  stand: 'Idle_Loop', walk: 'Walk_Loop', run: 'Jog_Fwd_Loop', crouch: 'Crouch_Idle_Loop', crouch_walk: 'Crouch_Fwd_Loop', jump: 'Jump_Loop',
  interact: 'Interact', talk: 'Idle_Talking_Loop', work: 'Fixing_Kneeling', sit: 'Sitting_Idle_Loop', drive: 'Driving_Loop', push: 'Push_Loop', party: 'Dance_Loop',
} as const;
export type Move = keyof typeof MOVES;
export const MOVE_NAMES: Record<Move, string> = {
  stand: 'Stand', walk: 'Walk', run: 'Run', crouch: 'Crouch', crouch_walk: 'Crouch walk', jump: 'Jump', interact: 'Interact', talk: 'Talk', work: 'Kneel and work', sit: 'Sit', drive: 'Drive', push: 'Push', party: 'Dance',
};

/** Moves an outfit is too bulky for, and what is played in their place. */
const TOO_BULKY: Partial<Record<OutfitId, Partial<Record<Move, Move>>>> = { police: { party: 'talk' } };
export const allowedMove = (outfit: OutfitId, m: Move): Move => TOO_BULKY[outfit]?.[m] ?? m;

export interface GoldenRule { id: string; rule: string; how: string }
export const AVATAR_GOLDEN_RULES: readonly GoldenRule[] = [
  { id: 'A1', rule: 'Only approved avatars appear.', how: 'Every person is a head and an outfit from the approved list. The old round-headed doll is retired and cannot be chosen, saved or spawned.' },
  { id: 'A2', rule: 'Everyone moves the same way.', how: 'One skeleton, one height and one clip per move for the player, townspeople and drivers. Male and female bodies add their own sway on top.' },
  { id: 'A3', rule: 'Every avatar can do every move.', how: 'Stand, walk, run, crouch, crouch walk, jump, interact, talk, kneel and work, sit, drive, push and dance.' },
  { id: 'A4', rule: 'Outfits change at any time.', how: 'Changing outfit swaps the whole body below the neck and keeps the head, skin tone and hair colour.' },
  { id: 'A5', rule: 'Nothing pokes through.', how: 'Clothes are never layered over a body. Arms, hands and hair are measured against the body in every move, and may touch it by an inch at most.' },
  { id: 'A6', rule: 'Skin matches from face to hands.', how: 'One skin tone colours the head, neck, arms and hands together.' },
  { id: 'A7', rule: 'Faces are clear, and nobody is bald or undressed.', how: 'A head needs hair and sharp eyes before it joins the list. Every outfit is a full set of clothes.' },
  { id: 'A8', rule: 'Hair is 3D from every side.', how: 'Each hairstyle is one closed piece with real locks at the front, sides, back and top. A smooth cap does not pass, and the back gets the most detail because that is the side you see most.' },
  { id: 'A9', rule: 'Hair moves and rests on the body.', how: 'It swings when you walk, turn, jump and crouch, falls with gravity, and lies on the shoulders and back without sinking in.' },
  { id: 'A10', rule: 'The neck is part of the head.', how: 'Head and neck are one sculpted piece that runs down inside the clothes and bends with the body. No tubes, gaps or steps.' },
  { id: 'A11', rule: 'Hair reacts to what is worn on the head.', how: 'Every hat, cap, band and wrap fits every hairstyle. Hair is pressed inside it and falls out below the edge. Pigtails move down to clear the brim, and a head wrap gathers all the hair up.' },
  { id: 'A12', rule: 'A band never changes the shape of the head.', how: 'Headbands, bows and headphones sit on the hair without squeezing it upward, and the hair falls over a sports headband.' },
  { id: 'A13', rule: 'Hair is made of fine strands.', how: 'Many thin locks swing separately. Thick solid clumps do not pass.' },
  { id: 'A14', rule: 'Body and movement match the face.', how: 'A male face always gets the male cut of an outfit and male movement. A female face always gets the female cut and female movement. Hair never decides it.' },
  { id: 'A15', rule: 'Faces are alive.', how: 'Everyone blinks, looks around, shows feelings and moves their mouth to the words they say. A frozen face does not pass.' },
  { id: 'A16', rule: 'Voices stay on this computer.', how: 'Speech uses only voices installed on the device, or soft made-up syllables. Nothing anyone says is sent online.' },
  { id: 'A17', rule: 'Glasses and jewelry fit the face.', how: 'Each piece is shaped on the face that wears it. Lenses can be see-through, tinted or dark. Something a hat would cover is taken off, not pushed through.' },
  { id: 'A18', rule: 'A new avatar joins only with your approval.', how: 'It has to pass every other rule first. Then you see it next to the others doing every move.' },
  { id: 'A19', rule: 'Everyone wears real shoes.', how: 'Each outfit has its own modelled pair with a sole, toe cap, tongue, laces and heel, standing on the ground. They never match the trousers, so you can always see them. Painted feet or socks do not pass. A barefoot avatar joins only with modelled toes that bend as it walks.' },
  { id: 'A20', rule: 'Hands hold and touch things properly.', how: 'Fingers close round a handle with the wrist turned the right way, and open palms land flat on the wall, car or ledge in front.' },
  { id: 'A21', rule: 'Moves have weight.', how: 'Walking and running speed up and slow down, the stance is relaxed, and stumbles, falls and landings play out in full. Nobody drops off an edge standing stiff.' },
];

const has = <T extends { id: string }>(xs: readonly T[], id: unknown): boolean => xs.some((x) => x.id === id);
const hex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
/** Any saved or generated look, forced onto the approved list. */
export function approvedLook(raw: unknown): AvatarLook {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    outfit: has(OUTFITS, r.outfit) ? (r.outfit as OutfitId) : DEFAULT_LOOK.outfit,
    head: has(HEADS, r.head) ? (r.head as HeadId) : DEFAULT_LOOK.head,
    style: has(HAIRSTYLES, r.style) ? (r.style as HairId) : DEFAULT_LOOK.style,
    skin: hex(r.skin) ? r.skin : DEFAULT_LOOK.skin,
    hair: hex(r.hair) ? r.hair : DEFAULT_LOOK.hair,
    cloth: hex(r.cloth) ? r.cloth : null, legs: hex(r.legs) ? r.legs : null,
    hat: has(HATS, r.hat) ? (r.hat as HatId) : null,
    hatColor: hex(r.hatColor) ? r.hatColor : null,
    hatTrim: hex(r.hatTrim) ? r.hatTrim : null,
    hatPattern: has(PATTERNS, r.hatPattern) ? (r.hatPattern as PatternId) : 'plain',
    eyes: hex(r.eyes) ? r.eyes : DEFAULT_LOOK.eyes,
    glasses: has(GLASSES, r.glasses) ? (r.glasses as GlassesId) : null,
    frame: hex(r.frame) ? r.frame : DEFAULT_LOOK.frame,
    lens: hex(r.lens) ? r.lens : DEFAULT_LOOK.lens,
    shade: has(SHADES, r.shade) ? (r.shade as ShadeId) : 'clear',
    earrings: has(EARRINGS, r.earrings) ? (r.earrings as EarringId) : null,
    jewelry: has(JEWELRY, r.jewelry) ? (r.jewelry as JewelryId) : null,
    metal: hex(r.metal) ? r.metal : DEFAULT_LOOK.metal,
    gem: hex(r.gem) ? r.gem : DEFAULT_LOOK.gem,
  };
}

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
/** A townsperson's look: always the same for the same name, never a uniform by accident. */
export function lookFor(key: string, outfit?: OutfitId): AvatarLook {
  let h = hash(key);
  const pick = <T,>(xs: readonly T[]): T => { h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0; return xs[h % xs.length]; };
  const everyday: readonly OutfitId[] = ['jacket', 'tee', 'leather'];
  const head = pick(HEADS).id, her = head === 'girl';
  const style = pick<HairId>(her ? ['bob', 'long', 'tails'] : ['layered', 'spiky', 'tousled']);
  const hat = pick<HatId | null>([null, null, null, null, 'cap', 'beanie', 'buckethat', 'bandana', 'headband', ...(her ? (['sunhat', 'headwrap', 'backbow', 'bowband'] as const) : (['westernhat', 'boater', 'beret', 'cap'] as const))]);
  return approvedLook({
    head, style, hat, skin: pick(SKIN_TONES), hair: pick(HAIR_COLORS), eyes: pick(EYE_COLORS), outfit: outfit ?? pick(everyday), cloth: pick([null, ...CLOTH_COLORS]),
    hatColor: pick(HAT_COLORS), hatTrim: null, hatPattern: hat && takesPattern(hat) ? pick(PATTERNS).id : 'plain',
    glasses: pick<GlassesId | null>([null, null, null, 'round', 'square', 'cateye', 'teardrop']), frame: pick(FRAME_COLORS), lens: pick(LENS_COLORS), shade: pick(SHADES).id,
    earrings: pick<EarringId | null>(her ? [null, 'stud', 'hoop', 'drop', 'star'] : [null, null, null, 'stud']), jewelry: pick<JewelryId | null>([null, null, null, null, 'nosestud']), metal: pick(METALS), gem: pick(GEMS),
  });
}
