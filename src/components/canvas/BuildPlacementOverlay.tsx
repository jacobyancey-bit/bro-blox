import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Html, Grid } from '@react-three/drei';
import { ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import { useGameStore } from '../../store/useGameStore';
import { FurnitureGeometry } from './FurnitureGeometry';
import { evaluateFurniturePlacement, PlacementResult } from '../../engine/furniturePlacement';
import { getFurnitureRule } from '../../data/furnitureRules';

const FLOOR_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _hitVec = new THREE.Vector3();

function formatFeetInches(feet: number): string {
  const totalInches = Math.round(feet * 12);
  const ft = Math.floor(totalInches / 12);
  const inches = totalInches % 12;
  return `${ft}'-${inches}"`;
}

export const BuildPlacementOverlay: React.FC = () => {
  const { raycaster, pointer, camera, gl } = useThree();
  const activeTool = useGameStore((s) => s.activeTool);
  const blueprint = useGameStore((s) => s.blueprint);
  const drawWallStart = useGameStore((s) => s.drawWallStart);
  const drawWallFramedOnly = useGameStore((s) => s.drawWallFramedOnly);
  const furnishType = useGameStore((s) => s.furnishType);
  const furnishColor = useGameStore((s) => s.furnishColor);
  const furnishRotationY = useGameStore((s) => s.furnishRotationY);
  const furnishCustomGlb = useGameStore((s) => s.furnishCustomGlb);

  const setDrawWallStart = useGameStore((s) => s.setDrawWallStart);
  const addCustomWall = useGameStore((s) => s.addCustomWall);
  const placeFurniture = useGameStore((s) => s.placeFurniture);
  const setActiveSnapIndicator = useGameStore((s) => s.setActiveSnapIndicator);
  const showToast = useGameStore((s) => s.showToast);

  const [hoverPoint, setHoverPoint] = useState<[number, number] | null>(null);
  const [placement, setPlacement] = useState<PlacementResult | null>(null);
  const shiftHeldRef = useRef(false);
  const manualPosRef = useRef<[number, number] | null>(null);
  const lastPointerRef = useRef<[number, number]>([NaN, NaN]);
  const lastPlacementRef = useRef<PlacementResult | null>(null);

  const isBuildMode = activeTool === 'drawwall' || activeTool === 'furnish';

  // Track Shift key (0.5' fine snap) & Arrow keys (1' / 4' nudge of the ghost while placing)
  useEffect(() => {
    if (activeTool !== 'furnish') {
      manualPosRef.current = null;
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'Shift') shiftHeldRef.current = true;
      if (
        e.key === 'ArrowUp' ||
        e.key === 'ArrowDown' ||
        e.key === 'ArrowLeft' ||
        e.key === 'ArrowRight'
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 4 : 1;
        const base =
          manualPosRef.current ??
          (lastPlacementRef.current
            ? [lastPlacementRef.current.position[0], lastPlacementRef.current.position[2]]
            : [0, 0]);
        let nx = base[0];
        let nz = base[1];
        if (e.key === 'ArrowUp') nz -= step;
        if (e.key === 'ArrowDown') nz += step;
        if (e.key === 'ArrowLeft') nx -= step;
        if (e.key === 'ArrowRight') nx += step;
        manualPosRef.current = [nx, nz];
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift') shiftHeldRef.current = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [activeTool]);

  // Canvas click handler for furnish mode — works cleanly even over existing furniture or near walls!
  useEffect(() => {
    if (activeTool !== 'furnish') return;
    const dom = gl.domElement;
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0) return;
      if ((e.target as HTMLElement | null)?.closest?.('[data-hud]')) return;
      const cur = lastPlacementRef.current;
      if (!cur) return;
      if (!cur.valid) {
        showToast(`Cannot place here: ${cur.reason ?? 'Invalid spot'}`);
        return;
      }
      placeFurniture(cur.position, cur.rotationY);
      setActiveSnapIndicator(null);
    };
    dom.addEventListener('click', onClick);
    return () => dom.removeEventListener('click', onClick);
  }, [activeTool, gl, placeFurniture, setActiveSnapIndicator, showToast]);

  // Continuously raycast against the mathematical y=0 floor plane so the ghost NEVER freezes over furniture or walls!
  useFrame(() => {
    if (activeTool !== 'furnish') return;
    const movedPointer =
      Math.abs(pointer.x - lastPointerRef.current[0]) > 0.002 ||
      Math.abs(pointer.y - lastPointerRef.current[1]) > 0.002;
    if (movedPointer) {
      lastPointerRef.current = [pointer.x, pointer.y];
      manualPosRef.current = null;
    }

    let rawX: number;
    let rawZ: number;
    if (manualPosRef.current) {
      [rawX, rawZ] = manualPosRef.current;
    } else {
      raycaster.setFromCamera(pointer, camera);
      if (!raycaster.ray.intersectPlane(FLOOR_PLANE, _hitVec)) return;
      rawX = _hitVec.x;
      rawZ = _hitVec.z;
    }

    const res = evaluateFurniturePlacement({
      type: furnishType,
      rawX,
      rawZ,
      rotationY: furnishRotationY,
      blueprint,
      driveway: useGameStore.getState().driveway,
      fineSnap: shiftHeldRef.current,
    });

    const prev = lastPlacementRef.current;
    if (
      !prev ||
      prev.position[0] !== res.position[0] ||
      prev.position[1] !== res.position[1] ||
      prev.position[2] !== res.position[2] ||
      prev.rotationY !== res.rotationY ||
      prev.valid !== res.valid ||
      prev.reason !== res.reason ||
      prev.warning !== res.warning
    ) {
      lastPlacementRef.current = res;
      setPlacement(res);
    }
  });

  // Collect existing wall endpoints for magnetic corner snapping
  const wallCorners = useMemo(() => {
    const pts: [number, number][] = [];
    for (const w of blueprint.walls) {
      pts.push(w.start, w.end);
    }
    return pts;
  }, [blueprint.walls]);

  if (!isBuildMode) return null;

  const snapWallPoint = (x: number, z: number): [number, number] => {
    for (const [cx, cz] of wallCorners) {
      if (Math.hypot(x - cx, z - cz) < 0.85) {
        return [cx, cz];
      }
    }
    return [Math.round(x), Math.round(z)];
  };

  const handleWallPointerMove = (e: ThreeEvent<PointerEvent>) => {
    if (activeTool !== 'drawwall') return;
    e.stopPropagation();
    setHoverPoint(snapWallPoint(e.point.x, e.point.z));
  };

  const handleWallClick = (e: ThreeEvent<MouseEvent>) => {
    if (activeTool !== 'drawwall') return;
    e.stopPropagation();
    const snapped = snapWallPoint(e.point.x, e.point.z);
    if (!drawWallStart) {
      setDrawWallStart(snapped);
    } else {
      const dist = Math.hypot(snapped[0] - drawWallStart[0], snapped[1] - drawWallStart[1]);
      if (dist >= 2) {
        addCustomWall(drawWallStart, snapped, drawWallFramedOnly);
      }
      setDrawWallStart(null);
    }
  };

  // Compute ghost wall preview metrics
  let ghostWall: {
    cx: number;
    cz: number;
    lengthFt: number;
    angleY: number;
    studCount: number;
  } | null = null;

  if (activeTool === 'drawwall' && drawWallStart && hoverPoint) {
    const dx = hoverPoint[0] - drawWallStart[0];
    const dz = hoverPoint[1] - drawWallStart[1];
    const lengthFt = Math.hypot(dx, dz);
    if (lengthFt >= 0.5) {
      ghostWall = {
        cx: (drawWallStart[0] + hoverPoint[0]) / 2,
        cz: (drawWallStart[1] + hoverPoint[1]) / 2,
        lengthFt,
        angleY: -Math.atan2(dz, dx),
        studCount: Math.max(2, Math.floor(lengthFt / (16 / 12)) + 2),
      };
    }
  }

  const rule = getFurnitureRule(furnishType);
  const ghostColor = placement?.valid ? '#10b981' : '#ef4444';

  return (
    <group>
      {/* Crisp 1-Foot Minor + 4-Foot Major Architectural Snapping Grid */}
      <Grid
        position={[0, 0.04, 0]}
        args={[76, 62]}
        cellSize={1}
        cellThickness={0.55}
        cellColor="#8aa88e"
        sectionSize={4}
        sectionThickness={1.2}
        sectionColor="#4c7a57"
        fadeDistance={58}
        fadeStrength={1}
      />

      {/* Invisible Raycast Floor Plane for Wall Drawing */}
      {activeTool === 'drawwall' && (
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, 0.05, 0]}
          onPointerMove={handleWallPointerMove}
          onClick={handleWallClick}
          onContextMenu={(e) => {
            e.stopPropagation();
            setDrawWallStart(null);
          }}
        >
          <planeGeometry args={[80, 80]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      )}

      {/* Snap Cursor Dot for Wall Drawing */}
      {activeTool === 'drawwall' && hoverPoint && (
        <mesh position={[hoverPoint[0], 0.16, hoverPoint[1]]}>
          <cylinderGeometry args={[0.28, 0.28, 0.24, 16]} />
          <meshStandardMaterial
            color="#10b981"
            emissive="#10b981"
            emissiveIntensity={0.6}
          />
        </mesh>
      )}

      {/* Start Point Anchor Marker */}
      {activeTool === 'drawwall' && drawWallStart && (
        <mesh position={[drawWallStart[0], 0.25, drawWallStart[1]]}>
          <cylinderGeometry args={[0.32, 0.32, 0.45, 16]} />
          <meshStandardMaterial color="#f59e0b" emissive="#f59e0b" emissiveIntensity={0.7} />
        </mesh>
      )}

      {/* Translucent Ghost Wall Preview + Live Feet & Inches Tape Label */}
      {ghostWall && (
        <group position={[ghostWall.cx, 0, ghostWall.cz]} rotation={[0, ghostWall.angleY, 0]}>
          <mesh position={[0, 4, 0]}>
            <boxGeometry args={[ghostWall.lengthFt, 8, 0.42]} />
            <meshStandardMaterial
              color={ghostWall.lengthFt >= 2 ? '#34d399' : '#f59e0b'}
              emissive={ghostWall.lengthFt >= 2 ? '#10b981' : '#d97706'}
              emissiveIntensity={0.35}
              transparent
              opacity={0.42}
            />
          </mesh>

          <Html position={[0, 8.8, 0]} center>
            <div className="bg-[#3c2f2f]/92 text-[#fff8ee] px-3 py-1 rounded-full text-xs font-extrabold shadow-lg whitespace-nowrap border border-emerald-400/70">
              {formatFeetInches(ghostWall.lengthFt)} • {ghostWall.studCount} studs @ 16&quot; O.C.
            </div>
          </Html>
        </group>
      )}

      {/* Validated Green/Red Ghost Furniture Preview + Reason/Warning Badge */}
      {activeTool === 'furnish' && placement && (
        <group
          position={[placement.position[0], placement.position[1] + 0.03, placement.position[2]]}
          rotation={[0, placement.rotationY, 0]}
        >
          {/* Crisp footprint pad under the ghost so grid edge alignment is immediately visible */}
          <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[rule.footprint[0], rule.footprint[1]]} />
            <meshBasicMaterial
              color={ghostColor}
              transparent
              opacity={placement.valid ? 0.22 : 0.36}
              depthWrite={false}
            />
          </mesh>

          <FurnitureGeometry
            type={furnishType}
            color={furnishColor}
            customGlbUrl={furnishCustomGlb?.url}
            customHeightFt={furnishCustomGlb?.heightFt}
            ghost
            ghostColor={ghostColor}
          />

          {(placement.reason || placement.warning || placement.snappedWallLabel || placement.snappedSurfaceLabel) && (
            <Html
              position={[0, Math.min(7.5, rule.footprint[2] + 0.9), 0]}
              center
              zIndexRange={[20, 0]}
              style={{ pointerEvents: 'none' }}
            >
              {!placement.valid ? (
                <div className="whitespace-nowrap bg-rose-600/95 text-white text-[11px] font-extrabold px-2.5 py-1 rounded-full shadow-lg border border-rose-200">
                  ✕ {placement.reason}
                </div>
              ) : placement.warning ? (
                <div className="whitespace-nowrap bg-amber-500/95 text-[#3c2f2f] text-[11px] font-extrabold px-2.5 py-1 rounded-full shadow-lg border border-amber-200">
                  ⚠️ {placement.warning}
                </div>
              ) : (
                <div className="whitespace-nowrap bg-emerald-600/95 text-white text-[11px] font-extrabold px-2.5 py-1 rounded-full shadow-lg border border-emerald-200">
                  ✓ {placement.snappedWallLabel ? `Snapped: ${placement.snappedWallLabel}` : `On ${placement.snappedSurfaceLabel}`}
                </div>
              )}
            </Html>
          )}
        </group>
      )}
    </group>
  );
};
