/**
 * Tile Lab overlay (`?tile-lab`): top-right debug readout for the targeted tile, plus the lab controls
 * (approval step, asset, grid, camera, reset). Polls at 10 Hz; it never drives the scene per frame.
 */
import React, { useEffect, useState } from 'react';
import { DOWNTOWN_ACTIVE } from '../../engine/downtown/flag';
import { DowntownHud } from './DowntownHud';
import { WALL_E, WALL_N, WALL_S, WALL_W, type PlaceCheck, type Rotation, type TileData } from '../../types/worldTiles';
import { useWorldTileStore } from '../../store/useWorldTileStore';
import { useTileLabStore, type LabCameraMode } from '../../store/useTileLabStore';
import { useGameStore } from '../../store/useGameStore';
import { BLOCK_REASON_TEXT, currentPlayerCircle, tileAim } from '../../store/worldTileAim';
import { cameraHandoff } from '../../engine/cameraHandoff';
import { LAB_CENTER_FT, LAB_GROUND_Y, LAB_STEPS, toLabTile, type LabStep } from '../../engine/tileLab';
import { ALL_INTERACTIVE_ASSETS, type AssetPhaseId } from '../../data/assets';
import { useInteractiveAssetsStore } from '../../store/useInteractiveAssetsStore';
import { getBuildFamilyForSpec } from '../../engine/interactiveFamilies';
import { CozyTopBar } from './CozyTopBar';
import { CozyBottomDock } from './CozyBottomDock';
import { CozyRadialWheel } from './CozyRadialWheel';
import { StructuralCustomizerPanel } from './StructuralCustomizerPanel';
import { InstrumentPlayerModal } from './InstrumentPlayerModal';
import { isGarageDoorSpecId } from '../../engine/garageDoorRules';
import { visualSpecOf } from '../../engine/worldTiles/tileVisualSpecs';
import { CURSOR_REACH_OPTIONS_FT } from '../../engine/worldTiles/pointerAim';
import { setLabAim, setLabView } from '../canvas/TileLabScene';
import { BRUSH_SIZES } from '../../engine/worldTiles/areaTools';
import { soundSpecOf } from '../../engine/worldTiles/tileSoundSpecs';
import { playTileSound, tileSfxLog, type TileSfxRecord } from '../../engine/juice/tileSfx';
import { areaPreview } from '../../store/worldTileAim';
import { tileGhost } from '../canvas/WorldTilesLayer';
import { GROUND_LIFT_FT, wallDecorFacing, wallTileHasPost } from '../../engine/worldTiles/tileInstances';
import {
  computeGroundTransition,
  formatCornerMask,
  formatEdgeMask,
  type GroundIdAt,
} from '../../engine/worldTiles/groundTransitions';
import { wallRole } from '../../engine/worldTiles/wallPosts';
import { tileTierAt } from '../../engine/worldTiles/tileColliders';
import { avatarTileBody, softFootstepsAt } from '../../engine/worldTiles/avatarTileBody';
import { findTileSeat } from '../../engine/worldTiles/tileSeats';
import { WALL_ROLE_COLORS } from '../canvas/LabWallOverlay';

interface Readout {
  tile: TileData | null;
  center: [number, number] | null;
  check: PlaceCheck | null;
  player: { x: number; y: number; z: number; ix: number; iz: number };
  aimKind: string | null;
  point: { x: number; z: number } | null;
  distance: number | null;
  area: { w: number; d: number; n: number; inReach: boolean; kind: string } | null;
  lastSound: TileSfxRecord | null;
  undoSteps: number;
  ghost: { visible: boolean; tint: string; reason: string | null; at: { ix: number; iz: number } | null };
  /** The object under the aim: covered extent and anchor. */
  object: { id: string; w: number; d: number; tiles: number; anchor: { ix: number; iz: number }; rotation: number } | null;
  /** What she is touching: tier under her, ghosted tiles, hedge brush, seat in reach (E). */
  contact: string;
  /** Footstep tier under her: soft on a rug, else normal. */
  footsteps: 'soft' | 'normal';
}

const f2 = (n: number) => n.toFixed(2);

function maskText(mask: number): string {
  const parts = [
    mask & WALL_N ? 'N' : '·',
    mask & WALL_E ? 'E' : '·',
    mask & WALL_S ? 'S' : '·',
    mask & WALL_W ? 'W' : '·',
  ];
  return `${parts.join(' ')}  (${mask})`;
}

