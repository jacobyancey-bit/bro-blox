import React, { Suspense, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { createPortal, useFrame, type ThreeEvent } from '@react-three/fiber';
import { finish, longSide, seedOf } from '../../engine/surfaceFinish';
import { useGLTF } from '@react-three/drei';
import type { AssetInteractionPart, InteractiveAssetSpec } from '../../data/assets/types';
import {
  getStructuralPartSpec,
  inferFinishChannel,
  type StructuralAssemblyState,
} from '../../data/assets/structuralTypes';
import { getFinishSwatch, type SwatchPatternId } from '../../data/assets/finishPalette';
import { getPatternTextures } from '../../engine/swatchPatternTextures';
import {
  createSoftBeamShaderMaterial,
  getHeadlightLensHaloTexture,
  getVehicleLedSymbolSpec,
  getVehicleLedSymbolTexture,
  type VehicleLedSymbolId,
} from '../../engine/vehicleLedSymbols';
import {
  interactivePointerGuard,
  liveAssetGroups,
  liveVehicleMotion,
  type VehicleIgnitionKeyStyle,
} from '../../store/useInteractiveAssetsStore';
import { VehicleCockpitSystems } from './VehicleCockpitSystems';

export interface InteractiveAssetModelProps {
  /** Optional placed asset UID so vehicles & cargo can be moved synchronously via liveAssetGroups without React jitter */
  assetUid?: string;
  spec: InteractiveAssetSpec;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: [number, number, number];
  /** Map of part nodeName -> open/active boolean (e.g. { Door_Leaf: true, Drawer_01: false }) */
  partStates?: Readonly<Record<string, boolean>>;
  /** Optional dimmer multiplier (0.25..1.25) applied to Lamp_Bulb_Emissive* nodes */
  dimmerLevel?: number;
  /** Optional glowing LED headlight symbol pattern for vehicles */
  ledSymbol?: VehicleLedSymbolId;
  /** Interior cab dome light state (single center overhead ceiling lamp) */
  cabLightOn?: boolean;
  /** Driver seatbelt buckled state (renders animated 3D diagonal strap & latch) */
  seatbeltOn?: boolean;
  /** Accessory lights toggle (roof/grille accents) */
  accessoryLightsOn?: boolean;
  /** Truck bed work light (low-glare illumination inside the truck bed) */
  bedLightOn?: boolean;
  /** Whether the car radio is tuned to an active station */
  radioOn?: boolean;
  /** Selected FM radio station index (0 = Off) */
  radioStationIndex?: number;
  /** Selected ignition key & keychain style */
  ignitionKeyStyle?: VehicleIgnitionKeyStyle;
  /** Dash, radio & accessory light brightness multiplier (0.15..1.5) */
  dashBrightness?: number;
  /** Whether the player is currently driving this vehicle */
  isDriven?: boolean;
  /** Called when the player clicks the physical dome light switch inside the cab */
  onToggleCabLight?: () => void;
  /** Called when the player clicks the center-dash car radio */
  onCycleRadio?: () => void;
  /** Called when the player clicks the physical ignition key in the steering column */
  onCycleKeyStyle?: () => void;
  /** Optional live driving motion & spring suspension for vehicles */
  vehicleMotion?: {
    wheelSpinRad: number;
    steerAngleRad: number;
    pitchRad?: number;
    rollRad?: number;
    heaveFt?: number;
    tireSquashY?: number;
  };
  /** Phase A Structural Assembly: per-socket child parts + per-channel PBR finishes */
  assembly?: StructuralAssemblyState;
  /** Called when the player clicks an interactive sub-mesh */
  onPartInteract?: (part: AssetInteractionPart) => void;
  /** Called when the player hovers or leaves an interactive sub-mesh */
  onPartHover?: (part: AssetInteractionPart | null) => void;
  /** Called on Shift+Click to open the Structural Layer Customizer for this placed piece */
  onSelectCustomize?: () => void;
}

interface BoundPart {
  part: AssetInteractionPart;
  object: THREE.Object3D;
  restPos: THREE.Vector3;
  restRot: THREE.Euler;
  progress: number;
}

/**
 * Swaps procedural swatch textures (wallpaper, siding, fluted/seeded glass, art prints) onto a
 * material, remembering its original maps so a plain swatch restores them.
 */
function applySwatchPattern(
  mat: THREE.MeshStandardMaterial,
  pattern: SwatchPatternId | undefined
) {
  const ud = mat.userData as {
    hbPatternSaved?: boolean;
    hbOrigMap?: THREE.Texture | null;
    hbOrigNormal?: THREE.Texture | null;
  };
  if (!ud.hbPatternSaved) {
    if (!pattern) return;
    ud.hbPatternSaved = true;
    ud.hbOrigMap = mat.map;
    ud.hbOrigNormal = mat.normalMap;
  }
  if (!pattern) {
    mat.map = ud.hbOrigMap ?? null;
    mat.normalMap = ud.hbOrigNormal ?? null;
    return;
  }
  const tex = getPatternTextures(pattern);
  mat.map = tex.map ?? ud.hbOrigMap ?? null;
  mat.normalMap = tex.normalMap ?? ud.hbOrigNormal ?? null;
}

/** Applies per-channel PBR finish swatches to a cloned scene's mesh materials. */
function applyAssemblyFinishes(
  root: THREE.Object3D,
  finishes?: StructuralAssemblyState['finishes'],
  forcedChannel?: ReturnType<typeof inferFinishChannel>
) {
  if (!finishes) return;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      const mat = m as THREE.MeshStandardMaterial | undefined;
      if (!mat || !('color' in mat)) continue;
      const channel = forcedChannel ?? inferFinishChannel(mesh.name, mat.name ?? '');
      if (channel === 'locked') continue;
      const swatch = getFinishSwatch(finishes[channel]);
      if (!swatch) continue;
      mat.color.set(swatch.color);
      mat.roughness = swatch.roughness;
      mat.metalness = swatch.metalness;
      if (swatch.opacity !== undefined) {
        mat.transparent = swatch.opacity < 1;
        mat.opacity = swatch.opacity;
        // Keep glass from hiding what sits behind it in the depth buffer
        mat.depthWrite = swatch.opacity >= 1;
      }
      applySwatchPattern(mat, swatch.pattern);
      mat.needsUpdate = true;
    }
  });
}

