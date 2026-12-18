import React, { useEffect, useMemo } from 'react';
import { Award, CheckCircle2, Sparkles, X, Trophy } from 'lucide-react';
import { useEndGameStore, evaluateGrandCharter, CharterPillarId } from '../../store/useEndGameStore';
import { useGameStore } from '../../store/useGameStore';
import { useWeatherStore } from '../../store/useWeatherStore';
import { useEconomyStore } from '../../store/useEconomyStore';
import { useStarterJourneyStore } from '../../store/useStarterJourneyStore';
import { useRepairCrewStore } from '../../store/useRepairCrewStore';
import { useLifeStore } from '../../store/useLifeStore';

export const GrandCharterModal: React.FC = () => {
  const open = useEndGameStore((s) => s.modalOpen);
  const setModalOpen = useEndGameStore((s) => s.setModalOpen);
  const charterClaimed = useEndGameStore((s) => s.charterClaimed);
  const claimedAtIso = useEndGameStore((s) => s.claimedAtIso);
  const architectName = useEndGameStore((s) => s.architectName);
  const setArchitectName = useEndGameStore((s) => s.setArchitectName);
  const claimGrandCharter = useEndGameStore((s) => s.claimGrandCharter);

  const blueprint = useGameStore((s) => s.blueprint);
  const showRoof = useGameStore((s) => s.showRoof);
  const roleplayCoins = useGameStore((s) => s.roleplayCoins);
  const unlockedStreets = useGameStore((s) => s.unlockedStreets);
  const setJobsModalOpen = useGameStore((s) => s.setJobsModalOpen);

  const wallHealth = useWeatherStore((s) => s.wallHealth);
  const industries = useEconomyStore((s) => s.industries);
  const setEconomyModalOpen = useEconomyStore((s) => s.setModalOpen);
  const claimedStarterPhases = useStarterJourneyStore((s) => s.claimedPhases);
  const setStarterMinimized = useStarterJourneyStore((s) => s.setMinimized);
  const setRepairModalOpen = useRepairCrewStore((s) => s.setModalOpen);
  const setCreative = useLifeStore((s) => s.setCreative);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setModalOpen]);

  const snapshot = useMemo(
    () =>
      evaluateGrandCharter({
        blueprint,
        showRoof,
        roleplayCoins,
        unlockedStreets,
        wallHealth,
        industries,
        claimedStarterPhases,
      }),
    [blueprint, showRoof, roleplayCoins, unlockedStreets, wallHealth, industries, claimedStarterPhases]
  );

  if (!open) return null;

  const jumpToPillar = (id: CharterPillarId) => {
    setModalOpen(false);
    if (id === 'starter_home') setStarterMinimized(false);
    else if (id === 'storm_ready') setRepairModalOpen(true);
    else if (id === 'booming_economy') setEconomyModalOpen(true);
    else if (id === 'full_town_map' || id === 'master_architect') setJobsModalOpen(true);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#3c2f2f]/45 backdrop-blur-[2px] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setModalOpen(false);
      }}
    >
      <div className="hb-pop w-[680px] max-w-[96vw] max-h-[90vh] flex flex-col bg-[#fffaf2] border-2 border-amber-300 rounded-3xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-amber-200 bg-gradient-to-r from-[#fdf2dc] to-[#fae8c8]">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-amber-500 text-white flex items-center justify-center shadow-sm">
              <Trophy className="w-6 h-6" />
            </div>
            <div>
              <h2 className="font-display font-bold text-lg text-[#3c2f2f]">
                Maple Creek Grand Charter (End-Game)
              </h2>
              <p className="text-xs font-semibold text-[#7a5c38]">
                Complete all 5 Pillars to become Mayor &amp; build the Golden Clocktower Plaza!
              </p>
            </div>
          </div>
          <button
            onClick={() => setModalOpen(false)}
            className="p-2 rounded-xl hover:bg-amber-200/60 text-[#5c4838] cursor-pointer"
            title="Close (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {charterClaimed ? (
            /* Grand Master Architect Certificate */
            <div className="bg-gradient-to-b from-[#fffdf7] to-[#fef3d6] border-2 border-amber-400 rounded-3xl p-6 text-center shadow-inner">
              <div className="w-16 h-16 mx-auto rounded-full bg-amber-400/25 border-2 border-amber-400 flex items-center justify-center mb-3">
                <Award className="w-9 h-9 text-amber-600" />
              </div>
              <div className="text-[11px] font-black uppercase tracking-widest text-amber-700">
                Official Proclamation of Maple Creek
              </div>
              <h3 className="font-display font-bold text-2xl text-[#3c2f2f] mt-1">
                Mayor &amp; Master Town Architect
              </h3>
              <p className="text-xs font-semibold text-[#6e5645] mt-2 max-w-md mx-auto">
                Presented in recognition of building a Storm-Ready Starter Home, growing a thriving
                3-Tier Town Economy, and expanding every street of Maple Creek.
              </p>

              <div className="mt-4 max-w-xs mx-auto">
                <label className="block text-[10px] font-extrabold uppercase text-[#8c6244] mb-1">
                  Engraved Plaque Name
                </label>
                <input
                  type="text"
                  value={architectName}
                  onChange={(e) => setArchitectName(e.target.value)}
                  className="w-full text-center font-display font-bold text-base text-[#3c2f2f] bg-white border-2 border-amber-300 rounded-xl px-3 py-1.5 focus:outline-none focus:border-amber-500"
                  placeholder="Your Name"
                />
              </div>

              {claimedAtIso && (
                <div className="mt-3 text-[11px] font-bold text-[#8c725e]">
                  Dedicated on {new Date(claimedAtIso).toLocaleDateString()} · Look across Maple Street to visit your Golden Clocktower Plaza!
                </div>
              )}

              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                <button
                  onClick={() => {
                    setCreative(true);
                    setModalOpen(false);
                  }}
                  className="px-4 py-2 rounded-xl bg-[#5c7c66] hover:bg-[#4a6753] text-white text-xs font-extrabold cursor-pointer transition shadow-xs"
                >
                  ✨ Enable Infinite Creative Sandbox
                </button>
                <button
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#3c2f2f] text-xs font-black cursor-pointer transition shadow-xs"
                >
                  🏛️ Visit Golden Clocktower Plaza
                </button>
              </div>
            </div>
          ) : (
            /* Live 5-Pillar Progress Ladder */
            <>
              <div className="bg-[#f8f1e6] border border-[#e5d5c0] rounded-2xl p-3">
                <div className="flex items-center justify-between text-xs font-extrabold text-[#3c2f2f] mb-1.5">
                  <span>Grand Charter Progress ({snapshot.completedCount}/5 Pillars)</span>
                  <span className="text-amber-700">{snapshot.overallPct}%</span>
                </div>
                <div className="h-2.5 bg-[#e8dac6] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#c8714e] to-amber-500 transition-all duration-500"
                    style={{ width: `${snapshot.overallPct}%` }}
                  />
                </div>
              </div>

              <div className="space-y-2.5">
                {snapshot.pillars.map((p) => (
                  <div
                    key={p.id}
                    className={`rounded-2xl border-2 p-3 flex items-center justify-between gap-3 transition ${
                      p.done
                        ? 'border-emerald-300 bg-emerald-50/70'
                        : 'border-[#e8d9c5] bg-white'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <span className="text-xl leading-none mt-0.5">{p.icon}</span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-black text-[#3c2f2f]">{p.title}</span>
                          {p.done && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
                        </div>
                        <div className="text-[11px] font-semibold text-[#6e5645] leading-snug">
                          {p.description}
                        </div>
                        <div className="mt-1.5 flex items-center gap-2">
                          <div className="flex-1 h-1.5 bg-[#efe3d2] rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${p.done ? 'bg-emerald-500' : 'bg-[#5c7c66]'}`}
                              style={{ width: `${p.pct}%` }}
                            />
                          </div>
                          <span className="text-[10px] font-extrabold text-[#7c6655] whitespace-nowrap">
                            {p.progressText}
                          </span>
                        </div>
                      </div>
                    </div>

                    {!p.done && (
                      <button
                        onClick={() => jumpToPillar(p.id)}
                        className="shrink-0 px-3 py-1.5 rounded-xl bg-[#f2e8da] hover:bg-[#e5d4be] text-[#5c4838] text-[11px] font-extrabold cursor-pointer transition"
                      >
                        {p.actionLabel}
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <button
                onClick={() => claimGrandCharter()}
                disabled={!snapshot.allPillarsDone}
                className={`w-full flex items-center justify-center gap-2 py-3 px-4 rounded-2xl font-black text-sm transition ${
                  snapshot.allPillarsDone
                    ? 'bg-amber-400 hover:bg-amber-300 text-[#3c2f2f] shadow-md cursor-pointer'
                    : 'bg-[#e8dac6] text-[#8c7b6b] cursor-not-allowed'
                }`}
              >
                <Sparkles className="w-4 h-4" />
                <span>
                  {snapshot.allPillarsDone
                    ? '🏆 Claim Golden Key & Build Clocktower Plaza!'
                    : `Complete All 5 Pillars to Claim Golden Key (${snapshot.completedCount}/5)`}
                </span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
