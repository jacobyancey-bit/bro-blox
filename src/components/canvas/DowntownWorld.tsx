/**
 * The downtown demo's scene (`?downtown`): streets, shops, park and neighbour houses, the signalled crosswalk,
 * people and cars from engine/downtown/sim, and the blueprint outlines on the empty lot. Mounted inside the Tile
 * Lab scene, which provides the player, the lot and the placed pieces.
 */
import { useWarmup } from './ShaderWarmup';
import { footLog } from '../../engine/footfall';
import { TalkCamera } from './TalkCamera';
import { chatsLeft } from '../../engine/downtown/chats';
import { TOWN_CAR_PREFIX, townCar, townCarOf } from '../../engine/vehicleRules';
import { TownCar } from './TownCar';
import { TownGround } from './TownGround';
import { TownNight, followNight, npcHolds } from './TownNight';
import { TownTraffic } from './TownTraffic';
import { TownFire } from './TownFire';
import { TownHeights } from './TownHeights';
import { TownRepairs } from './TownRepairs';
import { crash, crewOnFoot, standing, thingBox, thump } from '../../engine/downtown/repairs';
import { DROPS, carried, climb, ladderNear, leanSpot, startClimb } from '../../engine/downtown/heights';
import { tooSteep } from '../../engine/downtown/ground';
import { CAMPFIRE, LOGS, atFire, campfire, tendFire } from '../../engine/downtown/fire';
import { WORKSITE_BOXES, WORKSITE_CIRCLES } from '../../engine/downtown/worksite';
import { BULB, LIGHT_ITEMS, isLit } from '../../engine/downtown/lightItems';
import { MPH, SPEED_LIMITS, streetAt } from '../../engine/downtown/roadRules';
import { weathered } from '../../engine/downtown/weathering';
import { useTileLabStore } from '../../store/useTileLabStore';
import { nightLevel } from '../../engine/downtown/nightLevel';
import { playerHold, type Holder } from '../../engine/downtown/townLights';
import { GARAGE_SOLIDS, LIFT_FT, blowsOut, brakePull, carHealth, enginePull, garage, handsNow, inHand, stepGarage, treadGrip, wear } from '../../engine/downtown/garage';
import { garageSound } from '../../engine/downtown/garageAudio';
import { finish, longSide, seedOf } from '../../engine/surfaceFinish';
import { MechanicShop } from './MechanicShop';
import { WHEEL_NAMES } from '../../engine/suspension';
import { CANOPY, ROOF_SOLIDS, WATER_SOLIDS } from '../../engine/downtown/roofs';
import { HILL_SOLIDS } from '../../engine/downtown/hillside';
import { useTownLite } from './townLite';
import { TownGardens } from './TownGardens';
import { TownWeather } from './TownWeather';
import { lookFor } from '../../engine/avatarRules';
import { air, carWind, skyOf, snapAir, uAir, type SkyId } from '../../engine/downtown/weather';
import { useSkyStore } from '../../store/useSkyStore';
import { useRadioStore } from '../../store/useRadioStore';
import { vehicleRadioEngine } from '../../engine/vehicleRadio';
import { musicPlayerEngine } from '../../engine/musicPlayerEngine';
import { worldLevel } from '../../engine/soundBus';
import { dock, donning } from '../../engine/carMusic';
import { MusicDirector } from './CarMusic';
import { pressHeadphones } from '../../engine/musicDirector';
import { useMusicPlayerStore } from '../../store/useMusicPlayerStore';
import { GARDEN_SOLIDS } from '../../engine/downtown/gardens';
import { TownRoofs } from './TownRoofs';
import { TownCourse } from './TownCourse';
import { newLiveRig, stepRig } from '../../engine/suspension';
import { carStance, surfaceY, tyreY } from '../../engine/downtown/ground';
import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { BOT_ACTIVE } from '../../testing/botFlags';
import { useGLTF } from '@react-three/drei';
import { Person } from './Person';
import { getInteractiveAssetSpec } from '../../data/assets';
import { cameraHandoff } from '../../engine/cameraHandoff';
import { seatRootY } from '../../engine/avatarPoseRig';
import { COURSE_SOLIDS, stunt } from '../../engine/downtown/parkour';
import { BONNET } from '../../engine/downtown/parkourWorld';
import { resetAssetGhosts, pieceBoxes, worldSolids, type Obb, type SolidPiece } from '../../engine/assetCollision';
import {
  CROSSWALK, GAS_PUMP, LOT, SHOPS, SHOP_DEPTH_FT, SHOP_FRONT_Z, STALLS, TOWN_PIECES, TRUCK_START,
  inRect, type Rect,
} from '../../engine/downtown/layout';
import { findSeat, type SeatSpot } from '../../engine/downtown/seats';
import { useLifeStore } from '../../store/useLifeStore';
import { HOUSE_SLOTS, currentStage, insideHouse } from '../../engine/downtown/housePlan';
import { carBox, serviceBoxes, createDowntownSim, sendNpc, stepDowntown, type DowntownSim, type PlayerView, type SimCar, type SimNpc } from '../../engine/downtown/sim';
import { castLook, type NpcId } from '../../engine/downtown/cast';
import { newDrivingLog, stepDriving } from '../../engine/downtown/drivingTests';
import { COOKOUT_GUESTS, STEP_WHO } from '../../engine/downtown/missions';
import { DOWNTOWN_FRESH } from '../../engine/downtown/flag';
import { downtownScene, flushDowntownSave, careNow, missionNow, startDowntownRules, stepState, useDowntownStore } from '../../store/useDowntownStore';
import { isTownOwned, liveAssetGroups, liveVehicleMotion, useInteractiveAssetsStore, type PlacedInteractiveAsset } from '../../store/useInteractiveAssetsStore';
import { clearInteractiveRoomStorage, saveInteractiveRoomToStorage } from '../../engine/interactiveAssetsSave';
import { useGameStore } from '../../store/useGameStore';
import { useWorldTileStore } from '../../store/useWorldTileStore';

export const TRUCK_UID = 'town-car';
/** The running simulation (HUD map and QA read it). */
export const downtownRuntime: { sim: DowntownSim | null } = { sim: null };

const flat: [number, number, number] = [-Math.PI / 2, 0, 0];
const Slab: React.FC<{ r: Rect; y: number; color: string; rough?: number }> = ({ r, y, color, rough = 0.95 }) => (
  <mesh rotation={flat} position={[(r.x0 + r.x1) / 2, y, (r.z0 + r.z1) / 2]} receiveShadow>
    <planeGeometry args={[r.x1 - r.x0, r.z1 - r.z0]} />
    <meshStandardMaterial color={color} roughness={rough} />
  </mesh>
);

/** Plants lean with the wind and flutter in the gusts, more the higher up. */
function sways(m: THREE.MeshStandardMaterial): void {
  const before = m.onBeforeCompile.bind(m), key = m.customProgramCacheKey();
  m.onBeforeCompile = (s, r) => {
    before(s, r); s.uniforms.uAir = uAir;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec4 uAir;').replace('#include <project_vertex>', `
      #ifdef USE_INSTANCING
      { mat3 airM = mat3(instanceMatrix); vec3 w = airM * transformed; vec2 root = instanceMatrix[3].xz; float h = max(w.y - .4, 0.), g = .55 + .45 * sin(uAir.z * 1.1 + root.x * .13 + root.y * .09);
        float bend = min(h * h * .0034, h * .16) * g; vec3 leaf = vec3(sin(uAir.z * 5.3 + w.x * 3.1 + w.y * 2.), .6 * sin(uAir.z * 6.1 + w.z * 2.7), cos(uAir.z * 4.7 + w.z * 3.3 + w.y)) * smoothstep(.6, 4., length(w.xz) * 2. + h * .3) * min(h, 6.) * .011 * (.2 + uAir.w);
        transformed += transpose(airM) * (vec3(uAir.x, 0., uAir.y) * bend + leaf) / max(dot(airM[1], airM[1]), .05); }
      #endif
      #include <project_vertex>`);
  };
  m.customProgramCacheKey = () => `${key}|sway`;
}
/** The town's own copy of a model's material: weathered, and with bulbs that follow the dark. The player's pieces stay new. */
const townMats = new Map<THREE.Material, THREE.MeshStandardMaterial>();
function townMaterial(specId: string, src: THREE.MeshStandardMaterial, shape: THREE.BufferGeometry): THREE.MeshStandardMaterial {
  const hit = townMats.get(src);
  if (hit) return hit;
  const m = finish(weathered(src, specId), longSide(shape), seedOf(src.name));
  if (/tree|palm|shrub|hedge|bush|flower|fern|reed|bamboo/.test(specId)) sways(m);
  if (/^(street_light_|ext_lantern)/.test(specId) && /Lens|Glass|Bulb/.test(src.name)) followNight(m, /Glass/.test(src.name) && specId.startsWith('ext_') ? 0.9 : 2.2);
  townMats.set(src, m);
  return m;
}

