/**
 * assets/standards/avatar_fit.json is how factories (cars, seats, doorways) size things for the base avatar.
 * It must match the live rig: if the avatar changes, this test fails until the standard is regenerated
 * (AVATAR_FIT_WRITE=1), and the factories rebuild against the new numbers.
 */
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { AVATAR_RIG, AVATAR_RIG_DIMENSIONS, HAIR_TOP_Y, HEAD_HALF_WIDTH, SEATED_THIGH_BOTTOM_Y } from '../avatarPoseRig';
import { SHOE_SHELLS } from '../avatarBaseSkeleton';

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const fit = () => {
  // Shoulders: torso radius x its width scale, plus the upper arm hanging beside it (~0.3 ft).
  const shoulderHalf = Math.max(HEAD_HALF_WIDTH, AVATAR_RIG.torso.radius * AVATAR_RIG.torso.scaleX + 0.3);
  return {
    _about: 'Base avatar fit numbers (ft) for factories; generated from src/engine/avatarPoseRig.ts by avatarFitStandard.test.ts (AVATAR_FIT_WRITE=1). Do not hand-edit.',
    standing_height_ft: r3(HAIR_TOP_Y),
    seated_head_above_cushion_ft: r3(HAIR_TOP_Y - SEATED_THIGH_BOTTOM_Y),
    seated_hip_above_cushion_ft: r3(AVATAR_RIG_DIMENSIONS.hipY - SEATED_THIGH_BOTTOM_Y),
    seated_knee_forward_ft: r3(AVATAR_RIG_DIMENSIONS.thighLength + 0.25),
    seated_foot_forward_ft: r3(AVATAR_RIG_DIMENSIONS.thighLength + 0.25 + Math.max(...Object.values(SHOE_SHELLS).map((s) => s.toeZ))),
    head_half_width_ft: r3(HEAD_HALF_WIDTH),
    shoulder_half_width_ft: r3(shoulderHalf),
    headroom_margin_ft: 0.2,
  };
};

describe('avatar fit standard', () => {
  it('matches the live rig', () => {
    const p = path.resolve(__dirname, '../../../assets/standards/avatar_fit.json');
    const want = fit();
    if (process.env.AVATAR_FIT_WRITE === '1' || !fs.existsSync(p)) fs.writeFileSync(p, JSON.stringify(want, null, 2) + '\n');
    expect(JSON.parse(fs.readFileSync(p, 'utf-8'))).toEqual(want);
  });
});
