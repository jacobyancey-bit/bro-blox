/**
 * Batch 2: the house interior asset pack (5-tier collision, W×D footprints, sounds), surface stacking
 * (floor → furniture → tabletop) with top-layer-first demolish and undo, blueprint round-trip of stacked
 * props, house walls / windows / doors, wall decor, and the new seats.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { HOUSE_PACK_IDS, LAB_MIN_FT, fromLabTile } from '../tileLab';
import { labBlueprintOf, labWorldFromBlueprint, newEmptyLabWorld } from '../tileLabSave';
import { createDefaultTileRegistry, type CollisionTier } from '../worldTiles/registry';
import { buildTileInstances, DOOR_LEAF_KEY, wallMaskReader } from '../worldTiles/tileInstances';
import { getTileParts, hasCustomMesh, wallPieceKey } from '../worldTiles/tileMeshes';
import { TILE_SOUND_SPECS } from '../worldTiles/tileSoundSpecs';
import { TILE_VISUAL_SPECS } from '../worldTiles/tileVisualSpecs';
import { circleOverlapsSolidTiles, moveCircleVsTiles } from '../worldTiles/placement';
import { tileTierAt } from '../worldTiles/tileColliders';
import { softFootstepsAt } from '../worldTiles/avatarTileBody';
import { findTileDoor, findTileSeat } from '../worldTiles/tileSeats';
import { PLAYER_RADIUS_FT, type WorldTiles } from '../worldTiles/worldTiles';
import { useWorldTileStore } from '../../store/useWorldTileStore';
import { WALL_E, WALL_W, type Rotation } from '../../types/worldTiles';

const R = PLAYER_RADIUS_FT;
const L = (lx: number, lz: number) => fromLabTile(lx, lz);
const s = () => useWorldTileStore.getState();

/** The spec table from the Batch 2 brief: footprint and collision tier of every new asset. */
const PACK: Record<string, { w: number; d: number; tier: CollisionTier; surface?: boolean; stackable?: boolean; layer: string }> = {
  house_wall: { w: 1, d: 1, tier: 'solid', layer: 'wall' },
  house_window: { w: 1, d: 1, tier: 'solid', layer: 'wall' },
  house_door: { w: 1, d: 1, tier: 'interact_use', layer: 'wall' },
  sofa: { w: 3, d: 2, tier: 'interact_use', layer: 'object' },
  coffee_table: { w: 2, d: 1, tier: 'solid', surface: true, layer: 'object' },
  dining_table: { w: 4, d: 2, tier: 'solid', surface: true, layer: 'object' },
  counter: { w: 2, d: 1, tier: 'solid', surface: true, layer: 'object' },
  stove: { w: 2, d: 1, tier: 'solid', layer: 'object' },
  fridge: { w: 2, d: 2, tier: 'solid', layer: 'object' },
  bed: { w: 4, d: 5, tier: 'interact_use', layer: 'object' },
  dresser: { w: 2, d: 1, tier: 'solid', surface: true, layer: 'object' },
  toilet: { w: 1, d: 2, tier: 'solid', layer: 'object' },
  vanity: { w: 2, d: 1, tier: 'solid', surface: true, layer: 'object' },
  tub: { w: 2, d: 4, tier: 'solid', layer: 'object' },
  rug: { w: 4, d: 3, tier: 'none', layer: 'object' },
  table_lamp: { w: 1, d: 1, tier: 'solid', stackable: true, layer: 'object' },
  vase: { w: 1, d: 1, tier: 'solid', stackable: true, layer: 'object' },
  painting: { w: 1, d: 1, tier: 'none', layer: 'object' },
};

function freshLab(): WorldTiles {
  const w = newEmptyLabWorld();
  s().setWorld(w);
  useWorldTileStore.setState({ rotation: 0 });
  return w;
}
/** Places through the store (the real build path, with undo), like __tileLab.place. */
function place(lx: number, lz: number, id: string, rotation: Rotation = 0, player?: { x: number; z: number }) {
  useWorldTileStore.setState({ assetId: id, rotation });
  return s().place(L(lx, lz), player);
}
const tile = (w: WorldTiles, lx: number, lz: number) => w.getTile(L(lx, lz).ix, L(lx, lz).iz)!;
const idOf = (w: WorldTiles, n: number) => (n ? w.registry.byNumber(n)?.id ?? null : null);

