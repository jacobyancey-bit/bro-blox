import React from 'react';
import {
  AlertTriangle,
  DoorOpen,
  Hammer,
  Info,
  Layers,
  PaintBucket,
  PlusSquare,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { BUILDING_SCIENCE_DB, ROLE_META } from '../../data/buildingScience';
import { COZY_PAINT_PALETTE, useGameStore } from '../../store/useGameStore';
import {
  getExposedLayers,
  getWorstWallCondition,
  useWeatherStore,
  wallHealthKey,
} from '../../store/useWeatherStore';

export const InspectorCard: React.FC = () => {
  const hoveredPart = useGameStore((s) => s.hoveredPart);
  const selectedWallId = useGameStore((s) => s.selectedWallId);
  const blueprint = useGameStore((s) => s.blueprint);
  const mode = useGameStore((s) => s.mode);
  const warnings = useGameStore((s) => s.warnings);
  const showRoof = useGameStore((s) => s.showRoof);
  const showToast = useGameStore((s) => s.showToast);
  const wallHealthMap = useWeatherStore((s) => s.wallHealth);
  const tarpedWalls = useWeatherStore((s) => s.tarpedWalls);

  const setSelectedWallId = useGameStore((s) => s.setSelectedWallId);
  const addOpeningToWall = useGameStore((s) => s.addOpeningToWall);
  const stripWallToStuds = useGameStore((s) => s.stripWallToStuds);
  const finishWallCompletely = useGameStore((s) => s.finishWallCompletely);
  const changeExteriorSidingColor = useGameStore((s) => s.changeExteriorSidingColor);
  const removeWall = useGameStore((s) => s.removeWall);
  const addCustomWall = useGameStore((s) => s.addCustomWall);
  const resolveWarning = useGameStore((s) => s.resolveWarning);

  const spec = hoveredPart ? BUILDING_SCIENCE_DB[hoveredPart.specId] : null;
  const roleMeta = spec ? ROLE_META[spec.role] : null;
  const selectedWall = blueprint.walls.find((w) => w.id === selectedWallId);
  const hoveredWall = hoveredPart?.wallId
    ? blueprint.walls.find((w) => w.id === hoveredPart.wallId)
    : null;
  const hoveredWallHealth = hoveredWall
    ? wallHealthMap[wallHealthKey(blueprint.id, hoveredWall.id)]
    : undefined;
  const hoveredIsTarped = hoveredWall
    ? !!tarpedWalls[wallHealthKey(blueprint.id, hoveredWall.id)]
    : false;
  const roofClosed = !!(showRoof && blueprint.roof && blueprint.roof.hasShingles);
  const hoveredExposed = hoveredWall ? getExposedLayers(hoveredWall, roofClosed, hoveredIsTarped) : [];
  const hoveredWorst = hoveredWall ? getWorstWallCondition(hoveredWall, hoveredWallHealth) : null;

  // Stage 3a: Failed weather-damaged walls surfaced right alongside structural warnings!
  const weatherFailWarnings = blueprint.walls
    .map((w) => {
      const h = wallHealthMap[wallHealthKey(blueprint.id, w.id)];
      const worst = getWorstWallCondition(w, h);
      if (worst.stage !== 'failed') return null;
      return {
        id: `weather-fail-${w.id}`,
        title: `Water-Damaged ${worst.worstLayer ?? 'Wall'} on ${w.label}`,
        explanation: `Rain soaked this exposed ${worst.worstLayer ?? 'layer'} down to ${worst.condition}% condition. Tear out the damaged layer with Peel / Demo and rebuild it to restore 100% strength!`,
      };
    })
    .filter((x): x is { id: string; title: string; explanation: string } => x !== null);

  return (
    <aside className="pointer-events-none fixed top-20 right-3 z-20 flex flex-col items-end gap-2.5 w-[305px] max-h-[calc(100vh-195px)] overflow-y-auto pr-1">
      {/* === AUTO-COMPACT LIVE HOVER BUILDING-SCIENCE CARD === */}
      {spec && roleMeta ? (
        <div className="pointer-events-auto w-full bg-[#fffaf2]/95 backdrop-blur-md border border-[#e5d5c0] rounded-2xl p-3.5 shadow-lg">
          <div>
            <div className="flex items-start justify-between gap-2">
              <h3 className="font-display font-bold text-base text-[#3c2f2f] leading-tight">
                {hoveredPart?.customTitle || spec.name}
              </h3>
              <span
                className="text-[10px] font-extrabold uppercase tracking-wide px-2 py-0.5 rounded-full border shrink-0"
                style={{
                  color: roleMeta.color,
                  backgroundColor: roleMeta.bg,
                  borderColor: roleMeta.border,
                }}
              >
                {roleMeta.label}
              </span>
            </div>

            {hoveredPart?.detailNote && (
              <div
                className={`mt-1.5 text-xs font-semibold px-2.5 py-1 rounded-xl ${
                  hoveredPart.isWarning
                    ? 'bg-amber-100 text-amber-900 border border-amber-300'
                    : 'bg-[#f4eadc] text-[#6d5441]'
                }`}
              >
                {hoveredPart.detailNote}
              </div>
            )}

            {hoveredWall && hoveredWorst && (
              <div
                className={`mt-1.5 text-[11px] font-bold px-2.5 py-1 rounded-xl flex items-center justify-between ${
                  hoveredWorst.stage === 'failed'
                    ? 'bg-rose-100 text-rose-900 border border-rose-300'
                    : hoveredWorst.stage === 'damaged'
                      ? 'bg-amber-100 text-amber-900 border border-amber-300'
                      : 'bg-sky-50 text-sky-900 border border-sky-200'
                }`}
              >
                <span>
                  {hoveredIsTarped ? '🟦 ' : '💧 '}Weather:{' '}
                  {hoveredIsTarped
                    ? 'Shielded by Blue Tarp'
                    : hoveredExposed.length === 0
                      ? 'Protected'
                      : hoveredWorst.stage === 'new'
                        ? 'Dry (Exposed)'
                        : `${hoveredWorst.stage} (${hoveredWorst.condition}%)`}
                </span>
                <span>Wet {Math.round(hoveredWallHealth?.wetness ?? 0)}%</span>
              </div>
            )}

            <div className="mt-2.5 space-y-2 text-xs text-[#4a3a2f]">
              <div>
                <span className="font-extrabold text-[#3c2f2f]">Why it&apos;s needed: </span>
                <span>{spec.whyNeeded}</span>
              </div>

              <div className="bg-[#fdf2e9] border border-[#f3d8c1] rounded-xl p-2">
                <span className="font-extrabold text-[#9a4a2b]">Without it: </span>
                <span className="text-[#6b3c28]">{spec.whatIfRemoved}</span>
              </div>

              <div className="flex items-center justify-between text-[11px] text-[#7c6655] pt-1 border-t border-[#ede0cf]">
                <span>
                  <strong>Spec:</strong> {spec.dimensionsImperial}
                </span>
              </div>

              <div className="flex items-start gap-1.5 text-[11px] text-[#3a5a40] bg-[#eef5ee] rounded-xl p-2">
                <Sparkles className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#5c7c66]" />
                <span>
                  <strong>Architect Fact:</strong> {spec.funFact}
                </span>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="pointer-events-auto inline-flex items-center gap-2 bg-[#fffaf2]/90 backdrop-blur-md border border-[#e5d5c0] rounded-full px-3.5 py-1.5 shadow-md text-xs text-[#6d5948]">
          <Info className="w-3.5 h-3.5 text-[#c8714e] shrink-0" />
          <span className="font-bold text-[#3c2f2f]">Hover any piece to learn why!</span>
        </div>
      )}

      {/* === FRIENDLY STRUCTURAL & WEATHER WARNINGS SUMMARY === */}
      {(warnings.length > 0 || weatherFailWarnings.length > 0) && (
        <div className="pointer-events-auto bg-amber-50/95 backdrop-blur-md border-2 border-amber-300 rounded-2xl p-3 shadow-md">
          <div className="flex items-center gap-1.5 font-display font-bold text-xs text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            <span>
              Friendly Engineering Notes ({warnings.length + weatherFailWarnings.length})
            </span>
          </div>
          <div className="mt-2 space-y-2">
            {warnings.map((w) => (
              <div key={w.id} className="bg-white/80 rounded-xl p-2 border border-amber-200 text-xs">
                <div className="font-bold text-amber-950">{w.title}</div>
                <p className="text-[11px] text-amber-900/80 mt-0.5">{w.explanation}</p>
                <button
                  onClick={() => resolveWarning(w)}
                  className="mt-1.5 bg-amber-500 hover:bg-amber-600 text-white font-bold text-[11px] px-2.5 py-1 rounded-lg cursor-pointer transition"
                >
                  {w.fixActionLabel}
                </button>
              </div>
            ))}
            {weatherFailWarnings.map((wf) => (
              <div key={wf.id} className="bg-rose-50/90 rounded-xl p-2 border border-rose-200 text-xs">
                <div className="font-bold text-rose-950">💧 {wf.title}</div>
                <p className="text-[11px] text-rose-900/85 mt-0.5">{wf.explanation}</p>
                <button
                  onClick={() =>
                    showToast(
                      'Tip: Walk up to the damaged wall in Play Mode and click it to use the 🔧 Repair bubble (or tear out & rebuild)!'
                    )
                  }
                  className="mt-1.5 bg-rose-500 hover:bg-rose-600 text-white font-bold text-[11px] px-2.5 py-1 rounded-lg cursor-pointer transition"
                >
                  How to Repair
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* === ARCHITECT SELECTED WALL EDITOR === */}
      {mode === 'architect' && selectedWall && (
        <div className="pointer-events-auto bg-[#fffaf2]/95 backdrop-blur-md border border-[#e5d5c0] rounded-2xl p-3.5 shadow-lg">
          <div className="flex items-center justify-between">
            <h4 className="font-display font-bold text-sm text-[#3c2f2f]">
              Edit: {selectedWall.label}
            </h4>
            <button
              onClick={() => setSelectedWallId(null)}
              className="p-1 rounded-lg hover:bg-[#efe3d2] text-[#7c6655] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="mt-2.5 grid grid-cols-2 gap-1.5">
            <button
              onClick={() => addOpeningToWall(selectedWall.id, 'window')}
              className="flex items-center justify-center gap-1 bg-[#e8f0f6] hover:bg-[#d6e5f0] text-[#2c4e6b] font-bold text-xs py-1.5 rounded-xl cursor-pointer transition"
            >
              <PlusSquare className="w-3.5 h-3.5" />
              <span>+ Window</span>
            </button>
            <button
              onClick={() => addOpeningToWall(selectedWall.id, 'door')}
              className="flex items-center justify-center gap-1 bg-[#e8f0f6] hover:bg-[#d6e5f0] text-[#2c4e6b] font-bold text-xs py-1.5 rounded-xl cursor-pointer transition"
            >
              <DoorOpen className="w-3.5 h-3.5" />
              <span>+ Door</span>
            </button>
            <button
              onClick={() => stripWallToStuds(selectedWall.id)}
              className="flex items-center justify-center gap-1 bg-[#f7e7d4] hover:bg-[#ecd3b5] text-[#7a4b25] font-bold text-xs py-1.5 rounded-xl cursor-pointer transition"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Strip to Studs</span>
            </button>
            <button
              onClick={() => finishWallCompletely(selectedWall.id)}
              className="flex items-center justify-center gap-1 bg-[#e6f2e8] hover:bg-[#d2e8d6] text-[#2f5233] font-bold text-xs py-1.5 rounded-xl cursor-pointer transition"
            >
              <Hammer className="w-3.5 h-3.5" />
              <span>Finish Layers</span>
            </button>
          </div>

          {selectedWall.isExterior && (
            <div className="mt-3">
              <div className="text-[11px] font-bold text-[#6e5645] flex items-center gap-1 mb-1.5">
                <PaintBucket className="w-3 h-3" />
                <span>Exterior Siding Color</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {COZY_PAINT_PALETTE.slice(0, 8).map((c) => (
                  <button
                    key={c.hex}
                    title={c.name}
                    onClick={() => changeExteriorSidingColor(selectedWall.id, c.hex)}
                    className="w-6 h-6 rounded-full border-2 border-white shadow-sm cursor-pointer hover:scale-110 transition"
                    style={{ backgroundColor: c.hex }}
                  />
                ))}
              </div>
            </div>
          )}

          <button
            onClick={() => removeWall(selectedWall.id)}
            className="mt-3 w-full flex items-center justify-center gap-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs py-1.5 rounded-xl cursor-pointer transition"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete Wall</span>
          </button>
        </div>
      )}

    </aside>
  );
};
