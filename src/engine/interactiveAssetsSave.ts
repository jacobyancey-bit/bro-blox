import type { PlacedInteractiveAsset } from '../store/useInteractiveAssetsStore';
import type { DoorAssemblyPreset } from '../data/assets/structuralTypes';
import { getInteractiveAssetSpec } from '../data/assets';

import { DOWNTOWN_ACTIVE } from './downtown/flag';

/** The downtown demo keeps its own lot, so it can never overwrite a player's Tile Lab room. */
export const INTERACTIVE_ASSETS_STORAGE_KEY = DOWNTOWN_ACTIVE
  ? 'hearth_and_beam_downtown_lot_v1'
  : 'hearth_and_beam_interactive_assets_v1';
export const INTERACTIVE_ROOM_SAVE_KIND = 'hearth-beam-interactive-room';

export interface InteractiveRoomSave {
  kind: typeof INTERACTIVE_ROOM_SAVE_KIND;
  version: 1;
  savedAt: string;
  items: PlacedInteractiveAsset[];
  doorPresets: DoorAssemblyPreset[];
  activeDoorPresetId: string | null;
}

const getStorage = (): Storage | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
};

export function serializeInteractiveRoom(
  items: readonly PlacedInteractiveAsset[],
  doorPresets: readonly DoorAssemblyPreset[] = [],
  activeDoorPresetId: string | null = null
): InteractiveRoomSave {
  return {
    kind: INTERACTIVE_ROOM_SAVE_KIND,
    version: 1,
    savedAt: new Date().toISOString(),
    items: items.map((it) => ({
      uid: it.uid,
      specId: it.specId,
      position: [it.position[0], it.position[1], it.position[2]],
      rotationY: it.rotationY,
      ...(it.scaleX !== undefined ? { scaleX: it.scaleX } : {}),
      partStates: { ...it.partStates },
      ...(it.dimmerLevel !== undefined ? { dimmerLevel: it.dimmerLevel } : {}),
      ...(it.assembly
        ? {
            assembly: {
              slots: { ...it.assembly.slots },
              finishes: { ...it.assembly.finishes },
            },
          }
        : {}),
    })),
    doorPresets: doorPresets.map((p) => ({ ...p })),
    activeDoorPresetId,
  };
}

export function parseInteractiveRoomJson(input: unknown): {
  items: PlacedInteractiveAsset[];
  doorPresets: DoorAssemblyPreset[];
  activeDoorPresetId: string | null;
  skippedCount: number;
} {
  const raw = typeof input === 'string' ? (JSON.parse(input) as unknown) : input;
  if (!raw || typeof raw !== 'object') {
    throw new Error('Room save must be a JSON object');
  }
  const obj = raw as Partial<InteractiveRoomSave>;
  if (!Array.isArray(obj.items)) {
    throw new Error('Room save is missing items array');
  }

  let skippedCount = 0;
  const items: PlacedInteractiveAsset[] = [];
  for (const entry of obj.items) {
    if (
      !entry ||
      typeof entry.specId !== 'string' ||
      !Array.isArray(entry.position) ||
      entry.position.length !== 3 ||
      !getInteractiveAssetSpec(entry.specId)
    ) {
      skippedCount++;
      continue;
    }
    items.push({
      uid: typeof entry.uid === 'string' && entry.uid ? entry.uid : `ia-restored-${items.length + 1}`,
      specId: entry.specId,
      position: [Number(entry.position[0]) || 0, Number(entry.position[1]) || 0, Number(entry.position[2]) || 0],
      rotationY: Number(entry.rotationY) || 0,
      ...(typeof entry.scaleX === 'number' ? { scaleX: entry.scaleX } : {}),
      partStates: entry.partStates && typeof entry.partStates === 'object' ? { ...entry.partStates } : {},
      ...(typeof entry.dimmerLevel === 'number' ? { dimmerLevel: entry.dimmerLevel } : {}),
      ...(entry.assembly && typeof entry.assembly === 'object'
        ? {
            assembly: {
              slots:
                entry.assembly.slots && typeof entry.assembly.slots === 'object'
                  ? { ...entry.assembly.slots }
                  : {},
              finishes:
                entry.assembly.finishes && typeof entry.assembly.finishes === 'object'
                  ? { ...entry.assembly.finishes }
                  : {},
            },
          }
        : {}),
    });
  }

  const doorPresets = Array.isArray(obj.doorPresets)
    ? obj.doorPresets.filter((p): p is DoorAssemblyPreset => Boolean(p && typeof p.id === 'string'))
    : [];

  return {
    items,
    doorPresets,
    activeDoorPresetId: typeof obj.activeDoorPresetId === 'string' ? obj.activeDoorPresetId : null,
    skippedCount,
  };
}

export function saveInteractiveRoomToStorage(
  items: readonly PlacedInteractiveAsset[],
  doorPresets: readonly DoorAssemblyPreset[] = [],
  activeDoorPresetId: string | null = null
): boolean {
  const ls = getStorage();
  if (!ls) return false;
  try {
    const payload = serializeInteractiveRoom(items, doorPresets, activeDoorPresetId);
    ls.setItem(INTERACTIVE_ASSETS_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function loadInteractiveRoomFromStorage(): ReturnType<typeof parseInteractiveRoomJson> | null {
  const ls = getStorage();
  if (!ls) return null;
  const raw = ls.getItem(INTERACTIVE_ASSETS_STORAGE_KEY);
  if (!raw) return null;
  try {
    return parseInteractiveRoomJson(raw);
  } catch {
    return null;
  }
}

export function clearInteractiveRoomStorage(): void {
  getStorage()?.removeItem(INTERACTIVE_ASSETS_STORAGE_KEY);
}
