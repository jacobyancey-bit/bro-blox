/** The mechanic shop's building and equipment as solid shapes, colours painted on, merged into a few draw calls. Feet, in town coordinates. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BALANCER, BAYS, DESK, GARAGE, POST_X, SERVICES, TYRE_MACHINE } from '../../engine/downtown/garage';
import { box, tint } from './shapes';

type G = THREE.BufferGeometry;
const { x0, x1, z0, z1, top } = GARAGE, CX = (x0 + x1) / 2, V = (x: number, y: number) => new THREE.Vector2(x, y);
export const join = (g: G[]) => mergeGeometries(g.map((q) => { const k = q.index ? q.toNonIndexed() : q; k.deleteAttribute('uv'); return k; }));
/** Upright post. */
const rod = (r0: number, r1: number, h: number, x: number, y: number, z: number, c: string, n = 24) => tint(new THREE.CylinderGeometry(r1, r0, h, n).translate(x, y + h / 2, z), c);
/** Lying along x or z. */
const bar = (r: number, l: number, axis: 'x' | 'z', x: number, y: number, z: number, c: string, n = 20) => tint((axis === 'x' ? new THREE.CylinderGeometry(r, r, l, n).rotateZ(Math.PI / 2) : new THREE.CylinderGeometry(r, r, l, n).rotateX(Math.PI / 2)).translate(x, y, z), c);
const spun = (pts: [number, number][], x: number, y: number, z: number, c: string, n = 32) => tint(new THREE.LatheGeometry(pts.map(([a, b]) => V(a, b)), n).translate(x, y, z), c);
export const hose = (pts: [number, number, number][], r: number, c: string, seg = 40) => tint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), seg, r, 9), c);
const ring = (R: number, r: number, axis: 'x' | 'y' | 'z', x: number, y: number, z: number, c: string) => { const g = new THREE.TorusGeometry(R, r, 10, 36); if (axis === 'y') g.rotateX(Math.PI / 2); if (axis === 'x') g.rotateY(Math.PI / 2); return tint(g.translate(x, y, z), c); };

