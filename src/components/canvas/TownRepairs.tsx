/** Everything a car can knock over, the pieces it leaves, and the crews that clear up and rebuild. Follows engine/downtown/repairs. */
import React, { useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { KINDS, type CrewTruck, type Incident, type Thing, type Worker } from '../../engine/downtown/repairs';
import { SPEED_LIMITS } from '../../engine/downtown/roadRules';
import { SPEED_SIGNS } from '../../engine/downtown/roadRules';
import { surfaceY, YARD } from '../../engine/downtown/ground';
import { nightLevel } from '../../engine/downtown/nightLevel';
import { approvedLook, lookFor } from '../../engine/avatarRules';
import type { DowntownSim } from '../../engine/downtown/sim';
import { useLiteScene } from './townLite';
import { mergeRig } from './mergedRig';
import { RiggedAvatar, type AvatarAnimState } from './RiggedAvatar';
import { PropModel, crewLook, plate, signFace } from './TownTraffic';
import { WorkTruck } from './WorkTruck';

const VEH = '/models/phase12_vehicles/', G = 32.2;
const wood = new THREE.MeshStandardMaterial({ color: '#e9e4d8', roughness: 0.85 }), dirt = new THREE.MeshStandardMaterial({ color: '#5a4230', roughness: 1 }), paper = new THREE.MeshStandardMaterial({ color: '#cfd6da', roughness: 0.8 }), iron = new THREE.MeshStandardMaterial({ color: '#b5442e', roughness: 0.6 });
const chip = new THREE.BoxGeometry(1, 1, 1), r1 = (i: number, k: number) => { const s = Math.sin(i * 91.7 + k * 47.3) * 43758.5; return s - Math.floor(s); };
/** What each kind breaks into: size of a piece (ft), how many, and what it is made of. */
const BITS: Record<string, { size: [number, number, number]; n: number; mat: THREE.Material }> = {
  fence: { size: [0.3, 0.09, 2.7], n: 10, mat: wood }, bin: { size: [0.35, 0.06, 0.45], n: 14, mat: paper }, mailbox: { size: [0.25, 0.08, 0.6], n: 6, mat: wood }, sign: { size: [0.12, 0.08, 0.4], n: 4, mat: dirt }, hydrant: { size: [0.2, 0.16, 0.24], n: 6, mat: iron }, planter: { size: [0.35, 0.12, 0.5], n: 12, mat: dirt },
};
const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e4 = new THREE.Euler(), p3 = new THREE.Vector3(), s3 = new THREE.Vector3(), ax = new THREE.Vector3();

const water = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { time: { value: 0 }, night: { value: 0 } },
  vertexShader: 'attribute vec3 k; uniform float time; varying float a; void main(){ float t=fract(time*.55+k.x); float v=26.*(.8+.2*k.z); float s=t*1.75; vec3 p=vec3(cos(k.y*6.28)*(.25+s*2.6*k.z), max(.05,v*s-16.1*s*s), sin(k.y*6.28)*(.25+s*2.6*k.z)); a=(1.-t*.6); vec4 m=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*m; gl_PointSize=(260.+260.*t)/-m.z; }',
  fragmentShader: 'uniform float night; varying float a; void main(){ float r=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(mix(vec3(.86,.93,.97),vec3(.32,.37,.44),night),pow(max(1.-r,0.),1.4)*a*.55); }',
});
const jet = (() => { const g = new THREE.BufferGeometry(), k: number[] = []; for (let i = 0; i < 260; i++) k.push(r1(i, 1), r1(i, 2), r1(i, 3)); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(780), 3)); g.setAttribute('k', new THREE.Float32BufferAttribute(k, 3)); return g; })();

