import React, { useEffect, useState } from 'react';
import { useAvatarCreatorStore } from '../../store/useAvatarCreatorStore';
import { useGameStore } from '../../store/useGameStore';
import { useDealershipStore } from '../../store/useDealershipStore';
import { useLifeStore } from '../../store/useLifeStore';
import { NEIGHBORHOOD_JOBS } from '../../data/jobs';

export const BuilderCrosshair: React.FC = () => {
  const mode = useGameStore((s) => s.mode);
  const isPointerLocked = useGameStore((s) => s.isPointerLocked);
  // Contextual HUD: the 'click to look around' hint shows for a few seconds each time the cursor is freed, then fades.
  const [lookHint, setLookHint] = useState(true);
  useEffect(() => {
    if (isPointerLocked) return;
    setLookHint(true);
    const t = setTimeout(() => setLookHint(false), 5000);
    return () => clearTimeout(t);
  }, [isPointerLocked]);
  const isCrouching = useGameStore((s) => s.isCrouching);
  const activeTool = useGameStore((s) => s.activeTool);
  const nearbyDoorId = useGameStore((s) => s.nearbyDoorId);
  const closedDoorIds = useGameStore((s) => s.closedDoorIds);
  const hoveredPart = useGameStore((s) => s.hoveredPart);
  const blueprint = useGameStore((s) => s.blueprint);
  const wallPaintProgress = useGameStore((s) => s.wallPaintProgress);
  const drivingVehicleId = useGameStore((s) => s.drivingVehicleId);
  const nearbyVehicleId = useGameStore((s) => s.nearbyVehicleId);
  const ownedVehicles = useDealershipStore((s) => s.ownedVehicles);
  const isVehicleOwned = useDealershipStore((s) => s.isVehicleOwned);
  const lifeHover = useLifeStore((s) => s.hover);
  void ownedVehicles;
  const activeJob = useGameStore((s) => s.activeJob);
  const cancelJob = useGameStore((s) => s.cancelJob);

  const activeJobDef = activeJob ? NEIGHBORHOOD_JOBS.find((j) => j.id === activeJob.id) : null;
  // The Character Creator frames her face: no crosshair or play prompts on top of it.
  const creatorOpen = useAvatarCreatorStore((s) => s.open);

  const hoveredWall = hoveredPart?.wallId
    ? blueprint.walls.find((w) => w.id === hoveredPart.wallId)
    : null;

  const isDoorClosed = nearbyDoorId ? !!closedDoorIds[nearbyDoorId] : false;

  const actionPrompt =
    activeTool === 'paintbrush' || activeTool === 'roller'
      ? 'Hold Left-Click to Paint'
      : activeTool === 'primer'
        ? 'Hold Left-Click to Apply Primer'
        : activeTool === 'drywall'
          ? 'Left-Click Wall to Hang 4\'×8\' Drywall'
          : activeTool === 'mud'
            ? 'Left-Click Wall to Tape & Mud Seams'
            : activeTool === 'hammer'
              ? 'Left-Click to Frame / Restore Studs'
              : activeTool === 'insulate'
                ? 'Left-Click to Tuck R-15 Insulation'
                : activeTool === 'studfinder'
                  ? 'Sweep Across Wall to Detect 16" Studs'
                  : activeTool === 'remove'
                    ? 'Left-Click to Peel Layer / Remove'
                    : 'Aim at Any Part to Inspect';

  if (creatorOpen) return null;

  return (
    <>
      {/* Active Job Tracker Pill (visible in any mode!) */}
      {activeJob && activeJobDef && (
        <div className="pointer-events-auto fixed top-20 left-1/2 -translate-x-1/2 z-30 bg-[#fffaf2]/95 border-2 border-[#c8714e] rounded-2xl px-4 py-2 shadow-xl flex items-center gap-3 max-w-lg backdrop-blur-sm">
          <div
            className="w-2.5 h-2.5 rounded-full animate-pulse shrink-0"
            style={{ backgroundColor: activeJobDef.accentColor }}
          />
          <div className="text-xs">
            <div className="font-extrabold text-[#3c2f2f]">
              {activeJobDef.title} (+{activeJobDef.rewardCoins} ⭐)
            </div>
            <div className="text-[11px] font-semibold text-[#6d5948]">
              {activeJob.stage === 1 ? activeJobDef.step1Label : activeJobDef.step2Label}
            </div>
          </div>
          <button
            onClick={cancelJob}
            className="text-[10px] font-bold text-stone-500 hover:text-stone-800 px-2 py-1 rounded-lg bg-stone-100 cursor-pointer shrink-0"
          >
            Cancel
          </button>
        </div>
      )}

      {mode === 'builder' && drivingVehicleId && (
        <div className="pointer-events-none fixed bottom-24 left-1/2 -translate-x-1/2 z-30 bg-[#3c2f2f]/90 text-[#fff8ee] text-xs font-extrabold px-5 py-2 rounded-full shadow-xl border border-[#8c735f]">
          🚗 Driving {drivingVehicleId === 'pickup' ? "Builder's Pickup" : 'Pastel Hatchback'} •{' '}
          <strong>WASD</strong> Drive • <strong>Space</strong> Brake • <strong>H</strong> Honk •{' '}
          <strong>F</strong> Exit Car
        </div>
      )}

      {mode === 'builder' && !drivingVehicleId && (
        <div className="pointer-events-none fixed inset-0 z-20 flex flex-col items-center justify-center">
      {/* Crisp Center Reticle */}
      <div className="relative flex items-center justify-center">
        <div
          className={`w-2.5 h-2.5 rounded-full border-2 shadow-sm transition-transform ${
            isPointerLocked
              ? 'border-white bg-[#c8714e]/85 scale-100'
              : 'border-white/70 bg-white/30 scale-90'
          }`}
        />
      </div>

      {/* Contextual Prompts Right Below Crosshair */}
      <div className="mt-4 flex flex-col items-center gap-1.5">
        {!isPointerLocked && lookHint && (
          <div className="bg-[#3c2f2f]/88 text-[#fff8ee] text-xs font-extrabold px-3.5 py-1.5 rounded-full shadow-lg border border-[#7c6655]">
            Click anywhere to look around • Press Esc to pick tools &amp; colors
          </div>
        )}

        {isPointerLocked && (
          <div className="bg-[#3c2f2f]/75 text-[#fff8ee] text-[11px] font-bold px-3 py-1 rounded-full backdrop-blur-xs">
            {actionPrompt}
          </div>
        )}

        {/* Single highest-priority interaction prompt (Crosshair target > Door > Pallet > Vehicle) */}
        {lifeHover?.inReach && lifeHover.key !== 'pallet' ? (
          <div className="bg-[#5c7c66]/95 text-white text-xs font-extrabold px-3.5 py-1 rounded-full shadow-md">
            {lifeHover.icon} Press [E] or Click {lifeHover.label}
          </div>
        ) : nearbyDoorId ? (
          <div className="bg-amber-500/95 text-white text-xs font-extrabold px-3 py-1 rounded-full shadow-md">
            Press [E] to {isDoorClosed ? 'Open' : 'Close'} Door
          </div>
        ) : lifeHover?.key === 'pallet' && lifeHover.inReach ? (
          <div className="bg-[#5c7c66]/95 text-white text-xs font-extrabold px-3.5 py-1 rounded-full shadow-md">
            📦 Press [E] or Click Supply Pallet to Grab OSB / Materials
          </div>
        ) : nearbyVehicleId ? (
          <div
            className={`text-white text-xs font-extrabold px-3.5 py-1 rounded-full shadow-md ${
              isVehicleOwned(nearbyVehicleId) ? 'bg-emerald-600/95' : 'bg-amber-600/95'
            }`}
          >
            {nearbyVehicleId === 'bicycle'
              ? '🚲 Press [F] to Ride Mint Cruiser Bicycle'
              : isVehicleOwned(nearbyVehicleId)
              ? `Press [F] to Drive ${nearbyVehicleId === 'pickup' ? "Builder's Pickup" : 'Pastel Hatchback'}`
              : `🔒 Locked — Press [F] to Buy at Maple Creek Motors`}
          </div>
        ) : null}

        {isCrouching && (
          <div className="bg-[#5c7c66]/90 text-white text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full">
            Crouching (Baseboard Height)
          </div>
        )}

        {/* Live Wall Carpentry Progress Bar */}
        {hoveredWall && (
          <div className="mt-1 bg-[#fffaf2]/92 border border-[#e5d5c0] text-[#3c2f2f] rounded-2xl px-3 py-1.5 shadow-md text-[11px] flex items-center gap-2 backdrop-blur-xs">
            <span className="font-extrabold">{hoveredWall.label}:</span>
            <span className={hoveredWall.layers.hasFraming ? 'text-emerald-700 font-bold' : 'text-stone-400'}>
              {hoveredWall.layers.hasFraming ? '✓' : '○'} Frame
            </span>
            {hoveredWall.isExterior && (
              <>
                <span className={hoveredWall.layers.hasSheathing ? 'text-emerald-700 font-bold' : 'text-amber-700 font-semibold'}>
                  {hoveredWall.layers.hasSheathing ? '✓' : '○'} Sheath
                </span>
                <span className={hoveredWall.layers.hasExteriorSiding ? 'text-emerald-700 font-bold' : 'text-amber-700 font-semibold'}>
                  {hoveredWall.layers.hasExteriorSiding ? '✓' : '○'} Siding
                </span>
              </>
            )}
            <span className={hoveredWall.layers.hasInsulation ? 'text-emerald-700 font-bold' : 'text-stone-400'}>
              {hoveredWall.layers.hasInsulation ? '✓' : '○'} Insul
            </span>
            <span
              className={
                hoveredWall.layers.drywallPanels.every(Boolean)
                  ? 'text-emerald-700 font-bold'
                  : 'text-amber-700 font-semibold'
              }
            >
              Drywall {hoveredWall.layers.drywallPanels.filter(Boolean).length}/{hoveredWall.layers.drywallPanels.length}
            </span>
            <span className={hoveredWall.layers.isMudded ? 'text-emerald-700 font-bold' : 'text-stone-400'}>
              {hoveredWall.layers.isMudded ? '✓' : '○'} Mud
            </span>
            <span className={hoveredWall.layers.isPrimed ? 'text-emerald-700 font-bold' : 'text-stone-400'}>
              {hoveredWall.layers.isPrimed ? '✓' : '○'} Prime
            </span>
            {wallPaintProgress[hoveredWall.id] !== undefined && (
              <span className="text-[#c8714e] font-extrabold">
                Paint {wallPaintProgress[hoveredWall.id]}%
              </span>
            )}
          </div>
        )}
      </div>
    </div>
      )}
    </>
  );
};
