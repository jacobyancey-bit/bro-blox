import { describe, expect, it } from 'vitest';
import {
  AVATAR_EXPRESSIONS,
  BLINK_MAX_GAP_MS,
  BLINK_MIN_GAP_MS,
  BLINK_MS,
  BUMP_COOLDOWN_MS,
  BlinkClock,
  BumpDetector,
  HAPPY_PULSE_MS,
  SURPRISED_PULSE_MS,
  avatarExpressionSignals,
  blinkClosure,
  expressionBlinks,
  nextBlinkDelayMs,
  pulseExpression,
  quantizeBlink,
  restKindOf,
  selectExpression,
  type ExpressionInputs,
} from '../avatarExpression';
import { faceStateKey, renderExpressiveFace, resolveFace } from '../avatarFaceV1';
import { DEFAULT_AVATAR_APPEARANCE } from '../avatarAppearance';
import type { FaceCanvas2DLike } from '../faceCompositor';

const base: ExpressionInputs = {
  now: 10_000,
  preview: null,
  happyUntil: 0,
  surprisedUntil: 0,
  resting: null,
  dragging: false,
  demolishing: false,
  swing: 0,
};

describe('expression state selection', () => {
  it('is idle with nothing going on', () => {
    expect(selectExpression(base)).toBe('idle');
  });

  it('maps each gameplay state to its expression', () => {
    expect(selectExpression({ ...base, happyUntil: base.now + 1 })).toBe('happy'); // placed a tile / opened a door
    expect(selectExpression({ ...base, resting: 'sofa' })).toBe('happy');
    expect(selectExpression({ ...base, resting: 'bench' })).toBe('happy');
    expect(selectExpression({ ...base, resting: 'bed' })).toBe('sleepy');
    expect(selectExpression({ ...base, dragging: true })).toBe('focused');
    expect(selectExpression({ ...base, demolishing: true })).toBe('focused');
    expect(selectExpression({ ...base, swing: 0.8 })).toBe('focused');
    expect(selectExpression({ ...base, surprisedUntil: base.now + 1 })).toBe('surprised');
    expect(selectExpression({ ...base, resting: 'other' })).toBe('idle');
  });

  it('follows the priority preview > surprised > sleepy > focused (drag) > happy pulse > swing > seated', () => {
    const everything: ExpressionInputs = {
      ...base,
      happyUntil: base.now + 1,
      surprisedUntil: base.now + 1,
      resting: 'bed',
      dragging: true,
      swing: 1,
    };
    expect(selectExpression({ ...everything, preview: 'happy' })).toBe('happy');
    expect(selectExpression(everything)).toBe('surprised');
    expect(selectExpression({ ...everything, surprisedUntil: 0 })).toBe('sleepy');
    expect(selectExpression({ ...everything, surprisedUntil: 0, resting: null })).toBe('focused');
    // A brush stroke places tiles (happy pulses) but she stays focused until the drag ends
    expect(selectExpression({ ...base, dragging: true, happyUntil: base.now + 1 })).toBe('focused');
    expect(selectExpression({ ...base, happyUntil: base.now + 1, swing: 1 })).toBe('happy');
    expect(selectExpression({ ...base, swing: 1, resting: 'sofa' })).toBe('focused');
  });

  it('pulses expire on their own', () => {
    const t = 50_000;
    avatarExpressionSignals.happyUntil = 0;
    avatarExpressionSignals.surprisedUntil = 0;
    pulseExpression('happy', t);
    pulseExpression('surprised', t);
    const at = (now: number) => selectExpression({ ...base, now, ...avatarExpressionSignals });
    expect(at(t + 10)).toBe('surprised');
    expect(at(t + SURPRISED_PULSE_MS + 1)).toBe('happy');
    expect(at(t + HAPPY_PULSE_MS + 1)).toBe('idle');
    // A later, shorter pulse never cuts an earlier one short
    pulseExpression('happy', t - 1000);
    expect(avatarExpressionSignals.happyUntil).toBe(t + HAPPY_PULSE_MS);
  });

  it('reads sofa / bench / bed from life activities', () => {
    expect(restKindOf(null)).toBeNull();
    expect(restKindOf({ pose: 'lie', actionId: 'sleep', status: 'Sleeping… sweet dreams' })).toBe('bed');
    expect(restKindOf({ pose: 'lie', actionId: 'tile-lie-bed_double', status: 'Resting on the bed_double' })).toBe('bed');
    expect(restKindOf({ pose: 'lie', actionId: 'bath', status: 'Bubble bath time' })).toBe('other');
    expect(restKindOf({ pose: 'sit', actionId: 'tile-sit-sofa', status: 'Sitting on the sofa' })).toBe('sofa');
    expect(restKindOf({ pose: 'sit', actionId: 'tile-sit-park_bench', status: 'Sitting on the park bench' })).toBe('bench');
    expect(restKindOf({ pose: 'sit', actionId: 'sit', status: 'Relaxing', furnitureId: 'velvet-couch-2' })).toBe('sofa');
    expect(restKindOf({ pose: 'sit', actionId: 'eat', status: 'Snack time at the table' })).toBe('other');
    expect(restKindOf({ pose: 'sit', actionId: 'tile-sit-sofa', exiting: true })).toBeNull();
    expect(restKindOf({ pose: 'hammer', actionId: 'frame' })).toBeNull();
  });
});

