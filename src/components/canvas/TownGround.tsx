/**
 * Downtown's ground, drawn from engine/downtown/ground: streets with a crown, poured gutters, 6 in curbs with rounded
 * corners, ramps, jointed walks that fall to the gutter, storm drains, lawns with rises, and hills around town.
 * Joints, broom lines and rain marks are worked out in the material, so they stay sharp up close and cost no geometry.
 */
import React, { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { uAir } from '../../engine/downtown/weather';
import { useFrame } from '@react-three/fiber';
import { installTownLights } from '../../engine/downtown/townLights';
import { GARDEN_CLEAR } from '../../engine/downtown/gardens';
import { CROSSWALK, GARAGE_PAD, GAS_PAD, LOOPS, LOT, NEIGHBOUR_HOUSES, ROADS, STALLS, STOP_S, loopPose, type Rect } from '../../engine/downtown/layout';
import { FACE_FT, SHELVES, WATERWAY, YARD, CURB_FT, CURB_IN, CURB_OUT, CURB_TOP_FT, CROWN, DIPS, DRAINS, GUTTER_FT, GUTTER_Y, JOINT_FT, PAN_SLOPE, SECTION_FT, TOWN_FLAT, WALK_FT, channelY, curbDist, landY, roadY, walkY } from '../../engine/downtown/ground';

installTownLights();
const f = (v: number) => v.toFixed(5);
const rect4 = (r: Rect) => `vec4(${f(r.x0)},${f(r.x1)},${f(r.z0)},${f(r.z1)})`;
const NOISE = /* glsl */ `
varying vec3 vGw; varying vec2 vGuv; varying vec3 vGn;
float gh(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float gn(vec2 p){ p=mat2(.8,-.6,.6,.8)*p; vec2 i=floor(p),q=fract(p); q=q*q*(3.-2.*q); return mix(mix(gh(i),gh(i+vec2(1,0)),q.x),mix(gh(i+vec2(0,1)),gh(i+vec2(1,1)),q.x),q.y); }
float gf(vec2 p){ return gn(p)*.5+gn(p*2.03+7.1)*.27+gn(p*4.11+3.7)*.15+gn(p*8.3+1.9)*.08; }
float gline(float x,float every,float w){ float a=abs(fract(x/every+.5)-.5)*every, aa=fwidth(x)*.8+1e-4; return (1.-smoothstep(w-aa,w+aa,a))*min(1.,w*2.2/aa); }
float sdr(vec2 p,vec4 b,float r){ vec2 q=abs(p-(b.xz+b.yw)*.5)-(b.yw-b.xz)*.5+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
const vec4 OUTB=vec4(${f(CURB_OUT.x0)},${f(CURB_OUT.x1)},${f(CURB_OUT.z0)},${f(CURB_OUT.z1)}); const vec4 INB=vec4(${f(CURB_IN.x0)},${f(CURB_IN.x1)},${f(CURB_IN.z0)},${f(CURB_IN.z1)});
/** Feet off the middle of the nearest lane (Main, Central, Oak, West are all the same two loops). */
float lane(vec2 p){ float a=abs(sdr(p,${rect4(LOOPS.outer)},${f(LOOPS.outer.r)})), b=abs(sdr(p,${rect4(LOOPS.inner)},${f(LOOPS.inner.r)})); return min(a,b); }
/** Where tyres run: a pair of paths 2.6 ft either side of the lane's middle. */
float tyres(vec2 p){ float l=lane(p)+(gn(p*.21)-.5)*.7; return smoothstep(1.5,.35,abs(l-2.6)); }
/** Mud carried off the building lot onto the walk and road, thinning as it goes. */
float mud(vec2 p){ vec2 q=abs(p-vec2(${f((LOT.x0 + LOT.x1) / 2)},${f((LOT.z0 + LOT.z1) / 2)}))-vec2(${f((LOT.x1 - LOT.x0) / 2)},${f((LOT.z1 - LOT.z0) / 2)}); float d=length(max(q,0.)); float n=gf(p*.5+3.)*.6+gf(p*2.3)*.4; return smoothstep(.40,.62,n+.30*(1.-smoothstep(0.,14.,d))-.10)*(1.-smoothstep(3.,16.,d)); }
/** Boot prints and drips: small dark spots, some spots none, some many. */
float spots(vec2 p,float every,float r){ vec2 c=floor(p/every); float s=0.; for(int i=-1;i<=1;i++) for(int k=-1;k<=1;k++){ vec2 g=c+vec2(i,k); float o=gh(g+17.); vec2 at=(g+.2+.6*vec2(gh(g+3.),gh(g+9.)))*every; s=max(s,step(.55,o)*(1.-smoothstep(r*(.4+o*.5),r*(.7+o*.6),length(p-at)))); } return s; }
vec3 bump(vec3 n,float h,float k){ vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition); vec3 r1=cross(dy,n),r2=cross(n,dx); float det=dot(dx,r1); vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2)*k; return normalize(abs(det)*n-g); }
`;
/** A lit material whose colour, roughness and small relief come from the ground position. `paint` sets col, rough and h (feet). */
function groundMaterial(key: string, paint: string, opts: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95, ...opts });
  m.customProgramCacheKey = () => `town-ground-${key}`;
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGw; varying vec2 vGuv; varying vec3 vGn; attribute vec2 guv;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvec4 gw0=vec4(position,1.);\n#ifdef USE_INSTANCING\ngw0=instanceMatrix*gw0;\n#endif\nvGw=(modelMatrix*gw0).xyz; vGuv=guv; vGn=normal;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\nvec2 gp=vGw.xz; vec3 col=diffuseColor.rgb; float rough=.95; float h=0.; float far=length(vViewPosition);\n${paint}\ndiffuseColor.rgb=col;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=rough;')
      .replace('#include <normal_fragment_maps>', 'normal=bump(normal,h,1.-smoothstep(14.,48.,far));');
  };
  return m;
}

