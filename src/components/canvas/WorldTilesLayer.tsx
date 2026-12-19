/**
 * World tile layer (Step 2): placeholder boxes for everything placed on the tile grid, and the
 * avatar-relative ghost preview (green = can place, red = blocked).
 *
 * All placed boxes share ONE InstancedMesh (one draw call). Step 3 replaces the boxes with cached
 * per-asset meshes; the data and ghost logic stay the same.
 */
import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../../store/useGameStore';
import { useWorldTileStore } from '../../store/useWorldTileStore';
import { tileAim, removeAtAim, currentPlayerCircle } from '../../store/worldTileAim';
import { cameraHandoff } from '../../engine/cameraHandoff';
import { getGroundHeight } from '../../world/terrain';
import { TILE_SIZE_FT, type WorldTiles } from '../../engine/worldTiles/worldTiles';
import { targetTileAhead } from '../../engine/worldTiles/placement';
import { WALL_E, WALL_N, WALL_S, WALL_W, type Rotation, type TileCoord } from '../../types/worldTiles';

/** Placeholder look per asset id (height in feet; `size` shrinks small 1×1 props inside their tile). */
interface PlaceholderLook {
  color: string;
  height: number;
  size?: number;
}

export const TILE_PLACEHOLDER_LOOK: Record<string, PlaceholderLook> = {
  grass: { color: '#7fb069', height: 0.06 },
  concrete: { color: '#cfc9bf', height: 0.06 },
  paving: { color: '#b98a6a', height: 0.06 },
  dirt_path: { color: '#a47b55', height: 0.06 },
  fence_wood: { color: '#b07a4a', height: 3 },
  garden_wall: { color: '#9c9488', height: 3.5 },
  hedge: { color: '#3f7a3a', height: 3.5 },
  lantern: { color: '#f2c14e', height: 3.2, size: 0.7 },
  planter: { color: '#a0522d', height: 1.6, size: 1.4 },
  flower_patch: { color: '#e27396', height: 0.6, size: 1.6 },
  bench: { color: '#8b5a2b', height: 1.5 },
  picnic_table: { color: '#c08040', height: 2.5 },
};
const FALLBACK_LOOK: PlaceholderLook = { color: '#ff00ff', height: 1 };
const lookOf = (id: string | undefined): PlaceholderLook => (id && TILE_PLACEHOLDER_LOOK[id]) || FALLBACK_LOOK;

const GROUND_LIFT = 0.02;
const WALL_DIRS: [number, number, number][] = [
  [WALL_N, 0, -1],
  [WALL_E, 1, 0],
  [WALL_S, 0, 1],
  [WALL_W, -1, 0],
];

interface BoxInstance {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  color: string;
}

/** Footprint center (feet) of an object anchored at `anchor`. */
function footprintCenter(world: WorldTiles, id: string, anchor: TileCoord, rotation: Rotation): [number, number, TileCoord[]] {
  const tiles = world.footprintTiles(id, anchor, rotation);
  let x = 0;
  let z = 0;
  for (const t of tiles) {
    const [cx, cz] = world.tileCenter(t.ix, t.iz);
    x += cx;
    z += cz;
  }
  return [x / tiles.length, z / tiles.length, tiles];
}

/** Box list for the whole tile world (ground plates, wall posts + arms toward connected neighbours, object blocks). */
export function buildTileBoxes(world: WorldTiles): BoxInstance[] {
  const out: BoxInstance[] = [];
  const reg = world.registry;
  world.forEachFilledTile((t) => {
    const [cx, cz] = world.tileCenter(t.ix, t.iz);
    const base = getGroundHeight(cx, cz);
    if (t.groundId) {
      const look = lookOf(reg.byNumber(t.groundId)?.id);
      out.push({ x: cx, y: base + GROUND_LIFT + look.height / 2, z: cz, sx: TILE_SIZE_FT, sy: look.height, sz: TILE_SIZE_FT, color: look.color });
    }
    if (t.wallId) {
      const look = lookOf(reg.byNumber(t.wallId)?.id);
      out.push({ x: cx, y: base + look.height / 2, z: cz, sx: 0.6, sy: look.height, sz: 0.6, color: look.color });
      const armH = look.height * 0.8;
      for (const [bit, dx, dz] of WALL_DIRS) {
        if (!(t.wallMask & bit)) continue;
        out.push({
          x: cx + dx * 0.5,
          y: base + armH / 2,
          z: cz + dz * 0.5,
          sx: dx ? 1 : 0.35,
          sy: armH,
          sz: dz ? 1 : 0.35,
          color: look.color,
        });
      }
    }
    // Objects: one block per object, emitted from its anchor tile.
    if (t.objectId && t.occupiedBy && t.occupiedBy.ix === t.ix && t.occupiedBy.iz === t.iz) {
      const id = reg.byNumber(t.objectId)?.id ?? '';
      const look = lookOf(id);
      const [ox, oz, tiles] = footprintCenter(world, id, t.occupiedBy, t.rotation);
      const xs = tiles.map((c) => c.ix);
      const zs = tiles.map((c) => c.iz);
      const w = (Math.max(...xs) - Math.min(...xs) + 1) * TILE_SIZE_FT;
      const d = (Math.max(...zs) - Math.min(...zs) + 1) * TILE_SIZE_FT;
      const inset = look.size ?? 0;
      const sx = inset ? Math.min(inset, w) : w - 0.4;
      const sz = inset ? Math.min(inset, d) : d - 0.4;
      const oBase = getGroundHeight(ox, oz);
      out.push({ x: ox, y: oBase + look.height / 2, z: oz, sx, sy: look.height, sz, color: look.color });
    }
  });
  return out;
}

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();