/** All copies of one model, drawn as instances. */
const PieceBatch: React.FC<{ specId: string; pieces: readonly SolidPiece[] }> = ({ specId, pieces }) => {
  const spec = getInteractiveAssetSpec(specId)!;
  const gltf = useGLTF(spec.modelUrl), lite = useTownLite(spec.modelUrl);
  const group = useMemo(() => {
    const g = new THREE.Group();
    gltf.scene.updateMatrixWorld(true);
    const at = pieces.map((p) => new THREE.Matrix4().compose(new THREE.Vector3(...p.position), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.rotationY), new THREE.Vector3(p.scaleX ?? 1, 1, 1)));
    const m = new THREE.Matrix4(); let k = 0;
    gltf.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const light = lite(k++);
      for (let q: THREE.Object3D | null = o; q; q = q.parent) if (q.name.startsWith('Collider_')) return;
      const im = new THREE.InstancedMesh(light ?? mesh.geometry, townMaterial(specId, mesh.material as THREE.MeshStandardMaterial, mesh.geometry), at.length);
      at.forEach((a, i) => im.setMatrixAt(i, m.multiplyMatrices(a, mesh.matrixWorld)));
      im.castShadow = im.receiveShadow = true;
      im.raycast = () => {};
      im.computeBoundingSphere();
      g.add(im);
    });
    return g;
  }, [gltf.scene, pieces]);
  useEffect(() => () => group.children.forEach((c) => (c as THREE.InstancedMesh).dispose()), [group]);
  return <primitive object={group} />;
};

const labelCache = new Map<string, THREE.CanvasTexture>();
/** `snug` cuts the label to the width of its words (name tags); signs keep the full board. */
function labelTexture(text: string, bg: string, fg = '#fffaf0', snug = false): THREE.CanvasTexture {
  const key = `${text}|${bg}|${fg}|${snug}`;
  const hit = labelCache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  const g = c.getContext('2d')!;
  g.font = '800 92px "Trebuchet MS", system-ui, sans-serif';
  const W = snug ? Math.min(1024, Math.ceil(g.measureText(text).width) + 90) : 1024;
  c.width = W; c.height = 160;
  g.fillStyle = bg; g.beginPath(); g.roundRect(6, 6, W - 12, 148, 34); g.fill();
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  let px = 92;
  do { g.font = `800 ${px}px "Trebuchet MS", system-ui, sans-serif`; px -= 4; } while (g.measureText(text).width > 940);
  g.fillText(text, W / 2, 84);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  labelCache.set(key, t);
  return t;
}

/** Shop floors, sign boards and flat roofs (a roof disappears while you are inside, so the camera can see). */
const ShopShells: React.FC = () => {
  const roofs = useRef<(THREE.Mesh | null)[]>([]);
  useFrame(() => {
    const p = cameraHandoff.playerPos;
    SHOPS.forEach((s, i) => {
      const m = roofs.current[i];
      if (m) m.visible = !(p.x > s.x0 && p.x < s.x0 + s.modules * 4 && p.z > SHOP_FRONT_Z - 1 && p.z < SHOP_FRONT_Z + SHOP_DEPTH_FT && p.y < 7);
    });
  });
  return (
    <>
      {SHOPS.map((s, i) => {
        const w = s.modules * 4, cx = s.x0 + w / 2, z0 = SHOP_FRONT_Z, z1 = z0 + SHOP_DEPTH_FT;
        return (
          <group key={s.id}>
            <Slab r={{ x0: s.x0, x1: s.x0 + w, z0, z1 }} y={0.02} color="#c9a87c" rough={0.7} />
            <mesh ref={(m) => { roofs.current[i] = m; }} position={[cx, 8.25, (z0 + z1) / 2]} castShadow receiveShadow>
              <boxGeometry args={[w + 0.6, 0.5, SHOP_DEPTH_FT + 0.6]} />
              <meshStandardMaterial color="#8d8478" roughness={0.95} />
            </mesh>
            <mesh position={[cx, 10, z0]} castShadow>
              <boxGeometry args={[w + 0.6, 3.4, 0.7]} />
              <meshStandardMaterial color={s.color} roughness={0.85} />
            </mesh>
            <mesh position={[cx, 10.1, z0 - 0.38]} rotation={[0, Math.PI, 0]}>
              <planeGeometry args={[Math.min(w - 2, 17), 2.55]} />
              <meshBasicMaterial map={labelTexture(s.name, '#3c3226')} transparent toneMapped={false} />
            </mesh>
          </group>
        );
      })}
      <mesh position={[CANOPY.x, CANOPY.under + 1.05, CANOPY.z - CANOPY.d / 2 - 0.12]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[9, 1.4]} />
        <meshBasicMaterial map={labelTexture('Main Street Fuel', '#a63f33')} transparent toneMapped={false} side={THREE.DoubleSide} />
      </mesh>
    </>
  );
};

/** Lamps on the crosswalk signals: cars on Main Street, and the walk light for people. */
const SignalLamps: React.FC = () => {
  const refs = useRef<Record<string, THREE.MeshBasicMaterial | null>>({});
  useFrame(() => {
    const ph = downtownRuntime.sim?.signal.phase ?? 'cars';
    const on: Record<string, boolean> = { red: ph !== 'cars' && ph !== 'yellow', yellow: ph === 'yellow', green: ph === 'cars', walk: ph === 'walk' };
    const col: Record<string, [string, string]> = { red: ['#ff3b30', '#4a1512'], yellow: ['#ffc42e', '#4a3a10'], green: ['#38d06a', '#123d20'], walk: ['#f5fbff', '#c8432f'] };
    for (const [k, m] of Object.entries(refs.current)) m?.color.set(col[k.split('_')[1]][on[k.split('_')[1]] ? 0 : 1]);
  });
  const lamp = (k: string, x: number, y: number, z: number, ry: number, r = 0.42) => (
    <mesh key={k} position={[x, y, z]} rotation={[0, ry, 0]}>
      <circleGeometry args={[r, 20]} />
      <meshBasicMaterial ref={(m) => { refs.current[k] = m; }} toneMapped={false} side={THREE.DoubleSide} />
    </mesh>
  );
  // A hanging head over each lane, facing the drivers who must stop, plus a walk light on both kerbs.
  const heads = [
    { id: 'o', x: CROSSWALK.x + 6, z: 122.5, ry: -Math.PI / 2, dx: -0.42 },
    { id: 'i', x: CROSSWALK.x - 6, z: 111.5, ry: Math.PI / 2, dx: 0.42 },
  ];
  return (
    <>
      {heads.map((h) => (
        <group key={h.id}>
          <mesh position={[h.x, 15.6, h.z]} castShadow><boxGeometry args={[0.8, 3.6, 1.2]} /><meshStandardMaterial color="#2c2f33" roughness={0.6} /></mesh>
          {(['red', 'yellow', 'green'] as const).map((c, i) => lamp(`${h.id}_${c}`, h.x + h.dx, 16.7 - i * 1.1, h.z, h.ry))}
          <mesh position={[h.x, 17.6, 117]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.13, 0.13, 45]} /><meshStandardMaterial color="#4b5056" /></mesh>
          <mesh position={[h.x, 8.8, h.id === 'o' ? 139.4 : 94.6]}><cylinderGeometry args={[0.2, 0.26, 17.6]} /><meshStandardMaterial color="#4b5056" /></mesh>
        </group>
      ))}
      {[[94.6, 0], [139.4, Math.PI]].map(([z, ry], i) => (
        <group key={i}>
          <mesh position={[i ? CROSSWALK.x + 6 : CROSSWALK.x - 6, 8, z + (i ? -0.4 : 0.4)]}><boxGeometry args={[1.1, 1.1, 0.5]} /><meshStandardMaterial color="#2c2f33" /></mesh>
          {lamp(`w${i}_walk`, i ? CROSSWALK.x + 6 : CROSSWALK.x - 6, 8, z + (i ? -0.67 : 0.67), ry)}
        </group>
      ))}
    </>
  );
};

