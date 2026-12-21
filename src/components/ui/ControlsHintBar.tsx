import React, { useEffect, useRef, useState } from 'react';
import { HelpCircle, X } from 'lucide-react';
import { useGameStore } from '../../store/useGameStore';
import { useNavigationStore } from '../../store/useNavigationStore';

/**
 * Context-sensitive bottom-right / bottom-center control hint pill + "?" Quick-Help Modal.
 * Always shows only the 3–4 shortcuts relevant to what the player is doing RIGHT NOW!
 */
export const ControlsHintBar: React.FC = () => {
  const mode = useGameStore((s) => s.mode);
  const activeTool = useGameStore((s) => s.activeTool);
  const selectedFurnitureId = useGameStore((s) => s.selectedFurnitureId);
  const drivingVehicleId = useGameStore((s) => s.drivingVehicleId);
  const controlsHelpOpen = useNavigationStore((s) => s.controlsHelpOpen);
  const setControlsHelpOpen = useNavigationStore((s) => s.setControlsHelpOpen);

  // The Toolbelt is centered along the bottom and its width/height change with the tab and its
  // panels. When it would run under this pill, lift the pill to sit just above the Toolbelt.
  const hintRef = useRef<HTMLDivElement>(null);
  const [liftPx, setLiftPx] = useState<number | null>(null);
  useEffect(() => {
    const belt = document.querySelector<HTMLElement>('[data-toolbelt="true"]');
    const hint = hintRef.current;
    if (!belt || !hint) return;
    const EDGE = 12; // bottom-3 / right-3
    const GAP = 8;
    const update = () => {
      const b = belt.getBoundingClientRect();
      const hintLeft = window.innerWidth - EDGE - hint.offsetWidth;
      const collides = hint.offsetWidth > 0 && b.width > 0 && b.right + GAP > hintLeft;
      setLiftPx(collides ? Math.round(window.innerHeight - b.top + GAP) : null);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(belt);
    ro.observe(hint);
    window.addEventListener('resize', update);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', update);
    };
  }, []);

  let hints: Array<[string, string]> = [];

  if (drivingVehicleId) {
    hints = [
      ['W/S', 'Drive'],
      ['A/D', 'Steer'],
      ['Space', 'Brake'],
      ['F', 'Exit Vehicle'],
    ];
  } else if (mode === 'builder') {
    hints = [
      ['WASD', 'Walk'],
      ['Shift', 'Run'],
      ['C', 'Crouch'],
      ['E / Click', 'Interact'],
      ['V', '1st/3rd Cam'],
    ];
  } else if (activeTool === 'furnish') {
    hints = [
      ['Click', 'Place'],
      ['R', 'Rotate 90°'],
      ['Shift', 'Fine Snap'],
      ['Alt+Click', 'Copy Item'],
      ['Esc', 'Cancel'],
    ];
  } else if (selectedFurnitureId) {
    hints = [
      ['Arrows', 'Nudge 1ft'],
      ['R / Q / E', 'Rotate'],
      ['Del', 'Store'],
      ['Esc', 'Deselect'],
    ];
  } else if (activeTool === 'paintbrush' || activeTool === 'roller') {
    hints = [
      ['Click / Drag', 'Paint'],
      ['Alt+Click', 'Eyedropper'],
      ['Ctrl+Z', 'Undo'],
    ];
  } else {
    hints = [
      ['WASD', 'Pan'],
      ['Mid-Drag', 'Orbit'],
      ['Q/E', 'Height'],
      ['Ctrl+Z', 'Undo'],
    ];
  }

  return (
    <>
      <div
        ref={hintRef}
        data-hud="true"
        style={liftPx !== null ? { bottom: liftPx } : undefined}
        className="fixed bottom-3 right-3 z-30 hidden md:flex items-center gap-1.5 bg-[#fffaf2]/88 border border-[#e5d5c0] rounded-2xl px-2.5 py-1 shadow-md backdrop-blur-xs text-[10.5px] font-bold text-[#5c4838]"
      >
        {hints.map(([key, action]) => (
          <span key={key} className="flex items-center gap-1">
            <kbd className="px-1.5 py-0.5 rounded-md bg-[#f2e8da] border border-[#dfcfb9] text-[10px] font-black text-[#3c2f2f]">
              {key}
            </kbd>
            <span>{action}</span>
          </span>
        ))}
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent('hb:toggle-world-map'))}
          title="Open 3,200 ft World Map (M)"
          className="ml-1 px-2 py-0.5 rounded-lg bg-[#5c7c66] hover:bg-[#4a6753] text-white text-[10px] font-extrabold cursor-pointer transition"
        >
          🗺️ Map (M)
        </button>
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent('hb:toggle-mp3-pocket'))}
          title="Pocket MP3 Player & HearthSync PC (P)"
          className="px-2 py-0.5 rounded-lg bg-[#3c2f2f] hover:bg-[#2a2020] text-[#fffaf2] text-[10px] font-extrabold cursor-pointer transition"
        >
          🎧 MP3 (P)
        </button>
        <button
          type="button"
          onClick={() => setControlsHelpOpen(true)}
          title="All Controls & Shortcuts"
          className="ml-1 p-1 rounded-lg hover:bg-[#e8d8c3] text-[#7a6352] hover:text-[#3c2f2f] cursor-pointer transition"
        >
          <HelpCircle className="w-3.5 h-3.5" />
        </button>
      </div>

      {controlsHelpOpen && (
        <div
          data-hud="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setControlsHelpOpen(false);
          }}
        >
          <div className="bg-[#fffaf2] border-2 border-[#e5d5c0] rounded-3xl shadow-2xl w-full max-w-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#e9dcc9] pb-3">
              <div>
                <h2 className="font-display font-bold text-lg text-[#3c2f2f]">
                  Hearth &amp; Beam Controls Guide
                </h2>
                <p className="text-xs font-semibold text-[#7a6352]">
                  Everything you need to build, decorate, walk, and drive around Maple Creek!
                </p>
              </div>
              <button
                type="button"
                onClick={() => setControlsHelpOpen(false)}
                className="p-2 rounded-xl hover:bg-[#e8d8c3] text-[#5c4838] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="bg-white border border-[#efe3d2] rounded-2xl p-3 space-y-1.5">
                <div className="font-black text-[#3c2f2f] mb-1">🏗️ Architect (Build) Mode</div>
                <div><strong>WASD</strong> — Pan camera</div>
                <div><strong>Middle / Right Drag</strong> — Orbit camera</div>
                <div><strong>Q / E</strong> — Lower / Raise camera</div>
                <div><strong>R / Shift</strong> — Rotate 90° / Fine 0.5ft snap</div>
                <div><strong>Alt + Click</strong> — Eyedropper paint or clone furniture</div>
                <div><strong>Ctrl + Z</strong> — Undo walls, decor &amp; Clear Lot</div>
              </div>
              <div className="bg-white border border-[#efe3d2] rounded-2xl p-3 space-y-1.5">
                <div className="font-black text-[#3c2f2f] mb-1">🚶 Builder (Play) &amp; Driving</div>
                <div><strong>WASD + Shift</strong> — Walk &amp; Sprint</div>
                <div><strong>Space / C</strong> — Jump / Crouch</div>
                <div><strong>E or Click</strong> — Sit, Sleep, Eat, Open Door, Grab Pallet</div>
                <div><strong>F</strong> — Enter / Exit Bicycle, Pickup, or Cars</div>
                <div><strong>V</strong> — Toggle 3rd-Person / 1st-Person Camera</div>
                <div><strong>Ctrl + Shift + T</strong> — QA Test Saves Switcher</div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
