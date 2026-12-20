/**
 * Stylized Nintendo-inspired PBR fabric material presets for CozyAvatar garments.
 *
 * Built on THREE.MeshStandardMaterial via onBeforeCompile so full PBR lighting, shadows, HDRI,
 * fabricMap, fabricNormal, fashionPatternTextures (stripes/polka/plaid/stars/hearts), N8AO, and
 * ACES tone mapping all work seamlessly while giving each cloth type a tactile, cozy finish:
 *   - cotton: soft matte weave with warm velvet grazing sheen
 *   - knit:   fuzzy wool/peach-fuzz Fresnel halo, warm shadow saturation, subtle rib shading
 *   - denim:  crisp twill micro-contrast, subtle seam/thigh highlight fade
 *   - satin:  broad silky dual-lobe sheen for gowns & shawls
 *   - vinyl:  clean stylized waterproof specular rim for raincoats
 */
import * as THREE from 'three';

export type FabricPreset = 'cotton' | 'knit' | 'denim' | 'satin' | 'vinyl';

export interface StylizedFabricMaterialOptions {
  preset: FabricPreset;
  color?: THREE.ColorRepresentation;
  map?: THREE.Texture | null;
  normalMap?: THREE.Texture | null;
  normalScale?: THREE.Vector2;
  doubleSide?: boolean;
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
}

interface PresetParams {
  roughness: number;
  metalness: number;
  rimStrength: number;
  rimPower: number;
  shadowWarmth: number;
  sheenStrength: number;
  ribStrength: number;
  twillStrength: number;
}

export const FABRIC_PRESET_PARAMS: Record<FabricPreset, PresetParams> = {
  cotton: {
    roughness: 0.84,
    metalness: 0.0,
    rimStrength: 0.14,
    rimPower: 2.8,
    shadowWarmth: 0.16,
    sheenStrength: 0.05,
    ribStrength: 0.0,
    twillStrength: 0.018,
  },
  knit: {
    roughness: 0.9,
    metalness: 0.0,
    rimStrength: 0.22,
    rimPower: 2.2,
    shadowWarmth: 0.22,
    sheenStrength: 0.04,
    ribStrength: 0.032,
    twillStrength: 0.0,
  },
  denim: {
    roughness: 0.82,
    metalness: 0.02,
    rimStrength: 0.12,
    rimPower: 3.1,
    shadowWarmth: 0.14,
    sheenStrength: 0.06,
    ribStrength: 0.0,
    twillStrength: 0.03,
  },
  satin: {
    roughness: 0.62,
    metalness: 0.04,
    rimStrength: 0.18,
    rimPower: 2.6,
    shadowWarmth: 0.14,
    sheenStrength: 0.11,
    ribStrength: 0.0,
    twillStrength: 0.0,
  },
  vinyl: {
    roughness: 0.28,
    metalness: 0.06,
    rimStrength: 0.24,
    rimPower: 3.4,
    shadowWarmth: 0.1,
    sheenStrength: 0.26,
    ribStrength: 0.0,
    twillStrength: 0.0,
  },
};

/** Maps CozyAvatar top/outer/bottom/neck item ids to the most fitting tactile fabric preset. */
export function fabricPresetForGarment(itemId: string): FabricPreset {
  switch (itemId) {
    case 'sweater':
    case 'hoodie':
    case 'scarf':
    case 'beanie':
      return 'knit';
    case 'jeans':
    case 'overalls':
      return 'denim';
    case 'gown_skirt':
    case 'shawl':
      return 'satin';
    case 'raincoat':
      return 'vinyl';
    default:
      return 'cotton';
  }
}

const FABRIC_SHADER_CACHE_KEY = 'nintendo-stylized-fabric-v1';

/**
 * Creates a stylized Nintendo fabric MeshStandardMaterial.
 * Color, map, and normalMap can be updated live without recompiling the shader.
 */