describe('blinking', () => {
  it('waits 3–5 s between blinks', () => {
    expect(nextBlinkDelayMs(() => 0)).toBe(BLINK_MIN_GAP_MS);
    expect(nextBlinkDelayMs(() => 1)).toBe(BLINK_MAX_GAP_MS);
    expect(BLINK_MIN_GAP_MS).toBe(3000);
    expect(BLINK_MAX_GAP_MS).toBe(5000);
    for (let i = 0; i < 50; i++) {
      const d = nextBlinkDelayMs();
      expect(d).toBeGreaterThanOrEqual(3000);
      expect(d).toBeLessThanOrEqual(5000);
    }
  });

  it('closes and opens smoothly', () => {
    expect(blinkClosure(-1)).toBe(0);
    expect(blinkClosure(0)).toBe(0);
    expect(blinkClosure(BLINK_MS / 2)).toBeCloseTo(1, 6);
    expect(blinkClosure(BLINK_MS / 4)).toBeGreaterThan(0.5);
    expect(blinkClosure(BLINK_MS / 4)).toBeLessThan(1);
    expect(blinkClosure(BLINK_MS)).toBe(0);
  });

  it('the clock blinks once per gap and schedules the next one', () => {
    const clock = new BlinkClock(0, () => 0.5); // 4 s gaps
    expect(clock.nextStart).toBe(4000);
    expect(clock.update(3999)).toBe(0);
    expect(clock.update(4000 + BLINK_MS / 2)).toBeCloseTo(1, 6);
    expect(clock.update(4000 + BLINK_MS)).toBe(0);
    expect(clock.nextStart).toBe(4000 + BLINK_MS + 4000);
  });

  it('quantises the closure so the canvas repaints only a few times per blink', () => {
    expect(new Set([0, 0.1, 0.3, 0.5, 0.7, 1].map(quantizeBlink))).toEqual(new Set([0, 0.5, 1]));
  });

  it('only open-eyed expressions blink', () => {
    expect(AVATAR_EXPRESSIONS.filter(expressionBlinks)).toEqual(['idle', 'focused', 'surprised']);
  });
});

describe('collision bump detection', () => {
  it('fires once when free walking suddenly stops, not while pushing on or sliding', () => {
    const d = new BumpDetector();
    expect(d.update(5, 5, 0)).toBe(false); // walking freely
    expect(d.update(5, 0.2, 16)).toBe(true); // smack
    expect(d.update(5, 0.1, 32)).toBe(false); // still pushing into the wall
    expect(d.update(5, 4, 3000)).toBe(false); // sliding along it
    const slide = new BumpDetector();
    for (let t = 0; t < 1000; t += 16) expect(slide.update(5, 3.2, t)).toBe(false);
  });

  it('ignores standing still / creeping, and respects the cooldown', () => {
    const d = new BumpDetector();
    expect(d.update(1, 1, 0)).toBe(false);
    expect(d.update(1, 0, 16)).toBe(false);
    expect(d.update(5, 5, 100)).toBe(false);
    expect(d.update(5, 0, 116)).toBe(true);
    expect(d.update(5, 5, 200)).toBe(false);
    expect(d.update(5, 0, 216)).toBe(false); // inside the cooldown
    expect(d.update(5, 5, 116 + BUMP_COOLDOWN_MS)).toBe(false);
    expect(d.update(5, 0, 132 + BUMP_COOLDOWN_MS)).toBe(true);
  });
});

