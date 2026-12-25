/** Moss's service desk: what the car has left, what each job costs, and how far along the work is. */
import React, { useEffect, useState } from 'react';
import { liveVehicleMotion, useInteractiveAssetsStore } from '../../store/useInteractiveAssetsStore';
import { careNow, carBay, useDowntownStore } from '../../store/useDowntownStore';
import { BAYS, GARAGE, SERVICES, garage, isFlat, needOf, priceOf, stepNow, type Need, type ServiceId } from '../../engine/downtown/garage';
import { WHEEL_NAMES, doorPsi, factorySetup } from '../../engine/suspension';
import { downtownRuntime } from '../canvas/DowntownWorld';
import { Head, btn, card, hud } from './DowntownHud';

const TAG: Record<Need, [string, string]> = { now: ['Needs it now', 'bg-[#a63f33] text-white'], soon: ['Soon', 'bg-[#e9c46a] text-[#4a3b2c]'], good: ['Still good', 'bg-[#dcebdd] text-[#35503a]'] };
const Gauge: React.FC<{ name: string; v: number; word?: string }> = ({ name, v, word }) => (
  <div><div className="flex justify-between text-[12px] font-bold"><span>{name}</span><span className="tabular-nums">{word ?? `${Math.round(v * 100)}%`}</span></div>
    <div className="mt-0.5 h-2 overflow-hidden rounded-full bg-[#e6dbc6]"><div className="h-full" style={{ width: `${Math.max(3, v * 100)}%`, background: v < 0.2 ? '#a63f33' : v < 0.45 ? '#d9a02a' : '#5f8264' }} /></div></div>
);
export const GaragePanel: React.FC = () => {
  const s = useDowntownStore(), [picked, setPicked] = useState<ServiceId[]>([]), [, tick] = useState(0);
  useEffect(() => { const t = window.setInterval(() => tick((n) => n + 1), 200); return () => window.clearInterval(t); }, []);
  const care = careNow(), item = useInteractiveAssetsStore.getState().items.find((i) => i.uid === 'town-car'), setup = liveVehicleMotion['town-car']?.rig?.setup ?? item?.wheelSetup ?? factorySetup(s.car);
  const bay = carBay(), job = garage.job, step = stepNow(), want = doorPsi(s.car), damage = downtownRuntime.sim?.repairs.car.damage ?? 0, close = () => s.setPanel(null);
  const here = SERVICES.filter((q) => !bay || q.bay === 'any' || q.bay === bay), toggle = (id: ServiceId) => setPicked((p) => (p.includes(id) ? p.filter((q) => q !== id) : [...p.filter((q) => !(id === 'works' && ['oil', 'fluids', 'wipers'].includes(q)) && !(['oil', 'fluids', 'wipers'].includes(id) && q === 'works') && !(id === 'tyres' && /^tyre\d/.test(q)) && !(/^tyre\d/.test(id) && q === 'tyres')), id])), chosen = picked.filter((id) => here.some((q) => q.id === id)), cost = priceOf(chosen);
  return (
    <div {...hud} role="dialog" aria-label="Service desk" data-testid="garage-desk" className={`${card} fixed inset-x-0 top-[8vh] z-[60] mx-auto flex max-h-[84vh] w-[min(94vw,560px)] flex-col font-sans`}>
      <Head title={GARAGE.name} sub={`Your car is ${bay ? `in the ${BAYS[bay].name.toLowerCase()}` : 'not in a bay yet'}`} onClose={close} />
      {job && step ? (
        <div className="p-5">
          <div className="text-[16px] font-extrabold">{step.say}</div>
          <div className="mt-3 h-3 overflow-hidden rounded-full bg-[#e6dbc6]"><div className="h-full bg-[#5f8264]" style={{ width: `${(100 * job.i) / job.steps.length}%` }} /></div>
          <p className="mt-2 text-[13px] font-semibold text-[#5b4a39]">Step {job.i + 1} of {job.steps.length}. You can walk around while Moss works.</p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-x-5 gap-y-2 border-b border-[#e5dac6] px-5 py-3">
            <Gauge name="Oil" v={care.oil} /><Gauge name="Wiper blades" v={care.blades} /><Gauge name="Coolant" v={care.coolant} /><Gauge name="Brake fluid" v={care.brake} /><Gauge name="Washer fluid" v={care.washer} /><Gauge name="Body" v={1 - Math.min(1, damage)} />
            {WHEEL_NAMES.map((n, i) => <Gauge key={n} name={`${n} tyre`} v={isFlat(setup.psi[i], want) ? 0 : care.tread[i]} word={isFlat(setup.psi[i], want) ? 'Flat' : `${Math.round(care.tread[i] * 100)}%, ${Math.round(setup.psi[i])} psi`} />)}
          </div>
          <div className="overflow-y-auto px-5 py-3">
            {!bay && <p className="mb-2 rounded-xl bg-[#f3ead9] px-3 py-2 text-[13px] font-bold">Park straight in a bay and get out. Left bay: tyres and dents. Right bay: oil, fluids and wipers.</p>}
            <ul className="space-y-1.5">{here.map((q) => { const n = needOf(q.id, care, setup, damage, s.car), on = chosen.includes(q.id); return (
              <li key={q.id}><button type="button" data-service={q.id} aria-pressed={on} disabled={!bay} onClick={() => toggle(q.id)} className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left ${on ? 'border-[#5f8264] bg-[#e4efe5]' : 'border-[#e3d8c3] bg-white hover:bg-[#fbf5e9]'} disabled:cursor-default`}>
                <span className="flex-1"><span className="block text-[14px] font-extrabold">{q.name}</span><span className="block text-[12px] text-[#5b4a39]">{q.what}</span></span>
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${TAG[n][1]}`}>{TAG[n][0]}</span><span className="w-[72px] text-right text-[14px] font-extrabold tabular-nums">{q.price ? `${q.price} coins` : 'Free'}</span></button></li>); })}</ul>
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-[#e5dac6] px-5 py-3">
            <span className="text-[14px] font-bold">{chosen.length ? `${cost} of your ${s.coins} coins` : 'Pick what you want done'}</span>
            <button type="button" data-testid="garage-start" className={btn} disabled={!bay || !chosen.length || cost > s.coins} onClick={() => { if (s.service(chosen)) setPicked([]); }}>Start the work</button>
          </div>
        </>
      )}
    </div>
  );
};
