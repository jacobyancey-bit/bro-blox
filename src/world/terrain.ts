import * as THREE from 'three';
import { TOWN_LAYOUT } from '../data/townLayout';

export const TERRAIN_SIZE = 3200; // 3,200 x 3,200 ft (~1 km x 1 km) Hyrule-scale open world (-1600..+1600)
export const TERRAIN_HALF = TERRAIN_SIZE / 2;
/** 2^10 + 1 samples per side (1025 × 1025, ~3.125 ft/pixel across the full 1 km valley) */
export const TERRAIN_RES = 1025;
/**
 * World Y of the flat pads. The spec's heights are relative to the pads ("pads at exactly 0"),
 * and the game's ground plane sits at -0.48, so world Y = BASE_GROUND_Y + spec height.
 */
export const BASE_GROUND_Y = -0.48;
/** Spec "Water": flat planes at -1.2 for the creek and -1.5 for the cove basin (pad-relative). */
export const CREEK_WATER_Y = BASE_GROUND_Y - 1.2;
export const COVE_WATER_Y = BASE_GROUND_Y - 1.5;
/** Spec: creek bed -2, cove basin -5 (deep harbor basin in the 3,200 ft world). */
const CREEK_BED_Y = BASE_GROUND_Y - 2;
const COVE_BED_Y = BASE_GROUND_Y - 5;

/** Pirate Cove basin: northwest waterfront harbor separated ~550 ft from town. */
export const COVE_CENTER: [number, number] = [-420, -420];
export const COVE_RADII: [number, number] = [88, 60];
/** Maple Creek: flat bed out to 3 units from the centre line, then 1:3 banks up to the pad level. */
const CREEK_BED_HALF = 3;
const CREEK_BANK_RUN = 6; // 2 units of depth at 1:3
/** Where the 1:3 bank crosses the -1.2 water line: 3 + 0.8 * 3 = 5.4 (10.8-unit channel, spec 8-12) */
const CREEK_WATER_HALF = CREEK_BED_HALF + CREEK_BANK_RUN * (1.2 / 2);
const CREEK_MIN_X = -380;
const CREEK_MAX_X = 280;

/** Where the live heights came from: the shipped heightmap PNG, or the code sculpt fallback. */
export type TerrainSource = 'heightmap' | 'sculpt';

export type SurfaceType = 'grass' | 'path' | 'road' | 'water' | 'rock' | 'sand';

export interface SplatWeights {
  grass: number;
  dirt: number;
  rock: number;
  sand: number;
}

/** Smooth cubic Hermite falloff: 1 at d <= inner, 0 at d >= outer */
function smoothFalloff(d: number, inner: number, outer: number): number {
  if (d <= inner) return 1;
  if (d >= outer) return 0;
  const t = (d - inner) / (outer - inner);
  return 1 - t * t * (3 - 2 * t);
}

/** BotW CEDEC 2017 triangle-profile hill: crisp readable silhouette that hides what's behind it */
function triangleHill(
  x: number,
  z: number,
  cx: number,
  cz: number,
  radiusX: number,
  radiusZ: number,
  peakHeight: number
): number {
  const dx = (x - cx) / radiusX;
  const dz = (z - cz) / radiusZ;
  const d = Math.hypot(dx, dz);
  if (d >= 1) return 0;
  // Slightly rounded peak (mostly triangular slope, smooth crest so walking over the top never jitters)
  const linear = 1 - d;
  const smooth = linear * linear * (3 - 2 * linear);
  return peakHeight * (0.65 * linear + 0.35 * smooth);
}

/** Distance from point (x, z) to an axis-aligned rectangle [minX, maxX] x [minZ, maxZ] */
function boxDist(x: number, z: number, minX: number, maxX: number, minZ: number, maxZ: number): number {
  const dx = Math.max(minX - x, 0, x - maxX);
  const dz = Math.max(minZ - z, 0, z - maxZ);
  return Math.hypot(dx, dz);
}

/** Winding centerline Z of Maple Creek for x in [-60, 42] */
export function getCreekCenterZ(x: number): number {
  return -48 + Math.sin(x * 0.055) * 4.2;
}

/** Normalised distance from the cove centre: 1 on the shoreline ellipse. */
function coveRadius(x: number, z: number): number {
  return Math.hypot((x - COVE_CENTER[0]) / COVE_RADII[0], (z - COVE_CENTER[1]) / COVE_RADII[1]);
}

/** True if (x, z) lies inside the carved Pirate Cove water basin or Maple Creek channel */
export function isWaterPoint(x: number, z: number): boolean {
  if (coveRadius(x, z) <= 1.0) return true;
  if (x >= CREEK_MIN_X && x <= CREEK_MAX_X) {
    if (Math.abs(z - getCreekCenterZ(x)) <= CREEK_WATER_HALF) return true;
  }
  return false;
}

