/** The weather you can see: falling rain, splashes, leaves on the wind, distance haze and the tint over the picture. */
import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { cameraHandoff } from '../../engine/cameraHandoff';
import { surfaceY } from '../../engine/downtown/ground';
import { nightLevel } from '../../engine/downtown/nightLevel';
import { CANOPY, HOME_ROOFS, rainKit, roofStyle } from '../../engine/downtown/roofs';
import { TOWN_PARS, townTexture } from '../../engine/downtown/townLights';
import { air, look, sheltered, skyOf, snapAir, stepAir, stepLook } from '../../engine/downtown/weather';
import { weatherAudio } from '../../engine/weatherAudio';
import { useGameStore } from '../../store/useGameStore';
import { useInteractiveAssetsStore } from '../../store/useInteractiveAssetsStore';
import { useSkyStore } from '../../store/useSkyStore';

const DROPS = 6800, BOX = new THREE.Vector3(64, 36, 64), FALL = 29;
const quad = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
const rainGeo = (() => { const g = quad(), a = new Float32Array(DROPS * 4); let s = 3; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < a.length; i++) a[i] = r(); g.setAttribute('seed', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = 0; return g; })();
const under = `bool roofed(vec3 p){ if(townRoom(p)>=0) return true; return abs(p.x-${CANOPY.x.toFixed(1)})<${(CANOPY.w / 2).toFixed(1)} && abs(p.z-${CANOPY.z.toFixed(1)})<${(CANOPY.d / 2).toFixed(1)} && p.y<${(CANOPY.under + CANOPY.thick).toFixed(1)}; }`;
const rainMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
  uniforms: { townTx: { value: townTexture }, eye: { value: new THREE.Vector3() }, moved: { value: new THREE.Vector3() }, vel: { value: new THREE.Vector3(0, -FALL, 0) }, near: { value: 1.2 }, lit: { value: 1 } },
  vertexShader: `attribute vec4 seed; uniform vec3 eye,moved,vel; uniform float near; varying float a; varying float u; ${TOWN_PARS} ${under}
    void main(){ vec3 box=vec3(${BOX.x.toFixed(1)},${BOX.y.toFixed(1)},${BOX.z.toFixed(1)}); vec3 p=mod(seed.xyz*box+moved*(.86+.28*seed.w)-eye,box)-box*.5; vec3 w=p+eye; float d=length(p);
      vec3 dir=normalize(vel), side=normalize(cross(dir,p)); float len=.9+.9*seed.w, wide=.006+d*.00085; vec3 q=w-dir*len*position.y+side*wide*position.x;
      u=position.x; a=smoothstep(near,near+2.5,d)*(1.-smoothstep(20.,32.,d))*(.5+.45*seed.w)*(1.-.65*position.y); if(d<near||roofed(w)) q=vec3(0.,-9e3,0.);
      gl_Position=projectionMatrix*viewMatrix*vec4(q,1.); }`,
  fragmentShader: 'uniform float lit; varying float a,u; void main(){ gl_FragColor=vec4(vec3(.80,.86,.92)*lit,a*(1.-u*u)); }',
});
const SPLASHES = 260, ringGeo = new THREE.RingGeometry(0.6, 1, 14).rotateX(-Math.PI / 2);
const ringMat = new THREE.MeshBasicMaterial({ color: '#dfe8ee', transparent: true, opacity: 0.34, depthWrite: false, toneMapped: false });
/** The small crown of water that jumps where a drop lands. */
const crownGeo = new THREE.CylinderGeometry(1, 0.55, 1, 7, 1, true).translate(0, 0.5, 0), crownMat = new THREE.MeshBasicMaterial({ color: '#e8f0f5', transparent: true, opacity: 0.26, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
const LEAVES = 70, leafGeo = (() => { const s = new THREE.Shape(); s.moveTo(0, -0.12); s.quadraticCurveTo(0.075, -0.02, 0, 0.13); s.quadraticCurveTo(-0.075, -0.02, 0, -0.12); return new THREE.ShapeGeometry(s, 5); })(), leafMat = new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide });

/** Every downspout in town that lets its water go on a splash block: where the stream comes out. */
const SPOUTS = HOME_ROOFS.flatMap((h) => rainKit(roofStyle(h.style)).spouts.filter((q) => q.to === 'splash').map((q) => ({ x: h.x + q.x, z: h.z + q.z + Math.sign(q.z) * 0.9 })));

