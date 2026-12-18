import React, { useEffect } from 'react';
import { Briefcase, Car, Star, TrendingUp, X } from 'lucide-react';
import { NEIGHBORHOOD_JOBS, getArchitectRank } from '../../data/jobs';
import { useGameStore } from '../../store/useGameStore';
import { useEconomyStore, getDynamicJobReward } from '../../store/useEconomyStore';

export const JobsModal: React.FC = () => {
  const open = useGameStore((s) => s.jobsModalOpen);
  const roleplayCoins = useGameStore((s) => s.roleplayCoins);
  const activeJob = useGameStore((s) => s.activeJob);

  const setOpen = useGameStore((s) => s.setJobsModalOpen);
  const startJob = useGameStore((s) => s.startJob);
  const cancelJob = useGameStore((s) => s.cancelJob);
  const setEconomyOpen = useEconomyStore((s) => s.setModalOpen);
  // Subscribe to industries so dynamic wage badges stay live
  useEconomyStore((s) => s.industries);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  if (!open) return null;

  const rank = getArchitectRank(roleplayCoins);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
    >
      <div className="bg-[#fffaf2] border-2 border-[#e5d5c0] rounded-3xl shadow-2xl w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#e9dcc9] bg-[#fdf2e6]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#c8714e] text-white flex items-center justify-center shadow-sm">
              <Briefcase className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display font-bold text-lg text-[#3c2f2f]">
                Neighborhood Jobs &amp; Commissions
              </h2>
              <p className="text-xs text-[#7a6352]">
                All Blueprint Homes stay 100% free — earn Roleplay Stars ⭐ to unlock cars, boutique outfits &amp; extra furniture (or toggle Creative Mode for unlimited ⭐).
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              onClick={() => {
                setOpen(false);
                setEconomyOpen(true);
              }}
              className="flex items-center gap-1.5 bg-[#5c7c66] hover:bg-[#4a6753] text-white font-extrabold text-xs px-3 py-2 rounded-2xl cursor-pointer transition shadow-xs"
            >
              <TrendingUp className="w-3.5 h-3.5" />
              <span>Town Economy</span>
            </button>
            <div className="bg-amber-100 border border-amber-300 rounded-2xl px-3 py-1.5 text-right">
              <div className="flex items-center gap-1 text-amber-900 font-extrabold text-sm">
                <Star className="w-4 h-4 fill-amber-500 text-amber-500" />
                <span>{roleplayCoins}</span>
              </div>
              <div className="text-[10px] font-bold text-amber-800">{rank}</div>
            </div>
            <button
              onClick={() => setOpen(false)}
              className="p-2 rounded-xl hover:bg-[#e8d8c3] text-[#5c4838] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-6 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-4">
          {NEIGHBORHOOD_JOBS.map((job) => {
            const isActive = activeJob?.id === job.id;
            const dyn = getDynamicJobReward(job.id, job.rewardCoins);
            return (
              <div
                key={job.id}
                className={`rounded-2xl border-2 p-4 flex flex-col justify-between transition ${
                  isActive
                    ? 'border-[#5c7c66] bg-[#eef5ee]'
                    : 'border-[#e8d9c5] bg-white hover:border-[#c8714e]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="text-[10px] font-extrabold uppercase tracking-wide px-2.5 py-0.5 rounded-full text-white"
                      style={{ backgroundColor: job.accentColor }}
                    >
                      {job.locationName}
                    </span>
                    <span className="flex items-center gap-1 text-xs font-extrabold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                      +{dyn.reward} ⭐{dyn.multiplier > 1.05 ? ' 🔥' : ''}
                    </span>
                  </div>
                  <h3 className="font-display font-bold text-base text-[#3c2f2f] mt-2">
                    {job.title}
                  </h3>
                  <p className="text-xs text-[#6d5948] mt-1 leading-relaxed">{job.description}</p>
                  <div className="mt-2 inline-flex items-center gap-1 text-[10px] font-extrabold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                    ⚡ Adds +1.00× speed (4× one NPC) to this industry!
                  </div>
                </div>

                <div className="mt-4">
                  {isActive ? (
                    <button
                      onClick={cancelJob}
                      className="w-full bg-stone-200 hover:bg-stone-300 text-stone-700 font-bold text-xs py-2 rounded-xl cursor-pointer transition"
                    >
                      Active Now — Click to Pause
                    </button>
                  ) : (
                    <button
                      onClick={() => startJob(job.id)}
                      className="w-full flex items-center justify-center gap-1.5 bg-[#c8714e] hover:bg-[#b25f3d] text-white font-bold text-xs py-2 rounded-xl cursor-pointer transition"
                    >
                      <Car className="w-3.5 h-3.5" />
                      <span>Start Job</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
