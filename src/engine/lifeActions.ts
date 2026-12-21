import { useGameStore } from '../store/useGameStore';
import {
  getWorstWallCondition,
  useWeatherStore,
  wallHealthKey,
} from '../store/useWeatherStore';
import { useDealershipStore } from '../store/useDealershipStore';
import {
  useLifeStore,
  ActionMenu,
  MenuAction,
  PickTarget,
  CarriedFurniture,
  truckSlotsUsed,
} from '../store/useLifeStore';
import { cameraHandoff } from './cameraHandoff';
import { seatRootY } from './avatarPoseRig';
import { soundFX } from './soundEffects';
import { furnitureFootprints, Keyframe, resolveFurnitureCollision } from './furnitureCollision';
import { resolvePlayerWallCollision } from './collision';
import {
  FURNITURE_INTERACTIONS,
  FurnitureActionDef,
  FurnitureInteractable,
  MATERIALS,
  MATERIAL_ORDER,
  MaterialDef,
  MaterialId,
  MaterialTool,
  PALLET_POS,
  Pose,
  SeatSpot,
  TV_SEAT_TYPES,
  TRUCK_LEVELS,
  TRUCK_LOAD_RANGE,
  MATERIAL_SLOTS,
  LUMBER_COUNTER_POS,
  ELECTRONICS_COUNTER_POS,
} from '../data/interactions';

/**
 * The "brain" of the Life system: decides which action bubbles appear for whatever
 * the player clicked, and starts the matching activity (sit, sleep, hammer studs…).
 * BuilderController calls the handle* functions; InteractionController registers the pickers.
 */

/** How close (ft) the player must be to use something */
export const REACH_FT = 9;

/** Avatar root offset so the thighs rest flush on a seat of height `seatY` (derived from AVATAR_RIG_DIMENSIONS). */
const SEAT_ROOT = (seatY: number) => seatRootY(seatY);
/** Avatar root height when lying on a surface (half body thickness) */
const LIE_ROOT = (surfaceY: number) => surfaceY + 0.33;
/** Feet sit this far toward the foot of the bed so the body is centered on the mattress */
const LIE_FEET_OFFSET = 2.1;

type Furn = CarriedFurniture;
interface WallLike {
  id: string;
  label?: string;
  isExterior?: boolean;
  start: [number, number];
  end: [number, number];
  layers: {
    hasFraming: boolean;
    hasSheathing?: boolean;
    hasExteriorSiding?: boolean;
    hasInsulation: boolean;
    drywallPanels: boolean[];
    isMudded: boolean;
    isPrimed: boolean;
  };
}

// ---------------------------------------------------------------------------
// Pickers (registered by InteractionController, which owns the camera & scene)
// ---------------------------------------------------------------------------
export const lifePickers: {
  screen: ((clientX: number, clientY: number) => PickTarget | null) | null;
  crosshair: (() => PickTarget | null) | null;
  /** Last thing the mouse / crosshair was resting on */
  lastHover: PickTarget | null;
} = { screen: null, crosshair: null, lastHover: null };

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
const game = () => useGameStore.getState();
const life = () => useLifeStore.getState();
const toast = (msg: string) => game().showToast(msg);

/** Furniture-local (x, z) → world (x, z) */
export function localToWorld(item: Furn, lx: number, lz: number): [number, number] {
  const r = item.rotationY;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return [item.position[0] + lx * c + lz * s, item.position[2] - lx * s + lz * c];
}

const playerXZ = (): [number, number] => [cameraHandoff.playerPos.x, cameraHandoff.playerPos.z];
const dist2D = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function findFurniture(id: string): Furn | undefined {
  return (game().blueprint.furniture as unknown as Furn[]).find((f) => f.id === id);
}

function findWall(id: string): WallLike | undefined {
  return (game().blueprint.walls as unknown as WallLike[]).find((w) => w.id === id);
}

export function interactableFor(item: Furn): FurnitureInteractable | undefined {
  return FURNITURE_INTERACTIONS[item.type];
}

export function displayNameFor(item: Furn): string {
  return item.customName ?? interactableFor(item)?.name ?? item.type;
}

// ---------------------------------------------------------------------------
// Walls: what's the next building step?
// ---------------------------------------------------------------------------
export function wallRequirement(material: MaterialId, wall: WallLike): string | null {
  const L = wall.layers;
  const anyDrywall = L.drywallPanels.some(Boolean);
  switch (material) {
    case 'lumber':
      return L.hasFraming ? 'Already framed ✓' : null;
    case 'sheathing':
      if (!wall.isExterior) return 'OSB sheathing goes on exterior walls';
      if (!L.hasFraming) return 'Frame the studs first! 🪵';
      return L.hasSheathing ? 'Already sheathed ✓' : null;
    case 'siding':
      if (!wall.isExterior) return 'Exterior siding goes on outside walls';
      if (!L.hasFraming) return 'Frame the studs first! 🪵';
      return L.hasExteriorSiding ? 'Already has siding ✓' : null;
    case 'shingles': {
      const roof = game().blueprint.roof;
      if (!roof) return 'Add a roof frame first!';
      return roof.hasShingles ? 'Roof is already shingled ✓' : null;
    }
    case 'tarp': {
      const key = wallHealthKey(game().blueprint.id, wall.id);
      return useWeatherStore.getState().tarpedWalls[key] ? 'Already covered by a Blue Tarp ✓' : null;
    }
    case 'insulation':
      if (!L.hasFraming) return 'Frame the studs first! 🪵';
      return L.hasInsulation ? 'Already insulated ✓' : null;
    case 'drywall':
      if (!L.hasFraming) return 'Drywall needs studs to screw into — frame it first!';
      return L.drywallPanels.every(Boolean) ? 'All sheets are hung ✓' : null;
    case 'mud':
      if (!anyDrywall) return 'Hang drywall sheets first!';
      return L.isMudded ? 'Seams are already mudded ✓' : null;
    case 'primer':
      if (!anyDrywall) return 'Hang drywall first!';
      return L.isPrimed ? 'Already primed ✓' : null;
    default:
      return 'This material does not go on walls';
  }
}

