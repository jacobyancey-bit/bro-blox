import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ART_ON, FOUNTAINS, GARDEN, GARDEN_SOLIDS, HOUSE_NUMBERS, KEEP_CLEAR, POOLS, SPRINKLERS, sprinklerOn } from '../downtown/gardens';
import { DROPS, LADDERS } from '../downtown/heights';
import { LOT, NEIGHBOUR_HOUSES, ROADS, SIDEWALKS, TOWN_PIECES, inRect } from '../downtown/layout';
import { surfaceY } from '../downtown/ground';
import { pickStance, STANCES } from '../downtown/flashlight';
import { BUILT_PARTS } from '../../data/assets/built_parts';

const PATH = /^garden_path_/;
describe('gardens', () => {
  it('has a path all the way round every house', () => {
    for (const h of NEIGHBOUR_HOUSES) {
      // Walk the ring: every spot is within a step of a paving piece, or on the city sidewalk behind Oak Street homes.
      const hill = (h.y ?? 0) > 0, back = hill ? -3.3 : -4.5, ring: [number, number][] = [];
      for (let t = 0; t <= 1; t += 0.02) ring.push([h.minX - 4.9 + t * 41.8, h.minZ + 31.2], [h.minX - 4.9, h.minZ + back + t * 34], [h.minX + 36.9, h.minZ + back + t * 34], [h.minX - 1 + t * 34, h.minZ + back]);
      for (const [x, z] of ring) {
        const near = Math.min(...GARDEN.filter((p) => PATH.test(p.id)).map((p) => Math.hypot(p.x - x, p.z - z))), walk = SIDEWALKS.some((s) => inRect(s, x, z, 1.2));
        expect(near < 4.6 || walk, `${h.minX}: ${x.toFixed(1)}, ${z.toFixed(1)} is ${near.toFixed(1)} ft from the path`).toBe(true);
      }
    }
  });
  it('gives every house a hose on its tap, a number, a meter and flowers', () => {
    for (const h of NEIGHBOUR_HOUSES) for (const id of ['garden_hose_wall_set', 'wallart_house_number', 'wallart_electric_meter', 'wallart_window_box', 'garden_bed_long_8', 'garden_urn_planter'])
      expect(GARDEN.some((p) => p.id === id && Math.abs(p.x - h.minX - 16) < 22 && Math.abs(p.z - h.minZ - 12) < 20), `${id} at ${h.minX}`).toBe(true);
    expect(new Set(HOUSE_NUMBERS.map((n) => n.text)).size).toBe(NEIGHBOUR_HOUSES.length);
  });
  it('keeps solid things out of streets, sidewalks, the player\'s lot, ladders and landing spots', () => {
    for (const s of GARDEN_SOLIDS) {
      const r = Math.min(s.hx, s.hz); for (const q of [...ROADS, ...SIDEWALKS, LOT]) expect(inRect(q, s.x, s.z, r - 0.3), `${s.x}, ${s.z}`).toBe(false);
      for (const l of LADDERS) expect(Math.hypot(s.x - l.x, s.z - l.z)).toBeGreaterThan(Math.max(s.hx, s.hz) + 1.5);
      for (const d of DROPS) expect(Math.hypot(s.x - d.x, s.z - d.pileZ)).toBeGreaterThan(Math.max(s.hx, s.hz) + 3.4);
    }
    expect(KEEP_CLEAR.ladders).toBe(LADDERS);
  });
  it('does not stand things on top of benches, lamps, palms and tables', () => {
    const own = /^(cc0_park_bench|ext_table_picnic|cc0_palm|ext_planter_box|ext_lantern_post|street_light|cc0_bus)/;
    for (const s of GARDEN_SOLIDS) for (const p of TOWN_PIECES) if (own.test(p.specId) && Math.abs(p.position[1] - s.y0) < 3)
      expect(Math.hypot(p.position[0] - s.x, p.position[2] - s.z), `${p.specId} at ${p.position[0]}, ${p.position[2]}`).toBeGreaterThan(Math.min(s.hx, s.hz) + 1.2);
  });
  it('lies flat on the ground and keeps pools shallow and level', () => {
    for (const p of GARDEN) if (PATH.test(p.id)) expect(Math.abs(p.y + 0.09 - surfaceY(p.x, p.z))).toBeLessThan(0.05);
    for (const p of POOLS) { expect(p.water * 12).toBeLessThanOrEqual(24); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) expect(Math.abs(surfaceY(p.x + a * 7, p.z + b * 4.5) - p.y), `pool ${p.x}`).toBeLessThan(0.35); }
    expect(FOUNTAINS.length).toBeGreaterThan(0);
  });
  it('runs the sprinklers in turns by day and never at night', () => {
    for (const s of SPRINKLERS) { const on = Array.from({ length: 360 }, (_, i) => sprinklerOn(s, i / 10, 0)); expect(Math.max(...on)).toBe(1); expect(Math.min(...on)).toBe(0); expect(sprinklerOn(s, 5, 1)).toBe(0); }
  });
  it('hangs signs at eye height with a real picture on each', () => {
    for (const p of GARDEN) { const a = ART_ON[p.id]; if (!a) continue; expect(existsSync(`public/textures/wall_art/${a.art}.jpg`)).toBe(true); const base = p.y >= 10 ? (p.y >= 20 ? 20 : 10) : 0, mid = p.y - base + a.mid; if (!/mural/.test(p.id)) { expect(mid, p.id).toBeGreaterThan(4.2); expect(mid, p.id).toBeLessThan(5.9); } }
  });
  it('is all in the build menu', () => { for (const id of new Set(GARDEN.map((p) => p.id))) if (/^(garden|pool|wallart)_/.test(id)) expect(BUILT_PARTS.some((b) => b.id === id), id).toBe(true); });
});
describe('flashlight stances', () => {
  it('follow where you look and how you move', () => {
    const D = Math.PI / 180, at = (speed: number, pitch: number, crouched = false, was: keyof typeof STANCES = 'low') => pickStance({ speed, pitch: pitch * D, crouched }, was);
    expect(at(3, -20)).toBe('low'); expect(at(0, 2)).toBe('shoulder'); expect(at(0, 30)).toBe('high'); expect(at(0, -50)).toBe('inspect'); expect(at(0, -20, true)).toBe('crouch'); expect(at(12, 0)).toBe('run');
    // No flicker on a line: the hold in use lasts a little past it.
    expect(at(0, -6.5, false, 'shoulder')).toBe('shoulder'); expect(at(0, -6.5)).toBe('low');
  });
});
