import React, { Component, Suspense, lazy, useEffect } from 'react';
import { useWorldTileStore } from './store/useWorldTileStore';
import { useHudStore } from './store/useHudStore';
import { RadialMenu } from './components/ui/RadialMenu';
import { Scene } from './components/canvas/Scene';
import { TILE_LAB_ACTIVE } from './engine/tileLab';
import { TileLabScene } from './components/canvas/TileLabScene';
import { TileLabPanel } from './components/ui/TileLabPanel';
import { TopBar } from './components/ui/TopBar';
import { AvatarCreatorDrawer } from './components/ui/AvatarCreatorDrawer';
import { useAvatarCreatorStore } from './store/useAvatarCreatorStore';
import { InspectorCard } from './components/ui/InspectorCard';
import { CameraNavBar } from './components/ui/CameraNavBar';
import { Toolbelt } from './components/ui/Toolbelt';
import { GridEditPanel } from './components/ui/GridEditPanel';
import { BuilderCrosshair } from './components/ui/BuilderCrosshair';
import { PhotoModeBar } from './components/ui/PhotoModeBar';
import { LifeHud } from './components/ui/LifeHud';
import { WeatherWidget } from './components/ui/WeatherWidget';
import { StarterJourneyCard } from './components/ui/StarterJourneyCard';
import { StarterDemoOverlay } from './components/ui/StarterDemoOverlay';
import { TestSaveDrawer } from './components/ui/TestSaveDrawer';
import { ControlsHintBar } from './components/ui/ControlsHintBar';
import { WaypointCompass } from './components/ui/WaypointCompass';
import { WorldMapModal } from './components/ui/WorldMapModal';
import { Mp3PlayerUI } from './components/ui/Mp3PlayerUI';
import { useGameStore } from './store/useGameStore';
import { useLifeStore } from './store/useLifeStore';
import { useEconomyStore } from './store/useEconomyStore';
import { useClockStore } from './store/useClockStore';
import { useTerrainStore } from './store/useTerrainStore';
import { applyUrlRouteParams } from './store/useNavigationStore';
import { findFurnitureLayoutIssues } from './engine/furniturePlacement';
import { furnitureName } from './store/useLifeStore';
import { initAssetManifests, registerRuntimeGlb } from './engine/assetLoader';

// Code-split heavy modals so initial page load & memory footprint stay fast!
const FreeHomesModal = lazy(() => import('./components/ui/Modals').then((m) => ({ default: m.FreeHomesModal })));
const FieldGuideModal = lazy(() => import('./components/ui/Modals').then((m) => ({ default: m.FieldGuideModal })));
const CharacterCreatorModal = lazy(() => import('./components/ui/CharacterCreatorModal').then((m) => ({ default: m.CharacterCreatorModal })));
const JobsModal = lazy(() => import('./components/ui/JobsModal').then((m) => ({ default: m.JobsModal })));
const ShopModal = lazy(() => import('./components/ui/ShopModal').then((m) => ({ default: m.ShopModal })));
const RepairCompanyModal = lazy(() => import('./components/ui/RepairCompanyModal').then((m) => ({ default: m.RepairCompanyModal })));
const EconomyModal = lazy(() => import('./components/ui/EconomyModal').then((m) => ({ default: m.EconomyModal })));
const GrandCharterModal = lazy(() => import('./components/ui/GrandCharterModal').then((m) => ({ default: m.GrandCharterModal })));
const DealershipModal = lazy(() => import('./components/ui/DealershipModal').then((m) => ({ default: m.DealershipModal })));

