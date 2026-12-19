import type { WorldTilesSave } from '../../engine/worldTiles/worldTiles';
import type { WorldSquareBounds } from '../worldSquare';

export type SquareEdgeSide = 'north' | 'south' | 'east' | 'west';

export interface SquareEdgeConnection {
  side: SquareEdgeSide;
  /** Stable identifier shared across adjacent squares so roads/paths/creeks align cleanly */
  id: string;
  kind: 'road' | 'sidewalk' | 'path' | 'creek';
  /** Center coordinate along the edge axis (z for east/west edges, x for north/south edges), in feet */
  centerFt: number;
  /** Full width of the feature at the square edge, in feet */
  widthFt: number;
}

export interface SquareProp {
  id: string;
  /** Public model path or pack model ID (e.g. '/packs/kaykit-forest/Tree_1_A_Color1.gltf') */
  modelId: string;
  /** World position [x, y, z] in feet */
  position: [number, number, number];
  /** Y rotation in radians */
  rotationY: number;
  /** Optional target height in feet for normalized pack models */
  targetHeightFt?: number;
  /** Optional solid collision radius in feet (omit or 0 for non-solid decorative props) */
  colliderRadiusFt?: number;
}

export interface WorldSquareData {
  version: 1;
  sx: number;
  sz: number;
  name: string;
  bounds: WorldSquareBounds;
  /** Serialized 1'x1' WorldTiles slice for this square (v2 format, clipped to square bounds) */
  tiles: WorldTilesSave;
  /** Placed props owned by this square */
  props: SquareProp[];
  /** Edge connections where streets, sidewalks, paths, or creeks meet this square's perimeter */
  edges: SquareEdgeConnection[];
}
