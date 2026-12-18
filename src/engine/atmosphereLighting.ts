import * as THREE from 'three';
import { aerialFogColor, type Rgb } from './heightFog';

export interface AtmosphereState {
  bgColor: string;
  fogColor: string;
  /** FogExp2 density for the height fog: Bright Morning lightest, Cozy Night densest */
  fogDensity: number;
  /** Gradient sky dome colour straight overhead (the horizon is the hazed fog colour) */
  skyZenithColor: string;
  sunPosition: [number, number, number];
  sunColor: string;
  sunIntensity: number;
  ambientColor: string;
  ambientIntensity: number;
  hemiSkyColor: string;
  hemiGroundColor: string;
  hemiIntensity: number;
  skyTurbidity: number;
  skyRayleigh: number;
  showStars: boolean;
  isNight: boolean;
  /** 0 in bright daylight -> 1.0 at dusk/night for cozy glowing house windows & porch lanterns */
  windowGlow: number;
}

const C_DAY_BG = new THREE.Color('#dbeefa');
const C_SUNSET_BG = new THREE.Color('#f4c4a8');
const C_NIGHT_BG = new THREE.Color('#141d30');

// Bright Morning pale blue, Golden Sunset peach, Cozy Night deep navy (terrain spec presets)
const C_DAY_FOG = new THREE.Color('#d9eaf6');
const C_SUNSET_FOG = new THREE.Color('#f3c9b2');
const C_NIGHT_FOG = new THREE.Color('#182238');

const C_DAY_ZENITH = new THREE.Color('#5f9fd8');
const C_SUNSET_ZENITH = new THREE.Color('#6d7fbf');
const C_NIGHT_ZENITH = new THREE.Color('#070c1c');

const DAY_FOG_DENSITY = 0.0032;
const SUNSET_FOG_DENSITY = 0.0036;
const NIGHT_FOG_DENSITY = 0.0042;

const C_DAY_SUN = new THREE.Color('#fff4de');
const C_SUNSET_SUN = new THREE.Color('#ffaa6b');
const C_NIGHT_MOON = new THREE.Color('#a8c5f0');

const C_DAY_AMB = new THREE.Color('#fff7eb');
const C_SUNSET_AMB = new THREE.Color('#ffd8b8');
const C_NIGHT_AMB = new THREE.Color('#8ba8d9');

const C_DAY_HEMI_SKY = new THREE.Color('#fff5e4');
const C_SUNSET_HEMI_SKY = new THREE.Color('#ffb58a');
const C_NIGHT_HEMI_SKY = new THREE.Color('#3b4f7a');

const C_DAY_HEMI_GND = new THREE.Color('#86a873');
const C_SUNSET_HEMI_GND = new THREE.Color('#6d7858');
const C_NIGHT_HEMI_GND = new THREE.Color('#1b263b');

const tmpColor = new THREE.Color();

