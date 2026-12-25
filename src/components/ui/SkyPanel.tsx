/** Time of day and weather: let them change by themselves, or pick one. */
import React from 'react';
import { useDowntownStore } from '../../store/useDowntownStore';
import { useSkyStore } from '../../store/useSkyStore';
import { useTileLabStore } from '../../store/useTileLabStore';
import { SKIES } from '../../engine/downtown/weather';
import { Head, card, hud } from './DowntownHud';

const pick = (on: boolean) => `rounded-xl px-3 py-2 text-left text-[13px] font-bold ${on ? 'bg-[#5f8264] text-white' : 'bg-[#f3ead9] text-[#4a3b2c] hover:bg-[#e8dcc4]'}`;
const TIMES = [['day', 'Day'], ['golden', 'Evening'], ['night', 'Night']] as const;
export const SkyPanel: React.FC = () => {
  const s = useSkyStore(), time = useTileLabStore((q) => q.lightingPreset);
  return (
    <div {...hud} role="dialog" aria-label="Sky" data-testid="sky" className={`${card} fixed inset-x-0 top-[12vh] z-[60] mx-auto w-[min(94vw,520px)] font-sans`}>
      <Head title="Sky" sub="Time of day and weather" onClose={() => useDowntownStore.getState().setPanel(null)} />
      <div className="space-y-4 p-4">
        <section>
          <label className="mb-2 flex items-center gap-2 text-[13px] font-bold"><input type="checkbox" checked={s.autoTime} onChange={(e) => s.setAuto('time', e.target.checked)} /> The day goes by on its own</label>
          <div className="grid grid-cols-3 gap-2">{TIMES.map(([id, name]) => <button key={id} type="button" aria-pressed={time === id} className={pick(time === id)} onClick={() => s.setTime(id)}>{name}</button>)}</div>
        </section>
        <section>
          <label className="mb-2 flex items-center gap-2 text-[13px] font-bold"><input type="checkbox" checked={s.autoSky} onChange={(e) => s.setAuto('sky', e.target.checked)} /> The weather changes on its own</label>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{SKIES.map((q) => <button key={q.id} type="button" data-sky={q.id} aria-pressed={s.sky === q.id} className={pick(s.sky === q.id)} onClick={() => s.setSky(q.id)}>{q.name}<span className="block text-[11px] font-semibold opacity-85">{q.note}</span></button>)}</div>
        </section>
      </div>
    </div>
  );
};
