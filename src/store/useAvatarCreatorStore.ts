/**
 * The compact Character Creator drawer: open state, tab, expression preview and the orbit camera.
 * Appearance edits go straight to the game store's character (`character.avatar`), which persists them.
 */
import { create } from 'zustand';
import { useGameStore } from './useGameStore';
import {
  AVATAR_PRESETS,
  applyAvatarToCharacter,
  characterToAvatar,
  exportAvatarAppearance,
  importAvatarAppearance,
  patchAvatarAppearance,
  randomAvatarAppearance,
  type AvatarAppearance,
} from '../engine/avatarAppearance';
import type { AvatarExpression } from '../engine/avatarExpression';

export type CreatorTab = 'face' | 'body' | 'hair' | 'outfit' | 'presets';
export type CreatorFocus = 'head' | 'body';

export const CREATOR_ORBIT_LIMITS = {
  pitchMin: -0.35,
  pitchMax: 0.9,
  distHead: [2.6, 7] as const,
  distBody: [5, 13] as const,
};

const DEFAULT_ORBIT = { yaw: 0.35, pitch: 0.12, dist: 4.4 };

interface AvatarCreatorState {
  open: boolean;
  tab: CreatorTab;
  /** Expression forced from the drawer's test buttons (null = live gameplay expression). */
  preview: AvatarExpression | null;
  focus: CreatorFocus;
  /** Orbit around the avatar: yaw 0 = straight in front of her face. */
  orbit: { yaw: number; pitch: number; dist: number };
  setOpen: (open: boolean) => void;
  toggle: () => void;
  setTab: (tab: CreatorTab) => void;
  setPreview: (e: AvatarExpression | null) => void;
  setFocus: (f: CreatorFocus) => void;
  orbitBy: (dYaw: number, dPitch: number) => void;
  zoomBy: (factor: number) => void;
  resetOrbit: () => void;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const distRange = (f: CreatorFocus) => (f === 'head' ? CREATOR_ORBIT_LIMITS.distHead : CREATOR_ORBIT_LIMITS.distBody);

export const useAvatarCreatorStore = create<AvatarCreatorState>((set, get) => ({
  open: false,
  tab: 'face',
  preview: null,
  focus: 'head',
  orbit: { ...DEFAULT_ORBIT },
  setOpen: (open) => {
    if (open === get().open) return;
    if (open) {
      if (typeof document !== 'undefined' && document.pointerLockElement) document.exitPointerLock();
      const game = useGameStore.getState();
      // The creator frames the live avatar, so she has to be on screen: play mode, third person.
      if (game.mode !== 'builder') game.setMode('builder');
      if (game.cameraPerspective !== 'third') game.setCameraPerspective('third');
      if (game.characterCreatorOpen) game.setCharacterCreatorOpen(false);
      set({ open, focus: 'head', orbit: { ...DEFAULT_ORBIT } });
    } else {
      set({ open, preview: null });
    }
  },
  toggle: () => get().setOpen(!get().open),
  setTab: (tab) => {
    set({ tab });
    // Outfit & Body frame the whole body, Face / Hair the head; Presets keeps the current framing.
    const focus = tab === 'outfit' || tab === 'body' ? 'body' : tab === 'presets' ? get().focus : 'head';
    if (focus !== get().focus) get().setFocus(focus);
  },
  setPreview: (preview) => set({ preview }),
  setFocus: (focus) => {
    const [lo, hi] = distRange(focus);
    set({ focus, orbit: { ...get().orbit, dist: focus === 'head' ? clamp(4.4, lo, hi) : clamp(8.5, lo, hi) } });
  },
  orbitBy: (dYaw, dPitch) => {
    const o = get().orbit;
    set({
      orbit: {
        ...o,
        yaw: o.yaw + dYaw,
        pitch: clamp(o.pitch + dPitch, CREATOR_ORBIT_LIMITS.pitchMin, CREATOR_ORBIT_LIMITS.pitchMax),
      },
    });
  },
  zoomBy: (factor) => {
    const o = get().orbit;
    const [lo, hi] = distRange(get().focus);
    set({ orbit: { ...o, dist: clamp(o.dist * factor, lo, hi) } });
  },
  resetOrbit: () => {
    const f = get().focus;
    set({ orbit: { ...DEFAULT_ORBIT, dist: f === 'head' ? 4.4 : 8.5 } });
  },
}));

// ── Appearance actions (write through the game store, which saves both keys) ──

export function currentAvatar(): AvatarAppearance {
  const c = useGameStore.getState().character;
  return c.avatar ?? characterToAvatar(c);
}

export function setAvatarAppearance(a: AvatarAppearance): void {
  const game = useGameStore.getState();
  const next = applyAvatarToCharacter(game.character, a);
  // The modular look is drawn by the Cozy avatar, not a pack model.
  game.updateCharacter({ ...next, animatedModelId: 'custom' });
}

export function patchAvatar(patch: Partial<AvatarAppearance>): void {
  setAvatarAppearance(patchAvatarAppearance(currentAvatar(), patch));
}

export function applyAvatarPreset(id: string): boolean {
  const p = AVATAR_PRESETS.find((x) => x.id === id);
  if (!p) return false;
  setAvatarAppearance({ ...p.appearance });
  return true;
}

export function randomizeAvatar(rand: () => number = Math.random): AvatarAppearance {
  const a = randomAvatarAppearance(rand);
  setAvatarAppearance(a);
  return a;
}

export function exportCurrentAvatar(): string {
  return exportAvatarAppearance(currentAvatar());
}

export function importAvatarText(text: string): { ok: true; warnings: string[] } | { ok: false; error: string } {
  const res = importAvatarAppearance(text, currentAvatar());
  if (!res.ok) return res;
  setAvatarAppearance(res.value);
  return { ok: true, warnings: res.warnings };
}
