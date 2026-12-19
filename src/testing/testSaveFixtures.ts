import { SHOWCASE_BLUEPRINTS } from '../data/blueprints';
import { DEFAULT_CHARACTER } from '../types/character';
import type { FurnitureItem, HouseBlueprint, WallSegment } from '../types/architecture';

export interface TestSaveSnapshot {
  /** Schema version for forward-compatible JSON test saves */
  version: 1;
  /** Unique fixture ID (e.g. 'builder-mode-furnished') */
  id: string;
  /** Human-readable name shown in the QA Save Switcher */
  label: string;
  /** Category badge for quick scanning */
  category: 'Starter Phases' | 'Placement & Decor' | 'Builder Mode' | 'Character & Town' | 'Weather & Seasons';
  /** Short description of what this fixture sets up so testers know what to verify */
  description: string;
  /** Exact localStorage key -> string value pairs to write (keys omitted are cleared for clean isolation) */
  storage: Record<string, string>;
}

/**
 * All session keys managed by the Test Save system.
 * NOTE: `hearth_and_beam_saved_builds_v1` (the player's custom saved builds) is
 * intentionally EXCLUDED so test saves never wipe personal creations.
 */
export const MANAGED_TEST_SAVE_KEYS = [
  'hearth_and_beam_active_session_v1',
  'hearth_and_beam_character_v1',
  'hearth_and_beam_coins_v1',
  'hearth_and_beam_life_v1',
  'hearth_and_beam_starter_journey_v1',
  'hearth_and_beam_tutorial_v1',
  'hearth_and_beam_weather_v1',
  'hearth_and_beam_clock_v1',
  'hearth_and_beam_dealership_v1',
  'hearth_and_beam_economy_v1',
  'hearth_and_beam_endgame_v1',
  'hearth_and_beam_wardrobe_v1',
  'hearth_and_beam_terrain_edits_v1',
] as const;

export type ManagedSaveKey = (typeof MANAGED_TEST_SAVE_KEYS)[number];

const DEFAULT_DRIVEWAY = {
  x: 19,
  z: 19,
  widthFt: 14,
  lengthFt: 14,
  rotationY: 0,
};

function cloneStarterBlueprint(): HouseBlueprint {
  const base = SHOWCASE_BLUEPRINTS.find((b) => b.id === 'starter-home-phase1') ?? SHOWCASE_BLUEPRINTS[0];
  return JSON.parse(JSON.stringify(base)) as HouseBlueprint;
}

function buildStarterBlueprintAtStage(opts: {
  sheathing?: boolean;
  siding?: boolean;
  shingles?: boolean;
  insulation?: boolean;
  drywall?: boolean;
  mud?: boolean;
  primer?: boolean;
  painted?: boolean;
  extraFurniture?: FurnitureItem[];
}): HouseBlueprint {
  const bp = cloneStarterBlueprint();
  bp.walls = bp.walls.map((w: WallSegment) => {
    const panels = w.layers.drywallPanels.length;
    return {
      ...w,
      interiorColor: opts.painted ? '#dce7dc' : w.interiorColor,
      layers: {
        ...w.layers,
        hasFraming: true,
        hasSheathing: Boolean(opts.sheathing),
        hasSiding: Boolean(opts.siding),
        hasInsulation: Boolean(opts.insulation),
        drywallPanels: Array(panels).fill(Boolean(opts.drywall)),
        hasDrywall: Boolean(opts.drywall),
        hasMud: Boolean(opts.mud),
        hasPrimer: Boolean(opts.primer),
      },
    };
  });
  if (bp.roof) {
    bp.roof = {
      ...bp.roof,
      hasRafters: true,
      hasShingles: Boolean(opts.shingles),
    };
  }
  if (opts.extraFurniture && opts.extraFurniture.length > 0) {
    bp.furniture = [...bp.furniture, ...opts.extraFurniture];
  }
  return bp;
}

function makeLifeJson(opts: {
  pallet?: Record<string, number>;
  storage?: Record<string, number>;
  creative?: boolean;
}) {
  return JSON.stringify({
    needs: { energy: 92, hunger: 88, hygiene: 95, fun: 86 },
    pallet: {
      studs: 0,
      sheathing: 0,
      siding: 0,
      shingles: 0,
      insulation: 0,
      drywall: 0,
      mud: 0,
      primer: 0,
      tarp: 0,
      ...(opts.pallet ?? {}),
    },
    dropped: [],
    orders: [],
    creative: Boolean(opts.creative),
    starterGranted: true,
    truckLevel: 0,
    truckCargo: {},
    truckFurniture: {},
    storage: opts.storage ?? {},
  });
}

