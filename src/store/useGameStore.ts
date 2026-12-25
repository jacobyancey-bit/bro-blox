import { setVoiceVolume } from '../engine/avatarVoice';
import { create } from 'zustand';
import { BOT_LOW_GFX } from '../testing/botFlags';
import {
  BuilderTool,
  CameraPreset,
  DecorPackId,
  FurnitureItem,
  FurnitureType,
  GameMode,
  HouseBlueprint,
  HoveredPartInfo,
  PaintSheen,
  StructuralWarning,
  TimeOfDay,
  WallSegment,
} from '../types/architecture';
import {
  CameraPerspective,
  CharacterAppearance,
  DEFAULT_CHARACTER,
  type ModularSlotEquip,
  type ModularSlotKey,
} from '../types/character';
import { resolveModularLoadout } from '../engine/avatarSockets';
import { JobId, NEIGHBORHOOD_JOBS } from '../data/jobs';
import { DECOR_PACKS } from '../data/decorPacks';
import { evaluateFurniturePlacement, wrapAngle } from '../engine/furniturePlacement';
import { SHOWCASE_BLUEPRINTS, makeFinishedLayers, makeFramedOnlyLayers } from '../data/blueprints';
import { GENERATED_SHOWCASE_BLUEPRINTS } from '../data/houseRecipes';
import { paintCanvasManager } from '../engine/paintCanvasManager';
import { soundFX } from '../engine/soundEffects';
import {
  StoredBuildRecord,
  idbDeleteBuild,
  idbGetAllBuilds,
  idbGetBuild,
  idbPutBuild,
  idbPutBuilds,
} from '../utils/idbStorage';
import { hmrSingleton } from '../utils/hmrSingleton';
import { migrateToCozyDefault } from '../engine/cozyDefaultMigration';
import {
  applyAvatarToCharacter,
  browserStorage,
  characterToAvatar,
  loadAvatarAppearance,
  saveAvatarAppearance,
  syncAvatarWithLegacyPatch,
  validateAvatarAppearance,
} from '../engine/avatarAppearance';
import { finalizeGridEdit } from '../engine/flooringAutoRules';
import { DEFAULT_LOT_ID, LOTS, clearLotFromBlueprint, type LotId } from '../data/lots';

const STORAGE_KEY = 'hearth_and_beam_saved_builds_v1';
const ACTIVE_SESSION_KEY = 'hearth_and_beam_active_session_v1';
export const CHARACTER_STORAGE_KEY = 'hearth_and_beam_character_v1';
const COINS_STORAGE_KEY = 'hearth_and_beam_coins_v1';

interface ActiveSessionSnapshot {
  blueprint: HouseBlueprint;
  showRoof: boolean;
  unlockedStreets: { west: boolean; east: boolean; south: boolean; farm: boolean };
  driveway: { x: number; z: number; widthFt: number; lengthFt: number; rotationY: number };
  wallPaintProgress?: Record<string, number>;
  realismAssist?: boolean;
}

function loadActiveSession(): Partial<ActiveSessionSnapshot> | null {
  try {
    const raw = localStorage.getItem(ACTIVE_SESSION_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<ActiveSessionSnapshot>;
    if (!p.blueprint || !Array.isArray(p.blueprint.walls)) return null;
    return p;
  } catch {
    return null;
  }
}

function saveActiveSession(snap: ActiveSessionSnapshot) {
  try {
    localStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify(snap));
  } catch {
    // ignore quota errors
  }
}

let palletConsumer: ((material: string) => boolean) | null = null;
export function registerPalletConsumer(fn: (material: string) => boolean) {
  palletConsumer = fn;
}

function loadCoinsFromStorage(): number {
  try {
    const raw = localStorage.getItem(COINS_STORAGE_KEY);
    return raw ? Math.max(0, Number(raw) || 0) : 0;
  } catch {
    return 0;
  }
}

function loadSavedCharacter(): CharacterAppearance {
  try {
    const raw = localStorage.getItem(CHARACTER_STORAGE_KEY);
    if (!raw) return DEFAULT_CHARACTER;
    const saved = JSON.parse(raw) as Partial<CharacterAppearance>;
    const migrated = migrateToCozyDefault(saved);
    if (migrated !== saved) localStorage.setItem(CHARACTER_STORAGE_KEY, JSON.stringify(migrated));
    return { ...DEFAULT_CHARACTER, ...migrated };
  } catch {
    return DEFAULT_CHARACTER;
  }
}

/**
 * The saved character with its modular avatar attached: hearth_and_beam_avatar_v1 when saved, else the
 * avatar stored on the character, else one derived from the character (first run on this schema).
 */
export function attachAvatar(c: CharacterAppearance, saved = loadAvatarAppearance(browserStorage())): CharacterAppearance {
  const av = saved ?? (c.avatar ? validateAvatarAppearance(c.avatar, characterToAvatar(c)).value : characterToAvatar(c));
  return applyAvatarToCharacter(c, av);
}

function loadCharacterFromStorage(): CharacterAppearance {
  return attachAvatar(loadSavedCharacter());
}

function cloneBlueprint(bp: HouseBlueprint): HouseBlueprint {
  return JSON.parse(JSON.stringify(bp));
}

export function computeStructuralWarnings(bp: HouseBlueprint): StructuralWarning[] {
  const warnings: StructuralWarning[] = [];

  for (const wall of bp.walls) {
    const dx = wall.end[0] - wall.start[0];
    const dz = wall.end[1] - wall.start[1];
    const lengthFt = Math.hypot(dx, dz);
    const midX = (wall.start[0] + wall.end[0]) / 2;
    const midZ = (wall.start[1] + wall.end[1]) / 2;

    if (wall.isLoadBearing && !wall.layers.hasFraming) {
      warnings.push({
        id: `warn-framing-${wall.id}`,
        title: `Missing Framing on ${wall.label}`,
        explanation:
          'This is a load-bearing wall! Without vertical studs and top/bottom plates, the roof above has no structural skeleton to rest on.',
        wallId: wall.id,
        position: [midX, wall.heightFt * 0.65, midZ],
        fixActionLabel: 'Restore Framing',
        fixType: 'restore_framing',
      });
    }

    if (wall.isLoadBearing && wall.layers.removedStudIndices.length > 0) {
      warnings.push({
        id: `warn-studs-${wall.id}`,
        title: `Missing Load-Bearing Studs (${wall.layers.removedStudIndices.length})`,
        explanation:
          'Standard walls space studs 16" on-center so roof weight flows evenly to the foundation. Large gaps can cause the top plate to sag.',
        wallId: wall.id,
        position: [midX, wall.heightFt * 0.55, midZ],
        fixActionLabel: 'Replace Studs',
        fixType: 'restore_studs',
      });
    }

    for (const op of wall.openings) {
      if (wall.isLoadBearing && !op.hasHeader) {
        const t = (op.offsetFt + op.widthFt / 2) / Math.max(0.1, lengthFt);
        const hx = wall.start[0] + dx * t;
        const hz = wall.start[1] + dz * t;
        warnings.push({
          id: `warn-header-${wall.id}-${op.id}`,
          title: `Missing Header Over ${op.type === 'window' ? 'Window' : 'Door'}`,
          explanation:
            'A double 2×8 header acts like a bridge carrying roof weight around the opening. Without it, gravity presses directly on the frame!',
          wallId: wall.id,
          openingId: op.id,
          position: [hx, op.sillHeightFt + op.heightFt + 0.5, hz],
          fixActionLabel: 'Install Header',
          fixType: 'restore_header',
        });
      }
    }
  }

  for (const col of bp.columns) {
    if (col.removed) {
      warnings.push({
        id: `warn-col-${col.id}`,
        title: 'Missing Porch Support Column',
        explanation:
          'Porch columns carry the weight of the front roof overhang down to concrete piers. Without this post, the porch roof corner would sag!',
        columnId: col.id,
        position: [col.position[0], col.heightFt * 0.6, col.position[1]],
        fixActionLabel: 'Restore Column',
        fixType: 'restore_column',
      });
    }
  }

  return warnings;
}

export const COZY_PAINT_PALETTE = [
  { name: 'Warm Cream', hex: '#f7efe3' },
  { name: 'Sage Leaf', hex: '#9db59b' },
  { name: 'Terracotta Blush', hex: '#e09f87' },
  { name: 'Sky Mist', hex: '#a9c5d9' },
  { name: 'Buttercup', hex: '#f2d388' },
  { name: 'Lavender Cloud', hex: '#c7b8d9' },
  { name: 'Dusty Rose', hex: '#dca3a7' },
  { name: 'Forest Pine', hex: '#52796f' },
  { name: 'Coastal Navy', hex: '#486581' },
  { name: 'Crisp White', hex: '#faf9f6' },
];