/** Concrete: guv = (feet along the curb, feet behind the curb; negative in the gutter). */
const concrete = groundMaterial('concrete', /* glsl */ `
  float s=vGuv.x,t=vGuv.y; float walk=step(${f(CURB_TOP_FT)},t); float gut=1.-step(0.,t);
  float mott=gf(gp*.35); float fine=gf(gp*7.);
  col=mix(vec3(.60,.575,.54),vec3(.70,.68,.645),mott)*(.93+.14*fine);
  // Each slab was poured on its own day: a slightly different grey.
  col*=.955+.09*gh(vec2(floor(s/${f(JOINT_FT)}),floor(t/4.)+3.))*walk+.045*(1.-walk);
  col=mix(col,vec3(.80,.775,.73)*(.94+.12*fine),(1.-walk)*(1.-gut)*.75); // the curb's paler top
  // Joints: across the walk every ${JOINT_FT} ft, along it behind the curb and down the middle, sections in the gutter.
  float j=gline(s,${f(JOINT_FT)},.035)*walk; j=max(j,gline(t-4.25,100.,.035)*walk); j=max(j,(1.-smoothstep(.02,.05,abs(t-${f(CURB_TOP_FT)}))));
  j=max(j,gline(s,${f(SECTION_FT)},.03)*(1.-walk)); j=max(j,gline(s,${f(SECTION_FT * 2)},.055));
  j=max(j,(1.-smoothstep(.015,.05,abs(t)))*.7);
  // Broom lines run across the walk so rain runs off them to the street.
  float broom=sin(s*62.+gn(gp*3.)*2.)*walk; h=broom*.0012*(1.-smoothstep(8.,26.,far))+fine*.006-j*.03;
  // Rain marks: thin streaks that follow the fall, darker by the curb, over its face and along the bottom of the gutter.
  float run=gn(vec2(s*1.7,t*.16+4.))*gn(vec2(s*5.3,t*.35)); float low=1.-smoothstep(0.,7.,max(t,0.));
  float wet=smoothstep(.30,.62,run)*(.10+.24*low); wet=max(wet,gut*(1.-smoothstep(.15,1.1,-t+gn(vec2(s*.6,2.))*.5))*.42);
  wet+=j*walk*.0+(1.-smoothstep(0.,.35,abs(fract(s/${f(JOINT_FT)}+.5)-.5)*${f(JOINT_FT)}))*walk*.07*low;
  col*=1.-wet; rough=mix(.93,.62,wet*1.6); col*=1.-.62*j;
  // Years of use. Traffic film: broad grey-brown patches, heaviest by the road and in the joints.
  float age=gf(gp*.13+21.), film=smoothstep(.36,.70,age)*.6+.4*smoothstep(.45,.75,gf(gp*.9+5.));
  col=mix(col,col*vec3(.66,.62,.55),film*(.34+.32*low));
  float seam=(1.-smoothstep(.0,.30,abs(fract(s/${f(JOINT_FT)}+.5)-.5)*${f(JOINT_FT)}))*walk; col=mix(col,vec3(.20,.17,.12),seam*smoothstep(.45,.8,gf(gp*1.9))*.55);
  col=mix(col,vec3(.17,.23,.09),max(j,seam*.6)*walk*smoothstep(.58,.74,gf(gp*.31+2.))*.75); // moss in some joints
  // Old gum and drips, a few spills, and hairline cracks.
  col*=1.-.42*spots(gp,1.9,.075)*walk*smoothstep(.35,.6,age); col*=1.-.24*smoothstep(.66,.74,gf(gp*.42+31.))*walk;
  float hk=dot(gp,vec2(.79,.61))*.061+(gf(gp*.5+9.)-.5)*.10+(gn(gp*2.3)-.5)*.014; float hair=(1.-smoothstep(0.,.0013,abs(fract(hk)-.5)))*smoothstep(.60,.68,gn(gp*.09+8.))*walk; col*=1.-.5*hair*(1.-smoothstep(25.,60.,far)); h-=hair*.02;
  // The curb: black tyre rub on its face, chipped nose, silt along the gutter.
  float face=step(-.01,t)*(1.-smoothstep(.07,.13,t)); col=mix(col,vec3(.075),face*smoothstep(.48,.72,gn(vec2(s*.22,3.))*.6+gn(vec2(s*1.6,vGw.y*9.))*.45)*.72);
  float chip=smoothstep(.70,.76,gn(vec2(s*1.9,8.))*.7+gn(vec2(s*6.,2.))*.35)*smoothstep(.03,.06,t)*(1.-smoothstep(.12,.26,t)); col=mix(col,vec3(.42,.38,.32),chip*.8); h-=chip*.05;
  float silt=gut*smoothstep(.35,.65,gf(vec2(s*.5,t*1.6)))*(1.-smoothstep(.2,1.4,-t)); col=mix(col,vec3(.21,.165,.105)*(.8+.5*fine),silt*.75); h+=silt*fine*.02;
  float m=mud(gp)*(.55+.45*fine); col=mix(col,vec3(.27,.195,.115)*(.75+.5*fine),m*.82); h+=m*.018*fine; rough=mix(rough,.97,max(film*.5,max(silt,m)));
`, { side: THREE.DoubleSide });

