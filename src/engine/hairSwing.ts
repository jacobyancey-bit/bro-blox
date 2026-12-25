/**
 * Hair that moves. Each hairstyle carries chains of points (hair_*.glb extras). Every step they keep their speed, fall,
 * lean back toward their styled shape, keep their length, and are pushed out of the wearer's own body, which is
 * described by balls on the bones (body_*.glb extras). So pigtails and long hair come to rest on the shoulders and back.
 */
import * as THREE from 'three';

export interface HairData { stiff: number; chains: { p: number[][]; r: number[]; /** Which way this part of the hair slides off the body: +z the chest, -z the back. */ lay?: number[] }[] }
/** [bone index, x, y, z in the bone's own frame, radius] */
export interface BodyShape { balls: number[][]; bones: string[] }

/** Pull of the wind on a lock (ft/s²) for each ft/s of air past it. */
const BLOW = 0.62, STEP = 1 / 90, GRAVITY = 28, DRAG = 0.945, FASTEST = 10 * STEP, SOFT = 5 * STEP;
const q0 = new THREE.Quaternion(), qS = new THREE.Quaternion(), v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), vC = new THREE.Vector3(), m0 = new THREE.Matrix4();

export class HairSwing {
  readonly bones: THREE.Bone[] = [];
  readonly inverses: THREE.Matrix4[] = [];
  private chains: { rest: THREE.Vector3[]; r: number[]; pos: THREE.Vector3[]; prev: THREE.Vector3[]; seg: THREE.Vector3[]; len: number[]; lay: THREE.Vector3; out: THREE.Vector3 }[];
  private balls: { bone: THREE.Object3D; at: THREE.Vector3; r: number; w: THREE.Vector3 }[];
  private clock = 0;
  private wave = Math.random() * 20;
  private started = false;
  private readonly root = new THREE.Vector3();

  /** `headIn`: head space to the Head bone's own frame. */
  constructor(private scene: THREE.Object3D, private head: THREE.Object3D, private headIn: THREE.Matrix4, private data: HairData, shape: BodyShape, private chest: { bone: THREE.Object3D; upright: THREE.Quaternion }, private headBall: { at: THREE.Vector3; r: number }) {
    this.chains = data.chains.map((c) => {
      const rest = c.p.map((p) => new THREE.Vector3(p[0], p[1], p[2])), seg = rest.slice(1).map((p, i) => p.clone().sub(rest[i]));
      for (let i = 0; i < seg.length; i++) {
        const b = new THREE.Bone();
        b.name = `hair_${this.bones.length}`;
        scene.add(b);
        this.bones.push(b);
        this.inverses.push(new THREE.Matrix4().makeTranslation(-rest[i].x, -rest[i].y, -rest[i].z));
      }
      return { rest, lay: new THREE.Vector3(...(c.lay ?? [0, 0, -1])).normalize(), out: new THREE.Vector3(), r: c.r, seg, len: seg.map((s) => s.length()), pos: rest.map((p) => p.clone()), prev: rest.map((p) => p.clone()) };
    });
    this.balls = shape.balls.map(([b, x, y, z, r]) => ({ bone: scene.getObjectByName(shape.bones[b])!, at: new THREE.Vector3(x, y, z), r, w: new THREE.Vector3() }));
  }