const TOOL_TO_MATERIAL: Record<MaterialTool, MaterialId> = {
  hammer: 'lumber',
  sheathing: 'sheathing',
  siding: 'siding',
  shingles: 'shingles',
  tarp: 'tarp',
  insulate: 'insulation',
  drywall: 'drywall',
  mud: 'mud',
  primer: 'primer',
};

/** Places the avatar 2 ft in front of the wall, facing it, and plays the building animation. */
function startWallTask(wall: WallLike, mat: MaterialDef, panelIndex: number, point?: [number, number, number]) {
  if (!mat.wall) return;
  const [sx, sz] = wall.start;
  const [ex, ez] = wall.end;
  const dx = ex - sx;
  const dz = ez - sz;
  const len = Math.max(0.1, Math.hypot(dx, dz));
  const [px, pz] = playerXZ();
  const ref: [number, number] = point ? [point[0], point[2]] : [px, pz];
  const t = Math.max(0.05, Math.min(0.95, ((ref[0] - sx) * dx + (ref[1] - sz) * dz) / (len * len)));
  const cx = sx + dx * t;
  const cz = sz + dz * t;
  // Wall normal pointing toward the player
  let nx = -dz / len;
  let nz = dx / len;
  if ((px - cx) * nx + (pz - cz) * nz < 0) {
    nx = -nx;
    nz = -nz;
  }
  const ax = cx + nx * 2.0;
  const az = cz + nz * 2.0;
  const yaw = Math.atan2(-nx, -nz); // face the wall

  const wallDef = mat.wall;
  life().startActivity({
    actionId: `wall-${mat.id}`,
    label: wallDef.label,
    status: wallDef.status,
    icon: wallDef.icon,
    pose: wallDef.pose,
    anchor: [ax, 0, az],
    yaw,
    stand: [ax, az],
    path: [kf([ax, az], 0, yaw, 'stand', 0), kf([ax, az], 0, yaw, wallDef.pose, 0.25)],
    duration: wallDef.seconds,
    prop: 'sparkle',
    onComplete: () => installOnWall(wall.id, mat.id, panelIndex),
  });
  if (wallDef.tool === 'hammer') soundFX.playHammer();
}

/** Runs the real building step through the existing wall logic, then uses up the material. */
function installOnWall(wallId: string, material: MaterialId, panelIndex: number) {
  const mat = MATERIALS[material];
  if (!mat.wall) return;

  // Stage 3b envelope & tarp installers
  if (material === 'sheathing' || material === 'siding') {
    game().installWallEnvelope(wallId, material);
    if (material === 'siding') {
      const bpId = game().blueprint.id;
      const key = wallHealthKey(bpId, wallId);
      if (useWeatherStore.getState().tarpedWalls[key]) {
        useWeatherStore.getState().setWallTarped(bpId, wallId, false);
        life().addToPallet({ tarp: 1 });
      }
    }
    life().setCarry(null);
    life().addNeeds({ energy: -3, hygiene: -2 });
    return;
  }

  if (material === 'shingles') {
    game().installRoofShingles();
    life().setCarry(null);
    life().addNeeds({ energy: -4, hygiene: -2 });
    return;
  }

  if (material === 'tarp') {
    useWeatherStore.getState().setWallTarped(game().blueprint.id, wallId, true);
    life().setCarry(null);
    soundFX.playPop();
    toast('Draped the waterproof Blue Tarp — this wall is shielded from rain!');
    return;
  }

  const before = JSON.stringify(findWall(wallId)?.layers ?? {});
  const prevTool = game().activeTool;
  useGameStore.setState({ activeTool: mat.wall.tool as never });
  game().interactWithWallTool(wallId, panelIndex);
  useGameStore.setState({ activeTool: prevTool });
  const after = JSON.stringify(findWall(wallId)?.layers ?? {});
  if (before !== after) {
    life().setCarry(null);
    life().addNeeds({ energy: -3, hygiene: -2 });
  }
}

/** Runs an animated weather-damage repair task right on a wall */
function startWallRepairTask(
  wall: WallLike,
  consumeCarry: boolean,
  point?: [number, number, number]
) {
  const [sx, sz] = wall.start;
  const [ex, ez] = wall.end;
  const dx = ex - sx;
  const dz = ez - sz;
  const len = Math.max(0.1, Math.hypot(dx, dz));
  const [px, pz] = playerXZ();
  const ref: [number, number] = point ? [point[0], point[2]] : [px, pz];
  const t = Math.max(0.05, Math.min(0.95, ((ref[0] - sx) * dx + (ref[1] - sz) * dz) / (len * len)));
  const cx = sx + dx * t;
  const cz = sz + dz * t;
  let nx = -dz / len;
  let nz = dx / len;
  if ((px - cx) * nx + (pz - cz) * nz < 0) {
    nx = -nx;
    nz = -nz;
  }
  const ax = cx + nx * 2.0;
  const az = cz + nz * 2.0;
  const yaw = Math.atan2(-nx, -nz);

  life().startActivity({
    actionId: `repair-${wall.id}`,
    label: 'Repair Water Damage',
    status: 'Repairing water-damaged wall',
    icon: '🔧',
    pose: 'hammer',
    anchor: [ax, 0, az],
    yaw,
    stand: [ax, az],
    path: [kf([ax, az], 0, yaw, 'stand', 0), kf([ax, az], 0, yaw, 'hammer', 0.25)],
    duration: 2.5,
    prop: 'sparkle',
    onComplete: () => {
      useWeatherStore.getState().repairWall(game().blueprint.id, wall.id);
      if (consumeCarry) life().setCarry(null);
      life().addNeeds({ energy: -3, hygiene: -2 });
      soundFX.playHammer();
      toast(`Repaired "${wall.label ?? 'Wall'}" back to 100% condition!`);
    },
  });
  soundFX.playHammer();
}

