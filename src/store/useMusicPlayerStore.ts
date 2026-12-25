import { create } from 'zustand';
import { hmrSingleton } from '../utils/hmrSingleton';
import { musicPlayerEngine, type SpatialAudioMode } from '../engine/musicPlayerEngine';
import { soundFX } from '../engine/soundEffects';
import { useGameStore } from './useGameStore';
import { useLifeStore } from './useLifeStore';
import { deleteCustomAudioBlob, loadCustomAudioBlob, saveCustomAudioBlob } from '../utils/musicIdb';
import {
  DEFAULT_MP3_CUSTOMIZATION,
  type Mp3CustomizationConfig,
} from '../data/mp3Customization';
import {
  MUSIC_ERA_ORDER,
  MUSIC_ERAS,
  type MusicEraId,
  type PhoneMusicAppId,
} from '../data/musicPathway';

export type CozyCastEqPreset = 'normal' | 'vinyl_warm' | 'bass_boost' | 'concert';

export const MUSIC_PLAYER_STORAGE_KEY = 'hearth_and_beam_mp3_v1';
export const MP3_CAPACITY_MB = 64;

export type TrackSourceKind = 'procedural' | 'backend_mp3' | 'uploaded_mp3';

export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  sourceKind: TrackSourceKind;
  /** For 'procedural': synth pattern ID. For 'backend_mp3': '/music/...'. For 'uploaded_mp3': IndexedDB key */
  sourceRef: string;
  /** File size in MB shown on the retro 64 MB MP3 player storage bar */
  sizeMb: number;
  /** Number of work shifts/jobs needed to unlock automatically (or pay unlockCostStars) */
  workShiftsRequired: number;
  unlockCostStars: number;
  unlocked: boolean;
  accentColor: string;
}

export const BUILTIN_TRACKS: readonly MusicTrack[] = [
  {
    id: 'synth-maple-morning',
    title: 'Maple Morning Stroll',
    artist: 'Hearth & Beam Ensemble',
    album: 'Valley Mornings',
    genre: 'Cozy Marimba',
    sourceKind: 'procedural',
    sourceRef: 'synth-maple-morning',
    sizeMb: 3.4,
    workShiftsRequired: 0,
    unlockCostStars: 0,
    unlocked: true,
    accentColor: '#5c7c66',
  },
  {
    id: 'synth-hearth-groove',
    title: 'Hammer & Hearth Groove',
    artist: 'Clara & The Framing Crew',
    album: 'Workshop Beats',
    genre: 'Cozy Pop',
    sourceKind: 'procedural',
    sourceRef: 'synth-hearth-groove',
    sizeMb: 4.1,
    workShiftsRequired: 1,
    unlockCostStars: 25,
    unlocked: false,
    accentColor: '#c8714e',
  },
  {
    id: 'synth-cove-shanty',
    title: 'Pirate Cove Breeze',
    artist: 'Captain Coral Quartet',
    album: 'Tidal Melodies',
    genre: 'Harbor Folk',
    sourceKind: 'procedural',
    sourceRef: 'synth-cove-shanty',
    sizeMb: 4.4,
    workShiftsRequired: 2,
    unlockCostStars: 45,
    unlocked: false,
    accentColor: '#2b6cb0',
  },
  {
    id: 'synth-meadow-waltz',
    title: 'Sunlit Meadow Waltz',
    artist: 'Clover & The Orchard Trio',
    album: 'Golden Harvest',
    genre: 'Acoustic Waltz',
    sourceKind: 'procedural',
    sourceRef: 'synth-meadow-waltz',
    sizeMb: 3.8,
    workShiftsRequired: 3,
    unlockCostStars: 65,
    unlocked: false,
    accentColor: '#d97706',
  },
  {
    id: 'synth-frostpine-stars',
    title: 'Frostpine Starlight',
    artist: 'Dr. Lyra Synth Lab',
    album: 'Observatory Nights',
    genre: 'Ambient Bell',
    sourceKind: 'procedural',
    sourceRef: 'synth-frostpine-stars',
    sizeMb: 4.6,
    workShiftsRequired: 4,
    unlockCostStars: 85,
    unlocked: false,
    accentColor: '#0ea5e9',
  },
  {
    id: 'synth-night-drive',
    title: 'Maple Street Night Drive',
    artist: 'Bramble Lo-Fi Collective',
    album: 'Dashboard Glow',
    genre: 'Cozy Lo-Fi',
    sourceKind: 'procedural',
    sourceRef: 'synth-night-drive',
    sizeMb: 5.0,
    workShiftsRequired: 5,
    unlockCostStars: 110,
    unlocked: false,
    accentColor: '#7c3aed',
  },
];

