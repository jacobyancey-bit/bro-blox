import React, { useEffect, useRef, useState } from 'react';
import { useWorldTileStore } from '../../store/useWorldTileStore';
import { useInteractiveAssetsStore } from '../../store/useInteractiveAssetsStore';
import { tileAim } from '../../store/worldTileAim';

export interface RadialToolDef {
  id: 'brush' | 'rect' | 'eyedropper' | 'demolish' | 'rotate' | 'undo' | 'snap' | 'avatar';
  label: string;
  hint: string;
  icon: string;
}

export const RADIAL_TOOLS: readonly RadialToolDef[] = [
  { id: 'brush', label: 'Brush', hint: 'Paint terrain tiles', icon: '🖌️' },
  { id: 'rect', label: 'Rect', hint: 'Drag-fill rectangle', icon: '▢' },
  { id: 'eyedropper', label: 'Pick Tile', hint: 'Sample tile under cursor', icon: '💧' },
  { id: 'demolish', label: 'Demolish', hint: 'Remove tiles (X)', icon: '🔨' },
  { id: 'rotate', label: 'Rotate', hint: 'Rotate ghost / tile (R)', icon: '↻' },
  { id: 'undo', label: 'Undo', hint: 'Undo last placement', icon: '↶' },
  { id: 'snap', label: 'Snap', hint: 'Toggle 3D wall snap', icon: '🧲' },
  { id: 'avatar', label: 'Interact', hint: 'Walk & interact mode', icon: '🚶' },
];

export function executeRadialTool(id: RadialToolDef['id']): void {
  const wt = useWorldTileStore.getState();
  const ia = useInteractiveAssetsStore.getState();

  switch (id) {
    case 'brush':
      ia.cancelPlacing();
      wt.setFillTool('brush');
      wt.setDemolish(false);
      if (!wt.active) wt.setActive(true);
      break;
    case 'rect':
      ia.cancelPlacing();
      wt.setFillTool('rect');
      wt.setDemolish(false);
      if (!wt.active) wt.setActive(true);
      break;
    case 'eyedropper': {
      const aim = tileAim.tile;
      if (aim) {
        const data = wt.world.getTile(aim.ix, aim.iz);
        const pickedNum = data?.objectId || data?.wallId || data?.groundId || 0;
        const pickedId = pickedNum ? wt.world.registry.byNumber(pickedNum)?.id : null;
        if (pickedId) {
          ia.cancelPlacing();
          wt.selectAsset(pickedId);
          wt.setDemolish(false);
          if (!wt.active) wt.setActive(true);
        }
      }
      break;
    }
    case 'demolish': {
      ia.cancelPlacing();
      const next = !wt.demolish;
      wt.setDemolish(next);
      if (next && !wt.active) wt.setActive(true);
      break;
    }
    case 'rotate':
      if (ia.placingSpecId) ia.rotatePlacement(1);
      else wt.rotate(1);
      break;
    case 'undo':
      if (ia.placingSpecId && ia.undoStack.length > 0) ia.undoLastPlacement();
      else if (wt.history.length > 0) wt.undo();
      else if (ia.undoStack.length > 0) ia.undoLastPlacement();
      break;
    case 'snap':
      ia.setSnapEnabled(!ia.snapEnabled);
      break;
    case 'avatar':
      ia.cancelPlacing();
      wt.setActive(false);
      wt.setDemolish(false);
      break;
  }
}

/**
 * Animal-Crossing-style Hold-Tab Radial Quick-Tool Wheel.
 * Hold [Tab] to open around the cursor (clamped inside viewport), flick toward a wedge,
 * and release [Tab] (or click) to trigger the tool without moving to the top bar.
 */