// ---------------------------------------------------------------------------
// Furniture activities
// ---------------------------------------------------------------------------
function nearestSeatIndex(item: Furn, seats: SeatSpot[]): number {
  const p = playerXZ();
  // Prefer unobstructed seats (checking both the chair spot AND pulled-out room for dining chairs!)
  let bestOpen = -1;
  let bestOpenD = Infinity;
  let bestAny = 0;
  let bestAnyD = Infinity;
  seats.forEach((s, i) => {
    const w = localToWorld(item, s.x, s.z);
    const d = dist2D(w, p);
    if (d < bestAnyD) {
      bestAnyD = d;
      bestAny = i;
    }
    let seatClear = hasRoomToStand(w, item.id);
    if (seatClear && item.type === 'dining') {
      const yaw = item.rotationY + (s.yaw ?? 0);
      const pulled: [number, number] = [w[0] - Math.sin(yaw) * 1.3, w[1] - Math.cos(yaw) * 1.3];
      seatClear = hasRoomToStand(pulled, item.id);
    }
    if (seatClear && d < bestOpenD) {
      bestOpenD = d;
      bestOpen = i;
    }
  });
  return bestOpen !== -1 ? bestOpen : bestAny;
}

const shortestYaw = (from: number, to: number) => {
  let d = to - from;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return from + d;
};

const kf = (
  xz: [number, number],
  y: number,
  yaw: number,
  pose: string,
  dur: number,
  extra: Partial<Keyframe> = {}
): Keyframe => ({ x: xz[0], z: xz[1], y, yaw, pose, lie: 0, dur, ...extra });

interface ActivityPlacement {
  anchor: [number, number, number];
  yaw: number;
  stand: [number, number];
  path: Keyframe[];
  furnitureId: string;
}

/** Walk up to a seat, turn around, sit down. Dining chairs get pulled out and pushed back in. */
function seatPlacement(item: Furn, seatIndex: number, seatPose = 'sit'): ActivityPlacement {
  const def = interactableFor(item);
  const seat = def?.seats?.[seatIndex] ?? { x: 0, z: 0, y: 1.5 };
  const seatW = localToWorld(item, seat.x, seat.z);
  const yaw = item.rotationY + (seat.yaw ?? 0);
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  const rootY = SEAT_ROOT(seat.y);

  if (item.type === 'dining') {
    // Chair slides 1.3 ft back from the table; she stands beside it, pulls it out,
    // steps in front of it, sits, then scoots in with the chair.
    const PULL = 1.3;
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    const chairKey = `${item.id}:${seatIndex}`;
    const pulled: [number, number] = [seatW[0] - fx * PULL, seatW[1] - fz * PULL];
    const rawBeside: [number, number] = [pulled[0] + rx * 1.4, pulled[1] + rz * 1.4];
    const beside = findClearStandSpot(rawBeside, item.id);
    const inFront: [number, number] = [pulled[0] + fx * 0.85, pulled[1] + fz * 0.85];
    const faceChair = Math.atan2(pulled[0] - beside[0], pulled[1] - beside[1]);
    const path: Keyframe[] = [
      kf(beside, 0, faceChair, 'stand', 0, { chair: { key: chairKey, pull: 0 } }),
      kf(beside, 0, faceChair, 'pull', 0.55, { chair: { key: chairKey, pull: PULL } }),
      kf(inFront, 0, shortestYaw(faceChair, yaw), 'stand', 0.45, { chair: { key: chairKey, pull: PULL } }),
      kf(pulled, rootY, yaw, seatPose, 0.5, { chair: { key: chairKey, pull: PULL } }),
      kf(seatW, rootY, yaw, seatPose, 0.55, { chair: { key: chairKey, pull: 0 } }),
    ];
    return { anchor: [seatW[0], rootY, seatW[1]], yaw, stand: beside, path, furnitureId: item.id };
  }

  // Sofas & chairs: stand in front of the cushion facing it, turn around, sit back
  const fp = furnitureFootprints.get(item.id);
  const frontEdge = fp && !seat.yaw ? fp.lz + fp.hz - seat.z : 1.0;
  const out = Math.max(1.6, frontEdge + 1.05);
  const rawApproach: [number, number] = [seatW[0] + fx * out, seatW[1] + fz * out];
  const approach = findClearStandSpot(rawApproach, item.id);
  const faceSeat = yaw + Math.PI;
  const path: Keyframe[] = [
    kf(approach, 0, faceSeat, 'stand', 0),
    kf(approach, 0, shortestYaw(faceSeat, yaw), 'stand', 0.38),
    kf(seatW, rootY, yaw, seatPose, 0.6),
  ];
  return { anchor: [seatW[0], rootY, seatW[1]], yaw, stand: approach, path, furnitureId: item.id };
}

/** Is there room for her to stand here (not pressed into a wall or other furniture)? */
function hasRoomToStand(xz: [number, number], ignoreId: string): boolean {
  const g = game();
  const w = resolvePlayerWallCollision(xz[0], xz[1], 0.85, g.blueprint.walls, g.closedDoorIds);
  const f = resolveFurnitureCollision(w.x, w.z, 0.85, ignoreId);
  return Math.hypot(f.x - xz[0], f.z - xz[1]) < 0.2;
}

/** Finds the nearest unobstructed floor point around `preferred` so stand-ups never land inside furniture */
function findClearStandSpot(preferred: [number, number], ignoreId: string): [number, number] {
  if (hasRoomToStand(preferred, ignoreId)) return preferred;
  for (const r of [1.4, 2.4, 3.4, 4.4]) {
    for (let a = 0; a < 8; a++) {
      const ang = (a * Math.PI) / 4;
      const cand: [number, number] = [preferred[0] + Math.cos(ang) * r, preferred[1] + Math.sin(ang) * r];
      if (hasRoomToStand(cand, ignoreId)) return cand;
    }
  }
  const g = game();
  const w = resolvePlayerWallCollision(preferred[0], preferred[1], 0.85, g.blueprint.walls, g.closedDoorIds);
  const f = resolveFurnitureCollision(w.x, w.z, 0.85, ignoreId);
  return [f.x, f.z];
}