/** Water surface height that applies at (x, z): the cove basin is lower than the creek. */
export function getWaterLevelAt(x: number, z: number): number {
  return coveRadius(x, z) < 1.5 ? COVE_WATER_Y : CREEK_WATER_Y;
}

/**
 * True if (x, z) lies on any drivable road, assuming every street expansion is unlocked
 * (the worst case, so placement is valid in every save). Derived from TOWN_LAYOUT, the same
 * source NeighborhoodWorld uses to draw the asphalt.
 */
export function isRoadPoint(x: number, z: number): boolean {
  const st = TOWN_LAYOUT.MAPLE_ST;
  const mainHalf = st.expandedLengthFt / 2;
  if (
    x >= st.expandedCenterX - mainHalf &&
    x <= st.expandedCenterX + mainHalf &&
    z >= st.northCurbZ &&
    z <= st.southCurbZ
  ) {
    return true;
  }

  const cs = TOWN_LAYOUT.CROSS_STREETS;
  const csHalf = cs.widthFt / 2;
  if (z >= cs.northEndZ && z <= cs.southEndZ) {
    if (Math.abs(x - cs.westX) <= csHalf) return true;
    if (Math.abs(x - cs.eastX) <= csHalf) return true;
  }

  // Default driveway (the player can move it, but it always stays on the home lot)
  const dw = TOWN_LAYOUT.DRIVEWAY_DEFAULT;
  if (Math.abs(x - dw.x) <= dw.widthFt / 2 && Math.abs(z - dw.z) <= dw.lengthFt / 2) return true;
  return false;
}

/**
 * The strictly flat pads where builder, furniture and wall placement keep assuming
 * y = BASE_GROUND_Y (spec "Stays flat"). Roads and the outer lots get pads too, so streets that
 * run past the town core cut flat through the hills instead of disappearing under them.
 */
export const FLAT_PADS = {
  // Back edge at the lot fence (z = -31): Maple Creek's carved bank starts just north of it
  town: { minX: -75, maxX: 75, minZ: -31, maxZ: 62 },
  // Expanded Maple St (x 8 ± 125, z 34-58) plus sidewalks
  mainStreet: { minX: -122, maxX: 138, minZ: 30, maxZ: 62 },
  // South Block lots, Bakery Cafe, Garden Shop, Bank, monument plaza
  southBlock: { minX: -92, maxX: 92, minZ: 62, maxZ: 114 },
  // Sunny Meadow farm expansion (NeighborhoodWorld, centred at (98, 68))
  sunnyMeadow: { minX: 78, maxX: 120, minZ: 50, maxZ: 90 },
  // Pirate Cove shore pad (south of the northwest harbor basin, dry ground)
  coveShore: { minX: -520, maxX: -340, minZ: -334, maxZ: -280 },
  // Sunlit Farmstead Valley (spacious northeast pasture & crop basin)
  farmstead: { minX: 340, maxX: 520, minZ: -440, maxZ: -280 },
  // Old-Town Whispering Woods Medieval Village glade (east biome)
  oldTown: { minX: 380, maxX: 540, minZ: 60, maxZ: 200 },
} as const;

/**
 * True if (x, z) lies inside one of the strictly flat buildable / landmark pads:
 * - Town core (house, lots, Main St, Motors, Supply Pallet)
 * - Pirate Cove shore pad
 * - Farmstead pad
 */
export function isFlatPad(x: number, z: number): boolean {
  for (const p of Object.values(FLAT_PADS)) {
    if (x >= p.minX && x <= p.maxX && z >= p.minZ && z <= p.maxZ) return true;
  }
  return false;
}

