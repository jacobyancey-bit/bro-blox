/**
 * Puffy dust bursts at the base seam of placed / removed pieces. A fixed pool of particles (no
 * allocation per burst); the renderer draws the pool as one InstancedMesh. Pure simulation.
 */
export interface DustParticle {
  alive: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size: number;
}

export interface BurstOptions {
  /** Ring radius in feet (about half the footprint). */
  radius?: number;
  count?: number;
  /** Outward speed, ft/s. */
  speed?: number;
  /** Peak puff diameter, ft. */
  size?: number;
}

const DRAG = 4.2; // per second
const RISE_DAMP = 3.0;

export class DustSystem {
  readonly particles: DustParticle[];
  private next = 0;
  private rng: () => number;

  constructor(
    readonly capacity = 192,
    rng: () => number = Math.random
  ) {
    this.rng = rng;
    this.particles = Array.from({ length: capacity }, () => ({
      alive: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 1, size: 0,
    }));
  }

  /** Spawns a ring of puffs around (x, z) at ground height y, drifting outward and up. */
  burst(x: number, y: number, z: number, opts: BurstOptions = {}): void {
    const count = opts.count ?? 8;
    const radius = opts.radius ?? 0.9;
    const speed = opts.speed ?? 2.4;
    const size = opts.size ?? 0.55;
    const phase = this.rng() * Math.PI * 2;
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.next];
      this.next = (this.next + 1) % this.capacity; // oldest puff is recycled when the pool is full
      const a = phase + (i / count) * Math.PI * 2 + (this.rng() - 0.5) * 0.5;
      const cx = Math.cos(a);
      const cz = Math.sin(a);
      const sp = speed * (0.75 + this.rng() * 0.5);
      p.alive = true;
      p.x = x + cx * radius;
      p.y = y + 0.08;
      p.z = z + cz * radius;
      p.vx = cx * sp;
      p.vz = cz * sp;
      p.vy = 1.2 + this.rng() * 0.8;
      p.age = 0;
      p.life = 0.45 + this.rng() * 0.2;
      p.size = size * (0.8 + this.rng() * 0.4);
    }
  }

  step(dt: number): void {
    const drag = Math.exp(-DRAG * dt);
    const rise = Math.exp(-RISE_DAMP * dt);
    for (const p of this.particles) {
      if (!p.alive) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.alive = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vx *= drag;
      p.vz *= drag;
      p.vy *= rise;
    }
  }

  /** Current diameter of a particle: puffs up fast, then shrinks away. 0 when dead. */
  static sizeOf(p: DustParticle): number {
    if (!p.alive) return 0;
    const t = p.age / p.life;
    const grow = Math.min(1, t / 0.25);
    const fade = 1 - Math.max(0, (t - 0.25) / 0.75);
    return p.size * (0.4 + 0.6 * grow) * fade;
  }

  get aliveCount(): number {
    let n = 0;
    for (const p of this.particles) if (p.alive) n++;
    return n;
  }
}
