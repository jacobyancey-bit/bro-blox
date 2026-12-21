/**
 * Batch 2 in-browser QA fixes: place() honours canPlace (player_overlap), door reach measured to the door
 * face (~2 ft), rugs on a floor-cover layer under furniture, the indoor follow camera stopping before
 * house walls, the sofa's front approach (route + stand point), and the panel telemetry helpers.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { LAB_MIN_FT, fromLabTile } from '../tileLab';
import { labBlueprintOf, labWorldFromBlueprint, newEmptyLabWorld } from '../tileLabSave';
import { buildTileInstances, DOOR_LEAF_THICK_FT, wallDecorFacing } from '../worldTiles/tileInstances';
import { CAMERA_WALL_BUFFER_FT, clampCameraBoomToTileWalls, tileTierAt } from '../worldTiles/tileColliders';
import { circleOverlapsSolidTiles, findWalkPath } from '../worldTiles/placement';
import { softFootstepsAt } from '../worldTiles/avatarTileBody';
import { DOOR_USE_RANGE_FT, SEAT_FRONT_FT, findTileDoor, findTileSeat } from '../worldTiles/tileSeats';
import { visualSpecOf } from '../worldTiles/tileVisualSpecs';
import { PLAYER_RADIUS_FT, type WorldTiles } from '../worldTiles/worldTiles';
import { useWorldTileStore } from '../../store/useWorldTileStore';
import type { Rotation } from '../../types/worldTiles';

const R = PLAYER_RADIUS_FT;
const L = (lx: number, lz: number) => fromLabTile(lx, lz);
const s = () => useWorldTileStore.getState();
const wallHeight = (id: string) => visualSpecOf(id).heightFt;

function freshLab(): WorldTiles {
  const w = newEmptyLabWorld();
  s().setWorld(w);
  useWorldTileStore.setState({ rotation: 0 });
  return w;
}
function place(lx: number, lz: number, id: string, rotation: Rotation = 0, player?: { x: number; z: number }) {
  useWorldTileStore.setState({ assetId: id, rotation });
  return s().place(L(lx, lz), player);
}
/** Lab feet → world feet. */
const ft = (lx: number, lz: number) => ({ x: LAB_MIN_FT.x + lx, z: LAB_MIN_FT.z + lz });
const tile = (w: WorldTiles, lx: number, lz: number) => w.getTile(L(lx, lz).ix, L(lx, lz).iz)!;
const idOf = (w: WorldTiles, n: number) => (n ? w.registry.byNumber(n)?.id ?? null : null);

/** The 8 × 6 house shell from the QA repro: lab x 12..19, z 10..15 outline. */
function houseShell() {
  for (let lx = 12; lx <= 19; lx++) {
    place(lx, 10, 'house_wall');
    place(lx, 15, 'house_wall');
  }
  for (let lz = 11; lz <= 14; lz++) {
    place(12, lz, 'house_wall');
    place(19, lz, 'house_wall');
  }
}

beforeEach(() => {
  freshLab();
});

describe('place() honours canPlace', () => {
  it('refuses player_overlap with the reason, places nothing and adds no undo step', () => {
    const w = s().world;
    const p = ft(16.5, 17.5); // standing on lab tile (16, 17)
    const before = s().history.length;
    for (const [lx, lz, id] of [
      [16, 17, 'house_window'],
      [16, 17, 'bench'],
      [16, 17, 'house_wall'],
    ] as const) {
      useWorldTileStore.setState({ assetId: id, rotation: 0 });
      expect(s().canPlace(L(lx, lz), p)).toMatchObject({ ok: false, reason: 'player_overlap' });
      expect(place(lx, lz, id, 0, p).check).toMatchObject({ ok: false, reason: 'player_overlap' });
      expect(tile(w, lx, lz).wallId).toBe(0);
      expect(tile(w, lx, lz).objectId).toBe(0);
    }
    expect(s().history.length).toBe(before);
    // Clear of her, the same pieces place.
    expect(place(16, 22, 'bench', 0, p).check.ok).toBe(true);
    expect(place(20, 17, 'house_window', 0, p).check.ok).toBe(true);
  });

  it('a multi-tile bench whose far tile overlaps her is refused too (QA: bench at (14, 15))', () => {
    const p = ft(15.5, 15.5); // the bench at (14, 15) covers lab x 13..16
    expect(place(14, 15, 'bench', 0, p).check).toMatchObject({ ok: false, reason: 'player_overlap' });
    expect(tile(s().world, 14, 15).objectId).toBe(0);
  });

  it('walk-through pieces (rug, ground) still place under her', () => {
    const p = ft(10.5, 20.5);
    expect(place(10, 20, 'rug', 0, p).check.ok).toBe(true);
    expect(place(10, 20, 'concrete', 0, p).check.ok).toBe(true);
  });
});

