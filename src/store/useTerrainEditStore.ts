import { create } from 'zustand';
import { hmrSingleton } from '../utils/hmrSingleton';
import {
  BASE_GROUND_Y,
  getBaseGroundHeight,
  isRoadPoint,
  isWaterPoint,
  registerTerrainEditModifier,
} from '../world/terrain';

export const TERRAIN_EDITS_STORAGE_KEY = 'hearth_and_beam_terrain_edits_v1';

export type TerrainBrushMode = 'off' | 'raise' | 'lower' | 'flatten' | 'farm_plot';

export interface TerrainStamp {
  id: string;
  kind: Exclude<TerrainBrushMode, 'off'>;
  x: number;
  z: number;
  radius: number;
  /** Used by 'raise' (+ft) and 'lower' (-ft) */
  deltaY?: number;
  /** Used by 'flatten' and 'farm_plot' to level a buildable/farmable terrace */
  targetY?: number;
}

/** Smooth cubic Hermite falloff: 1 inside inner, 0 outside outer */
function smoothFalloff(d: number, inner: number, outer: number): number {
  if (d <= inner) return 1;
  if (d >= outer) return 0;
  const t = (d - inner) / (outer - inner);
  return 1 - t * t * (3 - 2 * t);
}

/**
 * Pure, deterministic evaluation of all player terrain stamps at world (x, z).
 * Applies each stamp in order so players can raise hills, carve hollows, flatten buildable
 * house pads, or till flat farm plots anywhere outside roads, water, and the starter house!
 */
export function evaluateTerrainStamps(
  x: number,
  z: number,
  baseY: number,
  stamps: readonly TerrainStamp[]
): number {
  let y = baseY;
  for (let i = 0; i < stamps.length; i++) {
    const s = stamps[i];
    const d = Math.hypot(x - s.x, z - s.z);
    if (d >= s.radius) continue;

    if (s.kind === 'raise' || s.kind === 'lower') {
      const w = smoothFalloff(d, s.radius * 0.12, s.radius);
      y += (s.deltaY ?? (s.kind === 'raise' ? 2.5 : -2.5)) * w;
    } else if (s.kind === 'flatten' || s.kind === 'farm_plot') {
      // Strictly flat inner terrace (60% of radius) + smooth feathered meadow skirt (60%..100%)
      const w = smoothFalloff(d, s.radius * 0.6, s.radius);
      const target = s.targetY ?? BASE_GROUND_Y;
      y = y * (1 - w) + target * w;
    }
  }
  // Clamp to safe playable bounds
  return Math.max(BASE_GROUND_Y - 4.5, Math.min(BASE_GROUND_Y + 55, y));
}

/** True if (x, z) is inside a player-tilled farm plot */
export function isInsideFarmPlot(x: number, z: number, stamps: readonly TerrainStamp[]): boolean {
  for (let i = 0; i < stamps.length; i++) {
    const s = stamps[i];
    if (s.kind !== 'farm_plot') continue;
    if (Math.hypot(x - s.x, z - s.z) <= s.radius * 0.62) return true;
  }
  return false;
}

/** Guard against accidentally deforming the starter house foundation, roads, or deep water */
export function canEditTerrainAt(x: number, z: number): { ok: boolean; reason?: string } {
  if (Math.abs(x) < 13.5 && Math.abs(z) < 11.5) {
    return { ok: false, reason: 'Cannot sculpt directly under your starter cottage foundation.' };
  }
  if (isRoadPoint(x, z)) {
    return { ok: false, reason: 'Keep asphalt roads level — sculpt beside the road instead.' };
  }
  if (isWaterPoint(x, z)) {
    return { ok: false, reason: 'Cannot sculpt inside Maple Creek or Pirate Cove water.' };
  }
  return { ok: true };
}

function loadStamps(): TerrainStamp[] {
  try {
    const raw = localStorage.getItem(TERRAIN_EDITS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TerrainStamp[]) : [];
  } catch {
    return [];
  }
}

function saveStamps(stamps: TerrainStamp[]): void {
  try {
    localStorage.setItem(TERRAIN_EDITS_STORAGE_KEY, JSON.stringify(stamps));
  } catch {
    // ignore storage quota errors
  }
}

function syncTerrainModifier(stamps: TerrainStamp[]): void {
  if (stamps.length === 0) {
    registerTerrainEditModifier(null);
  } else {
    const snapshot = stamps;
    registerTerrainEditModifier((x, z, baseY) => evaluateTerrainStamps(x, z, baseY, snapshot));
  }
}

interface TerrainEditState {
  brushMode: TerrainBrushMode;
  brushRadius: number;
  stamps: TerrainStamp[];
  /** Monotonic version counter so TerrainChunks & HeightfieldCollider rebuild immediately on edit */
  editVersion: number;

  setBrushMode: (mode: TerrainBrushMode) => void;
  setBrushRadius: (radius: number) => void;
  applyStampAt: (x: number, z: number) => { ok: boolean; message: string };
  undoLastStamp: () => void;
  resetAllEdits: () => void;
}

const initialStamps = loadStamps();
syncTerrainModifier(initialStamps);

export const useTerrainEditStore = hmrSingleton('useTerrainEditStore', () =>
  create<TerrainEditState>((set, get) => ({
    brushMode: 'off',
    brushRadius: 14,
    stamps: initialStamps,
    editVersion: initialStamps.length,

    setBrushMode: (mode) => set({ brushMode: mode }),
    setBrushRadius: (radius) => set({ brushRadius: Math.max(6, Math.min(30, radius)) }),

    applyStampAt: (x, z) => {
      const { brushMode, brushRadius, stamps, editVersion } = get();
      if (brushMode === 'off') return { ok: false, message: 'Select a terrain brush first.' };

      const check = canEditTerrainAt(x, z);
      if (!check.ok) return { ok: false, message: check.reason ?? 'Cannot edit terrain here.' };

      const currentY = evaluateTerrainStamps(x, z, getBaseGroundHeight(x, z), stamps);
      const stamp: TerrainStamp = {
        id: `ts-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        kind: brushMode,
        x: Math.round(x * 10) / 10,
        z: Math.round(z * 10) / 10,
        radius: brushRadius,
        ...(brushMode === 'raise' ? { deltaY: 2.4 } : {}),
        ...(brushMode === 'lower' ? { deltaY: -2.4 } : {}),
        ...(brushMode === 'flatten' || brushMode === 'farm_plot' ? { targetY: currentY } : {}),
      };

      const next = [...stamps, stamp];
      syncTerrainModifier(next);
      saveStamps(next);
      set({ stamps: next, editVersion: editVersion + 1 });

      const verb =
        brushMode === 'raise'
          ? 'Raised terrain'
          : brushMode === 'lower'
          ? 'Lowered terrain'
          : brushMode === 'flatten'
          ? 'Flattened buildable terrace'
          : 'Tilled fertile farm plot (ready for crops!)';
      return { ok: true, message: `⛰️ ${verb} (${brushRadius} ft radius).` };
    },

    undoLastStamp: () => {
      const { stamps, editVersion } = get();
      if (stamps.length === 0) return;
      const next = stamps.slice(0, -1);
      syncTerrainModifier(next);
      saveStamps(next);
      set({ stamps: next, editVersion: editVersion + 1 });
    },

    resetAllEdits: () => {
      syncTerrainModifier([]);
      saveStamps([]);
      set((s) => ({ stamps: [], editVersion: s.editVersion + 1 }));
    },
  }))
);
