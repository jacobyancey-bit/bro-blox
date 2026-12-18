import React, { useEffect, useRef, useState } from 'react';
import {
  Car,
  Check,
  Disc3,
  FolderSearch,
  Headphones,
  Laptop,
  Lock,
  Pause,
  Pencil,
  Play,
  Plug,
  SkipBack,
  SkipForward,
  Trash2,
  Upload,
  Usb,
  Volume2,
  X,
} from 'lucide-react';
import {
  MP3_CAPACITY_MB,
  useMusicPlayerStore,
  type MusicTrack,
} from '../../store/useMusicPlayerStore';
import { useGameStore } from '../../store/useGameStore';
import { useLifeStore } from '../../store/useLifeStore';

/**
 * Dual-Mode Music Interface:
 *  1. Pocket MP3 Player (Shortcut: P) — tactile retro pocket player with Headphones / Car Stereo spatial badge
 *  2. HearthSync PC Studio — plug in USB, unlock songs by working/Stars, scan `public/music/` backend MP3s,
 *     import local `.mp3` files, edit Title/Artist/Album metadata, and transfer onto the 64 MB Pocket MP3 Player!
 */
export const Mp3PlayerUI: React.FC = () => {
  const pocketOpen = useMusicPlayerStore((s) => s.pocketOpen);
  const pcStudioOpen = useMusicPlayerStore((s) => s.pcStudioOpen);
  const usbConnected = useMusicPlayerStore((s) => s.usbConnected);
  const transferringTrackId = useMusicPlayerStore((s) => s.transferringTrackId);
  const transferProgress = useMusicPlayerStore((s) => s.transferProgress);

  const library = useMusicPlayerStore((s) => s.library);
  const syncedTrackIds = useMusicPlayerStore((s) => s.syncedTrackIds);
  const workShiftsCompleted = useMusicPlayerStore((s) => s.workShiftsCompleted);
  const isPlaying = useMusicPlayerStore((s) => s.isPlaying);
  const currentTrackId = useMusicPlayerStore((s) => s.currentTrackId);
  const volume = useMusicPlayerStore((s) => s.volume);
  const spatialMode = useMusicPlayerStore((s) => s.spatialMode);
  const leaveCarStereoOn = useMusicPlayerStore((s) => s.leaveCarStereoOn);

  const setPocketOpen = useMusicPlayerStore((s) => s.setPocketOpen);
  const setPcStudioOpen = useMusicPlayerStore((s) => s.setPcStudioOpen);
  const connectUsb = useMusicPlayerStore((s) => s.connectUsb);
  const ejectUsb = useMusicPlayerStore((s) => s.ejectUsb);
  const unlockTrackWithStars = useMusicPlayerStore((s) => s.unlockTrackWithStars);
  const editTrackMetadata = useMusicPlayerStore((s) => s.editTrackMetadata);
  const transferTrackToMp3 = useMusicPlayerStore((s) => s.transferTrackToMp3);
  const removeTrackFromMp3 = useMusicPlayerStore((s) => s.removeTrackFromMp3);
  const scanBackendMusicFolder = useMusicPlayerStore((s) => s.scanBackendMusicFolder);
  const importLocalMp3File = useMusicPlayerStore((s) => s.importLocalMp3File);
  const deleteCustomTrack = useMusicPlayerStore((s) => s.deleteCustomTrack);
  const playTrack = useMusicPlayerStore((s) => s.playTrack);
  const togglePlay = useMusicPlayerStore((s) => s.togglePlay);
  const nextTrack = useMusicPlayerStore((s) => s.nextTrack);
  const prevTrack = useMusicPlayerStore((s) => s.prevTrack);
  const setVolume = useMusicPlayerStore((s) => s.setVolume);
  const setLeaveCarStereoOn = useMusicPlayerStore((s) => s.setLeaveCarStereoOn);
  const getUsedStorageMb = useMusicPlayerStore((s) => s.getUsedStorageMb);

  const stars = useGameStore((s) => s.roleplayCoins);
  const creative = useLifeStore((s) => s.creative);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftArtist, setDraftArtist] = useState('');
  const [draftAlbum, setDraftAlbum] = useState('');

  // Global shortcut: P toggles Pocket MP3 Player; Esc closes modals
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if ((e.key === 'p' || e.key === 'P') && !e.ctrlKey && !e.altKey && !e.metaKey) {
        e.preventDefault();
        setPocketOpen(!useMusicPlayerStore.getState().pocketOpen);
      } else if (e.key === 'Escape') {
        if (useMusicPlayerStore.getState().pcStudioOpen) setPcStudioOpen(false);
        else if (useMusicPlayerStore.getState().pocketOpen) setPocketOpen(false);
      }
    };
    const onTogglePocket = () => setPocketOpen(!useMusicPlayerStore.getState().pocketOpen);
    const onOpenPc = () => setPcStudioOpen(true);

    window.addEventListener('keydown', onKey);
    window.addEventListener('hb:toggle-mp3-pocket', onTogglePocket);
    window.addEventListener('hb:open-hearthsync-pc', onOpenPc);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('hb:toggle-mp3-pocket', onTogglePocket);
      window.removeEventListener('hb:open-hearthsync-pc', onOpenPc);
    };
  }, [setPocketOpen, setPcStudioOpen]);

  const syncedTracks = syncedTrackIds
    .map((id) => library.find((t) => t.id === id))
    .filter((t): t is MusicTrack => !!t);
  const currentTrack =
    syncedTracks.find((t) => t.id === currentTrackId) ?? syncedTracks[0] ?? null;

  const usedMb = getUsedStorageMb();
  const usedPct = Math.min(100, (usedMb / MP3_CAPACITY_MB) * 100);

  const beginEdit = (t: MusicTrack) => {
    setEditingId(t.id);
    setDraftTitle(t.title);
    setDraftArtist(t.artist);
    setDraftAlbum(t.album);
  };

  const commitEdit = (id: string) => {
    editTrackMetadata(id, { title: draftTitle, artist: draftArtist, album: draftAlbum });
    setEditingId(null);
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    for (const file of Array.from(files)) {
      const res = await importLocalMp3File(file);
      useGameStore.getState().showToast(res.message);
    }
    e.target.value = '';
  };

  const spatialBadge =
    spatialMode === 'car_inside'
      ? { icon: <Car className="w-3.5 h-3.5" />, label: 'Car Stereo Aux (Cabin Spatial)', cls: 'bg-sky-100 text-sky-800' }
      : spatialMode === 'car_exterior'
      ? { icon: <Car className="w-3.5 h-3.5" />, label: 'Parked Car 3D Spatial Audio', cls: 'bg-amber-100 text-amber-800' }
      : { icon: <Headphones className="w-3.5 h-3.5" />, label: 'Pocket Headphones (Stereo)', cls: 'bg-emerald-100 text-emerald-800' };

  return (
    <>
      {/* 1. POCKET MP3 PLAYER MINI-DEVICE */}
      {pocketOpen && !pcStudioOpen && (
        <div
          data-hud="true"
          className="fixed bottom-14 right-4 z-40 w-[308px] rounded-[28px] bg-gradient-to-b from-[#f7efe2] to-[#eadcc8] border-2 border-[#d4bfa3] shadow-2xl p-3.5 select-none"
        >
          {/* Top hardware strip */}
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-1.5 text-xs font-black text-[#3c2f2f]">
              <Disc3 className={`w-4 h-4 text-[#5c7c66] ${isPlaying ? 'animate-spin' : ''}`} />
              <span>HearthPod Pocket MP3</span>
            </div>
            <button
              type="button"
              onClick={() => setPocketOpen(false)}
              className="p-1 rounded-full hover:bg-[#dccab0] text-[#5c4838] cursor-pointer"
              title="Put back in pocket (P / Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Backlit LCD Screen */}
          <div className="rounded-2xl bg-[#1f2c27] border-2 border-[#344941] p-3 text-[#d8f3dc] shadow-inner">
            <div className="flex items-center justify-between text-[10px] font-bold text-[#95d5b2] mb-1.5">
              <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-extrabold ${spatialBadge.cls}`}>
                {spatialBadge.icon}
                {spatialBadge.label}
              </span>
              <span>{syncedTracks.length} tracks</span>
            </div>

            {currentTrack ? (
              <div>
                <div className="font-bold text-sm text-white truncate">{currentTrack.title}</div>
                <div className="text-[11px] text-[#b7e4c7] truncate">
                  {currentTrack.artist} · {currentTrack.album}
                </div>
                {/* Animated cozy EQ bars */}
                <div className="flex items-end gap-1 h-4 mt-2">
                  {[0.6, 1, 0.45, 0.85, 0.7, 0.95, 0.5, 0.8, 0.65, 0.9, 0.4, 0.75].map((h, i) => (
                    <div
                      key={i}
                      className={`flex-1 rounded-t-xs transition-all duration-150 ${
                        isPlaying ? 'bg-[#74c69d] animate-pulse' : 'bg-[#40916c]/40'
                      }`}
                      style={{
                        height: isPlaying ? `${Math.round(h * 100)}%` : '22%',
                        animationDelay: `${i * 75}ms`,
                      }}
                    />
                  ))}
                </div>
              </div>
            ) : (
              <div className="text-xs text-[#b7e4c7] py-2 text-center">
                No songs synced yet — plug into PC!
              </div>
            )}
          </div>

          {/* Tactile Click-Wheel Controls */}
          <div className="flex items-center justify-center gap-3 my-3">
            <button
              type="button"
              onClick={() => void prevTrack()}
              className="w-9 h-9 rounded-full bg-white border border-[#d6c3a8] hover:bg-[#f4ebde] flex items-center justify-center text-[#3c2f2f] shadow-xs cursor-pointer"
              title="Previous Track"
            >
              <SkipBack className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => void togglePlay()}
              className="w-12 h-12 rounded-full bg-[#5c7c66] hover:bg-[#4a6753] text-white flex items-center justify-center shadow-md cursor-pointer"
              title={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 ml-0.5" />}
            </button>
            <button
              type="button"
              onClick={() => void nextTrack()}
              className="w-9 h-9 rounded-full bg-white border border-[#d6c3a8] hover:bg-[#f4ebde] flex items-center justify-center text-[#3c2f2f] shadow-xs cursor-pointer"
              title="Next Track"
            >
              <SkipForward className="w-4 h-4" />
            </button>
          </div>

          {/* Volume + Car Stereo Outside Toggle */}
          <div className="flex items-center gap-2 px-1 mb-2">
            <Volume2 className="w-3.5 h-3.5 text-[#5c4838] shrink-0" />
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={volume}
              onChange={(e) => setVolume(parseFloat(e.target.value))}
              className="w-full accent-[#5c7c66] cursor-pointer"
            />
          </div>

          <label className="flex items-center justify-between text-[10.5px] font-bold text-[#5c4838] px-1 mb-2 cursor-pointer">
            <span>🚗 Keep Car Stereo Playing Outside (3D)</span>
            <input
              type="checkbox"
              checked={leaveCarStereoOn}
              onChange={(e) => setLeaveCarStereoOn(e.target.checked)}
              className="accent-[#5c7c66]"
            />
          </label>

          {/* Synced Track List on Device */}
          <div className="max-h-32 overflow-y-auto space-y-1 mb-2.5 pr-0.5">
            {syncedTracks.map((t) => {
              const active = currentTrack?.id === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => void playTrack(t.id)}
                  className={`w-full text-left px-2.5 py-1.5 rounded-xl text-[11px] flex items-center justify-between gap-2 cursor-pointer transition ${
                    active
                      ? 'bg-[#5c7c66] text-white font-bold'
                      : 'bg-white/75 hover:bg-white text-[#3c2f2f] font-semibold'
                  }`}
                >
                  <span className="truncate">{t.title}</span>
                  <span className={`text-[9.5px] truncate max-w-[95px] ${active ? 'text-emerald-100' : 'text-[#7a6352]'}`}>
                    {t.artist}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Plug into Computer Button */}
          <button
            type="button"
            onClick={() => {
              setPocketOpen(false);
              setPcStudioOpen(true);
            }}
            className="w-full py-2 rounded-2xl bg-[#3c2f2f] hover:bg-[#2a2020] text-[#fffaf2] text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
          >
            <Laptop className="w-3.5 h-3.5" />
            <span>Plug into Computer (HearthSync PC)</span>
          </button>
        </div>
      )}

      {/* 2. HEARTHSYNC PC STUDIO MODAL (REAL-LIFE USB PLUG-IN, UNLOCK, METADATA EDIT & TRANSFER) */}
      {pcStudioOpen && (
        <div
          data-hud="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setPcStudioOpen(false);
          }}
        >
          <div className="bg-[#fffaf2] border-2 border-[#d8c4aa] rounded-3xl shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
            {/* PC Window Header */}
            <div className="flex items-center justify-between px-5 py-3.5 bg-[#2a3330] text-white">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-[#5c7c66] flex items-center justify-center">
                  <Laptop className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-display font-bold text-base">
                    HearthSync PC — Music Library & MP3 Transfer Studio
                  </h2>
                  <p className="text-[11px] text-emerald-200 font-semibold">
                    Work Shifts Completed: {workShiftsCompleted} · ⭐ {stars} Stars · Drop real `.mp3` files into{' '}
                    <code className="bg-black/30 px-1 rounded">public/music/</code> or import below!
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPcStudioOpen(false)}
                className="p-2 rounded-xl hover:bg-white/15 cursor-pointer"
                title="Close (Esc)"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body: Left = PC Library, Right = Pocket MP3 USB Dock */}
            <div className="grid grid-cols-1 md:grid-cols-12 flex-1 min-h-0 overflow-hidden">
              {/* LEFT: PC MUSIC LIBRARY */}
              <div className="md:col-span-7 p-4 overflow-y-auto border-b md:border-b-0 md:border-r border-[#e9dcc9] space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-[#7a6352]">
                    PC Music Library ({library.length} Songs)
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        const added = await scanBackendMusicFolder();
                        useGameStore.getState().showToast(
                          added > 0
                            ? `📂 Found ${added} new backend MP3 track(s) in public/music/!`
                            : '📂 Scanned public/music/ — drop .mp3 files there to add more!'
                        );
                      }}
                      className="px-2.5 py-1.5 rounded-xl bg-[#f3eadc] hover:bg-[#e5d5c0] text-[11px] font-bold text-[#3c2f2f] flex items-center gap-1 cursor-pointer"
                    >
                      <FolderSearch className="w-3.5 h-3.5" /> Scan Backend Folder
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-2.5 py-1.5 rounded-xl bg-[#5c7c66] hover:bg-[#4a6753] text-[11px] font-bold text-white flex items-center gap-1 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" /> Import .MP3
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".mp3,.wav,.ogg,.m4a,audio/*"
                      multiple
                      className="hidden"
                      onChange={handleFileImport}
                    />
                  </div>
                </div>

                {/* Live Transfer Progress Banner */}
                {transferringTrackId && (
                  <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-300 space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-bold text-emerald-900">
                      <span>⚡ Transferring over USB 2.0 to HearthPod MP3...</span>
                      <span>{transferProgress}%</span>
                    </div>
                    <div className="w-full h-2.5 bg-emerald-200 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-emerald-600 transition-all duration-150"
                        style={{ width: `${transferProgress}%` }}
                      />
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  {library.map((t) => {
                    const isUnlocked = creative || t.unlocked;
                    const isSynced = syncedTrackIds.includes(t.id);
                    const isEditing = editingId === t.id;
                    return (
                      <div
                        key={t.id}
                        className={`p-3 rounded-2xl border transition ${
                          isUnlocked ? 'bg-white border-[#e9dcc9]' : 'bg-[#f6f1e9] border-[#e6dbcc]'
                        }`}
                      >
                        {isEditing ? (
                          <div className="space-y-2">
                            <div className="text-[10px] font-extrabold uppercase text-[#5c7c66]">
                              Edit ID3 Track Metadata
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <input
                                value={draftTitle}
                                onChange={(e) => setDraftTitle(e.target.value)}
                                placeholder="Song Title"
                                className="px-2.5 py-1.5 rounded-xl border border-[#d8c4aa] text-xs font-bold text-[#3c2f2f]"
                              />
                              <input
                                value={draftArtist}
                                onChange={(e) => setDraftArtist(e.target.value)}
                                placeholder="Artist Name"
                                className="px-2.5 py-1.5 rounded-xl border border-[#d8c4aa] text-xs font-semibold text-[#3c2f2f]"
                              />
                              <input
                                value={draftAlbum}
                                onChange={(e) => setDraftAlbum(e.target.value)}
                                placeholder="Album"
                                className="px-2.5 py-1.5 rounded-xl border border-[#d8c4aa] text-xs font-semibold text-[#3c2f2f]"
                              />
                            </div>
                            <div className="flex items-center gap-1.5 justify-end">
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                className="px-2.5 py-1 rounded-lg bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => commitEdit(t.id)}
                                className="px-2.5 py-1 rounded-lg bg-[#5c7c66] text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <Check className="w-3 h-3" /> Save Tags
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{ backgroundColor: t.accentColor }}
                                />
                                <span className="font-bold text-sm text-[#3c2f2f] truncate">{t.title}</span>
                                <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded-md bg-[#f3eadc] text-[#7a6352]">
                                  {t.sourceKind === 'procedural'
                                    ? 'Cozy Synth'
                                    : t.sourceKind === 'backend_mp3'
                                    ? 'Backend MP3'
                                    : 'Imported MP3'}
                                </span>
                                <span className="text-[10px] text-[#8c735b] font-semibold">{t.sizeMb} MB</span>
                              </div>
                              <div className="text-[11px] text-[#6d594a] mt-0.5 truncate">
                                {t.artist} · <em>{t.album}</em>
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => beginEdit(t)}
                                className="p-1.5 rounded-xl bg-[#f4ebde] hover:bg-[#e7d7c0] text-[#5c4838] cursor-pointer"
                                title="Edit Song Title / Artist / Album"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>

                              {t.sourceKind !== 'procedural' && (
                                <button
                                  type="button"
                                  onClick={() => void deleteCustomTrack(t.id)}
                                  className="p-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 cursor-pointer"
                                  title="Delete Custom Track"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}

                              {!isUnlocked ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const res = unlockTrackWithStars(t.id);
                                    if (!res.ok) useGameStore.getState().showToast(res.message);
                                  }}
                                  className="px-2.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                                  title={`Complete ${t.workShiftsRequired} work shifts OR unlock early with Stars`}
                                >
                                  <Lock className="w-3 h-3" />
                                  <span>
                                    Work {t.workShiftsRequired} / {t.unlockCostStars} ⭐
                                  </span>
                                </button>
                              ) : isSynced ? (
                                <span className="px-2.5 py-1.5 rounded-xl bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                                  ✓ On MP3
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={!usbConnected || !!transferringTrackId}
                                  onClick={async () => {
                                    const res = await transferTrackToMp3(t.id);
                                    if (!res.ok) useGameStore.getState().showToast(res.message);
                                  }}
                                  className="px-2.5 py-1.5 rounded-xl bg-[#5c7c66] hover:bg-[#4a6753] text-white text-[11px] font-bold disabled:bg-slate-200 disabled:text-slate-500 cursor-pointer"
                                >
                                  {usbConnected ? 'Transfer →' : 'Plug USB'}
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* RIGHT: POCKET MP3 PLAYER USB DOCK */}
              <div className="md:col-span-5 p-4 bg-[#f8efe2] flex flex-col justify-between gap-4 overflow-y-auto">
                <div className="space-y-3">
                  <div className="p-3.5 rounded-2xl bg-white border border-[#e5d5c0] space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 font-bold text-sm text-[#3c2f2f]">
                        <Usb className={`w-4 h-4 ${usbConnected ? 'text-emerald-600' : 'text-slate-400'}`} />
                        <span>HearthPod Pocket MP3</span>
                      </div>
                      <span
                        className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                          usbConnected ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {usbConnected ? 'USB Connected' : 'Unplugged'}
                      </span>
                    </div>

                    {!usbConnected ? (
                      <button
                        type="button"
                        onClick={connectUsb}
                        className="w-full py-2.5 rounded-2xl bg-[#5c7c66] hover:bg-[#4a6753] text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                      >
                        <Plug className="w-4 h-4" />
                        <span>Plug MP3 Player into Computer USB</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={ejectUsb}
                        className="w-full py-2 rounded-2xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold cursor-pointer"
                      >
                        ⏏️ Safely Eject USB & Put in Pocket
                      </button>
                    )}

                    {/* Retro 64 MB Capacity Bar */}
                    <div>
                      <div className="flex items-center justify-between text-[10.5px] font-bold text-[#7a6352] mb-1">
                        <span>Pocket Flash Storage</span>
                        <span>
                          {usedMb} / {MP3_CAPACITY_MB} MB
                        </span>
                      </div>
                      <div className="w-full h-2.5 rounded-full bg-[#eee2d0] overflow-hidden">
                        <div
                          className="h-full bg-[#5c7c66] transition-all"
                          style={{ width: `${usedPct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Tracks Currently On MP3 Player */}
                  <div>
                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#7a6352] mb-2">
                      Synced on Your Pocket MP3 ({syncedTracks.length})
                    </div>
                    <div className="space-y-1.5">
                      {syncedTracks.map((t) => (
                        <div
                          key={t.id}
                          className="px-3 py-2 rounded-xl bg-white border border-[#e5d5c0] flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-[#3c2f2f] truncate">{t.title}</div>
                            <div className="text-[10px] text-[#7a6352] truncate">
                              {t.artist} · {t.sizeMb} MB
                            </div>
                          </div>
                          {usbConnected && (
                            <button
                              type="button"
                              onClick={() => removeTrackFromMp3(t.id)}
                              className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 text-[10px] font-bold cursor-pointer shrink-0"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-[#efe3d2] text-[11px] text-[#5c4838] leading-snug">
                  <strong>🎧 Tip:</strong> Once ejected, press <strong>P</strong> anytime to play your synced songs!
                  On foot, your avatar wears <strong>3D Headphones</strong>; hop into a car and it automatically
                  switches to <strong>Spatial Car Stereo</strong>!
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
