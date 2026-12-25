import React, { useEffect, useRef, useState } from 'react';
import { useGameStore } from '../../store/useGameStore';
import { useWorldTileStore } from '../../store/useWorldTileStore';
import { useInteractiveAssetsStore } from '../../store/useInteractiveAssetsStore';
import { useTileLabStore, type LabCameraMode, type LabLightingPreset } from '../../store/useTileLabStore';
import { setLabAim, setLabView } from '../canvas/TileLabScene';
import { CURSOR_REACH_OPTIONS_FT } from '../../engine/worldTiles/pointerAim';
import { LAB_CENTER_FT, LAB_GROUND_Y } from '../../engine/tileLab';
import { ROOM_TEMPLATES, type RoomTemplateId } from '../../data/assets/roomTemplates';
import {
  getVehicleLedBrightnessLabel,
  getVehicleLedSymbolSpec,
} from '../../engine/vehicleLedSymbols';
import { DOWNTOWN_ACTIVE } from '../../engine/downtown/flag';
import { useDowntownStore } from '../../store/useDowntownStore';
import { VehicleDashboardHud } from './VehicleDashboardHud';

const LIGHTING_PRESETS: readonly { id: LabLightingPreset; label: string; icon: string }[] = [
  { id: 'day', label: 'Day', icon: '☀️' },
  { id: 'golden', label: 'Golden', icon: '🌇' },
  { id: 'night', label: 'Night', icon: '🌙' },
];

const CAMERAS: readonly { id: LabCameraMode; label: string }[] = [
  { id: 'follow', label: 'Follow' },
  { id: 'top', label: 'Top-down' },
  { id: 'iso', label: '45°' },
  { id: 'close', label: 'Close-up' },
];

interface CozyTopBarProps {
  dockOpen: boolean;
  onSetDockOpen: (open: boolean) => void;
}

/**
 * Split Top-Edge Cozy Life-Sim HUD:
 * - Top-Left: Mode switcher (Build / Avatar / Architect) + Currency & Season/Day pill
 * - Top-Right: Icon-over-label tools (Brush, Rect, Demolish, Undo, Redo, Settings)
 * - Global hotkeys: F3 toggles legacy Dev Inspector; Ctrl+Y / Ctrl+Shift+Z redoes.
 */
