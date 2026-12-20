import React, { useEffect, useState } from 'react';
import {
  liveVehicleMotion,
  useInteractiveAssetsStore,
} from '../../store/useInteractiveAssetsStore';
import type { VehicleGear } from '../../engine/vehicleDrive';
import type { VehicleTerrainKind } from '../../engine/vehicleAudio';

interface DashSnapshot {
  mph: number;
  rpm: number;
  gear: VehicleGear;
  braking: boolean;
  reversing: boolean;
  turnSignal: -1 | 0 | 1;
  terrain: VehicleTerrainKind;
}

/**
 * Cozy live vehicle dashboard gauge (bottom-right while driving):
 * Displays real-time MPH, RPM arc, automatic gear (P/R/1-4), turn-signal blinkers,
 * brake indicator, and terrain grip badge.
 */
export const VehicleDashboardHud: React.FC = () => {
  const drivingVehicleUid = useInteractiveAssetsStore((s) => s.drivingVehicleUid);
  const seatbeltOn = useInteractiveAssetsStore((s) =>
    s.drivingVehicleUid ? Boolean(s.items.find((i) => i.uid === s.drivingVehicleUid)?.seatbeltOn) : false
  );
  const [snap, setSnap] = useState<DashSnapshot>({
    mph: 0,
    rpm: 800,
    gear: 'P',
    braking: false,
    reversing: false,
    turnSignal: 0,
    terrain: 'grass',
  });
  const [blink, setBlink] = useState(false);

  useEffect(() => {
    if (!drivingVehicleUid) return;
    const id = window.setInterval(() => {
      const m = liveVehicleMotion[drivingVehicleUid];
      if (!m) return;
      setSnap({
        mph: Math.round(m.mph ?? Math.abs(m.speedFtS) * 0.6818),
        rpm: Math.round(m.rpm ?? 800),
        gear: m.gear ?? 'P',
        braking: Boolean(m.braking),
        reversing: Boolean(m.reversing),
        turnSignal: m.turnSignal ?? 0,
        terrain: m.terrain ?? 'grass',
      });
      setBlink((Date.now() % 500) < 250);
    }, 60);
    return () => window.clearInterval(id);
  }, [drivingVehicleUid]);

  if (!drivingVehicleUid) return null;

  const rpmPct = Math.max(0, Math.min(1, (snap.rpm - 750) / 5600));
  const arcLen = 138;
  const dashOffset = arcLen * (1 - rpmPct);

  return (
    <div
      data-hud="true"
      className="pointer-events-none fixed bottom-24 right-5 z-50 flex flex-col items-center rounded-2xl border border-[#d8ccb6] bg-[#2a241f]/90 px-4 py-2.5 font-sans text-[#f6efe2] shadow-[0_10px_28px_rgba(0,0,0,0.35)] backdrop-blur-md"
    >
      <div className="mb-1 flex w-full items-center justify-between text-[11px] font-black">
        <span className={snap.turnSignal === 1 && blink ? 'text-[#fbbf24]' : 'text-[#5b5248]'}>◀</span>
        <span className="rounded bg-[#3d342c] px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-[#d8ccb6]">
          {snap.terrain}
        </span>
        <span className={snap.turnSignal === -1 && blink ? 'text-[#fbbf24]' : 'text-[#5b5248]'}>▶</span>
      </div>

      <div className="relative flex h-[64px] w-[112px] items-end justify-center">
        <svg viewBox="0 0 120 68" className="absolute inset-0 h-full w-full">
          <path
            d="M 14 60 A 46 46 0 0 1 106 60"
            fill="none"
            stroke="#4a4036"
            strokeWidth="8"
            strokeLinecap="round"
          />
          <path
            d="M 14 60 A 46 46 0 0 1 106 60"
            fill="none"
            stroke={rpmPct > 0.82 ? '#ef4444' : '#76b583'}
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={arcLen}
            strokeDashoffset={dashOffset}
          />
        </svg>
        <div className="z-10 flex flex-col items-center leading-none">
          <span className="text-2xl font-black tabular-nums text-white">{snap.mph}</span>
          <span className="text-[9px] font-bold uppercase tracking-widest text-[#c5b7a3]">MPH</span>
        </div>
      </div>

      <div className="mt-1.5 flex w-full items-center justify-between gap-2 text-[10px] font-extrabold">
        <span className="rounded-md bg-[#76967a] px-2 py-0.5 text-white">
          GEAR {snap.gear}
        </span>
        <span className="tabular-nums text-[#c5b7a3]">{snap.rpm} RPM</span>
        {seatbeltOn && (
          <span className="rounded bg-[#3b82f6]/80 px-1.5 py-0.5 text-[9px] text-white" title="Seatbelt buckled">
            🔒 Belt
          </span>
        )}
        {snap.braking && (
          <span className="rounded bg-[#dc2626] px-1.5 py-0.5 text-[9px] text-white">BRK</span>
        )}
      </div>
    </div>
  );
};