const ThingView: React.FC<{ t: Thing; sim: DowntownSim }> = ({ t, sim }) => {
  const k = KINDS[t.kind], scene = useLiteScene(k.model), model = useMemo(() => mergeRig(k.model, scene, []).root, [scene, k.model]);
  const g = useRef<THREE.Group>(null), bits = useRef<THREE.InstancedMesh>(null), spout = useRef<THREE.Points>(null), b = BITS[t.kind], y = surfaceY(t.x, t.z);
  const sign = t.kind === 'sign' ? SPEED_SIGNS.find((s) => s.x === t.x && s.z === t.z) : null;
  useFrame(({ clock }) => {
    const o = g.current; if (!o) return;
    const gone = t.state === 'broken', age = sim.t - t.at, i = gone ? sim.repairs.incidents.find((q) => q.things.includes(t.id)) : null, mess = gone ? i?.mess ?? 1 : 0;
    if (t.state === 'whole') { o.visible = true; o.position.set(t.x, y, t.z); o.quaternion.setFromAxisAngle(ax.set(0, 1, 0), t.yaw); o.scale.setScalar(1); }
    else if (gone && t.kind !== 'fence') {
      // Knocked over: it tips the way it was hit, slides, and lies there until it is cleared.
      const f = Math.min(1, age / 0.45), tip = f * f * 1.5, far = Math.min(9, t.hit * 0.16) * (1 - (1 - f) ** 2);
      o.visible = mess > 0.25; o.position.set(t.x + t.push.x * far, y + Math.sin(f * Math.PI) * 0.7 + f * 0.25, t.z + t.push.z * far);
      o.quaternion.setFromAxisAngle(ax.set(t.push.z, 0, -t.push.x).normalize(), tip).multiply(q4.setFromAxisAngle(p3.set(0, 1, 0), t.yaw));
    } else if (t.state === 'fixing') { const f = Math.min(1, t.fix * 1.15); o.visible = true; o.position.set(t.x, y, t.z); o.quaternion.setFromAxisAngle(ax.set(0, 1, 0), t.yaw); o.scale.set(1, Math.max(0.05, f), 1); }
    else o.visible = false;
    const m = bits.current;
    if (m && b) {
      m.visible = gone;
      if (gone) for (let n = 0; n < b.n; n++) {
        // Each piece flies, falls, skids and comes to rest.
        const vx = t.push.x * t.hit * (0.25 + r1(n, 1) * 0.4) + (r1(n, 2) - 0.5) * 9, vz = t.push.z * t.hit * (0.25 + r1(n, 3) * 0.4) + (r1(n, 4) - 0.5) * 9, vy = 6 + r1(n, 5) * 9, T = (2 * vy) / G, a = Math.min(age, T), slide = age > T ? 0.22 * (1 - Math.exp(-(age - T) * 5)) : 0, spin = Math.min(age, T + 0.15) * (4 + r1(n, 6) * 8);
        const lx = (n / b.n - 0.5) * k.hx * 1.8, sx = t.x + Math.cos(t.yaw) * lx + vx * (a + slide), sz = t.z - Math.sin(t.yaw) * lx + vz * (a + slide), left = n / b.n < mess ? 1 : 0;
        const rest = age > T + 0.15;
        p3.set(sx, surfaceY(sx, sz) + 0.07 + Math.max(0, vy * a - 0.5 * G * a * a), sz); e4.set(rest ? 0 : spin, r1(n, 7) * 6.3 + spin * 0.3, rest ? 0 : spin * 0.6); s3.set(...b.size).multiplyScalar(left * (0.75 + r1(n, 8) * 0.5));
        m.setMatrixAt(n, m4.compose(p3, q4.setFromEuler(e4), s3));
      }
      m.instanceMatrix.needsUpdate = true;
    }
    if (spout.current) { spout.current.visible = t.kind === 'hydrant' && (gone || t.state === 'cleared') && age > 0.2 && (i ?? sim.repairs.incidents.find((q) => q.things.includes(t.id)))?.stage !== 'repairing'; water.uniforms.time.value = clock.elapsedTime; water.uniforms.night.value = nightLevel.now; }
  });
  return (
    <>
      <group ref={g} position={[t.x, y, t.z]} rotation={[0, t.yaw, 0]}>
        <primitive object={model} />
        {sign && <mesh geometry={signFace} position={[0, 8.25, 0.2]}><meshStandardMaterial map={plate(SPEED_LIMITS[sign.street])} roughness={0.5} transparent /></mesh>}
      </group>
      {b && <instancedMesh ref={bits} args={[chip, b.mat, b.n]} visible={false} castShadow receiveShadow frustumCulled={false} raycast={() => {}} />}
      {t.kind === 'hydrant' && <points ref={spout} visible={false} geometry={jet} material={water} position={[t.x, y, t.z]} frustumCulled={false} raycast={() => {}} renderOrder={6} />}
    </>
  );
};

