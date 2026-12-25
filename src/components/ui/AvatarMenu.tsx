/**
 * The avatar menu and rule page. In the game it is a side panel; at ?avatar-rules it is a full page where every
 * outfit stands side by side doing the same move next to the golden rules it has to pass.
 */
import React, { Suspense, useEffect, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { Check, Smile, X } from 'lucide-react';
import clearance from '../../data/avatarClearance.json';
import { useGLTF } from '@react-three/drei';
import { MOVE_RULES } from '../../engine/downtown/parkour';
import { allowedMove, AVATAR_GOLDEN_RULES, bodyKey, CLOTH_COLORS, EARRINGS, EYE_COLORS, FIXED_HATS, FRAME_COLORS, GEMS, GLASSES, HAIR_COLORS, HAIRSTYLES, HAT_COLORS, HATS, HEADS, JEWELRY, LEG_COLORS, LENS_COLORS, METALS, MOVE_NAMES, OUTFITS, SHADES, SHOES, SKIN_TONES, takesPattern, type AvatarLook, type Move } from '../../engine/avatarRules';
import { makeSound, speak, VOICE_SOUNDS, type VoiceSound } from '../../engine/avatarVoice';
import { PATTERNS } from '../../engine/fabric';
import { FEELING_NAMES, type Feeling } from '../../engine/faceRig';
import { useAvatarCreatorStore } from '../../store/useAvatarCreatorStore';
import { useAvatarLook } from '../../store/useAvatarLook';
import { useGameStore } from '../../store/useGameStore';
import { RiggedAvatar } from '../canvas/RiggedAvatar';

const CLEAR = clearance as unknown as Record<string, Record<string, { arm: number }>>;
const chip = (on: boolean) => `rounded-xl px-3 py-1.5 text-xs font-extrabold transition ${on ? 'bg-[#4a3728] text-[#fff8ee]' : 'bg-white text-[#4a3728] ring-1 ring-[#e2d2bc] hover:bg-[#f6ead9]'}`;

const Stage: React.FC<{ looks: AvatarLook[]; move: Move; yaw: number; feeling: Feeling; close?: boolean }> = ({ looks, move, yaw, feeling, close = false }) => (
  <Canvas orthographic camera={{ position: [0, 2.7, 60], near: 1, far: 200 }} dpr={[1, 2]} onCreated={({ camera }) => camera.lookAt(0, 2.7, 0)}>
    <Fit n={looks.length} close={close} />
    <hemisphereLight args={['#ffffff', '#b0a890', 1.6]} /><directionalLight position={[8, 20, 20]} intensity={2} />
    {looks.map((l, i) => (
      <group key={l.outfit} position={[(i - (looks.length - 1) / 2) * 4.2, 0, 0]} rotation={[0, yaw, 0]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]}><circleGeometry args={[1.5, 40]} /><meshStandardMaterial color="#d9c6a8" /></mesh>
        <Suspense fallback={null}><RiggedAvatar look={l} move={move} feeling={feeling} voiceKey="menu" /></Suspense>
      </group>
    ))}
  </Canvas>
);
/** Keeps everyone in frame at any panel size. */
const Fit: React.FC<{ n: number; close: boolean }> = ({ n, close }) => {
  const { camera, size } = useThree();
  useEffect(() => {
    const y = close ? 4.5 : 2.7;
    camera.position.set(0, y, 60); camera.lookAt(0, y, 0);
    camera.zoom = close ? Math.min(size.height / 2.3, size.width / 2.6) : Math.min(size.height / 6.6, size.width / (n * 4.2 + 0.4));
    camera.updateProjectionMatrix();
  }, [camera, size, n, close]);
  return null;
};

const Row: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section><h3 className="mb-1.5 text-xs font-extrabold text-[#7a624d]">{title}</h3><div className="flex flex-wrap gap-1.5">{children}</div></section>
);
const Swatches: React.FC<{ label: string; colors: readonly string[]; value: string | null; pick: (c: string) => void }> = ({ label, colors, value, pick }) => (
  <>{colors.map((c, i) => <button key={c} type="button" aria-label={`${label} ${i + 1}`} aria-pressed={value === c} onClick={() => pick(c)} style={{ background: c }} className={`h-8 w-8 rounded-full ring-2 ring-offset-2 ring-offset-[#fff8ee] ${value === c ? 'ring-[#4a3728]' : 'ring-transparent hover:ring-[#d8c4aa]'}`} />)}</>
);

