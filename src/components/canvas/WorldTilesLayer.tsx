/**
 * World tile layer rendering (Steps 3–4).
 *
 * - TileInstancesLayer: one InstancedMesh per cached mesh part (tileMeshes.ts), so draw calls grow with
 *   the number of distinct assets on screen, never with the number of tiles.
 * - TileColliders: one fixed Rapier body with merged box colliders for solid walls and objects (vehicles
 *   bump into them). Ground tiles are visual only. The avatar uses the O(1) tile lookup instead.
 * - Juice (Step 4): new pieces pop in with spring squash-and-stretch, staggered as a wave by distance from
 *   the avatar, with dust at the base; removals puff dust; soft props sway. Animation only ever touches the
 *   instance matrices (visuals), never the colliders.
 * - GhostPreview: the selected asset's real mesh, translucent green / red, on the aimed tile (ahead of the
 *   avatar, or under the cursor; see pointerAim.ts), with the wall arms it would grow toward neighbours.
 */
import { RUSTLE_MS, tileRustle } from '../../engine/worldTiles/avatarTileBody';
import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { CuboidCollider, RigidBody, useRapier, type RapierRigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { useGameStore } from '../../store/useGameStore';
import { openingTilesFor, useWorldTileStore } from '../../store/useWorldTileStore';
import { useInteractiveAssetsStore } from '../../store/useInteractiveAssetsStore';
import { useAvatarCreatorStore } from '../../store/useAvatarCreatorStore';
import {
  tileAim,
  tileDrag,
  removeAtAim,
  currentPlayerCircle,
  areaPreview,
  tilePointerCancel,
  tilePointerDown,
  tilePointerFrame,
  tilePointerUp,
  type AimKind,
} from '../../store/worldTileAim';
import { cursorAimAt, rayToGround } from '../../engine/worldTiles/pointerAim';
import { BRUSH_SIZES } from '../../engine/worldTiles/areaTools';
import { cameraHandoff } from '../../engine/cameraHandoff';
import { tileGroundHeight as getGroundHeight } from '../../engine/worldTiles/tileGround';
import { TILE_SIZE_FT, type WorldTiles } from '../../engine/worldTiles/worldTiles';
import { FLOOR_SLAB_FT, levelOffsetFt } from '../../engine/worldTiles/levels';
import { AHEAD_AIM_LEFT_FT, PLACE_REACH_FT, targetTileAhead } from '../../engine/worldTiles/placement';
import { getTileParts, wallPieceKey, type TileVisualPart } from '../../engine/worldTiles/tileMeshes';
import { visualSpecOf, type TileVisualSpec } from '../../engine/worldTiles/tileVisualSpecs';
import { PopAnimator, staggerDelays } from '../../engine/juice/popAnimator';
import { DustSystem } from '../../engine/juice/dustBurst';
import { installTileSfx } from '../../engine/juice/tileSfx';
import {
  GROUND_LIFT_FT,
  WALL_ARM_ROT_Y,
  buildTileColliders,
  buildTileInstances,
  objectFootprint,
  predictedWallMask,
  predictedWallPost,
  WALL_DECOR_OFFSET_FT,
  WALL_DECOR_Y_FT,
  type TileInstance,
} from '../../engine/worldTiles/tileInstances';
import { groundSurfaceOffsetAt } from '../../engine/worldTiles/groundTransitions';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _qt = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _scale: [number, number, number] = [1, 1, 1];

// ── Juice state shared by the layer (one per app) ───────────────────────────
export const tilePops = new PopAnimator();
export const tileDust = new DustSystem(256);
/** Where to puff dust when a pending pop begins (key → base centre + ring radius). */
const pendingDust = new Map<string, { x: number; y: number; z: number; radius: number }>();
/** Above this many changes at once (e.g. loading a save), pieces just appear. */
/** Larger edits (beyond one full 32 × 32 rectangle) appear without the pop wave. */
const MAX_ANIMATED_CHANGES = 1100;
/** Dust puffs per edit at most; a big fill puffs on an even sample of its pieces. */
const MAX_DUST_PER_EDIT = 48;

const assetOfKey = (batchKey: string) => batchKey.split('#')[0];
const instanceKey = (batchKey: string, it: TileInstance) => `${batchKey}|${it.ix},${it.iz}|${it.rotY.toFixed(3)}`;
const seedOf = (ix: number, iz: number) => {
  const h = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453;
  return (h - Math.floor(h)) * Math.PI * 2;
};

/** Writes one instance matrix: base transform × pop squash/stretch × idle sway. Pivot is the base. */
function composeInstance(it: TileInstance, key: string, sway: TileVisualSpec['sway'], t: number, out: THREE.Matrix4) {
  _scale[0] = _scale[1] = _scale[2] = 1;
  tilePops.scaleOf(key, _scale);
  _q.setFromAxisAngle(_up, it.rotY);
  if (sway) {
    const seed = seedOf(it.ix, it.iz);
    _scale[1] *= 1 + sway.breath * Math.sin(t * sway.speed * 0.6 + seed);
    if (sway.tilt) {
      _e.set(sway.tilt * Math.sin(t * sway.speed + seed), 0, sway.tilt * 0.7 * Math.sin(t * sway.speed * 0.83 + seed * 1.7));
      _q.multiply(_qt.setFromEuler(_e));
    }
    // Soft-push rustle: a hedge the avatar walks through wobbles for a moment (avatarTileBody.ts).
    if (tileRustle.size) {
      const rk = `${it.ix},${it.iz}`;
      const t0 = tileRustle.get(rk);
      if (t0 !== undefined) {
        const age = (performance.now() - t0) / RUSTLE_MS;
        if (age >= 1) tileRustle.delete(rk);
        else {
          const a = 0.075 * (1 - age) * Math.sin(age * Math.PI * 7);
          _q.multiply(_qt.setFromEuler(_e.set(a, 0, a * 0.6)));
        }
      }
    }
  }
  out.compose(_p.set(it.x, it.y, it.z), _q, _s.set(_scale[0], _scale[1], _scale[2]));
}

/** Capacity in powers of two, so the InstancedMesh is only re-created when a batch outgrows it. */
const capacityFor = (n: number) => Math.max(16, 2 ** Math.ceil(Math.log2(Math.max(1, n))));

interface BatchData {
  batchKey: string;
  instances: TileInstance[];
  keys: string[];
}

const TileBatch: React.FC<{ data: BatchData; ground: boolean }> = ({ data, ground }) => {
  const parts = getTileParts(data.batchKey);
  const spec = visualSpecOf(assetOfKey(data.batchKey));
  const capacity = capacityFor(data.instances.length);
  const meshes = useRef<(THREE.InstancedMesh | null)[]>([]);
  const animating = useRef(true);

  useLayoutEffect(() => {
    const t = performance.now() / 1000;
    for (const mesh of meshes.current) {
      if (!mesh) continue;
      mesh.count = data.instances.length;
      // Culling sphere from the REST pose: pieces still at scale 0 (waiting to pop) must count at full size,
      // or the mesh can be culled while they grow. r170's computeBoundingSphere covers every instance.
      data.instances.forEach((it, i) => {
        _q.setFromAxisAngle(_up, it.rotY);
        _m.compose(_p.set(it.x, it.y, it.z), _q, _s.set(1, 1, 1));
        mesh.setMatrixAt(i, _m);
      });
      mesh.computeBoundingSphere();
      if (mesh.boundingSphere) mesh.boundingSphere.radius += 0.5; // sway / squash headroom
      // Then the animated pose for this frame.
      data.instances.forEach((it, i) => {
        composeInstance(it, data.keys[i], spec.sway, t, _m);
        mesh.setMatrixAt(i, _m);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
    animating.current = true;
  }, [data, capacity, spec]);

  useFrame((state) => {
    // Only touch instances that are popping or swaying; settled batches cost nothing per frame.
    if (!spec.sway && (!animating.current || tilePops.activeCount === 0)) {
      animating.current = false;
      return;
    }
    const t = state.clock.elapsedTime;
    let any = false;
    for (let i = 0; i < data.instances.length; i++) {
      const key = data.keys[i];
      const popping = tilePops.isAnimating(key);
      if (!popping && !spec.sway) continue;
      any = true;
      composeInstance(data.instances[i], key, spec.sway, t, _m);
      for (const mesh of meshes.current) mesh?.setMatrixAt(i, _m);
    }
    // One more pass after the last pop settles writes the exact rest pose, then the batch goes idle.
    if (any || animating.current) for (const mesh of meshes.current) if (mesh) mesh.instanceMatrix.needsUpdate = true;
    if (!any && !spec.sway) {
      for (let i = 0; i < data.instances.length; i++) {
        composeInstance(data.instances[i], data.keys[i], undefined, t, _m);
        for (const mesh of meshes.current) mesh?.setMatrixAt(i, _m);
      }
      animating.current = false;
    }
  });

  return (
    <>
      {parts.map((part: TileVisualPart, i) => (
        <instancedMesh
          key={`${i}-${capacity}`}
          ref={(m) => (meshes.current[i] = m)}
          args={[part.geometry, part.material, capacity]}
          castShadow={!ground}
          receiveShadow
          name={`world-tiles:${data.batchKey}:${i}`}
        />
      ))}
    </>
  );
};

/** Steps the pop springs and dust once per frame, before the batches draw (negative priority runs first). */
const JuiceDriver: React.FC = () => {
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    for (const key of tilePops.step(dt)) {
      const d = pendingDust.get(key);
      if (d) {
        tileDust.burst(d.x, d.y, d.z, { radius: d.radius, count: d.radius > 1.2 ? 12 : 8 });
        pendingDust.delete(key);
      }
    }
    tileDust.step(dt);
  }, -1);
  return null;
};

const DUST_GEO = new THREE.IcosahedronGeometry(0.5, 1);
const DUST_MAT = new THREE.MeshStandardMaterial({ color: '#f1e9da', roughness: 1, transparent: true, opacity: 0.85, depthWrite: false });

const DustPuffs: React.FC = () => {
  const ref = useRef<THREE.InstancedMesh>(null);
  const wasAlive = useRef(false);
  useFrame(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const alive = tileDust.aliveCount > 0;
    if (!alive && !wasAlive.current) return;
    tileDust.particles.forEach((p, i) => {
      const d = DustSystem.sizeOf(p);
      _m.compose(_p.set(p.x, p.y, p.z), _q.identity(), _s.set(d, d, d));
      mesh.setMatrixAt(i, _m);
    });
    mesh.instanceMatrix.needsUpdate = true;
    wasAlive.current = alive;
  });
  return <instancedMesh ref={ref} args={[DUST_GEO, DUST_MAT, tileDust.capacity]} frustumCulled={false} renderOrder={5} name="world-tiles-dust" />;
};

/** Every building floor (levels.ts). While building, floors above the active one are cut away so it is visible. */
export const TileInstancesLayer: React.FC = () => {
  const levels = useWorldTileStore((s) => s.levels);
  const level = useWorldTileStore((s) => s.level);
  const version = useWorldTileStore((s) => s.version);
  const building = useWorldTileStore((s) => s.active);
  const top = building ? level : levels.length - 1;
  return (
    <>
      {levels.map((w, i) =>
        i <= top ? <LevelInstances key={i} world={w} level={i} version={i === level ? version : w.version} /> : null
      )}
    </>
  );
};

const SLAB_GEO = new THREE.BoxGeometry(TILE_SIZE_FT, FLOOR_SLAB_FT, TILE_SIZE_FT);
const SLAB_MAT = new THREE.MeshStandardMaterial({ color: '#d8d2c6', roughness: 0.9 });

/** Under-floor structure for an upper floor's ground tiles, so a slab reads as solid from below. */
const LevelSlabs: React.FC<{ points: { x: number; y: number; z: number }[] }> = ({ points }) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    points.forEach((p, i) => {
      _m.compose(_p.set(p.x, p.y - FLOOR_SLAB_FT / 2, p.z), _q.identity(), _s.set(1, 1, 1));
      mesh.setMatrixAt(i, _m);
    });
    mesh.count = points.length;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [points]);
  if (!points.length) return null;
  return <instancedMesh ref={ref} args={[SLAB_GEO, SLAB_MAT, capacityFor(points.length)]} castShadow receiveShadow name="world-tiles-slabs" />;
};