/** Beds & bathtubs: walk to a side with room, sit on the edge, swing the legs up and lie back */
function liePlacement(item: Furn, b: SeatSpot): ActivityPlacement {
  const fp = furnitureFootprints.get(item.id);
  const halfW = fp ? fp.hx : 2.5;
  const halfL = fp ? fp.hz : 3.5;
  const cx = fp ? fp.lx : 0;
  const cz = fp ? fp.lz : 0;
  const lieYaw = item.rotationY + (b.yaw ?? 0);
  // Offset feet along the actual lie direction (so daybeds with yaw=PI/2 lie along their length!)
  const offLocalX = Math.sin(b.yaw ?? 0) * LIE_FEET_OFFSET;
  const offLocalZ = Math.cos(b.yaw ?? 0) * LIE_FEET_OFFSET;
  const lieXZ = localToWorld(item, b.x + offLocalX, b.z + offLocalZ);
  const p = playerXZ();

  // Candidate sides: right, left, then the foot of the bed
  type Side = { stand: [number, number]; edge: [number, number]; faceIn: number; faceOut: number };
  const sides: Side[] = [1, -1].map((side) => ({
    stand: localToWorld(item, cx + side * (halfW + 1.1), b.z),
    edge: localToWorld(item, cx + side * Math.max(0.4, halfW - 0.75), b.z),
    faceIn: item.rotationY - side * (Math.PI / 2),
    faceOut: item.rotationY + side * (Math.PI / 2),
  }));
  const foot: Side = {
    stand: localToWorld(item, b.x, cz + halfL + 1.1),
    edge: localToWorld(item, b.x, cz + halfL - 0.75),
    faceIn: item.rotationY + Math.PI,
    faceOut: item.rotationY,
  };
  const open = sides
    .filter((sd) => hasRoomToStand(sd.stand, item.id))
    .sort((a, b2) => dist2D(a.stand, p) - dist2D(b2.stand, p));
  const pick = open[0] ?? foot;
  const safeStand = findClearStandSpot(pick.stand, item.id);

  const path: Keyframe[] = [
    kf(safeStand, 0, pick.faceIn, 'stand', 0),
    kf(safeStand, 0, shortestYaw(pick.faceIn, pick.faceOut), 'stand', 0.38),
    kf(pick.edge, SEAT_ROOT(b.y), pick.faceOut, 'sit', 0.55),
    kf(lieXZ, LIE_ROOT(b.y), shortestYaw(pick.faceOut, lieYaw), 'lie', 0.8, { lie: 1 }),
  ];
  return {
    anchor: [lieXZ[0], LIE_ROOT(b.y), lieXZ[1]],
    yaw: lieYaw,
    stand: safeStand,
    path,
    furnitureId: item.id,
  };
}

/** For "Watch TV": the nearest couch/chair that faces the TV, otherwise the floor in front of it */
function tvPlacement(tv: Furn): { placement: ActivityPlacement; pose: Pose } {
  const furniture = game().blueprint.furniture as unknown as Furn[];
  let best: { item: Furn; d: number } | null = null;
  for (const f of furniture) {
    if (!TV_SEAT_TYPES.includes(f.type)) continue;
    const def = interactableFor(f);
    if (!def?.seats) continue;
    const d = Math.hypot(f.position[0] - tv.position[0], f.position[2] - tv.position[2]);
    if (d > 18) continue;
    const fx = Math.sin(f.rotationY);
    const fz = Math.cos(f.rotationY);
    const tx = (tv.position[0] - f.position[0]) / Math.max(d, 0.01);
    const tz = (tv.position[2] - f.position[2]) / Math.max(d, 0.01);
    if (fx * tx + fz * tz < 0.35) continue;
    if (!best || d < best.d) best = { item: f, d };
  }
  if (best) {
    const def = interactableFor(best.item)!;
    return { placement: seatPlacement(best.item, Math.floor((def.seats!.length - 1) / 2)), pose: 'sit' };
  }
  return { placement: frontPlacement(tv, 6, true), pose: 'floorsit' };
}

/** Stand (or sit on the floor) in front of something, facing it */
function frontPlacement(item: Furn, dist: number, floor: boolean): ActivityPlacement {
  const rawXZ = localToWorld(item, 0, dist);
  const xz = findClearStandSpot(rawXZ, item.id);
  const yaw = Math.atan2(item.position[0] - xz[0], item.position[2] - xz[1]);
  const y = floor ? SEAT_ROOT(0.05) : 0;
  return {
    anchor: [xz[0], y, xz[1]],
    yaw,
    stand: xz,
    path: [kf(xz, 0, yaw, 'stand', 0), kf(xz, y, yaw, floor ? 'floorsit' : 'stand', floor ? 0.5 : 0.25)],
    furnitureId: item.id,
  };
}

