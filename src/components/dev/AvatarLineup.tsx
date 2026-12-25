import React, { Suspense } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame } from '@react-three/fiber';
import { approvedLook, DEFAULT_LOOK, HAIRSTYLES, OUTFITS, MOVES, type Move } from '../../engine/avatarRules';
import { FEELINGS, type Feeling } from '../../engine/faceRig';
import { EARRINGS, FRAME_COLORS, GEMS, GLASSES, HAIR_COLORS, HAT_COLORS, JEWELRY, LENS_COLORS, METALS, SKIN_TONES, takesPattern, type AvatarLook, type HatId } from '../../engine/avatarRules';
import { PATTERNS } from '../../engine/fabric';
import { seatRootY } from '../../engine/avatarPoseRig';
import { APPROVED_VEHICLES, townCar } from '../../engine/vehicleRules';
import { lookFor } from '../../engine/avatarRules';
import { TownCar } from '../canvas/TownCar';
import { RiggedAvatar } from '../canvas/RiggedAvatar';
const q = new URLSearchParams(location.search), one = q.get('m')?.split(',') as Move[] | undefined, yaw = Number(q.get('yaw') ?? 0.5);
/** Tells the picture scripts that every model has loaded. */
const Ready = () => { React.useEffect(() => { (window as unknown as { __avatarReady?: boolean }).__avatarReady = true; }, []); return null; };
/** &hats=cap,beanie : one row per hat, one column per hairstyle. &looks=... picks outfits by column. */
const HatSheet: React.FC<{ hats: string[] }> = ({ hats }) => {
  const colors = ['#23262b', '#b5803f', '#a33a24', '#7a4a28', '#d9b36a', '#4a2f20'], zoom = Number(q.get('z') ?? 105);
  return (
    <div style={{ width: '100vw', height: '100vh', background: '#dfeaf0' }}>
      <Canvas orthographic camera={{ position: [0, 0, 60], zoom, near: 1, far: 200 }}>
        <hemisphereLight args={['#ffffff', '#b0a890', 1.6]} /><directionalLight position={[8, 20, 20]} intensity={2} />
        <Suspense fallback={null}>
          {hats.map((h, j) => HAIRSTYLES.map((s, i) => [0.45, 3.6].map((y, k) => (
            <group key={h + s.id + k} position={[(i * 2 + k - HAIRSTYLES.length + 0.5) * 1.5, ((hats.length - 1) / 2 - j) * 2.1 - 4.55, -j * 3]} rotation={[0, y, 0]}>
              <RiggedAvatar look={approvedLook({ ...DEFAULT_LOOK, outfit: OUTFITS[(i + j) % OUTFITS.length].id, head: i > 2 ? 'girl' : 'boy', style: s.id, hair: colors[i], hat: h, ...(j + i ? { hatColor: HAT_COLORS[(i * 5 + j * 3 + h.length) % HAT_COLORS.length], hatPattern: takesPattern(h as HatId) ? PATTERNS[i % PATTERNS.length].id : 'plain' } : {}) })} move={(q.get('m') as Move) ?? 'stand'} />
              <mesh position={[0, 3.45 - 1.6, 1.4]} rotation={[0, -y, 0]} visible={false}><planeGeometry /></mesh>
            </group>
          ))))}
          <Ready />
        </Suspense>
      </Canvas>
    </div>
  );
};
/** &sheet=faces|wear : heads only, male row over female row, close up. */
const HeadSheet: React.FC<{ kind: string }> = ({ kind }) => {
  const heads = ['boy', 'girl'] as const, cells: { look: Partial<AvatarLook>; feeling: Feeling }[] = kind === 'faces'
    ? (Object.keys(FEELINGS) as Feeling[]).map((f) => ({ look: {}, feeling: f }))
    : [...GLASSES.flatMap((g, i) => (['clear', 'tinted', 'dark'] as const).map((shade, k) => ({ look: { glasses: g.id, shade, lens: LENS_COLORS[(i * 2 + k) % LENS_COLORS.length], frame: FRAME_COLORS[(i * 3 + k) % FRAME_COLORS.length] }, feeling: 'calm' as Feeling }))),
      ...EARRINGS.map((e, i) => ({ look: { earrings: e.id, metal: METALS[i], gem: GEMS[i + 1] }, feeling: 'happy' as Feeling })), ...JEWELRY.map((e, i) => ({ look: { jewelry: e.id, metal: METALS[i % 4], gem: GEMS[(i + 1) % GEMS.length] }, feeling: 'happy' as Feeling }))];
  const from = Number(q.get('from') ?? 0), some = cells.slice(from, from + 9);
  return (
    <div style={{ width: '100vw', height: '100vh', background: '#dfeaf0' }}>
      <Canvas orthographic camera={{ position: [0, 0, 60], zoom: 140, near: 1, far: 200 }}>
        <hemisphereLight args={['#ffffff', '#b0a890', 1.6]} /><directionalLight position={[8, 20, 20]} intensity={2} />
        <Suspense fallback={null}>
          {heads.map((h, j) => some.map((c, i) => (
            <group key={h + i} position={[(i - 4) * 1.5, 0.95 - j * 1.9 - 4.55, j * 3]} rotation={[0, yaw, 0]}>
              <RiggedAvatar look={approvedLook({ ...DEFAULT_LOOK, head: h, style: h === 'boy' ? (['layered', 'spiky', 'tousled'] as const)[i % 3] : (['tails', 'bob', 'long'] as const)[i % 3], skin: SKIN_TONES[(i * 5) % 6], hair: HAIR_COLORS[(i + j) % 7], ...c.look })} feeling={c.feeling} move="stand" />
            </group>
          )))}
          <Ready />
        </Suspense>
      </Canvas>
    </div>
  );
};
/** &sheet=cars : every approved car with a driver in it, door open or shut (&door=1). */
const CarSheet: React.FC = () => {
  const drive = React.useRef({ walkPhase: 0, isMoving: false, isCrouching: false, swing: 0, pose: 'sit', seated: true, steerAngle: Number(q.get('steer') ?? 0) });
  const only = q.get('car');
  const door = Number(q.get('door') ?? 0), a = Number(q.get('yaw') ?? 0.7);
  return (
    <div style={{ width: '100vw', height: '100vh', background: '#dfeaf0' }}>
      <Canvas shadows camera={{ position: only ? [0, Number(q.get('cy') ?? 5), 17] : [0, 26, 46], fov: only ? 24 : 38 }} onCreated={({ camera, scene }) => { camera.lookAt(0, only ? 2.6 : 0, only ? 0 : 2); (window as unknown as { __scene: unknown }).__scene = scene; }}>
        <hemisphereLight args={['#ffffff', '#b0a890', 1.6]} /><directionalLight position={[18, 30, 20]} intensity={2.4} castShadow />
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[200, 200]} /><meshStandardMaterial color="#9aa1a6" /></mesh>
        <Suspense fallback={null}>
          {APPROVED_VEHICLES.filter((v) => !only || v.id === only).map((v, i) => { const d = townCar(v.id).driver; return (
            <group key={v.id} position={only ? [0, 0, 0] : [((i % 3) - 1) * 18, 0, i > 2 ? 11 : -8]} rotation={[0, a, 0]}>
              <TownCar id={v.id} state={() => ({ door, rolled: 0, steer: drive.current.steerAngle || door * 0.4, braking: door > 0, lights: door > 0, blinker: 1 })} />
              <group position={[d[0], seatRootY(d[1]), d[2]]}><RiggedAvatar look={q.get('look') ? approvedLook({ ...DEFAULT_LOOK, ...JSON.parse(q.get('look')!) }) : lookFor(`driver${i}`)} animStateRef={drive as never} car={v.id} /></group>
            </group>); })}
          <Ready />
        </Suspense>
      </Canvas>
    </div>
  );
};
/** &sheet=pick&look={...} : one look for choosing. Standing from the front, walking from behind, and the face close up. */
const PickSheet: React.FC = () => {
  const look = approvedLook(JSON.parse(q.get('look') ?? '{}'));
  return (
    <div style={{ width: '100vw', height: '100vh', background: '#dfeaf0' }}>
      <Canvas orthographic camera={{ position: [0, 0, 60], zoom: 108, near: 1, far: 200 }}>
        <hemisphereLight args={['#ffffff', '#b0a890', 1.6]} /><directionalLight position={[8, 20, 20]} intensity={2} />
        <Suspense fallback={null}>
          <group position={[-3.2, -2.65, 0]} rotation={[0, 0.35, 0]}><RiggedAvatar look={look} move="stand" /></group>
          <group position={[-0.75, -2.65, 0]} rotation={[0, Math.PI + 0.35, 0]}><RiggedAvatar look={look} move="walk" /></group>
          <group position={[2.6, -10.35, 0]} rotation={[0, 0.3, 0]} scale={2.3}><RiggedAvatar look={look} move="stand" feeling="happy" /></group>
          <Ready />
        </Suspense>
      </Canvas>
    </div>
  );
};
/** &sheet=feet&h=boy&m=walk&yaw=.7 : the shoes of every outfit, close up. */
const FeetSheet: React.FC = () => (
  <div style={{ width: '100vw', height: '100vh', background: '#dfeaf0' }}>
    <Canvas shadows orthographic camera={{ position: [0, Number(q.get('cy') ?? 14), 60], zoom: Number(q.get('z') ?? 195), near: 1, far: 200 }} onCreated={({ camera }) => camera.lookAt(0, 0.72, 0)}>
      <hemisphereLight args={['#ffffff', '#b0a890', 1.4]} /><directionalLight position={[8, 20, 20]} intensity={2.2} />
      <Suspense fallback={null}>
        {OUTFITS.map((o, i) => <group key={o.id} position={[(i - 2) * 1.95, 0, 0]} rotation={[0, yaw, 0]}><RiggedAvatar look={approvedLook({ ...DEFAULT_LOOK, outfit: o.id, head: q.get('h'), style: q.get('h') === 'girl' ? 'bob' : 'spiky' })} move={one?.[0] ?? 'stand'} /></group>)}
        <mesh rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[40, 40]} /><meshStandardMaterial color="#b9b6ad" /></mesh>
        <Ready />
      </Suspense>
    </Canvas>
  </div>
);
/** &sheet=hands&h=boy&g=1 : both hands of every outfit, open or closed. */
const Close: React.FC<{ g: number }> = ({ g }) => { useFrame(({ scene }) => scene.traverse((o) => { const m = (o as THREE.SkinnedMesh).morphTargetInfluences; if (m && o.name === 'Body') m[0] = m[1] = g; })); return null; };
const HandSheet: React.FC = () => (
  <div style={{ width: '100vw', height: '100vh', background: '#dfeaf0' }}>
    <Canvas orthographic camera={{ position: [0, 3, 60], zoom: Number(q.get('z') ?? 175), near: 1, far: 200 }} onCreated={({ camera }) => camera.lookAt(0, 2.75, 0)}>
      <hemisphereLight args={['#ffffff', '#b0a890', 1.4]} /><directionalLight position={[8, 20, 20]} intensity={2.2} />
      <Suspense fallback={null}>
        {OUTFITS.map((o, i) => <group key={o.id} position={[(i - 2) * 2.1, 0, 0]} rotation={[0, yaw, 0]}><RiggedAvatar look={approvedLook({ ...DEFAULT_LOOK, outfit: o.id, head: q.get('h'), style: 'bob' })} move={one?.[0] ?? 'stand'} /></group>)}
        <Close g={Number(q.get('g') ?? 1)} /><Ready />
      </Suspense>
    </Canvas>
  </div>
);
export default function AvatarLineup() {
  if (q.get('sheet') === 'hands') return <HandSheet />;
  if (q.get('sheet') === 'feet') return <FeetSheet />;
  if (q.get('sheet') === 'pick') return <PickSheet />;
  if (q.get('sheet') === 'cars') return <CarSheet />;
  if (q.get('sheet')) return <HeadSheet kind={q.get('sheet')!} />;
  if (q.get('hats')) return <HatSheet hats={q.get('hats')!.split(',')} />;
  const mv = one ?? (Object.keys(MOVES) as Move[]).slice(0, 7);
  return (
    <div style={{ width: '100vw', height: '100vh', background: '#dfeaf0' }}>
      <Canvas orthographic camera={{ position: [0, 0, 60], zoom: Number(q.get('z') ?? 27), near: 1, far: 200 }}>
        <hemisphereLight args={['#ffffff', '#b0a890', 1.6]} /><directionalLight position={[8, 20, 20]} intensity={2} />
        <Suspense fallback={null}>
          {OUTFITS.filter((o) => !q.get('o') || q.get('o') === o.id).map((o, j) => mv.map((m, i) => (
            <group key={o.id + m} position={[(i - (mv.length - 1) / 2) * 6.4, 13 - j * 6.4 - 1.5 - Number(q.get('up') ?? 0), 0]} rotation={[0, yaw, 0]}><RiggedAvatar look={approvedLook({ ...DEFAULT_LOOK, ...JSON.parse(q.get('look') ?? '{}'), outfit: o.id, head: q.get('h'), style: q.get('s'), hat: q.get('hat'), hair: '#' + (q.get('c') ?? '23262b') })} move={m} /></group>
          )))}
          <Ready />
        </Suspense>
      </Canvas>
    </div>
  );
}
