// Must load before any material compiles: patches three.js fog chunks with height fog
import '../../engine/heightFog';
import React, { Suspense, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, ContactShadows, Stars, Html, Bvh, useProgress } from '@react-three/drei';
import { TileColliders, WorldTilesLayer } from './WorldTilesLayer';
import { Physics } from '@react-three/rapier';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { useGameStore } from '../../store/useGameStore';
import { HOME_SQUARE_INCLUDED, IS_SQUARE_MODE, SQUARE_STREAM_ACTIVE } from '../../world/worldSquare';
import { useSquareStreamStore } from '../../store/useSquareStreamStore';
import { SquareStreamDriver } from './SquareStreamDriver';
import { BotDriver, BOT_ACTIVE } from './BotDriver';
import { BOT_LOW_GFX } from '../../testing/botFlags';
import { SquarePropsLayer } from './SquarePropsLayer';
import { useLifeStore } from '../../store/useLifeStore';
import { registerPhotoCanvas } from '../../utils/photoCapture';
import { HouseRenderer } from './HouseRenderer';
import { NeighborhoodWorld } from './NeighborhoodWorld';
import { TrafficLayer } from './TrafficLayer';
import { DrivableVehicles } from './DrivableVehicles';
import { BuilderController } from './BuilderController';
import { AvatarCreatorCamera } from './AvatarCreatorCamera';
import { ParticleBurst } from './ParticleBurst';
import { HoverGlowController } from './HoverGlowController';
import { GraphicsPipeline } from './GraphicsPipeline';
import { ObjectGrabController } from './ObjectGrabController';
import { WeatherEffects } from './WeatherEffects';
import { RepairCrewService } from './RepairCrewService';
import { GrandMonument } from './GrandMonument';
import { NaturalLandscape } from './NaturalLandscape';
import { LivingWorldBiomes } from './LivingWorldBiomes';
import { SpatialMusicBridge } from './SpatialMusicBridge';
import { WorldTerrain } from './WorldTerrain';
import { VegetationScatter, VegetationTreeColliders } from './VegetationScatter';
import { GradientSkyDome } from './GradientSkyDome';
import { WEATHER_CONFIGS } from '../../data/weather';
import { useWeatherStore } from '../../store/useWeatherStore';
import { useClockStore } from '../../store/useClockStore';
import { useBiomeProgressionStore } from '../../store/useBiomeProgressionStore';
import { computeAtmosphereForHour } from '../../engine/atmosphereLighting';
import { InteractionController, LifePhysicsColliders } from './InteractionController';
import { cameraHandoff, easeInOutCubic } from '../../engine/cameraHandoff';
import { ambientSoundEngine } from '../../engine/ambientSoundEngine';
import { isPointInsideHouse } from '../../engine/houseFootprint';
import { getGroundHeight, getSplatSource, getTerrainSource, WEST_HILL_LIGHTHOUSE_POS } from '../../world/terrain';
import { applyTerrainLodsForEye, terrainChunkStats } from './TerrainChunks';

const DEFAULT_CAM_POS = new THREE.Vector3(22, 19, 28);
const DEFAULT_TARGET = new THREE.Vector3(0, 4, 0);
const FLY_SECONDS = 0.85;

type FlyState = {
  active: boolean;
  t: number;
  fromPos: THREE.Vector3;
  fromTarget: THREE.Vector3;
  toPos: THREE.Vector3;
  toTarget: THREE.Vector3;
};

