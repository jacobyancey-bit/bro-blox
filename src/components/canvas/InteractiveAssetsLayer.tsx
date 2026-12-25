import { DOWNTOWN_ACTIVE } from '../../engine/downtown/flag';
import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { InteractiveAssetGhostMesh, InteractiveAssetModel } from '../assets/InteractiveAssetModel';
import { WorkshopParticles } from './WorkshopParticles';
import { VehicleEffectsLayer } from './VehicleEffectsLayer';
import { getInteractiveAssetSpec } from '../../data/assets';
import type { InteractiveAssetSpec } from '../../data/assets/types';
import {
  interactiveGhostAim,
  interactiveGhostPointerDown,
  interactiveGhostPointerUp,
  interactiveGhostRightClick,
  liveVehicleMotion,
  placementHooks,
  useInteractiveAssetsStore,
  type InteractivePromptTarget,
} from '../../store/useInteractiveAssetsStore';
import { townCarOf } from '../../engine/vehicleRules';
import { OwnedCar } from './OwnedCar';
import { getVehicleDoorStandForSeat,
  seatForDoorAt, isDrivableVehicleSpec, vehicleLocalToWorld } from '../../engine/vehicleDrive';
import {
  findExpiredCabDomeLights,
  findExpiredParkedVehicleLights,
  getVehicleLedSymbolSpec,
} from '../../engine/vehicleLedSymbols';
import { useGameStore } from '../../store/useGameStore';
import { useWorldTileStore } from '../../store/useWorldTileStore';
import { useTileLabStore } from '../../store/useTileLabStore';
import { cameraHandoff } from '../../engine/cameraHandoff';
import { isControllableLightAsset } from '../../engine/electricalWiring';
import { tileGroundHeight as getGroundHeight } from '../../engine/worldTiles/tileGround';
import { pointerCursor } from './WorldTilesLayer';
import {
  collectVisualSnapPoints,
  computeElevatedAimXZ,
  computeLinearDragRun,
  computeWallBlendMap,
  defaultLayerElevationFt,
  resolveGhostPlacement,
  type LinearRunSegment,
  type VisualSnapPoint,
} from '../../engine/interactiveSnap';
import {
  evaluateGarageAutoSensor,
  GARAGE_DOOR_PANEL_NODE,
} from '../../engine/garageDoorRules';

const INTERACT_REACH_FT = 4.8;
const MAX_GHOST_REACH_FT = 26;
const _raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();

/** Seamless L-corner / T-junction / X-cross cap matching arch_wall_straight_4 (plaster + oak baseboard + crown). */
const WallCornerSeamCap: React.FC<{ position: [number, number, number]; heightFt: number }> = ({
  position,
  heightFt,
}) => (
  <group position={position}>
    <mesh position={[0, heightFt * 0.5, 0]} castShadow receiveShadow>
      <boxGeometry args={[0.52, heightFt, 0.52]} />
      <meshStandardMaterial color="#ede6d9" roughness={0.86} />
    </mesh>
    <mesh position={[0, 0.225, 0]} castShadow receiveShadow>
      <boxGeometry args={[0.60, 0.45, 0.60]} />
      <meshStandardMaterial color="#8c5733" roughness={0.68} />
    </mesh>
    <mesh position={[0, heightFt - 0.175, 0]} castShadow receiveShadow>
      <boxGeometry args={[0.64, 0.35, 0.64]} />
      <meshStandardMaterial color="#8c5733" roughness={0.68} />
    </mesh>
  </group>
);

/** Seamless flush bridge over co-linear 180° wall joints so separately-placed walls blend as one continuous wall. */
const WallSeamBridgeMesh: React.FC<{
  position: [number, number, number];
  rotationY: number;
  heightFt: number;
}> = ({ position, rotationY, heightFt }) => (
  <group position={position} rotation={[0, rotationY, 0]}>
    <mesh position={[0, heightFt * 0.5, 0]} castShadow receiveShadow>
      <boxGeometry args={[0.32, heightFt - 0.01, 0.504]} />
      <meshStandardMaterial color="#ede6d9" roughness={0.86} />
    </mesh>
    <mesh position={[0, 0.225, 0]} castShadow receiveShadow>
      <boxGeometry args={[0.34, 0.452, 0.584]} />
      <meshStandardMaterial color="#8c5733" roughness={0.68} />
    </mesh>
    <mesh position={[0, heightFt - 0.175, 0]} castShadow receiveShadow>
      <boxGeometry args={[0.34, 0.352, 0.624]} />
      <meshStandardMaterial color="#8c5733" roughness={0.68} />
    </mesh>
  </group>
);

