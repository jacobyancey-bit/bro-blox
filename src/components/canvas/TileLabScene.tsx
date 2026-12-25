/**
 * Tile Lab scene (`?tile-lab`): one flat, lit 48 × 48 ft test lot (empty on every load) with a 1 ft grid, the real avatar and
 * controller, and the shipping tile renderer / ghost / colliders on an in-memory world.
 * Nothing else from the world is mounted (no terrain, house, town, biomes, weather or vehicles).
 */
import { ShaderWarmup } from './ShaderWarmup';
import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Physics } from '@react-three/rapier';
import { OrbitControls } from '@react-three/drei';
import { BuilderController } from './BuilderController';
import { AvatarCreatorCamera } from './AvatarCreatorCamera';
import { TileColliders, WorldTilesLayer, tileGhost } from './WorldTilesLayer';
import { InteractiveAssetsLayer } from './InteractiveAssetsLayer';
import { DowntownWorld } from './DowntownWorld';
import { DOWNTOWN_ACTIVE } from '../../engine/downtown/flag';
import { PLAYER_START } from '../../engine/downtown/layout';
import { useInteractiveAssetsStore } from '../../store/useInteractiveAssetsStore';
import { LabFootprintOverlay } from './LabFootprintOverlay';
import { LabTransitionOverlay } from './LabTransitionOverlay';
import { LabWallOverlay } from './LabWallOverlay';
import { GROUND_LIFT_FT, WALL_DECOR_Y_FT, buildTileInstances, wallDecorFacing, wallTileHasPost } from '../../engine/worldTiles/tileInstances';
import { useLifeStore } from '../../store/useLifeStore';
import { computeGroundTransition, type GroundIdAt } from '../../engine/worldTiles/groundTransitions';
import { wallMaskLabel, wallRole } from '../../engine/worldTiles/wallPosts';
import { CHARACTER_STORAGE_KEY, useGameStore } from '../../store/useGameStore';
import { resolveModularLoadout } from '../../engine/avatarSockets';
import { AVATAR_STORAGE_KEY } from '../../engine/avatarAppearance';
import type { CharacterAppearance, ModularLoadout, ModularSlotEquip, ModularSlotKey } from '../../types/character';
import { useWorldTileStore } from '../../store/useWorldTileStore';
import { useTileLabStore, type LabCameraMode } from '../../store/useTileLabStore';
import { look as townLook } from '../../engine/downtown/weather';
import { cameraHandoff } from '../../engine/cameraHandoff';
import { BASE_GROUND_Y, setFlatGroundOverride, setGroundHeightOverride } from '../../world/terrain';
import { surfaceY } from '../../engine/downtown/ground';
import { setTileGroundHeight } from '../../engine/worldTiles/tileGround';
import { createDefaultTileRegistry } from '../../engine/worldTiles/registry';
import { WorldTiles } from '../../engine/worldTiles/worldTiles';
import type { Rotation } from '../../types/worldTiles';
import { currentPlayerCircle, tileAim } from '../../store/worldTileAim';
import { tileSfxLog } from '../../engine/juice/tileSfx';
import { kenneySamples } from '../../engine/kenneySamplePlayer';
import { TILE_SOUND_SPECS } from '../../engine/worldTiles/tileSoundSpecs';
import type { AimSource } from '../../engine/worldTiles/pointerAim';
import {
  TILE_LAB_STORAGE_KEY,
  flushLabSave,
  labBlueprintOf,
  labWorldFromBlueprint,
  loadLabWorld,
  scheduleLabSave,
  type TileLabBlueprint,
} from '../../engine/tileLabSave';
import { avatarTileBody, softFootstepsAt } from '../../engine/worldTiles/avatarTileBody';
import { tileTierAt } from '../../engine/worldTiles/tileColliders';
import type { CollisionTier } from '../../engine/worldTiles/registry';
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
  HOUSE_PACK_IDS,
} from '../../engine/tileLab';

// The whole lab world is flat: the avatar walks at y = 0 (walk height = ground − BASE_GROUND_Y) and
// tiles build on y = 0 too. Installed at import time so the very first frame already uses it.
if (TILE_LAB_ACTIVE && DOWNTOWN_ACTIVE) {
  // Downtown has real ground: curbs, crowned streets, rises and hills (engine/downtown/ground).
  setGroundHeightOverride((x, z) => BASE_GROUND_Y + LAB_GROUND_Y + surfaceY(x, z));
  setTileGroundHeight((x, z) => LAB_GROUND_Y + surfaceY(x, z));
} else if (TILE_LAB_ACTIVE) {
  setFlatGroundOverride(BASE_GROUND_Y + LAB_GROUND_Y);
  setTileGroundHeight(() => LAB_GROUND_Y);
}

export const newLabWorld = () => new WorldTiles(createDefaultTileRegistry(), { bounds: LAB_TILE_BOUNDS });