const asphalt = groundMaterial('asphalt', /* glsl */ `
  float d=min(-sdr(gp,OUTB,${f(CURB_OUT.r)}),sdr(gp,INB,${f(CURB_IN.r)})); if(d<${f(GUTTER_FT - 0.01)}) discard;
  float a=gn(gp*22.),b=gf(gp*.16),c=gn(gp*60.);
  col=vec3(.098,.104,.115)*(.8+.45*b)*(.82+.36*mix(.5,a,1.-smoothstep(20.,70.,far)));
  col+=vec3(.10)*step(.87,c)*(1.-smoothstep(10.,40.,far)); // pale stones in the surface
  // Two paler paths where tyres run in each lane, and rain-dark edges by the gutter.
  col*=1.-.22*(1.-smoothstep(2.,4.5,d)); h=a*.006+c*.0015;
  float ck=dot(gp,normalize(vec2(.86,.51)))*.043+(gf(gp*.35)-.5)*.10+(gn(gp*1.7)-.5)*.012; float crack=(1.-smoothstep(.0,.0016,abs(fract(ck)-.5)))*smoothstep(.55,.62,gn(gp*.07+5.)); col*=1.-.26*crack*(1.-smoothstep(30.,80.,far)); rough=.9;
  // Repairs: squares of newer, darker tar with a sealed edge.
  vec2 pc=floor(gp/vec2(23.,17.)), po=(gp-(pc+.5)*vec2(23.,17.))-(vec2(gh(pc+4.),gh(pc+7.))-.5)*vec2(8.,5.); float pk=step(.72,gh(pc+1.)); vec2 ps=abs(po)-vec2(2.2+3.*gh(pc+2.),1.6+1.6*gh(pc+5.)); float pe=max(ps.x,ps.y)+(gn(gp*3.)-.5)*.10;
  col=mix(col,vec3(.060,.063,.069)*(.8+.4*a),pk*(1.-smoothstep(-.03,.03,pe))*.8); col*=1.-.5*pk*(1.-smoothstep(.05,.13,abs(pe)));
  // Poured sealer over old cracks, polished tyre paths, the drip line between them, and black marks where cars brake.
  float sl=(1.-smoothstep(.0045,.0075,abs(gf(gp*.055+3.)-.5)))*smoothstep(.5,.62,gn(gp*.045+15.)); col=mix(col,vec3(.028),sl*.8); rough=mix(rough,.45,sl*.7);
  float ty=tyres(gp), wob=.7+.6*gf(gp*.4); col=mix(col,col*1.42+.012,ty*.5*wob); rough-=.10*ty;
  float ln=lane(gp); col*=1.-.30*(1.-smoothstep(.3,1.5,ln+(gf(gp*.6)-.5)*1.2))*wob;
  float stp=max((1.-smoothstep(0.,34.,abs(gp.x-${f(CROSSWALK.x - 26)})))*step(117.,gp.y),(1.-smoothstep(0.,34.,abs(gp.x-${f(CROSSWALK.x + 26)})))*step(gp.y,117.))*step(97.,gp.y);
  col*=1.-.5*ty*stp*smoothstep(.45,.7,gn(vec2(gp.x*.07,gp.y*2.1)));
  // Oil where cars park, dust and grit gathered against the gutter, mud off the lot.
  float par=step(97.,gp.y)*(1.-smoothstep(8.,9.,d))*step(120.,gp.x)*step(gp.x,310.); float oil=par*smoothstep(.60,.72,gf(gp*.55+13.)); col=mix(col,vec3(.022,.021,.024),oil*.75); rough=mix(rough,.38,oil*.8);
  float grit=(1.-smoothstep(2.,5.5,d+(gf(gp*.7)-.5)*3.5)); col=mix(col,vec3(.20,.17,.125)*(.7+.6*a),grit*.42);
  float mm=mud(gp)*(.5+.5*a); col=mix(col,vec3(.235,.17,.10)*(.7+.5*a),mm*.7);
`);