const LevelInstances: React.FC<{ world: WorldTiles; level: number; version: number }> = ({ world, level, version }) => {
  const prev = useRef<{ world: typeof world; info: Map<string, { x: number; y: number; z: number; batchKey: string; radius: number }> } | null>(null);

  const batches = useMemo(() => {
    const out: BatchData[] = [];
    const info = new Map<string, { x: number; y: number; z: number; batchKey: string; radius: number }>();
    const lift = levelOffsetFt(level);
    const gh = lift ? (x: number, z: number) => getGroundHeight(x, z) + lift : getGroundHeight;
    const keyPrefix = level ? `L${level}:` : '';
    for (const [batchKey, instances] of buildTileInstances(world, gh)) {
      const keys = instances.map((it) => keyPrefix + instanceKey(batchKey, it));
      out.push({ batchKey, instances, keys });
      const asset = world.registry.get(assetOfKey(batchKey));
      // Dust ring radius: about half the footprint's longer side (feet).
      const fp = asset ? (Math.max(asset.footprint.w, asset.footprint.d) * TILE_SIZE_FT) / 2 : 0.5;
      instances.forEach((it, i) => info.set(keys[i], { x: it.x, y: it.y, z: it.z, batchKey, radius: fp }));
    }

    // Diff against the previous build: new pieces pop in as a wave, removed pieces puff dust.
    const before = prev.current;
    if (before && before.world === world) {
      const added = [...info.keys()].filter((k) => !before.info.has(k));
      const removed = [...before.info.keys()].filter((k) => !info.has(k));
      if (added.length + removed.length <= MAX_ANIMATED_CHANGES) {
        const p = cameraHandoff.playerPos;
        const pts = added.map((k) => info.get(k)!);
        const delays = staggerDelays(pts, { x: p.x, z: p.z }, 24, 2, 420);
        const addEvery = Math.max(1, Math.ceil(added.length / MAX_DUST_PER_EDIT));
        const isTrimPiece = (k: string) =>
          k.endsWith('#arm') || k.endsWith('#edge') || k.endsWith('#outer') || k.endsWith('#inner');
        added.forEach((k, i) => {
          const d = pts[i];
          tilePops.start(k, 'crisp', delays[i]);
          if (!isTrimPiece(d.batchKey) && i % addEvery === 0) pendingDust.set(k, { x: d.x, y: d.y, z: d.z, radius: d.radius * 0.65 });
        });
        const removeEvery = Math.max(1, Math.ceil(removed.length / MAX_DUST_PER_EDIT));
        removed.forEach((k, i) => {
          const d = before.info.get(k)!;
          if (!isTrimPiece(d.batchKey) && i % removeEvery === 0) tileDust.burst(d.x, d.y, d.z, { radius: d.radius * 0.7, count: 6, speed: 2.0 });
        });
      }
    }
    prev.current = { world, info };
    return out;
  }, [world, version, level]);

  const slabPoints = useMemo(() => {
    if (!level) return [];
    const pts: { x: number; y: number; z: number }[] = [];
    for (const b of batches) {
      if (world.registry.get(assetOfKey(b.batchKey))?.layer !== 'ground') continue;
      for (const it of b.instances) pts.push({ x: it.x, y: getGroundHeight(it.x, it.z) + levelOffsetFt(level), z: it.z });
    }
    return pts;
  }, [batches, world, level]);

  return (
    <group name={level ? `world-tiles-L${level}` : 'world-tiles'}>
      <LevelSlabs points={slabPoints} />
      {batches.map((b) => (
        <TileBatch key={b.batchKey} data={b} ground={world.registry.get(assetOfKey(b.batchKey))?.layer === 'ground'} />
      ))}
    </group>
  );
};

