import { beforeEach, describe, expect, it } from 'vitest';
import { PRESETS, choosePreset, clearActions, triggerAction } from '../actionCamera';

const base = { sitting: false, airborne: false, building: false, now: 1000 };

describe('action camera presets', () => {
  beforeEach(() => clearActions());

  it('walk by default; sit, build and jump from state', () => {
    expect(choosePreset(base)).toBe('walk');
    expect(choosePreset({ ...base, airborne: true })).toBe('jump');
    expect(choosePreset({ ...base, building: true, airborne: true })).toBe('build');
    expect(choosePreset({ ...base, sitting: true, building: true })).toBe('sit');
  });

  it('timed door and talk win while they hold, then expire', () => {
    triggerAction('door', 500, 1000);
    expect(choosePreset({ ...base, sitting: true, now: 1200 })).toBe('door');
    triggerAction('talk', 1000, 1000);
    expect(choosePreset({ ...base, now: 1200 })).toBe('talk');
    expect(choosePreset({ ...base, now: 2100 })).toBe('walk');
  });

  it('presets are gentle: zoom within 0.7-1.3x, pitch within 0.25 rad, fov within 5 deg', () => {
    for (const p of Object.values(PRESETS)) {
      expect(p.dist).toBeGreaterThanOrEqual(0.7);
      expect(p.dist).toBeLessThanOrEqual(1.3);
      expect(Math.abs(p.pitch)).toBeLessThanOrEqual(0.25);
      expect(Math.abs(p.fov)).toBeLessThanOrEqual(5);
    }
  });
});