type Anim = { walkPhase: number; isMoving: boolean; isCrouching: boolean; swing: number; moveBlend?: number; pose?: 'stand' | 'sit'; seated?: boolean; steerAngle?: number; gesture?: 'wave' | null; hold?: Holder; task?: { l: [number, number, number]; r: [number, number, number]; carry?: boolean } };

/** What floats over someone: a mission marker, their lunch, or their name when you are close. */
function markerFor(n: SimNpc, near: boolean): { text: string; bg: string } | null {
  const s = useDowntownStore.getState();
  if (s.lunchFor === n.id) return { text: `Lunch for ${n.cast.name}`, bg: '#c2552d' };
  const m = missionNow(s), step = m?.steps.find((x) => { const q = stepState(x, s); return q.have < q.need; });
  const wants = step?.kind === 'event' && (step.event === `talk:${n.id}` || STEP_WHO[step.event] === n.id || (step.event === 'cookout_invite' && COOKOUT_GUESTS.includes(n.id) && !s.events[`cookout:${n.id}`]) || (step.event === 'permit' && n.id === 'wren') || (step.event === 'lunch_taken' && n.id === 'basil') || (step.event === 'deliver' && !s.lunchFor && n.id === 'basil') || ((step.event === 'inspect_asked' || step.event === 'inspect') && n.id === 'quill') || (step.event === 'party' && n.id === 'rosa') || (step.event === 'sell' && n.id === 'sol') || (step.event.startsWith('buy:') && n.id === 'sol') || (step.event === 'buy_at:furniture' && n.id === 'juniper'));
  if (wants) return { text: `! ${n.cast.name}`, bg: '#d9902a' };
  return near ? { text: n.cast.name, bg: '#4b6350' } : null;
}

const NpcView: React.FC<{ n: SimNpc; sim: DowntownSim }> = ({ n, sim }) => {
  const group = useRef<THREE.Group>(null), tag = useRef<THREE.Sprite>(null);
  const anim = useRef<Anim>({ walkPhase: 0, isMoving: false, isCrouching: false, swing: 0, moveBlend: 0, gesture: null });
  const shown = useRef(''), look = useMemo(() => (n.id === 'moss' ? undefined : castLook(n.cast)), [n]);
  useFrame(() => {
    const g = group.current;
    if (!g) return;
    g.visible = n.mode !== 'driving';
    if (!g.visible) return;
    const car = n.carId ? sim.cars.find((c) => c.id === n.carId) : null;
    g.position.set(n.x, car && n.seat > 0 ? surfaceY(n.x, n.z) + (surfaceY(car.x, car.z) + seatRootY(townCar(car.model).driver[1]) - surfaceY(n.x, n.z)) * n.seat : surfaceY(n.x, n.z), n.z);
    g.rotation.y = n.yaw;
    const a = anim.current, light = npcHolds.get(n.id);
    if (light) { light.kind = nightLevel.now > 0.5 && n.seat < 0.04 && n.z < SHOP_FRONT_Z ? 'flashlight' : null; a.hold = light; }
    a.walkPhase = n.walkPhase; a.isMoving = n.mode === 'walk' && n.speed > 0.2; a.moveBlend = Math.min(1, n.speed / 4.1);
    a.pose = n.seat > 0.55 ? 'sit' : 'stand'; a.seated = n.seat > 0.55;
    a.isCrouching = n.seat > 0.04 && n.seat <= 0.55; // ducks under the roof
    if (n.id === 'moss') { const h = handsNow(sim.t); a.task = h ? { l: h.l, r: h.r, carry: !h.tool && !!inHand() } : undefined; if (h?.low && !a.isMoving) a.isCrouching = true; }
    a.gesture = n.wave > 0 && !a.isMoving ? 'wave' : null;
    const p = cameraHandoff.playerPos, near = Math.hypot(p.x - n.x, p.z - n.z) < 14;
    const mk = markerFor(n, near), key = mk ? `${mk.text}|${mk.bg}` : '';
    if (tag.current && key !== shown.current) {
      shown.current = key;
      tag.current.visible = !!mk;
      if (mk) { (tag.current.material as THREE.SpriteMaterial).map = labelTexture(mk.text, mk.bg, undefined, true); tag.current.scale.x = (0.52 * (labelTexture(mk.text, mk.bg, undefined, true).image as HTMLCanvasElement).width) / 160; (tag.current.material as THREE.SpriteMaterial).needsUpdate = true; }
    }
  });
  return (
    <group ref={group} userData={{ noGlow: true, downtownNpc: n.id }}>
      <Person appearance={n.spec.appearance} look={look} voice={n.cast.name} animStateRef={anim as never} heldOverride="none" job={n.id === 'moss' ? 'mechanic' : undefined} />
      <sprite ref={tag} position={[0, 6.9, 0]} scale={[2, 0.52, 1]} visible={false}>
        <spriteMaterial transparent depthWrite={false} toneMapped={false} />
      </sprite>
    </group>
  );
};

const CarView: React.FC<{ c: SimCar; driver: SimNpc }> = ({ c, driver }) => {
  const [sx, sy, sz] = townCar(c.model).driver;
  const group = useRef<THREE.Group>(null), sitter = useRef<THREE.Group>(null);
  const anim = useRef<Anim>({ walkPhase: 0, isMoving: false, isCrouching: false, swing: 0, pose: 'sit', seated: true, steerAngle: 0, gesture: null });
  const live = useRef({ yaw: c.yaw, x: c.x, z: c.z, rolled: 0, v: 0, rig: newLiveRig(c.model, {}) });
  useFrame((_, dt) => {
    const g = group.current, L = live.current;
    if (!g) return;
    // Near the player every wheel is on its own spring; far off, the car just follows the ground.
    const S = L.rig, near = Math.hypot(cameraHandoff.playerPos.x - c.x, cameraHandoff.playerPos.z - c.z) < 90;
    if (S && near && dt > 0) {
      const v = ((c.x - L.x) * Math.sin(c.yaw) + (c.z - L.z) * Math.cos(c.yaw)) / dt, turn = Math.atan2(Math.sin(c.yaw - L.yaw), Math.cos(c.yaw - L.yaw)) / dt, cap = (n: number) => Math.max(-26, Math.min(26, n));
      if (Math.abs(v) > 90) S.g.ready = false;
      stepRig(S.g, S.spec, S.setup, { x: c.x, z: c.z, yaw: c.yaw, along: cap((v - L.v) / dt), side: cap(turn * v + carWind(c.yaw, v, S.spec.mass * 32.2)), speed: v, at: tyreY }, dt); L.v = v;
      g.position.set(c.x, S.g.y, c.z); g.rotation.set(S.g.pitch, c.yaw, S.g.roll, 'YXZ');
    } else { if (S) S.g.ready = false; const st = carStance(c.x, c.z, c.yaw); g.position.set(c.x, st.y, c.z); g.rotation.set(st.pitch, c.yaw, st.roll, 'YXZ'); }
    L.rolled += (c.x - L.x) * Math.sin(c.yaw) + (c.z - L.z) * Math.cos(c.yaw);
    L.x = c.x; L.z = c.z;
    if (sitter.current) sitter.current.visible = driver.mode === 'driving';
    const dy = Math.atan2(Math.sin(c.yaw - L.yaw), Math.cos(c.yaw - L.yaw));
    L.yaw = c.yaw;
    const want = dt > 0 ? Math.max(-0.6, Math.min(0.6, (dy / dt) * 0.8)) : 0;
    anim.current.steerAngle = (anim.current.steerAngle ?? 0) + (want - (anim.current.steerAngle ?? 0)) * Math.min(1, dt * 6);
  });
  return (
    <group ref={group} userData={{ noGlow: true, downtownCar: c.id }}>
      <TownCar id={c.model} state={() => ({ rig: live.current.rig, door: c.door, rolled: live.current.rolled, steer: anim.current.steerAngle ?? 0, braking: c.braking, blinker: c.blinker, manned: driver.mode === 'driving', lights: driver.mode === 'driving' && (nightLevel.now > 0.3 || air.rain > 0.1) })} />
      <group ref={sitter} position={[sx, seatRootY(sy), sz]}>
        <Person appearance={driver.spec.appearance} animStateRef={anim as never} heldOverride="none" car={c.model} />
      </group>
    </group>
  );
};