const ArchitectCameraRig: React.FC = () => {
  const { camera } = useThree();
  const mode = useGameStore((s) => s.mode);
  const blueprintId = useGameStore((s) => s.blueprint.id);
  const cameraPresetRequest = useGameStore((s) => s.cameraPresetRequest);
  const wallFocusRequest = useGameStore((s) => s.wallFocusRequest);
  const grabbedObject = useGameStore((s) => s.grabbedObject);
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const keysRef = useRef<Record<string, boolean>>({});
  const forwardVec = useRef(new THREE.Vector3());
  const rightVec = useRef(new THREE.Vector3());
  const moveVec = useRef(new THREE.Vector3());
  const lookDir = useRef(new THREE.Vector3());
  const lastBlueprintRef = useRef(blueprintId);
  const prevModeRef = useRef(mode);
  const lastPresetNonceRef = useRef<number | null>(null);
  const lastWallFocusSeqRef = useRef<number | null>(null);
  const shopOpen = useLifeStore((s) => s.shopOpen);
  const fly = useRef<FlyState>({
    active: false,
    t: 1,
    fromPos: new THREE.Vector3(),
    fromTarget: new THREE.Vector3(),
    toPos: new THREE.Vector3(),
    toTarget: new THREE.Vector3(),
  });

  /** Smoothly glide the Build camera from wherever it is now to a new spot. */
  const flyTo = (toPos: THREE.Vector3, toTarget: THREE.Vector3, fromPlayView = false) => {
    const f = fly.current;
    f.fromPos.copy(camera.position);
    if (controlsRef.current && !fromPlayView) {
      f.fromTarget.copy(controlsRef.current.target);
    } else {
      // Coming from Builder Mode: start from the point the play camera was looking at,
      // so there is no snap on the very first frame.
      camera.getWorldDirection(lookDir.current);
      f.fromTarget.copy(camera.position).addScaledVector(lookDir.current, 8);
    }
    f.toPos.copy(toPos);
    f.toTarget.copy(toTarget);
    f.t = 0;
    f.active = true;
    controlsRef.current?.target.copy(f.fromTarget);
  };

  useEffect(() => {
    if (mode !== 'architect') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      keysRef.current[e.code] = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
    };
    const onBlur = () => {
      keysRef.current = {};
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      keysRef.current = {};
    };
  }, [mode]);

  useFrame((_, delta) => {
    if (mode !== 'architect' || !controlsRef.current) return;
    const controls = controlsRef.current;
    const dt = Math.min(delta, 0.05);

    // Mode-switch / preset glide takes priority over keyboard panning
    const f = fly.current;
    if (f.active) {
      f.t = Math.min(1, f.t + dt / FLY_SECONDS);
      const e = easeInOutCubic(f.t);
      camera.position.lerpVectors(f.fromPos, f.toPos, e);
      controls.target.lerpVectors(f.fromTarget, f.toTarget, e);
      controls.update();
      if (f.t >= 1) f.active = false;
      return;
    }

    const keys = keysRef.current;

    // Ground-plane forward & right directions relative to current camera facing
    camera.getWorldDirection(forwardVec.current);
    forwardVec.current.y = 0;
    if (forwardVec.current.lengthSq() < 0.0001) {
      forwardVec.current.set(0, 0, -1);
    } else {
      forwardVec.current.normalize();
    }
    rightVec.current.crossVectors(forwardVec.current, camera.up).normalize();

    const gameState = useGameStore.getState();
    const editingFurniture =
      gameState.activeTool === 'furnish' ||
      !!gameState.grabbedObject ||
      !!gameState.selectedFurnitureId;

    moveVec.current.set(0, 0, 0);
    if (keys['KeyW'] || (!editingFurniture && keys['ArrowUp'])) moveVec.current.add(forwardVec.current);
    if (keys['KeyS'] || (!editingFurniture && keys['ArrowDown'])) moveVec.current.sub(forwardVec.current);
    if (keys['KeyD'] || (!editingFurniture && keys['ArrowRight'])) moveVec.current.add(rightVec.current);
    if (keys['KeyA'] || (!editingFurniture && keys['ArrowLeft'])) moveVec.current.sub(rightVec.current);

    const speed = keys['ShiftLeft'] || keys['ShiftRight'] ? 46 : 24;

    if (moveVec.current.lengthSq() > 0) {
      moveVec.current.normalize().multiplyScalar(speed * dt);
      camera.position.add(moveVec.current);
      controls.target.add(moveVec.current);
    }

    // Q / E to lower or raise camera elevation (paused when spinning furniture with Q/E)
    if (!editingFurniture && keys['KeyE']) {
      camera.position.y = Math.min(60, camera.position.y + 18 * dt);
    }
    if (!editingFurniture && keys['KeyQ']) {
      camera.position.y = Math.max(2.5, camera.position.y - 18 * dt);
    }
  });

  // Entering Build (Architect) Mode
  useEffect(() => {
    const cameFromPlay = prevModeRef.current === 'builder';
    prevModeRef.current = mode;
    if (mode !== 'architect') return;

    const blueprintChanged = lastBlueprintRef.current !== blueprintId;
    lastBlueprintRef.current = blueprintId;

    // First load, or a brand new house: use the classic overview
    if (!cameraHandoff.hasPlayer || blueprintChanged) {
      if (blueprintChanged || cameFromPlay) {
        flyTo(DEFAULT_CAM_POS, DEFAULT_TARGET, cameFromPlay);
      } else {
        camera.position.copy(DEFAULT_CAM_POS);
        controlsRef.current?.target.copy(DEFAULT_TARGET);
        controlsRef.current?.update();
      }
      return;
    }

    // Coming from Builder Mode: rise up and back from where the avatar is standing,
    // keeping the same facing so it feels like one continuous camera move.
    const p = cameraHandoff.playerPos;
    const toTarget = new THREE.Vector3(p.x, 4, p.z);
    const away = new THREE.Vector3(camera.position.x - p.x, 0, camera.position.z - p.z);
    if (away.lengthSq() < 0.25) away.set(0.6, 0, 0.8);
    away.normalize();
    // High enough to clear the roof peak even when the player was indoors (about a 40° view down)
    const toPos = toTarget.clone().addScaledVector(away, 30).add(new THREE.Vector3(0, 26, 0));
    flyTo(toPos, toTarget, cameFromPlay);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, blueprintId]);

  // Clear held movement keys whenever a modal (e.g. Supply Shop) opens so the camera never drifts
  useEffect(() => {
    if (shopOpen) {
      keysRef.current = {};
    }
  }, [shopOpen]);

  // One-click Sims-style camera presets (only fire once per fresh button click, never re-firing stale presets)
  useEffect(() => {
    if (mode !== 'architect' || !cameraPresetRequest) return;
    if (lastPresetNonceRef.current === cameraPresetRequest.seq) return;
    lastPresetNonceRef.current = cameraPresetRequest.seq;
    const { preset } = cameraPresetRequest;

    if (preset === 'exterior') {
      flyTo(new THREE.Vector3(22, 18, 28), new THREE.Vector3(0, 4, 0));
    } else if (preset === 'east') {
      flyTo(new THREE.Vector3(30, 15, 2), new THREE.Vector3(0, 4, 0));
    } else if (preset === 'back') {
      flyTo(new THREE.Vector3(-4, 16, -28), new THREE.Vector3(0, 4, 0));
    } else if (preset === 'west') {
      flyTo(new THREE.Vector3(-30, 15, 2), new THREE.Vector3(0, 4, 0));
    } else if (preset === 'topdown') {
      flyTo(new THREE.Vector3(0, 36, 4), new THREE.Vector3(0, 0, 0));
    } else if (preset === 'interior') {
      flyTo(new THREE.Vector3(-7, 13, 10), new THREE.Vector3(0, 2.5, -2));
    } else if (preset === 'porch') {
      flyTo(new THREE.Vector3(12, 8.5, 25), new THREE.Vector3(0, 4, 10));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraPresetRequest, mode]);

  // Click any wall chip in the Starter Phase card to glide the camera straight to that wall
  useEffect(() => {
    if (mode !== 'architect' || !wallFocusRequest) return;
    if (lastWallFocusSeqRef.current === wallFocusRequest.seq) return;
    lastWallFocusSeqRef.current = wallFocusRequest.seq;

    const wall = useGameStore
      .getState()
      .blueprint.walls.find((w) => w.id === wallFocusRequest.wallId);
    if (!wall) return;

    const mx = (wall.start[0] + wall.end[0]) / 2;
    const mz = (wall.start[1] + wall.end[1]) / 2;
    const dx = wall.end[0] - wall.start[0];
    const dz = wall.end[1] - wall.start[1];
    const len = Math.max(0.1, Math.hypot(dx, dz));
    // Pick the outward-facing normal away from the house center (0, 0)
    let nx = -dz / len;
    let nz = dx / len;
    if (nx * mx + nz * mz < 0) {
      nx = -nx;
      nz = -nz;
    }
    const target = new THREE.Vector3(mx, wall.heightFt * 0.5, mz);
    const pos = new THREE.Vector3(mx + nx * 19, wall.heightFt + 7, mz + nz * 19);
    flyTo(pos, target);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wallFocusRequest, mode]);

  if (mode !== 'architect') return null;

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enabled={!grabbedObject}
      rotateSpeed={1.35}
      onStart={() => {
        fly.current.active = false;
      }}
      enableDamping
      dampingFactor={0.08}
      minDistance={5}
      maxDistance={95}
      maxPolarAngle={Math.PI / 2 - 0.04}
      mouseButtons={{
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.ROTATE,
        RIGHT: THREE.MOUSE.PAN,
      }}
    />
  );
};

