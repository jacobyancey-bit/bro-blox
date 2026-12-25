/** Real-looking flame for the campfire and hand torches, and the campfire itself with its stones, logs and a neighbour who tends it. */
import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { CAMPFIRE, KNEEL_FT, CATCH_S, FIRE_DONE_S, LOGS, LOG_TOP_FT, campfire, stepPlayerFire } from '../../engine/downtown/fire';
import { surfaceY } from '../../engine/downtown/ground';
import { nightLevel } from '../../engine/downtown/nightLevel';
import { playerFire, setOwn } from '../../engine/downtown/townLights';
import { approvedLook, lookFor } from '../../engine/avatarRules';
import { seatRootY } from '../../engine/avatarPoseRig';
import { cameraHandoff } from '../../engine/cameraHandoff';
import { useDowntownStore } from '../../store/useDowntownStore';
import { RiggedAvatar, type AvatarAnimState } from './RiggedAvatar';

const NOISE = 'float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}float fb(vec2 p){return n(p)*.55+n(p*2.1+7.)*.3+n(p*4.3+3.)*.15;}';
const tongue = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
const flameMaterial = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide, toneMapped: false,
  uniforms: { time: { value: 0 }, level: { value: 0 }, seed: { value: 0 } },
  vertexShader: 'varying vec2 u; void main(){ u=uv; vec4 o=modelMatrix*vec4(0.,0.,0.,1.); vec3 up=normalize(modelMatrix[1].xyz); vec3 v=normalize(cameraPosition-o.xyz); vec3 r=normalize(cross(up,v)); float sx=length(modelMatrix[0].xyz), sy=length(modelMatrix[1].xyz); vec3 w=o.xyz+r*position.x*sx+up*position.y*sy; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }',
  // Tongues rise, narrow and tear off at the top; pale at the heart, orange, then deep red at the tips.
  fragmentShader: `varying vec2 u; uniform float time, level, seed; ${NOISE}
    void main(){
      if(level<.01) discard;
      float y=u.y/max(level,.05); vec2 p=vec2((u.x-.5)*2.,y);
      float wob=(fb(vec2(p.x*1.1+seed,y*1.5-time*1.5))-.5)*1.15*y; float x=p.x+wob;
      float lick=fb(vec2(x*2.6+seed*3.,y*2.-time*2.4)); float wide=mix(.62,.05,pow(clamp(y,0.,1.),.8))*smoothstep(-.06,.12,y);
      float d=1.-abs(x)/max(wide,.01); float body=smoothstep(0.,.55,d+(lick-.52)*1.5*smoothstep(.1,.8,y)); body*=smoothstep(1.04,.55,y+(.5-lick)*.6);
      float heat=clamp(body*1.02-y*.85+.25*lick-abs(x)*.55,0.,1.);
      vec3 c=mix(vec3(.75,.09,.01),vec3(1.,.36,.05),smoothstep(.05,.4,heat)); c=mix(c,vec3(1.,.74,.26),smoothstep(.35,.72,heat)); c=mix(c,vec3(1.,.95,.76),smoothstep(.82,1.,heat)*.7);
      float a=body*smoothstep(-.02,.16,u.y)*.9; gl_FragColor=vec4(c*a,a*.78);
    }`,
});
/** One fire: a few tongues at different heights. `size` is how tall it stands in feet. */
export const Flame: React.FC<{ size: number; level: () => number; tongues?: number }> = ({ size, level, tongues = 3 }) => {
  const mats = useMemo(() => Array.from({ length: tongues }, (_, i) => { const m = flameMaterial(); m.uniforms.seed.value = i * 4.7; return m; }), [tongues]);
  const g = useRef<THREE.Group>(null);
  useFrame(({ clock }) => { const k = level(); if (g.current) g.current.visible = k > 0.01; mats.forEach((m) => { m.uniforms.time.value = clock.elapsedTime; m.uniforms.level.value = k; }); });
  return (
    <group ref={g}>
      {mats.map((m, i) => { const a = i * 2.4, r = i ? size * 0.13 : 0, k = i ? 0.62 + ((i * 0.37) % 1) * 0.2 : 1; return <mesh key={i} geometry={tongue} material={m} position={[Math.cos(a) * r, 0, Math.sin(a) * r]} scale={[size * 0.62 * k, size * k, 1]} raycast={() => {}} renderOrder={5} frustumCulled={false} />; })}
    </group>
  );
};
/** How a flame's light wavers: slow breathing with quick licks on top. */
export const waver = (t: number, seed = 0) => 0.86 + 0.09 * Math.sin(t * 3.1 + seed) + 0.06 * Math.sin(t * 11.3 + seed * 2) + 0.05 * Math.sin(t * 19.7 + seed * 5);