/** Mount inside <Physics>. Rebuilt only when the tile world changes. */
export const TileColliders: React.FC = () => {
  const levels = useWorldTileStore((s) => s.levels);
  const version = useWorldTileStore((s) => s.version);
  // Every floor's walls and furniture, at that floor's height (levels.ts).
  const boxes = useMemo(
    () =>
      levels.flatMap((w, i) =>
        buildTileColliders(w, i ? (x: number, z: number) => getGroundHeight(x, z) + levelOffsetFt(i) : getGroundHeight)
      ),
    [levels, version]
  );
  const bodyRef = useRef<RapierRigidBody>(null);
  const { world: physics, rapier } = useRapier();

  // QA probe (only when the test API is installed): a real Rapier ray cast against the colliders.
  useEffect(() => {
    const api = window.__hbTest;
    if (!api) return;
    api.tileColliderRay = (from, to) => {
      const dir = { x: to[0] - from[0], y: to[1] - from[1], z: to[2] - from[2] };
      const len = Math.hypot(dir.x, dir.y, dir.z) || 1;
      const ray = new rapier.Ray({ x: from[0], y: from[1], z: from[2] }, { x: dir.x / len, y: dir.y / len, z: dir.z / len });
      const hit = physics.castRay(ray, len, true);
      const body = hit?.collider.parent();
      const tileCollider = !!(hit && body && bodyRef.current && body.handle === bodyRef.current.handle);
      return { hit: !!hit, tileCollider, distance: hit ? hit.timeOfImpact : null, tileBoxes: boxes.length };
    };
    return () => {
      delete api.tileColliderRay;
    };
  }, [physics, rapier, boxes]);

  if (!boxes.length) return null;
  return (
    <RigidBody ref={bodyRef} key={`tiles-${version}`} type="fixed" colliders={false} name="world-tiles-colliders">
      {boxes.map((b, i) => (
        <CuboidCollider key={i} args={[b.hx, b.hy, b.hz]} position={[b.x, b.y, b.z]} />
      ))}
    </RigidBody>
  );
};

