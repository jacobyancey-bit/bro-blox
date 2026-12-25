/** The avatar golden rules, enforced. */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import clearance from '../../data/avatarClearance.json';
import { allowedMove, approvedLook, AVATAR_GOLDEN_RULES, bodyKey, CLOTH_COLORS, colorGap, DEFAULT_LOOK, EARRINGS, GLASSES, HAIRSTYLES, HATS, HEADS, JEWELRY, legsLook, lookFor, MOVES, OUTFITS, SHOES, wornEarrings, wornJewelry, type AvatarLook, type Move } from '../avatarRules';
import { beatsFor } from '../avatarVoice';
import { FEELINGS, FaceRig, featureMaterial, feelingFor } from '../faceRig';
import { fitHair, hairLimit, toHead, type HatData } from '../hatFit';
import { CAST } from '../downtown/cast';

const DIR = 'public/models/avatars';
interface Glb { json: any; bin: Buffer }
const glb = (name: string): Glb => { const b = readFileSync(`${DIR}/${name}.glb`), n = b.readUInt32LE(12); return { json: JSON.parse(b.subarray(20, 20 + n).toString()), bin: b.subarray(28 + n) }; };
const TYPES: Record<number, any> = { 5121: Uint8Array, 5125: Uint32Array, 5126: Float32Array }, SIZE: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const read = ({ json, bin }: Glb, i: number) => { const a = json.accessors[i], v = json.bufferViews[a.bufferView], T = TYPES[a.componentType], n = a.count * SIZE[a.type], at = (v.byteOffset ?? 0) + (a.byteOffset ?? 0); return new T(bin.buffer.slice(bin.byteOffset + at, bin.byteOffset + at + n * T.BYTES_PER_ELEMENT)); };
const looks: AvatarLook[] = OUTFITS.flatMap((o) => HEADS.map((h) => ({ ...DEFAULT_LOOK, outfit: o.id, head: h.id })));

