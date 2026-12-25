/**
 * Test bot API (`?bot=1` only): exposes `window.__bot` so scripts/bot/run-scenario.mjs can drive the avatar
 * through scripted scenarios. It reads state and stages props; movement itself goes through the real
 * keyboard (the runner presses W/E/Space), so the bot tests the same code path a player uses.
 */
import React, { useEffect, useRef } from 'react';
import { terrainFoley } from '../../engine/terrainFoley';
import { trafficRuntime } from '../../engine/traffic/trafficRuntime';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { cameraHandoff } from '../../engine/cameraHandoff';
import { useGameStore } from '../../store/useGameStore';
import { useWorldTileStore } from '../../store/useWorldTileStore';
import { clearInterest, pingSound, setInterest } from '../../engine/cameraInterest';
import { triggerAction } from '../../engine/actionCamera';
import { cameraInterestState } from '../../engine/cameraInterest';
import { avatarFloor, floorSupportAt, stairHeightAt } from '../../engine/worldTiles/levels';
import { TILE_SIZE_FT } from '../../engine/worldTiles/worldTiles';
import { getGroundHeight, getWalkHeight } from '../../world/terrain';

export { BOT_ACTIVE } from '../../testing/botFlags';

interface BotObject { name: string; x: number; y: number; z: number; dist: number }
interface BotApi {
  version: 1;
  state: () => { x: number; y: number; z: number; avatarYaw: number; camYaw: number; mode: string; floor: number; feet: number; steps: number; stepFeet: string };
  ground: (x: number, z: number) => { y: number; walk: number };
  traffic: () => unknown;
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
  /** Building floors: switch the active floor, fill ground tiles / place an object at world feet (x, z) on it. */
  /** Interest camera: register a point, ping a positioned sound, read what the camera leans toward. */
  interest: (x: number, y: number, z: number, weight?: number, kind?: 'door' | 'npc' | 'vehicle' | 'item') => void;
  ping: (x: number, y: number, z: number, weight?: number, ms?: number) => void;
  cam: () => { target: string | null; leanFt: number; leadFt: number; fov: number; preset: string; presetDist: number };
  /** Hold a timed action camera preset (door / talk) for ms. */
  action: (preset: 'door' | 'talk', ms?: number) => void;
  tiles: {
    level: (n: number) => number;
    ground: (id: string, x0: number, z0: number, x1: number, z1: number) => number;
    place: (id: string, x: number, z: number, rotation?: number) => boolean;
    /** Floor support at (x, z) for feet at `feetRel` ft, the ground-floor stair height there, and floor count. */
    probe: (x: number, z: number, feetRel?: number) => { support: number; stair: number | null; levels: number };
  };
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
    const warp = (x: number, z: number, yaw: number, y?: number) => {
      const st = useGameStore.getState();
      st.requestBuilderWarp([x, y ?? getWalkHeight(x, z), z], yaw, 'bot');
      st.clearToast?.();
    };
    const p = () => cameraHandoff.playerPos;

    window.__bot = {
      version: 1,
      state: () => ({
        x: p().x, y: p().y, z: p().z,
        avatarYaw: cameraHandoff.avatarYaw, camYaw: cameraHandoff.camYaw,
        mode: useGameStore.getState().mode,
        floor: avatarFloor.level,
        feet: avatarFloor.feetRel,
        steps: terrainFoley.stepLog.count,
        stepFeet: terrainFoley.stepLog.feet.join(''),
      }),
      ground: (x, z) => ({ y: getGroundHeight(x, z), walk: getWalkHeight(x, z) }),
      traffic: () => {
        const t = trafficRuntime.state;
        if (!t) return null;
        return {
          stats: { ...t.stats },
          cars: t.cars.map((c) => ({ id: c.id, x: +c.pose.x.toFixed(2), z: +c.pose.z.toFixed(2), v: +c.v.toFixed(2), yielding: c.yieldingTo, braking: c.braking })),
          walkers: t.walkers.map((w) => ({ id: w.id, x: +w.x.toFixed(2), z: +w.z.toFixed(2), mode: w.mode, speed: +w.speed.toFixed(2) })),
        };
      },
      // Turning in place keeps her feet where they are (on a stair or an upper floor).
      face: (yaw) => warp(p().x, p().z, yaw, p().y),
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
      interest: (x, y, z, weight = 1, kind = 'npc') => (weight > 0 ? setInterest({ id: 'bot:point', kind, x, y, z, weight }) : clearInterest('bot:point')),
      ping: (x, y, z, weight = 1, ms = 1800) => pingSound('bot:sound', x, y, z, weight, ms),
      cam: () => ({ ...cameraInterestState }),
      action: (preset, ms = 1400) => triggerAction(preset, ms),
      tiles: {
        level: (n) => { useWorldTileStore.getState().setLevel(n); return useWorldTileStore.getState().level; },
        ground: (id, x0, z0, x1, z1) => {
          const st = useWorldTileStore.getState();
          const w = st.world;
          const [ox, oz] = w.origin;
          let n = 0;
          for (let ix = Math.floor((Math.min(x0, x1) - ox) / TILE_SIZE_FT); ix <= Math.floor((Math.max(x0, x1) - ox) / TILE_SIZE_FT); ix++)
            for (let iz = Math.floor((Math.min(z0, z1) - oz) / TILE_SIZE_FT); iz <= Math.floor((Math.max(z0, z1) - oz) / TILE_SIZE_FT); iz++)
              if (w.setGround(ix, iz, id).ok) n++;
          useWorldTileStore.setState({ version: w.version });
          return n;
        },
        probe: (x, z, feetRel = 0) => {
          const st = useWorldTileStore.getState();
          return { support: floorSupportAt(st.levels, x, z, feetRel), stair: stairHeightAt(st.levels[0], x, z), levels: st.levels.length };
        },
        place: (id, x, z, rotation = 0) => {
          const w = useWorldTileStore.getState().world;
          const [ox, oz] = w.origin;
          const tile = { ix: Math.floor((x - ox) / TILE_SIZE_FT), iz: Math.floor((z - oz) / TILE_SIZE_FT) };
          const ok = w.placeObject(id, tile, (((rotation % 4) + 4) % 4) as 0 | 1 | 2 | 3).ok;
          useWorldTileStore.setState({ version: w.version });
          return ok;
        },
      },
    };
    return () => {
      spawned.forEach((o) => o.removeFromParent());
      delete window.__bot;
    };
  }, [scene, gl, camera]);
  return null;
};
