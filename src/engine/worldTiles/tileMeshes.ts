/**
 * Flyweight mesh cache for the world tile layer: each batch key (an asset id, or a wall piece like
 * `fence_wood#post`) is built ONCE into a few geometry + material parts, then drawn with one
 * InstancedMesh per part no matter how many tiles use it.
 *
 * Conventions every part follows (Step 4's squash-and-stretch relies on them):
 * - Pivot at the bottom centre: y starts at 0, x/z centred on the tile or footprint centre.
 * - Rotation 0 faces +Z; a footprint's w runs along +X; wall arms run from the tile centre toward +Z (south).
 * - Units are feet; one tile is 1 ft × 1 ft, so a wall arm is 0.5 ft (centre to edge).
 *
 * Meshes are built in code (low-poly, vertex-coloured). A GLB-based asset can replace any entry later
 * by returning the same part list, without touching the renderer.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { visualSpecOf } from './tileVisualSpecs';

export interface TileVisualPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

export type WallPiece = 'post' | 'end' | 'arm';

export const wallPieceKey = (assetId: string, piece: WallPiece) => `${assetId}#${piece}`;

/**
 * Creates a MeshStandardMaterial for ground tiles that samples subtle continuous procedural
 * variation in world (x, z) feet (across InstancedMesh matrices) so adjacent 1 ft tiles of the
 * same material have zero 1 ft checkerboard seams.
 */
