import * as THREE from 'three';

/**
 * Height fog with aerial perspective (terrain spec, "Distance and atmosphere").
 *
 * three.js' FogExp2 only knows distance. This module swaps the global fog shader chunks so the
 * same `<fogExp2>` (colour + density, set per time-of-day preset) also:
 *  - thins with altitude: the optical depth is scaled by the average of exp(-falloff * height)
 *    along the camera→fragment ray, so hilltops look clear and the creek valley looks hazy;
 *  - turns bluer with distance: past ~90 units the fog colour drifts toward a cooler,
 *    luminance-matched blue, so far hills read bluer than near ones at every preset.
 *
 * The constants and `heightFogFactor` / `aerialFogColor` below are the exact TS mirror of the
 * GLSL, so unit tests can check the look without a GPU. Keep the two in step.
 */

/** Height (world units) where the haze is at its "ground level" density: the water line. */
export const HEIGHT_FOG_BASE_Y = -1.0;
/** Exponential thinning per unit of height above the base. */
export const HEIGHT_FOG_FALLOFF = 0.028;
/** Haze left at any altitude (aerial perspective never fully clears). */
export const HEIGHT_FOG_FLOOR = 0.3;
/** Distance band over which the fog colour shifts toward the aerial blue. */
export const AERIAL_BLUE_START = 90;
export const AERIAL_BLUE_END = 300;
/** Max share of the aerial blue mixed into the fog colour at AERIAL_BLUE_END and beyond. */
export const AERIAL_BLUE_MAX = 0.55;
/**
 * Per-channel cool tint multiplied into the fog colour (then rescaled to the same luminance)
 * to get the aerial blue: pale blue gets bluer, peach drifts to lavender, navy stays saturated.
 */
export const AERIAL_BLUE_TINT: readonly [number, number, number] = [0.84, 0.97, 1.24];

const LUMA: readonly [number, number, number] = [0.2126, 0.7152, 0.0722];

export type Rgb = [number, number, number];
export type Vec3 = [number, number, number];

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** Average of exp(-falloff * h) along a ray from camera height h0 climbing by dy. */
function averageHeightDensity(camY: number, dy: number): number {
  const h0 = Math.max(camY - HEIGHT_FOG_BASE_Y, -3);
  const bdy = HEIGHT_FOG_FALLOFF * dy;
  const integral = Math.abs(bdy) > 1e-4 ? (1 - Math.exp(-bdy)) / bdy : 1;
  return Math.min(1.5, Math.exp(-HEIGHT_FOG_FALLOFF * h0) * integral);
}

/** Fog blend factor (0 = clear, 1 = fully fogged) for one fragment. Mirrors the GLSL. */
export function heightFogFactor(camera: Vec3, point: Vec3, density: number): number {
  const dx = point[0] - camera[0];
  const dy = point[1] - camera[1];
  const dz = point[2] - camera[2];
  const dist = Math.hypot(dx, dy, dz);
  const heightFactor = HEIGHT_FOG_FLOOR + (1 - HEIGHT_FOG_FLOOR) * averageHeightDensity(camera[1], dy);
  return 1 - Math.exp(-density * density * dist * dist * heightFactor);
}

/** The fog colour seen at `dist` units: the preset fog colour drifting toward the aerial blue. */
export function aerialFogColor(fog: Rgb, dist: number): Rgb {
  const luma = (c: readonly number[]) => c[0] * LUMA[0] + c[1] * LUMA[1] + c[2] * LUMA[2];
  const tinted = [0, 1, 2].map((i) => fog[i] * AERIAL_BLUE_TINT[i]);
  const scale = luma(fog) / Math.max(1e-5, luma(tinted));
  const t = smoothstep(AERIAL_BLUE_START, AERIAL_BLUE_END, dist) * AERIAL_BLUE_MAX;
  return [0, 1, 2].map((i) => {
    const blue = Math.min(1, tinted[i] * scale);
    return fog[i] + (blue - fog[i]) * t;
  }) as Rgb;
}

