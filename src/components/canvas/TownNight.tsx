/**
 * The town after dark: eases the street lamps up as it gets dark, draws the sky (sun haze by day, stars and a moon by
 * night), a soft halo on every lamp, light fittings inside the shops, and the player's torch.
 */
import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { useTileLabStore } from '../../store/useTileLabStore';
import { useDowntownStore } from '../../store/useDowntownStore';
import { useInteractiveAssetsStore, type PlacedInteractiveAsset } from '../../store/useInteractiveAssetsStore';
import { useGameStore } from '../../store/useGameStore';
import { cameraHandoff } from '../../engine/cameraHandoff';
import { surfaceY } from '../../engine/downtown/ground';
import { TOWN_LAMPS, countBeams, lampOn, setNight, setOwn, setShade, MAX_OWN, newHolder, playerHold, stepHolder, type Holder, freeBeams, takeBeams, setBeam, beamOff, freshen } from '../../engine/downtown/townLights';
import { LIGHT_ITEMS, isLit } from '../../engine/downtown/lightItems';
import { WORKSITE } from '../../engine/downtown/worksite';
import { Flame, waver } from './TownFire';
import { lampFault } from '../../engine/downtown/townLights';
import { air, look } from '../../engine/downtown/weather';
import { nightLevel } from '../../engine/downtown/nightLevel';
import { townCar } from '../../engine/vehicleRules';
import type { DowntownSim } from '../../engine/downtown/sim';

/** Bulbs, lenses and lantern glass that follow the lamps. */
const glowing: { m: THREE.MeshStandardMaterial; k: number }[] = [];
export function followNight(m: THREE.MeshStandardMaterial, k: number): void { glowing.push({ m, k }); }

const sky = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, toneMapped: false, uniforms: { night: { value: 0 }, dusk: { value: 0 }, time: { value: 0 }, gloom: { value: 0 }, haze: { value: 0 }, fogC: { value: look.fog } },
  vertexShader: 'varying vec3 d; void main() { d = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }',
  fragmentShader: /* glsl */ `
    varying vec3 d; uniform float night, dusk, time, gloom, haze; uniform vec3 fogC;
    float h(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
    float h2(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
    float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
    float fb(vec2 p){ return n2(p)*.5+n2(p*2.1+3.)*.27+n2(p*4.3+9.)*.15+n2(p*8.7+1.)*.08; }
    void main(){
      vec3 v=normalize(d); float y=max(v.y,0.);
      vec3 day=mix(vec3(.80,.89,.94),vec3(.36,.60,.86),pow(y,.55)), eve=mix(vec3(.98,.66,.42),vec3(.42,.40,.60),pow(y,.45)), dark=mix(vec3(.105,.135,.225),vec3(.018,.028,.07),pow(y,.5));
      dark+=vec3(.10,.062,.022)*pow(1.-y,9.); // the town's own light on the low sky
      vec2 cp=v.xz/(y+.12); float c=smoothstep(.50-.42*gloom,.78-.2*gloom,fb(cp*.55+time*.004*(1.+3.*gloom)))*smoothstep(.02,.22,y);
      vec3 col=mix(mix(day,eve,dusk),dark,night); col=mix(col,mix(mix(vec3(.98),vec3(1.,.80,.66),dusk),vec3(.085,.10,.155),night),c*.7);
      vec3 deck=mix(vec3(.64,.66,.67),vec3(.40,.42,.44),pow(y,.6))*(.80+.36*fb(cp*.8+time*.012)); deck=mix(deck*mix(vec3(1.),vec3(1.05,.86,.74),dusk),vec3(.045,.055,.08)*(.7+.7*fb(cp*.8+time*.012)),night); col=mix(col,deck,smoothstep(.1,.85,gloom)*.95);
      vec3 g=floor(v*170.), o=fract(v*170.)-.5; float s=h(g); float star=step(.9925,s)*smoothstep(.34,.05,length(o))*(.45+.55*fract(s*917.))*(.8+.2*sin(time*2.+s*400.));
      col+=star*(1.-gloom)*night*(1.-c)*smoothstep(.02,.2,y)*vec3(.92,.95,1.);
      vec3 md=normalize(vec3(-14.,28.,14.)*vec3(1.,.62,1.)); float a=dot(v,md); float disc=smoothstep(.99935,.99952,a); float pits=fb((v.xy-md.xy)*70.+4.);
      col=mix(col,vec3(.93,.93,.86)*(.78+.32*pits),disc*night*(1.-gloom)); col+=vec3(.20,.25,.36)*pow(max(a,0.),260.)*night*.8*(1.-gloom*.8);
      col=mix(col,fogC,clamp(pow(1.-y,7.)*(.45+.5*haze)+.3*haze*(1.-y),0.,1.));
      gl_FragColor=vec4(col,1.);
      #include <colorspace_fragment>
    }`,
});
const ball = new THREE.IcosahedronGeometry(1, 4);

