import React, { useEffect, useMemo, useState } from 'react';
import {
  BUILD_CATALOG_CATEGORIES,
  resolveSubcategorySpecs,
  searchBuildCatalog,
  type BuildCatalogCategory,
  type BuildCatalogSubcategory,
} from '../../data/assets/buildCatalogMenu';
import type { InteractiveAssetSpec } from '../../data/assets/types';
import { useInteractiveAssetsStore } from '../../store/useInteractiveAssetsStore';
import { useWorldTileStore } from '../../store/useWorldTileStore';
import { LAB_CENTER_FT, LAB_GROUND_Y } from '../../engine/tileLab';
import { getPlacementRole, isLinearDragSpec } from '../../engine/interactiveSnap';
import { visualSpecOf } from '../../engine/worldTiles/tileVisualSpecs';

const ROLE_BADGE: Record<string, { label: string; color: string }> = {
  wall_linear: { label: 'Wall / Snap', color: 'text-amber-300 bg-amber-400/15' },
  beam_vertical: { label: 'Wall Layer', color: 'text-purple-300 bg-purple-400/15' },
  beam_horizontal: { label: 'Header Beam', color: 'text-amber-200 bg-amber-400/15' },
  wall_trim: { label: 'Wall Mount', color: 'text-purple-300 bg-purple-400/15' },
  floor_tile: { label: 'Floor Grid', color: 'text-emerald-300 bg-emerald-400/15' },
  surface_prop: { label: 'Tabletop', color: 'text-sky-300 bg-sky-400/15' },
  floor_object: { label: 'Floor', color: 'text-slate-300 bg-slate-700/60' },
};

/**
 * Sims-style bottom-docked Build & Buy Catalog Drawer.
 * Hovering over top categories or subcategories immediately reveals their items
 * (Walls, Roofs, Floors, Tubs, Vanities, Fences, Counters, etc.) for rapid building.
 */
