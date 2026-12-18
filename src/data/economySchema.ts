import { MaterialId } from './interactions';
import { JobId } from './jobs';

export type IndustryId =
  | 'timber'
  | 'bakery'
  | 'finishing'
  | 'garden'
  | 'logistics'
  | 'housing';

export type EmployeeNeedKey = 'food' | 'rest' | 'comfort' | 'housing';

/**
 * Employee Schema Ruleset:
 * Defines work pace (NPCs = 0.25x, Player = 1.0x = 4x NPC speed),
 * need drain, wage formula, and autonomous spending rules that drive town demand.
 */
export interface EmployeeSchemaRuleset {
  /** Regular NPC work pace relative to a player worker (0.25 = 1/4 pace) */
  npcBasePace: number;
  /** Player worker pace when joining an industry shift (1.0 = 4x an NPC) */
  playerWorkerPace: number;
  /** Minimum efficiency multiplier when an employee's needs are very low */
  minNeedEfficiency: number;
  /** Need drain per simulation tick while working */
  needDrainPerTick: Record<EmployeeNeedKey, number>;
  /** Spending thresholds & target industries that turn employee needs into real demand */
  spendingRules: {
    need: EmployeeNeedKey;
    triggerBelow: number;
    targetIndustry: IndustryId;
    cost: number;
    restoreAmount: number;
    label: string;
  }[];
  /** Base wage earned per production cycle before demand multipliers */
  baseNpcWagePerTick: number;
  /** Player wage earned per tick while clocked into a shift (scales with demand!) */
  basePlayerWagePerTick: number;
}

export const EMPLOYEE_SCHEMA_RULESET: EmployeeSchemaRuleset = {
  npcBasePace: 0.25,
  playerWorkerPace: 1.0,
  minNeedEfficiency: 0.4,
  needDrainPerTick: {
    food: 1.4,
    rest: 1.1,
    comfort: 0.7,
    housing: 0.5,
  },
  spendingRules: [
    {
      need: 'food',
      triggerBelow: 62,
      targetIndustry: 'bakery',
      cost: 4,
      restoreAmount: 36,
      label: 'bought warm cocoa & pastries',
    },
    {
      need: 'rest',
      triggerBelow: 55,
      targetIndustry: 'bakery',
      cost: 3,
      restoreAmount: 32,
      label: 'took a cozy coffee break',
    },
    {
      need: 'comfort',
      triggerBelow: 58,
      targetIndustry: 'garden',
      cost: 6,
      restoreAmount: 38,
      label: 'bought yard flowers & decor',
    },
    {
      need: 'housing',
      triggerBelow: 60,
      targetIndustry: 'housing',
      cost: 8,
      restoreAmount: 42,
      label: 'ordered home upkeep & repairs',
    },
  ],
  baseNpcWagePerTick: 2.2,
  basePlayerWagePerTick: 4.5,
};

export interface IndustrySchemaDef {
  id: IndustryId;
  name: string;
  shortName: string;
  icon: string;
  tier: 1 | 2 | 3;
  accentColor: string;
  description: string;
  /** Materials whose Shop price multiplier is driven by this industry's supply & demand */
  outputsMaterials: MaterialId[];
  /** Upstream industry required to grow before this spinoff unlocks or accelerates */
  builtOn?: {
    industryId: IndustryId;
    minLevel: number;
    reason: string;
  };
  /** Downstream industries that grow when this industry gets big */
  feedsInto: IndustryId[];
  /** Optional neighborhood job linked to this industry (running the job gives 4x pace!) */
  linkedJobId?: JobId;
  /** Base production units generated per 1.0 work pace per tick */
  baseOutputPerPace: number;
  /** Base town demand per tick at Level 1 */
  baseDemandPerTick: number;
  /** Growth XP required to level up (scales by level) */
  xpPerLevel: number;
  /** Default starting NPC count when unlocked */
  starterNpcs: number;
}

export const INDUSTRY_ORDER: IndustryId[] = [
  'timber',
  'bakery',
  'finishing',
  'garden',
  'logistics',
  'housing',
];

