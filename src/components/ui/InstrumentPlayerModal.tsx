import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getInteractiveAssetSpec } from '../../data/assets';
import { useInteractiveAssetsStore } from '../../store/useInteractiveAssetsStore';
import {
  DRUM_PADS,
  getInstrumentProfile,
  instrumentAudio,
  MELODIC_KEYS,
  type DrumPadId,
} from '../../engine/instrumentAudio';

/** Brass 3-valve fingering display per pitch class (C..B) */
const BRASS_VALVES: readonly [boolean, boolean, boolean][] = [
  [false, false, false], // C
  [true, true, true],    // C#
  [true, false, true],   // D
  [false, true, true],   // D#
  [true, true, false],   // E
  [true, false, false],  // F
  [false, true, false],  // F#
  [false, false, false], // G
  [false, true, true],   // G#
  [true, true, false],   // A
  [true, false, false],  // A#
  [false, true, false],  // B
];

const DEMO_MELODY_SEMITONES = [0, 4, 7, 12, 11, 7, 9, 5, 7, 4, 2, 0];
const DEMO_DRUM_SEQ: readonly DrumPadId[] = [
  'kick',
  'hihat_closed',
  'snare',
  'hihat_closed',
  'kick',
  'kick',
  'snare',
  'crash',
];

/**
 * Cozy Live Playable Musical Instrument HUD.
 * Opens when clicking or pressing [E] on any placed instrument in the world.
 * Captures keyboard inputs cleanly (preventing accidental avatar movement while playing),
 * matches each instrument's authentic layout & Web Audio synthesizer voice,
 * and applies equipped 3D accessory tone effects (Brass Mute, Vintage Tweed Amp).
 */
