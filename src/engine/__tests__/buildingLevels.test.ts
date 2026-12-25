import { describe, expect, it } from 'vitest';
import { WorldTiles, TILE_SIZE_FT } from '../worldTiles/worldTiles';
import { createDefaultTileRegistry } from '../worldTiles/registry';
import {
  FLOOR_HEIGHT_FT,
  LEVEL_COUNT,
  emptyLevelLike,
  floorSupportAt,
  levelOfHeight,
  stairHeightAt,
} from '../worldTiles/levels';
import { objectTileBounds } from '../worldTiles/tileColliders';
import { useWorldTileStore } from '../../store/useWorldTileStore';

const center = (w: WorldTiles, ix: number, iz: number): [number, number] => [
  w.origin[0] + (ix + 0.5) * TILE_SIZE_FT,
  w.origin[1] + (iz + 0.5) * TILE_SIZE_FT,
];

describe('building floors', () => {
  it('six 8 ft floors fill the 48 ft test lot height', () => {
    expect(FLOOR_HEIGHT_FT * LEVEL_COUNT).toBe(48);
    expect(levelOfHeight(0)).toBe(0);
    expect(levelOfHeight(7.9)).toBe(1); // within half a foot of the next slab counts as on it
    expect(levelOfHeight(16)).toBe(2);
    expect(levelOfHeight(999)).toBe(LEVEL_COUNT - 1);
  });

  it('an upper floor is an empty world with the same frame', () => {
    const g = new WorldTiles(createDefaultTileRegistry());
    g.setGround(3, 3, 'concrete');
    const up = emptyLevelLike(g);
    expect(up.origin).toEqual(g.origin);
    expect(up.bounds).toEqual(g.bounds);
    expect(up.getTile(3, 3)?.groundId ?? 0).toBe(0);
  });

  it('stairs climb one floor toward -Z at rotation 0, and turn with rotation', () => {
    const w = new WorldTiles(createDefaultTileRegistry());
    for (const rotation of [0, 1, 2, 3] as const) {
      const anchor = { ix: 10 + rotation * 20, iz: 10 };
      expect(w.placeObject('stairs', anchor, rotation).ok).toBe(true);
      const b = objectTileBounds(3, 12, anchor, rotation);
      const midX = (b.ix0 + b.ix1) >> 1;
      const midZ = (b.iz0 + b.iz1) >> 1;
      // Low end and high end per rotation (climb direction: 0 -Z, 1 -X, 2 +Z, 3 +X).
      const [lowT, highT] =
        rotation === 0 ? [[midX, b.iz1], [midX, b.iz0]]
        : rotation === 1 ? [[b.ix1, midZ], [b.ix0, midZ]]
        : rotation === 2 ? [[midX, b.iz0], [midX, b.iz1]]
        : [[b.ix0, midZ], [b.ix1, midZ]];
      const low = stairHeightAt(w, ...center(w, lowT[0], lowT[1]))!;
      const high = stairHeightAt(w, ...center(w, highT[0], highT[1]))!;
      expect(low).toBeLessThan(1);
      expect(high).toBeGreaterThan(FLOOR_HEIGHT_FT - 1);
    }
    expect(stairHeightAt(w, ...center(w, 0, 0))).toBeNull();
  });

  it('feet find the slab they can reach: walk up the stairs onto floor 2, never snap up through a ceiling', () => {
    const g = new WorldTiles(createDefaultTileRegistry());
    const up = emptyLevelLike(g);
    const anchor = { ix: 20, iz: 20 };
    g.placeObject('stairs', anchor, 0);
    const b = objectTileBounds(3, 12, anchor, 0);
    // Floor 2 slab covers a strip just north of the stair top.
    for (let ix = b.ix0; ix <= b.ix1; ix++) for (let iz = b.iz0 - 4; iz < b.iz0; iz++) up.setGround(ix, iz, 'concrete');
    // Ceiling over the stair foot: a slab right above it must not lift feet standing on the ground.
    up.setGround(b.ix0, b.iz1 + 2, 'concrete');
    const levels = [g, up];

    const [fx, fz] = center(g, b.ix0, b.iz1 + 2);
    expect(floorSupportAt(levels, fx, fz, 0)).toBe(0);

    // Climb: each step's support is within reach of the previous one, ending on the slab.
    let feet = 0;
    for (let iz = b.iz1; iz >= b.iz0 - 3; iz--) {
      const [x, z] = center(g, b.ix0 + 1, iz);
      const next = floorSupportAt(levels, x, z, feet);
      expect(next).toBeGreaterThanOrEqual(feet - 1e-9);
      feet = next;
    }
    expect(feet).toBe(FLOOR_HEIGHT_FT);

    // Standing on the slab, the ground floor below does not pull her down.
    const [sx, sz] = center(g, b.ix0 + 1, b.iz0 - 2);
    expect(floorSupportAt(levels, sx, sz, FLOOR_HEIGHT_FT)).toBe(FLOOR_HEIGHT_FT);
    // Off the slab edge there is nothing up there: she falls to the ground.
    const [ox, oz] = center(g, b.ix1 + 3, b.iz0 - 2);
    expect(floorSupportAt(levels, ox, oz, FLOOR_HEIGHT_FT)).toBe(0);
  });

  it('the store switches floors, creating them on first visit, and edits land on the active floor', () => {
    const st = useWorldTileStore.getState();
    st.setWorld(new WorldTiles(createDefaultTileRegistry()));
    const ground = useWorldTileStore.getState().world;
    useWorldTileStore.getState().setLevel(2);
    const s2 = useWorldTileStore.getState();
    expect(s2.level).toBe(2);
    expect(s2.levels).toHaveLength(3);
    expect(s2.world).toBe(s2.levels[2]);
    expect(s2.levels[0]).toBe(ground);
    s2.world.setGround(5, 5, 'concrete');
    expect(ground.getTile(5, 5)?.groundId ?? 0).toBe(0);
    useWorldTileStore.getState().setLevel(99);
    expect(useWorldTileStore.getState().level).toBe(LEVEL_COUNT - 1);
    useWorldTileStore.getState().setLevel(0);
    expect(useWorldTileStore.getState().world).toBe(ground);
    // A fresh world resets to a single floor.
    useWorldTileStore.getState().setWorld(new WorldTiles(createDefaultTileRegistry()));
    expect(useWorldTileStore.getState().levels).toHaveLength(1);
  });
});
