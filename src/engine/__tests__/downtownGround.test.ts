/** Downtown's ground follows the street and parking standards, and stays level where things are built. */
import { describe, expect, it } from 'vitest';
import { DROPS, LADDERS, MAX_REACH_FT, climb, leanSpot, startClimb, stepClimb } from '../downtown/heights';
import { SHELVES, tooSteep } from '../downtown/ground';
import { GAS_PAD, LOOPS, LOOP_LEN, LOT, NEIGHBOUR_HOUSES, SHOPS, SHOP_FRONT_Z, STALLS, loopPose } from '../downtown/layout';
import { channelY, CROWN, CURB_FT, DIPS, DRAINS, GUTTER_Y, PAN_SLOPE, TOWN_FLAT, carStance, curbDist, landY, roadY, surfaceY, walkY } from '../downtown/ground';

const each = (r: { x0: number; x1: number; z0: number; z1: number }, step: number, f: (x: number, z: number) => void) => { for (let x = r.x0; x <= r.x1; x += step) for (let z = r.z0; z <= r.z1; z += step) f(x, z); };

describe('downtown ground', () => {
  it('curbs are 6 in and gutters fall 1:12 to them', () => {
    expect(CURB_FT).toBe(0.5);
    expect(walkY(160, 97, 0) - roadY(0)).toBeCloseTo(0.5, 6);
    expect(roadY(1) - roadY(0)).toBeCloseTo(PAN_SLOPE, 6);
    expect(roadY(10)).toBeGreaterThan(roadY(3)); // crowned: rain runs to the gutter
  });
  it('walks fall toward the street at no more than 2%', () => {
    for (let t = 0; t < 8; t += 0.5) { const s = (walkY(160, 97 - t - 0.5, t + 0.5) - walkY(160, 97 - t, t)) / 0.5; expect(s).toBeGreaterThan(0); expect(s).toBeLessThanOrEqual(0.0201); }
  });
  it('the crossing has flush ramps no steeper than 1:12 on both sides', () => {
    const d = DIPS[0];
    for (const [z, dir] of [[97, -1], [137, 1]]) {
      expect(walkY(d.x, z, 0)).toBeCloseTo(GUTTER_Y, 6);
      for (let t = 0; t < 8; t += 0.5) expect((walkY(d.x, z + dir * (t + 0.5), t + 0.5) - walkY(d.x, z + dir * t, t)) / 0.5).toBeLessThanOrEqual(1 / 12 + 1e-6);
    }
  });
  it('the lot, house pads, shops and fuel stop are level', () => {
    each(LOT, 2, (x, z) => expect(Math.abs(surfaceY(x, z)), `${x},${z}`).toBeLessThan(1e-9));
    for (const h of NEIGHBOUR_HOUSES) each({ x0: h.minX, x1: h.minX + 40, z0: h.minZ, z1: h.minZ + 32 }, 2, (x, z) => expect(Math.abs(surfaceY(x, z) - (h.y ?? 0)), `${x},${z}`).toBeLessThan(1e-9));
    for (const s of SHOPS) each({ x0: s.x0, x1: s.x0 + s.modules * 4, z0: SHOP_FRONT_Z, z1: SHOP_FRONT_Z + 20 }, 2, (x, z) => expect(Math.abs(surfaceY(x, z))).toBeLessThan(1e-9));
    each({ ...GAS_PAD, z0: 149 }, 2, (x, z) => expect(Math.abs(surfaceY(x, z))).toBeLessThan(1e-9));
  });
  it('nothing underfoot jumps, and hills start beyond town and are climbable', () => {
    each({ x0: 42, x1: 398, z0: -98, z1: 228 }, 1, (x, z) => {
      if (SHELVES.some((s) => z > s.z1 - 1.5 && z < s.z1 + 1.8 && x > s.x0 - 28 && x < s.x1 + 28)) return; // rock faces: next test
      if (channelY(x, z) !== null || channelY(x + 1, z) !== null || channelY(x - 1, z) !== null || channelY(x, z + 0.1) !== null || channelY(x, z - 0.1) !== null) return; // the waterway is concrete, not hill: its own test
      const y = surfaceY(x, z);
      expect(Math.abs(surfaceY(x + 0.1, z) - y), `${x},${z}`).toBeLessThan(0.14);
      expect(Math.abs(surfaceY(x, z + 0.1) - y), `${x},${z}`).toBeLessThan(0.14);
      if (landY(x, z) > 0 && curbDist(x, z) < -9) expect(Math.abs(landY(x + 1, z) - landY(x, z)), `${x},${z}`).toBeLessThan(0.65);
    });
    let top = 0; for (let a = 0; a < 6.28; a += 0.1) top = Math.max(top, landY(220 + Math.cos(a) * 260, 64 + Math.sin(a) * 240));
    expect(top).toBeGreaterThan(12); expect(landY(TOWN_FLAT.x0 + 1, 150)).toBe(0);
  });
  it('every rock face needs a ladder, and grass banks let you walk to every shelf', () => {
    for (const s of SHELVES) {
      for (let x = s.x0 + 2; x < s.x1 - 2; x += 2) expect(tooSteep(x, s.z1 + 0.65), `${x}`).not.toBeNull();
      for (const x of [s.x0 - 14, s.x1 + 14]) for (let k = -20; k < 20; k += 1) expect(tooSteep(x + k, (s.z0 + s.z1) / 2), `${x + k}`).toBeNull();
      expect(LADDERS.some((l) => Math.abs(l.y1 - s.y) < 0.1 && Math.abs(l.z - s.z1) < 3)).toBe(true);
    }
    for (const l of LADDERS) { expect(l.y1 - l.y0, l.id).toBeLessThanOrEqual(MAX_REACH_FT); expect(l.y1 - l.y0, l.id).toBeGreaterThan(4); expect(surfaceY(l.x, l.z), l.id).toBeCloseTo(l.y0, 1); }
    for (const d of DROPS) expect(surfaceY(d.x, d.pileZ)).toBeLessThan(d.y - 5);
  });
  it('a climb goes up and down again without a jump in the path', () => {
    for (const l of LADDERS) for (const top of [false, true]) {
      const H = l.y1 - l.y0, s = { x: l.x - Math.sin(l.yaw) * (top ? -l.run - 2.4 : 0.6), y: top ? l.y1 : l.y0, z: l.z - Math.cos(l.yaw) * (top ? -l.run - 2.4 : 0.6) };
      startClimb(l, top, s.x, s.y, s.z, 0); let p = s as { x: number; y: number; z: number }, n = 0;
      while (climb.on && n++ < 2000) { const q = stepClimb(1 / 60, top ? -1 : 1, false); if (q) { expect(Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z), l.id).toBeLessThan(0.16); p = q; } }
      expect(p.y).toBeCloseTo(top ? l.y0 : l.y1, 1); expect(n / 60).toBeLessThan(H); 
    }
  });
  it('your own ladder leans at four to one, only where it reaches', () => {
    const s = SHELVES[0], l = leanSpot(200, s.z1 + 4, Math.PI)!;
    expect((l.y1 - l.y0) / l.run).toBeGreaterThan(3.4); expect((l.y1 - l.y0) / l.run).toBeLessThan(6.8);
    expect(leanSpot(200, 60, Math.PI)).toBeNull(); expect(leanSpot(200, s.z1 + 4, 0)).toBeNull();
  });
  it('traffic stays on the street and off the curb, parked cars too', () => {
    for (const l of ['outer', 'inner'] as const) for (let s = 0; s < LOOP_LEN[l]; s += 1) {
      const p = loopPose(l, s); // both wheels, 3.1 ft either side
      for (const k of [-3.1, 3.1]) expect(curbDist(p.x + Math.cos(p.yaw) * k, p.z - Math.sin(p.yaw) * k), `${l} ${s}`).toBeGreaterThan(0);
    }
    expect(LOOPS.outer.r).toBeGreaterThan(0);
    for (const q of STALLS) { const c = carStance(q.x, q.z, q.yaw); expect(Math.abs(c.roll)).toBeLessThan(0.06); expect(c.y).toBeLessThan(-0.2); }
  });
  it('storm drains sit in the gutter, away from ramps', () => {
    for (const d of DRAINS) { expect(Math.abs(curbDist(d.x, d.z)), `${d.x},${d.z}`).toBeLessThan(0.01); expect(curbDist(d.x + d.nx, d.z + d.nz)).toBeCloseTo(1, 1); for (const r of DIPS) if (Math.abs(d.z - 117) < 21) expect(Math.abs(d.x - r.x)).toBeGreaterThan(r.half + 2); }
    expect(CROWN).toBe(0.02);
  });
});
