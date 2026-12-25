import type { InteractiveAssetSpec } from '../data/assets/types';
import { getInteractiveAssetSpec } from '../data/assets';

export type PlacementRole =
  | 'wall_linear'
  | 'beam_vertical'
  | 'beam_horizontal'
  | 'wall_trim'
  | 'floor_tile'
  | 'surface_prop'
  | 'floor_object';

export type SnapPointKind =
  | 'wall_end'
  | 'wall_tee'
  | 'wall_face'
  | 'wall_top'
  | 'beam_end'
  | 'floor_edge'
  | 'surface';

export interface PlacedItemLite {
  uid: string;
  specId: string;
  position: [number, number, number];
  rotationY: number;
  /** Optional horizontal length scale (e.g. auto-trimmed 2 ft wall segment = 0.5). */
  scaleX?: number;
}

export interface VisualSnapPoint {
  id: string;
  kind: SnapPointKind;
  pos: [number, number, number];
  /** Suggested yaw (radians) matching the host architecture face/axis. */
  rotY: number;
  /** Direction vector along host's outward normal or wall extension axis. */
  dirX: number;
  dirZ: number;
  sourceUid: string;
}

export interface GhostPlacementResult {
  position: [number, number, number];
  rotationY: number;
  snapped: boolean;
  snapKind: SnapPointKind | null;
  snapPointPos: [number, number, number] | null;
  snapLabel: string | null;
}

export interface LinearRunSegment {
  position: [number, number, number];
  rotationY: number;
  /** Optional length multiplier when auto-trimmed to meet an existing wall flush. */
  scaleX?: number;
}

export interface LinearDragRunResult {
  segments: LinearRunSegment[];
  totalLengthFt: number;
  axisRotY: number;
  /** True when the far end of the drag snapped and trimmed flush to an existing wall. */
  snappedEndWall: boolean;
}

export interface WallCornerCap {
  key: string;
  position: [number, number, number];
  heightFt: number;
  kind: 'corner' | 'tee' | 'cross';
}

export interface WallSeamBridge {
  key: string;
  position: [number, number, number];
  rotationY: number;
  heightFt: number;
}

export interface WallBlendInfo {
  /** Slight X-scale overlap (1.004) when connected end-to-end so seams disappear. */
  scaleXByUid: Record<string, number>;
  /** Seamless corner/junction posts where walls meet at L-corners, T-junctions, or X-crosses. */
  cornerCaps: WallCornerCap[];
  /** Seamless flush plaster/trim bridges over co-linear 180° joints to hide end bevels. */
  seamBridges: WallSeamBridge[];
}

const WALL_LINEAR_IDS = new Set([
  'arch_wall_straight_4',
  'arch_door_frame_entry',
  'arch_door_modular',
  'arch_garage_door_classic',
  'arch_garage_door_carriage',
  'arch_garage_door_modern_glass',
  'arch_garage_door_roll',
  'arch_window_casement',
  'arch_window_sash',
  'arch_trim_foundation_4',
  'ext_fence_picket_4',
  'ext_gate_picket_3_5',
]);

const FULL_HEIGHT_WALL_IDS = new Set([
  'arch_wall_straight_4',
  'arch_door_frame_entry',
  'arch_door_modular',
  'arch_garage_door_classic',
  'arch_garage_door_carriage',
  'arch_garage_door_modern_glass',
  'arch_garage_door_roll',
  'arch_window_casement',
  'arch_window_sash',
]);

const TRIMMABLE_WALL_IDS = new Set([
  'arch_wall_straight_4',
  'arch_trim_foundation_4',
  'arch_beam_horizontal_4',
  'arch_trim_wainscot_4',
]);

const WALL_TRIM_IDS = new Set([
  'arch_trim_wainscot_4',
  'kit_cabinet_upper_2',
  'cab_carcass_upper_2',
  'bath_mirror_cabinet',
  'liv_switch_wall',
  'arch_garage_switch_wall',
]);

const FLOOR_TILE_IDS = new Set(['arch_floor_tile_4x4', 'arch_porch_deck_4x4']);

const MAX_DRAG_SEGMENTS = 16;

export function getPlacementRole(spec: InteractiveAssetSpec): PlacementRole {
  if (spec.id === 'arch_beam_vertical_post') return 'beam_vertical';
  if (spec.id === 'arch_beam_horizontal_4') return 'beam_horizontal';
  if (WALL_TRIM_IDS.has(spec.id) || spec.mount === 'wall') return 'wall_trim';
  if (spec.mount === 'ceiling') return 'floor_object';
  if (WALL_LINEAR_IDS.has(spec.id)) return 'wall_linear';
  if (FLOOR_TILE_IDS.has(spec.id)) return 'floor_tile';
  if (spec.phase === 'props' || spec.id === 'liv_lamp_table') return 'surface_prop';
  return 'floor_object';
}