  /** Call after the body has been posed. `dt` 0 keeps the hair where it is on the body. */
  update(dt: number, wx = 0, wz = 0): void {
    const { scene } = this;
    scene.updateWorldMatrix(true, true);
    const H = m0.copy(this.head.matrixWorld).multiply(this.headIn), S = H.getMaxScaleOnAxis();
    H.decompose(v0, q0, v1);
    const jump = this.root.distanceTo(v0) > 4;
    this.root.copy(v0);
    if (!this.started || jump) {
      for (const c of this.chains) c.rest.forEach((p, i) => { c.pos[i].copy(p).applyMatrix4(H); c.prev[i].copy(c.pos[i]); });
      this.clock = 0;
    }
    let steps = !this.started || jump ? 260 : 0;
    this.started = true;
    this.clock = Math.min(this.clock + dt, STEP * 5); this.wave += dt;
    while (this.clock >= STEP) { this.clock -= STEP; steps++; }
    if (steps) for (const b of this.balls) b.w.copy(b.at).applyMatrix4(b.bone.matrixWorld);
    this.chest.bone.getWorldQuaternion(qS).multiply(this.chest.upright);
    for (const c of this.chains) c.out.copy(c.lay).applyQuaternion(qS);
    const hb = v2.copy(this.headBall.at).applyMatrix4(H).clone();
    const breeze = Math.hypot(wx, wz) * BLOW, windy = breeze > 0.5;
    for (let s = 0; s < steps; s++) for (let ci = 0; ci < this.chains.length; ci++) {
      const c = this.chains[ci], n = c.pos.length;
      // Every lock flutters in its own time.
      const beat = windy ? 0.62 + 0.5 * Math.sin(this.wave * 7 + ci * 1.7) + 0.24 * Math.sin(this.wave * 17 + ci * 2.9) : 0;
      c.pos[0].copy(c.rest[0]).applyMatrix4(H);
      for (let i = 1; i < n; i++) {
        const p = c.pos[i], o = c.prev[i];
        v0.copy(p).sub(o).multiplyScalar(DRAG);
        if (v0.lengthSq() > FASTEST * FASTEST) v0.setLength(FASTEST);
        o.copy(p);
        p.add(v0);
        p.y -= GRAVITY * STEP * STEP;
        if (windy) { const w = BLOW * STEP * STEP * beat * (0.5 + (0.9 * i) / n); p.x += wx * w; p.z += wz * w; p.y += breeze * w * 0.3; }
        // Back toward the styled shape, firmer near the head.
        v0.copy(c.seg[i - 1]).multiplyScalar(S).applyQuaternion(q0).add(c.pos[i - 1]);
        p.lerp(v0, (windy ? this.data.stiff / (1 + breeze * 0.035) : this.data.stiff) * (1.3 - 0.8 * (i / n)));
        const pad = c.r[i] * S;
        vC.copy(p);
        for (const b of this.balls) slide(p, b.w, b.r * S + pad, c.out);
        if (i > 1) push(p, hb, this.headBall.r * S + pad);
        // Out of the body a little each step: a big correction would throw the lock over the shoulder.
        v0.copy(p).sub(vC);
        if (v0.lengthSq() > SOFT * SOFT) p.copy(vC).add(v0.setLength(SOFT));
        // Touching the body only moves hair aside. It must not fling it, so the push is taken out of the speed.
        o.add(vC.sub(p).negate());
        // Hair does not stretch, and never stands on end.
        p.y = Math.min(p.y, c.pos[i - 1].y - 0.35 * c.len[i - 1] * S);
        v0.copy(p).sub(c.pos[i - 1]);
        const l = v0.length();
        if (l > 1e-6) p.copy(c.pos[i - 1]).addScaledVector(v0, (c.len[i - 1] * S) / l);
      }
    }
    // Lay the skin joints along the chains.
    scene.getWorldQuaternion(qS).invert();
    let k = 0;
    for (const c of this.chains) for (let i = 0; i < c.seg.length; i++) {
      const b = this.bones[k++];
      v0.copy(c.seg[i]).applyQuaternion(q0).normalize();
      v1.copy(c.pos[i + 1]).sub(c.pos[i]).normalize();
      b.quaternion.setFromUnitVectors(v0, v1).multiply(q0).premultiply(qS);
      scene.worldToLocal(b.position.copy(c.pos[i]));
      b.updateMatrixWorld(true);
    }
  }
}
function push(p: THREE.Vector3, c: THREE.Vector3, r: number): void {
  const x = p.x - c.x, y = p.y - c.y, z = p.z - c.z, d2 = x * x + y * y + z * z;
  if (d2 >= r * r || d2 < 1e-9) return;
  const k = r / Math.sqrt(d2);
  p.set(c.x + x * k, c.y + y * k, c.z + z * k);
}

/** Out of the ball along `d`, so side hair falls behind or in front of a shoulder and never perches on top of it. */
function slide(p: THREE.Vector3, c: THREE.Vector3, r: number, d: THREE.Vector3): void {
  const x = p.x - c.x, y = p.y - c.y, z = p.z - c.z, d2 = x * x + y * y + z * z;
  if (d2 >= r * r) return;
  const b = x * d.x + y * d.y + z * d.z;
  p.addScaledVector(d, -b + Math.sqrt(b * b - d2 + r * r));
}

/** Fine strands running along every lock: colour and relief from one small tile. */
let strands: THREE.DataTexture | null = null;
export function strandTexture(): THREE.DataTexture {
  if (strands) return strands;
  const W = 128, H = 64, px = new Uint8Array(W * H * 4);
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const lift = Array.from({ length: W }, rnd), drift = Array.from({ length: W }, () => rnd() * Math.PI * 2);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const fine = lift[x], wide = 0.5 + 0.5 * Math.sin((x / W) * Math.PI * 14), along = 0.5 + 0.5 * Math.sin((y / H) * Math.PI * 2 + drift[x]);
    const v = 255 * (0.52 + 0.26 * fine + 0.14 * wide + 0.08 * along), i = (y * W + x) * 4;
    px[i] = px[i + 1] = px[i + 2] = v; px[i + 3] = 255;
  }
  strands = new THREE.DataTexture(px, W, H);
  strands.wrapS = strands.wrapT = THREE.RepeatWrapping;
  strands.magFilter = THREE.LinearFilter;
  strands.minFilter = THREE.LinearMipmapLinearFilter;
  strands.generateMipmaps = true;
  strands.anisotropy = 8;
  strands.needsUpdate = true;
  return strands;
}
