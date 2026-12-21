import { createDefaultTileRegistry } from '../../engine/worldTiles/registry';
import { WorldTiles } from '../../engine/worldTiles/worldTiles';
import { TOWN_LAYOUT } from '../../data/townLayout';
import { squareTileBounds, squareWorldBounds } from '../worldSquare';
import type { WorldSquareData } from './squareTypes';

/**
 * Builds the baseline 1'x1' tile slice for West square (-1, 0) — Maple St Bakery Cafe.
 * Bounds: ix in [-192..-65], iz in [-63..64].
 */
function buildWestSquareBaselineTiles() {
  const reg = createDefaultTileRegistry();
  const bounds = squareTileBounds({ sx: -1, sz: 0 });
  const w = new WorldTiles(reg, { bounds });

  // Stone paving outdoor cafe patio plaza (x: -146..-110, z: 6..28)
  for (let iz = 6; iz <= 28; iz++) {
    for (let ix = -146; ix <= -110; ix++) {
      w.setGround(ix, iz, 'paving');
    }
  }

  // Cozy garden path curving west to the park lawn (x: -176..-147, z: 14..18)
  for (let iz = 14; iz <= 18; iz++) {
    for (let ix = -176; ix <= -147; ix++) {
      w.setGround(ix, iz, 'dirt_path');
    }
  }

  // Low garden hedge framing the west & east sides of the cafe patio
  for (let iz = 8; iz <= 24; iz++) {
    w.setWall('hedge', { ix: -146, iz });
    w.setWall('hedge', { ix: -110, iz });
  }

  // Warm lanterns & flower patches flanking the cafe walkway
  w.placeObject('lantern', { ix: -132, iz: 27 }, 0);
  w.placeObject('lantern', { ix: -124, iz: 27 }, 0);
  w.placeObject('flower_patch', { ix: -134, iz: 25 }, 0);
  w.placeObject('flower_patch', { ix: -122, iz: 25 }, 0);

  // Outdoor cafe seating: two picnic tables & a cozy bench on the patio
  w.placeObject('picnic_table', { ix: -139, iz: 17 }, 0);
  w.placeObject('picnic_table', { ix: -117, iz: 17 }, 0);
  w.placeObject('bench', { ix: -128, iz: 22 }, 0);

  return w.serialize();
}

/**
 * West Square (-1, 0) baseline data file (128 x 128 ft, x: -192..-64, z: -63..65).
 * Stitches directly to Home Square (0, 0)'s west edge along Maple St (z = 46) & sidewalk (z = 32).
 */
export const SQ_NEG1_0: WorldSquareData = {
  version: 1,
  sx: -1,
  sz: 0,
  name: 'Maple St Bakery Cafe & West Cross',
  bounds: squareWorldBounds({ sx: -1, sz: 0 }),
  tiles: buildWestSquareBaselineTiles(),
  props: [
    // === Maple St Bakery Cafe Building (compressed GLB with fixed Box3 collider) ===
    {
      id: 'sqn10-bakery-cafe',
      kind: 'glb',
      modelId: '/packs/buildings/OBJ/Shop.glb',
      textureUrl: '/packs/buildings/Textures/Shop.png',
      position: [-128, 0, -4],
      rotationY: 0,
      targetHeightFt: 15,
      colliderHalfExtents: [8.0, 7.5, 6.0],
    },
    // === Maple St street furniture & signage ===
    {
      id: 'sqn10-stop-east',
      kind: 'stopsign',
      modelId: '/packs/street/Sign_Stop.obj',
      position: [-82, -0.45, 33.5],
      absoluteY: true,
      rotationY: -Math.PI / 2,
    },
    {
      id: 'sqn10-lamp-west',
      kind: 'streetlamp',
      modelId: '/packs/street/Streetlight_Single.obj',
      position: [-168, -0.45, 33.0],
      absoluteY: true,
      rotationY: 0,
      targetHeightFt: 11.2,
    },
    {
      id: 'sqn10-lamp-center',
      kind: 'streetlamp',
      modelId: '/packs/street/Streetlight_Single.obj',
      position: [-128, -0.45, 33.0],
      absoluteY: true,
      rotationY: 0,
      targetHeightFt: 11.2,
    },
    {
      id: 'sqn10-lamp-east',
      kind: 'streetlamp',
      modelId: '/packs/street/Streetlight_Single.obj',
      position: [-88, -0.45, 33.0],
      absoluteY: true,
      rotationY: 0,
      targetHeightFt: 11.2,
    },
    {
      id: 'sqn10-park-bench',
      kind: 'furniture',
      modelId: 'parkbench',
      position: [-106, -0.45, 33.4],
      absoluteY: true,
      rotationY: Math.PI,
      color: '#c95b74',
      colliderHalfExtents: [2.5, 1.0, 0.8],
    },
    {
      id: 'sqn10-fire-hydrant',
      kind: 'furniture',
      modelId: 'firehydrant',
      position: [-152, -0.45, 33.5],
      absoluteY: true,
      rotationY: 0,
      color: '#d9534f',
      colliderHalfExtents: [0.45, 1.25, 0.45],
    },
    // === Cafe park trees & bushes ===
    {
      id: 'sqn10-tree-nw',
      kind: 'glb',
      modelId: '/packs/kaykit-forest/Tree_2_A_Color1.gltf',
      position: [-174, 0, -40],
      rotationY: 0.7,
      targetHeightFt: 16,
      colliderRadiusFt: 1.1,
    },
    {
      id: 'sqn10-tree-n',
      kind: 'glb',
      modelId: '/packs/kaykit-forest/Tree_1_B_Color1.gltf',
      position: [-128, 0, -44],
      rotationY: 2.1,
      targetHeightFt: 17.5,
      colliderRadiusFt: 1.2,
    },
    {
      id: 'sqn10-tree-ne',
      kind: 'glb',
      modelId: '/packs/kaykit-forest/Tree_1_A_Color1.gltf',
      position: [-84, 0, -38],
      rotationY: 1.3,
      targetHeightFt: 16.5,
      colliderRadiusFt: 1.2,
    },
    {
      id: 'sqn10-tree-w',
      kind: 'glb',
      modelId: '/packs/kaykit-forest/Tree_2_B_Color1.gltf',
      position: [-176, 0, -4],
      rotationY: 2.8,
      targetHeightFt: 15,
      colliderRadiusFt: 1.1,
    },
    {
      id: 'sqn10-bush-w',
      kind: 'glb',
      modelId: '/packs/kaykit-forest/Bush_2_A_Color1.gltf',
      position: [-170, 0, 24],
      rotationY: 0.9,
      targetHeightFt: 3.4,
    },
    {
      id: 'sqn10-bush-e',
      kind: 'glb',
      modelId: '/packs/kaykit-forest/Bush_1_A_Color1.gltf',
      position: [-84, 0, 22],
      rotationY: 1.8,
      targetHeightFt: 3.2,
    },
  ],
  edges: [
    // East edge (x = -64) stitches directly to Home Square (0, 0) West edge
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
    // West edge (x = -192) continues Maple St for future (-2, 0) expansion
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
  ],
};
