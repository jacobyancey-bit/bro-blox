import { garage } from '../engine/downtown/garage';
import { startPartStates } from '../engine/downtown/lightItems';
import { create } from 'zustand';
import type { AssetPhaseId } from '../data/assets/types';
import { getInteractiveAssetSpec } from '../data/assets';
import { useWorldTileStore } from './useWorldTileStore';
import { vehicleSpec } from '../engine/vehicleRatings';
import { townCarOf } from '../engine/vehicleRules';
import {
  computeLinearDragRun,
  isLinearDragSpec,
  type LinearRunSegment,
  type SnapPointKind,
} from '../engine/interactiveSnap';
import { cycleSimilarSpec } from '../engine/interactiveFamilies';
import type {
  DoorAssemblyPreset,
  StructuralAssemblyState,
  StructuralFinishChannel,
} from '../data/assets/structuralTypes';
import {
  findGarageDoorsInRange,
  GARAGE_CAR_REMOTE_RANGE_FT,
  GARAGE_DOOR_PANEL_NODE,
  GARAGE_WALL_SWITCH_RANGE_FT,
  isGarageWallSwitchSpecId,
} from '../engine/garageDoorRules';
import {
  findLightsInRange,
  getLightEmissiveNodes,
  isDimmerNode,
  isWallLightSwitchSpecId,
  nextDimmerLevel,
} from '../engine/electricalWiring';
import {
  clearInteractiveRoomStorage,
  loadInteractiveRoomFromStorage,
  parseInteractiveRoomJson,
  saveInteractiveRoomToStorage,
  serializeInteractiveRoom,
} from '../engine/interactiveAssetsSave';
import { getRoomTemplate, type RoomTemplateId } from '../data/assets/roomTemplates';
import type { FieldToolSpecId } from '../engine/maintenanceLoops';
import { cueForPartNode, playInteractiveCue } from '../engine/interactiveAudio';
import { resolveVehicleEngineProfile, vehicleAudioEngine, type VehicleTerrainKind } from '../engine/vehicleAudio';
import {
  getVehicleCargoSlotLocal,
  getVehicleSeatDoorNode,
  isDrivableVehicleSpec,
  vehicleLocalToWorld,
  type VehicleGear,
  type VehicleSeatId,
} from '../engine/vehicleDrive';
import { getRadioStation, vehicleRadioEngine, wrapStation } from '../engine/vehicleRadio';
import {
  CAB_DOME_AUTO_OFF_MS,
  nextVehicleLedBrightness,
  nextVehicleLedSymbol,
  type VehicleLedSymbolId,
} from '../engine/vehicleLedSymbols';

import type * as THREE from 'three';
import type { LiveRig } from '../engine/vehicleDrive';
import type { WheelSetup } from '../engine/suspension';

/** Mutable 60fps wheel-spin, steering & suspension map so driving updates smoothly without React re-renders. */
export const liveVehicleMotion: Record<
  string,
  {
    wheelSpinRad: number;
    steerAngleRad: number;
    speedFtS: number;
    isPeelingOut: boolean;
    terrain: VehicleTerrainKind;
    pitchRad?: number;
    pitchVel?: number;
    rollRad?: number;
    rollVel?: number;
    bodyPitchRad?: number;
    bodyRollRad?: number;
    heaveFt?: number;
    heaveVel?: number;
    tireSquashY?: number;
    throttleSmooth?: number;
    lateralVel?: number;
    gear?: VehicleGear;
    rpm?: number;
    mph?: number;
    braking?: boolean;
    reversing?: boolean;
    turnSignal?: -1 | 0 | 1;
    fuelPct?: number;
    /** Its four springs and tyres (approved cars). */
    rig?: LiveRig;
  }
> = {};

/** Direct Three.js Group refs for placed vehicles & carried cargo so driving moves them synchronously in 1 unified frame with zero React-render jitter. */
export const liveAssetGroups: Record<string, THREE.Group | null> = {};

/**
 * Optional rules a game mode adds to placing 3D pieces (the downtown demo: lot bounds, overlaps, money, the house
 * blueprint). `assist` may move the ghost onto a marked spot; `gate` returns the segments that may be built and why
 * the rest may not. Null everywhere else: placement is then free, as before.
 */
export const placementHooks: {
  assist: ((specId: string, aim: readonly [number, number], at: { position: [number, number, number]; rotationY: number }) => { position: [number, number, number]; rotationY: number; label: string } | null) | null;
  gate: ((specId: string, segments: readonly LinearRunSegment[]) => { segments: LinearRunSegment[]; reason: string | null }) | null;
  /** Why a piece may not go there (null: it may). Asked by the ghost; no side effects. */
  problem: ((specId: string, seg: LinearRunSegment) => string | null) | null;
} = { assist: null, gate: null, problem: null };

/** Pieces that belong to the scene, not the player (uids starting "town-"): never removed, sold or undone. */
export const isTownOwned = (uid: string) => uid.startsWith('town-');

/** Shared timestamp guard: set on pointerdown of any interactive 3D part so Tile Build never places a tile underneath. */
export const interactivePointerGuard = {
  claimedUntil: 0,
};

/**
 * Live ghost placement & drag state kept outside React for 60fps aiming in first-person, third-person & architect views.
 */
export const interactiveGhostAim: {
  active: boolean;
  position: [number, number, number];
  rotationY: number;
  snapped: boolean;
  snapKind: SnapPointKind | null;
  snapPointPos: [number, number, number] | null;
  snapLabel: string | null;
  dragging: boolean;
  dragStart: [number, number, number] | null;
  dragStartRotY: number;
  dragSegments: LinearRunSegment[];
  dragLengthFt: number;
} = {
  active: false,
  position: [0, 0, 0],
  rotationY: 0,
  snapped: false,
  snapKind: null,
  snapPointPos: null,
  snapLabel: null,
  dragging: false,
  dragStart: null,
  dragStartRotY: 0,
  dragSegments: [],
  dragLengthFt: 0,
};

export interface InteractivePromptTarget {
  uid: string;
  nodeName: string;
  label: string;
  assetName: string;
}

export type VehicleIgnitionKeyStyle = 'classic_brass' | 'modern_fob' | 'sport_red' | 'cabin_pine';

export const VEHICLE_KEY_STYLE_LABELS: Record<VehicleIgnitionKeyStyle, string> = {
  classic_brass: 'Classic Brass + Leather',
  modern_fob: 'Modern Smart Fob',
  sport_red: 'Sport Red Lanyard',
  cabin_pine: 'Cozy Pine Charm',
};

const VEHICLE_KEY_STYLES: readonly VehicleIgnitionKeyStyle[] = [
  'classic_brass',
  'modern_fob',
  'sport_red',
  'cabin_pine',
];

export interface PlacedInteractiveAsset {
  uid: string;
  specId: string;
  position: [number, number, number];
  rotationY: number;
  /** Optional horizontal length scale for auto-trimmed wall/beam segments. */
  scaleX?: number;
  partStates: Record<string, boolean>;
  /** Optional dimmer multiplier (0.25..1.25) driven by wall dimmers / vehicle LED brightness. */
  dimmerLevel?: number;
  /** Optional glowing LED headlight symbol pattern for vehicles */
  ledSymbol?: VehicleLedSymbolId;
  /** Timestamp (ms) when the vehicle's engine was last turned off (drives 1-min headlight auto-off) */
  engineOffAtMs?: number;
  /** Interior cab dome light state (turns on when door opens, auto-off 5s after engine start) */
  cabLightOn?: boolean;
  /** Timestamp (ms) when the cab dome light should automatically shut off */
  cabLightAutoOffAtMs?: number;
  /** Whether the driver's seatbelt is currently buckled */
  seatbeltOn?: boolean;
  /** Accessory lights toggle (roof/grille accents + truck bed work light) */
  accessoryLightsOn?: boolean;
  /** Dedicated truck bed work light (low-glare illumination inside the truck bed) */
  bedLightOn?: boolean;
  /** Remaining fuel tank percentage (0..100, defaults to 100) */
  /** Air, wheel tilt and springs the owner chose. */
  wheelSetup?: WheelSetup;
  fuelPct?: number;
  /** Selected FM radio station index (0 = Off) */
  radioStationIndex?: number;
  /** Selected physical ignition key & keychain style */
  ignitionKeyStyle?: VehicleIgnitionKeyStyle;
  /** Vehicle dash, radio & accessory light brightness multiplier (0.15..1.5, default 1.0) */
  dashBrightness?: number;
  /** When loaded into a truck/van cargo bed, locks rigidly to that vehicle so it never falls out */
  carriedByVehicleUid?: string;
  cargoLocalOffset?: [number, number, number];
  cargoLocalRotY?: number;
  /** Phase A Structural Assembly: per-socket child parts + per-channel PBR finishes */
  assembly?: StructuralAssemblyState;
}

export interface GhostHudReadout {
  snapped: boolean;
  snapLabel: string | null;
  dragging: boolean;
  dragCount: number;
  dragLengthFt: number;
  /** Why it cannot be built here, when a mode's rules say so. */
  problem?: string | null;
}

