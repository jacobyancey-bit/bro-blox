/**
 * Radial menu + the one always-on Menu button (contextual HUD, docs/GAME_FEEL_MATH.md section 7).
 * Hold Tab: the ring opens around the screen centre, point at a slice, release Tab to choose it.
 * Or click Menu (bottom right), then click a slice. Esc closes. Not mounted in photo mode (its own HUD). Kid-sized targets, high-contrast labels.
 */
import React, { useEffect, useRef, useState } from 'react';
import { useGameStore } from '../../store/useGameStore';
import { useHudStore } from '../../store/useHudStore';
import { useWorldTileStore } from '../../store/useWorldTileStore';
import { useAvatarCreatorStore } from '../../store/useAvatarCreatorStore';
import { useLifeStore } from '../../store/useLifeStore';

interface Slice { id: string; label: string; icon: string; run: () => void }

const pressKey = (key: string) => window.dispatchEvent(new KeyboardEvent('keydown', { key, code: `Key${key.toUpperCase()}`, bubbles: true }));

function slices(): Slice[] {
  const g = useGameStore.getState();
  const tiles = useWorldTileStore.getState();
  return [
    { id: 'build', label: tiles.active ? 'Stop building' : 'Build', icon: '🔨', run: () => { if (g.mode !== 'builder') g.setMode('builder'); useWorldTileStore.getState().toggleActive(); } },
    { id: 'architect', label: g.mode === 'architect' ? 'Walk' : 'Plan view', icon: g.mode === 'architect' ? '🚶' : '📐', run: () => g.setMode(g.mode === 'architect' ? 'builder' : 'architect') },
    { id: 'map', label: 'Map', icon: '🗺️', run: () => pressKey('m') },
    { id: 'avatar', label: 'My look', icon: '🧑', run: () => useAvatarCreatorStore.getState().toggle() },
    { id: 'jobs', label: 'Jobs', icon: '⭐', run: () => g.setJobsModalOpen(true) },
    { id: 'shop', label: 'Shop', icon: '🛒', run: () => useLifeStore.getState().setShopOpen(true) },
    { id: 'guide', label: 'Guide', icon: '📖', run: () => g.setFieldGuideOpen(true) },
    { id: 'photo', label: 'Photo', icon: '📷', run: () => g.setPhotoMode(true) },
    { id: 'save', label: 'Save', icon: '💾', run: () => g.saveCurrentBuild() },
    { id: 'panels', label: useHudStore.getState().allPanels ? 'Fewer panels' : 'All panels', icon: '🧰', run: () => useHudStore.getState().toggleAllPanels() },
  ];
}

const RING_R = 190; // px from centre to slice centre
const SLICE = 92;  // slice button size (kid-sized target)

export const RadialMenu: React.FC = () => {
  const open = useHudStore((s) => s.radialOpen);
  const setOpen = useHudStore((s) => s.setRadialOpen);
  const [hover, setHover] = useState<number | null>(null);
  const [items, setItems] = useState<Slice[]>([]);
  const heldRef = useRef(false);
  const hoverRef = useRef<number | null>(null);
  hoverRef.current = hover;

  const show = () => { setItems(slices()); setHover(null); setOpen(true); if (document.pointerLockElement) document.exitPointerLock(); };
  const choose = (i: number | null) => { setOpen(false); heldRef.current = false; if (i != null) items[i]?.run(); };

  useEffect(() => {
    const typing = (e: KeyboardEvent) => e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
    const down = (e: KeyboardEvent) => {
      if (typing(e)) return;
      // Tab used to flip walk/plan view (App.tsx); the radial menu owns it now and keeps that as its 'Plan view' slice
      if (e.code === 'Tab') { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat && !useHudStore.getState().radialOpen) { heldRef.current = true; show(); } }
      else if (e.code === 'Escape' && useHudStore.getState().radialOpen) { e.stopPropagation(); setOpen(false); }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Tab' && heldRef.current) { e.preventDefault(); e.stopImmediatePropagation(); choose(hoverRef.current); }
    };
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', up, true);
    return () => { window.removeEventListener('keydown', down, true); window.removeEventListener('keyup', up, true); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);

  // Point at a slice: the angle from the screen centre picks it (outside a small dead zone).
  const onMove = (e: React.PointerEvent) => {
    const dx = e.clientX - innerWidth / 2, dy = e.clientY - innerHeight / 2;
    if (Math.hypot(dx, dy) < 60) { setHover(null); return; }
    const n = items.length;
    const a = (Math.atan2(dx, -dy) + 2 * Math.PI) % (2 * Math.PI);
    setHover(Math.round(a / ((2 * Math.PI) / n)) % n);
  };

  return (
    <>
      {!open && (
        <button
          data-hud="true"
          aria-label="Menu (hold Tab)"
          onClick={show}
          className="fixed bottom-5 right-5 z-50 h-14 min-w-14 px-4 rounded-2xl bg-[#3a2a1e]/85 text-[#fff8ec] text-base font-extrabold shadow-lg backdrop-blur hover:bg-[#3a2a1e] transition"
        >
          ☰ Menu
        </button>
      )}
      {open && (
        <div
          data-hud="true"
          className="fixed inset-0 z-[60] bg-black/35"
          onPointerMove={onMove}
          onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}
          role="menu"
          aria-label="Game menu"
        >
          {items.map((s, i) => {
            const a = (i / items.length) * 2 * Math.PI;
            const x = innerWidth / 2 + Math.sin(a) * RING_R - SLICE / 2;
            const y = innerHeight / 2 - Math.cos(a) * RING_R - SLICE / 2;
            const on = hover === i;
            return (
              <button
                key={s.id}
                role="menuitem"
                onPointerEnter={() => setHover(i)}
                onClick={() => choose(i)}
                style={{ left: x, top: y, width: SLICE, height: SLICE }}
                className={`fixed rounded-full flex flex-col items-center justify-center gap-0.5 font-extrabold text-sm shadow-xl transition-transform ${
                  on ? 'scale-110 bg-[#fff8ec] text-[#2b1d12] ring-4 ring-[#e8a15a]' : 'bg-[#3a2a1e] text-[#fff8ec]'
                }`}
              >
                <span className="text-2xl leading-none" aria-hidden>{s.icon}</span>
                {s.label}
              </button>
            );
          })}
          <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-center text-[#fff8ec] font-extrabold text-lg drop-shadow pointer-events-none">
            {hover != null ? items[hover]?.label : 'Point and release Tab'}
          </div>
        </div>
      )}
    </>
  );
};