/** The sculpted 3,200 x 3,200 ft Hyrule-style valley: wide gentle meadows into towering outer mountains! */
function evaluateHills(x: number, z: number): number {
  let hill = 0;

  // Lookout Ridge (north of town: broad, climbable vista overlooking all 7 biomes)
  hill = Math.max(hill, triangleHill(x, z, 0, -280, 185, 130, 35));
  hill = Math.max(hill, triangleHill(x, z, -140, -310, 140, 100, 30));
  hill = Math.max(hill, triangleHill(x, z, 150, -300, 145, 100, 32));

  // Westwind Cliffs & Lighthouse Peak (-480, -60) — tall coastal headland with 42°+ rocky faces & grassy cap
  hill = Math.max(hill, triangleHill(x, z, -480, -60, 76, 72, 74));
  hill = Math.max(hill, triangleHill(x, z, -520, 180, 150, 130, 36));
  hill = Math.max(hill, triangleHill(x, z, -640, -240, 160, 140, 44));

  // East Hills & Whispering Woods framing the Farmstead & Old-Town glade
  hill = Math.max(hill, triangleHill(x, z, 660, -140, 170, 155, 48));
  hill = Math.max(hill, triangleHill(x, z, 280, 340, 150, 130, 26));

  // South Blossom Meadows & Starlight Observatory Ridge (broad rolling buildable/farmable plains)
  hill = Math.max(hill, triangleHill(x, z, -160, 480, 240, 160, 14));
  hill = Math.max(hill, triangleHill(x, z, 380, 460, 180, 150, 36));
  hill = Math.max(hill, triangleHill(x, z, 0, 740, 320, 180, 28));

  // Frostpine Alpine Mountain Range & Outer Hyrule Rim (towering 110–175 ft rocky alpine peaks!)
  hill = Math.max(hill, triangleHill(x, z, 0, -980, 260, 220, 175));
  hill = Math.max(hill, triangleHill(x, z, -520, -960, 250, 220, 160));
  hill = Math.max(hill, triangleHill(x, z, 560, -940, 260, 220, 165));
  hill = Math.max(hill, triangleHill(x, z, -1120, -260, 260, 280, 138));
  hill = Math.max(hill, triangleHill(x, z, -1080, 480, 260, 260, 128));
  hill = Math.max(hill, triangleHill(x, z, 1120, -180, 260, 280, 144));
  hill = Math.max(hill, triangleHill(x, z, 1060, 560, 260, 260, 132));
  hill = Math.max(hill, triangleHill(x, z, -380, 1140, 300, 240, 116));
  hill = Math.max(hill, triangleHill(x, z, 420, 1160, 300, 240, 122));

  // Flatten smoothly to 0 on all flat pads with a spacious 48-unit gentle meadow buffer
  let minPadDist = Infinity;
  for (const p of Object.values(FLAT_PADS)) {
    minPadDist = Math.min(minPadDist, boxDist(x, z, p.minX, p.maxX, p.minZ, p.maxZ));
  }
  const padFlatten = smoothFalloff(minPadDist, 6, 48);
  return hill * (1 - padFlatten);
}

/** Carve the cove basin and creek channel into a base height. */
function carveWater(x: number, z: number, y: number): number {
  // Pirate Cove basin: -3 bed, symmetric smoothstep so the -1.5 water line lands on the ellipse
  const rn = coveRadius(x, z);
  // Outer edge 1.35 stays one heightmap texel clear of the cove shore pad
  if (rn < 1.35) {
    const r = Math.max(0, Math.min(1, (rn - 0.65) / 0.7));
    const t = 1 - r * r * (3 - 2 * r);
    y = y * (1 - t) + COVE_BED_Y * t;
  }

  // Maple Creek: flat -2 bed, 1:3 banks; full depth from the cove to x = 38, rounded end by x = 42
  // (two texels short of the farmstead pad at x = 44, so the pad samples stay exactly flat)
  if (x >= CREEK_MIN_X - 6 && x <= CREEK_MAX_X + 4) {
    const dz = Math.abs(z - getCreekCenterZ(x));
    const bank = Math.max(0, Math.min(1, (CREEK_BED_HALF + CREEK_BANK_RUN - dz) / CREEK_BANK_RUN));
    const endFade = smoothFalloff(Math.max(0, x - CREEK_MAX_X), 0, 4);
    const t = bank * endFade;
    if (t > 0) y = Math.min(y, y * (1 - t) + CREEK_BED_Y * t);
  }
  return y;
}

/**
 * The authoring sculpt in world Y: ring of triangle hills, creek valley and cove basin, pads flat.
 * This is what `UPDATE_TERRAIN=1 vitest run terrainHeightmap` bakes into
 * public/terrain/maple_creek_height.png. The game itself reads the PNG.
 */
export function evaluateSculptHeight(x: number, z: number): number {
  return carveWater(x, z, BASE_GROUND_Y + evaluateHills(x, z));
}

/** Samples the sculpt into a TERRAIN_RES² array (row = z from -200 northmost, column = x). */
export function bakeSculptHeights(): Float32Array {
  const arr = new Float32Array(TERRAIN_RES * TERRAIN_RES);
  for (let iz = 0; iz < TERRAIN_RES; iz++) {
    const z = -TERRAIN_HALF + (iz / (TERRAIN_RES - 1)) * TERRAIN_SIZE;
    for (let ix = 0; ix < TERRAIN_RES; ix++) {
      const x = -TERRAIN_HALF + (ix / (TERRAIN_RES - 1)) * TERRAIN_SIZE;
      arr[iz * TERRAIN_RES + ix] = evaluateSculptHeight(x, z);
    }
  }
  return arr;
}

/** One self-consistent view of a heightmap: height, normal, splat and surface all read the same array. */
export interface TerrainSampler {
  heights: Float32Array;
  getGroundHeight(x: number, z: number): number;
  getGroundNormal(x: number, z: number, out?: THREE.Vector3): THREE.Vector3;
  /** From the installed splat PNG when there is one, else from the rule it is baked from */
  getSplatWeights(x: number, z: number): SplatWeights;
  /** The splat rule itself (slope, shore, trails), read straight from the heights */
  computeSplatWeights(x: number, z: number): SplatWeights;
  setSplat(rgba: Uint8Array | null): void;
  getSplat(): Uint8Array | null;
  getSurface(x: number, z: number): SurfaceType;
}

