import type { StructuralAssemblyState } from './structuralTypes';

export type RoomTemplateId = 'living' | 'luthier' | 'garage' | 'showcase';

export interface RoomTemplateItemSpec {
  specId: string;
  dx: number;
  dy: number;
  dz: number;
  rotDeg?: number;
  partStates?: Record<string, boolean>;
  dimmerLevel?: number;
  assembly?: StructuralAssemblyState;
}

export interface RoomTemplateSpec {
  id: RoomTemplateId;
  name: string;
  icon: string;
  description: string;
  recommendedLighting: 'day' | 'golden' | 'night';
  items: readonly RoomTemplateItemSpec[];
}

export const ROOM_TEMPLATES: readonly RoomTemplateSpec[] = [
  {
    id: 'living',
    name: 'Cozy Living Room',
    icon: '🛋️',
    description: 'Furnished living room with shiplap/brick walls, fluted windows, beam, art, sconces & brass dimmer.',
    recommendedLighting: 'golden',
    items: [
      { specId: 'base_wall_shiplap_horiz', dx: -8, dy: 0, dz: -8, assembly: { slots: {}, finishes: { carcass: 'wallpaint_eucalyptus', trim: 'trim_bright_white' } } },
      { specId: 'base_wall_brick_exposed', dx: -4, dy: 0, dz: -8 },
      { specId: 'base_win_casement', dx: 0, dy: 0, dz: -8, partStates: { Door_Leaf_Sash: true }, assembly: { slots: {}, finishes: { carcass: 'wallpaint_linen', glass: 'glass_ribbed_fluted' } } },
      { specId: 'base_wall_slat_wood', dx: 4, dy: 0, dz: -8 },
      { specId: 'base_wall_arch_opening', dx: 8, dy: 0, dz: -8, assembly: { slots: {}, finishes: { carcass: 'wallpaint_greige', trim: 'trim_reclaimed_oak' } } },
      { specId: 'base_win_bay_3panel', dx: -10, dy: 0, dz: -2, rotDeg: 90, assembly: { slots: {}, finishes: { carcass: 'wallpaint_powder_blue', glass: 'glass_tinted_smoke' } } },
      {
        specId: 'base_beam_box',
        dx: 0,
        dy: 8.0,
        dz: -6.5,
        assembly: {
          slots: {
            Socket_Accessory_L: 'mod_beam_bracket_iron_t',
            Socket_Accessory_R: 'mod_beam_bracket_iron_t',
            Socket_Accessory: 'mod_beam_bracket_u_strap',
          },
          finishes: { carcass: 'trim_reclaimed_oak', hardware: 'metal_black' },
        },
      },
      { specId: 'decor_painting_lg', dx: -4, dy: 5.0, dz: -7.68, assembly: { slots: {}, finishes: { accent: 'art_sunset_hills', trim: 'plate_aged_brass' } } },
      { specId: 'decor_mirror_arched', dx: -8, dy: 4.8, dz: -7.74 },
      { specId: 'decor_sconce_globe', dx: -6.2, dy: 5.6, dz: -7.74, partStates: { Lamp_Bulb_Emissive: true } },
      { specId: 'decor_tv_wall_55', dx: 4, dy: 5.2, dz: -7.68, partStates: { TV_Screen_Emissive: true } },
      { specId: 'decor_shelf_floating', dx: 4, dy: 3.1, dz: -7.68 },
      { specId: 'decor_switch_double_fancy', dx: 2.3, dy: 4.0, dz: -7.68, partStates: { Switch_Toggle_L: true }, assembly: { slots: {}, finishes: { trim: 'plate_aged_brass' } } },
      { specId: 'decor_outlet_duplex_fancy', dx: 2.3, dy: 1.4, dz: -7.68, assembly: { slots: {}, finishes: { trim: 'plate_matte_black' } } },
      { specId: 'liv_fireplace_hearth', dx: -4, dy: 0, dz: -7.2, partStates: { Fire_Emissive_Toggle: true } },
      { specId: 'liv_rug_woven_6x4', dx: 0, dy: 0.05, dz: -3.0 },
      { specId: 'liv_sofa_loveseat', dx: 0, dy: 0, dz: -0.8, rotDeg: 180 },
      { specId: 'liv_table_coffee', dx: 0, dy: 0, dz: -3.5 },
      { specId: 'liv_lamp_floor', dx: 5.2, dy: 0, dz: -3.2, partStates: { Lamp_Bulb_Emissive: true } },
    ],
  },
  {
    id: 'luthier',
    name: 'Luthier Workshop',
    icon: '🎸',
    description: 'Guitar-building workshop with workbench, table saw, tool chest, sconces, and 3 modular guitar builds.',
    recommendedLighting: 'golden',
    items: [
      { specId: 'base_wall_brick_exposed', dx: -6, dy: 0, dz: -8 },
      { specId: 'base_wall_slat_wood', dx: -2, dy: 0, dz: -8 },
      { specId: 'base_win_single_hung', dx: 2, dy: 0, dz: -8, partStates: { Slide_Sash: true }, assembly: { slots: {}, finishes: { glass: 'glass_clear' } } },
      { specId: 'base_wall_board_batten', dx: 6, dy: 0, dz: -8, assembly: { slots: {}, finishes: { carcass: 'wallpaint_greige' } } },
      { specId: 'decor_sconce_lantern', dx: -4.2, dy: 5.6, dz: -7.68, partStates: { Lamp_Bulb_Emissive: true } },
      { specId: 'decor_sconce_picture_light', dx: -2, dy: 6.2, dz: -7.68, partStates: { Lamp_Bulb_Emissive: true } },
      { specId: 'decor_guitar_hanger', dx: -2, dy: 5.0, dz: -7.68 },
      { specId: 'decor_switch_double_fancy', dx: 4.5, dy: 4.0, dz: -7.72, partStates: { Switch_Toggle_L: true }, assembly: { slots: {}, finishes: { trim: 'plate_aged_brass' } } },
      { specId: 'base_workbench', dx: -4.5, dy: 0, dz: -5.2 },
      { specId: 'base_tablesaw', dx: 4.5, dy: 0, dz: -4.5, rotDeg: -15 },
      { specId: 'base_tool_chest', dx: -8.5, dy: 0, dz: -5.2, rotDeg: 20 },
      {
        specId: 'base_guitar_body_lp',
        dx: -4.5,
        dy: 3.02,
        dz: -5.0,
        assembly: {
          slots: {
            Socket_Neck: 'mod_guitar_neck_3x3_rosewood',
            Socket_Pickup_Neck: 'mod_guitar_pickup_p90',
            Socket_Pickup_Bridge: 'mod_guitar_pickup_p90',
            Socket_Bridge: 'mod_guitar_bridge_tuneomatic',
            Socket_Strings: 'mod_strings_flatwound',
          },
          finishes: { carcass: 'auto_cherry', trim: 'wood_walnut', hardware: 'metal_brass' },
        },
      },
      {
        specId: 'base_guitar_body_t',
        dx: -1.5,
        dy: 0.1,
        dz: -3.5,
        rotDeg: 10,
        assembly: {
          slots: {
            Socket_Neck: 'mod_guitar_neck_maple',
            Socket_Pickup_Neck: 'mod_guitar_pickup_single',
            Socket_Pickup_Bridge: 'mod_guitar_pickup_humbucker',
            Socket_Bridge: 'mod_guitar_bridge_trem_2pt',
            Socket_Strings: 'mod_strings_nickel_light',
          },
          finishes: { carcass: 'auto_sunflower', trim: 'wood_birch' },
        },
      },
      {
        specId: 'base_guitar_body_acoustic_dread',
        dx: 1.5,
        dy: 0.1,
        dz: -3.5,
        rotDeg: -10,
        assembly: {
          slots: {
            Socket_Neck: 'mod_guitar_neck_classical',
            Socket_Pickup_Neck: 'mod_guitar_pickup_piezo',
            Socket_Bridge: 'mod_guitar_bridge_hardtail',
            Socket_Strings: 'mod_strings_bronze',
          },
          finishes: { carcass: 'wood_pine' },
        },
      },
    ],
  },
  {
    id: 'garage',
    name: '2-Bay Garage',
    icon: '🚗',
    description: 'Two-post lift, floor jack, tool chest, wall switches, and Truck + EV Van bays with live headlights.',
    recommendedLighting: 'night',
    items: [
      { specId: 'arch_garage_door_modern_glass', dx: -4, dy: 0, dz: -11 },
      { specId: 'arch_garage_door_classic', dx: 7, dy: 0, dz: -11 },
      { specId: 'arch_garage_switch_wall', dx: 1.5, dy: 4.2, dz: -10.6 },
      { specId: 'decor_switch_double_fancy', dx: 1.5, dy: 3.1, dz: -10.6, partStates: { Switch_Toggle_L: true }, assembly: { slots: {}, finishes: { trim: 'plate_matte_black' } } },
      { specId: 'decor_sconce_lantern', dx: -9.5, dy: 6.0, dz: -10.6, partStates: { Lamp_Bulb_Emissive: true } },
      { specId: 'decor_sconce_lantern', dx: 12.5, dy: 6.0, dz: -10.6, partStates: { Lamp_Bulb_Emissive: true } },
      { specId: 'base_garage_lift', dx: -4, dy: 0, dz: 1.0 },
      { specId: 'base_tool_chest', dx: -11.2, dy: 0, dz: -2.0, rotDeg: 90 },
      { specId: 'mod_floor_jack', dx: 1.2, dy: 0, dz: 2.0, rotDeg: 30 },
      { specId: 'prop_gas_pump', dx: -12.5, dy: 0, dz: 5.5, rotDeg: 90, partStates: { Lamp_Bulb_Emissive_Top: true } },
      { specId: 'prop_gas_can', dx: -9.8, dy: 0, dz: 4.0, rotDeg: -20 },
      {
        specId: 'base_chassis_truck',
        dx: -4,
        dy: 0,
        dz: 1.0,
        partStates: { Lamp_Bulb_Emissive: true },
        assembly: {
          slots: {
            Socket_Cab: 'mod_truck_cab_crew',
            Socket_Interior: 'mod_interior_classic_bench',
            Socket_Bed: 'mod_truck_bed_short',
            Socket_Engine: 'mod_truck_engine_v8',
            Socket_Transmission: 'mod_trans_transfer_4wd',
            Socket_Wheel_FL: 'mod_wheel_offroad',
            Socket_Wheel_FR: 'mod_wheel_offroad',
            Socket_Wheel_BL: 'mod_wheel_offroad',
            Socket_Wheel_BR: 'mod_wheel_offroad',
            Socket_Headlights: 'mod_light_truck_projector_black',
          },
          finishes: { roof: 'auto_forest', fenders: 'auto_forest', wheels: 'metal_black' },
        },
      },
      {
        specId: 'base_chassis_van',
        dx: 7.5,
        dy: 0,
        dz: 1.5,
        partStates: { Lamp_Bulb_Emissive: true },
        assembly: {
          slots: {
            Socket_Cab: 'mod_truck_cab_extended',
            Socket_Interior: 'mod_interior_luxury_lounge',
            Socket_Bed: 'mod_suv_rear_canopy',
            Socket_Engine: 'mod_engine_ev_dual',
            Socket_Wheel_FL: 'mod_wheel_classic_mesh',
            Socket_Wheel_FR: 'mod_wheel_classic_mesh',
            Socket_Wheel_BL: 'mod_wheel_classic_mesh',
            Socket_Wheel_BR: 'mod_wheel_classic_mesh',
            Socket_Headlights: 'mod_light_suv_matrix',
          },
          finishes: { roof: 'auto_sky', fenders: 'auto_pearl', wheels: 'metal_nickel' },
        },
      },
    ],
  },
];

export function getRoomTemplate(id: string): RoomTemplateSpec | undefined {
  return ROOM_TEMPLATES.find((t) => t.id === id);
}
