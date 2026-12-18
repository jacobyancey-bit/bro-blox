import {
  FurnitureItem,
  FurnitureType,
  HouseBlueprint,
  Opening,
  PorchColumn,
  RoofSpec,
  WallSegment,
} from '../types/architecture';
import { makeFinishedLayers, makeFramedOnlyLayers } from '../data/blueprints';
import { evaluateFurniturePlacement } from './furniturePlacement';

export type HouseStylePreset =
  | 'farmhouse'
  | 'coastal'
  | 'midcentury'
  | 'bakery_loft'
  | 'cottage'
  | 'craftsman'
  | 'aframe';

export type RoomLayoutPreset = 'open_studio' | 'two_room' | 'three_room_bath' | 'four_room_family';
export type FurnishThemePreset = 'cozy_family' | 'boutique_luxe' | 'bakery_cafe' | 'minimal_studio' | 'bare_shell';
export type YardThemePreset = 'cottage_garden' | 'picket_farmhouse' | 'zen_bamboo' | 'bistro_patio' | 'clean_lawn';

export interface HouseRecipe {
  id: string;
  name: string;
  tagline: string;
  styleBadge: string;
  style: HouseStylePreset;
  widthFt: number;
  depthFt: number;
  porchDepthFt: number;
  roofStyle: 'gable' | 'flat' | 'aframe';
  roofPitch: number;
  exteriorColor: string;
  interiorColor: string;
  roofColor: string;
  sidingStyle: 'clapboard' | 'stucco' | 'cedar' | 'shingle';
  rooms: RoomLayoutPreset;
  furnishTheme: FurnishThemePreset;
  yardTheme: YardThemePreset;
  /** Optional 'bare_frame' for DIY builds; defaults to 'finished' */
  buildState?: 'finished' | 'bare_frame';
  /** Visual preview hint for HousePreviewThumbnail (sky/tree mood) */
  previewMood?: 'morning' | 'coastal' | 'sunset' | 'garden' | 'modern';
}

function makeWin(id: string, offsetFt: number, widthFt = 4, heightFt = 3.6, sillHeightFt = 2.6): Opening {
  return { id, type: 'window', offsetFt, widthFt, heightFt, sillHeightFt, hasHeader: true };
}

function makeDoor(id: string, offsetFt: number, widthFt = 3.2): Opening {
  return { id, type: 'door', offsetFt, widthFt, heightFt: 6.8, sillHeightFt: 0, hasHeader: true };
}

/**
 * Generates a complete, structurally valid, furniture-validated HouseBlueprint
 * from a concise ~15-line HouseRecipe.
 */
