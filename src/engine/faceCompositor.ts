import * as THREE from 'three';
import type { FaceAppearanceV2 } from '../types/appearanceV2';

export interface FaceCanvas2DLike {
  fillStyle: string | CanvasGradient | CanvasPattern;
  strokeStyle: string | CanvasGradient | CanvasPattern;
  lineWidth: number;
  lineCap: CanvasLineCap;
  globalAlpha: number;
  fillRect(x: number, y: number, w: number, h: number): void;
  clearRect?(x: number, y: number, w: number, h: number): void;
  beginPath(): void;
  closePath(): void;
  arc(x: number, y: number, r: number, start: number, end: number, ccw?: boolean): void;
  ellipse(x: number, y: number, rx: number, ry: number, rot: number, start: number, end: number): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void;
  fill(): void;
  stroke(): void;
  createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number): CanvasGradient;
}

const MAX_CACHE_SIZE = 32;
const faceTextureCache = new Map<string, THREE.CanvasTexture>();

export function computeFaceHash(
  face: FaceAppearanceV2,
  skinTone: string,
  hairColor: string
): string {
  return [
    skinTone.toLowerCase(),
    hairColor.toLowerCase(),
    face.eyeStyle,
    face.eyeColor.toLowerCase(),
    face.browStyle,
    face.mouthStyle,
    face.hasBlush ? 'b1' : 'b0',
    face.hasFreckles ? 'f1' : 'f0',
    face.hasLashes ? 'l1' : 'l0',
    face.cheekDecal ?? 'none',
    (face.lipColor ?? '#6e4234').toLowerCase(),
  ].join('|');
}

/**
 * Pure 2D layered face compositor:
 * Draws base skin -> rosy blush -> freckles -> eyes (4 styles) -> brows (3 styles) -> mouth (4 styles)
 * onto a single square canvas (typically 512x512). Zero floating 3D face geometry.
 */