const TruckView: React.FC<{ c: CrewTruck }> = ({ c }) => {
  const g = useRef<THREE.Group>(null), live = useRef({ x: c.x, z: c.z, rolled: 0 }), anim = useRef<AvatarAnimState>({ isMoving: false, isCrouching: false, swing: 0, pose: 'sit', seated: true, steerAngle: 0 });
  const driver = useRef<THREE.Group>(null), look = useMemo(() => (c.model === 'police' ? approvedLook({ ...lookFor('Avery', 'police'), hat: 'officercap', glasses: null }) : crewLook(c.model === 'tow' ? 'Lou' : 'Ike', '#3d6b3a')), [c.model]);
  useFrame(() => {
    const o = g.current, L = live.current; if (!o) return;
    const d = (c.x - L.x) * Math.sin(c.yaw) + (c.z - L.z) * Math.cos(c.yaw); if (Math.abs(d) < 4) L.rolled += d; L.x = c.x; L.z = c.z;
    const s = Math.sin(c.yaw), k = Math.cos(c.yaw), h = c.truckLen * 0.27, y = (f: number, l: number) => surfaceY(c.x + s * f + k * l, c.z + k * f - s * l), f = (y(h, 2.8) + y(h, -2.8)) / 2, r = (y(-h, 2.8) + y(-h, -2.8)) / 2, l = (y(h, 2.8) + y(-h, 2.8)) / 2, q = (y(h, -2.8) + y(-h, -2.8)) / 2;
    o.position.set(c.x, (f + r) / 2, c.z); o.rotation.set(-Math.atan2(f - r, h * 2), c.yaw, Math.atan2(l - q, 5.6), 'YXZ');
    if (driver.current) driver.current.visible = c.at !== 'yard' && c.at !== 'site';
  });
  const seat = c.model === 'police' ? [1.25, 1.75, -9.4] : c.model === 'tow' ? [1.6, 3.95, -7] : [1.8, 4.45, -7.8];
  return (
    <group ref={g} userData={{ noGlow: true, downtownTruck: c.id }}>
      <WorkTruck id={c.model} state={() => ({ rolled: live.current.rolled, lights: c.at !== 'yard' && nightLevel.now > 0.3, hazards: c.hazards, braking: c.braking, beacon: c.at !== 'yard' && c.at !== 'homing' && c.at !== 'entering' })}>
        <group ref={driver} position={[seat[0], seat[1] - 0.2, seat[2]]}><RiggedAvatar look={look} animStateRef={anim} voiceKey={c.id} /></group>
      </WorkTruck>
    </group>
  );
};

const stick = new THREE.CylinderGeometry(0.05, 0.05, 4.6, 8), head = new THREE.BoxGeometry(1.1, 0.42, 0.22), straw = new THREE.MeshStandardMaterial({ color: '#c9a14e', roughness: 1 }), ash = new THREE.MeshStandardMaterial({ color: '#a97b48', roughness: 0.8 });
const WorkerView: React.FC<{ w: Worker }> = ({ w }) => {
  const g = useRef<THREE.Group>(null), broom = useRef<THREE.Group>(null), anim = useRef<AvatarAnimState>({ isMoving: false, isCrouching: false, swing: 0, pose: 'stand' });
  const look = useMemo(() => (w.role === 'officer' ? approvedLook({ ...lookFor(w.name, 'police'), hat: 'officercap', glasses: null }) : w.role === 'crew' ? crewLook(w.name, w.name === 'Lou' ? '#1f5f8a' : '#d2691e') : lookFor(w.name)), [w]);
  useFrame(({ clock }, dt) => {
    const o = g.current, a = anim.current; if (!o) return;
    o.position.set(w.x, surfaceY(w.x, w.z), w.z); o.rotation.y += Math.atan2(Math.sin(w.yaw - o.rotation.y), Math.cos(w.yaw - o.rotation.y)) * Math.min(1, dt * 8);
    a.isMoving = w.moving; const sweeping = !w.moving && w.doing === 'sweep';
    a.sweep = sweeping ? clock.elapsedTime * 2.6 : undefined;
    a.pose = !w.moving && w.doing === 'fix' ? 'hammer' : 'stand'; a.isCrouching = !w.moving && w.doing === 'cone';
    if (broom.current) { broom.current.visible = sweeping; const s = Math.sin(clock.elapsedTime * 2.6); broom.current.position.set(-0.1 + s * 0.25, 2.15, 1.05); broom.current.rotation.set(-0.42, 0, s * 0.3); }
  });
  return (
    <group ref={g} position={[w.x, 0, w.z]} userData={{ noGlow: true, downtownWorker: w.id }}>
      <RiggedAvatar look={look} animStateRef={anim} voiceKey={w.name} />
      <group ref={broom} visible={false}><mesh geometry={stick} material={ash} castShadow /><mesh geometry={head} material={straw} position={[0, -2.35, 0]} castShadow /></group>
    </group>
  );
};
const tape = new THREE.MeshStandardMaterial({ color: '#f2c53d', roughness: 0.6, side: THREE.DoubleSide }), strip = new THREE.PlaneGeometry(1, 0.22);
const Area: React.FC<{ i: Incident }> = ({ i }) => {
  const cones = useRef<(THREE.Group | null)[]>([]), tapes = useRef<(THREE.Mesh | null)[]>([]);
  useFrame(() => i.cones.forEach((c, n) => {
    const o = cones.current[n], t = tapes.current[n], d = i.cones[(n + 1) % i.cones.length]; if (o) o.visible = c.up; if (!t) return;
    t.visible = c.up && d.up && i.cones.length > 3; const y = surfaceY(c.x, c.z), y2 = surfaceY(d.x, d.z), L = Math.hypot(d.x - c.x, d.z - c.z); t.position.set((c.x + d.x) / 2, (y + y2) / 2 + 2.1, (c.z + d.z) / 2); t.rotation.set(0, -Math.atan2(d.z - c.z, d.x - c.x), Math.atan2(y2 - y, L)); t.scale.set(L, 1, 1);
  }));
  return <>{i.cones.map((c, n) => <React.Fragment key={n}><group ref={(o) => { cones.current[n] = o; }} visible={false} position={[c.x, surfaceY(c.x, c.z), c.z]}><PropModel url={`${VEH}site_cone_28in.glb`} /></group><mesh ref={(o) => { tapes.current[n] = o; }} visible={false} geometry={strip} material={tape} /></React.Fragment>)}</>;
};

