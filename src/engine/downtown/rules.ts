/**
 * Building rules for the demo lot. Every build-menu item falls into exactly one rule group, and each group says
 * where the piece may go; `checkPlacement` gives the reason in plain words when it may not.
 */
import { getInteractiveAssetSpec } from '../../data/assets';
import type { InteractiveAssetSpec } from '../../data/assets/types';
import { obbOverlap, pieceBoxes, type Obb, type SolidPiece } from '../assetCollision';
import { getPlacementRole } from '../interactiveSnap';
import { isDrivableVehicleSpec } from '../vehicleDrive';
import { LOT } from './layout';

export type RuleGroup = 'floor' | 'rug' | 'wall' | 'fence' | 'trim' | 'beam' | 'roof' | 'rooftop' | 'wallmount' | 'ceiling' | 'tabletop' | 'object' | 'vehicle';

export const RULE_TEXT: Record<RuleGroup, string> = {
  floor: 'Lies flat on your lot. Floor squares may not overlap each other.',
  rug: 'Lies on the floor under furniture. Two rugs may not overlap.',
  wall: 'Stands on your lot. Walls meet at ends and corners, never on top of each other, and never through furniture.',
  fence: 'Stands on your lot. Fence pieces may not overlap each other or furniture.',
  trim: 'Goes on or beside a wall. It may touch anything.',
  beam: 'Goes anywhere on your lot, up high or as a post.',
  roof: 'Needs walls under it. Roof sections may overlap only at their edges.',
  rooftop: 'Sits on a finished roof section, sunk to meet the slope. Roof pieces may not bump into each other.',
  wallmount: 'Must be fixed to the face of a wall.',
  ceiling: 'Must hang under a roof section.',
  tabletop: 'Sits on the floor, or on furniture right under it. Small items may not overlap each other.',
  object: 'Stands on your lot with clear space: no overlap with walls or other furniture, and never in front of a door.',
  vehicle: 'Parks on your lot with clear space around it.',
};

const WALL_EXTRA = /^(arch_wall_|base_wall_|base_win_|arch_window_|arch_door_|arch_garage_door_)/;

export function ruleGroupOf(spec: InteractiveAssetSpec): RuleGroup {
  const id = spec.id;
  if (isDrivableVehicleSpec(id) || id === 'veh_coupe_modular') return 'vehicle';
  if (/_rug_|^rug_/.test(id)) return 'rug';
  if (id === 'arch_floor_tile_4x4' || id === 'arch_porch_deck_4x4' || id.startsWith('garden_path_')) return 'floor';
  if (id.startsWith('arch_roof_')) return 'roof';
  if (/^roof_(parapet|rail)_/.test(id)) return 'fence';
  if (/^roof_/.test(id) && !spec.mount) return 'rooftop';
  if (/fence|gate_picket|garden_stone|garden_edging|half_pony/.test(id)) return 'fence';
  if (/trim_|bracket|^pat_wall_/.test(id)) return 'trim';
  if (/^pat_(floor|bath)_/.test(id)) return 'rug';
  if (/beam_/.test(id) || id === 'base_wall_corner_post') return 'beam';
  if (WALL_EXTRA.test(id)) return 'wall';
  if (spec.mount === 'ceiling') return 'ceiling';
  if (spec.mount === 'wall' || getPlacementRole(spec) === 'wall_trim' || /^(decor_|cc0_range_hood)/.test(id) || id === 'liv_frame_art' || id === 'bath_towel_rack' || id === 'town_awning_stripe_4' || id === 'town_sign_hanging') return 'wallmount';
  const small = spec.footprintFt[0] * spec.footprintFt[1] <= 4 && spec.heightFt <= 2.6;
  if (getPlacementRole(spec) === 'surface_prop' ? small : small && !/chair|stool|toilet/.test(id)) return 'tabletop';
  return 'object';
}

/** Footprint box of a whole piece, with its height range. */
export function footprintObb(spec: InteractiveAssetSpec, p: SolidPiece): Obb {
  return {
    x: p.position[0], z: p.position[2], yaw: p.rotationY,
    hx: (spec.footprintFt[0] * (p.scaleX ?? 1)) / 2, hz: spec.footprintFt[1] / 2,
    y0: p.position[1], y1: p.position[1] + spec.heightFt,
  };
}

export type PlacementCheck = { ok: true } | { ok: false; reason: string };
const no = (reason: string): PlacementCheck => ({ ok: false, reason });
const parallel = (a: number, b: number) => Math.abs(Math.sin(a - b)) < 0.12;
const heightsMeet = (a: Obb, b: Obb) => a.y0 < b.y1 - 0.05 && b.y0 < a.y1 - 0.05;

/** The strip in front of and behind a door that must stay clear so it can open and people can walk in. */
export function doorClearance(p: SolidPiece): Obb | null {
  if (!/^arch_door_|^base_wall_arch_opening$/.test(p.specId)) return null;
  return { x: p.position[0], z: p.position[2], yaw: p.rotationY, hx: 1.5, hz: 2.6, y0: 0, y1: 7 };
}

const corners = (o: Obb): [number, number][] => {
  const c = Math.cos(o.yaw), s = Math.sin(o.yaw);
  return [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([i, j]) => {
    const lx = i * o.hx, lz = j * o.hz;
    return [o.x + lx * c + lz * s, o.z - lx * s + lz * c];
  });
};

