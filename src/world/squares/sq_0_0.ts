import { createDefaultTileRegistry } from '../../engine/worldTiles/registry';
import { WorldTiles } from '../../engine/worldTiles/worldTiles';
import { TOWN_LAYOUT } from '../../data/townLayout';
import { squareTileBounds, squareWorldBounds } from '../worldSquare';
import type { WorldSquareData } from './squareTypes';

/**
 * Builds the baseline 1'x1' tile slice for home square (0, 0).
 * Keeps the house footprint & avatar porch spawn clear while laying down a welcoming
 * front garden walk, lantern pair, and flower borders inside [-64..63, -63..64].
 */
function buildHomeSquareBaselineTiles() {
  const reg = createDefaultTileRegistry();
  const bounds = squareTileBounds({ sx: 0, sz: 0 });
  const w = new WorldTiles(reg, { bounds });

  // Stone paving front garden walk from porch approach (z=18) out to Maple St sidewalk (z=29)
  for (let iz = 19; iz <= 28; iz++) {
    for (let ix = -1; ix <= 1; ix++) {
      w.setGround(ix, iz, 'paving');
    }
  }

  // Warm garden lanterns flanking the sidewalk entry (outside the 3 ft walk)
  w.placeObject('lantern', { ix: -3, iz: 27 }, 0);
  w.placeObject('lantern', { ix: 3, iz: 27 }, 0);

  // Cozy flower patches beside the entry walk
  w.placeObject('flower_patch', { ix: -3, iz: 24 }, 0);
  w.placeObject('flower_patch', { ix: -3, iz: 25 }, 0);
  w.placeObject('flower_patch', { ix: 3, iz: 24 }, 0);
  w.placeObject('flower_patch', { ix: 3, iz: 25 }, 0);

  return w.serialize();
}

/**
 * Home Square (0, 0) baseline data file (128 x 128 ft, x: -64..64, z: -63..65).
 * Can be refreshed from live edits via `window.__hbTest.exportSquare()` or the Export square button.
 */
export const SQ_0_0: WorldSquareData = {
  version: 1,
  sx: 0,
  sz: 0,
  name: 'Maple Creek Home Square',
  bounds: squareWorldBounds({ sx: 0, sz: 0 }),
  tiles: buildHomeSquareBaselineTiles(),
  props: [
    {
      id: 'sq00-tree-nw-1',
      modelId: '/packs/kaykit-forest/Tree_1_A_Color1.gltf',
      position: [-48, 0, -44],
      rotationY: 0.4,
      targetHeightFt: 16,
      colliderRadiusFt: 1.2,
    },
    {
      id: 'sq00-tree-nw-2',
      modelId: '/packs/kaykit-forest/Tree_2_B_Color1.gltf',
      position: [-54, 0, -26],
      rotationY: 1.9,
      targetHeightFt: 14,
      colliderRadiusFt: 1.1,
    },
    {
      id: 'sq00-tree-ne-1',
      modelId: '/packs/kaykit-forest/Tree_1_B_Color1.gltf',
      position: [48, 0, -42],
      rotationY: 2.6,
      targetHeightFt: 17,
      colliderRadiusFt: 1.2,
    },
    {
      id: 'sq00-tree-ne-2',
      modelId: '/packs/kaykit-forest/Tree_2_A_Color1.gltf',
      position: [54, 0, -20],
      rotationY: 0.85,
      targetHeightFt: 13.5,
      colliderRadiusFt: 1.0,
    },
    {
      id: 'sq00-bush-sw',
      modelId: '/packs/kaykit-forest/Bush_1_A_Color1.gltf',
      position: [-46, 0, 22],
      rotationY: 1.1,
      targetHeightFt: 3.4,
    },
    {
      id: 'sq00-bush-se',
      modelId: '/packs/kaykit-forest/Bush_2_A_Color1.gltf',
      position: [46, 0, 22],
      rotationY: 2.3,
      targetHeightFt: 3.2,
    },
  ],
  edges: [
    // Maple Street & sidewalk crossing the west (x = -64) and east (x = 64) square edges
    {
      side: 'west',
      id: 'maple_st',
      kind: 'road',
      centerFt: TOWN_LAYOUT.MAPLE_ST.centerZ,
      widthFt: TOWN_LAYOUT.MAPLE_ST.widthFt,
    },
    {
      side: 'west',
      id: 'maple_st_sidewalk',
      kind: 'sidewalk',
      centerFt: TOWN_LAYOUT.SIDEWALK.centerZ,
      widthFt: TOWN_LAYOUT.SIDEWALK.widthFt,
    },
    {
      side: 'east',
      id: 'maple_st',
      kind: 'road',
      centerFt: TOWN_LAYOUT.MAPLE_ST.centerZ,
      widthFt: TOWN_LAYOUT.MAPLE_ST.widthFt,
    },
    {
      side: 'east',
      id: 'maple_st_sidewalk',
      kind: 'sidewalk',
      centerFt: TOWN_LAYOUT.SIDEWALK.centerZ,
      widthFt: TOWN_LAYOUT.SIDEWALK.widthFt,
    },
    // West & East cross-streets meeting the south edge (z = 65) for future (0, 1) square stitching
    {
      side: 'south',
      id: 'west_cross_st',
      kind: 'road',
      centerFt: TOWN_LAYOUT.CROSS_STREETS.westX,
      widthFt: TOWN_LAYOUT.CROSS_STREETS.widthFt,
    },
    {
      side: 'south',
      id: 'east_cross_st',
      kind: 'road',
      centerFt: TOWN_LAYOUT.CROSS_STREETS.eastX,
      widthFt: TOWN_LAYOUT.CROSS_STREETS.widthFt,
    },
  ],
};
