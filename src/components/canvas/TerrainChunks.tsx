import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { getGroundHeight, getGroundNormal, TERRAIN_HALF, TERRAIN_SIZE } from '../../world/terrain';

/**
 * Terrain mesh (spec "Mesh"): 8 × 8 chunks of 50 units, each displaced on the CPU from the shared
 * heightmap at 3 levels of detail (64, 32, 16 segments) picked by distance to the camera.
 * Chunk edges are skirted 1 unit downward to hide cracks between neighbouring levels.
 *
 * LOD 0 (64 segments over 50 units = 0.78 units) puts one vertex on every heightmap pixel.
 * Normals come from the heightmap itself, not per chunk, so lighting has no seams at chunk edges.
 *
 * Evaluated, not adopted: three-landscape and hello-terrain. Both displace on the GPU or build
 * their own quadtree; this game needs the mesh to come from the same CPU array as the Rapier
 * collider and the placement API, which is ~150 lines here with no new dependency.
 */

export const TERRAIN_CHUNKS_PER_SIDE = 16;
export const TERRAIN_CHUNK_SIZE = TERRAIN_SIZE / TERRAIN_CHUNKS_PER_SIDE;
export const TERRAIN_LOD_SEGMENTS = [32, 16, 8] as const;
/** Camera distance (to the chunk's footprint) where LOD 1 and LOD 2 take over */
const LOD_SWITCH_DIST = [260, 620];
const SKIRT_DEPTH = 1;
/** Chunk rebuilds allowed per frame, so walking across LOD rings never hitches */
const MAX_BUILDS_PER_FRAME = 3;

export function terrainLodForDistance(dist: number): number {
  return dist < LOD_SWITCH_DIST[0] ? 0 : dist < LOD_SWITCH_DIST[1] ? 1 : 2;
}

/**
 * One chunk at one level of detail: (segs + 1)² grid plus a skirt ring, indexed. Positions and
 * normals only: the splat shader colours the surface from world position.
 */