/** Spec: "Paint rock automatically on slopes over 35°" (half rock at 35°, the midpoint of this ramp) */
export const ROCK_NONE_DEG = 31;
export const ROCK_FULL_DEG = 39;
export type SplatSource = 'png' | 'baked';
// ---------------------------------------------------------------------------------------------
// Trails: painted dirt paths that curve with the hills, vary ±20% in width and fade into grass
// over 4 units at each end, where they meet something (the footbridge, Maple St, the flag, the
// lighthouse). Centre lines are Catmull-Rom curves through hand-placed points.
// ---------------------------------------------------------------------------------------------
export interface TrailDef {
  id: string;
  label: string;
  /** Control points (x, z); the curve passes through each */
  points: ReadonlyArray<readonly [number, number]>;
  /** Half width before the ±20% variation */
  halfWidth: number;
  /** A trodden clearing at the far end (radius, then a 4-unit fade to grass) */
  endClearing?: { x: number; z: number; radius: number };
}

/** Length over which a trail fades into grass at each end, and a clearing's edge fade */
export const TRAIL_END_FADE = 4;
/** Width variation along a trail: ±20% */
export const TRAIL_WIDTH_VARIATION = 0.2;
/** Soft edge either side of the half width (the shader sharpens it into a wobbly line) */
const TRAIL_EDGE = 1.0;

export const TRAILS: readonly TrailDef[] = [
  {
    // Starts under the north end of the creek footbridge, winds gently across the north meadow up to Lookout Ridge
    id: 'lookout-ridge',
    label: 'Footbridge → Lookout Ridge flag',
    points: [[0, -54], [6, -90], [22, -135], [26, -185], [14, -235], [0, -280]],
    halfWidth: 3.0,
    endClearing: { x: 0, z: -280, radius: 3 },
  },
  {
    // Starts on Maple St north curb and winds west across the meadow up to the Westwind Lighthouse headland
    id: 'lighthouse',
    label: 'Maple St → lighthouse',
    points: [[-46, 36], [-85, 22], [-155, 8], [-245, -8], [-345, -24], [-425, -42], [-480, -60]],
    halfWidth: 2.8,
  },
];

interface TrailPolyline {
  def: TrailDef;
  xs: Float64Array;
  zs: Float64Array;
  /** Distance along the trail at each vertex */
  ss: Float64Array;
  length: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function buildTrailPolyline(def: TrailDef, step = 0.5): TrailPolyline {
  const pts = def.points;
  const xs: number[] = [];
  const zs: number[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const t2 = t * t;
      const t3 = t2 * t;
      const cr = (c: 0 | 1) =>
        0.5 *
        (2 * p1[c] +
          (-p0[c] + p2[c]) * t +
          (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 +
          (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3);
      xs.push(cr(0));
      zs.push(cr(1));
    }
  }
  xs.push(pts[pts.length - 1][0]);
  zs.push(pts[pts.length - 1][1]);
  const ss = new Float64Array(xs.length);
  for (let i = 1; i < xs.length; i++) ss[i] = ss[i - 1] + Math.hypot(xs[i] - xs[i - 1], zs[i] - zs[i - 1]);
  const pad = def.halfWidth * (1 + TRAIL_WIDTH_VARIATION) + TRAIL_EDGE + 0.5;
  return {
    def,
    xs: Float64Array.from(xs),
    zs: Float64Array.from(zs),
    ss,
    length: ss[ss.length - 1],
    minX: Math.min(...xs) - pad,
    maxX: Math.max(...xs) + pad,
    minZ: Math.min(...zs) - pad,
    maxZ: Math.max(...zs) + pad,
  };
}

const TRAIL_POLYLINES: TrailPolyline[] = TRAILS.map((t) => buildTrailPolyline(t));

/** Half width at distance `s` along trail `index`: the base half width ±20%, varying smoothly */
export function trailHalfWidthAt(index: number, s: number): number {
  const def = TRAILS[index];
  const wave = 0.6 * Math.sin(s * 0.19 + index * 1.7) + 0.4 * Math.sin(s * 0.53 + index * 4.1 + 0.8);
  return def.halfWidth * (1 + TRAIL_WIDTH_VARIATION * wave);
}

export interface TrailSample {
  /** 0..1 dirt from this trail (edges, ends and clearing included) */
  dirt: number;
  /** Distance from the centre line */
  distance: number;
  /** Distance along the trail of the nearest centre-line point */
  s: number;
  length: number;
  index: number;
}

/** The trail nearest (x, z) within reach, or null */
export function sampleTrail(x: number, z: number): TrailSample | null {
  let best: TrailSample | null = null;
  for (let ti = 0; ti < TRAIL_POLYLINES.length; ti++) {
    const pl = TRAIL_POLYLINES[ti];
    let dirt = 0;
    let bestD = Infinity;
    let bestS = 0;
    if (x >= pl.minX && x <= pl.maxX && z >= pl.minZ && z <= pl.maxZ) {
      for (let i = 0; i < pl.xs.length - 1; i++) {
        const ax = pl.xs[i];
        const az = pl.zs[i];
        const dx = pl.xs[i + 1] - ax;
        const dz = pl.zs[i + 1] - az;
        const len2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len2));
        const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
        if (d < bestD) {
          bestD = d;
          bestS = pl.ss[i] + (pl.ss[i + 1] - pl.ss[i]) * t;
        }
      }
      const hw = trailHalfWidthAt(ti, bestS);
      const across = smoothFalloff(bestD, hw - TRAIL_EDGE, hw + TRAIL_EDGE);
      const ends = Math.min(smoothstep01(bestS / TRAIL_END_FADE), smoothstep01((pl.length - bestS) / TRAIL_END_FADE));
      dirt = across * ends;
    }
    const c = pl.def.endClearing;
    if (c) {
      dirt = Math.max(dirt, smoothFalloff(Math.hypot(x - c.x, z - c.z), c.radius, c.radius + TRAIL_END_FADE));
    }
    if (dirt > 0 && (!best || dirt > best.dirt)) {
      best = { dirt, distance: bestD, s: bestS, length: pl.length, index: ti };
    }
  }
  return best;
}

