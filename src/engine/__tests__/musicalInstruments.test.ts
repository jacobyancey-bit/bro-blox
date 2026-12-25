import { describe, expect, it, beforeEach } from 'vitest';
import { PHASE10_INSTRUMENT_ASSETS, getInteractiveAssetSpec } from '../../data/assets';
import {
  DRUM_PADS,
  getInstrumentProfile,
  INSTRUMENT_PROFILES,
  instrumentAudio,
  isInstrumentSpecId,
  MELODIC_KEYS,
  midiToFreq,
} from '../instrumentAudio';
import {
  DRUM_SAMPLE_MANIFEST,
  MELODIC_SAMPLE_MANIFEST,
} from '../../data/assets/instrumentSampleManifest';
import {
  getCustomizerBlueprintForAsset,
  getStructuralPartsByKind,
  inferFinishChannel,
} from '../../data/assets/structuralTypes';
import { useInteractiveAssetsStore } from '../../store/useInteractiveAssetsStore';

describe('Phase 10 Musical Instruments End-to-End', () => {
  beforeEach(() => {
    useInteractiveAssetsStore.getState().clearAll();
    useInteractiveAssetsStore.getState().setPlayingInstrumentUid(null);
  });

  it('registers all 12 instruments across Keys, Strings, Horns, Woodwinds, and Percussion', () => {
    expect(PHASE10_INSTRUMENT_ASSETS.length).toBe(12);
    const families = new Set(Object.values(INSTRUMENT_PROFILES).map((p) => p.family));
    expect(families).toEqual(new Set(['Keys', 'Strings', 'Horns', 'Woodwinds', 'Percussion']));

    for (const spec of PHASE10_INSTRUMENT_ASSETS) {
      expect(getInteractiveAssetSpec(spec.id)).toBeDefined();
      expect(isInstrumentSpecId(spec.id)).toBe(true);
      expect(getInstrumentProfile(spec.id)).not.toBeNull();
      expect(spec.parts.some((p) => p.nodeName.startsWith('Play_'))).toBe(true);
      expect(spec.sockets.some((s) => s.nodeName === 'Socket_Accessory')).toBe(true);
    }
  });

  it('provides accurate MIDI pitch math, 17-key melodic mapping, and 10 drum pads', () => {
    expect(midiToFreq(69)).toBeCloseTo(440, 4); // A4
    expect(midiToFreq(60)).toBeCloseTo(261.6256, 3); // C4
    expect(MELODIC_KEYS.length).toBe(17);
    expect(DRUM_PADS.length).toBe(10);
  });

  it('wires full color customization and 8 swappable 3D accessories for every instrument', () => {
    const bp = getCustomizerBlueprintForAsset('inst_trumpet_stand');
    expect(bp.title).toBe('Instrument Customizer');
    expect(bp.steps.length).toBe(4);
    expect(bp.steps[3].partKind).toBe('inst_accessory');
    expect(bp.steps[3].socketNames).toEqual(['Socket_Accessory']);

    const accessories = getStructuralPartsByKind('inst_accessory');
    expect(accessories.length).toBe(8);
    expect(accessories.some((a) => a.id === 'part_inst_brass_mute')).toBe(true);
    expect(accessories.some((a) => a.id === 'part_inst_amp_vintage')).toBe(true);
    expect(inferFinishChannel('Accent_BlackKey_01', 'Mat_Ebony')).toBe('accent');
  });

  it('opens Live Instrument Play HUD when clicking/toggling any Play_* node and attaches accessories', () => {
    const st = useInteractiveAssetsStore.getState();
    const uid = st.placeAsset('inst_piano_grand', [10, 0, 10], 0);
    expect(uid).toBeTruthy();

    useInteractiveAssetsStore.getState().togglePart(uid!, 'Play_Keys', 'Play Grand Piano');
    expect(useInteractiveAssetsStore.getState().playingInstrumentUid).toBe(uid);

    // Equip an accessory & custom color
    useInteractiveAssetsStore.getState().setAssetSlot(uid!, 'Socket_Accessory', 'part_inst_candelabra');
    useInteractiveAssetsStore.getState().setAssetFinish(uid!, 'carcass', 'paint_sage');
    const updated = useInteractiveAssetsStore.getState().items.find((i) => i.uid === uid);
    expect(updated?.assembly?.slots.Socket_Accessory).toBe('part_inst_candelabra');
    expect(updated?.assembly?.finishes.carcass).toBe('paint_sage');
  });

  it('ships CC0 studio acoustic sample anchors for all 10 pitched voices and drum pads', () => {
    const pitchedVoices = Object.values(INSTRUMENT_PROFILES)
      .map((p) => p.voice)
      .filter((v) => v !== 'drum_kit');
    for (const v of pitchedVoices) {
      const anchors = MELODIC_SAMPLE_MANIFEST[v];
      expect(anchors?.length ?? 0, `missing anchors for ${v}`).toBeGreaterThanOrEqual(4);
      const nearest = instrumentAudio.findNearestAnchor(v, 64);
      expect(nearest).not.toBeNull();
      expect(nearest!.url.startsWith('/audio/instruments/')).toBe(true);
    }
    expect(Object.keys(DRUM_SAMPLE_MANIFEST).length).toBeGreaterThanOrEqual(9);
  });
});