describe('avatar golden rules', () => {
  it('has a file for every approved choice, and no file outside the list', () => {
    const want = new Set([...looks.map((l) => `body_${bodyKey(l)}`), ...HEADS.map((h) => `head_${h.id}`), ...HAIRSTYLES.map((h) => `hair_${h.id}`), ...HATS.map((h) => `hat_${h.id}`),
      ...HEADS.flatMap((h) => [...GLASSES.map((g) => `glasses_${g.id}_${h.id}`), ...EARRINGS.map((g) => `earrings_${g.id}_${h.id}`), ...JEWELRY.map((g) => `jewelry_${g.id}_${h.id}`)])]);
    expect(new Set(readdirSync(DIR).filter((f) => f.endsWith('.glb')).map((f) => f.slice(0, -4)))).toEqual(want);
  });
  it('A1: anything unknown falls back to an approved look', () => {
    expect(approvedLook({ outfit: 'doll', head: 'round', style: 'bald', hat: 'x', glasses: 1, skin: 'red' })).toEqual(DEFAULT_LOOK);
    expect(approvedLook(null)).toEqual(DEFAULT_LOOK);
    for (const c of CAST) { const l = lookFor(c.name); expect(approvedLook(l)).toEqual(l); expect(lookFor(c.name)).toEqual(l); }
  });
  it('A2, A3: every body has the same joints and every move', () => {
    const names = looks.map((l) => glb(`body_${bodyKey(l)}`).json.nodes.filter((n: any) => n.name !== 'Body').map((n: any) => n.name).join());
    expect(new Set(names).size).toBe(1);
    expect(existsSync('public/packs/animations/UAL1_Standard.glb')).toBe(true);
    const clips = new Set(glb('../../packs/animations/UAL1_Standard').json.animations.map((a: any) => a.name));
    for (const c of Object.values(MOVES)) expect(clips.has(c), c).toBe(true);
  });
  it('A5: arms touch the body by an inch at most in every move', () => {
    for (const l of looks) for (const m of Object.keys(MOVES) as Move[]) expect((clearance as any)[bodyKey(l)][allowedMove(l.outfit, m)].arm, `${bodyKey(l)} ${m}`).toBeLessThanOrEqual(1);
  });
  it('A11: hair stays inside every hat, on every hairstyle', () => {
    for (const s of HAIRSTYLES) {
      const g = glb(`hair_${s.id}`), p = g.json.meshes[0].primitives[0], col = read(g, p.attributes.COLOR_0), position = read(g, p.attributes.POSITION), tag = new Uint8Array(position.length / 3).map((_, i) => 255 - col[i * 4 + 3]), index = read(g, p.indices);
      for (const h of HATS) {
        const hat = glb(`hat_${h.id}`).json.extras as HatData, f = fitHair({ position, index, tag, chains: g.json.extras.chains }, hat);
        let out = 0;
        const used = new Set(f.index);
        for (const i of used) {
          if (tag[i] === 1 || tag[i] === 2) continue;
          const [th, ph, r] = toHead(hat.center, f.position[i * 3], f.position[i * 3 + 1], f.position[i * 3 + 2]);
          if (ph > -0.55) out = Math.max(out, r - hairLimit(hat, th, ph));
        }
        expect(f.index.length, `${h.id} on ${s.id} leaves hair`).toBeGreaterThan(300);
        expect(out, `${h.id} on ${s.id}`).toBeLessThan(0.02);
      }
    }
  });
  it('A14: the face decides the body and the hair, never the other way round', () => {
    for (const l of looks) expect(bodyKey(l).endsWith('_f')).toBe(l.head === 'girl');
    for (let i = 0; i < 300; i++) { const l = lookFor(`p${i}`); expect(['bob', 'long', 'tails'].includes(l.style)).toBe(l.head === 'girl'); }
  });
  it('A15: faces blink, look around, feel and follow speech', () => {
    const m = featureMaterial({ female: true, eyes: '#5a3216', brows: '#23262b', skin: '#f6cdb6' }), rig = new FaceRig(m, []), lids: number[] = [], gaze: number[] = [];
    for (let i = 0; i < 1200; i++) { rig.update(1 / 60, 'calm', null); lids.push(m.userData.u.uEyeA.value.x); gaze.push(m.userData.u.uEyeB.value.x); }
    expect(Math.min(...lids)).toBeLessThan(0.2);
    expect(Math.max(...gaze) - Math.min(...gaze)).toBeGreaterThan(0.1);
    const shapes = new Set((Object.keys(FEELINGS) as (keyof typeof FEELINGS)[]).map((f) => JSON.stringify(FEELINGS[f])));
    expect(shapes.size).toBe(Object.keys(FEELINGS).length);
    const b = beatsFor('Mama, look over there!');
    expect(b.some((x) => x.s.open > 0.5) && b.some((x) => x.s.open === 0) && b.some((x) => x.s.round > 0.5)).toBe(true);
    expect(feelingFor('I am sorry, I lost it.')).toBe('sad');
  });
  it('A16: only voices on this device may speak', () => {
    expect(readFileSync('src/engine/avatarVoice.ts', 'utf8')).toContain('x.localService');
  });
  it('A17: nothing is worn under something that covers it', () => {
    expect(wornEarrings({ ...DEFAULT_LOOK, earrings: 'hoop', hat: 'earmuffs' })).toBeNull();
    expect(wornJewelry({ ...DEFAULT_LOOK, jewelry: 'forehead', hat: 'cap' })).toBeNull();
    expect(wornEarrings({ ...DEFAULT_LOOK, earrings: 'hoop', hat: 'cap' })).toBe('hoop');
  });
  it('A19: every outfit ships with modelled shoes and hands that can grip', () => {
    for (const o of OUTFITS) for (const f of [`body_${o.id}`, `body_${o.id}_f`]) {
      const b = readFileSync(`public/models/avatars/${f}.glb`), j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8')) as { nodes: { name?: string }[] };
      expect(j.nodes.some((n) => n.name === 'Shoes'), f).toBe(true);
      expect(JSON.stringify(j), f).toContain('grip_l');
    }
  });
  it('A19: shoes always show up against the trousers', () => {
    for (const o of OUTFITS) for (const h of HEADS) for (const cloth of [null, ...CLOTH_COLORS]) { const l = { ...DEFAULT_LOOK, outfit: o.id, head: h.id, cloth }; expect(colorGap(legsLook(l), SHOES[o.id][h.id === 'girl' ? 'female' : 'male']), `${o.id} ${h.id} ${cloth}`).toBeGreaterThan(45); }
  });
  it('the retired doll is drawn nowhere in the game', () => {
    const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (['dev', '__tests__'].includes(e.name) ? [] : walk(`${d}/${e.name}`)) : [`${d}/${e.name}`]));
    expect(walk('src').filter((f) => /\.tsx?$/.test(f) && !f.endsWith('CozyAvatar.tsx') && /RetiredDoll/.test(readFileSync(f, 'utf8')))).toEqual([]);
  });
  it('numbers its rules in order', () => { AVATAR_GOLDEN_RULES.forEach((r, i) => expect(r.id).toBe(`A${i + 1}`)); void THREE; });
});