export const InstrumentPlayerModal: React.FC = () => {
  const playingUid = useInteractiveAssetsStore((s) => s.playingInstrumentUid);
  const items = useInteractiveAssetsStore((s) => s.items);

  const item = playingUid ? items.find((it) => it.uid === playingUid) ?? null : null;
  const spec = item ? getInteractiveAssetSpec(item.specId) ?? null : null;
  const profile = item ? getInstrumentProfile(item.specId) : null;

  const [octave, setOctave] = useState(4);
  const [sustain, setSustain] = useState(false);
  const [activeCodes, setActiveCodes] = useState<Set<string>>(() => new Set());
  const [lastNoteLabel, setLastNoteLabel] = useState<string>('Ready to play');
  const [lastSemitone, setLastSemitone] = useState<number>(0);
  const [demoPlaying, setDemoPlaying] = useState(false);
  const [studioLoaded, setStudioLoaded] = useState(false);
  const demoTimersRef = useRef<number[]>([]);

  const equippedAccessory = item?.assembly?.slots?.Socket_Accessory ?? null;
  const mutedBrass = equippedAccessory === 'part_inst_brass_mute';
  const vintageAmp = equippedAccessory === 'part_inst_amp_vintage';

  // Reset default octave & preload CC0 studio samples when switching instruments
  useEffect(() => {
    let alive = true;
    if (profile) {
      setOctave(profile.defaultOctave);
      setLastNoteLabel('Ready to play');
      setSustain(false);
      setStudioLoaded(false);
      void instrumentAudio.preloadInstrument(profile.voice).then((count) => {
        if (alive && count > 0) setStudioLoaded(true);
      });
    }
    return () => {
      alive = false;
      for (const t of demoTimersRef.current) window.clearTimeout(t);
      demoTimersRef.current = [];
      setDemoPlaying(false);
    };
  }, [playingUid, profile?.voice, profile?.defaultOctave]);

  const flashCode = useCallback((code: string, ms = 220) => {
    setActiveCodes((prev) => {
      const next = new Set(prev);
      next.add(code);
      return next;
    });
    window.setTimeout(() => {
      setActiveCodes((prev) => {
        if (!prev.has(code)) return prev;
        const next = new Set(prev);
        next.delete(code);
        return next;
      });
    }, ms);
  }, []);

  const triggerMelodic = useCallback(
    (semitone: number, noteName: string, code: string) => {
      if (!profile) return;
      const midi = (octave + 1) * 12 + semitone;
      instrumentAudio.playNote(profile.voice, midi, {
        sustain,
        mutedBrass,
        vintageAmp,
      });
      setLastNoteLabel(`${noteName}${octave + Math.floor(semitone / 12)}`);
      setLastSemitone(semitone % 12);
      flashCode(code);
    },
    [profile, octave, sustain, mutedBrass, vintageAmp, flashCode]
  );

  const triggerDrum = useCallback(
    (padId: DrumPadId, label: string, code: string) => {
      instrumentAudio.playDrum(padId);
      setLastNoteLabel(label);
      flashCode(code, 160);
    },
    [flashCode]
  );

  const playDemo = () => {
    if (!profile) return;
    for (const t of demoTimersRef.current) window.clearTimeout(t);
    demoTimersRef.current = [];
    setDemoPlaying(true);

    if (profile.layout === 'drums') {
      DEMO_DRUM_SEQ.forEach((padId, i) => {
        const pad = DRUM_PADS.find((p) => p.id === padId)!;
        const tid = window.setTimeout(() => {
          triggerDrum(pad.id, pad.label, pad.code);
          if (i === DEMO_DRUM_SEQ.length - 1) setDemoPlaying(false);
        }, i * 210);
        demoTimersRef.current.push(tid);
      });
    } else {
      DEMO_MELODY_SEMITONES.forEach((semi, i) => {
        const keyDef = MELODIC_KEYS.find((k) => k.semitone === semi) ?? MELODIC_KEYS[0];
        const tid = window.setTimeout(() => {
          triggerMelodic(keyDef.semitone, keyDef.noteName, keyDef.code);
          if (i === DEMO_MELODY_SEMITONES.length - 1) setDemoPlaying(false);
        }, i * 190);
        demoTimersRef.current.push(tid);
      });
    }
  };

  // Capture keyboard inputs in capture phase so WASD/E/R/F/M/Tab never leak to avatar movement while playing
  useEffect(() => {
    if (!item || !profile) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        useInteractiveAssetsStore.getState().setPlayingInstrumentUid(null);
        return;
      }

      if (profile.layout === 'drums') {
        const pad = DRUM_PADS.find((p) => p.code === e.code);
        if (pad) {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (!e.repeat) triggerDrum(pad.id, pad.label, pad.code);
        }
        return;
      }

      if (e.code === 'KeyZ' && !e.repeat) {
        e.preventDefault();
        e.stopImmediatePropagation();
        setOctave((o) => Math.max(2, o - 1));
        return;
      }
      if (e.code === 'KeyX' && !e.repeat) {
        e.preventDefault();
        e.stopImmediatePropagation();
        setOctave((o) => Math.min(6, o + 1));
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        e.stopImmediatePropagation();
        setSustain(true);
        return;
      }

      const keyDef = MELODIC_KEYS.find((k) => k.code === e.code);
      if (keyDef) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!e.repeat) triggerMelodic(keyDef.semitone, keyDef.noteName, keyDef.code);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' && profile.layout !== 'drums') {
        e.preventDefault();
        e.stopImmediatePropagation();
        setSustain(false);
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
    };
  }, [item, profile, triggerMelodic, triggerDrum]);

  if (!item || !spec || !profile) return null;

  const whiteKeys = MELODIC_KEYS.filter((k) => !k.isBlack);
  const blackKeys = MELODIC_KEYS.filter((k) => k.isBlack);
  const valves = BRASS_VALVES[lastSemitone] ?? [false, false, false];

  return (
    <div
      data-hud="true"
      data-testid="instrument-player-modal"
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className="pointer-events-auto fixed bottom-4 left-1/2 z-[65] w-[min(94vw,760px)] -translate-x-1/2 rounded-[22px] border border-[#d8ccb6] bg-[#f6efe2]/96 p-4 font-sans text-[#4a3b2c] shadow-[0_14px_40px_rgba(74,59,44,0.28)] backdrop-blur-md select-none"
    >
      {/* Header */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#e5dac6] pb-2.5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#e9decb] text-xl">
            {profile.icon}
          </span>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-extrabold">{spec.name}</span>
              <span className="rounded-full bg-[#e6efe7] px-2 py-0.5 text-[10px] font-bold text-[#46694b]">
                {profile.family}
              </span>
              {studioLoaded && (
                <span className="rounded-full bg-[#e4edf5] px-2 py-0.5 text-[10px] font-bold text-[#3f6482]">
                  Studio Audio
                </span>
              )}
              {mutedBrass && (
                <span className="rounded-full bg-[#f5e7d0] px-2 py-0.5 text-[10px] font-bold text-[#8a5d29]">
                  Brass Mute FX
                </span>
              )}
              {vintageAmp && (
                <span className="rounded-full bg-[#f5e7d0] px-2 py-0.5 text-[10px] font-bold text-[#8a5d29]">
                  Vintage Amp FX
                </span>
              )}
            </div>
            <div className="text-[11px] font-semibold text-[#7d6b57]">{profile.tagline}</div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="rounded-lg bg-[#fffcf5] px-2.5 py-1 font-mono text-xs font-extrabold text-[#46694b] border border-[#dfd3be]">
            ♪ {lastNoteLabel}
          </span>
          <button
            type="button"
            onClick={playDemo}
            disabled={demoPlaying}
            className="rounded-xl bg-[#76967a] px-3 py-1.5 text-[11px] font-bold text-white shadow-sm hover:bg-[#648468] disabled:opacity-60"
          >
            {demoPlaying ? 'Playing…' : '▶ Demo'}
          </button>
          <button
            type="button"
            onClick={() => useInteractiveAssetsStore.getState().selectAssetForCustomize(item.uid)}
            className="rounded-xl bg-[#ebe2d1] px-2.5 py-1.5 text-[11px] font-bold text-[#4a3b2c] hover:bg-[#dfd2bc]"
            title="Customize instrument colors & attach 3D accessories"
          >
            🎨 Customize
          </button>
          <button
            type="button"
            onClick={() => useInteractiveAssetsStore.getState().setPlayingInstrumentUid(null)}
            className="rounded-xl bg-[#e2d6c0] px-2.5 py-1.5 text-[11px] font-extrabold text-[#5b4a39] hover:bg-[#d5c5ab]"
          >
            Done (Esc)
          </button>
        </div>
      </div>

      {/* Instrument-specific visual indicator strip (Brass valves / Strings / Woodwind / Marimba) */}
      {profile.layout === 'brass' && (
        <div className="mb-2.5 flex items-center justify-center gap-3 rounded-xl bg-[#ede3d0]/70 py-1.5 text-[11px] font-bold text-[#5b4a39]">
          <span>Valve Fingering:</span>
          {valves.map((pressed, i) => (
            <span
              key={i}
              className={`flex h-6 w-6 items-center justify-center rounded-full border text-[10px] font-extrabold transition ${
                pressed
                  ? 'translate-y-0.5 border-[#5f7f63] bg-[#76967a] text-white'
                  : 'border-[#c8b79d] bg-[#fffcf5] text-[#6e5c49]'
              }`}
            >
              {i + 1}
            </span>
          ))}
        </div>
      )}

      {/* DRUM KIT PAD LAYOUT */}
      {profile.layout === 'drums' ? (
        <div className="grid grid-cols-5 gap-2">
          {DRUM_PADS.map((pad) => {
            const active = activeCodes.has(pad.code);
            return (
              <button
                key={pad.id}
                type="button"
                onPointerDown={() => triggerDrum(pad.id, pad.label, pad.code)}
                style={{ backgroundColor: active ? '#76967a' : pad.color }}
                className={`flex h-[68px] flex-col items-center justify-center rounded-2xl border border-black/15 text-white shadow-sm transition ${
                  active ? 'scale-95 ring-2 ring-[#4a3b2c]' : 'hover:brightness-105'
                }`}
              >
                <span className="text-xs font-extrabold">{pad.label}</span>
                <span className="mt-1 rounded bg-black/25 px-1.5 py-0.5 font-mono text-[10px] font-bold">
                  {pad.keyLabel}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <>
          {/* Octave & Sustain Controls */}
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-[#6e5c49]">Octave:</span>
              <button
                type="button"
                onClick={() => setOctave((o) => Math.max(2, o - 1))}
                className="rounded-lg bg-[#ebe2d1] px-2 py-0.5 font-bold hover:bg-[#dfd2bc]"
              >
                − (Z)
              </button>
              <span className="min-w-[24px] text-center font-mono font-extrabold">C{octave}</span>
              <button
                type="button"
                onClick={() => setOctave((o) => Math.min(6, o + 1))}
                className="rounded-lg bg-[#ebe2d1] px-2 py-0.5 font-bold hover:bg-[#dfd2bc]"
              >
                + (X)
              </button>
            </div>
            <button
              type="button"
              onClick={() => setSustain((s) => !s)}
              className={`rounded-lg px-2.5 py-0.5 font-bold transition ${
                sustain ? 'bg-[#76967a] text-white' : 'bg-[#ebe2d1] text-[#5b4a39]'
              }`}
            >
              Sustain (Space): {sustain ? 'ON' : 'OFF'}
            </button>
          </div>

          {/* Interactive 17-Key Playable Keyboard / Rosewood Marimba Bars */}
          <div className="relative h-[126px] w-full select-none">
            {/* Natural / White Keys */}
            <div className="flex h-full gap-1">
              {whiteKeys.map((k) => {
                const active = activeCodes.has(k.code);
                const isMarimba = profile.layout === 'marimba';
                return (
                  <button
                    key={k.code}
                    type="button"
                    onPointerDown={() => triggerMelodic(k.semitone, k.noteName, k.code)}
                    className={`flex flex-1 flex-col items-center justify-end rounded-b-xl rounded-t-md border pb-2 transition ${
                      active
                        ? 'translate-y-0.5 border-[#5f7f63] bg-[#76967a] text-white'
                        : isMarimba
                        ? 'border-[#5a2b1f] bg-[#7c3d29] text-[#f9efe0] hover:bg-[#8d4731]'
                        : 'border-[#d6c9b2] bg-[#fffdf8] text-[#4a3b2c] hover:bg-[#f7f0e2]'
                    }`}
                  >
                    <span className="text-[11px] font-extrabold">{k.noteName}</span>
                    <span className="mt-0.5 rounded bg-black/10 px-1 font-mono text-[9px] font-bold">
                      {k.keyLabel}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Sharp / Black Keys */}
            <div className="pointer-events-none absolute inset-x-0 top-0 flex h-[74px]">
              {whiteKeys.map((wk, idx) => {
                const sharp = blackKeys.find((bk) => bk.semitone === wk.semitone + 1);
                if (!sharp || idx === whiteKeys.length - 1) {
                  return <div key={`gap-${wk.code}`} className="flex-1" />;
                }
                const active = activeCodes.has(sharp.code);
                return (
                  <div key={sharp.code} className="relative flex-1">
                    <button
                      type="button"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        triggerMelodic(sharp.semitone, sharp.noteName, sharp.code);
                      }}
                      className={`pointer-events-auto absolute right-[-34%] top-0 z-10 flex h-full w-[68%] flex-col items-center justify-end rounded-b-lg border pb-1.5 shadow-md transition ${
                        active
                          ? 'translate-y-0.5 border-[#5f7f63] bg-[#76967a] text-white'
                          : 'border-[#2d241c] bg-[#3b3026] text-[#f6efe2] hover:bg-[#4e4033]'
                      }`}
                    >
                      <span className="text-[9px] font-bold">{sharp.noteName}</span>
                      <span className="font-mono text-[9px] opacity-80">{sharp.keyLabel}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