interface PersistedMp3State {
  /** The last song played, and how far in it was (s): where headphones pick up again. */
  lastTrackId?: string | null;
  resumeAt?: number;
  library: MusicTrack[];
  /** Track IDs that have been transferred onto the Pocket MP3 Player via USB */
  syncedTrackIds: string[];
  workShiftsCompleted: number;
  volume: number;
  leaveCarStereoOn: boolean;
  /** Saved default MP3 hardware, holder, texture, charm & headphone build */
  mp3Customization: Mp3CustomizationConfig;
  /** 5-Era Music Technology Pathway unlocks (vinyl → walkman → cd_player → mp3_player → smartphone) */
  unlockedEras: Record<MusicEraId, boolean>;
  activeDeviceEra: MusicEraId;
  activePhoneApp: PhoneMusicAppId;
  eqPreset: CozyCastEqPreset;
}

function defaultUnlockedEras(): Record<MusicEraId, boolean> {
  return {
    vinyl: true,
    walkman: false,
    cd_player: false,
    mp3_player: false,
    smartphone: false,
  };
}

function defaultLibrary(): MusicTrack[] {
  return BUILTIN_TRACKS.map((t) => ({ ...t }));
}

function loadMp3State(): PersistedMp3State {
  const fallback: PersistedMp3State = {
    library: defaultLibrary(),
    syncedTrackIds: ['synth-maple-morning'],
    workShiftsCompleted: 0,
    volume: 0.55,
    leaveCarStereoOn: true,
    mp3Customization: { ...DEFAULT_MP3_CUSTOMIZATION },
    unlockedEras: defaultUnlockedEras(),
    activeDeviceEra: 'vinyl',
    activePhoneApp: 'streamleaf',
    eqPreset: 'normal',
  };
  try {
    const raw = localStorage.getItem(MUSIC_PLAYER_STORAGE_KEY);
    if (!raw) return fallback;
    const p = JSON.parse(raw) as Partial<PersistedMp3State>;
    const savedLib = Array.isArray(p.library) ? p.library : [];
    // Ensure all built-in tracks exist while preserving user metadata edits & custom tracks
    const byId = new Map<string, MusicTrack>();
    for (const b of BUILTIN_TRACKS) byId.set(b.id, { ...b });
    for (const s of savedLib) {
      if (s && s.id) byId.set(s.id, { ...byId.get(s.id), ...s });
    }
    return {
      library: Array.from(byId.values()),
      syncedTrackIds: Array.isArray(p.syncedTrackIds) ? p.syncedTrackIds : ['synth-maple-morning'],
      workShiftsCompleted: typeof p.workShiftsCompleted === 'number' ? p.workShiftsCompleted : 0,
      volume: typeof p.volume === 'number' ? p.volume : 0.55,
      leaveCarStereoOn: p.leaveCarStereoOn ?? true,
      mp3Customization: { ...DEFAULT_MP3_CUSTOMIZATION, ...(p.mp3Customization ?? {}) },
      unlockedEras: { ...defaultUnlockedEras(), ...(p.unlockedEras ?? {}) },
      activeDeviceEra: p.activeDeviceEra ?? 'vinyl',
      activePhoneApp: p.activePhoneApp ?? 'streamleaf',
      eqPreset: p.eqPreset ?? 'normal',
      lastTrackId: p.lastTrackId ?? null,
      resumeAt: typeof p.resumeAt === 'number' ? p.resumeAt : 0,
    };
  } catch {
    return fallback;
  }
}

function saveMp3State(s: PersistedMp3State) {
  try {
    localStorage.setItem(MUSIC_PLAYER_STORAGE_KEY, JSON.stringify(s));
  } catch {
    // ignore storage errors
  }
}

