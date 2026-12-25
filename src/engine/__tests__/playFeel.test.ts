/** What the owner felt while playing: hands on the wheel, steps that land with the foot, people who answer out loud. */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import fs from 'node:fs';
import { handOnRim } from '../avatarReach';
import { landed, strikesFrom } from '../footfall';
import { allSpoken, CHATS, chatsLeft } from '../downtown/chats';
import { CAST, castById } from '../downtown/cast';
import { FEELINGS } from '../faceRig';
import { hasRecording, lineKey } from '../avatarVoice';
import { townCar, APPROVED_VEHICLES } from '../vehicleRules';
import { programKey } from '../../components/canvas/ShaderWarmup';
import recorded from '../../data/voiceLines.json';

describe('hands on the wheel', () => {
  it('turn the same way as the rim in every car', () => {
    for (const v of APPROVED_VEHICLES) {
      const n = new THREE.Vector3(...(townCar(v.id).wheel.n as [number, number, number])).normalize(), left = new THREE.Vector3(1, 0, 0), up = new THREE.Vector3().crossVectors(n, left).negate();
      if (up.y < 0) up.negate();
      const at = (a: number) => left.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a));
      for (const side of [1, -1] as const) for (const steer of [-0.6, 0.3, 0.6]) {
        const rim = at(handOnRim(side, 0)).applyAxisAngle(n, steer);
        expect(rim.distanceTo(at(handOnRim(side, steer))), `${v.id} ${side} ${steer}`).toBeLessThan(0.02);
      }
    }
  });
});
describe('footsteps', () => {
  const N = 48, h = (p: number) => Array.from({ length: N }, (_, i) => Math.max(0, Math.sin(((i / N - p + 1) % 1) * Math.PI * 2)));
  it('finds where each foot comes down', () => {
    const s = strikesFrom(h(0.1), h(0.6));
    expect(s.l).toBeGreaterThan(0.55); expect(s.l).toBeLessThan(0.62); expect(Math.abs(((s.r - s.l + 1) % 1) - 0.5)).toBeLessThan(0.02);
  });
  it('makes one sound a landing, left and right in turn, at any frame rate', () => {
    for (const dt of [0.004, 0.017, 0.05, 0.11]) {
      let p = 0.2; const got: string[] = [];
      for (let t = 0; t < 10; t += dt) { const q = (p + dt) % 1, f = landed(p, q, { l: 0.6, r: 0.1 }); if (f) got.push(f); p = q; }
      expect(Math.abs(got.length - 20)).toBeLessThanOrEqual(1);
      got.forEach((f, i) => i && expect(f).not.toBe(got[i - 1]));
    }
  });
});
describe('talking', () => {
  it('everyone has three things to ask, with a real face for each', () => {
    for (const c of CAST) { expect(CHATS[c.id].length, c.id).toBe(3); for (const q of CHATS[c.id]) expect(FEELINGS[q.feeling]).toBeDefined(); expect(chatsLeft(c.id, [0]).map((q) => q.i)).toEqual([1, 2]); }
  });
  it('every line is recorded, and the file is there', () => {
    const none = allSpoken().filter((q) => !hasRecording(castById(q.npc).name, q.text) || !fs.existsSync(`public/audio/voices/${lineKey(castById(q.npc).name, q.text)}.mp3`));
    expect(none.map((q) => `${q.npc}: ${q.text}`), 'run scripts/voices/lines.mjs then record.py').toEqual([]);
    expect(Object.keys(recorded).length).toBe(allSpoken().length);
  });
});
it('objects that need their own shader get their own key', () => {
  const m = new THREE.MeshStandardMaterial(), a = new THREE.Mesh(new THREE.BoxGeometry(), m), b = new THREE.InstancedMesh(a.geometry, m, 2);
  expect(programKey(a, m)).toBe(programKey(new THREE.Mesh(a.geometry, m), m)); expect(programKey(a, m)).not.toBe(programKey(b as never, m));
});
