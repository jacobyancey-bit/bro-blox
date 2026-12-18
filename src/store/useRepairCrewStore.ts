import { create } from 'zustand';
import { hmrSingleton } from '../utils/hmrSingleton';
import { useGameStore } from './useGameStore';
import { useLifeStore } from './useLifeStore';
import {
  useWeatherStore,
  wallHealthKey,
  WallWeatherHealth,
} from './useWeatherStore';
import type { HouseBlueprint, WallSegment } from '../types/architecture';

export type RepairServiceType = 'tarp' | 'repair' | 'weatherproof';
export type RepairCrewPhase = 'arriving' | 'working' | 'departing';

export interface RepairWaypoint {
  wallId: string;
  label: string;
  x: number;
  z: number;
  faceAngle: number;
}

export interface RepairCrewJob {
  id: string;
  service: RepairServiceType;
  blueprintId: string;
  phase: RepairCrewPhase;
  waypoints: RepairWaypoint[];
  completedWallIds: string[];
  installRoofShingles: boolean;
  totalCost: number;
  startedAt: number;
}

export interface HomeInspectionSummary {
  totalWalls: number;
  healthyWalls: number;
  weatheredWalls: number;
  damagedWalls: number;
  failedWalls: number;
  exposedWalls: number;
  tarpedWalls: number;
  roofOpen: boolean;
  tarpTargetIds: string[];
  repairTargetIds: string[];
  weatherproofTargetIds: string[];
  quotes: {
    tarp: number;
    repair: number;
    weatherproof: number;
  };
}

function getExteriorWalls(blueprint: HouseBlueprint): WallSegment[] {
  const exterior = blueprint.walls.filter((w) => w.isExterior);
  return exterior.length > 0 ? exterior : blueprint.walls;
}

/**
 * Computes a stand point ~2.2 ft outside the midpoint of a wall facing the wall.
 */
export function computeWallWaypoint(wall: WallSegment, blueprint: HouseBlueprint): RepairWaypoint {
  const mx = (wall.start[0] + wall.end[0]) * 0.5;
  const mz = (wall.start[1] + wall.end[1]) * 0.5;
  const dx = wall.end[0] - wall.start[0];
  const dz = wall.end[1] - wall.start[1];
  const len = Math.max(0.1, Math.hypot(dx, dz));

  // Perpendicular normal candidates
  let nx = -dz / len;
  let nz = dx / len;

  // Point the normal AWAY from the house center so crew stands outside
  let cx = 0;
  let cz = 0;
  if (blueprint.walls.length > 0) {
    for (const w of blueprint.walls) {
      cx += (w.start[0] + w.end[0]) * 0.5;
      cz += (w.start[1] + w.end[1]) * 0.5;
    }
    cx /= blueprint.walls.length;
    cz /= blueprint.walls.length;
  }
  const toMidX = mx - cx;
  const toMidZ = mz - cz;
  if (nx * toMidX + nz * toMidZ < 0) {
    nx = -nx;
    nz = -nz;
  }

  const standX = mx + nx * 2.3;
  const standZ = mz + nz * 2.3;
  // Angle facing from stand point back toward wall midpoint
  const faceAngle = Math.atan2(mx - standX, mz - standZ);

  return {
    wallId: wall.id,
    label: wall.label || 'Wall',
    x: standX,
    z: standZ,
    faceAngle,
  };
}

export function getMinWallCondition(health?: WallWeatherHealth): number {
  if (!health) return 100;
  return Math.min(
    health.condition.framing,
    health.condition.sheathing,
    health.condition.insulation,
    health.condition.drywall
  );
}

/**
 * Inspects the active blueprint and weather store to summarize wall health and service quotes.
 */
export function inspectHomeForRepair(
  blueprint: HouseBlueprint,
  wallHealth: Record<string, WallWeatherHealth>,
  tarpedWalls: Record<string, boolean>,
  roofClosed: boolean
): HomeInspectionSummary {
  const extWalls = getExteriorWalls(blueprint);
  let healthyWalls = 0;
  let weatheredWalls = 0;
  let damagedWalls = 0;
  let failedWalls = 0;
  let exposedWalls = 0;
  let tarpedCount = 0;

  const tarpTargetIds: string[] = [];
  const repairTargetIds: string[] = [];
  const weatherproofTargetIds: string[] = [];

  for (const w of blueprint.walls) {
    const key = wallHealthKey(blueprint.id, w.id);
    const cond = getMinWallCondition(wallHealth[key]);
    const isTarped = !!tarpedWalls[key];

    if (cond >= 95) healthyWalls++;
    else if (cond >= 70) weatheredWalls++;
    else if (cond >= 30) damagedWalls++;
    else failedWalls++;

    if (cond < 95) {
      repairTargetIds.push(w.id);
    }

    if (isTarped) tarpedCount++;

    const needsEnvelope = w.isExterior && (!w.layers.hasSheathing || !w.layers.hasExteriorSiding);
    if (w.isExterior && !w.layers.hasExteriorSiding) {
      exposedWalls++;
      if (!isTarped) {
        tarpTargetIds.push(w.id);
      }
    }

    if (needsEnvelope || cond < 95) {
      weatherproofTargetIds.push(w.id);
    }
  }

  const roofOpen = !roofClosed;
  // If roof is open and no walls were queued for weatherproofing, queue the first exterior wall so crew visits the house
  if (roofOpen && weatherproofTargetIds.length === 0 && extWalls.length > 0) {
    weatherproofTargetIds.push(extWalls[0].id);
  }

  return {
    totalWalls: blueprint.walls.length,
    healthyWalls,
    weatheredWalls,
    damagedWalls,
    failedWalls,
    exposedWalls,
    tarpedWalls: tarpedCount,
    roofOpen,
    tarpTargetIds,
    repairTargetIds,
    weatherproofTargetIds,
    quotes: {
      tarp: tarpTargetIds.length > 0 ? Math.max(10, tarpTargetIds.length * 6) : 0,
      repair: repairTargetIds.length > 0 ? Math.max(15, repairTargetIds.length * 12) : 0,
      weatherproof:
        weatherproofTargetIds.length > 0 || roofOpen
          ? Math.max(30, weatherproofTargetIds.length * 16 + (roofOpen ? 20 : 0))
          : 0,
    },
  };
}

