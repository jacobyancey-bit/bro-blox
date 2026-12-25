/**
 * No freezes when something new comes into view. A material's first draw makes the graphics card build a small program,
 * and asking for it straight away stops the whole game until it is done (about half a second each on Windows). Here
 * every new material is handed over the moment it appears, all of them side by side, and its object is drawn from the
 * first frame its program is ready.
 */
import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { create } from 'zustand';

/** How far the opening warm-up is: the cover comes off once, when `open` turns true. */
export const useWarmup = create<{ open: boolean; made: number; ready: number }>(() => ({ open: false, made: 0, ready: 0 }));
type Drawn = THREE.Mesh & { isSprite?: boolean; isPoints?: boolean; isLine?: boolean; isInstancedMesh?: boolean; isSkinnedMesh?: boolean; instanceColor?: unknown };
interface Waiting { mats: THREE.Material[]; held: { o: THREE.Object3D; mask: number }[]; since: number }
/** Longest an object may stay away, and the longest the cover may stay up (s). A slow card then simply draws. */
export const WARM = { hold: 25, cover: 60, calm: 0.6 };

/** Everything about an object, besides its material, that asks for a different program. */
export function programKey(o: Drawn, m: THREE.Material): string {
  const a = o.geometry?.attributes ?? {};
  return `${m.uuid}|${m.version}|${o.isInstancedMesh ? (o.instanceColor ? 2 : 1) : 0}${o.isSkinnedMesh ? 1 : 0}${o.isPoints ? 1 : 0}${o.receiveShadow ? 1 : 0}|${a.color ? a.color.itemSize : 0}${a.tangent ? 1 : 0}${a.uv1 ? 1 : 0}${a.uv2 ? 1 : 0}|${Object.keys(o.geometry?.morphAttributes ?? {}).join()}${o.geometry?.morphAttributes?.position?.length ?? 0}`;
}

/** Objects put into any scene since the last frame. Watching `add` finds them without walking the whole town each time. */
const added: THREE.Object3D[] = [];
let watching = 0;
const plainAdd = THREE.Object3D.prototype.add;
function watch(): () => void {
  if (!watching++) THREE.Object3D.prototype.add = function (this: THREE.Object3D, ...o: THREE.Object3D[]) { for (const q of o) if (q) added.push(q); return plainAdd.apply(this, o); };
  return () => { if (!--watching) { THREE.Object3D.prototype.add = plainAdd; added.length = 0; } };
}
/** Objects looked at again each frame, in turn, to catch one that has been given another material. */
const SWEEP = 250;

export const ShaderWarmup: React.FC = () => {
  const s = useRef({ known: new Map<string, Waiting | null>(), seen: new WeakMap<THREE.Object3D, { m: unknown; v: number; g: unknown }>(), waiting: new Map<Waiting, string>(), all: [] as THREE.Object3D[], i: 0, t: 0, calm: 0, last: 0 });
  useEffect(watch, []);
  useFrame(({ gl, scene, camera }) => {
    const c = s.current, now = performance.now() / 1000, fresh: Drawn[] = [];
    if (!c.t) { c.t = now; added.push(scene); }
    const step = Math.min(0.2, now - (c.last || now)); c.last = now;
    const look = (q: THREE.Object3D) => {
      const o = q as Drawn;
      if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite) || !o.material) return;
      const one = Array.isArray(o.material) ? null : o.material, ver = one ? one.version : 0, was = c.seen.get(q);
      if (was && was.m === o.material && was.v === ver && was.g === o.geometry) return;
      if (was) { was.m = o.material; was.v = ver; was.g = o.geometry; } else c.seen.set(q, { m: o.material, v: ver, g: o.geometry });
      let hold: Waiting | null = null;
      for (const m of one ? [one] : (o.material as THREE.Material[])) {
        const k = programKey(o, m), w = c.known.get(k);
        if (w === undefined) { const n: Waiting = { mats: [m], held: [], since: now }; c.known.set(k, n); c.waiting.set(n, k); fresh.push(o); hold = n; }
        else if (w) hold = w;
      }
      if (hold && q.layers.mask) { hold.held.push({ o: q, mask: q.layers.mask }); q.layers.mask = 0; }
    };
    // Hidden things too: a door that opens or a car that drives up is ready before it is seen.
    if (added.length) { const news = added.splice(0); for (const q of news) { let top: THREE.Object3D | null = q; while (top?.parent) top = top.parent; if (top === scene) q.traverse(look); } }
    if (c.i >= c.all.length) { c.all.length = 0; c.i = 0; scene.traverse((q) => { if ((q as Drawn).material) c.all.push(q); }); }
    for (let n = 0; n < SWEEP && c.i < c.all.length; n++) look(c.all[c.i++]);
    if (fresh.length) {
      // `compile` walks what it is given; a list that can be walked will do.
      const list = { traverse: (f: (o: THREE.Object3D) => void) => fresh.forEach(f), traverseVisible: () => undefined } as unknown as THREE.Object3D;
      gl.compile(list, camera, scene);
    }
    for (const [w, k] of c.waiting) {
      const ready = w.mats.every((m) => { const p = (gl.properties.get(m) as { currentProgram?: { isReady(): boolean } }).currentProgram; return !p || p.isReady(); });
      if (!ready && now - w.since < WARM.hold) continue;
      for (const { o, mask } of w.held) o.layers.mask = mask;
      c.waiting.delete(w); c.known.set(k, null);
    }
    const u = useWarmup.getState();
    if (!u.open) {
      c.calm = c.waiting.size ? 0 : c.calm + step;
      const made = c.known.size, ready = made - c.waiting.size, open = (c.calm > WARM.calm && made > 40) || now - c.t > WARM.cover;
      if (made !== u.made || ready !== u.ready || open) useWarmup.setState({ made, ready, open });
    }
  }, -50);
  return null;
};