/** Final colour of a surface after fog, as the shader composites it. */
export function applyHeightFog(surface: Rgb, fog: Rgb, camera: Vec3, point: Vec3, density: number): Rgb {
  const f = heightFogFactor(camera, point, density);
  const dist = Math.hypot(point[0] - camera[0], point[1] - camera[1], point[2] - camera[2]);
  const fc = aerialFogColor(fog, dist);
  return [0, 1, 2].map((i) => surface[i] + (fc[i] - surface[i]) * f) as Rgb;
}

const f = (n: number) => n.toFixed(4);

/** GLSL helper shared by the fog chunk and the sky dome (horizon = fully hazed far colour). */
export const AERIAL_FOG_GLSL = /* glsl */ `
vec3 hbAerialFogColor( vec3 fogCol, float dist ) {
  const vec3 hbLuma = vec3( ${f(LUMA[0])}, ${f(LUMA[1])}, ${f(LUMA[2])} );
  vec3 tinted = fogCol * vec3( ${f(AERIAL_BLUE_TINT[0])}, ${f(AERIAL_BLUE_TINT[1])}, ${f(AERIAL_BLUE_TINT[2])} );
  vec3 blue = min( vec3( 1.0 ), tinted * ( dot( fogCol, hbLuma ) / max( 1e-5, dot( tinted, hbLuma ) ) ) );
  return mix( fogCol, blue, smoothstep( ${f(AERIAL_BLUE_START)}, ${f(AERIAL_BLUE_END)}, dist ) * ${f(AERIAL_BLUE_MAX)} );
}
`;

const FOG_PARS_VERTEX = /* glsl */ `
#ifdef USE_FOG
	varying float vFogDepth;
	varying vec3 vFogWorldPos;
#endif
`;

// mvPosition already includes instancing, batching, skinning and morphs. The view matrix is
// rigid, so its inverse is transpose(R) * (p - t): world position without a mat4 inverse.
const FOG_VERTEX = /* glsl */ `
#ifdef USE_FOG
	vFogDepth = - mvPosition.z;
	vFogWorldPos = transpose( mat3( viewMatrix ) ) * ( mvPosition.xyz - viewMatrix[ 3 ].xyz );
#endif
`;

const FOG_PARS_FRAGMENT = /* glsl */ `
#ifdef USE_FOG
	uniform vec3 fogColor;
	varying float vFogDepth;
	varying vec3 vFogWorldPos;
	#ifdef FOG_EXP2
		uniform float fogDensity;
		${AERIAL_FOG_GLSL}
	#else
		uniform float fogNear;
		uniform float fogFar;
	#endif
#endif
`;

const FOG_FRAGMENT = /* glsl */ `
#ifdef USE_FOG
	#ifdef FOG_EXP2
		vec3 hbFogRay = vFogWorldPos - cameraPosition;
		float hbFogDist = length( hbFogRay );
		float hbH0 = max( cameraPosition.y - ( ${f(HEIGHT_FOG_BASE_Y)} ), -3.0 );
		float hbBdy = ${f(HEIGHT_FOG_FALLOFF)} * hbFogRay.y;
		float hbIntegral = abs( hbBdy ) > 1e-4 ? ( 1.0 - exp( - hbBdy ) ) / hbBdy : 1.0;
		float hbAvg = min( 1.5, exp( - ${f(HEIGHT_FOG_FALLOFF)} * hbH0 ) * hbIntegral );
		float hbHeightFactor = ${f(HEIGHT_FOG_FLOOR)} + ${f(1 - HEIGHT_FOG_FLOOR)} * hbAvg;
		float fogFactor = 1.0 - exp( - fogDensity * fogDensity * hbFogDist * hbFogDist * hbHeightFactor );
		gl_FragColor.rgb = mix( gl_FragColor.rgb, hbAerialFogColor( fogColor, hbFogDist ), fogFactor );
	#else
		float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
		gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
	#endif
#endif
`;

let installed = false;

/** Patches the global fog chunks once. Must run before any material compiles. */
export function installHeightFog(): void {
  if (installed) return;
  installed = true;
  const chunks = THREE.ShaderChunk as unknown as Record<string, string>;
  chunks.fog_pars_vertex = FOG_PARS_VERTEX;
  chunks.fog_vertex = FOG_VERTEX;
  chunks.fog_pars_fragment = FOG_PARS_FRAGMENT;
  chunks.fog_fragment = FOG_FRAGMENT;
}

installHeightFog();