const PlacedTiles: React.FC = () => {
  const world = useWorldTileStore((s) => s.world);
  const version = useWorldTileStore((s) => s.version);
  const boxes = useMemo(() => buildTileBoxes(world), [world, version]);
  // Grow capacity in powers of two so the InstancedMesh is only rebuilt occasionally.
  const capacity = Math.max(64, 2 ** Math.ceil(Math.log2(Math.max(1, boxes.length))));
  const ref = useRef<THREE.InstancedMesh>(null);
  const material = useMemo(() => new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0 }), []);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    boxes.forEach((b, i) => {
      _m.compose(_p.set(b.x, b.y, b.z), _q.identity(), _s.set(b.sx, b.sy, b.sz));
      mesh.setMatrixAt(i, _m);
      mesh.setColorAt(i, _c.set(b.color));
    });
    mesh.count = boxes.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [boxes, capacity]);

  return (
    <instancedMesh
      key={capacity}
      ref={ref}
      args={[UNIT_BOX, material, capacity]}
      castShadow
      receiveShadow
      frustumCulled={false}
      name="world-tiles-placeholder"
    />
  );
};

const GHOST_GREEN = new THREE.Color('#4ade80');
const GHOST_RED = new THREE.Color('#f87171');
const MAX_GHOST_TILES = 4;

const GhostPreview: React.FC = () => {
  const group = useRef<THREE.Group>(null);
  const tiles = useRef<(THREE.Mesh | null)[]>([]);
  const material = useMemo(
    () => new THREE.MeshBasicMaterial({ color: GHOST_GREEN, transparent: true, opacity: 0.45, depthWrite: false }),
    []
  );
  const outline = useMemo(
    () => new THREE.MeshBasicMaterial({ color: GHOST_GREEN, wireframe: true, transparent: true, opacity: 0.9 }),
    []
  );

  useFrame(() => {
    const g = group.current;
    if (!g) return;
    const game = useGameStore.getState();
    const st = useWorldTileStore.getState();
    const visible = st.active && game.mode === 'builder' && !game.drivingVehicleId;
    g.visible = visible;
    if (!visible) {
      tileAim.tile = null;
      return;
    }
    const p = cameraHandoff.playerPos;
    const target = targetTileAhead(st.world, p.x, p.z, cameraHandoff.avatarYaw);
    tileAim.tile = target;
    const asset = st.world.registry.get(st.assetId);
    const look = lookOf(st.assetId);
    const covered = asset?.layer === 'object' ? st.world.footprintTiles(st.assetId, target, st.rotation) : [target];
    const ok = st.canPlace(target, currentPlayerCircle()).ok;
    material.color.copy(ok ? GHOST_GREEN : GHOST_RED);
    outline.color.copy(ok ? GHOST_GREEN : GHOST_RED);
    const h = Math.max(0.15, look.height);
    for (let i = 0; i < MAX_GHOST_TILES; i++) {
      const m = tiles.current[i];
      if (!m) continue;
      const t = covered[i];
      m.visible = !!t;
      if (!t) continue;
      const [cx, cz] = st.world.tileCenter(t.ix, t.iz);
      m.position.set(cx, getGroundHeight(cx, cz) + GROUND_LIFT + h / 2, cz);
      m.scale.set(TILE_SIZE_FT - 0.08, h, TILE_SIZE_FT - 0.08);
    }
  });

  return (
    <group ref={group} visible={false} name="world-tiles-ghost">
      {Array.from({ length: MAX_GHOST_TILES }, (_, i) => (
        <mesh key={i} ref={(m) => (tiles.current[i] = m)} geometry={UNIT_BOX} material={material} renderOrder={10}>
          <mesh geometry={UNIT_BOX} material={outline} />
        </mesh>
      ))}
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
      if (game.mode !== 'builder' || game.drivingVehicleId) return;
      const st = useWorldTileStore.getState();
      if (e.code === 'KeyT' && !e.repeat) {
        st.toggleActive();
        game.showToast(st.active ? 'Tile Build off' : 'Tile Build on — click to place, X removes, R rotates, [ ] switch item', 2200);
        return;
      }
      if (!st.active) return;
      if (e.code === 'KeyR' && !e.repeat) st.rotate(e.shiftKey ? -1 : 1);
      else if (e.code === 'KeyX' && !e.repeat) removeAtAim();
      else if (e.code === 'BracketRight') st.cycleAsset(1);
      else if (e.code === 'BracketLeft') st.cycleAsset(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return null;
};

export const WorldTilesLayer: React.FC = () => (
  <>
    <PlacedTiles />
    <GhostPreview />
    <TileBuildKeys />
  </>
);