/** Blue outlines of the pieces the plan still needs: this stage's, or wherever the piece in hand would fit. */
const BlueprintOutlines: React.FC = () => {
  const filled = useDowntownStore((s) => s.filled), progress = useDowntownStore((s) => s.progress);
  const permit = useDowntownStore((s) => (s.events.permit ?? 0) > 0);
  const placing = useInteractiveAssetsStore((s) => s.placingSpecId);
  const boxes = useMemo(() => {
    if (!permit) return [];
    const stage = currentStage(progress);
    return HOUSE_SLOTS.filter((s) => !filled.has(s.id) && (placing ? s.accepts.includes(placing) || s.stage === stage : s.stage === stage)).map((s) => {
      const spec = getInteractiveAssetSpec(s.accepts[0])!, fits = !!placing && s.accepts.includes(placing);
      const roof = s.stage === 'roof', h = roof ? 2.4 : spec.mount === 'ceiling' ? 1 : Math.max(0.08, spec.heightFt);
      const y = spec.mount === 'ceiling' ? 7 : s.position[1] + (roof ? 1 : 0);
      const color = fits ? '#39d98a' : s.part.includes('Window') ? '#7cc7ff' : s.part.toLowerCase().includes('door') ? '#ffb454' : '#4da3ff';
      return { s, size: [spec.footprintFt[0] * 0.97, h, Math.max(0.25, spec.footprintFt[1] * 0.97)] as [number, number, number], y: y + h / 2 + 0.03, color, fits };
    });
  }, [filled, progress, placing, permit]);
  const edges = useMemo(() => new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), []);
  return (
    <group name="blueprint-outlines">
      {boxes.map((b) => (
        <group key={b.s.id} position={[b.s.position[0], b.y, b.s.position[2]]} rotation={[0, b.s.rotationY, 0]} scale={b.size}>
          <mesh raycast={() => {}} renderOrder={2}><boxGeometry /><meshBasicMaterial color={b.color} transparent opacity={b.fits ? 0.22 : 0.1} depthWrite={false} /></mesh>
          <lineSegments geometry={edges} raycast={() => {}}><lineBasicMaterial color={b.color} transparent opacity={0.9} /></lineSegments>
        </group>
      ))}
    </group>
  );
};

function truckItem(): PlacedInteractiveAsset {
  return { uid: TRUCK_UID, specId: `${TOWN_CAR_PREFIX}${useDowntownStore.getState().car}`, position: [TRUCK_START.x, carStance(TRUCK_START.x, TRUCK_START.z, TRUCK_START.yaw).y, TRUCK_START.z], rotationY: TRUCK_START.yaw, partStates: {}, fuelPct: 45 };
}
const pumpItem = (): PlacedInteractiveAsset => ({ uid: 'town-pump', specId: 'prop_gas_pump', position: [GAS_PUMP.x, 0, GAS_PUMP.z], rotationY: Math.PI, partStates: { Lamp_Bulb_Emissive_Top: true } });

/** Loads the lot, runs the simulation and turns what the player does into events. */
/** Is a person of radius r standing at (x, z) touching the box? */
const inBox = (b: Obb, x: number, z: number, r: number): boolean => {
  const dx = x - b.x, dz = z - b.z, c = Math.cos(b.yaw), s = Math.sin(b.yaw);
  return Math.abs(dx * c - dz * s) < b.hx + r && Math.abs(dx * s + dz * c) < b.hz + r;
};

/** Pictures for checking: a fixed camera, only through the test hook. */
const testEye: { at: number[] | null; to: number[] | null } = { at: null, to: null };
const TestEye: React.FC = () => { useFrame(({ camera }) => { if (testEye.at && testEye.to) { camera.position.set(testEye.at[0], testEye.at[1], testEye.at[2]); camera.lookAt(testEye.to[0], testEye.to[1], testEye.to[2]); camera.updateMatrixWorld(); } }); return null; };

