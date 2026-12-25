import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  COZY_DOCK_CATEGORIES,
  resolveCategoryAllSpecs,
  resolveSubcategorySpecs,
  searchBuildCatalog,
  shortLabelForAsset,
  type BuildCatalogCategory,
  type BuildCatalogSubcategory,
} from '../../data/assets/buildCatalogMenu';
import type { InteractiveAssetSpec } from '../../data/assets/types';
import { useInteractiveAssetsStore } from '../../store/useInteractiveAssetsStore';
import { useWorldTileStore } from '../../store/useWorldTileStore';
import { BRUSH_SIZES, type BrushSize } from '../../engine/worldTiles/areaTools';
import { isLinearDragSpec } from '../../engine/interactiveSnap';
import { isGarageDoorSpecId } from '../../engine/garageDoorRules';
import { isInstrumentSpecId } from '../../engine/instrumentAudio';
import { DOWNTOWN_ACTIVE } from '../../engine/downtown/flag';
import { deliveredPrice } from '../../engine/downtown/economy';
import { useDowntownStore } from '../../store/useDowntownStore';
import { AssetThumbnail } from './AssetThumbnail';

interface DockCardItem {
  kind: 'tile' | 'asset';
  id: string;
  shortLabel: string;
  fullName: string;
  icon: string;
  spec?: InteractiveAssetSpec;
}

interface CozyBottomDockProps {
  open: boolean;
  onSetOpen: (open: boolean) => void;
}

/**
 * Floating Warm Parchment Bottom Dock:
 * - Card-first 1:1 thumbnail grid (image over word) showing 6–9 cards at a time with ‹ / › arrows
 * - 6 streamlined category tabs directly beneath the shelf (Terrain, Floors, Walls, Furniture, Props, Outdoors)
 * - Floating subcategory filter pills when a category has multiple sub-groups
 * - Brush-size slider (- ○ +) & quick search bar tucked into the bottom-right corner
 * - Floating hover tooltip popover above cards (keeping cards clean and uncluttered)
 */
