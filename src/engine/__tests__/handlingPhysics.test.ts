import { describe, expect, it } from 'vitest';
import { CHORE_STANDARDS as C } from '../../data/choreStandards';
import {
  canCarry, cleanPass, effectiveMu, filledMassKg, grip, isClean, liftLimitKg, liftResult, moveFactor, moveForceN,
  skillMult, strength, strokeSeconds, xpForLevel, type SoilState,
} from '../handlingPhysics';

const T = C.tools;

describe('handling physics (chore_standards.handling)', () => {
  it('grips by mass and bulk', () => {
    expect(grip({ massKg: T.clean_spray_bottle.mass_full_kg[2], dimsIn: [11, 4, 3] })).toBe('one_hand');
    expect(grip({ massKg: T.laundry_basket.mass_empty_kg + 7, dimsIn: [24, 17, 11] })).toBe('one_hand');
    expect(grip({ massKg: 14, dimsIn: [24, 17, 11] })).toBe('two_hand');
    expect(grip({ massKg: 35, dimsIn: [30, 20, 20] })).toBe('team');            // over squat x 2
    expect(grip({ massKg: 6, dimsIn: [96, 4, 3] })).toBe('shoulder');           // extension ladder on the shoulder
    expect(grip({ massKg: 50, dimsIn: [84, 36, 34] })).toBe('team');            // sofa
  });

  it('baseline is the average 16-year-old girl in every category', () => {
    const st = strength();
    expect(C.handling.profile.id).toBe('teen_female_16_avg');
    expect(st.squatKg).toBe(15);
    expect(st.raiseKg).toBe(11);
    expect(st.extendKg).toBe(7);
    expect(st.oneHandKg).toBe(8);
    expect(st.pushInitialN).toBe(230);
    expect(st.pullSustainedN).toBe(130);
    expect(liftLimitKg('floor')).toBeGreaterThan(liftLimitKg('waist'));      // squat lift is the strongest
    expect(liftLimitKg('overhead', true)).toBeLessThan(liftLimitKg('overhead'));
  });

  it('lifts past the limit become a strain lift, then impossible', () => {
    expect(liftResult(14, 'floor')).toBe('lift');
    expect(liftResult(18, 'floor')).toBe('strain');
    expect(liftResult(25, 'floor')).toBe('no');
    expect(liftResult(9, 'overhead')).toBe('strain');
  });

  it('skill raises each category on its own, up to 1.8x', () => {
    expect(skillMult(0)).toBe(1);
    expect(skillMult(10)).toBeCloseTo(1.8, 5);
    expect(skillMult(5)).toBeGreaterThan(1.4);
    expect(strength({ squat: 10 }).squatKg).toBeCloseTo(27, 5);
    expect(strength({ squat: 10 }).raiseKg).toBe(11);
    expect(liftResult(25, 'floor', false, { squat: 10 })).toBe('lift');
    expect(xpForLevel(4)).toBe(800);
  });

  it('a baseline avatar cannot one-hand a full 2.5 gal mop bucket; a strong grip can', () => {
    const it = { massKg: T.clean_mop_bucket_household.mass_full_kg, dimsIn: [13, 11, 11] as [number, number, number] };
    expect(grip(it)).toBe('two_hand');
    expect(grip(it, { grip: 10 })).toBe('one_hand');
    expect(canCarry(it.massKg)).toBe(true);
    expect(canCarry(20)).toBe(false);
  });

  it('a full 35 qt mop bucket rolls easily but cannot be carried one-handed', () => {
    const b = T.clean_mop_bucket_wringer_35qt;
    const it = { massKg: b.mass_full_kg, dimsIn: [20, 16, 36] as [number, number, number], wheeled: true };
    expect(grip(it)).not.toBe('one_hand');
    expect(moveFactor(moveForceN(it, 'tile')).mode).toBe('walk');
  });

  it('dragging a heavy box is harder on carpet than hardwood and pads help', () => {
    const box = { massKg: 30, dimsIn: [24, 18, 18] as [number, number, number] };
    expect(moveForceN(box, 'carpet')).toBeGreaterThan(moveForceN(box, 'hardwood'));
    expect(moveForceN({ ...box, pads: true }, 'hardwood')).toBeLessThan(moveForceN(box, 'hardwood'));
    expect(moveFactor(moveForceN({ massKg: 120, dimsIn: [72, 30, 30] }, 'carpet')).mode).toBe('stuck');
    const big = moveForceN({ massKg: 40, dimsIn: [36, 24, 24] }, 'carpet');
    expect(moveFactor(big, { pull: 10 }, 'pull').factor).toBeGreaterThanOrEqual(moveFactor(big, {}, 'pull').factor);
  });

  it('a push mower on grass works, uphill is harder', () => {
    const m = { massKg: T.yard_mower_push_21.mass_kg, dimsIn: [60, 22, 40] as [number, number, number], wheeled: true };
    expect(moveFactor(moveForceN(m, 'grass')).mode).toBe('walk');
    expect(moveForceN(m, 'grass', 10)).toBeGreaterThan(moveForceN(m, 'grass'));
  });

  it('heavier tools stroke slower; liquids add mass', () => {
    expect(strokeSeconds(1, T.clean_vacuum_upright.mass_kg)).toBeGreaterThan(strokeSeconds(1, T.clean_vacuum_stick.mass_kg));
    expect(filledMassKg(T.clean_mop_bucket_household.mass_empty_kg, 2.5 * 3.785)).toBeCloseTo(T.clean_mop_bucket_household.mass_full_kg, 0);
  });

  it('cleaning passes reduce soil, dirty wet tools spread grime and streak glass', () => {
    let floor: SoilState = { debris: 0.8, dust: 0.6, grime: 0.5 };
    floor = cleanPass(floor, { debris: 0.9, dust: 0.8 });                     // vacuum
    floor = cleanPass(floor, { grime: 0.7 }, { addWet: 0.6 });                // clean mop
    floor = cleanPass(floor, { grime: 0.7 }, { addWet: 0.6 });
    expect(isClean([floor])).toBe(true);
    const dirty = cleanPass({ grime: 0.2 }, { grime: 0.7 }, { toolDirt: 0.9, addWet: 0.6 });
    expect(dirty.grime!).toBeGreaterThan(0.2 * (1 - 0.7 * 0.1));
    expect(cleanPass({}, { dust: 1 }, { addWet: 0.3, glass: true }).streak).toBeGreaterThan(0);
  });

  it('wet floors are slippery', () => {
    expect(effectiveMu('tile', 0.6)).toBeLessThan(effectiveMu('tile', 0));
  });
});