describe('house interior asset pack', () => {
  const reg = createDefaultTileRegistry();

  it('registers every new asset with its W×D footprint and collision tier', () => {
    expect([...HOUSE_PACK_IDS].sort()).toEqual(Object.keys(PACK).sort());
    for (const [id, spec] of Object.entries(PACK)) {
      const a = reg.get(id);
      expect(a, id).toBeDefined();
      expect([a!.footprint.w, a!.footprint.d], id).toEqual([spec.w, spec.d]);
      expect(a!.collisionTier, id).toBe(spec.tier);
      expect(a!.layer, id).toBe(spec.layer);
      expect(a!.surfaceHeightFt !== undefined, `${id} surface`).toBe(!!spec.surface);
      expect(a!.stackable, `${id} stackable`).toBe(!!spec.stackable);
    }
    // The existing props that became surfaces / stackables.
    expect(reg.get('picnic_table')!.surfaceHeightFt).toBeGreaterThan(2);
    expect(reg.get('bench')!.surfaceHeightFt).toBeGreaterThan(1);
    expect(reg.get('lantern')!.stackable).toBe(true);
    expect(reg.get('painting')!.wallMount).toBe(true);
    expect(reg.get('rug')!.softFootsteps).toBe(true);
    expect(reg.get('house_door')!.openingTiles).toBe(3);
  });

  it('gives every new asset its own mesh, a visual spec and a place / remove sound (remove lower)', () => {
    for (const id of HOUSE_PACK_IDS) {
      const keys = PACK[id].layer === 'wall' ? [wallPieceKey(id, 'post'), wallPieceKey(id, 'arm')] : [id];
      for (const k of keys) {
        expect(hasCustomMesh(k), k).toBe(true);
        expect(getTileParts(k).length, k).toBeGreaterThan(0);
      }
      expect(TILE_VISUAL_SPECS[id], id).toBeDefined();
      const snd = TILE_SOUND_SPECS[id];
      expect(snd, id).toBeDefined();
      expect(snd.remove.pitch, id).toBeLessThan(snd.place.pitch);
    }
    expect(hasCustomMesh(DOOR_LEAF_KEY)).toBe(true);
    expect(TILE_VISUAL_SPECS.house_wall.heightFt).toBe(8);
  });
});

