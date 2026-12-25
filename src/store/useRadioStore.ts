/** The player's songs for each radio station, the radio's volume, and what is on now. Songs stay in this browser. */
import { create } from 'zustand';
import { hmrSingleton } from '../utils/hmrSingleton';
import { deleteCustomAudioBlob, saveCustomAudioBlob } from '../utils/musicIdb';
import { vehicleRadioEngine, type OnAir, type RadioSong, type RadioStationSpec } from '../engine/vehicleRadio';
import { parseAudioFilename } from './useMusicPlayerStore';

const KEY = 'hearth_and_beam_radio_v1';
export const MAX_SONG_MB = 60;
type Id = RadioStationSpec['id'];
interface Saved { songs: Partial<Record<Id, RadioSong[]>>; volume: number }
export interface RadioState extends Saved {
  now: OnAir | null;
  addSongs: (station: Id, files: readonly File[]) => Promise<{ added: number; problems: string[] }>;
  removeSong: (station: Id, id: string) => Promise<void>;
  moveSong: (station: Id, id: string, by: -1 | 1) => void;
  setVolume: (v: number) => void;
}
function load(): Saved {
  try { const p = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved>; return { songs: p.songs ?? {}, volume: typeof p.volume === 'number' ? p.volume : 0.7 }; } catch { return { songs: {}, volume: 0.7 }; }
}
/** Length in seconds, or null when the browser cannot play the file. */
export function songLength(file: Blob): Promise<number | null> {
  if (typeof Audio === 'undefined') return Promise.resolve(null);
  return new Promise((done) => {
    const url = URL.createObjectURL(file), a = new Audio(), end = (n: number | null) => { clearTimeout(late); URL.revokeObjectURL(url); done(n); }, late = setTimeout(() => end(null), 8000);
    a.preload = 'metadata'; a.onloadedmetadata = () => end(Number.isFinite(a.duration) && a.duration > 0 ? a.duration : 180); a.onerror = () => end(null); a.src = url;
  });
}
export const useRadioStore = hmrSingleton('useRadioStore', () => create<RadioState>((set, get) => {
  const keep = () => { try { const { songs, volume } = get(); localStorage.setItem(KEY, JSON.stringify({ songs, volume })); } catch { /* storage full: the list still works until the page closes */ } };
  const start = load();
  vehicleRadioEngine.setVolume(start.volume);
  vehicleRadioEngine.connect((id) => get().songs[id] ?? [], (now) => set({ now }));
  return {
    ...start, now: null,
    addSongs: async (station, files) => {
      const problems: string[] = [], added: RadioSong[] = [];
      for (const f of files) {
        if (f.size > MAX_SONG_MB * 1048576) { problems.push(`${f.name} is over ${MAX_SONG_MB} MB`); continue; }
        const seconds = await songLength(f); if (seconds === null) { problems.push(`${f.name} is not a sound file this browser can play`); continue; }
        const id = `radio-${station}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        if (!(await saveCustomAudioBlob(id, f))) { problems.push(`${f.name} could not be saved, storage may be full`); continue; }
        const { title, artist } = parseAudioFilename(f.name); added.push({ id, title, artist: artist === 'Custom MP3' ? 'Your song' : artist, seconds });
      }
      if (added.length) { set((s) => ({ songs: { ...s.songs, [station]: [...(s.songs[station] ?? []), ...added] } })); keep(); vehicleRadioEngine.refresh(station); }
      return { added: added.length, problems };
    },
    removeSong: async (station, id) => { set((s) => ({ songs: { ...s.songs, [station]: (s.songs[station] ?? []).filter((q) => q.id !== id) } })); keep(); vehicleRadioEngine.refresh(station); await deleteCustomAudioBlob(id); },
    moveSong: (station, id, by) => { const a = [...(get().songs[station] ?? [])], i = a.findIndex((q) => q.id === id), j = i + by; if (i < 0 || j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; set((s) => ({ songs: { ...s.songs, [station]: a } })); keep(); },
    setVolume: (v) => { vehicleRadioEngine.setVolume(v); set({ volume: Math.max(0, Math.min(1, v)) }); keep(); },
  };
}));