const earth = groundMaterial('earth', /* glsl */ `
  float dO=sdr(gp,OUTB,${f(CURB_OUT.r)}),dI=sdr(gp,INB,0.); if(dO<${f(WALK_FT - 0.05)}&&dI>${f(-(WALK_FT - 0.05))}) discard;
  float a=gf(gp*.09),b=gf(gp*.8),c=gn(gp*9.),e=gn(gp*vec2(26.,31.));
  vec3 lush=vec3(.150,.300,.085),dry=vec3(.330,.370,.130),dark=vec3(.085,.190,.055);
  col=mix(lush,dry,smoothstep(.42,.70,a)); col=mix(col,dark,smoothstep(.55,.8,b)*.55);
  col*=.80+.34*c*(1.-smoothstep(30.,120.,far))+.22*e*(1.-smoothstep(12.,45.,far))+.12;
  // Bare soil shows on the steeper banks and in worn patches.
  float steep=1.-normalize(vGn).y;
  vec3 soil=vec3(.36,.265,.17)*(.8+.4*c); col=mix(col,soil,clamp(smoothstep(.035,.09,steep+b*.03)*.55+smoothstep(.70,.80,b)*.5,0.,.8));
  h=c*.022+e*.008+b*.10;
`);

const dirt = groundMaterial('dirt', /* glsl */ `
  float a=gf(gp*.22),b=gf(gp*1.4),c=gn(gp*13.),e=gn(gp*34.);
  col=mix(vec3(.40,.31,.20),vec3(.56,.46,.31),a)*(.82+.3*b)*(.88+.24*c); col=mix(col,vec3(.62,.58,.5),step(.90,e)*.7*(1.-smoothstep(12.,40.,far)));
  float rut=sin(gp.x*1.9+gn(gp*.4)*3.)*.5+.5; h=b*.08+c*.02+rut*.015+step(.90,e)*.015;
`);

const pad = groundMaterial('pad', /* glsl */ `
  float m=gf(gp*.4),k=gf(gp*6.); col=vec3(.30,.30,.295)*(.85+.3*m)*(.92+.16*k); float j=max(gline(gp.x-296.,9.,.03),gline(gp.y-137.,9.,.03)); col*=1.-.55*j; h=k*.006-j*.03;
  float oil=smoothstep(.62,.8,gf(gp*.5+9.)); col*=1.-.25*oil; rough=mix(.92,.6,oil);
  float drip=smoothstep(.55,.7,gf(gp*1.3+4.))*(1.-smoothstep(2.,9.,length((gp-vec2(296.,150.))*vec2(.6,1.)))); col=mix(col,vec3(.05,.047,.045),max(drip*.7,oil*.45)); rough=mix(rough,.42,drip*.7);
  col=mix(col,col*vec3(.72,.67,.59),smoothstep(.38,.7,gf(gp*.17+6.))*.6); col*=1.-.4*spots(gp,2.3,.09);
`);

/** The works yard: old tar with trucks' tyre paths, cracks filled with sealer, oil under the stalls and a paler, dusty edge. */
const yardTop = groundMaterial('yard', /* glsl */ `
  float a=gn(gp*22.),b=gf(gp*.14),c=gn(gp*58.); vec2 e2=min(gp-vec2(${f(YARD.x0)},${f(YARD.z0)}),vec2(${f(YARD.x1)},${f(YARD.z1)})-gp); float ed=min(e2.x,e2.y);
  col=vec3(.112,.115,.122)*(.8+.5*b)*(.84+.32*a); col+=vec3(.09)*step(.87,c)*(1.-smoothstep(10.,40.,far)); h=a*.006+c*.0015;
  float sl=(1.-smoothstep(.0045,.0075,abs(gf(gp*.06+13.)-.5)))*smoothstep(.45,.6,gn(gp*.05+2.)); col=mix(col,vec3(.03),sl*.8); rough=mix(.92,.5,sl);
  float drive=smoothstep(3.2,1.2,min(abs(gp.y-30.+sin(gp.x*.05)),abs(gp.y-72.)))*(1.-smoothstep(360.,384.,gp.x)); col*=1.+.35*drive;
  float oil=smoothstep(.60,.72,gf(gp*.5+4.))*(1.-smoothstep(12.,20.,abs(gp.x-384.))); col=mix(col,vec3(.024,.022,.026),oil*.75); rough=mix(rough,.4,oil*.8);
  col=mix(col,vec3(.27,.235,.175)*(.75+.5*a),(1.-smoothstep(.3,3.6,ed+(gf(gp*.6)-.5)*4.))*.65);
`);