const Director: React.FC<{ sim: DowntownSim }> = ({ sim }) => {
  const gl = useThree((s) => s.gl), tick = useRef(0), camera = useThree((s) => s.camera), scene = useThree((s) => s.scene);
  // Test hook (`?bot=1` only), like BotDriver's window.__bot in the main town.
  // Shadows are redrawn every second frame: the eye cannot tell, and it is the dearest part of a frame.
  useEffect(() => { gl.shadowMap.autoUpdate = false; return () => { gl.shadowMap.autoUpdate = true; }; }, [gl]);
  // A shadow pass marks every skeleton and instance as fresh for the NEXT frame too, so without a new frame number
  // the frame between two shadow passes would draw people one step behind their bikes and hats.
  useFrame(() => { if (++tick.current % 2 === 0) gl.shadowMap.needsUpdate = true; gl.info.render.frame++; });
  useEffect(() => {
    if (!BOT_ACTIVE) return;
    const w = window as unknown as { __downtown?: unknown };
    (window as unknown as { __motion?: unknown }).__motion = () => liveVehicleMotion;
    w.__downtown = { solids: worldSolids, music: { player: useMusicPlayerStore, radio: useRadioStore, engine: vehicleRadioEngine, sound: musicPlayerEngine, level: worldLevel, dock, donning },
      sim, game: useDowntownStore, items: useInteractiveAssetsStore, slots: HOUSE_SLOTS, cam: cameraHandoff,
      warp: (x: number, z: number, yaw: number) => useGameStore.getState().requestBuilderWarp([x, surfaceY(x, z), z], yaw, 'bot'),
      screen: (x: number, y: number, z: number) => { const v = new THREE.Vector3(x, y, z).project(camera); return [((v.x + 1) / 2) * window.innerWidth, ((1 - v.y) / 2) * window.innerHeight, v.z]; },
      eye: (at: number[] | null, to: number[] | null) => { testEye.at = at; testEye.to = to; }, hold: playerHold, stunt, fire: campfire, run: (sec: number) => { for (let i = 0; i < sec * 30; i++) stepDowntown(sim, 1 / 30, player.current); },
      light: (preset: 'day' | 'golden' | 'night') => { useTileLabStore.getState().setLightingPreset(preset); }, night: nightLevel, air, sky: (id: SkyId, now = true) => { useSkyStore.getState().setSky(id); if (now) snapAir(skyOf(id)); }, skies: useSkyStore, styleOf: (name: string) => lookFor(name).style,
      scene, gl, warm: useWarmup, feet: footLog,
      cost: () => {
        const by: Record<string, number[]> = {};
        scene.traverseVisible((o) => {
          const m = o as THREE.InstancedMesh; if (!(m as unknown as THREE.Mesh).isMesh || !m.geometry) return;
          let n = '', q: THREE.Object3D | null = o; while (q) { if (q.name) n = `${q.name.slice(0, 22)}<${n.split('<')[0]}`; q = q.parent; }
          const t = ((m.geometry.index?.count ?? m.geometry.getAttribute('position').count) / 3) * (m.isInstancedMesh ? m.count : 1); if (n === 'downtown<') n = `~${(m.userData.src as string) ?? ''}${m.isInstancedMesh ? `x${m.count}` : ''} ${(m.material as THREE.Material).name} ${Math.round(t / (m.isInstancedMesh ? m.count : 1))}`; const e = (by[n] ??= [0, 0, 0]); e[0] += t; e[1]++; if (m.castShadow) e[2] += t;
        });
        return Object.entries(by).sort((a, b) => b[1][0] + b[1][2] - a[1][0] - a[1][2]).slice(0, 45);
      },
      stats: () => ({ calls: gl.info.render.calls, tris: gl.info.render.triangles }),
    };
    (w as unknown as { __garage: unknown }).__garage = garage;
    return () => { delete w.__downtown; };
  }, [sim, gl, camera, scene]);
  const careT = useRef(0), seatSpot = useRef<SeatSpot | null>(null), seatT = useRef(0), useSpot = useRef<string | null>(null), fall = useRef({ high: false }), hit = useRef({ v: 0, wait: 0 }), tests = useRef(newDrivingLog()), told = useRef({ street: '', t: 0 });
  const keys = useRef<Record<string, boolean>>({});
  const last = useRef({ auto: null as string | null, view: '', driving: null as string | null, moved: 0, x: 0, z: 0, yaw: 0, lookT: 0, crossSide: 0, onRoad: false, drove: 0, fuel: 0, lights: false, radio: 0, cockpit: '', runT: 0, air: false, crouched: false, undoKey: false });
  const player = useRef<PlayerView>({ x: 184, z: 82, yaw: 0, vehicle: null, driving: false });

  useEffect(() => {
    if (DOWNTOWN_FRESH) { clearInteractiveRoomStorage(); useDowntownStore.getState().restart(); }
    const ia = useInteractiveAssetsStore;
    ia.setState({ items: [], undoStack: [], redoStack: [] });
    if (!DOWNTOWN_FRESH) ia.getState().hydrateSavedRoom();
    ia.setState((s) => ({ items: [truckItem(), pumpItem(), ...s.items.filter((i) => !isTownOwned(i.uid))], maintenanceEnforced: false }));
    const stop = startDowntownRules();
    const townBoxes = TOWN_PIECES.flatMap(pieceBoxes).filter((b) => b.y0 < 5.9 && b.y1 > 0.7);
    // Standing things steer walkers round them too.
    const extra = sim.repairs.things.filter((t) => t.kind !== 'sign').map(thingBox);
    const solids = () => { sim.solids = [...townBoxes, ...GARAGE_SOLIDS, ...extra, ...ia.getState().items.filter((i) => i.uid !== TRUCK_UID).flatMap(pieceBoxes).filter((b) => b.y0 < 5.9 && b.y1 > 0.7)]; };
    solids();
    let t: ReturnType<typeof setTimeout> | null = null;
    const save = () => { const s = ia.getState(); saveInteractiveRoomToStorage(s.items.filter((i) => !isTownOwned(i.uid)), s.doorPresets, s.activeDoorPresetId); };
    const off = ia.subscribe((s, p) => {
      if (s.items === p.items) return;
      solids();
      if (t) clearTimeout(t);
      t = setTimeout(save, 200);
    });
    worldSolids.current = {
      pieces: TOWN_PIECES,
      boxes: () => [...sim.cars.map((c) => ({ ...carBox(c), y1: 4.7, car: true, moving: c.v > 0.3, bonnet: BONNET })), ...sim.service.flatMap((c) => serviceBoxes(c).map((b) => ({ ...b, car: true, moving: c.v > 0.3 }))), ...COURSE_SOLIDS, ...sim.repairs.crew.map((c) => ({ x: c.x, z: c.z, yaw: c.yaw, hx: c.wide / 2, hz: c.truckLen / 2, y0: 0, y1: 8 })), ...WORKSITE_BOXES, ...WATER_SOLIDS, ...GARAGE_SOLIDS, ...HILL_SOLIDS, ...GARDEN_SOLIDS],
      high: () => ROOF_SOLIDS,
      things: () => sim.repairs.things.filter(standing).map(thingBox),
      crash: (body) => crash(sim.repairs, body, liveVehicleMotion[TRUCK_UID]?.speedFtS ?? 0, sim.t),
      steep: tooSteep,
      circles: () => [...sim.bikes.map((b) => ({ x: b.x, z: b.z, r: 1.1 })), ...WORKSITE_CIRCLES, ...crewOnFoot(sim.repairs).map((w) => ({ x: w.x, z: w.z, r: 0.75 })), ...sim.repairs.incidents.flatMap((i) => i.cones.filter((c) => c.up).map((c) => ({ x: c.x, z: c.z, r: 0.55 }))), { ...CAMPFIRE, r: 1.6 }, ...LOGS.flatMap((l) => [-1.5, 0, 1.5].map((k) => ({ x: l.x + Math.sin(l.a) * k, z: l.z + Math.cos(l.a) * k, r: 0.65 }))), ...sim.npcs.filter((n) => n.mode !== 'driving' && n.seat < 0.5).map((n) => ({ x: n.x, z: n.z, r: 0.75 }))],
    };
    resetAssetGhosts();
    downtownRuntime.sim = sim;
    const at = (id: NpcId, x: number, z: number, goal: string, stay: number, then?: () => void) => sendNpc(sim, id, { x, z }, goal, () => { sim.npcs.find((n) => n.id === id)!.dwell = stay; then?.(); });
    downtownScene.sendInspector = (arrived) => { if (!at('quill', 189, 84.5, 'your lot', 1e6, arrived)) arrived(); };
    downtownScene.sendInspectorHome = () => { sim.npcs.find((n) => n.id === 'quill')!.dwell = 6; };
    downtownScene.startParty = (guests) => {
      const spots = [[180, 84], [184, 85.5], [188, 83.5], [192, 85], [196, 83.5], [177, 86], [200, 85.5], [194, 81]];
      (['rosa', ...new Set<NpcId>([...guests, 'olive', 'finn', 'quill'])] as NpcId[]).slice(0, spots.length).forEach((id, i) => at(id, spots[i][0], spots[i][1], 'your housewarming', 90, () => { sim.npcs.find((n) => n.id === id)!.wave = 3; }));
    };
    const bye = () => { save(); flushDowntownSave(); };
    window.addEventListener('pagehide', bye);
    return () => {
      bye(); stop(); off();
      window.removeEventListener('pagehide', bye);
      worldSolids.current = null; downtownRuntime.sim = null;
      downtownScene.sendInspector = downtownScene.sendInspectorHome = downtownScene.startParty = null;
    };
  }, [sim]);

  // Talking and panels take their keys before the player controller sees them.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const d = useDowntownStore.getState(), ia = useInteractiveAssetsStore.getState();
      const eat = () => { e.preventDefault(); e.stopImmediatePropagation(); };
      if (d.talk) {
        const n = Number(e.key);
        if (e.repeat) return eat();
        const first = d.talk.reply !== null ? 1 : d.talk.beat.choices.length, q = chatsLeft(d.talk.npc, d.talk.asked)[n - first - 1];
        if (q) { d.ask(q.i); return eat(); }
        if (d.talk.reply !== null) { if (e.code === 'Escape' || e.code === 'KeyE' || e.code === 'Enter' || e.code === 'Space' || n === 1) d.closeTalk(); return eat(); }
        if (n >= 1 && n <= d.talk.beat.choices.length) d.choose(d.talk.beat.choices[n - 1].action);
        else if (e.code === 'Escape') d.closeTalk();
        else if (e.code === 'KeyE' || e.code === 'Enter') d.choose(d.talk.beat.choices[0].action);
        return eat();
      }
      if (d.shop || d.panel) {
        if (e.code === 'Escape') { d.openShop(null); d.setPanel(null); return eat(); }
        if (d.shop) return eat();
      }
      if (e.ctrlKey || e.metaKey) { if (e.code === 'KeyZ') { if (ia.undoStack.length) last.current.undoKey = true; } return; }
      keys.current[e.code] = true;
      if (e.repeat) return;
      if (e.code === 'KeyJ') { d.setPanel(d.panel === 'journal' ? null : 'journal'); return eat(); }
      if (e.code === 'KeyO') { d.setPanel(d.panel === 'bag' ? null : 'bag'); return eat(); }
      if (e.code === 'KeyU') { d.setPanel(d.panel === 'car' ? null : 'car'); return eat(); }
      if (e.code === 'KeyP' && !ia.placingSpecId) { pressHeadphones(); return eat(); }
      if ((e.code === 'Comma' || e.code === 'Period') && useMusicPlayerStore.getState().isPlaying) { const m = useMusicPlayerStore.getState(); void (e.code === 'Comma' ? m.prevTrack() : m.nextTrack()); return eat(); }
      if (e.code === 'KeyN') { d.setPanel(d.panel === 'map' ? null : 'map'); return eat(); }
      if (e.code === 'KeyT' && !ia.drivingVehicleUid && !ia.placingSpecId) { const h = playerHold; h.kind = h.kind === 'flashlight' ? null : 'flashlight'; h.act = 'carry'; h.t = h.flame = 0; if (h.kind) d.emit('torch'); return eat(); }
      if (e.code === 'KeyY' && !ia.drivingVehicleUid && !ia.placingSpecId) {
        const h = playerHold;
        if (h.kind !== 'torch' || (h.act === 'carry' && h.flame < 0.5)) { h.kind = 'torch'; h.act = 'light'; h.t = h.flame = 0; }
        else if (h.act === 'carry') { h.act = 'snuff'; h.t = 0; d.emit('flame'); }
        return eat();
      }
      if (e.code === 'KeyH' && d.ladder && !ia.drivingVehicleUid && !ia.placingSpecId && !climb.on) {
        const p = cameraHandoff.playerPos, yaw = cameraHandoff.avatarYaw, c = carried;
        if (c.place !== 'hands') { c.place = 'hands'; c.lean = null; playerHold.kind = null; d.emit('ladder'); }
        else if (d.ladder.includes('car')) c.place = 'car';
        else { c.lean = leanSpot(p.x, p.z, yaw); if (c.lean) c.place = 'leaning'; else { c.place = 'ground'; c.x = p.x + Math.sin(yaw) * 1.8; c.z = p.z + Math.cos(yaw) * 1.8; c.yaw = yaw + Math.PI / 2; } }
        useDowntownStore.setState({ ladder: null }); seatT.current = 0.25;
        return eat();
      }
      if (e.code === 'KeyF' && !ia.drivingVehicleUid) { d.fillWithCrew(); return eat(); }
      if (e.code === 'KeyR' && ia.placingSpecId) d.emit('rotate');
      if (e.code === 'KeyE' && !ia.drivingVehicleUid && !ia.vehicleTransition && !ia.placingSpecId && d.near) { d.startTalk(d.near); return eat(); }
      if (e.code === 'KeyE' && useLifeStore.getState().activity) { useLifeStore.getState().endActivity(); return eat(); }
      if (e.code === 'KeyE' && d.use && useSpot.current) {
        const u = useSpot.current;
        if (u === 'climb') { const p = cameraHandoff.playerPos, l = ladderNear(p.x, p.y, p.z); if (l) { playerHold.kind = null; if (carried.place === 'hands') { d.say('Put the ladder down first (H).'); return eat(); } startClimb(l.l, l.top, p.x, p.y, p.z, cameraHandoff.avatarYaw); d.emit('climb'); } }
        else if (u === 'trunk') { const it = ia.items.find((i) => i.uid === TRUCK_UID); if (it) { ia.setPartState(TRUCK_UID, 'Trunk_Lid_Hinge', !it.partStates.Trunk_Lid_Hinge); d.emit('trunk'); } }
        else if (u === 'fire') { const p = cameraHandoff.playerPos; if (playerHold.kind) playerHold.kind = null; tendFire(p.x, p.z); }
        else { const it = ia.items.find((i) => i.uid === u); if (it) { ia.setPartState(u, BULB, !isLit(it)); d.emit('switch'); } }
        useDowntownStore.setState({ use: null }); seatT.current = 0.3;
        return eat();
      }
      if (e.code === 'KeyE' && d.seat && seatSpot.current) {
        const s = seatSpot.current;
        useLifeStore.getState().startActivity({ actionId: `sit-${s.specId}`, label: 'Sit', status: `Sitting on the ${s.name}`, icon: '', pose: 'sit', anchor: [s.seat[0], s.rootY, s.seat[1]], yaw: s.yaw, stand: s.stand, path: s.path });
        d.emit('sit');
        return eat();
      }
    };
    const up = (e: KeyboardEvent) => { keys.current[e.code] = false; };
    const blur = () => { keys.current = {}; };
    window.addEventListener('keydown', down, true); window.addEventListener('keyup', up, true); window.addEventListener('blur', blur);
    return () => { window.removeEventListener('keydown', down, true); window.removeEventListener('keyup', up, true); window.removeEventListener('blur', blur); };
  }, []);

  // Doors, lamps and undo change the lot without placing anything: watch the store for them.
  useEffect(() => useInteractiveAssetsStore.subscribe((s, p) => {
    const emit = useDowntownStore.getState().emit;
    if (s.undoStack.length < p.undoStack.length && last.current.undoKey) { last.current.undoKey = false; emit('undo'); }
    if (s.items !== p.items && s.items.length === p.items.length) {
      const was = new Map(p.items.map((i) => [i.uid, i]));
      for (const i of s.items) {
        const o = was.get(i.uid);
        if (!o || o === i || o.partStates === i.partStates || i.uid === TRUCK_UID) continue;
        if (Object.keys(i.partStates).some((k) => i.partStates[k] !== o.partStates[k])) { emit('door'); break; }
      }
    }
  }), []);

  useFrame((_, dt) => {
    const d = useDowntownStore.getState(), ia = useInteractiveAssetsStore.getState(), L = last.current, p = cameraHandoff.playerPos;
    const truck = ia.items.find((i) => i.uid === TRUCK_UID), pv = player.current;
    pv.x = p.x; pv.z = p.z; pv.yaw = cameraHandoff.avatarYaw; pv.driving = !!ia.drivingVehicleUid || !!ia.vehicleTransition;
    pv.vehicle = truck ? ({ x: truck.position[0], z: truck.position[2], yaw: truck.rotationY, hx: townCar(d.car).size[0] / 2, hz: townCar(d.car).size[2] / 2 + 0.1, y0: 0, y1: 6 } satisfies Obb) : null;
    sim.talking = d.talk?.npc ?? null;
    stepDowntown(sim, dt, pv);

    // Movement
    const step = Math.hypot(p.x - L.x, p.z - L.z), speed = dt > 0 ? step / dt : 0;
    L.x = p.x; L.z = p.z;
    const k = keys.current, moving = k.KeyW || k.KeyA || k.KeyS || k.KeyD || k.ArrowUp || k.ArrowDown || k.ArrowLeft || k.ArrowRight;
    if (!pv.driving && step < 3) {
      if (moving && speed > 1) { L.moved += step; if (L.moved > 12 && !d.events.walk) d.emit('walk'); }
      if ((k.ShiftLeft || k.ShiftRight) && moving && speed > 5.5) { if (L.runT < 0.35) { L.runT += dt; if (L.runT >= 0.35) d.emit('run'); } } else L.runT = 0;
      const up = p.y - surfaceY(p.x, p.z);
      if (!climb.on) { const f = fall.current; if (up > 5) f.high = true; else if (up < 0.3 && f.high) { f.high = false; if (DROPS.some((q) => Math.hypot(q.x - p.x, q.pileZ - p.z) < 4.6)) { d.emit('drop'); d.say('Soft landing.'); } } }
      if (up > 0.9 && !L.air && !climb.on) { L.air = true; d.emit('jump'); } else if (up < 0.6) L.air = false;
      const g = useGameStore.getState();
      if (g.isCrouching && !L.crouched) d.emit('crouch');
      L.crouched = g.isCrouching;
      const view = g.cameraPerspective;
      if (L.view && view !== L.view) d.emit('view');
      L.view = view;
      const yaw = cameraHandoff.camYaw, dy = Math.abs(Math.atan2(Math.sin(yaw - L.yaw), Math.cos(yaw - L.yaw)));
      L.yaw = yaw;
      if (!moving && dy < 0.5) { L.lookT += dy; if (L.lookT > 1 && !d.events.look) d.emit('look'); }
      // Crossing Main Street on the zebra while the walk light is on.
      const onZebra = Math.abs(p.x - CROSSWALK.x) < CROSSWALK.halfW + 1.5;
      if (!onZebra) { L.crossSide = 0; L.onRoad = false; }
      else if (p.z < CROSSWALK.z0) { if (L.crossSide === 2) d.emit('crosswalk'); L.crossSide = 1; L.onRoad = false; }
      else if (p.z > CROSSWALK.z1) { if (L.crossSide === 1) d.emit('crosswalk'); L.crossSide = 2; L.onRoad = false; }
      // Only stepping off the kerb against the light loses the crossing; the light may change on the way over.
      else if (!L.onRoad) { L.onRoad = true; if (sim.signal.phase === 'cars' || sim.signal.phase === 'yellow') { L.crossSide = 0; d.say('Wait for the walk signal, then cross.'); } }
      // Toes over the kerb while waiting is fine: setting off from there on the walk light still counts.
      else if (!L.crossSide && sim.signal.phase === 'walk') { if (p.z - CROSSWALK.z0 < 6) L.crossSide = 1; else if (CROSSWALK.z1 - p.z < 6) L.crossSide = 2; }
    }

    // Headlights come on by themselves when you set off in the dark, and go off when you get out. L still switches them.
    if (truck && ia.drivingVehicleUid !== L.auto) {
      L.auto = ia.drivingVehicleUid;
      const lit = !!truck.partStates.Lamp_Bulb_Emissive, want = !!L.auto && nightLevel.now > 0.5;
      if (L.auto ? want && !lit : lit) { ia.setPartState(TRUCK_UID, 'Lamp_Bulb_Emissive', want); L.lights = want; }
    }

    // Crashes, tows and bills
    const R = sim.repairs, mv = liveVehicleMotion[TRUCK_UID];
    if (truck && mv && ia.drivingVehicleUid) {
      const v = Math.abs(mv.speedFtS), lost = hit.current.v - v;
      if (lost > 9 && v < 4) { const was = R.car.damage; thump(R, lost, { x: truck.position[0], z: truck.position[2] }); if (R.car.damage > was && R.car.damage < 1) d.say('Ouch. That dented the car. A hard crash will stop it. Moss can take the dents out at the garage.'); d.emit('crash'); }
      if (R.car.damage >= 1) { mv.speedFtS *= Math.max(0, 1 - dt * 4); truck.fuelPct = 0; mv.fuelPct = 0; }
      hit.current.v = Math.abs(mv.speedFtS);
      // Driving tests: only the ones the present mission still asks for are called out.
      const wheels = mv.rig?.g, curb = !!wheels && Math.max(...wheels.w) - Math.min(...wheels.w) > 0.32;
      for (const id of stepDriving(tests.current, dt, { yaw: truck.rotationY, speedFtS: mv.speedFtS, crashed: lost > 9 && v < 4, curb })) {
        const want = missionNow(d)?.steps.find((q) => q.kind === 'event' && q.event === `skill:${id}`), now = want && stepState(want, d);
        if (!now || now.have >= now.need || (id === 'smooth' && (d.events.cold_taken ?? 0) <= (d.base.cold_taken ?? 0))) continue;
        d.say(id === 'smooth' ? 'A smooth ride. Take the cooler to Mom.' : 'Passed! That test is done.'); d.emit('skills'); d.emit(`skill:${id}`);
      }
    } else { hit.current.v = 0; tests.current = newDrivingLog(); }
    if (R.news.length && (hit.current.wait -= dt) <= 0) { d.say(R.news.shift()!); hit.current.wait = 2.6; }
    if (R.bill && !R.incidents.length) { const pay = Math.min(d.coins, R.bill); R.bill = 0; if (pay) useDowntownStore.setState({ coins: d.coins - pay }); d.emit('repair'); }
    const tow = R.crew[1].trailer;
    if (truck && R.car.hooked && tow) {
      // The front wheels ride on the lift while it is towed.
      truck.position[0] = tow.x; truck.position[2] = tow.z; truck.rotationY = tow.yaw; const o = liveAssetGroups[TRUCK_UID], y = carStance(tow.x, tow.z, tow.yaw).y; truck.position[1] = y;
      if (o) { o.position.set(tow.x, y + 0.45, tow.z); o.rotation.set(-0.11, tow.yaw, 0, 'YXZ'); }
    } else if (truck && R.car.fixedAt && sim.t > R.car.fixedAt) {
      R.car.fixedAt = 0; R.car.damage = 0; const fresh = truckItem(); delete liveVehicleMotion[TRUCK_UID]; const o = liveAssetGroups[TRUCK_UID]; if (o) { o.position.set(...fresh.position); o.rotation.set(0, fresh.rotationY, 0); }
      useInteractiveAssetsStore.setState((s) => ({ items: s.items.map((i) => (i.uid === TRUCK_UID ? { ...fresh, fuelPct: 60 } : i)) })); d.say('Your car is mended and back in your space.');
    }

    // Left standing, your car rests on its own four springs, curb under one wheel or not.
    if (truck && !ia.drivingVehicleUid && !(R.car.hooked && tow) && dt > 0) {
      const o = liveAssetGroups[TRUCK_UID], m = (liveVehicleMotion[TRUCK_UID] ??= { wheelSpinRad: 0, steerAngleRad: 0, speedFtS: 0, isPeelingOut: false, terrain: 'asphalt', fuelPct: truck.fuelPct }), S = (m.rig ??= newLiveRig(d.car, truck) ?? undefined);
      if (o && S) {
        const [x, , z] = truck.position, yaw = truck.rotationY;
        if (Math.hypot(x - o.position.x, z - o.position.z) > 2) S.g.ready = false;
        const up = garage.job?.bay === 'lift' ? garage.lift : 0;
        if (up > 0) {
          // On the lift the arms hold the body and the wheels hang from their springs.
          const y = tyreY(x, z) + up * LIFT_FT, g = S.g; g.y = y; g.pitch = g.roll = g.vy = g.vp = g.vr = 0; for (let i = 0; i < 4; i++) { g.w[i] = y - Math.min(0.34, up * LIFT_FT); g.ground[i] = g.w[i] - 1; g.vw[i] = g.camber[i] = g.load[i] = g.press[i] = 0; }
        } else S.out = stepRig(S.g, S.spec, S.setup, { x, z, yaw, along: 0, side: 0, speed: 0, at: tyreY }, dt);
        truck.position[1] = S.g.y; o.position.set(x, S.g.y, z); o.rotation.set(S.g.pitch, yaw, S.g.roll, 'YXZ');
      }
    }

    // The garage: wear while driving, and whatever job is on.
    if (truck && dt > 0) {
      const care = careNow(), mt = mv, setup = mt?.rig?.setup;
      if (ia.drivingVehicleUid && mt) {
        const v = Math.abs(mt.speedFtS), mph = v / MPH; wear(care, dt, v, mt.isPeelingOut ? 1 : 0, !!mt.braking, air.rain > 0.1);
        if (setup) care.tread.forEach((q, i) => { if (setup.psi[i] > 0 && blowsOut(q, false, mph, dt, Math.random())) { setup.psi[i] = 0; garageSound('burst', 1); d.emit('blowout'); d.say(`${WHEEL_NAMES[i]} tyre burst. Slow down and drive gently to Tread & Torque Garage.`); } });
        careT.current += dt; if (careT.current > 12) { careT.current = 0; useDowntownStore.setState((s) => ({ care: { ...s.care } })); }
      }
      carHealth.pull = enginePull(care); carHealth.brake = brakePull(care); carHealth.grip = Math.min(...care.tread.map((q) => treadGrip(q, air.wet ?? 0)));
      if (setup) {
        const done = stepGarage(Math.min(dt, 0.1), care, setup);
        if (done) {
          if (mt?.rig) { mt.rig.g.ready = false; } truck.wheelSetup = setup;
          if (done.ids.includes('dents')) R.car.damage = 0;
          useDowntownStore.setState((s) => ({ care: { ...s.care } }));
          d.emit('service'); done.ids.forEach((id) => d.emit(`service:${id}`)); if (done.ids.some((id) => id.startsWith('tyre'))) d.emit('tyre');
          if (!done.ids.includes('works') && Math.min(care.oil, care.washer, care.coolant, care.brake, care.blades) > 0.9) d.emit('service:works');
          d.say('All done. Your car is ready: hop in and back out slowly.');
        }
      }
    }

    // Driving
    if (ia.drivingVehicleUid && truck?.partStates.Trunk_Lid_Hinge) ia.setPartState(TRUCK_UID, 'Trunk_Lid_Hinge', false);
    if (ia.drivingVehicleUid && truck) {
      const m = liveVehicleMotion[TRUCK_UID], v = Math.abs(m?.speedFtS ?? 0);
      L.drove += v * dt;
      const W = m?.rig?.g; if (W && Math.max(...W.w) - Math.min(...W.w) > 0.32) d.emit('curb');
      if (L.drove > 40 && L.driving === null) { L.driving = 'yes'; d.emit('drive'); }
      // Rule R3: a reminder, at most once every eight seconds.
      const here = streetAt(truck.position[0], truck.position[2]); told.current.t -= dt;
      if (here && v / MPH > SPEED_LIMITS[here] + 3 && told.current.t <= 0) { told.current.t = 8; d.say(`The limit on ${here} is ${SPEED_LIMITS[here]}. You are doing ${Math.round(v / MPH)}.`); }
      const fuel = m?.fuelPct ?? truck.fuelPct ?? 0;
      if (fuel > L.fuel + 3 && L.fuel > 0) d.emit('refuel');
      L.fuel = fuel;
      if (L.cockpit && L.cockpit !== ia.drivingCameraMode) d.emit('cockpit');
      L.cockpit = ia.drivingCameraMode;
      const on = !!truck.partStates.Lamp_Bulb_Emissive;
      if (on && !L.lights) d.emit('lights');
      L.lights = on;
      if ((truck.radioStationIndex ?? 0) !== L.radio) { L.radio = truck.radioStationIndex ?? 0; d.emit('radio'); }
    } else if (truck) {
      if (L.driving !== null || L.drove > 0) {
        // Just got out: did it end up inside a stall?
        const st = STALLS.find((s) => Math.abs(truck.position[0] - s.x) < 5.5 && Math.abs(truck.position[2] - s.z) < 2 && Math.abs(Math.sin(truck.rotationY - s.yaw)) < 0.22);
        if (st) { d.emit('park'); d.emit(`park:${st.near}`); d.say(st.player ? 'Parked at home.' : 'Nicely parked.'); }
      }
      L.driving = null; L.drove = 0; L.cockpit = ''; L.fuel = truck.fuelPct ?? 0;
    }

    // Who is close enough to talk to
    let near: NpcId | null = null, best = 6;
    if (!pv.driving && !ia.placingSpecId) {
      for (const n of sim.npcs) {
        if (n.mode === 'driving' || n.mode === 'getting_in' || n.mode === 'getting_out') continue;
        const q = Math.hypot(n.x - p.x, n.z - p.z);
        if (q < best) { best = q; near = n.id; }
      }
      // A door, lamp or truck right beside you wins over someone further off.
      if (near && best > 4.2 && (ia.hoveredPrompt ?? ia.nearbyPrompt)) near = null;
    }
    if (near !== d.near) useDowntownStore.setState({ near });
    // A seat in reach, when nobody and nothing else wants the E key.
    if ((seatT.current -= dt) <= 0) {
      seatT.current = 0.2;
      // The roof overhead is always in reach indoors, so it never takes the key from a chair.
      const prompt = ia.hoveredPrompt ?? ia.nearbyPrompt;
      const free = !pv.driving && !near && !d.talk && !ia.placingSpecId && (!prompt || !!ia.items.find((i) => i.uid === prompt.uid)?.specId.startsWith('arch_roof_')) && !useLifeStore.getState().activity;
      const pieces = free ? [...TOWN_PIECES, ...ia.items] : [];
      // One-piece lamps have no switch of their own, so E beside one works it. The fire ring comes first.
      let use: string | null = null, label: string | null = null;
      const mineCar = !pv.driving && !d.talk && !ia.placingSpecId ? ia.items.find((i) => i.uid === TRUCK_UID) : undefined, model = mineCar && townCarOf(mineCar.specId);
      const behind = !!mineCar && !!model && !!townCar(model).trunk && (() => { const dx = p.x - mineCar.position[0], dz = p.z - mineCar.position[2], s = Math.sin(mineCar.rotationY), c = Math.cos(mineCar.rotationY), back = -(dx * s + dz * c) - townCar(model).size[2] / 2; return back > -0.6 && back < 3.6 && Math.abs(dx * c - dz * s) < 3.2; })();
      const rung = free && !climb.on ? ladderNear(p.x, p.y, p.z) : null;
      if (behind && !near) { use = 'trunk'; label = mineCar!.partStates.Trunk_Lid_Hinge ? 'Close the trunk' : 'Open the trunk'; }
      else if (rung) { use = 'climb'; label = rung.top ? 'Climb down the ladder' : 'Climb the ladder'; }
      else if (free && atFire(p.x, p.z) && !campfire.taken) { use = 'fire'; label = campfire.goal ? 'Put out the campfire' : 'Light the campfire'; }
      else if (free) { let far = 4.2; for (const i of ia.items) { const l = LIGHT_ITEMS[i.specId]; if (!l || l.part) continue; const q = Math.hypot(i.position[0] - p.x, i.position[2] - p.z); if (q < far) { far = q; use = i.uid; label = `Turn the ${(getInteractiveAssetSpec(i.specId)?.name ?? 'lamp').toLowerCase()} ${isLit(i) ? 'off' : 'on'}`; } } }
      useSpot.current = use;
      // The player's ladder
      const c = carried, beside = !!pv.vehicle && inBox(pv.vehicle, p.x, p.z, 3.4), can = !pv.driving && !d.talk && !ia.placingSpecId && !climb.on;
      const word = !can ? null : c.place === 'ground' ? (Math.hypot(c.x - p.x, c.z - p.z) < 4.6 ? 'Pick up the ladder' : null) : c.place === 'car' ? (beside ? 'Take the ladder off the car' : null)
        : c.place === 'leaning' ? (c.lean && Math.hypot(c.lean.x - p.x, c.lean.z - p.z) < 3.2 && Math.abs(p.y - c.lean.y0) < 1.5 ? 'Take the ladder down' : null) : beside ? 'Put the ladder on the car' : leanSpot(p.x, p.z, cameraHandoff.avatarYaw) ? 'Lean the ladder here' : 'Lay the ladder down';
      if (word !== d.ladder) useDowntownStore.setState({ ladder: word });
      if (label !== d.use) useDowntownStore.setState({ use: label });
      seatSpot.current = free && !use ? findSeat(pieces, p.x, p.z, (x, z) => pieces.some((q) => Math.abs(q.position[0] - x) < 8 && Math.abs(q.position[2] - z) < 8 && pieceBoxes(q).some((b) => b.y0 < 5 && b.y1 > 0.7 && inBox(b, x, z, 0.6)))) : null;
      const seat = seatSpot.current?.name ?? null;
      if (seat !== d.seat) useDowntownStore.setState({ seat });
    }
    if (d.talk && Math.hypot(p.x - (sim.npcs.find((n) => n.id === d.talk!.npc)?.x ?? p.x), p.z - (sim.npcs.find((n) => n.id === d.talk!.npc)?.z ?? p.z)) > 10) d.closeTalk();

    // Look into the house from above while she is in it.
    const inHouse = insideHouse(p.x, p.z, -0.2), roofed = d.progress.roof.total > 0 && d.progress.roof.done >= d.progress.roof.total;
    for (const i of ia.items) if (i.specId === 'arch_roof_gable_cutaway') { const g = liveAssetGroups[i.uid]; if (g) g.visible = !((inHouse || roofed) && inRect({ x0: 164, x1: 204, z0: 48, z1: 80 }, i.position[0], i.position[2])); }
  });
  return null;
};

