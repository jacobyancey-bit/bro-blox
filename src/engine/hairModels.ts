/**
 * 3D hairstyle models (GLB) for the modular avatar: an optional full-hair mesh that replaces the procedural
 * fringe / volumes / back piece while it is loaded.
 *
 * The GLBs are mint.gg free-library hairstyles (CC0 1.0), converted by `scripts/convert-mint-hair.mjs`:
 * mannequin removed, simplified to ~7k triangles, positions + normals only (the game paints them with the
 * avatar's hair colour). Their frame: origin at the top-centre of the hair crown, +Z = face, 1 unit ≈ 1 m
 * of the source sculpt. `HAIR_MODELS[id].fit` seats each one on the avatar's head group (head-local units).
 *
 * Pure apart from three.js *types*: the loader is injected, so the cache and fallback are unit-testable.
 */
import type { Material, Object3D } from 'three';

export const HAIR_MODEL_IDS = [
  'none',
  'mint_bob',
  'mint_short_shag',
  'mint_spiky',
  'mint_long_layered',
  'mint_long_anime',
  'mint_twin_tails',
] as const;
export type HairModelId = (typeof HAIR_MODEL_IDS)[number];
export type LoadedHairModelId = Exclude<HairModelId, 'none'>;

/** How a hairstyle sits on the head group. Tune live with the Hair tab's sliders, then paste here. */
export interface HairModelFit {
  /** Uniform scale from the GLB's frame into head-local units */
  scale: number;
  /** Extra vertical scale (< 1 squashes): the sculpts' heads are taller than the avatar's round chibi head */
  stretchY: number;
  /** Crown height above the head's centre (head-local units); the scalp dome tops out at ≈ 0.62 */
  offsetY: number;
  /** Forward (+) / back (−) shift */
  offsetZ: number;
  /** Yaw, radians */
  rotY: number;
}

export interface HairModelDef {
  id: LoadedHairModelId;
  label: string;
  url: string;
  fit: HairModelFit;
}

/** Crown sits at the top of the procedural scalp dome (0.04 + 0.562 × 1.03). */
export const HAIR_CROWN_Y = 0.62;

export const HAIR_MODELS: Record<LoadedHairModelId, HairModelDef> = {
  mint_bob: { id: 'mint_bob', label: 'Soft bob', url: '/models/hair/mint_bob.glb', fit: { scale: 0.95, stretchY: 0.68, offsetY: 0.66, offsetZ: -0.03, rotY: 0 } },
  mint_short_shag: { id: 'mint_short_shag', label: 'Shaggy crop', url: '/models/hair/mint_short_shag.glb', fit: { scale: 0.84, stretchY: 0.6, offsetY: 0.7, offsetZ: -0.04, rotY: 0 } },
  mint_spiky: { id: 'mint_spiky', label: 'Spiky', url: '/models/hair/mint_spiky.glb', fit: { scale: 1.18, stretchY: 0.62, offsetY: 0.72, offsetZ: 0, rotY: 0 } },
  mint_long_layered: { id: 'mint_long_layered', label: 'Long layers', url: '/models/hair/mint_long_layered.glb', fit: { scale: 1.4, stretchY: 0.82, offsetY: 0.66, offsetZ: 0, rotY: 0 } },
  mint_long_anime: { id: 'mint_long_anime', label: 'Long straight', url: '/models/hair/mint_long_anime.glb', fit: { scale: 1.8, stretchY: 0.6, offsetY: 0.72, offsetZ: -0.03, rotY: 0 } },
  mint_twin_tails: { id: 'mint_twin_tails', label: 'Twin tails XL', url: '/models/hair/mint_twin_tails.glb', fit: { scale: 1.55, stretchY: 0.7, offsetY: 0.72, offsetZ: 0, rotY: 0 } },
};

export const isHairModelId = (v: unknown): v is HairModelId =>
  typeof v === 'string' && (HAIR_MODEL_IDS as readonly string[]).includes(v);