// ── Ghost ───────────────────────────────────────────────────────────────────
const GHOST_GREEN = new THREE.Color('#4ade80');
const GHOST_RED = new THREE.Color('#f87171');
const GHOST_DEMOLISH = new THREE.Color('#fb923c');
const PLATE = new THREE.BoxGeometry(1, 1, 1);
const PLATE_OUTLINE = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));

/** What the ghost shows right now (for the Tile Lab readout and QA): its tint and why it is red. */
export const tileGhost: {
  visible: boolean;
  ok: boolean;
  tint: 'green' | 'red' | 'demolish';
  reason: string | null;
  at: { ix: number; iz: number } | null;
  outlineVisible: boolean;
  /** fill: translucent plate (+ body); outline: just the crisp outline, over an already-filled ground tile. */
  style: 'fill' | 'outline';
  /** Multi-tile objects: the anchor (aimed) tile, marked on the ghost so even sizes read unambiguously. */
  anchor: { ix: number; iz: number } | null;
  /** Top-layer preview: 'surface <h> ft' when seating on furniture, 'wall' for wall decor, else null. */
  top: string | null;
} = {
  visible: false,
  ok: true,
  tint: 'green',
  reason: null,
  at: null,
  outlineVisible: false,
  style: 'fill',
  anchor: null,
  top: null,
};
/** Anchor-cell marker: a bright inset square drawn over everything. */
const ANCHOR_MARK = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));