function smoothstep01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/** Dirt from the trails at (x, z), 0..1 */
export function getTrailDirt(x: number, z: number): number {
  return sampleTrail(x, z)?.dirt ?? 0;
}

/** True on a trail (more than half dirt) */
export function isTrailPoint(x: number, z: number): boolean {
  return getTrailDirt(x, z) > 0.5;
}

/** Centre line of trail `index`, every ~0.5 units (for tests and tools) */
export function getTrailCenterline(index: number): Array<{ x: number; z: number; s: number }> {
  const pl = TRAIL_POLYLINES[index];
  return Array.from(pl.xs, (x, i) => ({ x, z: pl.zs[i], s: pl.ss[i] }));
}

// ---------------------------------------------------------------------------------------------
// Rock: 35° everywhere, except West Hill (the lighthouse hill) at 42° with a grass cap on top
// ---------------------------------------------------------------------------------------------
const WEST_HILL_RADII: [number, number] = [92, 86];
/** Extra degrees before rock shows on West Hill (35° → 42°) */
export const WEST_HILL_ROCK_OFFSET_DEG = 7;
/** No rock within this distance of the lighthouse, fading back in over the next 4 units */
export const WEST_HILL_GRASS_CAP_RADIUS = 20;

export interface RockRule {
  /** Slope with no rock, and slope fully rock */
  noneDeg: number;
  fullDeg: number;
  /** 0..1 multiplier: 0 on the West Hill grass cap */
  cap: number;
}

export function rockRuleAt(x: number, z: number): RockRule {
  const [lx, lz] = WEST_HILL_LIGHTHOUSE_POS;
  const dn = Math.hypot((x - lx) / WEST_HILL_RADII[0], (z - lz) / WEST_HILL_RADII[1]);
  const onHill = smoothFalloff(dn, 0.9, 1.05);
  const offset = WEST_HILL_ROCK_OFFSET_DEG * onHill;
  const cap = 1 - smoothFalloff(Math.hypot(x - lx, z - lz), WEST_HILL_GRASS_CAP_RADIUS, WEST_HILL_GRASS_CAP_RADIUS + 4);
  return { noneDeg: ROCK_NONE_DEG + offset, fullDeg: ROCK_FULL_DEG + offset, cap };
}

