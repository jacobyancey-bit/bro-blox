import { describe, it, expect } from 'vitest';
import { DECOR_PACKS } from '../../data/decorPacks';
import { FURNITURE_RULES, getFurnitureRule } from '../../data/furnitureRules';
import { FURNITURE_INTERACTIONS } from '../../data/interactions';
import { SHOWCASE_BLUEPRINTS } from '../../data/blueprints';
import { NATURE_GLTF_MAP, PACK_OBJ_MTL_MAP } from '../../components/canvas/FurnitureGeometry';
import { computePackModelScale } from '../modelScale';
import { evaluateFurniturePlacement } from '../furniturePlacement';
import { FurnitureType } from '../../types/architecture';
import {
  findCatalogEntryForPublicPath,
  PUBLIC_ASSET_CATALOG,
  TERRAIN_ASSET_CATALOG,
  TERRAIN_DOWNLOAD_BUDGET_BYTES,
  TERRAIN_PROP_TRIANGLE_BUDGET,
} from '../../data/assetCatalog';

interface NodeFs {
  existsSync: (p: string) => boolean;
  readFileSync: { (p: string): Uint8Array; (p: string, enc: string): string };
  readdirSync: (p: string, opts: { withFileTypes: true }) => Array<{ name: string; isDirectory: () => boolean }>;
  statSync: (p: string) => { size: number; isDirectory: () => boolean };
}
interface NodePath {
  resolve: (...parts: string[]) => string;
  join: (...parts: string[]) => string;
  relative: (from: string, to: string) => string;
}

async function loadNode(): Promise<{ fs: NodeFs; path: NodePath; root: string }> {
  const fsMod = 'node:fs';
  const pathMod = 'node:path';
  const fs = (await import(/* @vite-ignore */ fsMod)) as NodeFs;
  const path = (await import(/* @vite-ignore */ pathMod)) as NodePath;
  const root = (globalThis as unknown as { process?: { cwd: () => string } }).process?.cwd() ?? '.';
  return { fs, path, root };
}

function listFiles(fs: NodeFs, path: NodePath, dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? listFiles(fs, path, full) : [full];
  });
}

/** Triangle count from a GLB's own JSON chunk (indices / 3, or positions / 3 if unindexed). */
function glbTriangles(bytes: Uint8Array): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const jsonLen = view.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLen))) as {
    meshes: Array<{ primitives: Array<{ indices?: number; attributes: { POSITION: number } }> }>;
    accessors: Array<{ count: number }>;
  };
  let tris = 0;
  for (const m of json.meshes) {
    for (const p of m.primitives) {
      tris += Math.floor(json.accessors[p.indices ?? p.attributes.POSITION].count / 3);
    }
  }
  return tris;
}

