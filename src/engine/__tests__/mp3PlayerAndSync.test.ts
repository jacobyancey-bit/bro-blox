import { beforeEach, describe, expect, it } from 'vitest';
import {
  BUILTIN_TRACKS,
  MP3_CAPACITY_MB,
  parseAudioFilename,
  useMusicPlayerStore,
} from '../../store/useMusicPlayerStore';
import { PROCEDURAL_SONGS } from '../musicPlayerEngine';
import { useLifeStore } from '../../store/useLifeStore';
import { useGameStore } from '../../store/useGameStore';

describe('MP3 Player, Work Unlocks, Metadata Editing & PC USB Sync', () => {
  beforeEach(() => {
    useLifeStore.setState({ creative: false });
    useGameStore.setState({ roleplayCoins: 300 });
    useMusicPlayerStore.getState().resetMp3Store();
  });

  it('has valid original zero-copyright procedural patterns for all 6 built-in tracks', () => {
    expect(BUILTIN_TRACKS.length).toBe(6);
    for (const track of BUILTIN_TRACKS) {
      const pattern = PROCEDURAL_SONGS[track.sourceRef];
      expect(pattern).toBeDefined();
      expect(pattern.melody.length).toBeGreaterThan(0);
      expect(pattern.bass.length).toBeGreaterThan(0);
      expect(pattern.chords.length).toBeGreaterThan(0);
    }
  });

  it('parses real-world MP3 filenames into Song Title and Artist Name', () => {
    expect(parseAudioFilename('Cozy Beats - Morning Coffee.mp3')).toEqual({
      artist: 'Cozy Beats',
      title: 'Morning Coffee',
    });
    expect(parseAudioFilename('Sunset_Drive.wav')).toEqual({
      artist: 'Custom MP3',
      title: 'Sunset Drive',
    });
  });

  it('unlocks new songs progressively as the player completes work shifts', () => {
    const store = useMusicPlayerStore.getState();
    expect(store.library.filter((t) => t.unlocked).length).toBe(1);

    const unlocked1 = store.recordWorkCompleted(1);
    expect(unlocked1.map((t) => t.id)).toEqual(['synth-hearth-groove']);

    const unlockedMore = useMusicPlayerStore.getState().recordWorkCompleted(4);
    expect(unlockedMore.length).toBe(4);
    expect(useMusicPlayerStore.getState().library.every((t) => t.unlocked)).toBe(true);
  });

  it('enforces real-life USB plug-in, transfer, metadata editing, and storage tracking', async () => {
    const store = useMusicPlayerStore.getState();

    // Unlock Track 2 by working
    store.recordWorkCompleted(1);

    // Transfer fails until USB is plugged in
    const noUsb = await useMusicPlayerStore.getState().transferTrackToMp3('synth-hearth-groove', true);
    expect(noUsb.ok).toBe(false);
    expect(noUsb.message).toContain('USB');

    // Plug in USB, edit artist/title metadata, and transfer
    useMusicPlayerStore.getState().connectUsb();
    expect(useMusicPlayerStore.getState().usbConnected).toBe(true);

    useMusicPlayerStore.getState().editTrackMetadata('synth-hearth-groove', {
      title: 'My Custom Groove',
      artist: 'DJ Jacob',
      album: 'Workshop Mixtape',
    });
    const edited = useMusicPlayerStore.getState().library.find((t) => t.id === 'synth-hearth-groove')!;
    expect(edited.title).toBe('My Custom Groove');
    expect(edited.artist).toBe('DJ Jacob');
    expect(edited.album).toBe('Workshop Mixtape');

    const okRes = await useMusicPlayerStore.getState().transferTrackToMp3('synth-hearth-groove', true);
    expect(okRes.ok).toBe(true);
    expect(useMusicPlayerStore.getState().syncedTrackIds).toContain('synth-hearth-groove');
    expect(useMusicPlayerStore.getState().getUsedStorageMb()).toBeGreaterThan(3.4);
    expect(useMusicPlayerStore.getState().getUsedStorageMb()).toBeLessThanOrEqual(MP3_CAPACITY_MB);

    // Safe eject USB
    useMusicPlayerStore.getState().ejectUsb();
    expect(useMusicPlayerStore.getState().usbConnected).toBe(false);
  });

  it('supports live real-time MP3 customization draft, reset, and saving as default build', () => {
    const store = useMusicPlayerStore.getState();
    store.openMp3Editor();
    expect(useMusicPlayerStore.getState().mp3EditOpen).toBe(true);

    const pulseBefore = useMusicPlayerStore.getState().editPulseSeq;
    useMusicPlayerStore.getState().updateDraftCustomization({
      holderStyle: 'armband',
      holderTexture: 'leather',
      charm: 'crystal',
      headphoneStyle: 'cat_ear_bluetooth',
      headphoneColor: '#e07a9a',
    });

    // Live draft updates immediately without overwriting saved default yet
    expect(useMusicPlayerStore.getState().editPulseSeq).toBe(pulseBefore + 1);
    expect(useMusicPlayerStore.getState().draftCustomization.headphoneStyle).toBe('cat_ear_bluetooth');
    expect(useMusicPlayerStore.getState().mp3Customization.headphoneStyle).toBe('cozy_over_ear');

    // Resetting reverts draft to saved default
    useMusicPlayerStore.getState().resetDraftToDefault();
    expect(useMusicPlayerStore.getState().draftCustomization.headphoneStyle).toBe('cozy_over_ear');

    // Pick new accessories & save as default build
    useMusicPlayerStore.getState().updateDraftCustomization({
      holderStyle: 'car_dash_mount',
      holderTexture: 'carbon_weave',
      charm: 'anchor',
      headphoneStyle: 'bluetooth_earbuds',
    });
    useMusicPlayerStore.getState().saveDefaultCustomization();
    expect(useMusicPlayerStore.getState().mp3Customization.holderStyle).toBe('car_dash_mount');
    expect(useMusicPlayerStore.getState().mp3Customization.holderTexture).toBe('carbon_weave');
    expect(useMusicPlayerStore.getState().mp3Customization.charm).toBe('anchor');
    expect(useMusicPlayerStore.getState().mp3Customization.headphoneStyle).toBe('bluetooth_earbuds');
  });

  it('progresses through the 5-era Music Pathway (Vinyl -> Walkman -> CD -> MP3 -> Smartphone Apps)', () => {
    const store = useMusicPlayerStore.getState();

    // Starts on Vinyl Turntable
    expect(store.activeDeviceEra).toBe('vinyl');
    expect(store.isEraUnlocked('vinyl')).toBe(true);
    expect(store.isEraUnlocked('walkman')).toBe(false);
    expect(store.isEraUnlocked('smartphone')).toBe(false);

    // Cannot skip straight to Smartphone before unlocking prior eras
    const skipAttempt = store.unlockEraWithStars('smartphone');
    expect(skipAttempt.ok).toBe(false);

    // Unlock Walkman with Stars
    const walkmanRes = useMusicPlayerStore.getState().unlockEraWithStars('walkman');
    expect(walkmanRes.ok).toBe(true);
    expect(useMusicPlayerStore.getState().activeDeviceEra).toBe('walkman');

    // Working 5 shifts unlocks CD Player, MP3 Player, and Smartphone Hub automatically
    useMusicPlayerStore.getState().recordWorkCompleted(5);
    expect(useMusicPlayerStore.getState().isEraUnlocked('cd_player')).toBe(true);
    expect(useMusicPlayerStore.getState().isEraUnlocked('mp3_player')).toBe(true);
    expect(useMusicPlayerStore.getState().isEraUnlocked('smartphone')).toBe(true);
    expect(useMusicPlayerStore.getState().activeDeviceEra).toBe('smartphone');

    // Switch Smartphone Music Apps & CozyCast EQ Presets
    useMusicPlayerStore.getState().setActivePhoneApp('creekfm');
    expect(useMusicPlayerStore.getState().activePhoneApp).toBe('creekfm');
    useMusicPlayerStore.getState().setActivePhoneApp('cozycast');
    useMusicPlayerStore.getState().setEqPreset('vinyl_warm');
    expect(useMusicPlayerStore.getState().eqPreset).toBe('vinyl_warm');
  });
});
