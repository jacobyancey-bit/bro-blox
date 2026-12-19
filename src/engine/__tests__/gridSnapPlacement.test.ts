import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SHOWCASE_BLUEPRINTS } from '../../data/blueprints';
import { GENERATED_SHOWCASE_BLUEPRINTS } from '../../data/houseRecipes';
import { getTestSaveFixtureById } from '../../testing/testSaveFixtures';
import type { HouseBlueprint } from '../../types/architecture';
import { evaluateFurniturePlacement } from '../furniturePlacement';
import { auditBlueprint, normalizeBlueprintToGrid } from '../gridCompliance';
import { materializeGrid } from '../houseGrid';
import { worldTiled } from '../../components/canvas/HouseGridLayer';

const clone = (bp: HouseBlueprint): HouseBlueprint => JSON.parse(JSON.stringify(bp));

function furnishedSave(): HouseBlueprint {
  const fx = getTestSaveFixtureById('builder-mode-furnished')!;
  const session = JSON.parse(fx.storage.hearth_and_beam_active_session_v1 as string);
  return session.blueprint as HouseBlueprint;
}

/** Placement verdict for an existing item at its stored position (fine snap = no extra rounding). */
function verdict(bp: HouseBlueprint, id: string) {
  const f = bp.furniture.find((x) => x.id === id)!;
  return evaluateFurniturePlacement({
    type: f.type,
    rawX: f.position[0],
    rawZ: f.position[2],
    rotationY: f.rotationY,
    blueprint: bp,
    ignoreId: f.id,
    fineSnap: true,
  });
}

describe('builder-mode-furnished test save', () => {
  it('every piece is valid exactly where it stands (no overlaps, no wall clipping)', () => {
    const bp = furnishedSave();
    const invalid: string[] = [];
    for (const f of bp.furniture) {
      const r = evaluateFurniturePlacement({
        type: f.type,
        rawX: f.position[0],
        rawZ: f.position[2],
        rotationY: f.rotationY,
        blueprint: bp,
        ignoreId: f.id,
        fineSnap: true,
        exactSpot: true,
      });
      if (!r.valid) invalid.push(`${f.id} (${f.type}): ${r.reason}`);
    }
    expect(invalid).toEqual([]);
  });
});

const HOMES: [string, HouseBlueprint][] = [
  ['builder-mode-furnished', furnishedSave()],
  ...[...SHOWCASE_BLUEPRINTS, ...GENERATED_SHOWCASE_BLUEPRINTS].map((b) => [b.id, b] as [string, HouseBlueprint]),
];

describe('Snap everything to 1/2 ft never breaks a placement', () => {
  for (const [name, home] of HOMES) {
    it(`${name}: every item that was placeable stays placeable (no wall/overlap clipping)`, () => {
      const before = clone(home);
      const after = clone(home);
      materializeGrid(after);
      normalizeBlueprintToGrid(after);
      const broken: string[] = [];
      for (const f of before.furniture) {
        const was = verdict(before, f.id);
        const now = verdict(after, f.id);
        if (was.valid && !now.valid) broken.push(`${f.id} (${f.type}): ${now.reason}`);
      }
      expect(broken).toEqual([]);
      // Wall-backed pieces that were flush stay flush: the placement engine leaves them where they are
      const drifted: string[] = [];
      for (const f of before.furniture) {
        const was = verdict(before, f.id);
        const wasFlush =
          was.valid && !!was.snappedWallLabel && Math.hypot(was.position[0] - f.position[0], was.position[2] - f.position[2]) < 1e-3;
        if (!wasFlush) continue;
        const g = after.furniture.find((x) => x.id === f.id)!;
        const now = verdict(after, f.id);
        const d = Math.hypot(now.position[0] - g.position[0], now.position[2] - g.position[2]);
        if (d > 1e-3) drifted.push(`${f.id} ${d.toFixed(3)}`);
      }
      expect(drifted).toEqual([]);
      expect(auditBlueprint(after).filter((r) => r.status !== 'ok').map((r) => r.id)).toEqual([]);
    });
  }
});

describe('Grid layer texture copies', () => {
  it('re-tiles a copy and never changes the shared texture other meshes use', () => {
    const shared = new THREE.Texture();
    shared.repeat.set(4, 4);
    shared.offset.set(0.25, 0);
    const copy = worldTiled(shared)!;
    expect(copy).not.toBe(shared);
    expect(copy.repeat.toArray()).toEqual([1, 1]);
    expect(shared.repeat.toArray()).toEqual([4, 4]);
    expect(shared.offset.toArray()).toEqual([0.25, 0]);
    expect(worldTiled(shared)).toBe(copy); // one copy per texture, reused
  });
});
