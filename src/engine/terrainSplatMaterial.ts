import * as THREE from 'three';
import { BASE_GROUND_Y, getSplatMapData, TERRAIN_RES, TERRAIN_SIZE } from '../world/terrain';

/**
 * Terrain splat shader (spec "Splat map": the shader blends the four layers by the RGBA map),
 * stylized to sit next to the flat-shaded low-poly props. Everything is procedural: no texture
 * downloads, no fine grain.
 *
 * - R grass: the season's grass, a little more saturated, drifting between two greens over
 *   ~20 units.
 * - G dirt: flat warm brown, with a soft, slightly darker band where it meets another layer.
 * - B rock: flat grey with facet shading. The surface normal is quantized into 6 facing sectors
 *   and 2 steepness tiers, then lit by a fixed key direction into 3 shade bands. One large noise
 *   layer (7-unit cells) nudges the facet edges and the brightness.
 * - A sand: flat pale sand.
 *
 * Layer edges are crisp (the top layer wins within a narrow, antialiased band) but wobble,
 * because each layer's weight is offset by a soft 2.5-unit noise before the comparison.
 *
 * A MeshStandardMaterial patched in onBeforeCompile, so lighting, shadows and the global height
 * fog chunks stay exactly as they were. The splat map is a DataTexture made from the decoded PNG
 * bytes: never an <img>, which would premultiply the sand channel into the others.
 */

export interface TerrainSplatUniforms {
  uSplat: { value: THREE.Texture };
  uGrassA: { value: THREE.Color };
  uGrassB: { value: THREE.Color };
  uDirt: { value: THREE.Color };
  uDirtEdge: { value: THREE.Color };
  uRockLight: { value: THREE.Color };
  uRockMid: { value: THREE.Color };
  uRockDark: { value: THREE.Color };
  uSand: { value: THREE.Color };
  uWinter: { value: number };
  uBaseY: { value: number };
}

export type TerrainSplatMaterial = THREE.MeshStandardMaterial & { userData: { splat: TerrainSplatUniforms } };

/** Layer colours (sRGB hex). Grass comes from the season. */
export const TERRAIN_LAYER_COLORS = {
  dirt: '#b08458',
  dirtEdge: '#8f6845',
  rockLight: '#a3a7ab',
  rockMid: '#878c92',
  rockDark: '#6b7179',
  sand: '#e6d3a3',
} as const;

