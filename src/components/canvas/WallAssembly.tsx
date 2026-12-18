import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { ThreeEvent, useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { WallSegment, Opening } from '../../types/architecture';
import { useGameStore } from '../../store/useGameStore';
import { paintCanvasManager } from '../../engine/paintCanvasManager';
import { soundFX } from '../../engine/soundEffects';
import { textureLib } from '../../engine/proceduralTextures';
import { getPbrSlot, subscribeAssets } from '../../engine/assetLoader';
import { useWeatherStore, wallHealthKey } from '../../store/useWeatherStore';
import { useClockStore } from '../../store/useClockStore';
import { computeAtmosphereForHour } from '../../engine/atmosphereLighting';

const _weatherScratchColor = new THREE.Color();
const _rotTargetColor = new THREE.Color('#3d3128');
const _stainTargetColor = new THREE.Color('#7a6550');
const _weatheredTargetColor = new THREE.Color('#9e9a92');

/**
 * Tints a base material hex color based on moisture wetness (darker & glossier)
 * and Stage 3a damage thresholds: weathered (70-95 grey), damaged (30-69 water stains), failed (<30 rot).
 * Uses hoisted THREE.Color scratch objects to avoid per-render GC allocations.
 */
function computeWeatherAppearance(
  baseHex: string,
  condition: number,
  wetness: number,
  baseRoughness: number
): { color: string; roughness: number } {
  if (condition >= 96 && wetness <= 5) {
    return { color: baseHex, roughness: baseRoughness };
  }
  const c = _weatherScratchColor.set(baseHex);
  if (condition < 30) {
    c.lerp(_rotTargetColor, 0.62);
  } else if (condition < 70) {
    const t = (70 - condition) / 40;
    c.lerp(_stainTargetColor, 0.25 + t * 0.35);
  } else if (condition < 96) {
    const t = (96 - condition) / 26;
    c.lerp(_weatheredTargetColor, t * 0.25);
  }

  // Wetness darkens & lowers roughness for a damp sheen
  if (wetness > 5) {
    const wetT = Math.min(1, wetness / 100);
    c.multiplyScalar(1 - wetT * 0.22);
    return {
      color: `#${c.getHexString()}`,
      roughness: Math.max(0.28, baseRoughness - wetT * 0.36),
    };
  }

  return { color: `#${c.getHexString()}`, roughness: baseRoughness };
}

interface WallAssemblyProps {
  wall: WallSegment;
}

const STUD_SPACING_FT = 16 / 12; // 16" On-Center
const STUD_THICK_FT = 1.5 / 12;  // 1.5"
const STUD_DEPTH_FT = 3.5 / 12;  // 3.5" (2x4)
const PLATE_HEIGHT_FT = 1.5 / 12;

interface RectSegment {
  xStart: number;
  xEnd: number;
  yStart: number;
  yEnd: number;
}

/** Splits a wall face [0..lengthFt] x [0..heightFt] into rectangles avoiding openings */
function buildFaceRects(lengthFt: number, heightFt: number, openings: Opening[]): RectSegment[] {
  const sorted = [...openings].sort((a, b) => a.offsetFt - b.offsetFt);
  const rects: RectSegment[] = [];
  let cursor = 0;

  for (const op of sorted) {
    const opStart = Math.max(0, op.offsetFt);
    const opEnd = Math.min(lengthFt, op.offsetFt + op.widthFt);

    if (opStart > cursor + 0.05) {
      rects.push({ xStart: cursor, xEnd: opStart, yStart: 0, yEnd: heightFt });
    }
    // Below sill
    if (op.sillHeightFt > 0.05) {
      rects.push({ xStart: opStart, xEnd: opEnd, yStart: 0, yEnd: op.sillHeightFt });
    }
    // Above opening
    const opTop = op.sillHeightFt + op.heightFt;
    if (heightFt - opTop > 0.05) {
      rects.push({ xStart: opStart, xEnd: opEnd, yStart: opTop, yEnd: heightFt });
    }
    cursor = Math.max(cursor, opEnd);
  }

  if (cursor < lengthFt - 0.05) {
    rects.push({ xStart: cursor, xEnd: lengthFt, yStart: 0, yEnd: heightFt });
  }

  return rects;
}

/** Creates a PlaneGeometry with UVs mapped proportionally to the full wall [0..lengthFt] x [0..heightFt] */
function useSubWallPlaneGeometry(
  rect: RectSegment,
  lengthFt: number,
  heightFt: number
): THREE.BufferGeometry {
  const geo = useMemo(() => {
    const w = Math.max(0.01, rect.xEnd - rect.xStart);
    const h = Math.max(0.01, rect.yEnd - rect.yStart);
    const g = new THREE.PlaneGeometry(w, h);
    const uvAttr = g.attributes.uv;

    const u0 = rect.xStart / lengthFt;
    const u1 = rect.xEnd / lengthFt;
    const v0 = rect.yStart / heightFt;
    const v1 = rect.yEnd / heightFt;

    // PlaneGeometry vertices order: top-left, top-right, bottom-left, bottom-right
    uvAttr.setXY(0, u0, v1);
    uvAttr.setXY(1, u1, v1);
    uvAttr.setXY(2, u0, v0);
    uvAttr.setXY(3, u1, v0);
    uvAttr.needsUpdate = true;

    return g;
  }, [rect.xStart, rect.xEnd, rect.yStart, rect.yEnd, lengthFt, heightFt]);

  useEffect(() => {
    return () => {
      geo.dispose();
    };
  }, [geo]);

  return geo;
}

const PaintableDrywallPatch: React.FC<{
  rect: RectSegment;
  lengthFt: number;
  heightFt: number;
  zOffset: number;
  texture: THREE.CanvasTexture;
  roughness: number;
  wall: WallSegment;
  onPaintPointer: (e: ThreeEvent<PointerEvent>, isDown: boolean) => void;
  onHoverSpec: (specId: string, note?: string) => void;
}> = ({ rect, lengthFt, heightFt, zOffset, texture, roughness, wall, onPaintPointer, onHoverSpec }) => {
  const geo = useSubWallPlaneGeometry(rect, lengthFt, heightFt);
  const w = rect.xEnd - rect.xStart;
  const h = rect.yEnd - rect.yStart;
  const cx = rect.xStart + w / 2;
  const cy = rect.yStart + h / 2;

  const specId = wall.layers.isPrimed
    ? 'interior_paint'
    : wall.layers.isMudded
      ? 'drywall_mud'
      : 'drywall_sheet';

  return (
    <mesh
      geometry={geo}
      position={[cx, cy, zOffset]}
      rotation={[0, Math.PI, 0]} // Face inward (-Z in wall local space)
      receiveShadow
      castShadow
      userData={{
        wallId: wall.id,
        isPaintableDrywall: true,
        specId,
        detailNote: wall.layers.isPrimed
          ? 'Primed & ready for rich paint coats'
          : wall.layers.isMudded
            ? 'Joints mudded — apply Primer before painting for an even finish!'
            : 'Raw 4\'×8\' gypsum drywall — tape & mud seams next!',
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        onHoverSpec(
          specId,
          wall.layers.isPrimed
            ? 'Primed & ready for rich paint coats'
            : wall.layers.isMudded
              ? 'Joints mudded — apply Primer before painting for an even finish!'
              : 'Raw 4\'×8\' gypsum drywall — tape & mud seams next!'
        );
      }}
      onPointerDown={(e) => {
        e.stopPropagation();
        onPaintPointer(e, true);
      }}
      onPointerMove={(e) => {
        e.stopPropagation();
        onPaintPointer(e, false);
      }}
    >
      <meshStandardMaterial map={texture} roughness={roughness} metalness={0.02} side={THREE.DoubleSide} />
    </mesh>
  );
};

const HingedDoorLeaf: React.FC<{
  op: Opening;
  onHover: (specId: string, note?: string) => void;
}> = ({ op, onHover }) => {
  const isClosed = useGameStore((s) => !!s.closedDoorIds[op.id]);
  const toggleDoor = useGameStore((s) => s.toggleDoor);
  const hingeRef = useRef<THREE.Group>(null);

  useFrame((_, delta) => {
    if (!hingeRef.current) return;
    const targetRot = isClosed ? 0 : -Math.PI * 0.46;
    hingeRef.current.rotation.y += (targetRot - hingeRef.current.rotation.y) * Math.min(1, delta * 9);
  });

  return (
    <group ref={hingeRef} position={[-op.widthFt / 2 + 0.14, 0, -0.15]} rotation={[0, -Math.PI * 0.46, 0]}>
      <mesh
        position={[op.widthFt / 2 - 0.14, 0, 0]}
        castShadow
        userData={{
          doorOpeningId: op.id,
          specId: 'door_unit',
          detailNote: isClosed
            ? 'Closed door — press [E] or click to swing open!'
            : 'Open door — press [E] or click to close!',
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          onHover(
            'door_unit',
            isClosed
              ? 'Solid wood door (Closed — press E or click to open!)'
              : 'Solid wood door (Open — press E or click to close!)'
          );
        }}
        onClick={(e) => {
          e.stopPropagation();
          toggleDoor(op.id);
          const nextClosed = !isClosed;
          onHover(
            'window_door_trim',
            nextClosed
              ? 'Solid wood door (Closed — press E or click to open!)'
              : 'Solid wood door (Open — press E or click to close!)'
          );
        }}
      >
        <boxGeometry args={[op.widthFt - 0.28, op.heightFt - 0.16, 0.14]} />
        <meshStandardMaterial color="#b36a4c" roughness={0.65} />
      </mesh>
      <mesh position={[op.widthFt - 0.55, -0.25, 0.12]}>
        <sphereGeometry args={[0.1, 12, 12]} />
        <meshStandardMaterial color="#e6b85c" metalness={0.7} roughness={0.25} />
      </mesh>
    </group>
  );
};

const InstancedWallStuds: React.FC<{
  studs: { sx: number; origIdx: number; removed: boolean }[];
  studH: number;
  lumberTex: THREE.Texture;
  lumberNormal?: THREE.Texture;
  studColor: string;
  studRoughness: number;
  wallId: string;
  activeTool: string;
  onHover: (specId: string, note?: string) => void;
  onRemoveStud: (wallId: string, origIdx: number) => void;
  onWallClick: (e: ThreeEvent<MouseEvent | PointerEvent>) => void;
}> = ({
  studs,
  studH,
  lumberTex,
  lumberNormal,
  studColor,
  studRoughness,
  wallId,
  activeTool,
  onHover,
  onRemoveStud,
  onWallClick,
}) => {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => {
    const inst = meshRef.current;
    if (!inst) return;
    studs.forEach((s, i) => {
      dummy.position.set(s.sx, PLATE_HEIGHT_FT + studH / 2, 0);
      dummy.rotation.set(0, 0, 0);
      // Scale removed studs to 0 so e.instanceId indices NEVER shift and no GPU buffer reallocates!
      if (s.removed) {
        dummy.scale.set(0, 0, 0);
      } else {
        dummy.scale.set(1, 1, 1);
      }
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
  }, [studs, studH, dummy]);

  if (studs.length === 0) return null;

  return (
    <instancedMesh
      ref={meshRef}
      key={`stud-inst-${studs.length}`}
      args={[undefined, undefined, studs.length]}
      castShadow
      receiveShadow
      userData={{
        wallId,
        specId: 'wall_stud',
        detailNote: '2×4 vertical wall stud spaced 16" On-Center (GPU Instanced)',
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        const item = e.instanceId !== undefined ? studs[e.instanceId] : undefined;
        if (item?.removed) return;
        onHover(
          'wall_stud',
          item
            ? `Stud #${item.origIdx + 1} at ${(item.sx * 12).toFixed(0)}" from corner (16" O.C.)`
            : '2×4 vertical wall stud (16" O.C.)'
        );
      }}
      onClick={(e) => {
        e.stopPropagation();
        const item = e.instanceId !== undefined ? studs[e.instanceId] : undefined;
        if (item?.removed) return;
        if (activeTool === 'remove' && item) {
          onRemoveStud(wallId, item.origIdx);
        } else {
          onWallClick(e);
        }
      }}
    >
      <boxGeometry args={[STUD_THICK_FT, studH, STUD_DEPTH_FT]} />
      <meshStandardMaterial map={lumberTex} normalMap={lumberNormal} color={studColor} roughness={studRoughness} />
    </instancedMesh>
  );
};

export const WallAssembly: React.FC<WallAssemblyProps> = ({ wall }) => {
  const xrayLevel = useGameStore((s) => s.xrayLevel);
  const activeTool = useGameStore((s) => s.activeTool);
  const paintColor = useGameStore((s) => s.paintColor);
  const paintSheen = useGameStore((s) => s.paintSheen);
  const realismAssist = useGameStore((s) => s.realismAssist);
  const selectedWallId = useGameStore((s) => s.selectedWallId);
  const blueprintId = useGameStore((s) => s.blueprint.id);
  const wallHealth = useWeatherStore((s) => s.wallHealth[wallHealthKey(blueprintId, wall.id)]);
  const isTarped = useWeatherStore((s) => !!s.tarpedWalls[wallHealthKey(blueprintId, wall.id)]);
  const currentHour = useClockStore((s) => s.currentHour);
  const windowGlow = computeAtmosphereForHour(currentHour, 1).windowGlow;

  const wetness = wallHealth?.wetness ?? 0;
  const framingVis = computeWeatherAppearance('#e8c89c', wallHealth?.condition.framing ?? 100, wetness, 0.82);
  const sheathingVis = computeWeatherAppearance('#ffffff', wallHealth?.condition.sheathing ?? 100, wetness, 0.9);
  const insulationVis = computeWeatherAppearance('#f2b5c4', wallHealth?.condition.insulation ?? 100, wetness, 0.98);
  const drywallVis = computeWeatherAppearance('#ffffff', wallHealth?.condition.drywall ?? 100, wetness, 0.85);
  const setHoveredPart = useGameStore((s) => s.setHoveredPart);
  const setSelectedWallId = useGameStore((s) => s.setSelectedWallId);
  const interactWithWallTool = useGameStore((s) => s.interactWithWallTool);
  const removeHeader = useGameStore((s) => s.removeHeader);
  const removeStud = useGameStore((s) => s.removeStud);
  const setWallPaintProgress = useGameStore((s) => s.setWallPaintProgress);
  const triggerParticles = useGameStore((s) => s.triggerParticles);
  const showToast = useGameStore((s) => s.showToast);

  const lastPaintSoundRef = useRef(0);
  const lastStudBeepRef = useRef(0);
  const unprimedWarnedRef = useRef(false);
  const prevPaintUVRef = useRef<[number, number] | null>(null);

  const [, setAssetRev] = useState(0);
  useEffect(() => subscribeAssets(() => setAssetRev((r) => r + 1)), []);

  const lumberTex = useMemo(() => textureLib.getLumberTexture(), []);
  const osbTex = useMemo(() => textureLib.getOsbTexture(), []);
  const clapboardTex = useMemo(() => textureLib.getClapboardTexture(), []);
  const clapboardBump = useMemo(() => textureLib.getClapboardBump(), []);
  const pbrClapboard = getPbrSlot('clapboard');
  const pbrBrick = getPbrSlot('brick');
  const pbrPlaster = getPbrSlot('plaster');
  const pbrOsb = getPbrSlot('osb');
  const pbrLumber = getPbrSlot('lumber');
  const activeLumberTex = pbrLumber?.map ?? lumberTex;
  const activeSidingPbr =
    wall.sidingStyle === 'brick'
      ? pbrBrick
      : wall.sidingStyle === 'stucco'
      ? pbrPlaster
      : pbrClapboard;

  const dx = wall.end[0] - wall.start[0];
  const dz = wall.end[1] - wall.start[1];
  const lengthFt = Math.hypot(dx, dz);
  const angleY = -Math.atan2(dz, dx);

  const studPositions = useMemo(() => {
    const positions: number[] = [STUD_THICK_FT / 2];
    for (let x = STUD_SPACING_FT; x < lengthFt - 0.25; x += STUD_SPACING_FT) {
      positions.push(x);
    }
    positions.push(lengthFt - STUD_THICK_FT / 2);
    return positions;
  }, [lengthFt]);

  const faceRects = useMemo(
    () => buildFaceRects(lengthFt, wall.heightFt, wall.openings),
    [lengthFt, wall.heightFt, wall.openings]
  );

  // Build drywall rectangles clipped only to panels that have been hung!
  const hungDrywallRects = useMemo(() => {
    const out: RectSegment[] = [];
    wall.layers.drywallPanels.forEach((isHung, panelIdx) => {
      if (!isHung) return;
      const pStart = panelIdx * 4;
      const pEnd = Math.min(lengthFt, (panelIdx + 1) * 4);
      for (const r of faceRects) {
        const xs = Math.max(r.xStart, pStart);
        const xe = Math.min(r.xEnd, pEnd);
        if (xe - xs > 0.04) {
          out.push({ xStart: xs, xEnd: xe, yStart: r.yStart, yEnd: r.yEnd });
        }
      }
    });
    return out;
  }, [wall.layers.drywallPanels, faceRects, lengthFt]);

  const isPreFinished =
    wall.layers.drywallPanels.every(Boolean) && wall.layers.isMudded && wall.layers.isPrimed;

  // Re-acquire a live canvas after clearAll() (load/undo) even when this wall's props are unchanged
  const paintGeneration = paintCanvasManager.generation;
  const paintTexture = useMemo(
    () =>
      paintCanvasManager.getOrCreate(
        wall.id,
        lengthFt,
        wall.heightFt,
        wall.layers.isMudded,
        wall.layers.isPrimed,
        wall.interiorColor,
        isPreFinished
      ),
    [
      wall.id,
      lengthFt,
      wall.heightFt,
      wall.layers.isMudded,
      wall.layers.isPrimed,
      wall.interiorColor,
      isPreFinished,
      paintGeneration,
    ]
  );

  const sheenRoughness =
    paintSheen === 'matte'
      ? 0.94
      : paintSheen === 'eggshell'
        ? 0.78
        : paintSheen === 'satin'
          ? 0.56
          : 0.34;

  const handleHover = (specId: string, detailNote?: string, isWarning?: boolean) => {
    setHoveredPart({
      specId,
      wallId: wall.id,
      detailNote,
      isWarning,
    });
  };

  const handleWallClick = (e: ThreeEvent<MouseEvent | PointerEvent>) => {
    e.stopPropagation();
    // Phase D QoL: Alt+Click any wall copies its paint color (Eyedropper!)
    if (e.nativeEvent?.altKey) {
      const store = useGameStore.getState();
      store.setPaintColor(wall.interiorColor);
      store.showToast(`🎨 Sampled wall paint color (${wall.interiorColor})!`);
      return;
    }
    if (activeTool === 'inspect') {
      // Ignore stray wall clicks right after switching tools in the toolbar
      if (Date.now() - useGameStore.getState().lastToolChangeMs < 300) return;
      setSelectedWallId(wall.id);
      return;
    }

    // Calculate which 4ft panel was clicked
    const localPt = e.object.parent
      ? e.point.clone()
      : e.point.clone();
    // Compute distance along wall start->end
    const vx = localPt.x - wall.start[0];
    const vz = localPt.z - wall.start[1];
    const distAlong = (vx * dx + vz * dz) / Math.max(0.01, lengthFt);
    const panelIndex = Math.max(
      0,
      Math.min(wall.layers.drywallPanels.length - 1, Math.floor(distAlong / 4))
    );

    if (activeTool === 'paintbrush' || activeTool === 'roller') {
      if (realismAssist) {
        interactWithWallTool(wall.id, panelIndex);
      }
      return;
    }

    interactWithWallTool(wall.id, panelIndex);
  };

  const handleDrywallPaintPointer = (e: ThreeEvent<PointerEvent>, isDown: boolean) => {
    // Stud Finder live detection!
    if (activeTool === 'studfinder' && e.uv) {
      const distFt = (1 - e.uv.x) * lengthFt;
      const nearStud = studPositions.some((sx) => Math.abs(sx - distFt) < 0.14);
      if (nearStud) {
        const now = performance.now();
        if (now - lastStudBeepRef.current > 420) {
          lastStudBeepRef.current = now;
          soundFX.playStudBeep();
          showToast(`Stud Finder BEEP! Solid 2×4 stud detected at ${distFt.toFixed(1)}' along wall.`);
        }
      }
      return;
    }

    if (activeTool === 'inspect' && isDown) {
      setSelectedWallId(wall.id);
      return;
    }

    if (
      (activeTool === 'mud' ||
        activeTool === 'remove' ||
        activeTool === 'drywall' ||
        activeTool === 'hammer' ||
        activeTool === 'insulate') &&
      isDown
    ) {
      handleWallClick(e);
      return;
    }

    if (activeTool === 'paintbrush' || activeTool === 'roller' || activeTool === 'primer') {
      const isPainting = isDown || (e.buttons & 1) === 1;
      if (!isPainting) return;

      if (realismAssist && isDown) {
        interactWithWallTool(wall.id);
        return;
      }

      if (e.uv) {
        // Flip U because plane is rotated Math.PI around Y
        const u = 1 - e.uv.x;
        const v = e.uv.y;
        const pct = paintCanvasManager.paintStroke(
          wall.id,
          u,
          v,
          paintColor,
          activeTool,
          wall.layers.isPrimed,
          isDown ? null : prevPaintUVRef.current
        );
        prevPaintUVRef.current = [u, v];
        if (activeTool === 'paintbrush' || activeTool === 'roller') {
          setWallPaintProgress(wall.id, pct);
        }
        if (isDown) {
          triggerParticles(
            [e.point.x, e.point.y, e.point.z],
            activeTool === 'primer' ? '#f6f4ef' : paintColor
          );
        }

        const now = performance.now();
        if (now - lastPaintSoundRef.current > 140) {
          lastPaintSoundRef.current = now;
          soundFX.playBrush();
        }

        if (activeTool === 'primer' && !wall.layers.isPrimed && isDown) {
          // Mark primed if they use primer tool
          interactWithWallTool(wall.id);
        } else if (
          (activeTool === 'paintbrush' || activeTool === 'roller') &&
          !wall.layers.isPrimed &&
          !unprimedWarnedRef.current
        ) {
          unprimedWarnedRef.current = true;
          showToast(
            'Building Science Tip: Painting raw unprimed drywall absorbs unevenly! Use Primer first for a rich coat.'
          );
        }
      }
    }
  };

  const isSelected = selectedWallId === wall.id;
  const showSheathingLayer = xrayLevel >= 1 && wall.layers.hasSheathing;
  const showInsulationLayer = xrayLevel >= 1 && wall.layers.hasInsulation;
  const showDrywallLayer = xrayLevel >= 2;
  const showFinishesLayer = xrayLevel >= 3;

  const isLayerTool =
    activeTool === 'hammer' ||
    activeTool === 'sheathing' ||
    activeTool === 'siding' ||
    activeTool === 'insulate' ||
    activeTool === 'drywall' ||
    activeTool === 'mud' ||
    activeTool === 'primer';
  const [wallPlaneHovered, setWallPlaneHovered] = useState(false);

  const mode = useGameStore((s) => s.mode);
  const hungDrywallCount = wall.layers.drywallPanels.filter(Boolean).length;
  const totalDrywallCount = wall.layers.drywallPanels.length;

  // Determine whether this wall still needs the currently active wall-layer tool
  const needsCurrentLayer =
    (activeTool === 'hammer' &&
      (!wall.layers.hasFraming ||
        wall.layers.removedStudIndices.length > 0 ||
        wall.openings.some((o) => !o.hasHeader))) ||
    (activeTool === 'sheathing' && wall.isExterior && !wall.layers.hasSheathing) ||
    (activeTool === 'siding' && wall.isExterior && !wall.layers.hasExteriorSiding) ||
    (activeTool === 'insulate' && !wall.layers.hasInsulation) ||
    (activeTool === 'drywall' && hungDrywallCount < totalDrywallCount) ||
    (activeTool === 'mud' && !wall.layers.isMudded) ||
    (activeTool === 'primer' && !wall.layers.isPrimed);

  const layerBadgeText =
    activeTool === 'drywall'
      ? needsCurrentLayer
        ? `${hungDrywallCount}/${totalDrywallCount}`
        : '✓'
      : needsCurrentLayer
      ? 'Needs work'
      : '✓';

  const layerHighlightColor = needsCurrentLayer ? '#f59e0b' : '#22c55e';
  // Keep siding true-colored unless hovering so mud/primer never tints exterior clapboard yellow or bright green
  const layerHighlightOpacity = wallPlaneHovered
    ? needsCurrentLayer
      ? 0.24
      : 0.1
    : 0;

  return (
    <group position={[wall.start[0], wall.elevationFt ?? 0, wall.start[1]]} rotation={[0, angleY, 0]}>
      {/* Full-wall hit-plane collider for wall-layer tools so clicks never pass through gaps between studs */}
      {isLayerTool && (
        <mesh
          position={[lengthFt / 2, wall.heightFt / 2, 0]}
          userData={{ wallId: wall.id }}
          onPointerOver={(e) => {
            e.stopPropagation();
            setWallPlaneHovered(true);
            handleHover(
              activeTool === 'sheathing'
                ? 'osb_sheathing'
                : activeTool === 'siding'
                ? 'exterior_siding'
                : activeTool === 'insulate'
                ? 'insulation_batt'
                : activeTool === 'drywall'
                ? 'drywall_sheet'
                : activeTool === 'mud'
                ? 'drywall_mud'
                : activeTool === 'primer'
                ? 'wall_primer'
                : 'wall_stud',
              needsCurrentLayer
                ? `${wall.label} — click to apply ${activeTool}`
                : `${wall.label} — already done for ${activeTool}!`
            );
          }}
          onPointerOut={(e) => {
            e.stopPropagation();
            setWallPlaneHovered(false);
          }}
          onClick={(e) => {
            if ((e.nativeEvent?.target as HTMLElement | null)?.closest?.('[data-hud]')) return;
            handleWallClick(e);
          }}
        >
          <boxGeometry args={[lengthFt + 0.08, wall.heightFt + 0.08, 1.04]} />
          <meshStandardMaterial
            color={layerHighlightColor}
            emissive={layerHighlightColor}
            emissiveIntensity={wallPlaneHovered ? 0.75 : 0}
            transparent
            opacity={layerHighlightOpacity}
            depthWrite={false}
          />
        </mesh>
      )}

      {/* Compact per-wall status badge in Architect mode when a wall-layer tool is active */}
      {isLayerTool && mode === 'architect' && (
        <Html
          position={[lengthFt / 2, wall.heightFt + 0.85, 0]}
          center
          distanceFactor={28}
          zIndexRange={[10, 0]}
          style={{ pointerEvents: 'none' }}
        >
          <div
            className={`whitespace-nowrap px-2 py-0.5 rounded-full text-[10px] font-black shadow-md border ${
              needsCurrentLayer
                ? 'bg-amber-100/95 border-amber-400 text-amber-950'
                : 'bg-emerald-100/95 border-emerald-400 text-emerald-900'
            }`}
          >
            {wall.label.split(/\s+/)[0]}: {layerBadgeText}
          </div>
        </Html>
      )}

      {/* Selection highlight bar on floor */}
      {isSelected && (
        <mesh position={[lengthFt / 2, 0.04, 0]}>
          <boxGeometry args={[lengthFt + 0.15, 0.06, 0.7]} />
          <meshStandardMaterial color="#f59e0b" transparent opacity={0.45} />
        </mesh>
      )}

      {/* === LAYER 1: STRUCTURAL FRAMING (2x4 Plates, 16" O.C. Studs, King/Jack Studs, Headers) === */}
      {wall.layers.hasFraming && (
        <group>
          {/* Sole Plate (Bottom Plate) */}
          <mesh
            position={[lengthFt / 2, PLATE_HEIGHT_FT / 2, 0]}
            castShadow
            receiveShadow
            onPointerOver={(e) => {
              e.stopPropagation();
              handleHover('sole_plate', `${lengthFt.toFixed(1)}' long pressure-treated 2×4`);
            }}
            onClick={handleWallClick}
          >
            <boxGeometry args={[lengthFt, PLATE_HEIGHT_FT, STUD_DEPTH_FT]} />
            <meshStandardMaterial map={activeLumberTex} normalMap={pbrLumber?.normalMap} color="#d4ab78" roughness={0.84} />
          </mesh>

          {/* Double Top Plate */}
          <mesh
            position={[lengthFt / 2, wall.heightFt - PLATE_HEIGHT_FT, 0]}
            castShadow
            receiveShadow
            onPointerOver={(e) => {
              e.stopPropagation();
              handleHover('top_plate', 'Double-stacked 2×4 interlocking top plate');
            }}
            onClick={handleWallClick}
          >
            <boxGeometry args={[lengthFt, PLATE_HEIGHT_FT * 2, STUD_DEPTH_FT]} />
            <meshStandardMaterial map={activeLumberTex} normalMap={pbrLumber?.normalMap} color="#dfba88" roughness={0.84} />
          </mesh>

          {/* Batched GPU-Instanced Regular 16" O.C. Vertical Studs (1 draw call per wall, stable instanceId!) */}
          <InstancedWallStuds
            studs={studPositions
              .map((sx, origIdx) => ({
                sx,
                origIdx,
                removed: wall.layers.removedStudIndices.includes(origIdx),
              }))
              .filter(({ sx }) => {
                return !wall.openings.some(
                  (op) => sx > op.offsetFt + 0.08 && sx < op.offsetFt + op.widthFt - 0.08
                );
              })}
            studH={wall.heightFt - PLATE_HEIGHT_FT * 3}
            lumberTex={activeLumberTex}
            lumberNormal={pbrLumber?.normalMap}
            studColor={framingVis.color}
            studRoughness={framingVis.roughness}
            wallId={wall.id}
            activeTool={activeTool}
            onHover={handleHover}
            onRemoveStud={removeStud}
            onWallClick={handleWallClick}
          />

          {/* Cripple Studs below window sills */}
          {studPositions.map((sx, idx) => {
            if (wall.layers.removedStudIndices.includes(idx)) return null;
            const insideOp = wall.openings.find(
              (op) => sx > op.offsetFt + 0.08 && sx < op.offsetFt + op.widthFt - 0.08
            );
            if (!insideOp) return null;

            if (insideOp.sillHeightFt > PLATE_HEIGHT_FT * 2 + 0.2) {
              const crippleH = insideOp.sillHeightFt - PLATE_HEIGHT_FT * 2;
              return (
                <mesh
                  key={`cripple-bot-${idx}`}
                  position={[sx, PLATE_HEIGHT_FT + crippleH / 2, 0]}
                  castShadow
                  onPointerOver={(e) => {
                    e.stopPropagation();
                    handleHover('wall_stud', 'Short cripple stud supporting the window sill');
                  }}
                  onClick={handleWallClick}
                >
                  <boxGeometry args={[STUD_THICK_FT, crippleH, STUD_DEPTH_FT]} />
                  <meshStandardMaterial color="#d8b07e" roughness={0.82} />
                </mesh>
              );
            }
            return null;
          })}

          {/* Opening Framing: King Studs, Jack Studs, Sill, and Double 2x8 Header */}
          {wall.openings.map((op) => {
            const studH = wall.heightFt - PLATE_HEIGHT_FT * 3;
            const headerBottom = op.sillHeightFt + op.heightFt;
            const headerHeight = 0.62; // ~7.25" double 2x8
            const jackH = Math.max(0.2, headerBottom - PLATE_HEIGHT_FT);

            return (
              <group key={`op-frame-${op.id}`}>
                {/* Left King + Jack Stud */}
                <mesh
                  position={[op.offsetFt - STUD_THICK_FT * 1.5, PLATE_HEIGHT_FT + studH / 2, 0]}
                  castShadow
                  onPointerOver={(e) => {
                    e.stopPropagation();
                    handleHover('king_jack_stud', 'Full-height King Stud flanking opening');
                  }}
                  onClick={handleWallClick}
                >
                  <boxGeometry args={[STUD_THICK_FT, studH, STUD_DEPTH_FT]} />
                  <meshStandardMaterial color="#cfa066" roughness={0.8} />
                </mesh>
                <mesh
                  position={[op.offsetFt - STUD_THICK_FT * 0.5, PLATE_HEIGHT_FT + jackH / 2, 0]}
                  castShadow
                  onPointerOver={(e) => {
                    e.stopPropagation();
                    handleHover('king_jack_stud', 'Jack (Trimmer) Stud holding up the header beam');
                  }}
                  onClick={handleWallClick}
                >
                  <boxGeometry args={[STUD_THICK_FT, jackH, STUD_DEPTH_FT]} />
                  <meshStandardMaterial color="#c4945a" roughness={0.8} />
                </mesh>

                {/* Right King + Jack Stud */}
                <mesh
                  position={[op.offsetFt + op.widthFt + STUD_THICK_FT * 1.5, PLATE_HEIGHT_FT + studH / 2, 0]}
                  castShadow
                  onPointerOver={(e) => {
                    e.stopPropagation();
                    handleHover('king_jack_stud', 'Full-height King Stud flanking opening');
                  }}
                  onClick={handleWallClick}
                >
                  <boxGeometry args={[STUD_THICK_FT, studH, STUD_DEPTH_FT]} />
                  <meshStandardMaterial color="#cfa066" roughness={0.8} />
                </mesh>
                <mesh
                  position={[op.offsetFt + op.widthFt + STUD_THICK_FT * 0.5, PLATE_HEIGHT_FT + jackH / 2, 0]}
                  castShadow
                  onPointerOver={(e) => {
                    e.stopPropagation();
                    handleHover('king_jack_stud', 'Jack (Trimmer) Stud holding up the header beam');
                  }}
                  onClick={handleWallClick}
                >
                  <boxGeometry args={[STUD_THICK_FT, jackH, STUD_DEPTH_FT]} />
                  <meshStandardMaterial color="#c4945a" roughness={0.8} />
                </mesh>

                {/* Window Rough Sill */}
                {op.sillHeightFt > 0.1 && (
                  <mesh
                    position={[op.offsetFt + op.widthFt / 2, op.sillHeightFt - PLATE_HEIGHT_FT / 2, 0]}
                    castShadow
                    onPointerOver={(e) => {
                      e.stopPropagation();
                      handleHover('sole_plate', 'Horizontal window rough sill');
                    }}
                    onClick={handleWallClick}
                  >
                    <boxGeometry args={[op.widthFt, PLATE_HEIGHT_FT, STUD_DEPTH_FT]} />
                    <meshStandardMaterial color="#d4ab73" roughness={0.82} />
                  </mesh>
                )}

                {/* Double 2x8 Structural Header */}
                {op.hasHeader ? (
                  <mesh
                    position={[op.offsetFt + op.widthFt / 2, headerBottom + headerHeight / 2, 0]}
                    castShadow
                    onPointerOver={(e) => {
                      e.stopPropagation();
                      handleHover(
                        'window_header',
                        `${op.widthFt.toFixed(1)}' span double 2×8 beam — carries roof weight around glass`
                      );
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (activeTool === 'remove') {
                        removeHeader(wall.id, op.id);
                      } else {
                        handleWallClick(e);
                      }
                    }}
                  >
                    <boxGeometry args={[op.widthFt + STUD_THICK_FT * 2, headerHeight, STUD_DEPTH_FT]} />
                    <meshStandardMaterial map={activeLumberTex} normalMap={pbrLumber?.normalMap} color="#c9955e" roughness={0.78} />
                  </mesh>
                ) : (
                  /* Friendly Glowing Amber Ghost when Header is Removed */
                  <mesh
                    position={[op.offsetFt + op.widthFt / 2, headerBottom + headerHeight / 2, 0]}
                    onPointerOver={(e) => {
                      e.stopPropagation();
                      handleHover(
                        'window_header',
                        'WARNING: Header removed! Click with Hammer or Warning Card to restore.',
                        true
                      );
                    }}
                    onClick={handleWallClick}
                  >
                    <boxGeometry args={[op.widthFt + STUD_THICK_FT * 2, headerHeight, STUD_DEPTH_FT + 0.04]} />
                    <meshStandardMaterial
                      color="#f59e0b"
                      emissive="#f59e0b"
                      emissiveIntensity={0.6}
                      transparent
                      opacity={0.45}
                    />
                  </mesh>
                )}
              </group>
            );
          })}
        </group>
      )}

      {/* === LAYER 2: FIBERGLASS BATT INSULATION (Fluffy Pink in Stud Bays) === */}
      {showInsulationLayer &&
        faceRects.map((rect, idx) => {
          const w = rect.xEnd - rect.xStart;
          const h = rect.yEnd - rect.yStart;
          return (
            <mesh
              key={`insul-${idx}`}
              position={[rect.xStart + w / 2, rect.yStart + h / 2, 0]}
              userData={{
                wallId: wall.id,
                specId: 'insulation_batt',
                detailNote: 'R-15 pink fiberglass batts tucked into stud bays',
              }}
              onPointerOver={(e) => {
                e.stopPropagation();
                handleHover('insulation_batt', 'R-15 pink fiberglass batts tucked into stud bays');
              }}
              onClick={handleWallClick}
            >
              <boxGeometry args={[Math.max(0.05, w - 0.14), Math.max(0.05, h - 0.28), STUD_DEPTH_FT * 0.72]} />
              <meshStandardMaterial color={insulationVis.color} roughness={insulationVis.roughness} />
            </mesh>
          );
        })}

      {/* === LAYER 2B: EXTERIOR OSB STRUCTURAL SHEATHING === */}
      {showSheathingLayer &&
        faceRects.map((rect, idx) => {
          const w = rect.xEnd - rect.xStart;
          const h = rect.yEnd - rect.yStart;
          return (
            <mesh
              key={`osb-${idx}`}
              position={[rect.xStart + w / 2, rect.yStart + h / 2, STUD_DEPTH_FT / 2 + 0.025]}
              castShadow
              receiveShadow
              onPointerOver={(e) => {
                e.stopPropagation();
                handleHover('osb_sheathing', '7/16" OSB shear panels bracing the exterior frame');
              }}
              onClick={handleWallClick}
            >
              <boxGeometry args={[w, h, 0.045]} />
              <meshStandardMaterial
                map={pbrOsb?.map ?? osbTex}
                normalMap={pbrOsb?.normalMap}
                bumpMap={pbrOsb?.normalMap ? undefined : osbTex}
                bumpScale={0.04}
                color={sheathingVis.color}
                roughness={sheathingVis.roughness}
              />
            </mesh>
          );
        })}

      {/* === LAYER 3: PAINTABLE INTERIOR DRYWALL PANELS === */}
      {showDrywallLayer &&
        hungDrywallRects.map((rect, idx) => (
          <PaintableDrywallPatch
            key={`dw-${idx}-${rect.xStart.toFixed(2)}`}
            rect={rect}
            lengthFt={lengthFt}
            heightFt={wall.heightFt}
            zOffset={-STUD_DEPTH_FT / 2 - 0.04}
            texture={paintTexture}
            roughness={Math.min(sheenRoughness, drywallVis.roughness)}
            wall={wall}
            onPaintPointer={handleDrywallPaintPointer}
            onHoverSpec={handleHover}
          />
        ))}

      {/* Back side drywall for interior partition walls */}
      {showDrywallLayer &&
        !wall.isExterior &&
        hungDrywallRects.map((rect, idx) => {
          const w = rect.xEnd - rect.xStart;
          const h = rect.yEnd - rect.yStart;
          return (
            <mesh
              key={`dw-back-${idx}`}
              position={[rect.xStart + w / 2, rect.yStart + h / 2, STUD_DEPTH_FT / 2 + 0.04]}
              receiveShadow
              castShadow
              onPointerOver={(e) => {
                e.stopPropagation();
                handleHover('interior_paint', 'Opposite side of interior partition wall');
              }}
              onClick={handleWallClick}
            >
              <boxGeometry args={[w, h, 0.04]} />
              <meshStandardMaterial color={wall.interiorColor} roughness={sheenRoughness} />
            </mesh>
          );
        })}

      {/* === LAYER 4: BASEBOARD TRIM & EXTERIOR SIDING === */}
      {showFinishesLayer && wall.layers.hasBaseboard && wall.layers.drywallPanels.some(Boolean) && (
        <group>
          {faceRects
            .filter((r) => r.yStart < 0.05)
            .map((rect, idx) => {
              const w = rect.xEnd - rect.xStart;
              return (
                <mesh
                  key={`baseboard-${idx}`}
                  position={[rect.xStart + w / 2, 0.2, -STUD_DEPTH_FT / 2 - 0.075]}
                  castShadow
                  receiveShadow
                  onPointerOver={(e) => {
                    e.stopPropagation();
                    handleHover('baseboard_trim', '4½" painted baseboard hiding the floor expansion gap');
                  }}
                  onClick={handleWallClick}
                >
                  <boxGeometry args={[w, 0.38, 0.05]} />
                  <meshStandardMaterial color="#faf6f0" roughness={0.45} />
                </mesh>
              );
            })}
        </group>
      )}

      {showFinishesLayer && wall.isExterior && wall.layers.hasExteriorSiding && (
        <group>
          {faceRects.map((rect, idx) => {
            const w = rect.xEnd - rect.xStart;
            const h = rect.yEnd - rect.yStart;
            return (
              <mesh
                key={`siding-${idx}`}
                position={[rect.xStart + w / 2, rect.yStart + h / 2, STUD_DEPTH_FT / 2 + 0.085]}
                castShadow
                receiveShadow
                onPointerOver={(e) => {
                  e.stopPropagation();
                  handleHover(
                    'exterior_siding',
                    `Weatherproof ${wall.sidingStyle} siding shedding rain away from framing`
                  );
                }}
                onClick={handleWallClick}
              >
                <boxGeometry args={[w + 0.04, h, 0.07]} />
                <meshStandardMaterial
                  map={activeSidingPbr?.map ?? (wall.sidingStyle === 'stucco' ? undefined : clapboardTex)}
                  normalMap={activeSidingPbr?.normalMap}
                  roughnessMap={activeSidingPbr?.roughnessMap}
                  bumpMap={
                    wall.sidingStyle === 'stucco' || activeSidingPbr?.normalMap
                      ? undefined
                      : clapboardBump
                  }
                  bumpScale={0.06}
                  color={wall.exteriorColor}
                  roughness={0.72}
                />
              </mesh>
            );
          })}
        </group>
      )}

      {/* === CONTRACTOR BLUE WATERPROOF TARP DRAPE (Stage 3b Storm Shield!) === */}
      {isTarped && (
        <group>
          <mesh
            position={[lengthFt / 2, wall.heightFt / 2, STUD_DEPTH_FT / 2 + 0.16]}
            castShadow
            receiveShadow
            userData={{
              wallId: wall.id,
              specId: 'exterior_siding',
              detailNote: 'Waterproof Blue Contractor Tarp — shielding this wall from rain & storm damage!',
            }}
            onPointerOver={(e) => {
              e.stopPropagation();
              handleHover(
                'exterior_siding',
                'Waterproof Blue Tarp — 100% blocking rain! Click wall in Play Mode to remove & reuse.'
              );
            }}
            onClick={handleWallClick}
          >
            <boxGeometry args={[lengthFt + 0.18, wall.heightFt + 0.1, 0.04]} />
            <meshStandardMaterial
              color="#2563eb"
              roughness={0.38}
              metalness={0.05}
              transparent
              opacity={0.9}
            />
          </mesh>
          {/* Brass corner tarp grommets */}
          {[
            [0.3, 0.35],
            [lengthFt - 0.3, 0.35],
            [0.3, wall.heightFt - 0.35],
            [lengthFt - 0.3, wall.heightFt - 0.35],
          ].map(([gx, gy], i) => (
            <mesh key={`grommet-${i}`} position={[gx, gy, STUD_DEPTH_FT / 2 + 0.19]}>
              <cylinderGeometry args={[0.1, 0.1, 0.04, 10]} />
              <meshStandardMaterial color="#e6b85c" metalness={0.75} roughness={0.25} />
            </mesh>
          ))}
        </group>
      )}

      {/* === WINDOWS & DOORS === */}
      {wall.openings.map((op) => {
        const cx = op.offsetFt + op.widthFt / 2;
        const cy = op.sillHeightFt + op.heightFt / 2;

        if (op.type === 'window') {
          return (
            <group key={`win-${op.id}`} position={[cx, cy, 0]}>
              {/* Outer Crisp White Trim Frame */}
              <mesh
                position={[0, op.heightFt / 2 - 0.08, 0]}
                onPointerOver={(e) => {
                  e.stopPropagation();
                  handleHover('window_unit', `${op.widthFt}' × ${op.heightFt}' double-pane window`);
                }}
              >
                <boxGeometry args={[op.widthFt + 0.16, 0.16, 0.56]} />
                <meshStandardMaterial color="#fcfaf5" roughness={0.45} />
              </mesh>
              <mesh position={[0, -op.heightFt / 2 + 0.08, 0]}>
                <boxGeometry args={[op.widthFt + 0.24, 0.18, 0.62]} />
                <meshStandardMaterial color="#fcfaf5" roughness={0.45} />
              </mesh>
              <mesh position={[-op.widthFt / 2 + 0.08, 0, 0]}>
                <boxGeometry args={[0.16, op.heightFt, 0.56]} />
                <meshStandardMaterial color="#fcfaf5" roughness={0.45} />
              </mesh>
              <mesh position={[op.widthFt / 2 - 0.08, 0, 0]}>
                <boxGeometry args={[0.16, op.heightFt, 0.56]} />
                <meshStandardMaterial color="#fcfaf5" roughness={0.45} />
              </mesh>
              {/* Mullion crossbars */}
              <mesh position={[0, 0, 0]}>
                <boxGeometry args={[0.08, op.heightFt - 0.2, 0.12]} />
                <meshStandardMaterial color="#fcfaf5" roughness={0.45} />
              </mesh>
              <mesh position={[0, 0.25, 0]}>
                <boxGeometry args={[op.widthFt - 0.2, 0.08, 0.12]} />
                <meshStandardMaterial color="#fcfaf5" roughness={0.45} />
              </mesh>
              {/* Glass pane */}
              <mesh
                onPointerOver={(e) => {
                  e.stopPropagation();
                  handleHover('window_unit', 'Insulated double-pane glass letting in cozy sunlight');
                }}
              >
                <boxGeometry args={[op.widthFt - 0.24, op.heightFt - 0.24, 0.05]} />
                <meshPhysicalMaterial
                  color={windowGlow > 0.25 ? '#ffe7b3' : '#d9f0ff'}
                  emissive="#ffbe5c"
                  emissiveIntensity={windowGlow * 0.82}
                  transparent
                  opacity={0.36 + windowGlow * 0.28}
                  roughness={0.08}
                  metalness={0.1}
                />
              </mesh>
            </group>
          );
        }

        // Door frame (openable/walkthrough archway with trim & swung-open cozy door leaf)
        return (
          <group key={`door-${op.id}`} position={[cx, cy, 0]}>
            {/* Door Jamb Trim */}
            <mesh
              position={[0, op.heightFt / 2 - 0.08, 0]}
              onPointerOver={(e) => {
                e.stopPropagation();
                handleHover('door_unit', `${op.widthFt}' × ${op.heightFt.toFixed(1)}' entry door jamb`);
              }}
            >
              <boxGeometry args={[op.widthFt + 0.18, 0.16, 0.58]} />
              <meshStandardMaterial color="#fcfaf5" roughness={0.45} />
            </mesh>
            <mesh position={[-op.widthFt / 2 + 0.08, 0, 0]}>
              <boxGeometry args={[0.16, op.heightFt, 0.58]} />
              <meshStandardMaterial color="#fcfaf5" roughness={0.45} />
            </mesh>
            <mesh position={[op.widthFt / 2 - 0.08, 0, 0]}>
              <boxGeometry args={[0.16, op.heightFt, 0.58]} />
              <meshStandardMaterial color="#fcfaf5" roughness={0.45} />
            </mesh>
            {/* Interactive Hinged Wood Door (Press E or Click to Open/Close!) */}
            <HingedDoorLeaf op={op} onHover={handleHover} />
          </group>
        );
      })}
    </group>
  );
};
