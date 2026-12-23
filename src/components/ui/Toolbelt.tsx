import React, { useEffect, useState } from 'react';
import {
  Armchair,
  Brush,
  Eraser,
  Footprints,
  Hammer,
  Layers,
  MousePointerClick,
  PaintBucket,
  PaintRoller,
  PencilRuler,
  Radio,
  RotateCw,
  Sparkles,
  Wind,
  LayoutGrid,
  Trash2,
} from 'lucide-react';
import { BuilderTool, PaintSheen } from '../../types/architecture';
import { COZY_PAINT_PALETTE, useGameStore } from '../../store/useGameStore';
import { DECOR_PACKS } from '../../data/decorPacks';
import { ROOM_STARTER_SETS } from '../../data/roomStarterSets';
import { useLifeStore } from '../../store/useLifeStore';
import { useTerrainEditStore, TerrainBrushMode } from '../../store/useTerrainEditStore';
import { furniturePrice, MaterialId } from '../../data/interactions';
import { FurnitureThumbnail } from './FurnitureThumbnail';
import { DEFAULT_LOT_ID, LOTS } from '../../data/lots';
import { WorldTileHud } from './WorldTileHud';
import { useWorldTileStore } from '../../store/useWorldTileStore';
import { useHudStore } from '../../store/useHudStore';

const TOOL_MATERIAL_MAP: Partial<Record<BuilderTool, MaterialId>> = {
  sheathing: 'sheathing',
  siding: 'siding',
  shingles: 'shingles',
  insulate: 'insulation',
  drywall: 'drywall',
  mud: 'mud',
  primer: 'primer',
};

type DockTab = 'build' | 'carpentry' | 'decorate' | 'terrain';

const BUILD_TOOLS: {
  id: BuilderTool;
  label: string;
  hint: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  { id: 'inspect', label: 'Inspect & Edit', hint: 'Hover / Click wall', icon: MousePointerClick },
  { id: 'drawwall', label: 'Draw Wall', hint: 'Snap grid + tape', icon: PencilRuler },
  { id: 'remove', label: 'Peel / Demo', hint: 'Remove layer/item', icon: Eraser },
  { id: 'slab', label: 'Concrete Squares', hint: "1' or ½' slab grid", icon: LayoutGrid },
  { id: 'floor', label: 'Flooring', hint: 'Paint over slab', icon: PaintBucket },
  { id: 'griderase', label: 'Erase Squares', hint: 'Floor or slab', icon: Trash2 },
];

const CARPENTRY_TOOLS: {
  id: BuilderTool;
  num: string;
  label: string;
  hint: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  { id: 'hammer', num: '1', label: 'Frame', hint: 'Studs & Headers', icon: Hammer },
  { id: 'sheathing', num: '2', label: 'OSB Sheath', hint: 'Exterior Panel', icon: Layers },
  { id: 'siding', num: '3', label: 'Siding', hint: 'Weather Shell', icon: Sparkles },
  { id: 'shingles', num: '4', label: 'Shingles', hint: 'Seal Roof', icon: Layers },
  { id: 'insulate', num: '5', label: 'Insulate', hint: 'R-15 Batts', icon: Wind },
  { id: 'drywall', num: '6', label: 'Drywall', hint: '4\'×8\' Sheets', icon: Layers },
  { id: 'mud', num: '7', label: 'Tape & Mud', hint: 'Smooth Seams', icon: Sparkles },
  { id: 'primer', num: '8', label: 'Primer', hint: 'Seal Drywall', icon: PaintBucket },
  { id: 'paintbrush', num: '9', label: 'Brush', hint: 'Cut-In Paint', icon: Brush },
  { id: 'roller', num: '0', label: 'Roller', hint: 'Broad Paint', icon: PaintRoller },
  { id: 'studfinder', num: '-', label: 'Stud Finder', hint: 'Find 16" Studs', icon: Radio },
  { id: 'remove', num: '=', label: 'Peel / Demo', hint: 'Remove Layer', icon: Eraser },
];