function makeClockJson(season: 'spring' | 'summer' | 'autumn' | 'winter' = 'spring', gameHour = 9.5) {
  return JSON.stringify({
    clockMode: 'game_time',
    gameHour,
    dayNumber: 1,
    season,
  });
}

function makeSessionJson(opts: {
  blueprint: HouseBlueprint;
  showRoof?: boolean;
  unlockedStreets?: { west: boolean; east: boolean; south: boolean; farm: boolean };
  wallPaintProgress?: Record<string, number>;
  realismAssist?: boolean;
}) {
  return JSON.stringify({
    blueprint: opts.blueprint,
    showRoof: opts.showRoof ?? true,
    unlockedStreets: opts.unlockedStreets ?? { west: false, east: true, south: false, farm: false },
    driveway: DEFAULT_DRIVEWAY,
    wallPaintProgress: opts.wallPaintProgress ?? {},
    realismAssist: opts.realismAssist ?? true,
  });
}

function makeTutorialDoneJson() {
  return JSON.stringify({
    step: 'done',
    shopUnlockedByDemo: true,
    npcUnlockedName: 'Maya',
  });
}

function makeCharacterJson(overrides: Partial<typeof DEFAULT_CHARACTER> = {}) {
  return JSON.stringify({
    ...DEFAULT_CHARACTER,
    animatedModelId: 'custom',
    ...overrides,
  });
}

/**
 * Cleanly spaced, non-overlapping furniture layout for Builder Mode interaction tests.
 * These are added on top of the starter cottage, which already has its daybed `st-bed` at (-5.5, -4.8)
 * in the back-west corner, so keep that corner clear. Wall-backed pieces use the spot and rotation the
 * placement engine settles on (flush, facing into the room). gridSnapPlacement.test.ts checks every piece
 * is valid where it stands.
 */
const CLEAN_FURNISHED_ITEMS: FurnitureItem[] = [
  { id: 'qa-sofa', type: 'sofa', position: [5.5, 0, 6.21], rotationY: Math.PI, color: '#9db59b' },
  { id: 'qa-table', type: 'table', position: [2.5, 0, -3.5], rotationY: 0, color: '#c49a6c' },
  { id: 'qa-cake', type: 'cake', position: [2.5, 2.65, -3.5], rotationY: 0, color: '#f4c2c2' },
  { id: 'qa-daybed', type: 'daybed', position: [-6.5, 0, 2.5], rotationY: Math.PI / 2, color: '#b79fd4' },
  { id: 'qa-desk', type: 'desk', position: [7.0, 0, 2.5], rotationY: -Math.PI / 2, color: '#b88b58' },
  { id: 'qa-chair', type: 'officechair', position: [5.0, 0, 2.5], rotationY: Math.PI / 2, color: '#5b7fa6' },
  { id: 'qa-bookshelf', type: 'bookshelf', position: [0, 0, -7.0], rotationY: 0, color: '#8d5b3c' },
  { id: 'qa-stove', type: 'stove', position: [8.46, 0, -6.21], rotationY: -Math.PI / 2, color: '#e2e8f0' },
  { id: 'qa-fridge', type: 'fridge', position: [5.5, 0, -6.5], rotationY: 0, color: '#dbeafe' },
  { id: 'qa-toilet', type: 'toilet', position: [-8.46, 0, -2.0], rotationY: Math.PI / 2, color: '#f8fafc' },
];

/**
 * Built-in deterministic test save fixtures for rapid end-to-end feature verification.
 */
