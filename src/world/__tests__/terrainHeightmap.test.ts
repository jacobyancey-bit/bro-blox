import { describe, expect, it } from 'vitest';
import { decodePng, encodePng16Gray } from '../heightmapPng';
import { codesToHeights, heightsToCodes, MAPLE_CREEK_META, padCode } from '../heightmapFormat';
import {
  BASE_GROUND_Y,
  bakeSculptHeights,
  COVE_WATER_Y,
  CREEK_WATER_Y,
  FLAT_PADS,
  getCreekCenterZ,
  getGroundHeight,
  getTerrainSource,
  TERRAIN_HALF,
  TERRAIN_RES,
  TERRAIN_SIZE,
} from '../terrain';
import { installShippedHeightmap, loadNodeFs, nodeEnv } from '../../testing/nodeTestFs';

/**
 * The heightmap pipeline (spec "Heightmap pipeline"). `UPDATE_TERRAIN=1 npx vitest run
 * terrainHeightmap` re-bakes public/terrain/maple_creek_height.png and maple_creek.json from
 * the sculpt in terrain.ts; a normal run checks the shipped files decode and still match it.
 */
describe('Heightmap PNG pipeline (terrain step 3)', () => {
  it('round-trips 16-bit greyscale losslessly with every row filter', async () => {
    const w = 37;
    const h = 23;
    const values = new Uint16Array(w * h);
    for (let i = 0; i < values.length; i++) values[i] = (i * 2654435761) % 65536;
    for (const f of [undefined, 0, 1, 2, 3, 4] as const) {
      const png = await encodePng16Gray(w, h, values, f);
      const back = await decodePng(png);
      expect([back.width, back.height, back.bitDepth, back.colorType]).toEqual([w, h, 16, 0]);
      expect(Array.from(back.values)).toEqual(Array.from(values));
    }
  });

  it('decodes pads to exactly the pad height (no quantisation offset)', () => {
    const codes = heightsToCodes(new Float32Array([BASE_GROUND_Y, BASE_GROUND_Y + 10, COVE_WATER_Y - 1.5]), MAPLE_CREEK_META);
    expect(codes[0]).toBe(padCode(MAPLE_CREEK_META));
    const back = codesToHeights(codes, MAPLE_CREEK_META);
    expect(back[0]).toBe(Math.fround(BASE_GROUND_Y));
    expect(Math.abs(back[1] - (BASE_GROUND_Y + 10))).toBeLessThan(0.001);
  });

  it('bakes the sculpt when UPDATE_TERRAIN=1', async () => {
    if (nodeEnv('UPDATE_TERRAIN') !== '1') return;
    const { fs, path, root } = await loadNodeFs();
    const dir = path.join(root, 'public', 'terrain');
    fs.mkdirSync(dir, { recursive: true });
    const codes = heightsToCodes(bakeSculptHeights(), MAPLE_CREEK_META);
    fs.writeFileSync(path.join(dir, 'maple_creek_height.png'), await encodePng16Gray(TERRAIN_RES, TERRAIN_RES, codes));
    fs.writeFileSync(path.join(dir, 'maple_creek.json'), `${JSON.stringify(MAPLE_CREEK_META, null, 2)}\n`);
  });

  it('ships a 513 × 513 16-bit heightmap with the spec JSON, matching the sculpt', async () => {
    const { fs, path, root } = await loadNodeFs();
    const meta = JSON.parse(fs.readFileSync(path.join(root, 'public', 'terrain', 'maple_creek.json'), 'utf8'));
    expect(meta).toEqual({ size: 3200, heightScale: 200, minHeight: -12, origin: [0, 0] });

    await installShippedHeightmap();
    expect(getTerrainSource()).toBe('heightmap');

    const png = await decodePng(fs.readFileSync(path.join(root, 'public', 'terrain', 'maple_creek_height.png')));
    expect([png.width, png.height, png.bitDepth]).toEqual([1025, 1025, 16]);
    const shipped = codesToHeights(png.values, meta);
    const sculpt = bakeSculptHeights();
    let maxDiff = 0;
    for (let i = 0; i < sculpt.length; i++) maxDiff = Math.max(maxDiff, Math.abs(shipped[i] - sculpt[i]));
    expect(maxDiff, 'heightmap is stale: run UPDATE_TERRAIN=1 npx vitest run terrainHeightmap').toBeLessThan(0.004);
  });

  it('keeps every pad exactly flat and carves the spec water depths', async () => {
    await installShippedHeightmap();
    const pad = Math.fround(BASE_GROUND_Y);
    for (const [name, p] of Object.entries(FLAT_PADS)) {
      for (let x = p.minX; x <= p.maxX; x += 1.5) {
        for (let z = p.minZ; z <= p.maxZ; z += 1.5) {
          const y = getGroundHeight(x, z);
          if (y !== pad) expect.fail(`${name} pad not flat at (${x}, ${z}): ${y}`);
        }
      }
    }
    // Creek: -2 bed under the -1.2 water line; cove basin -5 under -1.5 (pad-relative)
    expect(getGroundHeight(0, getCreekCenterZ(0))).toBeCloseTo(BASE_GROUND_Y - 2, 1);
    expect(getGroundHeight(-420, -420)).toBeCloseTo(BASE_GROUND_Y - 5, 1);
    expect(CREEK_WATER_Y).toBeCloseTo(BASE_GROUND_Y - 1.2, 6);
    expect(COVE_WATER_Y).toBeCloseTo(BASE_GROUND_Y - 1.5, 6);
    // Channel width at the water line is 8-12 units
    let wet = 0;
    for (let dz = -12; dz <= 12; dz += 0.1) if (getGroundHeight(0, getCreekCenterZ(0) + dz) < CREEK_WATER_Y) wet += 0.1;
    expect(wet).toBeGreaterThanOrEqual(8);
    expect(wet).toBeLessThanOrEqual(12);
    // Heights stay inside MAPLE_CREEK_META's -12..188 range (pad-relative) across the whole 3,200 ft map
    for (let i = 0; i < 400; i++) {
      const x = -TERRAIN_HALF + ((i * 37) % 400) * (TERRAIN_SIZE / 400);
      const z = -TERRAIN_HALF + ((i * 91) % 400) * (TERRAIN_SIZE / 400);
      const h = getGroundHeight(x, z) - BASE_GROUND_Y;
      expect(h).toBeGreaterThanOrEqual(-12);
      expect(h).toBeLessThanOrEqual(188);
    }
  });
});
