import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import fs from 'node:fs';
import path from 'node:path';
import {
  HAIR_FIT_RANGES,
  HAIR_MODELS,
  HAIR_MODEL_IDS,
  applyHairMaterial,
  createHairModelCache,
  formatHairFit,
  hairModelTransform,
  resolveHairFit,
} from '../hairModels';
import {
  DEFAULT_AVATAR_APPEARANCE,
  exportAvatarAppearance,
  importAvatarAppearance,
  randomAvatarAppearance,
  syncAvatarWithLegacyPatch,
  validateAvatarAppearance,
} from '../avatarAppearance';
import { findCatalogEntryForPublicPath } from '../../data/assetCatalog';

describe('3D hairstyle registry', () => {
  it('every model has a shipped, catalogued GLB', () => {
    for (const id of HAIR_MODEL_IDS) {
      if (id === 'none') continue;
      const def = HAIR_MODELS[id];
      expect(def.id).toBe(id);
      const rel = def.url.replace(/^\//, '');
      expect(fs.existsSync(path.join(process.cwd(), 'public', rel)), rel).toBe(true);
      expect(findCatalogEntryForPublicPath(rel)?.licence).toBe('CC0-1.0');
    }
  });

  it('default fits sit inside the tuning slider ranges', () => {
    for (const def of Object.values(HAIR_MODELS)) {
      for (const k of Object.keys(HAIR_FIT_RANGES) as (keyof typeof HAIR_FIT_RANGES)[]) {
        expect(def.fit[k]).toBeGreaterThanOrEqual(HAIR_FIT_RANGES[k].min);
        expect(def.fit[k]).toBeLessThanOrEqual(HAIR_FIT_RANGES[k].max);
      }
    }
  });
});

describe('hair fit math', () => {
  const def = HAIR_MODELS.mint_bob;

  it('maps a fit to a head-local transform', () => {
    const t = hairModelTransform({ scale: 1.5, stretchY: 0.8, offsetY: 0.6, offsetZ: -0.05, rotY: 0.2 });
    expect(t.position).toEqual([0, 0.6, -0.05]);
    expect(t.rotation).toEqual([0, 0.2, 0]);
    expect(t.scale[0]).toBe(1.5);
    expect(t.scale[1]).toBeCloseTo(1.2);
    expect(t.scale[2]).toBe(1.5);
  });

  it('applies live overrides, clamped to the slider ranges; junk is ignored', () => {
    expect(resolveHairFit(def)).toEqual(def.fit);
    const f = resolveHairFit(def, { scale: 99, offsetZ: 0.1, rotY: Number.NaN });
    expect(f.scale).toBe(HAIR_FIT_RANGES.scale.max);
    expect(f.offsetZ).toBe(0.1);
    expect(f.rotY).toBe(def.fit.rotY);
    expect(f.offsetY).toBe(def.fit.offsetY);
  });

  it('formats a paste-ready config line', () => {
    expect(formatHairFit('mint_bob', { scale: 1.23456, stretchY: 0.75, offsetY: 0.6, offsetZ: 0, rotY: -0.1 })).toBe(
      'mint_bob: { scale: 1.235, stretchY: 0.75, offsetY: 0.6, offsetZ: 0, rotY: -0.1 }'
    );
  });
});

describe('applyHairMaterial', () => {
  it('paints every mesh with the shared material and enables shadows', () => {
    const root = new THREE.Group();
    const a = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    const b = new THREE.Mesh(new THREE.BoxGeometry(), [new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial()]);
    const nested = new THREE.Group();
    nested.add(b);
    root.add(a, nested, new THREE.Object3D());
    const hair = new THREE.MeshStandardMaterial({ color: '#5c3c28' });
    expect(applyHairMaterial(root, hair)).toBe(2);
    for (const m of [a, b]) {
      expect(m.material).toBe(hair);
      expect(m.castShadow).toBe(true);
      expect(m.receiveShadow).toBe(true);
    }
    hair.color.set('#e295a8'); // a swatch click recolours every clone at once
    expect((a.material as unknown as THREE.MeshStandardMaterial).color.getHexString()).toBe('e295a8');
  });
});

describe('hair model cache', () => {
  it('loads each URL once and shares the result', async () => {
    const obj = new THREE.Group();
    const load = vi.fn(async () => obj);
    const cache = createHairModelCache(load);
    expect(cache.peek('/a.glb')).toBeUndefined();
    const [x, y] = await Promise.all([cache.get('/a.glb'), cache.get('/a.glb')]);
    expect(x).toBe(obj);
    expect(y).toBe(obj);
    expect(load).toHaveBeenCalledTimes(1);
    expect(cache.peek('/a.glb')).toBe(obj);
    expect(cache.pendingCount()).toBe(0);
  });

  it('a failed load resolves to null (warned once) instead of throwing, and stays failed', async () => {
    const warn = vi.fn();
    const load = vi.fn(async () => { throw new Error('404'); });
    const cache = createHairModelCache(load, warn);
    const p = cache.get('/missing.glb');
    expect(cache.pendingCount()).toBe(1);
    await expect(p).resolves.toBeNull();
    await expect(cache.get('/missing.glb')).resolves.toBeNull();
    expect(load).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('/missing.glb');
    expect(cache.peek('/missing.glb')).toBeNull();
    expect(cache.pendingCount()).toBe(0);
  });

  it('a loader that throws synchronously is handled too', async () => {
    const cache = createHairModelCache(() => { throw new Error('boom'); }, () => {});
    await expect(cache.get('/x.glb')).resolves.toBeNull();
  });
});

describe('AvatarAppearance.hairModel', () => {
  it('defaults to procedural hair', () => {
    expect(DEFAULT_AVATAR_APPEARANCE.hairModel).toBe('none');
  });

  it('a save from before the field existed stays valid and means none', () => {
    const { hairModel: _drop, ...old } = { ...DEFAULT_AVATAR_APPEARANCE, hairModel: 'mint_bob' as const };
    const v = validateAvatarAppearance(old, { ...DEFAULT_AVATAR_APPEARANCE, hairModel: 'mint_spiky' });
    expect(v.ok).toBe(true);
    expect(v.value.hairModel).toBe('none');
  });

  it('rejects an unknown model id', () => {
    const v = validateAvatarAppearance({ ...DEFAULT_AVATAR_APPEARANCE, hairModel: 'mohawk' });
    expect(v.ok).toBe(false);
    expect(v.value.hairModel).toBe('none');
    expect(v.errors.join()).toContain('hairModel');
  });

  it('round-trips through export / import', () => {
    const a = { ...DEFAULT_AVATAR_APPEARANCE, hairModel: 'mint_twin_tails' as const };
    const r = importAvatarAppearance(exportAvatarAppearance(a));
    expect(r.ok && r.value.hairModel).toBe('mint_twin_tails');
  });

  it('randomize always yields a valid id', () => {
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const seen = new Set<string>();
    for (let i = 0; i < 60; i++) {
      const a = randomAvatarAppearance(rand);
      expect(validateAvatarAppearance(a).ok).toBe(true);
      seen.add(a.hairModel);
    }
    expect(seen.has('none')).toBe(true);
    expect(seen.size).toBeGreaterThan(2);
  });

  it('choosing a hairstyle in the older studio drops the 3D one', () => {
    const a = { ...DEFAULT_AVATAR_APPEARANCE, hairModel: 'mint_bob' as const };
    expect(syncAvatarWithLegacyPatch(a, { hairStyle: 'curly' }).hairModel).toBe('none');
    expect(syncAvatarWithLegacyPatch(a, { hairColor: '#2e1f18' }).hairModel).toBe('mint_bob');
  });
});