const SHEENS: { id: PaintSheen; label: string }[] = [
  { id: 'matte', label: 'Matte' },
  { id: 'eggshell', label: 'Eggshell' },
  { id: 'satin', label: 'Satin' },
  { id: 'semigloss', label: 'Semi-Gloss' },
];

/** Two-tap Clear Lot: the first tap arms it (turns red), a second tap within 3 s clears. */
function ClearLotButton() {
  const hudAll = useHudStore((s) => s.allPanels);
  const clearLot = useGameStore((s) => s.clearLot);
  const [armed, setArmed] = useState(false);
  const lot = LOTS[DEFAULT_LOT_ID];
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(t);
  }, [armed]);
  const handleClick = () => {
    if (!armed) {
      setArmed(true);
      return;
    }
    setArmed(false);
    clearLot(DEFAULT_LOT_ID);
  };
  return (
    <button
      type="button"
      onClick={handleClick}
      title="Remove everything built on this lot (Undo brings it back)"
      className={`flex items-center gap-2 px-3.5 py-2 rounded-2xl transition cursor-pointer ${
        armed ? 'bg-[#c0392b] text-white shadow-md' : 'bg-[#fde2e2] text-[#8a1c1c] hover:bg-[#fbcaca]'
      }`}
    >
      <span aria-hidden>🧹</span>
      <div className="text-left leading-tight">
        <div className="text-xs font-extrabold">{armed ? 'Tap again to clear' : 'Clear Lot'}</div>
        {hudAll && (
          <div className="text-[11px]">
            Whole {lot.widthFt}′ × {lot.depthFt}′ lot
          </div>
        )}
      </div>
    </button>
  );
}