/** Asset ids the palette offers in a step, in registry order. */
export function labPaletteFor(step: LabStep): string[] {
  const info = LAB_STEPS[step];
  if (info.assets) return [...info.assets];
  const reg = createDefaultTileRegistry();
  const house = new Set(HOUSE_PACK_IDS);
  const ids: string[] = [];
  for (let n = 1; n <= reg.size; n++) {
    const a = reg.byNumber(n);
    if (a && info.layers.includes(a.layer) && !house.has(a.id)) ids.push(a.id);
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
  const placing = useInteractiveAssetsStore((s) => !!s.placingSpecId);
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

  if (DOWNTOWN_ACTIVE) {
    return (
      <group name="tile-lab-floor" visible={showGrid && placing}>
        <mesh geometry={majorStrips} renderOrder={1}>
          <meshBasicMaterial color="#6d5f41" transparent opacity={0.4} depthWrite={false} />
        </mesh>
      </group>
    );
  }
  return (
    <group name="tile-lab-floor">
      {/* Surround (a touch lower and darker so the 48 ft lot edge reads clearly) */}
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

// ── Cozy Lighting Presets (Day / Golden Hour / Night) ──────────────────────
const LIGHTING_CONFIG = {
  day: {
    sky: '#cfe4f2',
    hemiSky: '#eef6ff',
    hemiGround: '#9c9482',
    hemiIntensity: 0.85,
    sunOffset: [14, 34, 12] as const,
    sunIntensity: 2.3,
    sunColor: '#fff6e6',
  },
  golden: {
    sky: '#e8b384',
    hemiSky: '#ffd9b0',
    hemiGround: '#6f594b',
    hemiIntensity: 0.62,
    sunOffset: [28, 13, 18] as const,
    sunIntensity: 1.95,
    sunColor: '#ffbe73',
  },
  night: {
    sky: '#131c2e',
    hemiSky: '#3b527a',
    hemiGround: '#1a1b24',
    hemiIntensity: 0.28,
    sunOffset: [-14, 28, 14] as const,
    sunIntensity: 0.42,
    sunColor: '#9cb8eb',
  },
} as const;

/** Downtown at night has its own lamps, so the sky only has to fill the shadows: a cool, readable moonlight. */
const TOWN_NIGHT = { ...LIGHTING_CONFIG.night, hemiSky: '#6f8dc8', hemiGround: '#33384a', hemiIntensity: 0.36, sunIntensity: 0.5 };
const tmpOff = new THREE.Vector3();
const mixTo = (a: number, b: number, k: number) => a + (b - a) * k, tintA = new THREE.Color();

const LabLighting: React.FC = () => {
  const preset = useTileLabStore((s) => s.lightingPreset);
  const ambientBrightness = useTileLabStore((s) => s.ambientBrightness);
  const cfg = DOWNTOWN_ACTIVE && preset === 'night' ? TOWN_NIGHT : LIGHTING_CONFIG[preset];
  // The Night button sets the slider to 25 %; downtown that is the normal night.
  const bright = DOWNTOWN_ACTIVE && preset === 'night' ? Math.min(2.4, 0.3 + ambientBrightness * 2.8) : ambientBrightness;
  const hemi = useRef<THREE.HemisphereLight>(null), eased = useRef<{ off: THREE.Vector3; sun: number; hemi: number } | null>(null);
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
  const half = DOWNTOWN_ACTIVE ? 62 : LAB_SIZE_FT / 2 + 6; // shadow box hugs the chunk (or the player, downtown)
  useFrame((_, dt) => {
    const s = sun.current, h = hemi.current;
    if (!DOWNTOWN_ACTIVE || !s || !h) return;
    // Day turns to evening over a few seconds instead of in one frame.
    const wantHemi = cfg.hemiIntensity * bright * 1.7 * townLook.hemi, wantSun = cfg.sunIntensity * bright * townLook.sun;
    const q = (eased.current ??= { off: new THREE.Vector3().fromArray(cfg.sunOffset), sun: wantSun, hemi: wantHemi }), ease = 1 - Math.exp(-dt * 1.5);
    q.off.lerp(tmpOff.fromArray(cfg.sunOffset), Math.abs(q.off.x - cfg.sunOffset[0]) < 0.02 ? 1 : ease); q.sun = mixTo(q.sun, wantSun, ease); q.hemi = mixTo(q.hemi, wantHemi, ease);
    s.intensity = q.sun; h.intensity = q.hemi;
    s.color.lerp(tintA.set(cfg.sunColor), ease); h.color.lerp(tintA.set(cfg.hemiSky), ease); h.groundColor.lerp(tintA.set(cfg.hemiGround), ease);
    // Whole-texel steps, so shadows do not swim while she walks.
    const step = (half * 2) / 2048 * 8, x = Math.round(cameraHandoff.playerPos.x / step) * step, z = Math.round(cameraHandoff.playerPos.z / step) * step;
    s.position.set(x + q.off.x * 2.4, LAB_GROUND_Y + q.off.y * 2.4, z + q.off.z * 2.4);
    s.target.position.set(x, LAB_GROUND_Y, z);
    s.target.updateMatrixWorld();
  });
  const skyColor = useMemo(() => {
    const c = new THREE.Color(cfg.sky);
    c.lerp(new THREE.Color('#070b14'), 1 - ambientBrightness);
    return `#${c.getHexString()}`;
  }, [cfg.sky, ambientBrightness]);
  return (
    <>
      <color attach="background" args={[skyColor]} />
      {DOWNTOWN_ACTIVE ? <hemisphereLight ref={hemi} args={['#eef6ff', '#9c9482', 1.4]} /> : <hemisphereLight args={[cfg.hemiSky, cfg.hemiGround, cfg.hemiIntensity * ambientBrightness]} />}
      <directionalLight
        ref={sun}
        position={[
          LAB_CENTER_FT.x + cfg.sunOffset[0],
          LAB_GROUND_Y + cfg.sunOffset[1],
          LAB_CENTER_FT.z + cfg.sunOffset[2],
        ]}
        {...(DOWNTOWN_ACTIVE ? {} : { intensity: cfg.sunIntensity * ambientBrightness, color: cfg.sunColor })}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-camera-left={-half}
        shadow-camera-right={half}
        shadow-camera-top={half}
        shadow-camera-bottom={-half}
        shadow-camera-near={1}
        shadow-camera-far={DOWNTOWN_ACTIVE ? 220 : 90}
      />
    </>
  );
};

/** Camera position (world feet) as of the last frame, for QA (__tileLab.cameraPos). */
const labCameraPos = { x: 0, y: 0, z: 0 };

// ── Review cameras (run after BuilderController's camera each frame) ──────
const LabCameraRig: React.FC = () => {
  const mode = useTileLabStore((s) => s.camera);
  const topHeight = useTileLabStore((s) => s.topHeightFt);
  const look = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }) => {
    labCameraPos.x = camera.position.x;
    labCameraPos.y = camera.position.y;
    labCameraPos.z = camera.position.z;
    if (mode === 'follow') return;
    const p = cameraHandoff.playerPos;
    if (mode === 'shot') {
      const { pos, look: at } = useTileLabStore.getState().shotPose;
      camera.position.set(LAB_MIN_FT.x + pos[0], LAB_GROUND_Y + pos[1], LAB_MIN_FT.z + pos[2]);
      camera.up.set(0, 1, 0);
      camera.lookAt(LAB_MIN_FT.x + at[0], LAB_GROUND_Y + at[1], LAB_MIN_FT.z + at[2]);
      camera.updateMatrixWorld();
      return;
    }
    const c = { x: LAB_CENTER_FT.x, z: LAB_CENTER_FT.z };
    applyLabCamera(camera, mode, c, p, look, topHeight);
  });
  return null;
};