interface SavedBuildRecord {
  id: string;
  name: string;
  savedAt: string;
  blueprint: HouseBlueprint;
  /** Number of hand-painted wall canvases stored with this build in IndexedDB */
  paintedWallCount?: number;
}

function toSavedSummary(rec: StoredBuildRecord): SavedBuildRecord {
  return {
    id: rec.id,
    name: rec.name,
    savedAt: rec.savedAt,
    blueprint: rec.blueprint,
    paintedWallCount: rec.wallPaint ? Object.keys(rec.wallPaint).length : 0,
  };
}

function loadSavedBuildsFromStorage(): SavedBuildRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

interface GameState {
  blueprint: HouseBlueprint;
  history: HouseBlueprint[];
  mode: GameMode;
  activeTool: BuilderTool;
  lastToolChangeMs: number;
  paintColor: string;
  paintSheen: PaintSheen;
  /** 0 = Framing Only, 1 = +Sheathing/Insulation, 2 = +Drywall, 3 = All Finishes */
  xrayLevel: number;
  showRoof: boolean;
  showLoadPath: boolean;
  realismAssist: boolean;
  isMuted: boolean;
  hoveredPart: HoveredPartInfo | null;
  pinnedSpecId: string | null;
  selectedWallId: string | null;
  selectedFurnitureId: string | null;
  toastMessage: string | null;
  warnings: StructuralWarning[];
  savedBuilds: SavedBuildRecord[];
  fieldGuideOpen: boolean;
  homesDrawerOpen: boolean;
  measurementText: string | null;

  // Sims-style Build & Furnish state
  drawWallStart: [number, number] | null;
  drawWallFramedOnly: boolean;
  activeDecorPack: DecorPackId;
  furnishType: FurnitureType;
  furnishColor: string;
  furnishRotationY: number;
  furnishCustomGlb: { url: string; name: string; heightFt: number } | null;

  // Atmosphere, Camera Presets & Easy Movement
  timeOfDay: TimeOfDay;
  graphicsQuality: 'ultra' | 'fast';
  showPhysicsDebug: boolean;
  cameraPresetRequest: { preset: CameraPreset; seq: number } | null;
  wallFocusRequest: { wallId: string; seq: number } | null;
  builderWarpRequest: { position: [number, number, number]; yaw: number; seq: number } | null;
  inspectorPinnedOpen: boolean;

  // Character Creator & Third-Person Perspective
  character: CharacterAppearance;
  cameraPerspective: CameraPerspective;
  characterCreatorOpen: boolean;

  // Neighborhood Driving & Jobs (Phase 7 & 8)
  unlockedStreets: {
    west: boolean;
    east: boolean;
    south: boolean;
    farm: boolean;
  };
  /** Draggable Home Driveway with magnetic road/sidewalk fit points */
  driveway: {
    x: number;
    z: number;
    widthFt: number;
    lengthFt: number;
    rotationY: number;
  };
  /** Currently grabbed object in Architect Mode (click to grab, move mouse, click to drop!) */
  grabbedObject:
    | { kind: 'driveway' }
    | { kind: 'furniture'; id: string }
    | null;
  activeSnapIndicator: { x: number; z: number; label: string } | null;
  roleplayCoins: number;
  activeJob: { id: JobId; stage: 1 | 2 } | null;
  jobsModalOpen: boolean;
  drivingVehicleId: 'bicycle' | 'pickup' | 'hatchback' | null;
  nearbyVehicleId: 'bicycle' | 'pickup' | 'hatchback' | null;
  truckHasCargo: boolean;
  /** Live world positions of vehicles (updated by DrivableVehicles) */
  vehiclePositions: Record<'bicycle' | 'pickup' | 'hatchback', { x: number; z: number; yaw: number }>;

  // House Flipper FPS & Interactive state
  isPointerLocked: boolean;
  isCrouching: boolean;
  closedDoorIds: Record<string, boolean>;
  nearbyDoorId: string | null;
  wallPaintProgress: Record<string, number>;
  particleBurst: { id: number; position: [number, number, number]; color: string } | null;

  /** Photo Mode: hides every HUD panel for clean postcard screenshots */
  photoMode: boolean;
  /** F3 debug state remembered while Photo Mode temporarily hides hitboxes */
  photoModeRestoreDebug: boolean;

  // Actions
  setPhotoMode: (on: boolean) => void;
  setMode: (mode: GameMode) => void;
  setActiveTool: (tool: BuilderTool) => void;
  updateCharacter: (patch: Partial<CharacterAppearance>) => void;
  setLoadoutSlot: (slot: ModularSlotKey, equip: Partial<ModularSlotEquip>) => void;
  setCameraPerspective: (p: CameraPerspective) => void;
  toggleCameraPerspective: () => void;
  setCharacterCreatorOpen: (open: boolean) => void;
  setJobsModalOpen: (open: boolean) => void;
  startJob: (id: JobId) => void;
  advanceOrCompleteJob: () => void;
  cancelJob: () => void;
  setDrivingVehicleId: (id: 'bicycle' | 'pickup' | 'hatchback' | null) => void;
  setNearbyVehicleId: (id: 'bicycle' | 'pickup' | 'hatchback' | null) => void;
  updateVehicleTransform: (id: 'bicycle' | 'pickup' | 'hatchback', x: number, z: number, yaw: number) => void;
  setTimeOfDay: (tod: TimeOfDay) => void;
  toggleGraphicsQuality: () => void;
  togglePhysicsDebug: () => void;
  toggleStreetExpansion: (street: 'west' | 'east' | 'south' | 'farm') => void;
  startGrabObject: (target: { kind: 'driveway' } | { kind: 'furniture'; id: string }) => void;
  moveGrabbedObject: (x: number, z: number, rotationY?: number, y?: number) => void;
  rotateGrabbedObject: (deltaRad?: number) => void;
  dropGrabbedObject: () => void;
  setActiveSnapIndicator: (ind: { x: number; z: number; label: string } | null) => void;
  setSelectedFurnitureId: (id: string | null) => void;
  nudgeSelectedFurniture: (dx: number, dz: number) => void;
  rotateSelectedFurniture: (deltaRad?: number) => void;
  requestCameraPreset: (preset: CameraPreset) => void;
  requestWallFocus: (wallId: string) => void;
  requestBuilderWarp: (position: [number, number, number], yaw: number, label: string) => void;
  toggleInspectorPinned: () => void;
  setActiveDecorPack: (pack: DecorPackId) => void;
  setPointerLocked: (locked: boolean) => void;
  setCrouching: (crouching: boolean) => void;
  toggleDoor: (openingId: string) => void;
  setNearbyDoorId: (openingId: string | null) => void;
  setWallPaintProgress: (wallId: string, pct: number) => void;
  triggerParticles: (position: [number, number, number], color: string) => void;
  setDrawWallStart: (pt: [number, number] | null) => void;
  setDrawWallFramedOnly: (framedOnly: boolean) => void;
  setFurnishType: (type: FurnitureType) => void;
  setFurnishCustomGlb: (glb: { url: string; name: string; heightFt: number } | null) => void;
  setFurnishColor: (hex: string) => void;
  rotateFurnish: (deltaRad?: number) => void;
  placeFurniture: (position: [number, number, number], overrideRotationY?: number) => void;
  removeFurniture: (id: string) => void;
  setPaintColor: (hex: string) => void;
  setPaintSheen: (sheen: PaintSheen) => void;
  setXrayLevel: (level: number) => void;
  toggleRoof: () => void;
  toggleLoadPath: () => void;
  toggleRealismAssist: () => void;
  toggleMute: () => void;
  setHoveredPart: (info: HoveredPartInfo | null) => void;
  setPinnedSpecId: (specId: string | null) => void;
  setSelectedWallId: (wallId: string | null) => void;
  showToast: (msg: string, durationMs?: number) => void;
  pauseToast: () => void;
  resumeToast: (ms?: number) => void;
  clearToast: () => void;
  setFieldGuideOpen: (open: boolean) => void;
  setHomesDrawerOpen: (open: boolean) => void;
  setMeasurementText: (text: string | null) => void;

  // Blueprint operations
  loadShowcaseBlueprint: (id: string) => void;
  undo: () => void;
  saveCurrentBuild: (customName?: string) => void;
  loadSavedBuild: (recordId: string) => void;
  deleteSavedBuild: (recordId: string) => void;