export const SimsBuildMenu: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [activeCatId, setActiveCatId] = useState<string>(BUILD_CATALOG_CATEGORIES[0].id);
  const [activeSubId, setActiveSubId] = useState<string>(
    BUILD_CATALOG_CATEGORIES[0].subcategories[0].id
  );
  const [hoveredSpec, setHoveredSpec] = useState<InteractiveAssetSpec | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const placingSpecId = useInteractiveAssetsStore((s) => s.placingSpecId);
  const snapEnabled = useInteractiveAssetsStore((s) => s.snapEnabled);
  const angleStepDeg = useInteractiveAssetsStore((s) => s.angleStepDeg);
  const placementAngleDeg = useInteractiveAssetsStore((s) => s.placementAngleDeg);
  const undoCount = useInteractiveAssetsStore((s) => s.undoStack.length);
  const tileBuildActive = useWorldTileStore((s) => s.active);
  const tileAssetId = useWorldTileStore((s) => s.assetId);

  // Toggle Build Catalog with [M] key
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'KeyM' && !e.repeat) {
        setOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const activeCategory: BuildCatalogCategory =
    BUILD_CATALOG_CATEGORIES.find((c) => c.id === activeCatId) ?? BUILD_CATALOG_CATEGORIES[0];

  const activeSubcategory: BuildCatalogSubcategory =
    activeCategory.subcategories.find((s) => s.id === activeSubId) ??
    activeCategory.subcategories[0];

  const searchResults = useMemo(() => searchBuildCatalog(searchQuery), [searchQuery]);
  const visibleSpecs = useMemo(
    () => (searchQuery.trim() ? searchResults : resolveSubcategorySpecs(activeSubcategory)),
    [searchQuery, searchResults, activeSubcategory]
  );
  const visibleTiles = searchQuery.trim() ? [] : activeSubcategory.tileIds ?? [];

  const selectCategory = (cat: BuildCatalogCategory) => {
    setSearchQuery('');
    setActiveCatId(cat.id);
    setActiveSubId(cat.subcategories[0].id);
  };

  const armAsset = (spec: InteractiveAssetSpec, e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    const st = useInteractiveAssetsStore.getState();
    if (st.placingSpecId === spec.id) {
      st.cancelPlacing();
    } else {
      st.startPlacing(spec.id);
    }
  };

  const armTile = (tileId: string, e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    useInteractiveAssetsStore.getState().cancelPlacing();
    const st = useWorldTileStore.getState();
    st.selectAsset(tileId);
    if (!st.active) st.setActive(true);
  };

  // Collapsed floating pill in bottom-left (next to Customize Avatar)
  if (!open) {
    return (
      <div
        data-hud="true"
        onPointerDown={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        className="pointer-events-auto fixed bottom-3 left-44 z-50 flex items-center gap-1.5 font-sans"
      >
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            setOpen(true);
          }}
          className="flex items-center gap-2 rounded-full border border-amber-300/60 bg-slate-900/90 px-3.5 py-2 text-xs font-bold text-white shadow-xl backdrop-blur transition hover:bg-slate-800"
          title="Open Sims-style Build & Buy Catalog (M)"
        >
          <span>🏛️</span>
          <span>Build Catalog</span>
          <span className="rounded bg-amber-400 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-slate-900">
            M
          </span>
        </button>
      </div>
    );
  }

  return (
    <div
      data-hud="true"
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      className="pointer-events-auto fixed bottom-3 left-3 right-[312px] z-50 flex max-w-[920px] flex-col overflow-hidden rounded-2xl border border-slate-700/90 bg-slate-950/92 font-sans text-slate-100 shadow-2xl backdrop-blur-md"
    >
      {/* 1. Top Row: Sims Category Tabs + Search + Quick Tools */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/90 px-3 py-2">
        <div className="flex flex-wrap items-center gap-1">
          {BUILD_CATALOG_CATEGORIES.map((cat) => {
            const active = !searchQuery.trim() && cat.id === activeCategory.id;
            return (
              <button
                key={cat.id}
                type="button"
                onMouseEnter={() => selectCategory(cat)}
                onClick={(e) => {
                  e.currentTarget.blur();
                  selectCategory(cat);
                }}
                className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                  active
                    ? 'bg-amber-400 text-slate-950 shadow'
                    : 'bg-slate-800/80 text-slate-200 hover:bg-slate-700'
                }`}
              >
                <span>{cat.icon}</span>
                <span>{cat.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search tub, wall, fence..."
            className="w-36 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-100 placeholder-slate-500 outline-none focus:border-sky-400"
          />
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              useInteractiveAssetsStore.getState().setSnapEnabled(!snapEnabled);
            }}
            className={`rounded-lg px-2 py-1 text-[11px] font-bold ${
              snapEnabled ? 'bg-sky-400 text-slate-950' : 'bg-slate-800 text-slate-300'
            }`}
            title="Toggle magnetic visual snap points (G)"
          >
            Snap
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              useInteractiveAssetsStore.getState().rotatePlacement(1);
            }}
            className="rounded-lg bg-slate-800 px-2 py-1 font-mono text-[11px] text-sky-300 hover:bg-slate-700"
            title={`Rotate ghost by ${angleStepDeg}° (R)`}
          >
            {placementAngleDeg}°
          </button>
          <button
            type="button"
            disabled={undoCount === 0}
            onClick={(e) => {
              e.currentTarget.blur();
              useInteractiveAssetsStore.getState().undoLastPlacement();
            }}
            className="rounded-lg bg-slate-800 px-2 py-1 text-[11px] font-semibold text-amber-300 hover:bg-slate-700 disabled:opacity-35"
            title="Undo last 3D placement (Ctrl+Z)"
          >
            Undo
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              useInteractiveAssetsStore
                .getState()
                .loadShowroom(LAB_CENTER_FT.x, LAB_GROUND_Y, LAB_CENTER_FT.z);
            }}
            className="rounded-lg bg-emerald-400/90 px-2 py-1 text-[11px] font-bold text-slate-950 hover:bg-emerald-300"
            title="Load full 7-phase enterable interactive cottage showroom"
          >
            Showroom
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              setOpen(false);
            }}
            className="rounded-lg bg-slate-800 px-2 py-1 text-[11px] font-bold text-slate-300 hover:bg-slate-700 hover:text-white"
            title="Hide Build Catalog (M)"
          >
            ✕
          </button>
        </div>
      </div>

      {/* 2. Submenu Row: Hover over any subcategory to instantly preview its items */}
      {!searchQuery.trim() && (
        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-800/80 bg-slate-900/50 px-3 py-1.5">
          <span className="mr-1 shrink-0 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Hover Submenu:
          </span>
          {activeCategory.subcategories.map((sub) => {
            const active = sub.id === activeSubcategory.id;
            const count = resolveSubcategorySpecs(sub).length + (sub.tileIds?.length ?? 0);
            return (
              <button
                key={sub.id}
                type="button"
                onMouseEnter={() => setActiveSubId(sub.id)}
                onClick={(e) => {
                  e.currentTarget.blur();
                  setActiveSubId(sub.id);
                }}
                className={`flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                  active
                    ? 'bg-sky-400 text-slate-950 shadow'
                    : 'bg-slate-800/90 text-slate-300 hover:bg-slate-700 hover:text-white'
                }`}
              >
                <span>{sub.icon}</span>
                <span>{sub.label}</span>
                <span
                  className={`rounded-full px-1.5 text-[10px] ${
                    active ? 'bg-slate-950/20 text-slate-950' : 'bg-slate-900 text-slate-400'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* 3. Item Card Tray */}
      <div className="flex items-stretch gap-2 overflow-x-auto px-3 py-2.5">
        {visibleTiles.map((tileId) => {
          const spec = visualSpecOf(tileId);
          const selected = tileBuildActive && tileAssetId === tileId;
          return (
            <button
              key={`tile-${tileId}`}
              type="button"
              onMouseEnter={() => setHoveredSpec(null)}
              onClick={(e) => armTile(tileId, e)}
              className={`flex w-[124px] shrink-0 flex-col justify-between rounded-xl border p-2 text-left transition ${
                selected
                  ? 'border-amber-300 bg-amber-400/20 ring-1 ring-amber-300'
                  : 'border-slate-800 bg-slate-900/90 hover:border-slate-600 hover:bg-slate-800'
              }`}
            >
              <div className="mb-1.5 flex items-center justify-between">
                <span
                  className="inline-block h-6 w-6 rounded-md border border-white/20 shadow-inner"
                  style={{ background: spec.swatch }}
                />
                <span className="rounded bg-emerald-400/15 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300">
                  Brush Tile
                </span>
              </div>
              <div className="truncate text-[11px] font-bold capitalize text-slate-100">
                {tileId.replace('_', ' ')}
              </div>
              <div className="text-[10px] text-slate-400">1 × 1 ft ground</div>
            </button>
          );
        })}

        {visibleSpecs.map((spec) => {
          const armed = placingSpecId === spec.id;
          const role = getPlacementRole(spec);
          const badge = ROLE_BADGE[role] ?? ROLE_BADGE.floor_object;
          const draggable = isLinearDragSpec(spec);

          return (
            <button
              key={spec.id}
              type="button"
              onMouseEnter={() => setHoveredSpec(spec)}
              onMouseLeave={() => setHoveredSpec((cur) => (cur?.id === spec.id ? null : cur))}
              onClick={(e) => armAsset(spec, e)}
              className={`flex w-[144px] shrink-0 flex-col justify-between rounded-xl border p-2 text-left transition ${
                armed
                  ? 'border-emerald-300 bg-emerald-400/20 ring-1 ring-emerald-300'
                  : 'border-slate-800 bg-slate-900/90 hover:border-sky-400/70 hover:bg-slate-800/95'
              }`}
            >
              <div className="mb-1 flex items-center justify-between gap-1">
                <span className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${badge.color}`}>
                  {badge.label}
                </span>
                <div className="flex items-center gap-1">
                  {draggable && (
                    <span className="rounded bg-sky-400/20 px-1 py-0.5 text-[9px] font-bold text-sky-300">
                      Drag
                    </span>
                  )}
                  {spec.parts.length > 0 && (
                    <span
                      className="text-[11px] text-emerald-400"
                      title={`${spec.parts.length} interactive part(s)`}
                    >
                      ★
                    </span>
                  )}
                </div>
              </div>
              <div className="line-clamp-2 text-[11px] font-bold leading-tight text-slate-100">
                {spec.name}
              </div>
              <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-slate-400">
                <span>
                  {spec.footprintFt[0]}×{spec.footprintFt[1]} ft
                </span>
                <span>H {spec.heightFt} ft</span>
              </div>
            </button>
          );
        })}

        {visibleSpecs.length === 0 && visibleTiles.length === 0 && (
          <div className="py-4 text-xs text-slate-400">
            No items matched &ldquo;{searchQuery}&rdquo;. Try &ldquo;wall&rdquo;, &ldquo;tub&rdquo;, &ldquo;fence&rdquo;, or &ldquo;beam&rdquo;.
          </div>
        )}
      </div>

      {/* 4. Hover Detail Footer */}
      <div className="flex items-center justify-between border-t border-slate-800/90 bg-slate-900/80 px-3 py-1.5 text-[11px] text-slate-300">
        {hoveredSpec ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-white">{hoveredSpec.name}</span>
            <span className="font-mono text-[10px] text-slate-400">
              {hoveredSpec.footprintFt[0]} × {hoveredSpec.footprintFt[1]} × {hoveredSpec.heightFt} ft
            </span>
            {isLinearDragSpec(hoveredSpec) && (
              <span className="text-[10px] text-sky-300">· Click &amp; drag for seamless long run</span>
            )}
            {hoveredSpec.parts.length > 0 && (
              <span className="text-[10px] text-emerald-300">
                · Interactive: {hoveredSpec.parts.map((p) => p.label).join(', ')}
              </span>
            )}
          </div>
        ) : (
          <div className="text-[10px] text-slate-400">
            Hover categories &amp; submenus to browse · Click any item to preview its 3D ghost · L-click build · R-click cancel/delete · Scroll similar · R rotate · M hide
          </div>
        )}
        <div className="flex shrink-0 items-center gap-1 font-mono text-[10px]">
          {([15, 45, 90] as const).map((deg) => (
            <button
              key={deg}
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                useInteractiveAssetsStore.getState().setAngleStepDeg(deg);
              }}
              className={`rounded px-1.5 py-0.5 ${
                deg === angleStepDeg
                  ? 'bg-sky-400 font-bold text-slate-950'
                  : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
              }`}
            >
              {deg}°
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
