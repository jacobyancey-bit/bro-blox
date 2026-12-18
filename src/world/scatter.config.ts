import * as THREE from 'three';
import {
  getGroundHeight,
  getGroundNormal,
  getSplatWeights,
  getSurface,
  getTrailDirt,
  isFlatPad,
  WEST_HILL_LIGHTHOUSE_POS,
} from './terrain';
import { WORLD_LANDMARKS } from './worldPlacements';
import type { SeasonId } from '../data/seasons';

export const MAX_SCATTER_TREES = 2500;
export const GRASS_CULL_RADIUS_FT = 40;
export const MAX_PROP_TILT_DEG = 20;

export interface ScatterInstance {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  /** Tilt quaternion from ground normal (identity for upright trees/bushes, <= 20 deg for rocks/stumps) */
  tiltQuat: [number, number, number, number];
}

export interface ScatterCategoryConfig {
  id: 'commonTree' | 'pineTree' | 'bush' | 'rock' | 'stump' | 'grass' | 'wildflower';
  /** Seasonal GLTF/GLB path (primary variant) */
  modelBySeason: Record<SeasonId, string>;
  /** Optional multi-variant model list per season (instances split deterministically across variants) */
  variantsBySeason?: Record<SeasonId, string[]>;
  targetCount: number;
  minSpacingFt: number;
  heightFt: number;
  sinkFt: number;
  /** True for tree categories that use two belts (dense far slopes, sparse near slopes) & trunk colliders */
  isTree?: boolean;
  /** True for rocks/stumps that tilt to terrain normal up to 20 degrees */
  tiltToSlope?: boolean;
  /** Optional camera-distance culling radius (e.g., 40 ft for grass clumps) */
  cameraCullRadiusFt?: number;
  /** Enables subtle vertex-shader wind sway on upper vertices */
  windSway?: boolean;
}

/**
 * Tunable vegetation scatter configuration (Step 5 of Terrain & Depth Spec):
 * - Primary pack: KayKit Forest Nature Pack 1.0 (CC0) — lush trees, bushes, rocks & grass clumps
 * - Seasonal variants: flo-bit-nature (CC0) — autumn & winter snow trees + stumps
 * - Wildflowers: Ultimate Stylized Nature (CC0)
 */
