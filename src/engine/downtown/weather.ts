/**
 * The town's weather: how windy it is, how hard it rains, how grey and hazy the air is, and what each of those does to
 * people, cars, plants and the light. One set of numbers, eased over a few seconds, that everything else reads.
 */
import * as THREE from 'three';
import { indoors, setWet } from './townLights';
import { nightLevel } from './nightLevel';

export type SkyId = 'clear' | 'hazy' | 'breezy' | 'windy' | 'rain' | 'storm';
export interface Sky { id: SkyId; name: string; /** Steady wind and the top of its gusts, mph. */ wind: number; gust: number; rain: number; gloom: number; haze: number; note: string }
export const SKIES: readonly Sky[] = [
  { id: 'clear', name: 'Clear', wind: 4, gust: 8, rain: 0, gloom: 0, haze: 0.18, note: 'A light breeze.' },
  { id: 'hazy', name: 'Hazy', wind: 3, gust: 5, rain: 0, gloom: 0.22, haze: 1, note: 'Still air. The hills fade out.' },
  { id: 'breezy', name: 'Breezy', wind: 13, gust: 21, rain: 0, gloom: 0.12, haze: 0.15, note: 'Hair and leaves move.' },
  { id: 'windy', name: 'High wind', wind: 28, gust: 44, rain: 0, gloom: 0.35, haze: 0.3, note: 'Hard to run into. Cars rock.' },
  { id: 'rain', name: 'Rainy', wind: 9, gust: 17, rain: 0.62, gloom: 0.85, haze: 0.62, note: 'Grey sky, wet roads, wipers on.' },
  { id: 'storm', name: 'Storm', wind: 31, gust: 47, rain: 1, gloom: 1, haze: 0.75, note: 'Heavy rain and high wind.' },
];
export const skyOf = (id: SkyId): Sky => SKIES.find((s) => s.id === id)!;
/** A day of weather, in seconds of play. */
export const FORECAST: readonly (readonly [SkyId, number])[] = [['clear', 170], ['breezy', 110], ['hazy', 110], ['rain', 150], ['clear', 120], ['windy', 100], ['clear', 130], ['storm', 100], ['hazy', 90]];
/** Day, evening, night and dawn, in seconds of play. */
export const DAY_PLAN: readonly (readonly ['day' | 'golden' | 'night', number])[] = [['day', 420], ['golden', 110], ['night', 260], ['golden', 70]];

export const FT_PER_MPH = 1.46667;
/** x and z: which way the air is moving right now, ft/s, out in the open. */
export const air = { x: 0, z: 0, mph: 4, wind: 4, gust: 8, rain: 0, wet: 0, gloom: 0, haze: 0.18, clock: 0, turn: 0.6, flash: 0, bang: 20, thunder: 0 };
/** For plants: direction times strength (1 at 45 mph), a clock that runs faster in stronger wind, strength. */
export const uAir = { value: new THREE.Vector4(0, 0, 0, 0) };
const ease = (a: number, b: number, dt: number, sec: number) => a + (b - a) * (1 - Math.exp(-dt / sec));

/** Gusts come and go: 0 is a lull, 1 the top of a gust. */
export const gustAt = (t: number): number => { const s = 0.5 + 0.28 * Math.sin(t * 0.53) + 0.2 * Math.sin(t * 1.21 + 1.3) + 0.14 * Math.sin(t * 2.7 + 0.4); return Math.min(1, Math.max(0, s)); };
export function stepAir(sky: Sky, dt: number): void {
  const a = air; a.clock += dt;
  a.wind = ease(a.wind, sky.wind, dt, 4); a.gust = ease(a.gust, sky.gust, dt, 4); a.gloom = ease(a.gloom, sky.gloom, dt, 5); a.haze = ease(a.haze, sky.haze, dt, 5);
  a.rain = Math.abs(sky.rain - a.rain) < 0.004 ? sky.rain : ease(a.rain, sky.rain, dt, sky.rain > a.rain ? 5 : 3);
  // Roads take a while to soak and longer to dry.
  a.wet = Math.min(1, Math.max(0, a.wet + (a.rain > 0.05 ? (a.rain * dt) / 9 : -dt / 45)));
  a.turn = 0.6 + 0.5 * Math.sin(a.clock * 0.021) + 0.16 * Math.sin(a.clock * 0.19);
  a.mph = a.wind + (a.gust - a.wind) * gustAt(a.clock);
  a.x = Math.sin(a.turn) * a.mph * FT_PER_MPH; a.z = Math.cos(a.turn) * a.mph * FT_PER_MPH;
  const k = Math.min(1.2, a.mph / 45); uAir.value.set(Math.sin(a.turn) * k, Math.cos(a.turn) * k, uAir.value.z + dt * (0.7 + k * 3.2), k);
  // Thunder now and then, far off: one slow, soft glow in the clouds, never a strobe.
  a.flash = Math.max(0, a.flash - dt * 0.9); a.thunder = Math.max(0, a.thunder - dt);
  if (sky.id === 'storm' && a.rain > 0.7) { a.bang -= dt; if (a.bang <= 0) { a.bang = 24 + 16 * gustAt(a.clock * 7); a.flash = 1; a.thunder = 2.4; } }
  setWet(a.wet, (0.6 - 0.24 * a.gloom) * (1 - 0.86 * nightLevel.now) + 0.05 + 0.25 * a.flash);
}
/** Set the weather at once, without the easing (tests and pictures). */
export function snapAir(sky: Sky): void { Object.assign(air, { wind: sky.wind, gust: sky.gust, rain: sky.rain, gloom: sky.gloom, haze: sky.haze, wet: sky.rain > 0 ? 1 : 0 }); }

