import { createDefaultTileRegistry } from '../../engine/worldTiles/registry';
import { WorldTiles } from '../../engine/worldTiles/worldTiles';
import { TOWN_LAYOUT } from '../../data/townLayout';
import { squareTileBounds, squareWorldBounds } from '../worldSquare';
import type { WorldSquareData } from './squareTypes';

/**
 * Builds the baseline 1'x1' tile slice for East square (1, 0) — Maple St Lumberyard.
 * Bounds: ix in [64..191], iz in [-63..64].
 */
function buildEastSquareBaselineTiles() {
  const reg = createDefaultTileRegistry();
  const bounds = squareTileBounds({ sx: 1, sz: 0 });
  const w = new WorldTiles(reg, { bounds });

  // Concrete lumberyard loading apron & customer courtyard (x: 108..144, z: 2..28)
  for (let iz = 2; iz <= 28; iz++) {
    for (let ix = 108; ix <= 144; ix++) {
      w.setGround(ix, iz, 'concrete');
    }
  }

  // Timber dirt logging trail heading east into the pines (x: 145..178, z: 10..15)
  for (let iz = 10; iz <= 15; iz++) {
    for (let ix = 145; ix <= 178; ix++) {
      w.setGround(ix, iz, 'dirt_path');
    }
  }

  // Picket fence enclosing the north & east lumberyard storage perimeter
  for (let ix = 108; ix <= 144; ix++) {
    w.setWall('picket_fence', { ix, iz: -12 });
  }
  for (let iz = -12; iz <= 1; iz++) {
    w.setWall('picket_fence', { ix: 108, iz });
    w.setWall('picket_fence', { ix: 144, iz });
  }

  // Warm lanterns flanking the lumberyard sidewalk gate
  w.placeObject('lantern', { ix: 121, iz: 27 }, 0);
  w.placeObject('lantern', { ix: 131, iz: 27 }, 0);

  // Rest bench & planter near the customer entrance
  w.placeObject('bench', { ix: 112, iz: 25 }, 0);
  w.placeObject('planter', { ix: 138, iz: 25 }, 0);

  return w.serialize();
}

/**
 * East Square (1, 0) baseline data file (128 x 128 ft, x: 64..192, z: -63..65).
 * Stitches directly to Home Square (0, 0)'s east edge along Maple St (z = 46) & sidewalk (z = 32).
 */
export const SQ_1_0: WorldSquareData = {
  version: 1,
  sx: 1,
  sz: 0,
  name: 'Maple St Lumberyard & East Cross',
  bounds: squareWorldBounds({ sx: 1, sz: 0 }),
  tiles: buildEastSquareBaselineTiles(),
  props: [
    // === Main Lumberyard Building (compressed GLB with fixed Box3 collider) ===
    {
      id: 'sq10-lumberyard-hall',
      kind: 'glb',
      modelId: '/packs/buildings/OBJ/Flat.glb',
      textureUrl: '/packs/buildings/Textures/HouseTexture2.png',
      position: [126, 0, 2],
      rotationY: 0,
      targetHeightFt: 16,
      colliderHalfExtents: [8.5, 8, 6.5],
    },
    // === Maple St street furniture & signage ===
    {
      id: 'sq10-stop-west',
      kind: 'stopsign',
      modelId: '/packs/street/Sign_Stop.obj',
      position: [82, -0.45, 33.5],
      absoluteY: true,
      rotationY: Math.PI / 2,
    },
    {
      id: 'sq10-lamp-west',
      kind: 'streetlamp',
      modelId: '/packs/street/Streetlight_Single.obj',
      position: [88, -0.45, 33.0],
      absoluteY: true,
      rotationY: 0,
      targetHeightFt: 11.2,
    },
    {
      id: 'sq10-lamp-center',
      kind: 'streetlamp',
      modelId: '/packs/street/Streetlight_Single.obj',
      position: [128, -0.45, 33.0],
      absoluteY: true,
      rotationY: 0,
      targetHeightFt: 11.2,
    },
    {
      id: 'sq10-lamp-east',
      kind: 'streetlamp',
      modelId: '/packs/street/Streetlight_Single.obj',
      position: [168, -0.45, 33.0],
      absoluteY: true,
      rotationY: 0,
      targetHeightFt: 11.2,
    },
    {
      id: 'sq10-park-bench',
      kind: 'furniture',
      modelId: 'parkbench',
      position: [104, -0.45, 33.4],
      absoluteY: true,
      rotationY: Math.PI,
      color: '#8c6239',
      colliderHalfExtents: [2.5, 1.0, 0.8],
    },
    {
      id: 'sq10-fire-hydrant',
      kind: 'furniture',
      modelId: 'firehydrant',
      position: [152, -0.45, 33.5],
      absoluteY: true,
      rotationY: 0,
      color: '#d9534f',
      colliderHalfExtents: [0.45, 1.25, 0.45],
    },
    // === Timber grove framing the north & east woods ===
    {
      id: 'sq10-tree-nw',
      kind: 'glb',
      modelId: '/packs/kaykit-forest/Tree_1_A_Color1.gltf',
      position: [82, 0, -40],
      rotationY: 0.5,
      targetHeightFt: 18,
      colliderRadiusFt: 1.2,
    },
    {
      id: 'sq10-tree-n',
      kind: 'glb',
      modelId: '/packs/kaykit-forest/Tree_2_B_Color1.gltf',
      position: [126, 0, -46],
      rotationY: 1.7,
      targetHeightFt: 17,
      colliderRadiusFt: 1.2,
    },
    {
      id: 'sq10-tree-ne',
      kind: 'glb',
      modelId: '/packs/kaykit-forest/Tree_1_B_Color1.gltf',
      position: [174, 0, -38],
      rotationY: 2.4,
      targetHeightFt: 19,
      colliderRadiusFt: 1.2,
    },
    {
      id: 'sq10-tree-e',
      kind: 'glb',
      modelId: '/packs/kaykit-forest/Tree_2_A_Color1.gltf',
      position: [176, 0, -4],
      rotationY: 0.9,
      targetHeightFt: 16,
      colliderRadiusFt: 1.1,
    },
    {
      id: 'sq10-bush-w',
      kind: 'glb',
      modelId: '/packs/kaykit-forest/Bush_1_A_Color1.gltf',
      position: [80, 0, 20],
      rotationY: 1.2,
      targetHeightFt: 3.5,
    },
    {
      id: 'sq10-bush-e',
      kind: 'glb',
      modelId: '/packs/kaykit-forest/Bush_2_A_Color1.gltf',
      position: [174, 0, 22],
      rotationY: 2.1,
      targetHeightFt: 3.3,
    },
  ],
  edges: [
    // West edge (x = 64) stitches directly to Home Square (0, 0) East edge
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
    // East edge (x = 192) continues Maple St for future (2, 0) expansion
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
  ],
};