const Pick = <T extends string>({ title, items, value, pick, none = true }: { title: string; items: readonly { id: T; name: string }[]; value: T | null; pick: (v: T | null) => void; none?: boolean }) => (
  <Row title={title}>{none && <button type="button" aria-pressed={value === null} className={chip(value === null)} onClick={() => pick(null)}>None</button>}{items.map((x) => <button key={x.id} type="button" aria-pressed={x.id === value} className={chip(x.id === value)} onClick={() => pick(x.id)}>{x.name}</button>)}</Row>
);
const named = <T extends string>(o: Record<T, string>) => (Object.keys(o) as T[]).map((id) => ({ id, name: o[id] }));
const TABS = [['moves', 'Moves'], ['person', 'Face and hair'], ['clothes', 'Clothes'], ['hats', 'Head wear'], ['extras', 'Glasses and jewelry'], ['voice', 'Feelings and voice']] as const;
export type Tab = (typeof TABS)[number][0];
/** Tabs that are about the head get a close view. */
const CLOSE: readonly Tab[] = ['person', 'hats', 'extras', 'voice'];
interface Trying { move: Move; setMove: (m: Move) => void; feeling: Feeling; setFeeling: (f: Feeling) => void; tab: Tab; setTab: (t: Tab) => void; turn: () => void }
const useTrying = (first: Move) => {
  const [move, setMove] = useState<Move>(first), [feeling, setFeeling] = useState<Feeling>('calm'), [tab, setTab] = useState<Tab>('moves'), [yaw, setYaw] = useState(0.35);
  return { move, setMove, feeling, setFeeling, tab, setTab, yaw, turn: () => setYaw((y) => y + Math.PI / 4), close: CLOSE.includes(tab) };
};

