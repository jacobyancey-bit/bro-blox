/**
 * Tile Lab UI state (`?tile-lab`): which approval step is under review, the grid overlay and the camera.
 * The lab's tiles live in useWorldTileStore, persisted to their own save (engine/tileLabSave.ts).
 */
import { create } from 'zustand';
import { clearLabSave } from '../engine/tileLabSave';
import type { LabStep } from '../engine/tileLab';
import { hmrSingleton } from '../utils/hmrSingleton';

/** follow = the normal third-person camera; the others are fixed review shots (shot = shotPose). */
export type LabCameraMode = 'follow' | 'top' | 'iso' | 'close' | 'shot';

/** Cozy sky & ambient lighting presets for Tile Lab / Showcase viewing. */
export type LabLightingPreset = 'day' | 'golden' | 'night';

/** A review camera in lab-local feet (0…32 across the chunk; y above the floor). */
export interface LabShotPose {
  pos: [number, number, number];
  look: [number, number, number];
}

interface TileLabState {
  step: LabStep;
  showGrid: boolean;
  /** Floor overlay under every wall tile: colour = auto-tile role (and post / no post), bars = its mask. */
  wallOverlay: boolean;
  /** Floor overlay under every object: each covered 1 ft tile tinted, the anchor tile marked. */
  footprintOverlay: boolean;
  /** Floor overlay on ground tiles: amber exposed edges, emerald outer corners, cyan inner corners. */
  transitionOverlay: boolean;
  camera: LabCameraMode;
  lightingPreset: LabLightingPreset;
  /** Ambient & sun brightness multiplier (0.05..1.0) so players can dim the world to inspect lights */
  ambientBrightness: number;
  /** Top-down camera height in feet: 44 frames the whole chunk; lower zooms in on the centre. */
  topHeightFt: number;
  shotPose: LabShotPose;
  /** Bumped by Reset lab; the scene rebuilds the world and re-spawns the avatar. */
  resetSeq: number;
  /** Whether the legacy right-hand developer debug inspector is visible (toggled via F3). */
  devInspectorOpen: boolean;
  setStep: (step: LabStep) => void;
  setShowGrid: (on: boolean) => void;
  setWallOverlay: (on: boolean) => void;
  setFootprintOverlay: (on: boolean) => void;
  setTransitionOverlay: (on: boolean) => void;
  setCamera: (mode: LabCameraMode) => void;
  setLightingPreset: (preset: LabLightingPreset) => void;
  setAmbientBrightness: (brightness: number) => void;
  setDevInspectorOpen: (open: boolean) => void;
  toggleDevInspector: () => void;
  reset: () => void;
}

export const useTileLabStore = hmrSingleton('useTileLabStore', () =>
  create<TileLabState>((set) => ({
    step: 1,
    showGrid: true,
    wallOverlay: false,
    footprintOverlay: false,
    transitionOverlay: false,
    camera: 'follow',
    lightingPreset: 'day',
    ambientBrightness: 1,
    topHeightFt: 44,
    shotPose: { pos: [16, 5, 30], look: [16, 1, 16] },
    resetSeq: 0,
    devInspectorOpen:
      typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('dev'),
    setStep: (step) => set({ step }),
    setShowGrid: (showGrid) => set({ showGrid }),
    setWallOverlay: (wallOverlay) => set({ wallOverlay }),
    setFootprintOverlay: (footprintOverlay) => set({ footprintOverlay }),
    setTransitionOverlay: (transitionOverlay) => set({ transitionOverlay }),
    setCamera: (camera) => set({ camera }),
    setLightingPreset: (lightingPreset) => set({ lightingPreset }),
    setAmbientBrightness: (ambientBrightness) =>
      set({ ambientBrightness: Math.max(0.05, Math.min(1, ambientBrightness)) }),
    setDevInspectorOpen: (devInspectorOpen) => set({ devInspectorOpen }),
    toggleDevInspector: () => set((s) => ({ devInspectorOpen: !s.devInspectorOpen })),
    /** Reset lab: forgets the saved lab, then reboots it empty. */
    reset: () => {
      clearLabSave();
      set((s) => ({ resetSeq: s.resetSeq + 1 }));
    },
  }))
);
