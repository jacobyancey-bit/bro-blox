/**
 * Damped spring (Hooke + viscous damping), stepped with fixed sub-steps so it stays stable at any frame rate.
 * Pure and framework-free; used for pop-ins and squash-and-stretch on VISUAL transforms only.
 */
export interface SpringConfig {
  stiffness: number;
  damping: number;
}

/**
 * Presets from the feel spec. Damping ratio ζ = damping / (2·√stiffness):
 * crisp ≈ 0.52 (small overshoot), heavy ≈ 0.75 (barely any), bouncy ≈ 0.32 (wobbly).
 */
export const SPRING_PRESETS = {
  /** Crisp UI / small props */
  crisp: { stiffness: 300, damping: 18 },
  /** Heavy concrete / walls */
  heavy: { stiffness: 180, damping: 20 },
  /** Bouncy, living props (foliage, lanterns, signs) */
  bouncy: { stiffness: 90, damping: 6 },
} as const satisfies Record<string, SpringConfig>;

export type SpringPreset = keyof typeof SPRING_PRESETS;

const MAX_SUBSTEP = 1 / 240;
const MAX_DT = 0.1; // a hitch longer than this is treated as 0.1 s, so springs never explode after a tab switch

export class Spring {
  value: number;
  velocity = 0;
  target: number;
  stiffness: number;
  damping: number;

  constructor(value: number, target: number, config: SpringConfig) {
    this.value = value;
    this.target = target;
    this.stiffness = config.stiffness;
    this.damping = config.damping;
  }

  /** Advances by dt seconds (semi-implicit Euler, sub-stepped). Returns the new value. */
  step(dt: number): number {
    let remaining = Math.min(Math.max(dt, 0), MAX_DT);
    while (remaining > 1e-9) {
      const h = Math.min(MAX_SUBSTEP, remaining);
      const accel = -this.stiffness * (this.value - this.target) - this.damping * this.velocity;
      this.velocity += accel * h;
      this.value += this.velocity * h;
      remaining -= h;
    }
    return this.value;
  }

  isSettled(eps = 1e-3): boolean {
    return Math.abs(this.value - this.target) < eps && Math.abs(this.velocity) < eps * 10;
  }

  /** Jumps to the target and stops. */
  snap(): void {
    this.value = this.target;
    this.velocity = 0;
  }
}

/**
 * Volume-preserving squash and stretch for a vertical stretch factor q: (1/√q, q, 1/√q), so x·y·z = 1.
 * q is clamped to stay positive.
 */
export function squashScale(q: number): [number, number, number] {
  const y = Math.max(0.2, q);
  const xz = 1 / Math.sqrt(y);
  return [xz, y, xz];
}
