import { describe, expect, it } from 'vitest';
import { MAPLE_ST, createTraffic, loopLength, loopPose, stepTraffic, stopBars, idmAccel, TRAFFIC_TUNING } from '../trafficSim';

const run = (st: ReturnType<typeof createTraffic>, seconds: number, player: Parameters<typeof stepTraffic>[2] = null, onStep?: () => void) => {
  for (let t = 0; t < seconds; t += 1 / 30) {
    stepTraffic(st, 1 / 30, player);
    onStep?.();
  }
};

describe('car loop geometry', () => {
  it('is continuous and drives on the right', () => {
    const L = MAPLE_ST;
    const len = loopLength(L);
    let prev = loopPose(L, 0);
    for (let s = 0.5; s < len; s += 0.5) {
      const p = loopPose(L, s);
      expect(Math.hypot(p.x - prev.x, p.z - prev.z)).toBeLessThan(0.6);
      prev = p;
    }
    // Eastbound (+X, yaw +90 deg) on the south lane; facing +X the right hand is +Z.
    expect(loopPose(L, 10)).toMatchObject({ seg: 'east', z: L.zEast });
    expect(L.zEast).toBeGreaterThan(L.zWest);
    expect(stopBars(L)).toHaveLength(4);
  });
  it('IDM brakes for a close stopped leader and is free otherwise', () => {
    expect(idmAccel(20, 22, null)).toBeGreaterThan(0);
    expect(idmAccel(20, 22, 10, 0)).toBeLessThan(-TRAFFIC_TUNING.bComf);
  });
});

describe('traffic scene', () => {
  it('cars stop at every stop bar, never touch each other, and keep moving round the loop', () => {
    const st = createTraffic(1);
    const startS = st.cars.map((c) => c.s);
    let travelled = 0;
    run(st, 60, null, () => { travelled += st.cars[0].v / 30; });
    expect(st.stats.stops).toBeGreaterThanOrEqual(8);
    expect(st.stats.minCarGap).toBeGreaterThan(2);
    expect(travelled).toBeGreaterThan(loopLength(MAPLE_ST) * 0.8);
    expect(st.cars.map((c) => c.s)).not.toEqual(startS);
  });

  it('a car yields to the player standing in its lane and goes on once she leaves', () => {
    const st = createTraffic(2, MAPLE_ST, 1, 0);
    const car = st.cars[0];
    car.s = 2; // eastbound near x0
    const player = { id: 'player', x: -20, z: MAPLE_ST.zEast };
    let minGap = Infinity;
    run(st, 12, player, () => {
      const front = car.pose.x + car.length / 2;
      if (car.pose.seg === 'east') minGap = Math.min(minGap, player.x - front);
    });
    expect(car.v).toBeLessThan(0.3);
    expect(minGap).toBeGreaterThan(2);
    run(st, 8, { id: 'player', x: -20, z: 20 });
    expect(car.pose.x).toBeGreaterThan(-15);
  });

  it('walkers keep personal space, react to the player and cross only when safe', () => {
    const st = createTraffic(3);
    // Player stands on the sidewalk facing west so walkers come to her.
    const player = { id: 'player', x: 0, z: 32, yaw: -Math.PI / 2 };
    let carOverWalker = 0;
    run(st, 90, player, () => {
      for (const w of st.walkers) for (const c of st.cars) {
        if (Math.abs(c.pose.x - w.x) < c.length / 2 && Math.abs(c.pose.z - w.z) < 3) carOverWalker++;
      }
    });
    expect(st.stats.minPersonGap).toBeGreaterThan(1.2);
    expect(st.stats.waves).toBeGreaterThan(0);
    expect(st.stats.asides).toBeGreaterThan(0);
    expect(st.stats.crossings).toBeGreaterThan(0);
    expect(carOverWalker).toBe(0);
    for (const w of st.walkers) {
      // On the sidewalk, the crosswalks or the far curb, never in the lots or mid-block road.
      const onWalk = w.z >= 29 && w.z <= 35;
      const onCross = MAPLE_ST.crosswalks.some((c) => Math.abs(w.x - c) < MAPLE_ST.crosswalkHalfW + 1) && w.z <= MAPLE_ST.farCurbZ + 0.5;
      expect(onWalk || onCross, `${w.id} at ${w.x.toFixed(1)},${w.z.toFixed(1)} ${w.mode}`).toBe(true);
    }
  });

  it('all agents are base-avatar NPCs with unique looks', () => {
    const st = createTraffic(4);
    const looks = new Set([...st.walkers.map((w) => JSON.stringify(w.npc.appearance.avatar)), ...st.cars.map((c) => JSON.stringify(c.driver.appearance.avatar))]);
    expect(looks.size).toBe(12);
  });
});