const CHILD_HINGE_SPECS: Readonly<Record<string, { axis: 'x' | 'y' | 'z'; openValue: number }>> = {
  Door_Leaf_Driver: { axis: 'y', openValue: -1.15 },
  Door_Leaf_Passenger: { axis: 'y', openValue: 1.15 },
  Door_Leaf_Rear_L: { axis: 'y', openValue: -1.15 },
  Door_Leaf_Rear_R: { axis: 'y', openValue: 1.15 },
  Door_Leaf_Tailgate: { axis: 'x', openValue: 1.57 },
  Lid_Hinge_Liftgate: { axis: 'x', openValue: -1.45 },
  Lid_Hinge_Armrest: { axis: 'x', openValue: -1.35 },
  Lid_Hinge_Toolbox: { axis: 'x', openValue: -1.35 },
  Lid_Hinge_Glovebox: { axis: 'x', openValue: 1.15 },
  Lid_Hinge_Visor_L: { axis: 'x', openValue: 1.35 },
  Lid_Hinge_Visor_R: { axis: 'x', openValue: 1.35 },
  'Lid_Hinge_Pod_-1': { axis: 'x', openValue: -0.78 },
  Lid_Hinge_Pod_1: { axis: 'x', openValue: -0.78 },
};

/** Recursively mounts a child structural .glb part inside a named Socket_* node (inheriting parent hinge/slide). */
const StructuralSocketChild: React.FC<{
  assetUid?: string;
  targetSocket: THREE.Object3D;
  socketName: string;
  modelUrl: string;
  finishChannel: ReturnType<typeof inferFinishChannel>;
  allSlots?: Record<string, string | null>;
  finishes?: StructuralAssemblyState['finishes'];
  partStates?: Readonly<Record<string, boolean>>;
  lightOn?: boolean;
  dimmerLevel?: number;
  ledSymbol?: VehicleLedSymbolId;
  depth?: number;
}> = ({
  assetUid,
  targetSocket,
  socketName,
  modelUrl,
  finishChannel,
  allSlots,
  finishes,
  partStates,
  lightOn,
  dimmerLevel = 1,
  ledSymbol,
  depth = 0,
}) => {
  const gltf = useGLTF(modelUrl);
  const childHingesRef = useRef<
    { nodeName: string; object: THREE.Object3D; restRot: THREE.Euler; axis: 'x' | 'y' | 'z'; openValue: number; progress: number }[]
  >([]);
  const steerWheelRef = useRef<{ object: THREE.Object3D; restRot: THREE.Euler } | null>(null);
  // 2nd-order damped spring-pendulum physics state for vehicle antennas (stiffness scales with antenna thickness!)
  const antennaPhysRef = useRef({
    angX: 0,
    angZ: 0,
    velX: 0,
    velZ: 0,
    prevSpeed: 0,
  });
  const childScene = useMemo(() => {
    const clone = gltf.scene.clone(true);
    clone.traverse((obj) => {
      if (obj.name.startsWith('Collider_')) {
        obj.visible = false;
        return;
      }
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map((m) => m.clone());
        } else if (mesh.material) {
          mesh.material = finish(mesh.material.clone() as THREE.MeshStandardMaterial, longSide(mesh.geometry), seedOf(mesh.name));
        }
      }
    });
    return clone;
  }, [gltf.scene]);

  useEffect(() => {
    const bound: typeof childHingesRef.current = [];
    for (const [nodeName, cfg] of Object.entries(CHILD_HINGE_SPECS)) {
      const obj = childScene.getObjectByName(nodeName);
      if (!obj) continue;
      bound.push({
        nodeName,
        object: obj,
        restRot: obj.rotation.clone(),
        axis: cfg.axis,
        openValue: cfg.openValue,
        progress: partStates?.[nodeName] ? 1 : 0,
      });
    }
    childHingesRef.current = bound;
    const sw = childScene.getObjectByName('Steering_Wheel_Pivot');
    steerWheelRef.current = sw ? { object: sw, restRot: sw.rotation.clone() } : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [childScene]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const k = Math.min(1, dt * 11);
    for (const h of childHingesRef.current) {
      const target = partStates?.[h.nodeName] ? 1 : 0;
      h.progress += (target - h.progress) * k;
      const val = h.openValue * h.progress;
      h.object.rotation.copy(h.restRot);
      if (h.axis === 'x') h.object.rotation.x += val;
      else if (h.axis === 'y') h.object.rotation.y += val;
      else h.object.rotation.z += val;
    }
    const motion = assetUid ? liveVehicleMotion[assetUid] : undefined;
    if (motion && steerWheelRef.current) {
      // Steering_Wheel_Pivot sits inside tilted Steering_Column_Mount (112° rake, bottom closer to driver).
      // Negative rotation around local +Y (pointing forward) turns the TOP of the wheel LEFT when steerAngleRad > 0!
      const swObj = steerWheelRef.current.object;
      swObj.rotation.set(
        steerWheelRef.current.restRot.x,
        steerWheelRef.current.restRot.y - motion.steerAngleRad * 3.5,
        steerWheelRef.current.restRot.z
      );
    }
    if (socketName.startsWith('Socket_Wheel_')) {
      const isFront = socketName === 'Socket_Wheel_FL' || socketName === 'Socket_Wheel_FR';
      // Keep every wheel strictly circular and planted on the road while the sprung body above
      // squats on launch, dives on braking, and leans outward from centripetal cornering force!
      childScene.scale.set(1, 1, 1);
      targetSocket.scale.set(1, 1, 1);
      if (motion) {
        const bRoll = motion.bodyRollRad ?? 0;
        const bPitch = motion.bodyPitchRad ?? 0;
        const heave = motion.heaveFt ?? 0;
        // Compensate wheel vertical travel & camber so tires stay planted flat on the pavement
        // while the chassis/cab/bed leans & compresses independently over the suspension struts
        const wheelYComp =
          -(targetSocket.position.x * Math.sin(bRoll) - targetSocket.position.z * Math.sin(bPitch)) - heave;
        childScene.position.set(0, Math.max(-0.42, Math.min(0.42, wheelYComp)), 0);
        childScene.rotation.order = 'ZYX';
        childScene.rotation.z = -bRoll;
        childScene.rotation.y = isFront ? motion.steerAngleRad : 0;
        childScene.rotation.x = motion.wheelSpinRad;
      } else {
        childScene.position.set(0, 0, 0);
      }
    }
    // Thickness-dependent damped spring-pendulum physics for vehicle antennas!
    if (socketName === 'Socket_Antenna' || modelUrl.includes('antenna')) {
      const p = antennaPhysRef.current;
      // Thin whip = soft, wide flex; Medium CB coil = balanced spring; Thick stubby = stiff micro-vibration
      const isThin = modelUrl.includes('whip_thin');
      const isThick = modelUrl.includes('stubby_thick');
      const stiffness = isThin ? 18 : isThick ? 140 : 42;
      const damping = isThin ? 1.55 : isThick ? 6.8 : 2.85;
      const flexGain = isThin ? 1.45 : isThick ? 0.22 : 0.85;
      const maxAng = isThin ? 0.58 : isThick ? 0.095 : 0.34;

      const speed = motion?.speedFtS ?? 0;
      const steer = motion?.steerAngleRad ?? 0;
      const accel = dt > 0.001 ? THREE.MathUtils.clamp((speed - p.prevSpeed) / dt, -35, 35) : 0;
      p.prevSpeed = speed;

      // Target lean: forward accel bends antenna backward (-X), wind drag bends back with speed^2, cornering bends outward
      const windBend = -Math.sign(speed) * Math.min(0.45, (speed * speed) * 0.00055);
      const accelBend = -accel * 0.014;
      const targetX = THREE.MathUtils.clamp((windBend + accelBend) * flexGain, -maxAng, maxAng);
      const lateralG = speed * steer * 0.022;
      const targetZ = THREE.MathUtils.clamp(-lateralG * flexGain, -maxAng, maxAng);

      // Spring-damper integration
      const fx = (targetX - p.angX) * stiffness - p.velX * damping;
      const fz = (targetZ - p.angZ) * stiffness - p.velZ * damping;
      p.velX += fx * dt;
      p.velZ += fz * dt;
      p.angX = THREE.MathUtils.clamp(p.angX + p.velX * dt, -maxAng * 1.25, maxAng * 1.25);
      p.angZ = THREE.MathUtils.clamp(p.angZ + p.velZ * dt, -maxAng * 1.25, maxAng * 1.25);
      childScene.rotation.set(p.angX, 0, p.angZ);
    } else if (socketName === 'Socket_Cab' && motion) {
      // Gentle upper-cab inertia so the roof subtly reacts to cornering & launch without feeling aggressive
      childScene.rotation.z = (motion.bodyRollRad ?? 0) * 0.12;
      childScene.rotation.x = (motion.bodyPitchRad ?? 0) * 0.10;
    }
  });

  useEffect(() => {
    applyAssemblyFinishes(childScene, finishes, finishChannel);
  }, [childScene, finishes, finishChannel]);

  // Apply live switch/dimmer brightness & glowing LED symbol texture to Lamp_Bulb_Emissive* meshes
  useEffect(() => {
    if (lightOn === undefined && !ledSymbol) return;
    const symId = ledSymbol ?? 'solid';
    const symSpec = getVehicleLedSymbolSpec(symId);
    const symTex = ledSymbol ? getVehicleLedSymbolTexture(symId) : null;
    childScene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.name.includes('Lamp_Bulb_Emissive')) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const mat = m as THREE.MeshStandardMaterial | undefined;
        if (!mat || !('emissiveIntensity' in mat)) continue;
        if (symTex) {
          mat.map = symTex;
          mat.emissiveMap = symTex;
        }
        if (lightOn) {
          mat.emissive.set(symSpec.glowColor);
          mat.emissiveIntensity = 3.2 * dimmerLevel;
        } else {
          mat.emissiveIntensity = 0;
        }
        mat.needsUpdate = true;
      }
    });
  }, [childScene, lightOn, dimmerLevel, ledSymbol]);

  // Nested sockets inside this child part (e.g. Socket_Glass and Socket_Hardware inside a Door!)
  const nestedMounts = useMemo(() => {
    if (!allSlots || depth >= 2) return [];
    const out: {
      key: string;
      socketName: string;
      target: THREE.Object3D;
      modelUrl: string;
      finishChannel: ReturnType<typeof inferFinishChannel>;
    }[] = [];
    for (const [sName, partId] of Object.entries(allSlots)) {
      if (!partId) continue;
      const pSpec = getStructuralPartSpec(partId);
      if (!pSpec?.modelUrl) continue;
      const node = childScene.getObjectByName(sName);
      if (!node) continue;
      out.push({
        key: `${sName}:${partId}`,
        socketName: sName,
        target: node,
        modelUrl: pSpec.modelUrl,
        finishChannel: pSpec.finishChannel,
      });
    }
    return out;
  }, [childScene, allSlots, depth]);

  return createPortal(
    <>
      <primitive object={childScene} />
      {nestedMounts.map((m) => (
        <Suspense key={m.key} fallback={null}>
          <StructuralSocketChild
            assetUid={assetUid}
            targetSocket={m.target}
            socketName={m.socketName}
            modelUrl={m.modelUrl}
            finishChannel={m.finishChannel}
            allSlots={allSlots}
            finishes={finishes}
            partStates={partStates}
            lightOn={lightOn}
            dimmerLevel={dimmerLevel}
            depth={depth + 1}
          />
        </Suspense>
      ))}
    </>,
    targetSocket
  );
};

