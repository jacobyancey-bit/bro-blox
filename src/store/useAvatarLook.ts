/** The player's avatar: an approved look, saved in this browser. */
import { create } from 'zustand';
import { approvedLook, DEFAULT_LOOK, type AvatarLook, type Move } from '../engine/avatarRules';

const KEY = 'hearth_and_beam_avatar_look_v1';
const load = (): AvatarLook => {
  try { return approvedLook(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { return { ...DEFAULT_LOOK }; }
};
interface State {
  look: AvatarLook;
  open: boolean;
  /** A move being tried out in the avatar menu. */
  trying: Move | null;
  wear: (patch: Partial<AvatarLook>) => void;
  setOpen: (open: boolean) => void;
  tryMove: (m: Move | null) => void;
}
export const useAvatarLook = create<State>((set, get) => ({
  look: load(), open: false, trying: null,
  wear: (patch) => {
    const look = approvedLook({ ...get().look, ...patch });
    set({ look });
    try { localStorage.setItem(KEY, JSON.stringify(look)); } catch { /* storage blocked: the look lasts this visit */ }
  },
  setOpen: (open) => set({ open, trying: null }),
  tryMove: (trying) => set({ trying }),
}));