export const DowntownWorld: React.FC = () => {
  const [sim] = useState(() => createDowntownSim(7));
  const batches = useMemo(() => {
    const m = new Map<string, SolidPiece[]>();
    for (const p of TOWN_PIECES) m.set(p.specId, [...(m.get(p.specId) ?? []), p]);
    return [...m.entries()];
  }, []);
  useEffect(() => { useWorldTileStore.getState().setActive(false); }, []);
  return (
    <group name="downtown">
      <TownGround />
      <ShopShells />
      <SignalLamps />
      {batches.map(([id, list]) => <Suspense key={id} fallback={null}><PieceBatch specId={id} pieces={list} /></Suspense>)}
      <Suspense fallback={null}>
        {sim.npcs.map((n) => <NpcView key={n.id} n={n} sim={sim} />)}
      </Suspense>
      <Suspense fallback={null}>
        {sim.cars.map((c) => <CarView key={c.id} c={c} driver={sim.npcs.find((n) => n.id === c.driver)!} />)}
      </Suspense>
      <Suspense fallback={null}><TownNight sim={sim} /></Suspense>
      <Suspense fallback={null}><TownTraffic sim={sim} /></Suspense>
      <Suspense fallback={null}><TownFire /></Suspense>
      <Suspense fallback={null}><TownHeights /><TownRoofs />
      <MechanicShop car={() => useInteractiveAssetsStore.getState().items.find((i) => i.uid === TRUCK_UID) ?? null} /><TownGardens /><TownWeather /><MusicDirector /><TownCourse /></Suspense>
      <Suspense fallback={null}><TownRepairs sim={sim} carAt={() => { const t = useInteractiveAssetsStore.getState().items.find((i) => i.uid === TRUCK_UID); return t ? { x: t.position[0], y: t.position[1], z: t.position[2], yaw: t.rotationY, nose: townCar(useDowntownStore.getState().car).size[2] * 0.36 } : null; }} /></Suspense>
      <BlueprintOutlines />
      <Director sim={sim} />
      <TalkCamera sim={sim} />
      {BOT_ACTIVE && <TestEye />}
      {/* The lot's corner stakes */}
      {[[LOT.x0, LOT.z0], [LOT.x1, LOT.z0], [LOT.x0, LOT.z1], [LOT.x1, LOT.z1]].map(([x, z], i) => (
        <mesh key={i} position={[x, 1.2, z]} castShadow><boxGeometry args={[0.25, 2.4, 0.25]} /><meshStandardMaterial color="#e8793a" /></mesh>
      ))}
    </group>
  );
};
