/**
 * Sound for the world tile layer, driven by game events: a pop (light pieces) or a stone thud (heavy
 * pieces) whose pitch climbs a major scale with each placement in a streak (placements < 1.5 s apart).
 * Kept on the event bus so it can be swapped or muted without touching placement code.
 */
import { gameEvents } from '../gameEvents';
import { kenneySamples } from '../kenneySamplePlayer';
import { soundFX } from '../soundEffects';
import { visualSpecOf } from '../worldTiles/tileVisualSpecs';
import { semitonesToRate, streakSemitones } from './placementStreak';

/** Playback rate for a streak position (exported for tests / tuning). */
export function placeRate(streak: number): number {
  return semitonesToRate(streakSemitones(streak));
}

/** Subscribes the tile SFX to the event bus; returns the unsubscribe function. */
export function installTileSfx(): () => void {
  const offPlaced = gameEvents.on('tilePlaced', (e) => {
    if (soundFX.muted) return;
    const rate = placeRate(e.streak);
    const heavy = visualSpecOf(e.assetId).juice === 'heavy';
    const played = heavy
      ? kenneySamples.playBank('landStone', { volume: 0.55, pitchMin: rate * 0.98, pitchMax: rate * 1.02, lowpassHz: 2600 })
      : kenneySamples.playBank('pop', { volume: 0.5, pitchMin: rate * 0.98, pitchMax: rate * 1.02 });
    if (!played) soundFX.playPop(); // samples not loaded yet: synth fallback
  });
  const offRemoved = gameEvents.on('tileRemoved', () => {
    if (soundFX.muted) return;
    if (!kenneySamples.playBank('pop', { volume: 0.4, pitchMin: 0.72, pitchMax: 0.78 })) soundFX.playPop();
  });
  return () => {
    offPlaced();
    offRemoved();
  };
}