/** Shared sun/moon shadow settings sized to cover the full 76'×62' 3× Home Lot cleanly */
const SHADOW_PROPS = {
  castShadow: true,
  'shadow-mapSize-width': 2048,
  'shadow-mapSize-height': 2048,
  'shadow-camera-near': 5,
  'shadow-camera-far': 140,
  'shadow-camera-left': -54,
  'shadow-camera-right': 54,
  'shadow-camera-top': 54,
  'shadow-camera-bottom': -54,
  'shadow-bias': -0.0002,
  'shadow-normalBias': 0.035,
} as const;

/** Drives the procedural Ambient Sound Engine (birds, breeze, crickets) with indoor ducking */
const AmbientAudioDriver: React.FC = () => {
  useEffect(() => {
    const unlock = () => ambientSoundEngine.unlock();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  useFrame((_, delta) => {
    const game = useGameStore.getState();
    const weather = useWeatherStore.getState().weather;
    const indoors =
      game.mode === 'builder' &&
      isPointInsideHouse(cameraHandoff.playerPos.x, cameraHandoff.playerPos.z, game.blueprint);

    ambientSoundEngine.update({
      dt: Math.min(delta, 0.1),
      timeOfDay: game.timeOfDay,
      isRaining: weather === 'rain' || weather === 'storm',
      isStorming: weather === 'storm',
      biomeId: useBiomeProgressionStore.getState().liveStatus?.biomeId,
      indoors,
      muted: game.isMuted,
    });
  });

  return null;
};

/**
 * Waits until THREE.DefaultLoadingManager (drei useProgress) finishes loading GLBs/OBJs/HDRIs
 * and settles, then runs `gl.compileAsync(scene, camera)` before lifting the loading overlay.
 * Eliminates visible 300–550 ms first-load shader-compile freezes.
 */
const ShaderPrewarmer: React.FC<{ onReady?: () => void }> = ({ onReady }) => {
  const { gl, scene, camera } = useThree();
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const { active, loaded, total } = useProgress();
  const doneRef = useRef(false);

  // Hard 9.5s safety fallback so the loading overlay can never get stuck
  useEffect(() => {
    const safety = window.setTimeout(() => {
      if (!doneRef.current) {
        doneRef.current = true;
        onReady?.();
      }
    }, 9500);
    return () => window.clearTimeout(safety);
  }, [onReady]);

  // Once assets have loaded and stayed idle for 550ms, compile all shaders asynchronously then reveal
  useEffect(() => {
    if (doneRef.current) return;
    if (active) return;
    if (total > 0 && loaded < total) return;

    let cancelled = false;
    const settleTimer = window.setTimeout(async () => {
      if (cancelled || doneRef.current) return;
      try {
        const compileAsync = (gl as unknown as {
          compileAsync?: (s: THREE.Object3D, c: THREE.Camera) => Promise<void>;
        }).compileAsync;
        if (typeof compileAsync === 'function') {
          await compileAsync.call(gl, scene, camera);
        }
        // Pre-warm BVH raycasting & first render-target pass behind the loading veil
        // so the very first camera drag / mouse move has zero one-time hitch!
        const warmRay = new THREE.Raycaster();
        warmRay.setFromCamera(new THREE.Vector2(0, 0), camera);
        warmRay.intersectObjects(scene.children, true);
        gl.render(scene, camera);
      } catch {
        // ignore if WebGL compileAsync is unavailable
      }
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (!cancelled && !doneRef.current) {
            doneRef.current = true;
            onReady?.();
          }
        })
      );
    }, loaded > 0 ? 550 : 1200);

    return () => {
      cancelled = true;
      window.clearTimeout(settleTimer);
    };
  }, [gl, scene, camera, graphicsQuality, active, loaded, total, onReady]);

  return null;
};

