/**
 * Lightweight procedural Web Audio cues for Hearth & Beam interactive assets:
 * - Brass switch click & stepped dimmer tick
 * - Window / door / drawer wood pivot & slide
 * - Workshop power drill / wrench / hammer assembly cue
 *
 * Gracefully no-ops in headless / Node test environments where AudioContext is unavailable.
 */

import { worldOut } from './soundBus';
export type InteractiveSoundCue =
  | 'switch_click'
  | 'dimmer_tick'
  | 'wood_hinge'
  | 'wood_slide'
  | 'power_tool'
  | 'hammer_tap';

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedCtx) {
    try {
      sharedCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (sharedCtx.state === 'suspended') {
    sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

export function playInteractiveCue(cue: InteractiveSoundCue): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.connect(gain);
  gain.connect(worldOut(ctx));

  switch (cue) {
    case 'switch_click': {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1450, now);
      osc.frequency.exponentialRampToValueAtTime(340, now + 0.032);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
      osc.start(now);
      osc.stop(now + 0.045);
      break;
    }
    case 'dimmer_tick': {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(620, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.05);
      gain.gain.setValueAtTime(0.055, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      osc.start(now);
      osc.stop(now + 0.065);
      break;
    }
    case 'wood_hinge': {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(210, now);
      osc.frequency.exponentialRampToValueAtTime(145, now + 0.14);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.start(now);
      osc.stop(now + 0.17);
      break;
    }
    case 'wood_slide': {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(160, now);
      osc.frequency.linearRampToValueAtTime(240, now + 0.12);
      gain.gain.setValueAtTime(0.045, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      osc.start(now);
      osc.stop(now + 0.16);
      break;
    }
    case 'power_tool': {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(185, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.08);
      osc.frequency.exponentialRampToValueAtTime(260, now + 0.18);
      gain.gain.setValueAtTime(0.045, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.20);
      osc.start(now);
      osc.stop(now + 0.21);
      break;
    }
    case 'hammer_tap': {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.07);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.start(now);
      osc.stop(now + 0.085);
      break;
    }
  }
}

export function cueForPartNode(nodeName: string, motion?: string): InteractiveSoundCue {
  if (nodeName.includes('Switch_Toggle')) return 'switch_click';
  if (nodeName.includes('Dimmer')) return 'dimmer_tick';
  if (motion === 'slide' || nodeName.includes('Slide_') || nodeName.includes('Drawer_')) {
    return 'wood_slide';
  }
  return 'wood_hinge';
}
