/**
 * Lightweight Typed Game Event Bus.
 * Decouples cross-store reactions (Economy, End-Game, Sound, Tutorial) cleanly
 * without fragile module-import monkey-patching.
 */
export type GameEventMap = {
  jobCompleted: { jobId: string; baseReward: number };
  wallInstalled: { wallId: string; layer: string };
  charterClaimed: { architectName: string };
  playerFootstep: { surface: 'grass' | 'wood' | 'concrete'; running: boolean };
};

type Listener<K extends keyof GameEventMap> = (payload: GameEventMap[K]) => void;

type AnyListener = (payload: never) => void;

const listeners: Partial<Record<keyof GameEventMap, Set<AnyListener>>> = {};

export const gameEvents = {
  on<K extends keyof GameEventMap>(event: K, fn: Listener<K>): () => void {
    let set = listeners[event];
    if (!set) {
      set = new Set<AnyListener>();
      listeners[event] = set;
    }
    set.add(fn as AnyListener);
    return () => {
      listeners[event]?.delete(fn as AnyListener);
    };
  },

  emit<K extends keyof GameEventMap>(event: K, payload: GameEventMap[K]): void {
    const set = listeners[event];
    if (!set) return;
    for (const fn of set) {
      (fn as Listener<K>)(payload);
    }
  },
};
