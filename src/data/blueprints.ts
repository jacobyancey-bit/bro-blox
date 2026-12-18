import { HouseBlueprint, Opening, WallLayers, WallSegment } from '../types/architecture';

export function makeFinishedLayers(lengthFt: number, isExterior: boolean): WallLayers {
  const panelCount = Math.max(1, Math.ceil(lengthFt / 4));
  return {
    hasFraming: true,
    removedStudIndices: [],
    hasSheathing: isExterior,
    hasInsulation: isExterior,
    drywallPanels: Array(panelCount).fill(true),
    isMudded: true,
    isPrimed: true,
    hasBaseboard: true,
    hasExteriorSiding: isExterior,
  };
}

export function makeFramedOnlyLayers(lengthFt: number, isExterior: boolean): WallLayers {
  const panelCount = Math.max(1, Math.ceil(lengthFt / 4));
  return {
    hasFraming: true,
    removedStudIndices: [],
    hasSheathing: isExterior,
    hasInsulation: false,
    drywallPanels: Array(panelCount).fill(false),
    isMudded: false,
    isPrimed: false,
    hasBaseboard: false,
    hasExteriorSiding: isExterior,
  };
}

/**
 * Compact builder for a fully layered WallSegment (16" O.C. framing → sheathing → insulation →
 * 4'x8' drywall → mud/prime → finishes) so Layer X-Ray, the Building-Science Inspector and
 * Builder Mode carpentry/painting all work on every wall.
 */
function layeredWall(spec: {
  id: string;
  label: string;
  start: [number, number];
  end: [number, number];
  heightFt: number;
  isExterior: boolean;
  isLoadBearing: boolean;
  interiorColor: string;
  exteriorColor: string;
  sidingStyle: WallSegment['sidingStyle'];
  openings?: Opening[];
}): WallSegment {
  const lengthFt = Math.hypot(spec.end[0] - spec.start[0], spec.end[1] - spec.start[1]);
  return {
    ...spec,
    openings: spec.openings ?? [],
    layers: makeFinishedLayers(lengthFt, spec.isExterior),
  };
}

function win(id: string, offsetFt: number, widthFt: number, heightFt: number, sillHeightFt: number): Opening {
  return { id, type: 'window', offsetFt, widthFt, heightFt, sillHeightFt, hasHeader: true };
}

function door(id: string, offsetFt: number, widthFt = 3, heightFt = 6.8): Opening {
  return { id, type: 'door', offsetFt, widthFt, heightFt, sillHeightFt: 0, hasHeader: true };
}