export const SCATTER_CATEGORIES: ScatterCategoryConfig[] = [
  {
    id: 'commonTree',
    modelBySeason: {
      spring: '/packs/nature-megakit/CommonTree_1.gltf',
      summer: '/packs/nature-megakit/CommonTree_2.gltf',
      autumn: '/packs/nature-megakit/CommonTree_3.gltf',
      winter: '/packs/kaykit-forest/Tree_Bare_1_A_Color1.gltf',
    },
    variantsBySeason: {
      spring: [
        '/packs/nature-megakit/CommonTree_1.gltf',
        '/packs/nature-megakit/CommonTree_2.gltf',
        '/packs/nature-megakit/CommonTree_3.gltf',
        '/packs/nature-megakit/CommonTree_4.gltf',
      ],
      summer: [
        '/packs/nature-megakit/CommonTree_2.gltf',
        '/packs/nature-megakit/CommonTree_3.gltf',
        '/packs/nature-megakit/CommonTree_4.gltf',
        '/packs/nature-megakit/CommonTree_5.gltf',
      ],
      autumn: [
        '/packs/nature-megakit/CommonTree_1.gltf',
        '/packs/nature-megakit/CommonTree_3.gltf',
        '/packs/nature-megakit/CommonTree_5.gltf',
        '/packs/nature-megakit/DeadTree_1.gltf',
      ],
      winter: [
        '/packs/kaykit-forest/Tree_Bare_1_A_Color1.gltf',
        '/packs/flo-bit-nature/glb/common_tree_1_snow.glb',
        '/packs/flo-bit-nature/glb/common_tree_2_snow.glb',
      ],
    },
    targetCount: 150,
    minSpacingFt: 9.5,
    heightFt: 15.0,
    sinkFt: 0.2,
    isTree: true,
  },
  {
    id: 'pineTree',
    modelBySeason: {
      spring: '/packs/nature-megakit/Pine_1.gltf',
      summer: '/packs/nature-megakit/Pine_2.gltf',
      autumn: '/packs/nature-megakit/Pine_3.gltf',
      winter: '/packs/flo-bit-nature/glb/pine_tree_2_snow.glb',
    },
    variantsBySeason: {
      spring: [
        '/packs/nature-megakit/Pine_1.gltf',
        '/packs/nature-megakit/Pine_2.gltf',
        '/packs/nature-megakit/Pine_3.gltf',
      ],
      summer: [
        '/packs/nature-megakit/Pine_1.gltf',
        '/packs/nature-megakit/Pine_2.gltf',
        '/packs/nature-megakit/Pine_4.gltf',
      ],
      autumn: [
        '/packs/nature-megakit/Pine_2.gltf',
        '/packs/nature-megakit/Pine_3.gltf',
        '/packs/nature-megakit/Pine_5.gltf',
      ],
      winter: [
        '/packs/flo-bit-nature/glb/pine_tree_1_snow.glb',
        '/packs/flo-bit-nature/glb/pine_tree_2_snow.glb',
        '/packs/flo-bit-nature/glb/pine_tree_3_snow.glb',
      ],
    },
    targetCount: 185,
    minSpacingFt: 9.0,
    heightFt: 17.5,
    sinkFt: 0.25,
    isTree: true,
  },
  {
    id: 'bush',
    modelBySeason: {
      spring: '/packs/kaykit-forest/Bush_1_A_Color1.gltf',
      summer: '/packs/kaykit-forest/Bush_2_B_Color1.gltf',
      autumn: '/packs/flo-bit-nature/glb/bush_berries_2.glb',
      winter: '/packs/flo-bit-nature/glb/bush_3.glb',
    },
    targetCount: 130,
    minSpacingFt: 7.0,
    heightFt: 3.4,
    sinkFt: 0.14,
  },
  {
    id: 'rock',
    modelBySeason: {
      spring: '/packs/nature-megakit/Rock_Medium_1.gltf',
      summer: '/packs/nature-megakit/Rock_Medium_2.gltf',
      autumn: '/packs/nature-megakit/Rock_Medium_3.gltf',
      winter: '/packs/nature-megakit/Rock_Medium_1.gltf',
    },
    targetCount: 65,
    minSpacingFt: 10.0,
    heightFt: 2.0,
    sinkFt: 0.22,
    tiltToSlope: true,
  },
  {
    id: 'stump',
    modelBySeason: {
      spring: '/packs/flo-bit-nature/glb/tree_stump_1.glb',
      summer: '/packs/flo-bit-nature/glb/tree_stump_2.glb',
      autumn: '/packs/flo-bit-nature/glb/tree_stump_2.glb',
      winter: '/packs/flo-bit-nature/glb/tree_stump_3.glb',
    },
    targetCount: 40,
    minSpacingFt: 14.0,
    heightFt: 2.2,
    sinkFt: 0.18,
    tiltToSlope: true,
  },
  {
    id: 'grass',
    modelBySeason: {
      spring: '/packs/kaykit-forest/Grass_1_A_Color1.gltf',
      summer: '/packs/kaykit-forest/Grass_2_A_Color1.gltf',
      autumn: '/packs/kaykit-forest/Grass_1_C_Color1.gltf',
      winter: '/packs/kaykit-forest/Grass_1_D_Color1.gltf',
    },
    targetCount: 640,
    minSpacingFt: 3.4,
    heightFt: 1.45,
    sinkFt: 0.08,
    cameraCullRadiusFt: GRASS_CULL_RADIUS_FT,
    windSway: true,
  },
  {
    id: 'wildflower',
    modelBySeason: {
      spring: '/packs/nature/Flower_5_Clump.gltf',
      summer: '/packs/nature/Flower_2_Clump.gltf',
      autumn: '/packs/nature/Flower_4_Clump.gltf',
      winter: '/packs/nature/Bush_Small.gltf',
    },
    targetCount: 150,
    minSpacingFt: 5.5,
    heightFt: 1.4,
    sinkFt: 0.06,
  },
];

