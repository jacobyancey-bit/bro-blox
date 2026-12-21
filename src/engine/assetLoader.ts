import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { MTLLoader } from 'three/examples/jsm/loaders/MTLLoader.js';
import { harmonizeObjectMaterials } from './materialHarmonizer';

export interface ModelOverrideSpec {
  url: string;
  targetHeightFt?: number;
  rotationY?: number;
}

export interface CustomDecorSpec {
  id: string;
  name: string;
  url: string;
  targetHeightFt: number;
}

export interface ModelManifest {
  overrides: Record<string, ModelOverrideSpec>;
  customDecor: CustomDecorSpec[];
}

export interface PbrSlotSpec {
  color?: string;
  normal?: string;
  roughness?: string;
  repeat?: [number, number];
}

export interface TextureManifest {
  slots: Record<string, PbrSlotSpec>;
}

export interface LoadedPbrSet {
  map?: THREE.Texture;
  normalMap?: THREE.Texture;
  roughnessMap?: THREE.Texture;
}

const gltfLoader = new GLTFLoader();
gltfLoader.setMeshoptDecoder(MeshoptDecoder);
const objLoader = new OBJLoader();
const texLoader = new THREE.TextureLoader();

const gltfCache = new Map<string, Promise<THREE.Group | null>>();
const objCache = new Map<string, Promise<THREE.Group | null>>();
const objMtlCache = new Map<string, Promise<THREE.Group | null>>();
const paletteTexCache = new Map<string, THREE.Texture>();
const pbrCache = new Map<string, LoadedPbrSet>();

let modelManifest: ModelManifest = { overrides: {}, customDecor: [] };
let textureManifest: TextureManifest = { slots: {} };
let manifestsLoaded = false;
const listeners = new Set<() => void>();