const haloMaterial = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  vertexShader: 'attribute vec4 lamp; varying vec4 c; void main(){ c=lamp; vec4 p=modelViewMatrix*vec4(position,1.); float d=length(p.xyz); p.xyz*=1.-min(1.1,d*.3)/d; gl_Position=projectionMatrix*p; gl_PointSize=min(420.,lamp.w*projectionMatrix[1][1]*620./max(d,3.)); }',
  fragmentShader: 'varying vec4 c; void main(){ float r=length(gl_PointCoord-.5)*2.; float a=pow(max(1.-r,0.),2.6)*.5+pow(max(1.-r,0.),12.)*.5; gl_FragColor=vec4(c.rgb*a,1.); }',
});
const panel = new THREE.MeshBasicMaterial({ color: '#ffe9c4', toneMapped: false }), panelBox = new THREE.BoxGeometry(4, 0.16, 0.9), domeLamp = new THREE.SphereGeometry(0.62, 24, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(1, 0.45, 1), warm = new THREE.Color('#ffe9c4');

const TORCH_URL = '/models/phase12_vehicles/light_flashlight_tactical_18650.glb';
const people: { x: number; y: number; z: number }[] = [], cars: { x: number; y: number; z: number; yaw: number; len: number }[] = [];
const v = new THREE.Vector3();

const placed: { i: PlacedInteractiveAsset; l: (typeof LIGHT_ITEMS)[string]; d: number }[] = [], tone = new THREE.Color();
/** Townspeople who carry a flashlight after dark. */
export const npcHolds = new Map<string, Holder>();
const FLAME_URL = '/models/phase12_vehicles/light_torch_pitch.glb', up = new THREE.Vector3(0, 1, 0), dead = new THREE.Vector3(0, -50, 0);
/** Runs `place` at the very moment the picture is drawn, after everybody has moved. */
const atDraw = (o: THREE.Object3D | null, place: () => void) => { if (o) o.updateMatrixWorld = (force) => { place(); THREE.Object3D.prototype.updateMatrixWorld.call(o, force); }; };
/** The light you can see in the air: soft at the sides and the far end, only after dark. */
const SHAFT = 17, shaftGeo = new THREE.CylinderGeometry(SHAFT * 0.25, 0.09, SHAFT, 40, 1, true).translate(0, SHAFT / 2, 0).rotateX(Math.PI / 2);
const shaftMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { k: { value: 0 }, time: { value: 0 } },
  vertexShader: 'varying vec3 n,e,w; varying float d; void main(){ d=position.z/17.; vec4 p=modelViewMatrix*vec4(position,1.); w=(modelMatrix*vec4(position,1.)).xyz; n=normalMatrix*normal; e=-p.xyz; gl_Position=projectionMatrix*p; }',
  fragmentShader: 'uniform float k,time; varying vec3 n,e,w; varying float d; void main(){ float f=pow(abs(dot(normalize(n),normalize(e))),2.2); float m=.82+.18*sin(w.x*1.7+time*.5)*sin(w.y*2.3-time*.35)*sin(w.z*1.9+time*.4); float a=f*m*pow(1.-d,2.2)*smoothstep(0.,.02,d)*k; gl_FragColor=vec4(vec3(1.,.94,.8)*a,1.); }',
});
/** The flashlight or flame torch itself, wherever that person's hand is. */
const Carried: React.FC<{ h: Holder; mine?: boolean }> = ({ h, mine }) => {
  const gltf = useGLTF(TORCH_URL), flame = useGLTF(FLAME_URL), lamp = useRef<THREE.Group>(null), stick = useRef<THREE.Group>(null), shaft = useRef<THREE.Mesh>(null), slots = useRef<number[]>([]);
  const model = useMemo(() => {
    // The model lies along +x; turned here so it points along +z, sized up a touch for these hands.
    const g = new THREE.Group(), s = gltf.scene.clone(true);
    s.rotation.y = -Math.PI / 2; s.position.set(0, -0.054 * 1.25, -0.2); s.scale.setScalar(1.25);
    // The box round it is only for building; drawn, it hid the whole flashlight.
    const boxes: THREE.Object3D[] = []; s.traverse((o) => { if (/^Collider/.test(o.name)) boxes.push(o); }); boxes.forEach((o) => o.removeFromParent());
    s.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; m.castShadow = false; m.frustumCulled = false; if (/Lens|LED|Reflector/.test(m.name)) m.material = new THREE.MeshBasicMaterial({ color: '#fff6df', toneMapped: false }); });
    g.add(s);
    return g;
  }, [gltf.scene]);
  const torch = useMemo(() => { const s = flame.scene.clone(true), off: THREE.Object3D[] = []; s.traverse((o) => { if (/^(Flame|Collider)/.test(o.name)) off.push(o); else o.castShadow = true; }); off.forEach((o) => o.removeFromParent()); return s; }, [flame.scene]);
  useEffect(() => { if (mine) return; const ids = takeBeams(1); slots.current = ids; return () => { slots.current = []; freeBeams(ids); }; }, [mine]);
  useFrame(() => {
    const a = lamp.current, b = stick.current, live = h.held > performance.now() - 200 || !!mine, away = !!mine && !!useInteractiveAssetsStore.getState().drivingVehicleUid;
    if (!a || !b) return;
    a.visible = h.kind === 'flashlight' && live && !away; b.visible = h.kind === 'torch' && live && !away;
    if (shaft.current) shaft.current.visible = nightLevel.now > 0.3;
    const id = slots.current[0];
    if (id !== undefined) { if (a.visible) setBeam(id, v.copy(h.tip).addScaledVector(h.dir, 0.4), h.dir, 26, 0.24); else beamOff(id); }
  });
  useEffect(() => {
    const a = lamp.current, b = stick.current;
    atDraw(a, () => { if (a!.visible) { freshen(h); a!.position.copy(h.tip); a!.lookAt(v.copy(h.tip).add(h.dir)); } });
    atDraw(b, () => { if (b!.visible) { freshen(h); b!.position.copy(h.tip); b!.quaternion.setFromUnitVectors(up, h.dir); } });
  }, [h]);
  return (
    <>
      <group ref={lamp} position={dead}><primitive object={model} /><mesh ref={shaft} geometry={shaftGeo} material={shaftMat} position={[0, 0, 0.36]} frustumCulled={false} renderOrder={5} raycast={() => {}} /></group>
      <group ref={stick} position={dead}>
        <group position={[0, -0.42, 0]}><primitive object={torch} /><group position={[0, 2.02, 0]}><Flame size={0.95} level={() => h.flame * waver(performance.now() / 1000, 3)} /></group></group>
      </group>
    </>
  );
};

