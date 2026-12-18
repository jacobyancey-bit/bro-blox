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
  RotateCcw,
  Save,
  SkipBack,
  SkipForward,
  Sparkles,
  Trash2,
  Upload,
  Usb,
  Volume2,
  X,
} from 'lucide-react';
import {
  MP3_CAPACITY_MB,
  useMusicPlayerStore,
  type CozyCastEqPreset,
  type MusicTrack,
} from '../../store/useMusicPlayerStore';
import {
  CREEK_FM_STATIONS,
  MUSIC_ERA_ORDER,
  MUSIC_ERAS,
  PHONE_MUSIC_APPS,
} from '../../data/musicPathway';
import {
  HEADPHONE_STYLES,
  MP3_CHARMS,
  MP3_HOLDER_STYLES,
  MP3_HOLDER_TEXTURES,
  MP3_SHELL_COLORS,
  MP3_SHELL_FINISHES,
} from '../../data/mp3Customization';
import { Mp3Customizer3D } from '../canvas/Mp3Customizer3D';
import { useGameStore } from '../../store/useGameStore';
import { useLifeStore } from '../../store/useLifeStore';

type EditTab = 'shell' | 'holder' | 'charm' | 'headphones';

/**
 * Dual-Mode Music Interface:
 *  1. Pocket MP3 Player (Shortcut: P) — tactile retro pocket player with Headphones / Car Stereo spatial badge
 *  2. HearthSync PC Studio — plug in USB, unlock songs by working/Stars, scan `public/music/` backend MP3s,
 *     import local `.mp3` files, edit Title/Artist/Album metadata, and transfer onto the 64 MB Pocket MP3 Player!
 */