const screenGeo = (() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); return g; })();
const cover = 'varying vec2 q; void main(){ q=position.xy; gl_Position=vec4(position.xy,0.,1.); }';
/** Colors what is on the screen by the time of day, a little deeper toward the corners. */
const tintMat = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor, uniforms: { tint: { value: look.tint }, edge: { value: 0.16 } }, vertexShader: cover, fragmentShader: 'uniform vec3 tint; uniform float edge; varying vec2 q; void main(){ float v=1.-edge*smoothstep(.55,1.55,length(q)); gl_FragColor=vec4(tint*v,1.); }' });
/** A thin veil of air, thickest along the skyline. */
const veilMat = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false, uniforms: { fogC: { value: look.fog }, amount: { value: 0 }, sky: { value: 0.2 } }, vertexShader: cover, fragmentShader: 'uniform vec3 fogC; uniform float amount,sky; varying vec2 q; void main(){ float d=(q.y-sky)/.75; gl_FragColor=vec4(fogC,amount*(.45+.9*exp(-d*d))); \n#include <colorspace_fragment>\n }' });

const m4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), e3 = new THREE.Euler(), p3 = new THREE.Vector3(), s3 = new THREE.Vector3(), dir = new THREE.Vector3();
export const TownWeather: React.FC = () => {
  const scene = useThree((s) => s.scene), camera = useThree((s) => s.camera), fog = useMemo(() => new THREE.FogExp2('#c6d5dc', 0.0015), []);
  // The haze must be there before the first material is made ready.
  useMemo(() => { scene.fog = fog; snapAir(skyOf(useSkyStore.getState().sky)); }, [scene, fog]);
  useEffect(() => () => { scene.fog = null; Object.assign(air, { x: 0, z: 0, mph: 0, rain: 0, wet: 0 }); weatherAudio.update('clear', 0, true, true); }, [scene]);
  const rings = useRef<THREE.InstancedMesh>(null), crowns = useRef<THREE.InstancedMesh>(null), leaves = useRef<THREE.InstancedMesh>(null), streams = useRef<THREE.InstancedMesh>(null), sound = useRef(0);
  const hits = useMemo(() => Array.from({ length: SPLASHES }, () => ({ x: 0, y: -99, z: 0, t: Math.random() * 0.4, size: 1, big: false })), []);
  const blown = useMemo(() => Array.from({ length: LEAVES }, (_, i) => ({ x: 0, z: 0, y: 0, up: Math.random() * 6, far: 99, k: 0.7 + ((i * 37) % 10) / 16 })), []);
  useEffect(() => { const c = new THREE.Color(), hue = ['#8a6a34', '#a8752e', '#6d7a35', '#9b5a2c', '#7f8a44']; for (let i = 0; i < LEAVES; i++) leaves.current?.setColorAt(i, c.set(hue[i % 5])); if (leaves.current?.instanceColor) leaves.current.instanceColor.needsUpdate = true; }, []);
  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05), store = useSkyStore.getState(), ia = useInteractiveAssetsStore.getState(), driving = !!ia.drivingVehicleUid, p = cameraHandoff.playerPos;
    store.step(dt); stepAir(skyOf(store.sky), dt); stepLook();
    fog.color.copy(look.fog); fog.density = look.density;
    const inside = sheltered(p.x, p.y + 1, p.z), U = rainMat.uniforms;
    // Rain
    rainGeo.instanceCount = Math.round(DROPS * Math.min(1, air.rain * 1.05));
    const lean = 0.42; U.vel.value.set(air.x * lean, -FALL, air.z * lean); U.moved.value.addScaledVector(U.vel.value, dt); U.eye.value.copy(camera.position); U.near.value = driving && ia.drivingCameraMode === 'first' ? 5.5 : 1.2; U.lit.value = 1 - 0.62 * nightLevel.now;
    // Splashes on whatever ground is near
    const A = rings.current, B = crowns.current;
    if (A && B) {
      A.visible = B.visible = air.rain > 0.03; const n = Math.round(SPLASHES * Math.min(1, air.rain * 1.2)); A.count = B.count = n; camera.getWorldDirection(dir);
      if (A.visible) {
        for (let i = 0; i < n; i++) {
          const h = hits[i]; h.t += dt;
          if (h.t > 0.42) { const a = Math.random() * 6.283, r = 2 + Math.sqrt(Math.random()) * 30; h.x = camera.position.x + dir.x * 14 + Math.sin(a) * r; h.z = camera.position.z + dir.z * 14 + Math.cos(a) * r; h.y = surfaceY(h.x, h.z) + 0.03; if (sheltered(h.x, h.y, h.z) || (Math.abs(h.x - CANOPY.x) < CANOPY.w / 2 && Math.abs(h.z - CANOPY.z) < CANOPY.d / 2)) h.y = -99; h.t = Math.random() * 0.05; h.size = 0.55 + Math.random() * 0.7; }
          const k = h.t / 0.42, r = (0.05 + 0.24 * k) * h.size; A.setMatrixAt(i, m4.makeScale(r, 1, r).setPosition(h.x, h.y, h.z));
          const up = Math.sin(Math.min(1, k * 2.4) * Math.PI) * 0.16 * h.size, w = (0.03 + 0.07 * k) * h.size; B.setMatrixAt(i, m4.makeScale(w, Math.max(0.001, up), w).setPosition(h.x, h.y, h.z));
        }
        A.instanceMatrix.needsUpdate = B.instanceMatrix.needsUpdate = true; ringMat.opacity = 0.34 - 0.2 * nightLevel.now; crownMat.opacity = 0.26 - 0.13 * nightLevel.now;
      }
    }
    // Water running out of the downspouts
    const S = streams.current; if (S) { const on = Math.min(1, air.wet * 1.4) * Math.min(1, air.rain * 2); S.visible = on > 0.02; if (S.visible) { SPOUTS.forEach((s, i) => S.setMatrixAt(i, m4.makeScale(on * (0.9 + 0.1 * Math.sin(air.clock * 21 + i)), 1, 1).setPosition(s.x, surfaceY(s.x, s.z) + 0.05, s.z))); S.instanceMatrix.needsUpdate = true; } }
    // Leaves let go in a stiff wind and skip along the ground
    const L = leaves.current;
    if (L) {
      const k = THREE.MathUtils.smoothstep(air.mph, 14, 34) * (1 - 0.6 * air.wet); L.count = Math.round(LEAVES * k); L.visible = L.count > 0;
      for (let i = 0; i < L.count; i++) {
        const q = blown[i]; q.x += air.x * dt * 0.55 * q.k; q.z += air.z * dt * 0.55 * q.k; q.up += dt * (2.2 + air.mph * 0.09) * q.k;
        if (Math.hypot(q.x - p.x, q.z - p.z) > 46) { const a = Math.random() * 6.283, r = 12 + Math.random() * 30; q.x = p.x - air.x * 0.35 + Math.sin(a) * r; q.z = p.z - air.z * 0.35 + Math.cos(a) * r; }
        const ground = surfaceY(q.x, q.z), hop = Math.abs(Math.sin(q.up)) * (0.4 + (i % 5) * 0.55) * Math.min(1, air.mph / 26);
        L.setMatrixAt(i, m4.compose(p3.set(q.x, sheltered(q.x, ground, q.z) ? -99 : ground + 0.06 + hop, q.z), qt.setFromEuler(e3.set(q.up * 2.1 + i, q.up * 1.3, q.up * 0.9 + i)), s3.setScalar(0.8 + (i % 4) * 0.22)));
      }
      L.instanceMatrix.needsUpdate = true;
    }
    veilMat.uniforms.amount.value = look.veil * (inside ? 0.35 : 1);
    // Where the skyline sits on the screen
    camera.getWorldDirection(dir); const v = Math.hypot(dir.x, dir.z) > 0.2 ? p3.set(camera.position.x + dir.x * 500, camera.position.y, camera.position.z + dir.z * 500).project(camera).y : 3; veilMat.uniforms.sky.value = THREE.MathUtils.clamp(v, -3, 3);
    if ((sound.current += raw) > 0.2) { sound.current = 0; const muffled = inside || (driving && ia.drivingCameraMode === 'first'); weatherAudio.update(air.rain > 0.8 ? 'storm' : air.rain > 0.12 ? 'rain' : air.mph > 9 ? 'cloudy' : 'clear', Math.min(1, air.mph / 40), muffled, useGameStore.getState().isMuted); }
    if (air.thunder > 0 && air.thunder - dt <= 0) weatherAudio.playThunder(inside, useGameStore.getState().isMuted);
  });
  return (
    <>
      <mesh geometry={rainGeo} material={rainMat} frustumCulled={false} renderOrder={6} raycast={() => {}} />
      <instancedMesh ref={rings} args={[ringGeo, ringMat, SPLASHES]} frustumCulled={false} renderOrder={3} raycast={() => {}} />
      <instancedMesh ref={crowns} args={[crownGeo, crownMat, SPLASHES]} frustumCulled={false} renderOrder={3} raycast={() => {}} />
      <instancedMesh ref={streams} args={[streamGeo, streamMat, SPOUTS.length]} frustumCulled={false} renderOrder={3} raycast={() => {}} />
      <instancedMesh ref={leaves} args={[leafGeo, leafMat, LEAVES]} frustumCulled={false} raycast={() => {}} />
      <mesh geometry={screenGeo} material={veilMat} frustumCulled={false} renderOrder={900} raycast={() => {}} />
      <mesh geometry={screenGeo} material={tintMat} frustumCulled={false} renderOrder={901} raycast={() => {}} />
    </>
  );
};
const streamGeo = new THREE.TorusGeometry(0.4, 0.05, 6, 10, Math.PI / 2).scale(1.4, 0.9, 1).rotateY(Math.PI / 2), streamMat = new THREE.MeshStandardMaterial({ color: '#cfe0ea', transparent: true, opacity: 0.55, roughness: 0.1, depthWrite: false });