  // Building & Carpentry operations
  addCustomWall: (start: [number, number], end: [number, number], framedOnly: boolean) => void;
  removeWall: (wallId: string) => void;
  /** Removes everything built on a lot (walls, columns, furniture, slab, floors, roof). Undoable. */
  clearLot: (lotId?: LotId) => void;
  /** Generic edit: mutate a cloned blueprint, then commit (undo + save + auto floors). Return false to cancel. */
  applyBlueprintEdit: (mutate: (draft: HouseBlueprint) => void | false, toast?: string) => void;
  addOpeningToWall: (wallId: string, type: 'window' | 'door') => void;
  interactWithWallTool: (wallId: string, panelIndex?: number) => void;
  removeHeader: (wallId: string, openingId: string) => void;
  removeStud: (wallId: string, studIndex: number) => void;
  togglePorchColumn: (columnId: string, removed: boolean) => void;
  applyQuickPaintToWall: (wallId: string, color: string) => void;
  changeExteriorSidingColor: (wallId: string, color: string) => void;
  resolveWarning: (warning: StructuralWarning) => void;
  stripWallToStuds: (wallId: string) => void;
  finishWallCompletely: (wallId: string) => void;
  installWallEnvelope: (wallId: string, layer: 'sheathing' | 'siding') => void;
  installRoofShingles: () => void;
  applyRoofShinglesTool: () => void;
}

const savedSession = loadActiveSession();
const initialBlueprint = savedSession?.blueprint
  ? cloneBlueprint(savedSession.blueprint)
  : cloneBlueprint(SHOWCASE_BLUEPRINTS[0]);

let toastTimer: ReturnType<typeof setTimeout> | null = null;