interface InteractiveAssetsState {
  items: PlacedInteractiveAsset[];
  undoStack: string[][];
  redoStack: PlacedInteractiveAsset[][];
  selectedPhase: AssetPhaseId;
  placingSpecId: string | null;
  /** Current placement yaw in degrees (0..345) supporting all architectural angles (15°/45°/90°). */
  placementAngleDeg: number;
  angleStepDeg: 15 | 45 | 90;
  /** True after user explicitly presses R so snap respects their chosen corner/transition angle until next placement. */
  manualRotateOverride: boolean;
  placingElevationFt: number;
  snapEnabled: boolean;
  ghostReadout: GhostHudReadout | null;
  lastActionToast: { text: string; seq: number } | null;
  hoveredPrompt: InteractivePromptTarget | null;
  nearbyPrompt: InteractivePromptTarget | null;
  /** Currently inspected placed asset UID in the Structural Customizer */
  selectedAssetUid: string | null;
  /** Currently played musical instrument UID (opens Live Instrument Play HUD) */
  playingInstrumentUid: string | null;
  /** Player-crafted Door Presets saved to Quick-Use Slots for easy house-wide replication */
  doorPresets: DoorAssemblyPreset[];
  /** Currently armed Quick-Use Door Preset (auto-applied to newly placed doors/cabinets if set) */
  activeDoorPresetId: string | null;
  /** 10 ft drive-up proximity auto-open sensor for placed garage doors */
  garageAutoSensorEnabled: boolean;
  /** Carried field hand tool for Phase 9 maintenance loops */
  equippedTool: FieldToolSpecId | null;
  /** When true, heavy swaps require nearby workbench / tablesaw / garage lift */
  maintenanceEnforced: boolean;
  /** Latest workshop sawdust/dust particle burst position */
  lastAssemblyBurst: { pos: [number, number, number]; seq: number } | null;
  /** Currently driven placed modular vehicle UID */
  drivingVehicleUid: string | null;
  /** 3rd-person chase cam vs 1st-person cockpit cam while driving */
  drivingCameraMode: 'third' | 'first';
  /** Active avatar enter/exit vehicle animation state */
  vehicleTransition: { uid: string; phase: 'entering' | 'exiting'; progress: number; seat?: VehicleSeatId } | null;
  setSelectedPhase: (phase: AssetPhaseId) => void;
  toggleDrivingCameraMode: () => void;
  setDrivingCameraMode: (mode: 'third' | 'first') => void;
  startEnterVehicle: (uid: string, seat?: VehicleSeatId) => void;
  finishEnterVehicle: (uid: string) => void;
  startExitVehicle: () => void;
  finishExitVehicle: () => void;
  toggleVehicleAccessoryLights: (uid: string) => void;
  toggleVehicleBedLight: (uid: string) => void;
  cycleVehicleRadioStation: (uid: string, delta?: number) => void;
  cycleVehicleIgnitionKeyStyle: (uid: string) => void;
  adjustVehicleDashBrightness: (uid: string, delta: number) => void;
  refuelVehicle: (uid: string, source: 'gas_can' | 'gas_pump') => void;
  setVehicleTransitionProgress: (progress: number) => void;
  updateVehicleTransform: (uid: string, position: [number, number, number], rotationY: number) => void;
  cycleVehicleLights: (uid: string) => void;
  cycleVehicleLedSymbol: (uid: string) => void;
  toggleCabLight: (uid: string, forceState?: boolean, toastText?: string) => void;
  loadNearbyCargoIntoVehicle: (vehicleUid: string) => number;
  unloadVehicleCargo: (vehicleUid: string) => number;
  setGarageAutoSensorEnabled: (enabled: boolean) => void;
  setEquippedTool: (tool: FieldToolSpecId | null) => void;
  setMaintenanceEnforced: (enforced: boolean) => void;
  exportRoomJson: () => string;
  importRoomJson: (json: string) => { imported: number; skipped: number };
  hydrateSavedRoom: () => boolean;
  setPartState: (uid: string, nodeName: string, open: boolean, toastText?: string) => void;
  triggerCarGarageRemote: (originXZ: [number, number]) => boolean;
  selectAssetForCustomize: (uid: string | null) => void;
  setPlayingInstrumentUid: (uid: string | null) => void;
  setAssetSlot: (uid: string, socketName: string, partId: string | null) => void;
  setAssetFinish: (uid: string, channel: StructuralFinishChannel, swatchId: string) => void;
  saveDoorPreset: (preset: Omit<DoorAssemblyPreset, 'id'>) => string;
  deleteDoorPreset: (presetId: string) => void;
  setActiveDoorPreset: (presetId: string | null) => void;
  applyDoorPresetToAsset: (uid: string, presetId: string) => void;
  startPlacing: (specId: string) => void;
  cyclePlacingSimilar: (delta: 1 | -1) => void;
  cancelPlacing: () => void;
  rotatePlacement: (dir?: 1 | -1, stepOverrideDeg?: number) => void;
  setAngleStepDeg: (step: 15 | 45 | 90) => void;
  nudgeElevation: (deltaFt: number) => void;
  resetElevation: () => void;
  setSnapEnabled: (enabled: boolean) => void;
  setGhostReadout: (readout: GhostHudReadout | null) => void;
  setHoveredPrompt: (p: InteractivePromptTarget | null) => void;
  setNearbyPrompt: (p: InteractivePromptTarget | null) => void;
  placeAsset: (specId: string, position: [number, number, number], rotationY?: number) => string | null;
  placeBatch: (specId: string, segments: readonly LinearRunSegment[]) => string[];
  undoLastPlacement: () => boolean;
  redoLastPlacement: () => boolean;
  togglePart: (uid: string, nodeName: string, label: string) => void;
  removeAsset: (uid: string) => void;
  clearAll: () => void;
  loadShowroom: (cx: number, groundY: number, cz: number) => void;
  loadShowcaseRoom: (cx: number, groundY: number, cz: number) => void;
  loadRoomTemplate: (templateId: RoomTemplateId, cx: number, groundY: number, cz: number) => void;
}

let nextUid = 1;
let nextToastSeq = 1;
let nextPresetId = 1;
let nextBurstSeq = 1;

function persistStateSnapshot(state: {
  items: readonly PlacedInteractiveAsset[];
  doorPresets: readonly DoorAssemblyPreset[];
  activeDoorPresetId: string | null;
}) {
  saveInteractiveRoomToStorage(state.items, state.doorPresets, state.activeDoorPresetId);
}

function assemblyFromDoorPreset(
  preset: DoorAssemblyPreset,
  existing?: StructuralAssemblyState
): StructuralAssemblyState {
  const slots: Record<string, string | null> = { ...(existing?.slots ?? {}) };
  slots.Socket_Door_L = preset.doorPartId;
  slots.Socket_Door_R = preset.doorPartId;
  slots.Socket_Door_Leaf = preset.doorPartId;
  slots.Socket_Glass = preset.glassPartId;
  slots.Socket_Hardware = preset.hardwarePartId;

  const finishes: Partial<Record<StructuralFinishChannel, string>> = {
    ...(existing?.finishes ?? {}),
    door: preset.doorFinishId,
    hardware: preset.hardwareFinishId,
  };
  if (preset.glassFinishId) finishes.glass = preset.glassFinishId;
  return { slots, finishes };
}

function mkItem(
  specId: string,
  x: number,
  y: number,
  z: number,
  rotDeg = 0,
  partStates: Record<string, boolean> = {},
  assembly?: StructuralAssemblyState
): PlacedInteractiveAsset {
  return {
    uid: `ia-${nextUid++}`,
    specId,
    position: [x, y, z],
    rotationY: (rotDeg * Math.PI) / 180,
    partStates,
    assembly,
  };
}

/** Showrooms, templates and Clear would wipe a lot that is played by rules (the downtown demo). */
function blockedByMode(set: (p: Partial<InteractiveAssetsState>) => void): boolean {
  if (!placementHooks.gate) return false;
  set({ lastActionToast: { text: 'Not on this lot: build it piece by piece.', seq: nextToastSeq++ } });
  return true;
}

