import { create } from 'zustand';

/**
 * Contextual HUD (docs/GAME_FEEL_MATH.md section 7). While walking the screen shows almost nothing:
 * crosshair, context prompts, toasts and one Menu button. Everything else lives in the radial menu
 * (hold Tab or press Menu). `allPanels` brings back the old everything-on HUD for players who want it.
 */
interface HudState {
  radialOpen: boolean;
  allPanels: boolean;
  setRadialOpen: (open: boolean) => void;
  toggleAllPanels: () => void;
}

const saved = typeof localStorage !== 'undefined' && localStorage.getItem('hb.hud.allPanels') === '1';

export const useHudStore = create<HudState>((set, get) => ({
  radialOpen: false,
  allPanels: saved,
  setRadialOpen: (radialOpen) => set({ radialOpen }),
  toggleAllPanels: () => {
    const allPanels = !get().allPanels;
    try { localStorage.setItem('hb.hud.allPanels', allPanels ? '1' : '0'); } catch { /* private mode */ }
    set({ allPanels, radialOpen: false });
  },
}));