function doFurnitureAction(item: Furn, def: FurnitureInteractable, act: FurnitureActionDef) {
  let placement: ActivityPlacement;
  let pose = act.pose;
  let propPos: [number, number, number] | undefined;

  switch (act.spot) {
    case 'seat': {
      const idx = nearestSeatIndex(item, def.seats ?? [{ x: 0, z: 0, y: 1.5 }]);
      placement = seatPlacement(item, idx, act.pose === 'eat' ? 'sit' : act.pose);
      if (act.prop === 'plate') {
        const seat = def.seats![idx];
        const [px, pz] = localToWorld(item, seat.x * 0.55, seat.z * 0.55);
        propPos = [px, 2.75, pz];
      }
      break;
    }
    case 'bed':
    case 'bed2': {
      const b = (act.spot === 'bed2' ? def.bed2 : def.bed) ?? { x: 0, z: 0, y: 2 };
      placement = liePlacement(item, b);
      break;
    }
    case 'center': {
      // Step into the shower from the front, then turn to face out
      const outside = localToWorld(item, 0, 2.8);
      const inside = localToWorld(item, 0, 0);
      placement = {
        anchor: [inside[0], 0, inside[1]],
        yaw: item.rotationY,
        stand: outside,
        path: [
          kf(outside, 0, item.rotationY + Math.PI, 'stand', 0),
          kf(inside, 0, item.rotationY + Math.PI, 'stand', 0.55),
          kf(inside, 0, shortestYaw(item.rotationY + Math.PI, item.rotationY), 'stand', 0.4),
        ],
        furnitureId: item.id,
      };
      break;
    }
    case 'tv': {
      const t = tvPlacement(item);
      placement = t.placement;
      pose = t.pose;
      break;
    }
    case 'floorFront':
      placement = frontPlacement(item, def.frontDist ?? 2, true);
      break;
    case 'front':
    default:
      placement = frontPlacement(item, def.frontDist ?? 2, false);
      break;
  }

  life().startActivity({
    actionId: act.id,
    label: act.label,
    status: act.status,
    icon: act.icon,
    pose,
    anchor: placement.anchor,
    yaw: placement.yaw,
    stand: placement.stand,
    path: placement.path,
    furnitureId: placement.furnitureId,
    duration: act.duration,
    perSecond: act.perSecond,
    onFinish: act.onFinish,
    endWhenFull: act.endWhenFull,
    prop: act.prop,
    propPos,
  });
}

// ---------------------------------------------------------------------------
// Carrying
// ---------------------------------------------------------------------------
function pickUpFurniture(item: Furn, def: FurnitureInteractable) {
  const bp = game().blueprint;
  useGameStore.setState({
    blueprint: { ...bp, furniture: (bp.furniture as unknown as Furn[]).filter((f) => f.id !== item.id) } as never,
  });
  life().setCarry({
    kind: 'furniture',
    item: { ...item },
    rolled: def.carryable?.rolled,
    dropLabel: def.carryable?.dropLabel ?? 'Set Down',
    name: displayNameFor(item),
  });
  soundFX.playPop();
}

/** Spot 2.5 ft in front of the avatar */
function frontOfPlayer(distance = 2.5): [number, number, number] {
  const yaw = cameraHandoff.avatarYaw;
  return [
    cameraHandoff.playerPos.x + Math.sin(yaw) * distance,
    0,
    cameraHandoff.playerPos.z + Math.cos(yaw) * distance,
  ];
}

export function handleSetDown(): boolean {
  const carry = life().carry;
  if (!carry) return false;
  const yaw = cameraHandoff.avatarYaw;

  // Next to the pallet? Put it back on the stack.
  if (carry.kind === 'material') {
    const p = playerXZ();
    if (dist2D(p, [PALLET_POS[0], PALLET_POS[2]]) < 9.5) {
      life().addToPallet({ [carry.material]: 1 });
      life().setCarry(null);
      soundFX.playPop();
      toast(`Put the ${MATERIALS[carry.material].name} back on the supply pallet.`);
      return true;
    }
    const [x, , z] = frontOfPlayer(carry.material === 'dropcloth' ? 4 : 2.5);
    const spread = carry.material === 'dropcloth';
    life().dropItem({ material: carry.material, x, z, yaw, spread });
    life().setCarry(null);
    soundFX.playPop();
    toast(
      spread
        ? 'Spread out the drop cloth to catch paint drips! Fold it up when you are done.'
        : `Set down the ${MATERIALS[carry.material].name}.`
    );
    return true;
  }

  // Furniture: put it back into the house
  const [x, , z] = frontOfPlayer(carry.rolled ? 3.5 : 2.5);
  const bp = game().blueprint;
  const placed: Furn = { ...carry.item, position: [x, 0, z], rotationY: yaw };
  useGameStore.setState({ blueprint: { ...bp, furniture: [...(bp.furniture as unknown as Furn[]), placed] } as never });
  life().setCarry(null);
  soundFX.playPop();
  toast(carry.rolled ? `Unrolled the ${carry.name}!` : `Set down the ${carry.name}.`);
  return true;
}

const handsFullReason = () => {
  const c = life().carry;
  if (!c) return undefined;
  const name = c.kind === 'material' ? MATERIALS[c.material].name : c.name;
  return `Hands full — set down the ${name} first (G)`;
};

// ---------------------------------------------------------------------------
// Menus
// ---------------------------------------------------------------------------
function anchorAbove(point: [number, number, number], lift = 1.2): [number, number, number] {
  return [point[0], Math.max(point[1] + lift, 2.6), point[2]];
}