describe('door reach is measured to the door face', () => {
  function doorAt(lx: number, lz: number) {
    for (let x = lx - 4; x <= lx + 4; x++) place(x, lz, 'house_wall');
    expect(place(lx, lz, 'house_door').check.ok).toBe(true);
  }

  it('toggles from 2 ft in front of the face (QA: door (15, 12), player on (15, 14))', () => {
    doorAt(15, 12);
    const w = s().world;
    const face = LAB_MIN_FT.z + 12.5 + DOOR_LEAF_THICK_FT / 2;
    const x = LAB_MIN_FT.x + 15.5;
    expect(findTileDoor(w, x, face + 2.0)).not.toBeNull();
    const fromTile = findTileDoor(w, x, LAB_MIN_FT.z + 14.5);
    expect(fromTile?.tile).toEqual(L(15, 12));
    expect(fromTile!.distance).toBeCloseTo(14.5 - 12.5 - DOOR_LEAF_THICK_FT / 2, 6);
    // From the other side as well, and once it is open (so she can close it from where she stands).
    expect(findTileDoor(w, x, LAB_MIN_FT.z + 12.5 - DOOR_LEAF_THICK_FT / 2 - 2.0)).not.toBeNull();
    expect(s().toggleDoor(fromTile!.tile)).toBe(true);
    expect(findTileDoor(w, x, face + 2.0)?.open).toBe(true);
    // Out of reach a step further back.
    expect(findTileDoor(w, x, face + DOOR_USE_RANGE_FT + 0.3)).toBeNull();
    expect(DOOR_USE_RANGE_FT).toBeGreaterThanOrEqual(2);
  });

  it('works for a door in a north–south wall too', () => {
    for (let z = 4; z <= 12; z++) place(20, z, 'house_wall');
    expect(place(20, 8, 'house_door').check.ok).toBe(true);
    const w = s().world;
    const face = LAB_MIN_FT.x + 20.5 + DOOR_LEAF_THICK_FT / 2;
    expect(findTileDoor(w, face + 2.0, LAB_MIN_FT.z + 8.5)?.tile).toEqual(L(20, 8));
  });
});

