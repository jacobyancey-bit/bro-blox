import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { createPortal, useFrame, useThree } from '@react-three/fiber';
import {
  interactivePointerGuard,
  liveVehicleMotion,
} from '../../store/useInteractiveAssetsStore';
import {
  drawRadioFaceplate,
  getFuelDialTexture,
  getSpeedometerDialTexture,
  getTachometerDialTexture,
} from '../../engine/vehicleCockpitTextures';

export interface VehicleCockpitSystemsProps {
  assetUid?: string;
  /** The vehicle's cloned Three.js scene root so gauges & mirrors portal directly into physical Blender nodes */
  vehicleScene: THREE.Object3D;
  isDriven: boolean;
  radioStationIndex: number;
  onCycleRadio?: () => void;
}

interface BoundCockpitNodes {
  speedoMount: THREE.Object3D | null;
  tachMount: THREE.Object3D | null;
  fuelMount: THREE.Object3D | null;
  radioMount: THREE.Object3D | null;
  radioKnob: THREE.Object3D | null;
  rearviewMirror: THREE.Object3D | null;
  sideMirrorL: THREE.Object3D | null;
  sideMirrorR: THREE.Object3D | null;
}

/**
 * Real-time in-cab vehicle cockpit instrumentation & reflective mirrors,
 * COOKED DIRECTLY into the physical Blender nodes via createPortal so they inherit 100%
 * of chassis pitch/roll/heave, cab inertia, and door swings with zero drift or Z-fighting:
 * 1. Live WebGLRenderTarget rearview + left/right side-view mirrors embedded inside
 *    Mirror_Surface_Rearview, Mirror_Surface_Side_L, and Mirror_Surface_Side_R.
 * 2. Live 3D backlit Speedometer, Tachometer, and Fuel Gauge with moving 3D needles
 *    portaled into Mount_SpeedoFace, Mount_TachFace, and Mount_FuelFace.
 * 3. Live 3D DIN Car Radio LCD portaled into Mount_RadioFace with animated EQ bars.
 */