export function renderFaceToContext(
  ctx: FaceCanvas2DLike,
  size: number,
  face: FaceAppearanceV2,
  skinTone: string,
  hairColor: string,
  transparentBg = false
): void {
  const s = size;

  // 1. Base skin fill (or clear transparent layer for seamless spherical overlay)
  ctx.globalAlpha = 1;
  if (transparentBg) {
    ctx.clearRect?.(0, 0, s, s);
  } else {
    ctx.fillStyle = skinTone;
    ctx.fillRect(0, 0, s, s);
  }

  // 2. Soft Rosy Blush (strictly below the eyes on left & right cheeks)
  if (face.hasBlush) {
    const blushY = s * 0.59;
    const blushR = s * 0.085;
    for (const bx of [s * 0.25, s * 0.75]) {
      const grad = ctx.createRadialGradient(bx, blushY, blushR * 0.1, bx, blushY, blushR);
      grad.addColorStop(0, 'rgba(242, 140, 148, 0.58)');
      grad.addColorStop(1, 'rgba(242, 140, 148, 0.0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(bx, blushY, blushR, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 3. Nose & upper-cheek freckles
  if (face.hasFreckles) {
    ctx.fillStyle = '#9c6b4e';
    ctx.globalAlpha = 0.65;
    const dots: Array<[number, number]> = [
      [0.29, 0.55],
      [0.34, 0.57],
      [0.39, 0.55],
      [0.61, 0.55],
      [0.66, 0.57],
      [0.71, 0.55],
    ];
    for (const [fx, fy] of dots) {
      ctx.beginPath();
      ctx.arc(s * fx, s * fy, s * 0.009, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // 4. Eyes (4 distinct cozy styles)
  const eyeY = s * 0.44;
  const eyeXs = [s * 0.34, s * 0.66];
  for (const ex of eyeXs) {
    if (face.eyeStyle === 'gentle_arch') {
      // Joyful smiling closed/happy eye arc
      ctx.strokeStyle = face.eyeColor;
      ctx.lineWidth = s * 0.022;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(ex, eyeY + s * 0.025, s * 0.055, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      continue;
    }

    const rx = face.eyeStyle === 'sparkle_oval' ? s * 0.052 : s * 0.058;
    const ry =
      face.eyeStyle === 'sparkle_oval'
        ? s * 0.072
        : face.eyeStyle === 'sleepy_warm'
        ? s * 0.042
        : s * 0.058;

    // Sclera
    ctx.fillStyle = '#fcfaf7';
    ctx.beginPath();
    ctx.ellipse(ex, eyeY, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    // Tinted Iris
    const irisR = Math.min(rx, ry) * 0.78;
    ctx.fillStyle = face.eyeColor;
    ctx.beginPath();
    ctx.arc(ex, eyeY + s * 0.004, irisR, 0, Math.PI * 2);
    ctx.fill();

    // Pupil
    ctx.fillStyle = '#1b1715';
    ctx.beginPath();
    ctx.arc(ex, eyeY + s * 0.004, irisR * 0.48, 0, Math.PI * 2);
    ctx.fill();

    // Cozy upper-left + lower-right specular catchlights
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - irisR * 0.34, eyeY - irisR * 0.32, irisR * 0.28, 0, Math.PI * 2);
    ctx.fill();
    if (face.eyeStyle === 'sparkle_oval') {
      ctx.beginPath();
      ctx.arc(ex + irisR * 0.28, eyeY + irisR * 0.3, irisR * 0.14, 0, Math.PI * 2);
      ctx.fill();
    }

    // Upper eyelid / lash line
    ctx.strokeStyle = '#2d221c';
    ctx.lineWidth = s * (face.eyeStyle === 'sleepy_warm' ? 0.02 : 0.014);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.ellipse(ex, eyeY - ry * 0.12, rx * 1.04, ry * 0.92, 0, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();

    // Optional Dress-to-Impress soft winged eyelashes
    if (face.hasLashes) {
      const side = ex < s * 0.5 ? -1 : 1;
      ctx.strokeStyle = '#241a16';
      ctx.lineWidth = s * 0.011;
      ctx.beginPath();
      ctx.moveTo(ex + side * rx * 0.85, eyeY - ry * 0.42);
      ctx.lineTo(ex + side * (rx * 1.28), eyeY - ry * 0.72);
      ctx.moveTo(ex + side * rx * 0.62, eyeY - ry * 0.68);
      ctx.lineTo(ex + side * (rx * 1.02), eyeY - ry * 1.02);
      ctx.stroke();
    }
  }

  // 4b. Optional Cheek Stickers / Glam Decals (kid-safe stars, hearts, shimmer dots)
  if (face.cheekDecal && face.cheekDecal !== 'none') {
    const decalY = s * 0.585;
    for (const dx of [s * 0.23, s * 0.77]) {
      if (face.cheekDecal === 'stars') {
        ctx.fillStyle = '#f6c945';
        ctx.beginPath();
        for (let k = 0; k < 10; k++) {
          const r = k % 2 === 0 ? s * 0.028 : s * 0.013;
          const a = (k * Math.PI) / 5 - Math.PI / 2;
          const px = dx + Math.cos(a) * r;
          const py = decalY + Math.sin(a) * r;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
      } else if (face.cheekDecal === 'hearts') {
        ctx.fillStyle = '#ec6a92';
        const r = s * 0.022;
        ctx.beginPath();
        ctx.arc(dx - r * 0.45, decalY - r * 0.15, r * 0.52, 0, Math.PI * 2);
        ctx.arc(dx + r * 0.45, decalY - r * 0.15, r * 0.52, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(dx - r * 0.9, decalY);
        ctx.lineTo(dx, decalY + r * 0.95);
        ctx.lineTo(dx + r * 0.9, decalY);
        ctx.closePath();
        ctx.fill();
      } else if (face.cheekDecal === 'sparkles') {
        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = 0.9;
        ctx.beginPath();
        ctx.arc(dx, decalY - s * 0.012, s * 0.012, 0, Math.PI * 2);
        ctx.arc(dx + (dx < s * 0.5 ? -1 : 1) * s * 0.024, decalY + s * 0.014, s * 0.008, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  }

  // 5. Eyebrows (3 styles tinted by hairColor)
  const browY = s * 0.32;
  ctx.strokeStyle = hairColor;
  ctx.lineWidth = s * 0.018;
  ctx.lineCap = 'round';
  for (let i = 0; i < 2; i++) {
    const ex = eyeXs[i];
    const dir = i === 0 ? -1 : 1;
    ctx.beginPath();
    if (face.browStyle === 'straight_neat') {
      ctx.moveTo(ex - s * 0.055, browY);
      ctx.lineTo(ex + s * 0.055, browY);
    } else if (face.browStyle === 'cheerful_lift') {
      ctx.moveTo(ex - s * 0.055, browY + s * 0.012);
      ctx.quadraticCurveTo(ex, browY - s * 0.042, ex + s * 0.055, browY + s * 0.004 * dir);
    } else {
      // soft_arc
      ctx.moveTo(ex - s * 0.055, browY + s * 0.01);
      ctx.quadraticCurveTo(ex, browY - s * 0.022, ex + s * 0.055, browY + s * 0.01);
    }
    ctx.stroke();
  }

  // 6. Mouth (4 expressions, tinted with lipColor)
  const mouthY = s * 0.67;
  ctx.strokeStyle = face.lipColor ?? '#6e4234';
  ctx.lineWidth = s * 0.017;
  ctx.lineCap = 'round';
  if (face.mouthStyle === 'warm_smile') {
    ctx.beginPath();
    ctx.moveTo(s * 0.43, mouthY);
    ctx.quadraticCurveTo(s * 0.5, mouthY + s * 0.05, s * 0.57, mouthY);
    ctx.stroke();
  } else if (face.mouthStyle === 'cozy_grin') {
    ctx.fillStyle = '#e58a7e';
    ctx.beginPath();
    ctx.moveTo(s * 0.42, mouthY - s * 0.005);
    ctx.quadraticCurveTo(s * 0.5, mouthY + s * 0.075, s * 0.58, mouthY - s * 0.005);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (face.mouthStyle === 'surprised_o') {
    ctx.fillStyle = '#d97b73';
    ctx.beginPath();
    ctx.ellipse(s * 0.5, mouthY + s * 0.015, s * 0.026, s * 0.034, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    // calm_neutral
    ctx.beginPath();
    ctx.moveTo(s * 0.45, mouthY + s * 0.01);
    ctx.quadraticCurveTo(s * 0.5, mouthY + s * 0.022, s * 0.55, mouthY + s * 0.01);
    ctx.stroke();
  }
}

export interface FaceTextureOptions {
  size?: number;
  /** Standard Three.js procedural geometry uses flipY=true; glTF UVs use flipY=false */
  flipY?: boolean;
  /** When true, omits the opaque skin background so features blend seamlessly onto a rounded head mesh */
  transparentBg?: boolean;
}

/**
 * Returns a cached 512x512 sRGB CanvasTexture for the given face + skin + hair colors.
 * Only recomposites when appearance hash changes (zero per-frame cost).
 */
export function getCompositedFaceTexture(
  face: FaceAppearanceV2,
  skinTone: string,
  hairColor: string,
  sizeOrOptions: number | FaceTextureOptions = 512
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;

  const opts: FaceTextureOptions =
    typeof sizeOrOptions === 'number' ? { size: sizeOrOptions } : sizeOrOptions;
  const size = opts.size ?? 512;
  const flipY = opts.flipY ?? false;
  const transparentBg = opts.transparentBg ?? false;

  const key = `${size}:${flipY ? 'fy1' : 'fy0'}:${transparentBg ? 'tr1' : 'tr0'}:${computeFaceHash(
    face,
    skinTone,
    hairColor
  )}`;
  const cached = faceTextureCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  renderFaceToContext(ctx, size, face, skinTone, hairColor, transparentBg);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = flipY;
  tex.anisotropy = 4;
  tex.needsUpdate = true;

  if (faceTextureCache.size >= MAX_CACHE_SIZE) {
    const oldestKey = faceTextureCache.keys().next().value;
    if (oldestKey) {
      faceTextureCache.get(oldestKey)?.dispose();
      faceTextureCache.delete(oldestKey);
    }
  }
  faceTextureCache.set(key, tex);
  return tex;
}
