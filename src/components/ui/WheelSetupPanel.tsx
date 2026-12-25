/** The wheels page of the dashboard: air in each tyre, wheel tilt and springs, with what each wheel carries right now. */
import React, { useEffect, useState } from 'react';
import { liveVehicleMotion, useInteractiveAssetsStore } from '../../store/useInteractiveAssetsStore';
import { useDowntownStore } from '../../store/useDowntownStore';
import { townCarOf } from '../../engine/vehicleRules';
import { CAMBER_MAX, CAMBER_MIN, PSI_MAX, PSI_MIN, WHEEL_NAMES, doorPsi, factorySetup, suspensionFor, type SpringSet, type WheelSetup } from '../../engine/suspension';

const Step: React.FC<{ label: string; onClick: () => void; off: boolean; children: string }> = ({ label, onClick, off, children }) => (
  <button type="button" aria-label={label} title={label} disabled={off} onClick={onClick} className="h-6 w-6 rounded bg-[#3a3129] text-[12px] font-black text-[#e8dcc8] hover:bg-[#4e4237] disabled:opacity-35">{children}</button>
);
export const WheelSetupPanel: React.FC<{ uid: string; specId: string }> = ({ uid, specId }) => {
  const id = townCarOf(specId), [open, setOpen] = useState(false), [, tick] = useState(0);
  useEffect(() => { if (!open) return; const t = window.setInterval(() => tick((n) => n + 1), 150); return () => window.clearInterval(t); }, [open]);
  if (!id) return null;
  const m = liveVehicleMotion[uid], item = useInteractiveAssetsStore.getState().items.find((i) => i.uid === uid), setup = m?.rig?.setup ?? item?.wheelSetup ?? factorySetup(id);
  const moving = Math.abs(m?.speedFtS ?? 0) > 0.5, want = doorPsi(id), low = setup.psi.some((p) => p < want * 0.75);
  const change = (f: (s: WheelSetup) => void) => {
    f(setup);
    if (item) item.wheelSetup = setup;
    if (m?.rig) m.rig.spec = suspensionFor(id, setup)!;
    tick((n) => n + 1);
    useDowntownStore.getState().emit('wheels');
  };
  const air = (i: number, d: number) => change((s) => { s.psi[i] = Math.max(PSI_MIN, Math.min(PSI_MAX, Math.round(s.psi[i]) + d)); });
  const tilt = (k: 'camberFront' | 'camberRear', d: number) => change((s) => { s[k] = Math.max(CAMBER_MIN, Math.min(CAMBER_MAX, Math.round((s[k] + d) * 2) / 2)); });
  return (
    <div className="flex flex-col gap-1.5">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className={`rounded-lg px-2 py-1 text-[10px] font-extrabold ${low ? 'bg-[#b91c1c] text-white' : 'bg-[#3d342c] text-[#d8ccb6] hover:bg-[#4d4238]'}`}>{low ? 'Low tyre: check the wheels' : 'Wheels: air, tilt, springs'}</button>
      {open && (
        <div className="flex flex-col gap-1.5 rounded-xl border border-[#4a4036] bg-[#1d1916] p-2 text-[10px] font-bold text-[#c5b7a3]">
          <span>{moving ? 'Stop the car to work on the wheels.' : `This car likes ${want} psi in every tyre.`}</span>
          <div className="grid grid-cols-2 gap-1.5">
            {WHEEL_NAMES.map((name, i) => {
              const load = m?.rig ? m.rig.g.load[i] : 0;
              return (
                <div key={name} className="rounded-lg bg-[#2a241f] p-1">
                  <div className="flex justify-between"><span>{name}</span></div>
                  <div className="flex items-center justify-between"><Step label={`${name}: let air out`} off={moving} onClick={() => air(i, -2)}>−</Step><span className={`tabular-nums ${setup.psi[i] < want * 0.75 ? 'text-[#f87171]' : 'text-[#fde68a]'}`}>{Math.round(setup.psi[i])} psi</span><Step label={`${name}: add air`} off={moving} onClick={() => air(i, 2)}>+</Step></div>
                  <div className="mt-1 h-1 overflow-hidden rounded-full bg-[#3a3129]" title={`${Math.round(load)} lb on this wheel`}><div className="h-full bg-[#4ade80]" style={{ width: `${Math.min(100, load / 18)}%` }} /></div>
                </div>
              );
            })}
          </div>
          {(['camberFront', 'camberRear'] as const).map((k) => (
            <div key={k} className="flex items-center justify-between"><span>{k === 'camberFront' ? 'Front wheel tilt' : 'Rear wheel tilt'}</span><span className="flex items-center gap-1"><Step label="Lean the tops in" off={moving} onClick={() => tilt(k, -0.5)}>−</Step><span className="min-w-[38px] text-center tabular-nums text-[#fde68a]">{setup[k].toFixed(1)}°</span><Step label="Lean the tops out" off={moving} onClick={() => tilt(k, 0.5)}>+</Step></span></div>
          ))}
          <div className="flex gap-1">
            {(['comfort', 'standard', 'sport'] as SpringSet[]).map((s) => <button key={s} type="button" disabled={moving} onClick={() => change((q) => { q.springs = s; })} className={`flex-1 rounded px-1 py-1 capitalize ${setup.springs === s ? 'bg-[#76967a] text-white' : 'bg-[#3a3129] text-[#e8dcc8] disabled:opacity-35'}`}>{s}</button>)}
          </div>
          <button type="button" disabled={moving} onClick={() => change((q) => Object.assign(q, factorySetup(id)))} className="rounded bg-[#3a3129] py-1 text-[#e8dcc8] hover:bg-[#4e4237] disabled:opacity-35">Back to factory settings</button>
        </div>
      )}
    </div>
  );
};