/** Pieces picked up, kept so Undo can put them back. Keys are the matching undo entries. */
const removedPieces = new Map<string, PlacedInteractiveAsset>();
let removedSeq = 0;
function rememberRemoved(piece: PlacedInteractiveAsset): string[] {
  const key = `removed:${removedSeq++}`;
  removedPieces.set(key, piece);
  if (removedPieces.size > 50) removedPieces.delete(removedPieces.keys().next().value!);
  return [key];
}
export const useInteractiveAssetsStore = create<InteractiveAssetsState>((set, get) => ({
  items: [],
  undoStack: [],
  redoStack: [],
  selectedPhase: 'arch',
  placingSpecId: null,
  placementAngleDeg: 0,
  angleStepDeg: 15,
  manualRotateOverride: false,
  placingElevationFt: 0,
  snapEnabled: true,
  ghostReadout: null,
  lastActionToast: null,
  hoveredPrompt: null,
  nearbyPrompt: null,
  selectedAssetUid: null,
  playingInstrumentUid: null,
  doorPresets: [],
  activeDoorPresetId: null,
  garageAutoSensorEnabled: true,
  equippedTool: 'mod_tool_screwdriver',
  maintenanceEnforced: false,
  lastAssemblyBurst: null,
  drivingVehicleUid: null,
  drivingCameraMode: 'third',
  vehicleTransition: null,

  setSelectedPhase: (phase) => set({ selectedPhase: phase }),

  toggleDrivingCameraMode: () =>
    set((s) => {
      const next = s.drivingCameraMode === 'first' ? 'third' : 'first';
      return {
        drivingCameraMode: next,
        lastActionToast: {
          text: next === 'first' ? 'Cockpit View (1st Person) — scroll out or press V for Chase Cam' : 'Chase Camera (3rd Person)',
          seq: nextToastSeq++,
        },
      };
    }),

  setDrivingCameraMode: (mode) =>
    set((s) => {
      if (s.drivingCameraMode === mode) return s;
      return {
        drivingCameraMode: mode,
        lastActionToast: {
          text: mode === 'first' ? 'Cockpit View (1st Person) — scroll out or press V for Chase Cam' : 'Chase Camera (3rd Person)',
          seq: nextToastSeq++,
        },
      };
    }),

  startEnterVehicle: (uid, seat = 'driver') => {
    const st = get();
    if (st.drivingVehicleUid || st.vehicleTransition) return;
    const item = st.items.find((i) => i.uid === uid);
    if (!item || !isDrivableVehicleSpec(item.specId)) return;
    if (uid === 'town-car' && garage.job) { set({ lastActionToast: { text: 'Your car is in work. Wait until Moss is done.', seq: nextToastSeq++ } }); return; }
    const doorNode = getVehicleSeatDoorNode(seat);
    vehicleAudioEngine.playDoorSound(true);
    set((s) => ({
      selectedAssetUid: null,
      vehicleTransition: { uid, phase: 'entering', progress: 0, seat },
      items: s.items.map((it) =>
        it.uid === uid
          ? {
              ...it,
              cabLightOn: true,
              cabLightAutoOffAtMs: undefined,
              partStates: { ...it.partStates, [doorNode]: true },
            }
          : it
      ),
      lastActionToast: { text: 'Getting into vehicle...', seq: nextToastSeq++ },
    }));
  },

  finishEnterVehicle: (uid) => {
    const st = get();
    const item = st.items.find((i) => i.uid === uid);
    if (!item) {
      set({ vehicleTransition: null, drivingVehicleUid: null });
      return;
    }
    const doorNode = getVehicleSeatDoorNode(st.vehicleTransition?.seat ?? 'driver');
    const engineProfile = resolveVehicleEngineProfile(item.specId, item.assembly?.slots?.Socket_Engine);
    vehicleAudioEngine.playDoorSound(false);
    vehicleAudioEngine.playSeatbeltSound(true);
    vehicleAudioEngine.start(engineProfile);
    const stationIdx = item.radioStationIndex ?? 0;
    if (stationIdx > 0) vehicleRadioEngine.start(stationIdx);
    const curFuel = item.fuelPct ?? 100;
    if (!liveVehicleMotion[uid]) {
      liveVehicleMotion[uid] = {
        wheelSpinRad: 0,
        steerAngleRad: 0,
        speedFtS: 0,
        isPeelingOut: false,
        terrain: 'grass',
        fuelPct: curFuel,
      };
    } else {
      liveVehicleMotion[uid].fuelPct = curFuel;
    }
    const engineLabel =
      vehicleSpec(townCarOf(item.specId) ?? '')?.engine ?? (engineProfile === 'v8' ? 'V8 Rumble' : engineProfile === 'inline4' ? 'Turbo I4' : 'Dual-Motor EV');
    const domeOffAt = Date.now() + CAB_DOME_AUTO_OFF_MS;
    set((s) => ({
      drivingVehicleUid: uid,
      vehicleTransition: null,
      items: s.items.map((it) =>
        it.uid === uid
          ? {
              ...it,
              fuelPct: curFuel,
              engineOffAtMs: undefined,
              seatbeltOn: true,
              cabLightOn: true,
              cabLightAutoOffAtMs: domeOffAt,
              partStates: { ...it.partStates, [doorNode]: false },
            }
          : it
      ),
      lastActionToast: {
        text: `Seatbelt buckled · ${engineLabel} — V cockpit · L lights · K acc/bed · R radio · E exit`,
        seq: nextToastSeq++,
      },
    }));
  },

  startExitVehicle: () => {
    const st = get();
    const uid = st.drivingVehicleUid;
    if (!uid || st.vehicleTransition) return;
    vehicleAudioEngine.stop();
    vehicleRadioEngine.stop();
    vehicleAudioEngine.playSeatbeltSound(false);
    vehicleAudioEngine.playDoorSound(true);
    const finalFuel = liveVehicleMotion[uid]?.fuelPct;
    if (liveVehicleMotion[uid]) {
      liveVehicleMotion[uid].speedFtS = 0;
      liveVehicleMotion[uid].isPeelingOut = false;
      liveVehicleMotion[uid].pitchRad = 0;
      liveVehicleMotion[uid].rollRad = 0;
      liveVehicleMotion[uid].bodyPitchRad = 0;
      liveVehicleMotion[uid].bodyRollRad = 0;
      liveVehicleMotion[uid].heaveFt = 0;
    }
    const offNow = Date.now();
    set((s) => ({
      drivingVehicleUid: null,
      vehicleTransition: { uid, phase: 'exiting', progress: 0, seat: 'driver' },
      items: s.items.map((it) => {
        if (it.uid === uid) {
          return {
            ...it,
            fuelPct: finalFuel ?? it.fuelPct ?? 100,
            engineOffAtMs: offNow,
            seatbeltOn: false,
            cabLightOn: true,
            cabLightAutoOffAtMs: offNow + 10_000,
            position: [...it.position] as [number, number, number],
            partStates: { ...it.partStates, Door_Leaf_Driver: true },
          };
        }
        if (it.carriedByVehicleUid === uid) {
          return { ...it, position: [...it.position] as [number, number, number] };
        }
        return it;
      }),
      lastActionToast: { text: 'Exiting vehicle...', seq: nextToastSeq++ },
    }));
  },

  finishExitVehicle: () => {
    const st = get();
    const uid = st.vehicleTransition?.uid;
    const doorNode = getVehicleSeatDoorNode(st.vehicleTransition?.seat ?? 'driver');
    vehicleAudioEngine.playDoorSound(false);
    set((s) => ({
      vehicleTransition: null,
      drivingVehicleUid: null,
      items: uid
        ? s.items.map((it) =>
            it.uid === uid ? { ...it, partStates: { ...it.partStates, [doorNode]: false } } : it
          )
        : s.items,
      lastActionToast: { text: 'Closed door & exited vehicle', seq: nextToastSeq++ },
    }));
  },

  toggleVehicleAccessoryLights: (uid) => {
    playInteractiveCue('switch_click');
    set((s) => {
      const target = s.items.find((it) => it.uid === uid);
      if (!target) return s;
      const nextOn = !target.accessoryLightsOn;
      const hasBed =
        target.specId === 'base_chassis_truck' ||
        Boolean(target.assembly?.slots?.Socket_Bed?.includes('bed'));
      return {
        items: s.items.map((it) =>
          it.uid === uid
            ? {
                ...it,
                accessoryLightsOn: nextOn,
                bedLightOn: hasBed ? nextOn : it.bedLightOn,
              }
            : it
        ),
        lastActionToast: {
          text: nextOn
            ? hasBed
              ? 'Accessory & Truck Bed Lights ON (K)'
              : 'Accessory Lights ON (K)'
            : 'Accessory Lights OFF',
          seq: nextToastSeq++,
        },
      };
    });
  },

  toggleVehicleBedLight: (uid) => {
    playInteractiveCue('switch_click');
    set((s) => {
      const target = s.items.find((it) => it.uid === uid);
      if (!target) return s;
      const nextOn = !target.bedLightOn;
      return {
        items: s.items.map((it) => (it.uid === uid ? { ...it, bedLightOn: nextOn } : it)),
        lastActionToast: {
          text: nextOn ? 'Truck Bed Work Light ON' : 'Truck Bed Work Light OFF',
          seq: nextToastSeq++,
        },
      };
    });
  },

  cycleVehicleRadioStation: (uid, delta = 1) => {
    set((s) => {
      const target = s.items.find((it) => it.uid === uid);
      if (!target) return s;
      const curIdx = target.radioStationIndex ?? 0;
      const nextIdx = wrapStation(curIdx + delta);
      const station = getRadioStation(nextIdx);
      if (s.drivingVehicleUid === uid) {
        if (nextIdx === 0) vehicleRadioEngine.stop();
        else vehicleRadioEngine.start(nextIdx);
      }
      return {
        items: s.items.map((it) => (it.uid === uid ? { ...it, radioStationIndex: nextIdx } : it)),
        lastActionToast: {
          text: nextIdx === 0 ? '📻 Radio OFF' : `📻 ${station.freq} — ${station.name}`,
          seq: nextToastSeq++,
        },
      };
    });
  },

  cycleVehicleIgnitionKeyStyle: (uid) => {
    playInteractiveCue('switch_click');
    set((s) => {
      const target = s.items.find((it) => it.uid === uid);
      if (!target) return s;
      const cur = target.ignitionKeyStyle ?? 'classic_brass';
      const idx = VEHICLE_KEY_STYLES.indexOf(cur);
      const next = VEHICLE_KEY_STYLES[(idx + 1) % VEHICLE_KEY_STYLES.length];
      return {
        items: s.items.map((it) => (it.uid === uid ? { ...it, ignitionKeyStyle: next } : it)),
        lastActionToast: {
          text: `🔑 Key Style: ${VEHICLE_KEY_STYLE_LABELS[next]}`,
          seq: nextToastSeq++,
        },
      };
    });
  },

  adjustVehicleDashBrightness: (uid, delta) => {
    playInteractiveCue('switch_click');
    set((s) => {
      const target = s.items.find((it) => it.uid === uid);
      if (!target) return s;
      const cur = target.dashBrightness ?? 1.0;
      const next = Math.round(Math.max(0.15, Math.min(1.5, cur + delta)) * 20) / 20;
      return {
        items: s.items.map((it) => (it.uid === uid ? { ...it, dashBrightness: next } : it)),
        lastActionToast: {
          text: `☀ Dash & Acc Brightness: ${Math.round(next * 100)}%`,
          seq: nextToastSeq++,
        },
      };
    });
  },

  refuelVehicle: (uid, source) => {
    playInteractiveCue('wood_slide');
    set((s) => {
      const target = s.items.find((it) => it.uid === uid);
      if (!target) return s;
      const cur = liveVehicleMotion[uid]?.fuelPct ?? target.fuelPct ?? 100;
      const added = source === 'gas_pump' ? 100 - cur : Math.min(45, 100 - cur);
      const nextFuel = Math.min(100, Math.round(cur + added));
      if (liveVehicleMotion[uid]) {
        liveVehicleMotion[uid].fuelPct = nextFuel;
      }
      return {
        items: s.items.map((it) => (it.uid === uid ? { ...it, fuelPct: nextFuel } : it)),
        lastActionToast: {
          text:
            source === 'gas_pump'
              ? `⛽ Filled tank at Gas Station (${nextFuel}%)`
              : `⛽ Poured Gas Can (+${Math.round(added)}% → ${nextFuel}%)`,
          seq: nextToastSeq++,
        },
      };
    });
  },

  setVehicleTransitionProgress: (progress) =>
    set((s) => (s.vehicleTransition ? { vehicleTransition: { ...s.vehicleTransition, progress } } : {})),

  updateVehicleTransform: (uid, position, rotationY) =>
    set((s) => ({
      items: s.items.map((it) => {
        if (it.uid === uid) return { ...it, position, rotationY };
        if (it.carriedByVehicleUid === uid && it.cargoLocalOffset) {
          return {
            ...it,
            position: vehicleLocalToWorld(position, rotationY, it.cargoLocalOffset),
            rotationY: rotationY + (it.cargoLocalRotY ?? 0),
          };
        }
        return it;
      }),
    })),

  loadNearbyCargoIntoVehicle: (vehicleUid) => {
    const st = get();
    const veh = st.items.find((i) => i.uid === vehicleUid);
    if (!veh || !isDrivableVehicleSpec(veh.specId)) return 0;

    const alreadyCarried = st.items.filter((i) => i.carriedByVehicleUid === vehicleUid);
    let nextSlot = alreadyCarried.length;
    if (nextSlot >= 4) {
      set({ lastActionToast: { text: 'Truck bed is full (4/4 cargo items)', seq: nextToastSeq++ } });
      return 0;
    }

    const bedCenterW = vehicleLocalToWorld(veh.position, veh.rotationY, [0, 0, -3.5]);
    const toLoad = new Map<string, { offset: [number, number, number]; rotY: number }>();

    for (const item of st.items) {
      if (nextSlot >= 4) break;
      if (item.uid === vehicleUid || item.carriedByVehicleUid) continue;
      if (isDrivableVehicleSpec(item.specId)) continue;
      // Skip large architectural walls, windows, beams, garage doors, and lifts
      if (
        item.specId.startsWith('base_wall_') ||
        item.specId.startsWith('base_win_') ||
        item.specId.startsWith('base_beam_') ||
        item.specId.startsWith('arch_') ||
        item.specId === 'base_garage_lift'
      ) {
        continue;
      }
      const dist = Math.min(
        Math.hypot(item.position[0] - bedCenterW[0], item.position[2] - bedCenterW[2]),
        Math.hypot(item.position[0] - veh.position[0], item.position[2] - veh.position[2])
      );
      if (dist <= 11) {
        const offset = getVehicleCargoSlotLocal(veh.specId, nextSlot++);
        toLoad.set(item.uid, { offset, rotY: item.rotationY - veh.rotationY });
      }
    }

    if (toLoad.size === 0) {
      set({ lastActionToast: { text: 'No portable items within 11 ft to load', seq: nextToastSeq++ } });
      return 0;
    }

    playInteractiveCue('wood_slide');
    set((s) => ({
      items: s.items.map((it) => {
        const slot = toLoad.get(it.uid);
        if (!slot) return it;
        return {
          ...it,
          carriedByVehicleUid: vehicleUid,
          cargoLocalOffset: slot.offset,
          cargoLocalRotY: slot.rotY,
          position: vehicleLocalToWorld(veh.position, veh.rotationY, slot.offset),
          rotationY: veh.rotationY + slot.rotY,
        };
      }),
      lastActionToast: {
        text: `Loaded ${toLoad.size} item${toLoad.size > 1 ? 's' : ''} securely into truck bed`,
        seq: nextToastSeq++,
      },
    }));
    return toLoad.size;
  },

  unloadVehicleCargo: (vehicleUid) => {
    const st = get();
    const veh = st.items.find((i) => i.uid === vehicleUid);
    if (!veh) return 0;
    const carried = st.items.filter((i) => i.carriedByVehicleUid === vehicleUid);
    if (carried.length === 0) return 0;

    playInteractiveCue('wood_slide');
    let idx = 0;
    set((s) => ({
      items: s.items.map((it) => {
        if (it.carriedByVehicleUid !== vehicleUid) return it;
        const dropLocal: [number, number, number] = [(idx - (carried.length - 1) / 2) * 2.4, 0, -9.8];
        idx++;
        return {
          ...it,
          carriedByVehicleUid: undefined,
          cargoLocalOffset: undefined,
          cargoLocalRotY: undefined,
          position: vehicleLocalToWorld(veh.position, veh.rotationY, dropLocal),
        };
      }),
      lastActionToast: {
        text: `Unloaded ${carried.length} item${carried.length > 1 ? 's' : ''} behind tailgate`,
        seq: nextToastSeq++,
      },
    }));
    return carried.length;
  },

  cycleVehicleLights: (uid) => {
    const st = get();
    const item = st.items.find((i) => i.uid === uid);
    if (!item) return;
    const next = nextVehicleLedBrightness(Boolean(item.partStates.Lamp_Bulb_Emissive), item.dimmerLevel ?? 0.75);
    const parkedNow = st.drivingVehicleUid !== uid ? Date.now() : undefined;
    playInteractiveCue('switch_click');
    set((s) => ({
      items: s.items.map((it) =>
        it.uid === uid
          ? {
              ...it,
              dimmerLevel: next.dimmerLevel,
              engineOffAtMs: next.on ? parkedNow : undefined,
              partStates: { ...it.partStates, Lamp_Bulb_Emissive: next.on },
            }
          : it
      ),
      lastActionToast: { text: `LED Headlights: ${next.label}`, seq: nextToastSeq++ },
    }));
  },

  cycleVehicleLedSymbol: (uid) => {
    const st = get();
    const item = st.items.find((i) => i.uid === uid);
    if (!item) return;
    const nextSym = nextVehicleLedSymbol(item.ledSymbol);
    const parkedNow = st.drivingVehicleUid !== uid ? Date.now() : undefined;
    playInteractiveCue('switch_click');
    set((s) => ({
      items: s.items.map((it) =>
        it.uid === uid
          ? {
              ...it,
              ledSymbol: nextSym.id,
              engineOffAtMs: parkedNow,
              partStates: { ...it.partStates, Lamp_Bulb_Emissive: true },
              dimmerLevel: it.dimmerLevel ?? 0.75,
            }
          : it
      ),
      lastActionToast: { text: `LED Symbol: ${nextSym.icon} ${nextSym.label}`, seq: nextToastSeq++ },
    }));
  },

  toggleCabLight: (uid, forceState, toastText) => {
    const item = get().items.find((i) => i.uid === uid);
    if (!item) return;
    const nextOn = forceState !== undefined ? forceState : !item.cabLightOn;
    if (forceState === undefined) playInteractiveCue('switch_click');
    set((s) => ({
      items: s.items.map((it) =>
        it.uid === uid ? { ...it, cabLightOn: nextOn, cabLightAutoOffAtMs: undefined } : it
      ),
      lastActionToast:
        toastText !== undefined
          ? { text: toastText, seq: nextToastSeq++ }
          : { text: `Cab Dome Light: ${nextOn ? 'ON' : 'OFF'}`, seq: nextToastSeq++ },
    }));
  },

  setEquippedTool: (equippedTool) =>
    set({
      equippedTool,
      lastActionToast: {
        text: equippedTool
          ? `Equipped ${equippedTool.replace('mod_tool_', '')}`
          : 'Unequipped hand tool',
        seq: nextToastSeq++,
      },
    }),

  setMaintenanceEnforced: (maintenanceEnforced) =>
    set({
      maintenanceEnforced,
      lastActionToast: {
        text: maintenanceEnforced
          ? 'Maintenance Rules: ON (stations & hand tools required)'
          : 'Maintenance Rules: OFF (Sandbox free assembly)',
        seq: nextToastSeq++,
      },
    }),

  exportRoomJson: () => {
    const s = get();
    return JSON.stringify(
      serializeInteractiveRoom(s.items, s.doorPresets, s.activeDoorPresetId),
      null,
      2
    );
  },

  importRoomJson: (json) => {
    const parsed = parseInteractiveRoomJson(json);
    set({
      items: parsed.items,
      doorPresets: parsed.doorPresets,
      activeDoorPresetId: parsed.activeDoorPresetId,
      undoStack: [],
      redoStack: [],
      placingSpecId: null,
      selectedAssetUid: null,
      lastActionToast: {
        text: `Loaded room (${parsed.items.length} assets${parsed.skippedCount ? `, ${parsed.skippedCount} skipped` : ''})`,
        seq: nextToastSeq++,
      },
    });
    persistStateSnapshot({
      items: parsed.items,
      doorPresets: parsed.doorPresets,
      activeDoorPresetId: parsed.activeDoorPresetId,
    });
    return { imported: parsed.items.length, skipped: parsed.skippedCount };
  },

  hydrateSavedRoom: () => {
    const saved = loadInteractiveRoomFromStorage();
    if (!saved || (saved.items.length === 0 && saved.doorPresets.length === 0)) return false;
    // New pieces must never reuse a restored piece's uid (a reload starts the counter at 1 again).
    for (const it of saved.items) {
      const n = /^ia-(\d+)$/.exec(it.uid);
      if (n) nextUid = Math.max(nextUid, Number(n[1]) + 1);
    }
    set({
      items: saved.items,
      doorPresets: saved.doorPresets,
      activeDoorPresetId: saved.activeDoorPresetId,
    });
    return true;
  },

  setGarageAutoSensorEnabled: (garageAutoSensorEnabled) =>
    set({
      garageAutoSensorEnabled,
      lastActionToast: {
        text: garageAutoSensorEnabled
          ? 'Garage 10 ft Auto-Sensor: ON'
          : 'Garage 10 ft Auto-Sensor: OFF (use Wall Switch or Car Remote)',
        seq: nextToastSeq++,
      },
    }),

  setPartState: (uid, nodeName, open, toastText) =>
    set((s) => ({
      items: s.items.map((it) =>
        it.uid === uid ? { ...it, partStates: { ...it.partStates, [nodeName]: open } } : it
      ),
      lastActionToast: toastText ? { text: toastText, seq: nextToastSeq++ } : s.lastActionToast,
    })),

  triggerCarGarageRemote: (originXZ) => {
    const st = get();
    const nearby = findGarageDoorsInRange(st.items, originXZ, GARAGE_CAR_REMOTE_RANGE_FT);
    if (nearby.length === 0) {
      set({
        lastActionToast: { text: 'Car Remote: No garage door within 36 ft', seq: nextToastSeq++ },
      });
      return false;
    }
    const target = nearby[0].item;
    const nextOpen = !target.partStates[GARAGE_DOOR_PANEL_NODE];
    set((s) => ({
      items: s.items.map((it) =>
        it.uid === target.uid
          ? { ...it, partStates: { ...it.partStates, [GARAGE_DOOR_PANEL_NODE]: nextOpen } }
          : it
      ),
      lastActionToast: {
        text: `Car Garage Remote: ${nextOpen ? 'OPENING' : 'CLOSING'}`,
        seq: nextToastSeq++,
      },
    }));
    return true;
  },

  selectAssetForCustomize: (selectedAssetUid) => set({ selectedAssetUid }),

  setPlayingInstrumentUid: (playingInstrumentUid) => set({ playingInstrumentUid }),

  setAssetSlot: (uid, socketName, partId) =>
    set((s) => {
      let burstPos: [number, number, number] | null = null;
      const items = s.items.map((it) => {
        if (it.uid !== uid) return it;
        burstPos = [...it.position];
        const prev = it.assembly ?? { slots: {}, finishes: {} };
        return {
          ...it,
          assembly: {
            ...prev,
            slots: { ...prev.slots, [socketName]: partId },
          },
        };
      });
      if (partId) {
        playInteractiveCue(s.equippedTool === 'mod_tool_hammer' ? 'hammer_tap' : 'power_tool');
      } else {
        playInteractiveCue('wood_slide');
      }
      persistStateSnapshot({ items, doorPresets: s.doorPresets, activeDoorPresetId: s.activeDoorPresetId });
      return {
        items,
        lastAssemblyBurst: burstPos && partId ? { pos: burstPos, seq: nextBurstSeq++ } : s.lastAssemblyBurst,
      };
    }),

  setAssetFinish: (uid, channel, swatchId) =>
    set((s) => {
      const items = s.items.map((it) => {
        if (it.uid !== uid) return it;
        const prev = it.assembly ?? { slots: {}, finishes: {} };
        return {
          ...it,
          assembly: {
            ...prev,
            finishes: { ...prev.finishes, [channel]: swatchId },
          },
        };
      });
      persistStateSnapshot({ items, doorPresets: s.doorPresets, activeDoorPresetId: s.activeDoorPresetId });
      return { items };
    }),

  saveDoorPreset: (presetData) => {
    const id = `dp-${nextPresetId++}`;
    const preset: DoorAssemblyPreset = { id, ...presetData };
    set((s) => ({
      doorPresets: [...s.doorPresets.slice(-7), preset],
      activeDoorPresetId: id,
      lastActionToast: {
        text: `Saved "${preset.name}" to Quick-Use Slot`,
        seq: nextToastSeq++,
      },
    }));
    return id;
  },

  deleteDoorPreset: (presetId) =>
    set((s) => ({
      doorPresets: s.doorPresets.filter((p) => p.id !== presetId),
      activeDoorPresetId: s.activeDoorPresetId === presetId ? null : s.activeDoorPresetId,
    })),

  setActiveDoorPreset: (activeDoorPresetId) =>
    set((s) => {
      const p = activeDoorPresetId
        ? s.doorPresets.find((x) => x.id === activeDoorPresetId)
        : null;
      return {
        activeDoorPresetId,
        lastActionToast: p
          ? { text: `Quick-Use Door armed: ${p.name}`, seq: nextToastSeq++ }
          : s.lastActionToast,
      };
    }),

  applyDoorPresetToAsset: (uid, presetId) =>
    set((s) => {
      const preset = s.doorPresets.find((p) => p.id === presetId);
      if (!preset) return s;
      return {
        items: s.items.map((it) =>
          it.uid === uid
            ? { ...it, assembly: assemblyFromDoorPreset(preset, it.assembly) }
            : it
        ),
        lastActionToast: {
          text: `Applied door preset "${preset.name}"`,
          seq: nextToastSeq++,
        },
      };
    }),

  startPlacing: (specId) => {
    const spec = getInteractiveAssetSpec(specId);
    if (!spec) return;
    // Pause floor/tile build mode so clicking places the 3D ghost cleanly
    useWorldTileStore.getState().setActive(false);
    interactiveGhostAim.dragging = false;
    interactiveGhostAim.dragStart = null;
    interactiveGhostAim.dragSegments = [];
    const dragHint = isLinearDragSpec(spec) ? ' · Drag for long run' : '';
    set({
      placingSpecId: specId,
      placingElevationFt: 0,
      manualRotateOverride: false,
      hoveredPrompt: null,
      lastActionToast: {
        text: `Placing ${spec.name} — L-click place${dragHint} · R-click cancel/delete · Scroll similar · R rotate`,
        seq: nextToastSeq++,
      },
    });
  },

  cyclePlacingSimilar: (delta) => {
    const cur = get().placingSpecId;
    if (!cur) return;
    const next = cycleSimilarSpec(cur, delta);
    if (!next) return;
    interactiveGhostAim.dragging = false;
    interactiveGhostAim.dragStart = null;
    interactiveGhostAim.dragSegments = [];
    set({
      placingSpecId: next.id,
      placingElevationFt: 0,
      manualRotateOverride: false,
      lastActionToast: {
        text: `Switched to ${next.name}`,
        seq: nextToastSeq++,
      },
    });
  },

  cancelPlacing: () => {
    interactiveGhostAim.active = false;
    interactiveGhostAim.dragging = false;
    interactiveGhostAim.dragStart = null;
    interactiveGhostAim.dragSegments = [];
    set({ placingSpecId: null, placingElevationFt: 0, manualRotateOverride: false, ghostReadout: null });
  },

  rotatePlacement: (dir = 1, stepOverrideDeg) =>
    set((s) => {
      const step = stepOverrideDeg ?? s.angleStepDeg;
      // Start from the live ghost's visible rotation if autorule had snapped it, so the very first R press rotates visibly
      const baseDeg =
        !s.manualRotateOverride && interactiveGhostAim.active
          ? ((Math.round((interactiveGhostAim.rotationY * 180) / Math.PI) % 360) + 360) % 360
          : s.placementAngleDeg;
      return {
        placementAngleDeg: (baseDeg + dir * step + 360) % 360,
        manualRotateOverride: true,
      };
    }),

  setAngleStepDeg: (angleStepDeg) =>
    set((s) => ({
      angleStepDeg,
      placementAngleDeg: (Math.round(s.placementAngleDeg / angleStepDeg) * angleStepDeg) % 360,
      lastActionToast: {
        text: `Angle snap: ${angleStepDeg}° steps`,
        seq: nextToastSeq++,
      },
    })),

  nudgeElevation: (deltaFt) =>
    set((s) => ({
      placingElevationFt: Math.max(-2, Math.min(12, Math.round((s.placingElevationFt + deltaFt) * 2) / 2)),
    })),

  resetElevation: () => set({ placingElevationFt: 0 }),

  setSnapEnabled: (snapEnabled) =>
    set({
      snapEnabled,
      lastActionToast: {
        text: snapEnabled ? 'Snap Points: ON (G to toggle)' : 'Snap Points: OFF — free placement (G to toggle)',
        seq: nextToastSeq++,
      },
    }),

  setGhostReadout: (ghostReadout) => set({ ghostReadout }),
  setHoveredPrompt: (hoveredPrompt) => set({ hoveredPrompt }),
  setNearbyPrompt: (nearbyPrompt) => set({ nearbyPrompt }),

  placeAsset: (specId, position, rotationY) => {
    const spec = getInteractiveAssetSpec(specId);
    if (!spec) return null;
    if (placementHooks.gate) {
      const rot = rotationY ?? (get().placementAngleDeg * Math.PI) / 180;
      const g = placementHooks.gate(specId, [{ position, rotationY: rot }]);
      if (!g.segments.length) {
        set({ lastActionToast: { text: g.reason ?? 'That does not fit there.', seq: nextToastSeq++ } });
        return null;
      }
    }
    const uid = `ia-${nextUid++}`;
    set((s) => {
      const finalRot = rotationY ?? (s.placementAngleDeg * Math.PI) / 180;
      // Best-fit autorule: next ghost automatically inherits the placed wall/item's direction & facing
      const inheritedDeg = ((Math.round((finalRot * 180) / Math.PI) % 360) + 360) % 360;
      const activePreset = s.activeDoorPresetId
        ? s.doorPresets.find((p) => p.id === s.activeDoorPresetId)
        : undefined;
      const shouldInheritDoor =
        activePreset &&
        (specId.includes('cabinet') ||
          specId.includes('cab_') ||
          specId.includes('door') ||
          specId.includes('vanity') ||
          specId.includes('wardrobe'));
      const items = [
        ...s.items,
        {
          uid,
          specId,
          position,
          rotationY: finalRot,
          partStates: startPartStates(specId),
          assembly: shouldInheritDoor ? assemblyFromDoorPreset(activePreset) : undefined,
        },
      ];
      persistStateSnapshot({ items, doorPresets: s.doorPresets, activeDoorPresetId: s.activeDoorPresetId });
      return {
        items,
        placementAngleDeg: inheritedDeg,
        manualRotateOverride: false,
        undoStack: [...s.undoStack.slice(-49), [uid]],
        redoStack: [],
        lastActionToast: { text: `Placed ${spec.name}`, seq: nextToastSeq++ },
      };
    });
    return uid;
  },

  placeBatch: (specId, wanted) => {
    const spec = getInteractiveAssetSpec(specId);
    if (!spec || wanted.length === 0) return [];
    let segments = wanted;
    let gateNote: string | null = null;
    if (placementHooks.gate) {
      const g = placementHooks.gate(specId, wanted);
      gateNote = g.reason;
      if (!g.segments.length) {
        set({ lastActionToast: { text: g.reason ?? 'That does not fit there.', seq: nextToastSeq++ } });
        return [];
      }
      segments = g.segments;
    }
    const created: PlacedInteractiveAsset[] = [];
    const uids: string[] = [];
    for (const seg of segments) {
      const uid = `ia-${nextUid++}`;
      uids.push(uid);
      created.push({
        uid,
        specId,
        position: [seg.position[0], seg.position[1], seg.position[2]],
        rotationY: seg.rotationY,
        scaleX: seg.scaleX,
        partStates: startPartStates(specId),
      });
    }
    const lastRot = segments[segments.length - 1].rotationY;
    const inheritedDeg = ((Math.round((lastRot * 180) / Math.PI) % 360) + 360) % 360;
    const totalFt = Math.round(
      segments.reduce((acc, s) => acc + spec.footprintFt[0] * (s.scaleX ?? 1), 0) * 10
    ) / 10;
    const label =
      segments.length === 1
        ? `Placed ${spec.name}`
        : `Placed ${segments.length}× ${spec.name} (${totalFt} ft seamless run)`;
    set((s) => {
      const activePreset = s.activeDoorPresetId
        ? s.doorPresets.find((p) => p.id === s.activeDoorPresetId)
        : undefined;
      const shouldInheritDoor =
        activePreset &&
        (specId.includes('cabinet') ||
          specId.includes('cab_') ||
          specId.includes('door') ||
          specId.includes('vanity') ||
          specId.includes('wardrobe'));
      const stamped = shouldInheritDoor
        ? created.map((c) => ({ ...c, assembly: assemblyFromDoorPreset(activePreset) }))
        : created;
      return {
        items: [...s.items, ...stamped],
        placementAngleDeg: inheritedDeg,
        manualRotateOverride: false,
        undoStack: [...s.undoStack.slice(-49), uids],
        redoStack: [],
        lastActionToast: { text: gateNote ? `${label}. ${gateNote}` : label, seq: nextToastSeq++ },
      };
    });
    return uids;
  },

  undoLastPlacement: () => {
    const { undoStack, items } = get();
    if (undoStack.length === 0) return false;
    const lastBatch = undoStack[undoStack.length - 1];
    // The last thing done was picking a piece up: put it back where it was.
    const back = removedPieces.get(lastBatch[0]);
    if (back) {
      removedPieces.delete(lastBatch[0]);
      set((s) => ({ items: [...s.items, back], undoStack: s.undoStack.slice(0, -1), lastActionToast: { text: 'Put the piece back', seq: nextToastSeq++ } }));
      return true;
    }
    const dropSet = new Set(lastBatch);
    const removed = items.filter((it) => dropSet.has(it.uid));
    set((s) => ({
      items: s.items.filter((it) => !dropSet.has(it.uid)),
      undoStack: s.undoStack.slice(0, -1),
      redoStack: removed.length ? [...s.redoStack.slice(-49), removed] : s.redoStack,
      lastActionToast: {
        text: `Undid ${lastBatch.length === 1 ? 'last 3D piece' : `wall/beam run (${lastBatch.length} pieces)`}`,
        seq: nextToastSeq++,
      },
    }));
    return true;
  },

  redoLastPlacement: () => {
    const { redoStack } = get();
    if (redoStack.length === 0) return false;
    const restored = redoStack[redoStack.length - 1];
    const uids = restored.map((it) => it.uid);
    set((s) => ({
      items: [...s.items, ...restored],
      undoStack: [...s.undoStack.slice(-49), uids],
      redoStack: s.redoStack.slice(0, -1),
      lastActionToast: {
        text: `Redid ${restored.length === 1 ? '3D piece' : `run (${restored.length} pieces)`}`,
        seq: nextToastSeq++,
      },
    }));
    return true;
  },

  togglePart: (uid, nodeName, label) =>
    set((s) => {
      const clicked = s.items.find((it) => it.uid === uid);
      if (!clicked) return s;

      // Musical Instrument Play trigger: opens the live playable keyboard/drum HUD
      if (nodeName.startsWith('Play_') && !isDimmerNode(clicked.specId, nodeName)) {
        return {
          playingInstrumentUid: s.playingInstrumentUid === uid ? null : uid,
          lastActionToast: {
            text: `Playing ${label.replace(/^Play\s+/i, '')} — press keys or click notes (Esc to stop)`,
            seq: nextToastSeq++,
          },
        };
      }

      // Wall Power Switch rule: toggles the nearest garage door within 24 ft and syncs switch LED
      if (isGarageWallSwitchSpecId(clicked.specId)) {
        const linked = findGarageDoorsInRange(
          s.items,
          [clicked.position[0], clicked.position[2]],
          GARAGE_WALL_SWITCH_RANGE_FT
        );
        if (linked.length > 0) {
          const door = linked[0].item;
          const nextDoorOpen = !door.partStates[GARAGE_DOOR_PANEL_NODE];
          const items = s.items.map((it) => {
            if (it.uid === door.uid) {
              return { ...it, partStates: { ...it.partStates, [GARAGE_DOOR_PANEL_NODE]: nextDoorOpen } };
            }
            if (it.uid === clicked.uid) {
              return { ...it, partStates: { ...it.partStates, [nodeName]: nextDoorOpen } };
            }
            return it;
          });
          return {
            items,
            lastActionToast: {
              text: `Garage Wall Switch: ${nextDoorOpen ? 'OPENING' : 'CLOSING'}`,
              seq: nextToastSeq++,
            },
          };
        }
      }

      // Electrical Wiring: Wall Switches & Dimmers control nearby sconces, room lights & Phase 12 vehicle lights
      if (isWallLightSwitchSpecId(clicked.specId) || isDimmerNode(clicked.specId, nodeName)) {
        const nearbyLights = findLightsInRange(s.items, [clicked.position[0], clicked.position[2]]);
        if (nearbyLights.length > 0) {
          const lightUids = new Set(nearbyLights.map((l) => l.uid));
          if (isDimmerNode(clicked.specId, nodeName)) {
            playInteractiveCue('dimmer_tick');
            const nextLevel = nextDimmerLevel(nearbyLights[0].dimmerLevel);
            const items = s.items.map((it) => {
              if (it.uid === clicked.uid) {
                return { ...it, partStates: { ...it.partStates, [nodeName]: !it.partStates[nodeName] } };
              }
              if (!lightUids.has(it.uid)) return it;
              const nextPartStates = { ...it.partStates };
              for (const n of getLightEmissiveNodes(it)) nextPartStates[n] = true;
              return { ...it, partStates: nextPartStates, dimmerLevel: nextLevel };
            });
            persistStateSnapshot({ items, doorPresets: s.doorPresets, activeDoorPresetId: s.activeDoorPresetId });
            return {
              items,
              lastActionToast: {
                text: `Room Dimmer: ${Math.round(nextLevel * 100)}% (${nearbyLights.length} light${nearbyLights.length === 1 ? '' : 's'})`,
                seq: nextToastSeq++,
              },
            };
          }

          playInteractiveCue('switch_click');
          const nextSwitchOn = !clicked.partStates[nodeName];
          const items = s.items.map((it) => {
            if (it.uid === clicked.uid) {
              return { ...it, partStates: { ...it.partStates, [nodeName]: nextSwitchOn } };
            }
            if (!lightUids.has(it.uid)) return it;
            const nextPartStates = { ...it.partStates };
            for (const n of getLightEmissiveNodes(it)) nextPartStates[n] = nextSwitchOn;
            return { ...it, partStates: nextPartStates };
          });
          persistStateSnapshot({ items, doorPresets: s.doorPresets, activeDoorPresetId: s.activeDoorPresetId });
          return {
            items,
            lastActionToast: {
              text: `Wall Switch: ${nextSwitchOn ? 'ON' : 'OFF'} (${nearbyLights.length} light${nearbyLights.length === 1 ? '' : 's'})`,
              seq: nextToastSeq++,
            },
          };
        }
      }

      const spec = getInteractiveAssetSpec(clicked.specId);
      const partMeta = spec?.parts.find((p) => p.nodeName === nodeName);
      playInteractiveCue(cueForPartNode(nodeName, partMeta?.motion));

      let nextState = false;
      const items = s.items.map((it) => {
        if (it.uid !== uid) return it;
        nextState = !it.partStates[nodeName];
        return { ...it, partStates: { ...it.partStates, [nodeName]: nextState } };
      });
      persistStateSnapshot({ items, doorPresets: s.doorPresets, activeDoorPresetId: s.activeDoorPresetId });
      return {
        items,
        lastActionToast: { text: `${label}: ${nextState ? 'ON / OPEN' : 'OFF / CLOSED'}`, seq: nextToastSeq++ },
      };
    }),

  removeAsset: (uid) =>
    set((s) => {
      if (isTownOwned(uid)) return { lastActionToast: { text: 'That belongs to the town.', seq: nextToastSeq++ } };
      const items = s.items.filter((it) => it.uid !== uid), gone = s.items.find((it) => it.uid === uid);
      persistStateSnapshot({ items, doorPresets: s.doorPresets, activeDoorPresetId: s.activeDoorPresetId });
      return gone ? { items, undoStack: [...s.undoStack.slice(-49), rememberRemoved(gone)] } : { items };
    }),

  clearAll: () => {
    if (blockedByMode(set)) return;
    clearInteractiveRoomStorage();
    set({
      items: [],
      undoStack: [],
      lastActionToast: { text: 'Cleared 3D showroom', seq: nextToastSeq++ },
    });
  },

  loadShowroom: (cx, y, cz) => {
    if (blockedByMode(set)) return;
    const items: PlacedInteractiveAsset[] = [
      // === PHASE 1: Enterable Cottage Front & Back Shell ===
      mkItem('arch_door_frame_entry', cx, y, cz - 4, 0),
      mkItem('arch_window_casement', cx - 4, y, cz - 4, 0),
      mkItem('arch_window_sash', cx + 4, y, cz - 4, 0),
      mkItem('arch_wall_straight_4', cx - 8, y, cz - 4, 0),
      mkItem('arch_wall_straight_4', cx + 8, y, cz - 4, 0),
      mkItem('arch_wall_straight_4', cx - 4, y, cz - 14, 0),
      mkItem('arch_wall_straight_4', cx + 4, y, cz - 14, 0),
      mkItem('arch_floor_tile_4x4', cx - 4, y, cz - 8, 0),
      mkItem('arch_floor_tile_4x4', cx, y, cz - 8, 0),
      mkItem('arch_floor_tile_4x4', cx + 4, y, cz - 8, 0),
      mkItem('arch_floor_tile_4x4', cx - 4, y, cz - 12, 0),
      mkItem('arch_floor_tile_4x4', cx, y, cz - 12, 0),
      mkItem('arch_floor_tile_4x4', cx + 4, y, cz - 12, 0),
      mkItem('arch_porch_deck_4x4', cx, y, cz - 1.5, 0),

      // === PHASE 2: Interactive Kitchen (Left Interior) ===
      mkItem('kit_fridge_retro_2_5', cx - 8.5, y, cz - 12.2, 0),
      mkItem('kit_cabinet_base_2', cx - 6.0, y, cz - 12.2, 0),
      mkItem('kit_stove_oven_2_5', cx - 3.5, y, cz - 12.2, 0),
      mkItem('kit_counter_sink_3', cx - 0.5, y, cz - 12.2, 0),
      mkItem('kit_cabinet_upper_2', cx - 6.0, y + 4.8, cz - 13.0, 0),
      mkItem('kit_table_dining_4', cx - 5.5, y, cz - 7.5, 0),
      mkItem('kit_chair_dining', cx - 5.5, y, cz - 5.6, 180),
      mkItem('prop_frying_pan', cx - 4.1, y + 3.1, cz - 11.75, 0),
      mkItem('prop_soup_pot', cx - 2.9, y + 3.1, cz - 11.75, 0),
      mkItem('prop_cutting_board_bread', cx - 6.0, y + 3.0, cz - 12.2, 0),
      mkItem('prop_teapot_ceramic', cx - 0.5 + 1.0, y + 3.0, cz - 12.2, 0),
      mkItem('prop_plate_stack', cx - 6.5, y + 2.5, cz - 7.5, 0),
      mkItem('prop_coffee_mug', cx - 4.5, y + 2.5, cz - 7.5, 0),

      // === PHASE 3: Living Room & Study (Right Interior) ===
      mkItem('liv_fireplace_hearth', cx + 4.5, y, cz - 12.6, 0, { Fire_Emissive_Toggle: true }),
      mkItem('liv_rug_woven_6x4', cx + 4.5, y + 0.06, cz - 8.2, 0),
      mkItem('liv_sofa_loveseat', cx + 4.5, y, cz - 6.6, 180),
      mkItem('liv_table_coffee', cx + 4.5, y, cz - 9.4, 0),
      mkItem('liv_lamp_floor', cx + 8.0, y, cz - 7.0, 0, { Lamp_Bulb_Emissive: true }),
      mkItem('liv_desk_study', cx + 8.5, y, cz - 11.5, -90),
      mkItem('liv_bookshelf_tall', cx + 9.2, y, cz - 9.0, -90),
      mkItem('liv_switch_wall', cx + 2.2, y + 4.0, cz - 4.3, 180),
      mkItem('prop_laptop_desk', cx + 8.5, y + 2.5, cz - 11.5, -90, { Laptop_Lid: true, Laptop_Screen_Emissive: true }),
      mkItem('liv_lamp_table', cx + 8.5, y + 2.5, cz - 10.2, 0, { Lamp_Bulb_Emissive: true }),
      mkItem('prop_retro_radio', cx + 4.0, y + 1.4, cz - 9.4, 0),
      mkItem('prop_book_stack', cx + 5.2, y + 1.4, cz - 9.4, 0),

      // === PHASE 4: Bedroom Zone (Front-Left Yard Showcase) ===
      mkItem('bed_double_cozy', cx - 10.5, y, cz + 4.5, 90),
      mkItem('bed_nightstand', cx - 12.5, y, cz + 1.0, 90),
      mkItem('liv_lamp_table', cx - 12.5, y + 2.0, cz + 1.0, 0, { Lamp_Bulb_Emissive: true }),
      mkItem('bed_dresser_3drawer', cx - 9.5, y, cz + 10.5, 180),
      mkItem('bed_wardrobe_double', cx - 5.2, y, cz + 10.5, 180),

      // === PHASE 5: Bathroom Zone (Front-Right Yard Showcase) ===
      mkItem('bath_vanity_sink', cx + 6.5, y, cz + 10.5, 180),
      mkItem('bath_mirror_cabinet', cx + 6.5, y + 4.2, cz + 11.1, 180),
      mkItem('bath_tub_clawfoot', cx + 11.2, y, cz + 6.5, -90),
      mkItem('bath_toilet_ceramic', cx + 10.5, y, cz + 10.5, 180),

      // === PHASE 6 & 7: Outdoor Yard & Town Shop Counter ===
      mkItem('ext_gate_picket_3_5', cx, y, cz + 6.5, 0),
      mkItem('ext_fence_picket_4', cx - 3.75, y, cz + 6.5, 0),
      mkItem('ext_fence_picket_4', cx + 3.75, y, cz + 6.5, 0),
      mkItem('ext_bench_park', cx - 4.5, y, cz + 1.5, 0),
      mkItem('ext_mailbox_post', cx + 2.8, y, cz + 5.2, 0),
      mkItem('ext_lantern_post', cx - 2.6, y, cz + 5.2, 0, { Lamp_Bulb_Emissive: true }),
      mkItem('ext_planter_box', cx - 4.0, y, cz - 2.6, 0),
      mkItem('prop_potted_fern', cx - 4.5, y + 1.51, cz - 2.6, 0),
      mkItem('town_counter_shop_4', cx + 6.0, y, cz + 1.5, 0),
      mkItem('prop_cash_register', cx + 5.0, y + 3.0, cz + 1.5, 0),
      mkItem('prop_cafe_espresso', cx + 7.1, y + 3.0, cz + 1.5, 0),
    ];

    useWorldTileStore.getState().setActive(false);

    set({
      items,
      undoStack: [],
      placingSpecId: null,
      ghostReadout: null,
      hoveredPrompt: null,
      nearbyPrompt: null,
      lastActionToast: {
        text: `Showroom loaded (Interact Mode) — press E or click any door, drawer, burner, faucet or lamp!`,
        seq: nextToastSeq++,
      },
    });
  },

  loadShowcaseRoom: (cx, y, cz) => {
    if (blockedByMode(set)) return;
    const wallZ = cz - 10;
    const items: PlacedInteractiveAsset[] = [
      // === PHASE 10: Sample Walls & Windows with Live Swatches & Interactive Pivots ===
      mkItem('base_wall_shiplap_horiz', cx - 12, y, wallZ, 0, {}, {
        slots: {},
        finishes: { carcass: 'wallpaint_eucalyptus', trim: 'trim_bright_white' },
      }),
      mkItem('base_wall_brick_exposed', cx - 8, y, wallZ, 0),
      mkItem('base_win_single_hung', cx - 4, y, wallZ, 0, { Slide_Sash: true }, {
        slots: {},
        finishes: { carcass: 'wallpaint_linen', trim: 'trim_bright_white', glass: 'glass_clear' },
      }),
      mkItem('base_win_casement', cx, y, wallZ, 0, { Door_Leaf_Sash: true }, {
        slots: {},
        finishes: { carcass: 'wallpaper_sage_stripe', trim: 'trim_bright_white', glass: 'glass_ribbed_fluted' },
      }),
      mkItem('base_win_awning_high', cx + 4, y, wallZ, 0, { Lid_Hinge_Sash: true }, {
        slots: {},
        finishes: { carcass: 'siding_clapboard_slate', trim: 'trim_black_satin', glass: 'glass_stained_amber' },
      }),
      mkItem('base_wall_slat_wood', cx + 8, y, wallZ, 0),
      mkItem('base_wall_arch_opening', cx + 12, y, wallZ, 0, {}, {
        slots: {},
        finishes: { carcass: 'wallpaint_greige', trim: 'trim_reclaimed_oak' },
      }),
      mkItem('base_win_bay_3panel', cx - 14, y, cz - 2, 90, {}, {
        slots: {},
        finishes: { carcass: 'wallpaint_powder_blue', glass: 'glass_tinted_smoke' },
      }),

      // === PHASE 10: Overhead Beams & Mounted Iron Brackets ===
      mkItem('base_beam_box', cx - 5, y + 8.0, cz - 8.6, 0, {}, {
        slots: {
          Socket_Accessory_L: 'mod_beam_bracket_iron_t',
          Socket_Accessory_R: 'mod_beam_bracket_iron_t',
          Socket_Accessory: 'mod_beam_bracket_u_strap',
        },
        finishes: { carcass: 'trim_reclaimed_oak', hardware: 'metal_black' },
      }),
      mkItem('base_beam_truss_gable', cx + 6, y + 8.0, cz - 8.6, 0),
      mkItem('base_beam_glulam_arched', cx - 10, y + 8.0, cz - 4.0, 90),

      // === PHASE 13: Wall Decor, Art Prints, Mirrors, Sconces & Electrical ===
      mkItem('decor_painting_lg', cx - 8, y + 5.0, wallZ + 0.31, 0, {}, {
        slots: {},
        finishes: { accent: 'art_sunset_hills', trim: 'plate_aged_brass' },
      }),
      mkItem('decor_mirror_arched', cx - 12, y + 4.8, wallZ + 0.26, 0),
      mkItem('decor_sconce_globe', cx - 10.2, y + 5.6, wallZ + 0.26, 0, { Lamp_Bulb_Emissive: true }),
      mkItem('decor_clock_pendulum', cx + 4, y + 2.8, wallZ + 0.26, 0),
      mkItem('decor_tv_wall_55', cx + 8, y + 5.2, wallZ + 0.31, 0, { TV_Screen_Emissive: true }),
      mkItem('decor_shelf_floating', cx + 8, y + 3.2, wallZ + 0.31, 0),
      mkItem('decor_switch_double_fancy', cx + 6.4, y + 4.0, wallZ + 0.31, 0, { Switch_Toggle_L: true }, {
        slots: {},
        finishes: { trim: 'plate_aged_brass' },
      }),
      mkItem('decor_outlet_duplex_fancy', cx + 6.4, y + 1.4, wallZ + 0.31, 0, {}, {
        slots: {},
        finishes: { trim: 'plate_matte_black' },
      }),

      // === PHASE 11: Assembled Modular Guitars (Front-Left Gallery) ===
      mkItem('base_guitar_body_lp', cx - 9, y + 0.1, cz - 4, 15, {}, {
        slots: {
          Socket_Neck: 'mod_guitar_neck_3x3_rosewood',
          Socket_Pickup_Neck: 'mod_guitar_pickup_p90',
          Socket_Pickup_Bridge: 'mod_guitar_pickup_p90',
          Socket_Bridge: 'mod_guitar_bridge_tuneomatic',
          Socket_Strings: 'mod_strings_flatwound',
        },
        finishes: { carcass: 'auto_cherry', trim: 'wood_walnut', hardware: 'metal_brass' },
      }),
      mkItem('base_guitar_body_t', cx - 6, y + 0.1, cz - 4, 0, {}, {
        slots: {
          Socket_Neck: 'mod_guitar_neck_maple',
          Socket_Pickup_Neck: 'mod_guitar_pickup_single',
          Socket_Pickup_Bridge: 'mod_guitar_pickup_humbucker',
          Socket_Bridge: 'mod_guitar_bridge_trem_2pt',
          Socket_Strings: 'mod_strings_nickel_light',
        },
        finishes: { carcass: 'auto_sunflower', trim: 'wood_birch', hardware: 'metal_nickel' },
      }),
      mkItem('base_guitar_body_acoustic_dread', cx - 3, y + 0.1, cz - 4, -15, {}, {
        slots: {
          Socket_Neck: 'mod_guitar_neck_classical',
          Socket_Pickup_Neck: 'mod_guitar_pickup_piezo',
          Socket_Bridge: 'mod_guitar_bridge_hardtail',
          Socket_Strings: 'mod_strings_bronze',
        },
        finishes: { carcass: 'wood_pine', trim: 'wood_oak' },
      }),

      // === PHASE 12: Assembled Modular Vehicles (Front-Right Showcase Bay, clear of avatar spawn) ===
      // === FULLY BUILT MASTER TEST TRUCK (all interior, exterior, underbody, lighting & accessory sockets populated!) ===
      mkItem('base_chassis_truck', cx + 8, y, cz + 10, -25, {
        Lamp_Bulb_Emissive: true,
      }, {
        slots: {
          // Core Body & Powertrain
          Socket_Cab: 'mod_truck_cab_crew',
          Socket_Bed: 'mod_truck_bed_short',
          Socket_Engine: 'mod_truck_engine_v8',
          Socket_Transmission: 'mod_trans_transfer_4wd',
          Socket_Wheel_FL: 'mod_wheel_offroad',
          Socket_Wheel_FR: 'mod_wheel_offroad',
          Socket_Wheel_BL: 'mod_wheel_offroad',
          Socket_Wheel_BR: 'mod_wheel_offroad',
          Socket_Headlights: 'mod_truck_headlights_led',
          // Batch A: Underbody, Suspension, Exhaust, Engine Bay & Fuel Tank
          Socket_Susp_F: 'mod_susp_offroad_lift',
          Socket_Susp_R: 'mod_susp_heavy_leaf',
          Socket_Exhaust: 'mod_exhaust_dual_chrome',
          Socket_Radiator: 'mod_engine_radiator',
          Socket_Battery: 'mod_engine_battery',
          Socket_AirIntake: 'mod_engine_cold_air_intake',
          Socket_Driveshaft: 'mod_driveline_driveshaft',
          Socket_FuelTank: 'mod_fuel_tank_extended',
          // Batch B: Modular Interior (Dash/Mirrors/Gauges + Rear Captain Seats + Waterfall Console + 4WD Shifter + Seatbelt)
          Socket_Interior: 'mod_interior_classic_bench',
          Socket_Seat_Rear: 'mod_seat_rear_captain_pair',
          Socket_CenterConsole: 'mod_console_armrest_storage',
          Socket_Shifter: 'mod_shifter_4wd_twin',
          Socket_Seatbelt_FL: 'mod_seatbelt_3pt_standard',
          // Batches D & E: Exterior Armor, Bed Toolbox, Roof Rack & Light Packages
          Socket_Bumper_F: 'mod_bumper_offroad_bullbar',
          Socket_Bumper_R: 'mod_bumper_rear_step_hitch',
          Socket_RoofRack: 'mod_roof_rack_basket',
          Socket_BedCover: 'mod_bed_toolbox_chrome',
          Socket_AccLights_Grille: 'mod_lightpkg_grille_amber3',
          Socket_AccLights_Roof: 'mod_lightpkg_roof_clearance5',
          Socket_UnderbodyLight: 'mod_lightpkg_rock_underbody',
          Socket_Antenna: 'mod_antenna_whip_thin',
        },
        finishes: { roof: 'auto_forest', fenders: 'auto_forest', wheels: 'metal_black' },
      }),
      mkItem('base_chassis_van', cx + 18, y, cz + 10, -35, {}, {
        slots: {
          Socket_Cab: 'mod_truck_cab_extended',
          Socket_Interior: 'mod_interior_luxury_lounge',
          Socket_Bed: 'mod_suv_rear_canopy',
          Socket_Engine: 'mod_engine_ev_dual',
          Socket_Wheel_FL: 'mod_wheel_classic_mesh',
          Socket_Wheel_FR: 'mod_wheel_classic_mesh',
          Socket_Wheel_BL: 'mod_wheel_classic_mesh',
          Socket_Wheel_BR: 'mod_wheel_classic_mesh',
          Socket_Headlights: 'mod_light_suv_matrix',
        },
        finishes: { roof: 'auto_sky', fenders: 'auto_pearl', wheels: 'metal_nickel' },
      }),
      mkItem('prop_gas_pump', cx + 13, y, cz + 2, 0, { Lamp_Bulb_Emissive_Top: true }),
      mkItem('prop_gas_can', cx + 11, y, cz + 2.5, 25),
    ];

    useWorldTileStore.getState().setActive(false);

    set({
      items,
      undoStack: [],
      placingSpecId: null,
      ghostReadout: null,
      hoveredPrompt: null,
      nearbyPrompt: null,
      lastActionToast: {
        text: 'Phase 10–13 Showcase Room loaded — click windows/switches or Shift+Click any guitar/vehicle to customize!',
        seq: nextToastSeq++,
      },
    });
  },

  loadRoomTemplate: (templateId, cx, y, cz) => {
    if (blockedByMode(set)) return;
    if (templateId === 'showcase') {
      get().loadShowcaseRoom(cx, y, cz);
      return;
    }
    const tpl = getRoomTemplate(templateId);
    if (!tpl) return;
    const items: PlacedInteractiveAsset[] = tpl.items.map((it) => ({
      ...mkItem(
        it.specId,
        cx + it.dx,
        y + it.dy,
        cz + it.dz,
        it.rotDeg ?? 0,
        it.partStates ? { ...it.partStates } : {},
        it.assembly
          ? {
              slots: { ...it.assembly.slots },
              finishes: { ...it.assembly.finishes },
            }
          : undefined
      ),
      ...(it.dimmerLevel !== undefined ? { dimmerLevel: it.dimmerLevel } : {}),
    }));

    useWorldTileStore.getState().setActive(false);

    set({
      items,
      undoStack: [],
      redoStack: [],
      placingSpecId: null,
      selectedAssetUid: null,
      ghostReadout: null,
      hoveredPrompt: null,
      nearbyPrompt: null,
      lastActionToast: {
        text: `Loaded ${tpl.name} — walk up & press [E] or Shift+Click any guitar/vehicle/wall!`,
        seq: nextToastSeq++,
      },
    });
    persistStateSnapshot({
      items,
      doorPresets: get().doorPresets,
      activeDoorPresetId: get().activeDoorPresetId,
    });
  },
}));