describe('surface stacking: floor → furniture → tabletop', () => {
  beforeEach(() => void freshLab());

  it('seats a lantern on a picnic table (top or bench plank) and a table lamp on a counter at their surface heights', () => {
    expect(place(8, 8, 'picnic_table').check.ok).toBe(true); // tiles 6..11 × 6..11
    expect(place(8, 8, 'lantern').check.ok).toBe(true); // on the table top
    expect(place(8, 11, 'lantern').check.ok).toBe(true); // on the +z bench plank
    expect(place(20, 4, 'counter').check.ok).toBe(true); // tiles 20..21 × 4
    expect(place(21, 4, 'table_lamp').check.ok).toBe(true);
    const w = s().world;
    expect(idOf(w, tile(w, 8, 8).topId)).toBe('lantern');
    expect(w.surfaceHeightAt(L(8, 8))).toBeCloseTo(2.46);
    expect(w.surfaceHeightAt(L(8, 11))).toBeCloseTo(1.54);
    expect(w.surfaceHeightAt(L(21, 4))).toBeCloseTo(3.0);
    // Rendered seated: the lamp instance sits at the counter top, the lanterns at the table / plank.
    const inst = buildTileInstances(w, () => 0);
    expect(inst.get('table_lamp')![0].y).toBeCloseTo(3.0);
    expect(inst.get('lantern')!.map((i) => +i.y.toFixed(2)).sort()).toEqual([1.54, 2.46]);
  });

  it('keeps the old rules where stacking does not apply', () => {
    place(8, 8, 'picnic_table');
    place(8, 8, 'lantern');
    expect(place(8, 8, 'vase').check).toMatchObject({ ok: false, reason: 'top_occupied' }); // one per tile
    place(14, 14, 'fridge');
    expect(place(14, 14, 'vase').check).toMatchObject({ ok: false, reason: 'occupied' }); // not a surface
    expect(place(8, 9, 'planter').check).toMatchObject({ ok: false, reason: 'occupied' }); // not stackable
    expect(place(2, 2, 'table_lamp').check.ok).toBe(true); // bare floor: a normal object
    expect(idOf(s().world, tile(s().world, 2, 2).objectId)).toBe('table_lamp');
  });

  it('follows a rotated table: its planks run along x after a quarter turn', () => {
    place(8, 8, 'picnic_table', 1);
    const w = s().world;
    expect(w.surfaceHeightAt(L(8, 8))).toBeCloseTo(2.46);
    expect(w.surfaceHeightAt(L(11, 8))).toBeCloseTo(1.54); // plank now on the +x side
    expect(w.surfaceHeightAt(L(8, 11))).toBeCloseTo(2.46);
  });

  it('demolishes top-layer first (lamp, then table, then floor) and Ctrl+Z restores them in reverse', () => {
    s().setWorld(newEmptyLabWorld());
    place(8, 8, 'concrete');
    place(20, 4, 'counter');
    place(20, 4, 'concrete'); // ground under the counter
    place(21, 4, 'table_lamp');
    const w = s().world;
    // Demolish aimed at the counter tile WITHOUT the lamp: the lamp on the same counter still goes first.
    expect(s().remove(L(20, 4))).toBe('table_lamp');
    expect(tile(w, 21, 4).topId).toBe(0);
    expect(s().remove(L(20, 4))).toBe('counter');
    expect(s().remove(L(20, 4))).toBe('concrete');
    expect(s().undo()).toBe(true); // floor back
    expect(idOf(w, tile(w, 20, 4).groundId)).toBe('concrete');
    expect(s().undo()).toBe(true); // counter back
    expect(idOf(w, tile(w, 20, 4).objectId)).toBe('counter');
    expect(tile(w, 21, 4).topId).toBe(0);
    expect(s().undo()).toBe(true); // lamp back, seated on the counter again
    expect(idOf(w, tile(w, 21, 4).topId)).toBe('table_lamp');
    expect(buildTileInstances(w, () => 0).get('table_lamp')![0].y).toBeCloseTo(3.0);
  });

  it('never leaves a prop floating: removing a table directly (engine) clears its tops', () => {
    place(8, 8, 'picnic_table');
    place(8, 8, 'lantern');
    const w = s().world;
    w.removeObject(L(9, 9));
    expect(tile(w, 8, 8).topId).toBe(0);
  });
});

