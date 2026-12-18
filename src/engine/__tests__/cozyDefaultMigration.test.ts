import { describe, expect, it } from 'vitest';
import {
  CLASSIC_COSTUME_TO_COZY,
  isClassicCostumeId,
  migrateToCozyDefault,
} from '../cozyDefaultMigration';
import {
  ANIMATED_CHARACTER_OPTIONS,
  DEFAULT_CHARACTER,
  type CharacterAppearance,
} from '../../types/character';
import { WARDROBE_CATALOG } from '../../data/wardrobeCatalog';

const cozyGirl1Save: Partial<CharacterAppearance> = {
  name: 'Maya',
  animatedModelId: 'Casual_Female',
  skinTone: '#8d5524',
  hairStyle: 'curly',
  hairColor: '#e295a8',
  outfitStyle: 'overalls',
  topColor: '#81d4fa',
  bottomColor: '#4a5568',
  shoeColor: '#f48fb1',
  accessory: 'glasses',
  hasToolbelt: true,
};

describe('Cozy Stylized default migration', () => {
  it('makes Cozy Stylized the default for new saves', () => {
    expect(DEFAULT_CHARACTER.animatedModelId).toBe('custom');
    expect(DEFAULT_CHARACTER.cozyDefaultMigrated).toBe(true);
  });

  it('moves a Cozy Girl 1 (Casual_Female) save onto the closest Cozy Stylized outfit, keeping hair/skin/colors', () => {
    const m = migrateToCozyDefault(cozyGirl1Save);
    expect(m.animatedModelId).toBe('custom');
    expect(m.outfitStyle).toBe('casual');
    expect(m.cozyDefaultMigrated).toBe(true);
    for (const key of ['name', 'skinTone', 'hairStyle', 'hairColor', 'topColor', 'bottomColor', 'shoeColor', 'accessory'] as const) {
      expect(m[key]).toBe(cozyGirl1Save[key]);
    }
  });

  it('has a Cozy Stylized mapping for every Classic Blocky Costume', () => {
    for (const opt of ANIMATED_CHARACTER_OPTIONS) {
      if (opt.id === 'custom') continue;
      expect(CLASSIC_COSTUME_TO_COZY[opt.id], opt.id).toBeDefined();
      expect(migrateToCozyDefault({ ...cozyGirl1Save, animatedModelId: opt.id }).animatedModelId).toBe('custom');
    }
  });

  it('maps themed costumes to their closest outfit + layer without overwriting a chosen layer', () => {
    expect(migrateToCozyDefault({ animatedModelId: 'Suit_Female' }).outfitStyle).toBe('blazer');
    const chef = migrateToCozyDefault({ animatedModelId: 'Chef_Female' });
    expect(chef.outfitStyle).toBe('casual');
    expect(chef.layerItem).toBe('apron');
    expect(migrateToCozyDefault({ animatedModelId: 'Chef_Female', layerItem: 'scarf' }).layerItem).toBe('scarf');
    expect(migrateToCozyDefault({ animatedModelId: 'Worker_Male', hasToolbelt: false }).hasToolbelt).toBe(true);
  });

  it('runs once: a player who opts back into a Classic Blocky Costume keeps it', () => {
    const once = migrateToCozyDefault(cozyGirl1Save);
    const optedBack = { ...once, animatedModelId: 'Witch' };
    expect(migrateToCozyDefault(optedBack)).toBe(optedBack);
  });

  it('leaves Cozy Stylized and modular rig saves on their model, only flagging them', () => {
    const custom = migrateToCozyDefault({ ...cozyGirl1Save, animatedModelId: 'custom', outfitStyle: 'gown' });
    expect(custom.animatedModelId).toBe('custom');
    expect(custom.outfitStyle).toBe('gown');
    expect(isClassicCostumeId('universal_female')).toBe(false);
    expect(migrateToCozyDefault({ animatedModelId: 'universal_female' }).animatedModelId).toBe('universal_female');
  });

  it('reserves "Cozy" for the stylized look in costume labels', () => {
    for (const opt of ANIMATED_CHARACTER_OPTIONS) {
      if (opt.id === 'custom') expect(opt.label).toMatch(/Cozy Stylized/);
      else expect(opt.label, opt.id).not.toMatch(/cozy/i);
    }
    for (const item of WARDROBE_CATALOG.filter((w) => w.category === 'costume' && w.value !== 'custom')) {
      expect(item.label, item.id).not.toMatch(/cozy/i);
    }
  });
});
