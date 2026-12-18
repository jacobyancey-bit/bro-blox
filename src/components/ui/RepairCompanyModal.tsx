import React, { useEffect, useMemo } from 'react';
import { Wrench, Shield, Home, CheckCircle2, AlertTriangle } from 'lucide-react';
import { useGameStore } from '../../store/useGameStore';
import { useLifeStore } from '../../store/useLifeStore';
import { useWeatherStore } from '../../store/useWeatherStore';
import {
  useRepairCrewStore,
  inspectHomeForRepair,
  RepairServiceType,
} from '../../store/useRepairCrewStore';

/**
 * Cozy dispatch modal for HearthGuard Restoration Co. (Stage 3c).
 * Inspects the active home's weather/envelope status and dispatches a 3D repair van + crew.
 */
export const RepairCompanyModal: React.FC = () => {
  const open = useRepairCrewStore((s) => s.modalOpen);
  const setModalOpen = useRepairCrewStore((s) => s.setModalOpen);
  const activeJob = useRepairCrewStore((s) => s.activeJob);
  const dispatchCrew = useRepairCrewStore((s) => s.dispatchCrew);

  const blueprint = useGameStore((s) => s.blueprint);
  const showRoof = useGameStore((s) => s.showRoof);
  const coins = useGameStore((s) => s.roleplayCoins);
  const showToast = useGameStore((s) => s.showToast);

  const creative = useLifeStore((s) => s.creative);
  const wallHealth = useWeatherStore((s) => s.wallHealth);
  const tarpedWalls = useWeatherStore((s) => s.tarpedWalls);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setModalOpen]);

  const roofClosed = !!(showRoof && blueprint.roof?.hasShingles);
  const summary = useMemo(
    () => inspectHomeForRepair(blueprint, wallHealth, tarpedWalls, roofClosed),
    [blueprint, wallHealth, tarpedWalls, roofClosed]
  );

  if (!open) return null;

  const handleDispatch = (service: RepairServiceType) => {
    const res = dispatchCrew(service);
    if (!res.ok) {
      showToast(res.message);
    }
  };

  const services: {
    id: RepairServiceType;
    icon: React.ReactNode;
    title: string;
    subtitle: string;
    detail: string;
    cost: number;
    needed: boolean;
    accent: string;
  }[] = [
    {
      id: 'tarp',
      icon: <Shield className="w-5 h-5 text-blue-600" />,
      title: 'Emergency Blue Tarp Crew',
      subtitle: 'Fast storm protection for unfinished walls',
      detail:
        summary.tarpTargetIds.length > 0
          ? `Drapes waterproof tarps on ${summary.tarpTargetIds.length} exposed wall${summary.tarpTargetIds.length === 1 ? '' : 's'}.`
          : 'All exterior walls are already sided or tarped!',
      cost: summary.quotes.tarp,
      needed: summary.tarpTargetIds.length > 0,
      accent: 'border-blue-200 bg-blue-50/50',
    },
    {
      id: 'repair',
      icon: <Wrench className="w-5 h-5 text-amber-700" />,
      title: 'Storm Damage Repair',
      subtitle: 'Dries, patches & restores weathered walls to 100%',
      detail:
        summary.repairTargetIds.length > 0
          ? `Restores ${summary.repairTargetIds.length} weathered or damaged wall${summary.repairTargetIds.length === 1 ? '' : 's'} to like-new.`
          : 'Every wall is already in great shape!',
      cost: summary.quotes.repair,
      needed: summary.repairTargetIds.length > 0,
      accent: 'border-amber-200 bg-amber-50/50',
    },
    {
      id: 'weatherproof',
      icon: <Home className="w-5 h-5 text-emerald-700" />,
      title: 'Full Weatherproof & Restore',
      subtitle: 'Complete exterior envelope + roof shingles + full repair',
      detail:
        summary.weatherproofTargetIds.length > 0 || summary.roofOpen
          ? `Installs missing OSB sheathing & siding${summary.roofOpen ? ', seals roof shingles' : ''}, and repairs all walls.`
          : 'Your home is completely weatherproofed and restored!',
      cost: summary.quotes.weatherproof,
      needed: summary.weatherproofTargetIds.length > 0 || summary.roofOpen,
      accent: 'border-emerald-200 bg-emerald-50/50',
    },
  ];

  const needAttentionCount = summary.weatheredWalls + summary.damagedWalls + summary.failedWalls;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#3c2f2f]/35 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setModalOpen(false);
      }}
    >
      <div className="hb-pop w-[620px] max-w-[95vw] max-h-[90vh] overflow-y-auto bg-[#fffaf2] border border-[#e5d5c0] rounded-3xl shadow-2xl p-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <div className="text-xl font-black text-[#3c2f2f]">
              🚐 HearthGuard Restoration Co.
            </div>
            <div className="text-xs font-semibold text-[#7c6655]">
              Friendly neighborhood repair crew — Sam &amp; Leo drive right to your curb!
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-sm font-extrabold text-[#3c2f2f] bg-[#fff1cc] border border-[#f0d48a] rounded-xl px-2.5 py-1">
              {creative ? '∞' : coins} ⭐
            </span>
            <button
              onClick={() => setModalOpen(false)}
              className="w-8 h-8 rounded-full bg-[#f2e8da] hover:bg-[#e8d9c4] text-[#5c4838] font-black cursor-pointer"
              title="Close (Esc)"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Live Inspection Summary */}
        <div className="bg-white border border-[#efe3d2] rounded-2xl p-3 mb-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-black uppercase tracking-wide text-[#8c6244]">
              📋 Home Weather Inspection — {blueprint.name}
            </span>
            {needAttentionCount === 0 && summary.exposedWalls === 0 && !summary.roofOpen ? (
              <span className="flex items-center gap-1 text-[11px] font-extrabold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                <CheckCircle2 className="w-3.5 h-3.5" /> Storm Ready
              </span>
            ) : (
              <span className="flex items-center gap-1 text-[11px] font-extrabold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full">
                <AlertTriangle className="w-3.5 h-3.5" /> Needs Care
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
            <div className="bg-[#f8f3eb] rounded-xl py-1.5 px-2">
              <div className="text-sm font-black text-emerald-700">{summary.healthyWalls}</div>
              <div className="text-[10px] font-bold text-[#7c6655]">Healthy Walls</div>
            </div>
            <div className="bg-[#f8f3eb] rounded-xl py-1.5 px-2">
              <div className="text-sm font-black text-amber-700">
                {summary.weatheredWalls + summary.damagedWalls + summary.failedWalls}
              </div>
              <div className="text-[10px] font-bold text-[#7c6655]">Weathered / Damaged</div>
            </div>
            <div className="bg-[#f8f3eb] rounded-xl py-1.5 px-2">
              <div className="text-sm font-black text-blue-700">
                {summary.exposedWalls} ({summary.tarpedWalls} tarped)
              </div>
              <div className="text-[10px] font-bold text-[#7c6655]">Unsided Exterior</div>
            </div>
            <div className="bg-[#f8f3eb] rounded-xl py-1.5 px-2">
              <div className={`text-sm font-black ${summary.roofOpen ? 'text-amber-700' : 'text-emerald-700'}`}>
                {summary.roofOpen ? 'Open Rafters' : 'Shingled'}
              </div>
              <div className="text-[10px] font-bold text-[#7c6655]">Roof Status</div>
            </div>
          </div>
        </div>

        {/* Active Crew Status Banner */}
        {activeJob ? (
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 text-center">
            <div className="text-base font-black text-emerald-900">
              {activeJob.phase === 'arriving'
                ? '🚐 HearthGuard Van is pulling up to your curb…'
                : activeJob.phase === 'working'
                ? `🔧 Crew is on-site (${activeJob.completedWallIds.length} / ${activeJob.waypoints.length} walls complete)`
                : '👋 Crew finished up and is heading back to the shop!'}
            </div>
            <div className="mt-2 w-full bg-emerald-200/70 rounded-full h-2.5 overflow-hidden">
              <div
                className="bg-emerald-600 h-full transition-all duration-300"
                style={{
                  width:
                    activeJob.phase === 'departing'
                      ? '100%'
                      : activeJob.waypoints.length > 0
                      ? `${Math.max(
                          12,
                          Math.round(
                            (activeJob.completedWallIds.length / activeJob.waypoints.length) * 100
                          )
                        )}%`
                      : '50%',
                }}
              />
            </div>
            <p className="mt-2 text-xs font-semibold text-emerald-800">
              Close this window to watch Sam &amp; Leo repair your home live!
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {services.map((svc) => {
              const displayCost = creative ? 0 : svc.cost;
              const canAfford = creative || coins >= svc.cost;
              const disabled = !svc.needed || !canAfford;

              return (
                <div
                  key={svc.id}
                  className={`flex items-center justify-between gap-3 rounded-2xl border p-3.5 transition ${svc.accent}`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-10 h-10 shrink-0 rounded-xl bg-white shadow-xs flex items-center justify-center">
                      {svc.icon}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-black text-[#3c2f2f]">{svc.title}</div>
                      <div className="text-[11px] font-bold text-[#6e5645]">{svc.subtitle}</div>
                      <div className="text-[11px] font-semibold text-[#7c6655] mt-0.5">
                        {svc.detail}
                      </div>
                    </div>
                  </div>
                  <div className="shrink-0 flex flex-col items-end gap-1">
                    {svc.needed ? (
                      <>
                        <span className="text-xs font-black text-[#8c4f2b]">
                          {creative ? 'FREE (Creative)' : `${displayCost} ⭐`}
                        </span>
                        <button
                          onClick={() => handleDispatch(svc.id)}
                          disabled={disabled}
                          className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                            disabled
                              ? 'bg-[#e5d5c0] text-[#8c7b6b] cursor-not-allowed'
                              : 'bg-[#5c7c66] hover:bg-[#4a6753] text-white shadow-xs'
                          }`}
                        >
                          {canAfford ? 'Dispatch Crew' : 'Need More ⭐'}
                        </button>
                      </>
                    ) : (
                      <span className="text-xs font-extrabold text-emerald-700 bg-white/80 px-2.5 py-1 rounded-xl border border-emerald-200">
                        ✓ All Set
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="mt-4 text-[11px] font-semibold text-[#5c4838] bg-[#eef5ee] border border-[#d4e5d4] rounded-xl px-3 py-2">
          💡 <strong>DIY or Hire a Crew:</strong> You can always repair walls yourself for free (or
          with pallet materials) by clicking a wall in Play Mode, or call HearthGuard whenever a big
          storm rolls through!
        </div>
      </div>
    </div>
  );
};
