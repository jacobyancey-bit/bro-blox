import React, { useEffect, useRef, useState } from 'react';
import { useHudStore } from '../../store/useHudStore';
import { Download, FlaskConical, RotateCcw, Upload, X } from 'lucide-react';
import { buildTestSaveFixtures, TestSaveSnapshot } from '../../testing/testSaveFixtures';
import {
  applyTestSaveSnapshot,
  exportCurrentSaveSnapshot,
  getTestSaveStatus,
  parseTestSaveJson,
  restoreRealSave,
} from '../../testing/testSaveManager';
import { ACTIVE_WORLD_SQUARE, IS_SQUARE_MODE, SQUARE_STREAM_ACTIVE } from '../../world/worldSquare';
import { exportWorldSquareData } from '../../world/squares';
import { useWorldTileStore } from '../../store/useWorldTileStore';
import { useSquareStreamStore } from '../../store/useSquareStreamStore';
import { isAuthoredSquare, squareBadgeText } from '../../world/squareStream';

/**
 * Unobtrusive QA / Dev Test Save Switcher.
 * - Completely hidden during normal play (zero HUD clutter).
 * - Toggle anytime with Ctrl+Shift+T.
 * - When a test save is active, displays a compact bottom-left badge with 1-click Restore.
 */
export const TestSaveDrawer: React.FC = () => {
  const [open, setOpen] = useState(false);
  const hudAll = useHudStore((st) => st.allPanels);
  // Phase 7: the square the avatar is in (stream mode), for the HUD badge and Export square.
  const streamCenter = useSquareStreamStore((s) => s.center);
  const [status, setStatus] = useState(() => getTestSaveStatus());
  const [feedback, setFeedback] = useState<string | null>(null);
  const [exportName, setExportName] = useState('custom-qa-save');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fixtures = React.useMemo(() => buildTestSaveFixtures(), []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && (e.key === 'T' || e.key === 't')) {
        e.preventDefault();
        setStatus(getTestSaveStatus());
        setOpen((prev) => !prev);
      } else if (e.key === 'Escape' && open) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const handleLoadFixture = (fixture: TestSaveSnapshot) => {
    const res = applyTestSaveSnapshot(fixture);
    if (res.ok) {
      window.location.reload();
    } else {
      setFeedback(res.message);
    }
  };

  const handleRestore = () => {
    const res = restoreRealSave();
    if (res.ok) {
      window.location.reload();
    } else {
      setFeedback(res.message);
    }
  };

  const handleExport = () => {
    const cleanId = exportName.trim().toLowerCase().replace(/[^a-z0-9-_]+/g, '-') || 'custom-qa-save';
    const snap = exportCurrentSaveSnapshot(
      cleanId,
      exportName.trim() || 'Custom QA Save',
      `Exported from Hearth & Beam on ${new Date().toLocaleDateString()}.`
    );
    const blob = new Blob([JSON.stringify(snap, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${cleanId}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setFeedback(`Downloaded ${cleanId}.json — drop it in public/test-saves/ to load via ?testSave=/test-saves/${cleanId}.json`);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseTestSaveJson(text);
      if (!parsed.ok) {
        setFeedback(parsed.error);
        return;
      }
      const res = applyTestSaveSnapshot(parsed.snapshot);
      if (res.ok) {
        window.location.reload();
      } else {
        setFeedback(res.message);
      }
    } catch (err) {
      setFeedback(`Import failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      e.target.value = '';
    }
  };

  const handleExportSquare = () => {
    const coord = SQUARE_STREAM_ACTIVE ? streamCenter : ACTIVE_WORLD_SQUARE ?? { sx: 0, sz: 0 };
    const data = exportWorldSquareData(coord, useWorldTileStore.getState().world);
    const filename = `sq_${coord.sx}_${coord.sz}.json`;
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    setFeedback(
      `Exported ${filename} (${data.tiles.ground.length} ground chunk(s), ${data.tiles.objects.length} tile objects, ${data.props.length} props, ${data.edges.length} edges)`
    );
  };

  // Hidden completely during normal play unless opened via Ctrl+Shift+T, a test save is active, or ?square= is active
  if (!open && !status.activeTestSave && !IS_SQUARE_MODE) return null;

  return (
    <>
      {/* Square / stream dev pill when ?square= is active. Contextual HUD: the Export/Reset dev buttons show only with
          All panels on; the stream badge stays (square-stream QA reads it). */}
      {IS_SQUARE_MODE && !open && (hudAll || SQUARE_STREAM_ACTIVE) && (
        <div
          data-hud="true"
          data-square-export-bar="true"
          className="fixed top-16 right-3 z-40 flex items-center gap-2 bg-[#fffaf2]/95 text-[#3c2f2f] border border-[#d6c2a8] rounded-xl px-2.5 py-1.5 shadow-md text-xs font-semibold backdrop-blur-sm"
        >
          {SQUARE_STREAM_ACTIVE ? (
            <span
              data-square-badge="true"
              data-authored={isAuthoredSquare(streamCenter) ? 'true' : 'false'}
              title="Stream 3×3 (radius 1): the square you are in"
              className={`text-[11px] font-bold rounded-md px-1.5 py-0.5 ${
                isAuthoredSquare(streamCenter) ? 'text-[#6b5344]' : 'bg-amber-100 text-amber-800 border border-amber-300'
              }`}
            >
              {squareBadgeText(streamCenter)}
            </span>
          ) : (
            <span className="text-[11px] font-bold text-[#6b5344]">
              {`Square (${ACTIVE_WORLD_SQUARE?.sx ?? 0},${ACTIVE_WORLD_SQUARE?.sz ?? 0})`}
            </span>
          )}
          {hudAll && (<>
          <button
            type="button"
            onClick={handleExportSquare}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#5c7c66] hover:bg-[#4c6955] text-white text-[11px] font-bold cursor-pointer"
          >
            <Download className="w-3 h-3" />
            Export square
          </button>
          <button
            type="button"
            title="Clear saved square edits and reload cleanly from baseline"
            onClick={() => useWorldTileStore.getState().resetToBaseline()}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#efe3d2] hover:bg-[#e3d2bc] text-[#4a3728] text-[11px] font-bold cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            Reset to baseline
          </button>
          </>)}
        </div>
      )}
      {/* Active Test Save Banner Pill (always visible while in a test fixture so real save is never forgotten) */}
      {status.activeTestSave && !open && (
        <div
          data-hud="true"
          className="fixed bottom-3 left-3 z-50 flex items-center gap-2 bg-amber-950/92 text-amber-100 border border-amber-400/70 rounded-2xl px-3 py-1.5 shadow-xl text-xs font-bold backdrop-blur-sm"
        >
          <FlaskConical className="w-3.5 h-3.5 text-amber-300 shrink-0" />
          <span className="max-w-[200px] truncate" title={status.activeTestSave.label}>
            Test Save: {status.activeTestSave.id}
          </span>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="px-2 py-0.5 rounded-lg bg-amber-800 hover:bg-amber-700 text-amber-50 text-[11px] font-extrabold cursor-pointer"
          >
            Switch
          </button>
          {status.hasRealSaveBackup && (
            <button
              type="button"
              onClick={handleRestore}
              className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-extrabold cursor-pointer"
              title="Restore your real save and clear the test backup"
            >
              <RotateCcw className="w-3 h-3" />
              Restore Real Save
            </button>
          )}
        </div>
      )}

      {/* Full QA Test Save Switcher Modal (Ctrl+Shift+T) */}
      {open && (
        <div
          data-hud="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div className="bg-[#fffaf2] border-2 border-[#e5d5c0] rounded-3xl shadow-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#e9dcc9] bg-[#f8efe2]">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-amber-600 text-white flex items-center justify-center">
                  <FlaskConical className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-display font-bold text-base text-[#3c2f2f]">
                    QA Test Save Fixtures
                  </h2>
                  <p className="text-[11px] font-semibold text-[#7a6352]">
                    Jump straight to any game phase or feature. Your real save is backed up automatically! (Shortcut: Ctrl+Shift+T)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-2 rounded-xl hover:bg-[#e8d8c3] text-[#5c4838] cursor-pointer"
                title="Close (Esc)"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 overflow-y-auto space-y-4">
              {/* Backup & Restore Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 bg-[#f4eadc] border border-[#e5d5c0] rounded-2xl px-3.5 py-2.5">
                <div className="text-xs font-bold text-[#4a3728]">
                  {status.activeTestSave ? (
                    <>
                      Active Fixture:{' '}
                      <span className="text-amber-800 font-black">{status.activeTestSave.id}</span>
                      {status.hasRealSaveBackup && (
                        <span className="ml-2 text-emerald-700 font-semibold">
                          (Real save safely backed up)
                        </span>
                      )}
                    </>
                  ) : (
                    <span>Currently on your real save. Loading any fixture backs it up first.</span>
                  )}
                </div>
                {status.hasRealSaveBackup && (
                  <button
                    type="button"
                    onClick={handleRestore}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer shadow-xs"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Restore Real Save
                  </button>
                )}
              </div>

              {feedback && (
                <div className="text-xs font-bold text-amber-900 bg-amber-100 border border-amber-300 rounded-xl px-3 py-2">
                  {feedback}
                </div>
              )}

              {/* Built-in Fixtures Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {fixtures.map((f) => {
                  const isActive = status.activeTestSave?.id === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => handleLoadFixture(f)}
                      className={`text-left p-3 rounded-2xl border transition cursor-pointer ${
                        isActive
                          ? 'bg-amber-50 border-amber-500 shadow-sm'
                          : 'bg-white border-[#e8d9c5] hover:border-amber-400 hover:bg-[#fffdf9]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-xs font-black text-[#3c2f2f]">{f.label}</span>
                        <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-[#f2e8da] text-[#6e5645] shrink-0">
                          {f.category}
                        </span>
                      </div>
                      <p className="text-[11px] font-medium text-[#6e5645] leading-snug">
                        {f.description}
                      </p>
                      <div className="mt-1.5 text-[10px] font-mono text-[#9a816e]">
                        ?testSave={f.id}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Export / Import Custom JSON Test Saves */}
              <div className="bg-white border border-[#e8d9c5] rounded-2xl p-3.5 space-y-2.5">
                <div className="text-xs font-extrabold text-[#5c4838] uppercase tracking-wide">
                  Record or Import Custom JSON Test Saves
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={exportName}
                    onChange={(e) => setExportName(e.target.value)}
                    placeholder="fixture-name"
                    className="flex-1 min-w-[160px] bg-[#fffaf2] border border-[#e5d5c0] rounded-xl px-3 py-1.5 text-xs font-bold text-[#3c2f2f]"
                  />
                  <button
                    type="button"
                    onClick={handleExport}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#5c7c66] hover:bg-[#4a6753] text-white text-xs font-extrabold cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export Current Save (.json)
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#8a5a83] hover:bg-[#71456b] text-white text-xs font-extrabold cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Import .json
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/json,.json"
                    onChange={handleImportFile}
                    className="hidden"
                  />
                </div>
                <p className="text-[11px] font-medium text-[#7a6352]">
                  Drop exported <code>.json</code> files into <code>public/test-saves/</code> and load them anytime via{' '}
                  <code>?testSave=/test-saves/&lt;name&gt;.json</code> or <code>window.__hbTest.loadFile(&apos;&lt;name&gt;&apos;)</code>.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
