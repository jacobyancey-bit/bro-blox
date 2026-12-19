/**
 * Tile Lab scene (`?tile-lab`): one flat, lit 32 × 32 ft chunk with a 1 ft grid, the real avatar and
 * controller, and the shipping tile renderer / ghost / colliders on an in-memory world.
 * Nothing else from the world is mounted (no terrain, house, town, biomes, weather or vehicles).
 */
import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Physics } from '@react-three/rapier';
import { BuilderController } from './BuilderController';
import { TileColliders, WorldTilesLayer } from './WorldTilesLayer';
import { useGameStore } from '../../store/useGameStore';
import { useWorldTileStore } from '../../store/useWorldTileStore';
import { useTileLabStore, type LabCameraMode } from '../../store/useTileLabStore';
import { cameraHandoff } from '../../engine/cameraHandoff';
import { BASE_GROUND_Y, setFlatGroundOverride } from '../../world/terrain';
import { setTileGroundHeight } from '../../engine/worldTiles/tileGround';
import { createDefaultTileRegistry } from '../../engine/worldTiles/registry';
import { WorldTiles } from '../../engine/worldTiles/worldTiles';
import type { Rotation } from '../../types/worldTiles';
import {
  LAB_CENTER_FT,
  LAB_GROUND_Y,
  LAB_MIN_FT,
  LAB_SIZE_FT,
  LAB_STEPS,
  LAB_TILE_BOUNDS,
  TILE_LAB_ACTIVE,
  fromLabTile,
  toLabTile,
  type LabStep,
} from '../../engine/tileLab';

// The whole lab world is flat: the avatar walks at y = 0 (walk height = ground − BASE_GROUND_Y) and
// tiles build on y = 0 too. Installed at import time so the very first frame already uses it.
if (TILE_LAB_ACTIVE) {
  setFlatGroundOverride(BASE_GROUND_Y + LAB_GROUND_Y);
  setTileGroundHeight(() => LAB_GROUND_Y);
}

export const newLabWorld = () => new WorldTiles(createDefaultTileRegistry(), { bounds: LAB_TILE_BOUNDS });

/** Asset ids the palette offers in a step, in registry order. */
export function labPaletteFor(step: LabStep): string[] {
  const layers = LAB_STEPS[step].layers;
  const reg = createDefaultTileRegistry();
  const ids: string[] = [];
  for (let n = 1; n <= reg.size; n++) {
    const a = reg.byNumber(n);
    if (a && layers.includes(a.layer)) ids.push(a.id);
  }
  return ids;
}

/** Puts the avatar on a lab tile (centre), facing −Z with the camera behind. */
function warpToLabTile(lx: number, lz: number, yaw = 0) {
  const t = fromLabTile(lx, lz);
  const w = useWorldTileStore.getState().world;
  const [x, z] = w.tileCenter(t.ix, t.iz);
  const game = useGameStore.getState();
  game.requestBuilderWarp([x, LAB_GROUND_Y, z], yaw, 'the Tile Lab');
  game.clearToast(); // no "Warped to…" toast on every spawn / reset
}

// ── Floor and grid ─────────────────────────────────────────────────────────
// Neutral cool mid-grey: every ground tile (including pale concrete) reads against it.
const FLOOR_COLOR = '#aab2b9';
const SURROUND_COLOR = '#8e959c';
const GRID_Y = LAB_GROUND_Y + 0.004;