const Choices: React.FC<Trying & { outfits?: boolean }> = ({ outfits = true, move, setMove, feeling, setFeeling, tab, setTab, turn }) => {
  const look = useAvatarLook((s) => s.look), wear = useAvatarLook((s) => s.wear), her = look.head === 'girl';
  const [line, setLine] = useState('Hello! I am ready to build a house.');
  return (
    <div className="space-y-3.5">
      <div role="tablist" className="flex flex-wrap gap-1.5">{TABS.map(([id, name]) => <button key={id} type="button" role="tab" aria-selected={tab === id} className={chip(tab === id)} onClick={() => setTab(id)}>{name}</button>)}<button type="button" className={chip(false)} onClick={turn}>Turn</button></div>
      {tab === 'moves' && <Pick title="Try a move" none={false} items={named(MOVE_NAMES)} value={move} pick={(m) => m && setMove(m)} />}
      {tab === 'person' && <>
        <Pick title="Face and body" none={false} items={HEADS} value={look.head} pick={(head) => head && wear({ head })} />
        <Pick title="Hairstyle" none={false} items={HAIRSTYLES} value={look.style} pick={(style) => style && wear({ style })} />
        <Row title="Hair colour"><Swatches label="Hair colour" colors={HAIR_COLORS} value={look.hair} pick={(hair) => wear({ hair })} /></Row>
        <Row title="Eye colour"><Swatches label="Eye colour" colors={EYE_COLORS} value={look.eyes} pick={(eyes) => wear({ eyes })} /></Row>
        <Row title="Skin tone"><Swatches label="Skin tone" colors={SKIN_TONES} value={look.skin} pick={(skin) => wear({ skin })} /></Row>
      </>}
      {tab === 'clothes' && <>
        {outfits && <Pick title="Outfit" none={false} items={OUTFITS} value={look.outfit} pick={(outfit) => outfit && wear({ outfit })} />}
        <Row title="Clothes colour"><button type="button" className={chip(look.cloth === null)} onClick={() => wear({ cloth: null })}>As made</button><Swatches label="Clothes colour" colors={CLOTH_COLORS} value={look.cloth} pick={(cloth) => wear({ cloth })} /></Row>
        <Row title="Trousers"><button type="button" className={chip(look.legs === null)} onClick={() => wear({ legs: null })}>Match for me</button><Swatches label="Trousers colour" colors={LEG_COLORS} value={look.legs} pick={(legs) => wear({ legs })} /></Row>
        <Row title="Shoes"><span className="text-sm">{SHOES[look.outfit].name}</span></Row>
      </>}
      {tab === 'hats' && <>
        <Pick title="Head wear" items={HATS} value={look.hat} pick={(hat) => wear({ hat, hatColor: null, hatTrim: null })} />
        {look.hat && !FIXED_HATS.includes(look.hat) && <>
          <Row title="Main colour"><button type="button" className={chip(look.hatColor === null)} onClick={() => wear({ hatColor: null })}>As made</button><Swatches label="Head wear colour" colors={HAT_COLORS} value={look.hatColor} pick={(hatColor) => wear({ hatColor })} /></Row>
          <Row title="Second colour"><button type="button" className={chip(look.hatTrim === null)} onClick={() => wear({ hatTrim: null })}>As made</button><Swatches label="Second colour" colors={HAT_COLORS} value={look.hatTrim} pick={(hatTrim) => wear({ hatTrim })} /></Row>
          {takesPattern(look.hat) && <Pick title="Pattern" none={false} items={PATTERNS} value={look.hatPattern} pick={(p) => p && wear({ hatPattern: p })} />}
        </>}
      </>}
      {tab === 'extras' && <>
        <Pick title="Glasses" items={GLASSES} value={look.glasses} pick={(glasses) => wear({ glasses })} />
        {look.glasses && <>
          <Pick title="Lenses" none={false} items={SHADES} value={look.shade} pick={(shade) => shade && wear({ shade })} />
          {look.shade !== 'clear' && <Row title="Lens colour"><Swatches label="Lens colour" colors={LENS_COLORS} value={look.lens} pick={(lens) => wear({ lens })} /></Row>}
          <Row title="Frame colour"><Swatches label="Frame colour" colors={FRAME_COLORS} value={look.frame} pick={(frame) => wear({ frame })} /></Row>
        </>}
        <Pick title="Earrings" items={EARRINGS} value={look.earrings} pick={(earrings) => wear({ earrings })} />
        <Pick title="Face jewelry" items={JEWELRY} value={look.jewelry} pick={(jewelry) => wear({ jewelry })} />
        {(look.earrings || look.jewelry) && <><Row title="Metal"><Swatches label="Metal" colors={METALS} value={look.metal} pick={(metal) => wear({ metal })} /></Row><Row title="Gem colour"><Swatches label="Gem colour" colors={GEMS} value={look.gem} pick={(gem) => wear({ gem })} /></Row></>}
      </>}
      {tab === 'voice' && <>
        <Pick title="Feeling" none={false} items={named(FEELING_NAMES)} value={feeling} pick={(f) => f && setFeeling(f)} />
        <Pick<VoiceSound> title="Sounds" none={false} items={named(VOICE_SOUNDS)} value={null} pick={(s) => s && makeSound('menu', s, her)} />
        <Row title="Say something"><input aria-label="Words to say" value={line} maxLength={160} onChange={(e) => setLine(e.target.value)} className="min-w-0 flex-1 rounded-xl bg-white px-3 py-1.5 text-sm ring-1 ring-[#e2d2bc]" /><button type="button" className={chip(true)} onClick={() => speak('menu', line, her)}>Speak</button></Row>
      </>}
    </div>
  );
};

const Rules: React.FC = () => (
  <ol className="space-y-2.5">{AVATAR_GOLDEN_RULES.map((r, i) => <li key={r.id} className="flex gap-2.5"><b className="w-5 shrink-0 text-right text-sm text-[#a5794f]">{i + 1}</b><div><b className="text-sm">{r.rule}</b><p className="text-xs leading-relaxed text-[#7a624d]">{r.how}</p></div></li>)}
    <li className="pt-2 text-sm font-bold">Moves you can do</li>
    {MOVE_RULES.map((r) => <li key={r.id} className="pl-7"><b className="text-sm">{r.rule}</b><p className="text-xs leading-relaxed text-[#7a624d]">{r.how}</p></li>)}</ol>
);