function useReadout(): Readout {
  const [r, setR] = useState<Readout>({
    tile: null,
    center: null,
    check: null,
    player: { x: 0, y: 0, z: 0, ix: 0, iz: 0 },
    aimKind: null,
    point: null,
    distance: null,
    area: null,
    lastSound: null,
    undoSteps: 0,
    ghost: { visible: false, tint: 'green', reason: null, at: null },
    object: null,
    contact: '—',
    footsteps: 'normal',
  });
  useEffect(() => {
    const id = window.setInterval(() => {
      const st = useWorldTileStore.getState();
      const w = st.world;
      const p = cameraHandoff.playerPos;
      const pt = w.worldToTile(p.x, p.z);
      const aim = tileAim.tile;
      setR({
        tile: aim ? w.getTile(aim.ix, aim.iz) : null,
        center: aim ? w.tileCenter(aim.ix, aim.iz) : null,
        check: !aim ? null : tileAim.blocked ? { ok: false, reason: tileAim.blocked } : st.canPlace(aim, currentPlayerCircle()),
        player: { x: p.x, y: p.y, z: p.z, ix: pt.ix, iz: pt.iz },
        aimKind: tileAim.kind,
        point: tileAim.point ? { ...tileAim.point } : null,
        distance: tileAim.distance,
        area: (() => {
          const a = areaPreview();
          return a ? { w: a.w, d: a.d, n: a.tiles.length, inReach: a.inReach, kind: a.kind } : null;
        })(),
        contact: (() => {
          const parts: string[] = [tileTierAt(w, pt.ix, pt.iz)];
          if (avatarTileBody.ghost.size) parts.push(`ghost ${avatarTileBody.ghost.size}`);
          if (avatarTileBody.softTile) parts.push('brushing hedge ×0.75');
          const seat = findTileSeat(w, p.x, p.z);
          if (seat) parts.push(`E: ${seat.pose === 'lie' ? 'rest on' : 'sit on'} ${seat.assetId}`);
          return parts.join(' · ');
        })(),
        footsteps: softFootstepsAt(w, p.x, p.z) ? 'soft' : 'normal',
        lastSound: tileSfxLog.length ? { ...tileSfxLog[tileSfxLog.length - 1] } : null,
        undoSteps: st.history.length,
        ghost: { visible: tileGhost.visible, tint: tileGhost.tint, reason: tileGhost.reason, at: tileGhost.at ? { ...tileGhost.at } : null },
        object: (() => {
          const d = aim ? w.getTile(aim.ix, aim.iz) : null;
          if (!d?.objectId || !d.occupiedBy) return null;
          const id = w.registry.byNumber(d.objectId)?.id;
          if (!id) return null;
          const rot = (w.getTile(d.occupiedBy.ix, d.occupiedBy.iz)?.rotation ?? 0) as Rotation;
          const tiles = w.footprintTiles(id, d.occupiedBy, rot);
          const xs = tiles.map((c) => c.ix);
          const zs = tiles.map((c) => c.iz);
          return {
            id,
            w: Math.max(...xs) - Math.min(...xs) + 1,
            d: Math.max(...zs) - Math.min(...zs) + 1,
            tiles: tiles.length,
            anchor: { ...d.occupiedBy },
            rotation: rot,
          };
        })(),
      });
    }, 100);
    return () => window.clearInterval(id);
  }, []);
  return r;
}

const Row: React.FC<{ k: string; children: React.ReactNode }> = ({ k, children }) => (
  <div className="flex justify-between gap-3">
    <span className="text-slate-400">{k}</span>
    <span className="text-right text-slate-100">{children}</span>
  </div>
);

const STEP_IDS: LabStep[] = [1, 2, 3, 4, 5, 6, 7, 8];
const CAMERAS: { id: LabCameraMode; label: string }[] = [
  { id: 'follow', label: 'Follow' },
  { id: 'top', label: 'Top-down' },
  { id: 'iso', label: '45°' },
  { id: 'close', label: 'Close-up' },
];