/** Called on left-mouse-down in BuilderController or Architect view when a 3D ghost is armed. */
export function interactiveGhostPointerDown(): boolean {
  const st = useInteractiveAssetsStore.getState();
  if (!st.placingSpecId || !interactiveGhostAim.active) return false;
  const spec = getInteractiveAssetSpec(st.placingSpecId);
  if (!spec) return false;

  interactivePointerGuard.claimedUntil = performance.now() + 250;

  if (isLinearDragSpec(spec)) {
    interactiveGhostAim.dragging = true;
    interactiveGhostAim.dragStart = [...interactiveGhostAim.position];
    interactiveGhostAim.dragStartRotY = interactiveGhostAim.rotationY;
    interactiveGhostAim.dragSegments = [
      { position: [...interactiveGhostAim.position], rotationY: interactiveGhostAim.rotationY },
    ];
    interactiveGhostAim.dragLengthFt = spec.footprintFt[0];
    return true;
  }

  // Non-linear object: place immediately at the aimed ghost position
  st.placeAsset(spec.id, [...interactiveGhostAim.position], interactiveGhostAim.rotationY);
  return true;
}

/** Called on left-mouse-up to commit a dragged wall/beam/trim run. */
export function interactiveGhostPointerUp(): boolean {
  if (!interactiveGhostAim.dragging) return false;
  const st = useInteractiveAssetsStore.getState();
  const spec = st.placingSpecId ? getInteractiveAssetSpec(st.placingSpecId) : null;
  const start = interactiveGhostAim.dragStart;
  const startRotY = interactiveGhostAim.dragStartRotY;

  interactiveGhostAim.dragging = false;
  interactiveGhostAim.dragStart = null;

  if (!spec || !start) return false;
  const run = computeLinearDragRun(
    start,
    interactiveGhostAim.position,
    spec,
    startRotY,
    st.snapEnabled ? st.items : undefined,
    st.angleStepDeg
  );
  interactiveGhostAim.dragSegments = [];
  interactiveGhostAim.dragLengthFt = 0;

  st.placeBatch(spec.id, run.segments);
  return true;
}