/** May this piece go here? `items` are the pieces already on the lot. */
export function checkPlacement(piece: SolidPiece, items: readonly SolidPiece[]): PlacementCheck {
  const spec = getInteractiveAssetSpec(piece.specId);
  if (!spec) return no('That item is not in the build menu.');
  const g = ruleGroupOf(spec), me = footprintObb(spec, piece);
  if (corners(me).some(([x, z]) => x < LOT.x0 - 0.35 || x > LOT.x1 + 0.35 || z < LOT.z0 - 0.35 || z > LOT.z1 + 0.35)) {
    return no('That is outside your lot.');
  }
  if (piece.position[1] < -0.05) return no('That is below the ground.');

  let wallsUnder = 0, onWall = false, underRoof = false, onRoof = false;
  let support = g !== 'tabletop' || me.y0 < 0.25;
  for (const it of items) {
    if (it.carriedByVehicleUid || Math.hypot(it.position[0] - me.x, it.position[2] - me.z) > 16) continue;
    const s = getInteractiveAssetSpec(it.specId);
    if (!s) continue;
    const og = ruleGroupOf(s), o = footprintObb(s, it);

    if (og === 'wall') {
      if (g === 'roof' && obbOverlap({ ...me, hx: me.hx + 2.2, hz: me.hz + 2.2 }, o)) wallsUnder++;
      if (g === 'wallmount' && obbOverlap({ ...me, hx: Math.max(0.05, me.hx - 0.1), hz: me.hz + 0.45 }, o)) onWall = true;
    }
    if (og === 'roof' && g === 'ceiling' && obbOverlap(me, { ...o, hx: o.hx + 0.3, hz: o.hz + 0.9 })) underRoof = true;

    if (og === 'roof' && g === 'rooftop' && me.y0 >= 7.4 && obbOverlap({ ...me, hx: 0.1, hz: 0.1 }, o)) onRoof = true;
    if (g === 'rooftop' && og === 'rooftop' && obbOverlap(me, o, 0.12)) return no(`That bumps into the ${s.name}.`);
    if (g === 'floor' && og === 'floor' && obbOverlap(me, o, 0.2)) return no('There is already a floor there.');
    if (g === 'rug' && og === 'rug' && obbOverlap(me, o, 0.1)) return no('There is already a rug there.');
    if (g === 'roof' && og === 'roof' && obbOverlap(me, o, 0.45)) return no('There is already a roof section there.');
    if ((g === 'wall' || g === 'fence') && (og === 'wall' || og === 'fence') && heightsMeet(me, o)) {
      if (parallel(me.yaw, o.yaw) ? obbOverlap(me, o, 0.2) : crossesMiddle(me, o)) return no('There is already a wall there.');
    }
    const solidMe = g === 'object' || g === 'vehicle', solidIt = og === 'object' || og === 'vehicle';
    if (solidMe && solidIt && heightsMeet(me, o) && obbOverlap(me, o, 0.12)) return no(`That bumps into the ${s.name}.`);
    if (solidMe && (og === 'wall' || og === 'fence') && heightsMeet(me, o) && obbOverlap(me, o, 0.12)) return no('That goes through a wall.');
    if ((g === 'wall' || g === 'fence') && solidIt && heightsMeet(me, o) && obbOverlap(me, o, 0.12)) return no(`The ${s.name} is in the way.`);
    if (solidMe) {
      const d = doorClearance(it);
      if (d && obbOverlap(me, d, 0.1)) return no('That blocks the door.');
    }
    if (solidIt) {
      const d = doorClearance(piece);
      if (d && obbOverlap(o, d, 0.1)) return no(`The ${s.name} would block this door.`);
    }
    if (g === 'tabletop') {
      if (og === 'tabletop' && heightsMeet(me, o) && obbOverlap(me, o, 0.08)) return no(`That bumps into the ${s.name}.`);
      if (og === 'wall' && heightsMeet(me, o) && pieceBoxes(it).some((b) => heightsMeet(me, b) && obbOverlap(me, b, 0.1))) return no('That goes through a wall.');
      if (solidIt || og === 'tabletop' || og === 'wallmount') {
        const under = obbOverlap({ ...me, hx: 0.05, hz: 0.05 }, o);
        if (under && me.y0 >= 0.25 && me.y0 >= o.y0 && me.y0 <= o.y1 + 0.35) support = true;
        if (under && me.y0 < 0.25 && solidIt && pieceBoxes(it).some((b) => b.y0 < 0.5 && obbOverlap({ ...me, hx: 0.05, hz: 0.05 }, b))) return no(`That is inside the ${s.name}.`);
      }
    }
  }
  if (g === 'roof' && wallsUnder < 1) return no('A roof needs walls under it.');
  if (g === 'wallmount' && !onWall) return no('That needs a wall behind it.');
  if (g === 'rooftop' && !onRoof) return no('That goes on a roof: build the roof section first.');
  if (g === 'ceiling' && !underRoof) return no('That hangs from a ceiling: build a roof over it first.');
  if (!support) return no('Nothing is holding that up.');
  return { ok: true };
}

/** Two walls at an angle may meet at an end of either one, but not cross through both middles. */
function crossesMiddle(a: Obb, b: Obb): boolean {
  if (!obbOverlap(a, b, 0.05)) return false;
  const along = (o: Obb, x: number, z: number) => Math.abs((x - o.x) * Math.cos(o.yaw) - (z - o.z) * Math.sin(o.yaw));
  const det = Math.sin(a.yaw - b.yaw);
  // Centre-line crossing point: a + ta * da, with da = (cos, −sin).
  const dx = b.x - a.x, dz = b.z - a.z;
  const ta = (dx * -Math.sin(b.yaw) - dz * Math.cos(b.yaw)) / (det || 1e-6);
  const x = a.x + ta * Math.cos(a.yaw), z = a.z - ta * Math.sin(a.yaw);
  return along(a, x, z) < a.hx - 0.7 && along(b, x, z) < b.hx - 0.7;
}
