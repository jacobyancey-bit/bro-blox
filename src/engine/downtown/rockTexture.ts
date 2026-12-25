/** Stone surface drawn once in code: cracks, chips and grain as a small tiling picture, laid on every rock from three sides so it never stretches. */
import * as THREE from 'three';

const SIZE = 512;
const rand = (x: number, y: number, k: number) => { const s = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s); };
const wrap = (a: number, n: number) => ((a % n) + n) % n;
/** Smooth noise that repeats every `n` cells. */
function tileNoise(u: number, v: number, n: number, k: number): number {
  const x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y), s = (t: number) => t * t * (3 - 2 * t), a = s(x - i), b = s(y - j), e = (p: number, q: number) => rand(wrap(i + p, n), wrap(j + q, n), k);
  return (e(0, 0) * (1 - a) + e(1, 0) * a) * (1 - b) + (e(0, 1) * (1 - a) + e(1, 1) * a) * b;
}
/** Broken blocks: distance to the crack between the two nearest stones, and which stone this is. */
function blocks(u: number, v: number, nx: number, ny: number, k: number): [number, number] {
  const x = u * nx, y = v * ny, i = Math.floor(x), j = Math.floor(y); let d1 = 9, d2 = 9, id = 0;
  for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++) {
    const ci = wrap(i + p, nx), cj = wrap(j + q, ny), dx = i + p + rand(ci, cj, k) - x, dy = j + q + rand(ci, cj, k + 5) - y, d = Math.hypot(dx, dy);
    if (d < d1) { d2 = d1; d1 = d; id = rand(ci, cj, k + 9); } else if (d < d2) d2 = d;
  }
  return [d2 - d1, id];
}
/** Red and green: which way the surface leans. Blue: height. Alpha: lichen. */
export function rockPixels(size = SIZE): Uint8Array<ArrayBuffer> {
  const h = new Float32Array(size * size), out = new Uint8Array(size * size * 4), step = (a: number, b: number, t: number) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const u0 = i / size, v0 = j / size, bend = tileNoise(u0, v0, 6, 1) - 0.5 + (tileNoise(u0, v0, 24, 41) - 0.5) * 0.4, bend2 = tileNoise(u0, v0, 6, 2) - 0.5 + (tileNoise(u0, v0, 24, 42) - 0.5) * 0.4, u = u0 + bend * 0.09, v = v0 + bend2 * 0.09;
    const [c, id] = blocks(u, v, 3, 5, 11), [c2, id2] = blocks(u, v, 8, 13, 23), f = tileNoise(u0, v0, 9, 3) * 0.4 + tileNoise(u0, v0, 22, 4) * 0.27 + tileNoise(u0, v0, 58, 5) * 0.2 + tileNoise(u0, v0, 128, 6) * 0.13;
    h[j * size + i] = step(0, 0.1, c) * 0.26 * step(0.2, 0.5, tileNoise(u0, v0, 4, 8)) + id * 0.2 + step(0, 0.12, c2) * 0.1 * step(0.55, 0.8, id2) + f * 0.56;
  }
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const at = (a: number, b: number) => h[wrap(b, size) * size + wrap(a, size)], o = (j * size + i) * 4, k = size / 110;
    out[o] = Math.max(0, Math.min(255, 128 - (at(i + 1, j) - at(i - 1, j)) * k * 127)); out[o + 1] = Math.max(0, Math.min(255, 128 - (at(i, j + 1) - at(i, j - 1)) * k * 127));
    out[o + 2] = Math.min(255, at(i, j) * 255); const l = tileNoise(i / size, j / size, 5, 31) * 0.6 + tileNoise(i / size, j / size, 26, 32) * 0.4; out[o + 3] = step(0.56, 0.68, l) * 255;
  }
  return out;
}
let tex: THREE.DataTexture | null = null;
/** Turns a plain vertex-coloured material into stone. World space, so loose stones and cliff faces match. */
export function asRock<T extends THREE.MeshStandardMaterial>(m: T): T {
  m.onBeforeCompile = (s) => {
    if (!tex) { tex = new THREE.DataTexture(rockPixels(), SIZE, SIZE, THREE.RGBAFormat); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.anisotropy = 8; tex.needsUpdate = true; }
    s.uniforms.uRock = { value: tex };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRock;').replace('#include <project_vertex>', '#include <project_vertex>\nvec4 rw=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nrw=instanceMatrix*rw;\n#endif\nvRock=(modelMatrix*rw).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uRock; varying vec3 vRock; vec4 rkT; vec3 rkN;\nvoid rockAt(vec3 p,vec3 w,float k,float amt){ vec4 a=texture2D(uRock,p.zy*k),b=texture2D(uRock,p.xz*k),c=texture2D(uRock,p.xy*k); vec2 x=(a.xy-.502)*2.,y=(b.xy-.502)*2.,z=(c.xy-.502)*2.; rkT+=(a*w.x+b*w.y+c*w.z)*amt; rkN+=(vec3(0.,x.y,x.x)*w.x+vec3(y.x,0.,y.y)*w.y+vec3(z.x,z.y,0.)*w.z)*amt; }')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 rn=inverseTransformDirection(normalize(vNormal),viewMatrix),rb=pow(abs(rn),vec3(5.)); rb/=rb.x+rb.y+rb.z; rkT=vec4(0.); rkN=vec3(0.);
        rockAt(vRock,rb,.115,.62); rockAt(vRock+vec3(3.7,1.3,8.1),rb,.31,.38);
        float grn=smoothstep(.0,.09,diffuseColor.g-max(diffuseColor.r,diffuseColor.b));
        diffuseColor.rgb*=mix(.34+1.34*rkT.b,.72+.5*rkT.b,grn);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42,.4,.24)*(.55+.6*rkT.b),rkT.a*.3*(1.-grn));`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=normalize(normal+mat3(viewMatrix)*rkN*.95);');
  };
  m.customProgramCacheKey = () => 'town-rock-1';
  return m;
}