export const Toolbelt: React.FC = () => {
  const mode = useGameStore((s) => s.mode);
  const tileActive = useWorldTileStore((s) => s.active);
  const hudAll = useHudStore((s) => s.allPanels);
  const activeTool = useGameStore((s) => s.activeTool);
  const paintColor = useGameStore((s) => s.paintColor);
  const paintSheen = useGameStore((s) => s.paintSheen);
  const drawWallFramedOnly = useGameStore((s) => s.drawWallFramedOnly);
  const activeDecorPack = useGameStore((s) => s.activeDecorPack);
  const furnishType = useGameStore((s) => s.furnishType);
  const furnishColor = useGameStore((s) => s.furnishColor);

  const setMode = useGameStore((s) => s.setMode);
  const setActiveTool = useGameStore((s) => s.setActiveTool);
  const setPaintColor = useGameStore((s) => s.setPaintColor);
  const setPaintSheen = useGameStore((s) => s.setPaintSheen);
  const setDrawWallFramedOnly = useGameStore((s) => s.setDrawWallFramedOnly);
  const setActiveDecorPack = useGameStore((s) => s.setActiveDecorPack);
  const setFurnishType = useGameStore((s) => s.setFurnishType);
  const setFurnishColor = useGameStore((s) => s.setFurnishColor);
  const rotateFurnish = useGameStore((s) => s.rotateFurnish);

  const storage = useLifeStore((s) => s.storage);
  const pallet = useLifeStore((s) => s.pallet);
  const creative = useLifeStore((s) => s.creative);
  const setShopOpen = useLifeStore((s) => s.setShopOpen);
  const brushMode = useTerrainEditStore((s) => s.brushMode);
  const brushRadius = useTerrainEditStore((s) => s.brushRadius);
  const stamps = useTerrainEditStore((s) => s.stamps);
  const setBrushMode = useTerrainEditStore((s) => s.setBrushMode);
  const setBrushRadius = useTerrainEditStore((s) => s.setBrushRadius);
  const undoLastStamp = useTerrainEditStore((s) => s.undoLastStamp);
  const resetAllEdits = useTerrainEditStore((s) => s.resetAllEdits);
  const [activeTab, setActiveTab] = useState<DockTab>('build');
  const isPlaying = mode === 'builder';

  // Auto-sync tab when switching modes or selecting tools via number keys
  useEffect(() => {
    if (mode === 'builder') {
      setActiveTab('carpentry');
    } else if (activeTool === 'furnish') {
      setActiveTab('decorate');
    } else if (activeTool === 'drawwall' || activeTool === 'inspect') {
      setActiveTab('build');
    }
  }, [mode, activeTool]);

  /** Releases mouse-look first so the dock is clickable, then switches mode. */
  const goToMode = (next: 'architect' | 'builder') => {
    if (document.pointerLockElement) document.exitPointerLock();
    if (mode !== next) setMode(next);
  };

  const handleTabSwitch = (tab: DockTab) => {
    setActiveTab(tab);
    if (tab !== 'terrain' && brushMode !== 'off') {
      setBrushMode('off');
    }
    // Build, Decorate & Terrain tools work from the overhead Build camera
    if ((tab === 'build' || tab === 'decorate' || tab === 'terrain') && isPlaying) {
      goToMode('architect');
    }
    if (tab === 'terrain') {
      setActiveTool('inspect');
      if (brushMode === 'off') setBrushMode('flatten');
    } else if (tab === 'decorate') {
      setActiveTool('furnish');
    } else if (tab === 'build') {
      if (activeTool === 'furnish' || isPlaying) setActiveTool('inspect');
    } else if (tab === 'carpentry' && (activeTool === 'inspect' || activeTool === 'drawwall' || activeTool === 'furnish')) {
      setActiveTool('paintbrush');
    }
  };

  const currentPack = DECOR_PACKS.find((p) => p.id === activeDecorPack) ?? DECOR_PACKS[0];
  const showPaintPicker = activeTab === 'carpentry' && (activeTool === 'paintbrush' || activeTool === 'roller');

  // Tile Build (contextual HUD): only the tile palette, not the house tools.
  if (mode === 'builder' && tileActive && !hudAll) {
    return (
      <div data-toolbelt="true" className="pointer-events-none fixed bottom-3 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-2 max-w-[96vw]">
        <WorldTileHud />
      </div>
    );
  }

  return (
    <div data-toolbelt="true" className="pointer-events-none fixed bottom-3 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-2 max-w-[96vw]">
      {/* Tile Build item picker (Builder mode, T) */}
      <WorldTileHud />

      {/* Play Mode Controls Hint */}
      {isPlaying && (
        <div className="pointer-events-auto bg-[#3c2f2f]/80 text-[#fff8ee] text-[11px] font-semibold px-3.5 py-1 rounded-full shadow-md backdrop-blur-sm">
          <strong>WASD</strong> Walk • <strong>Shift</strong> Run • <strong>Space</strong> Jump •{' '}
          <strong>Scroll</strong> Zoom • <strong>1-9</strong> Tools • <strong>E</strong> Door •{' '}
          <strong>T</strong> Tiles • <strong>B</strong> Build Mode
        </div>
      )}

      {/* Draw Wall Sub-bar */}
      {activeTab === 'build' && activeTool === 'drawwall' && (
        <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2 bg-[#fffaf2]/95 backdrop-blur-md border border-[#e5d5c0] rounded-2xl px-3.5 py-1.5 shadow-lg text-xs">
          <span className="font-extrabold text-[#3c2f2f]">Wall Style:</span>
          <button
            onClick={() => setDrawWallFramedOnly(false)}
            className={`px-2.5 py-1 rounded-xl font-bold cursor-pointer transition ${
              !drawWallFramedOnly ? 'bg-[#5c7c66] text-white' : 'bg-[#f2e8da] text-[#5c4838]'
            }`}
          >
            Finished Wall
          </button>
          <button
            onClick={() => setDrawWallFramedOnly(true)}
            className={`px-2.5 py-1 rounded-xl font-bold cursor-pointer transition ${
              drawWallFramedOnly ? 'bg-[#c8714e] text-white' : 'bg-[#f2e8da] text-[#5c4838]'
            }`}
          >
            Bare 16&quot; Studs
          </button>
          <span className="text-[11px] text-[#7c6655] font-semibold">
            Click start → click end • <strong>Esc</strong> cancel
          </span>
        </div>
      )}

      {/* Cozy Paint Swatches & Sheen Bar */}
      {showPaintPicker && (
        <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2 bg-[#fffaf2]/95 backdrop-blur-md border border-[#e5d5c0] rounded-2xl px-3.5 py-1.5 shadow-lg">
          <div className="flex items-center gap-1.5">
            {COZY_PAINT_PALETTE.map((swatch) => (
              <button
                key={swatch.hex}
                title={swatch.name}
                onClick={() => setPaintColor(swatch.hex)}
                className={`w-5.5 h-5.5 rounded-full border-2 transition cursor-pointer ${
                  paintColor.toLowerCase() === swatch.hex.toLowerCase()
                    ? 'border-[#3c2f2f] scale-120 shadow-md'
                    : 'border-white hover:scale-110'
                }`}
                style={{ backgroundColor: swatch.hex }}
              />
            ))}
            <label
              title="Pick any custom color"
              className="ml-1 flex items-center gap-1 text-[11px] font-bold text-[#5c4838] bg-[#f2e8da] px-2 py-0.5 rounded-xl cursor-pointer hover:bg-[#e8d9c4]"
            >
              <span>Custom</span>
              <input
                type="color"
                value={paintColor}
                onChange={(e) => setPaintColor(e.target.value)}
                className="w-4 h-4 border-0 bg-transparent cursor-pointer"
              />
            </label>
          </div>

          <div className="h-4 w-px bg-[#e5d5c0]" />

          <div className="flex items-center gap-1">
            {SHEENS.map((sh) => (
              <button
                key={sh.id}
                onClick={() => setPaintSheen(sh.id)}
                className={`px-2 py-0.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                  paintSheen === sh.id
                    ? 'bg-[#c8714e] text-white'
                    : 'bg-[#f2e8da] text-[#5c4838] hover:bg-[#e6d6c1]'
                }`}
              >
                {sh.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* === MAIN DOCK === */}
      <div className="pointer-events-auto bg-[#fffaf2]/95 backdrop-blur-md border border-[#e5d5c0] rounded-3xl p-2 shadow-xl flex flex-col items-center gap-1.5 max-w-full transition-all duration-300">
        {/* Top Row: Build/Play switch + 3 category tabs */}
        <div className="flex items-center gap-1.5">
          {/* Mode switch: only with All panels (the radial menu has Walk / Build in the contextual HUD). */}
          {hudAll && (
          <button
            onClick={() => goToMode(isPlaying ? 'architect' : 'builder')}
            title={isPlaying ? 'Go to Build Mode (B)' : 'Walk around as your avatar (B)'}
            className={`flex items-center gap-1.5 pl-2.5 pr-3 py-1.5 rounded-2xl text-xs font-extrabold text-white shadow-md transition-all duration-200 cursor-pointer active:scale-95 ${
              isPlaying ? 'bg-[#5c7c66] hover:bg-[#4f6d59]' : 'bg-[#c8714e] hover:bg-[#b5633f]'
            }`}
          >
            {isPlaying ? <PencilRuler className="w-4 h-4" /> : <Footprints className="w-4 h-4" />}
            <span>{isPlaying ? 'Build' : 'Play'}</span>
            <kbd className="ml-0.5 text-[9px] font-black bg-white/25 rounded px-1 py-px">B</kbd>
          </button>
          )}

          <div className="flex items-center gap-1 bg-[#f3eadc] rounded-2xl p-1">
            <button
              onClick={() => handleTabSwitch('build')}
              className={`flex items-center gap-1.5 h-9 px-3.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                activeTab === 'build'
                  ? 'bg-[#5c7c66] text-white shadow-xs'
                  : 'text-[#5c4838] hover:bg-[#e8dac6]'
              }`}
            >
              <PencilRuler className="w-3.5 h-3.5" />
              <span>Walls</span>
            </button>
            <button
              onClick={() => handleTabSwitch('carpentry')}
              className={`flex items-center gap-1.5 h-9 px-3.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                activeTab === 'carpentry'
                  ? 'bg-[#c8714e] text-white shadow-xs'
                  : 'text-[#5c4838] hover:bg-[#e8dac6]'
              }`}
            >
              <Hammer className="w-3.5 h-3.5" />
              <span>Carpentry &amp; Paint</span>
            </button>
            <button
              onClick={() => handleTabSwitch('decorate')}
              className={`flex items-center gap-1.5 h-9 px-3.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                activeTab === 'decorate'
                  ? 'bg-[#8a5a83] text-white shadow-xs'
                  : 'text-[#5c4838] hover:bg-[#e8dac6]'
              }`}
            >
              <Armchair className="w-3.5 h-3.5" />
              <span>Decorate</span>
            </button>
            <button
              onClick={() => handleTabSwitch('terrain')}
              className={`flex items-center gap-1.5 h-9 px-3.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                activeTab === 'terrain'
                  ? 'bg-[#4f772d] text-white shadow-xs'
                  : 'text-[#5c4838] hover:bg-[#e8dac6]'
              }`}
            >
              <span>⛰️</span>
              <span>Terrain &amp; Farm</span>
            </button>
          </div>
        </div>

        {/* Bottom Row: Terrain & Farm Sculpting Controls */}
        {activeTab === 'terrain' && (
          <div className="flex flex-wrap items-center justify-center gap-1.5 px-2 py-1">
            {(
              [
                ['flatten', '📏 Flatten Build Pad', 'Level a flat terrace for houses or yards'],
                ['farm_plot', '🌾 Till Farm Plot', 'Level & till fertile garden soil for crops'],
                ['raise', '⬆️ Raise Hill', 'Gently raise terrain smoothly'],
                ['lower', '⬇️ Lower Ground', 'Gently lower terrain smoothly'],
              ] as Array<[TerrainBrushMode, string, string]>
            ).map(([m, label, tip]) => (
              <button
                key={m}
                type="button"
                title={tip}
                onClick={() => setBrushMode(m)}
                className={`px-3 py-1.5 rounded-2xl text-xs font-extrabold cursor-pointer transition ${
                  brushMode === m
                    ? 'bg-[#4f772d] text-white shadow-md'
                    : 'bg-[#f8f1e6] text-[#523f31] hover:bg-[#eee2cf]'
                }`}
              >
                {label}
              </button>
            ))}

            <div className="h-5 w-px bg-[#e5d5c0] mx-0.5" />

            {[
              [8, 'S (8\')'],
              [14, 'M (14\')'],
              [22, 'L (22\')'],
            ].map(([r, lbl]) => (
              <button
                key={String(r)}
                type="button"
                onClick={() => setBrushRadius(Number(r))}
                className={`px-2 py-1 rounded-xl text-[11px] font-extrabold cursor-pointer transition ${
                  brushRadius === Number(r)
                    ? 'bg-[#3c2f2f] text-white'
                    : 'bg-[#efe3d2] text-[#5c4838] hover:bg-[#e2cfb6]'
                }`}
              >
                {lbl}
              </button>
            ))}

            <button
              type="button"
              disabled={stamps.length === 0}
              onClick={() => undoLastStamp()}
              className="px-2.5 py-1 rounded-xl bg-[#f2e8da] hover:bg-[#e5d4be] disabled:opacity-40 text-[#4a3728] text-[11px] font-extrabold cursor-pointer"
            >
              ↩️ Undo ({stamps.length})
            </button>
            {stamps.length > 0 && (
              <button
                type="button"
                onClick={() => resetAllEdits()}
                className="px-2.5 py-1 rounded-xl bg-rose-100 hover:bg-rose-200 text-rose-800 text-[11px] font-extrabold cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
        )}

        {/* Bottom Row: Active Tab Content */}
        {activeTab === 'build' && (
          <div className="flex items-center gap-1.5 px-1">
            {BUILD_TOOLS.map((tool) => {
              const Icon = tool.icon;
              const active = activeTool === tool.id;
              return (
                <button
                  key={tool.id}
                  onClick={() => setActiveTool(tool.id)}
                  title={tool.hint}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-2xl transition cursor-pointer ${
                    active
                      ? 'bg-[#5c7c66] text-white shadow-md'
                      : 'bg-[#f8f1e6] text-[#523f31] hover:bg-[#eee2cf]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <div className="text-left leading-tight">
                    <div className="text-xs font-extrabold">{tool.label}</div>
                    {hudAll && (
                      <div className={`text-[11px] ${active ? 'text-white' : 'text-[#5c4838]'}`}>{tool.hint}</div>
                    )}
                  </div>
                </button>
              );
            })}
            <ClearLotButton />
          </div>
        )}

        {activeTab === 'carpentry' && (
          <div className="flex items-center gap-1 overflow-x-auto max-w-full px-1">
            {CARPENTRY_TOOLS.map((tool) => {
              const Icon = tool.icon;
              const active = activeTool === tool.id;
              const matId = TOOL_MATERIAL_MAP[tool.id];
              const stock = matId ? (pallet[matId] ?? 0) : null;
              return (
                <button
                  key={tool.id}
                  onClick={() => setActiveTool(tool.id)}
                  title={`${tool.label} (${tool.hint}) — Key ${tool.num}${
                    stock !== null && !creative ? ` · On Pallet: ${stock}` : ''
                  }`}
                  className={`relative flex flex-col items-center justify-center px-2.5 py-1.5 rounded-xl min-w-[66px] transition cursor-pointer ${
                    active
                      ? 'bg-[#c8714e] text-white shadow-md'
                      : 'text-[#523f31] hover:bg-[#f2e8da]'
                  }`}
                >
                  <span
                    className={`absolute top-1 left-1.5 text-[9px] font-extrabold ${
                      active ? 'text-[#ffe0cf]' : 'text-[#a38b78]'
                    }`}
                  >
                    {tool.num}
                  </span>
                  {stock !== null && !creative && (
                    <span
                      className={`absolute top-0.5 right-1 text-[9px] font-black px-1 rounded-full ${
                        stock > 0
                          ? active
                            ? 'bg-white/25 text-white'
                            : 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-200 text-amber-950'
                      }`}
                    >
                      {stock}
                    </span>
                  )}
                  <Icon className="w-4 h-4" />
                  <span className="text-[11px] font-extrabold mt-0.5 whitespace-nowrap">
                    {tool.label}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {activeTab === 'decorate' && (
          <div className="flex flex-col items-center gap-1.5 px-1 w-[min(700px,calc(100vw-580px))] min-w-[340px]">
            {/* Free Decoration Pack Selector — fixed container width so tabs never reflow/jump */}
            <div className="flex flex-wrap items-center justify-center gap-1 w-full">
              {DECOR_PACKS.map((pack) => {
                const selected = pack.id === activeDecorPack;
                return (
                  <button
                    key={pack.id}
                    onClick={() => {
                      setActiveDecorPack(pack.id);
                      setActiveTool('furnish');
                      const first = pack.items[0];
                      if (first) {
                        setFurnishType(first.type);
                        setFurnishColor(first.defaultColor);
                      }
                    }}
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-extrabold cursor-pointer transition ${
                      selected
                        ? 'bg-[#8a5a83] text-white shadow-xs'
                        : 'bg-[#f4ebf3] text-[#6b4665] hover:bg-[#ead9e8]'
                    }`}
                  >
                    {pack.name}
                  </button>
                );
              })}

              <div className="h-4 w-px bg-[#e5d5c0] mx-0.5" />

              {/* Swatches & Rotate */}
              <div className="flex items-center gap-1">
                {COZY_PAINT_PALETTE.slice(0, 6).map((sw) => (
                  <button
                    key={sw.hex}
                    title={sw.name}
                    onClick={() => setFurnishColor(sw.hex)}
                    className={`w-4.5 h-4.5 rounded-full border-2 cursor-pointer transition ${
                      furnishColor.toLowerCase() === sw.hex.toLowerCase()
                        ? 'border-[#3c2f2f] scale-115'
                        : 'border-white hover:scale-110'
                    }`}
                    style={{ backgroundColor: sw.hex }}
                  />
                ))}
              </div>

              <button
                onClick={() => rotateFurnish()}
                className="flex items-center gap-1 bg-[#efe3d2] hover:bg-[#e2cfb6] text-[#4a3728] font-bold text-[11px] px-2 py-0.5 rounded-xl cursor-pointer transition"
              >
                <RotateCw className="w-3 h-3" />
                <span>Rotate (R)</span>
              </button>

              <div className="h-4 w-px bg-[#e5d5c0] mx-0.5" />

              {/* One-Click Room Starter Sets (Phase D QoL) */}
              {ROOM_STARTER_SETS.map((rs) => (
                <button
                  key={rs.id}
                  type="button"
                  title={`${rs.label}: ${rs.tagline}`}
                  onClick={() => {
                    const game = useGameStore.getState();
                    if (!creative) {
                      game.showToast(
                        `✨ Enable Creative Mode in the Supply Shop to drop full "${rs.label}" sets in 1 click!`
                      );
                      return;
                    }
                    for (const p of rs.pieces) {
                      game.setFurnishType(p.type);
                      game.setFurnishColor(p.color);
                      game.placeFurniture(p.position, p.rotationY);
                    }
                    game.showToast(`✨ Placed "${rs.label}" (${rs.pieces.length} pieces)!`);
                  }}
                  className="flex items-center gap-1 bg-[#f0e9f7] hover:bg-[#e2d4f0] border border-[#d6c2ea] text-[#523966] font-extrabold text-[10.5px] px-2 py-0.5 rounded-xl cursor-pointer transition"
                >
                  <span>{rs.icon}</span>
                  <span>{rs.label}</span>
                </button>
              ))}
            </div>

            {/* Visual Demo Picture Cards for Items in Active Pack — fixed height so bar never shifts vertically */}
            <div className="flex items-stretch gap-2 overflow-x-scroll w-full h-[112px] pb-1 px-0.5">
              {currentPack.items.map((item) => {
                const active = activeTool === 'furnish' && furnishType === item.type;
                const owned = storage[item.type] ?? 0;
                return (
                  <button
                    key={item.type}
                    onClick={() => {
                      setActiveTool('furnish');
                      setFurnishType(item.type);
                      setFurnishColor(item.defaultColor);
                    }}
                    title={item.note}
                    className={`relative shrink-0 flex flex-col items-center gap-1 w-[84px] p-1.5 rounded-2xl border-2 cursor-pointer transition ${
                      active
                        ? 'bg-[#5c7c66] border-[#3f5c48] text-white shadow-md scale-[1.03]'
                        : 'bg-[#f8f1e6] border-[#e8dac6] text-[#4a3728] hover:bg-[#efe3d2] hover:border-[#d4bfa4]'
                    }`}
                  >
                    <FurnitureThumbnail
                      type={item.type}
                      color={active ? furnishColor : item.defaultColor}
                      size={46}
                    />
                    <span className="text-[10px] font-extrabold leading-tight text-center line-clamp-2 w-full">
                      {item.label}
                    </span>
                    {!creative && (
                      <span
                        className={`absolute top-1 right-1 text-[9px] font-black px-1.5 py-px rounded-full shadow-xs ${
                          owned > 0
                            ? active
                              ? 'bg-emerald-200 text-emerald-950'
                              : 'bg-[#dcebdc] text-[#3f6b4a]'
                            : active
                            ? 'bg-amber-200 text-amber-950'
                            : 'bg-[#fff1cc] text-[#8a6a1f]'
                        }`}
                      >
                        {owned > 0 ? `×${owned}` : `${furniturePrice(item.type)}⭐`}
                      </span>
                    )}
                  </button>
                );
              })}
              {!creative && (
                <button
                  onClick={() => setShopOpen(true, 'delivery', null, 'furniture')}
                  className="shrink-0 flex flex-col items-center justify-center gap-1 w-[80px] p-2 rounded-2xl text-[11px] font-extrabold cursor-pointer transition bg-[#c8714e] hover:bg-[#b5633f] text-white shadow-sm"
                  title="Buy furniture — it goes into storage, then place it here"
                >
                  <span className="text-xl leading-none">🛒</span>
                  <span className="leading-tight text-center">Buy More</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
