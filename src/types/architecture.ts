import type { HouseGrid } from './houseGrid';
export type ComponentRole = 'structural' | 'envelope' | 'thermal' | 'aesthetic' | 'hybrid';

export interface BuildingScienceSpec {
  id: string;
  name: string;
  role: ComponentRole;
  loadBearing: boolean;
  dimensionsImperial: string;
  whyNeeded: string;
  whatIfRemoved: string;
  funFact: string;
}

export type GameMode = 'architect' | 'builder';

export type BuilderTool =
  | 'inspect'
  | 'drawwall'    // Click-and-drag custom wall drawing on grid
  | 'furnish'     // Place & rotate cozy furniture with ghost preview
  | 'hammer'      // Frame / add or repair studs & headers
  | 'sheathing'   // Nail 4'x8' OSB structural sheathing onto exterior studs
  | 'siding'      // Install weather-tight exterior siding over sheathing
  | 'shingles'    // Install weather-tight asphalt roof shingles over rafters
  | 'insulate'    // Tuck fiberglass insulation batts
  | 'drywall'     // Hang 4'x8' drywall sheets onto studs
  | 'mud'         // Apply joint tape & mud to drywall seams
  | 'primer'      // Coat drywall with sealing primer
  | 'paintbrush'  // Precision brush painting on drywall
  | 'roller'      // Broad roller painting on drywall
  | 'studfinder'  // Detect hidden 16" O.C. studs behind drywall
  | 'tapemeasure' // Measure feet & inches between points
  | 'remove'      // Remove a layer or component (triggers friendly warning if structural)
  | 'slab'        // Pour / remove 1' or 1/2' concrete squares
  | 'floor'       // Paint flooring over concrete squares
  | 'griderase';  // Erase flooring or concrete squares

export type PaintSheen = 'matte' | 'eggshell' | 'satin' | 'semigloss';

export interface Opening {
  id: string;
  type: 'window' | 'door';
  /** Distance from wall start along wall length, in feet */
  offsetFt: number;
  /** Opening width in feet */
  widthFt: number;
  /** Opening height in feet */
  heightFt: number;
  /** Distance from floor to bottom of opening (0 for doors, ~3 for windows), in feet */
  sillHeightFt: number;
  /** Whether the structural header above this opening is currently installed */
  hasHeader: boolean;
}

export interface WallLayers {
  hasFraming: boolean;
  /** Indices of individual studs removed by the user (to trigger friendly structural warnings) */
  removedStudIndices: number[];
  hasSheathing: boolean;
  hasInsulation: boolean;
  /** Individual 4-ft wide drywall panels hung on the interior face */
  drywallPanels: boolean[];
  /** Whether drywall seams have been taped and mudded */
  isMudded: boolean;
  /** Whether interior drywall has been sealed with primer */
  isPrimed: boolean;
  hasBaseboard: boolean;
  hasExteriorSiding: boolean;
}

export interface WallSegment {
  id: string;
  label: string;
  /** Start point on XZ ground plane, in feet */
  start: [number, number];
  /** End point on XZ ground plane, in feet */
  end: [number, number];
  /** Wall height in feet (typically 8' or 9') */
  heightFt: number;
  /** Base elevation in feet (0 for 1st floor) */
  elevationFt?: number;
  /** True for exterior perimeter walls (carry roof load + siding) */
  isExterior: boolean;
  /** True if carrying upper floor or roof loads */
  isLoadBearing: boolean;
  /** Base interior paint color (hex) */
  interiorColor: string;
  /** Exterior siding color (hex) */
  exteriorColor: string;
  /** Siding style */
  sidingStyle: 'clapboard' | 'stucco' | 'cedar' | 'shingle' | 'brick';
  openings: Opening[];
  layers: WallLayers;
}

export interface RoofSpec {
  style: 'gable' | 'flat' | 'aframe';
  widthFt: number;
  depthFt: number;
  center: [number, number];
  elevationFt: number;
  pitchRise: number; // e.g., 6 for 6:12 pitch
  color: string;
  hasRafters: boolean;
  hasShingles: boolean;
}

export interface PorchColumn {
  id: string;
  position: [number, number];
  heightFt: number;
  style: 'craftsman' | 'modern' | 'timber';
  removed?: boolean;
}

export type TimeOfDay = 'day' | 'sunset' | 'night';

export type CameraPreset = 'exterior' | 'east' | 'back' | 'west' | 'topdown' | 'interior' | 'porch';

export type DecorPackId =
  | 'boutique'
  | 'walls'
  | 'tiny'
  | 'living'
  | 'kitchen'
  | 'bedroom'
  | 'bathroom'
  | 'garden'
  | 'animals'
  | 'street'
  | 'worlds';