export function buildMenu(target: PickTarget): ActionMenu | null {
  const carry = life().carry;
  const full = handsFullReason();

  if (target.kind === 'furniture') {
    const item = findFurniture(target.id);
    if (!item) return null;
    const def = interactableFor(item);
    if (!def) return null;
    const actions: MenuAction[] = def.actions.map((a) => ({
      key: a.id,
      label: a.label,
      icon: a.icon,
      disabledReason: full,
      run: () => doFurnitureAction(item, def, a),
    }));
    // In-home closets & gilded vanity let you open your Closet & Thread & Timber Boutique!
    if (
      item.type === 'wardrobe' ||
      item.type === 'dresser' ||
      item.type === 'shortcloset' ||
      item.type === 'vanity'
    ) {
      actions.unshift({
        key: 'open-closet',
        label: 'Change Outfit / Boutique',
        icon: '👗',
        run: () => game().setCharacterCreatorOpen(true),
      });
    }
    if (def.carryable) {
      actions.push({
        key: 'pickup',
        label: def.carryable.pickLabel,
        icon: def.carryable.rolled ? '🌀' : '🤲',
        disabledReason: full,
        run: () => pickUpFurniture(item, def),
      });
    }
    if (actions.length === 0) return null;
    return { target, title: displayNameFor(item), icon: def.icon, anchor: anchorAbove(target.point), actions };
  }

  if (target.kind === 'wall') {
    const wall = findWall(target.wallId);
    if (!wall) return null;
    const bpId = game().blueprint.id;
    const wKey = wallHealthKey(bpId, wall.id);
    const wState = useWeatherStore.getState();
    const isTarped = !!wState.tarpedWalls[wKey];
    const health = wState.wallHealth[wKey];
    const fullWall = game().blueprint.walls.find((w) => w.id === wall.id);
    const worst = fullWall ? getWorstWallCondition(fullWall, health) : { condition: 100, stage: 'new' as const, worstLayer: null };

    const actions: MenuAction[] = [];

    if (carry?.kind === 'material' && MATERIALS[carry.material].wall) {
      const mat = MATERIALS[carry.material];
      actions.push({
        key: 'install',
        label: mat.wall!.label,
        icon: mat.wall!.icon,
        disabledReason: wallRequirement(mat.id, wall) ?? undefined,
        run: () => startWallTask(wall, mat, target.panelIndex, target.point),
      });
    }

    // Stage 3b: Direct Repair Water Damage Action Bubble!
    if (worst.stage !== 'new') {
      const needsMaterial = worst.condition < 70 && !life().creative;
      const neededMat: MaterialId =
        worst.worstLayer === 'sheathing'
          ? 'sheathing'
          : worst.worstLayer === 'insulation'
            ? 'insulation'
            : worst.worstLayer === 'drywall'
              ? 'drywall'
              : 'lumber';
      const carryingRepairMat = carry?.kind === 'material' && carry.material === neededMat;
      const repairDisabled =
        needsMaterial && !carryingRepairMat
          ? `Carry ${MATERIALS[neededMat].name} to repair ${worst.stage} ${worst.worstLayer ?? 'wall'}`
          : undefined;

      actions.push({
        key: 'repair-weather',
        label:
          worst.condition >= 70
            ? `Dry & Patch (${worst.condition}%)`
            : `Repair ${worst.worstLayer ?? 'Wall'} (${worst.condition}%)`,
        icon: '🔧',
        disabledReason: repairDisabled,
        run: () => startWallRepairTask(wall, needsMaterial && carryingRepairMat, target.point),
      });
    }

    // Stage 3b: Pull off & reuse a draped Blue Tarp!
    if (isTarped) {
      actions.push({
        key: 'remove-tarp',
        label: 'Remove Blue Tarp',
        icon: '🟦',
        disabledReason: carry ? full : undefined,
        run: () => {
          useWeatherStore.getState().setWallTarped(bpId, wall.id, false);
          life().setCarry({ kind: 'material', material: 'tarp' });
          soundFX.playPop();
          toast('Pulled off the Blue Tarp — ready to reuse!');
        },
      });
    }

    if (carry) {
      actions.push({ key: 'setdown', label: 'Set Down', icon: '⬇️', run: () => handleSetDown() });
    }

    if (actions.length === 0) return null;

    return {
      target,
      title: wall.label ?? 'Wall',
      icon: isTarped ? '🟦' : '🧱',
      subtitle: wallProgressText(wall),
      anchor: anchorAbove(target.point, 0.6),
      actions,
    };
  }

  if (target.kind === 'pallet') {
    const { pallet, creative } = life();
    const actions: MenuAction[] = [];
    if (carry?.kind === 'material') {
      const m = carry.material;
      actions.push({
        key: 'putback',
        label: `Put Back ${MATERIALS[m].name}`,
        icon: '↩️',
        run: () => {
          life().addToPallet({ [m]: 1 });
          life().setCarry(null);
          soundFX.playPop();
        },
      });
    }
    for (const id of MATERIAL_ORDER) {
      const count = pallet[id] ?? 0;
      if (count <= 0 && !creative) continue;
      actions.push({
        key: `take-${id}`,
        label: creative ? MATERIALS[id].name : `${MATERIALS[id].name} (${count})`,
        icon: MATERIALS[id].icon,
        disabledReason: carry ? full : undefined,
        run: () => {
          if (!life().takeFromPallet(id)) return;
          life().setCarry({ kind: 'material', material: id });
          soundFX.playPop();
          const wallHint = MATERIALS[id].wall
            ? ` Walk to a wall and click it to ${MATERIALS[id].wall!.label.toLowerCase()}.`
            : ' Press G to spread it on the floor.';
          toast(`Picked up a ${MATERIALS[id].unit}!${wallHint}`);
        },
      });
    }
    actions.push({ key: 'shop', label: 'Order Supplies', icon: '🛒', run: () => life().setShopOpen(true) });
    const total = MATERIAL_ORDER.reduce((s, id) => s + (pallet[id] ?? 0), 0);
    return {
      target,
      title: 'Supply Pallet',
      icon: '📦',
      subtitle: creative ? 'Creative mode — free materials' : total === 0 ? 'Empty — order supplies to get building!' : 'Pick up what you need',
      anchor: [PALLET_POS[0], 4.2, PALLET_POS[2]],
      actions,
    };
  }

  if (target.kind === 'dropped') {
    const d = life().dropped.find((x) => x.id === target.id);
    if (!d) return null;
    const mat = MATERIALS[d.material];
    const actions: MenuAction[] = [];
    if (d.material === 'dropcloth' && d.spread) {
      actions.push({
        key: 'fold',
        label: 'Fold Up',
        icon: '🧺',
        disabledReason: full,
        run: () => {
          // Short folding animation, then it goes into your arms
          const yaw = Math.atan2(d.x - cameraHandoff.playerPos.x, d.z - cameraHandoff.playerPos.z);
          const [px, pz] = playerXZ();
          life().startActivity({
            actionId: 'fold',
            label: 'Fold Up',
            status: 'Folding the drop cloth',
            icon: '🧺',
            pose: 'fold',
            anchor: [px, 0, pz],
            yaw,
            stand: [px, pz],
            path: [kf([px, pz], 0, yaw, 'stand', 0), kf([px, pz], 0, yaw, 'fold', 0.25)],
            duration: 1.6,
            onComplete: () => {
              life().removeDropped(d.id);
              life().setCarry({ kind: 'material', material: 'dropcloth' });
            },
          });
        },
      });
    } else {
      if (d.material === 'dropcloth') {
        actions.push({
          key: 'spread',
          label: 'Spread Out',
          icon: '🟫',
          run: () => life().updateDropped(d.id, { spread: true }),
        });
      }
      actions.push({
        key: 'pickup',
        label: 'Pick Up',
        icon: '🤲',
        disabledReason: full,
        run: () => {
          life().removeDropped(d.id);
          life().setCarry({ kind: 'material', material: d.material });
          soundFX.playPop();
        },
      });
    }
    return { target, title: mat.name, icon: mat.icon, anchor: anchorAbove(target.point, 1.0), actions };
  }

  if (target.kind === 'truck') {
    const L = life();
    const g = game();
    const truckPos: [number, number] = [g.vehiclePositions.pickup.x, g.vehiclePositions.pickup.z];
    const cap = TRUCK_LEVELS[L.truckLevel].slots;
    const used = truckSlotsUsed();
    const nearPallet = dist2D(truckPos, [PALLET_POS[0], PALLET_POS[2]]) <= TRUCK_LOAD_RANGE;
    const pickupOwned = useDealershipStore.getState().isVehicleOwned('pickup');
    const actions: MenuAction[] = [
      pickupOwned
        ? {
            key: 'drive',
            label: 'Drive',
            icon: '🚗',
            disabledReason: carry ? full : undefined,
            run: () => game().setDrivingVehicleId('pickup'),
          }
        : {
            key: 'buy-truck',
            label: 'Buy at Dealership (220 ⭐)',
            icon: '🔒',
            run: () => useDealershipStore.getState().setModalOpen(true),
          },
    ];
    const cargoCount =
      Object.values(L.truckCargo).reduce((a, b) => a + (b ?? 0), 0) +
      Object.values(L.truckFurniture).reduce((a, b) => a + b, 0);
    if (cargoCount > 0) {
      actions.push({
        key: 'unload',
        label: 'Unload to Pallet',
        icon: '📦',
        disabledReason: nearPallet ? undefined : 'Park near your supply pallet to unload',
        run: () => toast(life().unloadTruck()),
      });
      for (const m of MATERIAL_ORDER) {
        if ((L.truckCargo[m] ?? 0) <= 0) continue;
        actions.push({
          key: `carry-${m}`,
          label: `Carry ${MATERIALS[m].name} (${L.truckCargo[m]})`,
          icon: MATERIALS[m].icon,
          disabledReason: carry ? full : undefined,
          run: () => {
            if (!life().takeFromTruck(m)) return;
            life().setCarry({ kind: 'material', material: m });
            soundFX.playPop();
          },
        });
      }
    }
    if (carry?.kind === 'material') {
      const m = carry.material;
      actions.push({
        key: 'load',
        label: `Load ${MATERIALS[m].name}`,
        icon: '⬆️',
        disabledReason: used + MATERIAL_SLOTS[m] > cap ? 'The rack is full!' : undefined,
        run: () => {
          useLifeStore.setState({ truckCargo: { ...life().truckCargo, [m]: (life().truckCargo[m] ?? 0) + 1 } });
          life().setCarry(null);
          soundFX.playPop();
        },
      });
    }
    return {
      target,
      title: "Builder's Pickup",
      icon: '🛻',
      subtitle: `${TRUCK_LEVELS[L.truckLevel].name}: ${used}/${cap} slots used`,
      anchor: anchorAbove(target.point, 1.5),
      actions,
    };
  }

  if (target.kind === 'counter') {
    const L = life();
    const g = game();
    const counterPos = target.store === 'lumber' ? LUMBER_COUNTER_POS : ELECTRONICS_COUNTER_POS;
    const truckHere =
      dist2D([g.vehiclePositions.pickup.x, g.vehiclePositions.pickup.z], [counterPos[0], counterPos[2]]) <= TRUCK_LOAD_RANGE;
    const actions: MenuAction[] = [
      {
        key: 'shop',
        label: target.store === 'lumber' ? 'Buy Materials' : 'Shop Appliances',
        icon: target.store === 'lumber' ? '🪵' : '📺',
        run: () => life().setShopOpen(true, target.store),
      },
    ];
    if (target.store === 'lumber') {
      TRUCK_LEVELS.forEach((lvl, i) => {
        if (i === 0) return;
        actions.push({
          key: `rack-${i}`,
          label: `${lvl.name} (${lvl.slots} slots) · ${lvl.price} ⭐`,
          icon: '🔧',
          disabledReason:
            i <= L.truckLevel ? 'Installed ✓' : i > L.truckLevel + 1 ? 'Install the smaller rack first' : undefined,
          run: () => toast(life().upgradeTruck(i).message),
        });
      });
    }
    return {
      target,
      title: target.store === 'lumber' ? 'Oak & Beam Sales Counter' : 'Bright Spark Electronics',
      icon: target.store === 'lumber' ? '🪵' : '📺',
      subtitle: truckHere ? '🛻 Your truck is parked here — ready to load!' : 'Park your pickup nearby so they can load it',
      anchor: [counterPos[0], 5.2, counterPos[2]],
      actions,
    };
  }

  return null;
}