export const useGameStore = hmrSingleton('useGameStore', () =>
  create<GameState>((set, get) => {
    const pushHistory = () => {
      const current = cloneBlueprint(get().blueprint);
      const history = [...get().history.slice(-19), current];
      return history;
    };

    const persistSession = (
      bp: HouseBlueprint,
      overrides?: Partial<Pick<ActiveSessionSnapshot, 'showRoof' | 'unlockedStreets' | 'driveway'>>
    ) => {
      const s = get();
      saveActiveSession({
        blueprint: bp,
        showRoof: overrides?.showRoof ?? s.showRoof,
        unlockedStreets: overrides?.unlockedStreets ?? s.unlockedStreets,
        driveway: overrides?.driveway ?? s.driveway,
        wallPaintProgress: s.wallPaintProgress,
        realismAssist: s.realismAssist,
      });
    };

    const commitBlueprint = (next: HouseBlueprint, recordHistory = true) => {
      next = finalizeGridEdit(next);
      const warnings = computeStructuralWarnings(next);
      set({
        blueprint: next,
        history: recordHistory ? pushHistory() : get().history,
        warnings,
      });
      persistSession(next);
    };

    const consumePallet = (material: string, label: string): boolean => {
      if (!palletConsumer) return true;
      if (palletConsumer(material)) return true;
      get().showToast(`Out of ${label} — order more from the Supply Shop!`);
      return false;
    };

  return {
    blueprint: initialBlueprint,
    history: [],
    mode: 'architect',
    activeTool: 'inspect',
    lastToolChangeMs: 0,
    paintColor: COZY_PAINT_PALETTE[1].hex,
    paintSheen: 'eggshell',
    xrayLevel: 3,
    showRoof: savedSession?.showRoof ?? true,
    showLoadPath: false,
    realismAssist: savedSession?.realismAssist ?? false,
    isMuted: false,
    hoveredPart: null,
    pinnedSpecId: null,
    selectedWallId: null,
    selectedFurnitureId: null,
    toastMessage: null,
    warnings: computeStructuralWarnings(initialBlueprint),
    savedBuilds: loadSavedBuildsFromStorage(),
    fieldGuideOpen: false,
    homesDrawerOpen: false,
    measurementText: null,
    drawWallStart: null,
    drawWallFramedOnly: false,
    activeDecorPack: 'living',
    furnishType: 'sofa',
    furnishColor: '#d98a6c',
    furnishRotationY: 0,
    furnishCustomGlb: null,
    timeOfDay: 'day',
    graphicsQuality: BOT_LOW_GFX ? 'fast' : 'ultra',
    showPhysicsDebug: false,
    cameraPresetRequest: null,
    wallFocusRequest: null,
    builderWarpRequest: null,
    inspectorPinnedOpen: false,
    character: loadCharacterFromStorage(),
    cameraPerspective: 'third',
    characterCreatorOpen: false,
    unlockedStreets: savedSession?.unlockedStreets ?? {
      west: false,
      east: false,
      south: false,
      farm: false,
    },
    driveway: savedSession?.driveway ?? {
      x: 24,
      z: 21,
      widthFt: 14,
      lengthFt: 22,
      rotationY: 0,
    },
    grabbedObject: null,
    activeSnapIndicator: null,
    photoMode: false,
    photoModeRestoreDebug: false,
    roleplayCoins: loadCoinsFromStorage(),
    activeJob: null,
    jobsModalOpen: false,
    drivingVehicleId: null,
    nearbyVehicleId: null,
    truckHasCargo: false,
    vehiclePositions: {
      bicycle: { x: 8, z: 24, yaw: 0 },
      pickup: { x: 24, z: 24, yaw: Math.PI },
      hatchback: { x: -20, z: 38, yaw: Math.PI * 0.5 },
    },
    isPointerLocked: false,
    isCrouching: false,
    closedDoorIds: {},
    nearbyDoorId: null,
    wallPaintProgress: savedSession?.wallPaintProgress ?? {},
    particleBurst: null,

    setMode: (mode) => {
      soundFX.playPop();
      if (mode === 'architect' && document.pointerLockElement) {
        document.exitPointerLock();
      }
      set({
        mode,
        drawWallStart: null,
        hoveredPart: null, // contextual HUD: the inspector opens on the next hover, not on a stale walking aim
        isPointerLocked: false,
        isCrouching: false,
        ...(mode === 'builder' ? { selectedFurnitureId: null, grabbedObject: null } : {}),
      });
      get().showToast(
        mode === 'builder'
          ? 'Builder Mode: Click anywhere to look around! WASD walk, Space jump, C crouch, E open/close doors, Esc for menu.'
          : 'Architect Mode: Hover any part to learn why it is needed, draw walls, or place furniture!'
      );
    },

    setTimeOfDay: (timeOfDay) => {
      soundFX.playPop();
      set({ timeOfDay });
      get().showToast(
        timeOfDay === 'night'
          ? 'Cozy Night Mode: Watch your lamps, fireplaces, and patio lights glow!'
          : timeOfDay === 'sunset'
            ? 'Golden Hour Sunset Mode!'
            : 'Bright Morning Sun Mode!'
      );
    },
    toggleGraphicsQuality: () => {
      const next = get().graphicsQuality === 'ultra' ? 'fast' : 'ultra';
      soundFX.playPop();
      set({ graphicsQuality: next });
      get().showToast(
        next === 'ultra'
          ? 'Graphics: ULTRA (Bloom, Soft Shadows & IBL Reflections ON)'
          : 'Graphics: FAST (Maximum FPS Performance Mode)'
      );
    },
    togglePhysicsDebug: () => {
      const next = !get().showPhysicsDebug;
      soundFX.playPop();
      set({ showPhysicsDebug: next });
      get().showToast(
        next
          ? 'Town Planner & Physics Debug ON (F3): Showing exact Rapier3D hitboxes, lot squares & road widths!'
          : 'Town Planner & Physics Debug OFF'
      );
    },
    toggleStreetExpansion: (street) => {
      const current = get().unlockedStreets[street];
      const next = { ...get().unlockedStreets, [street]: !current };
      soundFX.playPop();
      set({ unlockedStreets: next });
      const names = {
        west: 'West Street & Bakery Cafe',
        east: 'East Street & Lumberyard',
        south: 'South Block & Garden Shop',
        farm: 'Sunny Meadow Farmstead',
      };
      get().showToast(
        !current ? `Added ${names[street]} to your town!` : `Hid ${names[street]} (back to focused lot)`
      );
    },
    startGrabObject: (target) => {
      soundFX.playPop();
      set({ grabbedObject: target, selectedWallId: null });
      get().showToast(
        target.kind === 'driveway'
          ? 'Grabbed Driveway! Move mouse to slide or pull back — auto-snaps to road & sidewalk! Click to place.'
          : 'Grabbed Object! Move mouse to reposition (R to rotate) — auto-snaps to fit points! Click to place.'
      );
    },
    moveGrabbedObject: (x, z, rotationY, y) => {
      const { grabbedObject, driveway, blueprint } = get();
      if (!grabbedObject) return;
      if (grabbedObject.kind === 'driveway') {
        set({
          driveway: {
            ...driveway,
            x,
            z,
            rotationY: rotationY !== undefined ? wrapAngle(rotationY) : driveway.rotationY,
          },
        });
      } else {
        const nextWallsAndFurn = {
          ...blueprint,
          furniture: blueprint.furniture.map((f) =>
            f.id === grabbedObject.id
              ? {
                  ...f,
                  position: [x, y ?? f.position[1], z] as [number, number, number],
                  rotationY: rotationY !== undefined ? wrapAngle(rotationY) : f.rotationY,
                }
              : f
          ),
        };
        set({ blueprint: nextWallsAndFurn });
      }
    },
    rotateGrabbedObject: (deltaRad = Math.PI / 2) => {
      const { grabbedObject, driveway, blueprint } = get();
      if (!grabbedObject) return;
      soundFX.playPop();
      if (grabbedObject.kind === 'driveway') {
        set({
          driveway: { ...driveway, rotationY: wrapAngle(driveway.rotationY + deltaRad) },
        });
      } else {
        set({
          blueprint: {
            ...blueprint,
            furniture: blueprint.furniture.map((f) =>
              f.id === grabbedObject.id ? { ...f, rotationY: wrapAngle(f.rotationY + deltaRad) } : f
            ),
          },
        });
      }
    },
    dropGrabbedObject: () => {
      if (!get().grabbedObject) return;
      soundFX.playPop();
      set({ grabbedObject: null, activeSnapIndicator: null });
      persistSession(get().blueprint);
    },
    setSelectedFurnitureId: (selectedFurnitureId) => set({ selectedFurnitureId }),
    nudgeSelectedFurniture: (dx, dz) => {
      const { selectedFurnitureId, blueprint } = get();
      if (!selectedFurnitureId) return;
      const item = blueprint.furniture.find((f) => f.id === selectedFurnitureId);
      if (!item) return;
      const res = evaluateFurniturePlacement({
        type: item.type,
        rawX: item.position[0] + dx,
        rawZ: item.position[2] + dz,
        rotationY: item.rotationY,
        blueprint,
        fineSnap: Math.abs(dx) < 1 || Math.abs(dz) < 1,
        ignoreId: item.id,
      });
      if (!res.valid) {
        if (res.reason) get().showToast(`Cannot move there: ${res.reason}`);
        return;
      }
      const bp = cloneBlueprint(blueprint);
      const target = bp.furniture.find((f) => f.id === selectedFurnitureId);
      if (!target) return;
      target.position = res.position;
      target.rotationY = res.rotationY;
      soundFX.playPop();
      commitBlueprint(bp);
    },
    rotateSelectedFurniture: (deltaRad = Math.PI / 2) => {
      const { selectedFurnitureId, blueprint } = get();
      if (!selectedFurnitureId) return;
      const item = blueprint.furniture.find((f) => f.id === selectedFurnitureId);
      if (!item) return;
      const nextRot = wrapAngle(item.rotationY + deltaRad);
      const res = evaluateFurniturePlacement({
        type: item.type,
        rawX: item.position[0],
        rawZ: item.position[2],
        rotationY: nextRot,
        blueprint,
        ignoreId: item.id,
      });
      if (!res.valid) {
        if (res.reason) get().showToast(`Cannot rotate here: ${res.reason}`);
        return;
      }
      const bp = cloneBlueprint(blueprint);
      const target = bp.furniture.find((f) => f.id === selectedFurnitureId);
      if (!target) return;
      target.position = res.position;
      target.rotationY = nextRot;
      soundFX.playPop();
      commitBlueprint(bp);
    },
    setActiveSnapIndicator: (activeSnapIndicator) => set({ activeSnapIndicator }),
    setPhotoMode: (on) => {
      const { photoMode, showPhysicsDebug, photoModeRestoreDebug } = get();
      if (on === photoMode) return;
      soundFX.playPop();
      if (on) {
        if (document.pointerLockElement) document.exitPointerLock();
        set({
          photoMode: true,
          photoModeRestoreDebug: showPhysicsDebug,
          showPhysicsDebug: false,
          grabbedObject: null,
          activeSnapIndicator: null,
          hoveredPart: null,
          drawWallStart: null,
          toastMessage: null,
        });
      } else {
        set({
          photoMode: false,
          showPhysicsDebug: photoModeRestoreDebug,
          photoModeRestoreDebug: false,
        });
      }
    },
    updateCharacter: (patch) => {
      const prev = get().character;
      const next = { ...prev, ...patch };
      // Keep the modular avatar in step with legacy edits (the older Character Studio) and save it.
      if (prev.avatar || patch.avatar) {
        next.avatar = patch.avatar ?? syncAvatarWithLegacyPatch(prev.avatar!, patch);
        saveAvatarAppearance(browserStorage(), next.avatar);
      }
      try {
        localStorage.setItem(CHARACTER_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      set({ character: next });
    },
    setLoadoutSlot: (slot, equip) => {
      const cur = get().character;
      const baseLoadout = resolveModularLoadout(cur);
      const nextSlot = { ...baseLoadout[slot], ...equip };
      const nextLoadout = { ...baseLoadout, [slot]: nextSlot };
      const patch: Partial<CharacterAppearance> = {
        animatedModelId: 'custom',
        modularLoadout: nextLoadout,
      };
      if (slot === 'hair') {
        patch.hairStyle = nextSlot.itemId as CharacterAppearance['hairStyle'];
        if (nextSlot.color) patch.hairColor = nextSlot.color;
      } else if (slot === 'top' && nextSlot.color) {
        patch.topColor = nextSlot.color;
      } else if (slot === 'bottom' && nextSlot.color) {
        patch.bottomColor = nextSlot.color;
      } else if (slot === 'shoes' && nextSlot.color) {
        patch.shoeColor = nextSlot.color;
      } else if (slot === 'back') {
        patch.backItem = nextSlot.itemId as CharacterAppearance['backItem'];
      } else if (slot === 'belt') {
        patch.hasToolbelt = nextSlot.itemId !== 'none';
      }
      get().updateCharacter(patch);
    },
    setCameraPerspective: (cameraPerspective) => {
      soundFX.playPop();
      set({ cameraPerspective });
    },
    toggleCameraPerspective: () => {
      const next = get().cameraPerspective === 'third' ? 'first' : 'third';
      soundFX.playPop();
      set({ cameraPerspective: next });
      get().showToast(
        next === 'third'
          ? 'Third-Person View (Roblox Style) — Press V anytime for First-Person!'
          : 'First-Person View (Close-Up Painting) — Press V anytime for Third-Person!'
      );
    },
    setCharacterCreatorOpen: (characterCreatorOpen) => {
      soundFX.playPop();
      if (characterCreatorOpen && document.pointerLockElement) {
        document.exitPointerLock();
      }
      set({ characterCreatorOpen });
    },
    setJobsModalOpen: (jobsModalOpen) => {
      soundFX.playPop();
      if (jobsModalOpen && document.pointerLockElement) {
        document.exitPointerLock();
      }
      set({ jobsModalOpen });
    },
    startJob: (id) => {
      const def = NEIGHBORHOOD_JOBS.find((j) => j.id === id);
      if (!def) return;
      soundFX.playPop();
      const nextStreets = { ...get().unlockedStreets };
      if (id === 'lumber_delivery') nextStreets.east = true;
      if (id === 'cafe_barista') nextStreets.west = true;
      if (id === 'garden_delivery') nextStreets.south = true;
      set({
        activeJob: { id, stage: 1 },
        jobsModalOpen: false,
        truckHasCargo: false,
        unlockedStreets: nextStreets,
        mode: 'builder',
      });
      get().showToast(`Job Started: ${def.title}! Follow the glowing beacon!`);
    },
    advanceOrCompleteJob: () => {
      const { activeJob, roleplayCoins } = get();
      if (!activeJob) return;
      const def = NEIGHBORHOOD_JOBS.find((j) => j.id === activeJob.id);
      if (!def) return;

      if (activeJob.stage === 1 && activeJob.id !== 'home_painter') {
        soundFX.playPop();
        set({
          activeJob: { id: activeJob.id, stage: 2 },
          truckHasCargo: activeJob.id === 'lumber_delivery' || activeJob.id === 'garden_delivery',
        });
        get().showToast(def.step2Label);
      } else {
        const nextCoins = roleplayCoins + def.rewardCoins;
        try {
          localStorage.setItem(COINS_STORAGE_KEY, String(nextCoins));
        } catch {
          // ignore
        }
        soundFX.playRewardChime();
        set({
          activeJob: null,
          truckHasCargo: false,
          roleplayCoins: nextCoins,
        });
        get().showToast(`Job Complete! Earned +${def.rewardCoins} ⭐ Roleplay Stars!`);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('hb:work-completed'));
        }
      }
    },
    cancelJob: () => {
      set({ activeJob: null, truckHasCargo: false });
      get().showToast('Job paused — you can pick a new one anytime!');
    },
    setDrivingVehicleId: (drivingVehicleId) => {
      soundFX.playPop();
      if (drivingVehicleId) {
        // Cancel any active sit/sleep/relax activity immediately when entering a vehicle!
        window.dispatchEvent(new CustomEvent('hb:end-activity-immediate'));
      }
      set({ drivingVehicleId });
      if (drivingVehicleId) {
        const label =
          drivingVehicleId === 'bicycle'
            ? '🚲 Mint Cruiser Bicycle! WASD pedal • H ring bell • F hop off'
            : drivingVehicleId === 'pickup'
            ? "🛻 Builder's Pickup! WASD drive • H honk • F exit"
            : '🚗 Pastel City Hatchback! WASD drive • H honk • F exit';
        get().showToast(`Riding ${label}`);
      }
    },
    setNearbyVehicleId: (nearbyVehicleId) => set({ nearbyVehicleId }),
    updateVehicleTransform: (id, x, z, yaw) =>
      set((s) => ({
        vehiclePositions: {
          ...s.vehiclePositions,
          [id]: { x, z, yaw },
        },
      })),
    requestCameraPreset: (preset) => {
      soundFX.playPop();
      set((s) => ({
        mode: 'architect',
        cameraPresetRequest: { preset, seq: Date.now() },
        showRoof: preset === 'topdown' || preset === 'interior' ? false : s.showRoof,
      }));
    },
    requestWallFocus: (wallId) => {
      soundFX.playPop();
      set({
        mode: 'architect',
        selectedWallId: wallId,
        wallFocusRequest: { wallId, seq: Date.now() },
      });
    },
    requestBuilderWarp: (position, yaw, label) => {
      soundFX.playPop();
      set({
        mode: 'builder',
        builderWarpRequest: { position, yaw, seq: Date.now() },
      });
      get().showToast(`Warped to ${label}!`);
    },
    toggleInspectorPinned: () => set((s) => ({ inspectorPinnedOpen: !s.inspectorPinnedOpen })),
    setActiveDecorPack: (activeDecorPack) => {
      soundFX.playPop();
      set({ activeDecorPack });
    },
    setPointerLocked: (isPointerLocked) => set({ isPointerLocked }),
    setCrouching: (isCrouching) => set({ isCrouching }),
    toggleDoor: (openingId) => {
      soundFX.playPop();
      set((s) => {
        const nextClosed = !s.closedDoorIds[openingId];
        return {
          closedDoorIds: { ...s.closedDoorIds, [openingId]: nextClosed },
        };
      });
    },
    setNearbyDoorId: (nearbyDoorId) => set({ nearbyDoorId }),
    setWallPaintProgress: (wallId, pct) => {
      set((s) => ({
        wallPaintProgress: { ...s.wallPaintProgress, [wallId]: pct },
      }));
      persistSession(get().blueprint);
      // Auto-complete the Interior Painter Commission if active and wall gets painted!
      const state = get();
      if (state.activeJob?.id === 'home_painter' && pct >= 15) {
        state.advanceOrCompleteJob();
      }
    },
    triggerParticles: (position, color) =>
      set({
        particleBurst: { id: Date.now() + Math.random(), position, color },
      }),

    setActiveTool: (activeTool) => {
      soundFX.playPop();
      set({ activeTool, drawWallStart: null, lastToolChangeMs: Date.now() });
      if (activeTool === 'drawwall') {
        get().showToast('Draw Wall Tool: Click a start point on the grid, then click the end point! (Esc to cancel)');
      } else if (activeTool === 'furnish') {
        get().showToast('Furnish Tool: Click anywhere on the floor to place! Press R to rotate.');
      }
    },

    setDrawWallStart: (drawWallStart) => set({ drawWallStart }),
    setDrawWallFramedOnly: (drawWallFramedOnly) => set({ drawWallFramedOnly }),
    setFurnishType: (furnishType) => {
      soundFX.playPop();
      set({ furnishType, furnishCustomGlb: null });
    },
    setFurnishCustomGlb: (furnishCustomGlb) => {
      soundFX.playPop();
      set({
        furnishCustomGlb,
        activeTool: furnishCustomGlb ? 'furnish' : get().activeTool,
        mode: furnishCustomGlb ? 'architect' : get().mode,
      });
      if (furnishCustomGlb) {
        get().showToast(
          `Loaded "${furnishCustomGlb.name}" (.glb)! Click anywhere on the floor to place (R to rotate).`
        );
      }
    },
    setFurnishColor: (furnishColor) => set({ furnishColor }),
    rotateFurnish: (deltaRad = Math.PI / 2) => {
      soundFX.playPop();
      set((s) => ({ furnishRotationY: wrapAngle(s.furnishRotationY + deltaRad) }));
    },

    placeFurniture: (position, overrideRotationY) => {
      const { furnishType, furnishColor, furnishRotationY, furnishCustomGlb } = get();
      const rot = wrapAngle(overrideRotationY ?? furnishRotationY);
      const bp = cloneBlueprint(get().blueprint);
      let finalPos: [number, number, number] = position;
      let finalRot = rot;
      let warningMsg: string | null = null;

      if (!furnishCustomGlb) {
        const check = evaluateFurniturePlacement({
          type: furnishType,
          rawX: position[0],
          rawZ: position[2],
          rotationY: rot,
          blueprint: bp,
          driveway: get().driveway,
          fineSnap: true,
        });
        if (!check.valid) {
          get().showToast(`Cannot place here: ${check.reason ?? 'Invalid spot'}`);
          return;
        }
        finalPos = check.position;
        finalRot = check.rotationY;
        warningMsg = check.warning;
      }

      const newId = `furn-${Date.now()}`;
      bp.furniture.push({
        id: newId,
        type: furnishType,
        position: finalPos,
        rotationY: finalRot,
        color: furnishColor,
        customGlbUrl: furnishCustomGlb?.url,
        customHeightFt: furnishCustomGlb?.heightFt,
        customName: furnishCustomGlb?.name,
      });
      soundFX.playPop();
      commitBlueprint(bp);
      const prettyFurnitureName = (() => {
        if (furnishCustomGlb) return furnishCustomGlb.name;
        for (const pack of DECOR_PACKS) {
          const found = pack.items.find((i) => i.type === furnishType);
          if (found) return found.label;
        }
        return furnishType;
      })();
      get().showToast(
        warningMsg
          ? `Placed ${prettyFurnitureName} (⚠️ ${warningMsg}).`
          : `Placed ${prettyFurnitureName}! Press R to rotate, Arrows to nudge, or Esc to finish.`
      );
    },

    removeFurniture: (id) => {
      const bp = cloneBlueprint(get().blueprint);
      bp.furniture = bp.furniture.filter((f) => f.id !== id);
      soundFX.playPop();
      commitBlueprint(bp);
      get().showToast('Removed furniture item.');
    },

    setPaintColor: (paintColor) => set({ paintColor }),
    setPaintSheen: (paintSheen) => set({ paintSheen }),
    setXrayLevel: (xrayLevel) => set({ xrayLevel }),
    toggleRoof: () => set((s) => ({ showRoof: !s.showRoof })),
    toggleLoadPath: () => {
      const next = !get().showLoadPath;
      set({ showLoadPath: next });
      if (next) {
        get().showToast('Load Path X-Ray ON: Amber arrows show how roof weight travels down to the foundation!');
      }
    },
    toggleRealismAssist: () => {
      const next = !get().realismAssist;
      set({ realismAssist: next });
      persistSession(get().blueprint);
      get().showToast(
        next
          ? 'Quick-Build Assist ON: Tools complete whole wall layers in one click.'
          : 'Hands-On Carpentry ON: Hang drywall sheet-by-sheet and brush paint stroke-by-stroke!'
      );
    },
    toggleMute: () => {
      const next = !get().isMuted;
      soundFX.muted = next;
      setVoiceVolume(next ? 0 : 0.8);
      set({ isMuted: next });
    },
    setHoveredPart: (hoveredPart) => set({ hoveredPart }),
    setPinnedSpecId: (pinnedSpecId) => set({ pinnedSpecId }),
    setSelectedWallId: (selectedWallId) => set({ selectedWallId }),
    setFieldGuideOpen: (fieldGuideOpen) => set({ fieldGuideOpen }),
    setHomesDrawerOpen: (homesDrawerOpen) => set({ homesDrawerOpen }),
    setMeasurementText: (measurementText) => set({ measurementText }),

    showToast: (msg, durationMs) => {
      if (toastTimer) clearTimeout(toastTimer);
      set({ toastMessage: msg });
      const hasActionButton = msg.includes('Supply Shop');
      const ms = durationMs ?? (hasActionButton ? 12000 : 4200);
      toastTimer = setTimeout(() => {
        toastTimer = null;
        set({ toastMessage: null });
      }, ms);
    },

    pauseToast: () => {
      if (toastTimer) {
        clearTimeout(toastTimer);
        toastTimer = null;
      }
    },

    resumeToast: (ms = 2500) => {
      if (!get().toastMessage) return;
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        toastTimer = null;
        set({ toastMessage: null });
      }, ms);
    },

    clearToast: () => {
      if (toastTimer) {
        clearTimeout(toastTimer);
        toastTimer = null;
      }
      set({ toastMessage: null });
    },

    loadShowcaseBlueprint: (id) => {
      const found =
        SHOWCASE_BLUEPRINTS.find((b) => b.id === id) ??
        GENERATED_SHOWCASE_BLUEPRINTS.find((b) => b.id === id);
      if (!found) return;
      paintCanvasManager.clearAll();
      const next = cloneBlueprint(found);
      soundFX.playPop();
      set({
        blueprint: next,
        history: [],
        warnings: computeStructuralWarnings(next),
        selectedWallId: null,
        homesDrawerOpen: false,
        showRoof: true,
        xrayLevel: 3,
        wallPaintProgress: {},
      });
      persistSession(next, { showRoof: true });
      get().showToast(`Loaded "${next.name}" — 100% unlocked & editable!`);
    },

    undo: () => {
      const { history } = get();
      if (history.length === 0) return;
      const prev = history[history.length - 1];
      paintCanvasManager.clearAll();
      soundFX.playPop();
      set({
        blueprint: prev,
        history: history.slice(0, -1),
        warnings: computeStructuralWarnings(prev),
        selectedFurnitureId: null,
      });
      persistSession(prev);
      get().showToast('Undid last change');
    },

    saveCurrentBuild: (customName) => {
      const { blueprint, driveway, unlockedStreets } = get();
      const bp = cloneBlueprint(blueprint);
      const now = Date.now();
      const record: StoredBuildRecord = {
        id: `save-${now}`,
        name: customName?.trim() || `${bp.name} (Custom)`,
        savedAt: new Date(now).toLocaleString(),
        savedAtMs: now,
        blueprint: bp,
        driveway: { ...driveway },
        unlockedStreets: { ...unlockedStreets },
        // Every primed/painted wall canvas → PNG, so brushstrokes survive refreshes
        wallPaint: paintCanvasManager.exportAllPaint(),
      };
      const summary = toSavedSummary(record);
      set({ savedBuilds: [summary, ...get().savedBuilds] });
      soundFX.playPop();

      idbPutBuild(record)
        .then(() => {
          const painted = summary.paintedWallCount ?? 0;
          get().showToast(
            `Saved "${record.name}" permanently on your PC${
              painted > 0 ? ` (with ${painted} painted wall${painted === 1 ? '' : 's'})` : ''
            }!`
          );
        })
        .catch(() => {
          // IndexedDB unavailable (e.g. private mode): fall back to blueprint-only localStorage
          try {
            const legacy = get().savedBuilds.map(({ paintedWallCount: _p, ...rest }) => rest);
            localStorage.setItem(STORAGE_KEY, JSON.stringify(legacy));
          } catch {
            // ignore storage quota errors
          }
          get().showToast(`Saved "${record.name}" (layout only — browser storage for paint is unavailable)`);
        });
    },

    loadSavedBuild: (recordId) => {
      const summary = get().savedBuilds.find((r) => r.id === recordId);
      if (!summary) return;

      const apply = (rec: StoredBuildRecord | SavedBuildRecord, full?: StoredBuildRecord) => {
        paintCanvasManager.clearAll();
        // Queue every saved wall PNG; each is drawn as soon as its wall canvas is recreated
        paintCanvasManager.restoreAllPaint(full?.wallPaint);
        const next = cloneBlueprint(rec.blueprint);
        set({
          blueprint: next,
          history: [],
          warnings: computeStructuralWarnings(next),
          homesDrawerOpen: false,
          selectedWallId: null,
          grabbedObject: null,
          activeSnapIndicator: null,
          wallPaintProgress: {},
          ...(full?.driveway ? { driveway: { ...full.driveway } } : {}),
          ...(full?.unlockedStreets ? { unlockedStreets: { ...full.unlockedStreets } } : {}),
        });
        soundFX.playPop();
        get().showToast(`Loaded saved build "${rec.name}"`);
      };

      idbGetBuild(recordId)
        .then((full) => apply(full ?? summary, full))
        .catch(() => apply(summary));
    },

    deleteSavedBuild: (recordId) => {
      const updated = get().savedBuilds.filter((r) => r.id !== recordId);
      set({ savedBuilds: updated });
      idbDeleteBuild(recordId).catch(() => {
        // ignore — record may only exist in legacy storage
      });
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const legacy = (JSON.parse(raw) as SavedBuildRecord[]).filter((r) => r.id !== recordId);
          localStorage.setItem(STORAGE_KEY, JSON.stringify(legacy));
        }
      } catch {
        // ignore
      }
    },

    addCustomWall: (start, end, framedOnly) => {
      const bp = cloneBlueprint(get().blueprint);
      const len = Math.hypot(end[0] - start[0], end[1] - start[1]);
      if (len < 2) return;
      const wall: WallSegment = {
        id: `wall-${Date.now()}`,
        label: `Custom Wall (${Math.round(len)}')`,
        start,
        end,
        heightFt: 8,
        isExterior: false,
        isLoadBearing: false,
        interiorColor: '#f7efe3',
        exteriorColor: '#f7efe3',
        sidingStyle: 'clapboard',
        openings: [],
        layers: framedOnly ? makeFramedOnlyLayers(len, false) : makeFinishedLayers(len, false),
      };
      bp.walls.push(wall);
      soundFX.playHammer();
      commitBlueprint(bp);
      get().showToast(`Added ${Math.round(len)}' wall with 16" O.C. studs!`);
    },

    applyBlueprintEdit: (mutate, toast) => {
      const bp = cloneBlueprint(get().blueprint);
      if (mutate(bp) === false) return;
      commitBlueprint(bp);
      if (toast) get().showToast(toast);
    },

    removeWall: (wallId) => {
      const bp = cloneBlueprint(get().blueprint);
      bp.walls = bp.walls.filter((w) => w.id !== wallId);
      paintCanvasManager.removeWall(wallId);
      soundFX.playPop();
      commitBlueprint(bp);
      set({ selectedWallId: null });
      get().showToast('Removed wall segment.');
    },

    clearLot: (lotId = DEFAULT_LOT_ID) => {
      const lot = LOTS[lotId];
      const { blueprint, removed } = clearLotFromBlueprint(cloneBlueprint(get().blueprint), lot);
      if (removed === 0) {
        get().showToast(`${lot.name} is already empty.`);
        return;
      }
      // Paint canvases are kept on purpose so Undo brings the walls back still painted.
      soundFX.playPop();
      commitBlueprint(blueprint);
      set({ selectedWallId: null, selectedFurnitureId: null, grabbedObject: null });
      get().showToast(`Cleared ${lot.name}: removed ${removed} piece${removed === 1 ? '' : 's'}. Undo brings it back.`);
    },

    addOpeningToWall: (wallId, type) => {
      const bp = cloneBlueprint(get().blueprint);
      const wall = bp.walls.find((w) => w.id === wallId);
      if (!wall) return;
      const len = Math.hypot(wall.end[0] - wall.start[0], wall.end[1] - wall.start[1]);
      const widthFt = type === 'door' ? 3 : 4;
      if (len < widthFt + 2) {
        get().showToast('Wall is too short to fit another opening!');
        return;
      }
      const offsetFt = Math.max(1, len / 2 - widthFt / 2);
      wall.openings.push({
        id: `op-${Date.now()}`,
        type,
        offsetFt,
        widthFt,
        heightFt: type === 'door' ? 6.8 : 4,
        sillHeightFt: type === 'door' ? 0 : 2.8,
        hasHeader: true,
      });
      soundFX.playHammer();
      commitBlueprint(bp);
      get().showToast(
        `Framed a ${type} opening with King Studs, Jack Studs, and a Double 2×8 Header!`
      );
    },

    interactWithWallTool: (wallId, panelIndex) => {
      const { activeTool, realismAssist, paintColor } = get();
      const bp = cloneBlueprint(get().blueprint);
      const wall = bp.walls.find((w) => w.id === wallId);
      if (!wall) return;

      if (activeTool === 'hammer') {
        const needsWork =
          !wall.layers.hasFraming ||
          wall.layers.removedStudIndices.length > 0 ||
          wall.openings.some((o) => !o.hasHeader);
        if (!needsWork) {
          get().setHoveredPart({
            specId: 'wall_stud',
            wallId: wall.id,
            detailNote: 'Already framed! Next step on exterior walls: OSB Sheathing (Key 2).',
          });
          return;
        }
        wall.layers.hasFraming = true;
        wall.layers.removedStudIndices = [];
        wall.openings.forEach((o) => (o.hasHeader = true));
        soundFX.playHammer();
        commitBlueprint(bp);
        get().showToast('Secured 2×4 studs (16" O.C.) and structural headers!');
        return;
      }

      if (activeTool === 'sheathing') {
        if (!wall.isExterior) {
          get().showToast('Interior partition walls do not need exterior OSB sheathing — head straight to Drywall!');
          return;
        }
        if (!wall.layers.hasFraming) {
          get().showToast('Build order: Frame 2×4 studs first before nailing OSB sheathing!');
          return;
        }
        if (wall.layers.hasSheathing) {
          get().setHoveredPart({
            specId: 'osb_sheathing',
            wallId: wall.id,
            detailNote: 'Already sheathed! Next step: Exterior Siding (Key 3) or Interior Insulation (Key 4).',
          });
          return;
        }
        if (!consumePallet('sheathing', 'OSB Sheathing')) return;
        wall.layers.hasSheathing = true;
        soundFX.playHammer();
        commitBlueprint(bp);
        get().setHoveredPart({
          specId: 'osb_sheathing',
          wallId: wall.id,
          detailNote: 'OSB Sheathing installed! Ties studs into a rigid shear box against wind.',
        });
        get().showToast(`Nailed 4'×8' OSB structural sheathing onto ${wall.label}!`);
        return;
      }

      if (activeTool === 'siding') {
        if (!wall.isExterior) {
          get().showToast('Exterior siding only goes on exterior walls!');
          return;
        }
        if (!wall.layers.hasSheathing) {
          get().showToast('Build order: Nail OSB Sheathing first (Key 2) before installing Exterior Siding!');
          return;
        }
        if (wall.layers.hasExteriorSiding) {
          get().setHoveredPart({
            specId: 'exterior_siding',
            wallId: wall.id,
            detailNote: 'Already sided & weatherproofed!',
          });
          return;
        }
        if (!consumePallet('siding', 'Exterior Siding')) return;
        wall.layers.hasExteriorSiding = true;
        soundFX.playHammer();
        commitBlueprint(bp);
        get().setHoveredPart({
          specId: 'exterior_siding',
          wallId: wall.id,
          detailNote: 'Exterior Siding installed! Shields the wall assembly from rain and storms.',
        });
        get().showToast(`Installed weather-tight Exterior Siding on ${wall.label}!`);
        return;
      }

      if (activeTool === 'insulate') {
        if (!wall.layers.hasFraming) {
          get().showToast('Build order: Frame the studs first before tucking in insulation batts!');
          return;
        }
        if (wall.isExterior && !wall.layers.hasSheathing) {
          get().setHoveredPart({
            specId: 'osb_sheathing',
            wallId: wall.id,
            isWarning: true,
            detailNote:
              'Build Order Tip: Close in exterior OSB Sheathing (Key 2) first so rain cannot soak your fiberglass insulation!',
          });
          get().showToast('Build order: Install OSB Sheathing (Key 2) on exterior walls before Insulating!');
          return;
        }
        if (wall.layers.hasInsulation) {
          get().setHoveredPart({
            specId: 'insulation_batt',
            wallId: wall.id,
            detailNote: 'Already insulated! Next step: Hang 4\'×8\' Drywall sheets (Key 6).',
          });
          return;
        }
        if (!consumePallet('insulation', 'Insulation Rolls')) return;
        wall.layers.hasInsulation = true;
        soundFX.playPop();
        commitBlueprint(bp);
        get().setHoveredPart({
          specId: 'insulation_batt',
          wallId: wall.id,
          detailNote: 'R-15 Insulation installed! Traps warm air between the 16" O.C. studs.',
        });
        get().showToast('Tucked R-15 fiberglass insulation batts between the 16" stud bays!');
        return;
      }

      if (activeTool === 'drywall') {
        if (!wall.layers.hasFraming) {
          get().showToast('Build order: Drywall needs 2×4 studs behind it to screw into!');
          return;
        }
        if (wall.isExterior && !wall.layers.hasSheathing) {
          get().showToast('Build order: Install exterior OSB Sheathing (Key 2) before hanging interior Drywall!');
          return;
        }
        if (wall.layers.drywallPanels.every(Boolean)) {
          get().setHoveredPart({
            specId: 'drywall_sheet',
            wallId: wall.id,
            detailNote: 'All drywall sheets are already hung! Next step: Tape & Mud seams (Key 6).',
          });
          return;
        }
        if (!consumePallet('drywall', 'Drywall Sheets')) return;
        if (realismAssist || panelIndex === undefined) {
          wall.layers.drywallPanels = wall.layers.drywallPanels.map(() => true);
        } else {
          const nextIdx =
            panelIndex >= 0 && !wall.layers.drywallPanels[panelIndex]
              ? panelIndex
              : wall.layers.drywallPanels.findIndex((p) => !p);
          if (nextIdx !== -1) {
            wall.layers.drywallPanels[nextIdx] = true;
          } else {
            return;
          }
        }
        soundFX.playDrywallScrew();
        commitBlueprint(bp);
        const hungCount = wall.layers.drywallPanels.filter(Boolean).length;
        get().setHoveredPart({
          specId: 'drywall_sheet',
          wallId: wall.id,
          detailNote: `Hung ${hungCount}/${wall.layers.drywallPanels.length} drywall sheets on ${wall.label}.`,
        });
        get().showToast(
          `Hung 4'×8' drywall sheet (${hungCount}/${wall.layers.drywallPanels.length}) screwed into the studs!`
        );
        return;
      }

      if (activeTool === 'mud') {
        const anyDrywall = wall.layers.drywallPanels.some(Boolean);
        if (!anyDrywall) {
          get().showToast('Build order: Hang drywall sheets first before taping and mudding the seams!');
          return;
        }
        if (wall.layers.isMudded) {
          get().setHoveredPart({
            specId: 'drywall_mud',
            wallId: wall.id,
            detailNote: 'Seams are already taped & mudded! Next step: Seal with Primer (Key 8).',
          });
          return;
        }
        if (!consumePallet('mud', 'Joint Mud')) return;
        wall.layers.isMudded = true;
        soundFX.playBrush();
        commitBlueprint(bp);
        get().showToast('Taped & feathered joint compound over seams and screw dimples!');
        return;
      }

      if (activeTool === 'primer') {
        const anyDrywall = wall.layers.drywallPanels.some(Boolean);
        if (!anyDrywall) {
          get().showToast('Build order: Hang drywall first before applying primer!');
          return;
        }
        if (!wall.layers.isMudded) {
          get().showToast('Build order: Tape & Mud drywall seams (Key 6) before sealing with Primer!');
          return;
        }
        if (wall.layers.isPrimed) {
          get().setHoveredPart({
            specId: 'wall_primer',
            wallId: wall.id,
            detailNote: 'Already sealed with primer! Ready for Paintbrush (Key 9) or Roller.',
          });
          return;
        }
        if (!consumePallet('primer', 'Primer')) return;
        wall.layers.isPrimed = true;
        paintCanvasManager.applyPrimerCoat(wallId);
        soundFX.playBrush();
        commitBlueprint(bp);
        get().showToast('Sealed drywall with primer! Paint will now glide on evenly without flashing.');
        return;
      }

      if ((activeTool === 'paintbrush' || activeTool === 'roller') && realismAssist) {
        const anyDrywall = wall.layers.drywallPanels.some(Boolean);
        if (!anyDrywall) {
          get().showToast('Build order: Hang drywall before painting!');
          return;
        }
        paintCanvasManager.fillWallColor(wallId, paintColor, wall.layers.isPrimed);
        wall.interiorColor = paintColor;
        soundFX.playBrush();
        commitBlueprint(bp);
        get().setWallPaintProgress(wallId, 100);
        get().showToast(
          wall.layers.isPrimed
            ? 'Painted wall with a smooth, even coat!'
            : 'Painted over raw unprimed drywall—notice the faint seam "flashing"! Try priming first.'
        );
        return;
      }

      if (activeTool === 'remove') {
        // Peel back one layer at a time cleanly
        if (wall.layers.hasBaseboard) {
          wall.layers.hasBaseboard = false;
          get().showToast('Removed baseboard trim (Aesthetic).');
        } else if (wall.layers.drywallPanels.some(Boolean)) {
          wall.layers.drywallPanels = wall.layers.drywallPanels.map(() => false);
          wall.layers.isMudded = false;
          wall.layers.isPrimed = false;
          paintCanvasManager.removeWall(wallId);
          get().showToast('Removed drywall sheets—now you can see the insulation & 16" studs!');
        } else if (wall.layers.hasInsulation) {
          wall.layers.hasInsulation = false;
          get().showToast('Removed fiberglass insulation batts.');
        } else if (wall.layers.hasExteriorSiding) {
          wall.layers.hasExteriorSiding = false;
          get().showToast('Removed exterior siding—OSB sheathing is now exposed.');
        } else if (wall.layers.hasSheathing) {
          wall.layers.hasSheathing = false;
          get().showToast('Removed OSB sheathing—bare 2×4 studs are now exposed.');
        } else if (wall.layers.hasFraming) {
          wall.layers.hasFraming = false;
          get().showToast(
            wall.isLoadBearing
              ? 'Heads up! You removed load-bearing framing—check the friendly structural warning!'
              : 'Removed non-load-bearing partition framing.'
          );
        } else {
          return;
        }
        soundFX.playPop();
        commitBlueprint(bp);
      }
    },

    removeHeader: (wallId, openingId) => {
      const bp = cloneBlueprint(get().blueprint);
      const wall = bp.walls.find((w) => w.id === wallId);
      if (!wall) return;
      const op = wall.openings.find((o) => o.id === openingId);
      if (!op) return;
      op.hasHeader = false;
      soundFX.playPop();
      commitBlueprint(bp);
      get().showToast(
        'Friendly Structural Warning: Without a header, roof weight pushes straight down on the window!'
      );
    },

    removeStud: (wallId, studIndex) => {
      const bp = cloneBlueprint(get().blueprint);
      const wall = bp.walls.find((w) => w.id === wallId);
      if (!wall) return;
      if (!wall.layers.removedStudIndices.includes(studIndex)) {
        wall.layers.removedStudIndices.push(studIndex);
      }
      soundFX.playPop();
      commitBlueprint(bp);
      if (wall.isLoadBearing) {
        get().showToast(
          'Friendly Structural Warning: Removing a load-bearing stud weakens the 16" O.C. wall frame!'
        );
      }
    },

    togglePorchColumn: (columnId, removed) => {
      const bp = cloneBlueprint(get().blueprint);
      const col = bp.columns.find((c) => c.id === columnId);
      if (!col) return;
      col.removed = removed;
      soundFX.playPop();
      commitBlueprint(bp);
      if (removed) {
        get().showToast(
          'Friendly Structural Warning: That porch column supports the roof overhang!'
        );
      }
    },

    applyQuickPaintToWall: (wallId, color) => {
      const bp = cloneBlueprint(get().blueprint);
      const wall = bp.walls.find((w) => w.id === wallId);
      if (!wall) return;
      wall.interiorColor = color;
      paintCanvasManager.fillWallColor(wallId, color, wall.layers.isPrimed);
      soundFX.playBrush();
      commitBlueprint(bp);
    },

    changeExteriorSidingColor: (wallId, color) => {
      const bp = cloneBlueprint(get().blueprint);
      const wall = bp.walls.find((w) => w.id === wallId);
      if (!wall) return;
      wall.exteriorColor = color;
      soundFX.playBrush();
      commitBlueprint(bp);
    },

    resolveWarning: (warning) => {
      const bp = cloneBlueprint(get().blueprint);
      if (warning.fixType === 'restore_column' && warning.columnId) {
        const col = bp.columns.find((c) => c.id === warning.columnId);
        if (col) col.removed = false;
      } else if (warning.wallId) {
        const wall = bp.walls.find((w) => w.id === warning.wallId);
        if (wall) {
          if (warning.fixType === 'restore_framing') {
            wall.layers.hasFraming = true;
          } else if (warning.fixType === 'restore_studs') {
            wall.layers.removedStudIndices = [];
          } else if (warning.fixType === 'restore_header' && warning.openingId) {
            const op = wall.openings.find((o) => o.id === warning.openingId);
            if (op) op.hasHeader = true;
          }
        }
      }
      soundFX.playHammer();
      commitBlueprint(bp);
      get().showToast('Structural support restored! Load path is safe again.');
    },

    stripWallToStuds: (wallId) => {
      const bp = cloneBlueprint(get().blueprint);
      const wall = bp.walls.find((w) => w.id === wallId);
      if (!wall) return;
      wall.layers.drywallPanels = wall.layers.drywallPanels.map(() => false);
      wall.layers.isMudded = false;
      wall.layers.isPrimed = false;
      wall.layers.hasBaseboard = false;
      wall.layers.hasInsulation = false;
      paintCanvasManager.removeWall(wallId);
      soundFX.playPop();
      commitBlueprint(bp);
      get().showToast(`Stripped "${wall.label}" down to bare 16" O.C. studs—ready for carpentry!`);
    },

    finishWallCompletely: (wallId) => {
      const bp = cloneBlueprint(get().blueprint);
      const wall = bp.walls.find((w) => w.id === wallId);
      if (!wall) return;
      const len = Math.hypot(wall.end[0] - wall.start[0], wall.end[1] - wall.start[1]);
      wall.layers = makeFinishedLayers(len, wall.isExterior);
      paintCanvasManager.removeWall(wallId);
      soundFX.playHammer();
      commitBlueprint(bp);
      get().showToast(`Completed all layers on "${wall.label}"!`);
    },

    installWallEnvelope: (wallId, layer) => {
      const bp = cloneBlueprint(get().blueprint);
      const wall = bp.walls.find((w) => w.id === wallId);
      if (!wall) return;
      if (layer === 'sheathing') {
        wall.layers.hasSheathing = true;
        soundFX.playHammer();
        commitBlueprint(bp);
        get().showToast(`Nailed 7/16" OSB sheathing onto "${wall.label}" — framing & drywall are now shielded!`);
      } else {
        wall.layers.hasSheathing = true;
        wall.layers.hasExteriorSiding = true;
        soundFX.playHammer();
        commitBlueprint(bp);
        get().showToast(`Installed weatherproof exterior siding on "${wall.label}" — 100% rain-sealed!`);
      }
    },

    installRoofShingles: () => {
      const bp = cloneBlueprint(get().blueprint);
      if (!bp.roof) return;
      bp.roof.hasShingles = true;
      soundFX.playHammer();
      commitBlueprint(bp);
      set({ showRoof: true });
      get().showToast('Installed weatherproof roof shingles — the whole house is now dried-in!');
    },

    applyRoofShinglesTool: () => {
      const bp = cloneBlueprint(get().blueprint);
      if (!bp.roof) return;
      if (bp.roof.hasShingles) {
        get().setHoveredPart({
          specId: 'roof_shingles',
          detailNote: 'Roof is already shingled and weatherproofed!',
        });
        return;
      }
      if (!consumePallet('shingles', 'Roof Shingles')) return;
      bp.roof.hasShingles = true;
      soundFX.playHammer();
      commitBlueprint(bp);
      set({ showRoof: true });
      get().setHoveredPart({
        specId: 'roof_shingles',
        detailNote: 'Asphalt roof shingles installed! Rain now sheds cleanly off the gable roof.',
      });
      get().showToast('Installed asphalt roof shingles — your home is now weather-tight!');
    },
  };
}));