export type FurnitureType =
  | 'sofa'
  | 'sectional'
  | 'fireplace'
  | 'tvconsole'
  | 'mirror'
  | 'rug'
  | 'table'
  | 'lamp'
  | 'counter'
  | 'fridge'
  | 'stove'
  | 'dining'
  | 'bed'
  | 'bunkbed'
  | 'desk'
  | 'bookshelf'
  | 'bathtub'
  | 'shower'
  | 'bsink'
  | 'toilet'
  | 'washer'
  | 'rocker'
  | 'planter'
  | 'plant'
  | 'patiolight'
  | 'horse'
  | 'llama'
  | 'sheep'
  | 'pig'
  | 'cow'
  | 'zebra'
  | 'pug'
  | 'fence'
  | 'well'
  | 'coop'
  | 'barn'
  | 'silo'
  | 'windmill'
  | 'cake'
  | 'cupcake'
  | 'donut'
  | 'milkshake'
  | 'icecream'
  | 'burger'
  | 'mapletree'
  | 'birchtree'
  | 'flowerbush'
  | 'flowerclump'
  | 'chandelier'
  | 'curtains'
  | 'nightstand'
  | 'dresser'
  | 'accentchair'
  | 'roundrug'
  | 'sakuratree'
  | 'bamboo'
  | 'paperlantern'
  | 'ramen'
  | 'sushi'
  | 'dango'
  | 'bicycle'
  | 'schoolbus'
  | 'ambulance'
  | 'trafficlight'
  | 'walkway'
  | 'picketfence'
  // Street Pack (Quaternius) + harmonized procedural curbside props
  | 'streetlight'
  | 'doublestreetlight'
  | 'stopsign'
  | 'noparkingsign'
  | 'yieldsign'
  | 'mailbox'
  | 'parkbench'
  | 'firehydrant'
  | 'trashbin'
  // Furniture Pack (March 2019) unique pieces
  | 'studydesk'
  | 'officechair'
  | 'wardrobe'
  | 'shortcloset'
  | 'bookcasebooks'
  | 'barstool'
  | 'twinbed'
  // Timber loft platform (A-Frame cabin)
  | 'loftdeck'
  // Boutique Compact & Luxury Collection (small-space, high-craft pieces)
  | 'daybed'
  | 'murphybed'
  | 'loveseat'
  | 'bistrotable'
  | 'vanity'
  | 'compactkitchen'
  | 'goldlamp'
  | 'clawfootmini'
  // Wall Fixtures & Architectural Details (snap to any wall at realistic height!)
  | 'lightswitch'
  | 'outlet'
  | 'thermostat'
  | 'wallclock'
  | 'framedart'
  | 'wallshelf'
  | 'wallsconce'
  | 'coathooks'
  | 'towelrack'
  | 'chalkboard'
  // Tiny Tabletop Accents & Compact 1'-2' Nook Furniture
  | 'desklamp'
  | 'succulent'
  | 'coffeemaker'
  | 'toaster'
  | 'bookstack'
  | 'candle'
  | 'flowervase'
  | 'alarmclock'
  | 'pouf'
  | 'sidetable'
  | 'shoerack'
  | 'laundrybasket'
  | 'petbed'
  | 'coatstand'
  | 'minifridge'
  | 'stepstool'
  // Worlds & Storybook MegaKit Collection (Classic Furniture, Fantasy, Pirate Cove, Sci-Fi & Nature)
  | 'coffeetable'
  | 'cushionedchair'
  | 'cookieplate'
  | 'candelabra'
  | 'bookstand'
  | 'applebarrel'
  | 'treasurechest'
  | 'pirateanchor'
  | 'techdesk'
  | 'pinetree'
  | 'steppingstone'
  | 'ranchfence'
  // Nature Crops & Platformer Fun Props
  | 'appletree'
  | 'pumpkinpatch'
  | 'cornstalk'
  | 'goalflag';

export interface FurnitureItem {
  id: string;
  type: FurnitureType;
  position: [number, number, number];
  rotationY: number;
  color: string;
  /** Optional custom imported .glb model URL */
  customGlbUrl?: string;
  customHeightFt?: number;
  customName?: string;
}

export interface HouseBlueprint {
  id: string;
  name: string;
  tagline: string;
  styleBadge: string;
  foundation: {
    widthFt: number;
    depthFt: number;
    center: [number, number];
    porchDepthFt?: number;
  };
  walls: WallSegment[];
  roof?: RoofSpec;
  columns: PorchColumn[];
  furniture: FurnitureItem[];
  /** Per-square slab + flooring. Missing on old saves; derived from `foundation` on first edit. */
  grid?: HouseGrid;
}

export interface HoveredPartInfo {
  specId: string;
  wallId?: string;
  customTitle?: string;
  detailNote?: string;
  isWarning?: boolean;
}

export interface StructuralWarning {
  id: string;
  title: string;
  explanation: string;
  wallId?: string;
  position: [number, number, number];
  fixActionLabel: string;
  fixType: 'restore_header' | 'restore_studs' | 'restore_framing' | 'restore_column';
  openingId?: string;
  columnId?: string;
}
