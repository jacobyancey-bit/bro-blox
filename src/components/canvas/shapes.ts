/** Small solid shapes with their colour painted on the points, so many merge into one draw call. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export const tint = (g: THREE.BufferGeometry, c: string): THREE.BufferGeometry => { const q = g.index ? g.toNonIndexed() : g, n = q.getAttribute('position').count, k = new THREE.Color(c), a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([k.r, k.g, k.b], i * 3); q.setAttribute('color', new THREE.BufferAttribute(a, 3)); q.deleteAttribute('uv'); return q; };
export const box = (w: number, h: number, d: number, r: number, x: number, y: number, z: number, c: string) => tint(new RoundedBoxGeometry(w, h, d, 3, r).translate(x, y, z), c);
export const lozenge = (w: number, h: number, r: number, into: THREE.Shape | THREE.Path) => { const x = w / 2, y = h / 2; into.moveTo(-x + r, -y); into.lineTo(x - r, -y); into.absarc(x - r, -y + r, r, -Math.PI / 2, 0, false); into.lineTo(x, y - r); into.absarc(x - r, y - r, r, 0, Math.PI / 2, false); into.lineTo(-x + r, y); into.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false); into.lineTo(-x, -y + r); into.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5, false); return into; };
/** A plate with a hole right through it. */
export const rim = (w: number, h: number, r: number, iw: number, ih: number, ir: number, d: number, c: string) => { const s = lozenge(w, h, r, new THREE.Shape()) as THREE.Shape; s.holes.push(lozenge(iw, ih, ir, new THREE.Path())); return tint(new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 10 }), c); };
export const can = (r0: number, r1: number, l: number, z: number, c: string, n = 28) => tint(new THREE.CylinderGeometry(r0, r1, l, n).rotateX(Math.PI / 2).translate(0, 0, z + l / 2), c);