export const Mp3PlayerUI: React.FC = () => {
  const pocketOpen = useMusicPlayerStore((s) => s.pocketOpen);
  const pcStudioOpen = useMusicPlayerStore((s) => s.pcStudioOpen);
  const mp3EditOpen = useMusicPlayerStore((s) => s.mp3EditOpen);
  const draftCustomization = useMusicPlayerStore((s) => s.draftCustomization);
  const mp3Customization = useMusicPlayerStore((s) => s.mp3Customization);
  const editPulseSeq = useMusicPlayerStore((s) => s.editPulseSeq);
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
  const unlockedEras = useMusicPlayerStore((s) => s.unlockedEras);
  const activeDeviceEra = useMusicPlayerStore((s) => s.activeDeviceEra);
  const activePhoneApp = useMusicPlayerStore((s) => s.activePhoneApp);
  const eqPreset = useMusicPlayerStore((s) => s.eqPreset);

  const setActiveDeviceEra = useMusicPlayerStore((s) => s.setActiveDeviceEra);
  const unlockEraWithStars = useMusicPlayerStore((s) => s.unlockEraWithStars);
  const setActivePhoneApp = useMusicPlayerStore((s) => s.setActivePhoneApp);
  const setEqPreset = useMusicPlayerStore((s) => s.setEqPreset);

  const setPocketOpen = useMusicPlayerStore((s) => s.setPocketOpen);
  const setPcStudioOpen = useMusicPlayerStore((s) => s.setPcStudioOpen);
  const openMp3Editor = useMusicPlayerStore((s) => s.openMp3Editor);
  const closeMp3Editor = useMusicPlayerStore((s) => s.closeMp3Editor);
  const updateDraftCustomization = useMusicPlayerStore((s) => s.updateDraftCustomization);
  const saveDefaultCustomization = useMusicPlayerStore((s) => s.saveDefaultCustomization);
  const resetDraftToDefault = useMusicPlayerStore((s) => s.resetDraftToDefault);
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
  const skinTone = useGameStore((s) => s.character.skinTone);
  const creative = useLifeStore((s) => s.creative);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [editTab, setEditTab] = useState<EditTab>('holder');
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
        if (useMusicPlayerStore.getState().mp3EditOpen) closeMp3Editor();
        else if (useMusicPlayerStore.getState().pcStudioOpen) setPcStudioOpen(false);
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

  const activeEraDef = MUSIC_ERAS[activeDeviceEra];
  const isSmartphone = activeDeviceEra === 'smartphone';

  // Playable track list adapts to the active era (Vinyl/Walkman/CD/StreamLeaf = all unlocked; MP3 = USB-synced)
  const syncedTracks = syncedTrackIds
    .map((id) => library.find((t) => t.id === id))
    .filter((t): t is MusicTrack => !!t);
  const playableTracks =
    activeDeviceEra === 'mp3_player' || (isSmartphone && activePhoneApp === 'hearthpod_app')
      ? syncedTracks
      : library.filter((t) => creative || t.unlocked);
  const currentTrack =
    playableTracks.find((t) => t.id === currentTrackId) ??
    syncedTracks.find((t) => t.id === currentTrackId) ??
    playableTracks[0] ??
    null;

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
      {/* 1. 5-ERA MUSIC PLAYER DEVICE (VINYL → WALKMAN → CD → MP3 → HEARTHPHONE APPS) */}
      {pocketOpen && !pcStudioOpen && !mp3EditOpen && (
        <div
          data-hud="true"
          className={`fixed bottom-14 right-4 z-40 w-[332px] rounded-[28px] bg-gradient-to-b ${activeEraDef.shellGradient} border-2 border-[#d4bfa3]/80 shadow-2xl p-3.5 select-none`}
        >
          {/* Music Technology Pathway Stepper (Vinyl → Walkman → CD → MP3 → Phone) */}
          <div className="flex items-center justify-between gap-1 mb-2 bg-black/20 p-1 rounded-2xl">
            {MUSIC_ERA_ORDER.map((eraId) => {
              const def = MUSIC_ERAS[eraId];
              const unlocked = creative || !!unlockedEras[eraId];
              const selected = activeDeviceEra === eraId;
              return (
                <button
                  key={eraId}
                  type="button"
                  onClick={() => {
                    if (unlocked) {
                      setActiveDeviceEra(eraId);
                    } else {
                      const res = unlockEraWithStars(eraId);
                      if (!res.ok) useGameStore.getState().showToast(res.message);
                    }
                  }}
                  title={
                    unlocked
                      ? `Switch to ${def.name} (${def.audioProfileLabel})`
                      : `Unlock ${def.name} (${def.workShiftsRequired} shifts or ${def.unlockCostStars} ⭐)`
                  }
                  className={`flex-1 py-1 px-1 rounded-xl text-[10px] font-extrabold transition flex flex-col items-center cursor-pointer ${
                    selected
                      ? 'bg-white text-[#2a2020] shadow-sm scale-105'
                      : unlocked
                      ? 'text-white/90 hover:bg-white/15'
                      : 'text-white/45 hover:bg-white/10'
                  }`}
                >
                  <span className="text-xs leading-none">{unlocked ? def.icon : '🔒'}</span>
                  <span className="text-[8.5px] mt-0.5 truncate max-w-full">{def.shortName}</span>
                </button>
              );
            })}
          </div>

          {/* Top hardware strip */}
          <div className="flex items-center justify-between mb-2">
            <div
              className={`flex items-center gap-1.5 text-xs font-black ${
                activeDeviceEra === 'mp3_player' || activeDeviceEra === 'cd_player'
                  ? 'text-[#3c2f2f]'
                  : 'text-white'
              }`}
            >
              <Disc3 className={`w-4 h-4 ${isPlaying ? 'animate-spin' : ''}`} style={{ color: activeEraDef.accentHex }} />
              <span>{activeEraDef.name}</span>
            </div>
            <button
              type="button"
              onClick={() => setPocketOpen(false)}
              className={`p-1 rounded-full cursor-pointer ${
                activeDeviceEra === 'mp3_player' || activeDeviceEra === 'cd_player'
                  ? 'hover:bg-black/10 text-[#5c4838]'
                  : 'hover:bg-white/15 text-white/80'
              }`}
              title="Put away (P / Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Backlit LCD / OLED Screen */}
          <div
            className="rounded-2xl border-2 border-white/15 p-3 text-[#d8f3dc] shadow-inner"
            style={{ backgroundColor: activeEraDef.screenBg }}
          >
            <div className="flex items-center justify-between text-[10px] font-bold text-[#95d5b2] mb-1.5">
              <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-extrabold ${spatialBadge.cls}`}>
                {spatialBadge.icon}
                {activeEraDef.portable ? spatialBadge.label : 'Home Turntable Audio'}
              </span>
              <span className="text-[9px] text-white/75">{activeEraDef.audioProfileLabel}</span>
            </div>

            {currentTrack ? (
              <div>
                <div className="font-bold text-sm text-white truncate">{currentTrack.title}</div>
                <div className="text-[11px] text-[#b7e4c7] truncate">
                  {currentTrack.artist} · {activeEraDef.mediaIcon} {activeEraDef.mediaLabel}
                </div>
                <div className="flex items-end gap-1 h-4 mt-2">
                  {[0.6, 1, 0.45, 0.85, 0.7, 0.95, 0.5, 0.8, 0.65, 0.9, 0.4, 0.75].map((h, i) => (
                    <div
                      key={i}
                      className={`flex-1 rounded-t-xs transition-all duration-150 ${
                        isPlaying ? 'animate-pulse' : 'opacity-35'
                      }`}
                      style={{
                        backgroundColor: activeEraDef.accentHex,
                        height: isPlaying ? `${Math.round(h * 100)}%` : '22%',
                        animationDelay: `${i * 75}ms`,
                      }}
                    />
                  ))}
                </div>
              </div>
            ) : (
              <div className="text-xs text-[#b7e4c7] py-2 text-center">
                No {activeEraDef.mediaLabel.toLowerCase()} ready yet!
              </div>
            )}

            {/* SMARTPHONE APP LAUNCHER (ERA 5: HEARTHPHONE) */}
            {isSmartphone && (
              <div className="grid grid-cols-4 gap-1 mt-2.5 pt-2 border-t border-white/10">
                {PHONE_MUSIC_APPS.map((app) => {
                  const active = activePhoneApp === app.id;
                  return (
                    <button
                      key={app.id}
                      type="button"
                      onClick={() => setActivePhoneApp(app.id)}
                      title={app.perk}
                      className={`py-1 px-1 rounded-xl text-[9px] font-bold flex flex-col items-center cursor-pointer transition ${
                        active ? 'bg-white/20 text-white ring-1 ring-white/40' : 'text-white/65 hover:bg-white/10'
                      }`}
                    >
                      <span className="text-sm leading-none">{app.icon}</span>
                      <span className="mt-0.5 truncate max-w-full">{app.name}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Tactile Controls */}
          <div className="flex items-center justify-center gap-3 my-2.5">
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
              className="w-11 h-11 rounded-full text-white flex items-center justify-center shadow-md cursor-pointer"
              style={{ backgroundColor: activeEraDef.accentHex }}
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

          {/* Volume */}
          <div className="flex items-center gap-2 px-1 mb-2">
            <Volume2
              className={`w-3.5 h-3.5 shrink-0 ${
                activeDeviceEra === 'mp3_player' || activeDeviceEra === 'cd_player'
                  ? 'text-[#5c4838]'
                  : 'text-white/80'
              }`}
            />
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

          {/* Car Stereo Toggle (for CD / MP3 / Phone eras) */}
          {activeEraDef.carCompatible && (
            <label
              className={`flex items-center justify-between text-[10.5px] font-bold px-1 mb-2 cursor-pointer ${
                activeDeviceEra === 'mp3_player' || activeDeviceEra === 'cd_player'
                  ? 'text-[#5c4838]'
                  : 'text-white/85'
              }`}
            >
              <span>🚗 Keep Car Stereo Playing Outside (3D)</span>
              <input
                type="checkbox"
                checked={leaveCarStereoOn}
                onChange={(e) => setLeaveCarStereoOn(e.target.checked)}
                className="accent-[#5c7c66]"
              />
            </label>
          )}

          {/* Contextual App Body: CreekFM Stations / CozyCast EQ / Playable Track List */}
          {isSmartphone && activePhoneApp === 'creekfm' ? (
            <div className="max-h-32 overflow-y-auto space-y-1 mb-2.5 pr-0.5">
              {CREEK_FM_STATIONS.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => void playTrack(st.trackId)}
                  className="w-full text-left px-2.5 py-1.5 rounded-xl text-[11px] bg-white/10 hover:bg-white/20 text-white font-bold flex items-center justify-between cursor-pointer"
                >
                  <span>
                    {st.icon} {st.name}
                  </span>
                  <span className="text-[10px] text-amber-300 font-mono">{st.freq} FM</span>
                </button>
              ))}
            </div>
          ) : isSmartphone && activePhoneApp === 'cozycast' ? (
            <div className="grid grid-cols-2 gap-1.5 mb-2.5">
              {(
                [
                  ['normal', '✨ Hi-Fi Pure'],
                  ['vinyl_warm', '📀 Vinyl Warmth'],
                  ['bass_boost', '🔊 Deep Bass'],
                  ['concert', '🏛️ Concert Hall'],
                ] as [CozyCastEqPreset, string][]
              ).map(([preset, label]) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setEqPreset(preset)}
                  className={`py-2 px-2 rounded-xl text-[11px] font-bold cursor-pointer transition ${
                    eqPreset === preset
                      ? 'bg-purple-500 text-white shadow-sm'
                      : 'bg-white/10 text-white/80 hover:bg-white/20'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : (
            <div className="max-h-32 overflow-y-auto space-y-1 mb-2.5 pr-0.5">
              {playableTracks.map((t) => {
                const active = currentTrack?.id === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => void playTrack(t.id)}
                    className={`w-full text-left px-2.5 py-1.5 rounded-xl text-[11px] flex items-center justify-between gap-2 cursor-pointer transition ${
                      active
                        ? 'text-white font-bold'
                        : 'bg-white/80 hover:bg-white text-[#3c2f2f] font-semibold'
                    }`}
                    style={active ? { backgroundColor: activeEraDef.accentHex } : undefined}
                  >
                    <span className="truncate">
                      {activeEraDef.mediaIcon} {t.title}
                    </span>
                    <span className={`text-[9.5px] truncate max-w-[95px] ${active ? 'text-white/85' : 'text-[#7a6352]'}`}>
                      {t.artist}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Action Buttons: Edit MP3 & Sync PC (unlocked at MP3 Era or Phone Era, or prompt to upgrade) */}
          {activeEraDef.supportsCustomMp3 ? (
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => openMp3Editor()}
                className="py-2 px-2 rounded-2xl bg-[#5c7c66] hover:bg-[#4a6753] text-white text-[11px] font-bold flex items-center justify-center gap-1 shadow-xs cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Edit MP3</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPocketOpen(false);
                  setPcStudioOpen(true);
                }}
                className="py-2 px-2 rounded-2xl bg-[#3c2f2f] hover:bg-[#2a2020] text-[#fffaf2] text-[11px] font-bold flex items-center justify-center gap-1 shadow-xs cursor-pointer"
              >
                <Laptop className="w-3.5 h-3.5" />
                <span>Sync PC</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                const nextIdx = MUSIC_ERA_ORDER.indexOf(activeDeviceEra) + 1;
                const nextEra = MUSIC_ERA_ORDER[nextIdx];
                if (nextEra) {
                  const res = unlockEraWithStars(nextEra);
                  if (!res.ok) useGameStore.getState().showToast(res.message);
                }
              }}
              className="w-full py-2 px-3 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-extrabold shadow-xs cursor-pointer"
            >
              {(() => {
                const nextEra = MUSIC_ERA_ORDER[MUSIC_ERA_ORDER.indexOf(activeDeviceEra) + 1];
                if (!nextEra) return '✨ All Music Eras Unlocked!';
                const nd = MUSIC_ERAS[nextEra];
                return `⬆️ Upgrade to ${nd.icon} ${nd.shortName} (Work ${nd.workShiftsRequired} or ${nd.unlockCostStars} ⭐)`;
              })()}
            </button>
          )}
        </div>
      )}

      {/* 1.5 REAL-TIME IN-HANDS MP3 ACCESSORY & HEADPHONE CUSTOMIZER STUDIO */}
      {mp3EditOpen && (
        <div
          data-hud="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeMp3Editor();
          }}
        >
          <div className="bg-[#fffaf2] border-2 border-[#d8c4aa] rounded-3xl shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-3.5 bg-[#f8efe2] border-b border-[#e5d5c0]">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-[#5c7c66] text-white flex items-center justify-center">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-display font-bold text-lg text-[#3c2f2f]">
                    HearthPod In-Hands Customizer — Live 3D Studio
                  </h2>
                  <p className="text-xs font-semibold text-[#7a6352]">
                    Drag to inspect in your hands · Every charm, holder texture & headphone updates live!
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeMp3Editor}
                className="p-2 rounded-xl hover:bg-[#e8d8c3] text-[#5c4838] cursor-pointer"
                title="Close (Esc)"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body: Left = Live 3D Hands & MP3 + Headphones, Right = Real-Time Controls */}
            <div className="grid grid-cols-1 md:grid-cols-12 flex-1 min-h-0 overflow-hidden">
              <div className="md:col-span-6 p-4 flex flex-col gap-2 bg-[#f5ecde] border-b md:border-b-0 md:border-r border-[#e5d5c0]">
                <div className="flex-1 min-h-[290px]">
                  <Mp3Customizer3D
                    config={draftCustomization}
                    skinTone={skinTone}
                    editPulseSeq={editPulseSeq}
                    screenAccent={currentTrack?.accentColor ?? '#5c7c66'}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] font-bold text-[#6d594a] px-1">
                  <span>
                    Holder: {MP3_HOLDER_STYLES.find((h) => h.id === draftCustomization.holderStyle)?.name} (
                    {MP3_HOLDER_TEXTURES.find((t) => t.id === draftCustomization.holderTexture)?.name})
                  </span>
                  <span>
                    {HEADPHONE_STYLES.find((h) => h.id === draftCustomization.headphoneStyle)?.icon}{' '}
                    {HEADPHONE_STYLES.find((h) => h.id === draftCustomization.headphoneStyle)?.name}
                  </span>
                </div>
              </div>

              <div className="md:col-span-6 p-4 overflow-y-auto flex flex-col gap-4">
                {/* Category Tabs */}
                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      ['holder', '🎗️ Holders'],
                      ['charm', '⭐ Charms'],
                      ['headphones', '🎧 Audio'],
                      ['shell', '🎨 Shell'],
                    ] as [EditTab, string][]
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setEditTab(id)}
                      className={`py-2 rounded-xl text-xs font-bold cursor-pointer transition ${
                        editTab === id
                          ? 'bg-[#5c7c66] text-white shadow-xs'
                          : 'bg-[#f4ebde] text-[#5c4838] hover:bg-[#e8d8c3]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {/* TAB: HOLDERS & TEXTURES */}
                {editTab === 'holder' && (
                  <div className="space-y-4">
                    <div>
                      <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#7a6352] mb-2">
                        Carry & Holder Technique
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {MP3_HOLDER_STYLES.map((h) => {
                          const active = draftCustomization.holderStyle === h.id;
                          return (
                            <button
                              key={h.id}
                              type="button"
                              onClick={() => updateDraftCustomization({ holderStyle: h.id })}
                              className={`p-2.5 rounded-2xl border text-left cursor-pointer transition ${
                                active
                                  ? 'bg-emerald-50 border-[#5c7c66] ring-1 ring-[#5c7c66]'
                                  : 'bg-white border-[#e9dcc9] hover:border-[#c8b295]'
                              }`}
                            >
                              <div className="font-bold text-xs text-[#3c2f2f]">
                                {h.icon} {h.name}
                              </div>
                              <div className="text-[10px] text-[#7a6352] mt-0.5">{h.perk}</div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#7a6352] mb-2">
                        Holder Material Texture
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        {MP3_HOLDER_TEXTURES.map((tex) => {
                          const active = draftCustomization.holderTexture === tex.id;
                          return (
                            <button
                              key={tex.id}
                              type="button"
                              onClick={() => updateDraftCustomization({ holderTexture: tex.id })}
                              className={`p-2 rounded-xl border text-left cursor-pointer transition ${
                                active
                                  ? 'bg-amber-50 border-amber-500 ring-1 ring-amber-400'
                                  : 'bg-white border-[#e9dcc9] hover:border-[#c8b295]'
                              }`}
                            >
                              <div className="font-bold text-[11px] text-[#3c2f2f]">{tex.name}</div>
                              <div className="text-[9.5px] text-[#7a6352]">{tex.bumpHint}</div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#7a6352] mb-2">
                        Holder Color
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {MP3_SHELL_COLORS.map((c) => (
                          <button
                            key={`hc-${c.hex}`}
                            type="button"
                            title={c.name}
                            onClick={() => updateDraftCustomization({ holderColor: c.hex })}
                            className={`w-7 h-7 rounded-full border-2 cursor-pointer transition ${
                              draftCustomization.holderColor === c.hex
                                ? 'border-[#3c2f2f] scale-115 shadow-md'
                                : 'border-white shadow-xs'
                            }`}
                            style={{ backgroundColor: c.hex }}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB: CHARMS */}
                {editTab === 'charm' && (
                  <div className="space-y-3">
                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#7a6352]">
                      Dangling MP3 Charms (Sways Live in 3D!)
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {MP3_CHARMS.map((ch) => {
                        const active = draftCustomization.charm === ch.id;
                        return (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() => updateDraftCustomization({ charm: ch.id })}
                            className={`p-3 rounded-2xl border flex items-center gap-2.5 cursor-pointer transition ${
                              active
                                ? 'bg-amber-50 border-amber-500 ring-1 ring-amber-400'
                                : 'bg-white border-[#e9dcc9] hover:border-[#c8b295]'
                            }`}
                          >
                            <span className="text-xl">{ch.icon}</span>
                            <div className="text-left">
                              <div className="font-bold text-xs text-[#3c2f2f]">{ch.name}</div>
                              <div className="text-[10px] text-[#7a6352]">
                                {ch.id === 'none' ? 'Clean corner eyelet' : 'Animated dangling charm'}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* TAB: HEADPHONES */}
                {editTab === 'headphones' && (
                  <div className="space-y-4">
                    <div>
                      <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#7a6352] mb-2">
                        Headphone Style (Over-Ear, On-Ear, Wired & Bluetooth In-Ear)
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {HEADPHONE_STYLES.map((hp) => {
                          const active = draftCustomization.headphoneStyle === hp.id;
                          return (
                            <button
                              key={hp.id}
                              type="button"
                              onClick={() => updateDraftCustomization({ headphoneStyle: hp.id })}
                              className={`p-2.5 rounded-2xl border text-left cursor-pointer transition ${
                                active
                                  ? 'bg-sky-50 border-sky-500 ring-1 ring-sky-400'
                                  : 'bg-white border-[#e9dcc9] hover:border-[#c8b295]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="font-bold text-xs text-[#3c2f2f]">
                                  {hp.icon} {hp.name}
                                </span>
                                <span
                                  className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded-full ${
                                    hp.wireless ? 'bg-sky-100 text-sky-800' : 'bg-slate-200 text-slate-700'
                                  }`}
                                >
                                  {hp.wireless ? 'Bluetooth' : 'Wired'}
                                </span>
                              </div>
                              <div className="text-[10px] text-[#6d594a] mt-0.5 leading-snug">
                                {hp.description}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#7a6352] mb-2">
                        Headphone Accent Color
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {MP3_SHELL_COLORS.map((c) => (
                          <button
                            key={`hpc-${c.hex}`}
                            type="button"
                            title={c.name}
                            onClick={() => updateDraftCustomization({ headphoneColor: c.hex })}
                            className={`w-7 h-7 rounded-full border-2 cursor-pointer transition ${
                              draftCustomization.headphoneColor === c.hex
                                ? 'border-[#3c2f2f] scale-115 shadow-md'
                                : 'border-white shadow-xs'
                            }`}
                            style={{ backgroundColor: c.hex }}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB: SHELL COLOR & FINISH */}
                {editTab === 'shell' && (
                  <div className="space-y-4">
                    <div>
                      <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#7a6352] mb-2">
                        MP3 Body Color
                      </div>
                      <div className="grid grid-cols-4 gap-2">
                        {MP3_SHELL_COLORS.map((c) => {
                          const active = draftCustomization.shellColor === c.hex;
                          return (
                            <button
                              key={c.hex}
                              type="button"
                              onClick={() => updateDraftCustomization({ shellColor: c.hex })}
                              className={`p-2 rounded-xl border flex flex-col items-center gap-1 cursor-pointer ${
                                active ? 'border-[#3c2f2f] bg-[#f8efe2]' : 'border-[#e9dcc9] bg-white'
                              }`}
                            >
                              <span
                                className="w-6 h-6 rounded-full border border-black/15"
                                style={{ backgroundColor: c.hex }}
                              />
                              <span className="text-[10px] font-bold text-[#3c2f2f]">{c.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#7a6352] mb-2">
                        Body Surface Finish
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {MP3_SHELL_FINISHES.map((fin) => {
                          const active = draftCustomization.shellFinish === fin.id;
                          return (
                            <button
                              key={fin.id}
                              type="button"
                              onClick={() => updateDraftCustomization({ shellFinish: fin.id })}
                              className={`p-2.5 rounded-xl border font-bold text-xs cursor-pointer ${
                                active
                                  ? 'bg-emerald-50 border-[#5c7c66] text-[#3c2f2f]'
                                  : 'bg-white border-[#e9dcc9] text-[#5c4838]'
                              }`}
                            >
                              {fin.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Footer: Save as Default Build */}
            <div className="px-5 py-3 bg-[#f8efe2] border-t border-[#e5d5c0] flex items-center justify-between gap-3 flex-wrap">
              <div className="text-xs font-semibold text-[#6d594a]">
                Saved default build:{' '}
                <strong className="text-[#3c2f2f]">
                  {MP3_HOLDER_STYLES.find((h) => h.id === mp3Customization.holderStyle)?.name}
                </strong>{' '}
                ·{' '}
                <strong className="text-[#3c2f2f]">
                  {HEADPHONE_STYLES.find((h) => h.id === mp3Customization.headphoneStyle)?.name}
                </strong>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={resetDraftToDefault}
                  className="px-3 py-2 rounded-xl bg-white border border-[#d8c4aa] hover:bg-[#efe3d2] text-xs font-bold text-[#5c4838] flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Reset
                </button>
                <button
                  type="button"
                  onClick={() => {
                    saveDefaultCustomization();
                    closeMp3Editor();
                  }}
                  className="px-4 py-2 rounded-xl bg-[#5c7c66] hover:bg-[#4a6753] text-white text-xs font-extrabold flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" /> Save as Default Build
                </button>
              </div>
            </div>
          </div>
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