/** Tile Build is live in this game mode: always in builder mode, in architect mode only when enabled. */
export function tileBuildLive(): AimKind | null {
  const game = useGameStore.getState();
  const st = useWorldTileStore.getState();
  const ia = useInteractiveAssetsStore.getState();
  if (!st.active || game.drivingVehicleId || ia.drivingVehicleUid || ia.vehicleTransition) return null;
  // The Character Creator owns the mouse (orbit drag): no aim, ghost or placement while it is open.
  if (useAvatarCreatorStore.getState().open) return null;
  if (game.mode === 'builder') return st.aimSource;
  if (game.mode === 'architect' && st.architectTiles) return 'architect';
  return null;
}

/** Mouse position over the canvas in normalized device coords, kept outside React. */
export const pointerCursor = { x: 0, y: 0, over: false };

const CursorTracker: React.FC = () => {
  const { gl } = useThree();
  useEffect(() => {
    const dom = gl.domElement;
    const onMove = (e: PointerEvent) => {
      const r = dom.getBoundingClientRect();
      pointerCursor.x = ((e.clientX - r.left) / r.width) * 2 - 1;
      pointerCursor.y = -((e.clientY - r.top) / r.height) * 2 + 1;
      pointerCursor.over = true;
    };
    const onLeave = () => {
      pointerCursor.over = false;
    };
    dom.addEventListener('pointermove', onMove);
    dom.addEventListener('pointerleave', onLeave);
    return () => {
      dom.removeEventListener('pointermove', onMove);
      dom.removeEventListener('pointerleave', onLeave);
    };
  }, [gl]);
  return null;
};

/** Left click places at the cursor in architect Tile Build (builder mode clicks go through BuilderController). */
const ArchitectTileClicks: React.FC = () => {
  const { gl } = useThree();
  useEffect(() => {
    const dom = gl.domElement;
    const onDown = (e: MouseEvent) => {
      if (e.button !== 0 || tileBuildLive() !== 'architect') return;
      if ((e.target as HTMLElement | null)?.closest?.('[data-hud]')) return;
      tilePointerDown(e.shiftKey);
    };
    const onUp = (e: MouseEvent) => {
      if (e.button === 0 && tileBuildLive() === 'architect') tilePointerUp();
    };
    dom.addEventListener('mousedown', onDown);
    window.addEventListener('mouseup', onUp);
    return () => {
      dom.removeEventListener('mousedown', onDown);
      window.removeEventListener('mouseup', onUp);
    };
  }, [gl]);
  return null;
};

const _ray = new THREE.Raycaster();
const _ndc = new THREE.Vector2();

function clearAim() {
  tileAim.tile = null;
  tileAim.kind = null;
  tileAim.point = null;
  tileAim.distance = null;
  tileAim.blocked = null;
}