/** The fittings on shop and house ceilings, one over every indoor lamp in the table: strips in shops, round glass domes in homes. */
const Ceilings: React.FC = () => {
  const [strips, domes] = useMemo(() => (['shop', 'house'] as const).map((kind) => {
    const at = TOWN_LAMPS.filter((l) => l.kind === kind && !l.spill), m = new THREE.InstancedMesh(kind === 'shop' ? panelBox : domeLamp, panel, at.length), q = new THREE.Matrix4();
    at.forEach((l, i) => m.setMatrixAt(i, q.makeTranslation(l.x, l.y + (kind === 'shop' ? 0.55 : 0.6), l.z)));
    m.raycast = () => {}; m.computeBoundingSphere();
    return m;
  }), []);
  return <><primitive object={strips} /><primitive object={domes} /></>;
};

export const TownNight: React.FC<{ sim: DowntownSim }> = ({ sim }) => {
  useMemo(() => { npcHolds.clear(); for (const n of sim.npcs.filter((q) => !q.carId && !q.cast.shop && !q.cast.car).slice(1, 3)) npcHolds.set(n.id, newHolder()); }, [sim]);
  const dome = useRef<THREE.Mesh>(null), spot = useRef<THREE.SpotLight>(null), own = useMemo(() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(MAX_OWN * 3), 3)); g.setAttribute('lamp', new THREE.Float32BufferAttribute(new Float32Array(MAX_OWN * 4), 4)); return g; }, []);
  const aim = useMemo(() => new THREE.Object3D(), []);
  useEffect(() => {
    // The beam leaves from the lens in the hand, not from where the hand was.
    const s = spot.current, h = playerHold; if (!s) return;
    atDraw(aim, () => { freshen(h); aim.position.copy(h.tip).addScaledVector(h.dir, 20); });
    atDraw(s, () => { freshen(h); s.position.copy(h.tip).addScaledVector(h.dir, 0.42); });
  }, [aim]);
  const outdoor = useMemo(() => TOWN_LAMPS.map((l, i) => ({ l, i })).filter((q) => q.l.room < 0), []);
  const halo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(outdoor.flatMap(({ l }) => [l.x, l.y, l.z]), 3));
    g.setAttribute('lamp', new THREE.Float32BufferAttribute(new Float32Array(outdoor.length * 4), 4));
    return g;
  }, [outdoor]);
  const lit = useMemo(() => outdoor.map(({ l }) => new THREE.Color(l.color)), [outdoor]);
  useEffect(() => () => { playerHold.kind = null; for (let i = 1; i < MAX_OWN; i++) setOwn(i, null); setNight(0, false); countBeams(); }, []);

  useFrame(({ clock, camera }, dt) => {
    const preset = useTileLabStore.getState().lightingPreset, want = preset === 'night' ? 1 : preset === 'golden' ? 0.62 : 0.34 * Math.max(0, air.gloom - 0.4) / 0.6;
    nightLevel.now += Math.sign(want - nightLevel.now) * Math.min(Math.abs(want - nightLevel.now), dt * 0.45);
    const n = nightLevel.now, ia = useInteractiveAssetsStore.getState();
    setNight(n, ia.items.some((i) => i.specId.startsWith('arch_roof_')));
    countBeams();
    // Shadows from the lamps
    const p = cameraHandoff.playerPos, first = useGameStore.getState().cameraPerspective === 'first', driving = !!ia.drivingVehicleUid;
    people.length = cars.length = 0;
    if (!driving) people.push({ x: p.x, y: surfaceY(p.x, p.z), z: p.z });
    for (const q of sim.npcs) if (q.mode !== 'driving' && q.seat < 0.5) people.push({ x: q.x, y: surfaceY(q.x, q.z), z: q.z });
    people.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
    for (const c of sim.service) { cars.push({ x: c.x, y: surfaceY(c.x, c.z), z: c.z, yaw: c.yaw, len: c.truckLen }); }
    for (const c of sim.cars) cars.push({ x: c.x, y: surfaceY(c.x, c.z), z: c.z, yaw: c.yaw, len: c.len });
    const mine = ia.items.find((i) => i.uid === 'town-car');
    if (mine) { const m = townCar(mine.specId.replace(/^.*?:/, '') as never) as { size: number[] } | undefined; cars.push({ x: mine.position[0], y: surfaceY(mine.position[0], mine.position[2]), z: mine.position[2], yaw: mine.rotationY, len: m?.size[2] ?? 15 }); }
    setShade(people, cars);
    // Sky, bulbs, halos
    sky.uniforms.night.value = THREE.MathUtils.smoothstep(n, 0.6, 1); sky.uniforms.dusk.value = THREE.MathUtils.smoothstep(n, 0, 0.55) * (preset === 'day' ? 1 - air.gloom : 1); sky.uniforms.gloom.value = air.gloom; sky.uniforms.haze.value = air.haze; sky.uniforms.time.value = clock.elapsedTime;
    if (dome.current) dome.current.position.copy(camera.position);
    for (const g of glowing) g.m.emissiveIntensity = 0.04 + g.k * THREE.MathUtils.smoothstep(n, 0.25, 0.8);
    panel.color.copy(warm).multiplyScalar(0.6 + 0.7 * n);
    const at = halo.getAttribute('lamp') as THREE.BufferAttribute;
    outdoor.forEach(({ l, i }, j) => { const k = lampOn(i, n) * (l.kind === 'cobra' ? 0.8 : 0.62); at.setXYZW(j, lit[j].r * k, lit[j].g * k, lit[j].b * k, l.kind === 'cobra' ? 3.4 : l.kind === 'lantern' ? 1.7 : 2.6); });
    at.needsUpdate = true;
    // The lamp the bucket crew is mending: a weak stutter
    lampFault[WORKSITE.lampIndex] = Math.sin(clock.elapsedTime * 13) + Math.sin(clock.elapsedTime * 7.3) > 1.1 ? 0.35 : 0.04;
    // Everything the player built that is switched on: the nearest dozen really light the place (slot 0 is the campfire, 1 the torch)
    placed.length = 0;
    for (const i of ia.items) { const l = LIGHT_ITEMS[i.specId]; if (l && isLit(i)) placed.push({ i, l, d: Math.hypot(i.position[0] - p.x, i.position[2] - p.z) }); }
    placed.sort((x, y) => x.d - y.d);
    const op = own.getAttribute('position') as THREE.BufferAttribute, oc = own.getAttribute('lamp') as THREE.BufferAttribute;
    for (let j = 2; j < MAX_OWN; j++) {
      const q = placed[j - 2];
      if (!q) { setOwn(j, null); oc.setXYZW(j, 0, 0, 0, 0); continue; }
      const { i, l } = q, o = l.out ?? 0, w = l.flame ? waver(clock.elapsedTime, j) : 1, x = i.position[0] + Math.sin(i.rotationY) * o, y = i.position[1] + l.y, z = i.position[2] + Math.cos(i.rotationY) * o;
      setOwn(j, { x, y, z, color: l.color, power: l.power * w * (i.dimmerLevel ?? 1), cut: l.cut });
      tone.set(l.color).multiplyScalar((0.35 + 0.35 * n) * w); op.setXYZ(j, x, y, z); oc.setXYZW(j, tone.r, tone.g, tone.b, l.flame ? 0.7 : 0.55 + Math.min(1, l.lumens / 1600) * 0.6);
    }
    op.needsUpdate = oc.needsUpdate = true;
    // What is in the hand
    const s = spot.current;
    if (!s) return;
    stepHolder(playerHold, dt);
    const h = playerHold, on = h.kind === 'flashlight' && !driving && !ia.vehicleTransition;
    if (h.kind && (first || h.held < performance.now() - 200)) { h.root = null; camera.getWorldDirection(h.dir); h.tip.set(0.42, -0.42, -0.9).applyQuaternion(camera.quaternion).add(camera.position); if (h.kind === 'torch') h.dir.set(0, 1, 0); }
    s.intensity = on ? 1100 : 0; s.shadow.autoUpdate = on;
    setOwn(1, h.kind === 'torch' && h.flame > 0.02 && !driving ? { x: h.tip.x + h.dir.x * 1.9, y: h.tip.y + h.dir.y * 1.9, z: h.tip.z + h.dir.z * 1.9, color: '#ff9444', power: 62 * h.flame * waver(clock.elapsedTime, 7), cut: 30 } : null);
    if (useDowntownStore.getState().torch !== (h.kind !== null)) useDowntownStore.setState({ torch: h.kind !== null });
    if (!on) return;
    shaftMat.uniforms.k.value = 0.2 * THREE.MathUtils.smoothstep(n, 0.3, 1); shaftMat.uniforms.time.value = clock.elapsedTime;
  });
  return (
    <>
      <mesh ref={dome} geometry={ball} material={sky} renderOrder={-10} frustumCulled={false} raycast={() => {}} />
      <points geometry={halo} material={haloMaterial} frustumCulled={false} renderOrder={4} raycast={() => {}} />
      <Ceilings />
      <primitive object={aim} />
      <points geometry={own} material={haloMaterial} frustumCulled={false} renderOrder={4} raycast={() => {}} />
      <Carried h={playerHold} mine />
      {[...npcHolds.values()].map((h, i) => <Carried key={i} h={h} />)}
      <spotLight ref={spot} target={aim} color="#fff3dc" intensity={0} angle={0.36} penumbra={0.75} distance={110} decay={2} castShadow shadow-mapSize={[1024, 1024]} shadow-bias={-0.0006} shadow-normalBias={0.03} shadow-camera-near={0.5} shadow-camera-far={70} />
    </>
  );
};
useGLTF.preload(TORCH_URL); useGLTF.preload(FLAME_URL);