const LabFloor: React.FC = () => {
  const showGrid = useTileLabStore((s) => s.showGrid);
  const { cx, cz } = { cx: LAB_CENTER_FT.x, cz: LAB_CENTER_FT.z };

  const fineLines = useMemo(() => {
    const pts: number[] = [];
    for (let i = 0; i <= LAB_SIZE_FT; i++) {
      if (i % 4 === 0) continue; // the 4 ft lines are drawn as strips below
      const x = LAB_MIN_FT.x + i;
      const z = LAB_MIN_FT.z + i;
      pts.push(x, GRID_Y, LAB_MIN_FT.z, x, GRID_Y, LAB_MIN_FT.z + LAB_SIZE_FT);
      pts.push(LAB_MIN_FT.x, GRID_Y, z, LAB_MIN_FT.x + LAB_SIZE_FT, GRID_Y, z);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, []);

  // 4 ft lines: thin flat strips (WebGL lines are always 1 px), slightly wider on the chunk border.
  const majorStrips = useMemo(() => {
    const geos: THREE.BufferGeometry[] = [];
    for (let i = 0; i <= LAB_SIZE_FT; i += 4) {
      const w = i === 0 || i === LAB_SIZE_FT ? 0.12 : 0.05;
      const x = LAB_MIN_FT.x + i;
      const z = LAB_MIN_FT.z + i;
      const v = new THREE.PlaneGeometry(w, LAB_SIZE_FT + w).rotateX(-Math.PI / 2).translate(x, GRID_Y + 0.001, cz);
      const h = new THREE.PlaneGeometry(LAB_SIZE_FT + w, w).rotateX(-Math.PI / 2).translate(cx, GRID_Y + 0.001, z);
      geos.push(v, h);
    }
    const merged = new THREE.BufferGeometry();
    const positions: number[] = [];
    const indices: number[] = [];
    let offset = 0;
    for (const g of geos) {
      const p = g.getAttribute('position');
      for (let k = 0; k < p.count; k++) positions.push(p.getX(k), p.getY(k), p.getZ(k));
      const idx = g.getIndex()!;
      for (let k = 0; k < idx.count; k++) indices.push(idx.getX(k) + offset);
      offset += p.count;
      g.dispose();
    }
    merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    merged.setIndex(indices);
    return merged;
  }, [cx, cz]);

  return (
    <group name="tile-lab-floor">
      {/* Surround (a touch lower and darker so the 32 ft chunk edge reads clearly) */}
      <mesh rotation-x={-Math.PI / 2} position={[cx, LAB_GROUND_Y - 0.03, cz]} receiveShadow>
        <planeGeometry args={[400, 400]} />
        <meshStandardMaterial color={SURROUND_COLOR} roughness={1} />
      </mesh>
      {/* The lab chunk */}
      <mesh rotation-x={-Math.PI / 2} position={[cx, LAB_GROUND_Y, cz]} receiveShadow>
        <planeGeometry args={[LAB_SIZE_FT, LAB_SIZE_FT]} />
        <meshStandardMaterial color={FLOOR_COLOR} roughness={0.95} />
      </mesh>
      <group visible={showGrid}>
        <lineSegments geometry={fineLines} renderOrder={1}>
          <lineBasicMaterial color="#79818a" transparent opacity={0.7} depthWrite={false} />
        </lineSegments>
        <mesh geometry={majorStrips} renderOrder={1}>
          <meshBasicMaterial color="#4a525a" transparent opacity={0.85} depthWrite={false} />
        </mesh>
      </group>
    </group>
  );
};

// ── Fixed midday light ─────────────────────────────────────────────────────
const LabLighting: React.FC = () => {
  const sun = useRef<THREE.DirectionalLight>(null);
  const { scene } = useThree();
  useLayoutEffect(() => {
    const s = sun.current;
    if (!s) return;
    s.target.position.set(LAB_CENTER_FT.x, LAB_GROUND_Y, LAB_CENTER_FT.z);
    scene.add(s.target);
    s.target.updateMatrixWorld();
    s.shadow.camera.updateProjectionMatrix();
    return () => void scene.remove(s.target);
  }, [scene]);
  const half = LAB_SIZE_FT / 2 + 6; // shadow box hugs the chunk
  return (
    <>
      <color attach="background" args={['#cfe4f2']} />
      <hemisphereLight args={['#eef6ff', '#9c9482', 0.85]} />
      <directionalLight
        ref={sun}
        // Midday: high sun (~60°) from the south-east so every shadow falls the same way in every shot.
        position={[LAB_CENTER_FT.x + 14, LAB_GROUND_Y + 34, LAB_CENTER_FT.z + 12]}
        intensity={2.3}
        color="#fff6e6"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-camera-left={-half}
        shadow-camera-right={half}
        shadow-camera-top={half}
        shadow-camera-bottom={-half}
        shadow-camera-near={1}
        shadow-camera-far={90}
      />
    </>
  );
};

// ── Review cameras (run after BuilderController's camera each frame) ──────
const LabCameraRig: React.FC = () => {
  const mode = useTileLabStore((s) => s.camera);
  const topHeight = useTileLabStore((s) => s.topHeightFt);
  const look = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }) => {
    if (mode === 'follow') return;
    const p = cameraHandoff.playerPos;
    const c = { x: LAB_CENTER_FT.x, z: LAB_CENTER_FT.z };
    applyLabCamera(camera, mode, c, p, look, topHeight);
  });
  return null;
};

