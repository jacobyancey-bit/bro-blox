import { describe, expect, it } from 'vitest';
import { DEFAULT_TILE_ASSETS } from '../worldTiles/registry';
import { TILE_SOUND_SPECS, rippleCount, rippleSpanMs, soundSpecOf } from '../worldTiles/tileSoundSpecs';
import { KENNEY_SFX_BANKS } from '../kenneySamplePlayer';

describe('tile sound specs', () => {
  it('gives every starter asset its own place and remove sound from a real sample bank', () => {
    for (const a of DEFAULT_TILE_ASSETS) {
      const spec = TILE_SOUND_SPECS[a.id];
      expect(spec, a.id).toBeDefined();
      for (const s of [spec.place, spec.remove]) {
        expect(KENNEY_SFX_BANKS[s.bank], `${a.id} → ${s.bank}`).toBeDefined();
        expect(s.volume).toBeGreaterThan(0);
        expect(s.volume).toBeLessThanOrEqual(1);
        expect(s.pitch).toBeGreaterThan(0.3);
      }
      // Removing sounds lower than placing, so the two never read as the same action.
      expect(spec.remove.pitch, a.id).toBeLessThanOrEqual(spec.place.pitch);
    }
  });

  it('falls back to a pop for unknown assets', () => {
    expect(soundSpecOf('mystery').place.bank).toBe('pop');
  });

  it('plays one hit for one tile and a capped ripple for an area', () => {
    expect(rippleCount(1)).toBe(1);
    expect(rippleSpanMs(1)).toBe(0);
    expect(rippleCount(64)).toBe(8);
    expect(rippleCount(1024)).toBe(10);
    expect(rippleSpanMs(1024)).toBeLessThanOrEqual(700);
  });
});