/**
 * Quick right-click during 3D Ghost Placement:
 * 1. If currently dragging a long wall/counter run -> cancels the in-progress drag cleanly.
 * 2. Otherwise -> deletes the wall/item directly under the aim point (within 2.2 ft),
 *    or undoes the last placed wall/item if nothing is under the cursor.
 */
export function interactiveGhostRightClick(): boolean {
  const st = useInteractiveAssetsStore.getState();
  if (!st.placingSpecId) return false;

  // 1. Cancel mid-drag wall/counter run without placing
  if (interactiveGhostAim.dragging) {
    interactiveGhostAim.dragging = false;
    interactiveGhostAim.dragStart = null;
    interactiveGhostAim.dragSegments = [];
    interactiveGhostAim.dragLengthFt = 0;
    useInteractiveAssetsStore.setState({
      lastActionToast: { text: 'Cancelled wall drag', seq: nextToastSeq++ },
    });
    return true;
  }

  // 2. Delete placed item under aim point if close enough
  if (interactiveGhostAim.active && st.items.length > 0) {
    const [ax, , az] = interactiveGhostAim.position;
    let nearestUid: string | null = null;
    let nearestSpecName = '';
    let nearestDist = 2.2;

    for (const item of st.items) {
      if (isTownOwned(item.uid)) continue;
      const d = Math.hypot(item.position[0] - ax, item.position[2] - az);
      if (d < nearestDist) {
        nearestDist = d;
        nearestUid = item.uid;
        nearestSpecName = getInteractiveAssetSpec(item.specId)?.name ?? item.specId;
      }
    }

    if (nearestUid) {
      st.removeAsset(nearestUid);
      useInteractiveAssetsStore.setState({
        lastActionToast: { text: `Deleted ${nearestSpecName}`, seq: nextToastSeq++ },
      });
      return true;
    }
  }

  // 3. Fallback: undo last placed wall/item
  if (st.undoLastPlacement()) {
    return true;
  }
  return false;
}
