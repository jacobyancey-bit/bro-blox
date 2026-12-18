import * as THREE from 'three';
import type { FabricPatternId } from '../types/character';

const MAX_PATTERN_CACHE = 48;
const patternCache = new Map<string, THREE.CanvasTexture>();

export interface PatternCanvas2DLike {
  fillStyle: string | CanvasGradient | CanvasPattern;
  strokeStyle: string | CanvasGradient | CanvasPattern;
  lineWidth: number;
  globalAlpha: number;
  fillRect(x: number, y: number, w: number, h: number): void;
  beginPath(): void;
  closePath(): void;
  arc(x: number, y: number, r: number, start: number, end: number): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  fill(): void;
}

function drawStar(ctx: PatternCanvas2DLike, cx: number, cy: number, outerR: number, innerR: number) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / 5 - Math.PI / 2;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
}

function drawHeart(ctx: PatternCanvas2DLike, cx: number, cy: number, r: number) {
  // Stylized geometric heart built from two lobes + bottom diamond point
  ctx.beginPath();
  ctx.arc(cx - r * 0.45, cy - r * 0.18, r * 0.52, 0, Math.PI * 2);
  ctx.arc(cx + r * 0.45, cy - r * 0.18, r * 0.52, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.92, cy);
  ctx.lineTo(cx, cy + r * 0.95);
  ctx.lineTo(cx + r * 0.92, cy);
  ctx.closePath();
  ctx.fill();
}

/**
 * Pure 2D tileable clothing pattern renderer (Dress-to-Impress fabric prints).
 * Draws onto a white/neutral base so Three.js material `color` tints the fabric cleanly,
 * with crisp cream/pastel pattern overlays.
 */
export function renderFashionPatternToContext(
  ctx: PatternCanvas2DLike,
  size: number,
  pattern: FabricPatternId,
  accentHex = '#ffffff'
): void {
  const s = size;
  // White base so meshStandardMaterial color={topColor} tints accurately
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, s, s);

  if (pattern === 'solid') return;

  if (pattern === 'stripes') {
    ctx.fillStyle = accentHex;
    ctx.globalAlpha = 0.34;
    const stripeH = s / 8;
    for (let y = 0; y < s; y += stripeH * 2) {
      ctx.fillRect(0, y, s, stripeH);
    }
  } else if (pattern === 'polka') {
    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = 0.72;
    const step = s / 4;
    const r = s * 0.055;
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 4; col++) {
        const ox = row % 2 === 1 ? step * 0.5 : 0;
        ctx.beginPath();
        ctx.arc((col * step + ox + step * 0.25) % s, row * step + step * 0.5, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (pattern === 'plaid') {
    const band = s / 4;
    ctx.fillStyle = accentHex;
    ctx.globalAlpha = 0.22;
    for (let i = 0; i < 4; i += 2) {
      ctx.fillRect(i * band, 0, band, s);
      ctx.fillRect(0, i * band, s, band);
    }
    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = 0.32;
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(i * band + band * 0.45, 0, s * 0.025, s);
      ctx.fillRect(0, i * band + band * 0.45, s, s * 0.025);
    }
  } else if (pattern === 'stars') {
    ctx.fillStyle = '#fff5cc';
    ctx.globalAlpha = 0.85;
    const positions: Array<[number, number, number]> = [
      [0.2, 0.22, 0.075],
      [0.72, 0.28, 0.06],
      [0.45, 0.55, 0.08],
      [0.18, 0.78, 0.055],
      [0.8, 0.76, 0.07],
    ];
    for (const [nx, ny, nr] of positions) {
      drawStar(ctx, nx * s, ny * s, nr * s, nr * s * 0.45);
    }
  } else if (pattern === 'hearts') {
    ctx.fillStyle = '#ffd6e2';
    ctx.globalAlpha = 0.85;
    const positions: Array<[number, number, number]> = [
      [0.22, 0.24, 0.068],
      [0.74, 0.26, 0.058],
      [0.48, 0.54, 0.072],
      [0.2, 0.78, 0.06],
      [0.78, 0.78, 0.066],
    ];
    for (const [nx, ny, nr] of positions) {
      drawHeart(ctx, nx * s, ny * s, nr * s);
    }
  }

  ctx.globalAlpha = 1;
}

/**
 * Returns a cached repeatable 256x256 CanvasTexture for clothing fabric patterns.
 * Returns null for 'solid' so default PBR fabricMap is used with zero overhead.
 */
export function getFashionPatternTexture(
  pattern: FabricPatternId | undefined,
  accentHex = '#3c2f2f',
  size = 256
): THREE.CanvasTexture | null {
  if (!pattern || pattern === 'solid' || typeof document === 'undefined') return null;

  const key = `${size}:${pattern}:${accentHex.toLowerCase()}`;
  const cached = patternCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  renderFashionPatternToContext(ctx, size, pattern, accentHex);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = 4;
  tex.needsUpdate = true;

  if (patternCache.size >= MAX_PATTERN_CACHE) {
    const oldest = patternCache.keys().next().value;
    if (oldest) {
      patternCache.get(oldest)?.dispose();
      patternCache.delete(oldest);
    }
  }
  patternCache.set(key, tex);
  return tex;
}