describe('house structure: walls, windows, doors and wall decor', () => {
  beforeEach(() => void freshLab());

  /** A 10 ft east–west house wall at z = 10 (x 4..13). */
  const wallRun = () => {
    for (let lx = 4; lx <= 13; lx++) expect(place(lx, 10, 'house_wall').check.ok).toBe(true);
  };

  it('windows and doors join the house wall run (one wall group)', () => {
    wallRun();
    expect(place(6, 10, 'house_window').check.ok).toBe(true);
    const w = s().world;
    expect(tile(w, 6, 10).wallMask & (WALL_E | WALL_W)).toBe(WALL_E | WALL_W);
    expect(tile(w, 5, 10).wallMask & WALL_E).toBe(WALL_E); // the wall still runs into the window
    // Different families never join: a garden wall beside the house wall stays separate.
    expect(place(14, 10, 'garden_wall').check.ok).toBe(true);
    expect(tile(w, 14, 10).wallMask & WALL_W).toBe(0);
    expect(wallMaskReader(w, w.registry.numOf('house_wall'))(L(6, 10).ix, L(6, 10).iz)).toBeGreaterThan(0);
  });

  it('a door lays its whole 3 ft opening into the wall as ONE undo step, and undo puts the wall back', () => {
    wallRun();
    const before = s().history.length;
    expect(place(9, 10, 'house_door').check.ok).toBe(true);
    const w = s().world;
    expect([8, 9, 10].map((lx) => idOf(w, tile(w, lx, 10).wallId))).toEqual(['house_door', 'house_door', 'house_door']);
    expect(s().history.length).toBe(before + 1);
    expect(w.wallRunAt(L(9, 10)).tiles).toHaveLength(3);
    expect(s().undo()).toBe(true);
    expect([8, 9, 10].map((lx) => idOf(w, tile(w, lx, 10).wallId))).toEqual(['house_wall', 'house_wall', 'house_wall']);
  });

  it('refuses a door where its opening would hit another kind of wall or an object', () => {
    for (let lx = 4; lx <= 8; lx++) place(lx, 10, 'garden_wall');
    expect(place(6, 10, 'house_door').check).toMatchObject({ ok: false, reason: 'door_blocked' });
    place(20, 20, 'dresser'); // tiles 20..21 × 20
    expect(place(21, 20, 'house_door').check.ok).toBe(false);
  });

  it('a closed door blocks as its leaf; open, she walks straight through; the state round-trips', () => {
    wallRun();
    place(9, 10, 'house_door');
    const w = s().world;
    const [x, z] = w.tileCenter(L(9, 10).ix, L(9, 10).iz);
    // Walk north → south through the doorway.
    let pz = z - 2;
    for (let i = 0; i < 40; i++) ({ z: pz } = moveCircleVsTiles(w, x, pz, x, pz + 0.1, R));
    expect(pz).toBeLessThan(z); // stopped at the closed leaf
    expect(tileTierAt(w, L(9, 10).ix, L(9, 10).iz)).toBe('interact_use');
    const door = findTileDoor(w, x, pz);
    expect(door?.open).toBe(false);
    expect(s().toggleDoor(door!.tile)).toBe(true);
    expect([8, 9, 10].every((lx) => w.isOpenAt(L(lx, 10).ix, L(lx, 10).iz))).toBe(true); // the whole run
    expect(tileTierAt(w, L(9, 10).ix, L(9, 10).iz)).toBe('none');
    for (let i = 0; i < 40; i++) ({ z: pz } = moveCircleVsTiles(w, x, pz, x, pz + 0.1, R));
    expect(pz).toBeGreaterThan(z + 1.5); // through
    // Open state saves and loads; the leaf renders swung (not across the opening).
    const back = labWorldFromBlueprint(JSON.stringify(labBlueprintOf(w))).world;
    expect(back.isOpenAt(L(9, 10).ix, L(9, 10).iz)).toBe(true);
    const leaves = buildTileInstances(back, () => 0).get(DOOR_LEAF_KEY)!;
    expect(leaves).toHaveLength(3);
    expect(leaves.every((l) => Math.abs(l.rotY - Math.PI / 2) < 1e-9)).toBe(true);
  });

  it('a painting hangs only on a house wall, facing the side the builder stands on', () => {
    wallRun();
    place(6, 10, 'house_window');
    const w = s().world;
    const south = { x: LAB_MIN_FT.x + 9.5, z: LAB_MIN_FT.z + 13 };
    expect(place(9, 10, 'painting', 0, south).check.ok).toBe(true);
    expect(tile(w, 9, 10).topRotation).toBe(0); // faces +z (south), toward the builder
    const north = { x: LAB_MIN_FT.x + 11.5, z: LAB_MIN_FT.z + 7 };
    expect(place(11, 10, 'painting', 0, north).check.ok).toBe(true);
    expect(tile(w, 11, 10).topRotation).toBe(2);
    expect(place(6, 10, 'painting').check).toMatchObject({ ok: false, reason: 'needs_wall' }); // not on glass
    expect(place(2, 2, 'painting').check).toMatchObject({ ok: false, reason: 'needs_wall' }); // not on the floor
    // Demolish takes the painting first, then the wall.
    expect(s().remove(L(9, 10))).toBe('painting');
    expect(s().remove(L(9, 10))).toBe('house_wall');
  });
});