/** Parses "Artist - Title.mp3" or "Title.mp3" cleanly for backend/uploaded MP3s */
export function parseAudioFilename(filename: string): { title: string; artist: string } {
  const base = filename.replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim();
  const dashIdx = base.indexOf(' - ');
  if (dashIdx > 0) {
    return {
      artist: base.slice(0, dashIdx).trim() || 'Unknown Artist',
      title: base.slice(dashIdx + 3).trim() || base,
    };
  }
  return { title: base || 'Untitled Track', artist: 'Custom MP3' };
}

export interface MusicPlayerState extends PersistedMp3State {
  pocketOpen: boolean;
  pcStudioOpen: boolean;
  mp3EditOpen: boolean;
  /** Live draft edited in real time inside the In-Hands MP3 Customizer */
  draftCustomization: Mp3CustomizationConfig;
  /** Incremented on each live edit to trigger a subtle right-thumb click-wheel tap animation */
  editPulseSeq: number;
  usbConnected: boolean;
  transferringTrackId: string | null;
  transferProgress: number;

  isPlaying: boolean;
  currentTrackId: string | null;
  spatialMode: SpatialAudioMode;
  /** World position of the car stereo when playing in 'car_exterior' mode */
  parkedCarPos: [number, number, number] | null;

  setPocketOpen: (open: boolean) => void;
  setPcStudioOpen: (open: boolean) => void;
  openMp3Editor: () => void;
  closeMp3Editor: () => void;
  updateDraftCustomization: (patch: Partial<Mp3CustomizationConfig>) => void;
  saveDefaultCustomization: () => void;
  resetDraftToDefault: () => void;

  /** Plugs/ejects the Pocket MP3 Player into the HearthSync PC via USB */
  connectUsb: () => void;
  ejectUsb: () => void;

  /** Called when the player completes a job or industry shift — unlocks new songs! */
  recordWorkCompleted: (count?: number) => MusicTrack[];
  unlockTrackWithStars: (trackId: string) => { ok: boolean; message: string };

  /** Real-life metadata editing (Title, Artist, Album, Genre) */
  editTrackMetadata: (
    trackId: string,
    patch: Partial<Pick<MusicTrack, 'title' | 'artist' | 'album' | 'genre'>>
  ) => void;

  /** Transfers an unlocked track from PC Library → Pocket MP3 Player (requires USB connected!) */
  transferTrackToMp3: (trackId: string, instant?: boolean) => Promise<{ ok: boolean; message: string }>;
  removeTrackFromMp3: (trackId: string) => void;

  /** Scans GET /api/music/list for real .mp3 files in public/music/ */
  scanBackendMusicFolder: () => Promise<number>;
  /** Imports a local .mp3/.wav/.ogg file from the user's PC into IndexedDB + PC Library */
  importLocalMp3File: (file: File) => Promise<{ ok: boolean; track?: MusicTrack; message: string }>;
  deleteCustomTrack: (trackId: string) => Promise<void>;

  /** Playback controls (only plays songs synced onto the Pocket MP3 Player!) */
  playTrack: (trackId: string, from?: number) => Promise<boolean>;
  /** Headphones are on the player's head. The rest of the world is silent while they are. */
  headphonesOn: boolean;
  setHeadphones: (on: boolean) => void;
  /** Carries on with the last song from where it stopped. */
  resumeLast: () => Promise<boolean>;
  /** Stops the sound and remembers the place. */
  pauseHere: () => void;
  /** Adds sound files straight on to the player. */
  addToPlayer: (files: readonly File[]) => Promise<number>;
  togglePlay: () => Promise<void>;
  stopPlayback: () => void;
  nextTrack: () => Promise<void>;
  prevTrack: () => Promise<void>;
  setVolume: (vol: number) => void;
  setLeaveCarStereoOn: (on: boolean) => void;
  setSpatialState: (mode: SpatialAudioMode, parkedCarPos?: [number, number, number] | null) => void;

  /** 5-Era Music Technology Pathway actions */
  isEraUnlocked: (eraId: MusicEraId) => boolean;
  setActiveDeviceEra: (eraId: MusicEraId) => boolean;
  unlockEraWithStars: (eraId: MusicEraId) => { ok: boolean; message: string };
  setActivePhoneApp: (appId: PhoneMusicAppId) => void;
  setEqPreset: (preset: CozyCastEqPreset) => void;

  getUsedStorageMb: () => number;
  resetMp3Store: () => void;
}

const initial = loadMp3State();
musicPlayerEngine.setVolume(initial.volume);

