import React from 'react';
import { useGameStore } from '../../store/useGameStore';
import { TILE_PALETTE, useWorldTileStore } from '../../store/useWorldTileStore';
import { visualSpecOf } from '../../engine/worldTiles/tileVisualSpecs';
import { LEVEL_COUNT, avatarFloor } from '../../engine/worldTiles/levels';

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
  stairs: 'Stairs',
  house_wall: 'House Wall',
  house_window: 'Window',
  house_door: 'Door',
  sofa: 'Sofa',
  coffee_table: 'Coffee Table',
  dining_table: 'Dining Table',
  counter: 'Counter',
  stove: 'Stove',
  fridge: 'Fridge',
  bed: 'Bed',
  dresser: 'Dresser',
  toilet: 'Toilet',
  vanity: 'Vanity',
  tub: 'Tub',
  rug: 'Rug',
  table_lamp: 'Table Lamp',
  vase: 'Vase',
  painting: 'Painting',
};

const ARROWS = ['↑', '→', '↓', '←'];

type Group = 'ground' | 'walls' | 'objects';
const GROUPS: { id: Group; label: string }[] = [
  { id: 'ground', label: 'Ground' },
  { id: 'walls', label: 'Walls' },
  { id: 'objects', label: 'Objects' },
];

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
  const level = useWorldTileStore((s) => s.level);
  const setLevel = useWorldTileStore((s) => s.setLevel);
  const [group, setGroup] = React.useState<Group | null>(null);
  const [showHint, setShowHint] = React.useState(true);
  React.useEffect(() => {
    if (!active) return;
    // Build on the floor she is standing on.
    useWorldTileStore.getState().setLevel(avatarFloor.level);
    setShowHint(true);
    const t = window.setTimeout(() => setShowHint(false), 5000);
    return () => window.clearTimeout(t);
  }, [active]);
  if (mode !== 'builder' || driving || !active) return null;

  const layerOf = (id: string) => world.registry.get(id)?.layer;

  const groupOf = (id: string): Group => {
    const layer = layerOf(id);
    return layer === 'ground' ? 'ground' : layer === 'wall' ? 'walls' : 'objects';
  };
  const shownGroup: Group = group ?? groupOf(assetId);
  const items = TILE_PALETTE.filter((id) => groupOf(id) === shownGroup);

  return (
    <div
      data-hud="true"
      className="pointer-events-auto bg-[#fffaf2]/95 backdrop-blur-md border border-[#e5d5c0] rounded-2xl px-2.5 py-2 shadow-lg flex flex-col gap-1.5 max-w-full"
    >
      <div className="flex items-center gap-1.5">
        {GROUPS.map((g) => (
          <button
            key={g.id}
            type="button"
            onClick={() => setGroup(g.id)}
            aria-pressed={g.id === shownGroup}
            className={`h-9 px-3 rounded-xl text-xs font-extrabold cursor-pointer transition ${
              g.id === shownGroup ? 'bg-[#3c2f2f] text-white' : 'bg-[#efe3d2] text-[#3c2f2f] hover:bg-[#e5d2b8]'
            }`}
          >
            {g.label}
          </button>
        ))}
        <span className="flex-1" />
        <button
          type="button"
          onClick={() => rotate(1)}
          title="Rotate (R)"
          aria-label="Rotate (R)"
          className="h-9 min-w-9 px-2.5 rounded-xl text-sm font-black bg-[#efe3d2] hover:bg-[#e5d2b8] text-[#3c2f2f] cursor-pointer"
        >
          {ARROWS[rotation]}
        </button>
        <button
          type="button"
          onClick={(e) => setLevel(e.shiftKey ? (level + LEVEL_COUNT - 1) % LEVEL_COUNT : (level + 1) % LEVEL_COUNT)}
          title="Floor: click up, Shift+click down (PgUp / PgDn)"
          aria-label={`Floor ${level + 1} of ${LEVEL_COUNT}`}
          className="h-9 px-3 rounded-xl bg-[#3c2f2f] hover:bg-[#2c2121] text-white text-xs font-extrabold cursor-pointer"
        >
          Floor {level + 1}
        </button>
      </div>
      <div className="flex items-center gap-1.5 overflow-x-auto">
        {items.map((id) => {
          const selected = id === assetId;
          return (
            <button
              key={id}
              type="button"
              onClick={() => selectAsset(id)}
              title={LABELS[id] ?? id}
              aria-pressed={selected}
              className={`h-9 flex items-center gap-1.5 px-3 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition ${
                selected ? 'bg-[#3f5e49] text-white shadow-sm' : 'bg-[#f8f1e6] text-[#3c2f2f] hover:bg-[#eee2cf]'
              }`}
            >
              <span
                className="inline-block w-3.5 h-3.5 rounded-sm border border-black/20"
                style={{ background: visualSpecOf(id).swatch }}
              />
              {LABELS[id] ?? id}
            </button>
          );
        })}
      </div>
      {showHint && (
        <div className="text-[11px] font-semibold text-[#4a3728] text-center">
          Click place • Shift+click line • X remove • R rotate • PgUp/PgDn floor • B done
        </div>
      )}
    </div>
  );
};