/** Geometry from rows of points; every row has the same number of points. guv holds (along, behind). */
function strip(rows: { p: [number, number, number]; s: number; t: number }[][]): THREE.BufferGeometry {
  const w = rows[0].length, pos: number[] = [], uv: number[] = [], ix: number[] = [];
  for (const r of rows) for (const q of r) { pos.push(...q.p); uv.push(q.s, q.t); }
  for (let i = 0; i + 1 < rows.length; i++) for (let k = 0; k + 1 < w; k++) { const a = i * w + k; ix.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('guv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix);
  g.computeVertexNormals();
  // Everything here is seen from above or from the street: turn the strip over if it came out facing down.
  const n = g.getAttribute('normal'); let up = 0; for (let i = 0; i < n.count; i++) up += n.getY(i);
  if (up < 0) { for (let i = 0; i < ix.length; i += 3) { const a = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = a; } g.setIndex(ix); g.computeVertexNormals(); }
  return g;
}
function grid(xs: number[], zs: number[], y: (x: number, z: number) => number): THREE.BufferGeometry {
  return strip(xs.map((x) => zs.map((z) => ({ p: [x, y(x, z), z] as [number, number, number], s: x, t: z }))));
}
const range = (a: number, b: number, step: number) => { const n = Math.max(1, Math.round((b - a) / step)); return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n); };

/** Stations round a curb line: the point, the way toward the walk, and the feet travelled. */
function curbPath(b: typeof CURB_IN, toWalk: 1 | -1): { at: (t: number) => [number, number]; s: number }[] {
  const out: { at: (t: number) => [number, number]; s: number }[] = [], { x0, x1, z0, z1, r } = b;
  let s = 0;
  const line = (ax: number, az: number, bx: number, bz: number, nx: number, nz: number) => {
    const L = Math.hypot(bx - ax, bz - az);
    for (const q of range(0, L, 1)) { const x = ax + ((bx - ax) * q) / L, z = az + ((bz - az) * q) / L; out.push({ at: (t) => [x + nx * t * toWalk, z + nz * t * toWalk], s: s + q }); }
    s += L;
  };
  const arc = (cx: number, cz: number, a0: number) => {
    const L = (r * Math.PI) / 2;
    for (const q of range(0, 1, 1 / 14)) { const a = a0 - (q * Math.PI) / 2, ux = Math.cos(a), uz = Math.sin(a); out.push({ at: (t) => [cx + ux * (r + t * toWalk), cz + uz * (r + t * toWalk)], s: s + q * L }); }
    s += L;
  };
  line(x0 + r, z1, x1 - r, z1, 0, 1); arc(x1 - r, z1 - r, Math.PI / 2);
  line(x1, z1 - r, x1, z0 + r, 1, 0); arc(x1 - r, z0 + r, 0);
  line(x1 - r, z0, x0 + r, z0, 0, -1); arc(x0 + r, z0 + r, -Math.PI / 2);
  line(x0, z0 + r, x0, z1 - r, -1, 0); arc(x0 + r, z1 - r, -Math.PI);
  return out;
}

function concreteParts(): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  for (const [b, dir] of [[CURB_OUT, 1], [CURB_IN, -1]] as const) {
    const path = curbPath(b, dir);
    const sweep = (ts: number[], y: (x: number, z: number, t: number) => number) => out.push(strip(path.map((q) => ts.map((t) => { const [x, z] = q.at(t); return { p: [x, y(x, z, t), z] as [number, number, number], s: q.s, t }; }))));
    const top = (x: number, z: number) => walkY(x, z, 0);
    sweep([-GUTTER_FT, -1, 0], (_x, _z, t) => roadY(-t));
    // Curb face with a slight lean and a rounded nose, then the top and the walk. At a ramp the face shrinks to nothing.
    sweep([0, 0.05], (x, z, t) => (t === 0 ? GUTTER_Y : Math.max(GUTTER_Y, top(x, z) - 0.07)));
    sweep([0.05, 0.08, 0.14], (x, z, t) => Math.max(GUTTER_Y, top(x, z) - (t === 0.05 ? 0.07 : t === 0.08 ? 0.025 : 0)));
    sweep([0.14, CURB_TOP_FT, 1.5, 3, 4.5, 6, 7, WALK_FT], (x, z, t) => walkY(x, z, t));
  }
  // The wider walks on Main Street carry on level behind the first 8 ft.
  const flat = (r: Rect, nz: number, z: number) => out.push(strip(range(r.x0, r.x1, 2).map((x) => range(r.z0, r.z1, 1).map((q) => ({ p: [x, walkY(x, q, (q - z) * nz), q] as [number, number, number], s: x - CURB_IN.x0 - CURB_IN.r, t: (q - z) * nz })))));
  flat({ x0: 134, x1: 306, z0: 88, z1: 89 }, -1, 97); flat({ x0: 96, x1: 344, z0: 145, z1: 148 }, 1, 137);
  return out;
}

