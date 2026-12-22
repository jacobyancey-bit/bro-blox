import { describe, expect, it } from 'vitest';
import { LIGHT_IDS, beamDistanceM, laserStop, lightParams, lightSpec, runtimeH, survives } from '../lightRules';
import { accessSeconds, attach, bestPlace, makeContainer, newLoadout, put, speedFactor, wear, whyNotFit } from '../carryInventory';
import { LIGHT_STANDARDS } from '../../data/lightCarryStandards';

const flashlightItem = (id: string) => {
  const s = lightSpec(id);
  const mm = 1 / 25.4;
  return { id, dimsIn: [s.len_mm * mm, (s.head_mm ?? s.dia_mm) * mm, (s.head_mm ?? s.dia_mm) * mm] as [number, number, number], massKg: s.mass_g / 1000, mounts: s.mounts };
};

describe('light rules (ANSI FL1)', () => {
  it('beam distance is 2*sqrt(cd): 10000 cd reaches 200 m', () => {
    expect(beamDistanceM(10000)).toBeCloseTo(200);
  });

  it('every light has a sane spec and the brightest flashlight out-throws the keychain', () => {
    for (const id of LIGHT_IDS) {
      const s = lightSpec(id);
      expect(s.mass_g).toBeGreaterThan(0);
      if (s.source !== 'laser') expect(runtimeH(s)).toBeGreaterThan(0);
    }
    const hi = lightParams(lightSpec('light_flashlight_21700_high_output'));
    const key = lightParams(lightSpec('light_flashlight_keychain_led'));
    expect(hi.kind).toBe('spot');
    expect(hi.distance).toBeGreaterThan(key.distance * 10);
  });

  it('flames are omni, flicker, and go out in the rain unless they have a globe', () => {
    const torch = lightSpec('light_torch_makeshift_stick');
    const lantern = lightSpec('light_lantern_hurricane_kerosene');
    expect(lightParams(torch).kind).toBe('point');
    expect(lightParams(torch).flicker).toBeTruthy();
    const rain = { rain: 'moderate' as const, windMph: 5, submergedM: 0 };
    expect(survives(torch, rain)).toBe(false);
    expect(survives(lantern, rain)).toBe(true);
    expect(survives(lightSpec('light_flashlight_aa_edc'), { rain: 'none', windMph: 0, submergedM: 2 })).toBe(true);
    expect(survives(lightSpec('light_flashlight_2d_incandescent_e1970'), rain)).toBe(false);
  });

  it('lasers are class 2 / 3R pointers only and the beam stops at a head', () => {
    for (const id of LIGHT_IDS) {
      const s = lightSpec(id);
      if (s.source === 'laser') {
        expect(['2', '3R']).toContain(s.laser_class);
        expect(s.mw).toBeLessThanOrEqual(5);
      }
    }
    const t = laserStop([0, 1.5, 0], [0, 0, 1], 300, [{ center: [0, 1.5, 10], radius: 0.12 }]);
    expect(t).toBeCloseTo(9.88, 2);
  });

  it('runtime follows the cells: a 21700 at 4000 lm runs well under an hour, a keychain runs hours', () => {
    expect(runtimeH(lightSpec('light_flashlight_21700_high_output'))).toBeLessThan(1);
    expect(runtimeH(lightSpec('light_flashlight_keychain_led'))).toBeGreaterThan(3);
    expect(LIGHT_STANDARDS.cells['18650'].v).toBe(3.6);
  });
});

describe('carry inventory (no unlimited inventory)', () => {
  it('a penlight fits a jeans pocket; a spotlight does not', () => {
    const lo = newLoadout(['jeans']);
    expect(lo.pockets).toHaveLength(4);
    expect(whyNotFit(lo.pockets[0], flashlightItem('light_flashlight_penlight_aaa'))).toBeNull();
    expect(whyNotFit(lo.pockets[0], flashlightItem('light_spotlight_handheld_6v'))).toMatch(/too big/);
  });

  it('a holster on a belt takes a duty light, and the belt runs out of room', () => {
    const lo = newLoadout(['jeans']);
    const belt = makeContainer('carry_belt_leather_casual');
    expect(wear(lo, belt)).toBeNull();
    const holster = makeContainer('carry_holster_flashlight');
    expect(attach(belt, holster)).toBe(true);
    expect(put(holster, flashlightItem('light_flashlight_tactical_18650'))).toBe(true);
    let n = 0;
    while (attach(belt, makeContainer('carry_pouch_molle_small'))) n++;
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThan(10);
  });

  it('one backpack on the back, toolboxes need a free hand, weight slows you down', () => {
    const lo = newLoadout(['jeans'], 60);
    expect(wear(lo, makeContainer('carry_backpack_school_20l'))).toBeNull();
    expect(wear(lo, makeContainer('carry_backpack_day_28l'))).toMatch(/already used/);
    const box = makeContainer('carry_toolbox_steel_14');
    for (let i = 0; i < 6; i++) put(box, { id: `wrench${i}`, dimsIn: [10, 1.2, 0.5], massKg: 0.4 });
    expect(wear(lo, box)).toBeNull();
    expect(wear(lo, makeContainer('carry_toolbox_plastic_19'))).toBeNull();
    expect(wear(lo, makeContainer('carry_tool_bag_open_16'))).toMatch(/free hand/);
    const bag = lo.worn.BACK![0];
    for (let i = 0; i < 4; i++) put(bag, { id: `book${i}`, dimsIn: [11, 8.5, 1.2], massKg: 1.3 });
    expect(speedFactor(lo).factor).toBeLessThan(1);
  });

  it('pockets and holsters are quicker to reach than a backpack', () => {
    const lo = newLoadout(['cargo_pants']);
    wear(lo, makeContainer('carry_backpack_day_28l'));
    const place = bestPlace(lo, flashlightItem('light_flashlight_aa_edc'));
    expect(place?.kind).toBe('pocket');
    expect(accessSeconds('holster')).toBeLessThan(accessSeconds('backpack'));
  });
});