describe('blueprint export / import with stacked props', () => {
  it('round-trips tabletop props, wall decor, open doors and their exact seated heights', () => {
    freshLab();
    for (let lx = 4; lx <= 13; lx++) place(lx, 10, 'house_wall');
    place(9, 10, 'house_door');
    s().toggleDoor(L(9, 10));
    place(5, 10, 'painting', 0, { x: LAB_MIN_FT.x + 5.5, z: LAB_MIN_FT.z + 13 });
    place(8, 16, 'picnic_table', 1);
    place(8, 16, 'lantern', 2);
    place(11, 16, 'vase'); // on a plank of the turned table
    place(20, 4, 'counter');
    place(20, 4, 'table_lamp', 3);
    place(24, 14, 'coffee_table');
    place(24, 14, 'vase');
    const w = s().world;
    const json = JSON.stringify(labBlueprintOf(w));
    const back = labWorldFromBlueprint(json);
    expect(back.skipped).toBe(0);
    expect(back.world.serialize()).toEqual(w.serialize());
    expect(JSON.parse(json).tiles.tops).toHaveLength(5);
    // Every instance (tops at their seated heights, the painting on its wall face) lands identically.
    const flat = (m: Map<string, { x: number; y: number; z: number; rotY: number }[]>) =>
      [...m.entries()].flatMap(([k, list]) => list.map((i) => `${k}@${i.x.toFixed(3)},${i.y.toFixed(3)},${i.z.toFixed(3)},${i.rotY.toFixed(3)}`)).sort();
    expect(flat(buildTileInstances(back.world, () => 0))).toEqual(flat(buildTileInstances(w, () => 0)));
    const t = (lx: number, lz: number) => back.world.getTile(L(lx, lz).ix, L(lx, lz).iz)!;
    expect([idOf(back.world, t(8, 16).topId), t(8, 16).topRotation]).toEqual(['lantern', 2]);
    expect([idOf(back.world, t(20, 4).topId), t(20, 4).topRotation]).toEqual(['table_lamp', 3]);
  });

  it('loads an older save without tops untouched', () => {
    const w = newEmptyLabWorld();
    w.placeObject('bench', L(5, 5), 0);
    const save = w.serialize();
    expect(save.tops).toBeUndefined();
    expect(labWorldFromBlueprint(save).world.serialize()).toEqual(save);
  });
});

describe('interact_use seats, beds and rugs', () => {
  it('a sofa offers a seat; a bed offers a lie-down path that ends lying along it', () => {
    const w = freshLab();
    place(10, 10, 'sofa'); // tiles 9..11 × 10..11, front +z
    place(20, 10, 'bed'); // tiles 19..22 × 8..12, headboard −z
    const [sx, sz] = w.tileCenter(L(10, 13).ix, L(10, 13).iz);
    const sofa = findTileSeat(w, sx, sz, R);
    expect(sofa).toMatchObject({ assetId: 'sofa', pose: 'sit' });
    const [bx, bz] = w.tileCenter(L(24, 10).ix, L(24, 10).iz);
    const bed = findTileSeat(w, bx, bz, R);
    expect(bed).toMatchObject({ assetId: 'bed', pose: 'lie' });
    const last = bed!.path[bed!.path.length - 1];
    expect(last.pose).toBe('lie');
    expect(last.lie).toBe(1);
    expect(circleOverlapsSolidTiles(w, bed!.stand[0], bed!.stand[1], R)).toBe(false);
    expect(bed!.stand[0]).toBeGreaterThan(bx - 2); // stepped up on the side she came from (east)
  });

  it('a rug is walk-through and softens footsteps', () => {
    const w = freshLab();
    place(10, 20, 'rug');
    const [x, z] = w.tileCenter(L(10, 20).ix, L(10, 20).iz);
    expect(circleOverlapsSolidTiles(w, x, z, R)).toBe(false);
    expect(softFootstepsAt(w, x, z)).toBe(true);
    expect(softFootstepsAt(w, x + 6, z)).toBe(false);
  });
});