const N = 46, SMOKE = 26;
const puffs = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, toneMapped: false, uniforms: { time: { value: 0 }, level: { value: 0 }, light: { value: 1 } },
  vertexShader: 'attribute vec3 k; uniform float time,level; varying float a; varying float s; void main(){ s=k.z; float life=mix(5.2,1.25,s), t=fract(time/life+k.x); float y=t*mix(9.,4.6,s)+mix(1.6,.4,s); float w=mix(.35,.5,s)+t*mix(1.3,.7,s); vec3 p=vec3(sin(k.y*40.+t*mix(3.,9.,s))*w*.5+t*t*mix(1.5,.3,s), y, cos(k.y*63.+t*4.)*w*.5); a=level*smoothstep(0.,.12,t)*(1.-t)*mix(.17,1.,s)*(k.x<.5||s<.5||level>.5?1.:0.); vec4 m=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*m; gl_PointSize=mix(1100.*(0.35+t),24.,s)/-m.z; }',
  fragmentShader: 'uniform float light; varying float a; varying float s; void main(){ float r=length(gl_PointCoord-.5)*2.; if(s>.5){ float c=smoothstep(1.,.1,r)*a; gl_FragColor=vec4(vec3(1.,.55,.16)*1.6,c); } else { gl_FragColor=vec4(mix(vec3(.10,.10,.12),vec3(.62),light),pow(max(1.-r,0.),1.6)*a); } }',
});
const stone = new THREE.DodecahedronGeometry(0.42, 1), log = new THREE.CylinderGeometry(0.19, 0.22, 2.5, 12), seatLog = new THREE.CylinderGeometry(0.62, 0.68, 4.6, 20).rotateZ(Math.PI / 2), end = new THREE.CircleGeometry(0.62, 20);
{ const p = stone.getAttribute('position'); for (let i = 0; i < p.count; i++) { const k = 0.86 + 0.24 * Math.abs(Math.sin(p.getX(i) * 9 + p.getY(i) * 13 + p.getZ(i) * 7)); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.8, p.getZ(i) * k); } stone.computeVertexNormals(); }
const rock = new THREE.MeshStandardMaterial({ color: '#7d7a74', roughness: 0.95 }), bark = new THREE.MeshStandardMaterial({ color: '#5a4030', roughness: 1 }), cut = new THREE.MeshStandardMaterial({ color: '#b98f60', roughness: 0.9 }), ash = new THREE.MeshStandardMaterial({ color: '#2a2622', roughness: 1 });
const char = new THREE.MeshStandardMaterial({ color: '#3a2a20', roughness: 1, emissive: '#ff4a0c', emissiveIntensity: 0 });

/** A neighbour who lights the fire when it gets dark and then sits by it. */
const Camper: React.FC = () => {
  const g = useRef<THREE.Group>(null), anim = useRef<AvatarAnimState>({ isMoving: false, isCrouching: false, swing: 0, pose: 'sit', seated: true });
  const look = useMemo(() => approvedLook({ ...lookFor('Marlow', 'jacket'), hat: 'beanie', hatColor: '#7d1f2d' }), []), s = useRef({ r: 4.9, step: 'sit' as 'sit' | 'in' | 'light' | 'back', t: 0 });
  useFrame((_, dt) => {
    const q = s.current, a = anim.current, o = g.current;
    if (!o) return;
    q.t += dt;
    if (q.step === 'sit' && q.t > 2 && nightLevel.now > 0.55 && !campfire.goal && playerFire.t < 0 && Math.hypot(cameraHandoff.playerPos.x - CAMPFIRE.x, cameraHandoff.playerPos.z - CAMPFIRE.z) > 6 && useDowntownStore.getState().fire !== 'out') { q.step = 'in'; q.t = 0; campfire.taken = true; }
    else if (q.step === 'in') { q.r = Math.max(KNEEL_FT, q.r - (q.t > 0.4 ? dt * 2 : 0)); if (q.r <= KNEEL_FT) { q.step = 'light'; q.t = 0; } }
    else if (q.step === 'light') { if (q.t > CATCH_S) campfire.goal = 1; if (q.t > FIRE_DONE_S) { q.step = 'back'; q.t = 0; } }
    else if (q.step === 'back') { q.r = Math.min(4.9, q.r + (q.t > 0.6 ? dt * 2 : 0)); if (q.r >= 4.9) { q.step = 'sit'; q.t = 0; campfire.taken = false; } }
    const sit = q.step === 'sit' || (q.step === 'in' && q.t < 0.35);
    a.pose = sit ? 'sit' : 'stand'; a.seated = sit; a.fireT = q.step === 'light' ? q.t : undefined; a.isMoving = (q.step === 'in' && q.t > 0.4) || (q.step === 'back' && q.t > 0.6);
    const y = sit ? seatRootY(LOG_TOP_FT) : 0;
    o.position.set(CAMPFIRE.x + q.r, o.position.y + (surfaceY(CAMPFIRE.x + q.r, CAMPFIRE.z) + y - o.position.y) * Math.min(1, dt * 6), CAMPFIRE.z);
    const want = q.step === 'back' ? Math.PI / 2 : -Math.PI / 2; o.rotation.y += Math.atan2(Math.sin(want - o.rotation.y), Math.cos(want - o.rotation.y)) * Math.min(1, dt * 6);
  });
  return <group ref={g} rotation={[0, -Math.PI / 2, 0]} userData={{ noGlow: true }}><RiggedAvatar look={look} animStateRef={anim} voiceKey="Marlow" /></group>;
};

