/**
 * Compact Character Creator drawer (Tile Lab and the main game): Face / Hair / Outfit / Presets tabs,
 * Randomize, expression test buttons, export / import, and view controls for the orbit camera
 * (AvatarCreatorCamera frames the live avatar while this is open).
 */
import React, { useState } from 'react';
import { Dices, Shirt, Smile, Sparkles, Scissors, User, X } from 'lucide-react';
import { useGameStore } from '../../store/useGameStore';
import {
  applyAvatarPreset,
  currentAvatar,
  exportCurrentAvatar,
  importAvatarText,
  patchAvatar,
  randomizeAvatar,
  useAvatarCreatorStore,
  type CreatorTab,
} from '../../store/useAvatarCreatorStore';
import {
  AVATAR_ACCESSORIES,
  AVATAR_BLUSH_STYLES,
  AVATAR_BODY_TYPES,
  AVATAR_BROW_STYLES,
  AVATAR_CLOTH_COLORS,
  AVATAR_EAR_STYLES,
  AVATAR_EYE_COLORS,
  AVATAR_EYE_STYLES,
  AVATAR_HAIR_COLORS,
  AVATAR_HEAD_SHAPES,
  AVATAR_MOUTH_STYLES,
  AVATAR_NOSE_STYLES,
  AVATAR_PRESETS,
  AVATAR_SKIN_TONES,
  HAIR_BACKS,
  HAIR_BASES,
  type AvatarAppearance,
} from '../../engine/avatarAppearance';
import { AVATAR_EXPRESSIONS, type AvatarExpression } from '../../engine/avatarExpression';
import {
  HAIR_FIT_RANGES,
  HAIR_MODELS,
  HAIR_MODEL_IDS,
  formatHairFit,
  resolveHairFit,
  type HairModelFit,
  type LoadedHairModelId,
} from '../../engine/hairModels';
import { useHairTuneStore } from '../../store/useHairTuneStore';

const LABELS: Record<string, string> = {
  parted: 'Side Part', bob: 'Bob', short: 'Short Crop', curly: 'Curly',
  ponytail: 'Ponytail', bun: 'Bun', twin_tails: 'Twin Tails', none: 'None',
  bow: 'Bow', beanie: 'Beanie', cap: 'Cap',
  round: 'Round', sparkle: 'Sparkle', happy: 'Happy', sleepy: 'Sleepy', glasses: 'Glasses',
  soft: 'Soft', arched: 'Arched', determined: 'Determined',
  smile: 'Smile', grin: 'Grin', cat: 'Cat', neutral: 'Calm',
  freckles: 'Freckles',
  balanced: 'Balanced', petite: 'Petite', athletic: 'Athletic', broad: 'Broad', tall: 'Tall',
  oval: 'Oval', heart: 'Heart', square: 'Square',
  pointed: 'Elf Pointed', bear: 'Bear',
  button: 'Button', perky: 'Perky',
  ...Object.fromEntries(Object.values(HAIR_MODELS).map((m) => [m.id, m.label])),
};
const EXPRESSION_LABEL: Record<AvatarExpression, string> = {
  idle: 'Idle', happy: 'Happy', sleepy: 'Sleepy', focused: 'Focused', surprised: 'Surprised',
};
const TABS: { id: CreatorTab; label: string; icon: React.ReactNode }[] = [
  { id: 'face', label: 'Face', icon: <Smile className="h-3.5 w-3.5" /> },
  { id: 'body', label: 'Body', icon: <User className="h-3.5 w-3.5" /> },
  { id: 'hair', label: 'Hair', icon: <Scissors className="h-3.5 w-3.5" /> },
  { id: 'outfit', label: 'Outfit', icon: <Shirt className="h-3.5 w-3.5" /> },
  { id: 'presets', label: 'Presets', icon: <Sparkles className="h-3.5 w-3.5" /> },
];

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div className="mb-3">
    <div className="mb-1.5 text-[10px] font-extrabold uppercase tracking-wide text-[#9a7b62]">{title}</div>
    {children}
  </div>
);

