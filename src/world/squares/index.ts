import { createDefaultTileRegistry } from '../../engine/worldTiles/registry';
import { WorldTiles, type WorldTilesSave } from '../../engine/worldTiles/worldTiles';
import { squareTileBounds, squareWorldBounds, type WorldSquareCoord } from '../worldSquare';
import { SQ_0_0 } from './sq_0_0';
import type { WorldSquareData } from './squareTypes';

export type { SquareEdgeConnection, SquareEdgeSide, SquareProp, WorldSquareData } from './squareTypes';
export { SQ_0_0 } from './sq_0_0';

const SQUARE_REGISTRY = new Map<string, WorldSquareData>([['0,0', SQ_0_0]]);

export function squareKey(coord: WorldSquareCoord): string {
  return `${coord.sx},${coord.sz}`;
}

/** Returns the authored baseline data for a square, or null if that square hasn't been authored yet. */
export function getWorldSquareData(coord: WorldSquareCoord): WorldSquareData | null {
  return SQUARE_REGISTRY.get(squareKey(coord)) ?? null;
}

/**
 * Extracts ONLY the tiles inside `coord`'s 128x128 ft bounds from a live `WorldTiles` instance,
 * producing a clean, deterministic v2 `WorldTilesSave` slice ready to commit.
 */
export function sliceWorldTilesToSquare(world: WorldTiles, coord: WorldSquareCoord): WorldTilesSave {
  const bounds = squareTileBounds(coord);
  const registry = createDefaultTileRegistry();
  const raw = world.serialize();
  const { world: loaded } = WorldTiles.deserialize(raw, registry, { bounds });
  const out = loaded.serialize();
  // Sort ground chunks deterministically by (cx, cz) so exported JSON produces clean diffs
  out.ground.sort((a, b) => (a.cx !== b.cx ? a.cx - b.cx : a.cz - b.cz));
  return out;
}

/**
 * Builds a complete, committable `WorldSquareData` JSON object from the live tile world
 * plus the square's authored props and edge metadata.
 */
export function exportWorldSquareData(
  coord: WorldSquareCoord,
  world: WorldTiles,
  base: WorldSquareData | null = getWorldSquareData(coord)
): WorldSquareData {
  return {
    version: 1,
    sx: coord.sx,
    sz: coord.sz,
    name: base?.name ?? `Square (${coord.sx}, ${coord.sz})`,
    bounds: squareWorldBounds(coord),
    tiles: sliceWorldTilesToSquare(world, coord),
    props: base ? base.props.map((p) => ({ ...p, position: [...p.position] as [number, number, number] })) : [],
    edges: base ? base.edges.map((e) => ({ ...e })) : [],
  };
}