const StartupLoadingVeil: React.FC = () => {
  const { progress, active } = useProgress();
  const pct = Math.min(99, Math.max(5, Math.round(progress)));
  return (
    <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-[#f6efe2]/95 backdrop-blur-xs transition-opacity">
      <div className="w-72 px-5 py-4 rounded-2xl bg-[#fffaf2] border-2 border-[#e5d5c0] shadow-xl text-center space-y-2">
        <div className="text-sm font-display font-bold text-[#3c2f2f]">
          🏡 Loading Maple Creek Valley…
        </div>
        <div className="w-full h-2 rounded-full bg-[#eadcc8] overflow-hidden">
          <div
            className="h-full bg-[#5c7c66] transition-all duration-200"
            style={{ width: `${active ? pct : 98}%` }}
          />
        </div>
        <div className="text-[11px] font-semibold text-[#7a6352]">
          {active ? `Loading 3D world assets (${pct}%)…` : 'Warming GPU shaders for smooth play…'}
        </div>
      </div>
    </div>
  );
};

const CozyAtmosphere: React.FC = () => {
  const currentHour = useClockStore((s) => s.currentHour);
  const weather = useWeatherStore((s) => s.weather);
  const lightDim = WEATHER_CONFIGS[weather].lightDim;
  const atm = computeAtmosphereForHour(currentHour, lightDim);

  return (
    <>
      <color attach="background" args={[atm.bgColor]} />
      <GradientSkyDome
        zenithColor={atm.skyZenithColor}
        sunColor={atm.sunColor}
        sunPosition={atm.sunPosition}
        sunStrength={atm.isNight ? 0 : 1}
      />
      {/* Height fog: thickens with distance, thins with altitude, blues with distance (engine/heightFog) */}
      <fogExp2 attach="fog" args={[atm.fogColor, atm.fogDensity]} />
      {atm.showStars && (
        <Stars radius={85} depth={30} count={1400} factor={3.2} saturation={0.2} fade speed={0.5} />
      )}
      <ambientLight intensity={atm.ambientIntensity} color={atm.ambientColor} />
      <hemisphereLight args={[atm.hemiSkyColor, atm.hemiGroundColor, atm.hemiIntensity]} />
      <directionalLight
        position={atm.sunPosition}
        intensity={atm.sunIntensity}
        color={atm.sunColor}
        {...SHADOW_PROPS}
      />
      {/* Cozy warm porch lantern glow at dusk & night (always mounted to avoid shader rebuild hitches) */}
      <pointLight
        position={[0, 7.2, 10.6]}
        color="#ffd089"
        intensity={atm.windowGlow > 0.15 ? 10 * atm.windowGlow : 0}
        distance={24}
        decay={2}
      />
    </>
  );
};

/**
 * QA probe for the terrain build steps: `window.__hbTest.measureView()` renders ONE frame of the
 * live scene from a fixed camera (default: the West Hill landmark spot, looking at the town) and
 * returns that frame's draw calls and triangles. The fixed camera makes the numbers repeatable
 * regardless of where the player's spring-arm camera currently is.
 */
const WorldViewProbe: React.FC = () => {
  const { gl, scene, camera, size } = useThree();

  useEffect(() => {
    if (!window.__hbTest) return;
    const api = window.__hbTest;
    api.measureView = (opts = {}) => {
      const [lx, lz] = WEST_HILL_LIGHTHOUSE_POS;
      // Standing on the lighthouse gallery deck (27 ft up), at the rail on the town side. The old
      // eye (centre of the tower, 24 ft up) sat inside the tower wall and hid half the frame.
      const toTown = Math.hypot(lx, lz) || 1;
      const eye = opts.eye ?? [lx - (lx / toTown) * 2.7, getGroundHeight(lx, lz) + 27.2 + 1.7, lz - (lz / toTown) * 2.7];
      const target = opts.target ?? [0, 0, 0];
      const fov = camera instanceof THREE.PerspectiveCamera ? camera.fov : 50;
      const probeCam = new THREE.PerspectiveCamera(fov, size.width / Math.max(1, size.height), 0.1, 2000);
      probeCam.position.set(eye[0], eye[1], eye[2]);
      probeCam.lookAt(target[0], target[1], target[2]);
      probeCam.updateMatrixWorld();
      // Terrain levels of detail as the player would have them standing at the probe eye
      applyTerrainLodsForEye?.(eye[0], eye[2]);
      const lodCounts = [0, 0, 0];
      for (const l of terrainChunkStats.lods) lodCounts[l]++;
      // Chunks actually drawn = those inside the probe camera's frustum
      const frustum = new THREE.Frustum().setFromProjectionMatrix(
        new THREE.Matrix4().multiplyMatrices(probeCam.projectionMatrix, probeCam.matrixWorldInverse)
      );
      let chunksInView = 0;
      scene.getObjectByName('terrain-chunks')?.children.forEach((c) => {
        const m = c as THREE.Mesh;
        if (!m.geometry?.boundingSphere) return;
        const sphere = m.geometry.boundingSphere.clone().applyMatrix4(m.matrixWorld);
        if (frustum.intersectsSphere(sphere)) chunksInView++;
      });
      const prevAutoReset = gl.info.autoReset;
      gl.info.autoReset = false;
      gl.info.reset();
      gl.render(scene, probeCam);
      const result = {
        eye,
        target,
        drawCalls: gl.info.render.calls,
        triangles: gl.info.render.triangles,
        terrainSource: getTerrainSource(),
        terrainSplat: { source: getSplatSource(), shading: 'procedural' },
        terrainChunks: { inView: chunksInView, lod0: lodCounts[0], lod1: lodCounts[1], lod2: lodCounts[2] },
        // Read back in the same task as the render, before the next frame replaces the buffer
        image: opts.capture ? gl.domElement.toDataURL('image/png') : undefined,
      };
      gl.info.autoReset = prevAutoReset;
      return result;
    };
    api.probeColumn = (x, z) => {
      const ray = new THREE.Raycaster(new THREE.Vector3(x, 200, z), new THREE.Vector3(0, -1, 0), 0, 400);
      return ray.intersectObject(scene, true).map((hit) => {
        const mesh = hit.object as THREE.Mesh;
        const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
        const named: string[] = [];
        for (let o: THREE.Object3D | null = hit.object; o && named.length < 3; o = o.parent) {
          if (o.name) named.push(o.name);
        }
        return {
          y: Number(hit.point.y.toFixed(3)),
          type: mesh.geometry?.type ?? hit.object.type,
          names: named.join(' < '),
          color: mat && 'color' in mat ? `#${(mat as THREE.MeshStandardMaterial).color.getHexString()}` : undefined,
          visible: hit.object.visible,
        };
      });
    };
    api.setTimeOfDay = (tod) => {
      useClockStore.getState().jumpToTimeOfDay(tod);
      return { timeOfDay: useGameStore.getState().timeOfDay, hour: useClockStore.getState().currentHour };
    };
    return () => {
      delete api.measureView;
      delete api.probeColumn;
      delete api.setTimeOfDay;
    };
  }, [gl, scene, camera, size]);

  return null;
};

/** Samples gl.info.render.calls, triangles, and FPS twice/sec when F3 Debug is enabled */
const PerfStatsProbe: React.FC = () => {
  const { gl } = useThree();
  const showPhysicsDebug = useGameStore((s) => s.showPhysicsDebug);
  const framesRef = useRef(0);
  const lastSampleRef = useRef(performance.now());
  const [stats, setStats] = useState({ fps: 0, calls: 0, tris: 0 });

  useFrame(() => {
    if (!showPhysicsDebug) return;
    framesRef.current += 1;
    const now = performance.now();
    const elapsed = now - lastSampleRef.current;
    if (elapsed >= 500) {
      const fps = Math.round((framesRef.current * 1000) / elapsed);
      setStats({
        fps,
        calls: gl.info.render.calls,
        tris: gl.info.render.triangles,
      });
      framesRef.current = 0;
      lastSampleRef.current = now;
    }
  });

  if (!showPhysicsDebug) return null;

  return (
    <Html fullscreen style={{ pointerEvents: 'none' }}>
      <div className="fixed bottom-4 right-4 z-40 bg-[#1e242b]/90 text-emerald-300 font-mono text-[11px] font-bold px-3 py-1.5 rounded-xl border border-emerald-500/40 shadow-lg backdrop-blur-xs">
        FPS: <span className="text-white">{stats.fps}</span> &nbsp;|&nbsp; Draw Calls:{' '}
        <span className="text-amber-300">{stats.calls}</span> &nbsp;|&nbsp; Tris:{' '}
        <span className="text-sky-300">{(stats.tris / 1000).toFixed(1)}k</span>
      </div>
    </Html>
  );
};

export const Scene: React.FC = () => {
  const setHoveredPart = useGameStore((s) => s.setHoveredPart);
  const showPhysicsDebug = useGameStore((s) => s.showPhysicsDebug);
  const blueprint = useGameStore((s) => s.blueprint);
  const showRoof = useGameStore((s) => s.showRoof);
  const xrayLevel = useGameStore((s) => s.xrayLevel);
  const driveway = useGameStore((s) => s.driveway);
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const [shadersReady, setShadersReady] = useState(false);
  // Phase 7 stream mode: the house and its interactions only mount while square (0, 0) is loaded.
  const homeLoaded = useSquareStreamStore((s) => s.loadedKeys.has('0,0'));
  const homeMounted = HOME_SQUARE_INCLUDED && (!SQUARE_STREAM_ACTIVE || homeLoaded);

  // Re-bakes ContactShadows cleanly (frames={1}) whenever walls, furniture, roof, or driveway change!
  const shadowBakeKey = `${blueprint.id}-${blueprint.walls.length}-${blueprint.furniture.length}-${showRoof}-${xrayLevel}-${driveway.x}-${driveway.z}`;

  return (
    <div className="relative w-full h-full">
      <Canvas
        shadows={!BOT_LOW_GFX}
        dpr={BOT_LOW_GFX ? 0.5 : [1, 1.75]}
        gl={{
          // EffectComposer + SMAA handles anti-aliasing in Ultra; skip wasted Canvas MSAA resolve!
          antialias: graphicsQuality !== 'ultra',
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.04,
          // Off during normal play for faster GPU frame pacing; photoCapture renders on-demand
          preserveDrawingBuffer: false,
        }}
        camera={{ position: [22, 19, 28], fov: 46, near: 0.5, far: 2600 }}
        className="w-full h-full"
        onCreated={({ gl, scene, camera }) =>
          registerPhotoCanvas(gl.domElement, () => gl.render(scene, camera))
        }
        onPointerMissed={() => setHoveredPart(null)}
      >
        <CozyAtmosphere />
        <ShaderPrewarmer onReady={() => setShadersReady(true)} />
      <AmbientAudioDriver />
      <WeatherEffects />
      <GraphicsPipeline />
      <ArchitectCameraRig />
      <BuilderController />
      <AvatarCreatorCamera />
      {SQUARE_STREAM_ACTIVE && <SquareStreamDriver />}
      {BOT_ACTIVE && <BotDriver />}
      <Bvh firstHitOnly>
        <Suspense fallback={null}>
          <Physics gravity={[0, -28, 0]} debug={showPhysicsDebug}>
            <WorldTerrain />
            {!IS_SQUARE_MODE && <VegetationTreeColliders />}
            {homeMounted && <HouseRenderer />}
            <NeighborhoodWorld />
            {IS_SQUARE_MODE && <SquarePropsLayer />}
            {!IS_SQUARE_MODE && <DrivableVehicles />}
            <LifePhysicsColliders />
            {/* Merged box colliders for solid world tiles (vehicles bump into fences and walls) */}
            <TileColliders />
          </Physics>
        </Suspense>
        <ParticleBurst />
        {/* Outdoor 1 ft tile grid: placed tiles + Tile Build ghost (Builder mode, T) */}
        <WorldTilesLayer />
        {/* Maple St traffic: 4 cars with seated drivers + 8 walkers, all base-avatar NPCs (?traffic=0 turns it off) */}
        {IS_SQUARE_MODE && homeMounted && <TrafficLayer />}
        <ObjectGrabController />
        {/* Life & supply: action bubbles, needs, supply pallet, delivery truck (home square & full world) */}
        {homeMounted && <InteractionController />}
        {/* Full-world systems (skipped in ?square= single-square / stream mode) */}
        {!IS_SQUARE_MODE && (
          <>
            {/* Stage 3c: HearthGuard Restoration Co. van & animated repair crew */}
            <RepairCrewService />
            {/* End-Game: Golden Maple Creek Clocktower & Fountain Plaza */}
            <GrandMonument />
            {/* Zelda-Style Soft Landscape, Maple Creek Waterway & Emergent Biomes */}
            <NaturalLandscape />
            {/* Animated Wildlife, Swimming Creek Fish, Pirate Cove Harbor, Farmstead & Ambient Traffic */}
            <LivingWorldBiomes />
            {/* Seeded GPU-Instanced Seasonal Trees, Bushes & Rocks (nature-pack-v6) */}
            <VegetationScatter />
          </>
        )}
        {/* 3D Spatial Audio Bridge for Pocket Headphones & Car Stereo */}
        <SpatialMusicBridge />
      </Bvh>
      <HoverGlowController />
      <PerfStatsProbe />
      <WorldViewProbe />

      <ContactShadows
        key={shadowBakeKey}
        position={[0, -0.49, 0]}
        frames={1}
        resolution={512}
        opacity={0.34}
        scale={92}
        blur={2.2}
        far={22}
      />
      </Canvas>
      {!shadersReady && <StartupLoadingVeil />}
    </div>
  );
};
