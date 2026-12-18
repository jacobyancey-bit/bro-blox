import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  filterInstancesWithinRadius,
  generateSeededScatter,
  getScatterTreeColliders,
  GRASS_CULL_RADIUS_FT,
  MAX_PROP_TILT_DEG,
  MAX_SCATTER_TREES,
  SCATTER_CATEGORIES,
} from '../scatter.config';
import {
  getSurface,
  getTrailDirt,
  isFlatPad,
  WEST_HILL_LIGHTHOUSE_POS,
} from '../terrain';
import { WORLD_LANDMARKS } from '../worldPlacements';

describe('Step 5: Seeded Vegetation Scatter (vegetationScatter.test.ts)', () => {
  it('produces 100% deterministic scatter across repeated calls and stays within the 2,500-tree budget', () => {
    let totalTrees = 0;
    for (const cfg of SCATTER_CATEGORIES) {
      const a = generateSeededScatter(cfg);
      const b = generateSeededScatter(cfg);
      expect(a).toEqual(b);
      expect(a.length).toBeGreaterThan(0);
      if (cfg.isTree) totalTrees += a.length;
    }
    expect(totalTrees).toBeGreaterThan(100);
    expect(totalTrees).toBeLessThanOrEqual(MAX_SCATTER_TREES);
    expect(getScatterTreeColliders().length).toBe(totalTrees);
  });

  it('excludes flat pads, roads, water, sand, trails, lighthouse cap, and landmark margins', () => {
    for (const cfg of SCATTER_CATEGORIES) {
      const list = generateSeededScatter(cfg);
      for (const it of list) {
        expect(isFlatPad(it.x, it.z), `${cfg.id} landed on flat pad at (${it.x},${it.z})`).toBe(false);
        const surf = getSurface(it.x, it.z);
        expect(['road', 'water', 'path', 'sand']).not.toContain(surf);
        expect(getTrailDirt(it.x, it.z), `${cfg.id} landed on trail at (${it.x},${it.z})`).toBeLessThanOrEqual(0.05);

        const distLighthouse = Math.hypot(
          it.x - WEST_HILL_LIGHTHOUSE_POS[0],
          it.z - WEST_HILL_LIGHTHOUSE_POS[1]
        );
        expect(distLighthouse, `${cfg.id} violated 10-unit lighthouse grass cap`).toBeGreaterThanOrEqual(10);

        for (const lm of WORLD_LANDMARKS) {
          const minClear = Math.max(lm.halfExtents[0], lm.halfExtents[1]) + 3.0;
          const d = Math.hypot(it.x - lm.x, it.z - lm.z);
          expect(d, `${cfg.id} too close to ${lm.id}`).toBeGreaterThanOrEqual(minClear);
        }
      }
    }
  });

  it('keeps trees & bushes upright (0 deg) and clamps rock/stump slope tilt to <= 20 deg', () => {
    const up = new THREE.Vector3(0, 1, 0);
    const v = new THREE.Vector3();
    const q = new THREE.Quaternion();

    for (const cfg of SCATTER_CATEGORIES) {
      const list = generateSeededScatter(cfg);
      for (const it of list) {
        q.set(it.tiltQuat[0], it.tiltQuat[1], it.tiltQuat[2], it.tiltQuat[3]);
        v.copy(up).applyQuaternion(q);
        const angleDeg = Math.acos(Math.max(-1, Math.min(1, v.y))) * (180 / Math.PI);

        if (cfg.tiltToSlope) {
          expect(angleDeg).toBeLessThanOrEqual(MAX_PROP_TILT_DEG + 0.1);
        } else {
          expect(angleDeg).toBeCloseTo(0, 3);
        }
      }
    }
  });

  it('culls grass clumps strictly within the 40-unit camera ring', () => {
    const grassCfg = SCATTER_CATEGORIES.find((c) => c.id === 'grass')!;
    const allGrass = generateSeededScatter(grassCfg);
    const camX = -95;
    const camZ = -25;
    const near = filterInstancesWithinRadius(allGrass, camX, camZ, GRASS_CULL_RADIUS_FT);

    expect(near.length).toBeLessThan(allGrass.length);
    for (const it of near) {
      expect(Math.hypot(it.x - camX, it.z - camZ)).toBeLessThanOrEqual(GRASS_CULL_RADIUS_FT + 0.001);
    }
  });

  it('references only seasonal model files that exist on disk under public/', async () => {
    const fsMod = 'node:fs';
    const pathMod = 'node:path';
    const fs = await import(/* @vite-ignore */ fsMod);
    const path = await import(/* @vite-ignore */ pathMod);

    const cwd = (globalThis as unknown as { process: { cwd: () => string } }).process.cwd();
    for (const cfg of SCATTER_CATEGORIES) {
      for (const url of Object.values(cfg.modelBySeason)) {
        const full = path.join(cwd, 'public', url.replace(/^\//, ''));
        expect(fs.existsSync(full), `Missing scatter model: ${url}`).toBe(true);
      }
    }
  });
});
