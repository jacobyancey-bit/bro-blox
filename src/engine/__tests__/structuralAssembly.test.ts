import fs from 'fs';
import path from 'path';
import { describe, it, expect, beforeEach } from 'vitest';
import { FINISH_PALETTE, getFinishSwatch, getSwatchesByClasses } from '../../data/assets/finishPalette';
import {
  getCustomizerBlueprintForAsset,
  getStructuralPartsByKind,
  inferFinishChannel,
  STRUCTURAL_PART_SPECS,
} from '../../data/assets/structuralTypes';
import { useInteractiveAssetsStore } from '../../store/useInteractiveAssetsStore';

describe('Phase A: Structural Assembly System & Quick-Use Door Presets', () => {
  beforeEach(() => {
    useInteractiveAssetsStore.getState().clearAll();
    useInteractiveAssetsStore.setState({
      selectedAssetUid: null,
      doorPresets: [],
      activeDoorPresetId: null,
    });
  });

  it('provides shared PBR finish swatches across paint, wood, metal, glass, and stone', () => {
    expect(FINISH_PALETTE.length).toBeGreaterThanOrEqual(25);
    expect(getFinishSwatch('paint_sage')?.materialClass).toBe('paint');
    expect(getFinishSwatch('wood_walnut')?.materialClass).toBe('wood');
    expect(getFinishSwatch('metal_brass')?.metalness).toBeGreaterThan(0.5);
    expect(getFinishSwatch('glass_frosted')?.opacity).toBeLessThan(1);
    expect(getSwatchesByClasses(['metal', 'wood']).length).toBeGreaterThanOrEqual(10);
  });

  it('infers structural finish channels accurately from mesh and material names', () => {
    expect(inferFinishChannel('Cabinet_Body', 'Mat_Cabinet_Sage')).toBe('carcass');
    expect(inferFinishChannel('Countertop', 'Mat_Counter_Oak')).toBe('countertop');
    expect(inferFinishChannel('Cabinet_Door_L', 'Mat_Cabinet_Sage')).toBe('door');
    expect(inferFinishChannel('Drawer_01_Pull', 'Mat_Brass_Brushed')).toBe('hardware');
    expect(inferFinishChannel('Window_Glass_Pane', 'Mat_Glass_Clear')).toBe('glass');
    expect(inferFinishChannel('Trim_Crown', 'Mat_Oak_Warm')).toBe('trim');
    expect(inferFinishChannel('Insert_Wine_Diag1', 'Mat_Interior_Wood')).toBe('interior');
  });

  it('builds a custom door + hardware, saves it to a Quick-Use Slot, and replicates it across cabinets', () => {
    const store = useInteractiveAssetsStore.getState();
    expect(getStructuralPartsByKind('door').length).toBeGreaterThanOrEqual(5);
    expect(getStructuralPartsByKind('hardware').length).toBeGreaterThanOrEqual(5);

    // 1. Place Cabinet #1 and customize its carcass, door, glass, and hardware
    const cab1 = store.placeAsset('kit_cabinet_base_2', [0, 0, 0], 0)!;
    store.setAssetFinish(cab1, 'carcass', 'paint_cream');
    store.setAssetSlot(cab1, 'Socket_Door_L', 'part_door_glass_frame');
    store.setAssetFinish(cab1, 'door', 'paint_navy');
    store.setAssetSlot(cab1, 'Socket_Glass', 'part_glass_mullion');
    store.setAssetFinish(cab1, 'glass', 'glass_frosted');
    store.setAssetSlot(cab1, 'Socket_Hardware', 'part_hw_cup_pull');
    store.setAssetFinish(cab1, 'hardware', 'metal_brass');

    // 2. Save that unique door + glass + hardware combo to a Quick-Use Slot
    const presetId = store.saveDoorPreset({
      name: 'Navy Mullion Brass',
      doorPartId: 'part_door_glass_frame',
      doorFinishId: 'paint_navy',
      glassPartId: 'part_glass_mullion',
      glassFinishId: 'glass_frosted',
      hardwarePartId: 'part_hw_cup_pull',
      hardwareFinishId: 'metal_brass',
    });

    // 3. Placing Cabinet #2 while the Quick-Use Preset is armed automatically replicates the exact door!
    const cab2 = useInteractiveAssetsStore.getState().placeAsset('kit_cabinet_base_2', [2, 0, 0], 0)!;
    const placed2 = useInteractiveAssetsStore.getState().items.find((it) => it.uid === cab2)!;
    expect(placed2.assembly?.slots.Socket_Door_L).toBe('part_door_glass_frame');
    expect(placed2.assembly?.slots.Socket_Glass).toBe('part_glass_mullion');
    expect(placed2.assembly?.slots.Socket_Hardware).toBe('part_hw_cup_pull');
    expect(placed2.assembly?.finishes.door).toBe('paint_navy');
    expect(placed2.assembly?.finishes.hardware).toBe('metal_brass');

    // 4. Disarm preset, place an unstyled vanity, then replicate the preset onto it with 1 click
    useInteractiveAssetsStore.getState().setActiveDoorPreset(null);
    const vanity = useInteractiveAssetsStore.getState().placeAsset('bath_vanity_sink', [6, 0, 0], 0)!;
    useInteractiveAssetsStore.getState().applyDoorPresetToAsset(vanity, presetId);
    const styledVanity = useInteractiveAssetsStore.getState().items.find((it) => it.uid === vanity)!;
    expect(styledVanity.assembly?.finishes.door).toBe('paint_navy');
    expect(styledVanity.assembly?.finishes.hardware).toBe('metal_brass');
  });

  it('ships real exported .glb files for every structural carcass, chair, chest, door, vehicle, and swappable part', () => {
    const publicDir = path.resolve(process.cwd(), 'public');
    for (const baseFile of [
      'models/structural/cab_carcass_base_2.glb',
      'models/structural/cab_carcass_upper_2.glb',
      'models/structural/furn_office_chair_mod.glb',
      'models/structural/furn_rocking_chair_mod.glb',
      'models/structural/furn_storage_chest_mod.glb',
      'models/structural/arch_door_modular.glb',
      'models/structural/veh_coupe_modular.glb',
    ]) {
      expect(fs.existsSync(path.join(publicDir, baseFile))).toBe(true);
    }
    expect(getStructuralPartsByKind('countertop').length).toBe(3);
    expect(getStructuralPartsByKind('insert').length).toBe(6);
    expect(getStructuralPartsByKind('chair_wheels').length).toBe(3);
    expect(getStructuralPartsByKind('chair_armrest').length).toBe(3);
    expect(getStructuralPartsByKind('veh_tires').length).toBe(3);
    expect(getStructuralPartsByKind('veh_bumpers').length).toBe(3);
    expect(getStructuralPartsByKind('veh_fenders').length).toBe(2);
    expect(getStructuralPartsByKind('veh_skirts').length).toBe(2);
    expect(getStructuralPartsByKind('veh_roof').length).toBe(3);

    // Dynamic per-asset customizer blueprints
    expect(getCustomizerBlueprintForAsset('veh_coupe_modular').steps.map((s) => s.id)).toEqual([
      'body', 'tires', 'bumpers', 'fenders', 'skirts', 'roof', 'glass',
    ]);
    expect(getCustomizerBlueprintForAsset('furn_office_chair_mod').steps.map((s) => s.id)).toEqual([
      'fabric', 'wheels', 'armrests', 'base',
    ]);
    expect(getCustomizerBlueprintForAsset('furn_rocking_chair_mod').steps.map((s) => s.id)).toEqual([
      'frame', 'cushion', 'runners', 'backrest',
    ]);
    expect(getCustomizerBlueprintForAsset('furn_storage_chest_mod').steps.map((s) => s.id)).toEqual([
      'box', 'lid', 'hardware', 'interior',
    ]);

    for (const part of STRUCTURAL_PART_SPECS) {
      expect(part.modelUrl).toBeTruthy();
      const fullPath = path.join(publicDir, part.modelUrl!.replace(/^\/+/, ''));
      expect(fs.existsSync(fullPath)).toBe(true);
    }
  });

  it('wires Phase 11 modular guitar bodies, necks, pickups, bridges & strings for live socket snapping', () => {
    expect(getStructuralPartsByKind('guitar_neck').length).toBe(8);
    expect(getStructuralPartsByKind('guitar_pickup').length).toBe(5);
    expect(getStructuralPartsByKind('guitar_bridge').length).toBe(4);
    expect(getStructuralPartsByKind('guitar_strings').length).toBe(4);

    for (const bodyId of [
      'base_guitar_body',
      'base_guitar_body_t',
      'base_guitar_body_lp',
      'base_guitar_body_offset',
      'base_guitar_body_superstrat',
      'base_guitar_body_semi_hollow',
      'base_guitar_body_hollow_archtop',
      'base_guitar_body_acoustic_dread',
      'base_guitar_body_acoustic_parlor',
    ]) {
      const bp = getCustomizerBlueprintForAsset(bodyId);
      expect(bp.title).toBe('Modular Guitar Builder');
      expect(bp.steps.map((s) => s.id)).toEqual([
        'body', 'pickguard', 'hardware', 'neck', 'pickups', 'bridge', 'strings',
      ]);
    }

    const store = useInteractiveAssetsStore.getState();
    const lpUid = store.placeAsset('base_guitar_body_lp', [0, 0, 0], 0)!;
    store.setAssetSlot(lpUid, 'Socket_Neck', 'mod_guitar_neck_3x3_rosewood');
    store.setAssetSlot(lpUid, 'Socket_Pickup_Neck', 'mod_guitar_pickup_p90');
    store.setAssetSlot(lpUid, 'Socket_Pickup_Bridge', 'mod_guitar_pickup_active');
    store.setAssetSlot(lpUid, 'Socket_Bridge', 'mod_guitar_bridge_tuneomatic');
    store.setAssetSlot(lpUid, 'Socket_Strings', 'mod_strings_flatwound');

    const placed = useInteractiveAssetsStore.getState().items.find((it) => it.uid === lpUid)!;
    expect(placed.assembly?.slots).toMatchObject({
      Socket_Neck: 'mod_guitar_neck_3x3_rosewood',
      Socket_Pickup_Neck: 'mod_guitar_pickup_p90',
      Socket_Pickup_Bridge: 'mod_guitar_pickup_active',
      Socket_Bridge: 'mod_guitar_bridge_tuneomatic',
      Socket_Strings: 'mod_strings_flatwound',
    });
  });

  it('wires Phase 12 truck, sedan & van chassis with all cabs, beds, powertrains, wheels & lighting kits', () => {
    expect(getStructuralPartsByKind('truck_cab').length).toBe(3);
    expect(getStructuralPartsByKind('truck_bed').length).toBe(5);
    expect(getStructuralPartsByKind('truck_engine').length).toBe(3);
    expect(getStructuralPartsByKind('truck_transmission').length).toBe(3);
    expect(getStructuralPartsByKind('truck_wheel').length).toBe(4);
    expect(getStructuralPartsByKind('truck_headlights').length).toBe(12);
    expect(getStructuralPartsByKind('beam_bracket').length).toBe(3);

    const interiorSteps = ['seats_front', 'seats_rear', 'console', 'seatbelt', 'shifter', 'pedals'];
    expect(getCustomizerBlueprintForAsset('base_chassis_truck').steps.map((s) => s.id)).toEqual([
      'frame', 'cab', 'interior', 'bed', 'engine', 'trans', 'wheels', 'lights', ...interiorSteps,
    ]);
    expect(getCustomizerBlueprintForAsset('base_chassis_car_sedan').steps.map((s) => s.id)).toEqual([
      'frame', 'cab', 'interior', 'engine', 'trans', 'wheels', 'lights', ...interiorSteps,
    ]);
    expect(getCustomizerBlueprintForAsset('base_chassis_van').steps.map((s) => s.id)).toEqual([
      'frame', 'cab', 'interior', 'bed', 'engine', 'wheels', 'lights', ...interiorSteps,
    ]);

    const store = useInteractiveAssetsStore.getState();
    const vanUid = store.placeAsset('base_chassis_van', [4, 0, 0], 0)!;
    store.setAssetSlot(vanUid, 'Socket_Cab', 'mod_truck_cab_extended');
    store.setAssetSlot(vanUid, 'Socket_Bed', 'mod_suv_rear_canopy');
    store.setAssetSlot(vanUid, 'Socket_Engine', 'mod_engine_ev_dual');
    store.setAssetSlot(vanUid, 'Socket_Headlights', 'mod_light_suv_matrix');
    const van = useInteractiveAssetsStore.getState().items.find((it) => it.uid === vanUid)!;
    expect(van.assembly?.slots.Socket_Cab).toBe('mod_truck_cab_extended');
    expect(van.assembly?.slots.Socket_Bed).toBe('mod_suv_rear_canopy');
    expect(van.assembly?.slots.Socket_Engine).toBe('mod_engine_ev_dual');
    expect(van.assembly?.slots.Socket_Headlights).toBe('mod_light_suv_matrix');

    // Phase 10 & Phase 13 blueprints
    expect(getCustomizerBlueprintForAsset('base_beam_box').title).toBe('Beam & Bracket Customizer');
    expect(getCustomizerBlueprintForAsset('base_wall_shiplap_horiz').title).toBe('Wall Surface Customizer');
    expect(getCustomizerBlueprintForAsset('base_win_casement').title).toBe('Window & Glass Customizer');
    expect(getCustomizerBlueprintForAsset('decor_painting_lg').title).toBe('Wall Art Customizer');
    expect(getCustomizerBlueprintForAsset('decor_switch_double_fancy').title).toBe('Faceplate Customizer');
  });
});
