/**
 * Expressive 2D face for the modular avatar: eyes (with eye colour), brows, mouth and blush / freckles,
 * drawn in layers onto a transparent canvas that CozyAvatar wraps on its curved face patch. The live
 * expression and the blink amount bend the styles (happy squints, sleepy lids, focused brows…).
 *
 * Same canvas layout as faceCompositor.ts (eyes at v 0.44, brows 0.32, blush 0.59, mouth 0.67), which is
 * what the hair-clearance tests in avatarFaceLayout.ts protect.
 */
import type { FaceCanvas2DLike } from './faceCompositor';
import type { AvatarAppearance } from './avatarAppearance';
import type { AvatarExpression } from './avatarExpression';

export const FACE_LAYOUT = {
  eyeY: 0.44,
  eyeXs: [0.34, 0.66] as const,
  browY: 0.32,
  blushY: 0.59,
  blushXs: [0.25, 0.75] as const,
  mouthY: 0.67,
} as const;

const LASH = '#2d221c';
const PUPIL = '#1b1715';
const SCLERA = '#fcfaf7';
const LIP = '#6e4234';
const MOUTH_FILL = '#e58a7e';
const GLASSES_FRAME = '#3c2f2f';

type FaceSpec = Pick<AvatarAppearance, 'eyeStyle' | 'eyeColor' | 'browStyle' | 'mouthStyle' | 'blushStyle' | 'hairColor'>;

/** How the eyes are drawn for this look + expression. */
export type EyeShape = 'open' | 'smile_closed' | 'sleep_closed' | 'blink_closed';

export interface ResolvedFace {
  eyes: EyeShape;
  /** Eye opening 0..1 (1 = full round eye), already including the blink. */
  openness: number;
  /** Sclera size multiplier (surprised widens). */
  eyeScale: number;
  /** Iris size relative to the eye (surprised shrinks the pupil). */
  irisScale: number;
  /** Brow lift in canvas fractions (negative = up). */
  browLift: number;
  /** Inner-end brow tilt (positive = inner ends down, cross / focused). */
  browTilt: number;
  mouth: 'smile' | 'grin' | 'cat' | 'neutral' | 'o' | 'flat';
  blushAlpha: number;
}

/** The pure decision table: what each expression does to the player's chosen styles. */
export function resolveFace(face: FaceSpec, expression: AvatarExpression, blink = 0): ResolvedFace {
  const baseOpen = face.eyeStyle === 'sleepy' ? 0.55 : 1;
  const baseBlush = face.blushStyle === 'soft' ? 0.58 : 0;
  const r: ResolvedFace = {
    eyes: face.eyeStyle === 'happy' ? 'smile_closed' : 'open',
    openness: baseOpen,
    eyeScale: 1,
    irisScale: 1,
    browLift: 0,
    browTilt: 0,
    mouth: face.mouthStyle,
    blushAlpha: baseBlush,
  };
  switch (expression) {
    case 'happy':
      r.eyes = 'smile_closed';
      r.browLift = -0.014;
      r.mouth = face.mouthStyle === 'cat' ? 'cat' : 'grin';
      r.blushAlpha = Math.max(baseBlush, 0.4) + 0.12;
      break;
    case 'sleepy':
      r.eyes = 'sleep_closed';
      r.browLift = 0.01;
      r.mouth = 'neutral';
      break;
    case 'focused':
      r.openness = Math.min(baseOpen, 0.62);
      r.browTilt = 0.022;
      r.browLift = 0.006;
      r.mouth = 'flat';
      if (r.eyes === 'smile_closed') r.eyes = 'open';
      break;
    case 'surprised':
      r.eyes = 'open';
      r.openness = 1;
      r.eyeScale = 1.18;
      r.irisScale = 0.7;
      r.browLift = -0.036;
      r.mouth = 'o';
      break;
    case 'idle':
    default:
      break;
  }
  if (r.eyes === 'open' && blink > 0) {
    r.openness *= 1 - blink;
    if (r.openness < 0.12) r.eyes = 'blink_closed';
  }
  return r;
}

/** Redraw key: the canvas only needs repainting when one of these changes. */
export function faceStateKey(face: FaceSpec, expression: AvatarExpression, blink: number): string {
  return [face.eyeStyle, face.eyeColor, face.browStyle, face.mouthStyle, face.blushStyle, face.hairColor, expression, blink].join('|');
}

