import { describe, it, expect } from 'vitest';
import {
  computeFaceHash,
  renderFaceToContext,
  type FaceCanvas2DLike,
} from '../faceCompositor';
import {
  BROW_STYLES,
  DEFAULT_APPEARANCE_V2,
  EYE_STYLES,
  MOUTH_STYLES,
} from '../../types/appearanceV2';
import { CHEEK_DECALS, FABRIC_PATTERNS } from '../../types/character';
import { renderFashionPatternToContext, type PatternCanvas2DLike } from '../fashionPatternTextures';

function makeMockCtx() {
  const ops: string[] = [];
  const colorsUsed = new Set<string>();
  let fillStyleVal: string | CanvasGradient | CanvasPattern = '#000';
  let strokeStyleVal: string | CanvasGradient | CanvasPattern = '#000';
  const ctx: FaceCanvas2DLike = {
    get fillStyle() {
      return fillStyleVal;
    },
    set fillStyle(v) {
      fillStyleVal = v;
      if (typeof v === 'string') colorsUsed.add(v.toLowerCase());
    },
    get strokeStyle() {
      return strokeStyleVal;
    },
    set strokeStyle(v) {
      strokeStyleVal = v;
      if (typeof v === 'string') colorsUsed.add(v.toLowerCase());
    },
    lineWidth: 1,
    lineCap: 'round',
    globalAlpha: 1,
    fillRect: () => ops.push('fillRect'),
    clearRect: () => ops.push('clearRect'),
    beginPath: () => ops.push('beginPath'),
    closePath: () => ops.push('closePath'),
    arc: () => ops.push('arc'),
    ellipse: () => ops.push('ellipse'),
    moveTo: () => ops.push('moveTo'),
    lineTo: () => ops.push('lineTo'),
    quadraticCurveTo: () => ops.push('quadraticCurveTo'),
    fill: () => ops.push('fill'),
    stroke: () => ops.push('stroke'),
    createRadialGradient: () =>
      ({
        addColorStop: () => {},
      }) as unknown as CanvasGradient,
  };
  return { ctx, ops, colorsUsed };
}

describe('2D Face Compositor (Phase 2)', () => {
  it('produces unique deterministic hashes whenever any face, skin, or hair color field changes', () => {
    const base = computeFaceHash(DEFAULT_APPEARANCE_V2.face, '#f3cfb3', '#5c3c28');
    const diffEye = computeFaceHash(
      { ...DEFAULT_APPEARANCE_V2.face, eyeColor: '#3b6ea5' },
      '#f3cfb3',
      '#5c3c28'
    );
    const diffBlush = computeFaceHash(
      { ...DEFAULT_APPEARANCE_V2.face, hasBlush: false },
      '#f3cfb3',
      '#5c3c28'
    );
    expect(base).not.toBe(diffEye);
    expect(base).not.toBe(diffBlush);
    expect(computeFaceHash(DEFAULT_APPEARANCE_V2.face, '#f3cfb3', '#5c3c28')).toBe(base);
  });

  it('renders all 4 eye styles, 3 brow styles, 4 mouth styles, blush, and freckles cleanly with player tint colors', () => {
    for (const eye of EYE_STYLES) {
      for (const brow of BROW_STYLES) {
        for (const mouth of MOUTH_STYLES) {
          const { ctx, ops, colorsUsed } = makeMockCtx();
          renderFaceToContext(
            ctx,
            512,
            {
              eyeStyle: eye.id,
              eyeColor: '#3b6ea5',
              browStyle: brow.id,
              mouthStyle: mouth.id,
              hasBlush: true,
              hasFreckles: true,
            },
            '#e0ac82',
            '#2e1f18'
          );
          expect(ops.length).toBeGreaterThan(15);
          expect(colorsUsed.has('#e0ac82')).toBe(true); // skinTone base
          expect(colorsUsed.has('#3b6ea5')).toBe(true); // eyeColor tint
          expect(colorsUsed.has('#2e1f18')).toBe(true); // hairColor brows
          expect(colorsUsed.has('#9c6b4e')).toBe(true); // freckles
        }
      }
    }
  });

  it('supports transparent background mode for seamless spherical CozyAvatar face overlay', () => {
    const { ctx, ops, colorsUsed } = makeMockCtx();
    renderFaceToContext(ctx, 512, DEFAULT_APPEARANCE_V2.face, '#f3cfb3', '#5c3c28', true);
    expect(ops).toContain('clearRect');
    expect(ops).not.toContain('fillRect');
    expect(colorsUsed.has('#f3cfb3')).toBe(false);
    expect(colorsUsed.has(DEFAULT_APPEARANCE_V2.face.eyeColor)).toBe(true);
  });

  it('renders Dress-to-Impress glam face accents (soft lashes, cheek stickers, lip tints) with unique hashes', () => {
    const baseHash = computeFaceHash(DEFAULT_APPEARANCE_V2.face, '#f3cfb3', '#5c3c28');
    for (const decal of CHEEK_DECALS) {
      const { ctx, ops, colorsUsed } = makeMockCtx();
      const face = {
        ...DEFAULT_APPEARANCE_V2.face,
        hasLashes: true,
        cheekDecal: decal.id,
        lipColor: '#d46a84',
      };
      renderFaceToContext(ctx, 512, face, '#f3cfb3', '#5c3c28', true);
      expect(ops.length).toBeGreaterThan(20);
      expect(colorsUsed.has('#d46a84')).toBe(true);
      expect(computeFaceHash(face, '#f3cfb3', '#5c3c28')).not.toBe(baseHash);
    }
  });

  it('renders all 6 Dress-to-Impress clothing fabric patterns cleanly onto a tileable canvas', () => {
    for (const fp of FABRIC_PATTERNS) {
      const ops: string[] = [];
      const pCtx: PatternCanvas2DLike = {
        fillStyle: '#fff',
        strokeStyle: '#000',
        lineWidth: 1,
        globalAlpha: 1,
        fillRect: () => ops.push('fillRect'),
        beginPath: () => ops.push('beginPath'),
        closePath: () => ops.push('closePath'),
        arc: () => ops.push('arc'),
        moveTo: () => ops.push('moveTo'),
        lineTo: () => ops.push('lineTo'),
        fill: () => ops.push('fill'),
      };
      renderFashionPatternToContext(pCtx, 256, fp.id, '#5b7fa6');
      expect(ops[0]).toBe('fillRect');
      if (fp.id !== 'solid') {
        expect(ops.length).toBeGreaterThan(3);
      }
    }
  });
});