describe('rugs are a floor cover under furniture', () => {
  it('sofa, coffee table and bed stand on a rug; both layers coexist and render', () => {
    const w = s().world;
    expect(place(10, 10, 'rug').check.ok).toBe(true); // lab x 9..12, z 9..11
    expect(place(10, 10, 'sofa').check.ok).toBe(true); // x 9..11, z 10..11
    expect(place(20, 12, 'rug').check.ok).toBe(true); // x 19..22, z 11..13
    expect(place(20, 12, 'bed').check.ok).toBe(true); // x 19..22, z 10..14 (overhangs the rug)
    expect(place(20, 20, 'rug').check.ok).toBe(true);
    expect(place(20, 20, 'coffee_table').check.ok).toBe(true);
    for (const [lx, lz, obj] of [
      [10, 10, 'sofa'],
      [20, 12, 'bed'],
      [20, 20, 'coffee_table'],
    ] as const) {
      expect(idOf(w, tile(w, lx, lz).coverId)).toBe('rug');
      expect(idOf(w, tile(w, lx, lz).objectId)).toBe(obj);
    }
    const inst = buildTileInstances(w, () => 0);
    expect(inst.get('rug')).toHaveLength(3);
    expect(inst.get('sofa')).toHaveLength(1);
    // Furniture keeps its own tier; the rug's own tiles stay walk-through with soft footsteps.
    expect(tileTierAt(w, L(10, 10).ix, L(10, 10).iz)).toBe('interact_use');
    const open = ft(12.5, 9.5); // a rug tile no furniture stands on
    expect(circleOverlapsSolidTiles(w, open.x, open.z, 0.3)).toBe(false);
    expect(softFootstepsAt(w, open.x, open.z)).toBe(true);
  });

  it('a rug slides under furniture already there; tabletop props still stack on the table', () => {
    const w = s().world;
    expect(place(10, 20, 'coffee_table').check.ok).toBe(true);
    expect(place(10, 20, 'rug').check.ok).toBe(true);
    expect(place(10, 20, 'vase').check.ok).toBe(true);
    expect(idOf(w, tile(w, 10, 20).topId)).toBe('vase');
    expect(idOf(w, tile(w, 10, 20).coverId)).toBe('rug');
  });

  it('refuses a second rug, and walls on a rug', () => {
    expect(place(10, 10, 'rug').check.ok).toBe(true);
    expect(place(11, 10, 'rug').check).toMatchObject({ ok: false, reason: 'occupied' });
    expect(place(10, 10, 'house_wall').check).toMatchObject({ ok: false, reason: 'occupied' });
  });

  it('demolish goes top → furniture → rug → floor, and Ctrl+Z restores in reverse', () => {
    const w = s().world;
    place(10, 10, 'concrete');
    place(10, 10, 'rug');
    place(10, 10, 'coffee_table'); // x 10..11
    place(10, 10, 'table_lamp');
    const at = L(10, 10);
    expect(s().remove(at)).toBe('table_lamp');
    expect(s().remove(at)).toBe('coffee_table');
    expect(s().remove(at)).toBe('rug');
    expect(s().remove(at)).toBe('concrete');
    expect(s().undo()).toBe(true);
    expect(s().undo()).toBe(true);
    expect(idOf(w, tile(w, 10, 10).coverId)).toBe('rug');
    expect(tile(w, 10, 10).objectId).toBe(0);
    expect(s().undo()).toBe(true);
    expect(s().undo()).toBe(true);
    expect(idOf(w, tile(w, 10, 10).topId)).toBe('table_lamp');
    expect(idOf(w, tile(w, 10, 10).objectId)).toBe('coffee_table');
    // Undoing the original placements in reverse takes the rug away last.
    for (let i = 0; i < 3; i++) s().undo();
    expect(tile(w, 10, 10).coverId).toBe(0);
  });

  it('rug + furniture round-trip through export / import', () => {
    place(10, 10, 'rug', 1);
    place(10, 10, 'sofa');
    const back = labWorldFromBlueprint(JSON.stringify(labBlueprintOf(s().world))).world;
    expect(idOf(back, tile(back, 10, 10).coverId)).toBe('rug');
    expect(tile(back, 10, 10).coverRotation).toBe(1);
    expect(idOf(back, tile(back, 10, 10).objectId)).toBe('sofa');
  });
});

describe('indoor follow camera', () => {
  it('pulls in to just before the house wall behind her', () => {
    houseShell();
    const w = s().world;
    const f = ft(15.5, 12.5); // standing inside, between (15, 14) and (17, 16) of the repro
    const fy = 3.5;
    const v = { x: 0, y: 0.2, z: 1 };
    const n = Math.hypot(v.x, v.y, v.z);
    const [dx, dy, dz] = [v.x / n, v.y / n, v.z / n];
    const allowed = clampCameraBoomToTileWalls(w, f.x, fy, f.z, dx, dy, dz, 12, 0, wallHeight);
    // The south wall's inner face: tile 15 centre (15.5) − half the 0.5 ft wall.
    const face = LAB_MIN_FT.z + 15.25;
    const hitS = (face - f.z) / dz;
    expect(allowed).toBeCloseTo(hitS - CAMERA_WALL_BUFFER_FT, 5);
    expect(f.z + dz * allowed).toBeLessThan(face); // camera stays inside the shell
  });

  it('every boom yaw from inside stays inside the shell', () => {
    houseShell();
    const w = s().world;
    const f = ft(16, 12.5);
    for (let a = 0; a < 360; a += 15) {
      const yaw = (a * Math.PI) / 180;
      const d = { x: Math.sin(yaw) * 0.95, y: 0.31, z: Math.cos(yaw) * 0.95 };
      const n = Math.hypot(d.x, d.y, d.z);
      const allowed = clampCameraBoomToTileWalls(w, f.x, 3.5, f.z, d.x / n, d.y / n, d.z / n, 12, 0, wallHeight);
      const cx = f.x + (d.x / n) * allowed - LAB_MIN_FT.x;
      const cz = f.z + (d.z / n) * allowed - LAB_MIN_FT.z;
      expect(cx).toBeGreaterThan(12.75 - 1e-6);
      expect(cx).toBeLessThan(19.25 + 1e-6);
      expect(cz).toBeGreaterThan(10.75 - 1e-6);
      expect(cz).toBeLessThan(15.25 + 1e-6);
    }
  });

  it('is unclamped outdoors, over a wall it clears, and through an open door', () => {
    const w = s().world;
    const f = ft(15.5, 12.5);
    expect(clampCameraBoomToTileWalls(w, f.x, 3.5, f.z, 0, 0, 1, 12, 0, wallHeight)).toBe(12);
    houseShell();
    // Steep enough to pass over the 8 ft wall.
    const n = Math.hypot(0.9, 0.436);
    expect(clampCameraBoomToTileWalls(w, f.x, 3.5, f.z, 0, 0.9 / n, 0.436 / n, 12, 0, wallHeight)).toBe(12);
    // A door in the south wall: closed blocks, open lets the boom through the doorway.
    expect(place(15, 15, 'house_door').check.ok).toBe(true);
    const closed = clampCameraBoomToTileWalls(w, f.x, 3.5, f.z, 0, 0, 1, 12, 0, wallHeight);
    expect(closed).toBeLessThan(3);
    s().toggleDoor(L(15, 15));
    expect(clampCameraBoomToTileWalls(w, f.x, 3.5, f.z, 0, 0, 1, 12, 0, wallHeight)).toBe(12);
  });
});