/** Paint that has been driven on: thin and broken in the tyre paths, chipped at the edges, greyed with road film. */
const paintMaterial = groundMaterial('paint', /* glsl */ `
  float a=gn(gp*22.),big=gf(gp*.33+17.),chipN=gf(gp*4.6+3.)*.62+gn(gp*19.)*.38, ty=tyres(gp);
  float worn=.10+.24*smoothstep(.35,.7,big)+.22*ty+.08*step(97.,gp.y)*ty; // how much has gone
  float left=smoothstep(worn-.07,worn+.10,chipN+.06);
  float crackP=1.-smoothstep(.0,.012,abs(gf(gp*1.7+23.)-.5)); left*=1.-.7*crackP*smoothstep(.4,.7,big);
  col*=.80+.14*a; col=mix(col,col*vec3(.60,.57,.52),.35+.40*smoothstep(.4,.75,gf(gp*.8+2.))); // film
  col=mix(col,vec3(.10,.10,.105),ty*.28*gn(vec2(gp.x*.4,gp.y*7.)));
  float mm=mud(gp); col=mix(col,vec3(.25,.18,.105),mm*.6);
  diffuseColor.a=mix(.93,.72,ty)*left; rough=.82;
`, { vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
/** Road paint, laid on the crown of the street. */
function paintGeometry(): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [], ix: number[] = [], c = new THREE.Color();
  const m = (x0: number, x1: number, z0: number, z1: number, color = '#ece8dc') => {
    const xs = range(x0, x1, 4), zs = range(z0, z1, 1.5), base = pos.length / 3; c.set(color);
    for (const x of xs) for (const z of zs) { pos.push(x, roadY(Math.max(0, curbDist(x, z))) + 0.015, z); col.push(c.r, c.g, c.b); }
    for (let i = 0; i + 1 < xs.length; i++) for (let k = 0; k + 1 < zs.length; k++) { const a = base + i * zs.length + k; ix.push(a, a + 1, a + zs.length, a + 1, a + zs.length + 1, a + zs.length); }
  };
  const Y = '#e2ae32';
  for (const d of [-0.35, 0.2]) {
    m(126, CROSSWALK.x - 8, 117 + d, 117.15 + d, Y); m(CROSSWALK.x + 8, 314, 117 + d, 117.15 + d, Y);
    m(126, 314, -25 + d, -24.85 + d, Y); m(115 + d, 115.15 + d, -14, 97, Y); m(325 + d, 325.15 + d, -14, 97, Y);
  }
  // Crossing: 24 in bars on 24 in gaps, and stop lines.
  for (let z = CROSSWALK.z0 + GUTTER_FT; z < CROSSWALK.z1 - GUTTER_FT - 1; z += 4) m(CROSSWALK.x - CROSSWALK.halfW, CROSSWALK.x + CROSSWALK.halfW, z, z + 2);
  const so = loopPose('outer', STOP_S.outer).x, si = loopPose('inner', STOP_S.inner).x;
  m(so - 0.5, so + 0.5, 117.4, 128); m(si - 0.5, si + 0.5, 106, 116.6);
  for (const s of STALLS) {
    const z0 = s.loop === 'outer' ? 128 : 97 + GUTTER_FT, z1 = s.loop === 'outer' ? 137 - GUTTER_FT : 106, half = 11.6, p = s.player ? '#6fb4e0' : '#ece8dc', lane = s.loop === 'outer' ? z0 : z1;
    m(s.x - half, s.x - half + 0.3, z0, z1, p); m(s.x + half - 0.3, s.x + half, z0, z1, p); m(s.x - half, s.x + half, lane - 0.15, lane + 0.15, p);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(ix); g.computeVertexNormals();
  return g;
}

/** Many copies of one small shape. */
const Copies: React.FC<{ geometry: THREE.BufferGeometry; material: THREE.Material; at: THREE.Matrix4[]; shadow?: boolean }> = ({ geometry, material, at, shadow = false }) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => { const im = ref.current; if (!im) return; at.forEach((m, i) => im.setMatrixAt(i, m)); im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); }, [at]);
  return <instancedMesh ref={ref} args={[geometry, material, at.length]} castShadow={shadow} receiveShadow raycast={() => {}} />;
};

/** The yellow warning pads and the iron grates: scuffed, faded, a little rusty. */
const warn = groundMaterial('warn', /* glsl */ `
  float n=gf(gp*2.7),k=gn(gp*17.); col=mix(col,col*vec3(.62,.60,.58)+.02,.35+.5*smoothstep(.35,.7,n)); col=mix(col,vec3(.23,.19,.14),smoothstep(.56,.78,gf(gp*.9+4.))*.55+.10*k); rough=.88;
`, { color: '#d9a520' });
const iron = groundMaterial('iron', /* glsl */ `
  float n=gf(gp*4.1),k=gn(gp*31.); col=mix(col,vec3(.24,.105,.045)*(.7+.6*k),smoothstep(.40,.72,n)*.75); rough=mix(.55,.95,n);
`, { color: '#3a3d40', metalness: 0.35 });
const hole = new THREE.MeshBasicMaterial({ color: '#07080a' });
const dome = new THREE.CylinderGeometry(0.016, 0.038, 0.017, 7), box = new THREE.BoxGeometry(1, 1, 1);
/** Grass blades: three crossed leaves a few inches tall. */
const tuft = (() => {
  const p: number[] = [], n: number[] = [];
  for (let i = 0; i < 6; i++) { const a = i * 1.13, x = Math.cos(a), z = Math.sin(a), l = 0.05 + (i % 2) * 0.03, h = 0.24 + (i % 3) * 0.09, w = 0.02, q = [x * l, h * 0.55, z * l], tip = [x * (l + 0.1), h * 0.86, z * (l + 0.1)];
    // Each leaf stands up, then bends over at the middle.
    const A = [-z * w, 0, x * w], B = [z * w, 0, -x * w], C = [q[0] - z * w * 0.8, q[1], q[2] + x * w * 0.8], D = [q[0] + z * w * 0.8, q[1], q[2] - x * w * 0.8];
    for (const v of [A, B, D, A, D, C, C, D, tip]) { p.push(...v); n.push(0, 1, 0); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); return g;
})();
const blade = new THREE.MeshStandardMaterial({ color: '#8fbf55', roughness: 0.9, side: THREE.DoubleSide, emissive: '#2f4a17', emissiveIntensity: 0.55 });
/** Grass leans with the wind and is not all one green. */
blade.onBeforeCompile = (s) => {
  s.uniforms.uAir = uAir;
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec4 uAir; varying float vTone;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvec2 root=instanceMatrix[3].xz; vTone=position.y*1.5+.35*sin(root.x*.31+root.y*.17)+.25*sin(root.x*3.7-root.y*2.9); float g=.5+.5*sin(uAir.z*1.3-dot(root,uAir.xy)*.5/max(uAir.w,.05)); float h=position.y*position.y; mat3 airM=mat3(instanceMatrix); vec3 push=vec3(uAir.x,0.,uAir.y)*(.25+1.5*g)+.12*vec3(sin(uAir.z*1.9+root.x*.7),0.,cos(uAir.z*1.6+root.y*.6)); transformed+=transpose(airM)*push*h*1.3/max(dot(airM[1],airM[1]),.1); transformed.y-=h*uAir.w*g*.35;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vTone;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb*=.72+.55*clamp(vTone,-.3,.9); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42,.40,.17),clamp(vTone-.62,0.,.4));');
};

