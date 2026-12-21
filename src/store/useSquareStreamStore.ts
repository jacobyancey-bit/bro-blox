/**
 * Phase 7 streaming state for `?square=stream`: the avatar's current square and the 3 × 3 window of
 * loaded squares around it. SquareStreamDriver (Scene) feeds it the avatar position every frame;
 * the state only changes when the current square does.
 */
import { create } from 'zustand';
import { hmrSingleton } from '../utils/hmrSingleton';
import {
  STREAM_RADIUS,
  STREAM_START_SQUARE,
  nextStreamCenter,
  squareKeyOf,
  streamWindow,
} from '../world/squareStream';
import type { WorldSquareCoord } from '../world/worldSquare';

interface SquareStreamState {
  center: WorldSquareCoord;
  loaded: WorldSquareCoord[];
  /** "sx,sz" of every loaded square, for quick lookups. */
  loadedKeys: ReadonlySet<string>;
  /** Bumped every time the window moves. */
  seq: number;
  /** Feed the avatar position; recentres the window once she is clearly inside a new square. */
  updateFromPosition: (x: number, z: number) => void;
  /** Jump the window straight to a square (warps, tests). */
  setCenter: (c: WorldSquareCoord) => void;
}

const windowState = (center: WorldSquareCoord) => {
  const loaded = streamWindow(center, STREAM_RADIUS);
  return { center, loaded, loadedKeys: new Set(loaded.map(squareKeyOf)) };
};

export const useSquareStreamStore = hmrSingleton('useSquareStreamStore', () =>
  create<SquareStreamState>((set, get) => ({
    ...windowState(STREAM_START_SQUARE),
    seq: 0,
    updateFromPosition: (x, z) => {
      const cur = get().center;
      const next = nextStreamCenter(cur, x, z);
      if (next !== cur) set({ ...windowState(next), seq: get().seq + 1 });
    },
    setCenter: (c) => {
      const cur = get().center;
      if (cur.sx === c.sx && cur.sz === c.sz) return;
      set({ ...windowState(c), seq: get().seq + 1 });
    },
  }))
);

/** True when square (sx, sz) is in the loaded window. */
export function isSquareLoaded(c: WorldSquareCoord): boolean {
  return useSquareStreamStore.getState().loadedKeys.has(squareKeyOf(c));
}
