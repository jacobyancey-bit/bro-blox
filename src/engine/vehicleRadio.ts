/**
 * The car radio. Eight stations, one for each kind of music, and the player's own music device as the last choice.
 *
 * Each station plays its list over and over. The list is whatever the player has added for that kind of music; until
 * they add something, the town's own songs for it (engine/composer). A station keeps its own clock like a real one: tune
 * away and back and the song has moved on.
 */
import { TOWN_SONGS, songSeconds, songUrl, type SongSpec, type StyleId } from './composer';
import { worldOut } from './soundBus';
import { loadCustomAudioBlob } from '../utils/musicIdb';

export interface RadioStationSpec { id: 'off' | 'mp3' | StyleId; freq: string; name: string; genre: string }
export const VEHICLE_RADIO_STATIONS: readonly RadioStationSpec[] = [
  { id: 'off', freq: 'OFF', name: 'Radio Off', genre: 'Silent' },
  { id: 'lofi', freq: '88.5 FM', name: 'Cozy Lo-Fi', genre: 'Lo-Fi' },
  { id: 'country', freq: '94.3 FM', name: 'Country Road', genre: 'Country' },
  { id: 'synth', freq: '101.1 FM', name: 'Sunset Synth', genre: 'Electronic' },
  { id: 'rock', freq: '106.7 FM', name: 'Classic Cruise', genre: 'Rock' },
  { id: 'pop', freq: '97.9 FM', name: 'Sunny Side Pop', genre: 'Pop' },
  { id: 'hiphop', freq: '103.5 FM', name: 'Block Party', genre: 'Hip-Hop' },
  { id: 'jazz', freq: '91.7 FM', name: 'Copper Kettle Jazz', genre: 'Jazz' },
  { id: 'classical', freq: '90.1 FM', name: 'Maple Street Classical', genre: 'Classical' },
  { id: 'mp3', freq: 'MUSIC PLAYER', name: 'Your own songs', genre: 'Your player' },
];
export const MP3_SOURCE = VEHICLE_RADIO_STATIONS.length - 1;
export const wrapStation = (i: number): number => ((i % VEHICLE_RADIO_STATIONS.length) + VEHICLE_RADIO_STATIONS.length) % VEHICLE_RADIO_STATIONS.length;
export const getRadioStation = (index: number): RadioStationSpec => VEHICLE_RADIO_STATIONS[wrapStation(index)];

/** A song the player added to a station. The sound itself is kept in the browser's own storage under `id`. */
export interface RadioSong { id: string; title: string; artist: string; seconds: number }
export type OnAir = { id: string; title: string; artist: string; seconds: number; mine?: RadioSong; town?: SongSpec };
/** What a station plays: the player's songs for that kind of music, or the town's when there are none. */
export function stationList(id: RadioStationSpec['id'], mine: readonly RadioSong[] = []): OnAir[] {
  if (id === 'off' || id === 'mp3') return [];
  return mine.length ? mine.map((m) => ({ ...m, mine: m })) : TOWN_SONGS.filter((s) => s.style === id).map((s) => ({ id: s.id, title: s.title, artist: s.artist, seconds: songSeconds(s), town: s }));
}
/** Which song is on, and how far in, at `now` seconds on the station's clock. The list goes round for ever. */
export function onAirAt(list: readonly OnAir[], now: number): { index: number; into: number } | null {
  const total = list.reduce((n, s) => n + Math.max(1, s.seconds), 0); if (!list.length) return null;
  let t = ((now % total) + total) % total;
  for (let i = 0; i < list.length; i++) { const d = Math.max(1, list[i].seconds); if (t < d) return { index: i, into: t }; t -= d; }
  return { index: 0, into: 0 };
}

class VehicleRadioEngine {
  private ctx: AudioContext | null = null;
  private input: GainNode | null = null;
  private out: GainNode | null = null;
  private tone: BiquadFilterNode | null = null;
  private el: HTMLAudioElement | null = null;
  private url: string | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private turn = 0;
  private volume = 0.7;
  private station = 0;
  private lists: (id: RadioStationSpec['id']) => readonly RadioSong[] = () => [];
  private told: (s: OnAir | null) => void = () => {};
  /** How the store tells the radio what has been added, and hears what is on. */
  connect(lists: (id: RadioStationSpec['id']) => readonly RadioSong[], told: (s: OnAir | null) => void): void { this.lists = lists; this.told = told; }