export const CozyTopBar: React.FC<CozyTopBarProps> = ({ dockOpen, onSetDockOpen }) => {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsRef = useRef<HTMLDivElement>(null);

  const gameMode = useGameStore((s) => s.mode);
  const demoCoins = useDowntownStore((s) => s.coins);
  const labCoins = useGameStore((s) => (s as { coins?: number }).coins ?? 12500);
  const coins = DOWNTOWN_ACTIVE ? demoCoins : labCoins;
  const tileBuildActive = useWorldTileStore((s) => s.active);
  const fillTool = useWorldTileStore((s) => s.fillTool);
  const demolish = useWorldTileStore((s) => s.demolish);
  const tileUndoCount = useWorldTileStore((s) => s.history.length);
  const tileRedoCount = useWorldTileStore((s) => s.redoStack.length);
  const aimSource = useWorldTileStore((s) => s.aimSource);
  const reachFt = useWorldTileStore((s) => s.reachFt);

  const placingSpecId = useInteractiveAssetsStore((s) => s.placingSpecId);
  const iaUndoCount = useInteractiveAssetsStore((s) => s.undoStack.length);
  const iaRedoCount = useInteractiveAssetsStore((s) => s.redoStack.length);
  const snapEnabled = useInteractiveAssetsStore((s) => s.snapEnabled);
  const angleStepDeg = useInteractiveAssetsStore((s) => s.angleStepDeg);
  const hoveredPrompt = useInteractiveAssetsStore((s) => s.hoveredPrompt);
  const nearbyPrompt = useInteractiveAssetsStore((s) => s.nearbyPrompt);
  const drivingVehicleUid = useInteractiveAssetsStore((s) => s.drivingVehicleUid);
  const drivingCameraMode = useInteractiveAssetsStore((s) => s.drivingCameraMode);
  const drivingVehicle = useInteractiveAssetsStore((s) =>
    s.drivingVehicleUid ? s.items.find((i) => i.uid === s.drivingVehicleUid) ?? null : null
  );
  const drivingCargoCount = useInteractiveAssetsStore((s) =>
    s.drivingVehicleUid
      ? s.items.filter((i) => i.carriedByVehicleUid === s.drivingVehicleUid).length
      : 0
  );
  const vehicleTransition = useInteractiveAssetsStore((s) => s.vehicleTransition);
  const activePrompt = hoveredPrompt ?? nearbyPrompt;

  const showGrid = useTileLabStore((s) => s.showGrid);
  const camera = useTileLabStore((s) => s.camera);
  const lightingPreset = useTileLabStore((s) => s.lightingPreset);
  const ambientBrightness = useTileLabStore((s) => s.ambientBrightness);
  const devInspectorOpen = useTileLabStore((s) => s.devInspectorOpen);

  const isArchitect = gameMode === 'architect';
  const isBuildActive = !isArchitect && (tileBuildActive || Boolean(placingSpecId) || dockOpen);
  const isAvatarMode = !isArchitect && !tileBuildActive && !placingSpecId;

  const canUndo = iaUndoCount > 0 || tileUndoCount > 0;
  const canRedo = iaRedoCount > 0 || tileRedoCount > 0;

  const handleUndo = () => {
    const ia = useInteractiveAssetsStore.getState();
    const wt = useWorldTileStore.getState();
    if (ia.placingSpecId && ia.undoStack.length > 0) {
      ia.undoLastPlacement();
      return;
    }
    if (wt.history.length > 0) {
      wt.undo();
      return;
    }
    if (ia.undoStack.length > 0) ia.undoLastPlacement();
  };

  const handleRedo = () => {
    const ia = useInteractiveAssetsStore.getState();
    const wt = useWorldTileStore.getState();
    if (ia.redoStack.length > 0 && (ia.placingSpecId || wt.redoStack.length === 0)) {
      ia.redoLastPlacement();
      return;
    }
    if (wt.redoStack.length > 0) {
      wt.redo();
      return;
    }
    if (ia.redoStack.length > 0) ia.redoLastPlacement();
  };

  // Auto-load ?template=living|luthier|garage|showcase or ?showcase=1, otherwise hydrate saved room
  useEffect(() => {
    if (DOWNTOWN_ACTIVE) return; // the demo loads its own lot (DowntownScene)
    const params = new URLSearchParams(window.location.search);
    const tpl = params.get('template') as RoomTemplateId | null;
    if (tpl && ['living', 'luthier', 'garage', 'showcase'].includes(tpl)) {
      useInteractiveAssetsStore
        .getState()
        .loadRoomTemplate(tpl, LAB_CENTER_FT.x, LAB_GROUND_Y, LAB_CENTER_FT.z);
      const spec = ROOM_TEMPLATES.find((r) => r.id === tpl);
      if (spec) useTileLabStore.getState().setLightingPreset(spec.recommendedLighting);
    } else if (params.get('showcase') === '1') {
      useInteractiveAssetsStore
        .getState()
        .loadShowcaseRoom(LAB_CENTER_FT.x, LAB_GROUND_Y, LAB_CENTER_FT.z);
    } else if (params.get('fresh') !== '1') {
      useInteractiveAssetsStore.getState().hydrateSavedRoom();
    }
  }, []);

  // F3 toggles Dev Inspector; Ctrl+Y / Ctrl+Shift+Z triggers Redo
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F3' && !e.repeat) {
        e.preventDefault();
        useTileLabStore.getState().toggleDevInspector();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Close settings popover on outside click
  useEffect(() => {
    if (!settingsOpen) return;
    const onDown = (e: PointerEvent) => {
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setSettingsOpen(false);
      }
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [settingsOpen]);

  const selectBuildMode = () => {
    if (isArchitect) setLabView('avatar');
    onSetDockOpen(true);
    const wt = useWorldTileStore.getState();
    if (!useInteractiveAssetsStore.getState().placingSpecId && !wt.active) {
      wt.setActive(true);
    }
  };

  const selectAvatarMode = () => {
    if (isArchitect) setLabView('avatar');
    useInteractiveAssetsStore.getState().cancelPlacing();
    useWorldTileStore.getState().setActive(false);
    useWorldTileStore.getState().setDemolish(false);
  };

  const selectArchitectMode = () => {
    setLabView('architect');
  };

  return (
    <>
      {/* TOP-LEFT: Mode Switcher Pill + Status Pill */}
      <div
        data-hud="true"
        data-testid="cozy-top-left"
        onPointerDown={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        className="pointer-events-auto fixed left-4 top-3.5 z-50 flex items-center gap-2.5 font-sans select-none"
      >
        <div className="flex items-center gap-1 rounded-2xl border border-[#d8ccb6] bg-[#f6efe2]/92 p-1.5 shadow-[0_6px_20px_rgba(74,59,44,0.16)] backdrop-blur-md">
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              selectBuildMode();
            }}
            className={`flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-[13px] font-bold transition ${
              isBuildActive && !isAvatarMode
                ? 'bg-[#76967a] text-white shadow-sm'
                : 'text-[#5b4a39] hover:bg-[#e9decb]/80'
            }`}
            title="Build mode — place terrain, walls, furniture & interactive props"
          >
            <svg viewBox="0 0 20 20" className="h-4 w-4 fill-current" aria-hidden="true">
              <path d="M13.5 3.2l3.3 3.3-2.1 2.1-1.1-1.1-6.9 6.9a1.5 1.5 0 01-2.1-2.1l6.9-6.9-1.1-1.1 2.1-2.1a1.4 1.4 0 011 0z" />
            </svg>
            <span>Build</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              selectAvatarMode();
            }}
            className={`flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-[13px] font-bold transition ${
              isAvatarMode
                ? 'bg-[#76967a] text-white shadow-sm'
                : 'text-[#5b4a39] hover:bg-[#e9decb]/80'
            }`}
            title="Avatar mode — walk around and click doors, drawers, faucets, lamps & props (Esc)"
          >
            <svg viewBox="0 0 20 20" className="h-4 w-4 fill-current" aria-hidden="true">
              <circle cx="10" cy="6.2" r="3.2" />
              <path d="M4.5 16.5c0-3 2.5-5 5.5-5s5.5 2 5.5 5v.5h-11v-.5z" />
            </svg>
            <span>Avatar</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              selectArchitectMode();
            }}
            className={`flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-[13px] font-bold transition ${
              isArchitect
                ? 'bg-[#76967a] text-white shadow-sm'
                : 'text-[#5b4a39] hover:bg-[#e9decb]/80'
            }`}
            title="Architect overview camera"
          >
            <svg viewBox="0 0 20 20" className="h-4 w-4 fill-current" aria-hidden="true">
              <path d="M3 14.5L14.5 3l2.5 2.5L5.5 17H3v-2.5zm10.2-9.2l1.5 1.5M4 5l11 11" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" />
            </svg>
            <span>Architect</span>
          </button>
        </div>

        {/* Cozy Currency & Season Status Pill */}
        <div className="hidden sm:flex flex-col justify-center rounded-2xl border border-[#d8ccb6] bg-[#f6efe2]/92 px-3.5 py-1 shadow-[0_6px_20px_rgba(74,59,44,0.14)] backdrop-blur-md">
          <div className="flex items-center gap-1.5 text-[13px] font-extrabold leading-tight text-[#4a3b2c]">
            <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#e3aa42] text-[10px] text-white shadow-inner">
              ✦
            </span>
            <span>{coins.toLocaleString()}</span>
          </div>
          <span className="text-[10px] font-semibold tracking-wide text-[#7d6b57]">
            Spring · Day 3
          </span>
        </div>

        {/* Quick Sky & World Brightness Pill (one-click Night mode + 5%–100% brightness slider) */}
        <div
          className="flex items-center gap-1.5 rounded-2xl border border-[#d8ccb6] bg-[#f6efe2]/92 px-2.5 py-1.5 shadow-[0_6px_20px_rgba(74,59,44,0.16)] backdrop-blur-md"
          title="Adjust world brightness or toggle Night mode to see vehicle headlights & lamps"
        >
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              const next = lightingPreset === 'night' ? 'day' : 'night';
              useTileLabStore.getState().setLightingPreset(next);
              useTileLabStore.getState().setAmbientBrightness(next === 'night' ? 0.25 : 1);
            }}
            className={`rounded-xl px-2 py-1 text-[11px] font-extrabold transition ${
              lightingPreset === 'night' || ambientBrightness < 0.5
                ? 'bg-[#2a3652] text-[#fde68a]'
                : 'bg-[#ebe2d1] text-[#5b4a39] hover:bg-[#e1d5bf]'
            }`}
          >
            {lightingPreset === 'night' || ambientBrightness < 0.5 ? '🌙 Night' : '☀️ Day'}
          </button>
          <input
            type="range"
            min={5}
            max={100}
            step={5}
            value={Math.round(ambientBrightness * 100)}
            onChange={(e) => useTileLabStore.getState().setAmbientBrightness(Number(e.target.value) / 100)}
            aria-label="World brightness"
            className="h-1.5 w-16 cursor-pointer accent-[#76967a]"
          />
          <span className="min-w-[30px] text-right text-[10px] font-extrabold tabular-nums text-[#5b4a39]">
            {Math.round(ambientBrightness * 100)}%
          </span>
        </div>
      </div>

      {/* TOP-RIGHT: Active Tools Pill (shifts left if F3 Dev Inspector is open) */}
      <div
        ref={settingsRef}
        data-hud="true"
        data-testid="cozy-top-right"
        onPointerDown={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        className={`pointer-events-auto fixed top-3.5 z-50 flex items-center gap-1.5 font-sans select-none transition-all ${
          devInspectorOpen ? 'right-[312px]' : 'right-4'
        }`}
      >
        <div className="flex items-center gap-1 rounded-2xl border border-[#d8ccb6] bg-[#f6efe2]/92 p-1 shadow-[0_6px_20px_rgba(74,59,44,0.16)] backdrop-blur-md">
          {/* Brush */}
          <ToolIconButton
            label="Brush"
            active={tileBuildActive && !demolish && fillTool === 'brush'}
            onClick={() => {
              useInteractiveAssetsStore.getState().cancelPlacing();
              const wt = useWorldTileStore.getState();
              wt.setFillTool('brush');
              wt.setDemolish(false);
              if (!wt.active) wt.setActive(true);
            }}
            title="Paint terrain tiles with brush (F)"
          >
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14.8 3.2a1.7 1.7 0 012.4 2.4l-7.2 7.2-3.2.8.8-3.2 7.2-7.2z" />
              <path d="M5.2 14.8c-1.1 0-1.9.9-2.2 2 1.3.2 2.8-.1 3.5-.9.6-.6.5-1.1-1.3-1.1z" fill="currentColor" stroke="none" />
            </svg>
          </ToolIconButton>

          {/* Rect */}
          <ToolIconButton
            label="Rect"
            active={tileBuildActive && !demolish && fillTool === 'rect'}
            onClick={() => {
              useInteractiveAssetsStore.getState().cancelPlacing();
              const wt = useWorldTileStore.getState();
              wt.setFillTool('rect');
              wt.setDemolish(false);
              if (!wt.active) wt.setActive(true);
            }}
            title="Drag-fill rectangular terrain area (F)"
          >
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <rect x="4.5" y="4.5" width="11" height="11" rx="1.5" />
              <circle cx="4.5" cy="4.5" r="1.4" fill="currentColor" stroke="none" />
              <circle cx="15.5" cy="4.5" r="1.4" fill="currentColor" stroke="none" />
              <circle cx="4.5" cy="15.5" r="1.4" fill="currentColor" stroke="none" />
              <circle cx="15.5" cy="15.5" r="1.4" fill="currentColor" stroke="none" />
            </svg>
          </ToolIconButton>

          {/* Demolish */}
          <ToolIconButton
            label="Demolish"
            active={demolish}
            destructive
            onClick={() => {
              useInteractiveAssetsStore.getState().cancelPlacing();
              const wt = useWorldTileStore.getState();
              const next = !wt.demolish;
              wt.setDemolish(next);
              if (next && !wt.active) wt.setActive(true);
            }}
            title="Demolish tiles (X)"
          >
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M11.5 4.5l4 4-2 2-4-4 2-2z" />
              <path d="M9.5 8.5L4 14l2 2 5.5-5.5" />
              <path d="M3 17h14" />
            </svg>
          </ToolIconButton>

          <div className="mx-0.5 h-7 w-px bg-[#dfd3be]" />

          {/* Undo */}
          <ToolIconButton
            label="Undo"
            disabled={!canUndo}
            onClick={handleUndo}
            title="Undo last edit (Ctrl+Z)"
          >
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M7 6L3.5 9.5 7 13" />
              <path d="M4 9.5h8.2a4.3 4.3 0 010 8.6H9.5" />
            </svg>
          </ToolIconButton>

          {/* Redo */}
          <ToolIconButton
            label="Redo"
            disabled={!canRedo}
            onClick={handleRedo}
            title="Redo last undone edit (Ctrl+Y)"
          >
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M13 6l3.5 3.5L13 13" />
              <path d="M16 9.5H7.8a4.3 4.3 0 000 8.6h2.7" />
            </svg>
          </ToolIconButton>

          <div className="mx-0.5 h-7 w-px bg-[#dfd3be]" />

          {/* Settings */}
          <ToolIconButton
            label="Settings"
            active={settingsOpen}
            onClick={() => setSettingsOpen((v) => !v)}
            title="Camera, Grid, Snap, Showroom & Dev Inspector (F3)"
          >
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="10" cy="10" r="2.8" />
              <path d="M10 2.5v2M10 15.5v2M3.5 6.2l1.7 1M14.8 12.8l1.7 1M16.5 6.2l-1.7 1M5.2 12.8l-1.7 1" />
            </svg>
          </ToolIconButton>
        </div>

        {/* Settings Popover */}
        {settingsOpen && (
          <div className="absolute right-0 top-[56px] w-[268px] rounded-2xl border border-[#d8ccb6] bg-[#f6efe2]/96 p-3.5 text-[12px] text-[#4a3b2c] shadow-[0_14px_34px_rgba(74,59,44,0.22)] backdrop-blur-md">
            <div className="mb-2.5 flex items-center justify-between border-b border-[#e5dac6] pb-2">
              <span className="font-extrabold tracking-tight">Build & View Settings</span>
              <span className="rounded-md bg-[#eae0ce] px-1.5 py-0.5 text-[10px] font-bold text-[#6e5c49]">
                Hold Tab: Wheel
              </span>
            </div>

            {/* Camera presets */}
            <div className="mb-2.5">
              <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-[#85725c]">
                Camera Angle
              </div>
              <div className="grid grid-cols-4 gap-1">
                {CAMERAS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => useTileLabStore.getState().setCamera(c.id)}
                    className={`rounded-lg px-1.5 py-1 text-[11px] font-bold transition ${
                      camera === c.id
                        ? 'bg-[#76967a] text-white'
                        : 'bg-[#ebe2d1] text-[#5b4a39] hover:bg-[#e1d5bf]'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Aim & Reach */}
            <div className="mb-2.5">
              <div className="mb-1 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[#85725c]">
                <span>Aim & Reach</span>
                <button
                  type="button"
                  onClick={() => setLabAim(aimSource === 'cursor' ? 'ahead' : 'cursor')}
                  className="rounded bg-[#ebe2d1] px-1.5 py-0.5 text-[10px] font-bold text-[#5b4a39] hover:bg-[#e1d5bf]"
                >
                  {aimSource === 'cursor' ? 'Cursor' : 'Ahead 5.5ft'}
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1">
                {CURSOR_REACH_OPTIONS_FT.map((ft) => (
                  <button
                    key={ft}
                    type="button"
                    onClick={() => useWorldTileStore.getState().setReachFt(ft)}
                    className={`rounded-lg py-1 text-[11px] font-bold transition ${
                      reachFt === ft
                        ? 'bg-[#76967a] text-white'
                        : 'bg-[#ebe2d1] text-[#5b4a39] hover:bg-[#e1d5bf]'
                    }`}
                  >
                    {ft} ft
                  </button>
                ))}
              </div>
            </div>

            {/* Toggles */}
            <div className="mb-2.5 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => useTileLabStore.getState().setShowGrid(!showGrid)}
                className={`rounded-lg px-2 py-1.5 text-[11px] font-bold transition ${
                  showGrid ? 'bg-[#76967a] text-white' : 'bg-[#ebe2d1] text-[#5b4a39]'
                }`}
              >
                Grid: {showGrid ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={() => useInteractiveAssetsStore.getState().setSnapEnabled(!snapEnabled)}
                className={`rounded-lg px-2 py-1.5 text-[11px] font-bold transition ${
                  snapEnabled ? 'bg-[#76967a] text-white' : 'bg-[#ebe2d1] text-[#5b4a39]'
                }`}
              >
                3D Snap: {snapEnabled ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = angleStepDeg === 90 ? 45 : angleStepDeg === 45 ? 15 : 90;
                  useInteractiveAssetsStore.getState().setAngleStepDeg(next);
                }}
                className="rounded-lg bg-[#ebe2d1] px-2 py-1.5 text-[11px] font-bold text-[#5b4a39] hover:bg-[#e1d5bf]"
              >
                Rotate Step: {angleStepDeg}°
              </button>
              <button
                type="button"
                onClick={() => useTileLabStore.getState().toggleDevInspector()}
                className={`rounded-lg px-2 py-1.5 text-[11px] font-bold transition ${
                  devInspectorOpen ? 'bg-[#5d7a64] text-white' : 'bg-[#ebe2d1] text-[#5b4a39] hover:bg-[#e1d5bf]'
                }`}
              >
                Dev (F3): {devInspectorOpen ? 'ON' : 'OFF'}
              </button>
            </div>

            {/* Cozy Lighting Preset Pill (Day / Golden Hour / Night) */}
            <div className="border-t border-[#e5dac6] pt-2">
              <div className="mb-1 text-[10px] font-extrabold uppercase tracking-wide text-[#7d6b57]">
                Sky &amp; Room Lighting
              </div>
              <div className="grid grid-cols-3 gap-1">
                {LIGHTING_PRESETS.map((lp) => (
                  <button
                    key={lp.id}
                    type="button"
                    onClick={() => useTileLabStore.getState().setLightingPreset(lp.id)}
                    className={`rounded-lg py-1 text-[10px] font-bold transition ${
                      lightingPreset === lp.id
                        ? 'bg-[#76967a] text-white shadow-sm'
                        : 'bg-[#ebe2d1] text-[#5b4a39] hover:bg-[#e1d5bf]'
                    }`}
                  >
                    {lp.icon} {lp.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Starter Room Templates */}
            <div className="border-t border-[#e5dac6] pt-2">
              <div className="mb-1 text-[10px] font-extrabold uppercase tracking-wide text-[#7d6b57]">
                Starter Room Templates
              </div>
              <div className="grid grid-cols-3 gap-1">
                {ROOM_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    title={tpl.description}
                    onClick={() => {
                      useInteractiveAssetsStore
                        .getState()
                        .loadRoomTemplate(tpl.id, LAB_CENTER_FT.x, LAB_GROUND_Y, LAB_CENTER_FT.z);
                      useTileLabStore.getState().setLightingPreset(tpl.recommendedLighting);
                      setSettingsOpen(false);
                    }}
                    className="rounded-lg bg-[#ebe2d1] px-1.5 py-1.5 text-[10px] font-bold text-[#4a3b2c] hover:bg-[#dfe8e0]"
                  >
                    {tpl.icon} {tpl.name.split(' ')[0]}
                  </button>
                ))}
              </div>
            </div>

            {/* Room Save / Export / Import JSON */}
            <div className="flex gap-1.5 border-t border-[#e5dac6] pt-2">
              <button
                type="button"
                onClick={() => {
                  const json = useInteractiveAssetsStore.getState().exportRoomJson();
                  const blob = new Blob([json], { type: 'application/json' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = 'hearth-and-beam-room.json';
                  a.click();
                  URL.revokeObjectURL(url);
                  setSettingsOpen(false);
                }}
                className="flex-1 rounded-lg bg-[#ebe2d1] py-1.5 text-[11px] font-bold text-[#5b4a39] hover:bg-[#e1d5bf]"
              >
                Export JSON
              </button>
              <button
                type="button"
                onClick={() => {
                  const input = document.createElement('input');
                  input.type = 'file';
                  input.accept = 'application/json,.json';
                  input.onchange = () => {
                    const file = input.files?.[0];
                    if (!file) return;
                    file.text().then((txt) => {
                      useInteractiveAssetsStore.getState().importRoomJson(txt);
                      setSettingsOpen(false);
                    });
                  };
                  input.click();
                }}
                className="flex-1 rounded-lg bg-[#ebe2d1] py-1.5 text-[11px] font-bold text-[#5b4a39] hover:bg-[#e1d5bf]"
              >
                Import JSON
              </button>
            </div>

            {/* Scene Actions */}
            <div className="flex flex-wrap gap-1.5 border-t border-[#e5dac6] pt-2.5">
              <button
                type="button"
                onClick={() => {
                  useInteractiveAssetsStore
                    .getState()
                    .loadShowcaseRoom(LAB_CENTER_FT.x, LAB_GROUND_Y, LAB_CENTER_FT.z);
                  setSettingsOpen(false);
                }}
                className="flex-1 rounded-lg bg-[#5b7f95] py-1.5 text-[11px] font-bold text-white shadow-sm hover:bg-[#4a6c82]"
              >
                Showcase Room
              </button>
              <button
                type="button"
                onClick={() => {
                  useInteractiveAssetsStore
                    .getState()
                    .loadShowroom(LAB_CENTER_FT.x, LAB_GROUND_Y, LAB_CENTER_FT.z);
                  setSettingsOpen(false);
                }}
                className="flex-1 rounded-lg bg-[#76967a] py-1.5 text-[11px] font-bold text-white shadow-sm hover:bg-[#648468]"
              >
                Showroom
              </button>
              <button
                type="button"
                onClick={() => {
                  useInteractiveAssetsStore.getState().clearAll();
                  useTileLabStore.getState().reset();
                  setSettingsOpen(false);
                }}
                className="rounded-lg bg-[#d98170] px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#c96b59]"
              >
                Reset
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Floating Driving Controls Pill */}
      {drivingVehicleUid && drivingVehicle && (
        <div
          data-hud="true"
          className="fixed bottom-24 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full border border-[#d8ccb6] bg-[#f6efe2]/95 px-4 py-1.5 font-sans text-xs font-extrabold text-[#4a3b2c] shadow-[0_8px_24px_rgba(74,59,44,0.22)] backdrop-blur-md"
        >
          <span>🚗 Driving</span>
          <button
            type="button"
            onClick={() => useInteractiveAssetsStore.getState().toggleDrivingCameraMode()}
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold transition ${
              drivingCameraMode === 'first'
                ? 'bg-[#76967a] text-white'
                : 'bg-[#e5dac6] text-[#4a3b2c] hover:bg-[#d8ccb6]'
            }`}
            title="Toggle 1st-Person Cockpit / 3rd-Person Chase Camera (Key V)"
          >
            👁️ {drivingCameraMode === 'first' ? 'Cockpit' : 'Chase'} (V)
          </button>
          <button
            type="button"
            onClick={() => useInteractiveAssetsStore.getState().cycleVehicleLights(drivingVehicleUid)}
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold transition ${
              drivingVehicle.partStates.Lamp_Bulb_Emissive
                ? 'bg-[#e8b954] text-[#3a2a14]'
                : 'bg-[#e5dac6] text-[#5b4a39] hover:bg-[#d8ccb6]'
            }`}
            title="Cycle LED Headlight Brightness (Key L)"
          >
            💡 {getVehicleLedBrightnessLabel(Boolean(drivingVehicle.partStates.Lamp_Bulb_Emissive), drivingVehicle.dimmerLevel ?? 0.75)} (L)
          </button>
          <button
            type="button"
            onClick={() => useInteractiveAssetsStore.getState().toggleCabLight(drivingVehicleUid)}
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold transition ${
              drivingVehicle.cabLightOn
                ? 'bg-[#fde68a] text-[#3a2a14]'
                : 'bg-[#e5dac6] text-[#5b4a39] hover:bg-[#d8ccb6]'
            }`}
            title="Toggle Interior Cab Dome Light (Key I)"
          >
            🔦 Dome (I)
          </button>
          <button
            type="button"
            onClick={() => useInteractiveAssetsStore.getState().cycleVehicleLedSymbol(drivingVehicleUid)}
            className="rounded-full bg-[#e5dac6] px-2.5 py-0.5 text-[11px] font-bold text-[#4a3b2c] hover:bg-[#d8ccb6]"
            title="Cycle LED Headlight Symbol (Key K)"
          >
            {getVehicleLedSymbolSpec(drivingVehicle.ledSymbol).icon} {getVehicleLedSymbolSpec(drivingVehicle.ledSymbol).label} (K)
          </button>
          {!DOWNTOWN_ACTIVE && <button
            type="button"
            onClick={() => {
              const st = useInteractiveAssetsStore.getState();
              if (drivingCargoCount > 0) st.unloadVehicleCargo(drivingVehicleUid);
              else st.loadNearbyCargoIntoVehicle(drivingVehicleUid);
            }}
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold transition ${
              drivingCargoCount > 0
                ? 'bg-[#76967a] text-white hover:bg-[#648268]'
                : 'bg-[#e5dac6] text-[#4a3b2c] hover:bg-[#d8ccb6]'
            }`}
            title="Load nearby items securely into truck bed, or unload them behind the tailgate"
          >
            📦 {drivingCargoCount > 0 ? `Unload (${drivingCargoCount})` : 'Load Cargo'}
          </button>}
          <span className="hidden font-semibold text-[#7d6b57] sm:inline">{DOWNTOWN_ACTIVE ? 'W A S D drive · Space brake' : 'Space Peel-Out · H Garage'}</span>
          <button
            type="button"
            onClick={() => useInteractiveAssetsStore.getState().startExitVehicle()}
            className="rounded-full bg-[#c96b59] px-2.5 py-0.5 text-[11px] font-black text-white hover:bg-[#b55a48]"
          >
            [E] Exit
          </button>
        </div>
      )}

      <VehicleDashboardHud />

      {/* Floating [E] Walk-Up Interaction Prompt Pill */}
      {activePrompt && !DOWNTOWN_ACTIVE && !placingSpecId && !drivingVehicleUid && !vehicleTransition && (
        <div
          data-hud="true"
          className="pointer-events-none fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-full border border-[#d8ccb6] bg-[#f6efe2]/95 px-4 py-1.5 font-sans text-xs font-extrabold text-[#4a3b2c] shadow-[0_8px_24px_rgba(74,59,44,0.2)] backdrop-blur-md"
        >
          <span className="mr-1.5 inline-block rounded-md bg-[#76967a] px-1.5 py-0.5 text-[10px] font-black text-white">
            E
          </span>
          {activePrompt.label}
          <span className="ml-1.5 font-semibold text-[#7d6b57]">· {activePrompt.assetName}</span>
        </div>
      )}
    </>
  );
};

interface ToolIconButtonProps {
  label: string;
  active?: boolean;
  destructive?: boolean;
  disabled?: boolean;
  title?: string;
  onClick: () => void;
  children: React.ReactNode;
}

const ToolIconButton: React.FC<ToolIconButtonProps> = ({
  label,
  active,
  destructive,
  disabled,
  title,
  onClick,
  children,
}) => (
  <button
    type="button"
    disabled={disabled}
    title={title}
    onClick={(e) => {
      e.currentTarget.blur();
      onClick();
    }}
    className={`flex min-w-[50px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1.5 transition ${
      disabled
        ? 'cursor-not-allowed opacity-40 text-[#8c7b67]'
        : active
        ? destructive
          ? 'bg-[#c96b59] text-white shadow-sm'
          : 'bg-[#76967a] text-white shadow-sm'
        : 'text-[#5b4a39] hover:bg-[#e9decb]/85'
    }`}
  >
    {children}
    <span className="text-[10px] font-bold leading-none">{label}</span>
  </button>
);
