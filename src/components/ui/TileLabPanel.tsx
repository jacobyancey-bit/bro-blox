/**
 * Tile Lab overlay (`?tile-lab`): top-right debug readout for the targeted tile, plus the lab controls
 * (approval step, asset, grid, camera, reset). Polls at 10 Hz; it never drives the scene per frame.
 */
import React, { useEffect, useState } from 'react';
import { WALL_E, WALL_N, WALL_S, WALL_W, type PlaceCheck, type TileData } from '../../types/worldTiles';
import { useWorldTileStore } from '../../store/useWorldTileStore';
import { useTileLabStore, type LabCameraMode } from '../../store/useTileLabStore';
import { useGameStore } from '../../store/useGameStore';
import { BLOCK_REASON_TEXT, currentPlayerCircle, tileAim } from '../../store/worldTileAim';
import { cameraHandoff } from '../../engine/cameraHandoff';
import { LAB_STEPS, toLabTile, type LabStep } from '../../engine/tileLab';
import { visualSpecOf } from '../../engine/worldTiles/tileVisualSpecs';
import { CURSOR_REACH_OPTIONS_FT } from '../../engine/worldTiles/pointerAim';
import { setLabAim, setLabView } from '../canvas/TileLabScene';

interface Readout {
  tile: TileData | null;
  center: [number, number] | null;
  check: PlaceCheck | null;
  player: { x: number; y: number; z: number; ix: number; iz: number };
  aimKind: string | null;
  point: { x: number; z: number } | null;
  distance: number | null;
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

const STEP_IDS: LabStep[] = [1, 2, 3, 4, 5, 6];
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
  const camera = useTileLabStore((s) => s.camera);
  const palette = useWorldTileStore((s) => s.palette);
  const assetId = useWorldTileStore((s) => s.assetId);
  const rotation = useWorldTileStore((s) => s.rotation);
  const registry = useWorldTileStore((s) => s.world.registry);
  const toast = useGameStore((s) => s.toastMessage);
  const gameMode = useGameStore((s) => s.mode);
  const aimSource = useWorldTileStore((s) => s.aimSource);
  const reachFt = useWorldTileStore((s) => s.reachFt);
  const view = gameMode === 'architect' ? 'architect' : 'avatar';

  const name = (num: number) => (num ? `${registry.byNumber(num)?.id ?? '?'} (#${num})` : '—');
  const t = r.tile;
  const aimLab = t ? toLabTile(t.ix, t.iz) : null;
  const playerLab = toLabTile(r.player.ix, r.player.iz);

  return (
    <>
      <div
        data-hud="true"
        className="pointer-events-auto fixed right-3 top-3 z-50 max-h-[calc(100vh-24px)] w-[290px] overflow-y-auto rounded-xl bg-slate-900/85 p-3 font-mono text-[11px] leading-[1.45] text-slate-100 shadow-xl backdrop-blur"
      >
        <div className="mb-2 flex items-baseline justify-between font-sans">
          <span className="text-[13px] font-extrabold">Tile Lab</span>
          <span className="text-[10px] text-slate-400">1 ft tiles · 32 × 32 ft chunk</span>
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
          <Row k="aim">{r.aimKind ?? '—'}</Row>
          {r.point && <Row k="cursor ft">{`${f2(r.point.x)}, ${f2(r.point.z)}`}</Row>}
          {r.distance !== null && (
            <Row k="distance">
              <span className={r.distance <= reachFt ? 'text-emerald-400' : 'text-rose-400'}>{`${f2(r.distance)} / ${reachFt} ft`}</span>
            </Row>
          )}
        </div>

        <div className="mb-1 font-sans text-[10px] font-bold uppercase tracking-wide text-amber-300">Targeted tile</div>
        {t && r.center ? (
          <div className="mb-2">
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
            {r.check && !r.check.ok && <div className="text-right font-sans text-[10px] text-rose-300">{BLOCK_REASON_TEXT[r.check.reason]}</div>}
          </div>
        ) : (
          <div className="mb-2 text-slate-400">No square targeted (off the lab, or the cursor is off the floor)</div>
        )}

        <div className="mb-1 font-sans text-[10px] font-bold uppercase tracking-wide text-sky-300">Player</div>
        <div className="mb-3">
          <Row k="position ft">{`${f2(r.player.x)}, ${f2(r.player.y)}, ${f2(r.player.z)}`}</Row>
          <Row k="lab tile">{`(${playerLab.lx}, ${playerLab.lz})`}</Row>
          <Row k="radius">0.85 ft</Row>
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

        <div className="mb-3 flex flex-wrap gap-1 font-sans">
          {palette.map((id) => (
            <button
              key={id}
              onClick={() => useWorldTileStore.getState().selectAsset(id)}
              className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] ${id === assetId ? 'bg-amber-400 text-slate-900 font-bold' : 'bg-slate-700 text-slate-200 hover:bg-slate-600'}`}
            >
              <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: visualSpecOf(id).swatch }} />
              {id}
            </button>
          ))}
        </div>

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
            onClick={() => useTileLabStore.getState().reset()}
            className="flex-1 rounded-md bg-rose-500/90 px-2 py-1 text-[11px] font-bold text-white hover:bg-rose-500"
          >
            Reset lab
          </button>
        </div>
        <div className="mt-2 font-sans text-[10px] text-slate-400">
          Rotation {rotation * 90}° · Click place · Shift+click line · X remove · R rotate · [ ] switch · Ctrl+Z undo
        </div>
      </div>

      {toast && (
        <div className="pointer-events-none fixed left-1/2 top-4 z-50 -translate-x-1/2 rounded-full bg-slate-900/85 px-4 py-1.5 font-sans text-xs font-bold text-white">
          {toast}
        </div>
      )}
    </>
  );
};