  private ensure(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      const c = (this.ctx = new AC());
      // Four door speakers in a small padded cabin: little below 60 Hz, warm low middle, softer top.
      const cut = c.createBiquadFilter(), warm = c.createBiquadFilter(); this.input = c.createGain(); this.out = c.createGain(); this.tone = c.createBiquadFilter();
      cut.type = 'highpass'; cut.frequency.value = 60; warm.type = 'peaking'; warm.frequency.value = 180; warm.gain.value = 3; this.tone.type = 'lowpass'; this.tone.frequency.value = 12000; this.out.gain.value = this.volume;
      this.input.connect(cut).connect(warm).connect(this.tone).connect(this.out).connect(worldOut(c));
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }
  setVolume(v: number): void { this.volume = Math.max(0, Math.min(1, v)); if (this.out && this.ctx) this.out.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05); }
  /** The hiss between stations. */
  static_(secs = 0.32, loud = 0.09): void {
    const c = this.ensure(); if (!c || !this.out) return;
    const b = c.createBuffer(1, Math.floor(c.sampleRate * secs), c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.sin((Math.PI * i) / d.length);
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = b; f.type = 'bandpass'; f.frequency.setValueAtTime(900, c.currentTime); f.frequency.linearRampToValueAtTime(3200, c.currentTime + secs); g.gain.value = loud; s.connect(f).connect(g).connect(this.out); s.start();
  }
  private silence(): void {
    this.turn++;
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    if (this.el) { this.el.onended = null; this.el.pause(); }
    if (this.url) { URL.revokeObjectURL(this.url); this.url = null; }
  }
  private async play(list: OnAir[], index: number, into: number): Promise<void> {
    const c = this.ensure(), turn = ++this.turn, song = list[index]; if (!c || !this.input || !song) return;
    this.told(song);
    const next = () => { if (turn === this.turn) void this.play(list, (index + 1) % list.length, 0); };
    try {
      const blob = song.mine ? await loadCustomAudioBlob(song.id) : null; if (turn !== this.turn) return;
      if (song.mine && !blob) { this.timer = setTimeout(next, 1500); return; }
      if (!this.el) { this.el = new Audio(); c.createMediaElementSource(this.el).connect(this.input); }
      if (this.url) { URL.revokeObjectURL(this.url); this.url = null; }
      this.el.src = blob ? (this.url = URL.createObjectURL(blob)) : songUrl(song.town!); this.el.onended = next; if (into > 0) this.el.currentTime = into;
      await this.el.play();
    } catch { if (turn === this.turn) this.timer = setTimeout(next, 1500); }
  }
  /** Tune to a station. `mp3` leaves the speakers to the player's own device. */
  start(index: number, withStatic = true): void {
    this.silence(); this.station = wrapStation(index);
    const st = getRadioStation(this.station), list = stationList(st.id, this.lists(st.id));
    if (!list.length) { this.told(null); return; }
    if (withStatic) this.static_();
    const at = onAirAt(list, Date.now() / 1000)!; void this.play(list, at.index, at.into);
  }
  /** The list of the station that is on has changed. */
  refresh(id: RadioStationSpec['id']): void { if (getRadioStation(this.station).id === id) this.start(this.station, false); }
  stop(): void { this.silence(); this.station = 0; this.told(null); }
  isOn(): boolean { return this.station > 0; }
  /** For checks: how loud it is leaving the car's speakers right now (0 to 1). */
  meter(): number { const c = this.ctx; if (!c || !this.out) return 0; this.look ??= (() => { const a = c.createAnalyser(); a.fftSize = 2048; this.out!.connect(a); return a; })(); const d = new Float32Array(2048); this.look.getFloatTimeDomainData(d); return Math.sqrt(d.reduce((n, v) => n + v * v, 0) / d.length); }
  private look: AnalyserNode | null = null;
}
export const vehicleRadioEngine = new VehicleRadioEngine();