/** Glowing visual snap markers around nearby walls, corners, headers, and furniture surfaces. */
const VisualSnapMarkers: React.FC<{
  snapPoints: readonly VisualSnapPoint[];
  activeSnapPos: [number, number, number] | null;
}> = ({ snapPoints, activeSnapPos }) => {
  const pulseRef = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!pulseRef.current) return;
    const s = 1 + Math.sin(clock.elapsedTime * 5.5) * 0.16;
    pulseRef.current.scale.setScalar(s);
  });

  return (
    <group name="interactive-snap-markers">
      {snapPoints.map((sp) => {
        const isActive =
          activeSnapPos !== null &&
          Math.hypot(sp.pos[0] - activeSnapPos[0], sp.pos[2] - activeSnapPos[2]) < 0.08 &&
          Math.abs(sp.pos[1] - activeSnapPos[1]) < 0.2;
        const yMarker =
          sp.kind === 'wall_end' || sp.kind === 'wall_tee' ? sp.pos[1] + 0.35 : sp.pos[1] + 0.08;
        const color =
          sp.kind === 'wall_top' || sp.kind === 'beam_end'
            ? '#fbbf24'
            : sp.kind === 'wall_face'
              ? '#c084fc'
              : sp.kind === 'wall_tee'
                ? '#2dd4bf'
                : '#38bdf8';

        return (
          <group key={sp.id} position={[sp.pos[0], yMarker, sp.pos[2]]}>
            <mesh rotation={[0, Math.PI / 4, 0]} renderOrder={25}>
              <octahedronGeometry args={[isActive ? 0.24 : 0.14, 0]} />
              <meshBasicMaterial
                color={isActive ? '#34d399' : color}
                transparent
                opacity={isActive ? 0.95 : 0.65}
                depthTest={false}
              />
            </mesh>
          </group>
        );
      })}
      {activeSnapPos && (
        <group
          ref={pulseRef}
          position={[activeSnapPos[0], activeSnapPos[1] + 0.12, activeSnapPos[2]]}
        >
          <mesh rotation={[-Math.PI / 2, 0, 0]} renderOrder={26}>
            <ringGeometry args={[0.26, 0.42, 24]} />
            <meshBasicMaterial
              color="#34d399"
              side={THREE.DoubleSide}
              transparent
              opacity={0.92}
              depthTest={false}
            />
          </mesh>
        </group>
      )}
    </group>
  );
};

/**
 * Live 3D ghost preview, grab-and-drag wall/beam run renderer, and visual snap-point overlay.
 * Works identically in First-Person, Third-Person, and Architect views as the player walks around.
 */