interface RepairCrewState {
  modalOpen: boolean;
  activeJob: RepairCrewJob | null;

  setModalOpen: (open: boolean) => void;
  dispatchCrew: (service: RepairServiceType) => { ok: boolean; message: string };
  setPhase: (phase: RepairCrewPhase) => void;
  completeWallWork: (wallId: string) => void;
  finishRoofWork: () => void;
  clearJob: () => void;
}

export const useRepairCrewStore = hmrSingleton('useRepairCrewStore', () => create<RepairCrewState>((set, get) => ({
  modalOpen: false,
  activeJob: null,

  setModalOpen: (open) => set({ modalOpen: open }),

  dispatchCrew: (service) => {
    if (get().activeJob) {
      return { ok: false, message: '🔧 HearthGuard crew is already on the way!' };
    }

    const game = useGameStore.getState();
    const weather = useWeatherStore.getState();
    const life = useLifeStore.getState();
    const bp = game.blueprint;

    const roofClosed = !!(game.showRoof && bp.roof?.hasShingles);
    const summary = inspectHomeForRepair(
      bp,
      weather.wallHealth,
      weather.tarpedWalls,
      roofClosed
    );

    const targetIds =
      service === 'tarp'
        ? summary.tarpTargetIds
        : service === 'repair'
        ? summary.repairTargetIds
        : summary.weatherproofTargetIds;

    const installRoof = service === 'weatherproof' && summary.roofOpen;
    if (targetIds.length === 0 && !installRoof) {
      return { ok: false, message: '✨ Your home does not need this service right now!' };
    }

    const cost = life.creative ? 0 : summary.quotes[service];
    if (!life.creative && game.roleplayCoins < cost) {
      return {
        ok: false,
        message: `You need ${cost} ⭐ (you have ${game.roleplayCoins} ⭐). Earn Stars in Jobs or toggle Creative Mode!`,
      };
    }

    // Deduct stars safely via useLifeStore
    if (cost > 0 && !life.spendCoins(cost)) {
      return {
        ok: false,
        message: `You need ${cost} ⭐ (you have ${game.roleplayCoins} ⭐).`,
      };
    }

    const waypoints: RepairWaypoint[] = targetIds
      .map((id) => bp.walls.find((w) => w.id === id))
      .filter((w): w is WallSegment => !!w)
      .map((w) => computeWallWaypoint(w, bp));

    const job: RepairCrewJob = {
      id: `crew-${Date.now().toString(36)}`,
      service,
      blueprintId: bp.id,
      phase: 'arriving',
      waypoints,
      completedWallIds: [],
      installRoofShingles: installRoof,
      totalCost: cost,
      startedAt: Date.now(),
    };

    set({ activeJob: job, modalOpen: false });
    const label =
      service === 'tarp'
        ? 'Emergency Tarp Crew'
        : service === 'repair'
        ? 'Storm Repair Crew'
        : 'Weatherproof & Restore Crew';
    game.showToast(`🚐 ${label} dispatched! Watch for the HearthGuard van on the street.`);
    return { ok: true, message: `${label} dispatched!` };
  },

  setPhase: (phase) =>
    set((state) => (state.activeJob ? { activeJob: { ...state.activeJob, phase } } : state)),

  completeWallWork: (wallId) => {
    const job = get().activeJob;
    if (!job || job.completedWallIds.includes(wallId)) return;

    const game = useGameStore.getState();
    const weather = useWeatherStore.getState();

    if (job.service === 'tarp') {
      weather.setWallTarped(job.blueprintId, wallId, true);
    } else if (job.service === 'repair') {
      weather.repairWall(job.blueprintId, wallId);
    } else if (job.service === 'weatherproof') {
      const wall = game.blueprint.walls.find((w) => w.id === wallId);
      if (wall && wall.isExterior) {
        if (!wall.layers.hasSheathing) game.installWallEnvelope(wallId, 'sheathing');
        if (!wall.layers.hasExteriorSiding) game.installWallEnvelope(wallId, 'siding');
      }
      weather.setWallTarped(job.blueprintId, wallId, false);
      weather.repairWall(job.blueprintId, wallId);
    }

    set({
      activeJob: {
        ...job,
        completedWallIds: [...job.completedWallIds, wallId],
      },
    });
  },

  finishRoofWork: () => {
    const job = get().activeJob;
    if (!job || !job.installRoofShingles) return;
    useGameStore.getState().installRoofShingles();
    set({
      activeJob: {
        ...job,
        installRoofShingles: false,
      },
    });
  },

  clearJob: () => set({ activeJob: null }),
})));
