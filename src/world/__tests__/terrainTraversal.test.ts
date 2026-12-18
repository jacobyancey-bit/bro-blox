import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  BASE_GROUND_Y,
  buildColliderHeights,
  FLAT_PADS,
  getGroundHeight,
  getWalkHeight,
  LOOKOUT_RIDGE_POS,
  TERRAIN_COLLIDER_SEGMENTS,
  TERRAIN_SIZE,
  WEST_HILL_LIGHTHOUSE_POS,
} from '../terrain';
import { WORLD_LANDMARKS } from '../worldPlacements';
import { settleFeetOnGround, type FeetState } from '../../engine/terrainWalk';
import { terrainFollowVelocityY } from '../../engine/vehicleTerrain';
import { installShippedHeightmap } from '../../testing/nodeTestFs';

/**
 * Spec "Heightmap pipeline" test: the avatar walks from the house to the top of Lookout Ridge and
 * back without falling through, getting stuck or jittering, and the bicycle and car stay on the
 * surface. Vehicles run in real Rapier (same version, collider and gravity as the game); the
 * avatar runs the game's own ground-settling code.
 */

const DT = 1 / 60;
const GRAVITY = 28; // <Physics gravity={[0, -28, 0]}> in Scene.tsx
const RIDGE_TOP: [number, number] = [LOOKOUT_RIDGE_POS[0], LOOKOUT_RIDGE_POS[1]];

beforeAll(async () => {
  await installShippedHeightmap();
  await RAPIER.init();
});

/** Fixed colliders exactly as the game builds them: terrain heightfield + town-core slab + lot fence. */
function buildWorld(): RAPIER.World {
  const world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
  const ground = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const n = TERRAIN_COLLIDER_SEGMENTS;
  world.createCollider(
    RAPIER.ColliderDesc.heightfield(n, n, new Float32Array(buildColliderHeights(n)), { x: TERRAIN_SIZE, y: 1, z: TERRAIN_SIZE }),
    ground
  );
  const t = FLAT_PADS.town;
  world.createCollider(
    RAPIER.ColliderDesc.cuboid((t.maxX - t.minX) / 2, 0.5, (t.maxZ - t.minZ) / 2).setTranslation(
      (t.maxX + t.minX) / 2,
      -0.95,
      (t.maxZ + t.minZ) / 2
    ),
    ground
  );
  // Lot fence (NeighborhoodWorld): back rail and side rails
  world.createCollider(RAPIER.ColliderDesc.cuboid(38, 2.5, 0.55).setTranslation(0, 2, -31), ground);
  world.createCollider(RAPIER.ColliderDesc.cuboid(0.55, 2.5, 31).setTranslation(-38, 2, 0), ground);
  world.createCollider(RAPIER.ColliderDesc.cuboid(0.55, 2.5, 31).setTranslation(38, 2, 0), ground);
  return world;
}