function Chips<T extends string>({ options, value, onPick, testId }: { options: readonly T[]; value: T; onPick: (v: T) => void; testId?: string }) {
  return (
    <div className="flex flex-wrap gap-1.5" data-testid={testId}>
      {options.map((o) => (
        <button
          key={o}
          type="button"
          onClick={() => onPick(o)}
          aria-pressed={value === o}
          className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
            value === o ? 'bg-[#c8714e] text-white shadow' : 'bg-[#f3e9dc] text-[#5c4636] hover:bg-[#eadbc8]'
          }`}
        >
          {LABELS[o] ?? o}
        </button>
      ))}
    </div>
  );
}

const Swatches: React.FC<{ colors: readonly string[]; value: string; onPick: (c: string) => void; label: string }> = ({ colors, value, onPick, label }) => (
  <div className="flex flex-wrap items-center gap-1.5">
    {colors.map((c) => (
      <button
        key={c}
        type="button"
        title={c}
        aria-label={`${label} ${c}`}
        onClick={() => onPick(c)}
        className={`h-6 w-6 rounded-full border-2 transition ${value.toLowerCase() === c ? 'scale-110 border-[#4a3728]' : 'border-white/80 hover:scale-105'}`}
        style={{ background: c }}
      />
    ))}
    <label className="relative h-6 w-6 cursor-pointer overflow-hidden rounded-full border-2 border-dashed border-[#c9b39c]" title={`Custom ${label.toLowerCase()}`}>
      <input type="color" value={value} onChange={(e) => onPick(e.target.value)} className="absolute -inset-2 h-10 w-10 cursor-pointer opacity-0" aria-label={`Custom ${label}`} />
      <span className="pointer-events-none flex h-full w-full items-center justify-center text-[11px] font-black text-[#9a7b62]">+</span>
    </label>
  </div>
);

const FIT_LABELS: Record<keyof HairModelFit, string> = { scale: 'Scale', stretchY: 'Squash / stretch', offsetY: 'Height', offsetZ: 'Forward / back', rotY: 'Turn' };

/** Temporary sliders to seat a 3D hairstyle on the head; "Copy fit" gives the line for HAIR_MODELS. */
const HairFitTuner: React.FC<{ id: LoadedHairModelId }> = ({ id }) => {
  const tune = useHairTuneStore((s) => s.overrides[id]);
  const setFit = useHairTuneStore((s) => s.setFit);
  const resetFit = useHairTuneStore((s) => s.resetFit);
  const fit = resolveHairFit(HAIR_MODELS[id], tune);
  const [copied, setCopied] = useState(false);
  const copy = () => {
    const line = formatHairFit(id, fit);
    void navigator.clipboard?.writeText(line).then(() => setCopied(true), () => setCopied(false));
    console.info('[hair fit]', line);
    window.setTimeout(() => setCopied(false), 1500);
  };
  return (
    <details className="mb-3 rounded-lg bg-[#f8f1e8] px-2 py-1.5" data-testid="hair-fit-tuner">
      <summary className="cursor-pointer text-[10px] font-extrabold uppercase tracking-wide text-[#9a7b62]">Fine-tune fit (temporary)</summary>
      <div className="mt-1.5 space-y-1">
        {(Object.keys(HAIR_FIT_RANGES) as (keyof HairModelFit)[]).map((k) => (
          <label key={k} className="flex items-center gap-2 text-[11px] font-bold text-[#5c4636]">
            <span className="w-24 shrink-0">{FIT_LABELS[k]}</span>
            <input
              type="range"
              min={HAIR_FIT_RANGES[k].min}
              max={HAIR_FIT_RANGES[k].max}
              step={HAIR_FIT_RANGES[k].step}
              value={fit[k]}
              onChange={(e) => setFit(id, k, Number(e.target.value))}
              className="min-w-0 flex-1 accent-[#c8714e]"
              data-testid={`hair-fit-${k}`}
            />
            <span className="w-11 text-right tabular-nums">{fit[k].toFixed(2)}</span>
          </label>
        ))}
        <div className="flex gap-1.5 pt-1">
          <button type="button" onClick={copy} className="rounded-lg bg-[#c8714e] px-2.5 py-1 text-[11px] font-bold text-white" data-testid="hair-fit-copy">
            {copied ? 'Copied!' : 'Copy fit'}
          </button>
          <button type="button" onClick={() => resetFit(id)} className="rounded-lg bg-[#f3e9dc] px-2.5 py-1 text-[11px] font-bold text-[#5c4636]">
            Reset
          </button>
        </div>
      </div>
    </details>
  );
};

export const AvatarCreatorDrawer: React.FC<{ showToggle?: boolean }> = ({ showToggle = true }) => {
  const open = useAvatarCreatorStore((s) => s.open);
  const tab = useAvatarCreatorStore((s) => s.tab);
  const preview = useAvatarCreatorStore((s) => s.preview);
  const focus = useAvatarCreatorStore((s) => s.focus);
  const toggle = useAvatarCreatorStore((s) => s.toggle);
  // Re-render on every character change; the avatar itself is read through currentAvatar().
  useGameStore((s) => s.character);
  const a = currentAvatar();
  const set = (patch: Partial<AvatarAppearance>) => patchAvatar(patch);
  const [io, setIo] = useState<{ text: string; msg: string | null; err: boolean } | null>(null);

  const stop = (e: React.SyntheticEvent) => e.stopPropagation();

  return (
    <>
      {showToggle && (
        <button
          type="button"
          data-hud="true"
          data-testid="avatar-creator-toggle"
          onPointerDown={stop}
          onMouseDown={stop}
          onClick={(e) => {
            e.stopPropagation();
            toggle();
          }}
          className={`pointer-events-auto fixed bottom-4 left-4 z-[60] flex items-center gap-1.5 rounded-2xl px-3.5 py-2 text-xs font-extrabold shadow-lg transition ${
            open ? 'bg-[#4a3728] text-[#fff8ee]' : 'bg-[#fff8ee] text-[#6b4264] hover:bg-[#f3e6f1]'
          }`}
        >
          <Smile className="h-4 w-4" />
          {open ? 'Done' : 'Customize Avatar'}
        </button>
      )}

      {open && (
        <div
          data-hud="true"
          data-testid="avatar-creator-drawer"
          onPointerDown={stop}
          onMouseDown={stop}
          onClick={stop}
          onWheel={stop}
          onKeyDown={(e) => {
            e.stopPropagation(); // typing here never reaches game / lab hotkeys
            if (e.key === 'Escape') useAvatarCreatorStore.getState().setOpen(false);
          }}
          className="pointer-events-auto fixed left-3 top-3 bottom-16 z-[60] flex w-[300px] flex-col overflow-hidden rounded-2xl border border-[#eadbc8] bg-[#fff8ee]/96 text-[#4a3728] shadow-2xl backdrop-blur"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-[#eadbc8] px-3 py-2.5">
            <span className="text-[14px] font-extrabold">Customize Avatar</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-testid="avatar-randomize"
                onClick={() => randomizeAvatar()}
                className="flex items-center gap-1 rounded-lg bg-[#e8f0e8] px-2 py-1 text-[11px] font-bold text-[#2f5233] hover:bg-[#d7e6d7]"
              >
                <Dices className="h-3.5 w-3.5" /> Randomize
              </button>
              <button type="button" aria-label="Close" onClick={() => useAvatarCreatorStore.getState().setOpen(false)} className="rounded-lg p-1 hover:bg-[#f3e9dc]">
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* View + expression test */}
          <div className="border-b border-[#eadbc8] px-3 py-2">
            <div className="mb-1.5 flex items-center gap-1.5">
              {(['head', 'body'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => useAvatarCreatorStore.getState().setFocus(f)}
                  className={`rounded-lg px-2 py-0.5 text-[11px] font-bold ${focus === f ? 'bg-[#4a3728] text-white' : 'bg-[#f3e9dc] hover:bg-[#eadbc8]'}`}
                >
                  {f === 'head' ? 'Head' : 'Full body'}
                </button>
              ))}
              <span className="mx-0.5 h-4 w-px bg-[#eadbc8]" />
              {([['Front', 0], ['Side', Math.PI / 2], ['Back', Math.PI]] as const).map(([label, yaw]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => {
                    const st = useAvatarCreatorStore.getState();
                    useAvatarCreatorStore.setState({ orbit: { ...st.orbit, yaw, pitch: 0.12 } });
                  }}
                  className="rounded-lg bg-[#f3e9dc] px-2 py-0.5 text-[11px] font-bold hover:bg-[#eadbc8]"
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="mb-1.5 text-[10px] text-[#9a7b62]">Drag the scene to orbit · scroll to zoom</div>
            <div className="flex flex-wrap gap-1" data-testid="avatar-expressions">
              {AVATAR_EXPRESSIONS.map((e) => (
                <button
                  key={e}
                  type="button"
                  aria-pressed={preview === e}
                  onClick={() => useAvatarCreatorStore.getState().setPreview(preview === e ? null : e)}
                  className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold transition ${
                    preview === e ? 'bg-[#6b4264] text-white' : 'bg-[#f3e6f1] text-[#6b4264] hover:bg-[#e7d0e4]'
                  }`}
                >
                  {EXPRESSION_LABEL[e]}
                </button>
              ))}
            </div>
          </div>

          {/* Tabs */}
          <div className="flex gap-1 px-3 pt-2" role="tablist">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => useAvatarCreatorStore.getState().setTab(t.id)}
                className={`flex flex-1 items-center justify-center gap-1 rounded-t-lg px-1 py-1.5 text-[11px] font-extrabold ${
                  tab === t.id ? 'bg-[#f3e9dc] text-[#4a3728]' : 'text-[#9a7b62] hover:bg-[#f8f0e6]'
                }`}
              >
                {t.icon}
                {t.label}
              </button>
            ))}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-[#f3e9dc]/40 px-3 py-3">
            {tab === 'face' && (
              <>
                <Section title="Skin tone"><Swatches label="Skin tone" colors={AVATAR_SKIN_TONES} value={a.skinTone} onPick={(c) => set({ skinTone: c })} /></Section>
                <Section title="Head shape"><Chips options={AVATAR_HEAD_SHAPES} value={a.headShape ?? 'round'} onPick={(v) => set({ headShape: v })} testId="head-shapes" /></Section>
                <Section title="Ear style"><Chips options={AVATAR_EAR_STYLES} value={a.earStyle ?? 'round'} onPick={(v) => set({ earStyle: v })} testId="ear-styles" /></Section>
                <Section title="Nose style"><Chips options={AVATAR_NOSE_STYLES} value={a.noseStyle ?? 'button'} onPick={(v) => set({ noseStyle: v })} testId="nose-styles" /></Section>
                <Section title="Eyes"><Chips options={AVATAR_EYE_STYLES} value={a.eyeStyle} onPick={(v) => set({ eyeStyle: v })} testId="eye-styles" /></Section>
                <Section title="Eye colour"><Swatches label="Eye colour" colors={AVATAR_EYE_COLORS} value={a.eyeColor} onPick={(c) => set({ eyeColor: c })} /></Section>
                <Section title="Brows"><Chips options={AVATAR_BROW_STYLES} value={a.browStyle} onPick={(v) => set({ browStyle: v })} /></Section>
                <Section title="Mouth"><Chips options={AVATAR_MOUTH_STYLES} value={a.mouthStyle} onPick={(v) => set({ mouthStyle: v })} /></Section>
                <Section title="Cheeks"><Chips options={AVATAR_BLUSH_STYLES} value={a.blushStyle} onPick={(v) => set({ blushStyle: v })} /></Section>
              </>
            )}
            {tab === 'body' && (
              <>
                <Section title="Body build"><Chips options={AVATAR_BODY_TYPES} value={a.bodyType ?? 'balanced'} onPick={(v) => set({ bodyType: v })} testId="body-types" /></Section>
                <Section title="Height">
                  <label className="flex items-center gap-2 text-[11px] font-bold text-[#5c4636]">
                    <input
                      type="range"
                      min={0.85}
                      max={1.18}
                      step={0.01}
                      value={a.heightScale ?? 1.0}
                      onChange={(e) => set({ heightScale: Number(e.target.value) })}
                      className="min-w-0 flex-1 accent-[#c8714e]"
                    />
                    <span className="w-11 text-right tabular-nums">{Math.round((a.heightScale ?? 1.0) * 100)}%</span>
                  </label>
                </Section>
                <Section title="Shoulder & torso width">
                  <label className="flex items-center gap-2 text-[11px] font-bold text-[#5c4636]">
                    <input
                      type="range"
                      min={0.85}
                      max={1.2}
                      step={0.01}
                      value={a.shoulderScale ?? 1.0}
                      onChange={(e) => set({ shoulderScale: Number(e.target.value) })}
                      className="min-w-0 flex-1 accent-[#c8714e]"
                    />
                    <span className="w-11 text-right tabular-nums">{Math.round((a.shoulderScale ?? 1.0) * 100)}%</span>
                  </label>
                </Section>
                <Section title="Head shape"><Chips options={AVATAR_HEAD_SHAPES} value={a.headShape ?? 'round'} onPick={(v) => set({ headShape: v })} /></Section>
                <Section title="Ear shape"><Chips options={AVATAR_EAR_STYLES} value={a.earStyle ?? 'round'} onPick={(v) => set({ earStyle: v })} /></Section>
                <Section title="Nose shape"><Chips options={AVATAR_NOSE_STYLES} value={a.noseStyle ?? 'button'} onPick={(v) => set({ noseStyle: v })} /></Section>
              </>
            )}
            {tab === 'hair' && (
              <>
                <Section title="3D hairstyles"><Chips options={HAIR_MODEL_IDS} value={a.hairModel} onPick={(v) => set({ hairModel: v })} testId="hair-models" /></Section>
                {a.hairModel !== 'none' && (
                  <>
                    <p className="-mt-1.5 mb-2 text-[10px] font-semibold text-[#9a7b62]">Replaces the front &amp; back pieces below (they come back if you pick None).</p>
                    <HairFitTuner id={a.hairModel} />
                  </>
                )}
                <Section title="Hair (front & top)"><Chips options={HAIR_BASES} value={a.hairBase} onPick={(v) => set({ hairBase: v })} testId="hair-bases" /></Section>
                <Section title="Hair (back)"><Chips options={HAIR_BACKS} value={a.hairBack} onPick={(v) => set({ hairBack: v })} testId="hair-backs" /></Section>
                <Section title="Hair colour"><Swatches label="Hair colour" colors={AVATAR_HAIR_COLORS} value={a.hairColor} onPick={(c) => set({ hairColor: c })} /></Section>
                <Section title="Accessory"><Chips options={AVATAR_ACCESSORIES} value={a.accessory} onPick={(v) => set({ accessory: v })} testId="accessories" /></Section>
                <Section title="Accessory & hair-tie colour"><Swatches label="Accessory colour" colors={AVATAR_CLOTH_COLORS} value={a.accessoryColor} onPick={(c) => set({ accessoryColor: c })} /></Section>
              </>
            )}
            {tab === 'outfit' && (
              <>
                <Section title="Top"><Swatches label="Top colour" colors={AVATAR_CLOTH_COLORS} value={a.topColor} onPick={(c) => set({ topColor: c })} /></Section>
                <Section title="Bottoms"><Swatches label="Bottom colour" colors={AVATAR_CLOTH_COLORS} value={a.bottomColor} onPick={(c) => set({ bottomColor: c })} /></Section>
                <Section title="Shoes"><Swatches label="Shoe colour" colors={AVATAR_CLOTH_COLORS} value={a.shoeColor} onPick={(c) => set({ shoeColor: c })} /></Section>
                <Section title="Tool belt">
                  <button
                    type="button"
                    data-testid="belt-toggle"
                    aria-pressed={a.beltVisible}
                    onClick={() => set({ beltVisible: !a.beltVisible })}
                    className={`rounded-lg px-3 py-1 text-[11px] font-bold ${a.beltVisible ? 'bg-[#c8714e] text-white' : 'bg-[#f3e9dc] hover:bg-[#eadbc8]'}`}
                  >
                    {a.beltVisible ? 'Belt on' : 'Belt off'}
                  </button>
                </Section>
                <div className="text-[10px] leading-snug text-[#9a7b62]">More outfits (hoodies, skirts, scarves…) live in My Avatar → Character Studio.</div>
              </>
            )}
            {tab === 'presets' && (
              <>
                <div className="mb-3 grid grid-cols-2 gap-1.5" data-testid="avatar-presets">
                  {AVATAR_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => applyAvatarPreset(p.id)}
                      className="flex items-center gap-2 rounded-xl bg-white/80 px-2 py-2 text-left text-[11px] font-bold shadow-sm hover:bg-white"
                    >
                      <span className="flex -space-x-1">
                        {[p.appearance.hairColor, p.appearance.topColor, p.appearance.bottomColor].map((c, i) => (
                          <span key={i} className="h-3.5 w-3.5 rounded-full border border-white" style={{ background: c }} />
                        ))}
                      </span>
                      {p.label}
                    </button>
                  ))}
                </div>
                <Section title="Share">
                  <div className="mb-1.5 flex gap-1.5">
                    <button
                      type="button"
                      data-testid="avatar-export"
                      onClick={() => {
                        const text = exportCurrentAvatar();
                        setIo({ text, msg: 'Copied to the clipboard.', err: false });
                        navigator.clipboard?.writeText(text).catch(() => setIo({ text, msg: 'Select the text below and copy it.', err: false }));
                      }}
                      className="rounded-lg bg-[#4a3728] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#5c4636]"
                    >
                      Export
                    </button>
                    <button
                      type="button"
                      data-testid="avatar-import-open"
                      onClick={() => setIo({ text: '', msg: 'Paste an exported avatar, then Apply.', err: false })}
                      className="rounded-lg bg-[#f3e9dc] px-2.5 py-1 text-[11px] font-bold hover:bg-[#eadbc8]"
                    >
                      Import
                    </button>
                  </div>
                  {io && (
                    <>
                      <textarea
                        data-testid="avatar-io"
                        value={io.text}
                        onChange={(e) => setIo({ ...io, text: e.target.value })}
                        spellCheck={false}
                        className="h-28 w-full resize-none rounded-lg border border-[#eadbc8] bg-white/90 p-2 font-mono text-[10px] text-[#4a3728]"
                      />
                      <div className="mt-1 flex items-center justify-between gap-2">
                        <span className={`text-[10px] ${io.err ? 'font-bold text-[#b3402b]' : 'text-[#9a7b62]'}`}>{io.msg}</span>
                        <button
                          type="button"
                          data-testid="avatar-import-apply"
                          onClick={() => {
                            const res = importAvatarText(io.text);
                            if (res.ok) setIo({ ...io, msg: res.warnings.length ? `Applied (${res.warnings.length} field(s) defaulted).` : 'Applied!', err: false });
                            else setIo({ ...io, msg: res.error, err: true });
                          }}
                          className="shrink-0 rounded-lg bg-[#c8714e] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#b55f3d]"
                        >
                          Apply
                        </button>
                      </div>
                    </>
                  )}
                </Section>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
};
