import React from 'react';
import { useGameStore } from '../../store/useGameStore';
import { TILE_PALETTE, useWorldTileStore } from '../../store/useWorldTileStore';
import { visualSpecOf } from '../../engine/worldTiles/tileVisualSpecs';

const LABELS: Record<string, string> = {
  grass: 'Grass',
  concrete: 'Concrete',
  paving: 'Paving',
  dirt_path: 'Dirt Path',
  fence_wood: 'Wood Fence',
  garden_wall: 'Garden Wall',
  hedge: 'Hedge',
  lantern: 'Lantern',
  planter: 'Planter',
  flower_patch: 'Flowers',
  bench: 'Bench',
  picnic_table: 'Picnic Table',
};

const ARROWS = ['↑', '→', '↓', '←'];

/** Tile Build item picker, shown in Builder mode while Tile Build (T) is on. Rendered inside the Toolbelt column. */
export const WorldTileHud: React.FC = () => {
  const mode = useGameStore((s) => s.mode);
  const driving = useGameStore((s) => s.drivingVehicleId);
  const active = useWorldTileStore((s) => s.active);
  const assetId = useWorldTileStore((s) => s.assetId);
  const rotation = useWorldTileStore((s) => s.rotation);
  const world = useWorldTileStore((s) => s.world);
  const selectAsset = useWorldTileStore((s) => s.selectAsset);
  const rotate = useWorldTileStore((s) => s.rotate);
  const setActive = useWorldTileStore((s) => s.setActive);
  if (mode !== 'builder' || driving || !active) return null;

  const layerOf = (id: string) => world.registry.get(id)?.layer;

  return (
    <div
      data-hud="true"
      className="pointer-events-auto bg-[#fffaf2]/95 backdrop-blur-md border border-[#e5d5c0] rounded-2xl px-2.5 py-2 shadow-lg flex flex-col gap-1.5 max-w-full"
    >
      <div className="flex items-center justify-between gap-3 text-[11px] font-extrabold text-[#3c2f2f]">
        <span>🧱 Tile Build</span>
        <span className="text-[10px] font-semibold text-[#7a6352]">
          Click place • Shift+click line • X remove • R rotate • [ ] switch • Ctrl+Z undo • T exit
        </span>
        <button
          type="button"
          onClick={() => setActive(false)}
          className="px-2 py-0.5 rounded-lg bg-[#efe3d2] hover:bg-[#e5d2b8] text-[10px] cursor-pointer"
        >
          Done
        </button>
      </div>
      <div className="flex items-center gap-1 overflow-x-auto">
        {TILE_PALETTE.map((id) => {
          const selected = id === assetId;
          return (
            <button
              key={id}
              type="button"
              onClick={() => selectAsset(id)}
              title={`${LABELS[id] ?? id} (${layerOf(id)})`}
              className={`flex items-center gap-1 px-2 py-1 rounded-xl text-[10px] font-bold whitespace-nowrap cursor-pointer transition ${
                selected ? 'bg-[#5c7c66] text-white shadow-sm' : 'bg-[#f8f1e6] text-[#523f31] hover:bg-[#eee2cf]'
              }`}
            >
              <span
                className="inline-block w-2.5 h-2.5 rounded-sm border border-black/10"
                style={{ background: visualSpecOf(id).swatch }}
              />
              {LABELS[id] ?? id}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => rotate(1)}
          title="Rotate (R)"
          className="ml-1 px-2 py-1 rounded-xl text-[10px] font-black bg-[#efe3d2] hover:bg-[#e5d2b8] text-[#4a3728] cursor-pointer"
        >
          {ARROWS[rotation]} R
        </button>
      </div>
    </div>
  );
};
