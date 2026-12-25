/** Radio stations, the songs on them, and how each car takes the music player. */
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PLAYER_SONGS, STYLES, TOWN_SONGS, score, songSeconds, songUrl } from '../composer';
import { CARS_WITHOUT_RADIO, CAR_RADIO, LINKS, mountAt } from '../carMusic';
import { APPROVED_VEHICLES, townCar } from '../vehicleRules';
import { MP3_SOURCE, VEHICLE_RADIO_STATIONS, onAirAt, stationList, wrapStation } from '../vehicleRadio';

describe('town music', () => {
  it('gives every station of music its own songs, each mixed to a file', () => {
    for (const s of VEHICLE_RADIO_STATIONS) if (s.id !== 'off' && s.id !== 'mp3') expect(stationList(s.id).length, s.name).toBeGreaterThanOrEqual(2);
    for (const s of [...TOWN_SONGS, ...Object.values(PLAYER_SONGS)]) expect(fs.existsSync(`public${songUrl(s)}`), s.id).toBe(true);
    expect(Object.keys(STYLES)).toHaveLength(8);
  });
  it('writes songs that keep playing: no silent bar, no wild notes', () => {
    for (const s of TOWN_SONGS) {
      const q = score(s), all = [...q.comp, ...q.lead, ...q.bass], beat = q.seconds / 24;
      for (let b = 0; b < 24; b++) expect(all.some((n) => n.t >= b * beat - 0.01 && n.t < (b + 1) * beat), `${s.id} bar ${b}`).toBe(true);
      expect(Math.min(...all.map((n) => n.m))).toBeGreaterThan(22); expect(Math.max(...all.map((n) => n.m))).toBeLessThan(96);
    }
  });
  it('plays the songs you add, in order, round and round', () => {
    const mine = [{ id: 'a', title: 'A', artist: 'x', seconds: 100 }, { id: 'b', title: 'B', artist: 'x', seconds: 50 }], list = stationList('rock', mine);
    expect(list.map((s) => s.id)).toEqual(['a', 'b']);
    expect(onAirAt(list, 10)).toEqual({ index: 0, into: 10 }); expect(onAirAt(list, 120)).toEqual({ index: 1, into: 20 }); expect(onAirAt(list, 160)).toEqual({ index: 0, into: 10 });
    expect(wrapStation(MP3_SOURCE + 1)).toBe(0); expect(wrapStation(-1)).toBe(MP3_SOURCE); expect(songSeconds(TOWN_SONGS[0])).toBeGreaterThan(30);
  });
  it('fits every approved car with a radio, a mount and a port the plug really goes in', () => {
    expect(CARS_WITHOUT_RADIO).toEqual([]);
    for (const { id } of APPROVED_VEHICLES) {
      const c = CAR_RADIO[id], m = mountAt(id), d = townCar(id).driver;
      expect(LINKS[c.link]).toBeTruthy();
      // No USB port in the car means an adapter, and a USB port means none.
      expect(!!c.adapter, id).toBe(c.power === '12v');
      expect(c.cable).toContain(c.power === 'usb-c' ? 'Type C to type C' : 'Type A to type C');
      expect(Math.hypot(m[0] - d[0], m[2] - d[2]), id).toBeLessThan(2.9);
    }
  });
});
