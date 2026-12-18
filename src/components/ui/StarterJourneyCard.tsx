import React from 'react';
import { ChevronDown, ChevronUp, Sparkles, RotateCcw, CheckCircle2 } from 'lucide-react';
import {
  STARTER_PHASES,
  computePhaseMaterialPlan,
  evaluateStarterPhase,
  useStarterJourneyStore,
} from '../../store/useStarterJourneyStore';
import { useGameStore } from '../../store/useGameStore';
import { useLifeStore } from '../../store/useLifeStore';
import { useRepairCrewStore } from '../../store/useRepairCrewStore';
import { useEconomyStore } from '../../store/useEconomyStore';
import { useTutorialStore } from '../../store/useTutorialStore';

/**
 * Cozy bottom-left Starter Home Phase Tracker.
 * Guides the player from Phase 1 (Bare 2x4 Studs) through Sheathing, Siding, Shingles,
 * Insulation, Drywall, Paint, Furnishings, and Town/Economy Expansion.
 */
export const StarterJourneyCard: React.FC = () => {
  const claimedPhases = useStarterJourneyStore((s) => s.claimedPhases);
  const minimized = useStarterJourneyStore((s) => s.minimized);
  const claimPhaseReward = useStarterJourneyStore((s) => s.claimPhaseReward);
  const setMinimized = useStarterJourneyStore((s) => s.setMinimized);
  const startStarterHomeBuild = useStarterJourneyStore((s) => s.startStarterHomeBuild);

  const blueprint = useGameStore((s) => s.blueprint);
  const showRoof = useGameStore((s) => s.showRoof);
  const realismAssist = useGameStore((s) => s.realismAssist);
  const wallPaintProgress = useGameStore((s) => s.wallPaintProgress);
  const unlockedStreets = useGameStore((s) => s.unlockedStreets);
  const activeJob = useGameStore((s) => s.activeJob);
  const setMode = useGameStore((s) => s.setMode);
  const setJobsModalOpen = useGameStore((s) => s.setJobsModalOpen);
  const requestWallFocus = useGameStore((s) => s.requestWallFocus);

  const pallet = useLifeStore((s) => s.pallet);
  const orders = useLifeStore((s) => s.orders);
  const creative = useLifeStore((s) => s.creative);
  const setShopOpen = useLifeStore((s) => s.setShopOpen);
  const setRepairModalOpen = useRepairCrewStore((s) => s.setModalOpen);
  const setEconomyModalOpen = useEconomyStore((s) => s.setModalOpen);
  const playerShiftIndustryId = useEconomyStore((s) => s.playerShiftIndustryId);
  const tutorialStep = useTutorialStore((s) => s.step);
  const startMorningDemo = useTutorialStore((s) => s.startMorningDemo);
  // Subscribe to industries so Phase 6 updates reactively when Tier 2 unlocks
  useEconomyStore((s) => s.industries);

  const currentPhase =
    STARTER_PHASES.find((p) => !claimedPhases.includes(p.id)) ?? null;
  const allComplete = currentPhase === null;

  const evalRes = currentPhase
    ? evaluateStarterPhase(
        currentPhase.id,
        blueprint,
        showRoof,
        wallPaintProgress,
        unlockedStreets,
        playerShiftIndustryId,
        activeJob?.id ?? null
      )
    : { done: true, progressText: 'All 6 phases complete!', pct: 100 };

  const matPlan = currentPhase
    ? computePhaseMaterialPlan(
        currentPhase.id,
        blueprint,
        pallet,
        realismAssist,
        wallPaintProgress,
        orders
      )
    : null;

  const runAction = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (!currentPhase) return;
    switch (currentPhase.actionKind) {
      case 'shop':
        useLifeStore.getState().setShopOpen(true, 'delivery');
        break;
      case 'repair_crew':
        setRepairModalOpen(true);
        break;
      case 'play_mode':
        setMode('builder');
        break;
      case 'build_mode':
        setMode('architect');
        break;
      case 'economy':
        setEconomyModalOpen(true);
        break;
      case 'jobs':
        setJobsModalOpen(true);
        break;
    }
  };

  // Minimized pill
  if (minimized) {
    return (
      <button
        onClick={() => setMinimized(false)}
        className="pointer-events-auto fixed bottom-3 left-3 z-30 flex items-center gap-2 bg-[#fffaf2]/95 hover:bg-[#fdf2e3] border border-[#e5d5c0] rounded-2xl px-3 py-2 shadow-lg text-xs font-extrabold text-[#3c2f2f] cursor-pointer transition"
      >
        <span>{allComplete ? '🏆' : currentPhase.icon}</span>
        <span>
          {allComplete
            ? 'Starter Home Complete!'
            : `Phase ${currentPhase.stepNum}/6: ${currentPhase.shortTitle}`}
        </span>
        {!allComplete && evalRes.done && (
          <span className="bg-amber-400 text-[#3c2f2f] text-[10px] font-black px-1.5 py-0.5 rounded-full">
            Claim ⭐
          </span>
        )}
        <ChevronUp className="w-3.5 h-3.5 text-[#7c6655]" />
      </button>
    );
  }

  const isOnStarterLot = blueprint.id === 'starter-home-phase1';

  return (
    <div className="pointer-events-auto fixed bottom-3 left-3 z-30 w-[268px] bg-[#fffaf2]/95 backdrop-blur-md border border-[#e5d5c0] rounded-2xl p-3 shadow-xl text-xs">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-display font-bold text-[#3c2f2f]">
          <span className="text-base leading-none">
            {allComplete ? '🏆' : currentPhase.icon}
          </span>
          <span className="truncate">
            {allComplete ? 'Starter Home Master' : `Starter Build · Phase ${currentPhase.stepNum}/6`}
          </span>
        </div>
        <div className="flex items-center gap-1">
          {tutorialStep === 'done' && (
            <button
              onClick={startMorningDemo}
              className="px-1.5 py-0.5 rounded-lg bg-[#f2e8da] hover:bg-[#e5d4be] text-[#6e5645] text-[9.5px] font-extrabold cursor-pointer transition"
              title="Replay Day-1 Morning Demo Tutorial"
            >
              🌅 Demo
            </button>
          )}
          <button
            onClick={() => setMinimized(true)}
            className="p-1 rounded-lg hover:bg-[#f2e8da] text-[#6e5645] cursor-pointer"
            title="Minimize"
          >
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Phase Dots */}
      <div className="mt-2 flex gap-1">
        {STARTER_PHASES.map((p) => {
          const isClaimed = claimedPhases.includes(p.id);
          const isCur = currentPhase?.id === p.id;
          return (
            <div
              key={p.id}
              title={`Phase ${p.stepNum}: ${p.shortTitle}`}
              className={`h-1.5 flex-1 rounded-full transition-all ${
                isClaimed
                  ? 'bg-emerald-500'
                  : isCur
                  ? 'bg-[#c8714e]'
                  : 'bg-[#e8dac6]'
              }`}
            />
          );
        })}
      </div>

      {allComplete ? (
        <div className="mt-2.5 space-y-2">
          <div className="flex items-center gap-1.5 text-emerald-800 font-extrabold text-[11px] bg-emerald-50 border border-emerald-200 rounded-xl p-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            <span>You built your Starter Cottage from bare studs to a thriving town!</span>
          </div>
          <button
            onClick={startStarterHomeBuild}
            className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-xl bg-[#f2e8da] hover:bg-[#e5d4be] text-[#5c4838] font-extrabold text-[11px] cursor-pointer transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Replay Starter Phase 1</span>
          </button>
        </div>
      ) : (
        <div className="mt-2.5">
          <div className="font-extrabold text-[#3c2f2f] text-[12px] leading-snug">
            {currentPhase.title}
          </div>
          <div className="mt-1 text-[10.5px] font-semibold text-[#6e5645] leading-snug">
            {currentPhase.goalText}
          </div>

          {/* Progress Bar */}
          <div className="mt-2">
            <div className="flex items-center justify-between text-[10px] font-bold text-[#7c6655] mb-0.5">
              <span>{evalRes.progressText}</span>
              <span>+{currentPhase.rewardStars} ⭐</span>
            </div>
            <div className="h-1.5 bg-[#efe3d2] rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  evalRes.done ? 'bg-emerald-500' : 'bg-[#5c7c66]'
                }`}
                style={{ width: `${evalRes.pct}%` }}
              />
            </div>
          </div>

          {/* Materials Needed + One-Click Order Missing */}
          {!evalRes.done && matPlan && matPlan.items.length > 0 && !creative && (
            <div className="mt-2 bg-[#fdf6ec] border border-[#e5d5c0] rounded-xl px-2 py-1.5 space-y-1">
              <div className="flex items-center justify-between gap-1 text-[10px] font-bold text-[#5c4838]">
                <span>📦 Materials needed</span>
                <span className="text-[9.5px] font-extrabold text-[#8c725e]">
                  {realismAssist ? 'Quick-Build (1/wall)' : 'Hands-On (1/sheet)'}
                </span>
              </div>
              <div className="text-[10px] font-semibold text-[#6e5645] leading-snug">
                {matPlan.items.map((it, idx) => (
                  <span key={it.id}>
                    {idx > 0 && ' · '}
                    <strong>{it.needed}</strong> {it.label}{' '}
                    <span className={it.missing > 0 ? 'text-[#c8714e] font-extrabold' : 'text-emerald-700 font-extrabold'}>
                      ({it.onPallet}/{it.needed}
                      {it.inTransit > 0 ? ` +${it.inTransit} 🚚` : ''})
                    </span>
                  </span>
                ))}
              </div>
              {matPlan.hasMissing ? (
                <button
                  type="button"
                  onClick={() => setShopOpen(true, 'delivery', matPlan.shortfall, 'materials')}
                  className="w-full py-1 px-2 rounded-lg bg-[#c8714e] hover:bg-[#b55f3d] text-white text-[10px] font-extrabold cursor-pointer transition shadow-xs"
                >
                  🛒 Order Missing ({Object.entries(matPlan.shortfall).map(([k, v]) => `${v} ${k}`).join(', ')})
                </button>
              ) : (
                matPlan.items.some((it) => it.inTransit > 0) && (
                  <div className="text-[10px] font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2 py-1 text-center">
                    🚚 Delivery truck is on the way — no extra order needed!
                  </div>
                )
              )}
            </div>
          )}

          {/* Clickable Wall Progress Chips (click any wall to fly camera right to it!) */}
          {!evalRes.done && matPlan && matPlan.walls.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {matPlan.walls.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => requestWallFocus(w.id)}
                  title={`Click to view ${w.label} (${w.status})`}
                  className={`px-1.5 py-0.5 rounded-lg text-[9.5px] font-extrabold border cursor-pointer transition ${
                    w.done
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                      : 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                  }`}
                >
                  {w.shortLabel}: {w.status}
                </button>
              ))}
            </div>
          )}

          {/* Building Science Why Tip */}
          <div className="mt-2 text-[10px] font-semibold text-[#5c4838] bg-[#f8f1e6] border border-[#ebe0cf] rounded-xl px-2 py-1.5 leading-snug">
            💡 <strong>Why:</strong> {currentPhase.whyScience}
          </div>

          {/* Action / Claim Button */}
          <div className="mt-2.5 flex items-center gap-1.5">
            {evalRes.done ? (
              <button
                onClick={() => claimPhaseReward(currentPhase.id)}
                className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#3c2f2f] font-black text-[11px] shadow-sm cursor-pointer transition"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {currentPhase.stepNum === STARTER_PHASES.length
                    ? `Claim +${currentPhase.rewardStars} ⭐ & Finish!`
                    : `Claim +${currentPhase.rewardStars} ⭐ & Next Phase`}
                </span>
              </button>
            ) : (
              <>
                <button
                  onClick={runAction}
                  className="flex-1 py-1.5 px-2.5 rounded-xl bg-[#5c7c66] hover:bg-[#4a6753] text-white font-extrabold text-[11px] cursor-pointer transition shadow-xs"
                >
                  {currentPhase.actionLabel}
                </button>
                {currentPhase.actionKind !== 'shop' && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      useLifeStore.getState().setShopOpen(true, 'delivery');
                    }}
                    className="py-1.5 px-2.5 rounded-xl bg-[#c8714e] hover:bg-[#b55f3d] text-white font-extrabold text-[11px] cursor-pointer transition shadow-xs"
                    title="Open Hearth & Beam Supply Shop"
                  >
                    🛒 Shop
                  </button>
                )}
                {!isOnStarterLot && (
                  <button
                    onClick={startStarterHomeBuild}
                    className="py-1.5 px-2 rounded-xl bg-[#f2e8da] hover:bg-[#e5d4be] text-[#5c4838] font-extrabold text-[10px] cursor-pointer transition"
                    title="Load Starter Cottage — Phase 1 Build"
                  >
                    🏡 Start
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
