import { createDefaultTileRegistry } from '../../engine/worldTiles/registry';
import { WorldTiles, type WorldTilesBounds, type WorldTilesSave } from '../../engine/worldTiles/worldTiles';
import { squareTileBounds, squareWorldBounds, type WorldSquareCoord } from '../worldSquare';
import { SQ_0_0 } from './sq_0_0';
import { SQ_1_0 } from './sq_1_0';
import { SQ_NEG1_0 } from './sq_-1_0';
import type { SquareEdgeSide, WorldSquareData } from './squareTypes';

export type { SquareEdgeConnection, SquareEdgeSide, SquareProp, WorldSquareData } from './squareTypes';
export { SQ_0_0 } from './sq_0_0';
export { SQ_1_0 } from './sq_1_0';
export { SQ_NEG1_0 } from './sq_-1_0';

const SQUARE_REGISTRY = new Map<string, WorldSquareData>([
  ['0,0', SQ_0_0],
  ['1,0', SQ_1_0],
  ['-1,0', SQ_NEG1_0],
]);

export function listRegisteredSquares(): WorldSquareData[] {
  return [...SQUARE_REGISTRY.values()];
}

const OPPOSITE_SIDE: Record<SquareEdgeSide, SquareEdgeSide> = {
  north: 'south',
  south: 'north',
  east: 'west',
  west: 'east',
};

/**
 * Verifies that every shared edge connector between two adjacent squares matches
 * in id, kind, centerFt, and widthFt. Returns an array of mismatch descriptions (empty = clean stitch).
 */
export function verifySquareEdgeStitch(a: WorldSquareData, b: WorldSquareData): string[] {
  const dx = b.sx - a.sx;
  const dz = b.sz - a.sz;
  let sideOnA: SquareEdgeSide | null = null;
  if (dx === 1 && dz === 0) sideOnA = 'east';
  else if (dx === -1 && dz === 0) sideOnA = 'west';
  else if (dx === 0 && dz === 1) sideOnA = 'south';
  else if (dx === 0 && dz === -1) sideOnA = 'north';
  if (!sideOnA) return [`Squares (${a.sx},${a.sz}) and (${b.sx},${b.sz}) are not cardinal neighbors`];

  const sideOnB = OPPOSITE_SIDE[sideOnA];
  const edgesA = a.edges.filter((e) => e.side === sideOnA);
  const edgesB = b.edges.filter((e) => e.side === sideOnB);
  const issues: string[] = [];

  for (const ea of edgesA) {
    const eb = edgesB.find((e) => e.id === ea.id);
    if (!eb) {
      issues.push(`(${a.sx},${a.sz}) ${sideOnA}:${ea.id} has no matching ${sideOnB} edge on (${b.sx},${b.sz})`);
    } else if (eb.kind !== ea.kind || eb.centerFt !== ea.centerFt || eb.widthFt !== ea.widthFt) {
      issues.push(
        `Edge mismatch for ${ea.id} between (${a.sx},${a.sz}) and (${b.sx},${b.sz}): ` +
          `${ea.kind}@${ea.centerFt}/${ea.widthFt} vs ${eb.kind}@${eb.centerFt}/${eb.widthFt}`
      );
    }
  }
  for (const eb of edgesB) {
    if (!edgesA.some((e) => e.id === eb.id)) {
      issues.push(`(${b.sx},${b.sz}) ${sideOnB}:${eb.id} has no matching ${sideOnA} edge on (${a.sx},${a.sz})`);
    }
  }
  return issues;
}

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

/**
 * Merges multiple squares' baseline `WorldTilesSave` slices into a single unified `WorldTiles`
 * instance bounded to their combined bounds (used by `?square=stream`).
 */
export function buildMergedSquaresWorld(coords: readonly WorldSquareCoord[], bounds?: WorldTilesBounds): WorldTiles {
  const registry = createDefaultTileRegistry();
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const c of coords) {
    const b = squareTileBounds(c);
    if (b.minX < minX) minX = b.minX;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.minZ < minZ) minZ = b.minZ;
    if (b.maxZ > maxZ) maxZ = b.maxZ;
  }
  // Phase 7 stream mode passes the whole streamable area (chunks are sparse, so it costs nothing extra).
  const merged = new WorldTiles(registry, { bounds: bounds ?? { minX, maxX, minZ, maxZ } });

  for (const c of coords) {
    const sqData = getWorldSquareData(c);
    if (!sqData?.tiles) continue;
    const { world: sqWorld } = WorldTiles.deserialize(sqData.tiles, registry, { bounds: squareTileBounds(c) });
    const b = squareTileBounds(c);
    // Copy ground & walls
    for (let iz = b.minZ; iz <= b.maxZ; iz++) {
      for (let ix = b.minX; ix <= b.maxX; ix++) {
        const t = sqWorld.getTile(ix, iz);
        if (!t) continue;
        if (t.groundId) {
          const g = registry.byNumber(t.groundId);
          if (g) merged.setGround(ix, iz, g.id);
        }
        if (t.wallId) {
          const w = registry.byNumber(t.wallId);
          if (w) merged.setWall(w.id, { ix, iz });
        }
      }
    }
    // Copy objects (anchor tiles only)
    for (const [pNum, ix, iz, rot] of sqData.tiles.objects) {
      const id = sqData.tiles.palette[pNum - 1];
      if (id) merged.placeObject(id, { ix, iz }, (rot & 3) as 0 | 1 | 2 | 3);
    }
  }
  merged.version = 0;
  return merged;
}
