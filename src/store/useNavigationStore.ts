import { create } from 'zustand';
import { hmrSingleton } from '../utils/hmrSingleton';
import { useGameStore } from './useGameStore';
import { useLifeStore } from './useLifeStore';
import { useDealershipStore } from './useDealershipStore';
import { useEconomyStore } from './useEconomyStore';
import { useEndGameStore } from './useEndGameStore';
import { useRepairCrewStore } from './useRepairCrewStore';

export type AppModalId =
  | 'character'
  | 'shop'
  | 'dealership'
  | 'economy'
  | 'grand_charter'
  | 'jobs'
  | 'repair_crew'
  | 'free_homes'
  | 'field_guide'
  | 'controls_help';

interface NavigationState {
  controlsHelpOpen: boolean;
  setControlsHelpOpen: (open: boolean) => void;
  /** Opens exactly one modal and closes all others so modals never stack or fight over Escape */
  openExclusiveModal: (id: AppModalId) => void;
  /** Closes every open modal across all stores in one call */
  closeAllModals: () => void;
  /** Returns true if any modal is currently open (useful for pausing WASD/canvas shortcuts) */
  isAnyModalOpen: () => boolean;
}

export const useNavigationStore = hmrSingleton('useNavigationStore', () =>
  create<NavigationState>((set, get) => ({
    controlsHelpOpen: false,

    setControlsHelpOpen: (open) => {
      if (open) get().closeAllModals();
      set({ controlsHelpOpen: open });
    },

    closeAllModals: () => {
      const game = useGameStore.getState();
      if (game.characterCreatorOpen) game.setCharacterCreatorOpen(false);
      if (game.jobsModalOpen) game.setJobsModalOpen(false);
      if (game.homesDrawerOpen) game.setHomesDrawerOpen(false);
      if (game.fieldGuideOpen) game.setFieldGuideOpen(false);

      const repair = useRepairCrewStore.getState();
      if (repair.modalOpen) repair.setModalOpen(false);

      const life = useLifeStore.getState();
      if (life.shopOpen) life.setShopOpen(false);

      const dealer = useDealershipStore.getState();
      if (dealer.modalOpen) dealer.setModalOpen(false);

      const econ = useEconomyStore.getState();
      if (econ.modalOpen) econ.setModalOpen(false);

      const end = useEndGameStore.getState();
      if (end.modalOpen) end.setModalOpen(false);

      if (get().controlsHelpOpen) set({ controlsHelpOpen: false });
    },

    openExclusiveModal: (id) => {
      get().closeAllModals();
      switch (id) {
        case 'character':
          useGameStore.getState().setCharacterCreatorOpen(true);
          break;
        case 'shop':
          useLifeStore.getState().setShopOpen(true, 'delivery');
          break;
        case 'dealership':
          useDealershipStore.getState().setModalOpen(true);
          break;
        case 'economy':
          useEconomyStore.getState().setModalOpen(true);
          break;
        case 'grand_charter':
          useEndGameStore.getState().setModalOpen(true);
          break;
        case 'jobs':
          useGameStore.getState().setJobsModalOpen(true);
          break;
        case 'repair_crew':
          useRepairCrewStore.getState().setModalOpen(true);
          break;
        case 'free_homes':
          useGameStore.getState().setHomesDrawerOpen(true);
          break;
        case 'field_guide':
          useGameStore.getState().setFieldGuideOpen(true);
          break;
        case 'controls_help':
          set({ controlsHelpOpen: true });
          break;
      }
    },

    isAnyModalOpen: () => {
      const game = useGameStore.getState();
      return (
        game.characterCreatorOpen ||
        game.jobsModalOpen ||
        game.homesDrawerOpen ||
        game.fieldGuideOpen ||
        useRepairCrewStore.getState().modalOpen ||
        useLifeStore.getState().shopOpen ||
        useDealershipStore.getState().modalOpen ||
        useEconomyStore.getState().modalOpen ||
        useEndGameStore.getState().modalOpen ||
        get().controlsHelpOpen
      );
    },
  }))
);

/**
 * Applies optional URL deep-links on startup (?mode=builder|architect, ?modal=character|shop|...).
 */
export function applyUrlRouteParams(): void {
  if (typeof window === 'undefined') return;
  const params = new URLSearchParams(window.location.search);
  const modeParam = params.get('mode');
  const modalParam = params.get('modal') as AppModalId | null;

  if (modeParam === 'builder' || modeParam === 'architect') {
    useGameStore.getState().setMode(modeParam);
  }
  if (
    modalParam &&
    [
      'character',
      'shop',
      'dealership',
      'economy',
      'grand_charter',
      'jobs',
      'repair_crew',
      'free_homes',
      'field_guide',
      'controls_help',
    ].includes(modalParam)
  ) {
    useNavigationStore.getState().openExclusiveModal(modalParam);
  }
}