function applyLabCamera(
  camera: THREE.Camera,
  mode: Exclude<LabCameraMode, 'follow' | 'shot'>,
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

// ── Architect view: orbit camera over the lab (the avatar controller is idle in this mode) ──
const LabArchitectCamera: React.FC = () => {
  const mode = useGameStore((s) => s.mode);
  const labCam = useTileLabStore((s) => s.camera);
  const camera = useThree((s) => s.camera);
  const on = mode === 'architect' && labCam === 'follow';
  // Same starting pose every time: south of the lab, ~50° down, the whole chunk in view.
  useLayoutEffect(() => {
    if (!on) return;
    camera.position.set(LAB_CENTER_FT.x, LAB_GROUND_Y + 30, LAB_CENTER_FT.z + 25);
    camera.lookAt(LAB_CENTER_FT.x, LAB_GROUND_Y, LAB_CENTER_FT.z);
  }, [on, camera]);
  if (!on) return null;
  return (
    <OrbitControls
      makeDefault
      target={[LAB_CENTER_FT.x, LAB_GROUND_Y, LAB_CENTER_FT.z]}
      minDistance={6}
      maxDistance={80}
      maxPolarAngle={Math.PI * 0.46}
      enablePan
      // Left button is for placing tiles: orbit on right-drag, pan on middle-drag.
      mouseButtons={{ LEFT: undefined as unknown as THREE.MOUSE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE }}
    />
  );
};

/** Live camera for the QA hook (screen positions of lab tiles). */
const labCamera: { cam: THREE.Camera | null; w: number; h: number } = { cam: null, w: 1, h: 1 };
const LabCameraTap: React.FC = () => {
  useFrame(({ camera, size }) => {
    labCamera.cam = camera;
    labCamera.w = size.width;
    labCamera.h = size.height;
  });
  return null;
};

/** Switches between avatar and architect view for the lab, placing the architect camera over the lab. */
export function setLabView(view: 'avatar' | 'architect') {
  const game = useGameStore.getState();
  if (view === 'architect') {
    if (document.pointerLockElement) document.exitPointerLock();
    game.setMode('architect');
  } else {
    game.setMode('builder');
  }
  game.clearToast(); // the lab's panel already says which view is on
}

/** Avatar-mode aim source; switching to cursor releases mouse-look so the cursor is visible. */
export function setLabAim(src: AimSource) {
  if (src === 'cursor' && document.pointerLockElement) document.exitPointerLock();
  useWorldTileStore.getState().setAimSource(src);
}

// ── Boot, reset and the QA hook ────────────────────────────────────────────
declare global {
  interface Window {
    /** Tile Lab automation (QA scripts): lab-local tiles are 0…47. */
    __tileLab?: {
      reset: () => void;
      /** Where the camera was last frame, in lab feet (x, z from the lab's corner; y above its floor). */
      cameraPos: () => { x: number; y: number; z: number };
      /** Places like a click: refused (false) whenever canPlace is not ok, including player_overlap. */
      place: (lx: number, lz: number, assetId: string, rotation?: Rotation) => boolean;
      /** place() with the reason: { ok } or { ok: false, reason, at }. */
      tryPlace: (lx: number, lz: number, assetId: string, rotation?: Rotation) => { ok: boolean; reason?: string; at?: { lx: number; lz: number } };
      remove: (lx: number, lz: number) => string | null;
      warp: (lx: number, lz: number, yawDeg?: number) => void;
      setStep: (step: LabStep) => void;
      setGrid: (on: boolean) => void;
      setCamera: (mode: LabCameraMode) => void;
      /** Height of the top-down camera in feet (44 shows the whole chunk). */
      setTopHeight: (ft: number) => void;
      /** Camera 'shot' at an explicit pose, lab-local feet: pos and look as [x, y, z]. */
      setShot: (pos: [number, number, number], look: [number, number, number]) => void;
      playerTile: () => { lx: number; lz: number; x: number; y: number; z: number };
      setView: (view: 'avatar' | 'architect') => void;
      setAim: (src: AimSource) => void;
      setReach: (ft: number) => void;
      selectAsset: (id: string) => void;
      /** CSS-pixel position of a lab tile's centre on screen (null when behind the camera). */
      screenOf: (lx: number, lz: number) => { x: number; y: number } | null;
      /** The live aim: lab tile, how it was picked, cursor distance and any aim block. */
      aim: () => { lx: number; lz: number; kind: string | null; distance: number | null; blocked: string | null } | null;
      tileAt: (lx: number, lz: number) => {
        ground: string | null;
        object: string | null;
        wall: string | null;
        /** Top layer: tabletop prop or wall decor, its rotation and the height it is seated at. */
        top: string | null;
        topRotation: number;
        topHeightFt: number | null;
        doorOpen: boolean;
        /** Floor cover (rug) under any furniture. */
        cover: string | null;
        /** Wall decor: the compass side it faces (S = +Z), else null. */
        topFacing: 'S' | 'E' | 'N' | 'W' | null;
      };
      /** Opens / closes the door run at a lab tile; returns the new state (null: no door there). */
      toggleDoor: (lx: number, lz: number) => boolean | null;
      /** What the avatar is doing (E-to-sit / rest): action, pose and phase, or null. */
      activity: () => { actionId: string; pose: string; label: string; exiting: boolean } | null;
      setTool: (t: 'brush' | 'rect') => void;
      setBrush: (n: 1 | 2 | 3 | 5) => void;
      setDemolish: (on: boolean) => void;
      /** Counts of everything in the lab: ground tiles per id, wall tiles per id, objects per id. */
      census: () => { ground: Record<string, number>; walls: Record<string, number>; objects: Record<string, number>; tops: Record<string, number>; undoSteps: number };
      setWallOverlay: (on: boolean) => void;
      /** Wall auto-tiling at a lab tile: mask, role and whether the post rule gives it a post. */
      wallInfo: (lx: number, lz: number) => { wall: string; mask: number; label: string; role: string; post: boolean } | null;
      setFootprintOverlay: (on: boolean) => void;
      setTransitionOverlay: (on: boolean) => void;
      setShowGrid: (on: boolean) => void;
      /** Ground transition info at a lab tile: priority, exposed edgeMask, outerMask, innerMask, and y lifts. */
      groundInfo: (lx: number, lz: number) => {
        id: string;
        priority: number;
        edgeMask: number;
        outerMask: number;
        innerMask: number;
        tileLiftFt: number;
        trimLiftFt: number;
      } | null;
      /** Instanced batch counts across the lab world (verifies draw calls stay flat). */
      batchStats: () => { batchCount: number; batches: Record<string, number> };
      setRotation: (r: Rotation) => void;
      /** The object covering a lab tile: id, its anchor (occupiedBy), rotation and every covered lab tile. */
      objectInfo: (lx: number, lz: number) => {
        id: string;
        anchor: { lx: number; lz: number };
        rotation: number;
        tiles: string[];
        w: number;
        d: number;
        solid: boolean;
      } | null;
      /** Placement check for an asset at a lab tile (as the ghost would run it, with the avatar circle). */
      canPlace: (lx: number, lz: number, assetId: string, rotation?: Rotation) => { ok: boolean; reason?: string; at?: { lx: number; lz: number } };
      /** The ghost right now: tint, why it is red, and whether the see-through outline is active. */
      ghost: () => { visible: boolean; ok: boolean; tint: string; reason: string | null; at: { lx: number; lz: number } | null; outlineVisible: boolean; style: 'fill' | 'outline'; anchor: { lx: number; lz: number } | null; top: string | null };
      /** Lab tiles of every wall post, per wall id: "lx,lz" sorted. */
      wallPosts: () => Record<string, string[]>;
      /** Sound records from index `from` on (see engine/juice/tileSfx.ts). */
      sfx: (from?: number) => { from: number; next: number; records: unknown[] };
      /**
       * Outfit QA: equips modular slots (e.g. { top: { itemId: 'sweater', color: '#c0392b' } }) through the
       * game's own setLoadoutSlot, in memory only (the player's saved character is left untouched).
       * Returns the resolved loadout.
       */
      setLoadout: (slots: Partial<Record<ModularSlotKey, Partial<ModularSlotEquip>>>) => ModularLoadout;
      /** The avatar's resolved modular loadout right now. */
      loadout: () => ModularLoadout;
      /** Puts back the character the lab started with (undoes every setLoadout). */
      resetLoadout: () => void;
      /** The whole lab as a blueprint (ground, walls, objects with rotation), JSON-safe. */
      export: () => TileLabBlueprint;
      /**
       * Replaces the lab with a blueprint (object or JSON string; a bare tiles save works too). Clears undo.
       * Returns what was restored; skipped counts walls/objects that did not fit the lab chunk.
       */
      import: (blueprint: unknown) => { ok: boolean; skipped: number; missing: string[]; error?: string };
      /** Places one asset over a lab rectangle (inclusive) as ONE undo step; returns tiles changed. */
      fill: (lx0: number, lz0: number, lx1: number, lz1: number, assetId: string, rotation?: Rotation) => number;
      /** Runs `fn` (e.g. a loop of place() calls) as ONE undo step. */
      batch: (fn: () => void) => void;
      /** Collision state: tier under a lab tile (or the avatar), ghosted tiles, soft-push tile, step lift. */
      collision: (lx?: number, lz?: number) => { tier: CollisionTier; ghost: string[]; softTile: string | null; stepLift: number; footsteps: 'soft' | 'normal' };
      /** localStorage key the lab persists to. */
      storageKey: string;
    };
    /** In the Tile Lab: alias of __tileLab.export(). */
    exportSquare?: () => unknown;
    /** In the Tile Lab: alias of __tileLab.import(json). */
    importSquare?: (blueprint: unknown) => unknown;
  }
}

/** World tile key → lab tile key ("ix,iz" → "lx,lz") for QA readouts. */
const labKeyOf = (key: string) => {
  const [ix, iz] = key.split(',').map(Number);
  const l = toLabTile(ix, iz);
  return `${l.lx},${l.lz}`;
};

/** The character before the first __tileLab.setLoadout (for resetLoadout). */
let labCharacterBefore: CharacterAppearance | null = null;

const LabBoot: React.FC = () => {
  const resetSeq = useTileLabStore((s) => s.resetSeq);
  const step = useTileLabStore((s) => s.step);

  // Boot / reload / hot update: hydrate the saved lab (Reset lab and ?fresh=1 clear it first), then spawn
  // the avatar at the chunk centre.
  useEffect(() => {
    const tiles = useWorldTileStore.getState();
    tiles.setWorld(loadLabWorld());
    tiles.setActive(true);
    tiles.setArchitectTiles(true); // the lab reviews hover in both views
    useWorldTileStore.setState({ rotation: 0 });
    useGameStore.getState().setMode('builder');
    if (DOWNTOWN_ACTIVE) {
      // The demo starts on the empty lot, facing Main Street, with nothing in hand.
      tiles.setActive(false);
      const game = useGameStore.getState();
      game.requestBuilderWarp([PLAYER_START.x, LAB_GROUND_Y, PLAYER_START.z], Math.PI, 'your lot');
      game.clearToast();
    } else warpToLabTile(24, 26);
  }, [resetSeq]);

  useEffect(() => {
    useWorldTileStore.getState().setPalette(labPaletteFor(step));
  }, [step]);

  // Persist every mutation (debounced; flushed on unload and before a hot update swaps this module).
  useEffect(() => {
    const unsub = useWorldTileStore.subscribe((s, prev) => {
      if ((s.version !== prev.version || s.world !== prev.world) && s.level === 0) scheduleLabSave(s.levels[0]);
    });
    window.addEventListener('pagehide', flushLabSave);
    window.addEventListener('beforeunload', flushLabSave);
    return () => {
      flushLabSave();
      unsub();
      window.removeEventListener('pagehide', flushLabSave);
      window.removeEventListener('beforeunload', flushLabSave);
    };
  }, []);

  // Load every tile sound up front so the first build already plays the real recordings.
  useEffect(() => {
    const banks = new Set(Object.values(TILE_SOUND_SPECS).flatMap((s) => [s.place.bank, s.remove.bank]));
    for (const b of banks) kenneySamples.preloadBank(b);
  }, []);

  useEffect(() => {
    window.__tileLab = {
      reset: () => useTileLabStore.getState().reset(),
      cameraPos: () => ({ x: labCameraPos.x - LAB_MIN_FT.x, y: labCameraPos.y - LAB_GROUND_Y, z: labCameraPos.z - LAB_MIN_FT.z }),
      place: (lx, lz, assetId, rotation = 0) => window.__tileLab!.tryPlace(lx, lz, assetId, rotation).ok,
      tryPlace: (lx, lz, assetId, rotation = 0) => {
        const s = useWorldTileStore.getState();
        const prev = { assetId: s.assetId, rotation: s.rotation };
        useWorldTileStore.setState({ assetId, rotation });
        // The avatar is always in the lab: pass her circle so player_overlap is enforced, as a click would.
        const c = useWorldTileStore.getState().place(fromLabTile(lx, lz), currentPlayerCircle()).check;
        useWorldTileStore.setState(prev);
        if (c.ok) return { ok: true };
        return { ok: false, reason: c.reason, at: c.at ? toLabTile(c.at.ix, c.at.iz) : undefined };
      },
      remove: (lx, lz) => useWorldTileStore.getState().remove(fromLabTile(lx, lz)),
      warp: (lx, lz, yawDeg = 0) => warpToLabTile(lx, lz, (yawDeg * Math.PI) / 180),
      setStep: (s) => useTileLabStore.getState().setStep(s),
      setGrid: (on) => useTileLabStore.getState().setShowGrid(on),
      setCamera: (m) => useTileLabStore.getState().setCamera(m),
      setTopHeight: (ft) => useTileLabStore.setState({ topHeightFt: ft }),
      setShot: (pos, look) => useTileLabStore.setState({ shotPose: { pos, look }, camera: 'shot' }),
      playerTile: () => {
        const p = cameraHandoff.playerPos;
        const t = useWorldTileStore.getState().world.worldToTile(p.x, p.z);
        return { ...toLabTile(t.ix, t.iz), x: p.x, y: p.y, z: p.z };
      },
      setView: setLabView,
      setAim: setLabAim,
      setReach: (ft) => useWorldTileStore.getState().setReachFt(ft),
      selectAsset: (id) => useWorldTileStore.getState().selectAsset(id),
      screenOf: (lx, lz) => {
        const cam = labCamera.cam;
        if (!cam) return null;
        const t = fromLabTile(lx, lz);
        const [x, z] = useWorldTileStore.getState().world.tileCenter(t.ix, t.iz);
        const v = new THREE.Vector3(x, LAB_GROUND_Y + 0.05, z).project(cam);
        if (v.z > 1) return null;
        const r = document.querySelector('canvas')?.getBoundingClientRect();
        const left = r?.left ?? 0;
        const top = r?.top ?? 0;
        return { x: left + ((v.x + 1) / 2) * labCamera.w, y: top + ((1 - v.y) / 2) * labCamera.h };
      },
      aim: () => {
        if (!tileAim.tile) return null;
        return { ...toLabTile(tileAim.tile.ix, tileAim.tile.iz), kind: tileAim.kind, distance: tileAim.distance, blocked: tileAim.blocked };
      },
      setTool: (t) => useWorldTileStore.getState().setFillTool(t),
      setBrush: (n) => useWorldTileStore.getState().setBrushSize(n),
      setDemolish: (on) => useWorldTileStore.getState().setDemolish(on),
      census: () => {
        const st = useWorldTileStore.getState();
        const w = st.world;
        const out = {
          ground: {} as Record<string, number>,
          walls: {} as Record<string, number>,
          objects: {} as Record<string, number>,
          tops: {} as Record<string, number>,
          undoSteps: st.history.length,
        };
        const bump = (m: Record<string, number>, n: number) => {
          const id = w.registry.byNumber(n)?.id ?? '?';
          m[id] = (m[id] ?? 0) + 1;
        };
        w.forEachFilledTile((t) => {
          if (t.groundId) bump(out.ground, t.groundId);
          if (t.wallId) bump(out.walls, t.wallId);
          if (t.objectId && t.occupiedBy && t.occupiedBy.ix === t.ix && t.occupiedBy.iz === t.iz) bump(out.objects, t.objectId);
          if (t.topId) bump(out.tops, t.topId);
          if (t.coverId && t.coverAnchor && t.coverAnchor.ix === t.ix && t.coverAnchor.iz === t.iz) bump(out.objects, t.coverId);
        });
        return out;
      },
      sfx: (from = 0) => ({ from, next: tileSfxLog.length, records: tileSfxLog.slice(from) }),
      setWallOverlay: (on) => useTileLabStore.getState().setWallOverlay(on),
      setFootprintOverlay: (on) => useTileLabStore.getState().setFootprintOverlay(on),
      setTransitionOverlay: (on) => useTileLabStore.getState().setTransitionOverlay(on),
      setShowGrid: (on) => useTileLabStore.getState().setShowGrid(on),
      groundInfo: (lx, lz) => {
        const w = useWorldTileStore.getState().world;
        const t = fromLabTile(lx, lz);
        const groundAt: GroundIdAt = (ix, iz) => {
          const g = w.getTile(ix, iz)?.groundId;
          return g ? (w.registry.byNumber(g)?.id ?? null) : null;
        };
        return computeGroundTransition(t.ix, t.iz, groundAt, GROUND_LIFT_FT);
      },
      batchStats: () => {
        const w = useWorldTileStore.getState().world;
        const map = buildTileInstances(w, () => LAB_GROUND_Y);
        const batches: Record<string, number> = {};
        for (const [k, list] of map) batches[k] = list.length;
        return { batchCount: map.size, batches };
      },
      setRotation: (r) => useWorldTileStore.setState({ rotation: r }),
      objectInfo: (lx, lz) => {
        const w = useWorldTileStore.getState().world;
        const t = fromLabTile(lx, lz);
        const d = w.getTile(t.ix, t.iz);
        // Furniture first; a tile holding only a rug reports the rug.
        const isObj = !!(d?.objectId && d.occupiedBy);
        const anchor = isObj ? d!.occupiedBy : d?.coverAnchor ?? null;
        if (!d || !anchor) return null;
        const asset = w.registry.byNumber(isObj ? d.objectId : d.coverId);
        if (!asset) return null;
        const anchorTile = w.getTile(anchor.ix, anchor.iz);
        const rotation = ((isObj ? anchorTile?.rotation : anchorTile?.coverRotation) ?? 0) as Rotation;
        const covered = w.footprintTiles(asset.id, anchor, rotation).map((c) => toLabTile(c.ix, c.iz));
        const xs = covered.map((c) => c.lx);
        const zs = covered.map((c) => c.lz);
        return {
          id: asset.id,
          anchor: toLabTile(anchor.ix, anchor.iz),
          rotation,
          tiles: covered.map((c) => `${c.lx},${c.lz}`).sort(),
          w: Math.max(...xs) - Math.min(...xs) + 1,
          d: Math.max(...zs) - Math.min(...zs) + 1,
          solid: !!asset.solid,
        };
      },
      canPlace: (lx, lz, assetId, rotation = 0) => {
        const s = useWorldTileStore.getState();
        const prev = { assetId: s.assetId, rotation: s.rotation };
        useWorldTileStore.setState({ assetId, rotation });
        const c = useWorldTileStore.getState().canPlace(fromLabTile(lx, lz), currentPlayerCircle());
        useWorldTileStore.setState(prev);
        if (c.ok) return { ok: true };
        return { ok: false, reason: c.reason, at: c.at ? toLabTile(c.at.ix, c.at.iz) : undefined };
      },
      ghost: () => ({
        ...tileGhost,
        at: tileGhost.at ? toLabTile(tileGhost.at.ix, tileGhost.at.iz) : null,
        anchor: tileGhost.anchor ? toLabTile(tileGhost.anchor.ix, tileGhost.anchor.iz) : null,
      }),
      wallInfo: (lx, lz) => {
        const w = useWorldTileStore.getState().world;
        const t = fromLabTile(lx, lz);
        const d = w.getTile(t.ix, t.iz);
        if (!d?.wallId) return null;
        return {
          wall: w.registry.byNumber(d.wallId)?.id ?? '?',
          mask: d.wallMask,
          label: wallMaskLabel(d.wallMask),
          role: wallRole(d.wallMask),
          post: wallTileHasPost(w, t.ix, t.iz),
        };
      },
      wallPosts: () => {
        const w = useWorldTileStore.getState().world;
        const out: Record<string, string[]> = {};
        w.forEachFilledTile((t) => {
          if (!t.wallId || !wallTileHasPost(w, t.ix, t.iz)) return;
          const id = w.registry.byNumber(t.wallId)?.id ?? '?';
          const l = toLabTile(t.ix, t.iz);
          (out[id] ??= []).push(`${l.lx},${l.lz}`);
        });
        for (const k in out) out[k].sort();
        return out;
      },
      setLoadout: (slots) => {
        const game = useGameStore.getState();
        labCharacterBefore ??= game.character;
        // setLoadoutSlot persists the character (and its avatar); the lab must not, so put the saved copies back after.
        const keys = [CHARACTER_STORAGE_KEY, AVATAR_STORAGE_KEY];
        const saved: (string | null)[] = keys.map(() => null);
        try {
          keys.forEach((k, i) => (saved[i] = localStorage.getItem(k)));
        } catch {
          // no storage: nothing to restore
        }
        for (const [slot, equip] of Object.entries(slots) as [ModularSlotKey, Partial<ModularSlotEquip>][]) {
          if (equip) useGameStore.getState().setLoadoutSlot(slot, equip);
        }
        try {
          keys.forEach((k, i) => {
            const v = saved[i];
            if (v === null) localStorage.removeItem(k);
            else localStorage.setItem(k, v);
          });
        } catch {
          // ignore storage errors
        }
        return resolveModularLoadout(useGameStore.getState().character);
      },
      loadout: () => resolveModularLoadout(useGameStore.getState().character),
      resetLoadout: () => {
        if (labCharacterBefore) useGameStore.setState({ character: labCharacterBefore });
        labCharacterBefore = null;
      },
      export: () => labBlueprintOf(useWorldTileStore.getState().world),
      import: (blueprint) => {
        try {
          const res = labWorldFromBlueprint(blueprint);
          useWorldTileStore.getState().setWorld(res.world);
          scheduleLabSave(res.world);
          flushLabSave();
          return { ok: true, skipped: res.skipped, missing: res.missingAssets };
        } catch (err) {
          return { ok: false, skipped: 0, missing: [], error: err instanceof Error ? err.message : String(err) };
        }
      },
      fill: (lx0, lz0, lx1, lz1, assetId, rotation = 0) => {
        const s = useWorldTileStore.getState();
        const prev = { assetId: s.assetId, rotation: s.rotation };
        useWorldTileStore.setState({ assetId, rotation });
        const tiles = [];
        for (let lz = Math.min(lz0, lz1); lz <= Math.max(lz0, lz1); lz++) {
          for (let lx = Math.min(lx0, lx1); lx <= Math.max(lx0, lx1); lx++) tiles.push(fromLabTile(lx, lz));
        }
        const res = useWorldTileStore.getState().placeArea(tiles, currentPlayerCircle());
        useWorldTileStore.setState(prev);
        return res.tiles.length;
      },
      batch: (fn) => {
        const s = useWorldTileStore.getState();
        s.beginStroke();
        try {
          fn();
        } finally {
          useWorldTileStore.getState().endStroke();
        }
      },
      collision: (lx, lz) => {
        const w = useWorldTileStore.getState().world;
        const t = lx === undefined || lz === undefined ? w.worldToTile(cameraHandoff.playerPos.x, cameraHandoff.playerPos.z) : fromLabTile(lx, lz);
        return {
          tier: tileTierAt(w, t.ix, t.iz),
          ghost: [...avatarTileBody.ghost].map(labKeyOf).sort(),
          softTile: avatarTileBody.softTile ? labKeyOf(avatarTileBody.softTile) : null,
          stepLift: avatarTileBody.stepLift,
          footsteps: softFootstepsAt(w, cameraHandoff.playerPos.x, cameraHandoff.playerPos.z) ? 'soft' : 'normal',
        };
      },
      storageKey: TILE_LAB_STORAGE_KEY,
      tileAt: (lx, lz) => {
        const w = useWorldTileStore.getState().world;
        const t = fromLabTile(lx, lz);
        const d = w.getTile(t.ix, t.iz);
        const id = (n: number | undefined) => (n ? w.registry.byNumber(n)?.id ?? null : null);
        const top = id(d?.topId);
        const topAsset = d?.topId ? w.registry.byNumber(d.topId) : undefined;
        return {
          ground: id(d?.groundId),
          object: id(d?.objectId),
          wall: id(d?.wallId),
          top,
          topRotation: d?.topRotation ?? 0,
          topHeightFt: top ? (topAsset?.wallMount ? WALL_DECOR_Y_FT : w.surfaceHeightAt(t)) : null,
          doorOpen: w.isOpenAt(t.ix, t.iz),
          cover: id(d?.coverId),
          topFacing: topAsset?.wallMount ? wallDecorFacing(d?.topRotation ?? 0) : null,
        };
      },
      toggleDoor: (lx, lz) => useWorldTileStore.getState().toggleDoor(fromLabTile(lx, lz)),
      activity: () => {
        const a = useLifeStore.getState().activity;
        return a ? { actionId: a.actionId, pose: a.pose, label: a.label, exiting: !!a.exiting } : null;
      },
    };
    window.exportSquare = () => window.__tileLab?.export();
    window.importSquare = (bp) => window.__tileLab?.import(bp);
    return () => {
      delete window.__tileLab;
      delete window.exportSquare;
      delete window.importSquare;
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
      <LabArchitectCamera />
      <LabCameraRig />
      <AvatarCreatorCamera />
      <LabCameraTap />
      <Physics gravity={[0, -28, 0]}>
        <TileColliders />
      </Physics>
      <WorldTilesLayer />
      <InteractiveAssetsLayer />
      {DOWNTOWN_ACTIVE && <><ShaderWarmup /><DowntownWorld /></>}
      <LabWallOverlay />
      <LabFootprintOverlay />
      <LabTransitionOverlay />
    </Canvas>
  </div>
);
