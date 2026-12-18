import React, { useEffect } from 'react';
import { Sun, Sparkles, ArrowRight, Store, Users, ShoppingBag, Hammer } from 'lucide-react';
import { useTutorialStore } from '../../store/useTutorialStore';
import { useGameStore } from '../../store/useGameStore';
import { useLifeStore } from '../../store/useLifeStore';
import { useWeatherStore } from '../../store/useWeatherStore';
import { useEconomyStore } from '../../store/useEconomyStore';
import { PALLET_POS } from '../../data/interactions';

/**
 * Day-1 Guided Starter Demo Tutorial:
 * 1. Wake up & get out of bed in your Starter Cottage
 * 2. Close in your first wall (sheathing / siding / tarp from the Supply Pallet)
 * 3. Visit the Supply Shop & order materials
 * 4. Meet Clara & join a 4x-pace Industry Shift (or Neighborhood Job)
 * 5. Unlock East Street, Oak & Beam Shop & new townsperson Maya
 * 6. Transition cleanly into full Free Play & Roam!
 */
export const StarterDemoOverlay: React.FC = () => {
  const step = useTutorialStore((s) => s.step);
  const wakeUpFromBed = useTutorialStore((s) => s.wakeUpFromBed);
  const advanceTo = useTutorialStore((s) => s.advanceTo);
  const unlockFirstShopAndTownsperson = useTutorialStore((s) => s.unlockFirstShopAndTownsperson);
  const finishToFreePlay = useTutorialStore((s) => s.finishToFreePlay);
  const skipDemo = useTutorialStore((s) => s.skipDemo);

  const blueprint = useGameStore((s) => s.blueprint);
  const activeJob = useGameStore((s) => s.activeJob);
  const setMode = useGameStore((s) => s.setMode);
  const requestBuilderWarp = useGameStore((s) => s.requestBuilderWarp);
  const showToast = useGameStore((s) => s.showToast);

  const orders = useLifeStore((s) => s.orders);
  const setShopOpen = useLifeStore((s) => s.setShopOpen);
  const tarpedWalls = useWeatherStore((s) => s.tarpedWalls);
  const playerShiftIndustryId = useEconomyStore((s) => s.playerShiftIndustryId);
  const setEconomyModalOpen = useEconomyStore((s) => s.setModalOpen);

  // Keep tutorial in sync with world state after reload: if tutorial is past Step 2
  // but no wall has sheathing, siding, or a tarp, roll back cleanly to Step 2 ('first_wall').
  useEffect(() => {
    if (
      step !== 'supply_shop' &&
      step !== 'meet_townsperson' &&
      step !== 'unlock_shop_and_npc'
    ) {
      return;
    }
    const anyWrapped = blueprint.walls.some(
      (w) => w.layers.hasSheathing || w.layers.hasExteriorSiding
    );
    const anyTarped = Object.values(tarpedWalls).some(Boolean);
    if (!anyWrapped && !anyTarped) {
      advanceTo('first_wall');
    }
  }, [step, blueprint.walls, tarpedWalls, advanceTo]);

  // Auto-detect Step 2 completion: player installs sheathing/siding or drapes a tarp on any wall
  useEffect(() => {
    if (step !== 'first_wall') return;
    const anyWrapped = blueprint.walls.some(
      (w) => w.layers.hasSheathing || w.layers.hasExteriorSiding
    );
    const anyTarped = Object.values(tarpedWalls).some(Boolean);
    if (anyWrapped || anyTarped) {
      showToast('🪵 Great carpentry! Now let’s check out the Supply Shop to order more materials.');
      advanceTo('supply_shop');
    }
  }, [step, blueprint.walls, tarpedWalls, advanceTo, showToast]);

  // Auto-detect Step 3 completion: player places an order in the Supply Shop
  useEffect(() => {
    if (step !== 'supply_shop') return;
    if (orders.length > 0) {
      showToast('🚚 Order placed! Next, meet Clara and join a 4× Industry Shift!');
      advanceTo('meet_townsperson');
    }
  }, [step, orders.length, advanceTo, showToast]);

  // Auto-detect Step 4 completion: player joins a 4x Industry Shift OR starts a Neighborhood Job
  useEffect(() => {
    if (step !== 'meet_townsperson') return;
    if (playerShiftIndustryId || activeJob) {
      showToast('⚡ Awesome! Your 4× work pace put Maple Creek on the map — unlock your first Shop & Townsperson!');
      advanceTo('unlock_shop_and_npc');
    }
  }, [step, playerShiftIndustryId, activeJob, advanceTo, showToast]);

  if (step === 'done') return null;

  // Step 1: Cozy Morning Wake-Up Card
  if (step === 'wake_up') {
    return (
      <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-[#3c2f2f]/35 backdrop-blur-[2px] p-4">
        <div className="hb-pop w-[460px] max-w-[95vw] bg-[#fffaf2] border-2 border-[#e5d5c0] rounded-3xl shadow-2xl p-6 text-center">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-100 border border-amber-300 flex items-center justify-center mb-3 shadow-xs">
            <Sun className="w-8 h-8 text-amber-600" />
          </div>
          <div className="text-[11px] font-black uppercase tracking-wider text-[#c8714e]">
            Step 1/5 · Starter Cottage Morning Demo
          </div>
          <h2 className="font-display font-bold text-2xl text-[#3c2f2f] mt-1">
            Good Morning, Architect!
          </h2>
          <p className="text-xs font-semibold text-[#6e5645] mt-2 leading-relaxed">
            Sunbeams are shining through your brand-new 2×4 Starter Cottage framing! Get out of
            your cozy camp bed to start your day, close in your first wall, visit the Supply Shop,
            and unlock your first neighborhood shop &amp; townsperson.
          </p>

          <div className="mt-4 bg-[#f8f1e6] border border-[#e8d9c5] rounded-2xl p-3 text-left text-[11px] font-semibold text-[#5c4838] space-y-1">
            <div>🌅 <strong>1.</strong> Get out of bed (+25 ⭐ Morning Allowance)</div>
            <div>🪵 <strong>2.</strong> Carry OSB Sheathing from your Supply Pallet to a wall</div>
            <div>🛒 <strong>3.</strong> Order supplies from Hearth &amp; Beam Supply Co.</div>
            <div>🏪 <strong>4.</strong> Meet Clara, boost production 4× &amp; unlock East Street!</div>
          </div>

          <button
            onClick={wakeUpFromBed}
            className="mt-5 w-full flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-[#c8714e] hover:bg-[#b55f3d] text-white font-black text-sm shadow-md cursor-pointer transition"
          >
            <span>🌅 Get Out of Bed &amp; Start My Day</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <button
            onClick={skipDemo}
            className="mt-2.5 text-[11px] font-bold text-[#8c725e] hover:text-[#5c4838] underline cursor-pointer"
          >
            Skip Demo &amp; Go Straight to Free Play
          </button>
        </div>
      </div>
    );
  }

  // Step 6: Celebration Card → Free Play & Roam Unlocked!
  if (step === 'free_play_ready') {
    const extWalls = blueprint.walls.filter((w) => w.isExterior);
    const totalShell = Math.max(1, extWalls.length * 2);
    let doneShell = 0;
    for (const w of extWalls) {
      if (w.layers.hasSheathing) doneShell++;
      if (w.layers.hasExteriorSiding) doneShell++;
    }
    const shellFinished = doneShell >= totalShell;
    const roofSealed = !!blueprint.roof?.hasShingles;
    const nextGoalLine = !shellFinished
      ? `Next up: finish closing in your Starter Cottage (${doneShell}/${totalShell} shell layers), then seal the roof with Shingles!`
      : !roofSealed
      ? 'Next up: select the Shingles tool (Key 4) in Carpentry to seal your open roof rafters!'
      : 'Your Starter Cottage shell & roof are sealed — keep decorating, expanding streets, and growing Maple Creek!';

    return (
      <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-[#3c2f2f]/35 backdrop-blur-[2px] p-4">
        <div className="hb-pop w-[480px] max-w-[95vw] bg-[#fffaf2] border-2 border-[#d4e5d4] rounded-3xl shadow-2xl p-6 text-center">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-100 border border-emerald-300 flex items-center justify-center mb-3 shadow-xs">
            <Sparkles className="w-8 h-8 text-emerald-600" />
          </div>
          <div className="text-[11px] font-black uppercase tracking-wider text-emerald-700">
            Morning Tutorial Complete · Town Expanded!
          </div>
          <h2 className="font-display font-bold text-2xl text-[#3c2f2f] mt-1">
            Free Play &amp; Roam Unlocked!
          </h2>
          <p className="text-xs font-semibold text-[#6e5645] mt-2 leading-relaxed">
            Awesome job on your first morning! You&apos;ve unlocked your first neighborhood shop and
            welcomed a brand-new townsperson to Maple Creek:
          </p>

          <div className="mt-4 grid grid-cols-1 gap-2 text-left">
            <div className="flex items-center gap-2.5 bg-emerald-50 border border-emerald-200 rounded-2xl p-2.5">
              <span className="text-xl">🏪</span>
              <div className="text-[11px] font-semibold text-[#3c2f2f]">
                <strong>East Street &amp; Oak &amp; Beam Lumber Shop</strong> — drive over or use
                the Supply Shop to keep building!
              </div>
            </div>
            <div className="flex items-center gap-2.5 bg-amber-50 border border-amber-200 rounded-2xl p-2.5">
              <span className="text-xl">👷</span>
              <div className="text-[11px] font-semibold text-[#3c2f2f]">
                <strong>Maya (Finishing Carpenter)</strong> &amp;{' '}
                <strong>Millwork, Siding &amp; Paint Co.</strong> joined your Town Economy!
              </div>
            </div>
          </div>

          <div className="mt-3 bg-[#f8f1e6] border border-[#e8d9c5] rounded-2xl px-3 py-2 text-[11px] font-bold text-[#5c4838]">
            🧭 {nextGoalLine}
          </div>

          <button
            onClick={finishToFreePlay}
            className="mt-4 w-full flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-[#5c7c66] hover:bg-[#4a6753] text-white font-black text-sm shadow-md cursor-pointer transition"
          >
            <span>🌟 Enter Free Play &amp; Roam</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  // Steps 2–5: Non-blocking Top-Center Guided Quest Banner so player can move & build freely!
  const bannerConfig =
    step === 'first_wall'
      ? {
          stepNum: 2,
          icon: <Hammer className="w-4 h-4 text-[#c8714e]" />,
          title: 'Step 2/5: Close In Your First Wall',
          body: 'Select OSB Sheath (Key 2) and click any bare framed wall — or grab OSB Sheathing from your Supply Pallet on the east side!',
          ctaLabel: '📦 Walk to Supply Pallet',
          onCta: () => {
            setMode('builder');
            const standX = PALLET_POS[0] - 5.5;
            const standZ = PALLET_POS[2] + 3.5;
            const faceYaw = Math.atan2(PALLET_POS[0] - standX, PALLET_POS[2] - standZ);
            requestBuilderWarp([standX, 0, standZ], faceYaw, 'Supply Pallet');
          },
        }
      : step === 'supply_shop'
      ? {
          stepNum: 3,
          icon: <ShoppingBag className="w-4 h-4 text-[#5c7c66]" />,
          title: 'Step 3/5: Order Supplies from the Shop',
          body: 'Open Hearth & Beam Supply Co. and place any order (try Drywall or Insulation!) to watch the delivery truck pull up.',
          ctaLabel: '🛒 Open Supply Shop',
          onCta: () => setShopOpen(true, 'delivery'),
        }
      : step === 'meet_townsperson'
      ? {
          stepNum: 4,
          icon: <Users className="w-4 h-4 text-amber-700" />,
          title: 'Step 4/5: Meet Clara & Boost Production',
          body: 'Clara at Oak & Beam Timber Mill works at 0.25× pace. Open Town Economy and click "Join Shift (+1.00× · 75s)" to add 4× one NPC!',
          ctaLabel: '📊 Open Town Economy',
          onCta: () => setEconomyModalOpen(true),
        }
      : {
          stepNum: 5,
          icon: <Store className="w-4 h-4 text-emerald-700" />,
          title: 'Step 5/5: Unlock Your First Shop & Townsperson!',
          body: 'Your Starter Cottage & Timber Mill are booming! Unlock East Street, Oak & Beam Shop, and welcome Maya the Finishing Carpenter (+75 ⭐)!',
          ctaLabel: '🏪 Unlock Shop & Maya (+75 ⭐)',
          onCta: unlockFirstShopAndTownsperson,
        };

  return (
    <div className="pointer-events-auto w-[560px] max-w-[94vw] bg-[#fffaf2]/96 backdrop-blur-md border-2 border-[#e5d5c0] rounded-2xl px-4 py-2.5 shadow-xl flex items-center justify-between gap-3">
      <div className="flex items-start gap-2.5 min-w-0">
        <div className="w-8 h-8 shrink-0 rounded-xl bg-[#f4eadc] flex items-center justify-center mt-0.5">
          {bannerConfig.icon}
        </div>
        <div className="min-w-0">
          <div className="text-xs font-black text-[#3c2f2f]">{bannerConfig.title}</div>
          <div className="text-[11px] font-semibold text-[#6e5645] leading-snug">
            {bannerConfig.body}
          </div>
        </div>
      </div>

      <div className="shrink-0 flex items-center gap-1.5">
        <button
          onClick={bannerConfig.onCta}
          className="px-3 py-1.5 rounded-xl bg-[#c8714e] hover:bg-[#b55f3d] text-white text-[11px] font-extrabold shadow-xs cursor-pointer transition whitespace-nowrap"
        >
          {bannerConfig.ctaLabel}
        </button>
        <button
          onClick={skipDemo}
          className="px-2 py-1.5 rounded-xl bg-[#f2e8da] hover:bg-[#e5d4be] text-[#7c6655] text-[10px] font-bold cursor-pointer transition"
          title="Skip Demo to Free Play"
        >
          Skip
        </button>
      </div>
    </div>
  );
};