function lerpHex(a: THREE.Color, b: THREE.Color, t: number): string {
  return `#${tmpColor.copy(a).lerp(b, Math.max(0, Math.min(1, t))).getHexString()}`;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Computes continuous sun arc, sky colors, fog, and cozy night window glow
 * from the 24-hour clock (`0..24`) and current weather dimming factor (`lightDim`).
 */
export function computeAtmosphereForHour(hourRaw: number, lightDim = 1): AtmosphereState {
  const hour = ((hourRaw % 24) + 24) % 24;

  // Daylight weight: rises 5.5 -> 8.0, stays 1.0 until 17.0, falls 17.0 -> 20.0
  const dawnT = smoothstep(5.5, 8.0, hour);
  const duskT = 1 - smoothstep(17.0, 20.0, hour);
  const daylight = Math.min(dawnT, duskT);

  // Golden hour peaks around 6.75 (sunrise) and 18.25 (sunset)
  const sunrisePeak = Math.exp(-Math.pow((hour - 6.75) / 1.15, 2));
  const sunsetPeak = Math.exp(-Math.pow((hour - 18.25) / 1.25, 2));
  const golden = Math.min(1, Math.max(sunrisePeak, sunsetPeak));

  const isNight = daylight < 0.18;
  const showStars = daylight < 0.35;
  const windowGlow = Math.max(0, Math.min(1, 1 - daylight * 1.15));

  // Continuous sun arc from East (+X) at 6:00 -> High South (+Y/+Z) at 12:30 -> West (-X) at 19:00
  let sunPosition: [number, number, number];
  if (!isNight) {
    const dayFrac = Math.max(0, Math.min(1, (hour - 5.5) / 14.0)); // 0 at 5:30, 0.5 at 12:30, 1 at 19:30
    const elevation = Math.sin(dayFrac * Math.PI); // 0 -> 1 -> 0
    const azimuthX = Math.cos(dayFrac * Math.PI) * 52; // +52 East -> -52 West
    const heightY = 6 + elevation * 38;
    const southZ = 20 + (1 - elevation) * 10;
    sunPosition = [azimuthX, heightY, southZ];
  } else {
    // Cool moonlit angle casting soft blue-silver shadows at night
    sunPosition = [-22, 32, -18];
  }

  // Blend Night -> Sunset/Golden -> Day smoothly
  const blendTriplet = (dayC: THREE.Color, goldC: THREE.Color, nightC: THREE.Color): string => {
    const base = new THREE.Color().copy(nightC).lerp(dayC, daylight);
    base.lerp(goldC, golden * 0.78);
    return `#${base.getHexString()}`;
  };

  const bgColor = blendTriplet(C_DAY_BG, C_SUNSET_BG, C_NIGHT_BG);
  const fogColor = blendTriplet(C_DAY_FOG, C_SUNSET_FOG, C_NIGHT_FOG);
  const skyZenithColor = blendTriplet(C_DAY_ZENITH, C_SUNSET_ZENITH, C_NIGHT_ZENITH);
  const fogDensityBase = NIGHT_FOG_DENSITY + (DAY_FOG_DENSITY - NIGHT_FOG_DENSITY) * daylight;
  const fogDensity = fogDensityBase + (SUNSET_FOG_DENSITY - fogDensityBase) * golden * 0.78;
  const sunColor = isNight ? `#${C_NIGHT_MOON.getHexString()}` : lerpHex(C_DAY_SUN, C_SUNSET_SUN, golden);
  const ambientColor = blendTriplet(C_DAY_AMB, C_SUNSET_AMB, C_NIGHT_AMB);
  const hemiSkyColor = blendTriplet(C_DAY_HEMI_SKY, C_SUNSET_HEMI_SKY, C_NIGHT_HEMI_SKY);
  const hemiGroundColor = blendTriplet(C_DAY_HEMI_GND, C_SUNSET_HEMI_GND, C_NIGHT_HEMI_GND);

  const sunIntensity = isNight
    ? 0.44
    : (0.48 + daylight * 1.04) * (1 - golden * 0.12) * lightDim;
  const ambientIntensity = (0.24 + daylight * 0.26) * lightDim;
  const hemiIntensity = (0.34 + daylight * 0.18) * lightDim;

  const skyTurbidity = 3.5 + golden * 4.2;
  const skyRayleigh = 0.8 + golden * 1.65;

  return {
    bgColor,
    fogColor,
    fogDensity,
    skyZenithColor,
    sunPosition,
    sunColor,
    sunIntensity,
    ambientColor,
    ambientIntensity,
    hemiSkyColor,
    hemiGroundColor,
    hemiIntensity,
    skyTurbidity,
    skyRayleigh,
    showStars,
    isNight,
    windowGlow,
  };
}

/** Distances of the two horizon-ring layers from the town centre (WorldTerrain). */
export const HORIZON_NEAR_RADIUS = 215;
export const HORIZON_FAR_RADIUS = 258;

const C_RING_NEAR_DAY = new THREE.Color('#6f9187');
const C_RING_NEAR_NIGHT = new THREE.Color('#2a3646');
const C_RING_FAR_DAY = new THREE.Color('#9fbbd8');
const C_RING_FAR_NIGHT = new THREE.Color('#24365e');

function hexToRgb(hex: string): Rgb {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}

function mixToHex(base: THREE.Color, target: Rgb, t: number): string {
  return `#${base.clone().lerp(new THREE.Color(target[0], target[1], target[2]), t).getHexString()}`;
}

/**
 * Horizon-ring albedo per layer: each base colour pre-blended toward the aerial fog colour at
 * its distance. The far layer starts lighter and bluer and takes a bigger share of the haze.
 */
export function horizonRingColors(fogColor: string, isNight: boolean): { near: string; far: string } {
  const fog = hexToRgb(fogColor);
  return {
    near: mixToHex(isNight ? C_RING_NEAR_NIGHT : C_RING_NEAR_DAY, aerialFogColor(fog, HORIZON_NEAR_RADIUS), 0.3),
    far: mixToHex(isNight ? C_RING_FAR_NIGHT : C_RING_FAR_DAY, aerialFogColor(fog, HORIZON_FAR_RADIUS), 0.55),
  };
}
