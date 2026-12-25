import { describe, it, expect, beforeEach } from 'vitest';
import { useInteractiveAssetsStore } from '../../store/useInteractiveAssetsStore';
import { useTileLabStore } from '../../store/useTileLabStore';
import { ROOM_TEMPLATES } from '../../data/assets/roomTemplates';
import { getInteractiveAssetSpec } from '../../data/assets';
import { evaluateMaintenanceAccess } from '../maintenanceLoops';
import { cueForPartNode, playInteractiveCue } from '../interactiveAudio';
import { clearInteractiveRoomStorage } from '../interactiveAssetsSave';

describe('Interactive Lighting, Persistent Save/Load, Maintenance Loops & Audio/Particles', () => {
  beforeEach(() => {
    clearInteractiveRoomStorage();
    useInteractiveAssetsStore.getState().clearAll();
    useInteractiveAssetsStore.setState({
      selectedAssetUid: null,
      doorPresets: [],
      activeDoorPresetId: null,
      equippedTool: 'mod_tool_screwdriver',
      maintenanceEnforced: false,
      lastAssemblyBurst: null,
    });
  });

  it('hooks decor_switch_single_fancy & decor_switch_double_fancy to toggle and dim nearby sconces, lamps & Phase 12 vehicle lights', () => {
    const st = useInteractiveAssetsStore.getState();
    const swDouble = st.placeAsset('decor_switch_double_fancy', [0, 4, 0], 0)!;
    const sconce = st.placeAsset('decor_sconce_globe', [4, 5, 0], 0)!;
    const truck = st.placeAsset('base_chassis_truck', [10, 0, 4], 0)!;
    st.setAssetSlot(truck, 'Socket_Headlights', 'mod_light_truck_projector_black');
    const farLamp = st.placeAsset('liv_lamp_table', [60, 0, 60], 0)!;

    // Lamps now light up when placed (town light rule), so start from everything off.
    useInteractiveAssetsStore.setState((s) => ({ items: s.items.map((i) => ({ ...i, partStates: { ...i.partStates, Lamp_Bulb_Emissive: false } })) }));

    // Left toggle turns nearby sconce & truck headlights ON (far lamp untouched)
    useInteractiveAssetsStore.getState().togglePart(swDouble, 'Switch_Toggle_L', 'Flip Left Switch');
    let items = useInteractiveAssetsStore.getState().items;
    expect(items.find((i) => i.uid === sconce)?.partStates.Lamp_Bulb_Emissive).toBe(true);
    expect(items.find((i) => i.uid === truck)?.partStates.Lamp_Bulb_Emissive).toBe(true);
    expect(items.find((i) => i.uid === farLamp)?.partStates.Lamp_Bulb_Emissive).toBe(false);

    // Right toggle (dimmer) steps dimmerLevel from 1.0 -> 0.55 -> 0.25 -> 1.0
    useInteractiveAssetsStore.getState().togglePart(swDouble, 'Switch_Toggle_R', 'Flip Right Switch');
    items = useInteractiveAssetsStore.getState().items;
    expect(items.find((i) => i.uid === sconce)?.dimmerLevel).toBe(0.55);
    expect(items.find((i) => i.uid === truck)?.dimmerLevel).toBe(0.55);

    useInteractiveAssetsStore.getState().togglePart(swDouble, 'Play_DimmerKnob', 'Dimmer');
    items = useInteractiveAssetsStore.getState().items;
    expect(items.find((i) => i.uid === sconce)?.dimmerLevel).toBe(0.25);

    // Single switch turns nearby lights OFF
    const swSingle = st.placeAsset('decor_switch_single_fancy', [1, 4, 0], 0)!;
    // Flip once to ON, then once to OFF
    useInteractiveAssetsStore.getState().togglePart(swSingle, 'Switch_Toggle', 'Flip Light Switch');
    useInteractiveAssetsStore.getState().togglePart(swSingle, 'Switch_Toggle', 'Flip Light Switch');
    items = useInteractiveAssetsStore.getState().items;
    expect(items.find((i) => i.uid === sconce)?.partStates.Lamp_Bulb_Emissive).toBe(false);
    expect(items.find((i) => i.uid === truck)?.partStates.Lamp_Bulb_Emissive).toBe(false);
  });

  it('serializes and restores placed InteractiveAssetSpecs, Socket_* attachments & buildSwatches finishes via JSON', () => {
    const st = useInteractiveAssetsStore.getState();
    const lp = st.placeAsset('base_guitar_body_lp', [2, 0, -4], 0.5)!;
    st.setAssetSlot(lp, 'Socket_Neck', 'mod_guitar_neck_3x3_rosewood');
    st.setAssetSlot(lp, 'Socket_Bridge', 'mod_guitar_bridge_tuneomatic');
    st.setAssetSlot(lp, 'Socket_Strings', 'mod_strings_flatwound');
    st.setAssetFinish(lp, 'carcass', 'auto_cherry');

    const wall = st.placeAsset('base_wall_shiplap_horiz', [0, 0, -8], 0)!;
    st.setAssetFinish(wall, 'carcass', 'wallpaint_eucalyptus');
    st.setAssetFinish(wall, 'trim', 'trim_bright_white');

    const json = useInteractiveAssetsStore.getState().exportRoomJson();
    useInteractiveAssetsStore.getState().clearAll();
    expect(useInteractiveAssetsStore.getState().items.length).toBe(0);

    const res = useInteractiveAssetsStore.getState().importRoomJson(json);
    expect(res.imported).toBe(2);
    expect(res.skipped).toBe(0);

    const restoredLp = useInteractiveAssetsStore.getState().items.find((i) => i.specId === 'base_guitar_body_lp')!;
    expect(restoredLp.assembly?.slots.Socket_Neck).toBe('mod_guitar_neck_3x3_rosewood');
    expect(restoredLp.assembly?.slots.Socket_Bridge).toBe('mod_guitar_bridge_tuneomatic');
    expect(restoredLp.assembly?.slots.Socket_Strings).toBe('mod_strings_flatwound');
    expect(restoredLp.assembly?.finishes.carcass).toBe('auto_cherry');

    const restoredWall = useInteractiveAssetsStore.getState().items.find((i) => i.specId === 'base_wall_shiplap_horiz')!;
    expect(restoredWall.assembly?.finishes.carcass).toBe('wallpaint_eucalyptus');
  });

  it('enforces Phase 9 MaintenanceTier rules (workbench, tablesaw, garage lift & carried field tools)', () => {
    const st = useInteractiveAssetsStore.getState();
    const truckPos: [number, number, number] = [0, 0, 0];

    // Heavy engine swap blocked without base_garage_lift when enforced
    const blockedEngine = evaluateMaintenanceAccess('truck_engine', truckPos, [], 'mod_tool_wrench', true);
    expect(blockedEngine.allowed).toBe(false);
    expect(blockedEngine.requirement.stationSpecId).toBe('base_garage_lift');

    // Placing base_garage_lift within range unlocks engine swap
    st.placeAsset('base_garage_lift', [6, 0, 2], 0);
    const allowedEngine = evaluateMaintenanceAccess(
      'truck_engine',
      truckPos,
      useInteractiveAssetsStore.getState().items,
      'mod_tool_wrench',
      true
    );
    expect(allowedEngine.allowed).toBe(true);

    // Guitar neck swap requires base_workbench; beam bracket requires base_tablesaw
    expect(evaluateMaintenanceAccess('guitar_neck', truckPos, [], 'mod_tool_screwdriver', true).allowed).toBe(false);
    st.placeAsset('base_workbench', [3, 0, 0], 0);
    expect(
      evaluateMaintenanceAccess('guitar_neck', truckPos, useInteractiveAssetsStore.getState().items, null, true).allowed
    ).toBe(true);

    expect(evaluateMaintenanceAccess('beam_bracket', truckPos, [], 'mod_tool_hammer', true).allowed).toBe(false);
    st.placeAsset('base_tablesaw', [4, 0, 0], 0);
    expect(
      evaluateMaintenanceAccess('beam_bracket', truckPos, useInteractiveAssetsStore.getState().items, null, true).allowed
    ).toBe(true);

    // Field tool swaps (guitar pickups, headlights) succeed anywhere with carried screwdriver/wrench/drill
    expect(evaluateMaintenanceAccess('guitar_pickup', truckPos, [], null, true).allowed).toBe(false);
    expect(evaluateMaintenanceAccess('guitar_pickup', truckPos, [], 'mod_tool_screwdriver', true).allowed).toBe(true);
    expect(evaluateMaintenanceAccess('truck_headlights', truckPos, [], 'mod_tool_drill', true).allowed).toBe(true);
  });

  it('emits workshop dust particle burst on socket snaps and maps audio cues cleanly', () => {
    expect(cueForPartNode('Switch_Toggle')).toBe('switch_click');
    expect(cueForPartNode('Play_DimmerKnob')).toBe('dimmer_tick');
    expect(cueForPartNode('Slide_Sash', 'slide')).toBe('wood_slide');
    expect(cueForPartNode('Door_Leaf_Sash', 'hinge')).toBe('wood_hinge');
    expect(() => playInteractiveCue('power_tool')).not.toThrow();

    const st = useInteractiveAssetsStore.getState();
    const lp = st.placeAsset('base_guitar_body_lp', [3, 0, 5], 0)!;
    st.setAssetSlot(lp, 'Socket_Neck', 'mod_guitar_neck_maple');
    const burst = useInteractiveAssetsStore.getState().lastAssemblyBurst;
    expect(burst).not.toBeNull();
    expect(burst!.pos).toEqual([3, 0, 5]);
  });

  it('loads starter room templates (Cozy Living Room, Luthier Workshop, 2-Bay Garage) and switches Day/Golden/Night lighting', () => {
    expect(ROOM_TEMPLATES.map((t) => t.id)).toEqual(['living', 'luthier', 'garage']);
    for (const tpl of ROOM_TEMPLATES) {
      for (const item of tpl.items) {
        expect(getInteractiveAssetSpec(item.specId), `Invalid specId ${item.specId} in ${tpl.id}`).toBeDefined();
      }
      useInteractiveAssetsStore.getState().loadRoomTemplate(tpl.id, 16, 0, 16);
      expect(useInteractiveAssetsStore.getState().items.length).toBe(tpl.items.length);
    }

    const lab = useTileLabStore.getState();
    lab.setLightingPreset('golden');
    expect(useTileLabStore.getState().lightingPreset).toBe('golden');
    lab.setLightingPreset('night');
    expect(useTileLabStore.getState().lightingPreset).toBe('night');
    lab.setLightingPreset('day');
    expect(useTileLabStore.getState().lightingPreset).toBe('day');
  });
});