export function createTerrainSampler(heights: Float32Array): TerrainSampler {
  if (heights.length !== TERRAIN_RES * TERRAIN_RES) {
    throw new Error(`Heightmap must be ${TERRAIN_RES} × ${TERRAIN_RES}, got ${heights.length} samples`);
  }

  /** Bilinear sample of the shared heightmap array at any world (x, z). */
  const getGroundHeight = (x: number, z: number): number => {
    const fx = ((x + TERRAIN_HALF) / TERRAIN_SIZE) * (TERRAIN_RES - 1);
    const fz = ((z + TERRAIN_HALF) / TERRAIN_SIZE) * (TERRAIN_RES - 1);
    const cx = Math.max(0, Math.min(TERRAIN_RES - 1.0001, fx));
    const cz = Math.max(0, Math.min(TERRAIN_RES - 1.0001, fz));

    const x0 = Math.floor(cx);
    const z0 = Math.floor(cz);
    const x1 = Math.min(TERRAIN_RES - 1, x0 + 1);
    const z1 = Math.min(TERRAIN_RES - 1, z0 + 1);
    const tx = cx - x0;
    const tz = cz - z0;

    const h00 = heights[z0 * TERRAIN_RES + x0];
    const h10 = heights[z0 * TERRAIN_RES + x1];
    const h01 = heights[z1 * TERRAIN_RES + x0];
    const h11 = heights[z1 * TERRAIN_RES + x1];

    const h0 = h00 + (h10 - h00) * tx;
    const h1 = h01 + (h11 - h01) * tx;
    return h0 + (h1 - h0) * tz;
  };

  /** Surface normal via central differences (for tilting rocks/props and computing cliff slopes). */
  const getGroundNormal = (x: number, z: number, out = new THREE.Vector3()): THREE.Vector3 => {
    const eps = 1.2;
    const hL = getGroundHeight(x - eps, z);
    const hR = getGroundHeight(x + eps, z);
    const hD = getGroundHeight(x, z - eps);
    const hU = getGroundHeight(x, z + eps);
    return out.set(hL - hR, 2 * eps, hD - hU).normalize();
  };

  const tmpNorm = new THREE.Vector3();

  /**
   * The splat rule the PNG is baked from (R=grass, G=dirt/path, B=rock, A=sand). Rock is painted
   * automatically on steep ground: half rock at 35°, all rock from 39°, none below 31°.
   */
  const computeSplatWeights = (x: number, z: number): SplatWeights => {
    const h = getGroundHeight(x, z);
    const norm = getGroundNormal(x, z, tmpNorm);
    const slopeDeg = Math.acos(Math.max(-1, Math.min(1, norm.y))) * (180 / Math.PI);

    const rule = rockRuleAt(x, z);
    let rock = smoothFalloff(rule.fullDeg - slopeDeg, 0, rule.fullDeg - rule.noneDeg) * rule.cap;
    let sand = 0;
    let dirt = 0;

    // Sandy shore right around Pirate Cove & Maple Creek waterline
    if (h < BASE_GROUND_Y - 0.15) {
      sand = 0.85;
    } else if (Math.hypot((x - -62) / 31, (z - -62) / 19) < 1.06) {
      sand = 0.55;
    }

    // Trails (footbridge → ridge flag, Maple St → lighthouse). A trail is cut into the hillside,
    // so it stays a walkable path where it crosses steep ground
    const trail = getTrailDirt(x, z);
    dirt = Math.max(dirt, trail * 0.95);
    rock *= 1 - 0.85 * trail;

    const grass = Math.max(0, 1 - rock - sand * 0.85 - dirt * 0.85);
    const sum = grass + dirt + rock + sand || 1;
    return {
      grass: grass / sum,
      dirt: dirt / sum,
      rock: rock / sum,
      sand: sand / sum,
    };
  };

  /** Bilinear read of an installed splat PNG, so placement agrees with what the shader paints. */
  const readSplat = (rgba: Uint8Array, x: number, z: number): SplatWeights => {
    const fx = Math.max(0, Math.min(TERRAIN_RES - 1.0001, ((x + TERRAIN_HALF) / TERRAIN_SIZE) * (TERRAIN_RES - 1)));
    const fz = Math.max(0, Math.min(TERRAIN_RES - 1.0001, ((z + TERRAIN_HALF) / TERRAIN_SIZE) * (TERRAIN_RES - 1)));
    const x0 = Math.floor(fx);
    const z0 = Math.floor(fz);
    const tx = fx - x0;
    const tz = fz - z0;
    const w = [0, 0, 0, 0];
    const corners: Array<[number, number, number]> = [
      [x0, z0, (1 - tx) * (1 - tz)],
      [x0 + 1, z0, tx * (1 - tz)],
      [x0, z0 + 1, (1 - tx) * tz],
      [x0 + 1, z0 + 1, tx * tz],
    ];
    for (const [cx, cz, k] of corners) {
      const o = (cz * TERRAIN_RES + cx) * 4;
      for (let c = 0; c < 4; c++) w[c] += rgba[o + c] * k;
    }
    const sum = w[0] + w[1] + w[2] + w[3] || 1;
    return { grass: w[0] / sum, dirt: w[1] / sum, rock: w[2] / sum, sand: w[3] / sum };
  };

  let splat: Uint8Array | null = null;
  const getSplatWeights = (x: number, z: number): SplatWeights =>
    splat ? readSplat(splat, x, z) : computeSplatWeights(x, z);

  /** Shared ground surface classifier: checks road & water polygons first, then splat weights. */
  const getSurface = (x: number, z: number): SurfaceType => {
    if (isRoadPoint(x, z)) return 'road';
    if (isWaterPoint(x, z) || getGroundHeight(x, z) <= getWaterLevelAt(x, z) - 0.05) return 'water';

    const w = getSplatWeights(x, z);
    if (w.rock >= 0.45) return 'rock';
    if (w.sand >= 0.5) return 'sand';
    if (w.dirt >= 0.45) return 'path';
    return 'grass';
  };

  const setSplat = (rgba: Uint8Array | null) => {
    if (rgba && rgba.length !== TERRAIN_RES * TERRAIN_RES * 4) {
      throw new Error(`Splat map must be ${TERRAIN_RES} × ${TERRAIN_RES} RGBA, got ${rgba.length} bytes`);
    }
    splat = rgba;
  };

  return {
    heights,
    getGroundHeight,
    getGroundNormal,
    getSplatWeights,
    computeSplatWeights,
    setSplat,
    getSplat: () => splat,
    getSurface,
  };
}

