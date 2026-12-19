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
  /**
   * World tile placed by the player. `streak` counts placements within 1.5 s of each other (1 = fresh),
   * for pitch-escalating SFX. `tiles` is how many tiles changed (a Shift+click line places several).
   */
  /** stroke: part of a held brush stroke - 'lead' on its first dab, a light 'tick' for each later one. */
  tilePlaced: { assetId: string; layer: 'ground' | 'wall' | 'object'; tiles: number; streak: number; x: number; z: number; stroke?: StrokeSound };
  /** tiles: how many of this asset went in one action (an area demolish); 1 when omitted. */
  tileRemoved: { assetId: string; x: number; z: number; tiles?: number; stroke?: StrokeSound };
};

/** How a brush-stroke dab sounds: one soft lead hit when the stroke starts, then quiet ticks. */
export type StrokeSound = 'lead' | 'tick';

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
