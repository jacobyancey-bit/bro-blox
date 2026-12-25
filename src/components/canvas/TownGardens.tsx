/** Gardens round the homes and things on walls: beds, paths, pools, running water, sprinklers, readable menus and pictures, path lights. */
import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useTexture } from '@react-three/drei';
import { PORCH_LIGHTS } from '../../engine/downtown/townLights';
import { ART_ON, FALLS, FOUNTAINS, GARDEN, HOUSE_NUMBERS, PATH_LIGHTS, POOLS, SPRINKLERS, sprinklerOn, type ArtId } from '../../engine/downtown/gardens';
import { nightLevel } from '../../engine/downtown/nightLevel';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { KitCopies } from './TownRoofs';

const time = { value: 0 }, dark = { value: 0 };
const NOISE = 'float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);} float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}';

/** Still water with small moving ripples and dancing light. */
const still = new THREE.MeshStandardMaterial({ color: '#4fb4cf', roughness: 0.08, metalness: 0.05, transparent: true, opacity: 0.66, depthWrite: false });
still.onBeforeCompile = (s) => {
  s.uniforms.uT = time;
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uT; varying vec3 vW; ${NOISE}`)
    .replace('#include <color_fragment>', '#include <color_fragment>\nvec2 cq=vW.xz*1.15; float ca=abs(n2(cq+uT*.35)-n2(cq*1.3-uT*.3+7.)); ca=pow(1.-min(1.,ca*3.2),5.); diffuseColor.rgb+=ca*.32; diffuseColor.a=min(1.,diffuseColor.a+ca*.16);')
    .replace('#include <normal_fragment_maps>', 'vec2 wq=vW.xz*2.1; normal=normalize(normal+vec3(n2(wq+uT*.8)-.5,0.,n2(wq+9.-uT*.7)-.5)*.2);');
};
/** Falling water: white streaks that run down it. uv.y is 1 at the top. */
const falling = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { t: time, night: dark },
  vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `uniform float t,night; varying vec2 u; ${NOISE} void main(){ float v=pow(1.-u.y,.6)*3.+0.; float s=n2(vec2(u.x*26.,(u.y*2.6+t*2.4)))*.6+n2(vec2(u.x*70.,u.y*5.+t*4.2))*.4; float a=smoothstep(.3,.72,s)*(.5+.35*(1.-u.y)); vec3 c=mix(vec3(.62,.84,.92),vec3(1.),s)*mix(1.,.3,night); gl_FragColor=vec4(c,a*smoothstep(0.,.06,u.x)*smoothstep(1.,.94,u.x)+.08); #include <colorspace_fragment>
}`.replace(' #include', '\n#include'),
});
const sheet = (() => {
  const line = [[2.6, 27.2], [4, 26.8], [5.4, 25], [6.6, 20], [7.4, 13], [7.9, 6], [8.2, 0.6]].map(([o, y]) => [o / 12, y / 12]), p: number[] = [], u: number[] = [], ix: number[] = [], n = 10;
  line.forEach(([o, y], j) => { for (let i = 0; i <= n; i++) { p.push((-7 + (14 * i) / n) / 12, y, o + 0.03 * Math.sin(i * 1.9) + 0.02); u.push(i / n, 1 - j / (line.length - 1)); } });
  for (let j = 0; j + 1 < line.length; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; ix.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix); return g;
})();
const oval = (hx: number, hz: number) => { const s = new THREE.Shape(); for (let i = 0; i < 64; i++) { const a = (i / 64) * Math.PI * 2, x = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.77 * hx, y = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.77 * hz; if (i) s.lineTo(x, y); else s.moveTo(x, y); } return new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2); };
const poolTop = POOLS.length ? oval(POOLS[0].hx, POOLS[0].hz) : null;
const discs = mergeGeometries([[1.8, 1.12], [1.04, 2.56], [0.55, 3.4]].map(([r, y]) => new THREE.CircleGeometry(r, 36).rotateX(-Math.PI / 2).translate(0, y, 0)))!;
/** Water over the rims of the two upper bowls: a skirt that leans out as it falls. */
const skirts = mergeGeometries([[0.72, 0.89, 3.48, 2.58], [1.27, 1.45, 2.72, 1.14]].map(([r0, r1, y0, y1]) => new THREE.CylinderGeometry(r0, r1, y0 - y1, 40, 6, true).translate(0, (y0 + y1) / 2, 0)))!;

/** Drops thrown by a sprinkler, each on its own arc. */
const drops = (() => { const n = 420, k: number[] = [], g = new THREE.BufferGeometry(); let s = 9; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < n; i++) k.push(r(), r(), r(), r()); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('k', new THREE.Float32BufferAttribute(k, 4)); return g; })();
const sprayMaterial = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { t: time, on: { value: 0 }, reach: { value: 8 }, kind: { value: 0 }, at: { value: 0.5 } },
  vertexShader: `attribute vec4 k; uniform float t,on,reach,kind,at; varying float a;
  void main(){ float T=.95+reach*.022, u=fract(k.x+t/T), born=t-u*T, el, an, far=reach*(.55+.45*k.y); vec3 o=vec3(0.,at,0.), d;
    if(kind<.5){ float sw=abs(fract(born/7.)*2.-1.)*4.2-2.1; an=sw+(k.z-.5)*.09; d=vec3(sin(an),0.,cos(an)); el=.62*T*T*16.1; el=reach*.24; }
    else if(kind<1.5){ float tilt=sin(born*.7)*.95; o.x=(floor(k.z*17.)/16.-.5)*1.1; d=vec3((o.x)*.5,0.,tilt); el=reach*.62; far=reach*(.9+.1*k.y); }
    else { an=k.z*6.2832; d=vec3(sin(an),0.,cos(an)); el=reach*.2; far=reach*(.25+.75*sqrt(k.y)); }
    vec3 p=o+d*far*u+vec3(k.y-.5,k.w-.5,k.z-.5)*.35*u; p.y=o.y+4.*el*u*(1.-u)*(kind<.5?1.:1.)-at*u;
    a=on*(1.-smoothstep(.86,1.,u))*step(k.w,on); vec4 q=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*q; gl_PointSize=clamp((.034+.05*k.w)*projectionMatrix[1][1]*560./-q.z,1.,14.); }`,
  fragmentShader: 'varying float a; void main(){ float r=length(gl_PointCoord-.5)*2.; if(r>1.||a<.02) discard; gl_FragColor=vec4(vec3(.86,.95,1.),a*(.2+.5*(1.-r))); }',
});
const Sprays: React.FC = () => {
  const mats = useMemo(() => SPRINKLERS.map((s) => { const m = sprayMaterial(); m.uniforms.reach.value = s.reach; m.uniforms.kind.value = s.kind === 'impact' ? 0 : s.kind === 'oscillating' ? 1 : 2; m.uniforms.at.value = s.kind === 'popup' ? 0.62 : s.kind === 'impact' ? 0.66 : 0.4; return m; }), []), refs = useRef<(THREE.Points | null)[]>([]);
  useFrame(() => SPRINKLERS.forEach((s, i) => { const on = sprinklerOn(s, time.value, nightLevel.now), o = refs.current[i]; mats[i].uniforms.on.value = on; if (o) o.visible = on > 0.01; }));
  return <>{SPRINKLERS.map((s, i) => <points key={i} ref={(o) => { refs.current[i] = o; }} geometry={drops} material={mats[i]} position={[s.x, s.y, s.z]} rotation-y={s.yaw} frustumCulled={false} raycast={() => {}} renderOrder={6} />)}</>;
};

const ARTS = [...new Set(Object.values(ART_ON).map((a) => a.art))] as ArtId[];
/** The printed and painted sheets: one draw for each picture. */
const Sheets: React.FC = () => {
  const maps = useTexture(ARTS.map((a) => `/textures/wall_art/${a}.jpg`));
  const group = useMemo(() => {
    const g = new THREE.Group(), o = new THREE.Object3D();
    ARTS.forEach((id, i) => {
      const at = GARDEN.filter((p) => ART_ON[p.id]?.art === id); if (!at.length) return; const a = Object.values(ART_ON).find((q) => q.art === id)!, m = maps[i];
      m.colorSpace = THREE.SRGBColorSpace; m.anisotropy = 8; m.needsUpdate = true;
      const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(a.w, a.h), new THREE.MeshStandardMaterial({ map: m, roughness: 0.8 }), at.length);
      at.forEach((p, k) => { o.position.set(p.x + Math.sin(p.yaw) * (a.out + 0.012), p.y + a.mid, p.z + Math.cos(p.yaw) * (a.out + 0.012)); o.rotation.set(0, p.yaw, 0); o.updateMatrix(); im.setMatrixAt(k, o.matrix); });
      im.receiveShadow = true; im.raycast = () => {}; im.computeBoundingSphere(); g.add(im);
    });
    return g;
  }, [maps]);
  return <primitive object={group} />;
};
const digits = (text: string) => {
  const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = 256; c.height = 96; g.fillStyle = '#f2ede0'; g.font = '800 84px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 128, 52);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
};
const Numbers: React.FC = () => {
  const maps = useMemo(() => HOUSE_NUMBERS.map((n) => digits(n.text)), []);
  return <>{HOUSE_NUMBERS.map((n, i) => <mesh key={i} position={[n.x, n.y, n.z]} rotation-y={n.yaw} raycast={() => {}}><planeGeometry args={[1.25, 0.47]} /><meshStandardMaterial map={maps[i]} transparent alphaTest={0.4} roughness={0.5} /></mesh>)}</>;
};

/** After dark every path light glows and lays a soft pool of light round itself. */
const glow = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { night: dark }, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  vertexShader: 'varying vec2 u; void main(){ u=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }',
  fragmentShader: 'uniform float night; varying vec2 u; void main(){ float r=length(u), a=pow(max(0.,1.-r),2.)*night; gl_FragColor=vec4(vec3(1.,.72,.38)*a*.34,1.); }',
});
const lens = new THREE.MeshBasicMaterial({ color: '#ffd9a0', toneMapped: false }), LIT = new THREE.Color('#ffd9a0'), OFF = new THREE.Color('#8f8878');
/** The glass of the lantern beside each front door, lit from inside after dark. */
const lanternGlass = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, toneMapped: false, depthWrite: false }), CLEAR = new THREE.Color('#dfe6e4');
const PorchGlass: React.FC = () => {
  const panes = useMemo(() => {
    const o = new THREE.Object3D(), m = new THREE.InstancedMesh(new THREE.BoxGeometry(0.53, 0.86, 0.53), lanternGlass, PORCH_LIGHTS.length);
    PORCH_LIGHTS.forEach((l, i) => { o.position.set(l.x, l.y - 0.005, l.z + 0.055); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
    m.raycast = () => {}; m.computeBoundingSphere(); m.renderOrder = 4; return m;
  }, []);
  useFrame(() => { lanternGlass.color.lerpColors(CLEAR, LIT, nightLevel.now); lanternGlass.opacity = 0.3 + 0.55 * nightLevel.now; });
  return <primitive object={panes} />;
};
const PathLights: React.FC = () => {
  const [pool, bulbs] = useMemo(() => {
    const o = new THREE.Object3D(), a = new THREE.InstancedMesh(new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2), glow, PATH_LIGHTS.length), b = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.115, 0.115, 0.23, 16), lens, PATH_LIGHTS.length);
    PATH_LIGHTS.forEach((l, i) => { o.position.set(l.x, l.y - 1.2, l.z); o.updateMatrix(); a.setMatrixAt(i, o.matrix); o.position.set(l.x, l.y, l.z); o.updateMatrix(); b.setMatrixAt(i, o.matrix); });
    for (const m of [a, b]) { m.raycast = () => {}; m.computeBoundingSphere(); } a.renderOrder = 3; return [a, b];
  }, []);
  useFrame(() => { pool.visible = nightLevel.now > 0.05; lens.color.lerpColors(OFF, LIT, nightLevel.now); });
  return <><primitive object={pool} /><primitive object={bulbs} /></>;
};

export const TownGardens: React.FC = () => {
  useFrame((_, dt) => { time.value += Math.min(dt, 0.1); dark.value = nightLevel.now; });
  return (
    <group name="gardens">
      <KitCopies put={GARDEN} />
      <React.Suspense fallback={null}><Sheets /></React.Suspense>
      <Numbers />
      {poolTop && POOLS.map((p, i) => <mesh key={i} geometry={poolTop} material={still} position={[p.x, p.y + p.water, p.z]} receiveShadow renderOrder={4} raycast={() => {}} />)}
      {FOUNTAINS.map((f, i) => <group key={i} position={[f.x, f.y, f.z]}><mesh geometry={discs} material={still} renderOrder={4} raycast={() => {}} /><mesh geometry={skirts} material={falling} renderOrder={5} raycast={() => {}} /></group>)}
      {FALLS.map((f, i) => <mesh key={i} geometry={sheet} material={falling} position={[f.x, f.y, f.z]} rotation-y={f.yaw} renderOrder={5} raycast={() => {}} />)}
      <Sprays />
      <PathLights />
      <PorchGlass />
    </group>
  );
};
