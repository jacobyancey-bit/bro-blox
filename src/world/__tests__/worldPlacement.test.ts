import { beforeAll, describe, expect, it } from 'vitest';
import {
  ANIMAL_SURFACES,
  BASE_GROUND_Y,
  COVE_CENTER,
  COVE_WATER_Y,
  FLAT_PADS,
  getGroundHeight,
  getSurface,
  getTerrainSource,
  isFlatPad,
  isRoadPoint,
  LOOKOUT_RIDGE_POS,
  type SurfaceType,
  WEST_HILL_LIGHTHOUSE_POS,
} from '../terrain';
import { WORLD_ANIMALS, WORLD_LANDMARKS, type WorldLandmarkPlacement } from '../worldPlacements';
import { installShippedHeightmap } from '../../testing/nodeTestFs';

/**
 * World placement rules (spec: "Ground height and placement rules").
 * Every landmark, ship, dock, prop and animal spawn is checked against the allowed-surface
 * table on the SHIPPED heightmap (public/terrain/maple_creek_height.png), the same data the
 * game decodes at startup. It fails the build if any object breaks its rule.
 */

beforeAll(async () => {
  await installShippedHeightmap();
});

/** World-space footprint sample points: centre, 4 rotated corners and 4 rotated edge midpoints. */
function footprintPoints(lm: WorldLandmarkPlacement): Array<[number, number]> {
  const [hw, hd] = lm.halfExtents;
  const r = lm.rotationY ?? 0;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  const local: Array<[number, number]> = [
    [0, 0],
    [-hw, -hd],
    [hw, -hd],
    [-hw, hd],
    [hw, hd],
    [0, -hd],
    [0, hd],
    [-hw, 0],
    [hw, 0],
  ];
  // three.js rotation.y: x' = x cos + z sin, z' = -x sin + z cos
  return local.map(([lx, lz]) => [lm.x + lx * cos + lz * sin, lm.z - lx * sin + lz * cos]);
}

function fmt([x, z]: [number, number]): string {
  return `(${x.toFixed(1)}, ${z.toFixed(1)})`;
}

describe('terrain', () => {
  it('reads the shipped heightmap', () => {
    expect(getTerrainSource()).toBe('heightmap');
  });

  it('hills rise outside the pads; Lookout Ridge and the lighthouse hill are the high points', () => {
    expect(getGroundHeight(LOOKOUT_RIDGE_POS[0], LOOKOUT_RIDGE_POS[1]) - BASE_GROUND_Y).toBeGreaterThan(17);
    expect(getGroundHeight(WEST_HILL_LIGHTHOUSE_POS[0], WEST_HILL_LIGHTHOUSE_POS[1]) - BASE_GROUND_Y).toBeGreaterThan(22);
    expect(getGroundHeight(COVE_CENTER[0], COVE_CENTER[1])).toBeLessThan(COVE_WATER_Y - 0.5);
  });

  it('every flat pad point sits at BASE_GROUND_Y', () => {
    for (const [name, p] of Object.entries(FLAT_PADS)) {
      for (let x = p.minX; x <= p.maxX; x += 2) {
        for (let z = p.minZ; z <= p.maxZ; z += 2) {
          expect(getGroundHeight(x, z), `${name} pad point (${x}, ${z})`).toBeCloseTo(BASE_GROUND_Y, 4);
        }
      }
    }
  });
});

describe('roads', () => {
  it('cross streets stop at the town pad and never cross the creek, cove or farm pads', () => {
    for (let x = -80; x <= 90; x += 1) {
      for (let z = -80; z <= -35; z += 1) {
        expect(isRoadPoint(x, z), `road at (${x}, ${z}) north of the town pad`).toBe(false);
      }
    }
  });

  it('knows about every street NeighborhoodWorld draws', () => {
    expect(isRoadPoint(0, 46)).toBe(true); // Maple St
    expect(isRoadPoint(-49, 0)).toBe(true); // West St
    expect(isRoadPoint(49, 0)).toBe(true); // East St
    expect(isRoadPoint(-49, 100)).toBe(true);
    expect(isRoadPoint(24, 21)).toBe(true); // default driveway
  });
});

describe('world placement rules (shipped heightmap)', () => {
  const t = { getSurface };
  {

    it('places every building inside a flat pad on grass or path (never road or water)', () => {
      const buildings = WORLD_LANDMARKS.filter((l) => l.kind === 'building');
      expect(buildings.length).toBeGreaterThan(0);
      for (const b of buildings) {
        for (const pt of footprintPoints(b)) {
          const surface = t.getSurface(pt[0], pt[1]);
          expect(isFlatPad(pt[0], pt[1]), `${b.id} point ${fmt(pt)} must be on a flat pad`).toBe(true);
          expect(['grass', 'path'], `${b.id} point ${fmt(pt)} landed on ${surface}`).toContain(surface);
        }
      }
    });

    it('places every ship 100% in water across its whole rotated footprint', () => {
      const ships = WORLD_LANDMARKS.filter((l) => l.kind === 'ship');
      expect(ships.length).toBeGreaterThan(0);
      for (const s of ships) {
        for (const pt of footprintPoints(s)) {
          expect(t.getSurface(pt[0], pt[1]), `${s.id} point ${fmt(pt)} must be in water`).toBe('water');
        }
      }
    });

    it('places every dock so its footprint straddles water and dry bank', () => {
      const docks = WORLD_LANDMARKS.filter((l) => l.kind === 'dock');
      expect(docks.length).toBeGreaterThan(0);
      for (const d of docks) {
        const surfaces = footprintPoints(d).map(([x, z]) => t.getSurface(x, z));
        expect(surfaces.includes('water'), `${d.id} must touch water (${surfaces.join(',')})`).toBe(true);
        expect(
          surfaces.some((s) => s !== 'water' && s !== 'road'),
          `${d.id} must touch dry bank (${surfaces.join(',')})`
        ).toBe(true);
      }
    });

    it('keeps every static prop on land (never water or road)', () => {
      for (const p of WORLD_LANDMARKS.filter((l) => l.kind === 'prop')) {
        for (const pt of footprintPoints(p)) {
          const surf = t.getSurface(pt[0], pt[1]);
          expect(['water', 'road'], `${p.id} point ${fmt(pt)} landed on ${surf}`).not.toContain(surf);
        }
      }
    });

    it('keeps every animal and NPC body, at every point of its patrol, on grass, path or sand', () => {
      const check = (id: string, x: number, z: number, r: number) => {
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          const px = x + Math.cos(a) * r;
          const pz = z + Math.sin(a) * r;
          const surf: SurfaceType = t.getSurface(px, pz);
          expect(ANIMAL_SURFACES.has(surf), `${id} at ${fmt([px, pz])} stands on ${surf}`).toBe(true);
        }
      };
      for (const a of WORLD_ANIMALS) {
        const steps = a.patrolRadius > 0 ? 24 : 1;
        for (let i = 0; i < steps; i++) {
          const ang = (i / steps) * Math.PI * 2;
          const cx = a.x + Math.cos(ang) * a.patrolRadius;
          const cz = a.z + Math.sin(ang) * a.patrolRadius;
          check(a.id, cx, cz, a.bodyRadiusFt);
        }
      }
    });
  }
});