/** Deterministic mulberry32 PRNG so scatter is 100% identical across every reload & save! */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** True if (x, z) is on or within 3 ft of a trail (keeps hiking trails completely clear of trunks & rocks) */
export function isNearTrail(x: number, z: number): boolean {
  if (getTrailDirt(x, z) > 0.04) return true;
  // 4-point 3-unit clearance ring around trails
  const r = 3.0;
  return (
    getTrailDirt(x + r, z) > 0.15 ||
    getTrailDirt(x - r, z) > 0.15 ||
    getTrailDirt(x, z + r) > 0.15 ||
    getTrailDirt(x, z - r) > 0.15
  );
}

/** True if (x, z) lies inside any exclusion zone (flat pads, roads, water, trails, lighthouse cap, landmarks) */
export function isScatterExcluded(x: number, z: number): boolean {
  // Never scatter on flat pads (or within 2.5 ft of their boundary)
  if (
    isFlatPad(x, z) ||
    isFlatPad(x + 2.5, z) ||
    isFlatPad(x - 2.5, z) ||
    isFlatPad(x, z + 2.5) ||
    isFlatPad(x, z - 2.5)
  ) {
    return true;
  }

  const surf = getSurface(x, z);
  if (surf === 'road' || surf === 'water' || surf === 'path' || surf === 'sand') return true;

  // Keep curved hiking trails & their 3-unit margins clear
  if (isNearTrail(x, z)) return true;

  // Keep the 10-unit grass cap & vista around the West Hill Lighthouse clear
  if (Math.hypot(x - WEST_HILL_LIGHTHOUSE_POS[0], z - WEST_HILL_LIGHTHOUSE_POS[1]) < 12) return true;

  // Keep 3.5+ units clear of every world landmark
  for (const lm of WORLD_LANDMARKS) {
    const clearR = Math.max(lm.halfExtents[0], lm.halfExtents[1]) + 3.5;
    if (Math.hypot(x - lm.x, z - lm.z) < clearR) return true;
  }
  return false;
}

const UP = new THREE.Vector3(0, 1, 0);
const _norm = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _quat = new THREE.Quaternion();

/** Computes a slope-alignment quaternion clamped to <= maxDeg (20° per spec) */
export function computeClampedSlopeTilt(x: number, z: number, maxDeg = MAX_PROP_TILT_DEG): [number, number, number, number] {
  getGroundNormal(x, z, _norm);
  const dot = Math.max(-1, Math.min(1, _norm.y));
  const angle = Math.acos(dot);
  if (angle < 0.005) return [0, 0, 0, 1];

  const maxRad = (maxDeg * Math.PI) / 180;
  const clampedAngle = Math.min(angle, maxRad);
  _axis.crossVectors(UP, _norm);
  if (_axis.lengthSq() < 1e-6) return [0, 0, 0, 1];
  _axis.normalize();
  _quat.setFromAxisAngle(_axis, clampedAngle);
  return [_quat.x, _quat.y, _quat.z, _quat.w];
}

const scatterCache = new Map<string, ScatterInstance[]>();

/**
 * Generates deterministic, Poisson-spaced scatter transforms for a given category.
 * Implements two tree belts (dense far slopes, sparse hero near slopes), splat-map density,
 * trail/landmark exclusions, and <= 20° slope tilting for rocks & stumps.
 */