// ---------------------------------------------------------------------------
// A-FRAME MOUNTAIN CABIN — 22' x 26', 20' rise roof starting 3' above the slab.
// Gable ends step up under the slope (4½' knee → 16' center glass wall).
// ---------------------------------------------------------------------------
const AF_INT = '#ead3b0'; // knotty-pine warm interior
const AF_EXT = '#a0673f'; // cedar stain
const aFrameCabin: HouseBlueprint = {
  id: 'aframe-mountain-cabin',
  name: 'A-Frame Mountain Cabin',
  tagline: 'Soaring 20\' timber A-frame, floor-to-peak glass gable, wood stove and a cozy sleeping loft.',
  styleBadge: 'A-Frame • Loft Cabin',
  foundation: { widthFt: 22, depthFt: 26, center: [0, 0], porchDepthFt: 6 },
  walls: [
    // Front gable (z = +13), runs +X
    layeredWall({
      id: 'af-front-l', label: 'Front Gable Knee Wall (West)', start: [-11, 13], end: [-4, 13], heightFt: 4.5,
      isExterior: true, isLoadBearing: true, interiorColor: AF_INT, exteriorColor: AF_EXT, sidingStyle: 'cedar',
    }),
    layeredWall({
      id: 'af-front-c', label: 'Front Glass Gable Wall', start: [-4, 13], end: [4, 13], heightFt: 16,
      isExterior: true, isLoadBearing: true, interiorColor: AF_INT, exteriorColor: AF_EXT, sidingStyle: 'cedar',
      openings: [door('af-front-door', 0.6, 3, 7), win('af-front-win-tall', 4.4, 3, 11, 1.5)],
    }),
    layeredWall({
      id: 'af-front-r', label: 'Front Gable Knee Wall (East)', start: [4, 13], end: [11, 13], heightFt: 4.5,
      isExterior: true, isLoadBearing: true, interiorColor: AF_INT, exteriorColor: AF_EXT, sidingStyle: 'cedar',
    }),
    // Back gable (z = -13), runs -X
    layeredWall({
      id: 'af-back-r', label: 'Back Gable Knee Wall (East)', start: [11, -13], end: [4, -13], heightFt: 4.5,
      isExterior: true, isLoadBearing: true, interiorColor: AF_INT, exteriorColor: AF_EXT, sidingStyle: 'cedar',
    }),
    layeredWall({
      id: 'af-back-c', label: 'Back Gable Wall (Loft Window)', start: [4, -13], end: [-4, -13], heightFt: 16,
      isExterior: true, isLoadBearing: true, interiorColor: AF_INT, exteriorColor: AF_EXT, sidingStyle: 'cedar',
      openings: [win('af-back-win-lo', 0.8, 3, 4, 3), win('af-back-win-loft', 4.2, 3, 3.5, 9.5)],
    }),
    layeredWall({
      id: 'af-back-l', label: 'Back Gable Knee Wall (West)', start: [-4, -13], end: [-11, -13], heightFt: 4.5,
      isExterior: true, isLoadBearing: true, interiorColor: AF_INT, exteriorColor: AF_EXT, sidingStyle: 'cedar',
    }),
    // Side knee walls carrying the rafter feet
    layeredWall({
      id: 'af-left', label: 'West Rafter Knee Wall', start: [-11, -13], end: [-11, 13], heightFt: 4.5,
      isExterior: true, isLoadBearing: true, interiorColor: AF_INT, exteriorColor: AF_EXT, sidingStyle: 'cedar',
      openings: [win('af-left-win', 15, 4, 2.2, 1.4)],
    }),
    layeredWall({
      id: 'af-right', label: 'East Rafter Knee Wall', start: [11, 13], end: [11, -13], heightFt: 4.5,
      isExterior: true, isLoadBearing: true, interiorColor: AF_INT, exteriorColor: AF_EXT, sidingStyle: 'cedar',
      openings: [win('af-right-win', 9, 4, 2.2, 1.4)],
    }),
    // Bath nook partition tucked under the loft
    layeredWall({
      id: 'af-bath-div', label: 'Bath Nook Partition (Under Loft)', start: [-4, -5], end: [-4, -13], heightFt: 7,
      isExterior: false, isLoadBearing: false, interiorColor: '#dfe9e2', exteriorColor: AF_INT, sidingStyle: 'stucco',
      openings: [door('af-bath-door', 0.6, 2.6)],
    }),
  ],
  roof: {
    style: 'aframe',
    widthFt: 24,
    depthFt: 28,
    center: [0, 0],
    elevationFt: 3,
    pitchRise: 20,
    color: '#5b4636',
    hasRafters: true,
    hasShingles: true,
  },
  columns: [],
  furniture: [
    { id: 'af-loft', type: 'loftdeck', position: [0, 0, -8.5], rotationY: 0, color: '#c99b6d' },
    { id: 'af-loft-bed', type: 'twinbed', position: [-0.5, 8.15, -9.6], rotationY: Math.PI / 2, color: '#a9c5d9' },
    { id: 'af-rug', type: 'rug', position: [0, 0, 3.5], rotationY: 0, color: '#c8714e' },
    { id: 'af-sofa', type: 'sofa', position: [0, 0, 0.5], rotationY: 0, color: '#9c6644' },
    { id: 'af-table', type: 'table', position: [0, 0, 3.8], rotationY: 0, color: '#8a5a3c' },
    { id: 'af-stove', type: 'fireplace', position: [5.6, 0, 6.5], rotationY: -Math.PI / 2, color: '#6b5a4e' },
    { id: 'af-chair', type: 'accentchair', position: [-5, 0, 5.5], rotationY: Math.PI / 2, color: '#b5651d' },
    { id: 'af-books', type: 'bookcasebooks', position: [-7.2, 0, 11.6], rotationY: Math.PI, color: '#b08968' },
    { id: 'af-counter', type: 'counter', position: [6.4, 0, -3], rotationY: -Math.PI / 2, color: '#9db59b' },
    { id: 'af-range', type: 'stove', position: [6.4, 0, -6.4], rotationY: -Math.PI / 2, color: '#faf9f6' },
    { id: 'af-stool', type: 'barstool', position: [4.6, 0, -1.2], rotationY: 0, color: '#b08968' },
    { id: 'af-tub', type: 'bathtub', position: [-8.2, 0, -9], rotationY: 0, color: '#faf9f6' },
    { id: 'af-lamp', type: 'lamp', position: [-4.8, 0, 0.6], rotationY: 0, color: '#f3d58d' },
    { id: 'af-rocker', type: 'rocker', position: [-6, 0, 16], rotationY: Math.PI / 5, color: '#8a5a3c' },
    { id: 'af-lantern', type: 'patiolight', position: [9.5, 0, 17.5], rotationY: 0, color: '#f6d58e' },
  ],
};

