/**
 * Age and dirt on the town's own buildings, street furniture and cars: splashed mud and dust near the ground, grime
 * that runs down from ledges, faded tops. Drawn in the material from the world position, so no two copies match and it
 * costs no textures. Only the town's copies are touched; whatever the player builds or buys stays new.
 */
import * as THREE from 'three';

export const DIRT_NOISE = /* glsl */ `
float wh(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float wn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(wh(i),wh(i+vec2(1,0)),f.x),mix(wh(i+vec2(0,1)),wh(i+vec2(1,1)),f.x),f.y); }
float wf(vec2 p){ return wn(p)*.52+wn(p*2.07+5.1)*.28+wn(p*4.3+2.7)*.2; }
`;
/** `base`: how high mud and dust reach (ft). `amount`: how strong. `runs`: streaks down the face. `fade`: sun-bleached tops. */
interface Wear { base: number; amount: number; runs: number; fade: number }
const wearFor = (id: string): Wear | null => {
  if (/^(home_|prop_|town_counter|cc0_(sofa|wingback|book|filing|drawers|floor|coffee|bistro|chair)|base_(workbench|tool|table))/.test(id)) return null; // indoors
  if (/^arch_roof|roof/.test(id)) return { base: 0, amount: 0.3, runs: 0.55, fade: 0.25 };
  if (/awning/.test(id)) return { base: 0, amount: 0.35, runs: 0.35, fade: 0.35 };
  if (/^(base_wall|base_win|arch_|base_door)/.test(id)) return { base: 1.3, amount: 0.5, runs: 0.11, fade: 0.05 };
  if (/lantern|street_light|traffic/.test(id)) return { base: 1.3, amount: 0.7, runs: 0.25, fade: 0.05 };
  return { base: 0.9, amount: 0.6, runs: 0.25, fade: 0.12 };
};
export function weathered(src: THREE.MeshStandardMaterial, id: string): THREE.MeshStandardMaterial {
  const m = src.clone(), w = wearFor(id);
  if (!w || m.transparent || !(m as THREE.MeshStandardMaterial).isMeshStandardMaterial) return m;
  return dirty(m, w, 'world');
}
/** `space` 'object' keeps the dirt on something that moves; its lowest point is taken as y = 0. */
export function dirty(m: THREE.MeshStandardMaterial, w: Wear, space: 'world' | 'object'): THREE.MeshStandardMaterial {
  const n = (v: number) => v.toFixed(3), before = m.onBeforeCompile.bind(m), key = m.customProgramCacheKey();
  m.onBeforeCompile = (s, r) => {
    before(s, r);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp, vWn;').replace('#include <begin_vertex>', `#include <begin_vertex>
      { mat4 wm = modelMatrix;
      #ifdef USE_INSTANCING
        wm = wm * instanceMatrix;
      #endif
      ${space === 'world' ? 'vWp=(wm*vec4(position,1.)).xyz; vWn=mat3(wm)*normal;' : 'vWp=position; vWn=normal;'} }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWp, vWn;\n${DIRT_NOISE}`).replace('#include <color_fragment>', `#include <color_fragment>
      float wDirt=0.;
      { vec3 N=normalize(vWn); vec2 f=vec2(abs(N.x)>abs(N.z)?vWp.z:vWp.x,vWp.y); float side=1.-smoothstep(.5,.9,abs(N.y)), top=smoothstep(.5,.9,N.y);
        ${space === 'world' ? 'float outside=townRoom(vWp+N*.35)<0?1.:0.;' : 'const float outside=1.;'}
        float patchy=wf(f*vec2(.55,.8)+vWp.xz*.21), fine=wf(f*5.3);
        ${w.base ? `float splash=outside*(1.-smoothstep(${n(w.base * 0.12)},${n(w.base)},vWp.y+(patchy-.5)*${n(w.base * 0.9)}-fine*.18))*(.55+.6*fine);` : 'float splash=0.;'}
        float run=smoothstep(.52,.80,wn(vec2(f.x*2.6,f.y*.10+3.))*.65+wn(vec2(f.x*7.7,f.y*.22))*.45)*side*outside;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.3,.6,.1)))*1.06+.035,${n(w.fade)}*(top+.35*smoothstep(.45,.75,patchy))*outside);
        diffuseColor.rgb*=1.-${n(w.runs)}*run*(.45+.55*patchy);
        diffuseColor.rgb*=1.-.13*outside*smoothstep(.46,.74,patchy);
        wDirt=clamp(splash*${n(w.amount)}+top*.16*(.35+.65*outside)*smoothstep(.4,.7,patchy),0.,1.);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.235,.185,.125)*(.75+.5*fine),wDirt*.82); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.96,wDirt);');
  };
  m.customProgramCacheKey = () => `${key}|dirt|${space}|${w.base}|${w.amount}|${w.runs}|${w.fade}`;
  return m;
}