export const VehicleCockpitSystems: React.FC<VehicleCockpitSystemsProps> = ({
  assetUid,
  vehicleScene,
  isDriven,
  radioStationIndex,
  onCycleRadio,
}) => {
  const { gl, scene } = useThree();
  const [nodes, setNodes] = useState<BoundCockpitNodes>({
    speedoMount: null,
    tachMount: null,
    fuelMount: null,
    radioMount: null,
    radioKnob: null,
    rearviewMirror: null,
    sideMirrorL: null,
    sideMirrorR: null,
  });

  const mirrorPlaneCenterRef = useRef<THREE.Mesh>(null);
  const mirrorPlaneLeftRef = useRef<THREE.Mesh>(null);
  const mirrorPlaneRightRef = useRef<THREE.Mesh>(null);
  const speedoNeedleRef = useRef<THREE.Group>(null);
  const tachNeedleRef = useRef<THREE.Group>(null);
  const fuelNeedleRef = useRef<THREE.Group>(null);
  const lowFuelLedRef = useRef<THREE.MeshStandardMaterial>(null);
  const frameCounterRef = useRef(0);
  const lastScanRef = useRef(0);

  // Dial textures (cached globally)
  const speedoTex = useMemo(() => getSpeedometerDialTexture(), []);
  const tachTex = useMemo(() => getTachometerDialTexture(), []);
  const fuelTex = useMemo(() => getFuelDialTexture(), []);

  // Per-vehicle dynamic Car Radio CanvasTexture
  const radioCanvasData = useMemo(() => {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 112;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    drawRadioFaceplate(ctx, 0, 0);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return { canvas, ctx, tex };
  }, []);
  useEffect(() => () => radioCanvasData?.tex.dispose(), [radioCanvasData]);

  // 3 lightweight WebGLRenderTargets + virtual rear-facing cameras for live reflective mirrors
  const mirrorRig = useMemo(() => {
    const makeRt = (w: number, h: number) => {
      const rt = new THREE.WebGLRenderTarget(w, h, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: true,
      });
      rt.texture.colorSpace = THREE.SRGBColorSpace;
      // Flip horizontally so left/right matches a real automotive mirror
      rt.texture.wrapS = THREE.RepeatWrapping;
      rt.texture.repeat.set(-1, 1);
      rt.texture.offset.set(1, 0);
      return rt;
    };
    return {
      centerRt: makeRt(256, 96),
      leftRt: makeRt(160, 128),
      rightRt: makeRt(160, 128),
      camCenter: new THREE.PerspectiveCamera(48, 256 / 96, 0.4, 140),
      camLeft: new THREE.PerspectiveCamera(44, 160 / 128, 0.35, 120),
      camRight: new THREE.PerspectiveCamera(44, 160 / 128, 0.35, 120),
      tmpPos: new THREE.Vector3(),
      tmpLook: new THREE.Vector3(),
      tmpQuat: new THREE.Quaternion(),
      tmpBack: new THREE.Vector3(),
    };
  }, []);

  useEffect(() => {
    return () => {
      mirrorRig.centerRt.dispose();
      mirrorRig.leftRt.dispose();
      mirrorRig.rightRt.dispose();
    };
  }, [mirrorRig]);

  useFrame(({ clock }) => {
    frameCounterRef.current += 1;

    // Discover async-mounted interior & cab Blender nodes (re-checks every ~0.5s until all are bound)
    const now = clock.elapsedTime;
    if (
      (!nodes.speedoMount || !nodes.rearviewMirror || !nodes.sideMirrorL) &&
      now - lastScanRef.current > 0.35
    ) {
      lastScanRef.current = now;
      const found: BoundCockpitNodes = {
        speedoMount: vehicleScene.getObjectByName('Mount_SpeedoFace') ?? null,
        tachMount: vehicleScene.getObjectByName('Mount_TachFace') ?? null,
        fuelMount: vehicleScene.getObjectByName('Mount_FuelFace') ?? null,
        radioMount: vehicleScene.getObjectByName('Mount_RadioFace') ?? null,
        radioKnob: vehicleScene.getObjectByName('Hardware_RadioKnob_L') ?? null,
        rearviewMirror: vehicleScene.getObjectByName('Mirror_Surface_Rearview') ?? null,
        sideMirrorL: vehicleScene.getObjectByName('Mirror_Surface_Side_L') ?? null,
        sideMirrorR: vehicleScene.getObjectByName('Mirror_Surface_Side_R') ?? null,
      };
      if (
        found.speedoMount !== nodes.speedoMount ||
        found.rearviewMirror !== nodes.rearviewMirror ||
        found.sideMirrorL !== nodes.sideMirrorL ||
        found.sideMirrorR !== nodes.sideMirrorR ||
        found.radioMount !== nodes.radioMount
      ) {
        setNodes(found);
      }
    }

    const motion = assetUid ? liveVehicleMotion[assetUid] : undefined;

    // 1. Update 3D Dashboard Gauge Needles (60fps, zero React re-renders)
    const mph = motion ? (motion.mph ?? Math.abs(motion.speedFtS) * 0.6818) : 0;
    const rpm = motion ? (motion.rpm ?? 800) : 0;
    const fuelPct = motion ? (motion.fuelPct ?? 100) : 100;

    if (speedoNeedleRef.current) {
      const sFrac = Math.max(0, Math.min(1, mph / 60));
      speedoNeedleRef.current.rotation.z = THREE.MathUtils.degToRad(130 - sFrac * 260);
    }
    if (tachNeedleRef.current) {
      const rFrac = Math.max(0, Math.min(1, rpm / 7000));
      tachNeedleRef.current.rotation.z = THREE.MathUtils.degToRad(130 - rFrac * 260);
    }
    if (fuelNeedleRef.current) {
      const fFrac = Math.max(0, Math.min(1, fuelPct / 100));
      fuelNeedleRef.current.rotation.z = THREE.MathUtils.degToRad(120 - fFrac * 240);
    }
    if (lowFuelLedRef.current) {
      const low = fuelPct <= 18;
      const pulse = low && Math.sin(clock.elapsedTime * 8) > 0;
      lowFuelLedRef.current.emissiveIntensity = pulse ? 3.5 : 0.05;
    }

    // 2. Update 3D Car Radio LCD equalizer bars & physical Blender tuning knob rotation
    if (nodes.radioKnob) {
      nodes.radioKnob.rotation.y = -radioStationIndex * 0.65;
    }
    if (radioCanvasData && (isDriven ? frameCounterRef.current % 6 === 0 : frameCounterRef.current % 30 === 0)) {
      drawRadioFaceplate(radioCanvasData.ctx, radioStationIndex, clock.elapsedTime);
      radioCanvasData.tex.needsUpdate = true;
    }

    // 3. Live Reflective Mirror Passes (anchored directly to each physical mirror mesh's world matrix!)
    if (!isDriven) return;
    const slot = frameCounterRef.current % 3;

    const renderMirrorFromNode = (
      mirrorNode: THREE.Object3D | null,
      rt: THREE.WebGLRenderTarget,
      cam: THREE.PerspectiveCamera,
      yawOutwardRad: number,
      backOffset: number
    ) => {
      if (!mirrorNode) return;
      mirrorNode.updateWorldMatrix(true, false);
      mirrorNode.getWorldPosition(mirrorRig.tmpPos);
      mirrorNode.getWorldQuaternion(mirrorRig.tmpQuat);
      // Mirror glass faces -Z in local vehicle space (toward driver / backward)
      mirrorRig.tmpBack.set(Math.sin(yawOutwardRad), -0.04, -Math.cos(yawOutwardRad)).applyQuaternion(mirrorRig.tmpQuat);
      cam.position.copy(mirrorRig.tmpPos).addScaledVector(mirrorRig.tmpBack, backOffset);
      mirrorRig.tmpLook.copy(cam.position).addScaledVector(mirrorRig.tmpBack, 25);
      cam.up.set(0, 1, 0);
      cam.lookAt(mirrorRig.tmpLook);
      cam.updateMatrixWorld();

      const prevTarget = gl.getRenderTarget();
      const prevShadow = gl.shadowMap.enabled;
      if (mirrorPlaneCenterRef.current) mirrorPlaneCenterRef.current.visible = false;
      if (mirrorPlaneLeftRef.current) mirrorPlaneLeftRef.current.visible = false;
      if (mirrorPlaneRightRef.current) mirrorPlaneRightRef.current.visible = false;
      gl.shadowMap.enabled = false;
      gl.setRenderTarget(rt);
      gl.render(scene, cam);
      gl.setRenderTarget(prevTarget);
      gl.shadowMap.enabled = prevShadow;
      if (mirrorPlaneCenterRef.current) mirrorPlaneCenterRef.current.visible = true;
      if (mirrorPlaneLeftRef.current) mirrorPlaneLeftRef.current.visible = true;
      if (mirrorPlaneRightRef.current) mirrorPlaneRightRef.current.visible = true;
    };

    if (slot === 0) {
      renderMirrorFromNode(nodes.rearviewMirror, mirrorRig.centerRt, mirrorRig.camCenter, 0, 2.7);
    } else if (slot === 1) {
      renderMirrorFromNode(nodes.sideMirrorL, mirrorRig.leftRt, mirrorRig.camLeft, 0.22, 0.35);
    } else {
      renderMirrorFromNode(nodes.sideMirrorR, mirrorRig.rightRt, mirrorRig.camRight, -0.22, 0.35);
    }
  });

  const handleRadioClick = (e: { stopPropagation: () => void }) => {
    if (!onCycleRadio) return;
    interactivePointerGuard.claimedUntil = performance.now() + 120;
    e.stopPropagation();
    onCycleRadio();
  };

  return (
    <>
      {/* === 1. LIVE REFLECTIVE MIRRORS COOKED INTO PHYSICAL BLENDER MIRROR HOUSINGS === */}
      {nodes.rearviewMirror &&
        createPortal(
          <mesh
            ref={mirrorPlaneCenterRef}
            position={[0, 0, -0.019]}
            rotation={[0, Math.PI, 0]}
          >
            <planeGeometry args={[0.76, 0.175]} />
            <meshStandardMaterial
              map={isDriven ? mirrorRig.centerRt.texture : null}
              color={isDriven ? '#ffffff' : '#cbd5e1'}
              roughness={0.04}
              metalness={isDriven ? 0.14 : 0.92}
              emissive="#ffffff"
              emissiveMap={isDriven ? mirrorRig.centerRt.texture : null}
              emissiveIntensity={isDriven ? 0.38 : 0}
              polygonOffset
              polygonOffsetFactor={-1}
            />
          </mesh>,
          nodes.rearviewMirror
        )}

      {nodes.sideMirrorL &&
        createPortal(
          <mesh
            ref={mirrorPlaneLeftRef}
            position={[0, 0, -0.019]}
            rotation={[0, Math.PI, 0]}
          >
            <planeGeometry args={[0.54, 0.30]} />
            <meshStandardMaterial
              map={isDriven ? mirrorRig.leftRt.texture : null}
              color={isDriven ? '#ffffff' : '#cbd5e1'}
              roughness={0.04}
              metalness={isDriven ? 0.14 : 0.92}
              emissive="#ffffff"
              emissiveMap={isDriven ? mirrorRig.leftRt.texture : null}
              emissiveIntensity={isDriven ? 0.38 : 0}
              polygonOffset
              polygonOffsetFactor={-1}
            />
          </mesh>,
          nodes.sideMirrorL
        )}

      {nodes.sideMirrorR &&
        createPortal(
          <mesh
            ref={mirrorPlaneRightRef}
            position={[0, 0, -0.019]}
            rotation={[0, Math.PI, 0]}
          >
            <planeGeometry args={[0.54, 0.30]} />
            <meshStandardMaterial
              map={isDriven ? mirrorRig.rightRt.texture : null}
              color={isDriven ? '#ffffff' : '#cbd5e1'}
              roughness={0.04}
              metalness={isDriven ? 0.14 : 0.92}
              emissive="#ffffff"
              emissiveMap={isDriven ? mirrorRig.rightRt.texture : null}
              emissiveIntensity={isDriven ? 0.38 : 0}
              polygonOffset
              polygonOffsetFactor={-1}
            />
          </mesh>,
          nodes.sideMirrorR
        )}

      {/* === 2. LIVE 3D DASHBOARD GAUGES COOKED INTO RECESSED BLENDER DIAL MOUNTS === */}
      {nodes.speedoMount &&
        createPortal(
          <group rotation={[0, Math.PI, 0]}>
            <mesh>
              <circleGeometry args={[0.165, 28]} />
              <meshStandardMaterial
                map={speedoTex ?? undefined}
                emissive="#fde68a"
                emissiveMap={speedoTex ?? undefined}
                emissiveIntensity={isDriven ? 0.68 : 0.10}
                roughness={0.28}
                polygonOffset
                polygonOffsetFactor={-1}
              />
            </mesh>
            <group ref={speedoNeedleRef} position={[0, 0, 0.008]}>
              <mesh position={[0, 0.06, 0]}>
                <boxGeometry args={[0.013, 0.12, 0.006]} />
                <meshBasicMaterial color="#f97316" toneMapped={false} />
              </mesh>
            </group>
            <mesh position={[0, 0, 0.012]}>
              <circleGeometry args={[0.02, 12]} />
              <meshStandardMaterial color="#e2e8f0" metalness={0.8} roughness={0.2} />
            </mesh>
          </group>,
          nodes.speedoMount
        )}

      {nodes.tachMount &&
        createPortal(
          <group rotation={[0, Math.PI, 0]}>
            <mesh>
              <circleGeometry args={[0.138, 24]} />
              <meshStandardMaterial
                map={tachTex ?? undefined}
                emissive="#fcd34d"
                emissiveMap={tachTex ?? undefined}
                emissiveIntensity={isDriven ? 0.68 : 0.10}
                roughness={0.28}
                polygonOffset
                polygonOffsetFactor={-1}
              />
            </mesh>
            <group ref={tachNeedleRef} position={[0, 0, 0.008]}>
              <mesh position={[0, 0.05, 0]}>
                <boxGeometry args={[0.011, 0.10, 0.006]} />
                <meshBasicMaterial color="#ef4444" toneMapped={false} />
              </mesh>
            </group>
            <mesh position={[0, 0, 0.012]}>
              <circleGeometry args={[0.016, 12]} />
              <meshStandardMaterial color="#e2e8f0" metalness={0.8} roughness={0.2} />
            </mesh>
          </group>,
          nodes.tachMount
        )}

      {nodes.fuelMount &&
        createPortal(
          <group rotation={[0, Math.PI, 0]}>
            <mesh>
              <circleGeometry args={[0.102, 20]} />
              <meshStandardMaterial
                map={fuelTex ?? undefined}
                emissive="#fde68a"
                emissiveMap={fuelTex ?? undefined}
                emissiveIntensity={isDriven ? 0.68 : 0.10}
                roughness={0.28}
                polygonOffset
                polygonOffsetFactor={-1}
              />
            </mesh>
            <group ref={fuelNeedleRef} position={[0, 0, 0.008]}>
              <mesh position={[0, 0.036, 0]}>
                <boxGeometry args={[0.01, 0.072, 0.006]} />
                <meshBasicMaterial color="#fbbf24" toneMapped={false} />
              </mesh>
            </group>
            <mesh position={[0, -0.055, 0.01]}>
              <circleGeometry args={[0.013, 10]} />
              <meshStandardMaterial ref={lowFuelLedRef} color="#ef4444" emissive="#ef4444" emissiveIntensity={0.05} />
            </mesh>
          </group>,
          nodes.fuelMount
        )}

      {/* === 3. LIVE 3D BACKLIT CAR RADIO COOKED INTO THE DASH RADIO BEZEL === */}
      {nodes.radioMount &&
        createPortal(
          <mesh
            rotation={[0, Math.PI, 0]}
            onPointerDown={(e) => {
              if (e.button !== 0 || !onCycleRadio) return;
              interactivePointerGuard.claimedUntil = performance.now() + 120;
              e.stopPropagation();
            }}
            onClick={handleRadioClick}
          >
            <planeGeometry args={[0.80, 0.32]} />
            <meshStandardMaterial
              map={radioCanvasData?.tex ?? undefined}
              emissive="#ffffff"
              emissiveMap={radioCanvasData?.tex ?? undefined}
              emissiveIntensity={radioStationIndex > 0 ? 0.95 : 0.25}
              roughness={0.18}
              polygonOffset
              polygonOffsetFactor={-1}
            />
          </mesh>,
          nodes.radioMount
        )}
    </>
  );
};
