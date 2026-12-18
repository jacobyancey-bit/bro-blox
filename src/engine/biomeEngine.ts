import { FurnitureItem } from '../types/architecture';
import { SeasonId } from '../data/seasons';

export interface EmergentBiomeState {
  primaryBiomeName: string;
  primaryBiomeIcon: string;
  treeCount: number;
  blossomCount: number;
  bambooCount: number;
  farmCount: number;
  /** Extra trees spawned around the outer hills as the player plants trees */
  forestBonusTrees: number;
  /** Whether Sakura / Blossom clusters bloom along Maple Creek */
  blossomGladeActive: boolean;
  /** Whether Zen Bamboo groves sprout along the creek bank */
  bambooSanctuaryActive: boolean;
  /** Whether Golden Farmland hills appear */
  farmlandActive: boolean;
}

const TREE_TYPES = new Set(['mapletree', 'birchtree', 'plant']);
const BLOSSOM_TYPES = new Set(['sakuratree', 'flowerbush', 'flowerclump', 'planter']);
const BAMBOO_TYPES = new Set(['bamboo', 'paperlantern']);
const FARM_TYPES = new Set(['barn', 'coop', 'well', 'horse', 'llama', 'sheep', 'pig', 'cow']);

/**
 * Pure Emergent Biome Classifier:
 * Evaluates what the player has built and planted in the area to organically shape
 * the surrounding valley's forests, blossom groves, bamboo sanctuaries, and meadows.
 */
export function computeEmergentBiomes(
  furniture: FurnitureItem[],
  unlockedStreets: { west: boolean; east: boolean; south: boolean; farm: boolean },
  season: SeasonId
): EmergentBiomeState {
  let treeCount = 0;
  let blossomCount = 0;
  let bambooCount = 0;
  let farmCount = 0;

  for (const f of furniture) {
    if (TREE_TYPES.has(f.type)) treeCount++;
    if (BLOSSOM_TYPES.has(f.type)) blossomCount++;
    if (BAMBOO_TYPES.has(f.type)) bambooCount++;
    if (FARM_TYPES.has(f.type)) farmCount++;
  }

  const blossomGladeActive = blossomCount >= 2 || season === 'spring';
  const bambooSanctuaryActive = bambooCount >= 1;
  const farmlandActive = unlockedStreets.farm || farmCount >= 2;
  const forestBonusTrees = Math.min(24, treeCount * 4);

  let primaryBiomeName = 'Whispering Maple Valley';
  let primaryBiomeIcon = '🌲';

  if (bambooSanctuaryActive && bambooCount >= blossomCount) {
    primaryBiomeName = 'Bamboo Creek Sanctuary';
    primaryBiomeIcon = '🎋';
  } else if (blossomCount >= 2) {
    primaryBiomeName = 'Sakura Blossom Glade';
    primaryBiomeIcon = '🌸';
  } else if (farmlandActive) {
    primaryBiomeName = 'Golden Meadow Valley';
    primaryBiomeIcon = '🌾';
  } else if (season === 'winter') {
    primaryBiomeName = 'Frostpine Creek Valley';
    primaryBiomeIcon = '❄️';
  } else if (season === 'autumn') {
    primaryBiomeName = 'Amberleaf Creek Valley';
    primaryBiomeIcon = '🍂';
  }

  return {
    primaryBiomeName,
    primaryBiomeIcon,
    treeCount,
    blossomCount,
    bambooCount,
    farmCount,
    forestBonusTrees,
    blossomGladeActive,
    bambooSanctuaryActive,
    farmlandActive,
  };
}
