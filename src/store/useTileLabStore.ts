/**
 * Tile Lab UI state (`?tile-lab`): which approval step is under review, the grid overlay and the camera.
 * The lab's tiles live in useWorldTileStore (in memory only while the lab is open).
 */
import { create } from 'zustand';
import type { LabStep } from '../engine/tileLab';
import { hmrSingleton } from '../utils/hmrSingleton';

/** follow = the normal third-person camera; the others are fixed review shots. */
export type LabCameraMode = 'follow' | 'top' | 'iso' | 'close';

interface TileLabState {
  step: LabStep;
  showGrid: boolean;
  camera: LabCameraMode;
  /** Top-down camera height in feet: 44 frames the whole chunk; lower zooms in on the centre. */
  topHeightFt: number;
  /** Bumped by Reset lab; the scene rebuilds the world and re-spawns the avatar. */
  resetSeq: number;
  setStep: (step: LabStep) => void;
  setShowGrid: (on: boolean) => void;
  setCamera: (mode: LabCameraMode) => void;
  reset: () => void;
}

export const useTileLabStore = hmrSingleton('useTileLabStore', () =>
  create<TileLabState>((set) => ({
    step: 1,
    showGrid: true,
    camera: 'follow',
    topHeightFt: 44,
    resetSeq: 0,
    setStep: (step) => set({ step }),
    setShowGrid: (showGrid) => set({ showGrid }),
    setCamera: (camera) => set({ camera }),
    reset: () => set((s) => ({ resetSeq: s.resetSeq + 1 })),
  }))
);
