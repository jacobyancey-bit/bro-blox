import React, { useEffect } from 'react';
import { Car, CheckCircle2, Lock, Star, X } from 'lucide-react';
import {
  DEALERSHIP_CATALOG,
  VehicleId,
  useDealershipStore,
} from '../../store/useDealershipStore';
import { useGameStore } from '../../store/useGameStore';
import { useLifeStore } from '../../store/useLifeStore';

/**
 * Cozy "Maple Creek Motors" Local Car Dealership Modal.
 * Players start with the free Mint Cruiser Bicycle and unlock cars here with Roleplay Stars.
 */
export const DealershipModal: React.FC = () => {
  const open = useDealershipStore((s) => s.modalOpen);
  const setModalOpen = useDealershipStore((s) => s.setModalOpen);
  const ownedVehicles = useDealershipStore((s) => s.ownedVehicles);
  const buyVehicle = useDealershipStore((s) => s.buyVehicle);

  const coins = useGameStore((s) => s.roleplayCoins);
  const showToast = useGameStore((s) => s.showToast);
  const creative = useLifeStore((s) => s.creative);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setModalOpen]);

  if (!open) return null;

  const handleBuy = (id: VehicleId) => {
    const res = buyVehicle(id);
    if (!res.ok) showToast(res.message);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#3c2f2f]/40 backdrop-blur-[2px] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setModalOpen(false);
      }}
    >
      <div className="hb-pop w-[680px] max-w-[96vw] max-h-[90vh] flex flex-col bg-[#fffaf2] border-2 border-[#e5d5c0] rounded-3xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#e9dcc9] bg-[#fdf2e6]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#c8714e] text-white flex items-center justify-center shadow-sm">
              <Car className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display font-bold text-lg text-[#3c2f2f]">
                Maple Creek Motors — Local Car Dealership
              </h2>
              <p className="text-xs font-semibold text-[#7a6352]">
                Start on your free Mint Cruiser Bicycle, then unlock cars as you earn Roleplay Stars!
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="flex items-center gap-1 bg-amber-100 border border-amber-300 rounded-xl px-2.5 py-1 text-xs font-extrabold text-amber-900">
              <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
              <span>{creative ? '∞' : coins}</span>
            </div>
            <button
              onClick={() => setModalOpen(false)}
              className="p-2 rounded-xl hover:bg-[#e8d8c3] text-[#5c4838] cursor-pointer"
              title="Close (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Showroom Cards */}
        <div className="p-5 overflow-y-auto space-y-3">
          {DEALERSHIP_CATALOG.map((veh) => {
            const owned = veh.starterFree || creative || !!ownedVehicles[veh.id];
            const canAfford = creative || coins >= veh.price;

            return (
              <div
                key={veh.id}
                className={`rounded-2xl border-2 p-4 flex items-center justify-between gap-4 transition ${
                  owned
                    ? 'border-emerald-300 bg-emerald-50/50'
                    : 'border-[#e8d9c5] bg-white'
                }`}
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <div
                    className="w-14 h-14 shrink-0 rounded-2xl flex items-center justify-center text-3xl shadow-xs border border-white/60"
                    style={{ backgroundColor: `${veh.accentColor}22` }}
                  >
                    {veh.icon}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-display font-bold text-base text-[#3c2f2f]">
                        {veh.name}
                      </span>
                      {veh.starterFree && (
                        <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                          Starter Ride
                        </span>
                      )}
                      {!veh.starterFree && !owned && (
                        <span className="flex items-center gap-1 text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-200">
                          <Lock className="w-2.5 h-2.5" /> Dealership Locked
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-semibold text-[#6e5645] mt-1 leading-snug">
                      {veh.tagline}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2 text-[10.5px] font-extrabold text-[#5c4838]">
                      <span className="bg-[#f4eadc] px-2 py-0.5 rounded-lg">
                        ⚡ {veh.topSpeedLabel}
                      </span>
                      <span className="bg-[#f4eadc] px-2 py-0.5 rounded-lg">
                        📦 {veh.cargoLabel}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="shrink-0 flex flex-col items-end gap-1.5">
                  {owned ? (
                    <span className="flex items-center gap-1 text-xs font-extrabold text-emerald-700 bg-white px-3 py-1.5 rounded-xl border border-emerald-200">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Owned · Press [F]</span>
                    </span>
                  ) : (
                    <>
                      <span className="text-sm font-black text-[#a5532f]">
                        {veh.price} ⭐
                      </span>
                      <button
                        onClick={() => handleBuy(veh.id)}
                        disabled={!canAfford}
                        className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition ${
                          canAfford
                            ? 'bg-[#c8714e] hover:bg-[#b55f3d] text-white shadow-xs cursor-pointer'
                            : 'bg-[#e8dac6] text-[#8c7b6b] cursor-not-allowed'
                        }`}
                      >
                        {canAfford ? 'Buy & Unlock' : 'Need More ⭐'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}

          <div className="text-[11px] font-semibold text-[#5c4838] bg-[#eef5ee] border border-[#d4e5d4] rounded-xl px-3 py-2">
            💡 <strong>Tip:</strong> Walk up to your <strong>🚲 Mint Cruiser Bicycle</strong> beside
            your front walkway and press <strong>[F]</strong> to ride right away! Earn Roleplay
            Stars from Starter Home phases, Jobs, or 4× Industry Shifts to buy your cars here.
          </div>
        </div>
      </div>
    </div>
  );
};