/** Paints the whole face (clears first). */
export function renderExpressiveFace(
  ctx: FaceCanvas2DLike,
  size: number,
  face: FaceSpec,
  expression: AvatarExpression,
  blink = 0
): ResolvedFace {
  const s = size;
  const f = resolveFace(face, expression, blink);
  ctx.globalAlpha = 1;
  ctx.clearRect?.(0, 0, s, s);
  ctx.lineCap = 'round';

  // 1. Blush
  if (f.blushAlpha > 0) {
    const r = s * 0.085;
    for (const bx of FACE_LAYOUT.blushXs) {
      const x = s * bx;
      const y = s * FACE_LAYOUT.blushY;
      const g = ctx.createRadialGradient(x, y, r * 0.1, x, y, r);
      g.addColorStop(0, `rgba(242, 140, 148, ${f.blushAlpha.toFixed(2)})`);
      g.addColorStop(1, 'rgba(242, 140, 148, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 2. Freckles
  if (face.blushStyle === 'freckles') {
    ctx.fillStyle = '#9c6b4e';
    ctx.globalAlpha = 0.7;
    for (const [fx, fy] of [[0.27, 0.56], [0.31, 0.585], [0.355, 0.56], [0.645, 0.56], [0.69, 0.585], [0.73, 0.56]] as const) {
      ctx.beginPath();
      ctx.arc(s * fx, s * fy, s * 0.009, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // 3. Eyes
  const eyeY = s * FACE_LAYOUT.eyeY;
  for (const exf of FACE_LAYOUT.eyeXs) {
    drawEye(ctx, s, s * exf, eyeY, face, f);
  }

  // 4. Glasses (part of the eye style, so they follow every expression)
  if (face.eyeStyle === 'glasses') {
    ctx.strokeStyle = GLASSES_FRAME;
    ctx.lineWidth = s * 0.013;
    for (const exf of FACE_LAYOUT.eyeXs) {
      ctx.beginPath();
      ctx.arc(s * exf, eyeY + s * 0.004, s * 0.088, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(s * (FACE_LAYOUT.eyeXs[0] + 0.088), eyeY - s * 0.006);
    ctx.quadraticCurveTo(s * 0.5, eyeY - s * 0.026, s * (FACE_LAYOUT.eyeXs[1] - 0.088), eyeY - s * 0.006);
    ctx.stroke();
  }

  // 5. Brows (hair colour)
  if (face.browStyle !== 'none') {
    ctx.strokeStyle = face.hairColor;
    ctx.lineWidth = s * 0.019;
    const by = s * (FACE_LAYOUT.browY + f.browLift);
    for (let i = 0; i < 2; i++) {
      const ex = s * FACE_LAYOUT.eyeXs[i];
      const inner = i === 0 ? 1 : -1; // direction towards the nose
      const w = s * 0.056;
      const innerX = ex + inner * w;
      const outerX = ex - inner * w;
      const tilt = s * f.browTilt;
      ctx.beginPath();
      if (face.browStyle === 'determined') {
        ctx.moveTo(outerX, by - s * 0.004);
        ctx.lineTo(innerX, by + s * 0.014 + tilt);
      } else if (face.browStyle === 'arched') {
        ctx.moveTo(innerX, by + s * 0.01 + tilt);
        ctx.quadraticCurveTo(ex - inner * s * 0.012, by - s * 0.044, outerX, by + s * 0.008);
      } else {
        ctx.moveTo(innerX, by + s * 0.01 + tilt);
        ctx.quadraticCurveTo(ex, by - s * 0.022, outerX, by + s * 0.01);
      }
      ctx.stroke();
    }
  }

  // 6. Mouth
  drawMouth(ctx, s, f.mouth);
  return f;
}

function drawEye(ctx: FaceCanvas2DLike, s: number, ex: number, eyeY: number, face: FaceSpec, f: ResolvedFace): void {
  ctx.strokeStyle = LASH;
  ctx.lineCap = 'round';
  if (f.eyes === 'smile_closed') {
    // ^ ^ happy squint
    ctx.lineWidth = s * 0.022;
    ctx.beginPath();
    ctx.arc(ex, eyeY + s * 0.025, s * 0.052, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
    return;
  }
  if (f.eyes === 'sleep_closed' || f.eyes === 'blink_closed') {
    // ‿ closed lid with a couple of tiny lashes when asleep
    ctx.lineWidth = s * 0.02;
    ctx.beginPath();
    ctx.arc(ex, eyeY - s * 0.022, s * 0.05, Math.PI * 0.18, Math.PI * 0.82);
    ctx.stroke();
    if (f.eyes === 'sleep_closed') {
      ctx.lineWidth = s * 0.01;
      const side = ex < s * 0.5 ? -1 : 1;
      ctx.beginPath();
      ctx.moveTo(ex + side * s * 0.04, eyeY + s * 0.012);
      ctx.lineTo(ex + side * s * 0.058, eyeY + s * 0.026);
      ctx.stroke();
    }
    return;
  }

  const rx = s * (face.eyeStyle === 'sparkle' ? 0.052 : 0.058) * f.eyeScale;
  const ryFull = s * (face.eyeStyle === 'sparkle' ? 0.072 : 0.058) * f.eyeScale;
  const ry = Math.max(ryFull * f.openness, s * 0.006);
  // Partly closed eyes keep the lower lid in place and drop the upper one.
  const cy = eyeY + (ryFull - ry) * 0.55;

  ctx.fillStyle = SCLERA;
  ctx.beginPath();
  ctx.ellipse(ex, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();

  const irisR = Math.min(rx, ryFull) * 0.78 * f.irisScale;
  const irisRy = Math.min(irisR, ry * 0.95);
  ctx.fillStyle = face.eyeColor;
  ctx.beginPath();
  ctx.ellipse(ex, cy + s * 0.004, irisR, irisRy, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = PUPIL;
  ctx.beginPath();
  ctx.ellipse(ex, cy + s * 0.004, irisR * 0.48, irisRy * 0.48, 0, 0, Math.PI * 2);
  ctx.fill();

  if (f.openness > 0.35) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - irisR * 0.34, cy - irisRy * 0.32, irisR * 0.28, 0, Math.PI * 2);
    ctx.fill();
    if (face.eyeStyle === 'sparkle') {
      ctx.beginPath();
      ctx.arc(ex + irisR * 0.28, cy + irisRy * 0.3, irisR * 0.14, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Upper lid / lash line (heavier when the eye is half shut)
  ctx.strokeStyle = LASH;
  ctx.lineWidth = s * (f.openness < 0.8 ? 0.02 : 0.014);
  ctx.beginPath();
  ctx.ellipse(ex, cy - ry * 0.12, rx * 1.04, Math.max(ry * 0.92, s * 0.004), 0, Math.PI * 1.1, Math.PI * 1.9);
  ctx.stroke();
}

function drawMouth(ctx: FaceCanvas2DLike, s: number, mouth: ResolvedFace['mouth']): void {
  const my = s * FACE_LAYOUT.mouthY;
  ctx.strokeStyle = LIP;
  ctx.lineWidth = s * 0.017;
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (mouth === 'smile') {
    ctx.moveTo(s * 0.43, my);
    ctx.quadraticCurveTo(s * 0.5, my + s * 0.05, s * 0.57, my);
    ctx.stroke();
  } else if (mouth === 'grin') {
    ctx.fillStyle = MOUTH_FILL;
    ctx.moveTo(s * 0.42, my - s * 0.005);
    ctx.quadraticCurveTo(s * 0.5, my + s * 0.08, s * 0.58, my - s * 0.005);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (mouth === 'cat') {
    // ω
    ctx.moveTo(s * 0.44, my - s * 0.004);
    ctx.quadraticCurveTo(s * 0.47, my + s * 0.032, s * 0.5, my + s * 0.002);
    ctx.quadraticCurveTo(s * 0.53, my + s * 0.032, s * 0.56, my - s * 0.004);
    ctx.stroke();
  } else if (mouth === 'o') {
    ctx.fillStyle = '#d97b73';
    ctx.ellipse(s * 0.5, my + s * 0.015, s * 0.026, s * 0.034, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (mouth === 'flat') {
    ctx.moveTo(s * 0.465, my + s * 0.012);
    ctx.lineTo(s * 0.535, my + s * 0.008);
    ctx.stroke();
  } else {
    ctx.moveTo(s * 0.45, my + s * 0.01);
    ctx.quadraticCurveTo(s * 0.5, my + s * 0.022, s * 0.55, my + s * 0.01);
    ctx.stroke();
  }
}