export function generateSeededScatter(cfg: ScatterCategoryConfig): ScatterInstance[] {
  const cached = scatterCache.get(cfg.id);
  if (cached) return cached;

  const seedMap: Record<ScatterCategoryConfig['id'], number> = {
    commonTree: 101,
    pineTree: 202,
    bush: 303,
    rock: 404,
    stump: 455,
    grass: 505,
    wildflower: 606,
  };
  const rand = mulberry32(20261218 + seedMap[cfg.id]);
  const placed: ScatterInstance[] = [];
  const maxAttempts = cfg.targetCount * 18;

  for (let i = 0; i < maxAttempts && placed.length < cfg.targetCount; i++) {
    const x = -1420 + rand() * 2840;
    const z = -1420 + rand() * 2840;
    if (isScatterExcluded(x, z)) continue;

    const surf = getSurface(x, z);
    const w = getSplatWeights(x, z);

    // Surface & splat density rules
    if (cfg.tiltToSlope) {
      // Rocks & stumps: allowed on grass or rock; rocks favor rocky slopes
      if (surf !== 'grass' && surf !== 'rock') continue;
      if (cfg.id === 'rock' && w.rock < 0.15 && rand() > 0.28) continue;
    } else {
      // Trees, bushes, grass & wildflowers: grass slopes only (never sand or cliff rock)
      if (surf !== 'grass' || w.sand > 0.25 || w.grass < 0.4) continue;
    }

    // Two Tree Belts: dense forest on far slopes (dist > 260 ft), sparse hero trees on near slopes
    let requiredSpacing = cfg.minSpacingFt;
    if (cfg.isTree) {
      const distFromTown = Math.hypot(x, z);
      const isNearSlope = distFromTown < 260;
      if (isNearSlope) {
        if (rand() > 0.32) continue; // Keep near slopes open so silhouettes read against the sky!
        requiredSpacing = Math.max(requiredSpacing, 18.0);
      }
    }

    const minSq = requiredSpacing * requiredSpacing;
    let tooClose = false;
    for (let j = 0; j < placed.length; j++) {
      const dx = placed[j].x - x;
      const dz = placed[j].z - z;
      if (dx * dx + dz * dz < minSq) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    const y = getGroundHeight(x, z) - cfg.sinkFt;
    const scale = 0.78 + rand() * 0.52;
    const rotY = rand() * Math.PI * 2;
    const tiltQuat: [number, number, number, number] = cfg.tiltToSlope
      ? computeClampedSlopeTilt(x, z, MAX_PROP_TILT_DEG)
      : [0, 0, 0, 1];

    placed.push({ x, y, z, scale, rotY, tiltQuat });
  }

  scatterCache.set(cfg.id, placed);
  return placed;
}

/** Filters scatter instances within `radiusFt` of a camera (x, z) — used by the 40-unit grass ring */
export function filterInstancesWithinRadius(
  instances: ScatterInstance[],
  camX: number,
  camZ: number,
  radiusFt: number
): ScatterInstance[] {
  const rSq = radiusFt * radiusFt;
  const out: ScatterInstance[] = [];
  for (let i = 0; i < instances.length; i++) {
    const it = instances[i];
    const dx = it.x - camX;
    const dz = it.z - camZ;
    if (dx * dx + dz * dz <= rSq) out.push(it);
  }
  return out;
}

export interface TreeColliderSpec {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  halfHeight: number;
}

/** Lightweight trunk cylinder collider specs for all scattered trees (no colliders for grass/bushes/flowers) */
export function getScatterTreeColliders(): TreeColliderSpec[] {
  const out: TreeColliderSpec[] = [];
  for (const cfg of SCATTER_CATEGORIES) {
    if (!cfg.isTree) continue;
    const list = generateSeededScatter(cfg);
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      out.push({
        id: `${cfg.id}-${i}`,
        x: it.x,
        y: it.y,
        z: it.z,
        radius: 0.75 * it.scale,
        halfHeight: 3.5,
      });
    }
  }
  return out;
}