const GhostPreview: React.FC = () => {
  const assetId = useWorldTileStore((s) => s.assetId);
  const layer = useWorldTileStore((s) => s.world.registry.get(s.assetId)?.layer);
  const group = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const arms = useRef<(THREE.Group | null)[]>([]);
  const post = useRef<THREE.Group>(null);
  const plate = useRef<THREE.Mesh>(null);
  const outline = useRef<THREE.LineSegments>(null);
  const anchorMark = useRef<THREE.Group>(null);
  const anchorMat = useMemo(
    () => new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, depthTest: false, depthWrite: false }),
    []
  );
  const anchorLineMat = useMemo(
    () => new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 1, depthTest: false, depthWrite: false }),
    []
  );

  const bodyMat = useMemo(
    () => new THREE.MeshBasicMaterial({ color: GHOST_GREEN, transparent: true, opacity: 0.44, depthWrite: false }),
    []
  );
  const plateMat = useMemo(
    () => new THREE.MeshBasicMaterial({ color: GHOST_GREEN, transparent: true, opacity: 0.34, depthWrite: false }),
    []
  );
  // Crisp see-through outline drawn with depthTest=false so hover footprints stay readable over
  // already-occupied benches/tables/walls AND when ahead-aim sits behind the avatar.
  const outlineMat = useMemo(
    () => new THREE.LineBasicMaterial({ color: GHOST_GREEN, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false }),
    []
  );
  const isWall = layer === 'wall';
  const bodyParts = useMemo(() => getTileParts(isWall ? wallPieceKey(assetId, 'post') : assetId), [assetId, isWall]);
  const armParts = useMemo(() => (isWall ? getTileParts(wallPieceKey(assetId, 'arm')) : []), [assetId, isWall]);

  useFrame(({ camera }) => {
    const g = group.current;
    if (!g) return;
    const st = useWorldTileStore.getState();
    // The active building floor (levels.ts): aim plane, ghost and markers sit on its slab.
    const lift = levelOffsetFt(st.level);
    const gh = (x: number, z: number) => getGroundHeight(x, z) + lift;
    const kind = tileBuildLive();
    if (!kind) {
      g.visible = false;
      tileGhost.visible = false;
      tileGhost.outlineVisible = false;
      clearAim();
      if (tileDrag.mode) tilePointerCancel();
      return;
    }
    const w = st.world;
    const p = cameraHandoff.playerPos;
    let target: { ix: number; iz: number };
    if (kind === 'ahead') {
      target = targetTileAhead(w, p.x, p.z, cameraHandoff.avatarYaw, PLACE_REACH_FT, AHEAD_AIM_LEFT_FT);
      tileAim.point = null;
      tileAim.distance = null;
      tileAim.blocked = null;
    } else {
      // Cursor aim: the tile under the mouse (hidden while the cursor is off the canvas or locked).
      if (!pointerCursor.over || document.pointerLockElement) {
        g.visible = false;
        tileGhost.visible = false;
        tileGhost.outlineVisible = false;
        clearAim();
        return;
      }
      _ndc.set(pointerCursor.x, pointerCursor.y);
      _ray.setFromCamera(_ndc, camera);
      const o = _ray.ray.origin;
      const d = _ray.ray.direction;
      // Hit the ground plane at the avatar's height, then once more at the height found there (slopes).
      let hit = rayToGround(o, d, gh(p.x, p.z));
      if (hit) hit = rayToGround(o, d, gh(hit.x, hit.z)) ?? hit;
      if (!hit) {
        g.visible = false;
        tileGhost.visible = false;
        tileGhost.outlineVisible = false;
        clearAim();
        return;
      }
      const aim = cursorAimAt(w, hit, kind === 'cursor' ? p : null, st.reachFt);
      target = aim.tile;
      tileAim.point = aim.point;
      tileAim.distance = aim.distance;
      tileAim.blocked = aim.inReach ? null : 'out_of_reach';
    }
    if (!w.inBounds(target.ix, target.iz)) {
      // Hide stray floating ghost when the targeted tile itself is past the world/lab edge
      // (multi-tile props anchored inside bounds that overhang the edge still show red: out_of_bounds).
      g.visible = false;
      tileGhost.visible = false;
      tileGhost.outlineVisible = false;
      clearAim();
      return;
    }
    g.visible = true;
    tileAim.tile = target;
    tileAim.kind = kind;
    tilePointerFrame(); // extend a held brush stroke to the new aim

    const area = areaPreview();
    const check = area || st.demolish || tileAim.blocked ? null : st.canPlace(target, currentPlayerCircle());
    const ok = area ? area.inReach : !tileAim.blocked && (st.demolish || !!check?.ok);
    const color = !ok ? GHOST_RED : st.demolish ? GHOST_DEMOLISH : GHOST_GREEN;
    tileGhost.visible = true;
    tileGhost.ok = ok;
    tileGhost.tint = !ok ? 'red' : st.demolish ? 'demolish' : 'green';
    tileGhost.reason = ok ? null : tileAim.blocked ?? (check && !check.ok ? check.reason : area ? 'out_of_reach' : null);
    tileGhost.at = check && !check.ok ? check.at ?? null : null;
    tileGhost.outlineVisible = true;
    bodyMat.color.copy(color);
    // In ahead-aim, disable depthTest on the ghost body so it reads clearly even when behind the avatar.
    bodyMat.depthTest = kind !== 'ahead';
    bodyMat.opacity = kind === 'ahead' ? 0.5 : 0.44;
    plateMat.color.copy(color);
    outlineMat.color.copy(color);

    const asset = w.registry.get(st.assetId);
    // Over a tile that already has ground, a filled green plate (and a translucent slab) would hide the
    // texture underneath: show only the crisp outline there. Demolish and area drags keep their plate.
    const groundUnder = !!w.getTile(target.ix, target.iz)?.groundId;
    const outlineOnly = groundUnder && !st.demolish && !area;
    tileGhost.style = outlineOnly ? 'outline' : 'fill';
    // The body ghost hides while demolishing or dragging an area; the plate shows what will change.
    if (body.current) body.current.visible = !st.demolish && !(area && area.kind === 'rect') && !(outlineOnly && asset?.layer === 'ground');
    // One plate over the whole footprint / rectangle / brush (a single tile for plain ground and walls).
    // Stackable props over a surface preview seated on it; wall decor previews on the wall face.
    const topPlace = asset?.layer === 'object' && !st.demolish ? w.topPlacementFor(st.assetId, target) : null;
    tileGhost.top = topPlace ? (topPlace.kind === 'surface' ? `surface ${topPlace.heightFt.toFixed(2)} ft` : 'wall') : null;
    const fpRect =
      asset?.layer === 'object' && !st.demolish && !topPlace && !asset.wallMount
        ? objectFootprint(w, st.assetId, target, st.rotation)
        : asset?.layer === 'wall' && asset.openingTiles > 1 && !st.demolish
          ? (() => {
              // A door previews its whole opening.
              const ts = openingTilesFor(w, st.assetId, target, st.rotation);
              const xs = ts.map((t) => t.ix);
              const zs = ts.map((t) => t.iz);
              return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs), cx: 0, cz: 0 };
            })()
          : null;
    const m = plate.current;
    const ol = outline.current;
    // Multi-tile objects mark their anchor (the aimed tile): an even side cannot centre on a tile, so this
    // shows which tile the footprint hangs from.
    const multi = !!fpRect && (fpRect.maxX > fpRect.minX || fpRect.maxZ > fpRect.minZ);
    tileGhost.anchor = multi ? { ix: target.ix, iz: target.iz } : null;
    const am = anchorMark.current;
    if (am) {
      am.visible = multi && !area;
      if (multi) {
        const [ax, az] = w.tileCenter(target.ix, target.iz);
        am.position.set(ax, gh(ax, az) + Math.max(GROUND_LIFT_FT + 0.06, groundSurfaceOffsetAt(w, ax, az, GROUND_LIFT_FT) + 0.05), az);
      }
    }
    if (m) m.visible = !outlineOnly;
    if (m) {
      let minX = fpRect?.minX ?? target.ix;
      let maxX = fpRect?.maxX ?? target.ix;
      let minZ = fpRect?.minZ ?? target.iz;
      let maxZ = fpRect?.maxZ ?? target.iz;
      if (area) {
        minX = Math.min(...area.tiles.map((t) => t.ix));
        maxX = Math.max(...area.tiles.map((t) => t.ix));
        minZ = Math.min(...area.tiles.map((t) => t.iz));
        maxZ = Math.max(...area.tiles.map((t) => t.iz));
      }
      const [x0, z0] = w.tileCenter(minX, minZ);
      const [x1, z1] = w.tileCenter(maxX, maxZ);
      const cx = (x0 + x1) / 2;
      const cz = (z0 + z1) / 2;
      const topLift =
        topPlace?.kind === 'surface'
          ? topPlace.heightFt + 0.02
          : Math.max(GROUND_LIFT_FT + 0.04, groundSurfaceOffsetAt(w, cx, cz, GROUND_LIFT_FT) + 0.025);
      const py = gh(cx, cz) + topLift;
      const sw = (maxX - minX + 1) * TILE_SIZE_FT - 0.06;
      const sd = (maxZ - minZ + 1) * TILE_SIZE_FT - 0.06;
      m.position.set(cx, py, cz);
      m.scale.set(sw, 0.045, sd);
      if (ol) {
        ol.position.set(cx, py + 0.015, cz);
        ol.scale.set(sw + 0.02, 0.055, sd + 0.02);
      }
    }

    const b = body.current;
    if (!b) return;
    if (asset?.layer === 'object' && (topPlace || asset.wallMount)) {
      const [cx, cz] = w.tileCenter(target.ix, target.iz);
      if (topPlace?.kind === 'surface' || !topPlace) {
        b.position.set(cx, gh(cx, cz) + (topPlace?.kind === 'surface' ? topPlace.heightFt : 0), cz);
        b.rotation.set(0, (st.rotation * Math.PI) / 2, 0);
      } else {
        // Wall decor faces the builder's side of the wall (same rule as placement).
        const alongX = w.wallRunAt(target).alongX;
        const p = cameraHandoff.playerPos;
        const rot = alongX ? (p.z >= cz ? 0 : 2) : p.x >= cx ? 1 : 3;
        const a = (rot * Math.PI) / 2;
        b.position.set(cx + Math.sin(a) * WALL_DECOR_OFFSET_FT, gh(cx, cz) + WALL_DECOR_Y_FT, cz + Math.cos(a) * WALL_DECOR_OFFSET_FT);
        b.rotation.set(0, a, 0);
      }
    } else if (asset?.layer === 'object') {
      const fp = fpRect!;
      b.position.set(fp.cx, gh(fp.cx, fp.cz), fp.cz);
      b.rotation.set(0, (st.rotation * Math.PI) / 2, 0);
    } else {
      const [cx, cz] = w.tileCenter(target.ix, target.iz);
      b.position.set(cx, gh(cx, cz) + (asset?.layer === 'ground' ? GROUND_LIFT_FT + 0.01 : 0), cz);
      b.rotation.set(0, 0, 0);
    }
    const mask = asset?.layer === 'wall' ? predictedWallMask(w, st.assetId, target) : 0;
    // Walls preview the post rule too: a straight tile between lattice posts shows rails only.
    if (post.current) post.current.visible = asset?.layer !== 'wall' || predictedWallPost(w, st.assetId, target);
    WALL_ARM_ROT_Y.forEach(([bit], i) => {
      const a = arms.current[i];
      if (a) a.visible = !!(mask & bit);
    });
  });

  return (
    <group ref={group} visible={false} name="world-tiles-ghost">
      <mesh ref={plate} geometry={PLATE} material={plateMat} renderOrder={10} />
      <lineSegments ref={outline} geometry={PLATE_OUTLINE} material={outlineMat} renderOrder={16} />
      <group ref={anchorMark} visible={false} name="ghost-anchor">
        <mesh geometry={PLATE} material={anchorMat} scale={[0.34, 0.02, 0.34]} rotation={[0, Math.PI / 4, 0]} renderOrder={18} />
        <lineSegments geometry={ANCHOR_MARK} material={anchorLineMat} scale={[0.86, 0.02, 0.86]} renderOrder={18} />
      </group>
      <group ref={body}>
        <group ref={post}>
          {bodyParts.map((part, i) => (
            <mesh key={`b${i}`} geometry={part.geometry} material={bodyMat} renderOrder={11} />
          ))}
        </group>
        {WALL_ARM_ROT_Y.map(([, rotY], i) => (
          <group key={`a${i}`} ref={(a) => (arms.current[i] = a)} rotation={[0, rotY, 0]} visible={false}>
            {armParts.map((part, j) => (
              <mesh key={j} geometry={part.geometry} material={bodyMat} renderOrder={11} />
            ))}
          </group>
        ))}
      </group>
    </group>
  );
};