function mockCtx() {
  const ops: string[] = [];
  const fills = new Set<string>();
  let fill: unknown = '#000';
  const ctx = {
    get fillStyle() {
      return fill as string;
    },
    set fillStyle(v: string | CanvasGradient | CanvasPattern) {
      fill = v;
      if (typeof v === 'string') fills.add(v.toLowerCase());
    },
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'round' as CanvasLineCap,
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
    createRadialGradient: () => ({ addColorStop: () => {} }) as unknown as CanvasGradient,
  } satisfies FaceCanvas2DLike;
  return { ctx, ops, fills };
}

describe('expressive face canvas', () => {
  const face = DEFAULT_AVATAR_APPEARANCE;

  it('bends the chosen styles per expression', () => {
    expect(resolveFace(face, 'idle')).toMatchObject({ eyes: 'open', openness: 1, mouth: 'smile' });
    expect(resolveFace(face, 'happy')).toMatchObject({ eyes: 'smile_closed', mouth: 'grin' });
    expect(resolveFace({ ...face, mouthStyle: 'cat' }, 'happy').mouth).toBe('cat');
    expect(resolveFace(face, 'sleepy')).toMatchObject({ eyes: 'sleep_closed' });
    const focused = resolveFace(face, 'focused');
    expect(focused.openness).toBeLessThan(1);
    expect(focused.browTilt).toBeGreaterThan(0);
    const surprised = resolveFace(face, 'surprised');
    expect(surprised).toMatchObject({ eyes: 'open', mouth: 'o' });
    expect(surprised.browLift).toBeLessThan(0);
    expect(surprised.eyeScale).toBeGreaterThan(1);
  });

  it('a blink closes open eyes, and the base eye style still shows when idle', () => {
    expect(resolveFace(face, 'idle', 1).eyes).toBe('blink_closed');
    expect(resolveFace(face, 'idle', 0.5).openness).toBeCloseTo(0.5, 6);
    expect(resolveFace({ ...face, eyeStyle: 'happy' }, 'idle').eyes).toBe('smile_closed');
    expect(resolveFace({ ...face, eyeStyle: 'sleepy' }, 'idle').openness).toBeLessThan(1);
  });

  it('paints every expression × eye style with the eye colour and only clears (transparent overlay)', () => {
    for (const expr of AVATAR_EXPRESSIONS) {
      for (const eyeStyle of ['round', 'sparkle', 'happy', 'sleepy', 'glasses'] as const) {
        const { ctx, ops, fills } = mockCtx();
        renderExpressiveFace(ctx, 256, { ...face, eyeStyle, eyeColor: '#3e7b58' }, expr, 0);
        expect(ops[0]).toBe('clearRect');
        expect(ops).not.toContain('fillRect');
        const eyesOpen = resolveFace({ ...face, eyeStyle }, expr).eyes === 'open';
        expect(fills.has('#3e7b58'), `${expr}/${eyeStyle}`).toBe(eyesOpen);
      }
    }
  });

  it('redraw key changes with expression, blink and styles', () => {
    const k = faceStateKey(face, 'idle', 0);
    expect(faceStateKey(face, 'idle', 0)).toBe(k);
    expect(faceStateKey(face, 'happy', 0)).not.toBe(k);
    expect(faceStateKey(face, 'idle', 0.5)).not.toBe(k);
    expect(faceStateKey({ ...face, eyeColor: '#000000' }, 'idle', 0)).not.toBe(k);
  });
});
