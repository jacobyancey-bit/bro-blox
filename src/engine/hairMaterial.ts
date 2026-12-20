/**
 * Stylized Nintendo-inspired hair material & geometry normal smoothing.
 *
 * Keeps standard Three.js PBR lighting, shadows, HDRI reflections, N8AO, and ACES tone mapping intact
 * (still a real MeshStandardMaterial, so `.color.set(...)` works identically) while adding:
 *   - Soft Kajiya-Kay stylized "angel-ring" anisotropic specular highlight ribbon
 *   - UV-free silky strand-flow luminance modulation (works on UV-less GLBs and procedural pieces)
 *   - Warm, saturation-preserving depth shading on hair undersides & crevices
 *   - Soft velvet Fresnel rim light so dark hair stays readable and bright hair glows cozily
 */
import * as THREE from 'three';

export interface StylizedHairMaterialOptions {
  color?: THREE.ColorRepresentation;
  /** Render both sides (needed for open 3D GLB hair shells; procedural closed primitives use FrontSide). */
  doubleSide?: boolean;
  /** Hair sheen intensity multiplier (default 1.0). */
  sheenStrength?: number;
}

const HAIR_SHADER_CACHE_KEY = 'nintendo-stylized-hair-v1';

/**
 * Creates a stylized hair MeshStandardMaterial compatible with PBR lighting and live `.color.set()`.
 */
export function createStylizedHairMaterial(options: StylizedHairMaterialOptions = {}): THREE.MeshStandardMaterial {
  const { color = '#5c3c28', doubleSide = true, sheenStrength = 1.0 } = options;
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.56,
    metalness: 0.04,
    side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
  });

  mat.userData.stylizedHair = true;
  mat.userData.sheenStrength = sheenStrength;
  mat.customProgramCacheKey = () => HAIR_SHADER_CACHE_KEY;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uHairSheen = { value: sheenStrength };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vHairLocalPos;
        varying vec3 vHairWorldNormal;
        varying vec3 vHairWorldPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vHairLocalPos = position;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 hairWp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          hairWp = instanceMatrix * hairWp;
        #endif
        hairWp = modelMatrix * hairWp;
        vHairWorldPos = hairWp.xyz;
        vHairWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uHairSheen;
        varying vec3 vHairLocalPos;
        varying vec3 vHairWorldNormal;
        varying vec3 vHairWorldPos;`
      )
      .replace(
        '#include <dithering_fragment>',
        `{
          vec3 N = normalize(vHairWorldNormal);
          if (!gl_FrontFacing) N = -N;
          vec3 V = normalize(cameraPosition - vHairWorldPos);

          // UV-free cylindrical strand flow modulation (smooth vertical hair-lock ribbons, faded cleanly at crown pole)
          float radialXZ = length(vHairLocalPos.xz);
          float poleFade = smoothstep(0.08, 0.32, radialXZ);
          float az = atan(vHairLocalPos.x, vHairLocalPos.z);
          float strandA = sin(az * 24.0 + vHairLocalPos.y * 2.0);
          float strandB = sin(az * 46.0 - vHairLocalPos.y * 3.2 + 1.3);
          float strandWave = (strandA * 0.6 + strandB * 0.4) * poleFade;

          // Warm Nintendo shadow richness on hair undersides & soft luminous crown lift
          float upFactor = clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
          vec3 baseCol = diffuseColor.rgb;
          float lum = dot(baseCol, vec3(0.299, 0.587, 0.114));
          // Slightly saturate and warm crevices/undersides so shadows never turn chalky grey
          vec3 deepTint = mix(baseCol * vec3(0.84, 0.76, 0.74), baseCol, smoothstep(0.12, 0.65, upFactor));
          float depthBlend = (1.0 - upFactor) * 0.22;
          gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * (deepTint / max(baseCol, vec3(0.04))), depthBlend);

          // Subtle silky strand micro-variation
          gl_FragColor.rgb *= 1.0 + strandWave * 0.032 * uHairSheen;

          // Kajiya-Kay anisotropic "angel-ring" specular ribbon
          vec3 upAxis = vec3(0.0, 1.0, 0.0);
          vec3 sideAxis = cross(upAxis, N);
          float sideLen = length(sideAxis);
          vec3 T = sideLen > 0.05 ? normalize(cross(N, sideAxis / sideLen)) : normalize(cross(N, vec3(1.0, 0.0, 0.0)));
          // Shift tangent along normal with gentle strand wave for organic halo curvature
          vec3 T1 = normalize(T + N * (0.24 + strandWave * 0.06));
          vec3 T2 = normalize(T + N * (0.42 - strandWave * 0.05));

          // Key highlight direction (elevated warm front-top light matching cozy sun & studio rigs)
          vec3 L = normalize(vec3(0.35, 0.78, 0.52));
          vec3 H = normalize(L + V);

          float dotTH1 = clamp(dot(T1, H), -1.0, 1.0);
          float sinTH1 = sqrt(max(0.0, 1.0 - dotTH1 * dotTH1));
          float dotTH2 = clamp(dot(T2, H), -1.0, 1.0);
          float sinTH2 = sqrt(max(0.0, 1.0 - dotTH2 * dotTH2));

          // Mask angel-ring mostly to upper/side lit faces so inner undersides stay grounded
          float crownMask = smoothstep(-0.25, 0.45, N.y) * smoothstep(-0.15, 0.5, dot(N, L));
          float broadSpec = pow(sinTH1, 14.0) * 0.14;
          float haloBand = smoothstep(0.48, 0.92, pow(sinTH2, 18.0)) * 0.14;
          // Keep highlights luminous on dark hair and never blow out very light/white hair
          float brightScale = mix(1.15, 0.55, smoothstep(0.15, 0.85, lum));
          vec3 sheenColor = mix(baseCol * 1.45 + vec3(0.18, 0.15, 0.12), vec3(1.0, 0.96, 0.91), 0.45);
          gl_FragColor.rgb += sheenColor * (broadSpec + haloBand) * crownMask * brightScale * uHairSheen;

          // Soft cozy velvet Fresnel rim light (gives silhouette separation & Toy-Nintendo polish)
          float ndotv = clamp(dot(N, V), 0.0, 1.0);
          float rim = pow(1.0 - ndotv, 3.0) * smoothstep(-0.3, 0.5, N.y) * 0.16;
          vec3 rimColor = mix(baseCol * 1.25 + vec3(0.14, 0.12, 0.1), vec3(1.0, 0.96, 0.9), 0.35);
          gl_FragColor.rgb += rimColor * rim * brightScale * uHairSheen;
        }
        #include <dithering_fragment>`
      );
  };

  return mat;
}

