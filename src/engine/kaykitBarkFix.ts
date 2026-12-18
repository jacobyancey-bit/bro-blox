import * as THREE from 'three';

let cachedBrownBarkTexture: THREE.CanvasTexture | null = null;

/**
 * KayKit Forest's single-atlas `forest_texture.png` puts the foliage gradient in y=[0..0.25],
 * an orange/salmon bark gradient in y=[0.25..0.50], and stone in y=[0.50..0.75] (all in x=[0..0.125]).
 * This replaces ONLY the bark swatch with a warm natural brown gradient (#7c563a -> #4b3220)
 * in a cached offscreen CanvasTexture, leaving canopies and rocks 100% untouched.
 */
function getWarmBrownKayKitTexture(orig: THREE.Texture): THREE.Texture {
  if (cachedBrownBarkTexture) return cachedBrownBarkTexture;
  if (typeof document === 'undefined' || !orig.image) return orig;

  const img = orig.image as HTMLImageElement | HTMLCanvasElement | ImageBitmap;
  const w = (img as HTMLImageElement).naturalWidth || img.width || 0;
  const h = (img as HTMLImageElement).naturalHeight || img.height || 0;
  if (w === 0 || h === 0) return orig;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return orig;

  ctx.drawImage(img, 0, 0, w, h);

  // Repaint ONLY the bark gradient cell (leftmost 1/8th column, second 1/4th row)
  const cellW = Math.ceil(w * 0.125);
  const y0 = Math.floor(h * 0.25);
  const cellH = Math.ceil(h * 0.25);
  const grad = ctx.createLinearGradient(0, y0, 0, y0 + cellH);
  grad.addColorStop(0, '#7c563a');
  grad.addColorStop(0.55, '#6b4a32');
  grad.addColorStop(1, '#48301e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, y0, cellW, cellH);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = orig.colorSpace;
  tex.flipY = orig.flipY;
  tex.wrapS = orig.wrapS;
  tex.wrapT = orig.wrapT;
  tex.anisotropy = orig.anisotropy;
  tex.needsUpdate = true;
  cachedBrownBarkTexture = tex;
  return tex;
}

/**
 * If `material` uses the KayKit Forest atlas (`forest`), clones it with the warm-brown-bark
 * atlas while preserving the green canopy swatch untouched.
 */
export function applyWarmBrownKayKitBark<T extends THREE.Material>(material: T, modelUrl?: string): T {
  const isKayKit = (modelUrl && modelUrl.includes('kaykit-forest')) || material.name === 'forest';
  if (!isKayKit) return material;

  const std = material as unknown as THREE.MeshStandardMaterial;
  if (!std.map) return material;

  const cloned = material.clone() as unknown as THREE.MeshStandardMaterial;
  cloned.map = getWarmBrownKayKitTexture(std.map);
  cloned.needsUpdate = true;
  return cloned as unknown as T;
}