/** Prevents a single 3D canvas error from blanking the entire app */
class SceneErrorBoundary extends Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }
  static getDerivedStateFromError(err: Error) {
    return { hasError: true, message: err?.message || 'Unexpected 3D scene error' };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#f6efe2] p-6">
          <div className="max-w-md bg-[#fffaf2] border-2 border-[#e5d5c0] rounded-3xl p-6 shadow-xl text-center space-y-3">
            <div className="text-3xl">🏡</div>
            <h2 className="font-display font-bold text-lg text-[#3c2f2f]">
              Hearth &amp; Beam hit a small snag
            </h2>
            <p className="text-xs font-semibold text-[#6e5645]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="px-4 py-2 rounded-xl bg-[#5c7c66] hover:bg-[#4a6753] text-white text-xs font-extrabold cursor-pointer"
            >
              Recover 3D View
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export const App: React.FC = () => {
  const mode = useGameStore((s) => s.mode);
  const activeTool = useGameStore((s) => s.activeTool);
  const setMode = useGameStore((s) => s.setMode);
  const setDrawWallStart = useGameStore((s) => s.setDrawWallStart);
  const rotateFurnish = useGameStore((s) => s.rotateFurnish);
  const rotateGrabbedObject = useGameStore((s) => s.rotateGrabbedObject);
  const dropGrabbedObject = useGameStore((s) => s.dropGrabbedObject);
  const grabbedObject = useGameStore((s) => s.grabbedObject);
  const setFurnishCustomGlb = useGameStore((s) => s.setFurnishCustomGlb);
  const togglePhysicsDebug = useGameStore((s) => s.togglePhysicsDebug);
  const toastMessage = useGameStore((s) => s.toastMessage);
  const photoMode = useGameStore((s) => s.photoMode);
  const hudAll = useHudStore((s) => s.allPanels);
  const selectedWallId = useGameStore((s) => s.selectedWallId);
  const hoveredPart = useGameStore((s) => s.hoveredPart);
  const tileBuild = useWorldTileStore((s) => s.active) && mode === 'builder';
  const setPhotoMode = useGameStore((s) => s.setPhotoMode);
  const drivingVehicleId = useGameStore((s) => s.drivingVehicleId);
  const characterCreatorOpen = useGameStore((s) => s.characterCreatorOpen);
  const terrainReady = useTerrainStore((s) => s.status === 'ready');

  // Decode the shared heightmap before the 3D world mounts (spec "Load once")
  useEffect(() => {
    void useTerrainStore.getState().load();
  }, []);

  // Load /models/manifest.json and /textures/manifest.json on startup & flag legacy layout issues
  useEffect(() => {
    initAssetManifests();
    const layoutIssues = findFurnitureLayoutIssues(useGameStore.getState().blueprint);
    if (layoutIssues.length > 0) {
      const summary = layoutIssues
        .slice(0, 4)
        .map((it) => `${furnitureName(it.type)} (${it.reason})`)
        .join(', ');
      const extra = layoutIssues.length > 4 ? ` +${layoutIssues.length - 4} more` : '';
      useGameStore.getState().setSelectedFurnitureId(layoutIssues[0].id);
      useGameStore
        .getState()
        .showToast(
          `⚠️ Layout check (${layoutIssues.length}): ${summary}${extra} — first piece selected (Arrows to nudge, Del to store).`,
          10000
        );
    }
    applyUrlRouteParams();
    const onEndAct = () => useLifeStore.getState().endActivity(undefined, true);
    window.addEventListener('hb:end-activity-immediate', onEndAct);
    return () => {
      window.removeEventListener('hb:end-activity-immediate', onEndAct);
    };
  }, []);

  // Tick the live Town Economy & Employee Schema simulation every 5 seconds (relaxed pacing)
  useEffect(() => {
    const id = window.setInterval(() => {
      if (!document.hidden) {
        useEconomyStore.getState().tick();
      }
    }, 5000);
    return () => window.clearInterval(id);
  }, []);

  // Tick the Internal Game Clock (True-Time wall-clock sync or 24-min Game-Time cycle) every 1 second
  useEffect(() => {
    const id = window.setInterval(() => {
      if (!document.hidden) {
        useClockStore.getState().tickClock(1);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Allow dragging any .glb file straight from Windows Explorer onto the game!
  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const file = Array.from(e.dataTransfer.files).find((f) =>
      /\.(glb|gltf)$/i.test(f.name)
    );
    if (!file) return;
    const blobUrl = URL.createObjectURL(file);
    const spec = registerRuntimeGlb(file.name, blobUrl, 3.6);
    setFurnishCustomGlb({ url: spec.url, name: spec.name, heightFt: spec.targetHeightFt });
  };

  // Global keyboard shortcuts: B or Tab (Build <-> Play), R (rotate furniture), Esc (cancel wall draw)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      // Photo Mode: only Esc (exit) is handled so the HUD can't pop back mid-shot
      if (photoMode) {
        if (e.key === 'Escape') setPhotoMode(false);
        if (e.key === 'Tab' || e.key === 'F3') e.preventDefault();
        return;
      }
      // B means Build only (WorldTilesLayer toggles tile building); plan view lives in the radial menu (hold Tab).
      // Tab is claimed by the radial menu before this handler sees it.
      const isModeKey = false;
      if (isModeKey) {
        e.preventDefault();
        // Don't yank the player out of a car or the avatar creator
        if (drivingVehicleId || characterCreatorOpen || useAvatarCreatorStore.getState().open) return;
        setMode(mode === 'architect' ? 'builder' : 'architect');
      } else if (e.key === 'Escape') {
        setDrawWallStart(null);
        dropGrabbedObject();
        useGameStore.getState().setSelectedFurnitureId(null);
        if (activeTool === 'furnish' || activeTool === 'drawwall') {
          useGameStore.getState().setActiveTool('inspect');
        }
      } else if ((e.key === 'r' || e.key === 'R') && mode === 'architect') {
        const delta = e.altKey
          ? e.shiftKey
            ? -Math.PI / 12
            : Math.PI / 12
          : e.shiftKey
          ? -Math.PI / 2
          : Math.PI / 2;
        if (grabbedObject) {
          rotateGrabbedObject(delta);
        } else if (activeTool === 'furnish') {
          rotateFurnish(delta);
        } else if (useGameStore.getState().selectedFurnitureId) {
          useGameStore.getState().rotateSelectedFurniture(delta);
        }
      } else if (
        mode === 'architect' &&
        (e.key === 'q' || e.key === 'Q' || e.key === 'e' || e.key === 'E') &&
        (activeTool === 'furnish' || !!grabbedObject || !!useGameStore.getState().selectedFurnitureId)
      ) {
        const delta = e.key === 'q' || e.key === 'Q' ? -Math.PI / 12 : Math.PI / 12;
        if (grabbedObject) {
          rotateGrabbedObject(delta);
        } else if (activeTool === 'furnish') {
          rotateFurnish(delta);
        } else if (useGameStore.getState().selectedFurnitureId) {
          useGameStore.getState().rotateSelectedFurniture(delta);
        }
      } else if (
        (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') &&
        mode === 'architect' &&
        !grabbedObject &&
        activeTool !== 'furnish' &&
        useGameStore.getState().selectedFurnitureId
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 4 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dz = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        useGameStore.getState().nudgeSelectedFurniture(dx, dz);
      } else if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        mode === 'architect' &&
        useGameStore.getState().selectedFurnitureId
      ) {
        e.preventDefault();
        const selId = useGameStore.getState().selectedFurnitureId!;
        useGameStore.getState().setSelectedFurnitureId(null);
        useGameStore.getState().removeFurniture(selId);
      } else if (e.key === 'F3') {
        e.preventDefault();
        togglePhysicsDebug();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    mode,
    activeTool,
    grabbedObject,
    setMode,
    setDrawWallStart,
    rotateFurnish,
    rotateGrabbedObject,
    dropGrabbedObject,
    togglePhysicsDebug,
    photoMode,
    setPhotoMode,
    drivingVehicleId,
    characterCreatorOpen,
  ]);

  // ?tile-lab: the bare tile-approval scene instead of the world (no HUD, modals or world content).
  if (TILE_LAB_ACTIVE) {
    return (
      <div className="relative w-screen h-screen overflow-hidden bg-[#cfe4f2]">
        <SceneErrorBoundary>
          {terrainReady ? <TileLabScene /> : <div className="absolute inset-0 flex items-center justify-center text-sm font-extrabold text-[#5c7c66]">Opening the Tile Lab…</div>}
        </SceneErrorBoundary>
        <TileLabPanel />
        <AvatarCreatorDrawer />
      </div>
    );
  }

  return (
    <div
      className="relative w-screen h-screen overflow-hidden bg-[#dbeefa]"
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDrop}
    >
      {/* 3D Interactive Architectural World */}
      <SceneErrorBoundary>
        {terrainReady ? (
          <Scene />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center text-[#5c7c66] text-sm font-extrabold">
            Shaping Maple Creek…
          </div>
        )}
      </SceneErrorBoundary>

      {/* Cozy Floating HUD (hidden entirely in Photo Mode) */}
      {photoMode ? (
        <PhotoModeBar />
      ) : (
        <>
          {/* Contextual HUD (docs/GAME_FEEL_MATH.md 7): walking shows only the crosshair, prompts, toasts and
              the Menu button; building adds its tools; plan view adds the architect panels; "All panels"
              (radial menu) restores everything. */}
          {hudAll && <TopBar />}
          {hudAll && <CameraNavBar />}
          {(hudAll || tileBuild || selectedWallId != null || (mode === 'architect' && hoveredPart != null)) && <InspectorCard />}
          <BuilderCrosshair />
          {(hudAll || mode === 'architect' || tileBuild) && <Toolbelt />}
          {(hudAll || tileBuild) && <GridEditPanel />}
          {hudAll && <LifeHud />}
          {hudAll && <StarterJourneyCard />}
          {hudAll && <WeatherWidget />}
          {hudAll && <ControlsHintBar />}
          {hudAll && <WaypointCompass />}
          <AvatarCreatorDrawer showToggle={false} />
          <RadialMenu />

          {/* Shared Top-Center Stack: Tutorial Banner + Floating Toast (no transform so fixed modals stay viewport-anchored!) */}
          <div
            data-hud="true"
            className="pointer-events-none fixed top-[74px] inset-x-0 z-40 flex flex-col items-center gap-2 px-3"
          >
            <StarterDemoOverlay />
            {toastMessage && (
              <div
                data-hud="true"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  useGameStore.getState().pauseToast();
                }}
                onMouseDown={(e) => {
                  e.stopPropagation();
                  useGameStore.getState().pauseToast();
                }}
                onClick={(e) => {
                  e.stopPropagation();
                }}
                onMouseEnter={() => useGameStore.getState().pauseToast()}
                onMouseLeave={() => useGameStore.getState().resumeToast(2500)}
                className="pointer-events-auto flex items-center gap-2 bg-[#3c2f2f]/94 text-[#fff8ee] text-xs font-bold px-4 py-2 rounded-2xl shadow-xl border border-[#6e5645] backdrop-blur-sm max-w-md text-center"
              >
                <span>{toastMessage}</span>
                {toastMessage.includes('Supply Shop') && (
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      const wantsFurniture = toastMessage.includes('Furniture');
                      useLifeStore
                        .getState()
                        .setShopOpen(true, 'delivery', null, wantsFurniture ? 'furniture' : 'materials');
                      useGameStore.getState().clearToast();
                    }}
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!useLifeStore.getState().shopOpen) {
                        const wantsFurniture = toastMessage.includes('Furniture');
                        useLifeStore
                          .getState()
                          .setShopOpen(true, 'delivery', null, wantsFurniture ? 'furniture' : 'materials');
                      }
                      useGameStore.getState().clearToast();
                    }}
                    className="pointer-events-auto shrink-0 px-2.5 py-1 rounded-xl bg-[#c8714e] hover:bg-[#b55f3d] text-white text-[11px] font-extrabold cursor-pointer transition"
                  >
                    🛒 Open Shop
                  </button>
                )}
              </div>
            )}
          </div>
        </>
      )}

      {/* Lazy-Loaded Modals */}
      <Suspense fallback={null}>
        <FreeHomesModal />
        <FieldGuideModal />
        <CharacterCreatorModal />
        <JobsModal />
        <ShopModal />
        <RepairCompanyModal />
        <EconomyModal />
        <GrandCharterModal />
        <DealershipModal />
      </Suspense>
      <TestSaveDrawer />
      <WorldMapModal />
      <Mp3PlayerUI />
    </div>
  );
};

export default App;