function makeWorldSpaceGroundMaterial(patternKind: 0 | 1 | 2 | 3, roughness = 0.94): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness: 0 });
  mat.customProgramCacheKey = () => `world-ground-${patternKind}`;
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGroundWorldXZ;')
      .replace(
        '#include <project_vertex>',
        `vec4 gWorldPos = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          gWorldPos = instanceMatrix * gWorldPos;
        #endif
        gWorldPos = modelMatrix * gWorldPos;
        vGroundWorldXZ = gWorldPos.xz;
        #include <project_vertex>`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec2 vGroundWorldXZ;
        float gHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float gNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(gHash(i), gHash(i + vec2(1.0, 0.0)), f.x),
            mix(gHash(i + vec2(0.0, 1.0)), gHash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec2 wp = vGroundWorldXZ;
          float nLarge = gNoise(wp * 0.22);
          float nMed = gNoise(wp * 0.78);
          float shade = 1.0;
          ${
            patternKind === 0
              ? // grass: soft continuous meadow drift across 4-6 ft patches
                `shade = 0.94 + 0.12 * nLarge + 0.04 * (nMed - 0.5);`
              : patternKind === 1
              ? // concrete: continuous subtle aggregate + 4 ft expansion-joint grid (never 1 ft!)
                `vec2 cj = abs(fract(wp * 0.25 + 0.5) - 0.5);
                 float seam = 1.0 - smoothstep(0.475, 0.495, max(cj.x, cj.y));
                 shade = (0.96 + 0.07 * nLarge + 0.03 * (nMed - 0.5)) * mix(0.91, 1.0, seam);`
              : patternKind === 2
              ? // paving: continuous running-bond cobblestone / brick-paver courses in world feet
                `float row = floor(wp.y * 1.35);
                 float ox = mod(row, 2.0) * 0.5;
                 vec2 cell = vec2(wp.x * 0.85 + ox, wp.y * 1.35);
                 vec2 cf = abs(fract(cell) - 0.5);
                 float mortar = 1.0 - smoothstep(0.43, 0.48, max(cf.x, cf.y));
                 float stoneVar = (gHash(floor(cell)) - 0.5) * 0.11;
                 shade = (0.97 + stoneVar + 0.05 * (nLarge - 0.5)) * mix(0.84, 1.0, mortar);`
              : // dirt_path: warm continuous organic soil & pebble mottling
                `float speck = gNoise(wp * 2.1);
                 shade = 0.93 + 0.12 * nLarge + 0.06 * (speck - 0.5);`
          }
          diffuseColor.rgb *= shade;
        }`
      );
  };
  return mat;
}

// ── Shared materials (one per surface kind for the whole layer) ─────────────
const MATERIALS = {
  solid: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 }),
  ground: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }),
  ground_grass: makeWorldSpaceGroundMaterial(0, 0.95),
  ground_concrete: makeWorldSpaceGroundMaterial(1, 0.9),
  ground_paving: makeWorldSpaceGroundMaterial(2, 0.92),
  ground_dirt: makeWorldSpaceGroundMaterial(3, 0.96),
  foliage: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, flatShading: true }),
  glow: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, emissive: new THREE.Color('#ffc861'), emissiveIntensity: 1.1 }),
  // Window panes: see-through, a hint of sky tint, never writing depth (so walls behind still draw).
  glass: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.38, depthWrite: false }),
};
type MaterialKind = keyof typeof MATERIALS;

// ── Tiny geometry kit ───────────────────────────────────────────────────────
type Piece = { geo: THREE.BufferGeometry; mat: MaterialKind };
const _col = new THREE.Color();

function paint(geo: THREE.BufferGeometry, color: string): THREE.BufferGeometry {
  _col.set(color);
  const n = geo.getAttribute('position').count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = _col.r;
    arr[i * 3 + 1] = _col.g;
    arr[i * 3 + 2] = _col.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

/** Box with its own centre at (x, y, z). */
function box(w: number, h: number, d: number, x: number, y: number, z: number, color: string, mat: MaterialKind = 'solid'): Piece {
  const geo = new THREE.BoxGeometry(w, h, d);
  geo.translate(x, y, z);
  return { geo: paint(geo, color), mat };
}

/** Box resting on y = base. */
function slab(w: number, h: number, d: number, x: number, base: number, z: number, color: string, mat: MaterialKind = 'solid'): Piece {
  return box(w, h, d, x, base + h / 2, z, color, mat);
}

/**
 * Wall-arm slab with no ±Z end faces. An arm's ends are always buried (in the post, or against the next
 * arm), and those buried faces z-fight with the run's surface into hairline seams every half foot.
 */
function armSlab(w: number, h: number, d: number, x: number, base: number, z: number, color: string, mat: MaterialKind = 'solid'): Piece {
  const geo = new THREE.BoxGeometry(w, h, d);
  const index = geo.getIndex()!;
  // BoxGeometry face order: +x, −x, +y, −y, +z, −z (6 indices each): keep the first four.
  geo.setIndex(Array.from(index.array).slice(0, 24));
  geo.clearGroups();
  geo.translate(x, base + h / 2, z);
  return { geo: paint(geo, color), mat };
}

/** Four-sided pyramid with a square base of half-width r, resting on y = base. */
function pyramid(r: number, h: number, x: number, base: number, z: number, color: string, mat: MaterialKind = 'solid'): Piece {
  const geo = new THREE.ConeGeometry(r * Math.SQRT2, h, 4, 1);
  geo.rotateY(Math.PI / 4); // flat sides face the axes, like the post below
  geo.translate(x, base + h / 2, z);
  return { geo: paint(geo, color), mat };
}

function cyl(rTop: number, rBottom: number, h: number, x: number, base: number, z: number, color: string, segments = 8, mat: MaterialKind = 'solid'): Piece {
  const geo = new THREE.CylinderGeometry(rTop, rBottom, h, segments);
  geo.translate(x, base + h / 2, z);
  return { geo: paint(geo, color), mat };
}

/** Merges pieces into one geometry per material. */
function assemble(pieces: Piece[]): TileVisualPart[] {
  const byMat = new Map<MaterialKind, THREE.BufferGeometry[]>();
  for (const p of pieces) {
    const list = byMat.get(p.mat) ?? [];
    list.push(p.geo); // all kit pieces are indexed, so they merge cleanly
    byMat.set(p.mat, list);
  }
  const out: TileVisualPart[] = [];
  for (const [mat, geos] of byMat) {
    const merged = mergeGeometries(geos, false);
    if (!merged) throw new Error('Tile mesh pieces could not be merged');
    for (const g of geos) g.dispose();
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    out.push({ geometry: merged, material: MATERIALS[mat] });
  }
  return out;
}

// ── Builders ────────────────────────────────────────────────────────────────
// Wall arms: centre to the +Z tile edge (open-ended, see armSlab).
const ARM_LEN = 0.5;
const ARM_Z = 0.25;

/**
 * Seamless 1×1 ft ground slab (y 0..0.05) with buried ±X/±Z side faces stripped so adjacent tiles
 * never show 1 px hairline seams; exposed perimeter edges are finished by #edge/#outer/#inner.
 */
const groundSlab = (color: string, mat: MaterialKind) => () => {
  const geo = new THREE.BoxGeometry(1, 0.05, 1);
  const index = geo.getIndex()!;
  // BoxGeometry face order: +x (0..6), -x (6..12), +y (12..18), -y (18..24), +z (24..30), -z (30..36).
  // Keep only +y and -y so bb.min.y === 0, bb.max.y === 0.05, with zero vertical tile-edge seams.
  geo.setIndex(Array.from(index.array).slice(12, 24));
  geo.clearGroups();
  geo.translate(0, 0.025, 0);
  return assemble([{ geo: paint(geo, color), mat }]);
};

/**
 * Edge-trim strip running the full tile width along X, with NO ±X end faces. Trim only exists on a
 * patch's exposed perimeter (groundTransitions.ts edgeMask), and neighbouring trimmed tiles butt their
 * strips end to end: closed ends there sat on the same plane and z-fought into a hairline every foot.
 * Every run end is covered by an #outer or #inner corner cap (or the higher tile's own trim).
 */
function edgeStrip(h: number, d: number, base: number, z: number, color: string, mat: MaterialKind): Piece {
  const geo = new THREE.BoxGeometry(1.0, h, d);
  const index = geo.getIndex()!;
  // BoxGeometry face order: +x, −x, +y, −y, +z, −z (6 indices each): drop the first two.
  geo.setIndex(Array.from(index.array).slice(12, 36));
  geo.clearGroups();
  geo.translate(0, base + h / 2, z);
  return { geo: paint(geo, color), mat };
}

// Every trim piece stays inside its own 1 × 1 ft tile: the outer face sits exactly on the tile edge.
const TRIM_D = 0.14;
const TRIM_Z = 0.5 - TRIM_D / 2;
const CAP_D = 0.1;

/** Chamfered / curbed border strip along +Z edge for hardscape (concrete, paving). */
const curbEdge = (body: string, cap: string, mat: MaterialKind) => () =>
  assemble([edgeStrip(0.058, TRIM_D, 0, TRIM_Z, body, mat), edgeStrip(0.014, CAP_D, 0.058, TRIM_Z, cap, mat)]);

/** Outer & inner corner cap at (+X, +Z): the same section as curbEdge, so corners meet flush. */
const curbCorner = (body: string, cap: string, mat: MaterialKind) => () =>
  assemble([
    slab(TRIM_D, 0.058, TRIM_D, TRIM_Z, 0, TRIM_Z, body, mat),
    slab(CAP_D, 0.014, CAP_D, TRIM_Z, 0.058, TRIM_Z, cap, mat),
  ]);

/**
 * Soft feathered edge along +Z for organic ground (dirt_path, grass): two low steps that taper down to
 * the tile edge, clipped at it (no skirt over the neighbour, so the tile reads exactly 1 × 1 ft).
 * Both steps top out just above the slab (via trimLiftFt) so they never z-fight it.
 */
const FEATHER_INNER_D = 0.08;
const FEATHER_OUTER_D = TRIM_D - FEATHER_INNER_D;
const featheredEdge = (inner: string, outer: string, mat: MaterialKind) => () =>
  assemble([
    edgeStrip(0.054, FEATHER_INNER_D, 0, 0.5 - TRIM_D + FEATHER_INNER_D / 2, inner, mat),
    edgeStrip(0.051, FEATHER_OUTER_D, 0, 0.5 - FEATHER_OUTER_D / 2, outer, mat),
  ]);

/** Matching feathered corner cap at (+X, +Z), inside the tile, same steps as featheredEdge. */
const featheredCorner = (inner: string, outer: string, mat: MaterialKind) => () =>
  assemble([slab(TRIM_D, 0.051, TRIM_D, TRIM_Z, 0, TRIM_Z, outer, mat), slab(FEATHER_INNER_D, 0.054, FEATHER_INNER_D, 0.5 - TRIM_D + FEATHER_INNER_D / 2, 0, 0.5 - TRIM_D + FEATHER_INNER_D / 2, inner, mat)]);

const BUILDERS: Record<string, () => TileVisualPart[]> = {
  grass: groundSlab('#79ab62', 'ground_grass'),
  'grass#edge': featheredEdge('#73a35c', '#6a9655', 'ground_grass'),
  'grass#outer': featheredCorner('#73a35c', '#6a9655', 'ground_grass'),
  'grass#inner': featheredCorner('#73a35c', '#6a9655', 'ground_grass'),

  concrete: groundSlab('#c9c3b8', 'ground_concrete'),
  'concrete#edge': curbEdge('#b9b2a6', '#dfd9cf', 'ground_concrete'),
  'concrete#outer': curbCorner('#b9b2a6', '#dfd9cf', 'ground_concrete'),
  'concrete#inner': curbCorner('#b9b2a6', '#dfd9cf', 'ground_concrete'),

  paving: groundSlab('#b08062', 'ground_paving'),
  'paving#edge': curbEdge('#96684c', '#cfa182', 'ground_paving'),
  'paving#outer': curbCorner('#96684c', '#cfa182', 'ground_paving'),
  'paving#inner': curbCorner('#96684c', '#cfa182', 'ground_paving'),

  dirt_path: groundSlab('#9e7552', 'ground_dirt'),
  'dirt_path#edge': featheredEdge('#926a48', '#835e3f', 'ground_dirt'),
  'dirt_path#outer': featheredCorner('#926a48', '#835e3f', 'ground_dirt'),
  'dirt_path#inner': featheredCorner('#926a48', '#835e3f', 'ground_dirt'),

  // Walls: arms toward every same-wall neighbour; posts only where wallPosts.ts says (every 4 ft on the
  // world lattice plus ends / corners / T / cross; hedges every tile).
  // Wood fence: square post with a cap; arm = two rails toward +Z.
  'fence_wood#post': () =>
    assemble([slab(0.3, 2.95, 0.3, 0, 0, 0, '#a8723f'), slab(0.4, 0.15, 0.4, 0, 2.95, 0, '#c08850')]),
  // End / lone post: a little taller, with a chamfered (pyramid) cap, so openings read at eye level.
  'fence_wood#end': () =>
    assemble([
      slab(0.32, 3.1, 0.32, 0, 0, 0, '#a8723f'),
      slab(0.44, 0.13, 0.44, 0, 3.1, 0, '#c08850'),
      pyramid(0.2, 0.22, 0, 3.23, 0, '#d09a5e'),
    ]),
  'fence_wood#arm': () =>
    assemble([armSlab(0.12, 0.24, ARM_LEN, 0, 0.85, ARM_Z, '#b47c47'), armSlab(0.12, 0.24, ARM_LEN, 0, 2.15, ARM_Z, '#b47c47')]),

  // Garden wall: stone pier with a lighter cap; arm = wall section with cap.
  'garden_wall#post': () =>
    assemble([slab(0.8, 2.95, 0.8, 0, 0, 0, '#9d9589'), slab(0.92, 0.25, 0.92, 0, 2.95, 0, '#c4bcae')]),
  // End pier: taller, with a stepped cap.
  'garden_wall#end': () =>
    assemble([
      slab(0.84, 3.1, 0.84, 0, 0, 0, '#9d9589'),
      slab(0.96, 0.22, 0.96, 0, 3.1, 0, '#c4bcae'),
      slab(0.62, 0.23, 0.62, 0, 3.32, 0, '#d2cabd'),
    ]),
  'garden_wall#arm': () =>
    assemble([armSlab(0.7, 2.8, ARM_LEN, 0, 0, ARM_Z, '#a39b8e'), armSlab(0.82, 0.2, ARM_LEN, 0, 2.8, ARM_Z, '#c4bcae')]),

  // Hedge: soft green block; arms fill toward neighbours so a run reads as one hedge.
  'hedge#post': () =>
    assemble([slab(0.95, 3.1, 0.95, 0, 0, 0, '#3d7a39', 'foliage'), slab(0.82, 0.4, 0.82, 0, 3.1, 0, '#4b8c45', 'foliage')]),
  'hedge#arm': () =>
    assemble([armSlab(0.9, 3.0, ARM_LEN, 0, 0, ARM_Z, '#3f7d3b', 'foliage'), armSlab(0.76, 0.35, ARM_LEN, 0, 3.0, ARM_Z, '#4b8c45', 'foliage')]),

  // Lantern (1 × 1 ft)
  lantern: () =>
    assemble([
      slab(0.55, 0.22, 0.55, 0, 0, 0, '#4a4440'),
      cyl(0.08, 0.1, 2.5, 0, 0.22, 0, '#3b3632'),
      slab(0.46, 0.5, 0.46, 0, 2.72, 0, '#ffd77a', 'glow'),
      slab(0.62, 0.1, 0.62, 0, 3.22, 0, '#3b3632'),
    ]),

  // Planter (2 × 2 ft)
  planter: () =>
    assemble([
      slab(1.4, 1.0, 1.4, 0, 0, 0, '#b5653a'),
      slab(1.5, 0.12, 1.5, 0, 1.0, 0, '#c97848'),
      slab(1.1, 0.9, 1.1, 0, 1.12, 0, '#4f8f47', 'foliage'),
    ]),

  // Flower patch (1 × 1 ft)
  flower_patch: () => {
    const pieces: Piece[] = [slab(0.88, 0.08, 0.88, 0, 0, 0, '#6b9b4f', 'ground')];
    const blooms: [number, number, string][] = [
      [-0.25, -0.22, '#f28cb1'], [0.2, -0.25, '#ffe08a'], [0.27, 0.16, '#f7f3ea'],
      [-0.18, 0.24, '#ffe08a'], [0.0, 0.0, '#f28cb1'],
    ];
    for (const [x, z, c] of blooms) {
      pieces.push(slab(0.05, 0.6, 0.05, x, 0.08, z, '#4c7f3a'));
      pieces.push(slab(0.18, 0.16, 0.18, x, 0.68, z, c, 'foliage'));
    }
    return assemble(pieces);
  },

  // Bench (4 × 2 ft, long side along X): seat, back toward −Z, four legs.
  bench: () =>
    assemble([
      slab(3.5, 0.18, 1.15, 0, 1.25, 0.05, '#9a6533'),
      slab(3.5, 0.75, 0.14, 0, 1.6, -0.5, '#9a6533'),
      ...[-1.5, 1.5].flatMap((x) => [
        slab(0.16, 1.25, 0.16, x, 0, 0.45, '#5b3b20'),
        slab(0.16, 2.35, 0.16, x, 0, -0.5, '#5b3b20'),
      ]),
    ]),

  // Picnic table (6 × 6 ft including the bench seats): top, two bench planks, legs.
  picnic_table: () =>
    assemble([
      slab(5.6, 0.16, 2.6, 0, 2.3, 0, '#c48a4e'),
      slab(5.6, 0.14, 0.9, 0, 1.4, 2.35, '#b97d44'),
      slab(5.6, 0.14, 0.9, 0, 1.4, -2.35, '#b97d44'),
      ...[-2.2, 2.2].flatMap((x) => [
        slab(0.2, 2.3, 0.2, x, 0, 0.7, '#7c5330'),
        slab(0.2, 2.3, 0.2, x, 0, -0.7, '#7c5330'),
        slab(0.2, 0.14, 5.6, x, 1.26, 0, '#7c5330'),
      ]),
    ]),

  // ── House interior pack (Batch 2) ─────────────────────────────────────────
  // Structure: 8 ft walls, 0.5 ft thick (WALL_COLLIDER_FT), cream plaster over a warm baseboard.
  'house_wall#post': () => houseColumn(),
  'house_wall#end': () => houseColumn(),
  'house_wall#arm': () =>
    assemble([
      armSlab(HOUSE_T, HOUSE_H, ARM_LEN, 0, 0, ARM_Z, HOUSE_PLASTER),
      armSlab(HOUSE_T + 0.06, 0.38, ARM_LEN, 0, 0, ARM_Z, HOUSE_TRIM),
      armSlab(HOUSE_T + 0.05, 0.16, ARM_LEN, 0, HOUSE_H - 0.16, ARM_Z, HOUSE_TRIM),
    ]),
  // Window: wall to a 3 ft sill, a recessed pane up to the 6.7 ft head, wall above.
  'house_window#post': () => houseColumn(),
  'house_window#arm': () =>
    assemble([
      armSlab(HOUSE_T, 3.0, ARM_LEN, 0, 0, ARM_Z, HOUSE_PLASTER),
      armSlab(HOUSE_T + 0.06, 0.38, ARM_LEN, 0, 0, ARM_Z, HOUSE_TRIM),
      armSlab(HOUSE_T + 0.14, 0.12, ARM_LEN, 0, 3.0, ARM_Z, '#f6efe2'), // sill, proud of both faces
      armSlab(0.08, 3.58, ARM_LEN, 0, 3.12, ARM_Z, '#cfe6f2', 'glass'),
      armSlab(HOUSE_T, 0.1, ARM_LEN, 0, 6.6, ARM_Z, '#f6efe2'), // head trim
      armSlab(HOUSE_T, HOUSE_H - 6.7, ARM_LEN, 0, 6.7, ARM_Z, HOUSE_PLASTER),
      armSlab(HOUSE_T + 0.05, 0.16, ARM_LEN, 0, HOUSE_H - 0.16, ARM_Z, HOUSE_TRIM),
    ]),
  // Door: a header over the opening (arms) and a 1 ft leaf slice per tile (instanced closed or swung).
  // A lone door tile (no wall either side): two jambs and the header.
  'house_door#post': () =>
    assemble([
      slab(0.12, 7, HOUSE_T, -0.44, 0, 0, '#f6efe2'),
      slab(0.12, 7, HOUSE_T, 0.44, 0, 0, '#f6efe2'),
      slab(1.0, HOUSE_H - 7, HOUSE_T, 0, 7, 0, HOUSE_PLASTER),
    ]),
  'house_door#arm': () =>
    assemble([
      armSlab(HOUSE_T, HOUSE_H - 7, ARM_LEN, 0, 7, ARM_Z, HOUSE_PLASTER),
      armSlab(HOUSE_T + 0.08, 0.12, ARM_LEN, 0, 6.9, ARM_Z, '#f6efe2'),
      armSlab(HOUSE_T + 0.05, 0.16, ARM_LEN, 0, HOUSE_H - 0.16, ARM_Z, HOUSE_TRIM),
    ]),
  'house_door#leaf': () =>
    assemble([
      slab(1.0, 6.9, 0.14, 0, 0, 0, '#a8724a'),
      slab(0.7, 2.6, 0.17, 0, 0.6, 0, '#b8825a'), // raised lower panel
      slab(0.7, 2.6, 0.17, 0, 3.7, 0, '#b8825a'), // raised upper panel
    ]),

  // Living & kitchen (rotation 0: w along X, front toward +Z)
  sofa: () =>
    assemble([
      slab(2.9, 0.85, 1.8, 0, 0.15, 0, '#6f8f80'),
      ...[-1.3, 1.3].map((x) => slab(0.2, 0.15, 1.6, x, 0, 0, '#4b3a2c')),
      slab(1.24, 0.32, 1.25, -0.63, 1.0, 0.22, '#8fb0a0'),
      slab(1.24, 0.32, 1.25, 0.63, 1.0, 0.22, '#8fb0a0'),
      slab(2.9, 1.25, 0.42, 0, 1.0, -0.69, '#6f8f80'),
      ...[-1.32, 1.32].map((x) => slab(0.26, 0.6, 1.8, x, 1.0, 0, '#6a8a7b')),
    ]),
  coffee_table: () =>
    assemble([
      slab(1.84, 0.12, 0.84, 0, 1.23, 0, '#b07d52'),
      slab(1.6, 0.06, 0.62, 0, 0.45, 0, '#9a6a44'), // shelf
      ...corners(0.8, 0.32).map(([x, z]) => slab(0.1, 1.23, 0.1, x, 0, z, '#7a5333')),
    ]),
  dining_table: () =>
    assemble([
      slab(3.84, 0.14, 1.84, 0, 2.36, 0, '#b98a5e'),
      slab(3.5, 0.18, 1.5, 0, 2.18, 0, '#9d7049'), // apron
      ...corners(1.72, 0.72).map(([x, z]) => slab(0.18, 2.18, 0.18, x, 0, z, '#8a5f3c')),
    ]),
  counter: () =>
    assemble([
      slab(1.96, 0.3, 0.86, 0, 0, -0.04, '#5b4a3c'), // toe kick
      slab(1.96, 2.5, 0.92, 0, 0.3, 0, '#e9dcc4'),
      slab(0.86, 2.2, 0.03, -0.48, 0.45, 0.47, '#f2e8d4'),
      slab(0.86, 2.2, 0.03, 0.48, 0.45, 0.47, '#f2e8d4'),
      ...[-0.1, 0.1].map((x) => slab(0.05, 0.42, 0.05, x, 1.7, 0.47, '#8d8378')),
      slab(2.0, 0.2, 1.0, 0, 2.8, 0, '#a9a49b'), // stone top
    ]),
  stove: () =>
    assemble([
      slab(1.96, 3.0, 0.94, 0, 0, 0, '#f1eee6'),
      slab(1.6, 1.7, 0.03, 0, 0.45, 0.47, '#3d3b39'), // oven door glass
      slab(1.3, 0.06, 0.06, 0, 2.3, 0.46, '#c9c5bd'), // handle
      slab(1.96, 0.05, 0.94, 0, 3.0, 0, '#2f2d2b'),
      ...corners(0.48, 0.22).map(([x, z]) => cyl(0.17, 0.17, 0.04, x, 3.05, z, '#4a4643', 12)),
      slab(1.96, 0.55, 0.1, 0, 3.0, -0.42, '#e6e2d9'), // backsplash with knobs
      ...[-0.6, -0.2, 0.2, 0.6].map((x) => cyl(0.05, 0.05, 0.05, x, 3.25, -0.36, '#8d8378', 8)),
    ]),
  fridge: () =>
    assemble([
      slab(1.9, 5.8, 1.86, 0, 0, -0.02, '#e7edef'),
      slab(1.92, 0.04, 0.04, 0, 3.95, 0.92, '#c3ccd0'), // freezer split
      slab(0.07, 1.4, 0.08, 0.72, 4.15, 0.95, '#a9b3b8'),
      slab(0.07, 2.0, 0.08, 0.72, 1.7, 0.95, '#a9b3b8'),
    ]),

  // Bedroom & bath
  bed: () =>
    assemble([
      slab(3.9, 0.85, 4.86, 0, 0, 0.02, '#a1714a'),
      slab(3.7, 0.6, 4.55, 0, 0.85, 0.12, '#f7f2ea'),
      slab(3.76, 0.14, 3.0, 0, 1.4, 0.9, '#c97a6b'), // blanket
      slab(3.76, 0.5, 0.06, 0, 0.95, 2.4, '#c97a6b'), // blanket fold over the foot
      slab(1.5, 0.3, 0.75, -0.9, 1.45, -1.65, '#ffffff'),
      slab(1.5, 0.3, 0.75, 0.9, 1.45, -1.65, '#ffffff'),
      slab(3.9, 3.0, 0.24, 0, 0, -2.31, '#8e603c'), // headboard
    ]),
  dresser: () =>
    assemble([
      slab(1.9, 2.7, 0.88, 0, 0, 0, '#a77a52'),
      ...[0.35, 1.15, 1.95].flatMap((y) => [
        slab(1.74, 0.66, 0.03, 0, y, 0.45, '#b88a60'),
        cyl(0.05, 0.05, 0.06, 0, y + 0.3, 0.44, '#e2c47e', 8),
      ]),
      slab(1.98, 0.1, 0.94, 0, 2.7, 0, '#8e6440'),
    ]),
  toilet: () =>
    assemble([
      cyl(0.26, 0.3, 1.1, 0, 0, 0.18, '#f6f6f3', 12),
      slab(0.74, 0.14, 0.95, 0, 1.1, 0.22, '#ffffff'), // seat
      slab(0.86, 1.25, 0.36, 0, 1.05, -0.7, '#f6f6f3'), // tank
      slab(0.92, 0.08, 0.42, 0, 2.3, -0.7, '#ffffff'),
      slab(0.14, 0.04, 0.04, -0.3, 2.15, -0.5, '#b9c1c4'), // flush lever
    ]),
  vanity: () =>
    assemble([
      slab(1.9, 2.6, 0.86, 0, 0, 0, '#9fb8b2'),
      slab(0.84, 2.0, 0.03, -0.46, 0.3, 0.44, '#b3cac4'),
      slab(0.84, 2.0, 0.03, 0.46, 0.3, 0.44, '#b3cac4'),
      slab(2.0, 0.15, 0.96, 0, 2.6, 0, '#f4f2ed'),
      cyl(0.32, 0.26, 0.03, 0, 2.75, 0.05, '#dfe7ea', 16), // basin
      cyl(0.04, 0.04, 0.32, 0, 2.75, -0.32, '#c3ccd0', 8), // faucet
      slab(1.4, 1.9, 0.06, 0, 3.4, -0.45, '#d8e4ea'), // mirror
      slab(1.52, 2.02, 0.04, 0, 3.34, -0.48, '#9fb8b2'),
    ]),
  tub: () =>
    assemble([
      slab(1.94, 1.75, 3.9, 0, 0, 0, '#f6f6f3'),
      slab(1.5, 0.05, 3.4, 0, 1.55, 0.05, '#bfe2ee'), // water
      slab(2.0, 0.1, 3.96, 0, 1.75, 0, '#ffffff'), // rim
      cyl(0.05, 0.05, 0.6, 0, 1.75, -1.75, '#c3ccd0', 8),
    ]),

  // Decor & tabletop. A rug is a mat from the floor up to 0.125 ft, so it stays proud of floor tiles (~0.09).
  rug: () =>
    assemble([
      slab(3.9, 0.125, 2.9, 0, 0, 0, '#b8604a', 'ground'),
      slab(3.4, 0.127, 2.4, 0, 0, 0, '#e8c9a0', 'ground'),
      slab(2.6, 0.129, 1.6, 0, 0, 0, '#c9785c', 'ground'),
    ]),
  table_lamp: () =>
    assemble([
      cyl(0.16, 0.19, 0.08, 0, 0, 0, '#6b5a4a', 12),
      cyl(0.035, 0.035, 0.62, 0, 0.08, 0, '#8a7560', 8),
      cyl(0.17, 0.29, 0.42, 0, 0.7, 0, '#ffe2a8', 12, 'glow'),
    ]),
  vase: () =>
    assemble([
      cyl(0.12, 0.17, 0.5, 0, 0, 0, '#5f8fb8', 12),
      cyl(0.08, 0.12, 0.14, 0, 0.5, 0, '#6f9fc6', 12),
      ...[
        [-0.06, 0.02, '#f28cb1'],
        [0.06, -0.03, '#ffe08a'],
        [0.0, 0.07, '#f7f3ea'],
      ].flatMap(([x, z, c]) => [slab(0.025, 0.42, 0.025, x as number, 0.6, z as number, '#4c7f3a'), slab(0.12, 0.1, 0.12, x as number, 1.0, z as number, c as string, 'foliage')]),
    ]),
  // Painting: hangs on a wall face (pivot = bottom centre of the back, facing +Z).
  painting: () =>
    assemble([
      slab(0.9, 0.76, 0.06, 0, 0, 0.03, '#7a5230'),
      slab(0.76, 0.62, 0.02, 0, 0.07, 0.07, '#a9cde3'),
      slab(0.76, 0.22, 0.022, 0, 0.07, 0.072, '#7fae6a'), // hills
      slab(0.14, 0.14, 0.024, 0.2, 0.48, 0.073, '#ffd56b'), // sun
    ]),
  // 12 risers of 8/12 ft over the 3 x 12 ft footprint, climbing toward -Z; solid under the treads.
  stairs: () =>
    assemble([
      ...Array.from({ length: 12 }, (_, i) => slab(2.7, (i + 1) * (8 / 12), 1.0, 0, 0, 5.5 - i, i % 2 ? '#b58a5f' : '#a97f55')),
      ...Array.from({ length: 12 }, (_, i) => slab(2.74, 0.06, 1.0, 0, (i + 1) * (8 / 12) - 0.06, 5.5 - i, '#d9c2a0')), // tread nosing
    ]),
};

// House structure numbers (feet).
const HOUSE_T = 0.5;
const HOUSE_H = 8;
const HOUSE_PLASTER = '#efe4d0';
const HOUSE_TRIM = '#cdb592';

/** House wall column for anchors (ends, corners, T, cross): the wall's own section, full height. */
function houseColumn(): TileVisualPart[] {
  return assemble([
    slab(HOUSE_T, HOUSE_H, HOUSE_T, 0, 0, 0, HOUSE_PLASTER),
    slab(HOUSE_T + 0.06, 0.38, HOUSE_T + 0.06, 0, 0, 0, HOUSE_TRIM),
    slab(HOUSE_T + 0.05, 0.16, HOUSE_T + 0.05, 0, HOUSE_H - 0.16, 0, HOUSE_TRIM),
  ]);
}

/** The four (±x, ±z) leg positions of a rectangle. */
function corners(x: number, z: number): [number, number][] {
  return [
    [-x, -z],
    [x, -z],
    [-x, z],
    [x, z],
  ];
}

/** Fallback: a box of the asset's spec height, so a new asset id never renders as nothing. */
function fallbackParts(key: string): TileVisualPart[] {
  const id = key.split('#')[0];
  const spec = visualSpecOf(id);
  return assemble([slab(0.8, spec.heightFt, 0.8, 0, 0, 0, spec.swatch)]);
}

const cache = new Map<string, TileVisualPart[]>();

/** Cached parts for a batch key: an asset id, or wallPieceKey(id, 'post' | 'arm'). */
export function getTileParts(key: string): TileVisualPart[] {
  let parts = cache.get(key);
  if (!parts) {
    const build = BUILDERS[key];
    parts = build ? build() : fallbackParts(key);
    cache.set(key, parts);
  }
  return parts;
}

export function hasCustomMesh(key: string): boolean {
  return key in BUILDERS;
}

/** Number of batch keys built so far (tests check the flyweight cache). */
export function tileMeshCacheSize(): number {
  return cache.size;
}
