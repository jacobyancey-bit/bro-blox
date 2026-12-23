/**
 * Test bot API (`?bot=1` only): exposes `window.__bot` so scripts/bot/run-scenario.mjs can drive the avatar
 * through scripted scenarios. It reads state and stages props; movement itself goes through the real
 * keyboard (the runner presses W/E/Space), so the bot tests the same code path a player uses.
 */
import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { cameraHandoff } from '../../engine/cameraHandoff';
import { useGameStore } from '../../store/useGameStore';
import { getGroundHeight, getWalkHeight } from '../../world/terrain';

export { BOT_ACTIVE } from '../../testing/botFlags';

interface BotObject { name: string; x: number; y: number; z: number; dist: number }
interface BotApi {
  version: 1;
  state: () => { x: number; y: number; z: number; avatarYaw: number; camYaw: number; mode: string };
  ground: (x: number, z: number) => { y: number; walk: number };
  /** Face yaw (radians, camera convention) at the current spot without moving. */
  face: (yaw: number) => void;
  teleport: (x: number, z: number, yaw?: number) => void;
  /** Load a GLB (served path, e.g. /models/phase12_vehicles/x.glb) at x,z (ground snapped), rotDeg about Y. */
  spawn: (id: string, url: string, x: number, z: number, rotDeg?: number) => Promise<{ ok: boolean; size?: number[]; error?: string }>;
  remove: (id: string) => boolean;
  /** Named scene objects within r of the avatar (or of x,z), nearest first. */
  nearby: (r: number, x?: number, z?: number, limit?: number) => BotObject[];
  /** Bounding box of a spawned prop: { min, max } in world units. */
  bounds: (id: string) => { min: number[]; max: number[] } | null;
  /** Visible-mesh bounds vs collider bounds (Collider_* nodes), plus helper nodes skipped (Socket_/Mount_/Anchor_/Port_). */
  parts: (id: string) => { visual: { min: number[]; max: number[] } | null; collider: { min: number[]; max: number[] } | null } | null;
  stats: () => { drawCalls: number; triangles: number };
  /** Per-frame samples for game-feel metrics: t (s), avatar x/y/z + yaw, camera x/y/z + yaw/pitch, fov. */
  recordStart: () => void;
  recordStop: () => number[][];
}

declare global {
  interface Window { __bot?: BotApi }
}

export const BotDriver: React.FC = () => {
  const scene = useThree((s) => s.scene);
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const rec = useRef<number[][] | null>(null);
  const eul = useRef(new THREE.Euler(0, 0, 0, 'YXZ'));

  useFrame((state) => {
    if (!rec.current) return;
    const p = cameraHandoff.playerPos;
    const e = eul.current.setFromQuaternion(camera.quaternion);
    const fov = (camera as THREE.PerspectiveCamera).fov ?? 0;
    rec.current.push([state.clock.elapsedTime, p.x, p.y, p.z, cameraHandoff.avatarYaw,
      camera.position.x, camera.position.y, camera.position.z, e.y, e.x, fov]);
  });

  useEffect(() => {
    const spawned = new Map<string, THREE.Object3D>();
    const loader = new GLTFLoader();
    const warp = (x: number, z: number, yaw: number) => {
      const st = useGameStore.getState();
      st.requestBuilderWarp([x, getWalkHeight(x, z), z], yaw, 'bot');
      st.clearToast?.();
    };
    const p = () => cameraHandoff.playerPos;

    window.__bot = {
      version: 1,
      state: () => ({
        x: p().x, y: p().y, z: p().z,
        avatarYaw: cameraHandoff.avatarYaw, camYaw: cameraHandoff.camYaw,
        mode: useGameStore.getState().mode,
      }),
      ground: (x, z) => ({ y: getGroundHeight(x, z), walk: getWalkHeight(x, z) }),
      face: (yaw) => warp(p().x, p().z, yaw),
      teleport: (x, z, yaw) => warp(x, z, yaw ?? cameraHandoff.camYaw),
      spawn: (id, url, x, z, rotDeg = 0) =>
        new Promise((resolve) => {
          loader.load(
            url,
            (g) => {
              const root = g.scene;
              root.name = `bot-prop-${id}`;
              root.position.set(x, getGroundHeight(x, z), z);
              root.rotation.y = THREE.MathUtils.degToRad(rotDeg);
              spawned.get(id)?.removeFromParent();
              scene.add(root);
              spawned.set(id, root);
              const s = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
              resolve({ ok: true, size: [s.x, s.y, s.z] });
            },
            undefined,
            (e) => resolve({ ok: false, error: String((e as Error)?.message ?? e) }),
          );
        }),
      remove: (id) => {
        const o = spawned.get(id);
        if (!o) return false;
        o.removeFromParent();
        spawned.delete(id);
        return true;
      },
      nearby: (r, x, z, limit = 30) => {
        const cx = x ?? p().x, cz = z ?? p().z;
        const out: BotObject[] = [];
        const v = new THREE.Vector3();
        scene.traverse((o) => {
          if (!o.name || o.type === 'Scene') return;
          o.getWorldPosition(v);
          const d = Math.hypot(v.x - cx, v.z - cz);
          if (d <= r) out.push({ name: o.name, x: v.x, y: v.y, z: v.z, dist: d });
        });
        return out.sort((a, b) => a.dist - b.dist).slice(0, limit);
      },
      bounds: (id) => {
        const o = spawned.get(id);
        if (!o) return null;
        const b = new THREE.Box3().setFromObject(o);
        return { min: b.min.toArray(), max: b.max.toArray() };
      },
      parts: (id) => {
        const o = spawned.get(id);
        if (!o) return null;
        o.updateMatrixWorld(true);
        const vis = new THREE.Box3(), col = new THREE.Box3(), tmp = new THREE.Box3();
        const HELPER = /^(Socket_|Mount_|Anchor_|Port_)/, COLL = /^Collider_/;
        o.traverse((m) => {
          if (!(m as THREE.Mesh).isMesh) return;
          let n: THREE.Object3D | null = m, kind: 'vis' | 'col' | 'skip' = 'vis';
          while (n && n !== o) { if (COLL.test(n.name)) { kind = 'col'; break; } if (HELPER.test(n.name)) { kind = 'skip'; break; } n = n.parent; }
          if (kind === 'skip') return;
          tmp.setFromObject(m);
          (kind === 'col' ? col : vis).union(tmp);
        });
        const box = (b: THREE.Box3) => (b.isEmpty() ? null : { min: b.min.toArray(), max: b.max.toArray() });
        return { visual: box(vis), collider: box(col) };
      },
      stats: () => ({ drawCalls: gl.info.render.calls, triangles: gl.info.render.triangles }),
      recordStart: () => { rec.current = []; },
      recordStop: () => { const r = rec.current ?? []; rec.current = null; return r; },
    };
    return () => {
      spawned.forEach((o) => o.removeFromParent());
      delete window.__bot;
    };
  }, [scene, gl, camera]);
  return null;
};
