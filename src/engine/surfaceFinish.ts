/**
 * Real surfaces for parts that are one plain colour. The kind comes from the part's own material name (oak, linen, iron...),
 * and the pattern is worked out from the part's shape: wood grain runs the long way, planks end where a board would, cloth
 * is woven, stone is pitted, glaze pools, metal is brushed. It changes light and dark a little and bends the light so the
 * surface has depth; the colour somebody chose stays the colour. Parts that already have a picture on them are left alone.
 */
import * as THREE from 'three';

export type Finish = 'wood' | 'cloth' | 'rug' | 'leather' | 'metal' | 'iron' | 'plaster' | 'stone' | 'brick' | 'glaze' | 'paint' | 'shingle' | 'rubber' | 'blocks' | 'boards';
export const FINISHES: readonly Finish[] = ['wood', 'cloth', 'rug', 'leather', 'metal', 'iron', 'plaster', 'stone', 'brick', 'glaze', 'paint', 'shingle', 'rubber', 'blocks', 'boards'];
/** What a part is made of, by its material's name. Null for glass, lamps, screens, leaves and anything unknown. */
export function finishOf(name: string): Finish | null {
  const n = name.toLowerCase();
  if (/glass|lamp|bulb|emissive|screen|mirror|lens|leaf|water|foam|glow|decal|flag|figure|skin|clockface|dice|inlay|gem/.test(n)) return null;
  if (/floor_oak|floor_wood|deck/.test(n)) return 'boards';
  if (n === 'mat_stone') return 'blocks';
  if (/rug|carpet|floormat/.test(n)) return 'rug';
  if (/shingle/.test(n)) return 'shingle';
  if (/linen|fabric|tweed|canvas|bedding|towel|duvet|felt|cushion|curtain|cloth/.test(n)) return 'cloth';
  if (/leather|vinyl/.test(n)) return 'leather';
  if (/tire|tyre|rubber/.test(n)) return 'rubber';
  if (/paint|whitewash|cabinet|cab_|cream_painted|trim_(white|black)|sash|plate$|body_ivory/.test(n)) return 'paint';
  if (/oak|walnut|cedar|maple|mahogany|spruce|timber|ebony|rosewood|wood|butcher|pine|plank/.test(n)) return 'wood';
  if (/brick(?!.*mortar)/.test(n)) return 'brick';
  if (/plaster|drywall|mortar|concrete|matboard/.test(n)) return 'plaster';
  if (/stone|slate|splash/.test(n)) return 'stone';
  if (/glaze|ceramic|porcelain|tile|plate_white/.test(n)) return 'glaze';
  if (/iron|cast|black_steel|armor/.test(n)) return 'iron';
  if (/chrome|nickel|steel|alumin|alum|brass|galv|gilt|gold|metal|string/.test(n)) return 'metal';
  return null;
}
/** `t` is where on the part (feet, the long way first), `fw` how many feet one screen dot covers. Gives height (feet) and shade. */
const PATTERN = /* glsl */ `
float sh(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float sn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(sh(i),sh(i+vec2(1,0)),f.x),mix(sh(i+vec2(0,1)),sh(i+vec2(1,1)),f.x),f.y); }
float seen(float size,float fw){ return 1.-smoothstep(.25,.7,fw/size); }
float vary(vec2 p){ return sn(p)*.55+sn(p*2.1+4.7)*.3+sn(p*4.4+1.3)*.15; }
vec2 surf(vec2 t,float fw,float seed,float end){
#if FIN==0
  // Growth rings stretched along the board, pores, now and then a knot. The end shows the rings themselves.
  vec2 b=vec2(t.x,t.y); float plank=floor(b.y/.46+seed*7.); b+=vec2(sh(vec2(plank,seed))*31.,plank*3.7);
  vec2 kc=vec2(floor(b.x/2.6),plank), kp=vec2(fract(b.x/2.6)-.2-.6*sh(kc+3.),(fract(t.y/.46+seed*7.)-.5)*.18); float knot=step(.87,sh(kc))*exp(-dot(kp,kp)*vec2(620.,0.).x*.35);
  float warp=vary(vec2(b.x*.55,b.y*2.2))*1.5+knot*2.4, ring=abs(fract(b.y*7.5+warp)*2.-1.); if(end>.5) ring=abs(fract(length(t*vec2(1.,1.)-.13)*22.+vary(t*4.)*.8)*2.-1.);
  float dark=smoothstep(.55,1.,ring), pore=smoothstep(.62,.9,sn(vec2(b.x*7.,b.y*150.)))*seen(.012,fw), k=seen(.09,fw);
  return vec2(-dark*.0022*k-pore*.0028, .10*(vary(vec2(b.x*.3,plank*1.9))-.5)*2.-.17*dark*mix(.5,1.,k)-.16*pore-.3*knot);
#elif FIN==1
  // Over and under threads, with soft slack folds in the cloth.
  vec2 q=t*46.; float a=sin(q.x*3.1416),b=sin(q.y*3.1416),k=seen(.03,fw), up=step(0.,a*b), th=mix(abs(b),abs(a),up), slub=sn(vec2(t.x*4.,floor(q.y)))-.5; float fold=vary(t*1.3+seed);
  return vec2(th*.0026*k+fold*.012, (th-.6)*.24*k+slub*.10+(fold-.5)*.12);
#elif FIN==2
  // Thick loops in rows, with woven stripes and a border.
  vec2 q=t*18.; q.x+=mod(floor(q.y),2.)*.5; vec2 f=fract(q)-.5; float loop=1.-smoothstep(.1,.52,length(f*vec2(.8,1.))),k=seen(.08,fw), band=smoothstep(.42,.5,abs(fract(t.x*.8)-.5)), zig=step(.5,fract(abs(fract(t.y*1.6)-.5)*1.6+t.x*1.6));
  return vec2(loop*.012*k, (loop-.45)*.34*k-.46*band-.22*zig+.08*(sh(floor(q))-.5));
#elif FIN==3
  float c=vary(t*34.),w=smoothstep(.40,.5,c)*(1.-smoothstep(.5,.6,c)),k=seen(.03,fw),big=vary(t*2.+seed);
  return vec2(-w*.0032*k+big*.004, -.16*w*k+(big-.5)*.18);
#elif FIN==4
  float s=sn(vec2(t.x*3.,t.y*320.))*seen(.006,fw), blot=vary(t*1.7+seed);
  return vec2(s*.0006, (s-.4)*.10+(blot-.5)*.12);
#elif FIN==5
  float c=vary(t*26.),k=seen(.05,fw),blot=vary(t*2.3+seed),dent=smoothstep(.6,.8,sn(t*9.));
  return vec2(c*.0045*k-dent*.004, (c-.5)*.22*k+(blot-.5)*.2-.08*dent);
#elif FIN==6
  float c=vary(t*30.),k=seen(.05,fw),big=vary(t*.7+seed), tr=sn(vec2(t.x*2.2,t.y*9.));
  return vec2(c*.0022*k+tr*.0016, (c-.5)*.07*k+(big-.5)*.10+(tr-.5)*.04);
#elif FIN==7
  float c=vary(t*7.+seed*5.),g=vary(t*38.),pit=smoothstep(.62,.8,sn(t*22.)),k=seen(.06,fw);
  return vec2(c*.012+g*.0015*k-pit*.002*k, (c-.5)*.34+(g-.5)*.18*k-.16*pit*k);
#elif FIN==8
  float c=vary(t*24.),k=seen(.05,fw),tone=sh(floor(t*vec2(1.5,4.5)+seed));
  return vec2(c*.006*k, (tone-.5)*.24+(c-.5)*.16*k);
#elif FIN==9
  // Glaze gathers in slow waves, with fine specks under it.
  float w=vary(t*3.1+seed),sp=step(.965,sh(floor(t*70.)))*seen(.02,fw);
  return vec2(w*.005, (w-.5)*.16-.34*sp);
#elif FIN==10
  // Brush marks the long way.
  float b=sn(vec2(t.x*2.,t.y*85.))*seen(.02,fw),big=vary(t*1.1+seed);
  return vec2(b*.0009+big*.0012, (b-.5)*.035+(big-.5)*.055);
#elif FIN==11
  // Overlapping rows, joints broken from one row to the next.
  float row=t.y/.46,r=floor(row),v=fract(row),u=t.x/.92+mod(r,2.)*.5+sh(vec2(r,2.))*.2,gap=smoothstep(.0,.03,abs(fract(u)-.5)*-1.+.5),tone=sh(vec2(floor(u),r)),g=vary(t*40.)*seen(.04,fw),edge=smoothstep(0.,.1,v);
  return vec2((1.-v)*.03*edge+gap*.012+g*.003, (tone-.5)*.4-.42*(1.-edge)-.3*(1.-gap)+(g-.4)*.18);
#elif FIN==13
  // Cut stone laid in courses: every block its own tone, rough face, mortar set back.
  float row=t.y/.62,r=floor(row),u=t.x/1.25+sh(vec2(r,9.))*3.,v=fract(row),e=min(min(fract(u),1.-fract(u))*1.25,min(v,1.-v)*.62),in_=smoothstep(.012,.045,e),tone=sh(vec2(floor(u),r+3.)),g=vary(t*24.),c=vary(t*6.+tone*9.);
  return vec2(in_*.03+c*.012*in_+g*.0012*seen(.06,fw), (tone-.5)*.34+(c-.5)*.26+(g-.5)*.14-.34*(1.-in_));
#elif FIN==14
  // Floorboards: staggered ends, a dark line where two meet, grain along each.
  float w=t.y/.42,b=floor(w),u=t.x/3.2+sh(vec2(b,5.))*2.,v=fract(w),e=min(min(v,1.-v)*.42,min(fract(u),1.-fract(u))*3.2),gap=1.-smoothstep(.004,.014,e),tone=sh(vec2(floor(u),b)),ring=abs(fract(t.y*8.+vary(vec2(t.x*.6+tone*40.,t.y*2.4+tone*9.))*1.6)*2.-1.),d=smoothstep(.55,1.,ring)*seen(.09,fw);
  return vec2(-gap*.008-d*.0012, (tone-.5)*.3-.14*d-.5*gap*seen(.03,fw));
#else
  float g=vary(t*44.)*seen(.04,fw),b=vary(t*2.); return vec2(g*.0018,(g-.4)*.1+(b-.5)*.1);
#endif
}`;
const HEAD = /* glsl */ `varying vec3 vFp, vFn; uniform float finSeed; uniform vec3 finLong;\n${PATTERN}
vec3 finTilt(vec3 pos,vec3 N,float h){ vec3 dx=dFdx(pos),dy=dFdy(pos),R1=cross(dy,N),R2=cross(N,dx); float det=dot(dx,R1); vec3 g=sign(det)*(dFdx(h)*R1+dFdy(h)*R2); return normalize(abs(det)*N-g); }`;

