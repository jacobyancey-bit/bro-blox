/**
 * The middle of every town car's dash, drawn sharp: a square-cornered radio and climate panel with round, ribbed knobs and
 * clean printed lettering, and air vents you can see into. The town copy of a car is simplified to run fast, which chewed
 * these small parts, so they are left out of it and made here, once, at the size and place the car's own had.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { carDash } from '../../engine/carMusic';
import type { ApprovedVehicleId } from '../../engine/vehicleRules';
import { box, can, lozenge, rim, tint } from './shapes';

// Measured from the middle of the screen, right and up, in feet. +z comes out toward the seats.
const W = 0.94, TOP = 0.17, BOTTOM = -0.755, MID = (TOP + BOTTOM) / 2, HIGH = TOP - BOTTOM;
const PRESETS = [-0.2075, -0.1245, -0.0415, 0.0415, 0.1245, 0.2075], PRESET_Y = -0.183, HAZARD_Y = -0.252, CLIMATE_Y = -0.335, AIR = [-0.135, -0.045, 0.045, 0.135], AIR_Y = [-0.43, -0.49];
export const KNOBS = [[-0.385, -0.17, 0.058], [0.385, -0.17, 0.058], [-0.335, -0.46, 0.088], [0.335, -0.46, 0.088]] as const;
const DARK = '#2b2f36', FRAME = '#565c67', BUTTON = '#4a505a';

/** A slab with softly rounded edges and square corners. */
const slab = (w: number, h: number, r: number, d: number, bevel: number, c: string) => tint(new THREE.ExtrudeGeometry(lozenge(w - bevel * 2, h - bevel * 2, Math.max(0.0005, r - bevel), new THREE.Shape()) as THREE.Shape, { depth: d - bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 8 }), c);
/** A turned knob: skirt, ribbed grip, dished cap with a bright rim, and a pointer line. */
function knob(x: number, y: number, r: number): THREE.BufferGeometry[] {
  const around = 120, ribs = 40, h = r * 0.72, grip = new THREE.CylinderGeometry(r * 0.9, r * 0.97, h, around, 1, true).rotateX(Math.PI / 2).translate(0, 0, h / 2 + 0.006), P = grip.getAttribute('position');
  for (let i = 0; i < P.count; i++) { const a = Math.atan2(P.getY(i), P.getX(i)), k = 1 - 0.028 * (0.5 + 0.5 * Math.cos(a * ribs)); P.setXY(i, P.getX(i) * k, P.getY(i) * k); }
  grip.computeVertexNormals();
  // Closed ring of points: join the seam's shading.
  const cap = new THREE.LatheGeometry([[0, h - 0.004], [r * 0.55, h - 0.004], [r * 0.74, h - 0.001], [r * 0.8, h + 0.004], [r * 0.86, h + 0.004], [r * 0.9, h - 0.002]].map(([a, b]) => new THREE.Vector2(a, b)).reverse(), 72).rotateX(Math.PI / 2).translate(0, 0, 0.006);
  return [can(r * 1.1, r * 1.14, 0.007, 0, '#15171b', 72), tint(new THREE.TorusGeometry(r * 1.03, 0.0035, 10, 80).translate(0, 0, 0.0075), '#a9afb8'), tint(grip, '#4b515b'), tint(cap, '#767d89'), tint(new THREE.TorusGeometry(r * 0.83, 0.0022, 8, 72).translate(0, 0, h + 0.0098), '#b9bfc8'), box(r * 0.075, r * 0.4, 0.004, 0.0015, 0, r * 0.5, h + 0.0045, '#f1f1ee')].map((g) => g.translate(x, y, 0));
}
const stack = mergeGeometries([
  slab(W, HIGH, 0.022, 0.05, 0.007, FRAME).translate(0, MID, -0.0585), // body, set into the dash
  rim(W, HIGH, 0.02, W - 0.05, HIGH - 0.05, 0.012, 0.012, FRAME).translate(0, MID, 0), rim(W - 0.05, HIGH - 0.05, 0.012, W - 0.062, HIGH - 0.062, 0.008, 0.0085, '#8f959e').translate(0, MID, 0), // frame and its bright inner line
  rim(0.6, 0.264, 0.012, 0.572, 0.238, 0.006, 0.009, '#050607'),
  ...PRESETS.map((x) => slab(0.073, 0.042, 0.007, 0.0165, 0.004, BUTTON).translate(x, PRESET_Y, 0)),
  slab(0.1, 0.05, 0.008, 0.0165, 0.004, '#7c1d18').translate(0, HAZARD_Y, 0),
  rim(0.326, 0.078, 0.009, 0.308, 0.062, 0.005, 0.011, '#050607').translate(0, CLIMATE_Y, 0), slab(0.31, 0.064, 0.005, 0.007, 0.001, '#0b2630').translate(0, CLIMATE_Y, 0),
  ...AIR_Y.flatMap((y) => AIR.map((x) => slab(0.081, 0.047, 0.007, 0.0165, 0.004, BUTTON).translate(x, y, 0))),
  ...KNOBS.flatMap(([x, y, r]) => knob(x, y, r)),
]);
/** The face plate is centered on the panel, but its opening is the screen, so it is built as one outline with an off-center hole. */
const face = (() => { const o = lozenge(W - 0.062, HIGH - 0.062, 0.008, new THREE.Shape()) as THREE.Shape, pts = (lozenge(0.574, 0.24, 0.006, new THREE.Path()) as THREE.Path).getPoints(8).map((p) => new THREE.Vector2(p.x, p.y - MID)); o.holes.push(new THREE.Path(pts)); return tint(new THREE.ExtrudeGeometry(o, { depth: 0.005, bevelEnabled: false, curveSegments: 8 }).translate(0, MID, 0), DARK); })();