describe('sofa approach', () => {
  it('stands straight in front of the seat when there is room, and the route from behind goes around', () => {
    const w = s().world;
    place(8, 22, 'sofa'); // the repro sofa: lab x 7..9, z 22..23, front +z
    place(8, 26, 'coffee_table'); // 2 ft gap in front
    const behind = ft(8.5, 20.8);
    const seat = findTileSeat(w, behind.x, behind.z, R)!;
    expect(seat).toMatchObject({ assetId: 'sofa', pose: 'sit' });
    expect(circleOverlapsSolidTiles(w, seat.stand[0], seat.stand[1], R)).toBe(false);
    // Squarely in front: same x as the seat point, on the front side.
    expect(seat.stand[0]).toBeCloseTo(seat.seat[0], 6);
    expect(seat.stand[1]).toBeGreaterThan(seat.seat[1] + SEAT_FRONT_FT);
    // The final move into the seat is straight back (no sideways glide across the arm).
    const last = seat.path[seat.path.length - 1];
    const prev = seat.path[seat.path.length - 2];
    expect(last.x).toBeCloseTo(prev.x, 6);
    // Route from behind the sofa: every leg clear of colliders, around one end.
    const route = findWalkPath(w, behind.x, behind.z, seat.stand[0], seat.stand[1], R)!;
    expect(route).not.toBeNull();
    let [ax, az] = [behind.x, behind.z];
    for (const [bx, bz] of route) {
      for (let k = 1; k <= 20; k++) {
        const x = ax + ((bx - ax) * k) / 20;
        const z = az + ((bz - az) * k) / 20;
        expect(circleOverlapsSolidTiles(w, x, z, R)).toBe(false);
      }
      [ax, az] = [bx, bz];
    }
    expect(route.some(([x]) => x < LAB_MIN_FT.x + 7 || x > LAB_MIN_FT.x + 10)).toBe(true);
    expect(route[route.length - 1]).toEqual(seat.stand);
  });

  it('with a coffee table hard against it, she shuffles to the front point first, then sits straight back', () => {
    const w = s().world;
    place(8, 22, 'sofa');
    place(8, 25, 'coffee_table'); // 1 ft gap: no room to stand squarely in front
    const p = ft(6, 24.6); // off the sofa's west end, at the front
    const seat = findTileSeat(w, p.x, p.z, R)!;
    expect(circleOverlapsSolidTiles(w, seat.stand[0], seat.stand[1], R)).toBe(false);
    const n = seat.path.length;
    const front = seat.path[n - 2];
    const last = seat.path[n - 1];
    expect(last.pose).toBe('sit');
    expect(front.x).toBeCloseTo(seat.seat[0], 6);
    expect(front.z).toBeCloseTo(seat.seat[1] + SEAT_FRONT_FT, 6);
    expect(last.x).toBeCloseTo(seat.seat[0], 6);
  });
});

describe('panel telemetry helpers', () => {
  it('wall decor facing: rotation 0..3 → S, E, N, W', () => {
    expect([0, 1, 2, 3].map(wallDecorFacing)).toEqual(['S', 'E', 'N', 'W']);
  });
});