export function createStylizedFabricMaterial(options: StylizedFabricMaterialOptions): THREE.MeshStandardMaterial {
  const p = FABRIC_PRESET_PARAMS[options.preset];
  const params: THREE.MeshStandardMaterialParameters = {
    color: options.color ?? '#ffffff',
    roughness: p.roughness,
    metalness: p.metalness,
    side: options.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
  };
  if (options.map) params.map = options.map;
  if (options.normalMap) params.normalMap = options.normalMap;
  if (options.normalScale) params.normalScale = options.normalScale;
  if (options.emissive !== undefined) {
    params.emissive = new THREE.Color(options.emissive);
    params.emissiveIntensity = options.emissiveIntensity ?? 0;
  }
  const mat = new THREE.MeshStandardMaterial(params);

  mat.userData.stylizedFabric = true;
  mat.userData.fabricPreset = options.preset;
  mat.customProgramCacheKey = () => FABRIC_SHADER_CACHE_KEY;

  const uniforms = {
    uFabRimStrength: { value: p.rimStrength },
    uFabRimPower: { value: p.rimPower },
    uFabShadowWarmth: { value: p.shadowWarmth },
    uFabSheenStrength: { value: p.sheenStrength },
    uFabRibStrength: { value: p.ribStrength },
    uFabTwillStrength: { value: p.twillStrength },
  };
  mat.userData.fabricUniforms = uniforms;

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vFabLocalPos;
        varying vec3 vFabWorldNormal;
        varying vec3 vFabWorldPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vFabLocalPos = position;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 fabWp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          fabWp = instanceMatrix * fabWp;
        #endif
        fabWp = modelMatrix * fabWp;
        vFabWorldPos = fabWp.xyz;
        vFabWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uFabRimStrength;
        uniform float uFabRimPower;
        uniform float uFabShadowWarmth;
        uniform float uFabSheenStrength;
        uniform float uFabRibStrength;
        uniform float uFabTwillStrength;
        varying vec3 vFabLocalPos;
        varying vec3 vFabWorldNormal;
        varying vec3 vFabWorldPos;`
      )
      .replace(
        '#include <dithering_fragment>',
        `{
          vec3 N = normalize(vFabWorldNormal);
          if (!gl_FrontFacing) N = -N;
          vec3 V = normalize(cameraPosition - vFabWorldPos);
          vec3 L = normalize(vec3(0.35, 0.78, 0.52));

          vec3 baseCol = diffuseColor.rgb;
          float lum = dot(baseCol, vec3(0.299, 0.587, 0.114));
          // Prevent blowing out bright white/cream garments while lifting dark cozy fabrics
          float brightScale = mix(1.12, 0.45, smoothstep(0.18, 0.88, lum));

          // 1. Warm saturation-preserving underside / fold depth shading
          float upFactor = clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
          vec3 warmDeep = mix(baseCol * vec3(0.88, 0.80, 0.78), baseCol, smoothstep(0.15, 0.68, upFactor));
          float depthBlend = (1.0 - upFactor) * uFabShadowWarmth;
          gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * (warmDeep / max(baseCol, vec3(0.05))), depthBlend);

          // 2. Tactile knit horizontal rib or denim diagonal twill micro-shading
          if (uFabRibStrength > 0.001) {
            float rib = sin(vFabLocalPos.y * 56.0) * 0.65 + sin(atan(vFabLocalPos.x, vFabLocalPos.z) * 28.0) * 0.35;
            gl_FragColor.rgb *= 1.0 + rib * uFabRibStrength;
          } else if (uFabTwillStrength > 0.001) {
            float twill = sin((vFabLocalPos.x + vFabLocalPos.z) * 42.0 + vFabLocalPos.y * 42.0);
            gl_FragColor.rgb *= 1.0 + twill * uFabTwillStrength;
          }

          // 3. Soft Charlie / velvet grazing rim glow (cozy Animal Crossing / Mario Odyssey cloth feel)
          float ndotv = clamp(dot(N, V), 0.0, 1.0);
          float rim = pow(1.0 - ndotv, uFabRimPower) * smoothstep(-0.35, 0.55, N.y) * uFabRimStrength;
          vec3 rimCol = mix(baseCol * 1.28 + vec3(0.14, 0.12, 0.11), vec3(1.0, 0.97, 0.93), 0.42);
          gl_FragColor.rgb += rimCol * rim * brightScale;

          // 4. Broad satin / vinyl sheen band for gowns, shawls, and raincoats
          if (uFabSheenStrength > 0.01) {
            vec3 H = normalize(L + V);
            float ndoth = clamp(dot(N, H), 0.0, 1.0);
            float sheen = smoothstep(0.55, 0.95, pow(ndoth, 10.0)) * smoothstep(-0.1, 0.5, dot(N, L));
            vec3 sheenCol = mix(baseCol * 1.35 + vec3(0.18, 0.16, 0.14), vec3(1.0, 0.98, 0.95), 0.5);
            gl_FragColor.rgb += sheenCol * sheen * uFabSheenStrength * brightScale;
          }
        }
        #include <dithering_fragment>`
      );
  };

  return mat;
}