export function buildTestSaveFixtures(): TestSaveSnapshot[] {
  return [
    {
      version: 1,
      id: 'fresh-starter',
      label: 'Fresh Starter (Tutorial Step 1 / Phase 1)',
      category: 'Starter Phases',
      description: 'Brand-new Day-1 bare-framed cottage, Tutorial Step 1/5, 150 ★, starter pallet stock, morning light.',
      storage: {
        hearth_and_beam_active_session_v1: makeSessionJson({
          blueprint: buildStarterBlueprintAtStage({}),
          showRoof: true,
          unlockedStreets: { west: false, east: false, south: false, farm: false },
          realismAssist: true,
        }),
        hearth_and_beam_character_v1: makeCharacterJson(),
        hearth_and_beam_coins_v1: '150',
        hearth_and_beam_life_v1: makeLifeJson({
          pallet: { sheathing: 2, siding: 2, studs: 4 },
        }),
        hearth_and_beam_starter_journey_v1: JSON.stringify({ claimedPhases: [], minimized: false }),
        hearth_and_beam_tutorial_v1: JSON.stringify({
          step: 'wake_up',
          shopUnlockedByDemo: false,
          npcUnlockedName: null,
        }),
        hearth_and_beam_clock_v1: makeClockJson('spring', 9.5),
        hearth_and_beam_dealership_v1: JSON.stringify({
          ownedVehicles: { bicycle: true, hatchback: false, pickup: false },
        }),
      },
    },
    {
      version: 1,
      id: 'phase2-roof-ready',
      label: 'Phase 2: Roof Shingles Ready',
      category: 'Starter Phases',
      description: 'Tutorial done, Phase 1 claimed (all 4 walls sheathed & sided), 2 shingle bundles on pallet, 350 ★.',
      storage: {
        hearth_and_beam_active_session_v1: makeSessionJson({
          blueprint: buildStarterBlueprintAtStage({ sheathing: true, siding: true }),
          showRoof: true,
        }),
        hearth_and_beam_character_v1: makeCharacterJson(),
        hearth_and_beam_coins_v1: '350',
        hearth_and_beam_life_v1: makeLifeJson({
          pallet: { shingles: 2 },
        }),
        hearth_and_beam_starter_journey_v1: JSON.stringify({
          claimedPhases: ['phase1_shell'],
          minimized: false,
        }),
        hearth_and_beam_tutorial_v1: makeTutorialDoneJson(),
        hearth_and_beam_clock_v1: makeClockJson('spring', 10.0),
        hearth_and_beam_dealership_v1: JSON.stringify({
          ownedVehicles: { bicycle: true, hatchback: false, pickup: false },
        }),
      },
    },
    {
      version: 1,
      id: 'phase3-interior-ready',
      label: 'Phase 3: Insulate & Drywall Ready',
      category: 'Starter Phases',
      description: 'Shell + roof shingled, Phase 1–2 claimed, exact 4 Insulation + 18 Drywall on pallet, 500 ★.',
      storage: {
        hearth_and_beam_active_session_v1: makeSessionJson({
          blueprint: buildStarterBlueprintAtStage({ sheathing: true, siding: true, shingles: true }),
          showRoof: false,
        }),
        hearth_and_beam_character_v1: makeCharacterJson(),
        hearth_and_beam_coins_v1: '500',
        hearth_and_beam_life_v1: makeLifeJson({
          pallet: { insulation: 4, drywall: 18 },
        }),
        hearth_and_beam_starter_journey_v1: JSON.stringify({
          claimedPhases: ['phase1_shell', 'phase2_roof'],
          minimized: false,
        }),
        hearth_and_beam_tutorial_v1: makeTutorialDoneJson(),
        hearth_and_beam_clock_v1: makeClockJson('spring', 10.5),
      },
    },
    {
      version: 1,
      id: 'phase4-paint-ready',
      label: 'Phase 4: Mud, Prime & Paint Ready',
      category: 'Starter Phases',
      description: 'All 4 walls insulated & drywalled, 4 Joint Mud + 4 Primer on pallet, 650 ★.',
      storage: {
        hearth_and_beam_active_session_v1: makeSessionJson({
          blueprint: buildStarterBlueprintAtStage({
            sheathing: true,
            siding: true,
            shingles: true,
            insulation: true,
            drywall: true,
          }),
          showRoof: false,
        }),
        hearth_and_beam_character_v1: makeCharacterJson(),
        hearth_and_beam_coins_v1: '650',
        hearth_and_beam_life_v1: makeLifeJson({
          pallet: { mud: 4, primer: 4 },
        }),
        hearth_and_beam_starter_journey_v1: JSON.stringify({
          claimedPhases: ['phase1_shell', 'phase2_roof', 'phase3_drywall'],
          minimized: false,
        }),
        hearth_and_beam_tutorial_v1: makeTutorialDoneJson(),
        hearth_and_beam_clock_v1: makeClockJson('spring', 11.0),
      },
    },
    {
      version: 1,
      id: 'phase5-furnish-clean',
      label: 'Phase 5: Clean Empty Room (Placement QA)',
      category: 'Placement & Decor',
      description: 'Painted starter home with empty floor (zero overlaps), 1,200 ★ + furniture & wall fixtures in storage.',
      storage: {
        hearth_and_beam_active_session_v1: makeSessionJson({
          blueprint: buildStarterBlueprintAtStage({
            sheathing: true,
            siding: true,
            shingles: true,
            insulation: true,
            drywall: true,
            mud: true,
            primer: true,
            painted: true,
          }),
          showRoof: false,
          wallPaintProgress: { 'st-back': 100, 'st-front': 100, 'st-east': 100, 'st-west': 100 },
        }),
        hearth_and_beam_character_v1: makeCharacterJson(),
        hearth_and_beam_coins_v1: '1200',
        hearth_and_beam_life_v1: makeLifeJson({
          storage: {
            sofa: 2,
            table: 1,
            cake: 2,
            stove: 1,
            fridge: 1,
            bookshelf: 1,
            lightswitch: 2,
            wallshelf: 2,
            mirror: 1,
            curtains: 1,
            chandelier: 1,
            rug: 1,
            tree: 2,
            fence: 4,
          },
        }),
        hearth_and_beam_starter_journey_v1: JSON.stringify({
          claimedPhases: ['phase1_shell', 'phase2_roof', 'phase3_drywall', 'phase4_paint'],
          minimized: false,
        }),
        hearth_and_beam_tutorial_v1: makeTutorialDoneJson(),
        hearth_and_beam_clock_v1: makeClockJson('spring', 10.0),
      },
    },
    {
      version: 1,
      id: 'builder-mode-furnished',
      label: 'Builder Mode: Cleanly Furnished Home',
      category: 'Builder Mode',
      description: 'Finished home with Table+Cake, Sofa, Daybed, Desk+Chair, Bookshelf, Stove, Fridge & Toilet (zero overlaps), pickup unlocked.',
      storage: {
        hearth_and_beam_active_session_v1: makeSessionJson({
          blueprint: buildStarterBlueprintAtStage({
            sheathing: true,
            siding: true,
            shingles: true,
            insulation: true,
            drywall: true,
            mud: true,
            primer: true,
            painted: true,
            extraFurniture: CLEAN_FURNISHED_ITEMS,
          }),
          showRoof: true,
          wallPaintProgress: { 'st-back': 100, 'st-front': 100, 'st-east': 100, 'st-west': 100 },
        }),
        hearth_and_beam_character_v1: makeCharacterJson(),
        hearth_and_beam_coins_v1: '1500',
        hearth_and_beam_life_v1: makeLifeJson({
          pallet: { sheathing: 2, drywall: 4 },
        }),
        hearth_and_beam_starter_journey_v1: JSON.stringify({
          claimedPhases: [
            'phase1_shell',
            'phase2_roof',
            'phase3_drywall',
            'phase4_paint',
            'phase5_furnish',
            'phase6_town',
          ],
          minimized: true,
        }),
        hearth_and_beam_tutorial_v1: makeTutorialDoneJson(),
        hearth_and_beam_clock_v1: makeClockJson('spring', 10.5),
        hearth_and_beam_dealership_v1: JSON.stringify({
          ownedVehicles: { bicycle: true, hatchback: true, pickup: true },
        }),
      },
    },
    {
      version: 1,
      id: 'character-studio-rich',
      label: 'Character Studio & Boutique QA',
      category: 'Character & Town',
      description: '2,500 ★ on a finished lot with the Cozy Stylized avatar ready to test recoloring, Try-On, accessories & presets.',
      storage: {
        hearth_and_beam_active_session_v1: makeSessionJson({
          blueprint: buildStarterBlueprintAtStage({
            sheathing: true,
            siding: true,
            shingles: true,
            insulation: true,
            drywall: true,
            mud: true,
            primer: true,
            painted: true,
          }),
          showRoof: true,
          wallPaintProgress: { 'st-back': 100, 'st-front': 100, 'st-east': 100, 'st-west': 100 },
        }),
        hearth_and_beam_character_v1: makeCharacterJson({
          accessory: 'beret',
          backItem: 'backpack',
        }),
        hearth_and_beam_coins_v1: '2500',
        hearth_and_beam_life_v1: makeLifeJson({}),
        hearth_and_beam_starter_journey_v1: JSON.stringify({
          claimedPhases: [
            'phase1_shell',
            'phase2_roof',
            'phase3_drywall',
            'phase4_paint',
            'phase5_furnish',
            'phase6_town',
          ],
          minimized: true,
        }),
        hearth_and_beam_tutorial_v1: makeTutorialDoneJson(),
        hearth_and_beam_clock_v1: makeClockJson('summer', 11.0),
      },
    },
    {
      version: 1,
      id: 'storm-weather-test',
      label: 'Winter Storm & Repair Crew QA',
      category: 'Weather & Seasons',
      description: 'Bare-framed cottage in Winter during an active Storm (calmWeather OFF), 800 ★ + tarps on pallet.',
      storage: {
        hearth_and_beam_active_session_v1: makeSessionJson({
          blueprint: buildStarterBlueprintAtStage({ sheathing: true, siding: false, shingles: false }),
          showRoof: true,
        }),
        hearth_and_beam_character_v1: makeCharacterJson(),
        hearth_and_beam_coins_v1: '800',
        hearth_and_beam_life_v1: makeLifeJson({
          pallet: { tarp: 4, siding: 4, shingles: 2 },
        }),
        hearth_and_beam_starter_journey_v1: JSON.stringify({
          claimedPhases: [],
          minimized: false,
        }),
        hearth_and_beam_tutorial_v1: makeTutorialDoneJson(),
        hearth_and_beam_clock_v1: makeClockJson('winter', 13.0),
        hearth_and_beam_weather_v1: JSON.stringify({
          mode: 'storm',
          calmWeather: false,
          wallHealth: {},
          tarpedWalls: {},
        }),
      },
    },
    {
      version: 1,
      id: 'endgame-town-sandbox',
      label: 'Full Town Sandbox (Creative + All Streets)',
      category: 'Character & Town',
      description: 'All 4 streets unlocked, Creative Mode ON, all vehicles owned, 5,000 ★ — ideal for town, driving & house recipe tests.',
      storage: {
        hearth_and_beam_active_session_v1: makeSessionJson({
          blueprint: buildStarterBlueprintAtStage({
            sheathing: true,
            siding: true,
            shingles: true,
            insulation: true,
            drywall: true,
            mud: true,
            primer: true,
            painted: true,
            extraFurniture: CLEAN_FURNISHED_ITEMS,
          }),
          showRoof: true,
          unlockedStreets: { west: true, east: true, south: true, farm: true },
          wallPaintProgress: { 'st-back': 100, 'st-front': 100, 'st-east': 100, 'st-west': 100 },
        }),
        hearth_and_beam_character_v1: makeCharacterJson({ outfitStyle: 'blazer', hasToolbelt: false }),
        hearth_and_beam_coins_v1: '5000',
        hearth_and_beam_life_v1: makeLifeJson({ creative: true }),
        hearth_and_beam_starter_journey_v1: JSON.stringify({
          claimedPhases: [
            'phase1_shell',
            'phase2_roof',
            'phase3_drywall',
            'phase4_paint',
            'phase5_furnish',
            'phase6_town',
          ],
          minimized: true,
        }),
        hearth_and_beam_tutorial_v1: makeTutorialDoneJson(),
        hearth_and_beam_clock_v1: makeClockJson('autumn', 10.5),
        hearth_and_beam_dealership_v1: JSON.stringify({
          ownedVehicles: { bicycle: true, hatchback: true, pickup: true },
        }),
      },
    },
    {
      version: 1,
      id: 'terrain-explore',
      label: 'Terrain & Depth Explore (Golden Sunset)',
      category: 'Weather & Seasons',
      description: 'Golden Sunset (6:06 PM) with all vehicles unlocked, finished town, sculpted hills, Lighthouse & Lookout Ridge ready to explore.',
      storage: {
        hearth_and_beam_active_session_v1: makeSessionJson({
          blueprint: buildStarterBlueprintAtStage({
            sheathing: true,
            siding: true,
            shingles: true,
            insulation: true,
            drywall: true,
            mud: true,
            primer: true,
            painted: true,
            extraFurniture: CLEAN_FURNISHED_ITEMS,
          }),
          showRoof: true,
          unlockedStreets: { west: true, east: true, south: true, farm: true },
          wallPaintProgress: { 'st-back': 100, 'st-front': 100, 'st-east': 100, 'st-west': 100 },
        }),
        hearth_and_beam_character_v1: makeCharacterJson(),
        hearth_and_beam_coins_v1: '2000',
        hearth_and_beam_life_v1: makeLifeJson({}),
        hearth_and_beam_starter_journey_v1: JSON.stringify({
          claimedPhases: [
            'phase1_shell',
            'phase2_roof',
            'phase3_drywall',
            'phase4_paint',
            'phase5_furnish',
            'phase6_town',
          ],
          minimized: true,
        }),
        hearth_and_beam_tutorial_v1: makeTutorialDoneJson(),
        hearth_and_beam_clock_v1: makeClockJson('autumn', 18.1),
        hearth_and_beam_dealership_v1: JSON.stringify({
          ownedVehicles: { bicycle: true, hatchback: true, pickup: true },
        }),
      },
    },
  ];
}

export function getTestSaveFixtureById(id: string): TestSaveSnapshot | undefined {
  return buildTestSaveFixtures().find((f) => f.id === id);
}
