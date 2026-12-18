import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  computeAtmosphereForHour,
  horizonRingColors,
  HORIZON_FAR_RADIUS,
  HORIZON_NEAR_RADIUS,
} from '../atmosphereLighting';
import { aerialFogColor, applyHeightFog, heightFogFactor, type Rgb, type Vec3 } from '../heightFog';

// useClockStore.jumpToTimeOfDay preset hours
const PRESETS = [
  { name: 'Bright Morning', hour: 9.5 },
  { name: 'Golden Sunset', hour: 18.2 },
  { name: 'Cozy Night', hour: 22.5 },
] as const;

/** Hex → the output-space (sRGB) floats the fog shader mixes in. */
function srgb(hex: string): Rgb {
  const c = new THREE.Color(hex);
  const out = { r: 0, g: 0, b: 0 };
  c.getRGB(out as THREE.RGB, THREE.SRGBColorSpace);
  return [out.r, out.g, out.b];
}

/** Share of blue in the colour: higher = bluer, independent of brightness. */
const blueShare = (c: Rgb) => c[2] / Math.max(1e-6, c[0] + c[1] + c[2]);

const TOWN_EYE: Vec3 = [0, 4, 20];

describe('Height fog and horizon ring (terrain step 2)', () => {
  it.each(PRESETS)('$name: distant hills turn bluer and hazier', ({ hour }) => {
    const atm = computeAtmosphereForHour(hour, 1);
    const fog = srgb(atm.fogColor);
    const ring = horizonRingColors(atm.fogColor, atm.isNight);

    // Same bearing (north), increasing distance, ridge-top heights
    const hill: Vec3 = [0, 18, -90];
    const near: Vec3 = [0, 32, -HORIZON_NEAR_RADIUS];
    const far: Vec3 = [0, 45, -HORIZON_FAR_RADIUS];

    const fHill = heightFogFactor(TOWN_EYE, hill, atm.fogDensity);
    const fNear = heightFogFactor(TOWN_EYE, near, atm.fogDensity);
    const fFar = heightFogFactor(TOWN_EYE, far, atm.fogDensity);
    expect(fNear).toBeGreaterThan(fHill);
    expect(fFar).toBeGreaterThan(fNear);
    expect(fFar).toBeLessThan(0.97); // still a visible silhouette, not lost in the fog

    // The haze colour itself cools with distance (aerial perspective), without greying out
    const farHaze = aerialFogColor(fog, HORIZON_FAR_RADIUS);
    expect(blueShare(farHaze)).toBeGreaterThan(blueShare(fog));

    const nearSeen = applyHeightFog(srgb(ring.near), fog, TOWN_EYE, near, atm.fogDensity);
    const farSeen = applyHeightFog(srgb(ring.far), fog, TOWN_EYE, far, atm.fogDensity);
    expect(blueShare(farSeen)).toBeGreaterThan(blueShare(nearSeen));

    // The far layer is lighter than the near layer (daytime presets; at night both stay dark)
    const luma = (c: Rgb) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    if (!atm.isNight) expect(luma(farSeen)).toBeGreaterThan(luma(nearSeen));
  });

  it.each(PRESETS)('$name: hilltops look clear and valleys hazy', ({ hour }) => {
    const { fogDensity } = computeAtmosphereForHour(hour, 1);
    // Looking 120 units across the town from a West Hill top vs from the ground
    const fromHill = heightFogFactor([-116, 24, -12], [0, 0, -12], fogDensity);
    const fromGround = heightFogFactor([-116, 1.2, -12], [4, 0, -12], fogDensity);
    expect(fromHill).toBeLessThan(fromGround);
    // Same distance from a ground eye: the creek bed is hazier than a ridge top
    const valley = heightFogFactor(TOWN_EYE, [0, -1.5, -80], fogDensity);
    const ridgeTop = heightFogFactor(TOWN_EYE, [0, 20, -80], fogDensity);
    expect(valley).toBeGreaterThan(ridgeTop);
  });

  it('sets a fog colour and density per preset: pale blue, peach, deep navy', () => {
    const [morning, sunset, night] = PRESETS.map((p) => computeAtmosphereForHour(p.hour, 1));
    const m = srgb(morning.fogColor);
    const s = srgb(sunset.fogColor);
    const n = srgb(night.fogColor);
    expect(m[2]).toBeGreaterThan(m[0]); // pale blue
    expect(Math.min(...m)).toBeGreaterThan(0.75);
    expect(s[0]).toBeGreaterThan(s[2]); // peach
    expect(s[0]).toBeGreaterThan(s[1]);
    expect(n[2]).toBeGreaterThan(n[0]); // navy
    expect(Math.max(...n)).toBeLessThan(0.3);
    expect(night.fogDensity).toBeGreaterThan(sunset.fogDensity);
    expect(sunset.fogDensity).toBeGreaterThan(morning.fogDensity);
  });
});