export const TownFire: React.FC = () => {
  const smoke = useMemo(() => { const g = new THREE.BufferGeometry(), k: number[] = []; for (let i = 0; i < N + SMOKE; i++) k.push((i * 0.61803) % 1, (i * 0.7548) % 1, i < SMOKE ? 0 : 1); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((N + SMOKE) * 3), 3)); g.setAttribute('k', new THREE.Float32BufferAttribute(k, 3)); return g; }, []);
  const y = surfaceY(CAMPFIRE.x, CAMPFIRE.z), sparks = useRef<THREE.Mesh>(null);
  useEffect(() => () => { setOwn(0, null); campfire.goal = campfire.level = 0; campfire.taken = false; playerFire.t = -1; }, []);
  useFrame(({ clock }, dt) => {
    const done = stepPlayerFire(dt), t = clock.elapsedTime, s = useDowntownStore.getState();
    if (done) { useDowntownStore.setState({ fire: done }); s.emit('campfire'); s.say(done === 'lit' ? 'The kindling caught. Give it a moment to grow.' : 'The fire is out.'); }
    // Catches quickly in the kindling, then takes a few seconds to reach the logs.
    campfire.level += (campfire.goal - campfire.level) * Math.min(1, dt * (campfire.goal ? 0.75 : 1.8));
    if (campfire.level < 0.004) campfire.level = 0;
    const L = campfire.level, w = waver(t);
    setOwn(0, L > 0.02 ? { x: CAMPFIRE.x + Math.sin(t * 5) * 0.12, y: y + 1.5 + Math.sin(t * 7) * 0.1, z: CAMPFIRE.z + Math.cos(t * 4.3) * 0.12, color: '#ff8a3c', power: 105 * L * w, cut: 38 } : null);
    char.emissiveIntensity = L * 1.6 * w;
    puffs.uniforms.time.value = t; puffs.uniforms.level.value = L; puffs.uniforms.light.value = 1 - nightLevel.now;
    // A spark at each strike of the lighter
    const f = playerFire.t, m = sparks.current;
    if (m) { m.visible = campfire.act === 'light' && f > 1 && f < 2.45 && Math.sin((f - 1) * 13.4) > 0.86; m.rotation.z = t * 9; }
  });
  return (
    <group name="campfire">
      <group position={[CAMPFIRE.x, y, CAMPFIRE.z]}>
        <mesh material={ash} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]} receiveShadow><circleGeometry args={[1.42, 28]} /></mesh>
        {Array.from({ length: 11 }, (_, i) => { const a = (i / 11) * Math.PI * 2, k = 0.85 + ((i * 0.618) % 1) * 0.35; return <mesh key={i} geometry={stone} material={rock} position={[Math.cos(a) * 1.5, 0.2, Math.sin(a) * 1.5]} rotation={[i, i * 2, i * 3]} scale={k} castShadow receiveShadow />; })}
        {[0, 1, 2, 3, 4].map((i) => <group key={i} rotation={[0, (i / 5) * Math.PI * 2, 0]}><mesh geometry={log} material={char} position={[0.46, 0.78, 0]} rotation={[0, 0, 0.62]} castShadow /></group>)}
        <group position={[0, 0.25, 0]}><Flame size={3.3} level={() => campfire.level * waver(performance.now() / 1000, 2)} tongues={5} /></group>
        <points geometry={smoke} material={puffs} frustumCulled={false} raycast={() => {}} renderOrder={6} />
        <mesh ref={sparks} visible={false} position={[0, 0.6, 0]}><octahedronGeometry args={[0.1]} /><meshBasicMaterial color="#ffe9a8" toneMapped={false} /></mesh>
      </group>
      {LOGS.map((l) => (
        <group key={l.a} position={[l.x, surfaceY(l.x, l.z) + 0.66, l.z]} rotation={[0, l.a + Math.PI / 2, 0]}>
          <mesh geometry={seatLog} material={bark} castShadow receiveShadow />
          {[1, -1].map((k) => <mesh key={k} geometry={end} material={cut} position={[k * 2.305, 0, 0]} rotation={[0, (k * Math.PI) / 2, 0]} />)}
        </group>
      ))}
      <Camper />
    </group>
  );
};