export const CozyRadialWheel: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [center, setCenter] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const cursorRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const activeIdxRef = useRef<number | null>(null);
  const openRef = useRef(false);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      cursorRef.current = { x: e.clientX, y: e.clientY };
      if (!openRef.current) return;
      const dx = e.clientX - center.x;
      const dy = e.clientY - center.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 32) {
        activeIdxRef.current = null;
        setActiveIdx(null);
        return;
      }
      // Angle 0 at top (-Y), clockwise across 8 wedges
      const raw = Math.atan2(dx, -dy);
      const norm = raw < 0 ? raw + Math.PI * 2 : raw;
      const slice = (Math.PI * 2) / RADIAL_TOOLS.length;
      const idx = Math.floor(((norm + slice / 2) % (Math.PI * 2)) / slice);
      activeIdxRef.current = idx;
      setActiveIdx(idx);
    };

    window.addEventListener('pointermove', onMove);
    return () => window.removeEventListener('pointermove', onMove);
  }, [center]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      e.preventDefault();
      if (e.repeat || openRef.current) return;

      const pad = 148;
      const cx =
        cursorRef.current.x > 0
          ? Math.max(pad, Math.min(window.innerWidth - pad, cursorRef.current.x))
          : window.innerWidth / 2;
      const cy =
        cursorRef.current.y > 0
          ? Math.max(pad, Math.min(window.innerHeight - pad, cursorRef.current.y))
          : window.innerHeight / 2;

      setCenter({ x: cx, y: cy });
      activeIdxRef.current = null;
      setActiveIdx(null);
      openRef.current = true;
      setOpen(true);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !openRef.current) return;
      e.preventDefault();
      const chosen = activeIdxRef.current;
      openRef.current = false;
      setOpen(false);
      setActiveIdx(null);
      activeIdxRef.current = null;
      if (chosen !== null && RADIAL_TOOLS[chosen]) {
        executeRadialTool(RADIAL_TOOLS[chosen].id);
      }
    };

    const onBlur = () => {
      if (!openRef.current) return;
      openRef.current = false;
      setOpen(false);
      setActiveIdx(null);
      activeIdxRef.current = null;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  if (!open) return null;

  const activeTool = activeIdx !== null ? RADIAL_TOOLS[activeIdx] : null;
  const radius = 92;

  return (
    <div
      data-hud="true"
      data-testid="cozy-radial-wheel"
      onPointerDown={(e) => e.stopPropagation()}
      style={{ left: center.x, top: center.y }}
      className="pointer-events-auto fixed z-[70] -translate-x-1/2 -translate-y-1/2 font-sans select-none"
    >
      {/* Outer Soft Parchment Ring */}
      <div className="relative h-[252px] w-[252px] rounded-full border-2 border-[#d8ccb6] bg-[#f6efe2]/92 shadow-[0_14px_40px_rgba(74,59,44,0.28)] backdrop-blur-md">
        {RADIAL_TOOLS.map((tool, idx) => {
          const angle = (idx / RADIAL_TOOLS.length) * Math.PI * 2;
          const x = 126 + Math.sin(angle) * radius;
          const y = 126 - Math.cos(angle) * radius;
          const isActive = activeIdx === idx;
          return (
            <button
              key={tool.id}
              type="button"
              onMouseEnter={() => {
                activeIdxRef.current = idx;
                setActiveIdx(idx);
              }}
              onClick={() => {
                openRef.current = false;
                setOpen(false);
                executeRadialTool(tool.id);
              }}
              style={{ left: x, top: y }}
              className={`absolute flex h-[56px] w-[56px] -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-full border transition ${
                isActive
                  ? 'scale-110 border-[#5f7f63] bg-[#76967a] text-white shadow-md'
                  : 'border-[#dfd3be] bg-[#fffcf5]/95 text-[#4a3b2c] hover:bg-white'
              }`}
            >
              <span className="text-[17px] leading-none">{tool.icon}</span>
              <span className="mt-0.5 text-[9px] font-extrabold leading-none">{tool.label}</span>
            </button>
          );
        })}

        {/* Center Cozy Hub */}
        <div className="pointer-events-none absolute left-1/2 top-1/2 flex h-[92px] w-[92px] -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-full border border-[#d8ccb6] bg-[#fcf7ee]/96 px-2 text-center shadow-inner">
          {activeTool ? (
            <>
              <span className="text-[12px] font-extrabold text-[#4a3b2c]">{activeTool.label}</span>
              <span className="mt-0.5 text-[9px] font-semibold leading-tight text-[#7d6b57]">
                {activeTool.hint}
              </span>
            </>
          ) : (
            <>
              <span className="text-[11px] font-extrabold text-[#5b4a39]">Quick Tools</span>
              <span className="mt-0.5 text-[9px] font-semibold text-[#8a7661]">
                Flick & release Tab
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