export const CozyBottomDock: React.FC<CozyBottomDockProps> = ({ open, onSetOpen }) => {
  const [activeCatId, setActiveCatId] = useState<string>('terrain');
  const [activeSubId, setActiveSubId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [hoveredCard, setHoveredCard] = useState<DockCardItem | null>(null);
  const shelfRef = useRef<HTMLDivElement>(null);
  const bag = useDowntownStore((s) => s.bag);

  const placingSpecId = useInteractiveAssetsStore((s) => s.placingSpecId);
  const snapEnabled = useInteractiveAssetsStore((s) => s.snapEnabled);
  const angleStepDeg = useInteractiveAssetsStore((s) => s.angleStepDeg);
  const tileBuildActive = useWorldTileStore((s) => s.active);
  const tileAssetId = useWorldTileStore((s) => s.assetId);
  const brushSize = useWorldTileStore((s) => s.brushSize);

  // [M] toggles dock visibility so players can clear the screen for screenshots
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'KeyM' && !e.repeat) {
        onSetOpen(!open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onSetOpen]);

  const activeCategory: BuildCatalogCategory =
    COZY_DOCK_CATEGORIES.find((c) => c.id === activeCatId) ?? COZY_DOCK_CATEGORIES[0];

  const activeSubcategory: BuildCatalogSubcategory | null =
    activeSubId === 'all'
      ? null
      : activeCategory.subcategories.find((s) => s.id === activeSubId) ?? null;

  const cards: DockCardItem[] = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      const tileMatches: DockCardItem[] = (['grass', 'concrete', 'paving', 'dirt_path'] as const)
        .filter((tid) => tid.includes(q) || shortLabelForAsset(tid, tid).toLowerCase().includes(q))
        .map((tid) => ({
          kind: 'tile',
          id: tid,
          shortLabel: shortLabelForAsset(tid, tid),
          fullName: `${shortLabelForAsset(tid, tid)} Terrain Tile`,
          icon: '🌿',
        }));
      const assetMatches: DockCardItem[] = searchBuildCatalog(q).map((spec) => ({
        kind: 'asset',
        id: spec.id,
        shortLabel: shortLabelForAsset(spec.id, spec.name),
        fullName: spec.name,
        icon: '📦',
        spec,
      }));
      return [...tileMatches, ...assetMatches];
    }

    const out: DockCardItem[] = [];
    // Terrain tiles
    const tileIds =
      activeSubcategory?.tileIds ??
      (activeCategory.id === 'terrain' ? activeCategory.subcategories[0].tileIds ?? [] : []);
    for (const tid of tileIds) {
      out.push({
        kind: 'tile',
        id: tid,
        shortLabel: shortLabelForAsset(tid, tid),
        fullName: `${shortLabelForAsset(tid, tid)} Terrain Tile`,
        icon: '🌿',
      });
    }

    // 3D interactive assets
    const specs = activeSubcategory
      ? resolveSubcategorySpecs(activeSubcategory)
      : resolveCategoryAllSpecs(activeCategory);
    for (const spec of specs) {
      out.push({
        kind: 'asset',
        id: spec.id,
        shortLabel: shortLabelForAsset(spec.id, spec.name),
        fullName: spec.name,
        icon: activeCategory.icon,
        spec,
      });
    }
    return out;
  }, [searchQuery, activeCategory, activeSubcategory]);

  const scrollShelf = (dir: -1 | 1) => {
    shelfRef.current?.scrollBy({ left: dir * 320, behavior: 'smooth' });
  };

  const handleCardClick = (card: DockCardItem, e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    if (card.kind === 'tile') {
      useInteractiveAssetsStore.getState().cancelPlacing();
      const wt = useWorldTileStore.getState();
      wt.selectAsset(card.id);
      wt.setDemolish(false);
      if (!wt.active) wt.setActive(true);
    } else {
      const ia = useInteractiveAssetsStore.getState();
      if (ia.placingSpecId === card.id) {
        ia.cancelPlacing();
      } else {
        ia.startPlacing(card.id);
      }
    }
  };

  const brushIdx = Math.max(0, BRUSH_SIZES.indexOf(brushSize));
  const setBrushIdx = (idx: number) => {
    const clamped = Math.max(0, Math.min(BRUSH_SIZES.length - 1, idx));
    useWorldTileStore.getState().setBrushSize(BRUSH_SIZES[clamped] as BrushSize);
  };

  if (!open) {
    return (
      <div
        data-hud="true"
        onPointerDown={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        className="pointer-events-auto fixed bottom-4 left-1/2 z-50 -translate-x-1/2 font-sans"
      >
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onSetOpen(true);
          }}
          className="flex items-center gap-2 rounded-full border border-[#d8ccb6] bg-[#f6efe2]/94 px-4 py-2 text-[13px] font-bold text-[#4a3b2c] shadow-[0_8px_24px_rgba(74,59,44,0.2)] backdrop-blur-md transition hover:bg-[#fcf7ee]"
        >
          <span>🌿</span>
          <span>Open Build Dock</span>
          <span className="rounded-md bg-[#76967a] px-1.5 py-0.5 text-[10px] font-extrabold text-white">
            M
          </span>
        </button>
      </div>
    );
  }

  const showSubBar = !searchQuery.trim() && activeCategory.subcategories.length > 1;
  const showingBrushSlider = activeCategory.id === 'terrain' || (!placingSpecId && tileBuildActive);

  return (
    <div
      data-hud="true"
      data-testid="cozy-bottom-dock"
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      className="pointer-events-auto fixed bottom-3.5 left-1/2 z-50 flex w-[min(94vw,980px)] -translate-x-1/2 flex-col items-center gap-1.5 font-sans select-none"
    >
      {/* Floating Hover Tooltip Popover (keeps cards stripped to thumbnail + short word) */}
      {hoveredCard && (
        <div className="pointer-events-none mb-0.5 flex max-w-[440px] flex-wrap items-center gap-2 rounded-xl border border-[#d8ccb6] bg-[#fcf7ee]/96 px-3 py-1.5 text-[11px] text-[#4a3b2c] shadow-[0_6px_18px_rgba(74,59,44,0.16)] backdrop-blur-md">
          <span className="font-extrabold">{hoveredCard.fullName}</span>
          {hoveredCard.kind === 'tile' ? (
            <span className="rounded-md bg-[#e6efe7] px-1.5 py-0.5 text-[10px] font-bold text-[#4f7254]">
              1×1 ft Terrain · Drag Brush or Rect
            </span>
          ) : (
            hoveredCard.spec && (
              <>
                <span className="text-[10px] font-semibold text-[#7d6b57]">
                  {hoveredCard.spec.footprintFt[0]}×{hoveredCard.spec.footprintFt[1]}×{hoveredCard.spec.heightFt} ft
                </span>
                {isLinearDragSpec(hoveredCard.spec) && (
                  <span className="rounded-md bg-[#f5e7d0] px-1.5 py-0.5 text-[10px] font-bold text-[#8a5d29]">
                    Drag Wall Run
                  </span>
                )}
                {hoveredCard.spec.parts.length > 0 && (
                  <span className="rounded-md bg-[#e6efe7] px-1.5 py-0.5 text-[10px] font-bold text-[#4f7254]">
                    Interactive
                  </span>
                )}
                {isGarageDoorSpecId(hoveredCard.spec.id) && (
                  <span className="rounded-md bg-[#e4edf5] px-1.5 py-0.5 text-[10px] font-bold text-[#3f6482]">
                    10ft Auto · H Remote
                  </span>
                )}
                {isInstrumentSpecId(hoveredCard.spec.id) && (
                  <span className="rounded-md bg-[#f5e7d0] px-1.5 py-0.5 text-[10px] font-bold text-[#8a5d29]">
                    🎵 Playable · Colors & Accessories
                  </span>
                )}
                <span className="text-[10px] text-[#8a7661]">
                  R rotate · Shift+Click customize
                </span>
              </>
            )
          )}
        </div>
      )}

      {/* Floating Subcategory Filter Strip (only for multi-group tabs like Walls / Furniture / Props / Outdoors) */}
      {showSubBar && (
        <div className="flex flex-wrap items-center justify-center gap-1 rounded-full border border-[#d8ccb6] bg-[#f6efe2]/90 px-2 py-1 shadow-sm backdrop-blur-md">
          <button
            type="button"
            onClick={() => setActiveSubId('all')}
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold transition ${
              activeSubId === 'all'
                ? 'bg-[#76967a] text-white'
                : 'text-[#665340] hover:bg-[#e9decb]'
            }`}
          >
            All
          </button>
          {activeCategory.subcategories.map((sub) => (
            <button
              key={sub.id}
              type="button"
              onMouseEnter={() => setActiveSubId(sub.id)}
              onClick={() => setActiveSubId(sub.id)}
              className={`flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold transition ${
                activeSubId === sub.id
                  ? 'bg-[#76967a] text-white'
                  : 'text-[#665340] hover:bg-[#e9decb]'
              }`}
            >
              <span>{sub.icon}</span>
              <span>{sub.label}</span>
            </button>
          ))}
        </div>
      )}

      {/* Main Warm Parchment Floating Dock Shell */}
      <div className="relative w-full rounded-[22px] border border-[#d8ccb6] bg-[#f6efe2]/92 px-3.5 pb-2.5 pt-3 shadow-[0_12px_34px_rgba(74,59,44,0.2)] backdrop-blur-md">
        {/* Top Row: Card-First Horizontal Shelf (6–9 visible cards) + Scroll Arrows */}
        <div className="relative flex items-center">
          <button
            type="button"
            aria-label="Scroll items left"
            onClick={() => scrollShelf(-1)}
            className="absolute -left-2 z-10 flex h-7 w-7 items-center justify-center rounded-full border border-[#d8ccb6] bg-[#fcf7ee]/95 text-[15px] font-bold text-[#6e5c49] shadow-sm transition hover:bg-white"
          >
            ‹
          </button>

          <div
            ref={shelfRef}
            onWheel={(e) => {
              if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                shelfRef.current?.scrollBy({ left: e.deltaY * 1.4 });
              }
            }}
            className="flex w-full gap-2 overflow-x-auto px-3 pb-1 pt-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {cards.length === 0 ? (
              <div className="flex h-[106px] w-full items-center justify-center text-xs font-semibold text-[#8a7661]">
                No items match &ldquo;{searchQuery}&rdquo;
              </div>
            ) : (
              cards.map((card) => {
                const isSelected =
                  card.kind === 'tile'
                    ? tileBuildActive && !placingSpecId && tileAssetId === card.id
                    : placingSpecId === card.id;

                return (
                  <button
                    key={`${card.kind}:${card.id}`}
                    type="button"
                    onMouseEnter={() => setHoveredCard(card)}
                    onMouseLeave={() => setHoveredCard((prev) => (prev?.id === card.id ? null : prev))}
                    onClick={(e) => handleCardClick(card, e)}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                    className={`group relative w-[94px] shrink-0 rounded-2xl border p-2 transition ${
                      isSelected
                        ? 'border-[#76967a] bg-[#eef5ef] ring-2 ring-[#76967a]/45 shadow-sm'
                        : 'border-[#e3d8c3] bg-[#fffcf5]/92 hover:-translate-y-0.5 hover:border-[#b9c9ba] hover:bg-white'
                    }`}
                  >
                    {/* Sage Checkmark Badge on Active Card */}
                    {isSelected && (
                      <span className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#76967a] text-[10px] font-black text-white shadow-sm">
                        ✓
                      </span>
                    )}

                    {/* Fixed 1:1 Thumbnail Container */}
                    <div className="w-[66px]">
                      <AssetThumbnail id={card.id} label={card.shortLabel} fallbackIcon={card.icon} />
                    </div>

                    {/* Single-Line Truncated Label */}
                    <span
                      className={`w-full truncate text-center text-[11px] font-bold leading-tight ${
                        isSelected ? 'text-[#39553d]' : 'text-[#4a3b2c]'
                      }`}
                    >
                      {card.shortLabel}
                    </span>
                    {DOWNTOWN_ACTIVE && card.kind === 'asset' && (
                      <span className="-mt-1 text-[11px] font-semibold tabular-nums text-[#6d5b47]">
                        {bag[card.id] ? `${bag[card.id]} in bag` : `${deliveredPrice(card.id)} coins`}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>

          <button
            type="button"
            aria-label="Scroll items right"
            onClick={() => scrollShelf(1)}
            className="absolute -right-2 z-10 flex h-7 w-7 items-center justify-center rounded-full border border-[#d8ccb6] bg-[#fcf7ee]/95 text-[15px] font-bold text-[#6e5c49] shadow-sm transition hover:bg-white"
          >
            ›
          </button>
        </div>

        {/* Bottom Row: Category Tabs + Brush Slider / Snap + Search */}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#e5dac6] pt-2">
          {/* 6 Streamlined Category Tabs */}
          <div className="flex flex-wrap items-center gap-1">
            {COZY_DOCK_CATEGORIES.map((cat) => {
              const active = !searchQuery.trim() && cat.id === activeCategory.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setSearchQuery('');
                    setActiveCatId(cat.id);
                    setActiveSubId('all');
                    shelfRef.current?.scrollTo({ left: 0 });
                  }}
                  className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1 text-[12px] font-bold transition ${
                    active
                      ? 'bg-[#76967a] text-white shadow-sm'
                      : 'bg-[#ede3d0]/75 text-[#5b4a39] hover:bg-[#e4d7bf]'
                  }`}
                >
                  <span className="text-[13px]">{cat.icon}</span>
                  <span>{cat.label}</span>
                </button>
              );
            })}
          </div>

          {/* Bottom-Right Controls: Brush Size Slider (or 3D Angle/Snap) + Search + Hide */}
          <div className="flex items-center gap-2">
            {showingBrushSlider ? (
              <div
                onWheel={(e) => {
                  if (Math.abs(e.deltaY) < 4) return;
                  e.preventDefault();
                  setBrushIdx(brushIdx + (e.deltaY < 0 ? 1 : -1));
                }}
                className="flex items-center gap-1.5 rounded-xl bg-[#ede3d0]/80 px-2.5 py-1 text-[#5b4a39]"
                title={`Brush size: ${brushSize}×${brushSize} ft (Scroll up/down to resize)`}
              >
                <button
                  type="button"
                  onClick={() => setBrushIdx(brushIdx - 1)}
                  className="text-sm font-extrabold leading-none text-[#7d6b57] hover:text-[#4a3b2c]"
                  aria-label="Decrease brush size"
                >
                  −
                </button>
                <input
                  type="range"
                  min={0}
                  max={BRUSH_SIZES.length - 1}
                  step={1}
                  value={brushIdx}
                  onChange={(e) => setBrushIdx(Number(e.target.value))}
                  aria-label="Brush size"
                  className="h-1.5 w-16 cursor-pointer accent-[#76967a]"
                />
                <button
                  type="button"
                  onClick={() => setBrushIdx(brushIdx + 1)}
                  className="text-sm font-extrabold leading-none text-[#7d6b57] hover:text-[#4a3b2c]"
                  aria-label="Increase brush size"
                >
                  +
                </button>
                <span className="min-w-[26px] text-center text-[10px] font-extrabold text-[#5b4a39]">
                  {brushSize}×{brushSize}
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => useInteractiveAssetsStore.getState().setSnapEnabled(!snapEnabled)}
                  className={`rounded-xl px-2 py-1 text-[11px] font-bold transition ${
                    snapEnabled ? 'bg-[#76967a] text-white' : 'bg-[#ede3d0] text-[#5b4a39]'
                  }`}
                >
                  Snap {snapEnabled ? 'ON' : 'OFF'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = angleStepDeg === 90 ? 45 : angleStepDeg === 45 ? 15 : 90;
                    useInteractiveAssetsStore.getState().setAngleStepDeg(next);
                  }}
                  className="rounded-xl bg-[#ede3d0] px-2 py-1 text-[11px] font-bold text-[#5b4a39] hover:bg-[#e4d7bf]"
                  title="Cycle rotation increment (90° / 45° / 15°)"
                >
                  {angleStepDeg}°
                </button>
              </div>
            )}

            {/* Quick Search Input */}
            <div className="relative flex items-center">
              <span className="pointer-events-none absolute left-2.5 text-[11px] text-[#8a7661]">🔍</span>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search..."
                className="w-[128px] rounded-xl border border-[#d8ccb6] bg-[#fffcf5]/95 py-1 pl-7 pr-6 text-[11px] font-semibold text-[#4a3b2c] placeholder-[#9b8973] outline-none focus:border-[#76967a]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 text-[11px] font-bold text-[#8a7661] hover:text-[#4a3b2c]"
                  aria-label="Clear search"
                >
                  ✕
                </button>
              )}
            </div>

            {/* Collapse dock button */}
            <button
              type="button"
              onClick={() => onSetOpen(false)}
              title="Minimize dock (M)"
              className="rounded-xl bg-[#ede3d0]/80 px-2 py-1 text-[11px] font-bold text-[#6e5c49] hover:bg-[#e4d7bf]"
            >
              ▾
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