function wallProgressText(wall: WallLike): string {
  const L = wall.layers;
  const hung = L.drywallPanels.filter(Boolean).length;
  return [
    L.hasFraming ? '✓ Studs' : '○ Studs',
    L.hasInsulation ? '✓ Insulation' : '○ Insulation',
    `${hung}/${L.drywallPanels.length} Drywall`,
    L.isMudded ? '✓ Mud' : '○ Mud',
    L.isPrimed ? '✓ Primer' : '○ Primer',
  ].join(' · ');
}

/** Short label for the hover tooltip */
export function hoverLabelFor(target: PickTarget): { label: string; icon: string } | null {
  if (target.kind === 'furniture') {
    const item = findFurniture(target.id);
    if (!item) return null;
    const def = interactableFor(item);
    if (!def || (def.actions.length === 0 && !def.carryable)) return null;
    return { label: displayNameFor(item), icon: def.icon };
  }
  if (target.kind === 'pallet') return { label: 'Supply Pallet', icon: '📦' };
  if (target.kind === 'truck') return { label: "Builder's Pickup", icon: '🛻' };
  if (target.kind === 'counter')
    return target.store === 'lumber'
      ? { label: 'Lumber Yard Counter', icon: '🪵' }
      : { label: 'Bright Spark Electronics', icon: '📺' };
  if (target.kind === 'dropped') {
    const d = life().dropped.find((x) => x.id === target.id);
    return d ? { label: MATERIALS[d.material].name, icon: MATERIALS[d.material].icon } : null;
  }
  if (target.kind === 'wall') {
    const c = life().carry;
    if (c?.kind !== 'material' || !MATERIALS[c.material].wall) return null;
    return { label: MATERIALS[c.material].wall!.label, icon: MATERIALS[c.material].wall!.icon };
  }
  return null;
}