export function buildTerrainChunkGeometry(ci: number, cj: number, segs: number): THREE.BufferGeometry {
  const x0 = -TERRAIN_HALF + ci * TERRAIN_CHUNK_SIZE;
  const z0 = -TERRAIN_HALF + cj * TERRAIN_CHUNK_SIZE;
  const n = segs + 1;
  const step = TERRAIN_CHUNK_SIZE / segs;
  const gridCount = n * n;
  const skirtCount = 4 * n;
  const total = gridCount + skirtCount;
  const positions = new Float32Array(total * 3);
  const normals = new Float32Array(total * 3);
  const nrm = new THREE.Vector3();

  const writeVertex = (v: number, x: number, y: number, z: number) => {
    positions[v * 3] = x;
    positions[v * 3 + 1] = y;
    positions[v * 3 + 2] = z;
  };

  for (let j = 0; j < n; j++) {
    const z = z0 + j * step;
    for (let i = 0; i < n; i++) {
      const x = x0 + i * step;
      const v = j * n + i;
      const h = getGroundHeight(x, z);
      writeVertex(v, x, h, z);
      getGroundNormal(x, z, nrm);
      normals.set([nrm.x, nrm.y, nrm.z], v * 3);
    }
  }

  // Skirt: a copy of each edge vertex 1 unit lower (same normal as its top vertex)
  const edges: number[][] = [
    Array.from({ length: n }, (_, i) => i), // north row (j = 0)
    Array.from({ length: n }, (_, j) => j * n + segs), // east column
    Array.from({ length: n }, (_, i) => segs * n + (segs - i)), // south row, reversed
    Array.from({ length: n }, (_, j) => (segs - j) * n), // west column, reversed
  ];
  const indices: number[] = [];
  let sv = gridCount;
  for (const edge of edges) {
    const first = sv;
    for (const top of edge) {
      writeVertex(sv, positions[top * 3], positions[top * 3 + 1] - SKIRT_DEPTH, positions[top * 3 + 2]);
      normals.set(normals.subarray(top * 3, top * 3 + 3), sv * 3);
      sv++;
    }
    for (let k = 0; k < n - 1; k++) {
      const a = edge[k];
      const b = edge[k + 1];
      const sa = first + k;
      const sb = first + k + 1;
      // Both windings: a crack can show either side of the skirt
      indices.push(a, sa, b, b, sa, sb, a, b, sa, b, sb, sa);
    }
  }

  for (let j = 0; j < segs; j++) {
    for (let i = 0; i < segs; i++) {
      const a = j * n + i;
      const b = a + 1;
      const c = a + n;
      const d = c + 1;
      // Counter-clockwise seen from above (+Y)
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}

const CHUNKS = Array.from({ length: TERRAIN_CHUNKS_PER_SIDE * TERRAIN_CHUNKS_PER_SIDE }, (_, k) => ({
  ci: k % TERRAIN_CHUNKS_PER_SIDE,
  cj: Math.floor(k / TERRAIN_CHUNKS_PER_SIDE),
}));

function distToChunk(ci: number, cj: number, px: number, pz: number): number {
  const minX = -TERRAIN_HALF + ci * TERRAIN_CHUNK_SIZE;
  const minZ = -TERRAIN_HALF + cj * TERRAIN_CHUNK_SIZE;
  const dx = Math.max(minX - px, 0, px - (minX + TERRAIN_CHUNK_SIZE));
  const dz = Math.max(minZ - pz, 0, pz - (minZ + TERRAIN_CHUNK_SIZE));
  return Math.hypot(dx, dz);
}

/** Live LOD state, read by the QA probe (`measureView` reports chunks per level). */
export const terrainChunkStats = { lods: new Array<number>(CHUNKS.length).fill(2) };

/**
 * Set while TerrainChunks is mounted: picks every chunk's level for a camera at (x, z) right now,
 * with no per-frame build limit. measureView calls it so a probe camera sees the levels the
 * player would see standing there (the next frame goes back to the real camera).
 */
export let applyTerrainLodsForEye: ((x: number, z: number) => void) | null = null;

export const TerrainChunks: React.FC<{
  material: THREE.Material;
  editVersion?: number;
  onTerrainPointerMove?: (pt: THREE.Vector3) => void;
  onTerrainClick?: (pt: THREE.Vector3) => void;
}> = ({ material, editVersion = 0, onTerrainPointerMove, onTerrainClick }) => {
  const meshRefs = useRef<Array<THREE.Mesh | null>>([]);

  // Every chunk starts at the coarsest level; finer ones fill in near the camera (rebuilds cleanly on editVersion)
  const { cache, initial, current } = useMemo(() => {
    const c = new Map<string, THREE.BufferGeometry>();
    const lowest = TERRAIN_LOD_SEGMENTS.length - 1;
    const init = CHUNKS.map(({ ci, cj }) => {
      const g = buildTerrainChunkGeometry(ci, cj, TERRAIN_LOD_SEGMENTS[lowest]);
      c.set(`${ci},${cj},${lowest}`, g);
      return g;
    });
    terrainChunkStats.lods.fill(lowest);
    return { cache: c, initial: init, current: CHUNKS.map(() => lowest) };
  }, [editVersion]);

  useEffect(
    () => () => {
      cache.forEach((g) => g.dispose());
      cache.clear();
    },
    [cache]
  );

  const updateLods = (px: number, pz: number, maxBuilds: number) => {
    let builds = 0;
    for (let k = 0; k < CHUNKS.length; k++) {
      const { ci, cj } = CHUNKS[k];
      const want = terrainLodForDistance(distToChunk(ci, cj, px, pz));
      if (want === current[k]) continue;
      const key = `${ci},${cj},${want}`;
      let geo = cache.get(key);
      if (!geo) {
        if (builds >= maxBuilds) continue;
        builds++;
        geo = buildTerrainChunkGeometry(ci, cj, TERRAIN_LOD_SEGMENTS[want]);
        cache.set(key, geo);
      }
      const mesh = meshRefs.current[k];
      if (mesh) mesh.geometry = geo;
      current[k] = want;
      terrainChunkStats.lods[k] = want;
    }
  };

  useEffect(() => {
    applyTerrainLodsForEye = (x, z) => updateLods(x, z, Infinity);
    return () => {
      applyTerrainLodsForEye = null;
    };
  });

  useFrame(({ camera }) => updateLods(camera.position.x, camera.position.z, MAX_BUILDS_PER_FRAME));

  return (
    <group name="terrain-chunks">
      {CHUNKS.map(({ ci, cj }, k) => (
        <mesh
          key={`${ci}-${cj}-${editVersion}`}
          name={`terrain-chunk-${ci}-${cj}`}
          ref={(m) => {
            meshRefs.current[k] = m;
          }}
          geometry={initial[k]}
          material={material}
          receiveShadow
          onPointerMove={
            onTerrainPointerMove
              ? (e) => {
                  e.stopPropagation();
                  onTerrainPointerMove(e.point);
                }
              : undefined
          }
          onClick={
            onTerrainClick
              ? (e) => {
                  if ((e.nativeEvent?.target as HTMLElement | null)?.closest?.('[data-hud]')) return;
                  e.stopPropagation();
                  onTerrainClick(e.point);
                }
              : undefined
          }
        />
      ))}
    </group>
  );
};
