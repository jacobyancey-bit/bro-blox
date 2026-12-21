import type { FinishMaterialClass } from './finishPalette';

export type StructuralFinishChannel =
  | 'carcass'
  | 'door'
  | 'countertop'
  | 'hardware'
  | 'glass'
  | 'trim'
  | 'interior'
  | 'fabric'
  | 'wheels'
  | 'armrest'
  | 'runners'
  | 'backrest'
  | 'lid'
  | 'bumpers'
  | 'fenders'
  | 'skirts'
  | 'roof'
  | 'accent'
  /** Never recolored by the customizer (mirror silvering, live foliage, lit bulbs). */
  | 'locked';

export type StructuralPartKind =
  | 'door'
  | 'drawer'
  | 'glass'
  | 'hardware'
  | 'countertop'
  | 'trim'
  | 'insert'
  | 'chair_wheels'
  | 'chair_armrest'
  | 'rocker_runners'
  | 'rocker_backrest'
  | 'chest_lid'
  | 'chest_insert'
  | 'veh_tires'
  | 'veh_bumpers'
  | 'veh_fenders'
  | 'veh_skirts'
  | 'veh_roof'
  | 'inst_accessory'
  | 'workshop_tool'
  | 'guitar_neck'
  | 'guitar_pickup'
  | 'guitar_bridge'
  | 'guitar_strings'
  | 'beam_bracket'
  | 'truck_cab'
  | 'truck_bed'
  | 'truck_engine'
  | 'truck_transmission'
  | 'truck_wheel'
  | 'truck_headlights'
  | 'vehicle_interior'
  | 'vehicle_seat_front'
  | 'vehicle_seat_rear'
  | 'vehicle_seatbelt'
  | 'vehicle_console'
  | 'vehicle_steering_wheel'
  | 'vehicle_shifter'
  | 'vehicle_pedals'
  | 'vehicle_dashboard'
  | 'vehicle_gauges'
  | 'vehicle_radio'
  | 'vehicle_doorpanel'
  | 'vehicle_floormat'
  | 'vehicle_overhead'
  | 'vehicle_suspension'
  | 'vehicle_brakes'
  | 'vehicle_exhaust'
  | 'vehicle_engine_bay'
  | 'vehicle_fuel_tank'
  | 'vehicle_bumper'
  | 'vehicle_exterior_trim'
  | 'vehicle_bed_addon'
  | 'vehicle_light_pkg'
  | 'vehicle_cabin_acc';

export interface StructuralPartSpec {
  id: string;
  name: string;
  kind: StructuralPartKind;
  /** Exported .glb path under public/models/structural/ */
  modelUrl: string | null;
  finishChannel: StructuralFinishChannel;
  /** Socket names this part can attach into */
  allowedSockets: readonly string[];
  /** Nested child sockets exposed inside this part (e.g. a door exposes Socket_Hardware & Socket_Glass) */
  childSockets?: readonly string[];
}

export interface StructuralAssemblyState {
  /** Socket nodeName -> child StructuralPartSpec id (or null for open/empty slot) */
  slots: Record<string, string | null>;
  /** StructuralFinishChannel -> FinishSwatch id */
  finishes: Partial<Record<StructuralFinishChannel, string>>;
}

/**
 * A reusable player-crafted Door Preset saved to a Quick-Use Slot.
 */
export interface DoorAssemblyPreset {
  id: string;
  name: string;
  doorPartId: string | null;
  doorFinishId: string;
  glassPartId: string | null;
  glassFinishId: string | null;
  hardwarePartId: string | null;
  hardwareFinishId: string;
}

export interface CustomizerStepSpec {
  id: string;
  label: string;
  finishChannel: StructuralFinishChannel;
  swatchClasses: readonly FinishMaterialClass[];
  /** Optional socket(s) controlled by this step (e.g. ['Socket_Wheels'] or ['Socket_Door_L', 'Socket_Door_R', 'Socket_Door_Leaf']) */
  socketNames?: readonly string[];
  /** Optional part kind to list in the style picker */
  partKind?: StructuralPartKind;
  /** Label for the empty/none option when removable (e.g. "None (Open Shelf)") */
  noneLabel?: string;
}

export interface AssetCustomizerBlueprint {
  title: string;
  showDoorPresets: boolean;
  steps: readonly CustomizerStepSpec[];
}

/**
 * Classifies a Blender/Three.js mesh or material name into a StructuralFinishChannel
 * so per-layer paint/wood/fabric/metal/glass/auto finishes work universally across all assets.
 */
export function inferFinishChannel(meshName: string, materialName: string): StructuralFinishChannel {
  const m = materialName.toLowerCase();
  const n = meshName.toLowerCase();

  if (n.includes('mirror_surface') || n.includes('foliage') || n.includes('lamp_bulb')) return 'locked';
  if (m.includes('glass') || n.includes('glass') || n.includes('pane')) return 'glass';
  if (n.includes('accent_') || n.includes('blackkey') || n.includes('cymbal') || n.includes('bar_') || n.includes('chinrest') || n.includes('valvecap')) return 'accent';
  if (m.includes('fabric') || n.includes('fabric_') || n.includes('cushion')) return 'fabric';
  if (m.includes('wheel') || n.includes('wheel_') || n.includes('_rim') || n.includes('hubcap')) return 'wheels';
  if (m.includes('armrest') || n.includes('arm_')) return 'armrest';
  if (m.includes('bumper') || n.includes('bumper_') || n.includes('bullbar')) return 'bumpers';
  if (m.includes('fender') || n.includes('fender_')) return 'fenders';
  if (m.includes('skirt') || n.includes('skirt_')) return 'skirts';
  if (m.includes('roof') || n.includes('roof_')) return 'roof';
  if (m.includes('chest_lid') || n.includes('chest_lid')) return 'lid';
  if (m.includes('runner') || n.includes('runner_')) return 'runners';
  if (m.includes('rocker_back') || n.includes('back_spindle') || n.includes('back_slat') || n.includes('back_crest')) {
    return 'backrest';
  }
  if (m.includes('interior') || n.includes('insert_') || n.includes('shelf') || n.includes('basket') || n.includes('rack')) {
    return 'interior';
  }
  if (
    m.includes('brass') ||
    m.includes('iron') ||
    m.includes('chrome') ||
    m.includes('metal') ||
    m.includes('hardware') ||
    n.includes('pull') ||
    n.includes('knob') ||
    n.includes('handle') ||
    n.includes('faucet') ||
    n.includes('hinge') ||
    n.includes('strap')
  ) {
    return 'hardware';
  }
  if (m.includes('counter') || n.includes('counter') || n.includes('vanity_top')) return 'countertop';
  if (n.includes('door') || n.includes('drawer') || n.includes('sash')) return 'door';
  if (n.includes('trim') || n.includes('crown') || n.includes('baseboard') || n.includes('rail')) return 'trim';
  return 'carcass';
}

/**
 * Dynamic structural customizer blueprint per asset type (Cabinets, Doors, Office Chairs,
 * Rocking Chairs, Storage Chests, Vehicles, and general furniture).
 */