/** Slider ranges for the temporary fine-tune panel. */
export const HAIR_FIT_RANGES: Record<keyof HairModelFit, { min: number; max: number; step: number }> = {
  scale: { min: 0.3, max: 3, step: 0.01 },
  stretchY: { min: 0.4, max: 1.6, step: 0.01 },
  offsetY: { min: -0.4, max: 1.2, step: 0.005 },
  offsetZ: { min: -0.5, max: 0.5, step: 0.005 },
  rotY: { min: -Math.PI, max: Math.PI, step: 0.01 },
};

/** The def's fit with any live tuning overrides applied (each value clamped to its slider range). */
export function resolveHairFit(def: HairModelDef, tune?: Partial<HairModelFit>): HairModelFit {
  const out = { ...def.fit };
  if (tune) {
    for (const k of Object.keys(HAIR_FIT_RANGES) as (keyof HairModelFit)[]) {
      const v = tune[k];
      if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.min(HAIR_FIT_RANGES[k].max, Math.max(HAIR_FIT_RANGES[k].min, v));
    }
  }
  return out;
}

/** Head-local transform for a fit. */
export function hairModelTransform(fit: HairModelFit): {
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
} {
  return {
    position: [0, fit.offsetY, fit.offsetZ],
    rotation: [0, fit.rotY, 0],
    scale: [fit.scale, fit.scale * fit.stretchY, fit.scale],
  };
}

/** One line to paste back into HAIR_MODELS after tuning. */
export function formatHairFit(id: LoadedHairModelId, fit: HairModelFit): string {
  const r = (v: number) => +v.toFixed(3);
  return `${id}: { scale: ${r(fit.scale)}, stretchY: ${r(fit.stretchY)}, offsetY: ${r(fit.offsetY)}, offsetZ: ${r(fit.offsetZ)}, rotY: ${r(fit.rotY)} }`;
}

/**
 * Paints every mesh under `root` with the shared hair material and turns on shadows. Returns the mesh count.
 * (Clones share their template's materials, so nothing is disposed here.)
 */
export function applyHairMaterial(root: Object3D, material: Material): number {
  let meshes = 0;
  root.traverse((o) => {
    const m = o as Object3D & { isMesh?: boolean; material?: Material | Material[] };
    if (!m.isMesh) return;
    m.material = material;
    m.castShadow = true;
    m.receiveShadow = true;
    meshes++;
  });
  return meshes;
}

export type HairModelLoader = (url: string) => Promise<Object3D>;

export interface HairModelCache {
  /** Resolves to the loaded template (clone before adding to a scene), or null when the load failed. */
  get(url: string): Promise<Object3D | null>;
  /** The template if already loaded, null if it failed, undefined while unknown / pending. */
  peek(url: string): Object3D | null | undefined;
  /** Loads started but not finished (the avatar gallery waits for 0 before its screenshot). */
  pendingCount(): number;
}

/**
 * One load per URL, shared by every avatar. A failed load resolves to null (warned once) and stays failed
 * for the session, so callers simply keep showing the procedural hair.
 */
export function createHairModelCache(load: HairModelLoader, warn: (msg: string) => void = console.warn): HairModelCache {
  const pending = new Map<string, Promise<Object3D | null>>();
  const done = new Map<string, Object3D | null>();
  return {
    get(url) {
      let p = pending.get(url);
      if (!p) {
        p = Promise.resolve()
          .then(() => load(url))
          .then(
            (obj) => { done.set(url, obj); return obj; },
            (err: unknown) => {
              warn(`[hair] could not load ${url}; keeping the procedural hair (${err instanceof Error ? err.message : String(err)})`);
              done.set(url, null);
              return null;
            }
          );
        pending.set(url, p);
      }
      return p;
    },
    peek(url) {
      return done.has(url) ? done.get(url)! : undefined;
    },
    pendingCount() {
      return pending.size - done.size;
    },
  };
}
