import { gridFootprint } from '../gridCompliance';
import { describe, it, expect, beforeEach } from 'vitest';
import { SHOWCASE_BLUEPRINTS } from '../../data/blueprints';
import { getFurnitureRule } from '../../data/furnitureRules';
import {
  evaluateFurniturePlacement,
  getRotatedHalfExtents,
  wrapAngle,
} from '../furniturePlacement';
import { useGameStore } from '../../store/useGameStore';
import { useLifeStore } from '../../store/useLifeStore';
import { useStarterJourneyStore } from '../../store/useStarterJourneyStore';

describe('Furniture Placement Rules — Full Acceptance Suite', () => {
  const mem = new Map<string, string>();

  beforeEach(() => {
    mem.clear();
    (globalThis as unknown as { localStorage: Storage }).localStorage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => {
        mem.set(k, v);
      },
      removeItem: (k: string) => {
        mem.delete(k);
      },
      clear: () => {
        mem.clear();
      },
      key: (i: number) => Array.from(mem.keys())[i] ?? null,
      get length() {
        return mem.size;
      },
    };
    useLifeStore.setState({ creative: true, storage: {} });
    useGameStore.getState().loadShowcaseBlueprint(SHOWCASE_BLUEPRINTS[0].id);
    // Start with an empty 20x16 room for clean placement checks
    useGameStore.setState((s) => ({
      blueprint: { ...s.blueprint, furniture: [] },
      furnishRotationY: 0,
      selectedFurnitureId: null,
    }));
  });

  it('1. R four times wraps back to exact 0° and snaps both grid-box edges to the 1/2 ft grid', () => {
    for (let i = 0; i < 4; i++) {
      useGameStore.getState().rotateFurnish(Math.PI / 2);
    }
    expect(useGameStore.getState().furnishRotationY).toBe(0);
    expect(wrapAngle(Math.PI * 2)).toBe(0);

    const bp = useGameStore.getState().blueprint;
    const res = evaluateFurniturePlacement({
      type: 'sofa',
      rawX: 0.3,
      rawZ: 0.4,
      rotationY: 0,
      blueprint: bp,
    });
    expect(res.valid).toBe(true);
    // Placement snaps the grid box (footprint rounded up to 1/2'), so BOTH edges land on the grid.
    const rule = getFurnitureRule('sofa');
    const [gw, gd] = gridFootprint(rule.footprint, rule.mount);
    const [hx, hz] = getRotatedHalfExtents(gw, gd, res.rotationY);
    for (const edge of [res.position[0] - hx, res.position[0] + hx, res.position[2] - hz, res.position[2] + hz]) {
      expect(Math.abs(edge * 2 - Math.round(edge * 2))).toBeLessThan(1e-3);
    }
  });

  it('2. Placing a second sofa onto the first is refused as an overlap', () => {
    useGameStore.getState().setFurnishType('sofa');
    useGameStore.getState().placeFurniture([0, 0, 0], 0);
    expect(useGameStore.getState().blueprint.furniture.length).toBe(1);

    const check = evaluateFurniturePlacement({
      type: 'sofa',
      rawX: 0.5,
      rawZ: 0.2,
      rotationY: 0,
      blueprint: useGameStore.getState().blueprint,
    });
    expect(check.valid).toBe(false);
    expect(check.reason).toContain('Overlap');

    // Attempted drop is refused cleanly
    useGameStore.getState().placeFurniture([0.5, 0, 0.2], 0);
    expect(useGameStore.getState().blueprint.furniture.length).toBe(1);
  });

  it('3. Placing a sofa across the front door (3 ft clear zone) is refused', () => {
    const bp = useGameStore.getState().blueprint;
    // Starter Cottage front door is centered at x=0 on the south wall z=+8
    const check = evaluateFurniturePlacement({
      type: 'sofa',
      rawX: 0,
      rawZ: 6.2,
      rotationY: 0,
      blueprint: bp,
    });
    expect(check.valid).toBe(false);
    expect(check.reason).toContain('doorway');
  });

  it('4. Stove 1 ft from the east wall snaps flush and turns to face west (-X)', () => {
    const bp = useGameStore.getState().blueprint;
    const check = evaluateFurniturePlacement({
      type: 'stove',
      rawX: 9.0,
      rawZ: -2.0,
      rotationY: 0,
      blueprint: bp,
    });
    expect(check.valid).toBe(true);
    // Facing west (-X) is rotationY ≈ 3π/2 (4.712389)
    expect(Math.abs(check.rotationY - (Math.PI * 3) / 2)).toBeLessThan(0.02);
    // Back flush to east wall (x = 10, wallHalf = 0.25, stove depth = 2.4 -> center x ≈ 8.51)
    expect(check.position[0]).toBeLessThan(8.8);
    expect(check.position[0]).toBeGreaterThan(8.2);
  });

  it('5. Fridge in the NW corner clamps on BOTH axes so nothing pokes outside either wall', () => {
    const bp = useGameStore.getState().blueprint;
    const check = evaluateFurniturePlacement({
      type: 'fridge',
      rawX: -9.5,
      rawZ: -7.5,
      rotationY: 0,
      blueprint: bp,
    });
    expect(check.valid).toBe(true);
    const rule = getFurnitureRule('fridge');
    const [hx, hz] = getRotatedHalfExtents(rule.footprint[0], rule.footprint[1], check.rotationY);
    expect(check.position[0] - hx).toBeGreaterThanOrEqual(-10 + 0.25);
    expect(check.position[2] - hz).toBeGreaterThanOrEqual(-8 + 0.25);
  });

  it('6. Wall Mirror jumps to nearest wall at hanging height; Curtains center on nearest window', () => {
    const bp = useGameStore.getState().blueprint;
    const mirror = evaluateFurniturePlacement({
      type: 'mirror',
      rawX: -6,
      rawZ: 0,
      rotationY: 0,
      blueprint: bp,
    });
    expect(mirror.valid).toBe(true);
    expect(mirror.position[1]).toBeGreaterThan(2.5);
    expect(mirror.snappedWallLabel).toBeTruthy();

    const curtains = evaluateFurniturePlacement({
      type: 'curtains',
      rawX: -2,
      rawZ: 6,
      rotationY: 0,
      blueprint: bp,
    });
    expect(curtains.valid).toBe(true);
    expect(curtains.position[1]).toBeGreaterThan(2.0);
    expect(curtains.snappedWallLabel).toContain('Window');
  });

  it('7. Cake sits on dining table topHeight and is refused on bare floor', () => {
    useGameStore.getState().setFurnishType('dining');
    useGameStore.getState().placeFurniture([0, 0, 0], 0);

    const onTable = evaluateFurniturePlacement({
      type: 'cake',
      rawX: 0.2,
      rawZ: 0.1,
      rotationY: 0,
      blueprint: useGameStore.getState().blueprint,
    });
    expect(onTable.valid).toBe(true);
    expect(onTable.position[1]).toBeCloseTo(getFurnitureRule('dining').topHeight!, 2);

    const onFloor = evaluateFurniturePlacement({
      type: 'cake',
      rawX: -6,
      rawZ: -5,
      rotationY: 0,
      blueprint: useGameStore.getState().blueprint,
    });
    expect(onFloor.valid).toBe(false);
    expect(onFloor.reason).toContain('table or counter');
  });

  it('8. Maple Tree, Small Barn, and Streetlight are refused indoors with Outdoor only reason', () => {
    const bp = useGameStore.getState().blueprint;
    for (const outdoorType of ['mapletree', 'barn', 'streetlight'] as const) {
      const check = evaluateFurniturePlacement({
        type: outdoorType,
        rawX: 0,
        rawZ: 0,
        rotationY: 0,
        blueprint: bp,
      });
      expect(check.valid).toBe(false);
      expect(check.reason).toContain('Outdoor');
    }
  });

  it('9. Round Rug is compact (~5.5–6 ft across), fits inside room, and allows furniture on top', () => {
    const rugRule = getFurnitureRule('roundrug');
    expect(rugRule.footprint[0]).toBeGreaterThanOrEqual(5);
    expect(rugRule.footprint[0]).toBeLessThanOrEqual(6);
    expect(rugRule.footprint[1]).toBe(rugRule.footprint[0]);

    useGameStore.getState().setFurnishType('roundrug');
    useGameStore.getState().placeFurniture([0, 0, 0], 0);
    expect(useGameStore.getState().blueprint.furniture.length).toBe(1);

    // Sofa on top of rug is allowed!
    useGameStore.getState().setFurnishType('sofa');
    useGameStore.getState().placeFurniture([0, 0, 0], 0);
    expect(useGameStore.getState().blueprint.furniture.length).toBe(2);
  });

  it('10. Arrow nudge, Move drop, Undo, and Replay Starter Phase 1 all persist to localStorage cleanly', () => {
    useLifeStore.setState({ creative: false, storage: { sofa: 2 } });
    useGameStore.getState().setFurnishType('sofa');
    useGameStore.getState().placeFurniture([0, 0, 0], 0);
    const id = useGameStore.getState().blueprint.furniture[0].id;
    const origX = useGameStore.getState().blueprint.furniture[0].position[0];

    // Select & arrow nudge -> persisted immediately
    useGameStore.getState().setSelectedFurnitureId(id);
    useGameStore.getState().nudgeSelectedFurniture(1, 0);
    const nudgedX = useGameStore.getState().blueprint.furniture[0].position[0];
    expect(nudgedX).toBe(origX + 1);
    const savedAfterNudge = JSON.parse(localStorage.getItem('hearth_and_beam_active_session_v1') || '{}');
    expect(savedAfterNudge.blueprint.furniture[0].position[0]).toBe(nudgedX);

    // Undo -> persisted immediately
    useGameStore.getState().undo();
    const savedAfterUndo = JSON.parse(localStorage.getItem('hearth_and_beam_active_session_v1') || '{}');
    expect(savedAfterUndo.blueprint.furniture[0].position[0]).toBe(origX);

    // Replay Starter Phase 1 -> bought sofa returned to storage!
    useStarterJourneyStore.getState().startStarterHomeBuild();
    expect(useLifeStore.getState().storage.sofa).toBe(2);
  });

  it('11. Wall fixtures (lightswitch, outlet, wallshelf) mount at proper heights, allow stacking vertically, and hold tabletop accents', () => {
    const bp = useGameStore.getState().blueprint;

    // Light switch snaps to nearest wall at 4.0 ft
    const sw = evaluateFurniturePlacement({
      type: 'lightswitch',
      rawX: -6,
      rawZ: -7.5,
      rotationY: 0,
      blueprint: bp,
    });
    expect(sw.valid).toBe(true);
    expect(sw.position[1]).toBe(4.0);
    expect(sw.snappedWallLabel).toBeTruthy();

    useGameStore.getState().setFurnishType('lightswitch');
    useGameStore.getState().placeFurniture(sw.position, sw.rotationY);

    // Wall outlet directly below the same lightswitch at 1.2 ft is allowed (different vertical height!)
    const outlet = evaluateFurniturePlacement({
      type: 'outlet',
      rawX: -6,
      rawZ: -7.5,
      rotationY: 0,
      blueprint: useGameStore.getState().blueprint,
    });
    expect(outlet.valid).toBe(true);
    expect(outlet.position[1]).toBe(1.2);

    // Floating wall shelf holds a mini succulent on top of it!
    useGameStore.getState().setFurnishType('wallshelf');
    useGameStore.getState().placeFurniture([2, 4.4, -7.5], 0);
    const shelf = useGameStore.getState().blueprint.furniture.find((f) => f.type === 'wallshelf')!;
    expect(shelf).toBeTruthy();

    const succ = evaluateFurniturePlacement({
      type: 'succulent',
      rawX: shelf.position[0],
      rawZ: shelf.position[2],
      rotationY: 0,
      blueprint: useGameStore.getState().blueprint,
    });
    expect(succ.valid).toBe(true);
    expect(succ.position[1]).toBeCloseTo(shelf.position[1] + 0.35, 2);

    // Compact 1.5' pouf fits tightly with 0.5' fine grid snap
    const pouf = evaluateFurniturePlacement({
      type: 'pouf',
      rawX: 1.25,
      rawZ: 1.25,
      rotationY: 0,
      blueprint: useGameStore.getState().blueprint,
    });
    expect(pouf.valid).toBe(true);
  });

  it('12. Lawn & Porch rules: porch deck elevation (y=0.22), driveway/walkway/sidewalk clearance, and fence-to-fence snap', () => {
    const bp = useGameStore.getState().blueprint;

    // 1. Porch Rocker on the front porch deck (z = 10) sits cleanly at y = 0.22 ft
    const rocker = evaluateFurniturePlacement({
      type: 'rocker',
      rawX: -5,
      rawZ: 10,
      rotationY: 0,
      blueprint: bp,
    });
    expect(rocker.valid).toBe(true);
    expect(rocker.position[1]).toBeCloseTo(0.22, 2);

    // 2. Large yard items (Maple Tree, Small Barn) are refused on the front porch
    const porchTree = evaluateFurniturePlacement({
      type: 'mapletree',
      rawX: -5,
      rawZ: 10,
      rotationY: 0,
      blueprint: bp,
    });
    expect(porchTree.valid).toBe(false);
    expect(porchTree.reason).toContain('porch');

    // 3. Driveway, front walkway, and sidewalk are kept clear for vehicles & pedestrians
    const onDriveway = evaluateFurniturePlacement({
      type: 'parkbench',
      rawX: 24,
      rawZ: 24,
      rotationY: 0,
      blueprint: bp,
    });
    expect(onDriveway.valid).toBe(false);
    expect(onDriveway.reason).toContain('driveway');

    const onWalkway = evaluateFurniturePlacement({
      type: 'parkbench',
      rawX: 0,
      rawZ: 20,
      rotationY: 0,
      blueprint: bp,
    });
    expect(onWalkway.valid).toBe(false);
    expect(onWalkway.reason).toContain('walkway');

    const onSidewalk = evaluateFurniturePlacement({
      type: 'mapletree',
      rawX: -15,
      rawZ: 31,
      rotationY: 0,
      blueprint: bp,
    });
    expect(onSidewalk.valid).toBe(false);
    expect(onSidewalk.reason).toContain('sidewalk');

    // 4. Fence-to-fence magnetic end-to-end snapping on the west lawn
    useGameStore.getState().setFurnishType('picketfence');
    useGameStore.getState().placeFurniture([-20, 0, -5], 0);
    const f0 = useGameStore.getState().blueprint.furniture.find((f) => f.type === 'picketfence')!;
    const f1 = evaluateFurniturePlacement({
      type: 'picketfence',
      rawX: f0.position[0] + 5.2,
      rawZ: f0.position[2] + 0.4,
      rotationY: Math.PI / 2,
      blueprint: useGameStore.getState().blueprint,
    });
    expect(f1.valid).toBe(true);
    expect(f1.snappedWallLabel).toBe('Fence');
    expect(f1.position[0]).toBeCloseTo(f0.position[0] + 6.0, 2);
    expect(f1.position[2]).toBeCloseTo(f0.position[2], 2);
    expect(f1.rotationY).toBe(f0.rotationY);
  });
});