/** Whether left-click-and-drag stretches a continuous multi-segment run for this asset. */
export function isLinearDragSpec(spec: InteractiveAssetSpec): boolean {
  return (
    spec.id === 'arch_wall_straight_4' ||
    spec.id === 'arch_trim_foundation_4' ||
    spec.id === 'arch_beam_horizontal_4' ||
    spec.id === 'arch_trim_wainscot_4' ||
    spec.id === 'ext_fence_picket_4' ||
    spec.id === 'kit_cabinet_base_2' ||
    spec.id === 'cab_carcass_base_2' ||
    spec.id === 'cab_carcass_upper_2' ||
    spec.id === 'kit_counter_sink_3' ||
    spec.id === 'kit_cabinet_upper_2' ||
    spec.id === 'town_counter_shop_4'
  );
}

/** Default vertical elevation above groundY for wall-mounted / overhead layered items. */
export function defaultLayerElevationFt(spec: InteractiveAssetSpec): number {
  if (spec.id === 'arch_roof_gable_cutaway') return 8.0;
  if (spec.id === 'arch_beam_horizontal_4') return 7.45;
  if (spec.id === 'kit_cabinet_upper_2' || spec.id === 'cab_carcass_upper_2') return 4.6;
  if (spec.id === 'bath_mirror_cabinet') return 4.2;
  if (spec.id === 'liv_switch_wall' || spec.id === 'arch_garage_switch_wall') return 4.0;
  if (spec.mount === 'ceiling') return spec.mountHeightFt ?? Math.max(0, 8 - spec.heightFt);
  return spec.mountHeightFt ?? 0;
}

/**
 * Computes the best world (x, z) aim point for an object at `targetY` (ground, wall-mount, or overhead).
 * - Intersects the camera ray with the horizontal plane at `y = targetY` (so looking up at an overhead
 *   beam/roof/cabinet places it right where you're looking instead of shooting far away on the ground plane).
 * - If the ray is nearly parallel to `targetY` or points away from it, falls back cleanly to a comfortable
 *   build distance along the ray's horizontal direction (or ground plane when looking down).
 */
export function computeElevatedAimXZ(
  rayOrigin: readonly [number, number, number],
  rayDir: readonly [number, number, number],
  playerXZ: readonly [number, number],
  groundY: number,
  targetY: number,
  maxReachFt = 26,
  clampToPlayer = true
): [number, number] {
  const [ox, oy, oz] = rayOrigin;
  const [dx, dy, dz] = rayDir;
  const [px, pz] = playerXZ;

  let hitX: number | null = null;
  let hitZ: number | null = null;

  // 1. Primary: intersect the object's actual placement plane (y = targetY)
  if (Math.abs(dy) > 0.04) {
    const t = (targetY - oy) / dy;
    if (t > 0.5 && t <= maxReachFt * 1.4) {
      hitX = ox + dx * t;
      hitZ = oz + dz * t;
    }
  }

  // 2. Secondary (if looking downward while holding an overhead item): intersect ground plane
  if (hitX === null && targetY > groundY + 0.2 && dy < -0.04) {
    const tG = (groundY - oy) / dy;
    if (tG > 0.5 && tG <= maxReachFt * 1.4) {
      hitX = ox + dx * tG;
      hitZ = oz + dz * tG;
    }
  }

  // 3. Fallback (ray nearly horizontal): place at a comfortable 6.5 ft ahead along ray XZ
  if (hitX === null || hitZ === null) {
    const hLen = Math.hypot(dx, dz);
    const dirX = hLen > 1e-4 ? dx / hLen : 0;
    const dirZ = hLen > 1e-4 ? dz / hLen : -1;
    hitX = px + dirX * 6.5;
    hitZ = pz + dirZ * 6.5;
  }

  // Clamp within comfortable build reach around the avatar
  if (clampToPlayer) {
    const relX = hitX - px;
    const relZ = hitZ - pz;
    const dist = Math.hypot(relX, relZ);
    if (dist > maxReachFt) {
      const k = maxReachFt / dist;
      hitX = px + relX * k;
      hitZ = pz + relZ * k;
    }
  }

  return [hitX, hitZ];
}

/** Local (lx, ly, lz) -> World (x, y, z) under Three.js Y-up rotationY. */
export function localToWorld(
  origin: [number, number, number],
  rotY: number,
  lx: number,
  ly: number,
  lz: number
): [number, number, number] {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  return [
    origin[0] + lx * c + lz * s,
    origin[1] + ly,
    origin[2] - lx * s + lz * c,
  ];
}