/** Gives a plain material its surface. `long` is the part's longest side (0 x, 1 y, 2 z). Returns the same material. */
export function finish(m: THREE.MeshStandardMaterial, long: 0 | 1 | 2, seed = 0): THREE.MeshStandardMaterial {
  const kind = m.isMeshStandardMaterial && !m.map && !m.transparent && !m.vertexColors && !(m.emissiveIntensity > 0 && m.emissive.getHex() > 0) ? finishOf(m.name) : null;
  if (!kind) return m;
  const fin = FINISHES.indexOf(kind), before = m.onBeforeCompile.bind(m), key = m.customProgramCacheKey(), ax = new THREE.Vector3(+(long === 0), +(long === 1), +(long === 2));
  m.onBeforeCompile = (s, r) => {
    before(s, r);
    s.uniforms.finSeed = { value: seed }; s.uniforms.finLong = { value: ax };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFp, vFn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFp=position; vFn=normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n#define FIN ${fin}\n${HEAD}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      float finH=0.;
      #ifndef USE_MAP
      { vec3 A=abs(normalize(vFn)); vec3 L=finLong; float end=step(.8,dot(A,L)); vec2 t;
        // Lay the pattern on the side that faces us, long way first.
        if(A.y>=A.x&&A.y>=A.z) t=L.z>.5?vFp.zx:vFp.xz; else if(A.x>=A.z) t=L.z>.5||${kind === 'shingle' || kind === 'brick' || kind === 'blocks' ? 'true' : 'false'}?vFp.zy:L.y>.5?vFp.yz:vFp.zy; else t=L.y>.5${kind === 'shingle' || kind === 'brick' || kind === 'blocks' ? '&&false' : ''}?vFp.yx:vFp.xy;
        float fw=max(length(dFdx(vFp)),length(dFdy(vFp)));
        vec2 q=surf(t+finSeed*3.1,fw,finSeed,end); finH=q.x; diffuseColor.rgb*=max(.25,1.+q.y); ${kind === 'metal' ? 'finH*=.6;' : ''} }
      #endif`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      #ifndef USE_MAP
      normal=mix(normal,finTilt(-vViewPosition,normal,finH),1.-smoothstep(18.,42.,length(vViewPosition)));
      #endif`);
  };
  m.customProgramCacheKey = () => `${key}|fin${fin}`;
  return m;
}
/** The longest side of a shape. */
export function longSide(g: THREE.BufferGeometry): 0 | 1 | 2 {
  if (!g.boundingBox) g.computeBoundingBox(); const b = g.boundingBox!, d = [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z];
  return d[0] >= d[1] && d[0] >= d[2] ? 0 : d[1] >= d[2] ? 1 : 2;
}
/** A steady number for a name, so the same part always looks the same. */
export const seedOf = (s: string): number => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 9973; return h / 9973; };