export function getCustomizerBlueprintForAsset(specId: string): AssetCustomizerBlueprint {
  if (specId.startsWith('base_guitar_body')) {
    return {
      title: 'Modular Guitar Builder',
      showDoorPresets: false,
      steps: [
        {
          id: 'body',
          label: '1. Body Finish',
          finishChannel: 'carcass',
          swatchClasses: ['wood', 'paint', 'auto'],
        },
        {
          id: 'pickguard',
          label: '2. Pickguard',
          finishChannel: 'accent',
          swatchClasses: ['paint', 'wood', 'metal'],
        },
        {
          id: 'hardware',
          label: '3. Hardware',
          finishChannel: 'hardware',
          swatchClasses: ['metal', 'paint'],
        },
        {
          id: 'neck',
          label: '4. Neck',
          finishChannel: 'trim',
          swatchClasses: ['wood', 'paint'],
          socketNames: ['Socket_Neck'],
          partKind: 'guitar_neck',
          noneLabel: 'Body Only',
        },
        {
          id: 'pickups',
          label: '5. Pickups',
          finishChannel: 'hardware',
          swatchClasses: ['metal', 'paint'],
          socketNames: ['Socket_Pickup_Neck', 'Socket_Pickup_Bridge'],
          partKind: 'guitar_pickup',
          noneLabel: 'Empty Cavities',
        },
        {
          id: 'bridge',
          label: '6. Bridge',
          finishChannel: 'hardware',
          swatchClasses: ['metal', 'paint'],
          socketNames: ['Socket_Bridge'],
          partKind: 'guitar_bridge',
          noneLabel: 'No Bridge',
        },
        {
          id: 'strings',
          label: '7. Strings',
          finishChannel: 'accent',
          swatchClasses: ['metal', 'paint'],
          socketNames: ['Socket_Strings'],
          partKind: 'guitar_strings',
          noneLabel: 'Unstrung',
        },
      ],
    };
  }
  if (specId.startsWith('base_chassis_')) {
    const isSedan = specId === 'base_chassis_car_sedan';
    const isVan = specId === 'base_chassis_van';
    const title = isSedan
      ? 'Modular Sedan Builder'
      : isVan
        ? 'Modular Van Builder'
        : 'Modular Truck Builder';
    const steps: CustomizerStepSpec[] = [
      {
        id: 'frame',
        label: '1. Frame',
        finishChannel: 'carcass',
        swatchClasses: ['metal', 'auto', 'paint'],
      },
      {
        id: 'cab',
        label: '2. Cab',
        finishChannel: 'roof',
        swatchClasses: ['auto', 'paint', 'metal'],
        socketNames: ['Socket_Cab'],
        partKind: 'truck_cab',
        noneLabel: 'Chassis Only',
      },
      {
        id: 'interior',
        label: '3. Interior',
        finishChannel: 'interior',
        swatchClasses: ['fabric', 'wood', 'paint', 'auto'],
        socketNames: ['Socket_Interior'],
        partKind: 'vehicle_interior',
        noneLabel: 'Stripped Cabin',
      },
    ];
    if (!isSedan) {
      steps.push({
        id: 'bed',
        label: '3. Bed / Shell',
        finishChannel: 'fenders',
        swatchClasses: ['auto', 'paint', 'metal', 'wood'],
        socketNames: ['Socket_Bed'],
        partKind: 'truck_bed',
        noneLabel: 'Flat Frame',
      });
    }
    steps.push({
      id: 'engine',
      label: isSedan ? '3. Engine' : '4. Engine',
      finishChannel: 'hardware',
      swatchClasses: ['metal', 'paint', 'auto'],
      socketNames: ['Socket_Engine'],
      partKind: 'truck_engine',
      noneLabel: 'No Engine',
    });
    if (!isVan) {
      steps.push({
        id: 'trans',
        label: isSedan ? '4. Trans' : '5. Trans',
        finishChannel: 'trim',
        swatchClasses: ['metal', 'paint'],
        socketNames: ['Socket_Transmission'],
        partKind: 'truck_transmission',
        noneLabel: 'No Trans',
      });
    }
    const wheelIdx = steps.length + 1;
    steps.push(
      {
        id: 'wheels',
        label: `${wheelIdx}. 4× Wheels`,
        finishChannel: 'wheels',
        swatchClasses: ['metal', 'paint', 'auto'],
        socketNames: ['Socket_Wheel_FL', 'Socket_Wheel_FR', 'Socket_Wheel_BL', 'Socket_Wheel_BR'],
        partKind: 'truck_wheel',
        noneLabel: 'No Wheels',
      },
      {
        id: 'lights',
        label: `${wheelIdx + 1}. Lighting`,
        finishChannel: 'accent',
        swatchClasses: ['metal', 'paint', 'glass'],
        socketNames: ['Socket_Headlights'],
        partKind: 'truck_headlights',
        noneLabel: 'No Lights',
      },
      {
        id: 'seats_front',
        label: 'Front Seats',
        finishChannel: 'interior',
        swatchClasses: ['fabric', 'paint', 'wood', 'auto'],
        socketNames: ['Socket_Seat_FL', 'Socket_Seat_FR'],
        partKind: 'vehicle_seat_front',
        noneLabel: 'None',
      },
      {
        id: 'seats_rear',
        label: 'Back Seats',
        finishChannel: 'interior',
        swatchClasses: ['fabric', 'paint', 'wood', 'auto'],
        socketNames: ['Socket_Seat_Rear'],
        partKind: 'vehicle_seat_rear',
        noneLabel: 'None',
      },
      {
        id: 'console',
        label: 'Center Console',
        finishChannel: 'interior',
        swatchClasses: ['wood', 'fabric', 'paint', 'metal'],
        socketNames: ['Socket_CenterConsole'],
        partKind: 'vehicle_console',
        noneLabel: 'Open Floor',
      },
      {
        id: 'seatbelt',
        label: 'Seatbelt',
        finishChannel: 'accent',
        swatchClasses: ['fabric', 'paint', 'metal'],
        socketNames: ['Socket_Seatbelt_FL'],
        partKind: 'vehicle_seatbelt',
        noneLabel: 'None',
      },
      {
        id: 'shifter',
        label: 'Shifter',
        finishChannel: 'hardware',
        swatchClasses: ['metal', 'paint', 'wood'],
        socketNames: ['Socket_Shifter'],
        partKind: 'vehicle_shifter',
        noneLabel: 'Column Shift',
      },
      {
        id: 'pedals',
        label: 'Pedals',
        finishChannel: 'hardware',
        swatchClasses: ['metal', 'paint'],
        socketNames: ['Socket_Pedals'],
        partKind: 'vehicle_pedals',
        noneLabel: 'Stock Pedals',
      }
    );
    return {
      title,
      showDoorPresets: false,
      steps,
    };
  }
  if (specId === 'base_beam_box') {
    return {
      title: 'Beam & Bracket Customizer',
      showDoorPresets: false,
      steps: [
        { id: 'beam', label: '1. Timber', finishChannel: 'carcass', swatchClasses: ['wood', 'paint', 'metal'] },
        {
          id: 'brackets_ends',
          label: '2. End Brackets',
          finishChannel: 'hardware',
          swatchClasses: ['metal', 'paint'],
          socketNames: ['Socket_Accessory_L', 'Socket_Accessory_R'],
          partKind: 'beam_bracket',
          noneLabel: 'No End Brackets',
        },
        {
          id: 'bracket_center',
          label: '3. Center Strap',
          finishChannel: 'hardware',
          swatchClasses: ['metal', 'paint'],
          socketNames: ['Socket_Accessory'],
          partKind: 'beam_bracket',
          noneLabel: 'No Center Strap',
        },
      ],
    };
  }
  if (specId.startsWith('base_wall_') || specId.startsWith('base_win_')) {
    const isWin = specId.startsWith('base_win_') || specId === 'base_wall_partition_glass';
    const steps: CustomizerStepSpec[] = [
      { id: 'wall', label: '1. Surface', finishChannel: 'carcass', swatchClasses: ['paint', 'wallpaper', 'siding', 'wood', 'stone'] },
      { id: 'trim', label: '2. Trim', finishChannel: 'trim', swatchClasses: ['paint', 'wood', 'metal'] },
    ];
    if (isWin) {
      steps.push(
        { id: 'sash', label: '3. Sash', finishChannel: 'door', swatchClasses: ['paint', 'wood', 'metal'] },
        { id: 'glass', label: '4. Glass', finishChannel: 'glass', swatchClasses: ['glass'] }
      );
    } else {
      steps.push({ id: 'accent', label: '3. Accent', finishChannel: 'accent', swatchClasses: ['paint', 'stone', 'wood', 'fabric'] });
    }
    return {
      title: isWin ? 'Window & Glass Customizer' : 'Wall Surface Customizer',
      showDoorPresets: false,
      steps,
    };
  }
  if (specId.startsWith('decor_painting_')) {
    return {
      title: 'Wall Art Customizer',
      showDoorPresets: false,
      steps: [
        { id: 'art', label: '1. Art Print', finishChannel: 'accent', swatchClasses: ['art', 'paint'] },
        { id: 'frame', label: '2. Frame', finishChannel: 'trim', swatchClasses: ['wood', 'metal', 'paint'] },
        { id: 'mat', label: '3. Mat Board', finishChannel: 'carcass', swatchClasses: ['paint', 'fabric'] },
      ],
    };
  }
  if (specId.startsWith('decor_switch_') || specId.startsWith('decor_outlet_')) {
    return {
      title: 'Faceplate Customizer',
      showDoorPresets: false,
      steps: [
        { id: 'plate', label: '1. Faceplate', finishChannel: 'trim', swatchClasses: ['metal', 'paint', 'wood'] },
        { id: 'hardware', label: '2. Screws / Toggle', finishChannel: 'hardware', swatchClasses: ['metal'] },
        { id: 'insert', label: '3. Insert', finishChannel: 'carcass', swatchClasses: ['paint', 'metal'] },
      ],
    };
  }
  if (specId === 'base_workbench') {
    return {
      title: 'Workshop Bench Customizer',
      showDoorPresets: false,
      steps: [
        {
          id: 'frame',
          label: '1. Frame',
          finishChannel: 'carcass',
          swatchClasses: ['wood', 'paint'],
        },
        {
          id: 'top',
          label: '2. Benchtop',
          finishChannel: 'countertop',
          swatchClasses: ['wood', 'stone'],
        },
        {
          id: 'hardware',
          label: '3. Vise / Iron',
          finishChannel: 'hardware',
          swatchClasses: ['metal', 'paint'],
        },
        {
          id: 'tool1',
          label: '4. Tool Slot L',
          finishChannel: 'trim',
          swatchClasses: ['wood', 'metal', 'paint'],
          socketNames: ['Socket_Tool_01'],
          partKind: 'workshop_tool',
          noneLabel: 'Empty Hook',
        },
        {
          id: 'tool2',
          label: '5. Tool Slot R',
          finishChannel: 'accent',
          swatchClasses: ['wood', 'metal', 'paint'],
          socketNames: ['Socket_Tool_02'],
          partKind: 'workshop_tool',
          noneLabel: 'Empty Hook',
        },
      ],
    };
  }
  if (specId.startsWith('inst_')) {
    return {
      title: 'Instrument Customizer',
      showDoorPresets: false,
      steps: [
        {
          id: 'body',
          label: '1. Body',
          finishChannel: 'carcass',
          swatchClasses: ['wood', 'paint', 'metal', 'auto'],
        },
        {
          id: 'hardware',
          label: '2. Brass / Trim',
          finishChannel: 'hardware',
          swatchClasses: ['metal', 'wood', 'paint'],
        },
        {
          id: 'accent',
          label: '3. Keys / Detail',
          finishChannel: 'accent',
          swatchClasses: ['paint', 'wood', 'metal', 'fabric'],
        },
        {
          id: 'accessory',
          label: '4. Accessory',
          finishChannel: 'trim',
          swatchClasses: ['wood', 'metal', 'paint', 'fabric'],
          socketNames: ['Socket_Accessory'],
          partKind: 'inst_accessory',
          noneLabel: 'No Accessory',
        },
      ],
    };
  }
  if (specId === 'veh_coupe_modular') {
    return {
      title: 'Vehicle Customizer',
      showDoorPresets: false,
      steps: [
        { id: 'body', label: '1. Body', finishChannel: 'carcass', swatchClasses: ['auto', 'paint'] },
        {
          id: 'tires',
          label: '2. Tires',
          finishChannel: 'wheels',
          swatchClasses: ['metal', 'auto', 'paint'],
          socketNames: ['Socket_Wheels'],
          partKind: 'veh_tires',
        },
        {
          id: 'bumpers',
          label: '3. Bumpers',
          finishChannel: 'bumpers',
          swatchClasses: ['metal', 'auto', 'paint'],
          socketNames: ['Socket_Bumpers'],
          partKind: 'veh_bumpers',
          noneLabel: 'None (Delete)',
        },
        {
          id: 'fenders',
          label: '4. Fenders',
          finishChannel: 'fenders',
          swatchClasses: ['auto', 'paint', 'metal'],
          socketNames: ['Socket_Fenders'],
          partKind: 'veh_fenders',
          noneLabel: 'None',
        },
        {
          id: 'skirts',
          label: '5. Skirts',
          finishChannel: 'skirts',
          swatchClasses: ['auto', 'metal', 'paint'],
          socketNames: ['Socket_SideSkirts'],
          partKind: 'veh_skirts',
          noneLabel: 'None',
        },
        {
          id: 'roof',
          label: '6. Roof',
          finishChannel: 'roof',
          swatchClasses: ['auto', 'paint', 'glass'],
          socketNames: ['Socket_Roof_Top'],
          partKind: 'veh_roof',
          noneLabel: 'Open Convertible',
        },
        { id: 'glass', label: '7. Glass', finishChannel: 'glass', swatchClasses: ['glass'] },
      ],
    };
  }

  if (specId === 'furn_office_chair_mod') {
    return {
      title: 'Office Chair Customizer',
      showDoorPresets: false,
      steps: [
        { id: 'fabric', label: '1. Fabric', finishChannel: 'fabric', swatchClasses: ['fabric', 'paint'] },
        {
          id: 'wheels',
          label: '2. Wheels',
          finishChannel: 'wheels',
          swatchClasses: ['metal', 'auto', 'paint'],
          socketNames: ['Socket_Wheels'],
          partKind: 'chair_wheels',
        },
        {
          id: 'armrests',
          label: '3. Arms',
          finishChannel: 'armrest',
          swatchClasses: ['fabric', 'wood', 'metal', 'paint'],
          socketNames: ['Socket_Armrests'],
          partKind: 'chair_armrest',
          noneLabel: 'Armless',
        },
        { id: 'base', label: '4. Frame', finishChannel: 'hardware', swatchClasses: ['metal', 'paint'] },
      ],
    };
  }

  if (specId === 'furn_rocking_chair_mod') {
    return {
      title: 'Rocking Chair Customizer',
      showDoorPresets: false,
      steps: [
        { id: 'frame', label: '1. Frame', finishChannel: 'carcass', swatchClasses: ['wood', 'paint'] },
        { id: 'cushion', label: '2. Fabric', finishChannel: 'fabric', swatchClasses: ['fabric', 'paint'] },
        {
          id: 'runners',
          label: '3. Runners',
          finishChannel: 'runners',
          swatchClasses: ['wood', 'metal', 'paint'],
          socketNames: ['Socket_Runners'],
          partKind: 'rocker_runners',
        },
        {
          id: 'backrest',
          label: '4. Back',
          finishChannel: 'backrest',
          swatchClasses: ['wood', 'paint'],
          socketNames: ['Socket_Backrest'],
          partKind: 'rocker_backrest',
        },
      ],
    };
  }

  if (specId === 'furn_storage_chest_mod') {
    return {
      title: 'Storage Chest Customizer',
      showDoorPresets: false,
      steps: [
        { id: 'box', label: '1. Box', finishChannel: 'carcass', swatchClasses: ['wood', 'paint'] },
        {
          id: 'lid',
          label: '2. Lid',
          finishChannel: 'lid',
          swatchClasses: ['wood', 'paint'],
          socketNames: ['Socket_Chest_Lid'],
          partKind: 'chest_lid',
          noneLabel: 'Open Bin',
        },
        {
          id: 'hardware',
          label: '3. Hardware',
          finishChannel: 'hardware',
          swatchClasses: ['metal', 'wood'],
          socketNames: ['Socket_Hardware'],
          partKind: 'hardware',
        },
        {
          id: 'interior',
          label: '4. Inside',
          finishChannel: 'interior',
          swatchClasses: ['wood', 'paint', 'fabric'],
          socketNames: ['Socket_Interior'],
          partKind: 'chest_insert',
          noneLabel: 'Empty Box',
        },
      ],
    };
  }

  if (specId === 'arch_door_modular' || specId === 'arch_door_frame_entry') {
    return {
      title: 'Door & Trim Customizer',
      showDoorPresets: true,
      steps: [
        { id: 'frame', label: '1. Frame', finishChannel: 'trim', swatchClasses: ['wood', 'paint'] },
        {
          id: 'door',
          label: '2. Door',
          finishChannel: 'door',
          swatchClasses: ['paint', 'wood'],
          socketNames: ['Socket_Door_Leaf'],
          partKind: 'door',
          noneLabel: 'Open Archway',
        },
        {
          id: 'glass',
          label: '3. Glass',
          finishChannel: 'glass',
          swatchClasses: ['glass'],
          socketNames: ['Socket_Glass'],
          partKind: 'glass',
          noneLabel: 'Solid',
        },
        {
          id: 'hardware',
          label: '4. Hdw',
          finishChannel: 'hardware',
          swatchClasses: ['metal', 'wood'],
          socketNames: ['Socket_Hardware'],
          partKind: 'hardware',
        },
      ],
    };
  }

  // Default: Modular Cabinet / Structural Furniture Blueprint
  return {
    title: 'Structural Customizer',
    showDoorPresets: true,
    steps: [
      { id: 'carcass', label: '1. Base', finishChannel: 'carcass', swatchClasses: ['paint', 'wood'] },
      {
        id: 'countertop',
        label: '2. Top',
        finishChannel: 'countertop',
        swatchClasses: ['wood', 'stone'],
        socketNames: ['Socket_Countertop'],
        partKind: 'countertop',
        noneLabel: 'Open Top',
      },
      {
        id: 'door',
        label: '3. Door',
        finishChannel: 'door',
        swatchClasses: ['paint', 'wood'],
        socketNames: ['Socket_Door_L', 'Socket_Door_R', 'Socket_Door_Leaf'],
        partKind: 'door',
        noneLabel: 'Open Shelf',
      },
      {
        id: 'glass',
        label: '4. Glass',
        finishChannel: 'glass',
        swatchClasses: ['glass'],
        socketNames: ['Socket_Glass'],
        partKind: 'glass',
        noneLabel: 'Solid',
      },
      {
        id: 'hardware',
        label: '5. Hdw',
        finishChannel: 'hardware',
        swatchClasses: ['metal', 'wood'],
        socketNames: ['Socket_Hardware'],
        partKind: 'hardware',
      },
      {
        id: 'interior',
        label: '6. Inside',
        finishChannel: 'interior',
        swatchClasses: ['wood', 'paint', 'metal'],
        socketNames: ['Socket_Interior'],
        partKind: 'insert',
        noneLabel: 'Empty Box',
      },
    ],
  };
}

