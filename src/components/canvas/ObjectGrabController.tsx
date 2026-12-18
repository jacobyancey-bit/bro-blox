import React, { useRef } from 'react';
import * as THREE from 'three';
import { Html, Grid } from '@react-three/drei';
import { ThreeEvent } from '@react-three/fiber';
import { useGameStore } from '../../store/useGameStore';
import { computeDrivewaySnap } from '../../engine/snapEngine';
import { evaluateFurniturePlacement } from '../../engine/furniturePlacement';
import { soundFX } from '../../engine/soundEffects';

/**
 * Handles smooth click-to-grab dragging for entire objects (Driveway, Fences, Walkways, Furniture)
 * with live Magnetic Fit-Point snapping and glowing emerald connection indicators!
 */
export const ObjectGrabController: React.FC = () => {
  const grabbedObject = useGameStore((s) => s.grabbedObject);
  const driveway = useGameStore((s) => s.driveway);
  const blueprint = useGameStore((s) => s.blueprint);
  const activeSnapIndicator = useGameStore((s) => s.activeSnapIndicator);

  const moveGrabbedObject = useGameStore((s) => s.moveGrabbedObject);
  const dropGrabbedObject = useGameStore((s) => s.dropGrabbedObject);
  const setActiveSnapIndicator = useGameStore((s) => s.setActiveSnapIndicator);

  const wasSnappedRef = useRef(false);

  const handlePointerMove = (e: ThreeEvent<PointerEvent>) => {
    if (!grabbedObject) return;
    e.stopPropagation();

    if (grabbedObject.kind === 'driveway') {
      const res = computeDrivewaySnap(
        e.point.x,
        e.point.z,
        driveway.widthFt,
        driveway.lengthFt,
        driveway.rotationY
      );
      moveGrabbedObject(res.x, res.z, res.rotationY);
      if (res.snapped && res.snapPoint && res.snapLabel) {
        if (!wasSnappedRef.current) soundFX.playPop();
        wasSnappedRef.current = true;
        setActiveSnapIndicator({ x: res.snapPoint[0], z: res.snapPoint[1], label: res.snapLabel });
      } else {
        wasSnappedRef.current = false;
        setActiveSnapIndicator(null);
      }
      return;
    }

    const item = blueprint.furniture.find((f) => f.id === grabbedObject.id);
    if (!item) return;

    const res = evaluateFurniturePlacement({
      type: item.type,
      rawX: e.point.x,
      rawZ: e.point.z,
      rotationY: item.rotationY,
      blueprint,
      driveway,
      fineSnap: e.shiftKey,
      ignoreId: item.id,
    });
    if (res.valid) {
      moveGrabbedObject(res.position[0], res.position[2], res.rotationY, res.position[1]);
    }
    if (res.snappedWallLabel || res.snappedSurfaceLabel) {
      if (!wasSnappedRef.current) soundFX.playPop();
      wasSnappedRef.current = true;
      setActiveSnapIndicator({
        x: res.position[0],
        z: res.position[2],
        label: res.snappedWallLabel ?? `On ${res.snappedSurfaceLabel}`,
      });
    } else {
      wasSnappedRef.current = false;
      setActiveSnapIndicator(null);
    }
  };

  return (
    <group userData={{ noGlow: true }}>
      {grabbedObject && (
        <>
          {/* Subtle Architectural Grid while moving an object */}
          <Grid
            position={[0, 0.04, 0]}
            args={[60, 60]}
            cellSize={1}
            cellThickness={0.45}
            cellColor="#8aa88e"
            sectionSize={4}
            sectionThickness={1}
            sectionColor="#10b981"
            fadeDistance={50}
            fadeStrength={1}
          />
          {/* Ground Drag Plane */}
          <mesh
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, 0.06, 0]}
            onPointerMove={handlePointerMove}
            onClick={(e) => {
              e.stopPropagation();
              dropGrabbedObject();
            }}
          >
            <planeGeometry args={[160, 160]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
          </mesh>
        </>
      )}

      {/* Glowing Emerald Magnetic Fit-Point Ring + Badge */}
      {activeSnapIndicator && (
        <group position={[activeSnapIndicator.x, 0.12, activeSnapIndicator.z]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.9, 1.45, 24]} />
            <meshStandardMaterial
              color="#10b981"
              emissive="#10b981"
              emissiveIntensity={1.6}
              side={THREE.DoubleSide}
            />
          </mesh>
          <Html position={[0, 2.2, 0]} center>
            <div className="bg-emerald-600/95 text-white text-[11px] font-extrabold px-2.5 py-1 rounded-full shadow-lg whitespace-nowrap border border-emerald-200">
              ✓ {activeSnapIndicator.label}
            </div>
          </Html>
        </group>
      )}
    </group>
  );
};
