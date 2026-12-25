import React, { useEffect, useState } from 'react';
import {
  liveVehicleMotion,
  useInteractiveAssetsStore,
} from '../../store/useInteractiveAssetsStore';
import type { VehicleGear } from '../../engine/vehicleDrive';
import type { VehicleTerrainKind } from '../../engine/vehicleAudio';
import { WheelSetupPanel } from './WheelSetupPanel';
import { useRadioStore } from '../../store/useRadioStore';
import { getRadioStation } from '../../engine/vehicleRadio';

interface DashSnapshot {
  mph: number;
  rpm: number;
  gear: VehicleGear;
  braking: boolean;
  reversing: boolean;
  turnSignal: -1 | 0 | 1;
  terrain: VehicleTerrainKind;
  fuelPct: number;
}

/**
 * Cozy live vehicle dashboard cluster (bottom-right while driving):
 * - True analog-needle Speedometer (0–60 MPH) + digital readout
 * - Live Fuel Gauge (E -> F) that actually burns gas + Refuel button near Gas Station / Gas Can
 * - Interactive Car Radio tuner (change FM stations via buttons or R key)
 * - Quick Accessory / Truck Bed Lights (K / B) & Seatbelt / Gear / Blinker indicators
 */
export const VehicleDashboardHud: React.FC = () => {
  const drivingVehicleUid = useInteractiveAssetsStore((s) => s.drivingVehicleUid);
  const items = useInteractiveAssetsStore((s) => s.items);
  const veh = drivingVehicleUid ? items.find((i) => i.uid === drivingVehicleUid) : undefined;
  const seatbeltOn = Boolean(veh?.seatbeltOn);
  const accessoryLightsOn = Boolean(veh?.accessoryLightsOn);
  const bedLightOn = Boolean(veh?.bedLightOn);
  const dashBrightness = veh?.dashBrightness ?? 1.0;
  const radioStationIndex = veh?.radioStationIndex ?? 0;
  const station = getRadioStation(radioStationIndex);
  const onAir = useRadioStore((s) => s.now);
  const hasTruckBed =
    veh?.specId === 'base_chassis_truck' ||
    Boolean(veh?.assembly?.slots?.Socket_Bed?.includes('bed'));

  const nearPump = veh
    ? items.some(
        (it) =>
          it.specId === 'prop_gas_pump' &&
          Math.hypot(it.position[0] - veh.position[0], it.position[2] - veh.position[2]) <= 16
      )
    : false;
  const nearCan = veh
    ? items.some(
        (it) =>
          it.specId === 'prop_gas_can' &&
          Math.hypot(it.position[0] - veh.position[0], it.position[2] - veh.position[2]) <= 12
      )
    : false;

  const [snap, setSnap] = useState<DashSnapshot>({
    mph: 0,
    rpm: 800,
    gear: 'P',
    braking: false,
    reversing: false,
    turnSignal: 0,
    terrain: 'grass',
    fuelPct: 100,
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
        fuelPct: Math.max(0, Math.min(100, m.fuelPct ?? 100)),
      });
      setBlink((Date.now() % 500) < 250);
    }, 60);
    return () => window.clearInterval(id);
  }, [drivingVehicleUid]);

  if (!drivingVehicleUid || !veh) return null;

  // True analog speedometer needle: 0 MPH -> -125 deg, 60 MPH -> +125 deg
  const speedFrac = Math.max(0, Math.min(1, snap.mph / 60));
  const needleDeg = -125 + speedFrac * 250;
  const fuelPctRound = Math.round(snap.fuelPct);
  const lowFuel = fuelPctRound <= 18;
  const outOfGas = fuelPctRound <= 0;

  return (
    <div
      data-hud="true"
      className="pointer-events-auto fixed bottom-24 right-5 z-50 flex w-[238px] flex-col gap-2 rounded-2xl border border-[#d8ccb6] bg-[#2a241f]/92 px-3.5 py-2.5 font-sans text-[#f6efe2] shadow-[0_12px_30px_rgba(0,0,0,0.42)] backdrop-blur-md"
    >
      {/* Top row: Turn signals + Terrain + Seatbelt */}
      <div className="flex w-full items-center justify-between text-[11px] font-black">
        <span className={snap.turnSignal === 1 && blink ? 'text-[#fbbf24]' : 'text-[#5b5248]'}>◀</span>
        <div className="flex items-center gap-1.5">
          <span className="rounded bg-[#3d342c] px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-[#d8ccb6]">
            {snap.terrain}
          </span>
          {seatbeltOn && (
            <span className="rounded bg-[#3b82f6]/80 px-1.5 py-0.5 text-[9px] text-white" title="Seatbelt buckled">
              🔒 Belt
            </span>
          )}
          {snap.braking && (
            <span className="rounded bg-[#dc2626] px-1.5 py-0.5 text-[9px] text-white">BRK</span>
          )}
        </div>
        <span className={snap.turnSignal === -1 && blink ? 'text-[#fbbf24]' : 'text-[#5b5248]'}>▶</span>
      </div>

      {/* Main Cluster: True Analog Speedometer + Live Fuel Gauge */}
      <div className="flex items-center justify-between gap-2">
        {/* True Analog Speedometer Dial */}
        <div className="relative flex h-[86px] w-[112px] items-center justify-center">
          <svg viewBox="0 0 120 96" className="h-full w-full">
            {/* Dial outer ring */}
            <circle cx="60" cy="56" r="46" fill="#1d1916" stroke="#5b5045" strokeWidth="2.5" />
            {/* Speedometer tick marks (0, 15, 30, 45, 60 MPH) */}
            {[0, 15, 30, 45, 60].map((v) => {
              const ang = ((-125 + (v / 60) * 250 - 90) * Math.PI) / 180;
              const x1 = 60 + Math.cos(ang) * 35;
              const y1 = 56 + Math.sin(ang) * 35;
              const x2 = 60 + Math.cos(ang) * 42;
              const y2 = 56 + Math.sin(ang) * 42;
              return (
                <line
                  key={v}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={v >= 45 ? '#f87171' : '#d8ccb6'}
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
              );
            })}
            {/* Live rotating speedometer needle */}
            <g transform={`rotate(${needleDeg} 60 56)`}>
              <line
                x1="60"
                y1="56"
                x2="60"
                y2="18"
                stroke="#f97316"
                strokeWidth="2.8"
                strokeLinecap="round"
              />
            </g>
            <circle cx="60" cy="56" r="5" fill="#e5d8c5" />
          </svg>
          <div className="pointer-events-none absolute bottom-1.5 flex flex-col items-center leading-none">
            <span className="text-lg font-black tabular-nums text-white">{snap.mph}</span>
            <span className="text-[8px] font-bold uppercase tracking-widest text-[#c5b7a3]">MPH</span>
          </div>
        </div>

        {/* Right column: Gear/RPM + True Fuel Gauge */}
        <div className="flex flex-1 flex-col gap-1.5">
          <div className="flex items-center justify-between text-[10px] font-extrabold">
            <span className="rounded-md bg-[#76967a] px-2 py-0.5 text-white">G {snap.gear}</span>
            <span className="tabular-nums text-[#c5b7a3]">{snap.rpm} RPM</span>
          </div>

          {/* Fuel Gauge */}
          <div className="rounded-xl border border-[#4a4036] bg-[#1d1916] px-2 py-1.5">
            <div className="mb-1 flex items-center justify-between text-[9px] font-black">
              <span className={lowFuel && blink ? 'text-[#ef4444]' : 'text-[#c5b7a3]'}>
                ⛽ {outOfGas ? 'EMPTY' : 'FUEL'}
              </span>
              <span className={`tabular-nums ${lowFuel ? 'text-[#f87171]' : 'text-[#86efac]'}`}>
                {fuelPctRound}%
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[#3a3129]">
              <div
                className="h-full rounded-full transition-all duration-150"
                style={{
                  width: `${fuelPctRound}%`,
                  backgroundColor: lowFuel ? '#ef4444' : fuelPctRound < 45 ? '#f59e0b' : '#4ade80',
                }}
              />
            </div>
            <div className="mt-0.5 flex justify-between text-[8px] font-bold text-[#8c7e6e]">
              <span>E</span>
              <span>½</span>
              <span>F</span>
            </div>
          </div>

          {(nearPump || nearCan) && fuelPctRound < 99 && (
            <button
              type="button"
              onClick={() =>
                useInteractiveAssetsStore
                  .getState()
                  .refuelVehicle(drivingVehicleUid, nearPump ? 'gas_pump' : 'gas_can')
              }
              className="rounded-lg bg-[#d97706] px-2 py-1 text-[10px] font-black text-white shadow hover:bg-[#b45309]"
            >
              ⛽ {nearPump ? 'Fill at Pump (G)' : 'Pour Gas Can (G)'}
            </button>
          )}
        </div>
      </div>

      {/* Car Radio Tuner Strip */}
      <div className="flex items-center justify-between gap-1.5 rounded-xl border border-[#4a4036] bg-[#1d1916] px-2 py-1.5">
        <button
          type="button"
          onClick={() => useInteractiveAssetsStore.getState().cycleVehicleRadioStation(drivingVehicleUid, -1)}
          className="rounded bg-[#3a3129] px-1.5 py-0.5 text-[10px] font-black text-[#e8dcc8] hover:bg-[#4e4237]"
          title="Previous Radio Station"
        >
          ◀
        </button>
        <div className="flex min-w-0 flex-1 flex-col items-center leading-tight">
          <span className="text-[10px] font-black tracking-wide text-[#38bdf8]">
            📻 {station.freq}
          </span>
          <span className="max-w-full truncate text-[9px] font-bold text-[#c5b7a3]">{station.name}</span>
          {onAir && <span className="max-w-full truncate text-[9px] font-semibold text-[#f6efe2]" data-testid="radio-now">{onAir.title}, {onAir.artist}</span>}
        </div>
        <button
          type="button"
          onClick={() => useInteractiveAssetsStore.getState().cycleVehicleRadioStation(drivingVehicleUid, 1)}
          className="rounded bg-[#3a3129] px-1.5 py-0.5 text-[10px] font-black text-[#e8dcc8] hover:bg-[#4e4237]"
          title="Next Radio Station (R)"
        >
          ▶
        </button>
      </div>

      {/* Quick Accessory, Truck Bed Light & Custom Ignition Key Toggles */}
      <div className="flex items-center justify-between gap-1.5 text-[10px] font-extrabold">
        <button
          type="button"
          onClick={() => useInteractiveAssetsStore.getState().toggleVehicleAccessoryLights(drivingVehicleUid)}
          className={`flex-1 rounded-lg px-2 py-1 transition ${
            accessoryLightsOn
              ? 'bg-[#f59e0b] text-[#1d1916]'
              : 'bg-[#3d342c] text-[#d8ccb6] hover:bg-[#4d4238]'
          }`}
          title="Toggle Accessory Lights (K)"
        >
          ✨ Acc (K)
        </button>
        {hasTruckBed && (
          <button
            type="button"
            onClick={() => useInteractiveAssetsStore.getState().toggleVehicleBedLight(drivingVehicleUid)}
            className={`flex-1 rounded-lg px-2 py-1 transition ${
              bedLightOn
                ? 'bg-[#fde68a] text-[#1d1916]'
                : 'bg-[#3d342c] text-[#d8ccb6] hover:bg-[#4d4238]'
            }`}
            title="Toggle Truck Bed Work Light (B)"
          >
            🔦 Bed (B)
          </button>
        )}
        <button
          type="button"
          onClick={() => useInteractiveAssetsStore.getState().cycleVehicleIgnitionKeyStyle(drivingVehicleUid)}
          className="rounded-lg bg-[#3d342c] px-2 py-1 text-[#fde68a] transition hover:bg-[#4d4238]"
          title="Customize Ignition Key & Keychain"
        >
          🔑 Key
        </button>
      </div>

      <WheelSetupPanel uid={drivingVehicleUid} specId={veh.specId} />

      {/* Dash, Radio & Accessory Light Brightness Dimmer */}
      <div className="flex items-center justify-between gap-1.5 rounded-xl border border-[#4a4036] bg-[#1d1916] px-2 py-1 text-[10px] font-extrabold">
        <span className="text-[#c5b7a3]">☀ Dash / Acc</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => useInteractiveAssetsStore.getState().adjustVehicleDashBrightness(drivingVehicleUid, -0.15)}
            className="rounded bg-[#3a3129] px-1.5 py-0.5 text-[#e8dcc8] hover:bg-[#4e4237]"
            title="Dim Dash, Radio & Accessory Lights"
          >
            −
          </button>
          <span className="min-w-[34px] text-center font-mono text-[#fde68a]">
            {Math.round(dashBrightness * 100)}%
          </span>
          <button
            type="button"
            onClick={() => useInteractiveAssetsStore.getState().adjustVehicleDashBrightness(drivingVehicleUid, 0.15)}
            className="rounded bg-[#3a3129] px-1.5 py-0.5 text-[#e8dcc8] hover:bg-[#4e4237]"
            title="Brighten Dash, Radio & Accessory Lights"
          >
            +
          </button>
        </div>
      </div>
    </div>
  );
};
