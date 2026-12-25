/** Joins a many-part model into a few draws: everything that never moves by itself becomes one mesh, each moving part one more. */
import * as THREE from 'three';

/** A part that turns or slides: which nodes belong to it and the point it moves about (model feet). */
export interface RigPart { key: string; test: RegExp; pivot: [number, number, number] }
export interface MergedRig { root: THREE.Group; parts: Record<string, THREE.Group>; lamps: Record<string, THREE.MeshStandardMaterial> }

const plain = new THREE.MeshStandardMaterial({ vertexColors: true, envMapIntensity: 0.8 });
plain.onBeforeCompile = (s) => {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 finish; varying vec2 vFinish;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFinish = finish;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vFinish;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vFinish.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFinish.y;');
};
plain.customProgramCacheKey = () => 'hearth-merged-v1';

interface Bucket { pos: number[]; nor: number[]; col: number[]; fin: number[]; uv: number[]; mat: THREE.Material | null }
interface Baked { part: string; geo: THREE.BufferGeometry; mat: THREE.Material | null; lamp: string | null }
const cache = new Map<string, Baked[]>();
const LAMP: [RegExp, string][] = [[/^Lamp_Head/, 'head'], [/^Lamp_Turn/, 'turn'], [/^Lamp_(Tail|Stop|Brake)/, 'tail'], [/^Lamp_(Clearance|SideMarker|Park|Marker)/, 'marker'], [/Lightbar_Police_Blue/, 'blue'], [/Lightbar_Police_Red/, 'red'], [/^(Lightbar|Beacon|Strobe)(?!.*(Base|Feet|Bracket|Mount))/, 'beacon']];

export function mergeRig(key: string, scene: THREE.Object3D, parts: readonly RigPart[], skip?: RegExp): MergedRig {
  let baked = cache.get(key);
  if (!baked) {
    const buckets = new Map<string, Bucket>(), v = new THREE.Vector3(), n3 = new THREE.Matrix3(), rel = new THREE.Matrix4();
    scene.updateMatrixWorld(true);
    const home = scene.matrixWorld.clone().invert();
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      for (let q: THREE.Object3D | null = o; q; q = q.parent) if (/^Collider/.test(q.name) || skip?.test(q.name)) return;
      const names: string[] = [];
      for (let q: THREE.Object3D | null = o; q && q !== scene; q = q.parent) names.push(q.name);
      const part = parts.find((p) => names.some((k) => p.test.test(k))), mat = m.material as THREE.MeshStandardMaterial;
      const lamp = names.some((k) => /_Housing/.test(k)) ? null : LAMP.find(([t]) => names.some((k) => t.test(k)))?.[1] ?? null;
      const own = lamp || mat.map || mat.transparent || (mat.emissiveIntensity > 0 && mat.emissive?.getHex() > 0) ? mat : null;
      const id = `${part?.key ?? 'body'}|${lamp ?? ''}|${own?.uuid ?? ''}`;
      const b = buckets.get(id) ?? { pos: [], nor: [], col: [], fin: [], uv: [], mat: own };
      buckets.set(id, b);
      const g = m.geometry, P = g.getAttribute('position'), N = g.getAttribute('normal'), U = g.getAttribute('uv'), ix = g.index, c = mat.color ?? new THREE.Color(1, 1, 1);
      rel.multiplyMatrices(home, m.matrixWorld); n3.getNormalMatrix(rel);
      const flip = rel.determinant() < 0, count = ix ? ix.count : P.count, pv = part?.pivot ?? [0, 0, 0];
      for (let i = 0; i < count; i++) {
        const t = i - (i % 3), k = flip ? t + 2 - (i % 3) : i, j = ix ? ix.getX(k) : k;
        v.fromBufferAttribute(P, j).applyMatrix4(rel); b.pos.push(v.x - pv[0], v.y - pv[1], v.z - pv[2]);
        if (N) v.fromBufferAttribute(N, j).applyMatrix3(n3).normalize(); else v.set(0, 1, 0);
        b.nor.push(v.x, v.y, v.z); b.col.push(c.r, c.g, c.b); b.fin.push(mat.roughness ?? 0.8, mat.metalness ?? 0); b.uv.push(U ? U.getX(j) : 0, U ? U.getY(j) : 0);
      }
    });
    baked = [...buckets].map(([id, b]) => {
      const geo = new THREE.BufferGeometry(), f = (k: string, a: number[], s: number) => geo.setAttribute(k, new THREE.Float32BufferAttribute(a, s)), [part, lamp] = id.split('|');
      f('position', b.pos, 3); f('normal', b.nor, 3);
      if (b.mat) f('uv', b.uv, 2); else { f('color', b.col, 3); f('finish', b.fin, 2); }
      geo.computeBoundingSphere();
      return { part, geo, mat: b.mat, lamp: lamp || null };
    });
    cache.set(key, baked);
  }
  const root = new THREE.Group(), groups: Record<string, THREE.Group> = {}, lamps: MergedRig['lamps'] = {};
  for (const p of parts) { const g = new THREE.Group(); g.position.set(...p.pivot); g.name = p.key; groups[p.key] = g; root.add(g); }
  for (const b of baked) {
    let mat = b.mat ?? plain;
    if (b.lamp) mat = lamps[b.lamp] ??= Object.assign((b.mat as THREE.MeshStandardMaterial).clone(), { emissive: new THREE.Color(({ head: '#fff1cf', turn: '#ff9a1e', tail: '#ff1408', marker: '#ff9a1e', blue: '#1450ff', red: '#ff1414', beacon: '#ffa21a' } as Record<string, string>)[b.lamp]), emissiveIntensity: 0.1 });
    const mesh = new THREE.Mesh(b.geo, mat);
    mesh.castShadow = !b.lamp && !mat.transparent; mesh.receiveShadow = true; mesh.raycast = () => {};
    (groups[b.part] ?? root).add(mesh);
  }
  return { root, parts: groups, lamps };
}
