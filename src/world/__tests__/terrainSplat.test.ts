import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { decodePng, encodePngRgba8 } from '../heightmapPng';
import { splatPngToRgba } from '../heightmapFormat';
import {
  bakeSplatMap,
  FLAT_PADS,
  getGroundNormal,
  getSplatSource,
  getSplatWeights,
  getSurface,
  getTrailCenterline,
  getTrailDirt,
  isRoadPoint,
  LOOKOUT_RIDGE_POS,
  ROCK_FULL_DEG,
  ROCK_NONE_DEG,
  rockRuleAt,
  sampleTrail,
  TRAIL_END_FADE,
  TRAIL_WIDTH_VARIATION,
  trailHalfWidthAt,
  TRAILS,
  WEST_HILL_LIGHTHOUSE_POS,
  WEST_HILL_ROCK_OFFSET_DEG,
  TERRAIN_HALF,
  TERRAIN_RES,
  TERRAIN_SIZE,
} from '../terrain';
import { installShippedHeightmap, loadNodeFs, nodeEnv } from '../../testing/nodeTestFs';
import { TOWN_LAYOUT } from '../../data/townLayout';

/**
 * The splat map (spec "Splat map": 513 × 513 RGBA, R grass, G dirt/path, B rock, A sand, rock
 * painted on slopes over 35°). `UPDATE_TERRAIN=1 npx vitest run terrainSplat` re-bakes
 * public/terrain/maple_creek_splat.png from the shipped heightmap; a normal run checks it is current.
 */
const SPLAT_FILE = ['public', 'terrain', 'maple_creek_splat.png'];

function slopeDeg(x: number, z: number): number {
  const n = getGroundNormal(x, z, new THREE.Vector3());
  return (Math.acos(Math.min(1, n.y)) * 180) / Math.PI;
}

/** World (x, z) of every texel, every `stride` texels */
function* texels(stride: number): Generator<[number, number]> {
  for (let iz = 0; iz < TERRAIN_RES; iz += stride) {
    for (let ix = 0; ix < TERRAIN_RES; ix += stride) {
      yield [-TERRAIN_HALF + (ix / (TERRAIN_RES - 1)) * TERRAIN_SIZE, -TERRAIN_HALF + (iz / (TERRAIN_RES - 1)) * TERRAIN_SIZE];
    }
  }
}