/**
 * Complete registry of all 42 swappable structural part .glbs (Doors, Countertops, Glass,
 * Hardware, Cabinet Storage Inserts, Chair Wheels/Arms, Rocker Parts, Chest Lids/Trays, Vehicle Parts).
 */
export const STRUCTURAL_PART_SPECS: readonly StructuralPartSpec[] = [
  // --- Countertops ---
  { id: 'part_counter_butcher', name: 'Butcher Block Top', kind: 'countertop', modelUrl: '/models/structural/part_counter_butcher.glb', finishChannel: 'countertop', allowedSockets: ['Socket_Countertop'] },
  { id: 'part_counter_stone', name: 'Stone Slab + Backsplash', kind: 'countertop', modelUrl: '/models/structural/part_counter_stone.glb', finishChannel: 'countertop', allowedSockets: ['Socket_Countertop'] },
  { id: 'part_counter_sink_cutout', name: 'Farmhouse Sink Top', kind: 'countertop', modelUrl: '/models/structural/part_counter_sink_cutout.glb', finishChannel: 'countertop', allowedSockets: ['Socket_Countertop'] },

  // --- Door Fronts (shared across Cabinets & Entry Doors) ---
  { id: 'part_door_slab', name: 'Flat Slab Door', kind: 'door', modelUrl: '/models/structural/part_door_slab.glb', finishChannel: 'door', allowedSockets: ['Socket_Door_L', 'Socket_Door_R', 'Socket_Door_Leaf'], childSockets: ['Socket_Hardware'] },
  { id: 'part_door_shaker', name: 'Shaker Panel Door', kind: 'door', modelUrl: '/models/structural/part_door_shaker.glb', finishChannel: 'door', allowedSockets: ['Socket_Door_L', 'Socket_Door_R', 'Socket_Door_Leaf'], childSockets: ['Socket_Hardware'] },
  { id: 'part_door_arch', name: 'Recessed Arch Door', kind: 'door', modelUrl: '/models/structural/part_door_arch.glb', finishChannel: 'door', allowedSockets: ['Socket_Door_L', 'Socket_Door_R', 'Socket_Door_Leaf'], childSockets: ['Socket_Hardware'] },
  { id: 'part_door_beadboard', name: 'Cottage Beadboard Door', kind: 'door', modelUrl: '/models/structural/part_door_beadboard.glb', finishChannel: 'door', allowedSockets: ['Socket_Door_L', 'Socket_Door_R', 'Socket_Door_Leaf'], childSockets: ['Socket_Hardware'] },
  { id: 'part_door_glass_frame', name: 'Glass-Frame Cutout Door', kind: 'door', modelUrl: '/models/structural/part_door_glass_frame.glb', finishChannel: 'door', allowedSockets: ['Socket_Door_L', 'Socket_Door_R', 'Socket_Door_Leaf'], childSockets: ['Socket_Hardware', 'Socket_Glass'] },

  // --- Glass Inserts ---
  { id: 'part_glass_clear', name: 'Clear Glass Pane', kind: 'glass', modelUrl: '/models/structural/part_glass_clear.glb', finishChannel: 'glass', allowedSockets: ['Socket_Glass'] },
  { id: 'part_glass_frosted', name: 'Frosted Milk Glass', kind: 'glass', modelUrl: '/models/structural/part_glass_frosted.glb', finishChannel: 'glass', allowedSockets: ['Socket_Glass'] },
  { id: 'part_glass_mullion', name: '4-Pane Mullion Glass', kind: 'glass', modelUrl: '/models/structural/part_glass_mullion.glb', finishChannel: 'glass', allowedSockets: ['Socket_Glass'] },

  // --- Hardware Pulls & Knobs (Metal OR Wood!) ---
  { id: 'part_hw_bar_pull', name: 'Modern Bar Pull', kind: 'hardware', modelUrl: '/models/structural/part_hw_bar_pull.glb', finishChannel: 'hardware', allowedSockets: ['Socket_Hardware'] },
  { id: 'part_hw_cup_pull', name: 'Vintage Cup Pull', kind: 'hardware', modelUrl: '/models/structural/part_hw_cup_pull.glb', finishChannel: 'hardware', allowedSockets: ['Socket_Hardware'] },
  { id: 'part_hw_round_knob', name: 'Classic Round Knob', kind: 'hardware', modelUrl: '/models/structural/part_hw_round_knob.glb', finishChannel: 'hardware', allowedSockets: ['Socket_Hardware'] },
  { id: 'part_hw_wood_knob', name: 'Turned Wood Knob', kind: 'hardware', modelUrl: '/models/structural/part_hw_wood_knob.glb', finishChannel: 'hardware', allowedSockets: ['Socket_Hardware'] },
  { id: 'part_hw_ring_pull', name: 'Cottage Ring Pull', kind: 'hardware', modelUrl: '/models/structural/part_hw_ring_pull.glb', finishChannel: 'hardware', allowedSockets: ['Socket_Hardware'] },

  // --- Cabinet Interior Storage Inserts ---
  { id: 'part_insert_shelves_2', name: '2-Tier Shelves', kind: 'insert', modelUrl: '/models/structural/part_insert_shelves_2.glb', finishChannel: 'interior', allowedSockets: ['Socket_Interior'] },
  { id: 'part_insert_shelves_3', name: '3-Tier Pantry Shelves', kind: 'insert', modelUrl: '/models/structural/part_insert_shelves_3.glb', finishChannel: 'interior', allowedSockets: ['Socket_Interior'] },
  { id: 'part_insert_pullout_drawers', name: 'Pull-Out Organizer Drawers', kind: 'insert', modelUrl: '/models/structural/part_insert_pullout_drawers.glb', finishChannel: 'interior', allowedSockets: ['Socket_Interior'] },
  { id: 'part_insert_wine_rack', name: 'Wine & Bottle Cubby Rack', kind: 'insert', modelUrl: '/models/structural/part_insert_wine_rack.glb', finishChannel: 'interior', allowedSockets: ['Socket_Interior'] },
  { id: 'part_insert_plate_rack', name: 'Plate & Dish Divider Rack', kind: 'insert', modelUrl: '/models/structural/part_insert_plate_rack.glb', finishChannel: 'interior', allowedSockets: ['Socket_Interior'] },
  { id: 'part_insert_wire_baskets', name: 'Wire / Woven Baskets', kind: 'insert', modelUrl: '/models/structural/part_insert_wire_baskets.glb', finishChannel: 'interior', allowedSockets: ['Socket_Interior'] },

  // --- Office Chair Wheels & Armrests ---
  { id: 'part_chair_wheels_std', name: 'Classic Dual Casters', kind: 'chair_wheels', modelUrl: '/models/structural/part_chair_wheels_std.glb', finishChannel: 'wheels', allowedSockets: ['Socket_Wheels'] },
  { id: 'part_chair_wheels_sport', name: 'Rollerblade Sport Wheels', kind: 'chair_wheels', modelUrl: '/models/structural/part_chair_wheels_sport.glb', finishChannel: 'wheels', allowedSockets: ['Socket_Wheels'] },
  { id: 'part_chair_wheels_brass', name: 'Stationary Brass Glides', kind: 'chair_wheels', modelUrl: '/models/structural/part_chair_wheels_brass.glb', finishChannel: 'wheels', allowedSockets: ['Socket_Wheels'] },
  { id: 'part_chair_arms_loop', name: 'Modern Loop Arms', kind: 'chair_armrest', modelUrl: '/models/structural/part_chair_arms_loop.glb', finishChannel: 'armrest', allowedSockets: ['Socket_Armrests'] },
  { id: 'part_chair_arms_padded', name: 'Upholstered T-Arms', kind: 'chair_armrest', modelUrl: '/models/structural/part_chair_arms_padded.glb', finishChannel: 'armrest', allowedSockets: ['Socket_Armrests'] },
  { id: 'part_chair_arms_wood', name: 'Sculpted Wood Arms', kind: 'chair_armrest', modelUrl: '/models/structural/part_chair_arms_wood.glb', finishChannel: 'armrest', allowedSockets: ['Socket_Armrests'] },

  // --- Rocking Chair Runners & Backrests ---
  { id: 'part_rocker_runners_wood', name: 'Curved Wood Runners', kind: 'rocker_runners', modelUrl: '/models/structural/part_rocker_runners_wood.glb', finishChannel: 'runners', allowedSockets: ['Socket_Runners'] },
  { id: 'part_rocker_runners_iron', name: 'Modern Iron Sled Base', kind: 'rocker_runners', modelUrl: '/models/structural/part_rocker_runners_iron.glb', finishChannel: 'runners', allowedSockets: ['Socket_Runners'] },
  { id: 'part_rocker_back_spindle', name: 'Spindle Windsor Back', kind: 'rocker_backrest', modelUrl: '/models/structural/part_rocker_back_spindle.glb', finishChannel: 'backrest', allowedSockets: ['Socket_Backrest'] },
  { id: 'part_rocker_back_slat', name: 'Ladder Slat Back', kind: 'rocker_backrest', modelUrl: '/models/structural/part_rocker_back_slat.glb', finishChannel: 'backrest', allowedSockets: ['Socket_Backrest'] },

  // --- Storage Chest Lids & Tray ---
  { id: 'part_chest_lid_flat', name: 'Flat Bench Lid', kind: 'chest_lid', modelUrl: '/models/structural/part_chest_lid_flat.glb', finishChannel: 'lid', allowedSockets: ['Socket_Chest_Lid'] },
  { id: 'part_chest_lid_domed', name: 'Domed Trunk Lid', kind: 'chest_lid', modelUrl: '/models/structural/part_chest_lid_domed.glb', finishChannel: 'lid', allowedSockets: ['Socket_Chest_Lid'] },
  { id: 'part_chest_tray_divider', name: '3-Slot Divider Tray', kind: 'chest_insert', modelUrl: '/models/structural/part_chest_tray_divider.glb', finishChannel: 'interior', allowedSockets: ['Socket_Interior'] },

  // --- Vehicle Tires, Bumpers, Fenders, Side Skirts & Roofs ---
  { id: 'part_veh_tires_street', name: 'Street Alloy Tires', kind: 'veh_tires', modelUrl: '/models/structural/part_veh_tires_street.glb', finishChannel: 'wheels', allowedSockets: ['Socket_Wheels'] },
  { id: 'part_veh_tires_offroad', name: 'Chunky Off-Road Tires', kind: 'veh_tires', modelUrl: '/models/structural/part_veh_tires_offroad.glb', finishChannel: 'wheels', allowedSockets: ['Socket_Wheels'] },
  { id: 'part_veh_tires_whitewall', name: 'Vintage Whitewall Tires', kind: 'veh_tires', modelUrl: '/models/structural/part_veh_tires_whitewall.glb', finishChannel: 'wheels', allowedSockets: ['Socket_Wheels'] },
  { id: 'part_veh_bumpers_chrome', name: 'Classic Chrome Bumpers', kind: 'veh_bumpers', modelUrl: '/models/structural/part_veh_bumpers_chrome.glb', finishChannel: 'bumpers', allowedSockets: ['Socket_Bumpers'] },
  { id: 'part_veh_bumpers_sport', name: 'Sport Aero Splitter & Diffuser', kind: 'veh_bumpers', modelUrl: '/models/structural/part_veh_bumpers_sport.glb', finishChannel: 'bumpers', allowedSockets: ['Socket_Bumpers'] },
  { id: 'part_veh_bumpers_offroad', name: 'Steel Off-Road Bullbar', kind: 'veh_bumpers', modelUrl: '/models/structural/part_veh_bumpers_offroad.glb', finishChannel: 'bumpers', allowedSockets: ['Socket_Bumpers'] },
  { id: 'part_veh_fenders_stock', name: 'Clean Stock Arches', kind: 'veh_fenders', modelUrl: '/models/structural/part_veh_fenders_stock.glb', finishChannel: 'fenders', allowedSockets: ['Socket_Fenders'] },
  { id: 'part_veh_fenders_wide', name: 'Widebody Fender Flares', kind: 'veh_fenders', modelUrl: '/models/structural/part_veh_fenders_wide.glb', finishChannel: 'fenders', allowedSockets: ['Socket_Fenders'] },
  { id: 'part_veh_skirts_sport', name: 'Sport Aero Side Skirts', kind: 'veh_skirts', modelUrl: '/models/structural/part_veh_skirts_sport.glb', finishChannel: 'skirts', allowedSockets: ['Socket_SideSkirts'] },
  { id: 'part_veh_skirts_running', name: 'Side Running Boards', kind: 'veh_skirts', modelUrl: '/models/structural/part_veh_skirts_running.glb', finishChannel: 'skirts', allowedSockets: ['Socket_SideSkirts'] },
  { id: 'part_veh_roof_solid', name: 'Solid Hardtop Roof', kind: 'veh_roof', modelUrl: '/models/structural/part_veh_roof_solid.glb', finishChannel: 'roof', allowedSockets: ['Socket_Roof_Top'] },
  { id: 'part_veh_roof_sunroof', name: 'Tilted Glass Sunroof', kind: 'veh_roof', modelUrl: '/models/structural/part_veh_roof_sunroof.glb', finishChannel: 'roof', allowedSockets: ['Socket_Roof_Top'] },
  { id: 'part_veh_roof_moonroof', name: 'Panoramic Moonroof', kind: 'veh_roof', modelUrl: '/models/structural/part_veh_roof_moonroof.glb', finishChannel: 'roof', allowedSockets: ['Socket_Roof_Top'] },

  // --- Musical Instrument Accessories ---
  { id: 'part_inst_sheet_music', name: 'Sheet Music Stand', kind: 'inst_accessory', modelUrl: '/models/structural/part_inst_sheet_music.glb', finishChannel: 'trim', allowedSockets: ['Socket_Accessory'] },
  { id: 'part_inst_metronome', name: 'Wood Metronome', kind: 'inst_accessory', modelUrl: '/models/structural/part_inst_metronome.glb', finishChannel: 'trim', allowedSockets: ['Socket_Accessory'] },
  { id: 'part_inst_brass_mute', name: 'Brass Bell Mute (Tone FX)', kind: 'inst_accessory', modelUrl: '/models/structural/part_inst_brass_mute.glb', finishChannel: 'trim', allowedSockets: ['Socket_Accessory'] },
  { id: 'part_inst_amp_vintage', name: 'Vintage Tweed Amp (Tone FX)', kind: 'inst_accessory', modelUrl: '/models/structural/part_inst_amp_vintage.glb', finishChannel: 'trim', allowedSockets: ['Socket_Accessory'] },
  { id: 'part_inst_candelabra', name: 'Brass Candelabra', kind: 'inst_accessory', modelUrl: '/models/structural/part_inst_candelabra.glb', finishChannel: 'trim', allowedSockets: ['Socket_Accessory'] },
  { id: 'part_inst_flower_garland', name: 'Botanical Garland', kind: 'inst_accessory', modelUrl: '/models/structural/part_inst_flower_garland.glb', finishChannel: 'trim', allowedSockets: ['Socket_Accessory'] },
  { id: 'part_inst_cowbell', name: 'Percussion Cowbell', kind: 'inst_accessory', modelUrl: '/models/structural/part_inst_cowbell.glb', finishChannel: 'trim', allowedSockets: ['Socket_Accessory'] },
  { id: 'part_inst_music_stool', name: 'Velvet Music Stool', kind: 'inst_accessory', modelUrl: '/models/structural/part_inst_music_stool.glb', finishChannel: 'trim', allowedSockets: ['Socket_Accessory'] },

  // --- Phase 9 Workshop Modular Pegboard Tools ---
  { id: 'mod_tool_hammer', name: 'Craftsman Claw Hammer', kind: 'workshop_tool', modelUrl: '/models/workshop/mod_tool_hammer.glb', finishChannel: 'trim', allowedSockets: ['Socket_Tool_01', 'Socket_Tool_02'] },
  { id: 'mod_tool_screwdriver', name: 'Precision Screwdriver', kind: 'workshop_tool', modelUrl: '/models/workshop/mod_tool_screwdriver.glb', finishChannel: 'accent', allowedSockets: ['Socket_Tool_01', 'Socket_Tool_02'] },
  { id: 'mod_tool_wrench', name: 'Combination Wrench', kind: 'workshop_tool', modelUrl: '/models/workshop/mod_tool_wrench.glb', finishChannel: 'hardware', allowedSockets: ['Socket_Tool_01', 'Socket_Tool_02'] },
  { id: 'mod_tool_drill', name: 'Cordless Power Drill', kind: 'workshop_tool', modelUrl: '/models/workshop/mod_tool_drill.glb', finishChannel: 'trim', allowedSockets: ['Socket_Tool_01', 'Socket_Tool_02'] },
  { id: 'mod_guitar_neck_maple', name: 'Maple Guitar Neck', kind: 'guitar_neck', modelUrl: '/models/workshop/mod_guitar_neck_maple.glb', finishChannel: 'trim', allowedSockets: ['Socket_Neck'] },
  { id: 'mod_guitar_neck_rosewood', name: 'Reverse Ebony Neck', kind: 'guitar_neck', modelUrl: '/models/workshop/mod_guitar_neck_rosewood.glb', finishChannel: 'trim', allowedSockets: ['Socket_Neck'] },
  { id: 'mod_guitar_pickup_humbucker', name: 'Humbucker Pickup', kind: 'guitar_pickup', modelUrl: '/models/workshop/mod_guitar_pickup_humbucker.glb', finishChannel: 'hardware', allowedSockets: ['Socket_Pickup_Neck', 'Socket_Pickup_Bridge'] },
  { id: 'mod_guitar_pickup_single', name: 'Single-Coil Pickup', kind: 'guitar_pickup', modelUrl: '/models/workshop/mod_guitar_pickup_single.glb', finishChannel: 'hardware', allowedSockets: ['Socket_Pickup_Neck', 'Socket_Pickup_Bridge'] },
  { id: 'mod_truck_cab_crew', name: 'Crew Truck Cab', kind: 'truck_cab', modelUrl: '/models/workshop/mod_truck_cab_crew.glb', finishChannel: 'roof', allowedSockets: ['Socket_Cab'] },
  { id: 'mod_truck_bed_short', name: 'Short Pickup Bed', kind: 'truck_bed', modelUrl: '/models/workshop/mod_truck_bed_short.glb', finishChannel: 'fenders', allowedSockets: ['Socket_Bed'] },
  { id: 'mod_suv_rear_shell', name: 'SUV Cargo Shell', kind: 'truck_bed', modelUrl: '/models/workshop/mod_suv_rear_shell.glb', finishChannel: 'fenders', allowedSockets: ['Socket_Bed'] },
  { id: 'mod_truck_engine_v8', name: '5.3L V8 Engine Block', kind: 'truck_engine', modelUrl: '/models/workshop/mod_truck_engine_v8.glb', finishChannel: 'hardware', allowedSockets: ['Socket_Engine'] },
  { id: 'mod_truck_transmission', name: 'Automatic Transmission', kind: 'truck_transmission', modelUrl: '/models/workshop/mod_truck_transmission.glb', finishChannel: 'trim', allowedSockets: ['Socket_Transmission'] },
  { id: 'mod_wheel_offroad', name: 'Off-Road Tire & Wheel', kind: 'truck_wheel', modelUrl: '/models/workshop/mod_wheel_offroad.glb', finishChannel: 'wheels', allowedSockets: ['Socket_Wheel_FL', 'Socket_Wheel_FR', 'Socket_Wheel_BL', 'Socket_Wheel_BR'] },
  { id: 'mod_wheel_street', name: 'Street Alloy Wheel', kind: 'truck_wheel', modelUrl: '/models/workshop/mod_wheel_street.glb', finishChannel: 'wheels', allowedSockets: ['Socket_Wheel_FL', 'Socket_Wheel_FR', 'Socket_Wheel_BL', 'Socket_Wheel_BR'] },
  { id: 'mod_truck_headlights_led', name: 'LED Headlight Set', kind: 'truck_headlights', modelUrl: '/models/workshop/mod_truck_headlights_led.glb', finishChannel: 'accent', allowedSockets: ['Socket_Headlights'] },

  // --- Phase 10 Architectural Beam Brackets ---
  { id: 'mod_beam_bracket_iron_t', name: 'Iron T-Plate Bracket', kind: 'beam_bracket', modelUrl: '/models/arch/mod_beam_bracket_iron_t.glb', finishChannel: 'hardware', allowedSockets: ['Socket_Accessory_L', 'Socket_Accessory_R', 'Socket_Accessory'] },
  { id: 'mod_beam_bracket_u_strap', name: 'Iron U-Strap Hanger', kind: 'beam_bracket', modelUrl: '/models/arch/mod_beam_bracket_u_strap.glb', finishChannel: 'hardware', allowedSockets: ['Socket_Accessory_L', 'Socket_Accessory_R', 'Socket_Accessory'] },
  { id: 'mod_beam_bracket_l_corner', name: 'Iron L-Angle Brace', kind: 'beam_bracket', modelUrl: '/models/arch/mod_beam_bracket_l_corner.glb', finishChannel: 'hardware', allowedSockets: ['Socket_Accessory_L', 'Socket_Accessory_R', 'Socket_Accessory'] },

  // --- Phase 11 Modular Guitar Necks, Pickups, Bridges & Strings ---
  { id: 'mod_guitar_neck_3x3_rosewood', name: '3x3 Rosewood Neck', kind: 'guitar_neck', modelUrl: '/models/phase11_guitars/mod_guitar_neck_3x3_rosewood.glb', finishChannel: 'trim', allowedSockets: ['Socket_Neck'] },
  { id: 'mod_guitar_neck_4x2_maple', name: '4x2 Roasted Maple Neck', kind: 'guitar_neck', modelUrl: '/models/phase11_guitars/mod_guitar_neck_4x2_maple.glb', finishChannel: 'trim', allowedSockets: ['Socket_Neck'] },
  { id: 'mod_guitar_neck_headless', name: 'Headless Locking Neck', kind: 'guitar_neck', modelUrl: '/models/phase11_guitars/mod_guitar_neck_headless.glb', finishChannel: 'trim', allowedSockets: ['Socket_Neck'] },
  { id: 'mod_guitar_neck_7string', name: '7-String Extended Neck', kind: 'guitar_neck', modelUrl: '/models/phase11_guitars/mod_guitar_neck_7string.glb', finishChannel: 'trim', allowedSockets: ['Socket_Neck'] },
  { id: 'mod_guitar_neck_baritone', name: 'Baritone Long-Scale Neck', kind: 'guitar_neck', modelUrl: '/models/phase11_guitars/mod_guitar_neck_baritone.glb', finishChannel: 'trim', allowedSockets: ['Socket_Neck'] },
  { id: 'mod_guitar_neck_classical', name: 'Slotted Classical Neck', kind: 'guitar_neck', modelUrl: '/models/phase11_guitars/mod_guitar_neck_classical.glb', finishChannel: 'trim', allowedSockets: ['Socket_Neck'] },
  { id: 'mod_guitar_pickup_p90', name: 'P-90 Soapbar Pickup', kind: 'guitar_pickup', modelUrl: '/models/phase11_guitars/mod_guitar_pickup_p90.glb', finishChannel: 'hardware', allowedSockets: ['Socket_Pickup_Neck', 'Socket_Pickup_Bridge'] },
  { id: 'mod_guitar_pickup_active', name: 'Active Humbucker Pickup', kind: 'guitar_pickup', modelUrl: '/models/phase11_guitars/mod_guitar_pickup_active.glb', finishChannel: 'hardware', allowedSockets: ['Socket_Pickup_Neck', 'Socket_Pickup_Bridge'] },
  { id: 'mod_guitar_pickup_piezo', name: 'Acoustic Piezo Pickup', kind: 'guitar_pickup', modelUrl: '/models/phase11_guitars/mod_guitar_pickup_piezo.glb', finishChannel: 'hardware', allowedSockets: ['Socket_Pickup_Neck', 'Socket_Pickup_Bridge'] },
  { id: 'mod_guitar_bridge_hardtail', name: 'Hardtail Fixed Bridge', kind: 'guitar_bridge', modelUrl: '/models/phase11_guitars/mod_guitar_bridge_hardtail.glb', finishChannel: 'hardware', allowedSockets: ['Socket_Bridge'] },
  { id: 'mod_guitar_bridge_trem_2pt', name: '2-Point Tremolo Bridge', kind: 'guitar_bridge', modelUrl: '/models/phase11_guitars/mod_guitar_bridge_trem_2pt.glb', finishChannel: 'hardware', allowedSockets: ['Socket_Bridge'] },
  { id: 'mod_guitar_bridge_floyd', name: 'Double-Locking Tremolo', kind: 'guitar_bridge', modelUrl: '/models/phase11_guitars/mod_guitar_bridge_floyd.glb', finishChannel: 'hardware', allowedSockets: ['Socket_Bridge'] },
  { id: 'mod_guitar_bridge_tuneomatic', name: 'Tune-O-Matic & Stopbar', kind: 'guitar_bridge', modelUrl: '/models/phase11_guitars/mod_guitar_bridge_tuneomatic.glb', finishChannel: 'hardware', allowedSockets: ['Socket_Bridge'] },
  { id: 'mod_strings_nickel_light', name: 'Nickel Roundwound Strings', kind: 'guitar_strings', modelUrl: '/models/phase11_guitars/mod_strings_nickel_light.glb', finishChannel: 'accent', allowedSockets: ['Socket_Strings'] },
  { id: 'mod_strings_flatwound', name: 'Flatwound Jazz Strings', kind: 'guitar_strings', modelUrl: '/models/phase11_guitars/mod_strings_flatwound.glb', finishChannel: 'accent', allowedSockets: ['Socket_Strings'] },
  { id: 'mod_strings_bronze', name: 'Phosphor Bronze Strings', kind: 'guitar_strings', modelUrl: '/models/phase11_guitars/mod_strings_bronze.glb', finishChannel: 'accent', allowedSockets: ['Socket_Strings'] },
  { id: 'mod_strings_nylon', name: 'Classical Nylon Strings', kind: 'guitar_strings', modelUrl: '/models/phase11_guitars/mod_strings_nylon.glb', finishChannel: 'accent', allowedSockets: ['Socket_Strings'] },

  // --- Phase 12 Modular Vehicle Cabs, Beds, Powertrains, Wheels & Lighting ---
  { id: 'mod_truck_cab_regular', name: 'Regular Truck Cab', kind: 'truck_cab', modelUrl: '/models/phase12_vehicles/mod_truck_cab_regular.glb', finishChannel: 'roof', allowedSockets: ['Socket_Cab'] },
  { id: 'mod_truck_cab_extended', name: 'Extended Truck Cab', kind: 'truck_cab', modelUrl: '/models/phase12_vehicles/mod_truck_cab_extended.glb', finishChannel: 'roof', allowedSockets: ['Socket_Cab'] },
  { id: 'mod_truck_bed_long', name: 'Long 8ft Pickup Bed', kind: 'truck_bed', modelUrl: '/models/phase12_vehicles/mod_truck_bed_long.glb', finishChannel: 'fenders', allowedSockets: ['Socket_Bed'] },
  { id: 'mod_truck_bed_flatbed', name: 'Utility Stake Flatbed', kind: 'truck_bed', modelUrl: '/models/phase12_vehicles/mod_truck_bed_flatbed.glb', finishChannel: 'fenders', allowedSockets: ['Socket_Bed'] },
  { id: 'mod_suv_rear_canopy', name: 'Camper Shell Topper', kind: 'truck_bed', modelUrl: '/models/phase12_vehicles/mod_suv_rear_canopy.glb', finishChannel: 'fenders', allowedSockets: ['Socket_Bed'] },
  { id: 'mod_engine_inline4', name: 'Turbo I4 Engine', kind: 'truck_engine', modelUrl: '/models/phase12_vehicles/mod_engine_inline4.glb', finishChannel: 'hardware', allowedSockets: ['Socket_Engine'] },
  { id: 'mod_engine_ev_dual', name: 'Dual-Motor EV Drive', kind: 'truck_engine', modelUrl: '/models/phase12_vehicles/mod_engine_ev_dual.glb', finishChannel: 'hardware', allowedSockets: ['Socket_Engine'] },
  { id: 'mod_trans_manual_6spd', name: '6-Speed Manual Gearbox', kind: 'truck_transmission', modelUrl: '/models/phase12_vehicles/mod_trans_manual_6spd.glb', finishChannel: 'trim', allowedSockets: ['Socket_Transmission'] },
  { id: 'mod_trans_transfer_4wd', name: '4WD Transfer Case', kind: 'truck_transmission', modelUrl: '/models/phase12_vehicles/mod_trans_transfer_4wd.glb', finishChannel: 'trim', allowedSockets: ['Socket_Transmission'] },
  { id: 'mod_wheel_steelie_work', name: 'Heavy Work Steel Wheel (A/T)', kind: 'truck_wheel', modelUrl: '/models/phase12_vehicles/mod_wheel_steelie_work.glb', finishChannel: 'wheels', allowedSockets: ['Socket_Wheel_FL', 'Socket_Wheel_FR', 'Socket_Wheel_BL', 'Socket_Wheel_BR'] },
  { id: 'mod_wheel_classic_mesh', name: 'Classic Open-Mesh Wheel', kind: 'truck_wheel', modelUrl: '/models/phase12_vehicles/mod_wheel_classic_mesh.glb', finishChannel: 'wheels', allowedSockets: ['Socket_Wheel_FL', 'Socket_Wheel_FR', 'Socket_Wheel_BL', 'Socket_Wheel_BR'] },
  { id: 'mod_wheel_mud_beadlock', name: '37" Mud-Terrain Beadlock', kind: 'truck_wheel', modelUrl: '/models/phase12_vehicles/mod_wheel_mud_beadlock.glb', finishChannel: 'wheels', allowedSockets: ['Socket_Wheel_FL', 'Socket_Wheel_FR', 'Socket_Wheel_BL', 'Socket_Wheel_BR'] },
  { id: 'mod_wheel_sport_split_y', name: 'Sport Split-Y Open Alloy', kind: 'truck_wheel', modelUrl: '/models/phase12_vehicles/mod_wheel_sport_split_y.glb', finishChannel: 'wheels', allowedSockets: ['Socket_Wheel_FL', 'Socket_Wheel_FR', 'Socket_Wheel_BL', 'Socket_Wheel_BR'] },
  { id: 'mod_light_truck_halogen_dual', name: 'Dual Halogen Headlights', kind: 'truck_headlights', modelUrl: '/models/phase12_vehicles/mod_light_truck_halogen_dual.glb', finishChannel: 'accent', allowedSockets: ['Socket_Headlights'] },
  { id: 'mod_light_truck_projector_black', name: 'Smoked Projector Headlights', kind: 'truck_headlights', modelUrl: '/models/phase12_vehicles/mod_light_truck_projector_black.glb', finishChannel: 'accent', allowedSockets: ['Socket_Headlights'] },
  { id: 'mod_light_car_sedan_sleek', name: 'Sleek Sedan LED Headlights', kind: 'truck_headlights', modelUrl: '/models/phase12_vehicles/mod_light_car_sedan_sleek.glb', finishChannel: 'accent', allowedSockets: ['Socket_Headlights'] },
  { id: 'mod_light_car_round_classic', name: 'Classic Round Sealed-Beam', kind: 'truck_headlights', modelUrl: '/models/phase12_vehicles/mod_light_car_round_classic.glb', finishChannel: 'accent', allowedSockets: ['Socket_Headlights'] },
  { id: 'mod_light_car_popup', name: 'Pop-Up Sports Headlights', kind: 'truck_headlights', modelUrl: '/models/phase12_vehicles/mod_light_car_popup.glb', finishChannel: 'accent', allowedSockets: ['Socket_Headlights'] },
  { id: 'mod_light_suv_matrix', name: 'Stacked SUV LED Matrix', kind: 'truck_headlights', modelUrl: '/models/phase12_vehicles/mod_light_suv_matrix.glb', finishChannel: 'accent', allowedSockets: ['Socket_Headlights'] },
  { id: 'mod_light_suv_fog_bumper', name: 'Amber Bumper Fog Pods', kind: 'truck_headlights', modelUrl: '/models/phase12_vehicles/mod_light_suv_fog_bumper.glb', finishChannel: 'accent', allowedSockets: ['Socket_Headlights'] },
  { id: 'mod_light_roof_lightbar', name: 'Roof LED Off-Road Lightbar', kind: 'truck_headlights', modelUrl: '/models/phase12_vehicles/mod_light_roof_lightbar.glb', finishChannel: 'accent', allowedSockets: ['Socket_Headlights'] },
  { id: 'mod_taillight_truck_blade', name: 'Blade Truck Taillights', kind: 'truck_headlights', modelUrl: '/models/phase12_vehicles/mod_taillight_truck_blade.glb', finishChannel: 'accent', allowedSockets: ['Socket_Headlights'] },
  { id: 'mod_taillight_car_bar', name: 'Full-Width LED Taillight', kind: 'truck_headlights', modelUrl: '/models/phase12_vehicles/mod_taillight_car_bar.glb', finishChannel: 'accent', allowedSockets: ['Socket_Headlights'] },
  { id: 'mod_taillight_suv_wrap', name: 'Wraparound SUV Taillights', kind: 'truck_headlights', modelUrl: '/models/phase12_vehicles/mod_taillight_suv_wrap.glb', finishChannel: 'accent', allowedSockets: ['Socket_Headlights'] },
  { id: 'mod_interior_classic_bench', name: 'Classic Bench Interior', kind: 'vehicle_interior', modelUrl: '/models/phase12_vehicles/mod_interior_classic_bench.glb', finishChannel: 'interior', allowedSockets: ['Socket_Interior'] },
  { id: 'mod_interior_sport_bucket', name: 'Sport Bucket Interior', kind: 'vehicle_interior', modelUrl: '/models/phase12_vehicles/mod_interior_sport_bucket.glb', finishChannel: 'interior', allowedSockets: ['Socket_Interior'] },
  { id: 'mod_interior_luxury_lounge', name: 'Luxury Lounge Interior', kind: 'vehicle_interior', modelUrl: '/models/phase12_vehicles/mod_interior_luxury_lounge.glb', finishChannel: 'interior', allowedSockets: ['Socket_Interior'] },
  { id: 'mod_interior_work_utility', name: 'Work Utility Interior', kind: 'vehicle_interior', modelUrl: '/models/phase12_vehicles/mod_interior_work_utility.glb', finishChannel: 'interior', allowedSockets: ['Socket_Interior'] },
  // Batch B — Modular Interior Parts (Front/Back Seats, Seatbelts, Consoles, Steering Wheels, Shifters, Pedals)
  { id: 'mod_seat_front_bench', name: 'Classic Front Bench Seat', kind: 'vehicle_seat_front', modelUrl: '/models/phase12_vehicles/mod_seat_front_bench.glb', finishChannel: 'interior', allowedSockets: ['Socket_Seat_FL', 'Socket_Seat_FR'] },
  { id: 'mod_seat_front_bucket_cloth', name: 'Cloth Front Bucket Seat', kind: 'vehicle_seat_front', modelUrl: '/models/phase12_vehicles/mod_seat_front_bucket_cloth.glb', finishChannel: 'interior', allowedSockets: ['Socket_Seat_FL', 'Socket_Seat_FR'] },
  { id: 'mod_seat_front_sport_bolster', name: 'Sport Bolster Bucket Seat', kind: 'vehicle_seat_front', modelUrl: '/models/phase12_vehicles/mod_seat_front_sport_bolster.glb', finishChannel: 'interior', allowedSockets: ['Socket_Seat_FL', 'Socket_Seat_FR'] },
  { id: 'mod_seat_front_luxury_leather', name: 'Luxury Leather Captain Seat', kind: 'vehicle_seat_front', modelUrl: '/models/phase12_vehicles/mod_seat_front_luxury_leather.glb', finishChannel: 'interior', allowedSockets: ['Socket_Seat_FL', 'Socket_Seat_FR'] },
  { id: 'mod_seat_rear_bench', name: 'Full Rear Bench Seat', kind: 'vehicle_seat_rear', modelUrl: '/models/phase12_vehicles/mod_seat_rear_bench.glb', finishChannel: 'interior', allowedSockets: ['Socket_Seat_Rear'] },
  { id: 'mod_seat_rear_split_6040', name: '60/40 Split Rear Seat', kind: 'vehicle_seat_rear', modelUrl: '/models/phase12_vehicles/mod_seat_rear_split_6040.glb', finishChannel: 'interior', allowedSockets: ['Socket_Seat_Rear'] },
  { id: 'mod_seat_rear_captain_pair', name: 'Rear Captain Chairs Pair', kind: 'vehicle_seat_rear', modelUrl: '/models/phase12_vehicles/mod_seat_rear_captain_pair.glb', finishChannel: 'interior', allowedSockets: ['Socket_Seat_Rear'] },
  { id: 'mod_seat_rear_fold_storage', name: 'Fold-Flat Rear Storage Deck', kind: 'vehicle_seat_rear', modelUrl: '/models/phase12_vehicles/mod_seat_rear_fold_storage.glb', finishChannel: 'interior', allowedSockets: ['Socket_Seat_Rear'] },
  { id: 'mod_seatbelt_3pt_standard', name: '3-Point Retractor Seatbelt', kind: 'vehicle_seatbelt', modelUrl: '/models/phase12_vehicles/mod_seatbelt_3pt_standard.glb', finishChannel: 'accent', allowedSockets: ['Socket_Seatbelt_FL'] },
  { id: 'mod_seatbelt_racing_harness', name: '4-Point Racing Harness', kind: 'vehicle_seatbelt', modelUrl: '/models/phase12_vehicles/mod_seatbelt_racing_harness.glb', finishChannel: 'accent', allowedSockets: ['Socket_Seatbelt_FL'] },
  { id: 'mod_console_armrest_storage', name: 'Armrest Storage Console', kind: 'vehicle_console', modelUrl: '/models/phase12_vehicles/mod_console_armrest_storage.glb', finishChannel: 'interior', allowedSockets: ['Socket_CenterConsole'] },
  { id: 'mod_console_cupholder_tray', name: 'Low Cupholder Tray Console', kind: 'vehicle_console', modelUrl: '/models/phase12_vehicles/mod_console_cupholder_tray.glb', finishChannel: 'interior', allowedSockets: ['Socket_CenterConsole'] },
  { id: 'mod_console_sport_tunnel', name: 'Sculpted Sport Tunnel Console', kind: 'vehicle_console', modelUrl: '/models/phase12_vehicles/mod_console_sport_tunnel.glb', finishChannel: 'interior', allowedSockets: ['Socket_CenterConsole'] },
  { id: 'mod_console_work_desk', name: 'Mobile Work Desk Console', kind: 'vehicle_console', modelUrl: '/models/phase12_vehicles/mod_console_work_desk.glb', finishChannel: 'interior', allowedSockets: ['Socket_CenterConsole'] },
  { id: 'mod_wheel_steer_classic_wood', name: 'Classic Walnut Steering Wheel', kind: 'vehicle_steering_wheel', modelUrl: '/models/phase12_vehicles/mod_wheel_steer_classic_wood.glb', finishChannel: 'trim', allowedSockets: ['Socket_SteeringWheel'] },
  { id: 'mod_wheel_steer_sport_flat', name: 'Flat-Bottom Sport Wheel', kind: 'vehicle_steering_wheel', modelUrl: '/models/phase12_vehicles/mod_wheel_steer_sport_flat.glb', finishChannel: 'accent', allowedSockets: ['Socket_SteeringWheel'] },
  { id: 'mod_wheel_steer_utility_grip', name: 'Heavy Utility Grip Wheel', kind: 'vehicle_steering_wheel', modelUrl: '/models/phase12_vehicles/mod_wheel_steer_utility_grip.glb', finishChannel: 'trim', allowedSockets: ['Socket_SteeringWheel'] },
  { id: 'mod_shifter_auto_console', name: 'Automatic T-Bar Shifter', kind: 'vehicle_shifter', modelUrl: '/models/phase12_vehicles/mod_shifter_auto_console.glb', finishChannel: 'hardware', allowedSockets: ['Socket_Shifter'] },
  { id: 'mod_shifter_manual_stick', name: 'Manual Stick Shifter', kind: 'vehicle_shifter', modelUrl: '/models/phase12_vehicles/mod_shifter_manual_stick.glb', finishChannel: 'hardware', allowedSockets: ['Socket_Shifter'] },
  { id: 'mod_shifter_4wd_twin', name: '4WD Twin-Stick Shifter', kind: 'vehicle_shifter', modelUrl: '/models/phase12_vehicles/mod_shifter_4wd_twin.glb', finishChannel: 'hardware', allowedSockets: ['Socket_Shifter'] },
  { id: 'mod_pedals_rubber', name: 'Rubber Foot Pedals', kind: 'vehicle_pedals', modelUrl: '/models/phase12_vehicles/mod_pedals_rubber.glb', finishChannel: 'hardware', allowedSockets: ['Socket_Pedals'] },
  { id: 'mod_pedals_alloy_sport', name: 'Alloy Sport 3-Pedal Set', kind: 'vehicle_pedals', modelUrl: '/models/phase12_vehicles/mod_pedals_alloy_sport.glb', finishChannel: 'hardware', allowedSockets: ['Socket_Pedals'] },
  // Batch C — Cockpit & Cabin Parts (Dash Shells, Gauges, Radios, Door Panels, Floor Mats, Overhead)
  { id: 'mod_dash_classic_wood', name: 'Classic Wood Dash Shell', kind: 'vehicle_dashboard', modelUrl: '/models/phase12_vehicles/mod_dash_classic_wood.glb', finishChannel: 'interior', allowedSockets: ['Socket_Dashboard'] },
  { id: 'mod_dash_modern_soft', name: 'Modern Soft-Touch Dash', kind: 'vehicle_dashboard', modelUrl: '/models/phase12_vehicles/mod_dash_modern_soft.glb', finishChannel: 'interior', allowedSockets: ['Socket_Dashboard'] },
  { id: 'mod_dash_utility_rugged', name: 'Rugged Utility Dash', kind: 'vehicle_dashboard', modelUrl: '/models/phase12_vehicles/mod_dash_utility_rugged.glb', finishChannel: 'interior', allowedSockets: ['Socket_Dashboard'] },
  { id: 'mod_gauges_analog_triple', name: 'Analog Triple Gauges', kind: 'vehicle_gauges', modelUrl: '/models/phase12_vehicles/mod_gauges_analog_triple.glb', finishChannel: 'hardware', allowedSockets: ['Socket_GaugeCluster'] },
  { id: 'mod_gauges_digital_hud', name: 'Digital HUD Cluster', kind: 'vehicle_gauges', modelUrl: '/models/phase12_vehicles/mod_gauges_digital_hud.glb', finishChannel: 'accent', allowedSockets: ['Socket_GaugeCluster'] },
  { id: 'mod_gauges_retro_chrome', name: 'Retro Chrome Gauges', kind: 'vehicle_gauges', modelUrl: '/models/phase12_vehicles/mod_gauges_retro_chrome.glb', finishChannel: 'hardware', allowedSockets: ['Socket_GaugeCluster'] },
  { id: 'mod_radio_retro_amfm', name: 'Retro Chrome AM/FM Radio', kind: 'vehicle_radio', modelUrl: '/models/phase12_vehicles/mod_radio_retro_amfm.glb', finishChannel: 'hardware', allowedSockets: ['Socket_Radio'] },
  { id: 'mod_radio_modern_din', name: 'Modern DIN Stereo', kind: 'vehicle_radio', modelUrl: '/models/phase12_vehicles/mod_radio_modern_din.glb', finishChannel: 'accent', allowedSockets: ['Socket_Radio'] },
  { id: 'mod_radio_touchscreen_nav', name: 'Touchscreen Nav Stereo', kind: 'vehicle_radio', modelUrl: '/models/phase12_vehicles/mod_radio_touchscreen_nav.glb', finishChannel: 'accent', allowedSockets: ['Socket_Radio'] },
  { id: 'mod_radio_cb_trucker', name: 'Trucker CB Radio', kind: 'vehicle_radio', modelUrl: '/models/phase12_vehicles/mod_radio_cb_trucker.glb', finishChannel: 'hardware', allowedSockets: ['Socket_Radio'] },
  { id: 'mod_doorpanel_classic', name: 'Classic Vinyl Door Card', kind: 'vehicle_doorpanel', modelUrl: '/models/phase12_vehicles/mod_doorpanel_classic.glb', finishChannel: 'interior', allowedSockets: ['Socket_DoorPanel_FL', 'Socket_DoorPanel_FR'] },
  { id: 'mod_doorpanel_luxury_wood', name: 'Luxury Wood Door Card', kind: 'vehicle_doorpanel', modelUrl: '/models/phase12_vehicles/mod_doorpanel_luxury_wood.glb', finishChannel: 'interior', allowedSockets: ['Socket_DoorPanel_FL', 'Socket_DoorPanel_FR'] },
  { id: 'mod_doorpanel_sport_stitch', name: 'Sport Stitched Door Card', kind: 'vehicle_doorpanel', modelUrl: '/models/phase12_vehicles/mod_doorpanel_sport_stitch.glb', finishChannel: 'interior', allowedSockets: ['Socket_DoorPanel_FL', 'Socket_DoorPanel_FR'] },
  { id: 'mod_floormat_carpet', name: 'Plush Carpet Floor Mats', kind: 'vehicle_floormat', modelUrl: '/models/phase12_vehicles/mod_floormat_carpet.glb', finishChannel: 'fabric', allowedSockets: ['Socket_FloorMat'] },
  { id: 'mod_floormat_allweather', name: 'All-Weather Rubber Mats', kind: 'vehicle_floormat', modelUrl: '/models/phase12_vehicles/mod_floormat_allweather.glb', finishChannel: 'trim', allowedSockets: ['Socket_FloorMat'] },
  { id: 'mod_overhead_dome_console', name: 'Overhead Dome Console', kind: 'vehicle_overhead', modelUrl: '/models/phase12_vehicles/mod_overhead_dome_console.glb', finishChannel: 'interior', allowedSockets: ['Socket_Headliner'] },
  { id: 'mod_sunvisors_pair', name: 'Hinged Sun Visors', kind: 'vehicle_overhead', modelUrl: '/models/phase12_vehicles/mod_sunvisors_pair.glb', finishChannel: 'interior', allowedSockets: ['Socket_Headliner'] },
  // Batch A — Underbody, Suspension, Brakes, Exhaust, Engine Bay & Fuel Tanks
  { id: 'mod_susp_stock_coil', name: 'Stock Coilover Suspension', kind: 'vehicle_suspension', modelUrl: '/models/phase12_vehicles/mod_susp_stock_coil.glb', finishChannel: 'hardware', allowedSockets: ['Socket_Susp_F', 'Socket_Susp_R'] },
  { id: 'mod_susp_offroad_lift', name: 'Off-Road Lift Suspension', kind: 'vehicle_suspension', modelUrl: '/models/phase12_vehicles/mod_susp_offroad_lift.glb', finishChannel: 'accent', allowedSockets: ['Socket_Susp_F', 'Socket_Susp_R'] },
  { id: 'mod_susp_sport_lowered', name: 'Sport Lowered Coilovers', kind: 'vehicle_suspension', modelUrl: '/models/phase12_vehicles/mod_susp_sport_lowered.glb', finishChannel: 'accent', allowedSockets: ['Socket_Susp_F', 'Socket_Susp_R'] },
  { id: 'mod_susp_heavy_leaf', name: 'Heavy-Duty Leaf Springs', kind: 'vehicle_suspension', modelUrl: '/models/phase12_vehicles/mod_susp_heavy_leaf.glb', finishChannel: 'hardware', allowedSockets: ['Socket_Susp_R'] },
  { id: 'mod_brake_disc_stock', name: 'Stock Disc Brake Kit', kind: 'vehicle_brakes', modelUrl: '/models/phase12_vehicles/mod_brake_disc_stock.glb', finishChannel: 'hardware', allowedSockets: ['Socket_Wheel_FL', 'Socket_Wheel_FR', 'Socket_Wheel_BL', 'Socket_Wheel_BR'] },
  { id: 'mod_brake_slotted_sport', name: 'Slotted Sport Red Calipers', kind: 'vehicle_brakes', modelUrl: '/models/phase12_vehicles/mod_brake_slotted_sport.glb', finishChannel: 'accent', allowedSockets: ['Socket_Wheel_FL', 'Socket_Wheel_FR', 'Socket_Wheel_BL', 'Socket_Wheel_BR'] },
  { id: 'mod_brake_heavy_caliper', name: 'Heavy 6-Piston Brakes', kind: 'vehicle_brakes', modelUrl: '/models/phase12_vehicles/mod_brake_heavy_caliper.glb', finishChannel: 'accent', allowedSockets: ['Socket_Wheel_FL', 'Socket_Wheel_FR', 'Socket_Wheel_BL', 'Socket_Wheel_BR'] },
  { id: 'mod_exhaust_stock_single', name: 'Stock Single Exhaust', kind: 'vehicle_exhaust', modelUrl: '/models/phase12_vehicles/mod_exhaust_stock_single.glb', finishChannel: 'hardware', allowedSockets: ['Socket_Exhaust'] },
  { id: 'mod_exhaust_dual_chrome', name: 'Dual Chrome Rear Exhaust', kind: 'vehicle_exhaust', modelUrl: '/models/phase12_vehicles/mod_exhaust_dual_chrome.glb', finishChannel: 'hardware', allowedSockets: ['Socket_Exhaust'] },
  { id: 'mod_exhaust_side_exit', name: 'Dual Side-Exit Exhaust', kind: 'vehicle_exhaust', modelUrl: '/models/phase12_vehicles/mod_exhaust_side_exit.glb', finishChannel: 'hardware', allowedSockets: ['Socket_Exhaust'] },
  { id: 'mod_exhaust_offroad_stack', name: 'Twin Bed Exhaust Stacks', kind: 'vehicle_exhaust', modelUrl: '/models/phase12_vehicles/mod_exhaust_offroad_stack.glb', finishChannel: 'hardware', allowedSockets: ['Socket_Exhaust'] },
  { id: 'mod_engine_radiator', name: 'Aluminum Radiator', kind: 'vehicle_engine_bay', modelUrl: '/models/phase12_vehicles/mod_engine_radiator.glb', finishChannel: 'hardware', allowedSockets: ['Socket_Radiator'] },
  { id: 'mod_engine_battery', name: '12V Heavy-Duty Battery', kind: 'vehicle_engine_bay', modelUrl: '/models/phase12_vehicles/mod_engine_battery.glb', finishChannel: 'accent', allowedSockets: ['Socket_Battery'] },
  { id: 'mod_engine_cold_air_intake', name: 'Cold Air Cone Intake', kind: 'vehicle_engine_bay', modelUrl: '/models/phase12_vehicles/mod_engine_cold_air_intake.glb', finishChannel: 'accent', allowedSockets: ['Socket_AirIntake'] },
  { id: 'mod_engine_supercharger', name: 'Chrome Blower Supercharger', kind: 'vehicle_engine_bay', modelUrl: '/models/phase12_vehicles/mod_engine_supercharger.glb', finishChannel: 'hardware', allowedSockets: ['Socket_AirIntake'] },
  { id: 'mod_driveline_driveshaft', name: 'Steel Driveshaft', kind: 'vehicle_engine_bay', modelUrl: '/models/phase12_vehicles/mod_driveline_driveshaft.glb', finishChannel: 'hardware', allowedSockets: ['Socket_Driveshaft'] },
  { id: 'mod_fuel_tank_std', name: 'Standard Steel Fuel Tank', kind: 'vehicle_fuel_tank', modelUrl: '/models/phase12_vehicles/mod_fuel_tank_std.glb', finishChannel: 'hardware', allowedSockets: ['Socket_FuelTank'] },
  { id: 'mod_fuel_tank_extended', name: 'Extended Long-Range Tank', kind: 'vehicle_fuel_tank', modelUrl: '/models/phase12_vehicles/mod_fuel_tank_extended.glb', finishChannel: 'hardware', allowedSockets: ['Socket_FuelTank'] },
  // Batch D — Exterior Armor, Trim, Wipers & Bed Add-Ons
  { id: 'mod_bumper_chrome_stock', name: 'Chrome Stock Bumper', kind: 'vehicle_bumper', modelUrl: '/models/phase12_vehicles/mod_bumper_chrome_stock.glb', finishChannel: 'bumpers', allowedSockets: ['Socket_Bumper_F', 'Socket_Bumper_R'] },
  { id: 'mod_bumper_offroad_bullbar', name: 'Off-Road Bullbar Bumper', kind: 'vehicle_bumper', modelUrl: '/models/phase12_vehicles/mod_bumper_offroad_bullbar.glb', finishChannel: 'bumpers', allowedSockets: ['Socket_Bumper_F'] },
  { id: 'mod_bumper_winch_steel', name: 'Steel Winch Bumper', kind: 'vehicle_bumper', modelUrl: '/models/phase12_vehicles/mod_bumper_winch_steel.glb', finishChannel: 'bumpers', allowedSockets: ['Socket_Bumper_F'] },
  { id: 'mod_bumper_rear_step_hitch', name: 'Rear Step w/ Tow Hitch', kind: 'vehicle_bumper', modelUrl: '/models/phase12_vehicles/mod_bumper_rear_step_hitch.glb', finishChannel: 'bumpers', allowedSockets: ['Socket_Bumper_R'] },
  { id: 'mod_grille_chrome_slat', name: 'Chrome Slat Grille', kind: 'vehicle_exterior_trim', modelUrl: '/models/phase12_vehicles/mod_grille_chrome_slat.glb', finishChannel: 'hardware', allowedSockets: ['Socket_Grille'] },
  { id: 'mod_grille_honeycomb_black', name: 'Black Honeycomb Grille', kind: 'vehicle_exterior_trim', modelUrl: '/models/phase12_vehicles/mod_grille_honeycomb_black.glb', finishChannel: 'trim', allowedSockets: ['Socket_Grille'] },
  { id: 'mod_mirror_aero_paint', name: 'Painted Aero Mirror', kind: 'vehicle_exterior_trim', modelUrl: '/models/phase12_vehicles/mod_mirror_aero_paint.glb', finishChannel: 'roof', allowedSockets: ['Socket_Mirror_L', 'Socket_Mirror_R'] },
  { id: 'mod_mirror_tow_extended', name: 'Extended Tow Mirror', kind: 'vehicle_exterior_trim', modelUrl: '/models/phase12_vehicles/mod_mirror_tow_extended.glb', finishChannel: 'trim', allowedSockets: ['Socket_Mirror_L', 'Socket_Mirror_R'] },
  { id: 'mod_wipers_front_pair', name: 'Front Wiper Blades', kind: 'vehicle_exterior_trim', modelUrl: '/models/phase12_vehicles/mod_wipers_front_pair.glb', finishChannel: 'trim', allowedSockets: ['Socket_Wipers'] },
  { id: 'mod_mudflaps_heavy_set', name: 'Heavy Mud Flaps', kind: 'vehicle_exterior_trim', modelUrl: '/models/phase12_vehicles/mod_mudflaps_heavy_set.glb', finishChannel: 'trim', allowedSockets: ['Socket_MudFlaps'] },
  { id: 'mod_bed_tonneau_roll', name: 'Roll-Up Tonneau Cover', kind: 'vehicle_bed_addon', modelUrl: '/models/phase12_vehicles/mod_bed_tonneau_roll.glb', finishChannel: 'trim', allowedSockets: ['Socket_BedCover'] },
  { id: 'mod_bed_toolbox_chrome', name: 'Chrome Bed Toolbox', kind: 'vehicle_bed_addon', modelUrl: '/models/phase12_vehicles/mod_bed_toolbox_chrome.glb', finishChannel: 'hardware', allowedSockets: ['Socket_BedCover'] },
  { id: 'mod_bed_headache_rack', name: 'Bed Headache Rack', kind: 'vehicle_bed_addon', modelUrl: '/models/phase12_vehicles/mod_bed_headache_rack.glb', finishChannel: 'trim', allowedSockets: ['Socket_BedCover'] },
  { id: 'mod_bed_spare_carrier', name: 'Bed Spare Tire Carrier', kind: 'vehicle_bed_addon', modelUrl: '/models/phase12_vehicles/mod_bed_spare_carrier.glb', finishChannel: 'wheels', allowedSockets: ['Socket_BedCover'] },
  { id: 'mod_roof_rack_basket', name: 'Roof Rack Basket', kind: 'vehicle_exterior_trim', modelUrl: '/models/phase12_vehicles/mod_roof_rack_basket.glb', finishChannel: 'trim', allowedSockets: ['Socket_RoofRack'] },
  { id: 'mod_sidesteps_tubular', name: 'Tubular Side Steps', kind: 'vehicle_exterior_trim', modelUrl: '/models/phase12_vehicles/mod_sidesteps_tubular.glb', finishChannel: 'hardware', allowedSockets: ['Socket_SideSteps'] },
  { id: 'mod_fender_flares_pocket', name: 'Pocket Fender Flares', kind: 'vehicle_exterior_trim', modelUrl: '/models/phase12_vehicles/mod_fender_flares_pocket.glb', finishChannel: 'fenders', allowedSockets: ['Socket_FenderFlares'] },
  // Batch E — Complete Light Packages & Cabin Accessories
  { id: 'mod_lightpkg_grille_amber3', name: '3-Amber Grille Markers', kind: 'vehicle_light_pkg', modelUrl: '/models/phase12_vehicles/mod_lightpkg_grille_amber3.glb', finishChannel: 'accent', allowedSockets: ['Socket_AccLights_Grille'] },
  { id: 'mod_lightpkg_roof_clearance5', name: '5-Amber Roof Clearance', kind: 'vehicle_light_pkg', modelUrl: '/models/phase12_vehicles/mod_lightpkg_roof_clearance5.glb', finishChannel: 'accent', allowedSockets: ['Socket_AccLights_Roof'] },
  { id: 'mod_lightpkg_bed_led_strip', name: 'Bed LED Strip Light Kit', kind: 'vehicle_light_pkg', modelUrl: '/models/phase12_vehicles/mod_lightpkg_bed_led_strip.glb', finishChannel: 'accent', allowedSockets: ['Socket_BedCover'] },
  { id: 'mod_lightpkg_rock_underbody', name: 'Underbody Rock Glow Kit', kind: 'vehicle_light_pkg', modelUrl: '/models/phase12_vehicles/mod_lightpkg_rock_underbody.glb', finishChannel: 'accent', allowedSockets: ['Socket_UnderbodyLight'] },
  { id: 'mod_lightpkg_ditch_apillar', name: 'A-Pillar Ditch Light Pods', kind: 'vehicle_light_pkg', modelUrl: '/models/phase12_vehicles/mod_lightpkg_ditch_apillar.glb', finishChannel: 'accent', allowedSockets: ['Socket_AccLights_Roof'] },
  { id: 'mod_lightpkg_chase_bar', name: 'Rear Off-Road Chase Bar', kind: 'vehicle_light_pkg', modelUrl: '/models/phase12_vehicles/mod_lightpkg_chase_bar.glb', finishChannel: 'accent', allowedSockets: ['Socket_RoofRack'] },
  { id: 'mod_acc_mirror_pine_freshener', name: 'Pine Air Freshener', kind: 'vehicle_cabin_acc', modelUrl: '/models/phase12_vehicles/mod_acc_mirror_pine_freshener.glb', finishChannel: 'accent', allowedSockets: ['Socket_MirrorCharm'] },
  { id: 'mod_acc_mirror_fuzzy_dice', name: 'Retro Fuzzy Dice', kind: 'vehicle_cabin_acc', modelUrl: '/models/phase12_vehicles/mod_acc_mirror_fuzzy_dice.glb', finishChannel: 'accent', allowedSockets: ['Socket_MirrorCharm'] },
  { id: 'mod_acc_dash_phone_mount', name: 'Dash Phone Mount', kind: 'vehicle_cabin_acc', modelUrl: '/models/phase12_vehicles/mod_acc_dash_phone_mount.glb', finishChannel: 'hardware', allowedSockets: ['Socket_DashProp'] },
  { id: 'mod_acc_dash_bobblehead', name: 'Cozy Dash Bobblehead', kind: 'vehicle_cabin_acc', modelUrl: '/models/phase12_vehicles/mod_acc_dash_bobblehead.glb', finishChannel: 'accent', allowedSockets: ['Socket_DashProp'] },
  { id: 'mod_acc_subwoofer_box', name: 'Dual Subwoofer Box', kind: 'vehicle_cabin_acc', modelUrl: '/models/phase12_vehicles/mod_acc_subwoofer_box.glb', finishChannel: 'interior', allowedSockets: ['Socket_Seat_Rear'] },
  { id: 'mod_acc_cb_antenna', name: 'Medium CB Coil Antenna', kind: 'vehicle_cabin_acc', modelUrl: '/models/phase12_vehicles/mod_acc_cb_antenna.glb', finishChannel: 'hardware', allowedSockets: ['Socket_Antenna', 'Socket_BedCover'] },
  { id: 'mod_antenna_whip_thin', name: 'Thin 8 ft Whip Antenna', kind: 'vehicle_cabin_acc', modelUrl: '/models/phase12_vehicles/mod_antenna_whip_thin.glb', finishChannel: 'hardware', allowedSockets: ['Socket_Antenna'] },
  { id: 'mod_antenna_stubby_thick', name: 'Thick Billet Stubby Antenna', kind: 'vehicle_cabin_acc', modelUrl: '/models/phase12_vehicles/mod_antenna_stubby_thick.glb', finishChannel: 'trim', allowedSockets: ['Socket_Antenna'] },
];

const PART_BY_ID = new Map<string, StructuralPartSpec>(
  STRUCTURAL_PART_SPECS.map((p) => [p.id, p])
);

export function getStructuralPartSpec(id: string | null | undefined): StructuralPartSpec | undefined {
  if (!id) return undefined;
  return PART_BY_ID.get(id);
}

export function getStructuralPartsByKind(kind: StructuralPartKind): StructuralPartSpec[] {
  return STRUCTURAL_PART_SPECS.filter((p) => p.kind === kind);
}