/** Drives like DrivableVehicles: yaw-only body, horizontal velocity set each step, gravity keeps vy. */
function drive(
  vehicle: { half: [number, number, number]; mass: number; damping: number; speed: number; spawn: [number, number] },
  route: Array<[number, number]>
) {
  const world = buildWorld();
  const [hx, hy, hz] = vehicle.half;
  const [sx, sz] = vehicle.spawn;
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(sx, getGroundHeight(sx, sz) + 0.6, sz)
      .enabledRotations(false, true, false)
      .setLinearDamping(vehicle.damping)
  );
  world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(0, hy, 0).setMass(vehicle.mass), body);

  let steps = 0;
  let maxBelow = 0;
  let airborneSteps = 0;
  let maxAbove = 0;
  const vys: number[] = [];
  let prevHi: number | null = null;
  for (const [wx, wz] of route) {
    const start = body.translation();
    const budget = Math.ceil(((Math.hypot(wx - start.x, wz - start.z) / vehicle.speed) * 2 + 4) / DT);
    let reached = false;
    for (let i = 0; i < budget; i++) {
      const t = body.translation();
      const dx = wx - t.x;
      const dz = wz - t.z;
      const d = Math.hypot(dx, dz);
      if (d < 2) {
        reached = true;
        break;
      }
      const yaw = Math.atan2(dx, dz);
      body.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true);
      const v = Math.min(vehicle.speed, d * 3);
      const vy = terrainFollowVelocityY(t.x, t.z, t.y, yaw, v, body.linvel().y, hz);
      body.setLinvel({ x: (dx / d) * v, y: vy, z: (dz / d) * v }, true);
      world.step();
      steps++;
      const p = body.translation();
      // The body only yaws, so on a slope its flat bottom rests on the highest ground under its
      // footprint. Clearance = bottom minus that; "below" = bottom sunk under the lowest point.
      const c = Math.cos(yaw);
      const sn = Math.sin(yaw);
      let hiGround = -Infinity;
      let loGround = Infinity;
      for (const [lx, lz] of [[0, 0], [-hx, -hz], [hx, -hz], [-hx, hz], [hx, hz]]) {
        const g = getGroundHeight(p.x + lx * c + lz * sn, p.z - lx * sn + lz * c);
        hiGround = Math.max(hiGround, g);
        loGround = Math.min(loGround, g);
      }
      maxBelow = Math.max(maxBelow, loGround - p.y);
      maxAbove = Math.max(maxAbove, p.y - hiGround);
      if (p.y - hiGround > 0.5) airborneSteps++;
      // Jitter = vertical speed that the ground under the car does not explain
      if (prevHi !== null) vys.push(Math.abs(body.linvel().y - (hiGround - prevHi) / DT));
      prevHi = hiGround;
    }
    expect(reached, `stuck on the way to (${wx}, ${wz}); stopped at (${body.translation().x.toFixed(1)}, ${body.translation().z.toFixed(1)})`).toBe(true);
  }
  vys.sort((a, b) => a - b);
  world.free();
  return { steps, maxBelow, maxAbove, airborneShare: airborneSteps / Math.max(1, steps), vyP95: vys[Math.floor(vys.length * 0.95)] };
}

// The lot is fenced on three sides: out the driveway to Maple St, up East St, past the creek's
// east end, then cross-country up to the ridge top, and the same way home
const VEHICLE_ROUTE: Array<[number, number]> = [
  [8, 40],
  [49, 40],
  [49, -28],
  [42, -62],
  RIDGE_TOP,
  [42, -62],
  [49, -28],
  [49, 40],
  [8, 40],
  [8, 24],
];