/** The panel in the game. Opened by every "change your look" button. */
export const AvatarMenu: React.FC<{ showToggle?: boolean }> = ({ showToggle = false }) => {
  const open = useAvatarCreatorStore((s) => s.open), modal = useGameStore((s) => s.characterCreatorOpen), look = useAvatarLook((s) => s.look);
  const t = useTrying('stand'), shown = open || modal;
  useEffect(() => { if (shown) for (const h of HATS) useGLTF.preload(`/models/avatars/hat_${h.id}.glb`); }, [shown]);
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  if (!open && !modal) {
    return showToggle ? (
      <button type="button" data-hud="true" data-testid="avatar-creator-toggle" onPointerDown={stop} onMouseDown={stop} onClick={(e) => { stop(e); useAvatarCreatorStore.getState().toggle(); }}
        className="pointer-events-auto fixed bottom-4 left-4 z-[60] flex items-center gap-1.5 rounded-2xl bg-[#fff8ee] px-3.5 py-2 text-xs font-extrabold text-[#4a3728] shadow-lg transition hover:bg-[#f6ead9]"><Smile className="h-4 w-4" />Your avatar</button>
    ) : null;
  }
  const close = () => { if (open) useAvatarCreatorStore.getState().toggle(); if (modal) useGameStore.getState().setCharacterCreatorOpen(false); };
  return (
    <div data-hud="true" data-testid="avatar-menu" role="dialog" aria-label="Your avatar" onPointerDown={stop} onMouseDown={stop} onClick={stop} onWheel={stop} onKeyDown={stop}
      className="pointer-events-auto fixed bottom-4 right-4 top-20 z-[70] flex w-[min(400px,calc(100vw-2rem))] flex-col overflow-hidden rounded-3xl bg-[#fff8ee] text-[#4a3728] shadow-2xl">
      <header className="flex items-center justify-between px-5 pb-1 pt-4"><h2 className="text-lg font-black">Your avatar</h2><button type="button" aria-label="Close" onClick={close} className="rounded-full p-1.5 hover:bg-[#f0e0ca]"><X className="h-5 w-5" /></button></header>
      <div className="h-[34%] min-h-[180px] shrink-0"><Stage looks={[look]} move={t.move} yaw={t.yaw} feeling={t.feeling} close={t.close} /></div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 pb-5 pt-2">
        <Choices {...t} />
        <details><summary className="cursor-pointer text-xs font-extrabold text-[#7a624d]">Avatar golden rules</summary><div className="pt-3"><Rules /></div></details>
      </div>
    </div>
  );
};

/** ?avatar-rules */
export default function AvatarRulesPage() {
  const look = useAvatarLook((s) => s.look), wear = useAvatarLook((s) => s.wear);
  const t = useTrying((new URLSearchParams(location.search).get('m') as Move) || 'walk'), move = t.move;
  return (
    <main className="h-screen overflow-y-auto bg-[#f6ead9] text-[#4a3728]">
      <div className="mx-auto max-w-[1500px] px-6 py-6">
        <h1 className="text-2xl font-black">Avatar rule menu</h1>
        <p className="mt-1 max-w-[70ch] text-sm text-[#7a624d]">Everyone below plays the same move on the same skeleton. Pick the one the game should start with, then try the moves and hair from every side.</p>
        <div className="mt-4 h-[46vh] min-h-[320px] rounded-3xl bg-[#dfeaf0]"><Stage looks={t.close ? [look] : OUTFITS.map((o) => ({ ...look, outfit: o.id }))} move={move} yaw={t.yaw} feeling={t.feeling} close={t.close} /></div>
        <div className="mt-3 grid grid-cols-5 gap-3">
          {OUTFITS.map((o) => {
            const c = CLEAR[bodyKey({ ...look, outfit: o.id })][allowedMove(o.id, move)], deep = c.arm, ok = deep <= 1, on = look.outfit === o.id;
            return (
              <button key={o.id} type="button" aria-pressed={on} onClick={() => wear({ outfit: o.id })} className={`rounded-2xl p-3 text-left transition ${on ? 'bg-[#4a3728] text-[#fff8ee]' : 'bg-[#fff8ee] hover:bg-white'}`}>
                <b className="flex items-center gap-1.5 text-sm">{on && <Check className="h-4 w-4" />}{o.name}</b>
                <span className="mt-1 block text-xs opacity-80">{allowedMove(o.id, move) !== move ? `Too bulky to ${MOVE_NAMES[move].toLowerCase()}, plays ${MOVE_NAMES[allowedMove(o.id, move)].toLowerCase()}` : `${MOVE_NAMES[move]}: ${ok ? 'passes' : 'fails'}, deepest touch ${deep.toFixed(1)} in`}</span>
              </button>
            );
          })}
        </div>
        <div className="mt-6 grid gap-8 lg:grid-cols-2"><Choices {...t} outfits={false} /><section><h2 className="mb-3 text-base font-black">Golden rules</h2><Rules /></section></div>
      </div>
    </main>
  );
}