function persist(s: MusicPlayerState) {
  saveMp3State({
    library: s.library,
    lastTrackId: s.lastTrackId,
    resumeAt: s.resumeAt,
    syncedTrackIds: s.syncedTrackIds,
    workShiftsCompleted: s.workShiftsCompleted,
    volume: s.volume,
    leaveCarStereoOn: s.leaveCarStereoOn,
    mp3Customization: s.mp3Customization,
    unlockedEras: s.unlockedEras,
    activeDeviceEra: s.activeDeviceEra,
    activePhoneApp: s.activePhoneApp,
    eqPreset: s.eqPreset,
  });
}

function applyAudioEqForEra(eraId: MusicEraId, eqPreset: CozyCastEqPreset) {
  const era = MUSIC_ERAS[eraId];
  if (eraId === 'smartphone') {
    if (eqPreset === 'vinyl_warm') return musicPlayerEngine.setEraAudioProfile(4.2, 6800);
    if (eqPreset === 'bass_boost') return musicPlayerEngine.setEraAudioProfile(7.0, 18000);
    if (eqPreset === 'concert') return musicPlayerEngine.setEraAudioProfile(3.5, 20000);
  }
  musicPlayerEngine.setEraAudioProfile(era.eqLowDb, era.eqHighHz);
}