/** Builder-mode keys for Tile Build: T toggles, R rotates (Shift+R back), X removes, [ and ] switch items. */
const TileBuildKeys: React.FC = () => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const game = useGameStore.getState();
      const st = useWorldTileStore.getState();
      const architectOk = game.mode === 'architect' && st.architectTiles;
      if ((game.mode !== 'builder' && !architectOk) || game.drivingVehicleId) return;
      if ((e.code === 'KeyT' || e.code === 'KeyB') && !e.repeat) {
        st.toggleActive();
        game.showToast(
          st.active
            ? 'Interact Mode — click or press E on doors, faucets, cabinets & props (B for Build)'
            : 'Build Mode — click/drag to place tiles & flooring (B or Esc to exit)',
          2200
        );
        return;
      }
      if (e.code === 'Escape' && !e.repeat && st.active) {
        st.setActive(false);
        game.showToast('Interact Mode — tile placement paused (press B to build)', 1600);
        return;
      }
      if (!st.active) return;
      if ((e.code === 'PageUp' || e.code === 'PageDown') && !e.repeat) {
        e.preventDefault();
        st.setLevel(st.level + (e.code === 'PageUp' ? 1 : -1));
        game.showToast(`Floor ${useWorldTileStore.getState().level + 1}`, 900);
        return;
      }
      if (e.code === 'KeyR' && !e.repeat) st.rotate(e.shiftKey ? -1 : 1);
      else if (e.code === 'KeyX' && !e.repeat) removeAtAim();
      else if (e.code === 'BracketRight') st.cycleAsset(1);
      else if (e.code === 'BracketLeft') st.cycleAsset(-1);
      else if (e.code === 'KeyF' && !e.repeat) {
        const next = st.fillTool === 'brush' ? 'rect' : 'brush';
        st.setFillTool(next);
        game.showToast(next === 'rect' ? 'Rectangle: press, drag, release to fill' : `Brush ${st.brushSize}×${st.brushSize}: hold and sweep to paint`, 1600);
      } else if (e.code === 'Minus' || e.code === 'Equal') {
        const i = BRUSH_SIZES.indexOf(st.brushSize);
        const n = BRUSH_SIZES[Math.min(BRUSH_SIZES.length - 1, Math.max(0, i + (e.code === 'Equal' ? 1 : -1)))];
        st.setBrushSize(n);
        game.showToast(`Brush ${n}×${n}`, 1000);
      } else if (e.code === 'Backspace' && !e.repeat) {
        e.preventDefault();
        st.setDemolish(!st.demolish);
        game.showToast(st.demolish ? 'Build mode' : 'Demolish: clicks, strokes and rectangles remove', 1600);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return null;
};

/** Visuals, ghost and keys (mount outside <Physics>; mount TileColliders inside it). */
export const WorldTilesLayer: React.FC = () => {
  useEffect(() => installTileSfx(), []);
  return (
    <>
      <JuiceDriver />
      <TileInstancesLayer />
      <DustPuffs />
      <CursorTracker />
      <GhostPreview />
      <TileBuildKeys />
      <ArchitectTileClicks />
    </>
  );
};