function details() {
  const M = (p: [number, number, number], rot: THREE.Euler, s: [number, number, number]) => new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(rot), new THREE.Vector3(...s));
  const domes: THREE.Matrix4[] = [], pads: THREE.BufferGeometry[] = [], bars: THREE.Matrix4[] = [], holes: THREE.Matrix4[] = [], tufts: THREE.Matrix4[] = [];
  const cross = DIPS[0], step = 2.35 / 12;
  for (const [edge, dir] of [[97, -1], [137, 1]] as const) {
    const y = (x: number, t: number) => walkY(x, edge + dir * t, t) + 0.012;
    pads.push(strip([-cross.half, cross.half].map((dx) => [0.5, 2.5].map((t) => ({ p: [cross.x + dx, y(cross.x + dx, t), edge + dir * t] as [number, number, number], s: 0, t })))));
    for (let x = cross.x - cross.half + 0.15; x < cross.x + cross.half - 0.05; x += step) for (let t = 0.62; t < 2.45; t += step) domes.push(M([x, y(x, t) + 0.008, edge + dir * t], new THREE.Euler(), [1, 1, 1]));
  }
  for (const d of DRAINS) {
    const yaw = Math.atan2(d.nx, d.nz), tilt = new THREE.Euler(-Math.atan(PAN_SLOPE), yaw, 0, 'YXZ'), px = -d.nz, pz = d.nx;
    const mid = (o: number, side: number): [number, number] => [d.x + d.nx * o + px * side, d.z + d.nz * o + pz * side];
    const [cx, cz] = mid(1, 0); holes.push(M([cx, roadY(1) + 0.004, cz], tilt, [2.9, 0.004, 1.7]));
    // Opening in the curb face, with the curb's top carrying on over it.
    const [hx, hz] = mid(-0.005, 0); holes.push(M([hx, GUTTER_Y + CURB_FT * 0.42, hz], new THREE.Euler(0, yaw, 0), [4.4, CURB_FT * 0.62, 0.02]));
    for (let i = -5; i <= 5; i++) { const [x, z] = mid(1, i * 0.28); bars.push(M([x, roadY(1) + 0.012, z], tilt, [0.09, 0.035, 1.75])); }
    for (const o of [0.12, 1, 1.88]) { const [x, z] = mid(o, 0); bars.push(M([x, roadY(o) + 0.014, z], tilt, [3.05, 0.04, 0.1])); }
    for (const q of [-1.5, 1.5]) { const [x, z] = mid(1, q); bars.push(M([x, roadY(1) + 0.014, z], tilt, [0.1, 0.04, 1.8])); }
  }
  // Longer grass along edges, on the rises and in drifts on the hills.
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const inR = (r: Rect, x: number, z: number, k = 0) => x > r.x0 - k && x < r.x1 + k && z > r.z0 - k && z < r.z1 + k;
  for (let i = 0; i < 110000 && tufts.length < 24000; i++) {
    const near = i % 3 !== 0, x = near ? 134 + rnd() * 172 : 40 + rnd() * 360, z = near ? -6 + rnd() * 94 : -100 + rnd() * 330;
    const inside = inR({ x0: 134.3, x1: 305.7, z0: -5.7, z1: 87.7 }, x, z), outside = !inR({ x0: 95.7, x1: 344.3, z0: -44.3, z1: 148.3 }, x, z);
    if ((!inside && !outside) || inR({ x0: 229, x1: 297, z0: 45.5, z1: 55.5 }, x, z, 0.2) || inR(LOT, x, z, -0.2) || inR({ x0: 128, x1: 266, z0: 146, z1: 170 }, x, z) || inR(GAS_PAD, x, z, 0.4) || inR(GARAGE_PAD, x, z, 0.8) || NEIGHBOUR_HOUSES.some((h) => inR({ x0: h.minX - 1, x1: h.minX + 41, z0: h.minZ - 1, z1: h.minZ + 33 }, x, z)) || GARDEN_CLEAR.some((q) => inR(q, x, z)) || inR(YARD, x, z, 2) || channelY(x, z) !== null || Math.abs(z - WATERWAY.z) < WATERWAY.top + 1.4 || SHELVES.some((s) => z > s.z1 - 1 && z < s.z1 + 2.4 && x > s.x0 - 30 && x < s.x1 + 30)) continue;
    if (Math.sin(x * 0.7) * Math.cos(z * 0.6) + Math.sin(x * 0.19 + z * 0.23) < -0.1) continue;
    const k = 0.5 + rnd() * 0.75; tufts.push(M([x, landY(x, z) - 0.03, z], new THREE.Euler(0, rnd() * 6.28, 0), [k * 1.3, k, k * 1.3]));
  }
  return { domes, pads, bars, holes, tufts };
}