/** Ribbed metal wall, seen from one side only so the camera can look in from outside. Faces +z before it is turned. */
function ribbed(w: number, y0: number, y1: number, c: string): G {
  const p = 0.75, n = Math.round(w / p), xs: [number, number][] = [];
  for (let i = 0; i < n; i++) { const a = -w / 2 + (i * w) / n, s = w / n; xs.push([a, 0], [a + s * 0.5, 0], [a + s * 0.6, 0.09], [a + s * 0.9, 0.09]); } xs.push([w / 2, 0]);
  const pos: number[] = []; for (let i = 0; i < xs.length - 1; i++) { const [a, d] = xs[i], [b, e] = xs[i + 1]; pos.push(a, y0, d, b, y0, e, b, y1, e, a, y0, d, b, y1, e, a, y1, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return tint(g, c);
}
const wall = (w: number, turn: number, x: number, z: number, y0: number, y1: number, c: string) => ribbed(w, y0, y1, c).rotateY(turn).translate(x, 0, z);
const H = Math.PI / 2, D = z1 - z0, W = x1 - x0, MZ = (z0 + z1) / 2, DOOR = 10.6;
const CREAM = '#e6dfcf', TEAL = '#2f6f73', TEAL_D = '#245a5e', STEEL = '#8d949c', DARK = '#2a2e33', RED = '#b23a2b', YEL = '#e2b13a';

/** Everything seen from inside: walls, block footing, roof beams, light rails, pipes. */
export const inside = (): G => join([
  wall(D, H, x0 + 0.36, MZ, 4, top, CREAM), wall(D, -H, x1 - 0.36, MZ, 4, top, CREAM), wall(W, Math.PI, CX, z1 - 0.36, 4, top, CREAM),
  // The mortar behind the blocks.
  box(0.04, 4, D - 0.7, 0.01, x0 + 0.38, 2, MZ, '#c7c3b6'), box(0.04, 4, D - 0.7, 0.01, x1 - 0.38, 2, MZ, '#c7c3b6'), box(W - 0.7, 4, 0.04, 0.01, CX, 2, z1 - 0.38, '#c7c3b6'),
  // Painted block to shoulder height with a rail on top.
  ...[[x0 + 0.42, 1], [x1 - 0.42, -1]].flatMap(([x, s]) => Array.from({ length: 6 }, (_, r) => Array.from({ length: 17 }, (_, i) => box(0.12, 0.63, 1.3, 0.03, x, 0.34 + r * 0.665, z0 + 0.9 + i * 1.34 - (r % 2) * 0.3, r > 4 ? TEAL_D : TEAL))).flat().concat(box(0.2, 0.14, D - 0.4, 0.04, x + s * 0.02, 4.05, MZ, '#d9d2c2'))),
  ...Array.from({ length: 6 }, (_, r) => Array.from({ length: 20 }, (_, i) => box(1.3, 0.63, 0.12, 0.03, x0 + 0.9 + i * 1.33 - (r % 2) * 0.3, 0.34 + r * 0.665, z1 - 0.42, r > 4 ? TEAL_D : TEAL))).flat(), box(W - 0.6, 0.14, 0.2, 0.04, CX, 4.05, z1 - 0.44, '#d9d2c2'),
  // Roof beams: top and bottom flange with a web between.
  ...[151.5, 156, 160.5, 165, 169.5].flatMap((z) => [box(W - 0.8, 0.1, 0.6, 0.02, CX, top - 0.15, z, STEEL), box(W - 0.8, 0.8, 0.08, 0.02, CX, top - 0.6, z, STEEL), box(W - 0.8, 0.1, 0.6, 0.02, CX, top - 1.02, z, STEEL)]),
  bar(0.1, D - 1, 'z', x0 + 0.75, 12.2, MZ, RED), bar(0.07, D - 1, 'z', x1 - 0.75, 11.8, MZ, '#3d78b5'), bar(0.07, W - 1, 'x', CX, 12.0, z1 - 0.75, '#3d78b5'),
  // Bay posts at the doors with rubber bumpers.
  ...[x0 + 0.9, 115.2, 116.6, x1 - 0.9].map((x) => rod(0.24, 0.24, 3.4, x, 0, z0 + 1, YEL)), ...[x0 + 0.9, 115.2, 116.6, x1 - 0.9].flatMap((x) => [1, 2.1].map((y) => rod(0.25, 0.25, 0.34, x, y, z0 + 1, DARK))),
]);
/** The strip lights' glowing tubes. */
export const tubes = (): G => join(Array.from({ length: 12 }, (_, i) => box(4.6, 0.12, 0.42, 0.05, x0 + ((i % 4) + 0.5) * (W / 4), top - 1.22, z0 + (Math.floor(i / 4) + 0.5) * (D / 3), '#ffffff')));

/** Everything seen from the street: walls, brick piers, the board over the doors, rolled doors, gutter and roof edge. Out of the way while you are inside. */
export function outside(): G {
  const brick = (cx: number, w: number, y1: number, z: number, d: number): G[] => { const out: G[] = [box(w - 0.06, y1, d - 0.06, 0.02, cx, y1 / 2, z, '#8b8176')], rows = Math.round(y1 / 0.36); for (let r = 0; r < rows; r++) { const n = Math.max(1, Math.round(w / 0.85)), s = w / n; for (let i = 0; i < n; i++) out.push(box(s - 0.05, 0.3, d, 0.03, cx - w / 2 + (i + 0.5) * s, 0.2 + r * 0.36, z, ['#9c5038', '#a85a40', '#8f4732', '#a3543a'][(r * 3 + i * 5) % 4])); } return out; };
  const g: G[] = [
    wall(D, -H, x0, MZ, 0, top + 0.6, TEAL), wall(D, H, x1, MZ, 0, top + 0.6, TEAL), wall(W, 0, CX, z1, 0, top + 0.6, TEAL),
    ...brick(x0 + 0.65, 1.3, DOOR, z0, 1.1), ...brick(CX + 0.4, 1.7, DOOR, z0, 1.1), ...brick(x1 - 0.65, 1.3, DOOR, z0, 1.1),
    // Board over the doors with a stepped cornice.
    box(W + 0.3, top - DOOR + 0.6, 0.8, 0.06, CX, (DOOR + top + 0.6) / 2, z0 + 0.1, '#e9e1d0'), box(W + 0.6, 0.35, 1.2, 0.08, CX, top + 0.75, z0 + 0.05, TEAL_D), box(W + 0.9, 0.2, 1.5, 0.06, CX, top + 1.02, z0 + 0.05, '#d9d2c2'), box(W + 0.4, 0.3, 1.0, 0.06, CX, DOOR + 0.05, z0, TEAL_D),
    // Roof with a low upstand all round.
    box(W, 0.35, D, 0.05, CX, top + 0.25, MZ, '#6f6a63'), ...[x0, x1].map((x) => box(0.4, 0.3, D + 0.4, 0.05, x, top + 0.7, MZ, '#d9d2c2')), box(W + 0.4, 0.3, 0.4, 0.05, CX, top + 0.7, z1, '#d9d2c2'),
    box(3, 2, 3, 0.15, x1 - 6, top + 1.5, MZ + 3, '#9aa0a5'), ...[0, 1, 2, 3, 4].map((i) => box(2.6, 0.08, 0.06, 0.02, x1 - 6, top + 0.95 + i * 0.28, MZ + 1.48, DARK)), rod(0.3, 0.3, 2.2, x0 + 6, top + 0.4, MZ + 4, '#9aa0a5'), spun([[0, 0.5], [0.55, 0.2], [0.55, 0.05], [0.3, 0]], x0 + 6, top + 2.6, MZ + 4, '#7f868c'),
    // A pipe down the side.
    rod(0.16, 0.16, top, x0 - 0.28, 0.2, z1 - 1.2, '#d9d2c2'), ...[2, 7, 12].map((y) => box(0.42, 0.12, 0.42, 0.03, x0 - 0.25, y, z1 - 1.2, '#c4bca9')),
  ];
  // Both doors rolled up: the coil, its brackets, the tracks and the last slat with its handle.
  for (const x of [109.2, 122.7]) g.push(bar(0.62, 11.6, 'x', x, DOOR - 0.35, z0 + 1.2, '#a9b0b6', 28), ...Array.from({ length: 9 }, (_, i) => ring(0.63, 0.03, 'x', x - 5.4 + i * 1.35, DOOR - 0.35, z0 + 1.2, '#8b9299')), box(11.4, 0.4, 0.14, 0.04, x, DOOR - 0.75, z0 + 0.6, '#c9ced2'), box(1.1, 0.12, 0.1, 0.03, x, DOOR - 0.8, z0 + 0.48, DARK), ...[-5.75, 5.75].map((d) => box(0.18, DOOR, 0.2, 0.03, x + d, DOOR / 2, z0 + 0.7, '#8b9299')));
  // Goose-neck lamps over the sign.
  for (const x of [106, 112.4, 118.6, 125]) g.push(hose([[x, 14.9, z0 - 0.3], [x, 15.6, z0 - 0.9], [x, 15.5, z0 - 1.7], [x, 14.95, z0 - 1.95]], 0.05, DARK, 20), spun([[0.02, 0.42], [0.14, 0.4], [0.2, 0.22], [0.48, 0.02], [0.45, 0], [0.16, 0.2]], x, 14.55, z0 - 1.95, TEAL_D));
  return join(g);
}

/** Standing equipment, painted. */
export function gear(): G {
  const g: G[] = [], L = BAYS.lift, Q = BAYS.quick;
  // ── Two-post lift ──
  for (const s of [1, -1]) {
    const x = L.x + s * POST_X, z = L.z;
    g.push(box(1.3, 0.1, 2.2, 0.03, x, 0.06, z, STEEL), ...[-0.9, 0.9].flatMap((dz) => [-0.45, 0.45].map((dx) => rod(0.07, 0.07, 0.12, x + dx, 0.1, z + dz, DARK, 6))));
    // A folded steel channel, open toward the car.
    g.push(box(0.12, 11.4, 1.0, 0.04, x + s * 0.32, 5.75, z, RED), box(0.62, 11.4, 0.12, 0.04, x, 5.75, z - 0.46, RED), box(0.62, 11.4, 0.12, 0.04, x, 5.75, z + 0.46, RED), box(0.14, 11.4, 0.16, 0.03, x - s * 0.26, 5.75, z - 0.34, '#93301f'), box(0.14, 11.4, 0.16, 0.03, x - s * 0.26, 5.75, z + 0.34, '#93301f'));
    g.push(rod(0.1, 0.1, 5.4, x + s * 0.1, 0.3, z, '#c9ced2'), rod(0.17, 0.17, 4, x + s * 0.1, 0.2, z, DARK), box(0.7, 0.24, 1.1, 0.04, x, 11.5, z, DARK));
    for (let i = 0; i < 6; i++) g.push(box(0.66, 0.16, 0.03, 0.01, x, 0.5 + i * 0.34, z - 0.535, i % 2 ? DARK : YEL));
    g.push(hose([[x + s * 0.2, 11.4, z + 0.3], [x + s * 0.45, 8, z + 0.6], [x + s * 0.42, 4, z + 0.62], [x + s * 0.3, 0.6, z + 0.55]], 0.045, '#15171a'));
  }
  g.push(box(POST_X * 2, 0.5, 0.55, 0.06, L.x, 11.75, L.z, RED), box(3, 0.32, 0.03, 0.01, L.x, 11.75, L.z - 0.29, '#f3ead9'));
  // Motor, tank and buttons on the right post.
  const mx = L.x + POST_X + 0.05, mz = L.z - 1.6;
  g.push(box(0.5, 0.9, 0.55, 0.06, mx, 5.2, L.z - 0.8, DARK), rod(0.26, 0.26, 0.9, mx, 5.65, L.z - 0.8, '#5b636c'), ...[0, 1, 2, 3, 4].map((i) => ring(0.27, 0.02, 'y', mx, 5.8 + i * 0.15, L.z - 0.8, '#3d444c')), box(0.34, 0.62, 0.3, 0.05, mx - 0.12, 4.35, mz + 0.42, '#d7dade'));
  // ── Quick lane: steel grating over the pit, yellow edge, wheel guides ──
  for (const s of [1, -1]) g.push(box(0.16, 0.05, 13.2, 0.02, Q.x + s * 1.62, 0.04, Q.z, YEL), bar(0.09, 9, 'z', Q.x + s * 3.55, 0.12, Q.z - 0.5, YEL), ...[-4.6, 3.6].map((d) => spun([[0, 0.24], [0.13, 0.2], [0.14, 0]], Q.x + s * 3.55, 0.02, Q.z + d, YEL, 16)));
  g.push(...[-6.6, 6.6].map((d) => box(3.4, 0.05, 0.16, 0.02, Q.x, 0.04, Q.z + d, YEL)));
  for (let i = 0; i < 53; i++) g.push(box(3.1, 0.045, 0.05, 0.01, Q.x, 0.035, Q.z - 6.5 + i * 0.25, '#6e757c')); for (let i = -4; i <= 4; i++) g.push(box(0.04, 0.045, 13, 0.01, Q.x + i * 0.36, 0.03, Q.z, '#596067'));
  // Hose reels on a rail along the wall, one for each fluid.
  const reels: [string, string][] = [['#b9862c', 'OIL'], ['#4c9a5b', 'COOLANT'], ['#3d78b5', 'WASHER'], ['#b23a2b', 'AIR']];
  g.push(box(0.2, 0.3, 11.4, 0.04, x1 - 0.55, 9.4, Q.z, STEEL));
  reels.forEach(([c], i) => { const z = Q.z - 4.2 + i * 2.8; g.push(ring(0.72, 0.09, 'x', x1 - 0.85, 8.5, z, c), ring(0.72, 0.09, 'x', x1 - 1.45, 8.5, z, c), bar(0.5, 0.56, 'x', x1 - 1.15, 8.5, z, '#1c1f23', 28), ...[0, 1, 2, 3, 4].map((k) => ring(0.53, 0.055, 'x', x1 - 0.95 - k * 0.1, 8.5, z, '#26292e')), box(0.3, 1.2, 0.2, 0.04, x1 - 0.65, 8.95, z, STEEL), hose([[x1 - 1.6, 8.3, z], [x1 - 1.75, 7, z + 0.05], [x1 - 1.6, 5.6, z], [x1 - 1.2, 5, z + 0.2]], 0.05, '#1c1f23', 24), bar(0.08, 0.5, 'z', x1 - 1.2, 4.9, z + 0.4, c)); });
  // Three drums with pumps on a drip tray.
  g.push(box(6.2, 0.3, 2.1, 0.06, 125.6, 0.2, 170.6, YEL), box(5.9, 0.06, 1.8, 0.02, 125.6, 0.36, 170.6, DARK));
  [['#2f5d8a', 123.7], ['#3f7a4b', 125.6], ['#8b2f24', 127.5]].forEach(([c, x]) => g.push(spun([[0, 0], [0.86, 0], [0.9, 0.05], [0.86, 0.1], [0.86, 0.9], [0.9, 0.96], [0.86, 1.02], [0.86, 1.9], [0.9, 1.96], [0.86, 2.02], [0.86, 2.8], [0.9, 2.86], [0.86, 2.9], [0.82, 2.84], [0, 2.84]], x as number, 0.4, 170.6, c as string), rod(0.08, 0.08, 1.2, x as number, 3.2, 170.4, STEEL), box(0.2, 0.34, 0.24, 0.05, x as number, 4.4, 170.4, '#c9ced2'), hose([[x as number, 4.5, 170.3], [(x as number) + 0.3, 4.9, 169.9], [(x as number) + 0.45, 4, 169.6], [(x as number) + 0.2, 3.3, 169.7]], 0.045, '#1c1f23', 20), box(0.9, 0.7, 0.02, 0.01, x as number, 1.9, 169.72, '#f3ead9')));
  // Shelf of filters and bottles over the drums.
  g.push(box(6, 0.1, 0.9, 0.03, 125.6, 6.2, 171, '#a98a5e'), ...[-2.6, 0, 2.6].map((d) => box(0.1, 0.8, 0.7, 0.02, 125.6 + d, 5.8, 171.1, DARK)));
  for (let i = 0; i < 6; i++) g.push(rod(0.24, 0.24, 0.62, 123.1 + i * 0.56, 6.26, 171, i % 2 ? '#d9862a' : '#e9e1d0', 20), rod(0.25, 0.25, 0.1, 123.1 + i * 0.56, 6.26, 171, DARK, 20));
  for (let i = 0; i < 4; i++) g.push(box(0.36, 0.7, 0.24, 0.07, 126.7 + i * 0.5, 6.62, 171, ['#4c9a5b', '#3d78b5', '#b9862c', '#c9ced2'][i]), rod(0.07, 0.07, 0.14, 126.8 + i * 0.5, 6.96, 171, DARK, 12));
  // ── Tyre machine: round table, column, arm and foot pedals ──
  const T = TYRE_MACHINE;
  g.push(box(2.3, 2.3, 2.2, 0.14, T.x, 1.25, T.z + 0.5, '#c8502f'), box(2.34, 0.3, 2.24, 0.05, T.x, 0.2, T.z + 0.5, DARK), rod(0.3, 0.3, 0.5, T.x, 2.35, T.z + 0.2, DARK), rod(0.95, 0.95, 0.12, T.x, 2.8, T.z + 0.2, '#b9bfc5', 40), ...[0, 1, 2, 3].map((i) => box(0.24, 0.16, 0.34, 0.04, T.x + Math.cos(i * H + 0.8) * 0.72, 2.98, T.z + 0.2 + Math.sin(i * H + 0.8) * 0.72, DARK)));
  g.push(box(0.5, 6.4, 0.5, 0.08, T.x + 0.2, 3.3, T.z + 1.75, '#c8502f'), box(0.34, 0.34, 1.9, 0.06, T.x + 0.2, 6.1, T.z + 0.95, STEEL), rod(0.09, 0.09, 1.6, T.x + 0.2, 5.0, T.z + 0.15, '#dfe3e6'), box(0.2, 0.24, 0.4, 0.06, T.x + 0.2, 4.95, T.z + 0.2, DARK), ...[-0.6, -0.1, 0.4].map((d) => box(0.32, 0.08, 0.5, 0.03, T.x + d, 0.35, T.z - 0.8, '#b9bfc5')), box(0.16, 1.5, 1.3, 0.05, T.x + 1.35, 1.4, T.z + 0.1, STEEL), ring(0.3, 0.035, 'z', T.x - 0.75, 2, T.z - 0.62, '#dfe3e6'));
  // ── Balancer: cabinet, shaft, hood and screen ──
  const B = BALANCER;
  g.push(box(2.2, 2.6, 1.7, 0.16, B.x, 1.35, B.z + 0.9, '#3d6f9e'), box(2.3, 0.26, 1.8, 0.05, B.x, 0.16, B.z + 0.9, DARK), box(2.3, 0.14, 1.8, 0.05, B.x, 2.72, B.z + 0.9, '#d7dade'), bar(0.1, 1.4, 'z', B.x, 3.3, B.z - 0.1, '#dfe3e6'), bar(0.3, 0.2, 'z', B.x, 3.3, B.z + 0.45, DARK), box(0.7, 0.8, 0.7, 0.1, B.x, 3.1, B.z + 0.95, '#3d6f9e'), box(1.7, 1.1, 0.26, 0.08, B.x, 4.25, B.z + 1.3, '#d7dade'), hose([[B.x - 1.2, 3.4, B.z + 0.8], [B.x - 1.35, 4.4, B.z + 0.2], [B.x - 1.2, 4.6, B.z - 0.7]], 0.07, STEEL, 16), ...[0, 1, 2, 3, 4].map((i) => box(0.32, 0.12, 0.3, 0.03, B.x - 0.8 + i * 0.4, 2.84, B.z + 0.3, ['#b9bfc5', '#8d949c'][i % 2])));
  // ── Air tank ──
  g.push(bar(0.75, 3, 'z', 127.6, 1.5, 153.2, '#3d6f9e', 32), ...[151.7, 154.7].map((z) => tint(new THREE.SphereGeometry(0.75, 28, 14).scale(1, 1, 0.4).translate(127.6, 1.5, z), '#3d6f9e')), ...[152.3, 154.1].map((z) => box(1.2, 0.8, 0.2, 0.04, 127.6, 0.4, z, DARK)), box(0.8, 0.8, 1, 0.1, 127.6, 2.65, 152.7, DARK), ...[0, 1, 2, 3].map((i) => box(0.9, 0.05, 1.05, 0.02, 127.6, 2.45 + i * 0.16, 152.7, STEEL)), bar(0.36, 0.7, 'x', 127.6, 2.7, 153.9, '#5b636c'), ring(0.13, 0.03, 'x', 126.8, 2.5, 153.2, '#e9e1d0'), hose([[127.9, 2.3, 154.4], [128.3, 5, 154.6], [128.3, 9, 154.7], [128.25, 11.8, 154.7]], 0.05, '#1c1f23', 20));
  // ── Front desk with a till, a bell and a clipboard ──
  g.push(box(2.6, 3.2, 1.4, 0.08, DESK.x, 1.65, DESK.z, TEAL), box(2.9, 0.16, 1.7, 0.05, DESK.x, 3.33, DESK.z, '#a98a5e'), box(2.2, 2.4, 0.06, 0.03, DESK.x, 1.7, DESK.z - 0.71, TEAL_D), ...[-0.7, 0, 0.7].map((d) => box(0.6, 2.1, 0.05, 0.02, DESK.x + d, 1.7, DESK.z - 0.74, '#3b8388')), box(0.8, 0.34, 0.6, 0.06, DESK.x + 0.7, 3.58, DESK.z, DARK), box(0.7, 0.55, 0.08, 0.03, DESK.x + 0.7, 3.98, DESK.z + 0.1, DARK), spun([[0, 0.14], [0.1, 0.12], [0.15, 0.03], [0.17, 0]], DESK.x - 0.2, 3.42, DESK.z - 0.4, '#d8b25a', 20), box(0.5, 0.03, 0.7, 0.01, DESK.x - 0.8, 3.43, DESK.z, '#8a6237'), box(0.44, 0.01, 0.58, 0.004, DESK.x - 0.8, 3.45, DESK.z + 0.02, '#f7f3e8'));
  // Tool board over the bench: spanners by size, hammer, saw, pliers.
  g.push(box(4.6, 2.8, 0.12, 0.03, 118.2, 5.7, z1 - 0.5, '#c9a877'), ...Array.from({ length: 8 }, (_, i) => [box(0.1, 0.5 + i * 0.08, 0.05, 0.02, 116.5 + i * 0.3, 6.1, z1 - 0.62, '#c9ced2'), ring(0.09, 0.035, 'z', 116.5 + i * 0.3, 6.4 + i * 0.04, z1 - 0.62, '#c9ced2'), ring(0.08, 0.035, 'z', 116.5 + i * 0.3, 5.8 - i * 0.04, z1 - 0.62, '#c9ced2')]).flat(), rod(0.05, 0.05, 1, 119.3, 5.6, z1 - 0.62, '#9a6b2f'), box(0.5, 0.2, 0.2, 0.04, 119.3, 6.65, z1 - 0.62, DARK), box(0.12, 1, 0.08, 0.03, 119.9, 5.8, z1 - 0.62, RED), box(0.12, 1, 0.08, 0.03, 120.1, 5.8, z1 - 0.62, RED), ...[0, 1, 2, 3, 4].map((i) => rod(0.05, 0.05, 0.5, 116.6 + i * 0.32, 4.7, z1 - 0.62, ['#e2b13a', RED][i % 2], 10)));
  // Rack rails on the left wall.
  for (const y of [6, 9]) g.push(bar(0.06, 6.4, 'z', x0 + 0.95, y, 154, STEEL), bar(0.06, 6.4, 'z', x0 + 2, y, 154, STEEL)); for (const z of [151.1, 156.9]) g.push(box(0.12, 6.2, 0.2, 0.03, x0 + 0.6, 7.6, z, STEEL), box(1.6, 0.12, 0.14, 0.03, x0 + 1.3, 5.9, z, STEEL), box(1.6, 0.12, 0.14, 0.03, x0 + 1.3, 8.9, z, STEEL));
  return join(g);
}
/** A new tyre standing on its tread: round shoulders, a raised bead, and grooves round the tread. Axle along x. */
export const tyreShape = (): G => {
  const r = 1.06, w = 0.34, pts: [number, number][] = [[0.68, -w * 0.8], [0.72, -w], [0.86, -w * 1.08], [0.98, -w * 0.98], [1.045, -w * 0.78]];
  for (const q of [-0.62, -0.2, 0.2, 0.62]) pts.push([r, w * (q - 0.09)], [r - 0.045, w * (q - 0.06)], [r - 0.045, w * (q + 0.06)], [r, w * (q + 0.09)]);
  pts.push([1.045, w * 0.78], [0.98, w * 0.98], [0.86, w * 1.08], [0.72, w], [0.68, w * 0.8], [0.68, -w * 0.8]);
  return tint(new THREE.LatheGeometry(pts.map(([a, b]) => V(a, b)), 40).rotateZ(H), '#202225');
};
/** Where the spare tyres stand: two rows on the wall rack, and worn ones stacked flat by the door. */
export const TYRES_AT: readonly { p: [number, number, number]; flat?: boolean }[] = [...[7.05, 10.05].flatMap((y) => Array.from({ length: 7 }, (_, i) => ({ p: [x0 + 1.48, y, 151.6 + i * 0.88] as [number, number, number] }))), ...[0, 1, 2, 3].map((i) => ({ p: [x0 + 1.9 + (i % 2) * 0.08, 0.36 + i * 0.68, 153.4] as [number, number, number], flat: true }))];

/** One side of the lift's moving sled, with its two arms' pivots at x = 0. */
export const sled = (s: number): G => join([box(0.42, 1.5, 0.62, 0.05, 0, 0.85, 0, YEL), box(0.5, 0.4, 1, 0.05, -s * 0.24, 0.3, 0, YEL), ...[-0.36, 0.36].map((z) => rod(0.13, 0.13, 0.62, -s * 0.34, 0, z, DARK))]);
/** An arm reaching out along -x·s, the outer sleeve. */
export const liftArm = (s: number): G => join([box(1.7, 0.24, 0.34, 0.04, -s * 0.85, 0.24, 0, YEL)]);
/** The part that slides out of the arm, with the pad on its end. */
export const armTip = (s: number): G => join([box(1.9, 0.17, 0.25, 0.03, -s * 1.7, 0.24, 0, STEEL), rod(0.09, 0.09, 0.24, -s * 2.55, 0.26, 0, '#c9ced2'), rod(0.24, 0.27, 0.1, -s * 2.55, 0.48, 0, DARK)]);
export const drainPan = (): G => join([rod(0.12, 0.12, 2, 0, -2.2, 0, '#c9ced2'), rod(0.17, 0.17, 1.2, 0, -2.6, 0, DARK), spun([[0, 0], [0.2, 0.02], [0.74, 0.24], [0.8, 0.26], [0.76, 0.3], [0.2, 0.08], [0, 0.06]], 0, -0.25, 0, '#3d6f9e', 36)]);
export const wrench = (): G => join([tint(new THREE.CylinderGeometry(0.11, 0.13, 0.44, 20).rotateX(H), '#c8502f'), tint(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 14).rotateX(H).translate(0, 0, 0.34), '#c9ced2'), box(0.12, 0.42, 0.16, 0.04, 0, -0.24, -0.06, DARK), box(0.05, 0.12, 0.06, 0.02, 0, -0.14, 0.06, RED), tint(new THREE.CylinderGeometry(0.12, 0.09, 0.1, 20).rotateX(H).translate(0, 0, -0.26), DARK)]);
export const nozzle = (): G => join([tint(new THREE.CylinderGeometry(0.06, 0.07, 0.4, 16).rotateX(H), DARK), hose([[0, 0, 0.2], [0, 0, 0.42], [0, -0.1, 0.6]], 0.03, '#c9ced2', 12), box(0.05, 0.18, 0.16, 0.02, 0, -0.12, 0, RED)]);
export const bladeInHand = (): G => join([box(1.5, 0.05, 0.05, 0.02, 0, 0, 0, '#1c1f23'), box(1.48, 0.06, 0.015, 0.005, 0, -0.05, 0, '#08090a'), box(0.16, 0.09, 0.09, 0.02, 0, 0.04, 0, '#3a3e45')]);

// ── Printed things ──
const paper = (w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d')!); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
const type = (c: CanvasRenderingContext2D, t: string, x: number, y: number, px: number, col: string, align: CanvasTextAlign = 'center', weight = 800) => { c.fillStyle = col; c.font = `${weight} ${px}px "Trebuchet MS", system-ui, sans-serif`; c.textAlign = align; c.textBaseline = 'middle'; c.fillText(t, x, y); };
export const signFace = () => paper(2048, 230, (c) => {
  c.fillStyle = TEAL; c.fillRect(0, 0, 2048, 230); c.strokeStyle = '#f3ead9'; c.lineWidth = 8; c.strokeRect(14, 14, 2020, 202);
  type(c, 'TREAD & TORQUE', 940, 92, 118, '#fff6e2'); type(c, 'GARAGE  ·  TYRES  ·  OIL  ·  WIPERS', 940, 180, 50, '#f0c668');
  for (const x of [130, 1900]) { c.lineWidth = 26; c.strokeStyle = '#17191c'; c.beginPath(); c.arc(x, 115, 66, 0, 7); c.stroke(); c.lineWidth = 12; c.strokeStyle = '#d5dade'; for (let i = 0; i < 5; i++) { c.beginPath(); c.moveTo(x, 115); c.lineTo(x + Math.cos(i * 1.257 - 1.57) * 48, 115 + Math.sin(i * 1.257 - 1.57) * 48); c.stroke(); } }
});
export const priceBoard = () => paper(900, 1000, (c) => {
  c.fillStyle = '#1f2b2b'; c.fillRect(0, 0, 900, 1000); c.strokeStyle = '#c9a877'; c.lineWidth = 22; c.strokeRect(11, 11, 878, 978); type(c, 'WHAT WE DO', 450, 90, 74, '#f0c668');
  SERVICES.filter((s) => !/^tyre[1-3]$/.test(s.id)).forEach((s, i) => { const y = 190 + i * 98; type(c, s.id === 'tyre0' ? 'One new tyre' : s.name, 60, y, 48, '#f3ead9', 'left'); type(c, s.price ? String(s.price) : 'Free', 840, y, 52, '#9fd8b0', 'right'); type(c, s.id === 'tyre0' ? 'Fitted and balanced' : s.what, 60, y + 40, 28, '#a9b8b4', 'left', 600); });
});
export const bayBoard = (t: string, sub: string) => paper(1024, 150, (c) => { c.fillStyle = YEL; c.fillRect(0, 0, 1024, 150); c.fillStyle = '#1c1f23'; c.fillRect(8, 8, 1008, 134); type(c, t, 512, 56, 66, YEL); type(c, sub, 512, 114, 34, '#f3ead9', 'center', 600); });
/** Sealed floor: grey paint worn along the wheel tracks, bay lines, oil spots and tyre marks. */
export const floorPaint = () => paper(1350, 1150, (c) => {
  const s = 50, r = (n: number) => { const q = Math.sin(n * 91.7) * 43758.5; return q - Math.floor(q); }, X = (x: number) => (x - x0) * s, Z = (z: number) => (z - z0) * s;
  c.fillStyle = '#8f9593'; c.fillRect(0, 0, 1350, 1150);
  for (let i = 0; i < 9000; i++) { c.fillStyle = `rgba(${i % 2 ? '255,255,250' : '30,34,36'},${0.02 + r(i) * 0.05})`; const q = 2 + r(i + 5) * 9; c.fillRect(r(i + 1) * 1350, r(i + 2) * 1150, q, q); }
  for (const b of Object.values(BAYS)) for (const d of [-2.4, 2.4]) { const g = c.createLinearGradient(X(b.x + d) - 40, 0, X(b.x + d) + 40, 0); g.addColorStop(0, 'rgba(40,42,44,0)'); g.addColorStop(0.5, 'rgba(40,42,44,.42)'); g.addColorStop(1, 'rgba(40,42,44,0)'); c.fillStyle = g; c.fillRect(X(b.x + d) - 40, 0, 80, Z(166)); }
  c.fillStyle = '#d9a92f'; for (const x of [103.6, 114.7, 117.4, 127.4]) c.fillRect(X(x) - 6, Z(150.6), 12, Z(166.6) - Z(150.6)); c.fillRect(X(103.6), Z(166.4), X(114.7) - X(103.6), 12); c.fillRect(X(117.4), Z(166.4), X(127.4) - X(117.4), 12);
  for (let i = 0; i < 26; i++) { const x = r(i + 40) * 1350, y = 200 + r(i + 80) * 900, q = 12 + r(i + 120) * 46, g = c.createRadialGradient(x, y, 0, x, y, q); g.addColorStop(0, 'rgba(24,22,20,.5)'); g.addColorStop(0.7, 'rgba(24,22,20,.28)'); g.addColorStop(1, 'rgba(24,22,20,0)'); c.fillStyle = g; c.beginPath(); c.ellipse(x, y, q, q * 0.7, r(i) * 3, 0, 7); c.fill(); }
  for (let i = 0; i < 240; i++) { c.strokeStyle = `rgba(230,232,230,${0.05 + r(i + 9) * 0.1})`; c.lineWidth = 1.5; const x = r(i + 300) * 1350, y = r(i + 500) * 1150; c.beginPath(); c.moveTo(x, y); c.lineTo(x + (r(i + 7) - 0.5) * 60, y + (r(i + 8) - 0.5) * 60); c.stroke(); }
});
