/** Your songs, and what each radio station plays. Files are kept in this browser and go nowhere else. */
import React, { useRef, useState } from 'react';
import { useDowntownStore } from '../../store/useDowntownStore';
import { useMusicPlayerStore } from '../../store/useMusicPlayerStore';
import { MAX_SONG_MB, useRadioStore } from '../../store/useRadioStore';
import { VEHICLE_RADIO_STATIONS, stationList, type RadioStationSpec } from '../../engine/vehicleRadio';
import { pressHeadphones } from '../../engine/musicDirector';
import { Head, btn, card, hud, quiet } from './DowntownHud';

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const STATIONS = VEHICLE_RADIO_STATIONS.filter((s) => s.id !== 'off');
const small = 'rounded-lg bg-[#ebe1ce] px-2 py-1 text-[12px] font-bold text-[#4a3b2c] hover:bg-[#dfd2ba] disabled:opacity-40';

export const MusicPanel: React.FC = () => {
  const close = () => useDowntownStore.getState().setPanel(null), [at, setAt] = useState<RadioStationSpec['id']>('mp3'), [note, setNote] = useState(''), [busy, setBusy] = useState(false), pick = useRef<HTMLInputElement>(null);
  const songs = useRadioStore((s) => s.songs), volume = useRadioStore((s) => s.volume), mp = useMusicPlayerStore(), st = STATIONS.find((s) => s.id === at)!, player = at === 'mp3';
  const own = songs[at] ?? [], town = player ? [] : stationList(at), list = player ? mp.syncedTrackIds.map((id) => mp.library.find((t) => t.id === id)).filter((t) => !!t) : [];
  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true); setNote('Adding songs...');
    const all = [...files];
    if (player) { const n = await mp.addToPlayer(all); setNote(`${n} added to your music player.`); if (n) useDowntownStore.getState().emit('my_station'); }
    else { const r = await useRadioStore.getState().addSongs(at, all); setNote([r.added ? `${r.added} added to ${st.name}.` : '', ...r.problems].filter(Boolean).join(' ')); if (r.added) useDowntownStore.getState().emit('my_station'); }
    setBusy(false); if (pick.current) pick.current.value = '';
  };
  return (
    <div {...hud} role="dialog" aria-label="Music" data-testid="music" className={`${card} fixed inset-x-0 top-[9vh] z-[60] mx-auto flex max-h-[82vh] w-[min(94vw,780px)] flex-col font-sans`}>
      <Head title="Music" sub="Your player, and what each car radio station plays" onClose={close} />
      <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
        <ul className="flex shrink-0 gap-1 overflow-auto border-b border-[#e5dac6] p-3 sm:w-[218px] sm:flex-col sm:border-b-0 sm:border-r">
          {[STATIONS[STATIONS.length - 1], ...STATIONS.slice(0, -1)].map((s) => (
            <li key={s.id}><button type="button" data-station={s.id} aria-pressed={at === s.id} onClick={() => { setAt(s.id); setNote(''); }} className={`w-full whitespace-nowrap rounded-xl px-3 py-2 text-left text-[13px] font-bold ${at === s.id ? 'bg-[#5f8264] text-white' : 'hover:bg-[#ebe1ce]'}`}>
              {s.id === 'mp3' ? 'My music player' : s.genre}<span className={`block text-[11px] font-semibold ${at === s.id ? 'text-white/85' : 'text-[#6d5b47]'}`}>{s.id === 'mp3' ? 'Headphones and car' : `${s.freq}, ${s.name}`}</span>
            </button></li>
          ))}
        </ul>
        <div className="flex min-h-0 flex-1 flex-col p-4">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={btn} disabled={busy} onClick={() => pick.current?.click()}>Add songs</button>
            {player && <button type="button" className={quiet} onClick={() => { close(); pressHeadphones(); }}>{mp.headphonesOn ? 'Headphones off (P)' : 'Headphones on (P)'}</button>}
            <input ref={pick} data-testid="music-files" type="file" multiple accept="audio/*,.mp3,.m4a,.wav,.ogg,.flac" className="hidden" onChange={(e) => void add(e.target.files)} />
            <label className="ml-auto flex items-center gap-2 text-[12px] font-bold">Volume
              <input type="range" min={0} max={1} step={0.05} value={player ? mp.volume : volume} onChange={(e) => (player ? mp.setVolume(+e.target.value) : useRadioStore.getState().setVolume(+e.target.value))} />
            </label>
          </div>
          <p aria-live="polite" className="mt-2 min-h-[18px] text-[12px] font-semibold text-[#6d5b47]">{note || (player ? `MP3, M4A, WAV, OGG or FLAC. Songs stay in this browser.` : `Add ${st.genre} songs, up to ${MAX_SONG_MB} MB each. They play in this order, over and over. Songs stay in this browser.`)}</p>
          <ul className="mt-2 min-h-0 flex-1 space-y-1 overflow-y-auto">
            {player && list.map((t) => (
              <li key={t!.id} className="flex items-center gap-2 rounded-xl bg-white px-3 py-2 text-[13px]"><span className="min-w-0 flex-1 truncate"><b>{t!.title}</b> {t!.artist}</span>
                {mp.isPlaying && mp.currentTrackId === t!.id && <span className="text-[12px] font-bold text-[#4f7254]">Playing</span>}
                {mp.headphonesOn && <button type="button" className={small} onClick={() => void mp.playTrack(t!.id)}>Play</button>}
                {t!.sourceKind === 'uploaded_mp3' && <button type="button" className={small} aria-label={`Remove ${t!.title}`} onClick={() => void mp.deleteCustomTrack(t!.id)}>Remove</button>}</li>
            ))}
            {!player && own.map((t, i) => (
              <li key={t.id} className="flex items-center gap-2 rounded-xl bg-white px-3 py-2 text-[13px]"><span className="w-5 text-right tabular-nums text-[#6d5b47]">{i + 1}</span><span className="min-w-0 flex-1 truncate"><b>{t.title}</b> {t.artist}</span><span className="tabular-nums text-[#6d5b47]">{clock(t.seconds)}</span>
                <button type="button" className={small} disabled={!i} aria-label={`Move ${t.title} up`} onClick={() => useRadioStore.getState().moveSong(at, t.id, -1)}>Up</button><button type="button" className={small} disabled={i === own.length - 1} aria-label={`Move ${t.title} down`} onClick={() => useRadioStore.getState().moveSong(at, t.id, 1)}>Down</button>
                <button type="button" className={small} aria-label={`Remove ${t.title}`} onClick={() => void useRadioStore.getState().removeSong(at, t.id)}>Remove</button></li>
            ))}
            {!player && !own.length && <><li className="px-1 pb-1 text-[12px] font-bold text-[#6d5b47]">Playing the town's own songs until you add yours:</li>{town.map((t) => <li key={t.id} className="flex rounded-xl bg-[#f3ead9] px-3 py-2 text-[13px]"><span className="flex-1"><b>{t.title}</b> {t.artist}</span><span className="tabular-nums text-[#6d5b47]">{clock(t.seconds)}</span></li>)}</>}
          </ul>
        </div>
      </div>
    </div>
  );
};

/** A small line at the bottom left while headphones are on. */
export const NowPlaying: React.FC = () => {
  const on = useMusicPlayerStore((s) => s.headphonesOn), id = useMusicPlayerStore((s) => s.currentTrackId), song = useMusicPlayerStore((s) => s.library.find((t) => t.id === id)), playing = useMusicPlayerStore((s) => s.isPlaying);
  if (!on) return null;
  return (
    <div {...hud} data-testid="now-playing" className={`${card} fixed bottom-4 left-3 z-40 flex max-w-[330px] items-center gap-3 px-4 py-2.5 font-sans`}>
      <span aria-hidden="true" className="h-9 w-9 shrink-0 rounded-lg" style={{ background: song?.accentColor ?? '#5f8264' }} />
      <span className="min-w-0"><span className="block truncate text-[13px] font-extrabold">{song ? song.title : 'No songs yet'}</span><span className="block truncate text-[12px] font-semibold text-[#6d5b47]">{playing ? song?.artist : 'Paused'}. P takes them off, comma and period change song</span></span>
    </div>
  );
};