export const TownGround: React.FC = () => {
  const g = useMemo(() => {
    const cm = range(CURB_OUT.x0, CURB_OUT.x1, 2), cz = range(CURB_OUT.z0, CURB_OUT.z1, 2), edge = GUTTER_Y + GUTTER_FT * PAN_SLOPE;
    const roads = ROADS.map((r) => grid(cm.filter((x) => x >= r.x0 && x <= r.x1).concat([r.x0, r.x1]).sort((a, b) => a - b).filter((v, i, a) => !i || v - a[i - 1] > 1e-6), cz.filter((z) => z >= r.z0 && z <= r.z1).concat([r.z0, r.z1]).sort((a, b) => a - b).filter((v, i, a) => !i || v - a[i - 1] > 1e-6), (x, z) => edge + (curbDist(x, z) - GUTTER_FT) * CROWN));
    // Lawns: fine inside the block, wider and wider steps out over the hills.
    const out = (a: number, dir: number) => { const v: number[] = []; let s = 3, q = a; while (Math.abs(q - a) < 330) { q += dir * s; v.push(q); s = Math.min(16, s * 1.09); } return v; };
    const xs = [...out(TOWN_FLAT.x0, -1).reverse(), ...range(TOWN_FLAT.x0, TOWN_FLAT.x1, 2), ...out(TOWN_FLAT.x1, 1)], zs = [...out(TOWN_FLAT.z0, -1).reverse(), ...range(TOWN_FLAT.z0, TOWN_FLAT.z1, 2), ...out(TOWN_FLAT.z1, 1)];
    // The hill's shelves need closer lines, closest of all where a rock face starts and ends.
    const add = (a: number[], v: number[]) => { const all = [...a, ...v].sort((p, q) => p - q); a.length = 0; all.forEach((q) => { if (!a.length || q - a[a.length - 1] > 0.05) a.push(q); }); };
    add(zs, range(-206, -46, 4)); add(zs, SHELVES.flatMap((s) => [s.z1 - 0.2, s.z1, s.z1 + FACE_FT * 0.33, s.z1 + FACE_FT * 0.66, s.z1 + FACE_FT, s.z1 + FACE_FT + 0.4])); add(xs, range(YARD.x0, YARD.x1 + 30, 4));
    const W = WATERWAY; add(zs, [-22, -18, -W.top - 0.06, -W.top, -W.floor, 0, W.floor, W.top, W.top + 0.06, 18, 22].map((d) => W.z + d)); add(xs, [W.x0 - 0.06, W.x0, W.x1, W.x1 + 0.06]);
    return {
      roads, land: grid(xs, zs, (x, z) => landY(x, z) - (channelY(x, z) === null ? 0.03 : 0.25)), concrete: concreteParts(), paint: paintGeometry(),
      lot: grid([LOT.x0, LOT.x1], [LOT.z0, LOT.z1], () => -0.008), pad: grid([GAS_PAD.x0, GAS_PAD.x1], [148, GAS_PAD.z1], () => 0.006), apron: grid([GARAGE_PAD.x0 - 0.6, GARAGE_PAD.x1 + 0.5], [144, GARAGE_PAD.z1 + 0.6], () => 0.006), yard: grid([YARD.x0 + 1, YARD.x1], [YARD.z0, YARD.z1], () => 0.02), ...details(),
    };
  }, []);
  return (
    <group name="town-ground">
      <mesh geometry={g.land} material={earth} receiveShadow />
      <mesh geometry={g.lot} material={dirt} receiveShadow />
      <mesh geometry={g.pad} material={pad} receiveShadow />
      <mesh geometry={g.apron} material={pad} receiveShadow />
      <mesh geometry={g.yard} material={yardTop} receiveShadow />
      {g.roads.map((q, i) => <mesh key={i} geometry={q} material={asphalt} receiveShadow />)}
      {g.concrete.map((q, i) => <mesh key={i} geometry={q} material={concrete} castShadow receiveShadow />)}
      <mesh geometry={g.paint} material={paintMaterial} receiveShadow />
      {g.pads.map((q, i) => <mesh key={i} geometry={q} material={warn} receiveShadow />)}
      <Copies geometry={dome} material={warn} at={g.domes} />
      <Copies geometry={box} material={hole} at={g.holes} />
      <Copies geometry={box} material={iron} at={g.bars} />
      <Copies geometry={tuft} material={blade} at={g.tufts} />
    </group>
  );
};