function normalizeAngle(rad: number): number {
  let a = rad % (Math.PI * 2);
  if (a <= -Math.PI) a += Math.PI * 2;
  if (a > Math.PI) a -= Math.PI * 2;
  return a;
}

/** True when two Y rotations are parallel (within ~7°) modulo 180°, so 15° bends get miter caps. */
function isParallelRot(a: number, b: number): boolean {
  const d = Math.abs(normalizeAngle(a - b));
  return d < 0.12 || Math.abs(d - Math.PI) < 0.12;
}

/** Effective half-width of a placed wall/segment accounting for auto-trim scaleX. */
function effectiveHalfWidth(item: PlacedItemLite, spec: InteractiveAssetSpec): number {
  return spec.footprintFt[0] * (item.scaleX ?? 1) * 0.5;
}

/** Project a 2D point (px, pz) onto segment A->B. Returns parameter t in [0,1], closest point, and distance. */
function projectPointToSegment2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): { t: number; cx: number; cz: number; dist: number; segLen: number } {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  const segLen = Math.sqrt(lenSq);
  if (lenSq < 1e-6) {
    return { t: 0, cx: ax, cz: az, dist: Math.hypot(px - ax, pz - az), segLen: 0 };
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
  const cx = ax + abx * t;
  const cz = az + abz * t;
  return { t, cx, cz, dist: Math.hypot(px - cx, pz - cz), segLen };
}

/** Collect all visual snap points near `focusXZ` that are relevant to `placingSpec`. */
export function collectVisualSnapPoints(
  items: readonly PlacedItemLite[],
  placingSpec: InteractiveAssetSpec,
  focusXZ: [number, number],
  maxDistFt = 16
): VisualSnapPoint[] {
  const role = getPlacementRole(placingSpec);
  const points: VisualSnapPoint[] = [];

  for (const item of items) {
    const dx = item.position[0] - focusXZ[0];
    const dz = item.position[2] - focusXZ[1];
    if (dx * dx + dz * dz > maxDistFt * maxDistFt) continue;

    const spec = getInteractiveAssetSpec(item.specId);
    if (!spec) continue;
    const hostRole = getPlacementRole(spec);
    const halfW = effectiveHalfWidth(item, spec);
    const halfD = spec.footprintFt[1] * 0.5;

    // 1. Wall & Fence end snaps + T-junction midline snaps + face/top snaps
    if (hostRole === 'wall_linear') {
      const axisX = Math.cos(item.rotationY);
      const axisZ = -Math.sin(item.rotationY);

      if (role === 'wall_linear' || role === 'beam_vertical') {
        const leftPos = localToWorld(item.position, item.rotationY, -halfW, 0, 0);
        const rightPos = localToWorld(item.position, item.rotationY, halfW, 0, 0);
        points.push(
          {
            id: `${item.uid}:endL`,
            kind: 'wall_end',
            pos: leftPos,
            rotY: item.rotationY,
            dirX: -axisX,
            dirZ: -axisZ,
            sourceUid: item.uid,
          },
          {
            id: `${item.uid}:endR`,
            kind: 'wall_end',
            pos: rightPos,
            rotY: item.rotationY,
            dirX: axisX,
            dirZ: axisZ,
            sourceUid: item.uid,
          }
        );

        // Mid-wall T-junction snap point so perpendicular walls visibly lock onto the middle of existing walls
        if (role === 'wall_linear' && FULL_HEIGHT_WALL_IDS.has(spec.id)) {
          points.push({
            id: `${item.uid}:teeMid`,
            kind: 'wall_tee',
            pos: [item.position[0], item.position[1], item.position[2]],
            rotY: item.rotationY,
            dirX: Math.sin(item.rotationY),
            dirZ: Math.cos(item.rotationY),
            sourceUid: item.uid,
          });
        }
      }

      // Wall-face layering snaps (beams, wainscot, wall cabinets, mirrors, switches)
      if (role === 'wall_trim' || role === 'beam_vertical') {
        const faceOffset = halfD + (role === 'beam_vertical' ? 0.12 : 0.01);
        const frontNormalX = Math.sin(item.rotationY);
        const frontNormalZ = Math.cos(item.rotationY);
        const frontPos = localToWorld(item.position, item.rotationY, 0, 0, faceOffset);
        const backPos = localToWorld(item.position, item.rotationY, 0, 0, -faceOffset);
        points.push(
          {
            id: `${item.uid}:faceF`,
            kind: 'wall_face',
            pos: frontPos,
            rotY: item.rotationY,
            dirX: frontNormalX,
            dirZ: frontNormalZ,
            sourceUid: item.uid,
          },
          {
            id: `${item.uid}:faceB`,
            kind: 'wall_face',
            pos: backPos,
            rotY: normalizeAngle(item.rotationY + Math.PI),
            dirX: -frontNormalX,
            dirZ: -frontNormalZ,
            sourceUid: item.uid,
          }
        );
      }

      // Top-of-wall horizontal beam snaps
      if (role === 'beam_horizontal' && FULL_HEIGHT_WALL_IDS.has(spec.id)) {
        const topPos = localToWorld(item.position, item.rotationY, 0, 7.45, 0);
        points.push({
          id: `${item.uid}:top`,
          kind: 'wall_top',
          pos: topPos,
          rotY: item.rotationY,
          dirX: axisX,
          dirZ: axisZ,
          sourceUid: item.uid,
        });
      }
    }

    // 2. Horizontal beam end-to-end snaps
    if (hostRole === 'beam_horizontal' && role === 'beam_horizontal') {
      const axisX = Math.cos(item.rotationY);
      const axisZ = -Math.sin(item.rotationY);
      const leftPos = localToWorld(item.position, item.rotationY, -halfW, 0, 0);
      const rightPos = localToWorld(item.position, item.rotationY, halfW, 0, 0);
      points.push(
        {
          id: `${item.uid}:bEndL`,
          kind: 'beam_end',
          pos: leftPos,
          rotY: item.rotationY,
          dirX: -axisX,
          dirZ: -axisZ,
          sourceUid: item.uid,
        },
        {
          id: `${item.uid}:bEndR`,
          kind: 'beam_end',
          pos: rightPos,
          rotY: item.rotationY,
          dirX: axisX,
          dirZ: axisZ,
          sourceUid: item.uid,
        }
      );
    }

    // 3. Floor / Porch tile edge snaps
    if (hostRole === 'floor_tile' && role === 'floor_tile') {
      const step = spec.footprintFt[0];
      const offsets: [string, number, number][] = [
        ['E', step, 0],
        ['W', -step, 0],
        ['S', 0, step],
        ['N', 0, -step],
      ];
      for (const [tag, ox, oz] of offsets) {
        const p = localToWorld(item.position, item.rotationY, ox, 0, oz);
        points.push({
          id: `${item.uid}:fl_${tag}`,
          kind: 'floor_edge',
          pos: p,
          rotY: item.rotationY,
          dirX: ox !== 0 ? Math.sign(ox) : 0,
          dirZ: oz !== 0 ? Math.sign(oz) : 0,
          sourceUid: item.uid,
        });
      }
    }

    // 4. Surface prop sockets (Socket_ItemPlace_XX)
    if (role === 'surface_prop' && spec.sockets.length > 0) {
      for (const sock of spec.sockets) {
        if (sock.kind !== 'item_place') continue;
        const p = localToWorld(
          item.position,
          item.rotationY,
          sock.localPos[0],
          sock.localPos[1],
          sock.localPos[2]
        );
        points.push({
          id: `${item.uid}:${sock.nodeName}`,
          kind: 'surface',
          pos: p,
          rotY: item.rotationY,
          dirX: 0,
          dirZ: 1,
          sourceUid: item.uid,
        });
      }
    }
  }

  return points;
}

/** Resolve final ghost transform from raw world aim point, applying magnetic snap points when enabled. */
export function resolveGhostPlacement(
  rawAim: [number, number, number],
  baseRotY: number,
  elevationOffsetFt: number,
  placingSpec: InteractiveAssetSpec,
  items: readonly PlacedItemLite[],
  snapEnabled: boolean,
  manualRotateOverride = false
): GhostPlacementResult {
  const role = getPlacementRole(placingSpec);
  const defaultY = rawAim[1] + defaultLayerElevationFt(placingSpec) + elevationOffsetFt;

  if (snapEnabled && items.length > 0) {
    const candidates = collectVisualSnapPoints(items, placingSpec, [rawAim[0], rawAim[2]], 18);
    const snapRadius = role === 'surface_prop' ? 1.8 : role === 'wall_trim' ? 2.1 : 2.0;

    let best: VisualSnapPoint | null = null;
    let bestDist = snapRadius;

    for (const sp of candidates) {
      // Only allow wall_tee snap when the ghost is rotated perpendicular to the host wall
      if (sp.kind === 'wall_tee' && isParallelRot(baseRotY, sp.rotY)) continue;
      const dist = Math.hypot(sp.pos[0] - rawAim[0], sp.pos[2] - rawAim[2]);
      if (dist < bestDist) {
        bestDist = dist;
        best = sp;
      }
    }

    if (best) {
      const halfW = placingSpec.footprintFt[0] * 0.5;

      if (role === 'wall_linear' && best.kind === 'wall_end') {
        // Best-fit autorule: auto-continue host wall direction & facing until user presses R;
        // once user presses R (manualRotateOverride), their chosen angle ALWAYS wins (including 180° flips).
        const chosenRot = manualRotateOverride ? baseRotY : best.rotY;
        if (!manualRotateOverride || isParallelRot(baseRotY, best.rotY)) {
          return {
            position: [
              best.pos[0] + best.dirX * halfW,
              best.pos[1] + elevationOffsetFt,
              best.pos[2] + best.dirZ * halfW,
            ],
            rotationY: chosenRot,
            snapped: true,
            snapKind: 'wall_end',
            snapPointPos: best.pos,
            snapLabel: manualRotateOverride ? 'Wall Seam Snap (Custom)' : 'Wall Seam Snap',
          };
        } else {
          const ax = Math.cos(baseRotY);
          const az = -Math.sin(baseRotY);
          const toAimX = rawAim[0] - best.pos[0];
          const toAimZ = rawAim[2] - best.pos[2];
          const sign = toAimX * ax + toAimZ * az >= 0 ? 1 : -1;
          return {
            position: [
              best.pos[0] + ax * sign * halfW,
              best.pos[1] + elevationOffsetFt,
              best.pos[2] + az * sign * halfW,
            ],
            rotationY: baseRotY,
            snapped: true,
            snapKind: 'wall_end',
            snapPointPos: best.pos,
            snapLabel: '90° Wall Corner Snap',
          };
        }
      }

      if (role === 'wall_linear' && best.kind === 'wall_tee') {
        // Snap the new perpendicular wall's end directly onto the host wall's centerline
        const ax = Math.cos(baseRotY);
        const az = -Math.sin(baseRotY);
        const toAimX = rawAim[0] - best.pos[0];
        const toAimZ = rawAim[2] - best.pos[2];
        const sign = toAimX * ax + toAimZ * az >= 0 ? 1 : -1;
        return {
          position: [
            best.pos[0] + ax * sign * halfW,
            best.pos[1] + elevationOffsetFt,
            best.pos[2] + az * sign * halfW,
          ],
          rotationY: baseRotY,
          snapped: true,
          snapKind: 'wall_tee',
          snapPointPos: best.pos,
          snapLabel: 'T-Junction Wall Snap',
        };
      }

      if (role === 'beam_vertical' && (best.kind === 'wall_end' || best.kind === 'wall_face')) {
        return {
          position: [best.pos[0], best.pos[1] + elevationOffsetFt, best.pos[2]],
          rotationY: manualRotateOverride ? baseRotY : best.rotY,
          snapped: true,
          snapKind: best.kind,
          snapPointPos: best.pos,
          snapLabel: best.kind === 'wall_end' ? 'Wall Corner Post Snap' : 'Wall Face Beam Snap',
        };
      }

      if (role === 'beam_horizontal') {
        if (best.kind === 'wall_top') {
          return {
            position: [best.pos[0], best.pos[1] + elevationOffsetFt, best.pos[2]],
            rotationY: manualRotateOverride ? baseRotY : best.rotY,
            snapped: true,
            snapKind: 'wall_top',
            snapPointPos: best.pos,
            snapLabel: 'Wall Header Beam Snap',
          };
        }
        if (best.kind === 'beam_end') {
          return {
            position: [
              best.pos[0] + best.dirX * halfW,
              best.pos[1] + elevationOffsetFt,
              best.pos[2] + best.dirZ * halfW,
            ],
            rotationY: manualRotateOverride ? baseRotY : best.rotY,
            snapped: true,
            snapKind: 'beam_end',
            snapPointPos: best.pos,
            snapLabel: 'Beam End Snap',
          };
        }
      }

      if (role === 'wall_trim' && best.kind === 'wall_face') {
        const inset = placingSpec.wallInsetFt ?? 0;
        return {
          position: [
            best.pos[0] + best.dirX * inset,
            best.pos[1] + defaultLayerElevationFt(placingSpec) + elevationOffsetFt,
            best.pos[2] + best.dirZ * inset,
          ],
          rotationY: manualRotateOverride ? baseRotY : best.rotY,
          snapped: true,
          snapKind: 'wall_face',
          snapPointPos: [
            best.pos[0],
            best.pos[1] + defaultLayerElevationFt(placingSpec) + elevationOffsetFt,
            best.pos[2],
          ],
          snapLabel: 'Wall Layer Snap',
        };
      }

      if (role === 'floor_tile' && best.kind === 'floor_edge') {
        return {
          position: [best.pos[0], best.pos[1] + elevationOffsetFt, best.pos[2]],
          rotationY: manualRotateOverride ? baseRotY : best.rotY,
          snapped: true,
          snapKind: 'floor_edge',
          snapPointPos: best.pos,
          snapLabel: 'Floor Grid Snap',
        };
      }

      if (role === 'surface_prop' && best.kind === 'surface') {
        return {
          position: [best.pos[0], best.pos[1] + elevationOffsetFt, best.pos[2]],
          rotationY: baseRotY,
          snapped: true,
          snapKind: 'surface',
          snapPointPos: best.pos,
          snapLabel: 'Surface Socket Snap',
        };
      }
    }
  }

  // Grid fallback: 1 ft for architecture, 0.5 ft for furniture/props
  const grid = role === 'wall_linear' || role === 'floor_tile' ? 1.0 : 0.5;
  const gx = snapEnabled ? Math.round(rawAim[0] / grid) * grid : rawAim[0];
  const gz = snapEnabled ? Math.round(rawAim[2] / grid) * grid : rawAim[2];

  return {
    position: [gx, defaultY, gz],
    rotationY: baseRotY,
    snapped: false,
    snapKind: null,
    snapPointPos: null,
    snapLabel: null,
  };
}

/**
 * Compute a grab-and-drag run of wall / beam / trim / counter segments from `startCenter` toward `endPoint`.
 * Snaps the drag direction to accepted architectural angles (`angleStepDeg`: 15°, 45°, or 90°).
 * When `existingItems` is provided and the drag approaches or crosses an existing wall's centerline,
 * the final segment automatically snaps & trims flush onto that wall (no gaps or overshoot).
 */
export function computeLinearDragRun(
  startCenter: [number, number, number],
  endPoint: [number, number, number],
  spec: InteractiveAssetSpec,
  startRotY: number,
  existingItems?: readonly PlacedItemLite[],
  angleStepDeg: 15 | 45 | 90 = 15
): LinearDragRunResult {
  const step = Math.max(1.0, spec.footprintFt[0]);
  const dx = endPoint[0] - startCenter[0];
  const dz = endPoint[2] - startCenter[2];
  const dist = Math.hypot(dx, dz);

  if (dist < step * 0.55) {
    return {
      segments: [{ position: startCenter, rotationY: startRotY }],
      totalLengthFt: step,
      axisRotY: startRotY,
      snappedEndWall: false,
    };
  }

  // Snap drag direction to the nearest architectural angle (15°, 45°, or 90°).
  // In Three.js Y-up: local +X points along (cos(rotY), -sin(rotY)), so rotY = atan2(-dz, dx).
  const rawAngle = Math.atan2(-dz, dx);
  const stepRad = (angleStepDeg * Math.PI) / 180;
  const snappedRot = Math.round(rawAngle / stepRad) * stepRad;
  const dirX = Math.cos(snappedRot);
  const dirZ = -Math.sin(snappedRot);
  const axisRotY = normalizeAngle(snappedRot);

  // Back edge of the first segment (the true start of the wall line)
  const originEdgeX = startCenter[0] - dirX * (step * 0.5);
  const originEdgeZ = startCenter[2] - dirZ * (step * 0.5);

  const projectedSpan = Math.max(0, dx * dirX + dz * dirZ);
  const rawSpan = projectedSpan + step * 0.5;
  let targetTotalLen = Math.min(MAX_DRAG_SEGMENTS * step, rawSpan);
  let snappedEndWall = false;

  // Check if the drag ray approaches or hits an existing wall centerline along this angle
  if (existingItems && existingItems.length > 0 && TRIMMABLE_WALL_IDS.has(spec.id)) {
    let bestHitLen: number | null = null;
    const SNAP_TOL = 1.35;

    for (const item of existingItems) {
      if (Math.abs(item.position[1] - startCenter[1]) > 0.6) continue;
      const hostSpec = getInteractiveAssetSpec(item.specId);
      if (!hostSpec || !FULL_HEIGHT_WALL_IDS.has(hostSpec.id)) continue;

      const halfW = effectiveHalfWidth(item, hostSpec);
      const a = localToWorld(item.position, item.rotationY, -halfW, 0, 0);
      const b = localToWorld(item.position, item.rotationY, halfW, 0, 0);

      if (!isParallelRot(axisRotY, item.rotationY)) {
        // Ray-segment intersection in 2D: P(t) = originEdge + t * dir, Q(u) = a + u * (b - a)
        const sx = b[0] - a[0];
        const sz = b[2] - a[2];
        const denom = dirX * sz - dirZ * sx;
        if (Math.abs(denom) < 1e-5) continue;
        const qpx = a[0] - originEdgeX;
        const qpz = a[2] - originEdgeZ;
        const tRay = (qpx * sz - qpz * sx) / denom;
        const uSeg = (qpx * dirZ - qpz * dirX) / denom;
        const segLen = Math.hypot(sx, sz);
        const uPad = segLen > 0.1 ? 0.5 / segLen : 0.2;
        if (uSeg < -uPad || uSeg > 1 + uPad) continue;

        if (tRay >= 1.0 && tRay <= targetTotalLen + SNAP_TOL) {
          if (bestHitLen === null || tRay < bestHitLen) {
            bestHitLen = tRay;
          }
        }
      } else {
        // Co-linear host wall ahead on the same line: snap flush to its nearest end
        const perpX = -dirZ;
        const perpZ = dirX;
        const perpDelta = Math.abs(
          (item.position[0] - originEdgeX) * perpX + (item.position[2] - originEdgeZ) * perpZ
        );
        if (perpDelta > 0.45) continue;
        for (const endPt of [a, b]) {
          const lenToEnd =
            (endPt[0] - originEdgeX) * dirX + (endPt[2] - originEdgeZ) * dirZ;
          if (lenToEnd >= 1.0 && lenToEnd <= targetTotalLen + SNAP_TOL) {
            if (bestHitLen === null || lenToEnd < bestHitLen) {
              bestHitLen = lenToEnd;
            }
          }
        }
      }
    }

    if (bestHitLen !== null) {
      targetTotalLen = Math.min(MAX_DRAG_SEGMENTS * step, bestHitLen);
      snappedEndWall = true;
    }
  }

  const segments: LinearRunSegment[] = [];

  if (snappedEndWall) {
    const fullCount = Math.floor((targetTotalLen + 0.05) / step);
    const remainder = targetTotalLen - fullCount * step;

    for (let i = 0; i < fullCount; i++) {
      const centerDist = i * step + step * 0.5;
      segments.push({
        position: [
          originEdgeX + dirX * centerDist,
          startCenter[1],
          originEdgeZ + dirZ * centerDist,
        ],
        rotationY: axisRotY,
      });
    }

    if (remainder >= 0.45 && segments.length < MAX_DRAG_SEGMENTS) {
      const centerDist = fullCount * step + remainder * 0.5;
      segments.push({
        position: [
          originEdgeX + dirX * centerDist,
          startCenter[1],
          originEdgeZ + dirZ * centerDist,
        ],
        rotationY: axisRotY,
        scaleX: Number((remainder / step).toFixed(4)),
      });
    }

    const totalLen = Number(targetTotalLen.toFixed(1));
    return {
      segments:
        segments.length > 0
          ? segments
          : [{ position: startCenter, rotationY: axisRotY }],
      totalLengthFt: totalLen,
      axisRotY,
      snappedEndWall: true,
    };
  }

  // Standard angled drag: whole segments of length `step` along the snapped architectural angle
  const count = Math.min(MAX_DRAG_SEGMENTS, Math.max(1, Math.floor(projectedSpan / step) + 1));

  for (let i = 0; i < count; i++) {
    segments.push({
      position: [
        startCenter[0] + dirX * step * i,
        startCenter[1],
        startCenter[2] + dirZ * step * i,
      ],
      rotationY: axisRotY,
    });
  }

  return {
    segments,
    totalLengthFt: count * step,
    axisRotY,
    snappedEndWall: false,
  };
}

/**
 * Unified Wall-Graph Seam & Junction Blending:
 * Works identically whether walls were dragged together or built up separately later.
 * - Co-linear 180° joins: subtle X-overlap + flush plaster/trim seam bridge to erase bevel lines.
 * - L-Corners (end-to-end 90°), T-Junctions (end-to-midline 90°), and X-Crosses (midline-to-midline 90°):
 *   shared junction post cap at the exact intersection point.
 */
export function computeWallBlendMap(items: readonly PlacedItemLite[]): WallBlendInfo {
  const scaleXByUid: Record<string, number> = {};
  const cornerCaps: WallCornerCap[] = [];
  const seamBridges: WallSeamBridge[] = [];

  interface WallSeg {
    uid: string;
    rotY: number;
    heightFt: number;
    left: [number, number, number];
    right: [number, number, number];
  }

  const walls: WallSeg[] = [];
  for (const it of items) {
    const spec = getInteractiveAssetSpec(it.specId);
    if (!spec || !FULL_HEIGHT_WALL_IDS.has(spec.id)) continue;
    const halfW = effectiveHalfWidth(it, spec);
    walls.push({
      uid: it.uid,
      rotY: it.rotationY,
      heightFt: spec.heightFt,
      left: localToWorld(it.position, it.rotationY, -halfW, 0, 0),
      right: localToWorld(it.position, it.rotationY, halfW, 0, 0),
    });
  }

  const seenCorners = new Set<string>();
  const seenBridges = new Set<string>();
  const END_EPS = 0.45;
  const TEE_EPS = 0.48;

  const addCap = (x: number, y: number, z: number, heightFt: number, kind: 'corner' | 'tee' | 'cross') => {
    const key = `${Math.round(x * 4)}:${Math.round(y * 4)}:${Math.round(z * 4)}`;
    if (seenCorners.has(key)) return;
    seenCorners.add(key);
    cornerCaps.push({ key, position: [x, y, z], heightFt, kind });
  };

  for (let i = 0; i < walls.length; i++) {
    const a = walls[i];
    for (let j = i + 1; j < walls.length; j++) {
      const b = walls[j];
      if (Math.abs(a.left[1] - b.left[1]) > 0.5) continue;

      const maxH = Math.max(a.heightFt, b.heightFt);

      if (isParallelRot(a.rotY, b.rotY)) {
        // Check end-to-end co-linear joins
        const pairs: [[number, number, number], [number, number, number]][] = [
          [a.left, b.left],
          [a.left, b.right],
          [a.right, b.left],
          [a.right, b.right],
        ];
        for (const [pa, pb] of pairs) {
          const d = Math.hypot(pa[0] - pb[0], pa[2] - pb[2]);
          if (d > END_EPS) continue;
          scaleXByUid[a.uid] = 1.004;
          scaleXByUid[b.uid] = 1.004;
          const mx = (pa[0] + pb[0]) * 0.5;
          const my = (pa[1] + pb[1]) * 0.5;
          const mz = (pa[2] + pb[2]) * 0.5;
          const bKey = `${Math.round(mx * 4)}:${Math.round(my * 4)}:${Math.round(mz * 4)}`;
          if (!seenBridges.has(bKey)) {
            seenBridges.add(bKey);
            seamBridges.push({
              key: bKey,
              position: [mx, my, mz],
              rotationY: a.rotY,
              heightFt: maxH,
            });
          }
        }
      } else {
        // Perpendicular walls: detect L-corner (end-to-end), T-junction (end-to-midline), or X-cross!
        let matched = false;

        // 1. Check endpoints of A against segment B (covers L-corner + T-junction where A hits B)
        for (const pa of [a.left, a.right]) {
          const proj = projectPointToSegment2D(pa[0], pa[2], b.left[0], b.left[2], b.right[0], b.right[2]);
          if (proj.dist <= TEE_EPS) {
            const isEnd = proj.t < 0.08 || proj.t > 0.92;
            addCap(proj.cx, (pa[1] + b.left[1]) * 0.5, proj.cz, maxH, isEnd ? 'corner' : 'tee');
            matched = true;
          }
        }

        // 2. Check endpoints of B against segment A (covers T-junction where B hits A)
        if (!matched) {
          for (const pb of [b.left, b.right]) {
            const proj = projectPointToSegment2D(pb[0], pb[2], a.left[0], a.left[2], a.right[0], a.right[2]);
            if (proj.dist <= TEE_EPS) {
              const isEnd = proj.t < 0.08 || proj.t > 0.92;
              addCap(proj.cx, (pb[1] + a.left[1]) * 0.5, proj.cz, maxH, isEnd ? 'corner' : 'tee');
              matched = true;
            }
          }
        }

        // 3. Check 2D segment-segment interior intersection (X-cross)
        if (!matched) {
          const x1 = a.left[0], z1 = a.left[2], x2 = a.right[0], z2 = a.right[2];
          const x3 = b.left[0], z3 = b.left[2], x4 = b.right[0], z4 = b.right[2];
          const denom = (x1 - x2) * (z3 - z4) - (z1 - z2) * (x3 - x4);
          if (Math.abs(denom) > 1e-5) {
            const t = ((x1 - x3) * (z3 - z4) - (z1 - z3) * (x3 - x4)) / denom;
            const u = -((x1 - x2) * (z1 - z3) - (z1 - z2) * (x1 - x3)) / denom;
            if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
              addCap(x1 + t * (x2 - x1), (a.left[1] + b.left[1]) * 0.5, z1 + t * (z2 - z1), maxH, 'cross');
            }
          }
        }
      }
    }
  }

  return { scaleXByUid, cornerCaps, seamBridges };
}