export const INDUSTRY_SCHEMAS: Record<IndustryId, IndustrySchemaDef> = {
  timber: {
    id: 'timber',
    name: 'Oak & Beam Timber Mill',
    shortName: 'Timber Mill',
    icon: '🪵',
    tier: 1,
    accentColor: '#c8714e',
    description:
      'Mills 2×4 lumber & OSB sheathing. Growing the mill unlocks Millwork & Finishing.',
    outputsMaterials: ['lumber', 'sheathing'],
    feedsInto: ['finishing', 'housing'],
    linkedJobId: 'lumber_delivery',
    baseOutputPerPace: 2.4,
    baseDemandPerTick: 1.4,
    xpPerLevel: 240,
    starterNpcs: 3,
  },
  bakery: {
    id: 'bakery',
    name: 'Maple Street Bakery & Cafe',
    shortName: 'Bakery & Cafe',
    icon: '🥐',
    tier: 1,
    accentColor: '#d9778c',
    description:
      'Feeds every worker in town! Keeps NPC food & rest high so all industries stay productive.',
    outputsMaterials: [],
    feedsInto: ['garden'],
    linkedJobId: 'cafe_barista',
    baseOutputPerPace: 2.6,
    baseDemandPerTick: 1.5,
    xpPerLevel: 220,
    starterNpcs: 2,
  },
  finishing: {
    id: 'finishing',
    name: 'Millwork, Siding & Paint Co.',
    shortName: 'Finishing & Paint',
    icon: '🎨',
    tier: 2,
    accentColor: '#8a5a83',
    description:
      'Builds off the Timber Mill to craft drywall, insulation, primer, mud, siding & shingles.',
    outputsMaterials: ['drywall', 'insulation', 'mud', 'primer', 'siding', 'shingles'],
    builtOn: {
      industryId: 'timber',
      minLevel: 2,
      reason: 'Spawns once Oak & Beam Timber Mill reaches Level 2',
    },
    feedsInto: ['logistics', 'housing'],
    linkedJobId: 'home_painter',
    baseOutputPerPace: 2.2,
    baseDemandPerTick: 1.6,
    xpPerLevel: 280,
    starterNpcs: 2,
  },
  garden: {
    id: 'garden',
    name: 'Bloom & Timber Garden & Decor',
    shortName: 'Garden & Decor',
    icon: '🌸',
    tier: 2,
    accentColor: '#5c7c66',
    description:
      'Builds off a thriving Cafe & workforce — supplies cozy yards, planters, and worker comfort.',
    outputsMaterials: [],
    builtOn: {
      industryId: 'bakery',
      minLevel: 2,
      reason: 'Spawns once Maple Street Bakery reaches Level 2',
    },
    feedsInto: ['housing'],
    linkedJobId: 'garden_delivery',
    baseOutputPerPace: 2.3,
    baseDemandPerTick: 1.3,
    xpPerLevel: 260,
    starterNpcs: 2,
  },
  logistics: {
    id: 'logistics',
    name: 'Hearth & Beam Supply & Tarps',
    shortName: 'Supply & Tarps',
    icon: '📦',
    tier: 3,
    accentColor: '#2563eb',
    description:
      'Spinoff of Millwork & Finishing — produces waterproof tarps, drop cloths & faster supply flow.',
    outputsMaterials: ['tarp', 'dropcloth'],
    builtOn: {
      industryId: 'finishing',
      minLevel: 2,
      reason: 'Spawns once Millwork & Finishing reaches Level 2',
    },
    feedsInto: ['housing'],
    baseOutputPerPace: 2.1,
    baseDemandPerTick: 1.2,
    xpPerLevel: 300,
    starterNpcs: 2,
  },
  housing: {
    id: 'housing',
    name: 'HearthGuard Builders & Housing',
    shortName: 'Builders & Housing',
    icon: '🏠',
    tier: 3,
    accentColor: '#b45309',
    description:
      'Builds off Finishing & Garden — satisfies town housing needs and attracts new NPC workers!',
    outputsMaterials: [],
    builtOn: {
      industryId: 'finishing',
      minLevel: 2,
      reason: 'Spawns once Millwork & Finishing reaches Level 2',
    },
    feedsInto: ['timber', 'bakery'],
    baseOutputPerPace: 2.0,
    baseDemandPerTick: 1.5,
    xpPerLevel: 340,
    starterNpcs: 2,
  },
};

export interface NpcEmployee {
  id: string;
  name: string;
  role: string;
  industryId: IndustryId;
  /** Fixed 0.25x base pace per schema ruleset */
  basePace: number;
  wallet: number;
  needs: Record<EmployeeNeedKey, number>;
  lastAction: string;
}

export const NPC_NAME_POOL = [
  'Clara',
  'Mateo',
  'Juniper',
  'Owen',
  'Hazel',
  'Nolan',
  'Bryn',
  'Theo',
  'Mila',
  'Samir',
  'Poppy',
  'Eli',
  'Nora',
  'Caleb',
  'Wren',
  'Silas',
  'Ivy',
  'Gabe',
];

export const INDUSTRY_ROLES: Record<IndustryId, string[]> = {
  timber: ['Sawyer', 'Lumber Grader', 'Mill Hand'],
  bakery: ['Baker', 'Barista', 'Pastry Chef'],
  finishing: ['Drywall Finisher', 'Paint Mixer', 'Millwright'],
  garden: ['Florist', 'Landscaper', 'Nursery Keeper'],
  logistics: ['Tarp Weaver', 'Dispatcher', 'Loader'],
  housing: ['Carpenter', 'Site Inspector', 'Roofer'],
};

/**
 * Computes an employee's effective work pace from their base 0.25x pace and current needs.
 */
export function computeEmployeeEffectivePace(emp: NpcEmployee): number {
  const avgNeed =
    (emp.needs.food + emp.needs.rest + emp.needs.comfort + emp.needs.housing) / 400;
  const eff =
    EMPLOYEE_SCHEMA_RULESET.minNeedEfficiency +
    (1 - EMPLOYEE_SCHEMA_RULESET.minNeedEfficiency) * Math.max(0, Math.min(1, avgNeed));
  return emp.basePace * eff;
}

/**
 * Converts an industry's stock-to-demand ratio into a clean Shop price multiplier (0.72x – 1.45x).
 */
export function computePriceMultiplier(stock: number, demand: number): number {
  const targetStock = Math.max(10, demand * 6);
  const ratio = stock / targetStock;
  if (ratio >= 1.5) return 0.75; // Booming surplus -> 25% discount
  if (ratio >= 1.1) return 0.88; // Healthy supply -> 12% discount
  if (ratio >= 0.75) return 1.0; // Balanced
  if (ratio >= 0.4) return 1.2; // Tight supply -> +20%
  return 1.4; // High demand / shortage -> +40%
}