/** The splat PNG's texels as a GPU texture: texel (ix, iz) sits at world (−200 + ix·400/512, …). */
export function createSplatTexture(rgba: Uint8Array = getSplatMapData()): THREE.DataTexture {
  const tex = new THREE.DataTexture(rgba as Uint8Array<ArrayBuffer>, TERRAIN_RES, TERRAIN_RES, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = THREE.NoColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.flipY = false;
  tex.premultiplyAlpha = false;
  tex.needsUpdate = true;
  return tex;
}

const VERTEX_DECL = /* glsl */ `
varying vec3 vHbWorld;
varying vec3 vHbNormal;
`;

const VERTEX_BODY = /* glsl */ `
vHbWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
vHbNormal = normalize(mat3(modelMatrix) * objectNormal);
`;

const FRAGMENT_DECL = /* glsl */ `
uniform sampler2D uSplat;
uniform vec3 uGrassA;
uniform vec3 uGrassB;
uniform vec3 uDirt;
uniform vec3 uDirtEdge;
uniform vec3 uRockLight;
uniform vec3 uRockMid;
uniform vec3 uRockDark;
uniform vec3 uSand;
uniform float uWinter;
uniform float uBaseY;
varying vec3 vHbWorld;
varying vec3 vHbNormal;

float hbHash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
/** Smooth value noise, one lattice cell per unit of p */
float hbNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hbHash(i), hbHash(i + vec2(1.0, 0.0)), u.x),
             mix(hbHash(i + vec2(0.0, 1.0)), hbHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
`;

const FRAGMENT_BODY = /* glsl */ `
{
  const float HB_RES = ${TERRAIN_RES.toFixed(1)};
  const float HB_TAU = 6.2831853;
  vec2 hbP = vHbWorld.xz;
  vec2 hbUv = (hbP / ${TERRAIN_SIZE.toFixed(1)} + 0.5) * ((HB_RES - 1.0) / HB_RES) + 0.5 / HB_RES;
  vec4 hbW = texture2D(uSplat, hbUv);

  // --- Crisp, wobbly layer edges: offset each weight by soft noise, then the top layer wins ---
  float hbWobA = hbNoise(hbP * 0.4) - 0.5;
  float hbWobB = hbNoise(hbP * 0.4 + vec2(31.7, 11.3)) - 0.5;
  vec4 hbScore = hbW + vec4(hbWobA, -hbWobA, hbWobB, -hbWobB) * 0.24;
  float hbTop = max(max(hbScore.r, hbScore.g), max(hbScore.b, hbScore.a));
  vec4 hbBand = 0.035 + 1.5 * fwidth(hbScore); // narrow, and never thinner than a pixel
  vec4 hbK = smoothstep(vec4(hbTop) - hbBand, vec4(hbTop), hbScore);
  hbK /= max(dot(hbK, vec4(1.0)), 0.0001);

  // --- R grass: two greens drifting over ~20 units ---
  vec3 hbGrass = mix(uGrassA, uGrassB, smoothstep(0.25, 0.75, hbNoise(hbP / 20.0 + vec2(7.1, 3.9))));

  // --- G dirt: flat warm brown, darker where it only just beats the neighbouring layer ---
  float hbOthers = max(max(hbScore.r, hbScore.b), hbScore.a);
  float hbEdge = 1.0 - smoothstep(0.0, 0.3, hbScore.g - hbOthers);
  vec3 hbDirt = mix(uDirt, uDirtEdge, hbEdge);

  // --- B rock: facet shading from the quantized normal, 3 shade bands ---
  float hbN = hbNoise(hbP / 7.0); // the single large-scale noise layer
  vec3 hbNrm = normalize(vHbNormal);
  float hbAz = atan(hbNrm.z, hbNrm.x);
  float hbSector = floor(hbAz / (HB_TAU / 6.0) + (hbN - 0.5) * 0.9);
  float hbQAz = (hbSector + 0.5) * (HB_TAU / 6.0);
  float hbSlope = acos(clamp(hbNrm.y, -1.0, 1.0));
  float hbQSlope = hbSlope > 0.82 + (hbN - 0.5) * 0.12 ? 0.98 : 0.68; // tiers split near 47°
  vec3 hbQn = vec3(sin(hbQSlope) * cos(hbQAz), cos(hbQSlope), sin(hbQSlope) * sin(hbQAz));
  float hbFacing = dot(hbQn, normalize(vec3(-0.55, 0.62, 0.56)));
  vec3 hbRock = hbFacing > 0.55 ? uRockLight : hbFacing > 0.18 ? uRockMid : uRockDark;
  hbRock *= 0.95 + 0.1 * hbN;

  // --- A sand: flat pale sand ---
  vec3 hbSand = uSand;

  vec3 hbAlbedo = hbGrass * hbK.r + hbDirt * hbK.g + hbRock * hbK.b + hbSand * hbK.a;
  // Winter: frost on everything but the grass (the grass colour already comes from the season)
  hbAlbedo = mix(hbAlbedo, hbAlbedo * vec3(0.9, 0.95, 1.05) + 0.16, uWinter * (1.0 - hbK.r) * 0.6);
  // Subtle altitude brightening on sunlit hilltops
  hbAlbedo += max(0.0, (vHbWorld.y - uBaseY) / 28.0) * 0.04;
  diffuseColor.rgb *= hbAlbedo;
}
`;

export function createTerrainSplatMaterial(): TerrainSplatMaterial {
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94, metalness: 0.02 }) as TerrainSplatMaterial;
  const c = TERRAIN_LAYER_COLORS;
  const uniforms: TerrainSplatUniforms = {
    uSplat: { value: createSplatTexture() },
    uGrassA: { value: new THREE.Color('#7cb87a') },
    uGrassB: { value: new THREE.Color('#7cb87a') },
    uDirt: { value: new THREE.Color(c.dirt) },
    uDirtEdge: { value: new THREE.Color(c.dirtEdge) },
    uRockLight: { value: new THREE.Color(c.rockLight) },
    uRockMid: { value: new THREE.Color(c.rockMid) },
    uRockDark: { value: new THREE.Color(c.rockDark) },
    uSand: { value: new THREE.Color(c.sand) },
    uWinter: { value: 0 },
    uBaseY: { value: BASE_GROUND_Y },
  };
  material.userData.splat = uniforms;
  material.name = 'terrain-splat';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX_DECL}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${VERTEX_BODY}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAGMENT_DECL}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n${FRAGMENT_BODY}`);
  };
  material.customProgramCacheKey = () => 'hb-terrain-splat-stylized-v1';
  return material;
}

/**
 * Season look: the grass colour a touch more saturated, as two greens (a deeper one and a
 * slightly warmer, lighter one) for the large-scale drift; winter adds frost to the other layers.
 */
export function setTerrainSeason(material: TerrainSplatMaterial, grassHex: string, winter: boolean): void {
  const u = material.userData.splat;
  const hsl = { h: 0, s: 0, l: 0 };
  new THREE.Color(grassHex).getHSL(hsl, THREE.SRGBColorSpace);
  u.uGrassA.value.setHSL(hsl.h + 0.008, Math.min(1, hsl.s * 1.2), hsl.l * 0.93, THREE.SRGBColorSpace);
  u.uGrassB.value.setHSL(hsl.h - 0.018, Math.min(1, hsl.s * 1.25), Math.min(0.92, hsl.l * 1.05), THREE.SRGBColorSpace);
  u.uWinter.value = winter ? 1 : 0;
}