export function targetInReach(target: PickTarget): boolean {
  const p = playerXZ();
  if (target.kind === 'pallet') return dist2D(p, [PALLET_POS[0], PALLET_POS[2]]) <= REACH_FT;
  if (target.kind === 'counter') {
    const c = target.store === 'lumber' ? LUMBER_COUNTER_POS : ELECTRONICS_COUNTER_POS;
    return dist2D(p, [c[0], c[2]]) <= REACH_FT;
  }
  if (target.kind === 'furniture') {
    const item = findFurniture(target.id);
    if (!item) return false;
    // Close to where you clicked, or close to the item itself
    return Math.min(dist2D(p, [target.point[0], target.point[2]]), dist2D(p, [item.position[0], item.position[2]])) <= REACH_FT;
  }
  return dist2D(p, [target.point[0], target.point[2]]) <= REACH_FT;
}

/** Opens the bubbles for a target (or explains why not). Returns true if the click was used. */
export function openMenuFor(target: PickTarget): boolean {
  const label = hoverLabelFor(target);
  if (!label) return false;
  if (!targetInReach(target)) {
    toast(`Walk a little closer to the ${label.label}!`);
    return true;
  }
  const menu = buildMenu(target);
  if (!menu) return false;
  life().openMenu(menu);
  return true;
}

// ---------------------------------------------------------------------------
// Input entry points used by BuilderController
// ---------------------------------------------------------------------------
/** Left click on the 3D view. Returns true if the Life system used it. */
export function handleWorldClick(locked: boolean, clientX: number, clientY: number): boolean {
  const L = life();
  if (L.menu) {
    L.closeMenu();
    return true;
  }
  if (L.activity) {
    toast('Press Space (or WASD) to get up first!');
    return true;
  }
  const target = locked ? lifePickers.crosshair?.() : lifePickers.screen?.(clientX, clientY);
  if (!target) return false;
  return openMenuFor(target);
}

/** [E] key. `stage` lets doors win over the "nearest furniture" fallback. */
export function handleInteractKey(stage: 'primary' | 'fallback'): boolean {
  const L = life();
  if (stage === 'primary') {
    if (L.menu) {
      const first = L.menu.actions.find((a) => !a.disabledReason);
      if (first) runMenuAction(first);
      return true;
    }
    if (L.activity) {
      L.endActivity();
      return true;
    }
    // Match the exact HUD prompt: use crosshair when pointer-locked, or hovered mouse target when unlocked!
    const locked = typeof document !== 'undefined' && !!document.pointerLockElement;
    const target = locked ? (lifePickers.crosshair?.() ?? lifePickers.lastHover) : (lifePickers.lastHover ?? lifePickers.crosshair?.() ?? null);
    if (target && dist2D(playerXZ(), [target.point[0], target.point[2]]) <= REACH_FT) {
      if (openMenuFor(target)) return true;
    }
    if (lifePickers.lastHover && L.hover?.inReach) return openMenuFor(lifePickers.lastHover);
    return false;
  }

  // Fallback: nearest usable furniture within 5 ft
  const p = playerXZ();
  let best: { item: Furn; d: number } | null = null;
  for (const f of game().blueprint.furniture as unknown as Furn[]) {
    const def = interactableFor(f);
    if (!def || (def.actions.length === 0 && !def.carryable)) continue;
    const d = dist2D(p, [f.position[0], f.position[2]]);
    if (d < 5 && (!best || d < best.d)) best = { item: f, d };
  }
  if (best) {
    return openMenuFor({
      kind: 'furniture',
      id: best.item.id,
      point: [best.item.position[0], best.item.position[1] + 1, best.item.position[2]],
    });
  }
  if (dist2D(p, [PALLET_POS[0], PALLET_POS[2]]) < 6) {
    return openMenuFor({ kind: 'pallet', point: PALLET_POS });
  }
  return false;
}

export function runMenuAction(a: MenuAction) {
  if (a.disabledReason) {
    toast(a.disabledReason);
    return;
  }
  life().closeMenu();
  a.run();
}

/**
 * Using a building tool (hammer, drywall…) on a wall in Play mode now needs the real material.
 * Returns true if handled (started the job, or explained what's missing).
 */
export function handleToolOnWall(
  tool: string,
  wallId: string,
  panelIndex: number,
  point: [number, number, number]
): boolean {
  if (!(tool in TOOL_TO_MATERIAL)) return false;
  const L = life();
  if (L.creative) return false; // Creative mode: classic free building
  if (L.activity) return true;
  const material = TOOL_TO_MATERIAL[tool as MaterialTool];
  const mat = MATERIALS[material];
  const wall = findWall(wallId);
  if (!wall) return true;
  const carry = L.carry;
  if (carry?.kind !== 'material' || carry.material !== material) {
    toast(`${mat.icon} You need a ${mat.unit}! Grab one from your 📦 supply pallet in the side yard (or order more in the 🛒 Shop).`);
    return true;
  }
  const blocked = wallRequirement(material, wall);
  if (blocked) {
    toast(blocked);
    return true;
  }
  startWallTask(wall, mat, panelIndex, point);
  return true;
}