// ---------------------------------------------------------------------------------------------
// The live heightmap. useTerrainStore installs the decoded PNG at startup, before the 3D scene
// mounts, so mesh, collider, placement and the avatar all read the same array. Anything that
// asks earlier (unit tests, tools) gets the sculpt the PNG was baked from.
// ---------------------------------------------------------------------------------------------
let activeSampler: TerrainSampler | null = null;
let activeSource: TerrainSource = 'sculpt';

function sampler(): TerrainSampler {
  if (!activeSampler) {
    activeSampler = createTerrainSampler(bakeSculptHeights());
    activeSource = 'sculpt';
  }
  return activeSampler;
}

/** Makes `heights` (world Y, TERRAIN_RES², row = z) the live terrain for every consumer. */
export function installHeightmap(heights: Float32Array, source: TerrainSource = 'heightmap'): void {
  activeSampler = createTerrainSampler(heights);
  activeSource = source;
  bakedSplat = null;
}

let bakedSplat: Uint8Array | null = null;

/**
 * Bakes the splat map from the live heights: TERRAIN_RES² texels, RGBA bytes, row = z, the same
 * grid as the heightmap. Each texel's four channels sum to exactly 255.
 */
export function bakeSplatMap(): Uint8Array {
  const s = sampler();
  const out = new Uint8Array(TERRAIN_RES * TERRAIN_RES * 4);
  for (let iz = 0; iz < TERRAIN_RES; iz++) {
    const z = -TERRAIN_HALF + (iz / (TERRAIN_RES - 1)) * TERRAIN_SIZE;
    for (let ix = 0; ix < TERRAIN_RES; ix++) {
      const x = -TERRAIN_HALF + (ix / (TERRAIN_RES - 1)) * TERRAIN_SIZE;
      const w = s.computeSplatWeights(x, z);
      const exact = [w.grass * 255, w.dirt * 255, w.rock * 255, w.sand * 255];
      const q = exact.map(Math.floor);
      // Largest remainder, so the bytes sum to 255 and a pure channel stays pure
      let left = 255 - (q[0] + q[1] + q[2] + q[3]);
      const order = [0, 1, 2, 3].sort((a, b) => exact[b] - q[b] - (exact[a] - q[a]));
      for (let k = 0; left > 0; k++, left--) q[order[k % 4]]++;
      out.set(q, (iz * TERRAIN_RES + ix) * 4);
    }
  }
  return out;
}

/** Makes a decoded splat PNG (RGBA bytes, TERRAIN_RES²) what getSplatWeights / getSurface read. */
export function installSplatMap(rgba: Uint8Array): void {
  sampler().setSplat(rgba);
}

export function getSplatSource(): SplatSource {
  return sampler().getSplat() ? 'png' : 'baked';
}

/** The splat texels the terrain shader samples: the installed PNG, or a bake from the live heights. */
export function getSplatMapData(): Uint8Array {
  const installed = sampler().getSplat();
  if (installed) return installed;
  if (!bakedSplat) bakedSplat = bakeSplatMap();
  return bakedSplat;
}

export function getTerrainSource(): TerrainSource {
  sampler();
  return activeSource;
}

export function getBakedHeightArray(): Float32Array {
  return sampler().heights;
}

type TerrainEditModifier = (x: number, z: number, baseY: number) => number;
let activeEditModifier: TerrainEditModifier | null = null;

/** Registers a live player terrain-sculpting modifier (Raise / Lower / Flatten / Farm Plot). */
export function registerTerrainEditModifier(fn: TerrainEditModifier | null): void {
  activeEditModifier = fn;
}

export function getBaseGroundHeight(x: number, z: number): number {
  return sampler().getGroundHeight(x, z);
}

let flatGroundOverrideY: number | null = null;

/**
 * Test scenes only (Tile Lab): makes the whole world a flat plane at `y` (null restores the terrain).
 * Applies to getGroundHeight, getWalkHeight and getGroundNormal.
 */
export function setFlatGroundOverride(y: number | null): void {
  flatGroundOverrideY = y;
}

/**
 * Per-point ground override (`?square=stream` unauthored squares): returns a height for (x, z), or null
 * to use the terrain there. `baseAt` is the terrain itself (heightmap + edits, without the override).
 */
export type GroundHeightOverride = (x: number, z: number, baseAt: (x: number, z: number) => number) => number | null;
let groundHeightOverride: GroundHeightOverride | null = null;

export function setGroundHeightOverride(fn: GroundHeightOverride | null): void {
  groundHeightOverride = fn;
}