/**
 * Loads an exported Blender .glb asset, hides any `Collider_*` helper meshes,
 * applies Phase A structural finishes & socketed child parts,
 * and smoothly animates named interactive sub-meshes around their real physical pivots.
 */
export const InteractiveAssetModel: React.FC<InteractiveAssetModelProps> = ({
  assetUid,
  spec,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = [1, 1, 1],
  partStates,
  dimmerLevel = 1,
  ledSymbol,
  cabLightOn = false,
  seatbeltOn = false,
  accessoryLightsOn = false,
  bedLightOn = false,
  radioOn = false,
  radioStationIndex = 0,
  ignitionKeyStyle = 'classic_brass',
  dashBrightness = 1.0,
  isDriven = false,
  onToggleCabLight,
  onCycleRadio,
  onCycleKeyStyle,
  vehicleMotion,
  assembly,
  onPartInteract,
  onPartHover,
  onSelectCustomize,
}) => {
  const gltf = useGLTF(spec.modelUrl);
  const boundPartsRef = useRef<BoundPart[]>([]);

  const clonedScene = useMemo(() => {
    const clone = gltf.scene.clone(true);
    clone.traverse((obj) => {
      if (obj.name.startsWith('Collider_')) {
        obj.visible = false;
        return;
      }
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        // Clone materials per mesh so toggling one burner/lamp emissive never affects sibling meshes
        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map((m) => m.clone());
        } else if (mesh.material) {
          mesh.material = finish(mesh.material.clone() as THREE.MeshStandardMaterial, longSide(mesh.geometry), seedOf(mesh.name));
        }
      }
    });
    return clone;
  }, [gltf.scene]);

  useEffect(() => {
    applyAssemblyFinishes(clonedScene, assembly?.finishes);
  }, [clonedScene, assembly?.finishes]);

  const socketMounts = useMemo(() => {
    if (!assembly?.slots) return [];
    const mounts: {
      key: string;
      socketName: string;
      target: THREE.Object3D;
      modelUrl: string;
      finishChannel: ReturnType<typeof inferFinishChannel>;
    }[] = [];
    for (const [socketName, partId] of Object.entries(assembly.slots)) {
      if (!partId) continue;
      const partSpec = getStructuralPartSpec(partId);
      if (!partSpec?.modelUrl) continue;
      const target =
        clonedScene.getObjectByName(socketName) ??
        (socketName === 'Socket_Strings'
          ? clonedScene.getObjectByName('Socket_Bridge') ?? clonedScene
          : undefined);
      if (!target) continue;
      mounts.push({
        key: `${socketName}:${partId}`,
        socketName,
        target,
        modelUrl: partSpec.modelUrl,
        finishChannel: partSpec.finishChannel,
      });
    }
    return mounts;
  }, [clonedScene, assembly?.slots]);

  useEffect(() => {
    const bound: BoundPart[] = [];
    for (const part of spec.parts) {
      const obj = clonedScene.getObjectByName(part.nodeName);
      if (!obj) continue;
      bound.push({
        part,
        object: obj,
        restPos: obj.position.clone(),
        restRot: obj.rotation.clone(),
        progress: partStates?.[part.nodeName] ? 1 : 0,
      });
    }
    boundPartsRef.current = bound;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clonedScene, spec.parts]);

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.05);
    const k = Math.min(1, dt * 12);
    for (const entry of boundPartsRef.current) {
      const target = partStates?.[entry.part.nodeName] ? 1 : 0;
      entry.progress += (target - entry.progress) * k;
      const val = (entry.part.openValue ?? 0) * entry.progress;
      const axis = entry.part.axis ?? 'y';

      if (entry.part.motion === 'hinge' || entry.part.motion === 'toggle') {
        entry.object.rotation.copy(entry.restRot);
        if (axis === 'x') entry.object.rotation.x += val;
        else if (axis === 'y') entry.object.rotation.y += val;
        else entry.object.rotation.z += val;
      } else if (entry.part.motion === 'slide') {
        entry.object.position.copy(entry.restPos);
        if (axis === 'x') entry.object.position.x += val;
        else if (axis === 'y') entry.object.position.y += val;
        else entry.object.position.z += val;
      } else if (entry.part.motion === 'emissive') {
        const mesh = entry.object as THREE.Mesh;
        const mat = mesh.material as THREE.MeshStandardMaterial | undefined;
        if (mat && 'emissiveIntensity' in mat) {
          mat.emissiveIntensity = (entry.part.emissiveOnIntensity ?? 1.4) * entry.progress * dimmerLevel;
        }
      } else if (entry.part.motion === 'visibility') {
        entry.object.visible = !partStates?.[entry.part.nodeName];
      }
    }
    // Apply silky suspension roll/pitch & live brake/reverse/turn-signal lamps directly from liveVehicleMotion
    const motion = assetUid ? liveVehicleMotion[assetUid] : undefined;
    if (motion) {
      clonedScene.position.y = motion.heaveFt ?? 0;
      clonedScene.rotation.x = motion.pitchRad ?? 0;
      clonedScene.rotation.z = motion.rollRad ?? 0;

      const blinkOn = Math.sin(clock.elapsedTime * 13) > 0;
      const setLamp = (name: string, colorHex: number, intensity: number) => {
        const m = clonedScene.getObjectByName(name) as THREE.Mesh | undefined;
        const mat = m?.material as THREE.MeshStandardMaterial | undefined;
        if (!mat || !('emissiveIntensity' in mat)) return;
        mat.emissive.setHex(colorHex);
        mat.emissiveIntensity = intensity;
      };
      const brakeGlow = motion.braking ? 3.4 : partStates?.Lamp_Bulb_Emissive ? 0.55 : 0.08;
      setLamp('Lamp_Brake_L', 0xff1818, brakeGlow);
      setLamp('Lamp_Brake_R', 0xff1818, brakeGlow);
      setLamp('Lamp_Reverse_L', 0xf8fafc, motion.reversing ? 3.2 : 0);
      setLamp('Lamp_Reverse_R', 0xf8fafc, motion.reversing ? 3.2 : 0);
      setLamp('Lamp_Turn_L', 0xffaa00, motion.turnSignal === 1 && blinkOn ? 3.5 : 0);
      setLamp('Lamp_Turn_R', 0xffaa00, motion.turnSignal === -1 && blinkOn ? 3.5 : 0);
    }
  });

  const resolvePart = (target: THREE.Object3D): AssetInteractionPart | null => {
    if (spec.parts.length === 0) return null;
    let cur: THREE.Object3D | null = target;
    while (cur && cur !== clonedScene) {
      const match = spec.parts.find((p) => p.nodeName === cur!.name);
      if (match) return match;
      cur = cur.parent;
    }
    return spec.parts.length === 1 ? spec.parts[0] : null;
  };

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return;
    const part = resolvePart(e.object);
    if (!part) return;
    // Claim this pointer press before the tile-placement handler runs so no floor tile is dropped underneath
    interactivePointerGuard.claimedUntil = performance.now() + 120;
    e.stopPropagation();
  };

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.shiftKey && onSelectCustomize) {
      interactivePointerGuard.claimedUntil = performance.now() + 180;
      e.stopPropagation();
      onSelectCustomize();
      return;
    }
    if (onCycleRadio && e.object.name && (e.object.name.includes('Radio') || e.object.name.includes('Infotainment'))) {
      interactivePointerGuard.claimedUntil = performance.now() + 120;
      e.stopPropagation();
      onCycleRadio();
      return;
    }
    if (!onPartInteract) return;
    const part = resolvePart(e.object);
    if (!part) return;
    // Rear passenger doors only open when a user gets into/out of that specific door (not random clicks)
    if (part.nodeName === 'Door_Leaf_Rear_L' || part.nodeName === 'Door_Leaf_Rear_R') return;
    interactivePointerGuard.claimedUntil = performance.now() + 120;
    e.stopPropagation();
    onPartInteract(part);
  };

  const handlePointerOver = (e: ThreeEvent<PointerEvent>) => {
    const part = resolvePart(e.object);
    if (!part) return;
    e.stopPropagation();
    onPartHover?.(part);
  };

  const handlePointerOut = () => {
    onPartHover?.(null);
  };

  const rootGroupRef = useRef<THREE.Group>(null);
  useEffect(() => {
    if (!assetUid) return;
    liveAssetGroups[assetUid] = rootGroupRef.current;
    return () => {
      if (liveAssetGroups[assetUid] === rootGroupRef.current) {
        delete liveAssetGroups[assetUid];
      }
    };
  }, [assetUid]);

  const isVehicleChassis = spec.id.startsWith('base_chassis_');
  const isVehicleWithHeadlights =
    isVehicleChassis && Boolean(partStates?.Lamp_Bulb_Emissive);
  const cabCenterZ = spec.id === 'base_chassis_van' ? 3.55 : spec.id === 'base_chassis_car_sedan' ? 0.15 : 1.95;
  const cabCeilingY = spec.id === 'base_chassis_van' ? 5.42 : spec.id === 'base_chassis_car_sedan' ? 4.95 : 5.52;
  const beltSeatY = spec.id === 'base_chassis_van' ? 2.55 : spec.id === 'base_chassis_car_sedan' ? 2.15 : 2.65;
  const seatbeltGroupRef = useRef<THREE.Group>(null);
  const seatbeltProgressRef = useRef(seatbeltOn ? 1 : 0);

  useFrame((_, delta) => {
    if (!seatbeltGroupRef.current) return;
    const target = seatbeltOn ? 1 : 0;
    seatbeltProgressRef.current += (target - seatbeltProgressRef.current) * Math.min(1, delta * 8);
    const p = seatbeltProgressRef.current;
    // Smoothly sweep the diagonal seatbelt strap across the driver's chest on buckle, retract to left pillar on unbuckle
    seatbeltGroupRef.current.visible = p > 0.02;
    seatbeltGroupRef.current.scale.set(0.15 + p * 0.85, 0.25 + p * 0.75, 1);
  });
  const spotLRef = useRef<THREE.SpotLight>(null);
  const spotRRef = useRef<THREE.SpotLight>(null);
  // Aim left & right spotlights slightly inward so their beam centers hit the road right at 25 ft ahead
  const headlightTargetL = useMemo(() => {
    const o = new THREE.Object3D();
    o.position.set(0.35, 0.0, 25);
    return o;
  }, []);
  const headlightTargetR = useMemo(() => {
    const o = new THREE.Object3D();
    o.position.set(-0.35, 0.0, 25);
    return o;
  }, []);
  useEffect(() => {
    if (!isVehicleWithHeadlights) return;
    if (spotLRef.current) spotLRef.current.target = headlightTargetL;
    if (spotRRef.current) spotRRef.current.target = headlightTargetR;
  }, [isVehicleWithHeadlights, headlightTargetL, headlightTargetR]);

  const headlightBeamColor = getVehicleLedSymbolSpec(ledSymbol).glowColor;
  const lensSymbolTex = useMemo(
    () => (isVehicleWithHeadlights ? getVehicleLedSymbolTexture(ledSymbol ?? 'solid') : null),
    [isVehicleWithHeadlights, ledSymbol]
  );
  const lensHaloTex = useMemo(
    () => (isVehicleWithHeadlights ? getHeadlightLensHaloTexture(headlightBeamColor) : null),
    [isVehicleWithHeadlights, headlightBeamColor]
  );
  // Headlight physical mounting coordinates per chassis (recessed flush inside front fascia pockets)
  const lampMountZ = spec.id === 'base_chassis_van' ? 8.95 : spec.id === 'base_chassis_car_sedan' ? 6.95 : 7.56;
  const lampMountY = spec.id === 'base_chassis_van' ? 2.55 : spec.id === 'base_chassis_car_sedan' ? 2.08 : 2.98;
  const lampMountX = spec.id === 'base_chassis_car_sedan' ? 1.92 : 2.26;
  const hasTruckBed =
    spec.id === 'base_chassis_truck' ||
    Boolean(assembly?.slots?.Socket_Bed && assembly.slots.Socket_Bed.includes('bed'));
  // decay=0 (game flashlight falloff) + cleanly ahead of bumper (Z=8.8, no self-shadowing)
  // so walls, floors, guitars & props illuminate brightly wherever the beams point!
  const beamIntensity = 6.5 * dimmerLevel;
  const softBeamMat = useMemo(
    () => createSoftBeamShaderMaterial(headlightBeamColor, Math.min(0.28, 0.16 * dimmerLevel)),
    [headlightBeamColor, dimmerLevel]
  );
  useEffect(() => () => softBeamMat.dispose(), [softBeamMat]);

  return (
    <group
      ref={rootGroupRef}
      position={position}
      rotation={rotation}
      scale={scale}
      onPointerDown={handlePointerDown}
      onClick={handleClick}
      onPointerOver={handlePointerOver}
      onPointerOut={handlePointerOut}
    >
      <primitive object={clonedScene} />
      {/* All vehicle lights, dome lamp, bed light, accessory markers & seatbelt are portaled DIRECTLY
          into clonedScene so they pitch, roll, and heave 100% locked to the truck with ZERO drift! */}
      {isVehicleChassis &&
        createPortal(
          <>
            <group position={[0, cabCeilingY, cabCenterZ]}>
            {/* Overhead dome fixture housing */}
            <mesh position={[0, 0.02, 0]} castShadow={false}>
              <boxGeometry args={[0.92, 0.08, 0.48]} />
              <meshStandardMaterial color="#2b2d30" roughness={0.55} />
            </mesh>
            {/* Glowing frosted center dome lens (single centered light source) */}
            <mesh position={[0, -0.04, 0]}>
              <boxGeometry args={[0.68, 0.06, 0.34]} />
              <meshStandardMaterial
                color={cabLightOn ? '#fff4d4' : '#cbd5e1'}
                emissive="#ffdf9e"
                emissiveIntensity={cabLightOn ? 3.2 : 0}
                roughness={0.25}
              />
            </mesh>
            {/* Physical clickable rocker switch right beside the dome lens */}
            <mesh
              position={[0.38, -0.05, 0]}
              rotation={[0, 0, cabLightOn ? 0.28 : -0.28]}
              onPointerDown={(e) => {
                if (e.button !== 0 || !onToggleCabLight) return;
                interactivePointerGuard.claimedUntil = performance.now() + 120;
                e.stopPropagation();
              }}
              onClick={(e) => {
                if (!onToggleCabLight) return;
                interactivePointerGuard.claimedUntil = performance.now() + 120;
                e.stopPropagation();
                onToggleCabLight();
              }}
            >
              <boxGeometry args={[0.14, 0.09, 0.16]} />
              <meshStandardMaterial
                color={cabLightOn ? '#f59e0b' : '#64748b'}
                emissive={cabLightOn ? '#f59e0b' : '#000000'}
                emissiveIntensity={cabLightOn ? 0.8 : 0}
                roughness={0.35}
                metalness={0.4}
              />
            </mesh>
            {/* Single warm downward interior light illuminating the dashboard, wheel, seats & avatar */}
            {cabLightOn && (
              <pointLight
                position={[0, -0.35, 0]}
                color="#ffe7b3"
                intensity={3.4}
                distance={10.5}
                decay={0}
              />
            )}
          </group>

          {/* Truck Bed Work Light (low-glare light mounted on cab rear header shining inside the truck bed) */}
          {hasTruckBed && bedLightOn && (
            <group position={[0, cabCeilingY - 0.12, -1.25]}>
              <mesh raycast={() => {}}>
                <boxGeometry args={[1.18, 0.12, 0.10]} />
                <meshBasicMaterial color="#fff6dc" toneMapped={false} />
              </mesh>
              <pointLight
                position={[0, -0.35, -1.85]}
                color="#fff1cc"
                intensity={3.6 * dashBrightness}
                distance={11}
                decay={0}
              />
            </group>
          )}

          {/* Accessory Lights (amber grille marker LEDs + subtle roof accent strip, toggled via K) */}
          {accessoryLightsOn && (
            <group position={[0, lampMountY + 0.36, lampMountZ + 0.06]}>
              {([-0.75, 0, 0.75] as const).map((gx) => (
                <mesh key={gx} position={[gx, 0, 0]} raycast={() => {}}>
                  <sphereGeometry args={[0.09, 10, 8]} />
                  <meshBasicMaterial color="#ffb020" toneMapped={false} />
                </mesh>
              ))}
              <pointLight
                position={[0, 0.15, 0.8]}
                color="#ffbe44"
                intensity={2.2 * dashBrightness}
                distance={12}
                decay={1}
              />
            </group>
          )}

          {/* Subtle radio screen glow inside the dash when tuned to an FM station */}
          {radioOn && (
            <pointLight
              position={[0, beltSeatY + 1.35, cabCenterZ + 1.25]}
              color="#38bdf8"
              intensity={0.75 * dashBrightness}
              distance={4}
              decay={1}
            />
          )}

          {/* Live 3D Reflective Rearview & Side Mirrors + Live 3D Needle Gauges + Live 3D Car Radio + Custom Ignition Key */}
          <VehicleCockpitSystems
            assetUid={assetUid}
            vehicleScene={clonedScene}
            isDriven={isDriven}
            radioStationIndex={radioStationIndex}
            onCycleRadio={onCycleRadio}
            ignitionKeyStyle={ignitionKeyStyle}
            onCycleKeyStyle={onCycleKeyStyle}
            dashBrightness={dashBrightness}
          />

          {/* Animated 3D Driver Seatbelt (diagonal shoulder-to-hip webbing + chrome buckle latch) */}
          <group
            ref={seatbeltGroupRef}
            position={[1.3, beltSeatY + 0.85, cabCenterZ + 0.18]}
            visible={seatbeltOn}
          >
            {/* Diagonal shoulder webbing strap from left B-pillar (+X, up) to right hip latch (-X, down) */}
            <mesh rotation={[0.12, 0, -0.68]}>
              <boxGeometry args={[0.13, 1.85, 0.035]} />
              <meshStandardMaterial color="#1f2329" roughness={0.82} />
            </mesh>
            {/* Lap belt strap */}
            <mesh position={[0, -0.58, 0.08]} rotation={[0.08, 0, 0]}>
              <boxGeometry args={[1.18, 0.12, 0.035]} />
              <meshStandardMaterial color="#1f2329" roughness={0.82} />
            </mesh>
            {/* Metallic buckle latch + red release button at right hip */}
            <mesh position={[-0.58, -0.58, 0.1]}>
              <boxGeometry args={[0.16, 0.16, 0.07]} />
              <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.22} />
            </mesh>
            <mesh position={[-0.58, -0.52, 0.12]}>
              <boxGeometry args={[0.1, 0.06, 0.05]} />
              <meshStandardMaterial color="#dc2626" roughness={0.35} />
            </mesh>
          </group>
          </>,
          clonedScene
        )}
      {isVehicleWithHeadlights &&
        createPortal(
          <>
            <primitive object={headlightTargetL} />
          <primitive object={headlightTargetR} />
          {/* Physical lit LED headlight lenses + additive lens bloom halos directly on the front of the vehicle */}
          {([-1, 1] as const).map((side) => (
            <group key={side} position={[side * lampMountX, lampMountY, lampMountZ]}>
              {/* Bright self-lit LED housing face displaying the chosen LED symbol */}
              <mesh raycast={() => {}}>
                <planeGeometry args={[0.92, 0.56]} />
                <meshBasicMaterial
                  color={headlightBeamColor}
                  map={lensSymbolTex ?? undefined}
                  toneMapped={false}
                />
              </mesh>
              {/* Soft additive radial glare halo around each lit headlight */}
              {lensHaloTex && (
                <mesh position={[0, 0, 0.05]} raycast={() => {}}>
                  <planeGeometry args={[2.2 * (0.75 + dimmerLevel * 0.35), 1.65 * (0.75 + dimmerLevel * 0.35)]} />
                  <meshBasicMaterial
                    map={lensHaloTex}
                    transparent
                    opacity={Math.min(0.95, 0.55 + dimmerLevel * 0.32)}
                    blending={THREE.AdditiveBlending}
                    depthWrite={false}
                    toneMapped={false}
                  />
                </mesh>
              )}
            </group>
          ))}
          {/* Overlapping twin game-flashlight SpotLights (decay=0) illuminating all walls, floors & props ahead */}
          <spotLight
            ref={spotLRef}
            position={[2.0, 3.6, 8.8]}
            angle={0.82}
            penumbra={0.65}
            distance={75}
            decay={0}
            intensity={beamIntensity}
            color={headlightBeamColor}
          />
          <spotLight
            ref={spotRRef}
            position={[-2.0, 3.6, 8.8]}
            angle={0.82}
            penumbra={0.65}
            distance={75}
            decay={0}
            intensity={beamIntensity}
            color={headlightBeamColor}
          />
          {/* Wide center overlap road & object fill light (decay=0, fades smoothly with distance) */}
          <pointLight
            position={[0, 3.8, 16.5]}
            distance={42}
            decay={0}
            intensity={3.0 * dimmerLevel}
            color={headlightBeamColor}
          />
          {/* Horizontally wide, Fresnel-feathered volumetric beams: apex at headlight (Z=7.7, Y=2.6), center hitting road (Y=0) 25 ft ahead */}
          <mesh
            position={[1.35, 1.3, 20.2]}
            rotation={[-Math.PI / 2 + 0.104, 0.055, 0]}
            scale={[1.85, 1.0, 0.52]}
            material={softBeamMat}
            raycast={() => {}}
          >
            <coneGeometry args={[3.8, 25, 32, 1, true]} />
          </mesh>
          <mesh
            position={[-1.35, 1.3, 20.2]}
            rotation={[-Math.PI / 2 + 0.104, -0.055, 0]}
            scale={[1.85, 1.0, 0.52]}
            material={softBeamMat}
            raycast={() => {}}
          >
            <coneGeometry args={[3.8, 25, 32, 1, true]} />
          </mesh>
          </>,
          clonedScene
        )}
      {socketMounts.map((m) => (
        <Suspense key={m.key} fallback={null}>
          <StructuralSocketChild
            assetUid={assetUid}
            targetSocket={m.target}
            socketName={m.socketName}
            modelUrl={m.modelUrl}
            finishChannel={m.finishChannel}
            allSlots={assembly?.slots}
            finishes={assembly?.finishes}
            partStates={partStates}
            lightOn={partStates?.Lamp_Bulb_Emissive}
            dimmerLevel={dimmerLevel}
            ledSymbol={ledSymbol}
          />
        </Suspense>
      ))}
    </group>
  );
};