/**
 * Hydrates saved builds from IndexedDB on startup and migrates any legacy
 * localStorage saves (blueprint-only) into IndexedDB once.
 */
async function hydrateSavedBuildsFromIdb() {
  try {
    const legacy = loadSavedBuildsFromStorage();
    const stored = await idbGetAllBuilds();
    const storedIds = new Set(stored.map((r) => r.id));
    const toMigrate: StoredBuildRecord[] = legacy
      .filter((r) => !storedIds.has(r.id))
      .map((r) => {
        const ms = Number(r.id.replace('save-', '')) || 0;
        return { id: r.id, name: r.name, savedAt: r.savedAt, savedAtMs: ms, blueprint: r.blueprint };
      });
    if (toMigrate.length > 0) {
      await idbPutBuilds(toMigrate);
    }
    if (legacy.length > 0) {
      localStorage.removeItem(STORAGE_KEY);
    }
    const all = [...stored, ...toMigrate].sort((a, b) => (b.savedAtMs ?? 0) - (a.savedAtMs ?? 0));
    // Keep any build saved during this async hydration window
    const inMemory = useGameStore.getState().savedBuilds;
    const allIds = new Set(all.map((r) => r.id));
    const extra = inMemory.filter((r) => !allIds.has(r.id));
    useGameStore.setState({ savedBuilds: [...extra, ...all.map(toSavedSummary)] });
  } catch {
    // IndexedDB unavailable — legacy localStorage list (already in state) keeps working
  }
}

if (typeof window !== 'undefined') {
  void hydrateSavedBuildsFromIdb();
}