function applyLabCamera(
  camera: THREE.Camera,
  mode: Exclude<LabCameraMode, 'follow'>,
  c: { x: number; z: number },
  p: { x: number; y: number; z: number },
  look: THREE.Vector3,
  topHeight: number
) {
  if (mode === 'top') {
    // Straight down over the chunk centre; fov 46 at 44 ft shows ~37 ft (the whole chunk plus a margin).
    camera.position.set(c.x, LAB_GROUND_Y + topHeight, c.z + 0.001);
    look.set(c.x, LAB_GROUND_Y, c.z);
  } else if (mode === 'iso') {
    camera.position.set(c.x + 21, LAB_GROUND_Y + 24, c.z + 21);
    look.set(c.x, LAB_GROUND_Y, c.z);
  } else {
    // Close-up on the avatar's feet from the front-right, low enough to read the tile's thickness.
    camera.position.set(p.x + 2.4, LAB_GROUND_Y + 1.7, p.z - 3.4);
    look.set(p.x, LAB_GROUND_Y + 0.45, p.z);
  }
  camera.up.set(0, 1, 0);
  camera.lookAt(look);
  camera.updateMatrixWorld();
}

// ── Boot, reset and the QA hook ────────────────────────────────────────────
declare global {
  interface Window {
    /** Tile Lab automation (QA scripts): lab-local tiles are 0…31. */
    __tileLab?: {
      reset: () => void;
      place: (lx: number, lz: number, assetId: string, rotation?: Rotation) => boolean;
      remove: (lx: number, lz: number) => string | null;
      warp: (lx: number, lz: number, yawDeg?: number) => void;
      setStep: (step: LabStep) => void;
      setGrid: (on: boolean) => void;
      setCamera: (mode: LabCameraMode) => void;
      /** Height of the top-down camera in feet (44 shows the whole chunk). */
      setTopHeight: (ft: number) => void;
      playerTile: () => { lx: number; lz: number; x: number; y: number; z: number };
    };
  }
}

const LabBoot: React.FC = () => {
  const resetSeq = useTileLabStore((s) => s.resetSeq);
  const step = useTileLabStore((s) => s.step);

  // (Re)build the empty lab world and spawn the avatar at the chunk centre.
  useEffect(() => {
    const tiles = useWorldTileStore.getState();
    tiles.setWorld(newLabWorld());
    tiles.setActive(true);
    useWorldTileStore.setState({ rotation: 0 });
    useGameStore.getState().setMode('builder');
    warpToLabTile(16, 18);
  }, [resetSeq]);

  useEffect(() => {
    useWorldTileStore.getState().setPalette(labPaletteFor(step));
  }, [step]);

  useEffect(() => {
    window.__tileLab = {
      reset: () => useTileLabStore.getState().reset(),
      place: (lx, lz, assetId, rotation = 0) => {
        const s = useWorldTileStore.getState();
        const prev = { assetId: s.assetId, rotation: s.rotation };
        useWorldTileStore.setState({ assetId, rotation });
        const ok = s.place(fromLabTile(lx, lz)).check.ok;
        useWorldTileStore.setState(prev);
        return ok;
      },
      remove: (lx, lz) => useWorldTileStore.getState().remove(fromLabTile(lx, lz)),
      warp: (lx, lz, yawDeg = 0) => warpToLabTile(lx, lz, (yawDeg * Math.PI) / 180),
      setStep: (s) => useTileLabStore.getState().setStep(s),
      setGrid: (on) => useTileLabStore.getState().setShowGrid(on),
      setCamera: (m) => useTileLabStore.getState().setCamera(m),
      setTopHeight: (ft) => useTileLabStore.setState({ topHeightFt: ft }),
      playerTile: () => {
        const p = cameraHandoff.playerPos;
        const t = useWorldTileStore.getState().world.worldToTile(p.x, p.z);
        return { ...toLabTile(t.ix, t.iz), x: p.x, y: p.y, z: p.z };
      },
    };
    return () => {
      delete window.__tileLab;
    };
  }, []);
  return null;
};

export const TileLabScene: React.FC = () => (
  <div className="relative w-full h-full">
    <Canvas
      shadows
      dpr={[1, 1.75]}
      gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.04 }}
      camera={{ position: [LAB_CENTER_FT.x + 18, 16, LAB_CENTER_FT.z + 22], fov: 46, near: 0.2, far: 900 }}
      className="w-full h-full"
    >
      <LabLighting />
      <LabFloor />
      <LabBoot />
      <BuilderController />
      <LabCameraRig />
      <Physics gravity={[0, -28, 0]}>
        <TileColliders />
      </Physics>
      <WorldTilesLayer />
    </Canvas>
  </div>
);