/** Translucent non-pickable ghost clone of any interactive .glb for live placement & drag previews. */
export const InteractiveAssetGhostMesh: React.FC<{
  spec: InteractiveAssetSpec;
  snapped: boolean;
  /** Red: the rules of this lot do not allow it here. */
  blocked?: boolean;
}> = ({ spec, snapped, blocked = false }) => {
  const gltf = useGLTF(spec.modelUrl);

  const ghostMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: blocked ? '#ef6a5b' : snapped ? '#34d399' : '#38bdf8',
        emissive: blocked ? '#b3261e' : snapped ? '#059669' : '#0284c7',
        emissiveIntensity: 0.45,
        transparent: true,
        opacity: 0.56,
        roughness: 0.5,
        depthWrite: false,
      }),
    [snapped, blocked]
  );

  useEffect(() => () => ghostMat.dispose(), [ghostMat]);

  const clonedScene = useMemo(() => {
    const clone = gltf.scene.clone(true);
    clone.traverse((obj) => {
      if (obj.name.startsWith('Collider_')) {
        obj.visible = false;
        return;
      }
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        mesh.raycast = () => {};
        mesh.material = ghostMat;
        mesh.renderOrder = 20;
      }
    });
    return clone;
  }, [gltf.scene, ghostMat]);

  return <primitive object={clonedScene} />;
};