const InteractiveGhostController: React.FC<{ spec: InteractiveAssetSpec }> = ({ spec }) => {
  const { camera, gl } = useThree();
  const singleGhostRef = useRef<THREE.Group>(null);
  const items = useInteractiveAssetsStore((s) => s.items);
  const placementAngleDeg = useInteractiveAssetsStore((s) => s.placementAngleDeg);
  const angleStepDeg = useInteractiveAssetsStore((s) => s.angleStepDeg);
  const manualRotateOverride = useInteractiveAssetsStore((s) => s.manualRotateOverride);
  const placingElevationFt = useInteractiveAssetsStore((s) => s.placingElevationFt);
  const snapEnabled = useInteractiveAssetsStore((s) => s.snapEnabled);

  const [snappedVisual, setSnappedVisual] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [activeSnapPos, setActiveSnapPos] = useState<[number, number, number] | null>(null);
  const [dragPreview, setDragPreview] = useState<LinearRunSegment[]>([]);
  const [nearbySnaps, setNearbySnaps] = useState<VisualSnapPoint[]>([]);
  const lastUiSyncRef = useRef(0);
  const lastSnapScanRef = useRef(0);

  // Architect-mode mouse clicks & wheel cycling for ghost placement (BuilderController handles builder mode)
  useEffect(() => {
    const dom = gl.domElement;
    let rDownX = 0;
    let rDownY = 0;
    let rCancelledDrag = false;

    const onDown = (e: MouseEvent) => {
      if (useGameStore.getState().mode !== 'architect') return;
      if ((e.target as HTMLElement | null)?.closest?.('[data-hud]')) return;
      if (e.button === 0) {
        interactiveGhostPointerDown();
      } else if (e.button === 2) {
        rDownX = e.clientX;
        rDownY = e.clientY;
        rCancelledDrag = false;
        if (interactiveGhostAim.dragging && interactiveGhostRightClick()) {
          rCancelledDrag = true;
        }
      }
    };
    const onUp = (e: MouseEvent) => {
      if (useGameStore.getState().mode !== 'architect') return;
      if (e.button === 0) {
        interactiveGhostPointerUp();
      } else if (e.button === 2 && !rCancelledDrag) {
        if (Math.hypot(e.clientX - rDownX, e.clientY - rDownY) < 6) {
          interactiveGhostRightClick();
        }
      }
      rCancelledDrag = false;
    };
    const onWheel = (e: WheelEvent) => {
      if (useGameStore.getState().mode !== 'architect') return;
      if (e.shiftKey) return;
      if (Math.abs(e.deltaY) >= 4) {
        e.preventDefault();
        useInteractiveAssetsStore.getState().cyclePlacingSimilar(e.deltaY > 0 ? 1 : -1);
      }
    };
    dom.addEventListener('mousedown', onDown);
    window.addEventListener('mouseup', onUp);
    dom.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      dom.removeEventListener('mousedown', onDown);
      window.removeEventListener('mouseup', onUp);
      dom.removeEventListener('wheel', onWheel);
    };
  }, [gl]);

  // Placement keyboard shortcuts: R rotate, Q/Z elevation, G snap toggle, Esc cancel
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const st = useInteractiveAssetsStore.getState();
      if (!st.placingSpecId) return;

      if (e.code === 'KeyR' && !e.repeat) {
        st.rotatePlacement(e.shiftKey ? -1 : 1);
      } else if (e.code === 'KeyQ' && !e.repeat) {
        st.nudgeElevation(-0.5);
      } else if (e.code === 'KeyZ' && !e.repeat) {
        st.nudgeElevation(0.5);
      } else if (e.code === 'KeyG' && !e.repeat) {
        st.setSnapEnabled(!st.snapEnabled);
      } else if (e.code === 'Escape' && !e.repeat) {
        st.cancelPlacing();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useFrame((state) => {
    const gameMode = useGameStore.getState().mode;
    const aimSource = useWorldTileStore.getState().aimSource;
    const px = cameraHandoff.playerPos.x;
    const pz = cameraHandoff.playerPos.z;
    const groundY = getGroundHeight(px, pz);
    const locked = document.pointerLockElement === gl.domElement;

    // 1. Compute raw aim point on the object's actual target elevation plane (ground, wall-mount, or overhead!)
    //    so looking up at overhead beams, roofs, or upper cabinets places them right where you're looking.
    const targetPlaneY = groundY + defaultLayerElevationFt(spec) + placingElevationFt;
    const useCursorRay =
      gameMode === 'architect' || (!locked && aimSource === 'cursor' && pointerCursor.over);

    _ndc.set(useCursorRay ? pointerCursor.x : 0, useCursorRay ? pointerCursor.y : 0);
    _raycaster.setFromCamera(_ndc, camera);
    const ro = _raycaster.ray.origin;
    const rd = _raycaster.ray.direction;

    const [rawX, rawZ] = computeElevatedAimXZ(
      [ro.x, ro.y, ro.z],
      [rd.x, rd.y, rd.z],
      [px, pz],
      groundY,
      targetPlaneY,
      MAX_GHOST_REACH_FT,
      gameMode !== 'architect'
    );

    const baseRotY = (placementAngleDeg * Math.PI) / 180;
    const free = resolveGhostPlacement(
      [rawX, groundY, rawZ],
      baseRotY,
      placingElevationFt,
      spec,
      items,
      snapEnabled,
      manualRotateOverride
    );
    // A marked spot on the mode's blueprint wins over the ordinary snap points.
    const onPlan = snapEnabled ? placementHooks.assist?.(spec.id, [rawX, rawZ], free) : null;
    const resolved = onPlan
      ? { ...free, position: onPlan.position, rotationY: onPlan.rotationY, snapped: true, snapKind: null, snapPointPos: null, snapLabel: onPlan.label }
      : free;

    interactiveGhostAim.active = true;
    interactiveGhostAim.position = resolved.position;
    interactiveGhostAim.rotationY = resolved.rotationY;
    interactiveGhostAim.snapped = resolved.snapped;
    interactiveGhostAim.snapKind = resolved.snapKind;
    interactiveGhostAim.snapPointPos = resolved.snapPointPos;
    interactiveGhostAim.snapLabel = resolved.snapLabel;

    if (singleGhostRef.current && !interactiveGhostAim.dragging) {
      singleGhostRef.current.position.set(
        resolved.position[0],
        resolved.position[1],
        resolved.position[2]
      );
      singleGhostRef.current.rotation.set(0, resolved.rotationY, 0);
    }

    // 2. If dragging a linear wall/beam/trim/counter run, update live segments (auto-trimming to existing walls)
    if (interactiveGhostAim.dragging && interactiveGhostAim.dragStart) {
      const run = computeLinearDragRun(
        interactiveGhostAim.dragStart,
        resolved.position,
        spec,
        interactiveGhostAim.dragStartRotY,
        snapEnabled ? items : undefined,
        angleStepDeg
      );
      interactiveGhostAim.dragSegments = run.segments;
      interactiveGhostAim.dragLengthFt = run.totalLengthFt;
    }

    const now = state.clock.elapsedTime;
    // Sync HUD readout & drag preview at ~15 Hz (zero per-frame React churn)
    if (now - lastUiSyncRef.current > 0.065) {
      lastUiSyncRef.current = now;
      setSnappedVisual(resolved.snapped || interactiveGhostAim.dragging);
      setActiveSnapPos(resolved.snapPointPos);
      if (interactiveGhostAim.dragging) {
        setDragPreview([...interactiveGhostAim.dragSegments]);
      } else if (dragPreview.length > 0) {
        setDragPreview([]);
      }
      const problem = placementHooks.problem?.(spec.id, { position: resolved.position, rotationY: resolved.rotationY }) ?? null;
      setBlocked(!!problem && !interactiveGhostAim.dragging);
      useInteractiveAssetsStore.getState().setGhostReadout({
        problem,
        snapped: resolved.snapped,
        snapLabel: resolved.snapLabel,
        dragging: interactiveGhostAim.dragging,
        dragCount: interactiveGhostAim.dragging ? interactiveGhostAim.dragSegments.length : 1,
        dragLengthFt: interactiveGhostAim.dragging
          ? interactiveGhostAim.dragLengthFt
          : spec.footprintFt[0],
      });
    }

    // Refresh visible nearby snap points at ~6 Hz
    if (now - lastSnapScanRef.current > 0.16) {
      lastSnapScanRef.current = now;
      if (snapEnabled) {
        setNearbySnaps(collectVisualSnapPoints(items, spec, [resolved.position[0], resolved.position[2]], 16));
      } else {
        setNearbySnaps([]);
      }
    }
  });

  return (
    <group name="interactive-ghost-preview">
      {snapEnabled && (
        <VisualSnapMarkers snapPoints={nearbySnaps} activeSnapPos={activeSnapPos} />
      )}
      {dragPreview.length > 0 ? (
        dragPreview.map((seg, idx) => (
          <group
            key={idx}
            position={seg.position}
            rotation={[0, seg.rotationY, 0]}
            scale={[(seg.scaleX ?? 1) * 1.004, 1, 1]}
          >
            <Suspense fallback={null}>
              <InteractiveAssetGhostMesh spec={spec} snapped={true} />
            </Suspense>
          </group>
        ))
      ) : (
        <group ref={singleGhostRef}>
          <Suspense fallback={null}>
            <InteractiveAssetGhostMesh spec={spec} snapped={snappedVisual} blocked={blocked} />
          </Suspense>
        </group>
      )}
    </group>
  );
};