/** Smoke from the bonnet of a hurt car. */
const puffs = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { time: { value: 0 }, level: { value: 0 } },
  vertexShader: 'attribute vec3 k; uniform float time,level; varying float a; void main(){ float t=fract(time*.4+k.x); vec3 p=vec3((k.y-.5)*1.6+sin(t*5.+k.z*9.)*.4*t, t*5., (k.z-.5)*1.2+t*.8); a=level*smoothstep(0.,.15,t)*(1.-t); vec4 m=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*m; gl_PointSize=(500.+1100.*t)/-m.z; }',
  fragmentShader: 'varying float a; void main(){ float r=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(vec3(.42),pow(max(1.-r,0.),1.6)*a*.4); }',
});
const FENCE_AT: [number, number, number][] = [...[350, 362, 374, 386, 398, 406].flatMap((x): [number, number, number][] => [[x, 8, 0], [x, 86, 0]]), ...[14, 26, 38, 50, 62, 74, 80].map((z): [number, number, number] => [412, z, Math.PI / 2])];

export const TownRepairs: React.FC<{ sim: DowntownSim; carAt: () => { x: number; y: number; z: number; yaw: number; nose: number } | null }> = ({ sim, carAt }) => {
  const r = sim.repairs, [live, setLive] = useState<{ key: string; list: Incident[] }>({ key: '', list: [] }), smoke = useRef<THREE.Points>(null);
  useFrame(({ clock }) => {
    const key = r.incidents.map((i) => `${i.id}:${i.cones.length}:${i.workers.map((w) => w.id).join('+')}`).join('|');
    if (key !== live.key) setLive({ key, list: [...r.incidents] });
    const s = smoke.current, c = carAt(); if (!s) return;
    s.visible = !!c && r.car.damage > 0.45; if (s.visible && c) { s.position.set(c.x + Math.sin(c.yaw) * c.nose, c.y + 2.9, c.z + Math.cos(c.yaw) * c.nose); puffs.uniforms.time.value = clock.elapsedTime; puffs.uniforms.level.value = Math.min(1, r.car.damage); }
  });
  return (
    <group name="town-repairs">
      {r.things.map((t) => <ThingView key={t.id} t={t} sim={sim} />)}
      {r.crew.map((c) => <TruckView key={c.id} c={c} />)}
      {live.list.map((i) => <React.Fragment key={i.id}><Area i={i} />{i.workers.map((w) => <WorkerView key={w.id} w={w} />)}</React.Fragment>)}
      <points ref={smoke} visible={false} geometry={jet} material={puffs} frustumCulled={false} raycast={() => {}} renderOrder={6} />
      {FENCE_AT.map(([x, z, yaw], i) => <group key={i} position={[x, 0, z]} rotation={[0, yaw, 0]}><PropModel url={`${VEH}site_fence_chainlink_6ft.glb`} /></group>)}
      {[18, 34, 50].flatMap((z) => [z - 6.5, z + 6.5]).map((z, i) => <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[384, 0.035, z]}><planeGeometry args={[30, 0.33]} /><meshStandardMaterial color="#d8d3bd" roughness={0.9} /></mesh>)}
    </group>
  );
};