describe('Terrain traversal (terrain step 3)', () => {
  it('collider matches the visual heightmap along the routes (within 0.35 units)', () => {
    const world = buildWorld();
    let worst = 0;
    let at = '';
    for (const route of [VEHICLE_ROUTE, [[0, 14.5], RIDGE_TOP] as Array<[number, number]>]) {
      for (let k = 0; k < route.length - 1; k++) {
        const [ax, az] = route[k];
        const [bx, bz] = route[k + 1];
        const len = Math.hypot(bx - ax, bz - az);
        for (let s = 0; s <= len; s += 0.5) {
          const x = ax + ((bx - ax) * s) / len;
          const z = az + ((bz - az) * s) / len;
          const hit = world.castRay(new RAPIER.Ray({ x, y: 200, z }, { x: 0, y: -1, z: 0 }), 400, true);
          if (!hit) continue;
          const y = 200 - hit.timeOfImpact;
          if (y > 0.5) continue; // the fence rails
          const diff = Math.abs(y - getGroundHeight(x, z));
          if (diff > worst) {
            worst = diff;
            at = `(${x.toFixed(1)}, ${z.toFixed(1)})`;
          }
        }
      }
    }
    world.free();
    expect(worst, `largest collider/mesh gap at ${at}`).toBeLessThan(0.35);
  });

  it.each([
    { name: 'bicycle', half: [0.7, 1.3, 2.2] as [number, number, number], mass: 2, damping: 2, speed: 18, spawn: [8, 24] as [number, number] },
    { name: 'hatchback', half: [2.5, 1.7, 4.6] as [number, number, number], mass: 6, damping: 1.5, speed: 30, spawn: [8, 24] as [number, number] },
  ])('the $name drives to the Lookout Ridge top and back on the surface', (v) => {
    const r = drive(v, VEHICLE_ROUTE);
    expect(r.maxBelow, 'fell through the terrain').toBeLessThan(0.35);
    expect(r.airborneShare, 'left the surface for too long').toBeLessThan(0.03);
    expect(r.vyP95, 'vertical jitter').toBeLessThan(6);
  });

  it('the avatar walks (and runs) from the house to the ridge top and back without leaving the ground', () => {
    for (const speed of [8.2, 13.5]) {
      const feet: FeetState = { feetY: 0, velY: 0, grounded: true };
      let x = 0;
      let z = 14.5;
      let maxJump = 0;
      let maxStepDelta = 0;
      let airborne = 0;
      for (const [tx, tz] of [RIDGE_TOP, [0, 14.5] as [number, number]]) {
        for (let i = 0; i < 4000; i++) {
          const dx = tx - x;
          const dz = tz - z;
          const d = Math.hypot(dx, dz);
          if (d < 0.5) break;
          const step = Math.min(d, speed * DT);
          x += (dx / d) * step;
          z += (dz / d) * step;
          // Same order as BuilderController: gravity, then settle on the terrain
          const before = feet.feetY;
          const g = feet.velY < 0 ? 34 * 1.55 : 34;
          feet.velY = Math.max(-60, feet.velY - g * DT);
          feet.feetY += feet.velY * DT;
          settleFeetOnGround(feet, getWalkHeight(x, z));
          const ground = getWalkHeight(x, z);
          expect(feet.feetY, `fell through at (${x.toFixed(1)}, ${z.toFixed(1)})`).toBeGreaterThanOrEqual(ground - 1e-6);
          maxJump = Math.max(maxJump, feet.feetY - ground);
          if (feet.feetY - ground > 0.15) airborne++; // would flip the jump animation on
          maxStepDelta = Math.max(maxStepDelta, Math.abs(feet.feetY - before));
        }
        expect(Math.hypot(tx - x, tz - z), 'stuck before the target').toBeLessThan(0.6);
      }
      expect(airborne, `jump animation flickered ${airborne} frames at speed ${speed}`).toBe(0);
      // Smooth: per-frame height change never more than the horizontal step (slopes under 45°)
      expect(maxStepDelta).toBeLessThanOrEqual(speed * DT + 1e-3);
    }
  });
});

/** True if nothing in the terrain rises above the straight line from a to b. */
function terrainClear(a: [number, number, number], b: [number, number, number]): boolean {
  const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
  for (let s = 1; s < len - 1; s += 0.5) {
    const t = s / len;
    const x = a[0] + (b[0] - a[0]) * t;
    const y = a[1] + (b[1] - a[1]) * t;
    const z = a[2] + (b[2] - a[2]) * t;
    if (getGroundHeight(x, z) > y) return false;
  }
  return true;
}

describe('Views from Lookout Ridge (acceptance checklist)', () => {
  const eye: [number, number, number] = [RIDGE_TOP[0], getGroundHeight(RIDGE_TOP[0], RIDGE_TOP[1]) + 5.3, RIDGE_TOP[1]];
  const lm = (id: string) => WORLD_LANDMARKS.find((l) => l.id === id)!;

  it('sees the galleon masts, the Water Tower and the lighthouse over the terrain', () => {
    const galleon = lm('pirate-galleon');
    const tower = lm('farm-water-tower');
    const [lx, lz] = WEST_HILL_LIGHTHOUSE_POS;
    const targets: Record<string, [number, number, number]> = {
      'galleon masthead': [galleon.x, (galleon.yOverride ?? BASE_GROUND_Y) + galleon.heightFt * 0.9, galleon.z],
      'water tower tank': [tower.x, getGroundHeight(tower.x, tower.z) + tower.heightFt * 0.85, tower.z],
      'lighthouse lantern': [lx, getGroundHeight(lx, lz) + 29, lz],
    };
    for (const [name, p] of Object.entries(targets)) {
      expect(terrainClear(eye, p), `${name} is hidden behind terrain`).toBe(true);
    }
  });
});
