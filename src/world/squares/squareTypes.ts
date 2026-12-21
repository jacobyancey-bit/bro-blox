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

export type SquarePropKind = 'glb' | 'furniture' | 'streetlamp' | 'stopsign' | 'pet';

export interface SquareProp {
  id: string;
  /** Renderer kind (defaults to 'glb' for normalized GLTF/GLB pack models) */
  kind?: SquarePropKind;
  /** Public model path, furniture type, or pack character/pet ID */
  modelId: string;
  /** Optional separate palette texture URL for building pack models */
  textureUrl?: string;
  /** World position [x, y, z] in feet (y is added to terrain walk height unless absoluteY is true) */
  position: [number, number, number];
  /** When true, position[1] is used as an exact world Y (e.g. -0.45 on the flat town pad) */
  absoluteY?: boolean;
  /** Y rotation in radians */
  rotationY: number;
  /** Optional tint color (used by furniture props like parkbench / firehydrant) */
  color?: string;
  /** Optional target height in feet for normalized pack models / pets */
  targetHeightFt?: number;
  /** Optional solid cylindrical collision radius in feet */
  colliderRadiusFt?: number;
  /** Optional solid box collider half-extents [hx, hy, hz] in feet */
  colliderHalfExtents?: [number, number, number];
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