/** How much of the wind reaches a spot: none inside a building. */
export const sheltered = (x: number, y: number, z: number): boolean => indoors(x, y + 0.5, z);
/** Walking or running with (+) or into (-) the wind. `dx, dz` is the way they are going, length 1. */
export function windPace(dx: number, dz: number, running: boolean, wx = air.x, wz = air.z): number {
  const along = (dx * wx + dz * wz) / FT_PER_MPH, k = running ? 1 : 0.55;
  return 1 + k * (along < 0 ? -Math.min(0.42, -along * 0.0092) : Math.min(0.2, along * 0.0046));
}
/** Sideways push of the wind on a car (ft/s², + toward its left), from its speed, its weight and how broad its side is. */
export function carWind(yaw: number, speed: number, weightLb: number, sideFt2 = 66, wx = air.x, wz = air.z): number {
  const across = wx * Math.cos(yaw) - wz * Math.sin(yaw), ahead = speed - (wx * Math.sin(yaw) + wz * Math.cos(yaw)), v = Math.hypot(across, ahead);
  // Real sway is a fraction of a degree. Past 20 mph it is played up, and buffets come at about the speed a car rocks.
  const heavy = THREE.MathUtils.smoothstep(Math.hypot(wx, wz) / FT_PER_MPH, 20, 46), buffet = heavy * (0.75 * Math.sin(air.clock * 7.1) + 0.45 * Math.sin(air.clock * 4.3 + 1));
  return ((0.00119 * 1.15 * sideFt2 * v * across) / weightLb) * 32.174 * (1 + 1.9 * heavy) * (1 + buffet);
}
/** Speed of the wiper sweep, sweeps a second: off when dry. */
export const wiperPace = (rain: number): number => (rain < 0.04 ? 0 : rain < 0.45 ? 0.55 : rain < 0.85 ? 0.85 : 1.2);

/** What the air does to the picture, by time of day. Multiplied over the screen, so none goes above 1. */
const DAY = { tint: [1, 0.985, 0.945], fog: '#c6d5dc' }, EVENING = { tint: [1, 0.915, 0.8], fog: '#dfa87c' }, NIGHT = { tint: [0.9, 0.95, 1], fog: '#161f33' };
const cA = new THREE.Color(), cB = new THREE.Color();
export const look = { tint: new THREE.Color(1, 1, 1), fog: new THREE.Color('#c6d5dc'), density: 0.0015, veil: 0.03, sun: 1, hemi: 1 };
export function stepLook(): void {
  const n = nightLevel.now, dusk = THREE.MathUtils.smoothstep(n, 0.36, 0.6) * (1 - THREE.MathUtils.smoothstep(n, 0.66, 0.95)), dark = THREE.MathUtils.smoothstep(n, 0.62, 1), { gloom, haze, rain, flash } = air, mix = (i: number) => (DAY.tint[i] * (1 - dusk) + EVENING.tint[i] * dusk) * (1 - dark) + NIGHT.tint[i] * dark;
  look.tint.setRGB(mix(0) * (1 - 0.05 * gloom), mix(1) * (1 - 0.035 * gloom), mix(2) * (1 - 0.02 * gloom), THREE.LinearSRGBColorSpace);
  cA.set(DAY.fog).lerp(cB.set('#a3a7a6'), gloom * 0.85).lerp(cB.set(EVENING.fog), dusk * (1 - 0.7 * gloom)); look.fog.copy(cA).lerp(cB.set(NIGHT.fog).lerp(cA, 0.05), dark).multiplyScalar(1 + 0.5 * flash * dark);
  look.density = 0.0013 + 0.0032 * haze + 0.0016 * rain + 0.0007 * dusk;
  look.veil = (0.035 + 0.1 * haze + 0.05 * rain + 0.03 * dusk) * (1 - 0.35 * dark);
  look.sun = (1 - (0.8 - 0.5 * dark) * gloom) * (1 - 0.18 * haze); look.hemi = (1 - 0.2 * gloom * (1 - dark)) * (1 + 0.8 * flash);
}

export interface WeatherRule { id: string; rule: string; how: string }
export const WEATHER_RULES: readonly WeatherRule[] = [
  { id: 'W1', rule: 'The picture takes its color from the time of day.', how: 'Warm white by day, amber in the evening, cool blue at night, and grey under rain clouds. The tint changes with the sky over several seconds.' },
  { id: 'W2', rule: 'The air is never perfectly clear.', how: 'A light haze is always there and far hills fade into it. On a hazy or rainy day it is two to three times thicker.' },
  { id: 'W3', rule: 'Wind comes in gusts, from still air to 47 mph.', how: 'Hair, grass, leaves and trees all lean the same way, more in a gust. Nothing blows indoors or inside a car.' },
  { id: 'W4', rule: 'Running into the wind is slower, running with it is quicker.', how: 'At 40 mph: about 37 percent slower into it and 18 percent quicker with it. Walking feels half of that. People lean into it.' },
  { id: 'W5', rule: 'High wind rocks cars.', how: 'The push grows with the square of the wind and shrinks with the weight of the car. The body rolls on its springs, and a moving car drifts until the driver steers against it.' },
  { id: 'W6', rule: 'Rain wets what the sky can see.', how: 'Roads and roofs darken, shine and hold puddles that reflect lamps. They dry in under a minute. Rooms stay dry.' },
  { id: 'W7', rule: 'Cars answer the rain.', how: 'Wipers sweep faster as it falls harder, and headlights come on.' },
  { id: 'W8', rule: 'Thunder is soft.', how: 'One slow glow in the clouds with a low rumble after it, at least 24 seconds apart. No flashing.' },
];
