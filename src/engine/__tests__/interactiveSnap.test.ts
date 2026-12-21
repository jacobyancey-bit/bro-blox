import { describe, it, expect } from 'vitest';
import {
  arch_wall_straight_4,
  arch_door_frame_entry,
  arch_beam_vertical_post,
  arch_beam_horizontal_4,
  arch_trim_wainscot_4,
} from '../../data/assets/phase1_arch';
import { prop_coffee_mug } from '../../data/assets/phase7_props';
import { kit_cabinet_base_2 } from '../../data/assets/phase2_kitchen';
import { ALL_INTERACTIVE_ASSETS } from '../../data/assets';
import {
  BUILD_CATALOG_CATEGORIES,
  resolveSubcategorySpecs,
  searchBuildCatalog,
} from '../../data/assets/buildCatalogMenu';
import { cycleSimilarSpec, getBuildFamilyForSpec } from '../interactiveFamilies';
import {
  collectVisualSnapPoints,
  computeElevatedAimXZ,
  computeLinearDragRun,
  computeWallBlendMap,
  getPlacementRole,
  isLinearDragSpec,
  resolveGhostPlacement,
  type PlacedItemLite,
} from '../interactiveSnap';

describe('interactiveSnap — ghost snap points, wall drag-runs & layering', () => {
  it('classifies walls, beams, trim, and props into the right placement roles', () => {
    expect(getPlacementRole(arch_wall_straight_4)).toBe('wall_linear');
    expect(getPlacementRole(arch_beam_vertical_post)).toBe('beam_vertical');
    expect(getPlacementRole(arch_beam_horizontal_4)).toBe('beam_horizontal');
    expect(getPlacementRole(arch_trim_wainscot_4)).toBe('wall_trim');
    expect(getPlacementRole(prop_coffee_mug)).toBe('surface_prop');
    expect(isLinearDragSpec(arch_wall_straight_4)).toBe(true);
    expect(isLinearDragSpec(arch_beam_horizontal_4)).toBe(true);
    expect(isLinearDragSpec(arch_trim_wainscot_4)).toBe(true);
    expect(isLinearDragSpec(arch_door_frame_entry)).toBe(false);
  });

  it('snaps a new wall flush end-to-end onto an existing wall', () => {
    const existing: PlacedItemLite[] = [
      { uid: 'w1', specId: 'arch_wall_straight_4', position: [0, 0, 0], rotationY: 0 },
    ];
    // Aim near the right end (+2, 0, 0) with parallel rotation 0
    const res = resolveGhostPlacement([2.4, 0, 0.2], 0, 0, arch_wall_straight_4, existing, true);
    expect(res.snapped).toBe(true);
    expect(res.snapKind).toBe('wall_end');
    expect(res.position[0]).toBeCloseTo(4.0, 3);
    expect(res.position[2]).toBeCloseTo(0.0, 3);
    expect(res.rotationY).toBeCloseTo(0, 3);
  });

  it('auto-continues host wall direction by default, and turns 90° corner when rotated with R', () => {
    const existing: PlacedItemLite[] = [
      { uid: 'w1', specId: 'arch_wall_straight_4', position: [0, 0, 0], rotationY: 0 },
    ];
    // Without manual R override: best-fit autorule copies host wall direction & facing
    const autoCont = resolveGhostPlacement([2.2, 0, 0.8], Math.PI / 2, 0, arch_wall_straight_4, existing, true, false);
    expect(autoCont.snapped).toBe(true);
    expect(autoCont.snapLabel).toBe('Wall Seam Snap');
    expect(autoCont.rotationY).toBeCloseTo(0, 3);

    // After pressing R (manualRotateOverride = true): pivots cleanly into a 90° corner at the seam
    const res = resolveGhostPlacement([2.2, 0, 0.8], Math.PI / 2, 0, arch_wall_straight_4, existing, true, true);
    expect(res.snapped).toBe(true);
    expect(res.snapLabel).toBe('90° Wall Corner Snap');
    expect(res.position[0]).toBeCloseTo(2.0, 3);
    expect(res.position[2]).toBeCloseTo(2.0, 3);

    // Pressing R to flip 180° also overrides autopick facing even when parallel to host wall
    const flipped = resolveGhostPlacement([2.2, 0, 0.1], Math.PI, 0, arch_wall_straight_4, existing, true, true);
    expect(flipped.snapped).toBe(true);
    expect(flipped.rotationY).toBeCloseTo(Math.PI, 3);
  });

  it('layers vertical beams, horizontal header beams, and wainscot trim flush onto walls', () => {
    const existing: PlacedItemLite[] = [
      { uid: 'w1', specId: 'arch_wall_straight_4', position: [0, 0, 0], rotationY: 0 },
    ];

    const post = resolveGhostPlacement([1.8, 0, 0.1], 0, 0, arch_beam_vertical_post, existing, true);
    expect(post.snapped).toBe(true);
    expect(post.position[0]).toBeCloseTo(2.0, 3);

    const header = resolveGhostPlacement([0.2, 0, 0.2], 0, 0, arch_beam_horizontal_4, existing, true);
    expect(header.snapped).toBe(true);
    expect(header.snapKind).toBe('wall_top');
    expect(header.position[1]).toBeCloseTo(7.45, 2);

    const trim = resolveGhostPlacement([0.1, 0, 0.4], 0, 0, arch_trim_wainscot_4, existing, true);
    expect(trim.snapped).toBe(true);
    expect(trim.snapKind).toBe('wall_face');
    expect(trim.position[2]).toBeGreaterThan(0.2);
  });

  it('snaps tabletop props onto counter Socket_ItemPlace sockets', () => {
    const existing: PlacedItemLite[] = [
      { uid: 'cab1', specId: kit_cabinet_base_2.id, position: [4, 0, 4], rotationY: 0 },
    ];
    const snaps = collectVisualSnapPoints(existing, prop_coffee_mug, [4, 4]);
    expect(snaps.length).toBeGreaterThan(0);

    const mug = resolveGhostPlacement([4.2, 0, 4.1], 0, 0, prop_coffee_mug, existing, true);
    expect(mug.snapped).toBe(true);
    expect(mug.snapKind).toBe('surface');
    expect(mug.position[1]).toBeCloseTo(3.0, 2);
  });

  it('computes orthogonal grab-and-drag wall runs and blends seams & 90° corners', () => {
    const run = computeLinearDragRun([0, 0, 0], [12.2, 0, 0.4], arch_wall_straight_4, 0);
    expect(run.segments).toHaveLength(4);
    expect(run.totalLengthFt).toBe(16);
    expect(run.segments.map((s) => s.position[0])).toEqual([0, 4, 8, 12]);

    // Check seamless blending between co-linear segments + a perpendicular corner wall
    const placed: PlacedItemLite[] = [
      { uid: 'a', specId: 'arch_wall_straight_4', position: [0, 0, 0], rotationY: 0 },
      { uid: 'b', specId: 'arch_wall_straight_4', position: [4, 0, 0], rotationY: 0 },
      { uid: 'c', specId: 'arch_wall_straight_4', position: [6, 0, 2], rotationY: Math.PI / 2 },
    ];
    const blend = computeWallBlendMap(placed);
    expect(blend.scaleXByUid['a']).toBeGreaterThan(1.0);
    expect(blend.scaleXByUid['b']).toBeGreaterThan(1.0);
    expect(blend.seamBridges).toHaveLength(1);
    expect(blend.seamBridges[0].position[0]).toBeCloseTo(2, 2);
    expect(blend.cornerCaps).toHaveLength(1);
    expect(blend.cornerCaps[0].kind).toBe('corner');
    expect(blend.cornerCaps[0].position[0]).toBeCloseTo(6, 2);
    expect(blend.cornerCaps[0].position[2]).toBeCloseTo(0, 2);
  });

  it('snaps perpendicular walls onto the middle of an existing wall (T-junction) and blends L/T/X junctions', () => {
    const existing: PlacedItemLite[] = [
      { uid: 'host', specId: 'arch_wall_straight_4', position: [0, 0, 0], rotationY: 0 },
    ];
    // Aim near host wall midpoint (0, 0, 0.5) with perpendicular rotation (90°)
    const teeSnap = resolveGhostPlacement([0.2, 0, 0.7], Math.PI / 2, 0, arch_wall_straight_4, existing, true);
    expect(teeSnap.snapped).toBe(true);
    expect(teeSnap.snapKind).toBe('wall_tee');
    expect(teeSnap.position[0]).toBeCloseTo(0, 2);
    expect(teeSnap.position[2]).toBeCloseTo(2, 2);

    // Building that T-junction wall up to the existing wall blends automatically with a 'tee' junction cap
    const withTee: PlacedItemLite[] = [
      ...existing,
      { uid: 'branch', specId: 'arch_wall_straight_4', position: teeSnap.position, rotationY: teeSnap.rotationY },
    ];
    const teeBlend = computeWallBlendMap(withTee);
    expect(teeBlend.cornerCaps).toHaveLength(1);
    expect(teeBlend.cornerCaps[0].kind).toBe('tee');
    expect(teeBlend.cornerCaps[0].position[0]).toBeCloseTo(0, 2);
    expect(teeBlend.cornerCaps[0].position[2]).toBeCloseTo(0, 2);

    // Crossing wall through midpoint produces a 'cross' cap
    const withCross: PlacedItemLite[] = [
      ...existing,
      { uid: 'crossWall', specId: 'arch_wall_straight_4', position: [0, 0, 0], rotationY: Math.PI / 2 },
    ];
    const crossBlend = computeWallBlendMap(withCross);
    expect(crossBlend.cornerCaps).toHaveLength(1);
    expect(crossBlend.cornerCaps[0].kind).toBe('cross');
  });

  it('auto-trims a dragged wall run flush when it reaches an existing perpendicular wall', () => {
    // Existing perpendicular wall along Z at x = 8
    const existing: PlacedItemLite[] = [
      { uid: 'targetWall', specId: 'arch_wall_straight_4', position: [8, 0, 0], rotationY: Math.PI / 2 },
    ];
    // Start dragging from startCenter = [0, 0, 0] (back edge at x = -2) toward x = 8.4 (total distance 10 ft)
    const run = computeLinearDragRun([0, 0, 0], [8.4, 0, 0], arch_wall_straight_4, 0, existing);
    expect(run.snappedEndWall).toBe(true);
    expect(run.totalLengthFt).toBeCloseTo(10, 1);
    expect(run.segments).toHaveLength(3); // 4 ft + 4 ft + 2 ft trimmed!
    expect(run.segments[2].scaleX).toBeCloseTo(0.5, 2);
    // Far edge of the last trimmed segment lands right on x = 8
    const lastSeg = run.segments[2];
    expect(lastSeg.position[0] + (4 * (lastSeg.scaleX ?? 1)) / 2).toBeCloseTo(8, 2);
  });

  it('cycles similar build items sequentially (wall -> windows -> door, counters -> sink -> stove)', () => {
    const fam = getBuildFamilyForSpec('arch_wall_straight_4');
    expect(fam).not.toBeNull();
    expect(cycleSimilarSpec('arch_wall_straight_4', 1)?.id).toBe('arch_window_casement');
    expect(cycleSimilarSpec('arch_window_casement', 1)?.id).toBe('arch_window_sash');
    expect(cycleSimilarSpec('arch_window_sash', 1)?.id).toBe('arch_door_frame_entry');
    expect(cycleSimilarSpec('kit_cabinet_base_2', 1)?.id).toBe('kit_counter_sink_3');
    expect(isLinearDragSpec(kit_cabinet_base_2)).toBe(true);
  });

  it('supports angled architectural drag runs (45° diagonal & 30° hex) with miter junction caps', () => {
    // Drag along +45° diagonal (dx = +8, dz = -8 -> atan2(8, 8) = +45°)
    const diag = computeLinearDragRun([0, 0, 0], [8, 0, -8], arch_wall_straight_4, 0, undefined, 15);
    expect(diag.axisRotY).toBeCloseTo(Math.PI / 4, 2);
    expect(diag.segments.length).toBeGreaterThanOrEqual(3);

    // 45° wall meeting a 0° wall gets a seamless junction cap
    const angledMeet: PlacedItemLite[] = [
      { uid: 'w0', specId: 'arch_wall_straight_4', position: [0, 0, 0], rotationY: 0 },
      {
        uid: 'w45',
        specId: 'arch_wall_straight_4',
        position: [2 + Math.cos(Math.PI / 4) * 2, 0, -Math.sin(Math.PI / 4) * 2],
        rotationY: Math.PI / 4,
      },
    ];
    const blend = computeWallBlendMap(angledMeet);
    expect(blend.cornerCaps).toHaveLength(1);
    expect(blend.cornerCaps[0].position[0]).toBeCloseTo(2, 2);
    expect(blend.cornerCaps[0].position[2]).toBeCloseTo(0, 2);
  });

  it('covers every interactive 3D asset in the Sims-style build catalog menu & search', () => {
    const covered = new Set<string>();
    for (const cat of BUILD_CATALOG_CATEGORIES) {
      for (const sub of cat.subcategories) {
        for (const spec of resolveSubcategorySpecs(sub)) {
          covered.add(spec.id);
        }
      }
    }
    const missing = ALL_INTERACTIVE_ASSETS.map((a) => a.id).filter((id) => !covered.has(id));
    expect(missing).toEqual([]);
    expect(searchBuildCatalog('tub').some((s) => s.id === 'bath_tub_clawfoot')).toBe(true);
    expect(searchBuildCatalog('fence').some((s) => s.id === 'ext_fence_picket_4')).toBe(true);
    expect(searchBuildCatalog('roof').some((s) => s.id === 'arch_roof_gable_cutaway')).toBe(true);
  });

  it('places overhead objects right where you look upward instead of casting far away on the ground', () => {
    // Camera at eye height y = 5.3 looking upward at ~22° toward an overhead beam at y = 7.45
    const [ax, az] = computeElevatedAimXZ(
      [0, 5.3, 0],
      [0, Math.sin(0.38), -Math.cos(0.38)],
      [0, 0],
      0,
      7.45,
      26,
      true
    );
    expect(ax).toBeCloseTo(0, 2);
    // (7.45 - 5.3) / tan(0.38) ≈ 5.38 ft directly in front of the player (not 26 ft!)
    expect(Math.abs(az)).toBeGreaterThan(4.5);
    expect(Math.abs(az)).toBeLessThan(6.5);
  });
});