// ---------------------------------------------------------------------------
// VICTORIAN PAINTED LADY — 26' x 24' + 6' wraparound-style porch, 10' walls,
// steep gable, angled bay window walls with crisp white trim over real headers.
// ---------------------------------------------------------------------------
const VP_BODY = '#c7b8d9'; // lavender body
const VP_BAY = '#f2b5c4'; // rose bay accent
const VP_INT = '#f7efe3';
const victorianPaintedLady: HouseBlueprint = {
  id: 'victorian-painted-lady',
  name: 'Victorian Painted Lady',
  tagline: 'Pastel lavender & rose, a three-sided bay window parlor, steep gable and a columned front porch.',
  styleBadge: 'Victorian • Bay Windows',
  foundation: { widthFt: 26, depthFt: 24, center: [0, 0], porchDepthFt: 6 },
  walls: [
    // Front facade (z = +12) runs +X, broken by a 3-sided bay that projects 2.5' onto the porch
    layeredWall({
      id: 'vp-front-l', label: 'Front Wall (West Return)', start: [-13, 12], end: [-11, 12], heightFt: 10,
      isExterior: true, isLoadBearing: true, interiorColor: VP_INT, exteriorColor: VP_BODY, sidingStyle: 'clapboard',
    }),
    layeredWall({
      id: 'vp-bay-l', label: 'Bay Window Wall (Left Angle)', start: [-11, 12], end: [-9.5, 14.5], heightFt: 10,
      isExterior: true, isLoadBearing: true, interiorColor: '#f3e3ea', exteriorColor: VP_BAY, sidingStyle: 'shingle',
      openings: [win('vp-bay-l-win', 0.56, 1.8, 5, 2.4)],
    }),
    layeredWall({
      id: 'vp-bay-c', label: 'Bay Window Wall (Center)', start: [-9.5, 14.5], end: [-4.5, 14.5], heightFt: 10,
      isExterior: true, isLoadBearing: true, interiorColor: '#f3e3ea', exteriorColor: VP_BAY, sidingStyle: 'shingle',
      openings: [win('vp-bay-c-win', 0.75, 3.5, 5.5, 2.2)],
    }),
    layeredWall({
      id: 'vp-bay-r', label: 'Bay Window Wall (Right Angle)', start: [-4.5, 14.5], end: [-3, 12], heightFt: 10,
      isExterior: true, isLoadBearing: true, interiorColor: '#f3e3ea', exteriorColor: VP_BAY, sidingStyle: 'shingle',
      openings: [win('vp-bay-r-win', 0.56, 1.8, 5, 2.4)],
    }),
    layeredWall({
      id: 'vp-front-r', label: 'Front Porch Wall (Entry)', start: [-3, 12], end: [13, 12], heightFt: 10,
      isExterior: true, isLoadBearing: true, interiorColor: VP_INT, exteriorColor: VP_BODY, sidingStyle: 'clapboard',
      openings: [door('vp-front-door', 3, 3.2, 7.4), win('vp-front-win', 10, 3, 5.5, 2.4)],
    }),
    // Back (z = -12) runs -X
    layeredWall({
      id: 'vp-back', label: 'Back Garden Wall', start: [13, -12], end: [-13, -12], heightFt: 10,
      isExterior: true, isLoadBearing: true, interiorColor: VP_INT, exteriorColor: VP_BODY, sidingStyle: 'clapboard',
      openings: [win('vp-back-win-1', 3, 3, 5, 2.6), door('vp-back-door', 11.5), win('vp-back-win-2', 19, 3, 5, 2.6)],
    }),
    layeredWall({
      id: 'vp-left', label: 'West Parlor Wall', start: [-13, -12], end: [-13, 12], heightFt: 10,
      isExterior: true, isLoadBearing: true, interiorColor: VP_INT, exteriorColor: VP_BODY, sidingStyle: 'clapboard',
      openings: [win('vp-left-win-1', 2.5, 2.6, 5.5, 2.4), win('vp-left-win-2', 18.5, 2.6, 5.5, 2.4)],
    }),
    layeredWall({
      id: 'vp-right', label: 'East Bedroom Wall', start: [13, 12], end: [13, -12], heightFt: 10,
      isExterior: true, isLoadBearing: true, interiorColor: '#e8eff2', exteriorColor: VP_BODY, sidingStyle: 'clapboard',
      openings: [win('vp-right-win-1', 5, 2.6, 5.5, 2.4), win('vp-right-win-2', 16, 2.6, 5.5, 2.4)],
    }),
    // Interior partitions: parlor | hall, and bedroom
    layeredWall({
      id: 'vp-int-hall', label: 'Parlor / Hall Partition', start: [1, -12], end: [1, 6], heightFt: 10,
      isExterior: false, isLoadBearing: true, interiorColor: '#f0e2d0', exteriorColor: '#f0e2d0', sidingStyle: 'stucco',
      openings: [door('vp-int-parlor-door', 12.5, 3.4, 7.2)],
    }),
    layeredWall({
      id: 'vp-int-bed', label: 'Bedroom Partition', start: [1, -2], end: [13, -2], heightFt: 10,
      isExterior: false, isLoadBearing: false, interiorColor: '#e8eff2', exteriorColor: '#f0e2d0', sidingStyle: 'stucco',
      openings: [door('vp-int-bed-door', 1.5)],
    }),
  ],
  roof: {
    style: 'gable',
    widthFt: 29,
    depthFt: 32,
    center: [0, 2.8],
    elevationFt: 10,
    pitchRise: 10,
    color: '#6b5876',
    hasRafters: true,
    hasShingles: true,
  },
  columns: [
    { id: 'vp-col-1', position: [-1.6, 17.3], heightFt: 10, style: 'craftsman' },
    { id: 'vp-col-2', position: [5.4, 17.3], heightFt: 10, style: 'craftsman' },
    { id: 'vp-col-3', position: [12.2, 17.3], heightFt: 10, style: 'craftsman' },
  ],
  furniture: [
    { id: 'vp-fireplace', type: 'fireplace', position: [-11.4, 0, -0.5], rotationY: Math.PI / 2, color: '#b9a89a' },
    { id: 'vp-sofa', type: 'sofa', position: [-6, 0, -6.5], rotationY: 0, color: '#9db59b' },
    { id: 'vp-rug', type: 'roundrug', position: [-6.5, 0, -1.5], rotationY: 0, color: '#dca3a7' },
    { id: 'vp-table', type: 'table', position: [-6.5, 0, -1.5], rotationY: 0, color: '#8a5a3c' },
    { id: 'vp-bay-chair', type: 'accentchair', position: [-7, 0, 11.5], rotationY: Math.PI, color: '#dca3a7' },
    { id: 'vp-bay-plant', type: 'plant', position: [-9.5, 0, 12.4], rotationY: 0, color: '#6b9e78' },
    { id: 'vp-chandelier', type: 'chandelier', position: [-6.5, 0, -1.5], rotationY: 0, color: '#e6b85c' },
    { id: 'vp-books', type: 'bookcasebooks', position: [0.2, 0, -8], rotationY: -Math.PI / 2, color: '#b08968' },
    { id: 'vp-bed', type: 'twinbed', position: [8, 0, -7], rotationY: 0, color: '#c7b8d9' },
    { id: 'vp-wardrobe', type: 'wardrobe', position: [11.9, 0, -5], rotationY: -Math.PI / 2, color: '#8a5a3c' },
    { id: 'vp-nightstand', type: 'nightstand', position: [5.2, 0, -10.8], rotationY: 0, color: '#b08968' },
    { id: 'vp-desk', type: 'studydesk', position: [9.5, 0, 10.6], rotationY: Math.PI, color: '#a87c56' },
    { id: 'vp-desk-chair', type: 'officechair', position: [9.5, 0, 8.7], rotationY: 0, color: '#486581' },
    { id: 'vp-rocker-1', type: 'rocker', position: [3, 0, 15], rotationY: Math.PI / 8, color: '#faf6f0' },
    { id: 'vp-rocker-2', type: 'rocker', position: [9.5, 0, 15], rotationY: -Math.PI / 8, color: '#faf6f0' },
    { id: 'vp-planter', type: 'planter', position: [-7, 0, 16.6], rotationY: 0, color: '#c7b8d9' },
  ],
};

