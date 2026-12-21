import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { gameEvents } from '../gameEvents';
import { installTileSfx, playTileSound, STROKE_LEAD, STROKE_TICK, tileSfxLog } from '../juice/tileSfx';
import { soundFX } from '../soundEffects';
import { soundSpecOf } from '../worldTiles/tileSoundSpecs';

describe('brush stroke sound', () => {
  let off: () => void;
  beforeEach(() => {
    soundFX.muted = true; // node has no audio: records still say what would have played
    tileSfxLog.length = 0;
    off = installTileSfx();
  });
  afterEach(() => {
    off();
    soundFX.muted = false;
  });

  it('plays a tick much softer and a little higher than the lead hit', () => {
    const base = soundSpecOf('grass').place;
    const lead = playTileSound('grass', 'place', 1, 0, 1, 'lead');
    const tick = playTileSound('grass', 'place', 1, 0, 1, 'tick');
    expect(lead.volume).toBeCloseTo(base.volume * STROKE_LEAD.volume);
    expect(tick.volume).toBeCloseTo(base.volume * STROKE_TICK.volume);
    expect(tick.volume).toBeLessThan(lead.volume * 0.45);
    expect(tick.rate).toBeGreaterThan(lead.rate);
    expect(tick.bank).toBe(lead.bank); // same material, just lighter
  });

  it('plays one sound per stroke event, never a ripple, however many tiles it painted', () => {
    gameEvents.emit('tilePlaced', { assetId: 'grass', layer: 'ground', tiles: 9, streak: 0, x: 0, z: 0, stroke: 'lead' });
    gameEvents.emit('tilePlaced', { assetId: 'grass', layer: 'ground', tiles: 3, streak: 0, x: 1, z: 0, stroke: 'tick' });
    gameEvents.emit('tileRemoved', { assetId: 'grass', x: 2, z: 0, tiles: 3, stroke: 'tick' });
    expect(tileSfxLog.map((r) => `${r.action}:${r.style}`)).toEqual(['place:lead', 'place:tick', 'remove:tick']);
  });

  it('still plays a full ripple for a rectangle fill', () => {
    gameEvents.emit('tilePlaced', { assetId: 'concrete', layer: 'ground', tiles: 1, streak: 0, x: 0, z: 0 });
    expect(tileSfxLog).toHaveLength(1);
    expect(tileSfxLog[0].style).toBe('hit');
  });
});
