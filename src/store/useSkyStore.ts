/** Which weather and time of day the town has, and whether they move on by themselves. */
import { create } from 'zustand';
import { DAY_PLAN, FORECAST, type SkyId } from '../engine/downtown/weather';
import { useTileLabStore } from './useTileLabStore';

const KEY = 'hearth_and_beam_town_sky';
interface SkyState { sky: SkyId; autoSky: boolean; autoTime: boolean; setSky: (s: SkyId) => void; setAuto: (what: 'sky' | 'time', on: boolean) => void; setTime: (t: 'day' | 'golden' | 'night') => void; step: (dt: number) => void }
const kept = (() => { try { return JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '{}') as { autoSky?: boolean; autoTime?: boolean; sky?: SkyId }; } catch { return {}; } })();
let at = 0, left = FORECAST[0][1], hour = 0, hourLeft = DAY_PLAN[0][1], mine: string | null = null;
export const useSkyStore = create<SkyState>((set, get) => {
  const keep = () => { try { const { sky, autoSky, autoTime } = get(); globalThis.localStorage?.setItem(KEY, JSON.stringify({ sky, autoSky, autoTime })); } catch { /* private window */ } };
  const time = (t: 'day' | 'golden' | 'night') => { mine = t; useTileLabStore.getState().setLightingPreset(t); };
  return {
    sky: kept.autoSky === false && kept.sky ? kept.sky : 'clear', autoSky: kept.autoSky ?? true, autoTime: kept.autoTime ?? true,
    setSky: (sky) => { set({ sky, autoSky: false }); keep(); },
    setAuto: (what, on) => { set(what === 'sky' ? { autoSky: on } : { autoTime: on }); if (on && what === 'time') { const now = useTileLabStore.getState().lightingPreset; hour = Math.max(0, DAY_PLAN.findIndex((d) => d[0] === now)); hourLeft = DAY_PLAN[hour][1]; mine = now; } keep(); },
    setTime: (t) => { set({ autoTime: false }); time(t); keep(); },
    step: (dt) => {
      const s = get(), now = useTileLabStore.getState().lightingPreset;
      if (s.autoSky && (left -= dt) <= 0) { at = (at + 1) % FORECAST.length; left = FORECAST[at][1]; set({ sky: FORECAST[at][0] }); }
      // Somebody chose a time of day with the button: stay with it.
      if (s.autoTime && mine !== null && mine !== now) { set({ autoTime: false }); return; }
      if (s.autoTime) { mine ??= now; if ((hourLeft -= dt) <= 0) { hour = (hour + 1) % DAY_PLAN.length; hourLeft = DAY_PLAN[hour][1]; time(DAY_PLAN[hour][0]); } }
    },
  };
});