export function makeStarterBareFrameLayers(lengthFt: number): WallLayers {
  const panelCount = Math.max(1, Math.ceil(lengthFt / 4));
  return {
    hasFraming: true,
    removedStudIndices: [],
    hasSheathing: false,
    hasInsulation: false,
    drywallPanels: Array(panelCount).fill(false),
    isMudded: false,
    isPrimed: false,
    hasBaseboard: false,
    hasExteriorSiding: false,
  };
}

export const SHOWCASE_BLUEPRINTS: HouseBlueprint[] = [
  {
    id: 'starter-home-phase1',
    name: 'Starter Cottage — Phase 1 Build',
    tagline:
      'Your Day-1 starting build! Freshly framed 2×4 studs on a sunny centered lot — close in sheathing, siding, roof shingles, drywall, paint & expand your town from here.',
    styleBadge: 'Start Here • Phase 1 Build',
    foundation: {
      widthFt: 20,
      depthFt: 16,
      center: [0, 0],
      porchDepthFt: 4,
    },
    walls: [
      {
        id: 'st-front',
        label: 'Front Porch Wall',
        start: [-10, 8],
        end: [10, 8],
        heightFt: 8,
        isExterior: true,
        isLoadBearing: true,
        interiorColor: '#faf3e8',
        exteriorColor: '#8ba88e',
        sidingStyle: 'clapboard',
        openings: [
          door('st-front-door', 8.5, 3, 6.8),
          win('st-front-win-l', 2.5, 4, 3.8, 2.6),
          win('st-front-win-r', 13.5, 4, 3.8, 2.6),
        ],
        layers: makeStarterBareFrameLayers(20),
      },
      {
        id: 'st-back',
        label: 'Back Garden Wall',
        start: [10, -8],
        end: [-10, -8],
        heightFt: 8,
        isExterior: true,
        isLoadBearing: true,
        interiorColor: '#faf3e8',
        exteriorColor: '#8ba88e',
        sidingStyle: 'clapboard',
        openings: [win('st-back-win', 7.5, 5, 4, 2.6)],
        layers: makeStarterBareFrameLayers(20),
      },
      {
        id: 'st-west',
        label: 'West Side Wall',
        start: [-10, -8],
        end: [-10, 8],
        heightFt: 8,
        isExterior: true,
        isLoadBearing: true,
        interiorColor: '#faf3e8',
        exteriorColor: '#8ba88e',
        sidingStyle: 'clapboard',
        openings: [win('st-west-win', 6, 4, 3.8, 2.6)],
        layers: makeStarterBareFrameLayers(16),
      },
      {
        id: 'st-east',
        label: 'East Side Wall',
        start: [10, 8],
        end: [10, -8],
        heightFt: 8,
        isExterior: true,
        isLoadBearing: true,
        interiorColor: '#faf3e8',
        exteriorColor: '#8ba88e',
        sidingStyle: 'clapboard',
        openings: [win('st-east-win', 6, 4, 3.8, 2.6)],
        layers: makeStarterBareFrameLayers(16),
      },
    ],
    roof: {
      style: 'gable',
      widthFt: 23,
      depthFt: 22,
      center: [0, 1.5],
      elevationFt: 8,
      pitchRise: 5,
      color: '#7c5c4b',
      hasRafters: true,
      hasShingles: false,
    },
    columns: [
      { id: 'st-col-1', position: [-9, 11.2], heightFt: 8, style: 'craftsman' },
      { id: 'st-col-2', position: [9, 11.2], heightFt: 8, style: 'craftsman' },
    ],
    furniture: [
      { id: 'st-bed', type: 'daybed', position: [-5.5, 0, -4.8], rotationY: 0, color: '#6b8e82' },
    ],
  },

  {
    id: 'craftsman-bungalow',
    name: 'Sunny Craftsman Bungalow',
    tagline: 'Cozy front porch, tapered columns, warm sage siding, and a full living + studio layout.',
    styleBadge: 'Craftsman • 1-Story',
    foundation: {
      widthFt: 24,
      depthFt: 20,
      center: [0, 0],
      porchDepthFt: 6,
    },
    walls: [
      {
        id: 'cb-front',
        label: 'Front Porch Wall',
        start: [-12, 10],
        end: [12, 10],
        heightFt: 9,
        isExterior: true,
        isLoadBearing: true,
        interiorColor: '#f7efe3',
        exteriorColor: '#8ba88e',
        sidingStyle: 'clapboard',
        openings: [
          {
            id: 'cb-front-door',
            type: 'door',
            offsetFt: 10.5,
            widthFt: 3,
            heightFt: 6.8,
            sillHeightFt: 0,
            hasHeader: true,
          },
          {
            id: 'cb-front-win-l',
            type: 'window',
            offsetFt: 3,
            widthFt: 5,
            heightFt: 4,
            sillHeightFt: 2.8,
            hasHeader: true,
          },
          {
            id: 'cb-front-win-r',
            type: 'window',
            offsetFt: 16,
            widthFt: 5,
            heightFt: 4,
            sillHeightFt: 2.8,
            hasHeader: true,
          },
        ],
        layers: makeFinishedLayers(24, true),
      },
      {
        id: 'cb-back',
        label: 'Garden View Back Wall',
        start: [12, -10],
        end: [-12, -10],
        heightFt: 9,
        isExterior: true,
        isLoadBearing: true,
        interiorColor: '#f5ece0',
        exteriorColor: '#8ba88e',
        sidingStyle: 'clapboard',
        openings: [
          {
            id: 'cb-back-win-1',
            type: 'window',
            offsetFt: 4,
            widthFt: 6,
            heightFt: 4.2,
            sillHeightFt: 2.8,
            hasHeader: true,
          },
          {
            id: 'cb-back-win-2',
            type: 'window',
            offsetFt: 15,
            widthFt: 5,
            heightFt: 4.2,
            sillHeightFt: 2.8,
            hasHeader: true,
          },
        ],
        layers: makeFinishedLayers(24, true),
      },
      {
        id: 'cb-left',
        label: 'West Sunroom Wall',
        start: [-12, -10],
        end: [-12, 10],
        heightFt: 9,
        isExterior: true,
        isLoadBearing: true,
        interiorColor: '#f7efe3',
        exteriorColor: '#8ba88e',
        sidingStyle: 'clapboard',
        openings: [
          {
            id: 'cb-left-win',
            type: 'window',
            offsetFt: 7,
            widthFt: 6,
            heightFt: 4.2,
            sillHeightFt: 2.8,
            hasHeader: true,
          },
        ],
        layers: makeFinishedLayers(20, true),
      },
      {
        id: 'cb-right',
        label: 'East Studio Wall',
        start: [12, 10],
        end: [12, -10],
        heightFt: 9,
        isExterior: true,
        isLoadBearing: true,
        interiorColor: '#e8eff2',
        exteriorColor: '#8ba88e',
        sidingStyle: 'clapboard',
        openings: [
          {
            id: 'cb-right-win',
            type: 'window',
            offsetFt: 7,
            widthFt: 5,
            heightFt: 4.2,
            sillHeightFt: 2.8,
            hasHeader: true,
          },
        ],
        layers: makeFinishedLayers(20, true),
      },
      {
        id: 'cb-interior-div',
        label: 'Living / Studio Partition Wall',
        start: [2, -10],
        end: [2, 4],
        heightFt: 9,
        isExterior: false,
        isLoadBearing: false,
        interiorColor: '#f3d9c6',
        exteriorColor: '#f3d9c6',
        sidingStyle: 'stucco',
        openings: [
          {
            id: 'cb-int-door',
            type: 'door',
            offsetFt: 8,
            widthFt: 3,
            heightFt: 6.8,
            sillHeightFt: 0,
            hasHeader: true,
          },
        ],
        layers: makeFinishedLayers(14, false),
      },
    ],
    roof: {
      style: 'gable',
      widthFt: 27,
      depthFt: 28,
      center: [0, 2.5],
      elevationFt: 9,
      pitchRise: 5.5,
      color: '#7c5c4b',
      hasRafters: true,
      hasShingles: true,
    },
    columns: [
      { id: 'col-1', position: [-11, 15.2], heightFt: 9, style: 'craftsman' },
      { id: 'col-2', position: [-3.5, 15.2], heightFt: 9, style: 'craftsman' },
      { id: 'col-3', position: [3.5, 15.2], heightFt: 9, style: 'craftsman' },
      { id: 'col-4', position: [11, 15.2], heightFt: 9, style: 'craftsman' },
    ],
    furniture: [
      { id: 'f-sofa', type: 'sofa', position: [-6, 0, -4.5], rotationY: 0, color: '#d98a6c' },
      { id: 'f-rug', type: 'rug', position: [-6, 0, -1], rotationY: 0, color: '#e6c79c' },
      { id: 'f-table', type: 'table', position: [-6, 0, -1], rotationY: 0, color: '#a87c56' },
      { id: 'f-bed', type: 'bed', position: [7.2, 0, -4.2], rotationY: 0, color: '#9ab4c7' },
      { id: 'f-shelf', type: 'bookshelf', position: [10.8, 0, 5.5], rotationY: -Math.PI / 2, color: '#b08968' },
      { id: 'f-plant1', type: 'plant', position: [-10.2, 0, 7.8], rotationY: 0, color: '#6b9e78' },
      { id: 'f-lamp', type: 'lamp', position: [-10, 0, -7.8], rotationY: 0, color: '#f3d58d' },
    ],
  },

  {
    id: 'ready-to-build-shell',
    name: 'Carpentry Workshop Shell',
    tagline: 'Freshly framed with 16" O.C. studs & headers—walk inside to insulate, hang drywall, mud, prime & paint!',
    styleBadge: 'Hands-On Build • Bare Studs',
    foundation: {
      widthFt: 20,
      depthFt: 16,
      center: [0, 0],
      porchDepthFt: 4,
    },
    walls: [
      {
        id: 'ws-front',
        label: 'Front Framed Wall',
        start: [-10, 8],
        end: [10, 8],
        heightFt: 8,
        isExterior: true,
        isLoadBearing: true,
        interiorColor: '#f7f2ea',
        exteriorColor: '#d9b991',
        sidingStyle: 'cedar',
        openings: [
          {
            id: 'ws-door',
            type: 'door',
            offsetFt: 8.5,
            widthFt: 3,
            heightFt: 6.8,
            sillHeightFt: 0,
            hasHeader: true,
          },
          {
            id: 'ws-win-l',
            type: 'window',
            offsetFt: 2.5,
            widthFt: 4,
            heightFt: 3.8,
            sillHeightFt: 2.6,
            hasHeader: true,
          },
        ],
        layers: makeFramedOnlyLayers(20, true),
      },
      {
        id: 'ws-back',
        label: 'Back Practice Wall (Drywall & Paint Me!)',
        start: [10, -8],
        end: [-10, -8],
        heightFt: 8,
        isExterior: true,
        isLoadBearing: true,
        interiorColor: '#f7f2ea',
        exteriorColor: '#d9b991',
        sidingStyle: 'cedar',
        openings: [
          {
            id: 'ws-back-win',
            type: 'window',
            offsetFt: 7,
            widthFt: 6,
            heightFt: 3.8,
            sillHeightFt: 2.6,
            hasHeader: true,
          },
        ],
        layers: {
          hasFraming: true,
          removedStudIndices: [],
          hasSheathing: true,
          hasInsulation: true,
          drywallPanels: [true, true, false, false, false],
          isMudded: false,
          isPrimed: false,
          hasBaseboard: false,
          hasExteriorSiding: true,
        },
      },
      {
        id: 'ws-left',
        label: 'West Framed Wall',
        start: [-10, -8],
        end: [-10, 8],
        heightFt: 8,
        isExterior: true,
        isLoadBearing: true,
        interiorColor: '#f7f2ea',
        exteriorColor: '#d9b991',
        sidingStyle: 'cedar',
        openings: [],
        layers: makeFramedOnlyLayers(16, true),
      },
      {
        id: 'ws-right',
        label: 'East Ready-to-Paint Wall',
        start: [10, 8],
        end: [10, -8],
        heightFt: 8,
        isExterior: true,
        isLoadBearing: true,
        interiorColor: '#ece9e2',
        exteriorColor: '#d9b991',
        sidingStyle: 'cedar',
        openings: [],
        layers: {
          hasFraming: true,
          removedStudIndices: [],
          hasSheathing: true,
          hasInsulation: true,
          drywallPanels: [true, true, true, true],
          isMudded: true,
          isPrimed: false,
          hasBaseboard: false,
          hasExteriorSiding: true,
        },
      },
    ],
    roof: {
      style: 'gable',
      widthFt: 23,
      depthFt: 22,
      center: [0, 1.5],
      elevationFt: 8,
      pitchRise: 5,
      color: '#6e7b85',
      hasRafters: true,
      hasShingles: false,
    },
    columns: [
      { id: 'ws-col-1', position: [-9, 11.2], heightFt: 8, style: 'timber' },
      { id: 'ws-col-2', position: [9, 11.2], heightFt: 8, style: 'timber' },
    ],
    furniture: [],
  },

  {
    id: 'modern-glass-villa',
    name: 'Modern Cedar & Glass Villa',
    tagline: 'Sleek cantilevered roof, panoramic picture windows with heavy headers, and warm minimalist interiors.',
    styleBadge: 'Modern • Luxury Freebie',
    foundation: {
      widthFt: 28,
      depthFt: 20,
      center: [0, 0],
      porchDepthFt: 5,
    },
    walls: [
      {
        id: 'mv-front',
        label: 'Panoramic Glass Facade',
        start: [-14, 10],
        end: [14, 10],
        heightFt: 10,
        isExterior: true,
        isLoadBearing: true,
        interiorColor: '#faf7f2',
        exteriorColor: '#f2ece4',
        sidingStyle: 'stucco',
        openings: [
          {
            id: 'mv-door',
            type: 'door',
            offsetFt: 12.2,
            widthFt: 3.5,
            heightFt: 7.5,
            sillHeightFt: 0,
            hasHeader: true,
          },
          {
            id: 'mv-win-1',
            type: 'window',
            offsetFt: 2.5,
            widthFt: 7.5,
            heightFt: 6,
            sillHeightFt: 2,
            hasHeader: true,
          },
          {
            id: 'mv-win-2',
            type: 'window',
            offsetFt: 18,
            widthFt: 7.5,
            heightFt: 6,
            sillHeightFt: 2,
            hasHeader: true,
          },
        ],
        layers: makeFinishedLayers(28, true),
      },
      {
        id: 'mv-back',
        label: 'North Gallery Wall',
        start: [14, -10],
        end: [-14, -10],
        heightFt: 10,
        isExterior: true,
        isLoadBearing: true,
        interiorColor: '#f4efe8',
        exteriorColor: '#c98e5b',
        sidingStyle: 'cedar',
        openings: [
          {
            id: 'mv-back-win',
            type: 'window',
            offsetFt: 9,
            widthFt: 10,
            heightFt: 5.5,
            sillHeightFt: 2.5,
            hasHeader: true,
          },
        ],
        layers: makeFinishedLayers(28, true),
      },
      {
        id: 'mv-left',
        label: 'West Stucco Wall',
        start: [-14, -10],
        end: [-14, 10],
        heightFt: 10,
        isExterior: true,
        isLoadBearing: true,
        interiorColor: '#e4ede9',
        exteriorColor: '#f2ece4',
        sidingStyle: 'stucco',
        openings: [
          {
            id: 'mv-left-win',
            type: 'window',
            offsetFt: 6,
            widthFt: 8,
            heightFt: 5.5,
            sillHeightFt: 2.5,
            hasHeader: true,
          },
        ],
        layers: makeFinishedLayers(20, true),
      },
      {
        id: 'mv-right',
        label: 'East Cedar Accent Wall',
        start: [14, 10],
        end: [14, -10],
        heightFt: 10,
        isExterior: true,
        isLoadBearing: true,
        interiorColor: '#faf7f2',
        exteriorColor: '#c98e5b',
        sidingStyle: 'cedar',
        openings: [],
        layers: makeFinishedLayers(20, true),
      },
      {
        id: 'mv-divider',
        label: 'Gallery Accent Wall',
        start: [4, -10],
        end: [4, 2],
        heightFt: 10,
        isExterior: false,
        isLoadBearing: false,
        interiorColor: '#d4e2dc',
        exteriorColor: '#d4e2dc',
        sidingStyle: 'stucco',
        openings: [],
        layers: makeFinishedLayers(12, false),
      },
    ],
    roof: {
      style: 'flat',
      widthFt: 32,
      depthFt: 28,
      center: [0, 2],
      elevationFt: 10,
      pitchRise: 0,
      color: '#4a5568',
      hasRafters: true,
      hasShingles: true,
    },
    columns: [
      { id: 'mv-col-1', position: [-13, 14.2], heightFt: 10, style: 'modern' },
      { id: 'mv-col-2', position: [13, 14.2], heightFt: 10, style: 'modern' },
    ],
    furniture: [
      { id: 'mv-sofa', type: 'sofa', position: [-5, 0, -2], rotationY: 0, color: '#6b9080' },
      { id: 'mv-rug', type: 'rug', position: [-5, 0, 1.5], rotationY: 0, color: '#f0e4d4' },
      { id: 'mv-table', type: 'table', position: [-5, 0, 1.5], rotationY: 0, color: '#d4a373' },
      { id: 'mv-bed', type: 'bed', position: [9.0, 0, -3.8], rotationY: 0, color: '#e0a994' },
      { id: 'mv-plant', type: 'plant', position: [11.5, 0, 7.2], rotationY: 0, color: '#588157' },
      { id: 'mv-lamp', type: 'lamp', position: [-11.5, 0, -7.5], rotationY: 0, color: '#f4d35e' },
    ],
  },

  aFrameCabin,

  victorianPaintedLady,

  {
    id: 'blank-lot',
    name: 'Blank Sunny Foundation',
    tagline: 'A clean 24\'×20\' poured concrete slab ready for your own custom floor plan from scratch.',
    styleBadge: 'Custom Sandbox',
    foundation: {
      widthFt: 24,
      depthFt: 20,
      center: [0, 0],
      porchDepthFt: 0,
    },
    walls: [],
    columns: [],
    furniture: [],
  },
];