export const TileLabPanel: React.FC = () => {
  const r = useReadout();

  // Ctrl/Cmd+Z undoes the last tile edit (the normal TopBar is not mounted in the lab).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        useWorldTileStore.getState().undo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const step = useTileLabStore((s) => s.step);
  const showGrid = useTileLabStore((s) => s.showGrid);
  const wallOverlay = useTileLabStore((s) => s.wallOverlay);
  const footprintOverlay = useTileLabStore((s) => s.footprintOverlay);
  const transitionOverlay = useTileLabStore((s) => s.transitionOverlay);
  const camera = useTileLabStore((s) => s.camera);
  const devInspectorOpen = useTileLabStore((s) => s.devInspectorOpen);
  const [dockOpen, setDockOpen] = useState(!DOWNTOWN_ACTIVE);
  const palette = useWorldTileStore((s) => s.palette);
  const assetId = useWorldTileStore((s) => s.assetId);
  const rotation = useWorldTileStore((s) => s.rotation);
  const registry = useWorldTileStore((s) => s.world.registry);
  const toast = useGameStore((s) => s.toastMessage);
  const gameMode = useGameStore((s) => s.mode);
  const aimSource = useWorldTileStore((s) => s.aimSource);
  const reachFt = useWorldTileStore((s) => s.reachFt);
  const view = gameMode === 'architect' ? 'architect' : 'avatar';
  const tileBuildActive = useWorldTileStore((s) => s.active);
  const fillTool = useWorldTileStore((s) => s.fillTool);
  const brushSize = useWorldTileStore((s) => s.brushSize);
  const demolish = useWorldTileStore((s) => s.demolish);
  const interactiveItems = useInteractiveAssetsStore((s) => s.items);
  const selectedPhase = useInteractiveAssetsStore((s) => s.selectedPhase);
  const placingSpecId = useInteractiveAssetsStore((s) => s.placingSpecId);
  const placementAngleDeg = useInteractiveAssetsStore((s) => s.placementAngleDeg);
  const angleStepDeg = useInteractiveAssetsStore((s) => s.angleStepDeg);
  const placingElevationFt = useInteractiveAssetsStore((s) => s.placingElevationFt);
  const snapEnabled = useInteractiveAssetsStore((s) => s.snapEnabled);
  const ghostReadout = useInteractiveAssetsStore((s) => s.ghostReadout);
  const undoCount = useInteractiveAssetsStore((s) => s.undoStack.length);
  const garageAutoSensorEnabled = useInteractiveAssetsStore((s) => s.garageAutoSensorEnabled);
  const hasGarageDoor = interactiveItems.some((it) => isGarageDoorSpecId(it.specId));
  const lastActionToast = useInteractiveAssetsStore((s) => s.lastActionToast);
  const hoveredPrompt = useInteractiveAssetsStore((s) => s.hoveredPrompt);
  const nearbyPrompt = useInteractiveAssetsStore((s) => s.nearbyPrompt);
  const playingInstrumentUid = useInteractiveAssetsStore((s) => s.playingInstrumentUid);
  const activePrompt = placingSpecId || playingInstrumentUid ? null : hoveredPrompt ?? nearbyPrompt;
  const placingSpec = placingSpecId ? ALL_INTERACTIVE_ASSETS.find((a) => a.id === placingSpecId) ?? null : null;
  const placingFamily = placingSpecId ? getBuildFamilyForSpec(placingSpecId) : null;
  const [actionToastText, setActionToastText] = useState<string | null>(null);

  useEffect(() => {
    if (!lastActionToast) return;
    setActionToastText(lastActionToast.text);
    const id = window.setTimeout(() => setActionToastText(null), 2600);
    return () => window.clearTimeout(id);
  }, [lastActionToast]);

  const PHASE_TABS: readonly { id: AssetPhaseId; label: string }[] = [
    { id: 'arch', label: 'Arch' },
    { id: 'kitchen', label: 'Kit' },
    { id: 'living', label: 'Liv' },
    { id: 'bedroom', label: 'Bed' },
    { id: 'bathroom', label: 'Bath' },
    { id: 'outdoor', label: 'Yard' },
    { id: 'props', label: 'Props' },
  ];
  const phaseAssets = ALL_INTERACTIVE_ASSETS.filter((a) => a.phase === selectedPhase);

  const selectInteractiveAsset = (specId: string) => {
    const st = useInteractiveAssetsStore.getState();
    if (st.placingSpecId === specId) {
      st.cancelPlacing();
    } else {
      st.startPlacing(specId);
    }
  };

  const name = (num: number) => (num ? `${registry.byNumber(num)?.id ?? '?'} (#${num})` : '—');
  const t = r.tile;
  const aimLab = t ? toLabTile(t.ix, t.iz) : null;
  const playerLab = toLabTile(r.player.ix, r.player.iz);
  const groundTr = (() => {
    if (!t?.groundId) return null;
    const w = useWorldTileStore.getState().world;
    const groundAt: GroundIdAt = (ix, iz) => {
      const g = w.getTile(ix, iz)?.groundId;
      return g ? (w.registry.byNumber(g)?.id ?? null) : null;
    };
    return computeGroundTransition(t.ix, t.iz, groundAt, GROUND_LIFT_FT);
  })();

  return (
    <>
      {DOWNTOWN_ACTIVE && <DowntownHud />}
      <CozyTopBar dockOpen={dockOpen} onSetDockOpen={setDockOpen} />
      {!playingInstrumentUid && <CozyBottomDock open={dockOpen} onSetOpen={setDockOpen} />}
      <CozyRadialWheel />
      <InstrumentPlayerModal />

      {devInspectorOpen && (
      <div
        data-hud="true"
        // Panel presses stay in the panel: nothing behind it (canvas, window listeners) starts a placement.
        onPointerDown={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        className="pointer-events-auto fixed right-3 top-3 z-50 flex max-h-[calc(100vh-24px)] w-[290px] flex-col overflow-hidden rounded-xl bg-slate-900/85 p-3 font-mono text-[11px] leading-[1.45] text-slate-100 shadow-xl backdrop-blur"
      >
        {/* Everything above the footer scrolls inside the panel, so the footer controls never leave the viewport. */}
        <div data-testid="lab-panel-body" className="-mr-2 min-h-0 flex-1 overflow-y-auto overscroll-contain pr-2">
        <div className="mb-2 flex items-baseline justify-between font-sans">
          <span className="text-[13px] font-extrabold">Tile Lab</span>
          <span className="text-[10px] text-slate-400">1 ft tiles · 32 × 32 ft chunk</span>
        </div>

        {/* === INTERACT vs BUILD MODE TOGGLE (B / Esc) === */}
        <div className="mb-2 flex gap-1 font-sans">
          <button
            onClick={() => {
              useInteractiveAssetsStore.getState().cancelPlacing();
              useWorldTileStore.getState().setActive(false);
            }}
            className={`flex-1 rounded-md px-2 py-1.5 text-[11px] font-bold transition ${
              !tileBuildActive && !placingSpecId
                ? 'bg-emerald-400 text-slate-900 shadow'
                : 'bg-slate-700 text-slate-200 hover:bg-slate-600'
            }`}
            title="Walk around & click/press E on doors, faucets, cabinets, burners & lamps (zero tile placement)"
          >
            Interact (Esc)
          </button>
          <button
            onClick={() => {
              useInteractiveAssetsStore.getState().cancelPlacing();
              useWorldTileStore.getState().setActive(true);
            }}
            className={`flex-1 rounded-md px-2 py-1.5 text-[11px] font-bold transition ${
              tileBuildActive && !placingSpecId
                ? 'bg-amber-400 text-slate-900 shadow'
                : 'bg-slate-700 text-slate-200 hover:bg-slate-600'
            }`}
            title="Click/drag to place flooring, walls & tiles (B to toggle)"
          >
            Build Tiles (B)
          </button>
        </div>

        <div className="mb-1 font-sans text-[10px] font-bold uppercase tracking-wide text-violet-300">Pointer</div>
        <div className="mb-1 flex gap-1 font-sans">
          {(['avatar', 'architect'] as const).map((v) => (
            <button
              key={v}
              onClick={() => setLabView(v)}
              className={`flex-1 rounded-md px-1 py-1 text-[11px] ${v === view ? 'bg-violet-400 text-slate-900 font-bold' : 'bg-slate-700 text-slate-200 hover:bg-slate-600'}`}
            >
              {v === 'avatar' ? 'Avatar view' : 'Architect view'}
            </button>
          ))}
        </div>
        {view === 'avatar' ? (
          <div className="mb-1 flex gap-1 font-sans">
            {(['ahead', 'cursor'] as const).map((a) => (
              <button
                key={a}
                onClick={() => setLabAim(a)}
                className={`flex-1 rounded-md px-1 py-1 text-[11px] ${a === aimSource ? 'bg-violet-300 text-slate-900 font-bold' : 'bg-slate-700 text-slate-200 hover:bg-slate-600'}`}
              >
                {a === 'ahead' ? 'Aim: ahead 5.5 ft' : 'Aim: cursor'}
              </button>
            ))}
          </div>
        ) : null}
        {view === 'avatar' && aimSource === 'cursor' ? (
          <div className="mb-1 flex items-center gap-1 font-sans text-[11px] text-slate-300">
            <span className="mr-1">Reach</span>
            {CURSOR_REACH_OPTIONS_FT.map((ft) => (
              <button
                key={ft}
                onClick={() => useWorldTileStore.getState().setReachFt(ft)}
                className={`flex-1 rounded-md px-1 py-0.5 ${ft === reachFt ? 'bg-violet-300 text-slate-900 font-bold' : 'bg-slate-700 text-slate-200 hover:bg-slate-600'}`}
              >
                {ft} ft
              </button>
            ))}
          </div>
        ) : null}
        <div className="mb-2 font-sans text-[10px] text-slate-400">
          {view === 'architect'
            ? 'Square under the mouse · left click place · right-drag orbit · middle-drag pan'
            : aimSource === 'cursor'
              ? `Square under the mouse within ${reachFt} ft · right-drag turns the camera`
              : 'Square 5.5 ft in front of the avatar · mouse-look'}
        </div>
        <div className="mb-2">
          {/* Always four rows (— when idle) so hovering never moves anything below. */}
          <Row k="contact">
            <span data-testid="lab-contact">{r.contact}</span>
          </Row>
          <Row k="aim">{r.aimKind ?? '—'}</Row>
          <Row k="cursor ft">{r.point ? `${f2(r.point.x)}, ${f2(r.point.z)}` : '—'}</Row>
          <Row k="distance">
            {r.distance !== null ? (
              <span className={r.distance <= reachFt ? 'text-emerald-400' : 'text-rose-400'}>{`${f2(r.distance)} / ${reachFt} ft`}</span>
            ) : (
              '—'
            )}
          </Row>
        </div>

        <div className="mb-1 font-sans text-[10px] font-bold uppercase tracking-wide text-amber-300">Targeted tile</div>
        {/* Fixed height whether a square is targeted or not, so the buttons below never shift under the
            mouse mid-click. The 11 rows every square has come first; occasional rows follow and scroll. */}
        <div data-testid="lab-targeted-tile" className="mb-2 h-[212px] overflow-y-auto overscroll-contain">
        {t && r.center ? (
          <div>
            <Row k="lab tile">{`(${aimLab!.lx}, ${aimLab!.lz})`}</Row>
            <Row k="world tile">{`(${t.ix}, ${t.iz})`}</Row>
            <Row k="centre ft">{`${f2(r.center[0])}, ${f2(r.center[1])}`}</Row>
            <Row k="groundId">{name(t.groundId)}</Row>
            <Row k="wallId">{name(t.wallId)}</Row>
            <Row k="wallMask">{maskText(t.wallMask)}</Row>
            <Row k="objectId">{name(t.objectId)}</Row>
            <Row k="rotation">{t.objectId ? `${t.rotation} (${t.rotation * 90}°)` : '—'}</Row>
            <Row k="occupiedBy">
              {t.occupiedBy ? `(${toLabTile(t.occupiedBy.ix, t.occupiedBy.iz).lx}, ${toLabTile(t.occupiedBy.ix, t.occupiedBy.iz).lz})` : '—'}
            </Row>
            <Row k="can place">
              {r.check?.ok ? (
                <span className="text-emerald-400">yes</span>
              ) : (
                <span className="text-rose-400">{r.check ? `no: ${r.check.reason}` : '—'}</span>
              )}
            </Row>
            <Row k="ghost">
              {!r.ghost.visible ? (
                '—'
              ) : (
                <span className={r.ghost.tint === 'red' ? 'text-rose-400' : r.ghost.tint === 'green' ? 'text-emerald-400' : 'text-orange-300'}>
                  {r.ghost.tint}
                  {r.ghost.reason ? `: ${r.ghost.reason}` : ''}
                </span>
              )}
            </Row>
            {t.wallId > 0 && (
              <Row k="wall role">
                {`${wallRole(t.wallMask)} · ${wallTileHasPost(useWorldTileStore.getState().world, t.ix, t.iz) ? 'post' : 'rails only'}`}
              </Row>
            )}
            {r.check && !r.check.ok && <div className="text-right font-sans text-[10px] text-rose-300">{BLOCK_REASON_TEXT[r.check.reason]}</div>}
            {r.check && !r.check.ok && r.check.at && (
              <Row k="blocked at">{`(${toLabTile(r.check.at.ix, r.check.at.iz).lx}, ${toLabTile(r.check.at.ix, r.check.at.iz).lz})`}</Row>
            )}
            {r.object && (
              <Row k="covers">{`${r.object.id} ${r.object.w}×${r.object.d} ft = ${r.object.tiles} tiles · ${r.object.rotation * 90}°`}</Row>
            )}
            {t.topId > 0 && (
              <Row k="top">
                {(() => {
                  const w = useWorldTileStore.getState().world;
                  const top = w.registry.byNumber(t.topId);
                  const h = top?.wallMount
                    ? `on the wall · faces ${wallDecorFacing(t.topRotation)}`
                    : `${(w.surfaceHeightAt(t) ?? 0).toFixed(2)} ft up`;
                  return `${top?.id ?? '?'} · ${h} · ${t.topRotation * 90}°`;
                })()}
              </Row>
            )}
            {t.coverId > 0 && (
              <Row k="rug">{useWorldTileStore.getState().world.registry.byNumber(t.coverId)?.id ?? '?'} (floor cover · furniture may stand on it)</Row>
            )}
            {t.wallId > 0 && useWorldTileStore.getState().world.registry.byNumber(t.wallId)!.openingTiles > 1 && (
              <Row k="door">{t.wallFlags & 1 ? 'open (walk-through) · E closes' : 'closed (blocks) · E opens'}</Row>
            )}
          </div>
        ) : (
          <div className="text-slate-400">No square targeted (off the lab, or the cursor is off the floor)</div>
        )}
        </div>

        <div className="mb-1 font-sans text-[10px] font-bold uppercase tracking-wide text-sky-300">Player</div>
        <div className="mb-3">
          <Row k="position ft">{`${f2(r.player.x)}, ${f2(r.player.y)}, ${f2(r.player.z)}`}</Row>
          <Row k="lab tile">{`(${playerLab.lx}, ${playerLab.lz})`}</Row>
          <Row k="radius">0.85 ft</Row>
          <Row k="footsteps">
            <span data-testid="lab-footsteps">{r.footsteps === 'soft' ? 'soft (rug)' : 'normal'}</span>
          </Row>
        </div>

        <div className="mb-1 font-sans text-[10px] font-bold uppercase tracking-wide text-orange-300">Build tools</div>
        {registry.get(assetId)?.layer === 'object' && (
          <div className="mb-1">
            <Row k="footprint">
              {(() => {
                const fp = registry.get(assetId)!.footprint;
                const turned = rotation % 2 === 1;
                const rw = turned ? fp.d : fp.w;
                const rd = turned ? fp.w : fp.d;
                // Even sides cannot centre on a tile: the aimed tile is the anchor (◆ on the ghost) and the
                // extra row/column goes toward +x / +z (worldTiles footprintOf).
                const even = rw % 2 === 0 || rd % 2 === 0;
                return `${assetId} ${fp.w}×${fp.d} ft${turned ? ` → ${fp.d}×${fp.w} at ${rotation * 90}°` : ` at ${rotation * 90}°`} · ${registry.get(assetId)!.collisionTier}${even ? ` · anchor ◆ = aimed tile, spans −${Math.floor((rw - 1) / 2)}…+${Math.ceil((rw - 1) / 2)} x, −${Math.floor((rd - 1) / 2)}…+${Math.ceil((rd - 1) / 2)} z` : ''}`;
              })()}
            </Row>
          </div>
        )}
        <div className="mb-1 flex gap-1 font-sans">
          {(['brush', 'rect'] as const).map((t) => (
            <button
              key={t}
              onClick={() => useWorldTileStore.getState().setFillTool(t)}
              className={`flex-1 rounded-md px-1 py-1 text-[11px] ${t === fillTool ? 'bg-orange-300 text-slate-900 font-bold' : 'bg-slate-700 text-slate-200 hover:bg-slate-600'}`}
            >
              {t === 'brush' ? 'Brush (F)' : 'Rectangle (F)'}
            </button>
          ))}
        </div>
        <div className="mb-1 flex items-center gap-1 font-sans text-[11px] text-slate-300">
          <span className="mr-1">Brush</span>
          {BRUSH_SIZES.map((n) => (
            <button
              key={n}
              onClick={() => useWorldTileStore.getState().setBrushSize(n)}
              className={`flex-1 rounded-md px-1 py-0.5 ${n === brushSize ? 'bg-orange-300 text-slate-900 font-bold' : 'bg-slate-700 text-slate-200 hover:bg-slate-600'}`}
            >
              {n}×{n}
            </button>
          ))}
        </div>
        <div className="mb-1 flex gap-1 font-sans">
          {[false, true].map((d) => (
            <button
              key={String(d)}
              onClick={() => useWorldTileStore.getState().setDemolish(d)}
              className={`flex-1 rounded-md px-1 py-1 text-[11px] ${d === demolish ? (d ? 'bg-orange-500 text-white font-bold' : 'bg-emerald-400 text-slate-900 font-bold') : 'bg-slate-700 text-slate-200 hover:bg-slate-600'}`}
            >
              {d ? 'Demolish (⌫)' : 'Build'}
            </button>
          ))}
        </div>
        <div className="mb-2">
          <Row k="area">
            {r.area ? (
              <span className={r.area.inReach ? 'text-emerald-400' : 'text-rose-400'}>{`${r.area.kind} ${r.area.w} × ${r.area.d} = ${r.area.n}`}</span>
            ) : (
              'single'
            )}
          </Row>
          <Row k="undo steps">{r.undoSteps}</Row>
        </div>

        <div className="mb-1 font-sans text-[10px] font-bold uppercase tracking-wide text-pink-300">Sounds · {assetId}</div>
        <div className="mb-2">
          {(['place', 'remove'] as const).map((action) => {
            const snd = soundSpecOf(assetId)[action];
            return (
              <div key={action} className="flex items-center justify-between gap-2">
                <span className="text-slate-400">{action}</span>
                <span className="flex-1 text-right text-slate-100">{`${snd.bank} ×${snd.pitch.toFixed(2)} vol ${snd.volume}`}</span>
                <button
                  onClick={() => playTileSound(assetId, action)}
                  className="rounded bg-slate-700 px-1.5 font-sans text-[10px] text-slate-100 hover:bg-slate-600"
                  title="Audition"
                >
                  ▶
                </button>
              </div>
            );
          })}
          <Row k="last played">
            {r.lastSound ? `${r.lastSound.assetId} ${r.lastSound.action} · ${r.lastSound.bank} (${r.lastSound.output})` : '—'}
          </Row>
        </div>

        <div className="mb-1 font-sans text-[10px] font-bold uppercase tracking-wide text-emerald-300">Approval step</div>
        <div className="mb-2 flex gap-1 font-sans">
          {STEP_IDS.map((s) => (
            <button
              key={s}
              onClick={() => useTileLabStore.getState().setStep(s)}
              title={LAB_STEPS[s].title}
              className={`flex-1 rounded-md px-1 py-1 text-[11px] font-bold ${s === step ? 'bg-emerald-500 text-slate-900' : 'bg-slate-700 text-slate-200 hover:bg-slate-600'}`}
            >
              {s}
            </button>
          ))}
        </div>
        <div className="mb-2 font-sans text-[11px] text-slate-300">
          Step {step}: <b>{LAB_STEPS[step].title}</b>
        </div>

        <div data-testid="lab-asset-list" className="mb-1 flex max-h-[24vh] flex-wrap gap-1 overflow-y-auto overscroll-contain font-sans">
          {palette.map((id) => (
            <button
              key={id}
              onClick={() => {
                useInteractiveAssetsStore.getState().cancelPlacing();
                const st = useWorldTileStore.getState();
                st.selectAsset(id);
                if (!st.active) st.setActive(true);
              }}
              className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] ${id === assetId && tileBuildActive ? 'bg-amber-400 text-slate-900 font-bold' : 'bg-slate-700 text-slate-200 hover:bg-slate-600'}`}
            >
              <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: visualSpecOf(id).swatch }} />
              {id}
              <span data-testid={`chip-size-${id}`} className={`font-mono text-[10px] ${id === assetId ? 'text-slate-700' : 'text-slate-400'}`}>
                {registry.get(id)?.footprint.w ?? 1}×{registry.get(id)?.footprint.d ?? 1}
              </span>
            </button>
          ))}
        </div>

        {/* === 3D INTERACTIVE ASSETS (63 Blender GLBs across Phases 1-7) === */}
        <div className="mt-3 border-t border-slate-700/80 pt-2">
          <div className="mb-1 flex items-center justify-between font-sans">
            <span className="text-[10px] font-bold uppercase tracking-wide text-emerald-300">
              3D Interactive Assets ({ALL_INTERACTIVE_ASSETS.length})
            </span>
            <span className="text-[10px] text-slate-400">{interactiveItems.length} live</span>
          </div>
          <div className="mb-1.5 flex gap-1 font-sans">
            <button
              onClick={() =>
                useInteractiveAssetsStore
                  .getState()
                  .loadShowroom(LAB_CENTER_FT.x, LAB_GROUND_Y, LAB_CENTER_FT.z)
              }
              className="flex-1 rounded-md bg-emerald-400 px-2 py-1 text-[11px] font-bold text-slate-900 hover:bg-emerald-300"
            >
              Load Showroom
            </button>
            <button
              onClick={() => useInteractiveAssetsStore.getState().setSnapEnabled(!snapEnabled)}
              className={`rounded-md px-2 py-1 text-[11px] font-bold ${
                snapEnabled
                  ? 'bg-sky-400 text-slate-900'
                  : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
              }`}
              title="Toggle magnetic visual snap points (G)"
            >
              Snap: {snapEnabled ? 'ON' : 'OFF'}
            </button>
            <button
              onClick={() => useInteractiveAssetsStore.getState().rotatePlacement()}
              className="rounded-md bg-slate-700 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-600"
              title={`Rotate 3D ghost by ${angleStepDeg}° (R / Shift+R)`}
            >
              {placementAngleDeg}°
            </button>
            <button
              onClick={() => useInteractiveAssetsStore.getState().undoLastPlacement()}
              disabled={undoCount === 0}
              className="rounded-md bg-slate-700 px-2 py-1 text-[11px] text-amber-200 hover:bg-slate-600 disabled:opacity-40"
              title="Undo last 3D placement or wall drag run (Ctrl+Z)"
            >
              Undo
            </button>
            <button
              onClick={() => useInteractiveAssetsStore.getState().clearAll()}
              className="rounded-md bg-slate-700 px-2 py-1 text-[11px] text-rose-300 hover:bg-slate-600"
            >
              Clear
            </button>
          </div>
          <div className="mb-1.5 flex flex-wrap gap-1 font-sans">
            {PHASE_TABS.map((tab) => (
              <button
                key={tab.id}
                onClick={() => useInteractiveAssetsStore.getState().setSelectedPhase(tab.id)}
                className={`rounded px-1.5 py-0.5 text-[10px] ${
                  tab.id === selectedPhase
                    ? 'bg-emerald-300 font-bold text-slate-900'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <div className="mb-1 flex max-h-[120px] flex-wrap gap-1 overflow-y-auto overscroll-contain font-sans">
            {phaseAssets.map((a) => {
              const armed = placingSpecId === a.id;
              return (
                <button
                  key={a.id}
                  onClick={() => selectInteractiveAsset(a.id)}
                  className={`rounded-md px-1.5 py-0.5 text-left text-[10px] transition ${
                    armed
                      ? 'bg-sky-400 font-bold text-slate-900 ring-1 ring-emerald-300'
                      : 'bg-slate-800 text-slate-200 hover:bg-emerald-400/25 hover:text-emerald-200'
                  }`}
                  title={`Click to arm 3D ghost for ${a.name} — walk, aim, click/drag to place`}
                >
                  {armed ? '● ' : '+ '}
                  {a.id}
                  {a.parts.length > 0 ? <span className={`ml-1 ${armed ? 'text-slate-900' : 'text-emerald-400'}`}>★</span> : null}
                </button>
              );
            })}
          </div>
          <div className="mb-1.5 flex items-center gap-1 font-sans text-[10px] text-slate-300">
            <span className="text-slate-400">Angle step:</span>
            {([15, 45, 90] as const).map((deg) => (
              <button
                key={deg}
                onClick={() => useInteractiveAssetsStore.getState().setAngleStepDeg(deg)}
                className={`rounded px-1.5 py-0.5 font-mono ${
                  deg === angleStepDeg
                    ? 'bg-sky-400 font-bold text-slate-900'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
                title={`Snap wall & object rotation to ${deg}° architectural increments`}
              >
                {deg}°
              </button>
            ))}
          </div>
          <div className="font-sans text-[10px] text-slate-400">
            L-click place/drag · R-click cancel drag or delete wall · Scroll cycles similar items · R rotate ({angleStepDeg}°) · Q/Z height · G snap · Esc done
          </div>
        </div>

        </div>

        <div data-testid="lab-panel-footer" className="shrink-0 border-t border-slate-700/80 pt-2">
        <div className="mb-2 flex gap-1 font-sans">
          {CAMERAS.map((c) => (
            <button
              key={c.id}
              onClick={() => useTileLabStore.getState().setCamera(c.id)}
              className={`flex-1 rounded-md px-1 py-1 text-[11px] ${c.id === camera ? 'bg-sky-400 text-slate-900 font-bold' : 'bg-slate-700 text-slate-200 hover:bg-slate-600'}`}
            >
              {c.label}
            </button>
          ))}
        </div>
        <div className="flex gap-1 font-sans">
          <button
            onClick={() => useTileLabStore.getState().setShowGrid(!showGrid)}
            className="flex-1 rounded-md bg-slate-700 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-600"
          >
            Grid: {showGrid ? 'on' : 'off'}
          </button>
          <button
            onClick={() => useTileLabStore.getState().setWallOverlay(!wallOverlay)}
            className={`flex-1 rounded-md px-2 py-1 text-[11px] ${wallOverlay ? 'bg-sky-400 font-bold text-slate-900' : 'bg-slate-700 text-slate-200 hover:bg-slate-600'}`}
          >
            Wall mask: {wallOverlay ? 'on' : 'off'}
          </button>
          <button
            onClick={() => useTileLabStore.getState().setFootprintOverlay(!footprintOverlay)}
            className={`flex-1 rounded-md px-2 py-1 text-[11px] ${footprintOverlay ? 'bg-sky-400 font-bold text-slate-900' : 'bg-slate-700 text-slate-200 hover:bg-slate-600'}`}
          >
            Footprints: {footprintOverlay ? 'on' : 'off'}
          </button>
          <button
            onClick={() => useTileLabStore.getState().setTransitionOverlay(!transitionOverlay)}
            className={`flex-1 rounded-md px-2 py-1 text-[11px] ${transitionOverlay ? 'bg-amber-400 font-bold text-slate-900' : 'bg-slate-700 text-slate-200 hover:bg-slate-600'}`}
          >
            Edges: {transitionOverlay ? 'on' : 'off'}
          </button>
          <button
            onClick={() => {
              useTileLabStore.getState().reset();
              useInteractiveAssetsStore.getState().clearAll();
            }}
            className="flex-1 rounded-md bg-rose-500/90 px-2 py-1 text-[11px] font-bold text-white hover:bg-rose-500"
          >
            Reset lab
          </button>
        </div>
        {/* Ground transition of the targeted square: rows always present (— when none) so the panel never resizes. */}
        <div className="mt-2 border-t border-slate-700/80 pt-1.5">
          <Row k="priority">{groundTr ? `${groundTr.id} (P${groundTr.priority})` : '—'}</Row>
          <Row k="exposed edges">{groundTr ? formatEdgeMask(groundTr.edgeMask) : '—'}</Row>
          <Row k="corners">
            {groundTr ? `out: ${formatCornerMask(groundTr.outerMask)} · in: ${formatCornerMask(groundTr.innerMask)}` : '—'}
          </Row>
          <Row k="tile / trim y">{groundTr ? `${groundTr.tileLiftFt.toFixed(3)} / ${groundTr.trimLiftFt.toFixed(3)} ft` : '—'}</Row>
        </div>
        {wallOverlay && (
          <div className="mt-2 flex flex-wrap gap-x-2 gap-y-0.5 font-sans text-[10px] text-slate-300">
            {(
              [
                ['end', 'end'],
                ['corner', 'corner'],
                ['tee', 'T'],
                ['cross', 'cross'],
                ['single', 'single'],
                ['straight_post', 'straight · post'],
                ['straight', 'straight · rails'],
              ] as const
            ).map(([k, label]) => (
              <span key={k} className="flex items-center gap-1">
                <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: WALL_ROLE_COLORS[k] }} />
                {label}
              </span>
            ))}
            <span className="text-slate-400">· dark bars = mask (neighbours)</span>
          </div>
        )}
        <div className="mt-2 font-sans text-[10px] text-slate-400">
          Rotation {rotation * 90}° · Click place · drag fill · Shift+click line · X remove · R rotate · [ ] switch · − = brush · F tool · ⌫ demolish · Ctrl+Z undo
        </div>
        </div>
      </div>
      )}

      <StructuralCustomizerPanel />

      {/* In-Car / Quick Garage Remote HUD (appears whenever a garage door is in the build) */}
      {hasGarageDoor && (
        <div
          data-hud="true"
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="pointer-events-auto fixed left-4 top-[72px] z-50 flex items-center gap-1.5 rounded-full border border-[#d8ccb6] bg-[#f6efe2]/94 px-3 py-1.5 font-sans text-xs text-[#4a3b2c] shadow-[0_6px_18px_rgba(74,59,44,0.16)] backdrop-blur-md"
        >
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              useInteractiveAssetsStore
                .getState()
                .triggerCarGarageRemote([cameraHandoff.playerPos.x, cameraHandoff.playerPos.z]);
            }}
            className="flex items-center gap-1.5 font-bold hover:text-[#39553d]"
            title="Car Garage Remote Opener (H) — toggles nearest garage door within 36 ft"
          >
            <span>🚗</span>
            <span>Garage Remote</span>
            <span className="rounded bg-[#76967a] px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-white">
              H
            </span>
          </button>
          <span className="text-[#d8ccb6]">|</span>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              useInteractiveAssetsStore
                .getState()
                .setGarageAutoSensorEnabled(!garageAutoSensorEnabled);
            }}
            className={`rounded-full px-2 py-0.5 text-[10px] font-bold transition ${
              garageAutoSensorEnabled
                ? 'bg-[#76967a] text-white'
                : 'bg-[#e6dcc9] text-[#665340] hover:bg-[#dcd0b9]'
            }`}
            title="Auto-open garage doors when driving/approaching within 10 ft"
          >
            10ft Auto: {garageAutoSensorEnabled ? 'ON' : 'OFF'}
          </button>
        </div>
      )}

      {placingSpec && (
        <div
          data-hud="true"
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="pointer-events-auto fixed top-[70px] left-1/2 z-50 flex -translate-x-1/2 flex-col items-center gap-1.5"
        >
          {/* Quick-Scroll Similar Build Family Strip */}
          {placingFamily && placingFamily.specs.length > 1 && (
            <div className="flex max-w-[92vw] items-center gap-1 overflow-x-auto rounded-full border border-[#d8ccb6] bg-[#f6efe2]/92 px-2.5 py-1 font-sans text-[11px] text-[#4a3b2c] shadow-md backdrop-blur-md">
              <span className="mr-1 shrink-0 text-[10px] font-extrabold uppercase tracking-wide text-[#5f7f63]">
                Scroll · {placingFamily.family.label}
              </span>
              {placingFamily.specs.map((item) => {
                const active = item.id === placingSpec.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      useInteractiveAssetsStore.getState().startPlacing(item.id);
                    }}
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold transition ${
                      active
                        ? 'bg-[#76967a] text-white shadow-sm'
                        : 'bg-[#ede3d0] text-[#5b4a39] hover:bg-[#e1d4bc]'
                    }`}
                  >
                    {item.name.replace(/\s*\(\d+.*?\)/, '')}
                  </button>
                );
              })}
            </div>
          )}

          {/* Active Ghost Placement Controls Bar */}
          <div className="flex flex-wrap items-center justify-center gap-2 rounded-full border border-[#d8ccb6] bg-[#f6efe2]/94 px-4 py-1.5 font-sans text-xs text-[#4a3b2c] shadow-[0_8px_24px_rgba(74,59,44,0.18)] backdrop-blur-md">
            <span className="h-2.5 w-2.5 rounded-full bg-[#76967a]" />
            <span className="font-extrabold">{placingSpec.name}</span>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                useInteractiveAssetsStore.getState().rotatePlacement(1);
              }}
              className="rounded-lg bg-[#e8decb] px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#4a3b2c] hover:bg-[#ddd0b8]"
              title={`Press R (or click) to rotate by ${angleStepDeg}°`}
            >
              R · {placementAngleDeg}°
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                useInteractiveAssetsStore.getState().rotatePlacement(1, 90);
              }}
              className="rounded-lg bg-[#e8decb] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#7d5a2b] hover:bg-[#ddd0b8]"
              title="Quick 90° corner turn"
            >
              +90°
            </button>
            {ghostReadout?.dragging ? (
              <span className="rounded-lg bg-[#76967a] px-2 py-0.5 font-mono text-[11px] font-extrabold text-white">
                {ghostReadout.dragLengthFt} ft · {ghostReadout.dragCount} seg
              </span>
            ) : ghostReadout?.problem ? (
              <span data-testid="ghost-problem" className="rounded-lg bg-[#f8dcd6] px-2 py-0.5 text-[11px] font-bold text-[#9a2f20]">
                {ghostReadout.problem}
              </span>
            ) : ghostReadout?.snapped && ghostReadout.snapLabel ? (
              <span className="rounded-lg bg-[#e6efe7] px-2 py-0.5 text-[11px] font-bold text-[#46694b]">
                {ghostReadout.snapLabel}
              </span>
            ) : (
              <span className="text-[11px] font-semibold text-[#7d6b57]">
                {snapEnabled ? 'Grid / Free' : 'Free'}
                {placingElevationFt !== 0 ? ` · ${placingElevationFt > 0 ? '+' : ''}${placingElevationFt} ft` : ''}
              </span>
            )}
            <span className="hidden md:inline text-[11px] text-[#8a7661]">
              · L-click build · R-click cancel/delete · Scroll similar
            </span>
            <button
              type="button"
              onClick={() => useInteractiveAssetsStore.getState().cancelPlacing()}
              className="ml-1 rounded-full bg-[#76967a] px-2.5 py-0.5 text-[11px] font-bold text-white hover:bg-[#648468]"
            >
              Done (Esc)
            </button>
          </div>
        </div>
      )}

      {activePrompt && (
        <button
          type="button"
          data-hud="true"
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            // Same as pressing E: a vehicle is entered and a workbench opened, not toggled like a drawer.
            const ia = useInteractiveAssetsStore.getState();
            if (activePrompt.nodeName === '__drive__') ia.startEnterVehicle(activePrompt.uid);
            else if (activePrompt.nodeName === '__customize__') ia.selectAssetForCustomize(activePrompt.uid);
            else ia.togglePart(activePrompt.uid, activePrompt.nodeName, activePrompt.label);
          }}
          className={`pointer-events-auto fixed left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full border border-[#d8ccb6] bg-[#fcf7ee]/96 px-4 py-2 font-sans text-xs font-bold text-[#4a3b2c] shadow-[0_8px_24px_rgba(74,59,44,0.2)] backdrop-blur-md transition hover:bg-white ${
            dockOpen ? 'bottom-[190px]' : 'bottom-16'
          }`}
        >
          <span className="rounded-md bg-[#76967a] px-1.5 py-0.5 font-mono text-[11px] font-extrabold text-white">
            E
          </span>
          <span>{activePrompt.label}</span>
          <span className="text-[11px] font-semibold text-[#7d6b57]">· {activePrompt.assetName}</span>
        </button>
      )}

      {(toast || actionToastText) && (
        <div className="pointer-events-none fixed left-1/2 top-4 z-50 -translate-x-1/2 rounded-full border border-[#d8ccb6] bg-[#fcf7ee]/95 px-4 py-1.5 font-sans text-xs font-extrabold text-[#4a3b2c] shadow-lg backdrop-blur-md">
          {actionToastText ?? toast}
        </div>
      )}
    </>
  );
};
