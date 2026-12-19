import React, { useMemo, useState } from 'react';
import { useGameStore } from '../../store/useGameStore';
import {
  isGridTool,
  rerunAutoFlooring,
  setAutoEnabled,
  setAutoOverride,
  setAutoRule,
  setResolution,
  snapAllToGrid,
  useGridEditStore,
} from '../../store/useGridEditStore';
import { resolveRenderGrid } from '../../engine/flooringAutoRules';
import { auditBlueprint } from '../../engine/gridCompliance';
import { AUTO_FLOOR_RULES, FLOORING_CATALOG, FLOORING_ORDER } from '../../data/flooringCatalog';
import type { FlooringId } from '../../types/houseGrid';

const pill = (on: boolean) =>
  `flex-1 rounded-lg px-2 py-1 text-xs font-semibold transition ${
    on ? 'bg-slate-800 text-white shadow' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
  }`;

export const GridEditPanel: React.FC = () => {
  const activeTool = useGameStore((s) => s.activeTool) as string;
  const blueprint = useGameStore((s) => s.blueprint);
  // Individual selectors so hover changes don't re-render the panel.
  const floorPaint = useGridEditStore((s) => s.floorPaint);
  const slabKind = useGridEditStore((s) => s.slabKind);
  const eraseLayer = useGridEditStore((s) => s.eraseLayer);
  const anchor = useGridEditStore((s) => s.anchor);
  const setFloorPaint = useGridEditStore((s) => s.setFloorPaint);
  const setSlabKind = useGridEditStore((s) => s.setSlabKind);
  const setEraseLayer = useGridEditStore((s) => s.setEraseLayer);
  const [showAudit, setShowAudit] = useState(false);

  const grid = useMemo(() => resolveRenderGrid(blueprint), [blueprint]);
  const audit = useMemo(() => auditBlueprint(blueprint), [blueprint]);
  const ruleCounts = useMemo(() => {
    const m: Record<string, number> = {};
    let manual = 0;
    for (const c of Object.values(grid.floor)) {
      if (c.source === 'manual') manual++;
      else if (c.ruleId) m[c.ruleId] = (m[c.ruleId] ?? 0) + 1;
    }
    return { m, manual };
  }, [grid]);

  if (!isGridTool(activeTool)) return null;

  const auto = grid.auto;
  const offGrid = audit.filter((r) => r.status !== 'ok');
  const slabCount = Object.keys(grid.slab).length;
  const sqft = slabCount * grid.resolutionFt * grid.resolutionFt;

  return (
    <div className="pointer-events-auto fixed bottom-28 right-4 z-40 w-80 rounded-2xl border border-white/60 bg-white/92 p-3 text-slate-800 shadow-xl backdrop-blur">
      <div className="mb-2 flex items-center justify-between">
        <div>
          <div className="text-sm font-bold">Grid Squares</div>
          <div className="text-[11px] text-slate-500">
            {slabCount} squares · {sqft} sq ft
          </div>
        </div>
        <div className="flex w-28 gap-1">
          <button className={pill(grid.resolutionFt === 1)} onClick={() => setResolution(1)}>1′</button>
          <button className={pill(grid.resolutionFt === 0.5)} onClick={() => setResolution(0.5)}>½′</button>
        </div>
      </div>

      {activeTool === 'slab' && (
        <div className="mb-2 flex gap-1">
          <button className={pill(slabKind === 'slab')} onClick={() => setSlabKind('slab')}>Slab</button>
          <button className={pill(slabKind === 'porch')} onClick={() => setSlabKind('porch')}>Porch (lower)</button>
        </div>
      )}

      {activeTool === 'griderase' && (
        <div className="mb-2 flex gap-1">
          <button className={pill(eraseLayer === 'floor')} onClick={() => setEraseLayer('floor')}>Flooring only</button>
          <button className={pill(eraseLayer === 'slab')} onClick={() => setEraseLayer('slab')}>Concrete + floor</button>
        </div>
      )}

      {activeTool === 'floor' && (
        <div className="mb-2 grid grid-cols-5 gap-1">
          <button
            title="Hand squares back to the auto rules"
            onClick={() => setFloorPaint('auto')}
            className={`rounded-lg border p-1 text-[10px] font-semibold ${floorPaint === 'auto' ? 'border-slate-800 bg-slate-800 text-white' : 'border-slate-200 bg-slate-50'}`}
          >
            ✨<br />Auto
          </button>
          {FLOORING_ORDER.map((id) => {
            const f = FLOORING_CATALOG[id];
            return (
              <button
                key={id}
                title={`${f.name} · ${f.starsPerSqFt}⭐/sq ft${f.wetSafe ? ' · wet-safe' : ''}${f.outdoorSafe ? ' · outdoor' : ''}`}
                onClick={() => setFloorPaint(id)}
                className={`rounded-lg border p-1 ${floorPaint === id ? 'border-slate-800 ring-2 ring-slate-800' : 'border-slate-200'}`}
              >
                <div className="h-6 w-full rounded" style={{ background: `linear-gradient(135deg, ${f.color}, ${f.accent})` }} />
                <div className="mt-0.5 truncate text-[9px] leading-tight">{f.name.split(' ')[0]}</div>
              </button>
            );
          })}
        </div>
      )}

      <div className="mb-2 rounded-lg bg-slate-50 px-2 py-1.5 text-[11px] text-slate-600">
        {anchor ? 'Click the opposite corner · Right-click or Esc to cancel' : 'Click one corner, then the opposite corner · Shift+click for one square'}
      </div>

      <div className="rounded-xl border border-slate-200 p-2">
        <div className="mb-1 flex items-center justify-between">
          <span className="text-xs font-bold">Auto flooring rules</span>
          <label className="flex items-center gap-1 text-[11px]">
            <input type="checkbox" checked={auto.enabled} onChange={(e) => setAutoEnabled(e.target.checked)} />
            On
          </label>
        </div>
        <div className="space-y-1">
          {AUTO_FLOOR_RULES.map((rule) => {
            const enabled = !auto.disabledRuleIds.includes(rule.id);
            const current = (auto.overrides[rule.id] ?? rule.defaultFlooring) as FlooringId;
            return (
              <div key={rule.id} className={`flex items-center gap-1.5 text-[11px] ${auto.enabled ? '' : 'opacity-50'}`} title={rule.description}>
                <input type="checkbox" checked={enabled} onChange={(e) => setAutoRule(rule.id, e.target.checked)} />
                <span className="flex-1 truncate">{rule.label.replace(/ \(off by default\)/, '')}</span>
                <select
                  className="max-w-[92px] rounded border border-slate-200 bg-white px-1 py-0.5 text-[10px]"
                  value={current}
                  onChange={(e) =>
                    setAutoOverride(rule.id, e.target.value === rule.defaultFlooring ? null : (e.target.value as FlooringId))
                  }
                >
                  {FLOORING_ORDER.map((id) => (
                    <option key={id} value={id}>{FLOORING_CATALOG[id].name}</option>
                  ))}
                </select>
                <span className="w-7 text-right tabular-nums text-slate-400">{ruleCounts.m[rule.id] ?? 0}</span>
              </div>
            );
          })}
        </div>
        <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-500">
          <span>{ruleCounts.manual} squares placed by hand (never overwritten)</span>
          <button className="font-semibold text-slate-700 underline" onClick={rerunAutoFlooring}>Re-run</button>
        </div>
      </div>

      <div className="mt-2 flex gap-1">
        <button className="flex-1 rounded-lg bg-emerald-600 px-2 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700" onClick={snapAllToGrid}>
          Snap everything to ½′
        </button>
        <button className="rounded-lg bg-slate-100 px-2 py-1.5 text-xs font-semibold hover:bg-slate-200" onClick={() => setShowAudit((v) => !v)}>
          Audit {offGrid.length ? `(${offGrid.length})` : '✓'}
        </button>
      </div>

      {showAudit && (
        <div className="mt-2 max-h-48 space-y-1 overflow-y-auto text-[10px]">
          {audit.map((r) => (
            <div key={`${r.category}-${r.id}`} className="flex gap-1.5">
              <span className={r.status === 'ok' ? 'text-emerald-600' : r.status === 'off-grid' ? 'text-amber-600' : 'text-rose-600'}>
                {r.status === 'ok' ? '●' : r.status === 'off-grid' ? '◐' : '○'}
              </span>
              <span className="w-16 shrink-0 font-semibold capitalize">{r.category}</span>
              <span className="flex-1 text-slate-600">{r.label} — {r.detail}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