export function generateBlueprintFromRecipe(recipe: HouseRecipe): HouseBlueprint {
  const w = Math.max(16, Math.min(34, Math.round(recipe.widthFt / 2) * 2));
  const d = Math.max(14, Math.min(26, Math.round(recipe.depthFt / 2) * 2));
  const hw = w / 2;
  const hd = d / 2;
  const wallH = 8;
  const bare = recipe.buildState === 'bare_frame';
  const makeLayers = (len: number, isExt: boolean) =>
    bare ? makeFramedOnlyLayers(len, isExt) : makeFinishedLayers(len, isExt);

  const prefix = recipe.id.slice(0, 6);

  // Exterior Perimeter Walls (CCW around centered footprint)
  const frontDoorOff = Math.max(2, Number((w / 2 - 1.6).toFixed(1)));
  const frontOpenings: Opening[] = [makeDoor(`${prefix}-fdoor`, frontDoorOff, 3.2)];
  if (w >= 20) {
    frontOpenings.push(makeWin(`${prefix}-fwin-l`, Math.max(1.5, frontDoorOff - 5.5), 3.6));
    frontOpenings.push(makeWin(`${prefix}-fwin-r`, Math.min(w - 5.1, frontDoorOff + 4.8), 3.6));
  }

  const backOpenings: Opening[] =
    w >= 22
      ? [makeWin(`${prefix}-bwin-1`, 3.5, 4.2), makeWin(`${prefix}-bwin-2`, w - 7.7, 4.2)]
      : [makeWin(`${prefix}-bwin-1`, w / 2 - 2.2, 4.4)];

  const sideOpeningsL: Opening[] = [makeWin(`${prefix}-lwin`, d / 2 - 2.0, 4.0)];
  const sideOpeningsR: Opening[] = [makeWin(`${prefix}-rwin`, d / 2 - 2.0, 4.0)];

  const walls: WallSegment[] = [
    {
      id: `${prefix}-front`,
      label: 'Front Entry Wall',
      start: [-hw, hd],
      end: [hw, hd],
      heightFt: wallH,
      isExterior: true,
      isLoadBearing: true,
      interiorColor: recipe.interiorColor,
      exteriorColor: recipe.exteriorColor,
      sidingStyle: recipe.sidingStyle,
      openings: frontOpenings,
      layers: makeLayers(w, true),
    },
    {
      id: `${prefix}-back`,
      label: 'Back Garden Wall',
      start: [hw, -hd],
      end: [-hw, -hd],
      heightFt: wallH,
      isExterior: true,
      isLoadBearing: true,
      interiorColor: recipe.interiorColor,
      exteriorColor: recipe.exteriorColor,
      sidingStyle: recipe.sidingStyle,
      openings: backOpenings,
      layers: makeLayers(w, true),
    },
    {
      id: `${prefix}-west`,
      label: 'West Side Wall',
      start: [-hw, -hd],
      end: [-hw, hd],
      heightFt: wallH,
      isExterior: true,
      isLoadBearing: true,
      interiorColor: recipe.interiorColor,
      exteriorColor: recipe.exteriorColor,
      sidingStyle: recipe.sidingStyle,
      openings: sideOpeningsL,
      layers: makeLayers(d, true),
    },
    {
      id: `${prefix}-east`,
      label: 'East Side Wall',
      start: [hw, hd],
      end: [hw, -hd],
      heightFt: wallH,
      isExterior: true,
      isLoadBearing: true,
      interiorColor: recipe.interiorColor,
      exteriorColor: recipe.exteriorColor,
      sidingStyle: recipe.sidingStyle,
      openings: sideOpeningsR,
      layers: makeLayers(d, true),
    },
  ];

  // Interior Partition Walls (framed with interior doorways!)
  if (recipe.rooms === 'two_room' || recipe.rooms === 'three_room_bath' || recipe.rooms === 'four_room_family') {
    const splitX = recipe.rooms === 'two_room' ? 2 : 1;
    walls.push({
      id: `${prefix}-int-main`,
      label: 'Interior Hallway Wall',
      start: [splitX, -hd],
      end: [splitX, hd - 5],
      heightFt: wallH,
      isExterior: false,
      isLoadBearing: false,
      interiorColor: recipe.interiorColor,
      exteriorColor: recipe.interiorColor,
      sidingStyle: 'stucco',
      openings: [makeDoor(`${prefix}-idoor-1`, Math.max(1.5, (d - 5) / 2 - 1.5), 3.0)],
      layers: makeLayers(d - 5, false),
    });
  }

  if (recipe.rooms === 'three_room_bath' || recipe.rooms === 'four_room_family') {
    const bathLen = hw - 1;
    walls.push({
      id: `${prefix}-int-bath`,
      label: 'Bath Partition Wall',
      start: [1, 0],
      end: [hw, 0],
      heightFt: wallH,
      isExterior: false,
      isLoadBearing: false,
      interiorColor: recipe.interiorColor,
      exteriorColor: recipe.interiorColor,
      sidingStyle: 'stucco',
      openings: [makeDoor(`${prefix}-idoor-bath`, Math.max(1.2, bathLen / 2 - 1.4), 2.8)],
      layers: makeLayers(bathLen, false),
    });
  }

  // Porch Columns
  const columns: PorchColumn[] = [];
  const colStyle: PorchColumn['style'] =
    recipe.style === 'midcentury' ? 'modern' : recipe.style === 'aframe' ? 'timber' : 'craftsman';
  if (recipe.porchDepthFt > 0) {
    const colZ = hd + recipe.porchDepthFt - 0.8;
    columns.push(
      { id: `${prefix}-col-l`, position: [-hw + 1, colZ], heightFt: wallH, style: colStyle },
      { id: `${prefix}-col-r`, position: [hw - 1, colZ], heightFt: wallH, style: colStyle }
    );
    if (w >= 26) {
      columns.push(
        { id: `${prefix}-col-ml`, position: [-4.5, colZ], heightFt: wallH, style: colStyle },
        { id: `${prefix}-col-mr`, position: [4.5, colZ], heightFt: wallH, style: colStyle }
      );
    }
  }

  const roof: RoofSpec = {
    style: recipe.roofStyle,
    widthFt: w + 2.4,
    depthFt: d + recipe.porchDepthFt + 1.8,
    center: [0, recipe.porchDepthFt / 2],
    elevationFt: wallH,
    pitchRise: recipe.roofPitch,
    color: recipe.roofColor,
    hasRafters: true,
    hasShingles: !bare,
  };

  const bp: HouseBlueprint = {
    id: recipe.id,
    name: recipe.name,
    tagline: recipe.tagline,
    styleBadge: recipe.styleBadge,
    foundation: {
      widthFt: w,
      depthFt: d,
      center: [0, 0],
      porchDepthFt: recipe.porchDepthFt,
    },
    walls,
    roof,
    columns,
    furniture: [],
  };

  // Safe auto-placer: every piece goes through evaluateFurniturePlacement so ZERO overlaps or door blocks occur!
  let idx = 0;
  const tryPlace = (type: FurnitureType, x: number, z: number, color: string, rotationY = 0) => {
    const res = evaluateFurniturePlacement({
      type,
      rawX: x,
      rawZ: z,
      rotationY,
      blueprint: bp,
      fineSnap: true,
    });
    if (!res.valid) return;
    bp.furniture.push({
      id: `${prefix}-f-${idx++}`,
      type,
      position: res.position,
      rotationY: res.rotationY,
      color,
    });
  };

  // Furnish interiors by theme
  if (recipe.furnishTheme !== 'bare_shell') {
    // Always place realistic architectural wall fixtures first!
    tryPlace('lightswitch', frontDoorOff - hw - 1.0, hd - 0.5, '#faf6f0');
    tryPlace('outlet', -hw + 2.5, -hd + 0.5, '#faf6f0');
    tryPlace('wallclock', -hw + 0.5, 0, '#c99b49');
    tryPlace('framedart', -hw + 4.5, -hd + 0.5, recipe.exteriorColor);

    if (recipe.furnishTheme === 'cozy_family') {
      tryPlace('rug', -hw + 5.5, 1.0, '#e6c79c');
      tryPlace('sofa', -hw + 5.0, -hd + 3.0, '#c97b84');
      tryPlace('table', -hw + 5.0, 1.0, '#a87c56');
      tryPlace('candle', -hw + 5.0, 1.0, '#f2b5c4');
      tryPlace('tvconsole', -hw + 1.5, 1.5, '#b08968');
      tryPlace('counter', hw - 4.0, -hd + 1.5, '#9db59b');
      tryPlace('coffeemaker', hw - 4.0, -hd + 1.5, '#c8714e');
      tryPlace('fridge', hw - 1.8, -hd + 1.8, '#a9c5d9');
      tryPlace('daybed', hw - 4.0, hd - 3.5, '#6b8e82');
      tryPlace('sidetable', -hw + 1.5, hd - 2.0, '#b08968');
      tryPlace('succulent', -hw + 1.5, hd - 2.0, '#6b9e78');
    } else if (recipe.furnishTheme === 'boutique_luxe') {
      tryPlace('roundrug', -hw + 5.0, 0.5, '#d9c5b2');
      tryPlace('loveseat', -hw + 5.0, -hd + 2.5, '#c97b84');
      tryPlace('bistrotable', -hw + 5.0, 1.5, '#f6f2eb');
      tryPlace('flowervase', -hw + 5.0, 1.5, '#e894a6');
      tryPlace('goldlamp', -hw + 1.5, -hd + 2.0, '#d4a037');
      tryPlace('murphybed', hw - 3.5, -hd + 1.8, '#7c553a');
      tryPlace('vanity', hw - 2.5, hd - 3.0, '#e8dcc8');
      tryPlace('clawfootmini', hw - 4.0, 3.0, '#faf7f2');
      tryPlace('wallsconce', -hw + 1.5, -hd + 0.5, '#fff5dd');
    } else if (recipe.furnishTheme === 'bakery_cafe') {
      tryPlace('dining', -hw + 5.0, 0.0, '#b08968');
      tryPlace('cake', -hw + 5.0, 0.0, '#f2b5c4');
      tryPlace('compactkitchen', hw - 4.0, -hd + 1.8, '#5c7c66');
      tryPlace('coffeemaker', hw - 4.0, -hd + 1.8, '#c8714e');
      tryPlace('chalkboard', hw - 3.5, -hd + 0.5, '#2b3330');
      tryPlace('bistrotable', hw - 4.0, hd - 3.5, '#f6f2eb');
      tryPlace('cupcake', hw - 4.0, hd - 3.5, '#e894a6');
      tryPlace('pouf', -hw + 2.0, hd - 2.5, '#d9b58c');
    } else if (recipe.furnishTheme === 'minimal_studio') {
      tryPlace('rug', -hw + 5.0, 0.0, '#d9c5b2');
      tryPlace('fireplace', -hw + 5.0, -hd + 1.8, '#b9a89a');
      tryPlace('desk', hw - 4.0, -hd + 1.8, '#c99b6d');
      tryPlace('desklamp', hw - 4.0, -hd + 1.8, '#5c7c66');
      tryPlace('officechair', hw - 4.0, -hd + 4.5, '#486581', Math.PI);
      tryPlace('daybed', hw - 4.0, hd - 3.5, '#6b8e82');
      tryPlace('wallshelf', -hw + 5.0, hd - 0.5, '#b08968');
    }
  }

  // Furnish porch & yard by yardTheme
  const porchZ = hd + Math.max(1.5, recipe.porchDepthFt * 0.55);
  if (recipe.porchDepthFt >= 3) {
    tryPlace('rocker', -hw + 3.5, porchZ, '#faf6f0');
    tryPlace('planter', hw - 3.5, porchZ, '#c7b8d9');
  }

  if (recipe.yardTheme === 'picket_farmhouse') {
    tryPlace('picketfence', -22, 18, '#faf6f0');
    tryPlace('picketfence', -16, 18, '#faf6f0');
    tryPlace('mapletree', -26, -6, '#74a57f');
    tryPlace('flowerbush', -hw - 3.5, hd - 2, '#e894a6');
  } else if (recipe.yardTheme === 'cottage_garden') {
    tryPlace('sakuratree', -25, -4, '#f2b5c4');
    tryPlace('flowerbush', -hw - 3.5, hd - 2, '#e894a6');
    tryPlace('flowerclump', -hw - 4.5, hd + 3, '#f2d388');
    tryPlace('well', -24, 10, '#a8998c');
  } else if (recipe.yardTheme === 'zen_bamboo') {
    tryPlace('bamboo', -22, -6, '#74a57f');
    tryPlace('bamboo', -25, -2, '#74a57f');
    tryPlace('paperlantern', -hw - 3.5, hd + 1, '#f7d58b');
  } else if (recipe.yardTheme === 'bistro_patio') {
    tryPlace('bistrotable', -hw - 5.5, hd - 1, '#f6f2eb');
    tryPlace('patiolight', -hw - 3.5, hd + 2, '#f6d58e');
    tryPlace('sakuratree', -26, 6, '#f2b5c4');
  }

  return bp;
}
