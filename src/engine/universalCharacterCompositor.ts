import * as THREE from 'three';
import type { AppearanceV2 } from '../types/appearanceV2';

const MAX_CACHE = 24;
const eyeCache = new Map<string, THREE.CanvasTexture>();
const bodyCache = new Map<string, THREE.CanvasTexture>();

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return [243, 207, 179];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function lruPut<T extends THREE.Texture>(cache: Map<string, T>, key: string, tex: T) {
  if (cache.size >= MAX_CACHE) {
    const oldest = cache.keys().next().value;
    if (oldest) {
      cache.get(oldest)?.dispose();
      cache.delete(oldest);
    }
  }
  cache.set(key, tex);
}

/**
 * Generates a tinted iris CanvasTexture on top of Quaternius Universal Base Characters'
 * `T_Eye_Brown` UV layout (centered at 0.5, 0.5), keeping crisp white sclera, dark limbal
 * ring, black pupil, and dual specular catchlights.
 */
export function getUniversalEyeTexture(
  origTexture: THREE.Texture | null,
  eyeColor: string,
  eyeStyle: AppearanceV2['face']['eyeStyle']
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const key = `${eyeColor.toLowerCase()}|${eyeStyle}`;
  const cached = eyeCache.get(key);
  if (cached) return cached;

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  if (origTexture?.image) {
    ctx.drawImage(origTexture.image as CanvasImageSource, 0, 0, size, size);
  } else {
    ctx.fillStyle = '#f5f2ed';
    ctx.fillRect(0, 0, size, size);
  }

  const cx = size * 0.5;
  const cy = size * 0.5;
  const irisR = size * (eyeStyle === 'sparkle_oval' ? 0.135 : 0.125);

  // Dark limbal outline
  ctx.fillStyle = '#1f1814';
  ctx.beginPath();
  ctx.arc(cx, cy, irisR + size * 0.012, 0, Math.PI * 2);
  ctx.fill();

  // Tinted iris with soft radial depth
  const [r, g, b] = hexToRgb(eyeColor);
  const grad = ctx.createRadialGradient(cx, cy - irisR * 0.15, irisR * 0.15, cx, cy, irisR);
  grad.addColorStop(0, `rgb(${Math.min(255, r + 42)}, ${Math.min(255, g + 38)}, ${Math.min(255, b + 34)})`);
  grad.addColorStop(0.75, `rgb(${r}, ${g}, ${b})`);
  grad.addColorStop(1, `rgb(${Math.max(0, r - 48)}, ${Math.max(0, g - 44)}, ${Math.max(0, b - 40)})`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, irisR, 0, Math.PI * 2);
  ctx.fill();

  // Crisp black pupil
  ctx.fillStyle = '#14110f';
  ctx.beginPath();
  ctx.arc(cx, cy, irisR * 0.48, 0, Math.PI * 2);
  ctx.fill();

  // Cozy specular catchlights
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(cx + irisR * 0.1, cy - irisR * 0.34, irisR * 0.24, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx + irisR * 0.42, cy + irisR * 0.36, irisR * 0.12, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = origTexture ? origTexture.flipY : false;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  lruPut(eyeCache, key, tex);
  return tex;
}

/**
 * Composites skin tone, rosy cheek blush, freckles, and cozy outfit tint regions onto
 * the Universal Base Character's 1024x1024 full-body UV atlas (1 draw call for body + face + outfit!).
 */
export function getUniversalBodyTexture(
  origTexture: THREE.Texture | null,
  appearance: AppearanceV2
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined' || !origTexture?.image) return null;

  const key = [
    appearance.bodyType,
    appearance.skinTone.toLowerCase(),
    appearance.face.hasBlush ? 'b1' : 'b0',
    appearance.face.hasFreckles ? 'f1' : 'f0',
    appearance.outfit.topId,
    appearance.outfit.primaryColor.toLowerCase(),
    appearance.outfit.secondaryColor.toLowerCase(),
    appearance.outfit.accentColor.toLowerCase(),
  ].join('|');

  const cached = bodyCache.get(key);
  if (cached) return cached;

  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // 1. Draw base texture & shift skin tone cleanly toward appearance.skinTone
  ctx.drawImage(origTexture.image as CanvasImageSource, 0, 0, size, size);

  // Soft multiply/color blend to tint skin while preserving sculpted face & muscle shading
  ctx.globalCompositeOperation = 'color';
  ctx.fillStyle = appearance.skinTone;
  ctx.globalAlpha = 0.72;
  ctx.fillRect(0, 0, size, size);

  // Gentle brightness nudge so porcelain/warm tones stay luminous and espresso tones stay rich
  const [sr, sg, sb] = hexToRgb(appearance.skinTone);
  const lum = (0.299 * sr + 0.587 * sg + 0.114 * sb) / 255;
  ctx.globalCompositeOperation = lum > 0.55 ? 'screen' : 'multiply';
  ctx.fillStyle = appearance.skinTone;
  ctx.globalAlpha = lum > 0.55 ? (lum - 0.55) * 0.55 : (0.55 - lum) * 0.65;
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;

  // 2. Rosy cheek blush directly on the Face UV island (top-left quadrant u: 0..0.36, v: 0..0.35)
  if (appearance.face.hasBlush) {
    const blushY = size * 0.228;
    const blushR = size * 0.042;
    for (const bx of [size * 0.105, size * 0.258]) {
      const g = ctx.createRadialGradient(bx, blushY, blushR * 0.1, bx, blushY, blushR);
      g.addColorStop(0, 'rgba(242, 128, 142, 0.52)');
      g.addColorStop(1, 'rgba(242, 128, 142, 0.0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(bx, blushY, blushR, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 3. Nose & upper-cheek freckles on the Face UV island
  if (appearance.face.hasFreckles) {
    ctx.fillStyle = '#7d4d32';
    ctx.globalAlpha = 0.62;
    const dots: Array<[number, number]> = [
      [0.125, 0.212],
      [0.142, 0.222],
      [0.158, 0.215],
      [0.205, 0.215],
      [0.221, 0.222],
      [0.238, 0.212],
    ];
    for (const [fx, fy] of dots) {
      ctx.beginPath();
      ctx.arc(size * fx, size * fy, size * 0.0032, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // 4. Cozy painted outfit layers on torso (u: 0..0.52, v: 0.42..0.92), back torso & legs (u: 0.52..1.0, v: 0.44..1.0)
  // Front & back torso shirt/top
  ctx.fillStyle = appearance.outfit.primaryColor;
  ctx.globalAlpha = 0.96;
  ctx.fillRect(0, size * 0.44, size * 0.26, size * 0.44); // front chest/abdomen
  ctx.fillRect(size * 0.26, size * 0.52, size * 0.27, size * 0.36); // back torso

  // Overalls / bottoms / trousers
  ctx.fillStyle = appearance.outfit.secondaryColor;
  ctx.fillRect(0, size * 0.84, size * 0.54, size * 0.16); // waist & hips
  ctx.fillRect(size * 0.53, size * 0.45, size * 0.47, size * 0.55); // legs
  if (appearance.outfit.topId === 'overalls_bib') {
    ctx.fillRect(size * 0.04, size * 0.54, size * 0.18, size * 0.3);
    // Brass overall buttons
    ctx.fillStyle = '#e6b85c';
    ctx.beginPath();
    ctx.arc(size * 0.075, size * 0.56, size * 0.011, 0, Math.PI * 2);
    ctx.arc(size * 0.185, size * 0.56, size * 0.011, 0, Math.PI * 2);
    ctx.fill();
  }

  // Belt / trim accent
  ctx.fillStyle = appearance.outfit.accentColor;
  ctx.fillRect(0, size * 0.81, size * 0.53, size * 0.032);
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = origTexture.flipY;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  lruPut(bodyCache, key, tex);
  return tex;
}