function terrainHeightAt(x: number, z: number): number {
  const base = sampler().getGroundHeight(x, z);
  return activeEditModifier ? activeEditModifier(x, z, base) : base;
}

export function getGroundHeight(x: number, z: number): number {
  if (flatGroundOverrideY !== null) return flatGroundOverrideY;
  if (groundHeightOverride) {
    const y = groundHeightOverride(x, z, terrainHeightAt);
    if (y !== null) return y;
  }
  return terrainHeightAt(x, z);
}

export function getGroundNormal(x: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
  if (flatGroundOverrideY !== null) return out.set(0, 1, 0);
  const overridden = !!groundHeightOverride && groundHeightOverride(x, z, terrainHeightAt) !== null;
  if (!activeEditModifier && !overridden) return sampler().getGroundNormal(x, z, out);
  const eps = 1.2;
  const hL = getGroundHeight(x - eps, z);
  const hR = getGroundHeight(x + eps, z);
  const hD = getGroundHeight(x, z - eps);
  const hU = getGroundHeight(x, z + eps);
  return out.set(hL - hR, 2 * eps, hD - hU).normalize();
}

export function getSplatWeights(x: number, z: number): SplatWeights {
  return sampler().getSplatWeights(x, z);
}

export function getSurface(x: number, z: number): SurfaceType {
  return sampler().getSurface(x, z);
}

/**
 * Rapier HeightfieldCollider heights from the live heightmap (spec: one collider, ~129 × 129).
 * Column-major (x outer, z inner) as @react-three/rapier expects; the collider spans
 * TERRAIN_SIZE with its centre at the origin.
 */
export const TERRAIN_COLLIDER_SEGMENTS = 256;
export function buildColliderHeights(segments = TERRAIN_COLLIDER_SEGMENTS): number[] {
  const n = segments + 1;
  const arr = new Array<number>(n * n);
  for (let ix = 0; ix < n; ix++) {
    const x = -TERRAIN_HALF + (ix / segments) * TERRAIN_SIZE;
    for (let iz = 0; iz < n; iz++) {
      const z = -TERRAIN_HALF + (iz / segments) * TERRAIN_SIZE;
      arr[ix * n + iz] = getGroundHeight(x, z);
    }
  }
  return arr;
}

/** Avatar feet height above the pad plane at (x, z): 0 on every pad, positive on hills. */
export function getWalkHeight(x: number, z: number): number {
  return getGroundHeight(x, z) - BASE_GROUND_Y;
}

/** Surfaces animals and NPCs may stand on (spec: grass, path, sand). */
export const ANIMAL_SURFACES: ReadonlySet<SurfaceType> = new Set<SurfaceType>(['grass', 'path', 'sand']);

/** True if an animal or NPC may stand at (x, z). Used to clamp wander targets at runtime. */
export function isAnimalWalkable(x: number, z: number): boolean {
  return ANIMAL_SURFACES.has(getSurface(x, z));
}

/** Key landmark coordinates used by 3D scene, Waypoint Compass, and Fast-Travel World Map */
export const WEST_HILL_LIGHTHOUSE_POS: [number, number] = [-480, -60];
export const LOOKOUT_RIDGE_POS: [number, number] = [0, -280];

export interface WorldBiomeDef {
  id: string;
  name: string;
  icon: string;
  x: number;
  z: number;
  color: string;
  tagline: string;
}

export const WORLD_BIOMES: readonly WorldBiomeDef[] = [
  { id: 'town', name: 'Maple Creek Town', icon: '🏡', x: 0, z: 12, color: '#5c7c66', tagline: 'Your starter cottage, Main St, Dealership & shops' },
  { id: 'cove', name: 'Pirate Cove Harbor', icon: '🏴‍☠️', x: -420, z: -325, color: '#2b6cb0', tagline: 'Deep harbor basin, bobbing galleon, docks & pirate crew' },
  { id: 'farmstead', name: 'Sunlit Farmstead', icon: '🌾', x: 430, z: -360, color: '#d97706', tagline: 'Big Barn, Water Tower, orchards, crops & grazing herds' },
  { id: 'ridge', name: 'Lookout Ridge & Alps', icon: '🏔️', x: 0, z: -280, color: '#64748b', tagline: 'High summit vista overlooking the entire 1 km valley' },
  { id: 'lighthouse', name: 'Westwind Lighthouse', icon: '🗼', x: -480, z: -60, color: '#c84b31', tagline: 'Tall coastal cliff headland with sweeping night beacon' },
  { id: 'oldtown', name: 'Old-Town Woods', icon: '🏰', x: 460, z: 130, color: '#7c3aed', tagline: 'Rustic woodland glade & roaming forest deer/foxes' },
  { id: 'observatory', name: 'Starlight Observatory', icon: '🔭', x: 380, z: 460, color: '#0ea5e9', tagline: 'Hilltop tech studio, satellite dish & survey drone' },
];