describe('Splat map (terrain step 4)', () => {
  it('round-trips 8-bit RGBA losslessly with every row filter, alpha kept separate', async () => {
    const w = 29;
    const h = 17;
    const rgba = new Uint8Array(w * h * 4);
    for (let i = 0; i < rgba.length; i++) rgba[i] = (i * 2654435761) % 256;
    for (let i = 3; i < rgba.length; i += 16) rgba[i] = 0; // fully transparent texels keep their RGB
    for (const f of [undefined, 0, 1, 2, 3, 4] as const) {
      const back = await decodePng(await encodePngRgba8(w, h, rgba, f));
      expect([back.width, back.height, back.bitDepth, back.colorType, back.channels]).toEqual([w, h, 8, 6, 4]);
      expect(Array.from(back.samples)).toEqual(Array.from(rgba));
    }
  });

  it('bakes the splat map from the shipped heightmap when UPDATE_TERRAIN=1', async () => {
    if (nodeEnv('UPDATE_TERRAIN') !== '1') return;
    await installShippedHeightmap(false);
    const { fs, path, root } = await loadNodeFs();
    fs.writeFileSync(path.join(root, ...SPLAT_FILE), await encodePngRgba8(TERRAIN_RES, TERRAIN_RES, bakeSplatMap()));
  });

  it('ships a 1025 × 1025 RGBA splat map that matches the heightmap it was baked from', async () => {
    const { fs, path, root } = await loadNodeFs();
    const png = await decodePng(fs.readFileSync(path.join(root, ...SPLAT_FILE)));
    const shipped = splatPngToRgba(png);

    await installShippedHeightmap(false);
    const fresh = bakeSplatMap();
    let maxDiff = 0;
    for (let i = 0; i < fresh.length; i++) maxDiff = Math.max(maxDiff, Math.abs(fresh[i] - shipped[i]));
    expect(maxDiff, 'splat map is stale: run UPDATE_TERRAIN=1 npx vitest run terrainSplat').toBeLessThanOrEqual(1);

    for (let i = 0; i < shipped.length; i += 4) {
      expect(shipped[i] + shipped[i + 1] + shipped[i + 2] + shipped[i + 3]).toBe(255);
    }
  }, 15000);

  it('paints rock over 35° (42° on West Hill, grass cap on top) and none on gentle ground, off the trails', async () => {
    await installShippedHeightmap();
    expect(getSplatSource()).toBe('png');
    let steep = 0;
    let gentle = 0;
    let westHillSpared = 0;
    for (const [x, z] of texels(2)) {
      if (getTrailDirt(x, z) > 0.05) continue; // trails stay paths where they cross steep ground
      const rule = rockRuleAt(x, z);
      const s = slopeDeg(x, z);
      const w = getSplatWeights(x, z);
      const at = `(${x.toFixed(1)}, ${z.toFixed(1)}), slope ${s.toFixed(1)}°`;
      if (s > rule.fullDeg + 1 && rule.cap > 0.99) {
        steep++;
        expect(w.rock, `rock at ${at}`).toBeGreaterThan(0.5);
      } else if (s < rule.noneDeg - 1 || rule.cap < 0.01) {
        gentle++;
        expect(w.rock, `no rock at ${at}`).toBeLessThan(0.05);
        if (s > ROCK_FULL_DEG + 1) westHillSpared++;
      }
    }
    expect(steep, 'the hills keep some cliff faces').toBeGreaterThan(50);
    expect(gentle).toBeGreaterThan(10000);
    expect(westHillSpared, 'West Hill slopes between 40° and 42°, and the cap, stay grass').toBeGreaterThan(20);
  });

  it('greens West Hill: rock only above ~42°, none within 10 units of the lighthouse', async () => {
    await installShippedHeightmap();
    const [lx, lz] = WEST_HILL_LIGHTHOUSE_POS;
    expect(rockRuleAt(lx + 20, lz).noneDeg).toBeCloseTo(ROCK_NONE_DEG + WEST_HILL_ROCK_OFFSET_DEG, 5);
    expect(rockRuleAt(0, -80).noneDeg).toBe(ROCK_NONE_DEG); // Lookout Ridge keeps 35°
    for (let a = 0; a < 360; a += 15) {
      for (const r of [6, 8, 10]) {
        const x = lx + Math.cos((a * Math.PI) / 180) * r;
        const z = lz + Math.sin((a * Math.PI) / 180) * r;
        expect(getSplatWeights(x, z).rock, `grass cap at r ${r}, ${a}°`).toBeLessThan(0.05);
      }
    }
  });

  it('draws trails as curves that vary ±20% in width and fade into grass over 4 units at each end', async () => {
    await installShippedHeightmap();
    TRAILS.forEach((def, i) => {
      const line = getTrailCenterline(i);
      const first = line[0];
      const last = line[line.length - 1];
      const length = last.s;
      // Not ruler-straight: the centre line strays well off the chord between its ends
      const cx = last.x - first.x;
      const cz = last.z - first.z;
      const chord = Math.hypot(cx, cz);
      const maxOff = Math.max(...line.map((p) => Math.abs((p.x - first.x) * cz - (p.z - first.z) * cx) / chord));
      expect(maxOff, `${def.id} bends`).toBeGreaterThan(4);

      let minW = Infinity;
      let maxW = 0;
      for (let s = 0; s <= length; s += 0.5) {
        const w = trailHalfWidthAt(i, s);
        minW = Math.min(minW, w);
        maxW = Math.max(maxW, w);
      }
      expect(minW / def.halfWidth).toBeGreaterThanOrEqual(1 - TRAIL_WIDTH_VARIATION - 1e-9);
      expect(maxW / def.halfWidth).toBeLessThanOrEqual(1 + TRAIL_WIDTH_VARIATION + 1e-9);
      expect((maxW - minW) / def.halfWidth, `${def.id} width varies`).toBeGreaterThan(0.25);

      // Ends: no dirt at the very end point, half at ~2 units, full by 4 (unless a clearing takes over)
      const at = (s: number) => line.reduce((b, p) => (Math.abs(p.s - s) < Math.abs(b.s - s) ? p : b));
      const mid = at(length / 2);
      expect(sampleTrail(mid.x, mid.z)!.dirt).toBeGreaterThan(0.99);
      expect(getTrailDirt(first.x, first.z)).toBeLessThan(0.01);
      expect(getTrailDirt(at(2).x, at(2).z)).toBeGreaterThan(0.3);
      expect(getTrailDirt(at(2).x, at(2).z)).toBeLessThan(0.7);
      expect(getTrailDirt(at(TRAIL_END_FADE + 0.5).x, at(TRAIL_END_FADE + 0.5).z)).toBeGreaterThan(0.99);
      if (!def.endClearing) {
        expect(getTrailDirt(last.x, last.z)).toBeLessThan(0.01);
        expect(getTrailDirt(at(length - 2).x, at(length - 2).z)).toBeLessThan(0.7);
      }
    });
  });

  it('ends each trail at something: footbridge, flag clearing, Maple St, lighthouse plinth', () => {
    const ridge = getTrailCenterline(0);
    // Starts under the footbridge deck (x ±3.25, z −57..−39) and ends at the summit flag
    expect(Math.abs(ridge[0].x)).toBeLessThan(3.25);
    expect(ridge[0].z).toBeGreaterThan(-57);
    expect(Math.hypot(ridge[ridge.length - 1].x - LOOKOUT_RIDGE_POS[0], ridge[ridge.length - 1].z - LOOKOUT_RIDGE_POS[1])).toBeLessThan(0.01);
    // The flag clearing: full dirt at the flag, grass again 7 units out
    expect(getTrailDirt(LOOKOUT_RIDGE_POS[0], LOOKOUT_RIDGE_POS[1])).toBe(1);
    expect(getTrailDirt(LOOKOUT_RIDGE_POS[0] - 7.5, LOOKOUT_RIDGE_POS[1])).toBeLessThan(0.01);

    const west = getTrailCenterline(1);
    // Starts on the always-built starter Maple St (x −48..48, z 34..58) and is fully faded in
    // before the north sidewalk's inner edge (z 29.5)
    const st = TOWN_LAYOUT.MAPLE_ST;
    expect(Math.abs(west[0].x - st.starterCenterX)).toBeLessThan(st.starterLengthFt / 2);
    expect(west[0].z).toBeGreaterThan(st.northCurbZ);
    expect(isRoadPoint(west[0].x, west[0].z)).toBe(true);
    const sidewalkEdge = west.find((p) => p.z < TOWN_LAYOUT.SIDEWALK.innerEdgeZ)!;
    expect(sidewalkEdge.s).toBeGreaterThan(TRAIL_END_FADE);
    // Ends at the lighthouse, with the 4-unit fade inside the plinth (radius 5.2)
    const end = west[west.length - 1];
    expect(Math.hypot(end.x - WEST_HILL_LIGHTHOUSE_POS[0], end.z - WEST_HILL_LIGHTHOUSE_POS[1])).toBeLessThan(0.01);
    expect(TRAIL_END_FADE).toBeLessThan(5.2);
  });

  it('keeps pads grass off the trails, the trails dirt and the cove shore sand', async () => {
    await installShippedHeightmap();
    const town = FLAT_PADS.town;
    for (let x = town.minX + 4; x < town.maxX; x += 9) {
      for (let z = town.minZ + 4; z < town.maxZ; z += 9) {
        if (getTrailDirt(x, z) > 0) continue;
        expect(getSplatWeights(x, z).grass, `town pad grass at (${x}, ${z})`).toBeGreaterThan(0.95);
      }
    }
    TRAILS.forEach((def, i) => {
      const line = getTrailCenterline(i);
      const length = line[line.length - 1].s;
      for (const p of line) {
        if (p.s < TRAIL_END_FADE + 0.5 || p.s > length - TRAIL_END_FADE - 0.5) continue;
        if (isRoadPoint(p.x, p.z)) continue;
        expect(getSurface(p.x, p.z), `${def.id} at s ${p.s.toFixed(1)}`).toBe('path');
      }
    });
    expect(getSplatWeights(LOOKOUT_RIDGE_POS[0], LOOKOUT_RIDGE_POS[1]).dirt).toBeGreaterThan(0.4);
    // On the cove's sand ring, between the water ellipse (28 × 17) and the sand ellipse (31 × 19)
    expect(getSplatWeights(-62 + 29.5, -62).sand).toBeGreaterThan(0.4);
  });
});