/**
 * Gently smooths vertex normals across triangle neighbors to remove low-poly decimation faceting
 * while preserving sharp double-sided hair tip creases (never averages opposing-side normals).
 */
export function smoothHairGeometryNormals(geometry: THREE.BufferGeometry, iterations = 2): void {
  const posAttr = geometry.getAttribute('position');
  if (!posAttr) return;
  geometry.computeVertexNormals();
  const nrmAttr = geometry.getAttribute('normal');
  const index = geometry.getIndex();
  if (!nrmAttr || !index || iterations <= 0) return;

  const vCount = posAttr.count;
  const idx = index.array;
  const nrm = nrmAttr.array as Float32Array;

  // Build compact neighbor lists from triangle edges
  const adj: number[][] = Array.from({ length: vCount }, () => []);
  const addEdge = (a: number, b: number) => {
    const list = adj[a];
    if (list.length < 16 && !list.includes(b)) list.push(b);
  };
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i], b = idx[i + 1], c = idx[i + 2];
    addEdge(a, b); addEdge(b, a);
    addEdge(b, c); addEdge(c, b);
    addEdge(c, a); addEdge(a, c);
  }

  const next = new Float32Array(nrm.length);
  const weight = 0.45;
  for (let it = 0; it < iterations; it++) {
    for (let v = 0; v < vCount; v++) {
      const k = v * 3;
      const nx = nrm[k], ny = nrm[k + 1], nz = nrm[k + 2];
      const selfLenSq = nx * nx + ny * ny + nz * nz;
      const selfValid = selfLenSq > 1e-6;
      let sx = selfValid ? nx : 0;
      let sy = selfValid ? ny : 0;
      let sz = selfValid ? nz : 0;
      const neighbors = adj[v];
      let count = 0;
      for (let j = 0; j < neighbors.length; j++) {
        const nk = neighbors[j] * 3;
        const ox = nrm[nk], oy = nrm[nk + 1], oz = nrm[nk + 2];
        const oLenSq = ox * ox + oy * oy + oz * oz;
        if (oLenSq < 1e-6) continue;
        // Skip crease / back-face opposite normals so thin hair tips remain crisp
        if (!selfValid || nx * ox + ny * oy + nz * oz > 0.35) {
          sx += ox * weight;
          sy += oy * weight;
          sz += oz * weight;
          count++;
        }
      }
      const len = Math.hypot(sx, sy, sz);
      if (len > 1e-5) {
        next[k] = sx / len;
        next[k + 1] = sy / len;
        next[k + 2] = sz / len;
      } else {
        next[k] = 0;
        next[k + 1] = 1;
        next[k + 2] = 0;
      }
    }
    nrm.set(next);
  }
  nrmAttr.needsUpdate = true;
}