describe('Terrain asset catalog: licences, credits, formats and budgets', () => {
  it('every catalog entry is CC0, credited with an author and an https source, and exists on disk', async () => {
    const { fs, path, root } = await loadNode();
    const ids = new Set<string>();
    for (const a of TERRAIN_ASSET_CATALOG) {
      expect(ids.has(a.id), `duplicate catalog id ${a.id}`).toBe(false);
      ids.add(a.id);
      expect(a.licence).toBe('CC0-1.0');
      expect(a.name.trim().length, `${a.id} name`).toBeGreaterThan(0);
      expect(a.author.trim().length, `${a.id} author`).toBeGreaterThan(0);
      expect(a.sourceUrl, `${a.id} sourceUrl`).toMatch(/^https:\/\//);
      if (a.originalUrl) expect(a.originalUrl).toMatch(/^https:\/\//);
      expect(fs.existsSync(path.join(root, 'public', a.path)), `${a.id}: public/${a.path} is missing`).toBe(true);
    }
  });

  it('every file in public/models/terrain and public/terrain/textures has a catalog entry', async () => {
    const { fs, path, root } = await loadNode();
    const publicDir = path.join(root, 'public');
    const catalogued = new Set(TERRAIN_ASSET_CATALOG.map((a) => a.path));
    const files = [
      ...listFiles(fs, path, path.join(publicDir, 'models', 'terrain')),
      ...listFiles(fs, path, path.join(publicDir, 'terrain', 'textures')),
    ].map((f) => path.relative(publicDir, f).replace(/\\/g, '/'));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      expect(catalogued.has(f), `public/${f} is not in TERRAIN_ASSET_CATALOG`).toBe(true);
    }
  });

  it('every catalog entry is listed in CREDITS.md by name and source link', async () => {
    const { fs, path, root } = await loadNode();
    const credits = fs.readFileSync(path.join(root, 'CREDITS.md'), 'utf8');
    for (const a of TERRAIN_ASSET_CATALOG) {
      expect(credits.includes(a.name), `CREDITS.md is missing "${a.name}"`).toBe(true);
      expect(credits.includes(a.sourceUrl), `CREDITS.md is missing the source link for "${a.name}"`).toBe(true);
    }
  });

  it('textures are real KTX2 files, skies are Radiance HDR, models are GLB within the triangle budget', async () => {
    const { fs, path, root } = await loadNode();
    const KTX2_MAGIC = [0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a];
    for (const a of TERRAIN_ASSET_CATALOG) {
      if (a.kind === 'pack') continue;
      const bytes = fs.readFileSync(path.join(root, 'public', a.path));
      if (a.kind === 'texture') {
        expect(a.path.endsWith('.ktx2'), `${a.id} must be .ktx2`).toBe(true);
        expect(Array.from(bytes.subarray(0, 12)), `${a.id} is not a KTX2 file`).toEqual(KTX2_MAGIC);
      } else if (a.kind === 'hdri') {
        expect(new TextDecoder().decode(bytes.subarray(0, 10)), `${a.id} is not Radiance HDR`).toBe('#?RADIANCE');
      } else if (a.kind === 'model') {
        expect(new TextDecoder().decode(bytes.subarray(0, 4)), `${a.id} is not a GLB`).toBe('glTF');
        const tris = glbTriangles(bytes);
        expect(tris, `${a.id} catalog triangle count`).toBe(a.triangles);
        expect(tris, `${a.id} exceeds the per-prop triangle budget`).toBeLessThanOrEqual(TERRAIN_PROP_TRIANGLE_BUDGET);
      }
    }
  });

  it('keeps the new terrain download (textures, skies, props) under 15 MB', async () => {
    const { fs, path, root } = await loadNode();
    const total = TERRAIN_ASSET_CATALOG.filter((a) => a.kind !== 'pack').reduce(
      (sum, a) => sum + fs.statSync(path.join(root, 'public', a.path)).size,
      0
    );
    expect(total).toBeLessThanOrEqual(TERRAIN_DOWNLOAD_BUDGET_BYTES);
  });
});

describe('Full public/ asset catalog guardrails (Phase 1)', () => {
  const ALLOWED_LICENCES = new Set(['CC0-1.0', 'Royalty-Free-Sonniss', 'Project-Original', 'Public-Domain-US-Gov', 'ODbL-1.0']);

  it('every file under public/ is covered by PUBLIC_ASSET_CATALOG with a verified licence', async () => {
    const { fs, path, root } = await loadNode();
    const publicDir = path.join(root, 'public');
    const allFiles = listFiles(fs, path, publicDir).map((f) =>
      path.relative(publicDir, f).replace(/\\/g, '/')
    );
    expect(allFiles.length).toBeGreaterThan(100);
    for (const rel of allFiles) {
      const entry = findCatalogEntryForPublicPath(rel);
      expect(entry, `public/${rel} has no entry in PUBLIC_ASSET_CATALOG`).toBeDefined();
      expect(ALLOWED_LICENCES.has(entry!.licence), `invalid licence on ${entry!.id}`).toBe(true);
    }
  });

  it('every asset URL referenced in src/ maps to a catalog entry', async () => {
    const { fs, path, root } = await loadNode();
    const srcDir = path.join(root, 'src');
    const srcFiles = listFiles(fs, path, srcDir).filter(
      (f) => (f.endsWith('.ts') || f.endsWith('.tsx')) && !f.includes('__tests__')
    );
    const urlRx = /['"`](\/(?:packs|audio|textures|models|terrain)\/[^'"`${}\s]+)['"`]/g;
    const foundUrls = new Set<string>();
    for (const f of srcFiles) {
      const text = fs.readFileSync(f, 'utf8');
      let m: RegExpExecArray | null;
      while ((m = urlRx.exec(text)) !== null) {
        foundUrls.add(m[1]);
      }
    }
    expect(foundUrls.size).toBeGreaterThan(20);
    for (const url of foundUrls) {
      const entry = findCatalogEntryForPublicPath(url);
      expect(entry, `src/ asset URL "${url}" is not in PUBLIC_ASSET_CATALOG`).toBeDefined();
    }
  });

  it('every third-party entry in PUBLIC_ASSET_CATALOG is credited in CREDITS.md by name and sourceUrl', async () => {
    const { fs, path, root } = await loadNode();
    const credits = fs.readFileSync(path.join(root, 'CREDITS.md'), 'utf8');
    for (const a of PUBLIC_ASSET_CATALOG) {
      if (a.licence === 'Project-Original') continue;
      expect(a.sourceUrl, `${a.id} sourceUrl`).toMatch(/^https:\/\//);
      expect(credits.includes(a.name), `CREDITS.md is missing "${a.name}"`).toBe(true);
      expect(credits.includes(a.sourceUrl), `CREDITS.md is missing sourceUrl for "${a.name}"`).toBe(true);
    }
  });
});

/**
 * Systemic Automated Catalog Audit:
 * Verifies EVERY item across all 10 Decorate packs (110+ assets) in ~30ms so we catch
 * missing metadata, broken mounts, indoor/outdoor leaks, or bad interaction specs at once
 * instead of testing one object at a time in the browser!
 */
describe('Systemic Asset Catalog & Placement Invariants (All 10 Packs)', () => {
  const allItems = DECOR_PACKS.flatMap((p) => p.items);
  const emptyHouse = {
    ...SHOWCASE_BLUEPRINTS[0],
    furniture: [
      {
        id: 'audit-dining',
        type: 'dining' as const,
        position: [0, 0, 0] as [number, number, number],
        rotationY: 0,
        color: '#b08968',
      },
    ],
  };

  it('every Decorate pack item has explicit furnitureRules metadata with positive dimensions', () => {
    expect(allItems.length).toBeGreaterThanOrEqual(105);
    for (const item of allItems) {
      const rule = FURNITURE_RULES[item.type];
      expect(rule, `Missing FURNITURE_RULES entry for "${item.type}"`).toBeDefined();
      expect(rule!.footprint[0]).toBeGreaterThan(0);
      expect(rule!.footprint[1]).toBeGreaterThan(0);
      expect(rule!.footprint[2]).toBeGreaterThan(0);
    }
  });

  it('every outdoor-only item is refused indoors and accepted on the open lawn', () => {
    for (const item of allItems) {
      const rule = getFurnitureRule(item.type);
      if (rule.zone !== 'outdoor') continue;
      const indoor = evaluateFurniturePlacement({
        type: item.type,
        rawX: -4,
        rawZ: -2,
        rotationY: 0,
        blueprint: emptyHouse,
      });
      expect(indoor.valid, `Outdoor item "${item.type}" was allowed indoors!`).toBe(false);

      const lawn = evaluateFurniturePlacement({
        type: item.type,
        rawX: -22,
        rawZ: 0,
        rotationY: 0,
        blueprint: emptyHouse,
      });
      expect(lawn.valid, `Outdoor item "${item.type}" failed on open lawn: ${lawn.reason}`).toBe(true);
    }
  });

  it('every wall-mounted item snaps cleanly to a wall above floor level (y > 0.5)', () => {
    for (const item of allItems) {
      const rule = getFurnitureRule(item.type);
      if (rule.mount !== 'wall') continue;
      const res = evaluateFurniturePlacement({
        type: item.type,
        rawX: -5,
        rawZ: -7.5,
        rotationY: 0,
        blueprint: emptyHouse,
      });
      expect(res.valid, `Wall item "${item.type}" failed to mount: ${res.reason}`).toBe(true);
      expect(res.position[1]).toBeGreaterThan(0.5);
      expect(res.snappedWallLabel).toBeTruthy();
    }
  });

  it('every surface-mounted item sits on the dining table topHeight and refuses bare floor', () => {
    for (const item of allItems) {
      const rule = getFurnitureRule(item.type);
      if (rule.mount !== 'surface') continue;
      const onTable = evaluateFurniturePlacement({
        type: item.type,
        rawX: 0,
        rawZ: 0,
        rotationY: 0,
        blueprint: emptyHouse,
      });
      expect(onTable.valid, `Surface item "${item.type}" failed on dining table: ${onTable.reason}`).toBe(true);
      expect(onTable.position[1]).toBeCloseTo(getFurnitureRule('dining').topHeight!, 2);

      const onFloor = evaluateFurniturePlacement({
        type: item.type,
        rawX: -7,
        rawZ: -5,
        rotationY: 0,
        blueprint: emptyHouse,
      });
      expect(onFloor.valid, `Surface item "${item.type}" was allowed on bare floor!`).toBe(false);
    }
  });

  it('every registered interaction spec has valid actions arrays and non-NaN seat/bed coordinates', () => {
    for (const [key, def] of Object.entries(FURNITURE_INTERACTIONS)) {
      expect(Array.isArray(def.actions), `Interaction "${key}" missing actions array`).toBe(true);
      if (def.seats) {
        for (const s of def.seats) {
          expect(Number.isFinite(s.x) && Number.isFinite(s.y) && Number.isFinite(s.z)).toBe(true);
        }
      }
      if (def.bed) {
        expect(Number.isFinite(def.bed.y)).toBe(true);
      }
    }
  });

  it('every OBJ/GLB pack model keeps its exact target height (no squashed tables/floating food!) and stays within maxFootprintFt', async () => {
    const { fs, path, root } = await loadNode();
    const publicDir = path.resolve(root, 'public');
    let checkedCount = 0;
    for (const [typeKey, spec] of Object.entries(PACK_OBJ_MTL_MAP)) {
      if (!spec) continue;
      const glbPath = path.join(publicDir, spec.basePath.replace(/^\//, ''), `${spec.file}.glb`);
      const objPath = path.join(publicDir, spec.basePath.replace(/^\//, ''), `${spec.file}.obj`);
      expect(fs.existsSync(glbPath), `Missing compressed .glb for ${typeKey}: ${glbPath}`).toBe(true);
      checkedCount++;

      let minX = Infinity, maxX = -Infinity;
      let minY = Infinity, maxY = -Infinity;
      let minZ = Infinity, maxZ = -Infinity;

      if (fs.existsSync(glbPath)) {
        const buf = fs.readFileSync(glbPath);
        const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
        const jsonLen = view.getUint32(12, true);
        const gltf = JSON.parse(new TextDecoder().decode(buf.subarray(20, 20 + jsonLen))) as {
          meshes?: Array<{ primitives?: Array<{ attributes?: { POSITION?: number } }> }>;
          accessors?: Array<{ min?: [number, number, number]; max?: [number, number, number] }>;
        };
        for (const m of gltf.meshes ?? []) {
          for (const p of m.primitives ?? []) {
            const posIdx = p.attributes?.POSITION;
            if (posIdx === undefined) continue;
            const acc = gltf.accessors?.[posIdx];
            if (!acc?.min || !acc?.max) continue;
            minX = Math.min(minX, acc.min[0]); maxX = Math.max(maxX, acc.max[0]);
            minY = Math.min(minY, acc.min[1]); maxY = Math.max(maxY, acc.max[1]);
            minZ = Math.min(minZ, acc.min[2]); maxZ = Math.max(maxZ, acc.max[2]);
          }
        }
      } else if (fs.existsSync(objPath)) {
        const text = fs.readFileSync(objPath, 'utf8');
        for (const line of text.split(/\r?\n/)) {
          if (!line.startsWith('v ')) continue;
          const parts = line.trim().split(/\s+/);
          const vx = Number(parts[1]);
          const vy = Number(parts[2]);
          const vz = Number(parts[3]);
          if (vx < minX) minX = vx;
          if (vx > maxX) maxX = vx;
          if (vy < minY) minY = vy;
          if (vy > maxY) maxY = vy;
          if (vz < minZ) minZ = vz;
          if (vz > maxZ) maxZ = vz;
        }
      }

      const rawSize = { x: maxX - minX, y: maxY - minY, z: maxZ - minZ };
      const { finalSize } = computePackModelScale(rawSize, spec.heightFt, spec.maxFootprintFt);

      // 1. Rendered height must match target heightFt (never squashed by horizontal clamp!)
      expect(Math.abs(finalSize.y - spec.heightFt), `${typeKey} height squashed`).toBeLessThan(0.05);

      // 2. If maxFootprintFt is set, horizontal size must stay within it
      if (spec.maxFootprintFt) {
        expect(
          Math.max(finalSize.x, finalSize.z),
          `${typeKey} exceeded maxFootprintFt`
        ).toBeLessThanOrEqual(spec.maxFootprintFt + 0.05);
      }

      // 3. For tabletop surface hosts (dining, table, counter, dresser), rendered height must support topHeight (no floating food!)
      const rule = getFurnitureRule(typeKey as FurnitureType);
      if (rule.topHeight) {
        expect(
          finalSize.y,
          `${typeKey} rendered height (${finalSize.y.toFixed(2)}') is below topHeight (${rule.topHeight}')!`
        ).toBeGreaterThanOrEqual(rule.topHeight - 0.1);
      }
    }
    expect(checkedCount).toBeGreaterThan(20);
  });

  it('audits every FurnitureType for 3D model resolution (manifest + PACK_OBJ_MTL_MAP + NATURE_GLTF_MAP) and verifies files exist', async () => {
    const { fs, path, root } = await loadNode();
    const publicDir = path.join(root, 'public');
    const typesSrc = fs.readFileSync(path.join(root, 'src/types/architecture.ts'), 'utf8');
    const match = typesSrc.match(/export type FurnitureType\s*=([\s\S]*?);/);
    expect(match).toBeTruthy();
    const allTypes = [...match![1].matchAll(/'([a-z0-9_]+)'/g)].map((m) => m[1]) as FurnitureType[];
    expect(allTypes.length).toBeGreaterThan(100);

    const manifestPath = path.join(publicDir, 'models/manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
      overrides?: Record<string, { url: string }>;
    };
    const overrides = manifest.overrides ?? {};

    const resolved: Array<{ type: string; source: 'manifest' | 'obj' | 'gltf'; asset: string }> = [];
    const codeOnly: string[] = [];

    for (const t of allTypes) {
      if (overrides[t]?.url) {
        const rel = overrides[t].url.replace(/^\//, '');
        expect(fs.existsSync(path.join(publicDir, rel)), `Missing manifest asset for ${t}: ${rel}`).toBe(true);
        resolved.push({ type: t, source: 'manifest', asset: overrides[t].url });
      } else if (PACK_OBJ_MTL_MAP[t]) {
        const spec = PACK_OBJ_MTL_MAP[t]!;
        const glbRel = `${spec.basePath.replace(/^\//, '')}/${spec.file}.glb`;
        expect(fs.existsSync(path.join(publicDir, glbRel)), `Missing compressed GLB for ${t}: ${glbRel}`).toBe(true);
        resolved.push({ type: t, source: 'obj', asset: `/${glbRel}` });
      } else if (NATURE_GLTF_MAP[t]) {
        const rel = NATURE_GLTF_MAP[t]!.url.replace(/^\//, '');
        expect(fs.existsSync(path.join(publicDir, rel)), `Missing GLTF for ${t}: ${rel}`).toBe(true);
        resolved.push({ type: t, source: 'gltf', asset: NATURE_GLTF_MAP[t]!.url });
      } else {
        codeOnly.push(t);
      }
    }

    const pct = ((resolved.length / allTypes.length) * 100).toFixed(1);
    const bySource = {
      manifest: resolved.filter((r) => r.source === 'manifest').length,
      obj: resolved.filter((r) => r.source === 'obj').length,
      gltf: resolved.filter((r) => r.source === 'gltf').length,
    };
    console.log(
      `[Furniture Model Coverage] ${resolved.length}/${allTypes.length} (${pct}%) — ` +
        `manifest: ${bySource.manifest}, PACK_OBJ_MTL_MAP: ${bySource.obj}, NATURE_GLTF_MAP: ${bySource.gltf} | ` +
        `code-only (${codeOnly.length}): ${codeOnly.join(', ')}`
    );

    expect(resolved.length / allTypes.length).toBeGreaterThanOrEqual(0.85);
  });
});