/** Lamps that came in as one piece: how far above their base the light sits (ft). */
const WHOLE_LAMPS: Record<string, number> = {
  cc0_lamp_bedside: 1.5, cc0_pipe_lamp: 1.0, cc0_floor_lamp: 4.6, cc0_caged_wall_lamp: 0.6, cc0_chandelier_brass: 1.1, cc0_chandelier_crystal: 1.1, light_chandelier: 0.9,
  cc0_light_socket: 0.1, cc0_security_light: 0.9, cc0_pendant_dome: 0.2, cc0_globe_pendant: 0.4, cc0_pendant_industrial: 0.2,
};

/**
 * Renders all placed Phase 1-7 interactive Blender .glb assets inside Tile Lab / Build Mode,
 * blends connected wall seams & 90° corners, drives the live 3D ghost + snap points,
 * and routes both clicks and E-key / Ctrl+Z shortcuts.
 */
export const InteractiveAssetsLayer: React.FC = () => {
  const items = useInteractiveAssetsStore((s) => s.items);
  const placingSpecId = useInteractiveAssetsStore((s) => s.placingSpecId);
  const drivingVehicleUid = useInteractiveAssetsStore((s) => s.drivingVehicleUid);
  const togglePart = useInteractiveAssetsStore((s) => s.togglePart);
  const setHoveredPrompt = useInteractiveAssetsStore((s) => s.setHoveredPrompt);
  const lightingPreset = useTileLabStore((s) => s.lightingPreset);
  const lastScanRef = useRef(0);
  const lastNearbyKeyRef = useRef('');
  const sensorOpenUidsRef = useRef<Set<string>>(new Set());

  const placingSpec = placingSpecId ? getInteractiveAssetSpec(placingSpecId) : undefined;
  const wallBlend = useMemo(() => computeWallBlendMap(items), [items]);

  // Always six lights after dark, given to the lit lamps nearest the player (a changing count would rebuild every shader).
  // Shadow-free warm point lights for active sconces, lamps & vehicle headlights in Golden/Night mode
  const activePointLights = useMemo(() => {
    if (lightingPreset === 'day' || DOWNTOWN_ACTIVE) return [];
    const out: { uid: string; pos: [number, number, number]; intensity: number; color: string }[] = [];
    for (const item of items) {
      // Imported lamps are one solid piece with no switch: they light up at dusk, from near the top (or below, if they hang).
      const whole = WHOLE_LAMPS[item.specId];
      if (whole) { out.push({ uid: item.uid, pos: [item.position[0], item.position[1] + whole, item.position[2]], intensity: lightingPreset === 'night' ? 14 : 7, color: '#ffd89b' }); continue; }
      if (!isControllableLightAsset(item)) continue;
      const isOn = Object.entries(item.partStates).some(
        ([k, v]) => v && k.startsWith('Lamp_Bulb_Emissive')
      );
      if (!isOn) continue;
      const dimmer = item.dimmerLevel ?? 1;
      const isVehicle = item.specId.startsWith('base_chassis_') || item.specId.startsWith('mod_light_');
      const baseIntensity = lightingPreset === 'night' ? 4.8 : 2.4;
      const fwdOffset = isVehicle ? 10.5 : 0;
      const pxL = item.position[0] + Math.sin(item.rotationY) * fwdOffset;
      const pzL = item.position[2] + Math.cos(item.rotationY) * fwdOffset;
      const symColor = isVehicle ? getVehicleLedSymbolSpec(item.ledSymbol).glowColor : '#ffd89b';
      out.push({
        uid: item.uid,
        pos: [pxL, item.position[1] + (isVehicle ? 2.6 : 0.4), pzL],
        intensity: baseIntensity * dimmer * (isVehicle ? 1.65 : 1),
        color: symColor,
      });
    }
    return out;
  }, [items, lightingPreset]);
  const lampPool = useRef<(THREE.PointLight | null)[]>([]), lampTick = useRef(0);
  useFrame((_, dt) => {
    if ((lampTick.current -= dt) > 0) return;
    lampTick.current = 0.2;
    const p = cameraHandoff.playerPos, near = activePointLights.map((l) => ({ l, d: Math.hypot(l.pos[0] - p.x, l.pos[2] - p.z) })).sort((a, b) => a.d - b.d);
    lampPool.current.forEach((o, i) => { if (!o) return; const l = near[i]?.l; o.intensity = l?.intensity ?? 0; if (l) { o.position.set(...l.pos); o.color.set(l.color); } });
  });

  // Proximity scan (~10 Hz) so the [E] action prompt highlights the closest interactive piece in front of the avatar
  useFrame((state) => {
    if (items.length === 0 || placingSpecId) {
      if (lastNearbyKeyRef.current !== '') {
        lastNearbyKeyRef.current = '';
        useInteractiveAssetsStore.getState().setNearbyPrompt(null);
      }
      return;
    }
    const now = state.clock.elapsedTime;
    if (now - lastScanRef.current < 0.1) return;
    lastScanRef.current = now;

    const px = cameraHandoff.playerPos.x;
    const pz = cameraHandoff.playerPos.z;
    const fx = Math.sin(cameraHandoff.avatarYaw);
    const fz = Math.cos(cameraHandoff.avatarYaw);

    // 10 ft Garage Door Auto-Open / Auto-Close Proximity Sensor
    const stNow = useInteractiveAssetsStore.getState();
    if (stNow.garageAutoSensorEnabled) {
      const sensor = evaluateGarageAutoSensor(
        items,
        [px, pz],
        true,
        sensorOpenUidsRef.current
      );
      sensorOpenUidsRef.current = sensor.nextSensorOpenUids;
      for (const uid of sensor.toOpen) {
        stNow.setPartState(uid, GARAGE_DOOR_PANEL_NODE, true, 'Garage Sensor (10 ft): OPENING');
      }
      for (const uid of sensor.toClose) {
        stNow.setPartState(uid, GARAGE_DOOR_PANEL_NODE, false, 'Garage Sensor: CLOSING');
      }
    }

    // 1-Minute Auto-Shutoff for parked vehicles left with headlights on
    const expiredLights = findExpiredParkedVehicleLights(
      stNow.items,
      stNow.drivingVehicleUid,
      Date.now()
    );
    for (const uid of expiredLights) {
      stNow.setPartState(uid, 'Lamp_Bulb_Emissive', false, 'Auto-Off: Vehicle headlights turned off after 1 min');
    }

    // 5-Second Auto-Shutoff for cab dome light after vehicle starts (or after exiting)
    const expiredDomes = findExpiredCabDomeLights(stNow.items, Date.now());
    for (const uid of expiredDomes) {
      stNow.toggleCabLight(uid, false, '');
    }

    let best: InteractivePromptTarget | null = null;
    let bestScore = Infinity;

    for (const item of items) {
      const spec = getInteractiveAssetSpec(item.specId);
      if (!spec) continue;
      const standUse = spec.sockets.find((s) => s.kind === 'stand_use' || s.nodeName === 'Socket_StandUse_01');
      const isCustomizableStation =
        Boolean(standUse) ||
        spec.id.startsWith('base_guitar_body') ||
        spec.id.startsWith('base_chassis_') ||
        spec.id === 'base_beam_box';
      if (spec.parts.length === 0 && !isCustomizableStation) continue;

      // Measure walk-up distance to Socket_StandUse_01, vehicle driver door, or item center (whichever is closer)
      let targetX = item.position[0];
      let targetZ = item.position[2];
      let dist = Math.hypot(targetX - px, targetZ - pz);
      if (isDrivableVehicleSpec(spec.id)) {
        const doorW = vehicleLocalToWorld(item.position, item.rotationY, getVehicleDoorStandForSeat(spec.id, seatForDoorAt(spec.id, item.position, item.rotationY, px, pz)));
        const dDist = Math.hypot(doorW[0] - px, doorW[2] - pz);
        if (dDist < dist) {
          dist = dDist;
          targetX = doorW[0];
          targetZ = doorW[2];
        }
      }
      if (standUse) {
        const cos = Math.cos(item.rotationY);
        const sin = Math.sin(item.rotationY);
        const sx = item.position[0] + standUse.localPos[0] * cos + standUse.localPos[2] * sin;
        const sz = item.position[2] - standUse.localPos[0] * sin + standUse.localPos[2] * cos;
        const sDist = Math.hypot(sx - px, sz - pz);
        if (sDist < dist) {
          dist = sDist;
          targetX = sx;
          targetZ = sz;
        }
      }
      if (dist > INTERACT_REACH_FT) continue;
      const dx = targetX - px;
      const dz = targetZ - pz;
      const dot = dist > 0.1 ? (dx * fx + dz * fz) / dist : 1;
      const score = dist - dot * 1.1;
      if (score < bestScore) {
        bestScore = score;
        if (isDrivableVehicleSpec(spec.id)) {
          best = {
            uid: item.uid,
            nodeName: '__drive__',
            label: 'Enter & Drive',
            assetName: item.uid === 'town-car' ? 'Your car' : spec.name,
          };
        } else if (spec.parts.length > 0) {
          const primary = spec.parts[0];
          best = {
            uid: item.uid,
            nodeName: primary.nodeName,
            label: primary.label,
            assetName: spec.name,
          };
        } else {
          best = {
            uid: item.uid,
            nodeName: '__customize__',
            label: `Assemble / Customize`,
            assetName: spec.name,
          };
        }
      }
    }

    { const st = useInteractiveAssetsStore.getState(); if (DOWNTOWN_ACTIVE && (st.drivingVehicleUid || st.vehicleTransition)) best = null; }
    const key = best ? `${best.uid}:${best.nodeName}` : '';
    if (key !== lastNearbyKeyRef.current) {
      lastNearbyKeyRef.current = key;
      useInteractiveAssetsStore.getState().setNearbyPrompt(best);
    }
  });

  // Dedicated [E] key action button + Ctrl+Z undo for 3D interactive placements
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      // Ctrl+Z undoes last 3D asset / dragged wall run when Tile Build isn't active
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !e.shiftKey) {
        const st = useInteractiveAssetsStore.getState();
        if (!useWorldTileStore.getState().active && st.undoStack.length > 0) {
          e.preventDefault();
          st.undoLastPlacement();
        }
        return;
      }

      // H = In-Car Garage Remote Clicker (opens/closes nearest garage door within 36 ft)
      if (e.code === 'KeyH' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        useInteractiveAssetsStore
          .getState()
          .triggerCarGarageRemote([cameraHandoff.playerPos.x, cameraHandoff.playerPos.z]);
        return;
      }

      // V = Toggle 1st-Person Cockpit / 3rd-Person Chase Camera while driving
      if (e.code === 'KeyV' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const st = useInteractiveAssetsStore.getState();
        if (st.drivingVehicleUid) {
          e.preventDefault();
          e.stopPropagation();
          st.toggleDrivingCameraMode();
          return;
        }
      }

      // L = Cycle vehicle LED headlights (Off -> Low -> High -> Max)
      if (e.code === 'KeyL' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const st = useInteractiveAssetsStore.getState();
        const targetUid =
          st.drivingVehicleUid ??
          (st.nearbyPrompt?.nodeName === '__drive__' ? st.nearbyPrompt.uid : null);
        if (targetUid) {
          st.cycleVehicleLights(targetUid);
          return;
        }
      }

      // I = Toggle Interior Cab Dome Light manually
      if (e.code === 'KeyI' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const st = useInteractiveAssetsStore.getState();
        const targetUid =
          st.drivingVehicleUid ??
          (st.nearbyPrompt?.nodeName === '__drive__' ? st.nearbyPrompt.uid : null);
        if (targetUid) {
          st.toggleCabLight(targetUid);
          return;
        }
      }

      // K = Toggle Vehicle Accessory Lights + Truck Bed Work Light
      if (e.code === 'KeyK' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const st = useInteractiveAssetsStore.getState();
        const targetUid =
          st.drivingVehicleUid ??
          (st.nearbyPrompt?.nodeName === '__drive__' ? st.nearbyPrompt.uid : null);
        if (targetUid) {
          st.toggleVehicleAccessoryLights(targetUid);
          return;
        }
      }

      // B = Toggle Truck Bed Work Light directly
      if (e.code === 'KeyB' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const st = useInteractiveAssetsStore.getState();
        const targetUid =
          st.drivingVehicleUid ??
          (st.nearbyPrompt?.nodeName === '__drive__' ? st.nearbyPrompt.uid : null);
        if (targetUid) {
          st.toggleVehicleBedLight(targetUid);
          return;
        }
      }

      // R = Change Car Radio Station while driving (when not rotating a placed ghost)
      if (e.code === 'KeyR' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const st = useInteractiveAssetsStore.getState();
        if (st.drivingVehicleUid) {
          e.preventDefault();
          st.cycleVehicleRadioStation(st.drivingVehicleUid, e.shiftKey ? -1 : 1);
          return;
        }
      }

      // G = Refuel vehicle from nearby Gas Station Pump or Gas Can
      if (e.code === 'KeyG' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const st = useInteractiveAssetsStore.getState();
        const vehUid =
          st.drivingVehicleUid ??
          (st.nearbyPrompt?.nodeName === '__drive__' ? st.nearbyPrompt.uid : null);
        if (vehUid) {
          const veh = st.items.find((it) => it.uid === vehUid);
          if (veh) {
            const nearPump = st.items.find(
              (it) =>
                it.specId === 'prop_gas_pump' &&
                Math.hypot(it.position[0] - veh.position[0], it.position[2] - veh.position[2]) <= 16
            );
            const nearCan = st.items.find(
              (it) =>
                it.specId === 'prop_gas_can' &&
                Math.hypot(it.position[0] - veh.position[0], it.position[2] - veh.position[2]) <= 12
            );
            if (nearPump) {
              st.refuelVehicle(vehUid, 'gas_pump');
              return;
            }
            if (nearCan) {
              st.refuelVehicle(vehUid, 'gas_can');
              return;
            }
          }
        }
      }

      // K = Cycle vehicle LED headlight symbol (Solid -> Halo -> Chevron -> Star -> Bolt -> Cozy Eyes)
      if (e.code === 'KeyK' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const st = useInteractiveAssetsStore.getState();
        const targetUid =
          st.drivingVehicleUid ??
          (st.nearbyPrompt?.nodeName === '__drive__' ? st.nearbyPrompt.uid : null);
        if (targetUid) {
          st.cycleVehicleLedSymbol(targetUid);
          return;
        }
      }

      if (e.code !== 'KeyE' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const st = useInteractiveAssetsStore.getState();
      if (st.placingSpecId) return;
      if (st.drivingVehicleUid) {
        st.startExitVehicle();
        return;
      }
      if (st.vehicleTransition) return;
      const target = st.hoveredPrompt ?? st.nearbyPrompt;
      if (!target) return;
      if (target.nodeName === '__drive__') {
        // She opens the door she is standing in front of.
        const car = st.items.find((i) => i.uid === target.uid), p = cameraHandoff.playerPos;
        st.startEnterVehicle(target.uid, car ? seatForDoorAt(car.specId, car.position, car.rotationY, p.x, p.z) : 'driver');
        return;
      }
      if (target.nodeName === '__customize__') {
        st.selectAssetForCustomize(target.uid);
        return;
      }
      st.togglePart(target.uid, target.nodeName, target.label);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <group name="interactive-assets-layer">
      {items.map((item) => {
        const spec = getInteractiveAssetSpec(item.specId);
        if (!spec) return null;
        const town = townCarOf(item.specId);
        if (town) return <Suspense key={item.uid} fallback={null}><OwnedCar id={town} uid={item.uid} item={item} /></Suspense>;
        const blendScaleX = (item.scaleX ?? 1) * (wallBlend.scaleXByUid[item.uid] ?? 1);
        return (
          <Suspense key={item.uid} fallback={null}>
            <InteractiveAssetModel
              assetUid={item.uid}
              spec={spec}
              position={item.position}
              rotation={[0, item.rotationY, 0]}
              scale={[blendScaleX, 1, 1]}
              partStates={item.partStates}
              dimmerLevel={item.dimmerLevel}
              ledSymbol={item.ledSymbol}
              cabLightOn={item.cabLightOn}
              seatbeltOn={item.seatbeltOn}
              accessoryLightsOn={item.accessoryLightsOn}
              bedLightOn={item.bedLightOn}
              radioOn={(item.radioStationIndex ?? 0) > 0}
              radioStationIndex={item.radioStationIndex ?? 0}
              ignitionKeyStyle={item.ignitionKeyStyle ?? 'classic_brass'}
              dashBrightness={item.dashBrightness ?? 1.0}
              isDriven={drivingVehicleUid === item.uid}
              onToggleCabLight={
                isDrivableVehicleSpec(spec.id)
                  ? () => useInteractiveAssetsStore.getState().toggleCabLight(item.uid)
                  : undefined
              }
              onCycleRadio={
                isDrivableVehicleSpec(spec.id)
                  ? () => useInteractiveAssetsStore.getState().cycleVehicleRadioStation(item.uid, 1)
                  : undefined
              }
              onCycleKeyStyle={
                isDrivableVehicleSpec(spec.id)
                  ? () => useInteractiveAssetsStore.getState().cycleVehicleIgnitionKeyStyle(item.uid)
                  : undefined
              }
              vehicleMotion={isDrivableVehicleSpec(spec.id) ? liveVehicleMotion[item.uid] : undefined}
              assembly={item.assembly}
              onSelectCustomize={
                placingSpecId
                  ? undefined
                  : () => useInteractiveAssetsStore.getState().selectAssetForCustomize(item.uid)
              }
              onPartInteract={
                placingSpecId
                  ? undefined
                  : (part) => togglePart(item.uid, part.nodeName, part.label)
              }
              onPartHover={
                placingSpecId
                  ? undefined
                  : (part) =>
                      setHoveredPrompt(
                        part
                          ? {
                              uid: item.uid,
                              nodeName: part.nodeName,
                              label: part.label,
                              assetName: spec.name,
                            }
                          : null
                      )
              }
            />
          </Suspense>
        );
      })}
      {wallBlend.cornerCaps.map((cap) => (
        <WallCornerSeamCap key={cap.key} position={cap.position} heightFt={cap.heightFt} />
      ))}
      {wallBlend.seamBridges.map((bridge) => (
        <WallSeamBridgeMesh
          key={bridge.key}
          position={bridge.position}
          rotationY={bridge.rotationY}
          heightFt={bridge.heightFt}
        />
      ))}
      {placingSpec && <InteractiveGhostController spec={placingSpec} />}
      {lightingPreset !== 'day' && !DOWNTOWN_ACTIVE && [0, 1, 2, 3, 4, 5].map((i) => <pointLight key={i} ref={(o) => { lampPool.current[i] = o; }} intensity={0} distance={18} decay={2} />)}
      <WorkshopParticles />
      <VehicleEffectsLayer />
    </group>
  );
};