/** Every word and mark on the panel, printed on one clear sheet that lies on the buttons. */
function printed(): THREE.CanvasTexture {
  const px = 1700, cv = document.createElement('canvas'); cv.width = Math.round(W * px); cv.height = Math.round(HIGH * px);
  const c = cv.getContext('2d')!, X = (x: number) => (x + W / 2) * px, Y = (y: number) => (TOP - y) * px, say = (t: string, x: number, y: number, h: number, col = '#eceae4', weight = 600) => { c.fillStyle = col; c.font = `${weight} ${h * px * 1.38}px "Segoe UI", system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, X(x), Y(y) + h * px * 0.06); };
  PRESETS.forEach((x, i) => say(String(i + 1), x, PRESET_Y, 0.0185));
  [['A/C', 'FAN', 'DEF', 'REC'], ['OFF', 'DUAL', 'REAR', 'AIR']].forEach((r, j) => r.forEach((t, i) => say(t, AIR[i], AIR_Y[j], 0.0145)));
  say('72', -0.115, CLIMATE_Y, 0.03, '#9fe3f0'); say('AUTO', 0, CLIMATE_Y, 0.02, '#9fe3f0'); say('72', 0.115, CLIMATE_Y, 0.03, '#9fe3f0');
  say('VOL', KNOBS[0][0], KNOBS[0][1] - 0.082, 0.0125, '#b9bdc4'); say('TUNE', KNOBS[1][0], KNOBS[1][1] - 0.082, 0.0125, '#b9bdc4');
  // Colder to warmer round the two big knobs.
  for (const k of [2, 3]) { const [x, y, r] = KNOBS[k]; c.lineWidth = 0.007 * px; for (let i = 0; i < 24; i++) { const a0 = Math.PI * (0.8 + (1.4 * i) / 24), a1 = Math.PI * (0.8 + (1.4 * (i + 0.72)) / 24), t = i / 23; c.strokeStyle = `rgb(${Math.round(70 + 170 * t)},${Math.round(150 - 70 * t)},${Math.round(230 - 170 * t)})`; c.beginPath(); c.arc(X(x), Y(y), r * 1.24 * px, a0, a1); c.stroke(); } }
  const tri = (s: number, lw: number) => { c.strokeStyle = '#fff'; c.lineWidth = lw * px; c.lineJoin = 'round'; c.beginPath(); c.moveTo(X(0), Y(HAZARD_Y + s)); c.lineTo(X(s * 1.12), Y(HAZARD_Y - s * 0.78)); c.lineTo(X(-s * 1.12), Y(HAZARD_Y - s * 0.78)); c.closePath(); c.stroke(); };
  tri(0.0165, 0.0026); tri(0.0072, 0.0022);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; return t;
}

/** An air vent: a deep dark duct, upright fins at the back, curved slats in front, a sliding tab and a shut-off wheel. */
function vent(w: number): THREE.BufferGeometry[] {
  const h = 0.205, D = 0.078, iw = w - 0.036, ih = h - 0.036, wall = '#1a1c21', out: THREE.BufferGeometry[] = [];
  out.push(rim(w, h, 0.03, iw + 0.004, ih + 0.004, 0.017, D - 0.006, '#30343c'), rim(w - 0.004, h - 0.004, 0.028, iw + 0.006, ih + 0.006, 0.018, D, '#4b515b'), rim(iw + 0.009, ih + 0.009, 0.0185, iw, ih, 0.015, D + 0.002, '#9aa0a9'), rim(iw + 0.002, ih + 0.002, 0.016, iw - 0.004, ih - 0.004, 0.013, D - 0.004, wall));
  out.push(tint(new THREE.PlaneGeometry(iw, ih).translate(0, 0, 0.003), '#030304'));
  const fins = Math.round(iw / 0.046); for (let i = 1; i < fins; i++) out.push(box(0.0045, ih - 0.004, 0.03, 0.002, -iw / 2 + (iw * i) / fins, 0, 0.022, '#3a3f48'));
  // Slats are thin wings, thick at the front, tipped a little toward the driver's face.
  const n = 5, wing = lozenge(0.034, 0.0085, 0.004, new THREE.Shape()) as THREE.Shape;
  for (let i = 0; i < n; i++) { const y = -ih / 2 + (ih * (i + 0.5)) / n, g = new THREE.ExtrudeGeometry(wing, { depth: iw - 0.004, bevelEnabled: false, curveSegments: 6 }).rotateY(Math.PI / 2).translate(-(iw - 0.004) / 2, 0, 0), P = g.getAttribute('position'); for (let k = 0; k < P.count; k++) if (P.getZ(k) < 0) P.setY(k, P.getY(k) * 0.45); g.computeVertexNormals(); out.push(tint(g.rotateX(0.2).translate(0, y, 0.053), '#666d79')); }
  out.push(box(0.05, 0.03, 0.02, 0.006, -0.02, 0, 0.071, '#3b4049'), ...[-0.014, -0.007, 0, 0.007, 0.014].map((x) => box(0.0025, 0.024, 0.004, 0.001, -0.02 + x, 0, 0.0815, '#7b828e')), box(0.03, 0.003, 0.002, 0.0008, -0.02, 0.0118, 0.0818, '#c9ced5'));
  // The shut-off wheel, standing half out of its slot at the end of the vent.
  const wheel = new THREE.CylinderGeometry(0.026, 0.026, 0.013, 96, 1).rotateZ(Math.PI / 2), Q = wheel.getAttribute('position'); for (let k = 0; k < Q.count; k++) { const a = Math.atan2(Q.getZ(k), Q.getY(k)), f = 1 - 0.05 * (0.5 + 0.5 * Math.cos(a * 24)); Q.setY(k, Q.getY(k) * f); Q.setZ(k, Q.getZ(k) * f); } wheel.computeVertexNormals();
  out.push(tint(wheel.translate(iw / 2 - 0.017, 0, 0.06), '#6b727e'), box(0.02, 0.07, 0.03, 0.004, iw / 2 - 0.017, 0, 0.046, '#0e1013'));
  return out;
}
const satin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.46, metalness: 0.08 });
let sheet: THREE.MeshBasicMaterial | null = null, front: THREE.BufferGeometry | null = null;
const made = new Map<ApprovedVehicleId, ReturnType<typeof build>>();
function build(id: ApprovedVehicleId) {
  const d = carDash(id), n = new THREE.Vector3(...(d.screen.n as [number, number, number])).normalize(), up = new THREE.Vector3(0, -n.z, n.y), side = new THREE.Vector3().crossVectors(up, n), basis = new THREE.Matrix4().makeBasis(side, up, n);
  sheet ??= new THREE.MeshBasicMaterial({ map: printed(), transparent: true, depthWrite: false, toneMapped: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }); front ??= mergeGeometries([stack, face]);
  const vents = mergeGeometries(d.vents.flatMap((v) => vent(v.w).map((g) => g.applyMatrix4(basis).translate(v.at[0], v.at[1], v.back - 0.05))));
  return { stack: front, vents, satin, words: sheet, turn: new THREE.Quaternion().setFromRotationMatrix(basis), mid: MID, w: W, h: HIGH };
}
export const dashLook = (id: ApprovedVehicleId): ReturnType<typeof build> => { let m = made.get(id); if (!m) made.set(id, (m = build(id))); return m; };