export function subscribeAssets(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function notifyAssetsChanged() {
  listeners.forEach((fn) => fn());
}

/** Loads /models/manifest.json and /textures/manifest.json once at startup */
export async function initAssetManifests(): Promise<void> {
  if (manifestsLoaded) return;
  manifestsLoaded = true;

  try {
    const res = await fetch('/models/manifest.json', { cache: 'no-store' });
    if (res.ok) {
      const data = (await res.json()) as Partial<ModelManifest>;
      modelManifest = {
        overrides: data.overrides ?? {},
        customDecor: data.customDecor ?? [],
      };
    }
  } catch {
    // No manifest yet — safe fallback
  }

  try {
    const res = await fetch('/textures/manifest.json', { cache: 'no-store' });
    if (res.ok) {
      const data = (await res.json()) as Partial<TextureManifest>;
      textureManifest = { slots: data.slots ?? {} };
      // Preload configured PBR texture slots
      for (const [slotKey, spec] of Object.entries(textureManifest.slots)) {
        const set: LoadedPbrSet = {};
        const rep = spec.repeat ?? [2, 2];
        const configure = (t: THREE.Texture, isColor: boolean) => {
          t.wrapS = THREE.RepeatWrapping;
          t.wrapT = THREE.RepeatWrapping;
          t.repeat.set(rep[0], rep[1]);
          t.anisotropy = 16;
          if (isColor) t.colorSpace = THREE.SRGBColorSpace;
          t.needsUpdate = true;
          return t;
        };
        if (spec.color) set.map = configure(texLoader.load(spec.color), true);
        if (spec.normal) set.normalMap = configure(texLoader.load(spec.normal), false);
        if (spec.roughness) set.roughnessMap = configure(texLoader.load(spec.roughness), false);
        pbrCache.set(slotKey, set);
      }
    }
  } catch {
    // Safe fallback to procedural textures
  }

  notifyAssetsChanged();
}

export function getModelOverride(key: string): ModelOverrideSpec | undefined {
  return modelManifest.overrides[key];
}

export function getCustomDecorList(): CustomDecorSpec[] {
  return modelManifest.customDecor;
}

export function getPbrSlot(slotKey: string): LoadedPbrSet | undefined {
  return pbrCache.get(slotKey);
}

/** Registers a runtime user-imported .glb file (from file picker or drag-and-drop!) */
export function registerRuntimeGlb(name: string, blobUrl: string, targetHeightFt = 3.5): CustomDecorSpec {
  const cleanName = name.replace(/\.(glb|gltf)$/i, '');
  const id = `custom-glb-${Date.now()}`;
  const spec: CustomDecorSpec = {
    id,
    name: cleanName,
    url: blobUrl,
    targetHeightFt,
  };
  modelManifest = {
    ...modelManifest,
    customDecor: [...modelManifest.customDecor, spec],
  };
  notifyAssetsChanged();
  return spec;
}

/** Loads, caches, and auto-normalizes a .glb model so its base sits at y=0 and height = targetHeightFt */
export function loadNormalizedGlb(url: string, targetHeightFt = 3.5): Promise<THREE.Group | null> {
  const cacheKey = `${url}::${targetHeightFt}`;
  const cached = gltfCache.get(cacheKey);
  if (cached) return cached;

  const promise = new Promise<THREE.Group | null>((resolve) => {
    gltfLoader.load(
      url,
      (gltf) => {
        const root = gltf.scene.clone(true);
        harmonizeObjectMaterials(root);

        // Compute bounding box and normalize scale + pivot to bottom-center (y = 0)
        const box = new THREE.Box3().setFromObject(root);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        const maxDim = Math.max(size.y, 0.001);
        const scale = targetHeightFt / maxDim;

        const wrapper = new THREE.Group();
        root.scale.setScalar(scale);
        root.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
        wrapper.add(root);

        resolve(wrapper);
      },
      undefined,
      () => resolve(null)
    );
  });

  gltfCache.set(cacheKey, promise);
  return promise;
}

/** Loads, caches, harmonizes, and auto-normalizes a pack model with an isolated palette texture (prefers compressed .glb, falls back to .obj) */
export function loadNormalizedObj(
  objUrl: string,
  textureUrl: string,
  targetHeightFt = 14
): Promise<THREE.Group | null> {
  const cacheKey = `${objUrl}::${textureUrl}::${targetHeightFt}`;
  const cached = objCache.get(cacheKey);
  if (cached) return cached;

  const getPaletteTex = (forGlb: boolean): THREE.Texture => {
    const texKey = `${textureUrl}::${forGlb ? 'glb' : 'obj'}`;
    let t = paletteTexCache.get(texKey);
    if (!t) {
      t = texLoader.load(textureUrl);
      if (forGlb) t.flipY = false;
      t.colorSpace = THREE.SRGBColorSpace;
      paletteTexCache.set(texKey, t);
    }
    return t;
  };

  const finalize = (rawRoot: THREE.Object3D, forGlb: boolean): THREE.Group => {
    const root = rawRoot.clone(true);
    // Strip any stray line primitives that render as white wireframe edges
    const strayLines: THREE.Object3D[] = [];
    root.traverse((child) => {
      if ((child as THREE.Line).isLine || (child as THREE.LineSegments).isLineSegments) {
        strayLines.push(child);
      }
    });
    for (const line of strayLines) {
      line.parent?.remove(line);
    }
    harmonizeObjectMaterials(root, {
      overrideMap: getPaletteTex(forGlb),
      isPaletteTexture: true,
      warmTint: true,
    });

    const box = new THREE.Box3().setFromObject(root);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const maxDim = Math.max(size.y, 0.001);
    const scale = targetHeightFt / maxDim;

    const wrapper = new THREE.Group();
    root.scale.setScalar(scale);
    root.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
    wrapper.add(root);
    return wrapper;
  };

  const glbUrl = objUrl.replace(/\.obj$/i, '.glb');
  const promise = new Promise<THREE.Group | null>((resolve) => {
    const fallbackObj = () => {
      objLoader.load(
        objUrl,
        (obj) => resolve(finalize(obj, false)),
        undefined,
        () => resolve(null)
      );
    };

    gltfLoader.load(
      glbUrl,
      (gltf) => resolve(finalize(gltf.scene, true)),
      undefined,
      () => fallbackObj()
    );
  });

  objCache.set(cacheKey, promise);
  return promise;
}

/** Loads, caches, harmonizes, and auto-normalizes a multi-material pack model (prefers Meshopt+WebP .glb, falls back to .obj + .mtl) */
export function loadNormalizedObjWithMtl(
  objUrl: string,
  mtlUrl: string,
  targetHeightFt = 3.5
): Promise<THREE.Group | null> {
  const cacheKey = `${objUrl}::${mtlUrl}::${targetHeightFt}`;
  const cached = objMtlCache.get(cacheKey);
  if (cached) return cached;

  const glbUrl = objUrl.replace(/\.obj$/i, '.glb');
  const promise = new Promise<THREE.Group | null>((resolve) => {
    const fallbackObjMtl = () => {
      const mtlLoader = new MTLLoader();
      mtlLoader.load(
        mtlUrl,
        (materials) => {
          materials.preload();
          const loader = new OBJLoader();
          loader.setMaterials(materials);
          loader.load(
            objUrl,
            (obj) => {
              const root = obj.clone(true);
              // Blender exports MTL Kd values in linear space — lift them cleanly to cozy sRGB before harmonizing!
              root.traverse((node) => {
                if (!(node as THREE.Mesh).isMesh) return;
                const mesh = node as THREE.Mesh;
                const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
                for (const m of mats) {
                  if (m && 'color' in m && (m as THREE.MeshPhongMaterial).color instanceof THREE.Color) {
                    const col = (m as THREE.MeshPhongMaterial).color;
                    col.convertLinearToSRGB();
                  }
                }
              });

              harmonizeObjectMaterials(root, { warmTint: true });

              const box = new THREE.Box3().setFromObject(root);
              const size = new THREE.Vector3();
              const center = new THREE.Vector3();
              box.getSize(size);
              box.getCenter(center);

              const scale = targetHeightFt / Math.max(size.y, 0.001);
              const wrapper = new THREE.Group();
              root.scale.setScalar(scale);
              root.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
              wrapper.add(root);

              resolve(wrapper);
            },
            undefined,
            () => resolve(null)
          );
        },
        undefined,
        () => resolve(null)
      );
    };

    gltfLoader.load(
      glbUrl,
      (gltf) => {
        const root = gltf.scene.clone(true);
        harmonizeObjectMaterials(root, { warmTint: true });

        const box = new THREE.Box3().setFromObject(root);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        const scale = targetHeightFt / Math.max(size.y, 0.001);
        const wrapper = new THREE.Group();
        root.scale.setScalar(scale);
        root.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
        wrapper.add(root);

        resolve(wrapper);
      },
      undefined,
      () => fallbackObjMtl()
    );
  });

  objMtlCache.set(cacheKey, promise);
  return promise;
}
