import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { computeAtmosphereForHour } from '../atmosphereLighting';
import { retargetUalClipForPackRig } from '../animationRetargeter';
import { ROOM_STARTER_SETS } from '../../data/roomStarterSets';

describe('Continuous Atmosphere & Sun Arc (Phase C)', () => {
  it('moves the sun continuously from East at sunrise to overhead at noon to West at sunset', () => {
    const sunrise = computeAtmosphereForHour(6.5, 1);
    const noon = computeAtmosphereForHour(12.5, 1);
    const sunset = computeAtmosphereForHour(18.5, 1);

    expect(sunrise.sunPosition[0]).toBeGreaterThan(25); // East (+X)
    expect(noon.sunPosition[1]).toBeGreaterThan(sunrise.sunPosition[1]); // Highest at noon
    expect(sunset.sunPosition[0]).toBeLessThan(-25); // West (-X)
    expect(noon.isNight).toBe(false);
    expect(noon.windowGlow).toBe(0);
  });

  it('enables stars and warm glowing house windows at night', () => {
    const midnight = computeAtmosphereForHour(23.0, 1);
    expect(midnight.isNight).toBe(true);
    expect(midnight.showStars).toBe(true);
    expect(midnight.windowGlow).toBeGreaterThan(0.8);
  });
});

describe('UAL1 Animation Bone Retargeter (Phase B3)', () => {
  it('retargets UAL1 quaternion tracks to Ultimate Animated Character Pack bones and strips position tracks', () => {
    const rotTrack = new THREE.QuaternionKeyframeTrack('upperarm_l.quaternion', [0, 1], [0, 0, 0, 1, 0, 0.5, 0, 0.866]);
    const posTrack = new THREE.VectorKeyframeTrack('pelvis.position', [0, 1], [0, 0, 0, 0, 0, 5]);
    const missingTrack = new THREE.QuaternionKeyframeTrack('index_01_l.quaternion', [0, 1], [0, 0, 0, 1, 0, 0, 0, 1]);

    const source = new THREE.AnimationClip('Crouch_Idle_Loop', 1, [rotTrack, posTrack, missingTrack]);
    const targetBones = new Set(['Hips', 'Abdomen', 'Torso', 'UpperArm.L', 'Head']);

    const retargeted = retargetUalClipForPackRig(source, targetBones);
    expect(retargeted).not.toBeNull();
    expect(retargeted!.tracks.length).toBe(1);
    expect(retargeted!.tracks[0].name).toBe('UpperArm.L.quaternion');
  });
});

describe('One-Click Room Starter Sets (Phase D)', () => {
  it('provides 3 curated non-empty room starter sets with valid coordinates inside the starter home', () => {
    expect(ROOM_STARTER_SETS.length).toBe(3);
    for (const set of ROOM_STARTER_SETS) {
      expect(set.pieces.length).toBeGreaterThanOrEqual(4);
      for (const p of set.pieces) {
        expect(Math.abs(p.position[0])).toBeLessThanOrEqual(9.5);
        expect(Math.abs(p.position[2])).toBeLessThanOrEqual(7.5);
      }
    }
  });
});
