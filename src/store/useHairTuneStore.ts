import { create } from 'zustand';
import type { HairModelFit, LoadedHairModelId } from '../engine/hairModels';

/**
 * Temporary, session-only fine-tuning of the 3D hairstyles' fit (Hair tab sliders). Not saved: once a fit
 * looks right, "Copy fit" puts the line on the clipboard to paste into HAIR_MODELS (src/engine/hairModels.ts).
 */
interface HairTuneState {
  overrides: Partial<Record<LoadedHairModelId, Partial<HairModelFit>>>;
  setFit: (id: LoadedHairModelId, key: keyof HairModelFit, value: number) => void;
  resetFit: (id: LoadedHairModelId) => void;
}

export const useHairTuneStore = create<HairTuneState>((set) => ({
  overrides: {},
  setFit: (id, key, value) => set((s) => ({ overrides: { ...s.overrides, [id]: { ...s.overrides[id], [key]: value } } })),
  resetFit: (id) => set((s) => {
    const next = { ...s.overrides };
    delete next[id];
    return { overrides: next };
  }),
}));