export const useMusicPlayerStore = hmrSingleton('useMusicPlayerStore', () =>
  create<MusicPlayerState>((set, get) => {
    musicPlayerEngine.setOnTrackEnded(() => {
      void get().nextTrack();
    });
    if (typeof window !== 'undefined') {
      window.addEventListener('hb:work-completed', () => {
        get().recordWorkCompleted(1);
      });
    }

    return {
      ...initial,
      pocketOpen: false,
      pcStudioOpen: false,
      mp3EditOpen: false,
      draftCustomization: { ...initial.mp3Customization },
      editPulseSeq: 0,
      usbConnected: false,
      transferringTrackId: null,
      transferProgress: 0,

      isPlaying: false,
      currentTrackId: initial.syncedTrackIds[0] ?? null,
      spatialMode: 'headphones',
      parkedCarPos: null,

      setPocketOpen: (open) => {
        if (open) soundFX.playMenuOpen();
        else soundFX.playMenuClose();
        set({ pocketOpen: open });
      },

      setPcStudioOpen: (open) => {
        if (open) {
          soundFX.playMenuOpen();
          void get().scanBackendMusicFolder();
        } else {
          if (get().usbConnected) soundFX.playUsbEject();
          else soundFX.playMenuClose();
        }
        set({ pcStudioOpen: open, ...(open ? {} : { usbConnected: false }) });
      },

      openMp3Editor: () => {
        soundFX.playMenuOpen();
        set({
          mp3EditOpen: true,
          pocketOpen: false,
          pcStudioOpen: false,
          draftCustomization: { ...get().mp3Customization },
        });
      },

      closeMp3Editor: () => {
        soundFX.playMenuClose();
        set({ mp3EditOpen: false });
      },

      updateDraftCustomization: (patch) => {
        soundFX.playUiClick();
        set((s) => ({
          draftCustomization: { ...s.draftCustomization, ...patch },
          editPulseSeq: s.editPulseSeq + 1,
        }));
      },

      saveDefaultCustomization: () => {
        const next = { ...get().draftCustomization };
        set({ mp3Customization: next });
        persist(get());
        soundFX.playTransferComplete();
        useGameStore.getState().showToast(
          '💾 Saved your custom MP3 Player, Holder, Charm & Headphones as your Default Build!'
        );
      },

      resetDraftToDefault: () => {
        soundFX.playUiClick();
        set({ draftCustomization: { ...get().mp3Customization } });
      },

      connectUsb: () => {
        if (get().usbConnected) return;
        // Pause pocket playback while plugged into PC USB
        if (get().isPlaying) {
          musicPlayerEngine.stop();
        }
        soundFX.playUsbPlugIn();
        set({ usbConnected: true, isPlaying: false });
      },

      ejectUsb: () => {
        if (!get().usbConnected) return;
        soundFX.playUsbEject();
        set({ usbConnected: false, transferringTrackId: null, transferProgress: 0 });
      },

      recordWorkCompleted: (count = 1) => {
        const nextShifts = get().workShiftsCompleted + count;
        const newlyUnlocked: MusicTrack[] = [];
        const nextLib = get().library.map((t) => {
          if (!t.unlocked && t.workShiftsRequired > 0 && nextShifts >= t.workShiftsRequired) {
            const updated = { ...t, unlocked: true };
            newlyUnlocked.push(updated);
            return updated;
          }
          return t;
        });

        // Also unlock new Music Technology Pathway Eras as work milestones are reached!
        const nextEras = { ...get().unlockedEras };
        const newlyUnlockedEras: MusicEraId[] = [];
        for (const eraId of MUSIC_ERA_ORDER) {
          const def = MUSIC_ERAS[eraId];
          if (!nextEras[eraId] && nextShifts >= def.workShiftsRequired) {
            nextEras[eraId] = true;
            newlyUnlockedEras.push(eraId);
          }
        }

        const nextActiveEra =
          newlyUnlockedEras.length > 0
            ? newlyUnlockedEras[newlyUnlockedEras.length - 1]
            : get().activeDeviceEra;

        set({
          workShiftsCompleted: nextShifts,
          library: nextLib,
          unlockedEras: nextEras,
          activeDeviceEra: nextActiveEra,
        });
        applyAudioEqForEra(nextActiveEra, get().eqPreset);
        persist(get());

        if (newlyUnlockedEras.length > 0) {
          soundFX.playSongUnlock();
          const eraDef = MUSIC_ERAS[newlyUnlockedEras[newlyUnlockedEras.length - 1]];
          useGameStore.getState().showToast(
            `${eraDef.icon} Music Upgrade Unlocked! You earned the ${eraDef.name}! Press [P] to try it!`
          );
        } else if (newlyUnlocked.length > 0) {
          soundFX.playSongUnlock();
          const names = newlyUnlocked.map((t) => `"${t.title}"`).join(', ');
          useGameStore.getState().showToast(
            `🎵 Work Milestone! Unlocked ${names} — Press [P] to listen or transfer!`
          );
        }
        return newlyUnlocked;
      },

      unlockTrackWithStars: (trackId) => {
        const track = get().library.find((t) => t.id === trackId);
        if (!track) return { ok: false, message: 'Track not found.' };
        if (track.unlocked) return { ok: true, message: 'Already unlocked!' };

        const life = useLifeStore.getState();
        const cost = life.creative ? 0 : track.unlockCostStars;
        if (cost > 0 && !life.spendCoins(cost)) {
          return {
            ok: false,
            message: `Need ${cost} ⭐ (or complete ${track.workShiftsRequired} work shifts) to unlock "${track.title}".`,
          };
        }

        const nextLib = get().library.map((t) => (t.id === trackId ? { ...t, unlocked: true } : t));
        set({ library: nextLib });
        persist(get());
        soundFX.playSongUnlock();
        useGameStore.getState().showToast(
          `🎵 Unlocked "${track.title}" by ${track.artist}! Transfer it to your MP3 Player via USB.`
        );
        return { ok: true, message: `Unlocked "${track.title}"!` };
      },

      editTrackMetadata: (trackId, patch) => {
        const nextLib = get().library.map((t) => {
          if (t.id !== trackId) return t;
          return {
            ...t,
            title: patch.title !== undefined ? patch.title.trim() || t.title : t.title,
            artist: patch.artist !== undefined ? patch.artist.trim() || t.artist : t.artist,
            album: patch.album !== undefined ? patch.album.trim() || t.album : t.album,
            genre: patch.genre !== undefined ? patch.genre.trim() || t.genre : t.genre,
          };
        });
        set({ library: nextLib });
        persist(get());
        soundFX.playUiClick();
      },

      getUsedStorageMb: () => {
        const state = get();
        const byId = new Map(state.library.map((t) => [t.id, t]));
        let total = 0;
        for (const id of state.syncedTrackIds) {
          total += byId.get(id)?.sizeMb ?? 0;
        }
        return Math.round(total * 10) / 10;
      },

      transferTrackToMp3: async (trackId, instant = false) => {
        const state = get();
        if (!state.usbConnected) {
          return { ok: false, message: 'Plug your Pocket MP3 Player into the computer USB port first!' };
        }
        const track = state.library.find((t) => t.id === trackId);
        if (!track) return { ok: false, message: 'Track not found.' };
        if (!track.unlocked && !useLifeStore.getState().creative) {
          return { ok: false, message: `Unlock "${track.title}" by working first before transferring!` };
        }
        if (state.syncedTrackIds.includes(trackId)) {
          return { ok: true, message: `"${track.title}" is already on your MP3 Player.` };
        }
        if (state.getUsedStorageMb() + track.sizeMb > MP3_CAPACITY_MB) {
          return {
            ok: false,
            message: `MP3 Player storage full (${MP3_CAPACITY_MB} MB max)! Remove a track first.`,
          };
        }

        if (!instant) {
          set({ transferringTrackId: trackId, transferProgress: 10 });
          for (const step of [28, 52, 76, 94, 100]) {
            soundFX.playTransferTick();
            await new Promise((r) => setTimeout(r, 180));
            if (!get().usbConnected) {
              set({ transferringTrackId: null, transferProgress: 0 });
              return { ok: false, message: 'Transfer cancelled — USB disconnected.' };
            }
            set({ transferProgress: step });
          }
        }

        const nextSynced = [...get().syncedTrackIds, trackId];
        set({
          syncedTrackIds: nextSynced,
          transferringTrackId: null,
          transferProgress: 0,
          currentTrackId: get().currentTrackId ?? trackId,
        });
        persist(get());
        soundFX.playTransferComplete();
        return { ok: true, message: `Transferred "${track.title}" to Pocket MP3 Player!` };
      },

      removeTrackFromMp3: (trackId) => {
        const nextSynced = get().syncedTrackIds.filter((id) => id !== trackId);
        const wasCurrent = get().currentTrackId === trackId;
        if (wasCurrent && get().isPlaying) {
          musicPlayerEngine.stop();
        }
        set({
          syncedTrackIds: nextSynced,
          isPlaying: wasCurrent ? false : get().isPlaying,
          currentTrackId: wasCurrent ? nextSynced[0] ?? null : get().currentTrackId,
        });
        persist(get());
        soundFX.playUiClick();
      },

      scanBackendMusicFolder: async () => {
        if (typeof fetch === 'undefined') return 0;
        try {
          const resp = await fetch('/api/music/list', { cache: 'no-store' });
          if (!resp.ok) return 0;
          const data = (await resp.json()) as {
            files?: Array<{ filename: string; url: string; sizeBytes: number }>;
          };
          const files = data.files ?? [];
          if (files.length === 0) return 0;

          const existingById = new Map(get().library.map((t) => [t.id, t]));
          let added = 0;
          for (const f of files) {
            const id = `backend-${f.filename}`;
            if (!existingById.has(id)) {
              const { title, artist } = parseAudioFilename(f.filename);
              existingById.set(id, {
                id,
                title,
                artist,
                album: 'Backend Music Folder',
                genre: 'Custom MP3',
                sourceKind: 'backend_mp3',
                sourceRef: f.url,
                sizeMb: Math.max(0.5, Math.round((f.sizeBytes / (1024 * 1024)) * 10) / 10),
                workShiftsRequired: 0,
                unlockCostStars: 0,
                unlocked: true,
                accentColor: '#ec4899',
              });
              added++;
            }
          }
          if (added > 0) {
            set({ library: Array.from(existingById.values()) });
            persist(get());
          }
          return added;
        } catch {
          return 0;
        }
      },

      importLocalMp3File: async (file) => {
        const id = `upload-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const saved = await saveCustomAudioBlob(id, file);
        if (!saved) {
          return { ok: false, message: 'Could not save audio file to local browser storage.' };
        }
        const { title, artist } = parseAudioFilename(file.name);
        const track: MusicTrack = {
          id,
          title,
          artist,
          album: 'My PC Music',
          genre: 'Imported MP3',
          sourceKind: 'uploaded_mp3',
          sourceRef: id,
          sizeMb: Math.max(0.5, Math.round((file.size / (1024 * 1024)) * 10) / 10),
          workShiftsRequired: 0,
          unlockCostStars: 0,
          unlocked: true,
          accentColor: '#f43f5e',
        };
        set({ library: [...get().library, track] });
        persist(get());
        soundFX.playPop();
        return { ok: true, track, message: `Imported "${track.title}" into HearthSync PC!` };
      },

      deleteCustomTrack: async (trackId) => {
        const track = get().library.find((t) => t.id === trackId);
        if (!track || track.sourceKind === 'procedural') return;
        if (track.sourceKind === 'uploaded_mp3') {
          await deleteCustomAudioBlob(track.sourceRef);
        }
        get().removeTrackFromMp3(trackId);
        set({ library: get().library.filter((t) => t.id !== trackId) });
        persist(get());
      },

      headphonesOn: false,
      setHeadphones: (on) => set({ headphonesOn: on }),
      resumeLast: async () => {
        const s = get(), have = (id?: string | null) => !!id && s.library.some((t) => t.id === id);
        const id = have(s.lastTrackId) ? s.lastTrackId! : have(s.currentTrackId) ? s.currentTrackId! : s.syncedTrackIds.find(have);
        return id ? get().playTrack(id, id === s.lastTrackId ? s.resumeAt ?? 0 : 0) : false;
      },
      pauseHere: () => {
        if (!get().isPlaying) return;
        const resumeAt = musicPlayerEngine.position();
        musicPlayerEngine.stop();
        set({ isPlaying: false, lastTrackId: get().currentTrackId, resumeAt });
        persist(get());
      },
      addToPlayer: async (files) => {
        let n = 0;
        for (const f of files) {
          const r = await get().importLocalMp3File(f);
          if (r.ok && r.track) { set({ syncedTrackIds: [...get().syncedTrackIds, r.track.id] }); n++; }
        }
        persist(get());
        return n;
      },

      playTrack: async (trackId, from = 0) => {
        const state = get();
        if (state.usbConnected) {
          useGameStore.getState().showToast('🔌 Eject your MP3 Player from the PC USB port first to listen!');
          return false;
        }
        const track = state.library.find((t) => t.id === trackId);
        if (!track) return false;
        const creative = useLifeStore.getState().creative;
        const isCloudOrPhysical =
          state.activeDeviceEra !== 'mp3_player' ||
          (state.activeDeviceEra === 'mp3_player' && state.syncedTrackIds.includes(trackId));

        if (!isCloudOrPhysical) {
          useGameStore.getState().showToast('💻 Transfer this song onto your Pocket MP3 Player via USB first!');
          return false;
        }
        if (!track.unlocked && !creative) {
          useGameStore.getState().showToast(`🔒 Unlock "${track.title}" by working first!`);
          return false;
        }

        applyAudioEqForEra(state.activeDeviceEra, state.eqPreset);
        const wasPlaying = state.isPlaying;
        let ok = false;
        if (track.sourceKind === 'procedural') {
          ok = musicPlayerEngine.playProcedural(track.sourceRef, from);
        } else if (track.sourceKind === 'backend_mp3') {
          ok = await musicPlayerEngine.playAudioUrl(track.sourceRef, false, from);
        } else if (track.sourceKind === 'uploaded_mp3') {
          const blob = await loadCustomAudioBlob(track.sourceRef);
          if (blob) {
            const url = URL.createObjectURL(blob);
            ok = await musicPlayerEngine.playAudioUrl(url, true, from);
          }
        }

        if (ok) {
          if (!wasPlaying && state.spatialMode === 'headphones' && !state.headphonesOn) {
            soundFX.playHeadphonesOn();
          }
          set({ isPlaying: true, currentTrackId: trackId, lastTrackId: trackId, resumeAt: from });
          persist(get());
        }
        return ok;
      },

      togglePlay: async () => {
        const state = get();
        if (state.isPlaying) {
          musicPlayerEngine.stop();
          if (state.spatialMode === 'headphones') soundFX.playHeadphonesOff();
          set({ isPlaying: false });
          return;
        }
        const target = state.currentTrackId ?? state.syncedTrackIds[0];
        if (!target) {
          useGameStore.getState().showToast('🎧 Your Pocket MP3 Player is empty — plug into your PC to transfer songs!');
          return;
        }
        await get().playTrack(target);
      },

      stopPlayback: () => {
        musicPlayerEngine.stop();
        set({ isPlaying: false });
      },

      nextTrack: async () => {
        const { syncedTrackIds, currentTrackId } = get();
        if (syncedTrackIds.length === 0) return;
        const idx = currentTrackId ? syncedTrackIds.indexOf(currentTrackId) : -1;
        const nextId = syncedTrackIds[(idx + 1) % syncedTrackIds.length];
        await get().playTrack(nextId);
      },

      prevTrack: async () => {
        const { syncedTrackIds, currentTrackId } = get();
        if (syncedTrackIds.length === 0) return;
        const idx = currentTrackId ? syncedTrackIds.indexOf(currentTrackId) : 0;
        const prevId = syncedTrackIds[(idx - 1 + syncedTrackIds.length) % syncedTrackIds.length];
        await get().playTrack(prevId);
      },

      setVolume: (vol) => {
        const clamped = Math.max(0, Math.min(1, vol));
        musicPlayerEngine.setVolume(clamped);
        set({ volume: clamped });
        persist(get());
      },

      setLeaveCarStereoOn: (on) => {
        set({ leaveCarStereoOn: on });
        persist(get());
      },

      setSpatialState: (spatialMode, parkedCarPos = null) => {
        set({ spatialMode, parkedCarPos });
      },

      isEraUnlocked: (eraId) => {
        if (useLifeStore.getState().creative) return true;
        return !!get().unlockedEras[eraId];
      },

      setActiveDeviceEra: (eraId) => {
        if (!get().isEraUnlocked(eraId)) return false;
        soundFX.playUiClick();
        set({ activeDeviceEra: eraId });
        applyAudioEqForEra(eraId, get().eqPreset);
        persist(get());
        return true;
      },

      unlockEraWithStars: (eraId) => {
        const def = MUSIC_ERAS[eraId];
        if (!def) return { ok: false, message: 'Unknown music player era.' };
        if (get().unlockedEras[eraId]) {
          get().setActiveDeviceEra(eraId);
          return { ok: true, message: `${def.name} is already unlocked!` };
        }
        // Require the previous era in the pathway to be unlocked first (unless Creative mode)
        const life = useLifeStore.getState();
        const idx = MUSIC_ERA_ORDER.indexOf(eraId);
        if (!life.creative && idx > 0) {
          const prevEraId = MUSIC_ERA_ORDER[idx - 1];
          if (!get().unlockedEras[prevEraId]) {
            const prevDef = MUSIC_ERAS[prevEraId];
            return {
              ok: false,
              message: `Unlock ${prevDef.icon} ${prevDef.name} first on the Music Pathway!`,
            };
          }
        }

        const cost = life.creative ? 0 : def.unlockCostStars;
        if (cost > 0 && !life.spendCoins(cost)) {
          return {
            ok: false,
            message: `Need ${cost} ⭐ (or ${def.workShiftsRequired} work shifts) to unlock ${def.name}.`,
          };
        }

        const nextEras = { ...get().unlockedEras, [eraId]: true };
        set({ unlockedEras: nextEras, activeDeviceEra: eraId });
        applyAudioEqForEra(eraId, get().eqPreset);
        persist(get());
        soundFX.playSongUnlock();
        useGameStore.getState().showToast(
          `${def.icon} Unlocked ${def.name}! (${def.audioProfileLabel})`
        );
        return { ok: true, message: `Unlocked ${def.name}!` };
      },

      setActivePhoneApp: (appId) => {
        soundFX.playUiClick();
        set({ activePhoneApp: appId });
        persist(get());
      },

      setEqPreset: (preset) => {
        soundFX.playUiClick();
        set({ eqPreset: preset });
        applyAudioEqForEra(get().activeDeviceEra, preset);
        persist(get());
      },

      resetMp3Store: () => {
        musicPlayerEngine.stop();
        const fresh: PersistedMp3State = {
          library: defaultLibrary(),
          syncedTrackIds: ['synth-maple-morning'],
          workShiftsCompleted: 0,
          volume: 0.55,
          leaveCarStereoOn: true,
          mp3Customization: { ...DEFAULT_MP3_CUSTOMIZATION },
          unlockedEras: defaultUnlockedEras(),
          activeDeviceEra: 'vinyl',
          activePhoneApp: 'streamleaf',
          eqPreset: 'normal',
        };
        set({
          ...fresh,
          pocketOpen: false,
          pcStudioOpen: false,
          mp3EditOpen: false,
          draftCustomization: { ...DEFAULT_MP3_CUSTOMIZATION },
          editPulseSeq: 0,
          usbConnected: false,
          transferringTrackId: null,
          transferProgress: 0,
          isPlaying: false,
          currentTrackId: 'synth-maple-morning',
          spatialMode: 'headphones',
          parkedCarPos: null,
        });
        saveMp3State(fresh);
      },
    };
  })
);
