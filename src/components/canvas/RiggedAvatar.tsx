/** Draws one person: an approved outfit body and head on the shared skeleton (rules: engine/avatarRules). */
import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { air, sheltered } from '../../engine/downtown/weather';
import { DOWNTOWN_ACTIVE } from '../../engine/downtown/flag';
import { CLIP_SECS, DON_SECS, dock, donning, mountAt } from '../../engine/carMusic';
import { useInteractiveAssetsStore } from '../../store/useInteractiveAssetsStore';
import { useMusicPlayerStore } from '../../store/useMusicPlayerStore';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import clearance from '../../data/avatarClearance.json';
import { fitHair, type HatData } from '../../engine/hatFit';
import { HairSwing, strandTexture, type BodyShape, type HairData } from '../../engine/hairSwing';
import { hatStaysOn, keepUnderRoof, SEAT_THIGH_FT, type HatSize } from '../../engine/carCabin';
import { townCar, type ApprovedVehicleId } from '../../engine/vehicleRules';
import { handOnRim, reach, reachArm, turnWorld } from '../../engine/avatarReach';
import { LIGHT_YAW, STANCES, pickStance, type Stance } from '../../engine/downtown/flashlight';
import { WHEEL_TURN } from './TownCar';
import { canHold, playerFire, playerHold, type Holder } from '../../engine/downtown/townLights';
import { HIP_FT, hipAt, stunt, touch, type Stunt, type StuntKind } from '../../engine/downtown/parkour';
import { carried } from '../../engine/downtown/heights';
import { bikeFit, type Ride } from '../../engine/downtown/bikeFit';
import { fabric, WEAVE_LOOK } from '../../engine/fabric';
import { footfall, landed, strikesFrom, type Strikes } from '../../engine/footfall';
import { FaceRig, featureMaterial, moodOf, type Feeling } from '../../engine/faceRig';
import { allowedMove, AVATAR_HEIGHT_FT, bodyKey, DEFAULT_LOOK, EARRINGS, FIXED_HATS, GLASSES, HAIRSTYLES, HATS, HEADS, hatWeave, JEWELRY, MOVES, OUTFITS, SHADES, takesPattern, wornEarrings, wornJewelry, type AvatarLook, type HatId, type Move, trouserColor } from '../../engine/avatarRules';

export interface AvatarAnimState {
  isMoving: boolean; isRunning?: boolean; isJumping?: boolean; isCrouching: boolean; swing: number;
  pose?: string; seated?: boolean; steerAngle?: number; interactSeq?: number; gesture?: string | null; talking?: boolean;
  /** Riding a bike, carrying a light, or kneeling to light a fire (seconds since kneeling). */
  /** Where they are looking, from the way they face (radians, + left and down). */ gaze?: { yaw: number; pitch: number };
  ride?: Ride; hold?: Holder; fireT?: number;
  /** Sweeping with a broom (running phase). */
  sweep?: number;
  /** Both hands at something above the head (running clock, s). */
  overhead?: number;
  /** Both hands at a job in front of them: spots in the person's own feet. `carry` keeps them there while walking. */
  task?: { l: [number, number, number]; r: [number, number, number]; carry?: boolean };
  /** On a ladder: how far up in feet, so hands and feet land on the rungs. */
  climb?: { up: number; rung: number; /** Highest thing to hold, above the foot. */ top: number; /** Lean of the ladder (run over rise). */ slope: number };
}
const CLEAR = clearance as unknown as Record<string, Record<string, { room: number }>>;
const HAT_TRIM: Partial<Record<string, string>> = { sunhat: '#7a4a2c', headband: '#3f6b8f', bandana: '#fff3e2', crown: '#b03048', headphones: '#8d97a5', boater: '#22305c', westernhat: '#3a2416', tophat: '#7d1f2d', catears: '#d77f9e', earmuffs: '#c9ced6', partyhat: '#d9b43c', hairclips: '#c22f4a' };
/** Clips only the player's stunts use (engine/downtown/parkour). */
const EXTRA = { roll: 'Roll', stumble: 'Hit_Chest', land: 'Jump_Land' } as const;
type Track = Move | keyof typeof EXTRA;
const CLIPS = '/packs/animations/UAL1_Standard.glb';
/** Ground speed (ft/s at our height) each clip was made for, so feet stay planted. */
const CLIP_SPEED: Partial<Record<Move, number>> = { walk: 2.95, run: 13, crouch_walk: 2 };
const WORK = new Set(['hammer', 'roll', 'hang', 'trowel', 'prime', 'fold', 'cook', 'wash', 'work', 'pet', 'shower']);

/** Tints skin, hair and clothes through the mask texture, keeping each texel's own light and dark. */
function tinted(src: THREE.MeshStandardMaterial, look: AvatarLook, body = false): THREE.MeshStandardMaterial {
  const m = src.clone(), mask = src.emissiveMap;
  m.emissiveMap = null;
  m.emissive.set(0);
  m.side = THREE.DoubleSide;
  m.envMapIntensity = 0.6;
  if (!mask) return m;
  mask.colorSpace = THREE.NoColorSpace;
  const u = {
    uMask: { value: mask }, uSkin: { value: new THREE.Color(look.skin) }, uHair: { value: new THREE.Color(look.hair) },
    uCloth: { value: new THREE.Color(look.cloth ?? '#ffffff') }, uDye: { value: look.cloth ? 1 : 0 }, uLegs: { value: new THREE.Color(trouserColor(look) ?? '#ffffff') }, uLegDye: { value: body && trouserColor(look) ? 1 : 0 }, uBody: { value: body ? 1 : 0 },
  };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uMask; uniform vec3 uSkin, uHair, uCloth, uLegs; uniform float uDye, uLegDye, uBody;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        {
          vec3 k = texture2D(uMask, vMapUv).rgb, c = diffuseColor.rgb;
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          vec3 skin = c * (uSkin / vec3(0.921, 0.610, 0.468));
          vec3 hair = uHair * (0.62 + 9.0 * l);
          vec3 cloth = uCloth * clamp(0.45 + 1.1 * sqrt(l), 0.0, 1.35);
          c = mix(c, skin, k.r); c = mix(c, hair, k.g * (1.0 - uBody)); float lg = k.g * uBody, keep = smoothstep(0.95, 0.4, l);
          c = mix(c, cloth, k.b * uDye * (1.0 - lg) * keep); c = mix(c, uLegs * clamp(0.45 + 1.1 * sqrt(l), 0.0, 1.35), lg * uLegDye);
          diffuseColor.rgb = c;
        }`);
  };
  m.customProgramCacheKey = () => 'hearth-avatar-v2';
  return m;
}

/** Heads carry three weights (chest, neck, head); three.js wants them as skin attributes. Built once per model. */
const bent = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
function bendable(src: THREE.BufferGeometry): THREE.BufferGeometry {
  const hit = bent.get(src);
  if (hit) return hit;
  const g = src.clone(), b = src.getAttribute('_bend'), si = new Uint8Array(b.count * 4), sw = new Float32Array(b.count * 4);
  for (let i = 0; i < b.count; i++) for (let j = 0; j < 3; j++) { si[i * 4 + j] = j; sw[i * 4 + j] = b.getComponent(i, j); }
  g.deleteAttribute('_bend');
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  bent.set(src, g);
  return g;
}
/** Part one is the chosen colour and weave, part two the trim. */
function hatMaterial(look: AvatarLook, id: HatId, data: HatData, part: number): THREE.Material {
  const fixed = FIXED_HATS.includes(id), color = fixed ? data.color : look.hatColor ?? data.color, trim = (fixed ? null : look.hatTrim) ?? HAT_TRIM[id] ?? '#ffffff';
  const w = part === 0 ? hatWeave(id) : id === 'crown' ? 'plastic' : id === 'headphones' || id === 'earmuffs' ? 'metal' : 'cotton', f = WEAVE_LOOK[w];
  const t = fabric(w, part === 0 ? color : trim, look.hatTrim ?? HAT_TRIM[id] ?? '#efe6d4', part === 0 && takesPattern(id) ? look.hatPattern : 'plain');
  return new THREE.MeshStandardMaterial({ map: t.map, bumpMap: t.bump, bumpScale: f.bump, vertexColors: true, roughness: f.rough, metalness: f.metal, side: THREE.DoubleSide, envMapIntensity: 0.8 });
}
const extrasOf = <T,>(g: object): T => (g as { parser: { json: { extras: T } } }).parser.json.extras;
/** Each hairstyle under each hat, worked out once. */
const hairGeo = new Map<string, { geo: THREE.BufferGeometry; data: HairData }>();
function hairUnder(key: string, src: THREE.BufferGeometry, data: HairData, hat: HatData | null): { geo: THREE.BufferGeometry; data: HairData } {
  const hit = hairGeo.get(key);
  if (hit) return hit;
  const g = src.clone();
  let chains = data.chains;
  if (hat) {
    const col = src.getAttribute('color'), tag = new Uint8Array(col.count);
    for (let i = 0; i < col.count; i++) tag[i] = 255 - Math.round(col.getW(i) * 255);
    const f = fitHair({ position: Float32Array.from(src.getAttribute('position').array), index: src.index!.array, tag, chains: data.chains }, hat);
    g.setAttribute('position', new THREE.BufferAttribute(f.position, 3));
    g.setIndex(new THREE.BufferAttribute(f.index, 1));
    chains = f.chains;
  }
  g.setAttribute('skinIndex', src.getAttribute('_ji'));
  g.setAttribute('skinWeight', src.getAttribute('_jw'));
  g.deleteAttribute('_ji');
  g.deleteAttribute('_jw');
  const out = { geo: g, data: { ...data, chains } };
  hairGeo.set(key, out);
  return out;
}
/** Everything on the head. Out of the way when you look out through their eyes. */
const HEAD_PARTS = ['Face', 'Features', 'Hair', 'Hat', 'Glasses', 'Earrings', 'Jewelry'];
const grip = new THREE.Vector3(), down = new THREE.Vector3(), ax = new THREE.Vector3(), side = new THREE.Vector3(), upv = new THREE.Vector3(), upv2 = new THREE.Vector3();
const qA = new THREE.Quaternion(), qB = new THREE.Quaternion(), qC = new THREE.Quaternion(), vA = new THREE.Vector3(), vB = new THREE.Vector3(), rad = THREE.MathUtils.degToRad;
interface Joint { bone: THREE.Object3D; base: THREE.Quaternion; set: boolean }
/** Turns a joint about an axis given in the space of `frame` (a world rotation). The clip's own pose is kept and handed back next frame. */
function turn(j: Joint, frame: THREE.Quaternion, x: number, y: number, z: number, angle: number) {
  if (Math.abs(angle) < 1e-4) return;
  if (!j.set) { j.base.copy(j.bone.quaternion); j.set = true; }
  vA.set(x, y, z).applyQuaternion(frame).applyQuaternion(j.bone.parent!.getWorldQuaternion(qB).invert());
  j.bone.quaternion.premultiply(qB.setFromAxisAngle(vA, angle));
}
/** Head and neck, chin skirt to crown, on a finished person. */
const HEAD_FT = 1.445;
/** Seated: hips behind the middle of the seat, wrists behind the wheel rim, ankles above the cabin floor (feet). */
/** The clip a stunt starts from; the rest of the pose is shaped on top. */
const STUNT_BASE: Record<StuntKind, Move> = { vault: 'jump', slide_over: 'sit', slide_under: 'sit', fence: 'stand', bars: 'stand', ledge: 'stand', squeeze: 'stand', land: 'crouch', roll: 'crouch', hero: 'crouch', stumble: 'stand', fall: 'sit' };
/** Where in its clip a one-shot is. */
function stuntTime(a: Stunt, len: number): number {
  const k = Math.min(1, a.t / a.T);
  if (a.kind === 'land') return len * (0.1 + 0.6 * k);
  return len * 0.98 * k;
}
const SEAT_HIP_Z = -0.15, WRIST_BACK = 0.2, FLOOR_BELOW_SEAT = -0.12, FOOT_AHEAD = 1.75;
const JOINTS = ['pelvis', 'thigh_l', 'thigh_r', 'spine_01', 'spine_03', 'upperarm_l', 'upperarm_r', 'neck_01', 'Head', 'lowerarm_l', 'lowerarm_r', 'hand_l', 'hand_r', 'calf_l', 'calf_r', 'foot_l', 'foot_r', 'clavicle_l', 'clavicle_r'] as const;
/** The sway each body adds on top of the shared clip, in degrees: hips, shoulders, legs drawn in, elbows out. */
const MANNER = {
  boy: { stand: [0, 0, 4, 1], walk: [0.8, 2.6, 0, 2], run: [0.8, 2, 0, 1] },
  girl: { stand: [0, 0, 7.5, -1], walk: [4, 1, 0.4, -1], run: [2.6, 0.8, 0.4, 0] },
} as const;
const mannerFor = (m: Move): 'stand' | 'walk' | 'run' | null => (m === 'walk' || m === 'run' ? m : m === 'stand' || m === 'talk' || m === 'interact' ? 'stand' : null);

function firstMesh(o: THREE.Object3D): THREE.Mesh {
  let m: THREE.Mesh | null = null;
  o.traverse((x) => { if (!m && (x as THREE.Mesh).isMesh) m = x as THREE.Mesh; });
  return m!;
}

/** Turning tracks for our bones, plus the hip height; fingers and bone lengths stay the body's own. */
const clipCache = new Map<string, THREE.AnimationClip>();
function clipFor(all: THREE.AnimationClip[], name: string, bones: Set<string>): THREE.AnimationClip | null {
  const hit = clipCache.get(name);
  if (hit) return hit;
  const c = all.find((x) => x.name === name);
  if (!c) return null;
  const out = new THREE.AnimationClip(name, c.duration, c.tracks.filter((t) => {
    const [bone, prop] = t.name.split('.');
    return bones.has(bone) && (prop === 'quaternion' || (prop === 'position' && bone === 'pelvis'));
  }));
  clipCache.set(name, out);
  return out;
}

export function moveFor(st: AvatarAnimState | undefined, interacting: boolean): Move {
  if (!st) return 'stand';
  const pose = st.pose ?? 'stand';
  if (st.steerAngle !== undefined && st.seated) return 'drive';
  if (st.ride) return 'sit';
  if (st.climb) return 'stand';
  if (st.fireT !== undefined) return 'work';
  if (st.seated || pose === 'sit' || pose === 'floorsit' || pose === 'read') return 'sit';
  if (WORK.has(pose)) return 'work';
  if (st.hold?.act === 'snuff' && st.hold.kind === 'torch' && st.hold.t < 1.9) return 'crouch';
  if (st.isJumping) return 'jump';
  if (st.isCrouching) return st.isMoving ? 'crouch_walk' : 'crouch';
  if (st.isMoving) return st.isRunning ? 'run' : 'walk';
  if (interacting || st.gesture || st.swing > 0.05) return 'interact';
  return st.talking ? 'talk' : 'stand';
}

export const RiggedAvatar: React.FC<{ look: AvatarLook; animStateRef?: React.MutableRefObject<AvatarAnimState>; move?: Move | null; feeling?: Feeling; voiceKey?: string; car?: ApprovedVehicleId | null }> = ({ look: chosen, animStateRef, move, feeling, voiceKey, car = null }) => {
  // In a car, a hat that is too big for it comes off and rides on the passenger seat.
  const rider = useGLTF(`/models/avatars/hat_${chosen.hat ?? HATS[0].id}.glb`), face = useGLTF(`/models/avatars/head_${chosen.head}.glb`);
  const stowed = useMemo(() => !!car && !!chosen.hat && !hatStaysOn(hatSize(rider.scene, face.scene)), [car, chosen.hat, rider.scene, face.scene]);
  // Headphones take the place of a hat while they are on.
  const phones = useMusicPlayerStore((s) => s.headphonesOn) && voiceKey === 'player';
  const look = useMemo<AvatarLook>(() => (phones ? { ...chosen, hat: 'headphones' } : stowed ? { ...chosen, hat: null } : chosen), [chosen, stowed, phones]);
  const earId = wornEarrings(look), gemId = wornJewelry(look);
  const glassFile = useGLTF(`/models/avatars/glasses_${look.glasses ?? GLASSES[0].id}_${look.head}.glb`), earFile = useGLTF(`/models/avatars/earrings_${earId ?? EARRINGS[0].id}_${look.head}.glb`), gemFile = useGLTF(`/models/avatars/jewelry_${gemId ?? JEWELRY[0].id}_${look.head}.glb`);
  const body = useGLTF(`/models/avatars/body_${bodyKey(look)}.glb`), head = useGLTF(`/models/avatars/head_${look.head}.glb`), hair = useGLTF(`/models/avatars/hair_${look.style}.glb`), hatFile = useGLTF(`/models/avatars/hat_${look.hat ?? HATS[0].id}.glb`), hat = look.hat ? hatFile : null, ual = useGLTF(CLIPS);
  const built = useMemo(() => {
    const scene = SkeletonUtils.clone(body.scene), bones = new Set<string>();
    scene.updateMatrixWorld(true);
    let top = 0;
    scene.traverse((o) => {
      if ((o as THREE.Bone).isBone) bones.add(o.name);
      const m = o as THREE.SkinnedMesh;
      if (!m.isSkinnedMesh) return;
      m.material = tinted(m.material as THREE.MeshStandardMaterial, look, true);
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
    });
    const hb = scene.getObjectByName('Head') as THREE.Bone, neck = new THREE.Vector3();
    hb.getWorldPosition(neck);
    // Head and neck are one piece, stored about the Head joint: the bottom follows the chest, the top the head.
    const bones3 = ['spine_03', 'neck_01', 'Head'].map((n) => scene.getObjectByName(n) as THREE.Bone);
    const seat = new THREE.Matrix4().makeTranslation(neck.x, neck.y, neck.z);
    const skel = new THREE.Skeleton(bones3, bones3.map((b) => b.matrixWorld.clone().invert().multiply(seat)));
    const wear = (src: THREE.Mesh, name: string, mat: THREE.Material) => {
      const m = new THREE.SkinnedMesh(bendable(src.geometry), mat);
      m.name = name;
      m.frustumCulled = false;
      m.castShadow = m.receiveShadow = true;
      scene.add(m);
      m.bind(skel, new THREE.Matrix4());
      return m;
    };
    const skin = head.scene.getObjectByName('Skin') as THREE.Mesh, fm = wear(skin, 'Face', tinted(skin.material as THREE.MeshStandardMaterial, look));
    const features = featureMaterial({ female: look.head === 'girl', eyes: look.eyes, brows: look.hair, skin: look.skin }), ft = wear(head.scene.getObjectByName('Features') as THREE.Mesh, 'Features', features);
    ft.castShadow = false;
    ft.renderOrder = 1;
    const face = new FaceRig(features, [fm, ft]);
    fm.geometry.computeBoundingBox();
    top = fm.geometry.boundingBox!.max.y;
    const headIn = bones3[2].matrixWorld.clone().invert().multiply(seat);
    const hatData = hat ? extrasOf<HatData>(hat) : null, worn = hairUnder(`${look.style}|${hat ? look.hat : ''}`, firstMesh(hair.scene).geometry, extrasOf<HairData>(hair), hatData);
    const swing = new HairSwing(scene, bones3[2], headIn, worn.data, extrasOf<BodyShape>(body), { bone: bones3[0], upright: bones3[0].getWorldQuaternion(new THREE.Quaternion()).invert() }, { at: new THREE.Vector3(0, top * 0.41, -top * 0.02), r: top * 0.47 });
    const strand = strandTexture(), hm = new THREE.SkinnedMesh(worn.geo, new THREE.MeshStandardMaterial({ color: new THREE.Color(look.hair).multiplyScalar(1.35), vertexColors: true, map: strand, bumpMap: strand, bumpScale: 1.4, roughness: 0.46, side: THREE.DoubleSide, envMapIntensity: 0.8 }));
    hm.name = 'Hair';
    hm.frustumCulled = false;
    hm.castShadow = hm.receiveShadow = true;
    scene.add(hm);
    hm.bind(new THREE.Skeleton([bones3[2], ...swing.bones], [headIn, ...swing.inverses]), new THREE.Matrix4());
    /** Rigid pieces on the head. */
    const onHead = (src: THREE.Object3D, name: string, mat: (part: number) => THREE.Material) => {
      const g = new THREE.Group();
      let i = 0;
      src.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const h = new THREE.Mesh(m.geometry, mat(i++)), glass = (h.material as THREE.Material).transparent;
        h.castShadow = !glass; h.receiveShadow = !glass; h.renderOrder = glass ? 2 : 0;
        g.add(h);
      });
      g.name = name;
      headIn.decompose(g.position, g.quaternion, g.scale);
      bones3[2].add(g);
    };
    if (hat && hatData) onHead(hat.scene, 'Hat', (part) => hatMaterial(look, look.hat!, hatData, part));
    const metal = () => new THREE.MeshStandardMaterial({ color: look.metal, roughness: 0.25, metalness: 0.55, side: THREE.DoubleSide }), gem = () => new THREE.MeshStandardMaterial({ color: look.gem, emissive: look.gem, emissiveIntensity: 0.18, roughness: 0.08, side: THREE.DoubleSide });
    if (look.glasses) onHead(glassFile.scene, 'Glasses', (part) => (part === 0 ? new THREE.MeshStandardMaterial({ color: look.frame, roughness: 0.35, metalness: 0.1, side: THREE.DoubleSide })
      : new THREE.MeshStandardMaterial({ color: look.shade === 'clear' ? '#dfeef5' : look.lens, roughness: 0.06, transparent: true, depthWrite: false, opacity: SHADES.find((x) => x.id === look.shade)!.opacity, side: THREE.DoubleSide })));
    if (earId) onHead(earFile.scene, 'Earrings', (part) => (part === 0 ? metal() : gem()));
    if (gemId) onHead(gemFile.scene, 'Jewelry', (part) => (part === 0 ? metal() : gem()));
    // In a car, everything on the head stays under the roof.
    const cab = { inv: new THREE.Matrix4(), fwd: new THREE.Matrix4() };
    if (car) for (const n of ['Hair', 'Hat', 'Face', 'Features']) scene.getObjectByName(n)?.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) keepUnderRoof(m.material as THREE.Material, car, cab.inv, cab.fwd); });
    const joints = Object.fromEntries(JOINTS.map((n) => [n, { bone: scene.getObjectByName(n)!, base: new THREE.Quaternion(), set: false }])) as Record<(typeof JOINTS)[number], Joint>;
    const rest = Object.fromEntries((['upperarm_l', 'upperarm_r', 'hand_l', 'hand_r', 'lowerarm_l', 'lowerarm_r'] as const).map((n) => [n, scene.getObjectByName(n)!.quaternion.clone()])) as Record<string, THREE.Quaternion>;
    const upright = bones3[0].getWorldQuaternion(new THREE.Quaternion()).invert(), feet = [scene.getObjectByName('foot_l')!, scene.getObjectByName('foot_r')!], ballOf = [scene.getObjectByName('ball_l')!, scene.getObjectByName('ball_r')!];
    const mixer = new THREE.AnimationMixer(scene), actions = {} as Record<Track, THREE.AnimationAction>;
    (Object.keys(MOVES) as Move[]).forEach((mv) => { const c = clipFor(ual.animations, MOVES[mv], bones); if (c) actions[mv] = mixer.clipAction(c); });
    (Object.keys(EXTRA) as (keyof typeof EXTRA)[]).forEach((mv) => { const c = clipFor(ual.animations, EXTRA[mv], bones); if (c) actions[mv] = mixer.clipAction(c); });
    // Everyone is the same height standing up straight, whatever pose their outfit was sculpted in.
    actions.stand?.play();
    mixer.update(0);
    scene.updateMatrixWorld(true);
    // Standing, palms face the legs: remember which way that is for each hand, to turn palms onto a steering wheel.
    const palm = [1, -1].map((q) => new THREE.Vector3(-q, 0, 0).applyQuaternion(scene.getObjectByName(q > 0 ? 'hand_l' : 'hand_r')!.getWorldQuaternion(new THREE.Quaternion()).invert()));
    // Measured from the soles of the shoes, which each clip puts at its own height (measured when the body is built).
    const low = extrasOf<{ low?: Record<string, number> }>(body).low ?? {}, under = low[MOVES.stand] ?? 0;
    const k = AVATAR_HEIGHT_FT / (bones3[2].getWorldPosition(new THREE.Vector3()).y + top - under);
    // Which way the fingers point, in each hand's own space, and how high the hips stand.
    const holds = extrasOf<{ hold?: Record<'l' | 'r', [number, number, number][]> }>(body).hold, hold = (['l', 'r'] as const).map((t) => new THREE.Vector3(...(holds?.[t][0] ?? [0, 0.097, 0.022])));
    const finger = ['l', 'r'].map((t) => { const h = scene.getObjectByName(`hand_${t}`)!, f = scene.getObjectByName(`lowerarm_${t}`)!; return h.getWorldPosition(new THREE.Vector3()).sub(f.getWorldPosition(new THREE.Vector3())).normalize().applyQuaternion(h.getWorldQuaternion(new THREE.Quaternion()).invert()); });
    const stands = (scene.getObjectByName('pelvis')!.getWorldPosition(new THREE.Vector3()).y - under) * k;
    // Soles, as points on the foot and toe joints: where each touches the floor when standing.
    const flat = under, sole = ['l', 'r'].map((t) => { const f = scene.getObjectByName(`foot_${t}`)!, b = scene.getObjectByName(`ball_${t}`)!, a = f.getWorldPosition(new THREE.Vector3()), q = b.getWorldPosition(new THREE.Vector3()), on = q.clone().sub(a).setY(0).normalize(), len = Math.hypot(q.x - a.x, q.z - a.z);
      return [[f, f.worldToLocal(a.clone().addScaledVector(on, -len * 0.55).setY(flat))], [b, b.worldToLocal(q.clone().addScaledVector(on, len * 0.35).setY(flat))]] as [THREE.Object3D, THREE.Vector3][]; });
    const strides: Partial<Record<Track, Strikes>> = {};
    if (voiceKey === 'player') for (const n of ['walk', 'run', 'crouch_walk'] as const) {
      const a = actions[n]; if (!a) continue;
      mixer.stopAllAction(); a.reset().play(); a.timeScale = 0;
      const L: number[] = [], R: number[] = [], N = 48;
      for (let i = 0; i < N; i++) { a.time = (i / N) * a.getClip().duration; mixer.update(0); scene.updateMatrixWorld(true); sole.forEach((pts, j) => (j ? R : L).push(Math.min(...pts.map(([o, v]) => vA.copy(v).applyMatrix4(o.matrixWorld).y)))); }
      strides[n] = strikesFrom(L, R); a.timeScale = 1;
    }
    mixer.stopAllAction();
    scene.scale.setScalar(k);
    return { inside: false, sole, strides, stepAt: {} as Partial<Record<Track, number>>, stepped: null as 'l' | 'r' | null, gaze: [0, 0], blow: [0, 0], scene, low, cab, palm, finger, hold, rest, light: { stance: 'low' as Stance, at: new THREE.Vector3(...STANCES.low.at), elbow: new THREE.Vector3(...STANCES.low.elbow), over: 0, yaw: 0, pitch: -0.3, w: 0 }, stands, hands: (scene.getObjectByName('Body') ?? null) as THREE.SkinnedMesh | null, mix: {} as Partial<Record<Track, number>>, phase: 0, push: 0, was: 0, clock: 0, gripW: 0, mixer, actions, k, joints, upright, feet, ballOf, face, swing, room: 0, manner: [0, 0, 0, 0], lean: 0, pelvis: scene.getObjectByName('pelvis')! };
  }, [body.scene, head.scene, hair, hat, body, ual.animations, look, glassFile.scene, earFile.scene, gemFile.scene, earId, gemId, car]);
  useEffect(() => () => {
    built.mixer.stopAllAction();
    built.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) ((o as THREE.Mesh).material as THREE.Material).dispose(); });
  }, [built]);

  const seatHat = useMemo(() => {
    if (!stowed || !car) return null;
    const g = new THREE.Group(), data = extrasOf<HatData>(rider), b = new THREE.Box3();
    let i = 0;
    rider.scene.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; const h = new THREE.Mesh(m.geometry, hatMaterial(chosen, chosen.hat!, data, i++)); h.castShadow = h.receiveShadow = true; g.add(h); });
    b.setFromObject(g);
    g.scale.setScalar(built.k);
    // Middle of the passenger cushion, resting on it.
    g.position.set(-2 * townCar(car).driver[0] - ((b.min.x + b.max.x) / 2) * built.k, SEAT_THIGH_FT + 0.03 - b.min.y * built.k, 0.3 - ((b.min.z + b.max.z) / 2) * built.k);
    g.name = 'SeatHat';
    return g;
  }, [stowed, car, rider, chosen, built.k]);
  const root = useRef<THREE.Group>(null);
  const cur = useRef<{ move: Move | null; was: Move | null; seq: number; busy: number; at: THREE.Vector3; speed: number; seen: boolean; tick: number; of: unknown; owed: number }>({ tick: Math.floor(Math.random() * 4), owed: 0, move: null, was: null, seq: 0, busy: 0, at: new THREE.Vector3(), speed: 0, seen: false, of: null });
  const now = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }, rawDt) => {
    const g = root.current, s = cur.current, st = animStateRef?.current;
    if (!g) return;
    const fresh = s.of !== built;
    // Out of sight and too far off to throw a shadow into view, a person is not drawn; the far ones are posed every second or fourth frame.
    s.owed += rawDt; s.tick++;
    if (voiceKey !== 'player' && voiceKey !== 'menu' && !move && !fresh) {
      g.getWorldPosition(now); const d = camera.position.distanceTo(now);
      ball.center.copy(now); ball.center.y += 3; ball.radius = 6.5; sight.setFromProjectionMatrix(eyeM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      const seen = sight.intersectsSphere(ball); built.scene.visible = seen || d < 45;
      if (!built.scene.visible || (s.tick % (!seen || d > 120 ? 4 : d > 55 ? 2 : 1))) return;
    }
    const span = s.owed, dt = Math.min(span, 0.12); s.owed = 0;
    if (fresh) { s.of = built; s.move = null; s.was = null; }
    // Ground speed, measured, so steps match the distance covered.
    g.getWorldPosition(now);
    const v = s.seen && dt > 0 ? Math.min(30, Math.hypot(now.x - s.at.x, now.z - s.at.z) / span) : 0;
    s.seen = true; s.at.copy(now); s.speed += (v - s.speed) * Math.min(1, dt * 10);
    if (st && (st.interactSeq ?? 0) !== s.seq) { s.seq = st.interactSeq ?? 0; s.busy = 1.1; }
    s.busy = Math.max(0, s.busy - dt);
    const act = voiceKey === 'player' && !move ? stunt.on : null;
    const want: Move = act ? STUNT_BASE[act.kind] : allowedMove(look.outfit, move ?? (voiceKey === 'player' && playerHold.kind === 'torch' && playerHold.act === 'snuff' && playerHold.t < 1.9 && !st?.isMoving ? 'crouch' : moveFor(st, s.busy > 0)));
    if (want !== s.move) { s.was = s.move; s.move = want; }
    // Every clip eases toward its share. Walking and running are one stride that lengthens with speed, feet in step.
    const track: Track = act && act.kind in EXTRA ? (act.kind as Track) : want, going = track === 'walk' || track === 'run', runs = going ? (move ? Number(track === 'run') : THREE.MathUtils.smoothstep(s.speed, 5.4, 10.5)) : 0;
    const fade = fresh || !s.was ? 0 : act ? 0.12 : want === 'work' || s.was === 'work' ? 0.55 : want === 'crouch' || s.was === 'crouch' ? 0.35 : 0.22;
    built.phase = (built.phase + (dt * (move ? (track === 'run' ? 1 / 0.93 : 1 / 1.33) : THREE.MathUtils.clamp(s.speed / THREE.MathUtils.lerp(4.1, 11.4, runs), 0.35, 1.6)))) % 1;
    let sum = 0;
    for (const n of Object.keys(built.actions) as Track[]) {
      const goal = going && (n === 'walk' || n === 'run') ? (n === 'run' ? runs : 1 - runs) : n === track ? 1 : 0, was = built.mix[n] ?? 0;
      const now = fade === 0 ? goal : was + THREE.MathUtils.clamp(goal - was, -dt / fade, dt / fade);
      if (now > 0 && was === 0) built.actions[n].reset().play();
      if (now === 0 && was > 0) built.actions[n].stop();
      built.mix[n] = now; sum += now;
    }
    for (const n of Object.keys(built.actions) as Track[]) {
      const w = built.mix[n] ?? 0, a = built.actions[n];
      if (!w) continue;
      a.enabled = true; a.setEffectiveWeight(w / sum);
      if (n === 'walk' || n === 'run') { a.time = built.phase * a.getClip().duration; a.timeScale = 0; }
      else if (act && n === act.kind) { a.time = stuntTime(act, a.getClip().duration); a.timeScale = 0; }
      else a.timeScale = CLIP_SPEED[n as Move] && !move ? THREE.MathUtils.clamp(s.speed / CLIP_SPEED[n as Move]!, 0.7, 1.9) : n === 'interact' ? 1.5 : 1;
    }
    // The mixer only rewrites a bone when its value changes, so hand it back its own pose first.
    for (const n of JOINTS) { const j = built.joints[n]; if (j.set) { j.bone.quaternion.copy(j.base); j.set = false; } }
    built.mixer.update(dt);
    // A shoe lands: say so on this very frame, from the motion being drawn.
    if (voiceKey === 'player' && !move) {
      const lead: Track | null = act ? null : track === 'crouch_walk' ? 'crouch_walk' : going ? (runs > 0.5 ? 'run' : 'walk') : null, hits = lead && built.strides[lead];
      if (lead && hits) {
        const a = built.actions[lead], at = a.time / a.getClip().duration, was = built.stepAt[lead], foot = was === undefined || s.speed < 0.8 ? null : landed(was, at, hits);
        built.stepAt = { [lead]: at };
        if (foot && foot !== built.stepped) { built.stepped = foot; const y = built.sole.map((pts) => Math.min(...pts.map(([o, v]) => { o.updateWorldMatrix(true, false); return vA.copy(v).applyMatrix4(o.matrixWorld).y; })) - now.y); footfall(foot, y[0], y[1]); }
      } else { built.stepAt = {}; built.stepped = null; }
    }
    const room = CLEAR[bodyKey(look)][want]?.room ?? 10;
    built.room = fresh ? room : built.room + (room - built.room) * Math.min(1, dt * 10);
    // How this body carries itself: hips rise over the standing leg, legs and elbows sit closer or wider.
    const J = built.joints, kind = mannerFor(want), way = kind ? MANNER[look.head][kind] : null, ease = fresh ? 1 : Math.min(1, dt * 8);
    for (let i = 0; i < 4; i++) built.manner[i] += ((way?.[i] ?? 0) - built.manner[i]) * ease;
    // Standing easy, the feet come in under the hips.
    const [hips, shoulders, legs0, elbows] = built.manner, legs = legs0 + 7 * (built.mix.stand ?? 0), whole = g.getWorldQuaternion(qC);
    const step = built.feet[1].getWorldPosition(vA).y - built.feet[0].getWorldPosition(vB).y;
    built.lean += (THREE.MathUtils.clamp(step / 0.45, -1, 1) - built.lean) * Math.min(1, dt * 14);
    const tip = rad(hips) * built.lean;
    // Drivers lean a little toward the wheel.
    if (want === 'drive' && !move) turn(J.spine_01, whole, 1, 0, 0, rad(9));
    turn(J.pelvis, whole, 0, 0, 1, tip);
    turn(J.spine_01, whole, 0, 0, 1, -tip * 1.25);
    turn(J.thigh_l, whole, 0, 0, 1, -tip - rad(legs));
    turn(J.thigh_r, whole, 0, 0, 1, -tip + rad(legs));
    turn(J.foot_l, whole, 0, 0, 1, rad(legs)); turn(J.foot_r, whole, 0, 0, 1, -rad(legs)); // soles stay flat
    turn(J.spine_03, whole, 0, 0, 1, -rad(shoulders) * built.lean);
    // Elbows go out by the measured amount for this outfit and move, so sleeves never sink into the coat.
    const chestQ = J.spine_03.bone.getWorldQuaternion(qA).multiply(built.upright), out = Math.max(built.room, built.room + elbows);
    turn(J.upperarm_l, chestQ, 0, 0, 1, rad(out));
    turn(J.upperarm_r, chestQ, 0, 0, 1, -rad(out));
    built.clock += dt;
    // Leaning into a start and back into a stop.
    const gain = dt > 0 ? (s.speed - built.was) / dt : 0; built.was = s.speed;
    built.push += (THREE.MathUtils.clamp(gain * 0.55, -11, 9) * (going || Math.abs(gain) > 4 ? 1 : 0) - built.push) * Math.min(1, dt * 7);
    // Out in the wind they lean into it, more in a gust. The eyes and head go where they are looking.
    const open = DOWNTOWN_ACTIVE && !sheltered(now.x, now.y, now.z);
    if (DOWNTOWN_ACTIVE && !act && !move && want !== 'drive') {
      const blow = open && want !== 'sit' ? Math.min(1, Math.max(0, air.mph - 12) / 34) ** 1.3 : 0, yaw0 = Math.atan2(vA.set(0, 0, 1).applyQuaternion(whole).x, vA.z), l = Math.hypot(air.x, air.z) || 1, ax = (air.x * Math.cos(yaw0) - air.z * Math.sin(yaw0)) / l, az = (air.x * Math.sin(yaw0) + air.z * Math.cos(yaw0)) / l;
      built.blow[0] += (-az * blow - built.blow[0]) * Math.min(1, dt * 3); built.blow[1] += (ax * blow - built.blow[1]) * Math.min(1, dt * 3);
      turn(J.spine_01, whole, 1, 0, 0, rad(12) * built.blow[0]); turn(J.spine_01, whole, 0, 0, 1, rad(7) * built.blow[1]); turn(J.neck_01, whole, 1, 0, 0, -rad(4) * built.blow[0]);
    }
    { const q = built.gaze, to = !move && !act && !(voiceKey === 'player' && playerHold.kind === 'flashlight') && want !== 'drive' ? st?.gaze : undefined, k = Math.min(1, dt * 7); q[0] += ((to?.yaw ?? 0) - q[0]) * k; q[1] += ((to?.pitch ?? 0) - q[1]) * k;
      if (Math.abs(q[0]) + Math.abs(q[1]) > 0.004) { turn(J.spine_03, whole, 0, 1, 0, q[0] * 0.16); turn(J.neck_01, whole, 0, 1, 0, q[0] * 0.34); turn(J.Head, whole, 0, 1, 0, q[0] * 0.42); const side = g.getWorldQuaternion(gq).multiply(gazeQ.setFromAxisAngle(gazeUp, q[0] * 0.92)); turn(J.neck_01, side, 1, 0, 0, q[1] * 0.35); turn(J.Head, side, 1, 0, 0, q[1] * 0.45); } }
    if (!act && !move) { turn(J.pelvis, whole, 1, 0, 0, rad(built.push * 0.6)); turn(J.spine_01, whole, 1, 0, 0, rad(built.push * 0.5)); turn(J.thigh_l, whole, 1, 0, 0, -rad(built.push * 0.6)); turn(J.thigh_r, whole, 1, 0, 0, -rad(built.push * 0.6)); }
    if (act) stuntBody(act, J, whole);
    const mood: Feeling = feeling ?? (voiceKey ? moodOf(voiceKey) : null) ?? (want === 'party' ? 'excited' : want === 'work' || want === 'push' || want === 'drive' ? 'focused' : 'calm');
    built.face.update(dt, mood, voiceKey ?? null);
    const nod = built.face.head;
    turn(J.neck_01, whole, 1, 0, 0, nod.x * 0.4); turn(J.neck_01, whole, 0, 1, 0, nod.y * 0.4);
    turn(J.Head, whole, 1, 0, 0, nod.x * 0.6); turn(J.Head, whole, 0, 1, 0, nod.y * 0.6); turn(J.Head, whole, 0, 0, 1, nod.z);
    const seated = !act && (want === 'sit' || want === 'drive');
    // `move` = shown on the menu's stand, where a seated person just sits at clip height.
    const ground = -(built.low[MOVES[want === 'jump' ? 'stand' : want]] ?? 0) * built.k, lift = seated && !move ? SEAT_THIGH_FT - (built.pelvis.position.y ? pelvisY(built.pelvis, g) - 0.34 : SEAT_THIGH_FT) : ground;
    built.scene.position.y += (lift - built.scene.position.y) * (seated || fresh ? 1 : Math.min(1, dt * 12));
    if (act && !(act.kind in EXTRA) && act.kind !== 'squeeze') built.scene.position.y = hipAt(act) + built.stands - HIP_FT - pelvisY(built.pelvis, g);
    // Hips go on the seat, a little behind its middle, whatever the clip does.
    const slide = seated && !move ? SEAT_HIP_Z - pelvisZ(built.pelvis, g) : act && want === 'sit' ? -pelvisZ(built.pelvis, g) : 0;
    built.scene.position.z += (slide - built.scene.position.z) * (seated ? 1 : Math.min(1, dt * 12));
    const drives = car && want === 'drive';
    if (voiceKey === 'player') { const inside = !!drives && useInteractiveAssetsStore.getState().drivingCameraMode === 'first'; if (inside !== built.inside) { built.inside = inside; for (const n of HEAD_PARTS) { const o = built.scene.getObjectByName(n); if (o) o.visible = !inside; } } }
    if (drives) {
      // Hands hold the rim and turn with it; feet rest on the floor in front of the seat.
      const { wheel, driver } = townCar(car), steer = (st?.steerAngle ?? 0) * WHEEL_TURN;
      g.updateWorldMatrix(true, true);
      const bone = (n: (typeof JOINTS)[number]) => { const j = J[n]; if (!j.set) { j.base.copy(j.bone.quaternion); j.set = true; } return j.bone; };
      ax.fromArray(wheel.n); side.set(1, 0, 0); upv.crossVectors(ax, side).negate(); if (upv.y < 0) upv.negate();
      for (const k of [1, -1]) {
        const s2 = k > 0 ? 'l' : 'r', turned = handOnRim(k as 1 | -1, steer);
        grip.fromArray(wheel.c).sub(down.fromArray(driver)).addScaledVector(side, Math.cos(turned) * wheel.r).addScaledVector(upv, Math.sin(turned) * wheel.r);
        grip.y += SEAT_THIGH_FT;
        // Closed round the rim, thumb up along it.
        gb.copy(side).multiplyScalar(-Math.sin(turned) * k).addScaledVector(upv, Math.cos(turned) * k).transformDirection(g.matrixWorld);
        grasp(built, g, bone, k as 1 | -1, g.localToWorld(gc.copy(grip)), gb, down.set(k * 0.7, -0.8, 0).transformDirection(g.matrixWorld), 1, ZERO);
        // The hand nearest the middle of the car clips the music player on to its mount, then goes back to the wheel.
        if (k < 0 && voiceKey === 'player' && dock.uid && dock.t < CLIP_SECS) {
          const w = Math.sin(Math.PI * THREE.MathUtils.clamp(dock.t / CLIP_SECS, 0, 1)) ** 0.7, m = mountAt(car);
          turn(J.spine_01, whole, 0, 1, 0, w * rad(9)); turn(J.spine_01, whole, 1, 0, 0, w * rad(12)); g.updateWorldMatrix(true, true);
          gl.set(m[0] - driver[0] + 0.05, m[1] - driver[1] + SEAT_THIGH_FT - 0.02, m[2] - driver[2] - 0.16);
          grasp(built, g, bone, -1, g.localToWorld(gc.copy(grip).lerp(gl, w)), gb.lerp(gl.set(0, 1, 0), w).normalize(), down.set(-0.7, -0.8, 0).transformDirection(g.matrixWorld), 1, ZERO);
        }
        grip.set(k * 0.32, SEAT_THIGH_FT + FLOOR_BELOW_SEAT, FOOT_AHEAD);
        g.localToWorld(grip);
        reach(bone(`thigh_${s2}`), bone(`calf_${s2}`), bone(`foot_${s2}`), grip, down.set(k * 0.15, 1, 0.3).transformDirection(g.matrixWorld), true);
      }
    }
    const ride = st?.ride, hold = st?.hold ?? (voiceKey === 'player' ? playerHold : null), fire = st?.fireT ?? (voiceKey === 'player' && playerFire.t >= 0 ? playerFire.t : undefined), climb = st?.climb, over = st?.overhead, sweep = st?.sweep, task = st?.task;
    const ladder = voiceKey === 'player' && carried.place === 'hands' && !climb;
    const feels = voiceKey === 'player' && !act && !move && (touch.l.w > 0.02 || touch.r.w > 0.02), easy = !act && !ride && !climb && !ladder && over === undefined && sweep === undefined && !task && fire === undefined && want === 'stand' ? built.mix.stand ?? 0 : 0;
    const cups = voiceKey === 'player' && !move && !drives && donning.t >= 0 ? Math.sin(Math.PI * THREE.MathUtils.clamp(donning.t / DON_SECS, 0, 1)) ** 0.6 : 0;
    if (cups > 0 || act || feels || easy > 0.02 || ride || climb || ladder || task || sweep !== undefined || over !== undefined || fire !== undefined || (hold?.kind && canHold(want))) {
      g.updateWorldMatrix(true, true);
      const bone = (n: (typeof JOINTS)[number]) => { const j = J[n]; if (!j.set) { j.base.copy(j.bone.quaternion); j.set = true; } return j.bone; };
      /** One hand to a spot (in the person's own feet), palm turned to face `palm`. `w` blends from what the clip does. */
      const arm = (k: 1 | -1, x: number, y: number, z: number, elbow: [number, number, number], palm: [number, number, number], w = 1) => {
        if (w <= 0) return;
        const s2 = k > 0 ? 'l' : 'r', hand = bone(`hand_${s2}`), fore = bone(`lowerarm_${s2}`);
        g.localToWorld(grip.set(x, y, z));
        if (w < 1) grip.lerp(hand.getWorldPosition(vA), 1 - w);
        armTo(built, bone, k, grip, down.set(...elbow).transformDirection(g.matrixWorld));
        hand.getWorldPosition(vA).sub(fore.getWorldPosition(vB)).normalize();
        upv2.copy(built.palm[k > 0 ? 0 : 1]).applyQuaternion(hand.getWorldQuaternion(qA)); upv2.addScaledVector(vA, -upv2.dot(vA)).normalize();
        down.set(...palm).transformDirection(g.matrixWorld); down.addScaledVector(vA, -down.dot(vA)).normalize();
        turnWorld(hand, qA.setFromAxisAngle(vA, w * Math.atan2(vB.crossVectors(upv2, down).dot(vA), upv2.dot(down))));
      };
      /** A closed hand round something: `at` is the middle of the bar, `thumb` runs along it on the thumb's side, `lead` tips the fingers. Person's own feet. */
      const hang = (k: 1 | -1, at: [number, number, number], thumb: [number, number, number], elbow: [number, number, number], w = 1, lead: [number, number, number] = [0, 0, 0]) => {
        if (w > 0) grasp(built, g, bone, k, g.localToWorld(gc.set(...at)), gb.set(...thumb).transformDirection(g.matrixWorld), down.set(...elbow).transformDirection(g.matrixWorld), w, gl.set(...lead).applyQuaternion(g.getWorldQuaternion(qC)));
      };
      /** A flat palm on a surface at a spot in the world: `n` out of the surface, fingers along `up`. */
      const flat = (k: 1 | -1, at: THREE.Vector3, n: THREE.Vector3, up: THREE.Vector3, elbow: [number, number, number], w: number) => {
        const s2 = k > 0 ? 'l' : 'r', i = k > 0 ? 0 : 1, hand = bone(`hand_${s2}`);
        pf.copy(up).addScaledVector(n, -up.dot(n)).normalize();
        grip.copy(at).addScaledVector(n, 0.1).addScaledVector(pf, -0.26);
        if (w < 1) grip.lerp(hand.getWorldPosition(vA), 1 - w);
        armTo(built, bone, k, grip, down.set(...elbow).transformDirection(g.matrixWorld));
        // Two steps: fingers onto `up`, then roll the palm onto the surface.
        hand.getWorldQuaternion(qB); vA.copy(built.finger[i]).applyQuaternion(qB); turnWorld(hand, qA.setFromUnitVectors(vA, pf).slerp(ID, 1 - w));
        hand.getWorldQuaternion(qB); upv2.copy(built.palm[i]).applyQuaternion(qB); vA.copy(built.finger[i]).applyQuaternion(qB); upv2.addScaledVector(vA, -upv2.dot(vA)).normalize(); down.copy(n).negate(); down.addScaledVector(vA, -down.dot(vA)).normalize();
        turnWorld(hand, qA.setFromAxisAngle(vA, w * Math.atan2(vB.crossVectors(upv2, down).dot(vA), upv2.dot(down))));
      };
      if (easy > 0.02) {
        // Standing easy: arms hang by the hips, elbows soft, a slow breath in the shoulders.
        const b = Math.sin(built.clock * 1.5) * 0.012, hip = pelvisY(built.pelvis, g) + built.scene.position.y, wide = 0.66 + Math.min(12, room) * 0.018;
        for (const k of (hold?.kind ? [1] : [1, -1]) as (1 | -1)[]) { const w = easy * (1 - (k > 0 ? touch.l.w : touch.r.w) * Number(feels)); arm(k, k * (wide + b), hip - 0.16 + b * 1.5, 0.1 + (k > 0 ? 0.05 : 0), [k * 0.35, -0.2, -1], [-k, 0, 0.12], w); }
      }
      if (feels) for (const k of [1, -1] as const) { const q = k > 0 ? touch.l : touch.r; if (q.w > 0.02) { pn.set(q.nx, q.ny, q.nz); pu.set(0, 1, 0); if (q.ny > 0.5) pu.set(0, 0, 1).transformDirection(g.matrixWorld); else if (st?.isMoving) pu.set(0, 0.75, 0.6).transformDirection(g.matrixWorld); flat(k, pp.set(q.x, q.y, q.z), pn, pu, [k * 0.7, -1, -0.35], q.w); } }
      if (act) stuntLimbs(act, g, flat, arm, hang, (k, x, y, z, knee) => { const s2 = k > 0 ? 'l' : 'r'; grip.set(x, y, z); g.localToWorld(grip); reach(bone(`thigh_${s2}`), bone(`calf_${s2}`), bone(`foot_${s2}`), grip, down.set(...knee).transformDirection(g.matrixWorld)); }, pelvisY(built.pelvis, g) + built.scene.position.y);
      if (act) { /* posed above */ } else if (ride) {
        // Hips on the saddle, back leaning to the bars, feet going round with the pedals.
        const b = bikeFit(ride.model);
        built.scene.position.y = b.saddle[0] + 0.24 - pelvisY(built.pelvis, g); built.scene.position.z = b.saddle[1] + (ride.model === 'bike_cruiser_26' ? 0.1 : 0.2) - pelvisZ(built.pelvis, g);
        // A tall, straight back: the hips tip forward on the saddle and carry most of the lean, and the chest stays open.
        const tipUp = (d: number) => { turn(J.pelvis, whole, 1, 0, 0, rad(d * 0.7)); turn(J.spine_01, whole, 1, 0, 0, rad(d * 0.3)); g.updateWorldMatrix(true, true); };
        tipUp(b.lean); turn(J.spine_03, whole, 1, 0, 0, -rad(13)); g.updateWorldMatrix(true, true);
        // Only as far forward as the arms need to reach the bars with a soft bend left in the elbows.
        const span = J.upperarm_l.bone.getWorldPosition(vA).distanceTo(J.lowerarm_l.bone.getWorldPosition(vB)) + vB.distanceTo(J.hand_l.bone.getWorldPosition(upv));
        let more = 0;
        for (; more < 30; more += 1.5) { g.localToWorld(gc.set(b.grip[0], b.grip[1] + 0.12, b.grip[2] - 0.2)); if (J.upperarm_l.bone.getWorldPosition(vA).distanceTo(gc) < span * 0.975) break; tipUp(1.5); }
        turn(J.neck_01, whole, 1, 0, 0, -rad((b.lean + more) * 0.32)); turn(J.Head, whole, 1, 0, 0, -rad((b.lean + more) * 0.36));
        g.updateWorldMatrix(true, true);
        for (const k of [1, -1] as const) {
          const a = ride.pedal + (k > 0 ? 0 : Math.PI), s2 = k > 0 ? 'l' : 'r', px = k * b.pedalX, py = b.crank[0] - Math.sin(a) * b.crankR, pz = b.crank[1] + Math.cos(a) * b.crankR;
          grip.set(px, py + 0.3, pz - 0.26); g.localToWorld(grip);
          const foot = bone(`foot_${s2}`);
          reach(bone(`thigh_${s2}`), bone(`calf_${s2}`), foot, grip, down.set(k * 0.12, 0.6, 1).transformDirection(g.matrixWorld));
          // The sole stays on the pedal, heel dropping a little at the front of each turn.
          foot.getWorldPosition(vA); built.ballOf[k > 0 ? 0 : 1].getWorldPosition(vB).sub(vA).normalize();
          vA.set(0, -0.42 + 0.2 * Math.sin(a + 0.6), 1).transformDirection(g.matrixWorld);
          turnWorld(foot, qA.setFromUnitVectors(vB, vA));
          hang(k, [k * b.grip[0], b.grip[1], b.grip[2]], [k * b.along[0], b.along[1], b.along[2]], [k * 0.9, -0.7, -0.3], 1, [0, -0.25, 0]);
        }
      } else if (climb) {
        // Opposite hand and foot move together, each a whole rung at a time.
        const R = climb.rung, step = climb.up / R;
        turn(J.spine_01, whole, 1, 0, 0, rad(4)); turn(J.neck_01, whole, 1, 0, 0, -rad(12));
        g.updateWorldMatrix(true, true);
        for (const k of [1, -1] as const) {
          const s2 = k > 0 ? 'l' : 'r', at = (phase: number) => { const q = step / 2 + phase, f = q - Math.floor(q), m = THREE.MathUtils.smoothstep(f, 0.5, 1); return { y: (Math.floor(q) + m - phase) * 2 * R - climb.up, off: Math.sin(m * Math.PI) }; };
          const h = at(k > 0 ? 0 : 0.5), f = at(k > 0 ? 0.5 : 0);
          const fy = 0.32 + f.y + R; grip.set(k * 0.3, fy, 0.46 + fy * climb.slope - f.off * 0.24); g.localToWorld(grip);
          const foot = bone(`foot_${s2}`);
          reach(bone(`thigh_${s2}`), bone(`calf_${s2}`), foot, grip, down.set(k * 0.35, 0.3, 1).transformDirection(g.matrixWorld));
          foot.getWorldPosition(vA); built.ballOf[k > 0 ? 0 : 1].getWorldPosition(vB).sub(vA).normalize();
          turnWorld(foot, qA.setFromUnitVectors(vB, vA.set(0, -0.3, 1).transformDirection(g.matrixWorld)));
          const hy = Math.min(4 + h.y + R, climb.top - climb.up); hang(k, [k * 0.46, hy, 0.62 + hy * climb.slope - h.off * 0.2], [-k, 0, 0], [k * 0.8, -1, -0.3], 1, [0, 0.15, 0.35]);
        }
      } else if (ladder) {
        // Ladder on the right shoulder, one hand steadying it from below.
        arm(-1, -0.74, 4.28 - (want === 'crouch' || want === 'crouch_walk' ? 1.3 : 0), 0.95, [-1, -0.8, 0.1], [0.2, 1, 0]);
      } else if (task) {
        // Leaning a little into the work, palms facing each other round what is held.
        if (!task.carry) { turn(J.spine_01, whole, 1, 0, 0, rad(7)); g.updateWorldMatrix(true, true); }
        arm(1, ...task.l, [1, -0.7, -0.25], [-1, 0, 0.1]); arm(-1, ...task.r, [-1, -0.7, -0.25], [1, 0, 0.1]);
      } else if (sweep !== undefined) {
        // One hand high on the handle, one low; the whole back goes with the stroke.
        const s = Math.sin(sweep); turn(J.spine_01, whole, 1, 0, 0, rad(13)); turn(J.spine_01, whole, 0, 1, 0, -s * rad(11)); g.updateWorldMatrix(true, true);
        const at = (h: number): [number, number, number] => [-0.1 + s * 0.25 - s * 0.3 * h, 2.15 + h * 0.91, 1.05 - h * 0.41];
        const pole: [number, number, number] = [-0.3 * s, 0.91, -0.41]; hang(-1, at(1.5), pole, [-1, -0.5, -0.2]); hang(1, at(0.35), pole, [1, -0.6, -0.3]);
      } else if (over !== undefined) {
        const twist = Math.sin(over * 2.6);
        turn(J.neck_01, whole, 1, 0, 0, -rad(16)); turn(J.Head, whole, 1, 0, 0, -rad(16));
        g.updateWorldMatrix(true, true);
        arm(-1, -0.16 + twist * 0.05, 5.75 + twist * 0.06, 0.95, [-1, -0.7, 0.1], [0.4, 0.2, 1]); arm(1, 0.24, 5.62, 0.98, [1, -0.7, 0.1], [-0.4, 0.4, 1]);
      } else if (fire !== undefined) {
        // Kneeling at the wood: three strikes low in the kindling, a breath on it, then hands back from the heat.
        const w = THREE.MathUtils.smoothstep(fire, 0.5, 1) * (1 - THREE.MathUtils.smoothstep(fire, 2.9, 3.5)), strike = !(voiceKey === 'player' && playerFire.out) && fire > 1 && fire < 2.4 ? Math.pow(Math.max(0, Math.sin((fire - 1) * 13.4)), 3) : 0;
        turn(J.spine_01, whole, 1, 0, 0, rad(12) * w);
        g.updateWorldMatrix(true, true);
        arm(1, 0.16, 0.62, 1.28, [0.8, -0.4, -0.4], [-1, -0.3, 0], w); arm(-1, -0.12 - strike * 0.2, 0.66 + strike * 0.12, 1.2 + strike * 0.12, [-0.8, -0.4, -0.4], [1, -0.4, 0], w);
      } else if (hold) {
        const low = built.pelvis.getWorldPosition(vA).y - g.getWorldPosition(vB).y, t = hold.t, S = THREE.MathUtils.smoothstep, dir = hold.dir;
        let hx = -0.6, hy = low + 0.42, hz = 0.95;
        if (hold.kind === 'flashlight') {
          // Where the light should fall: the middle of the player's view, or a slow sweep ahead for everyone else.
          const L = built.light, sp = s.speed, low2 = want === 'crouch' || want === 'crouch_walk';
          let yaw = Math.sin(built.clock * 0.55) * 0.28, pitch = sp > 1 ? -0.3 : -0.12 + Math.sin(built.clock * 0.31) * 0.1;
          if (hold.aim) { yaw = hold.aim.yaw; pitch = hold.aim.pitch; }
          else if (hold === playerHold) {
            camera.getWorldDirection(vA); vB.copy(camera.position).addScaledVector(vA, 48).sub(g.getWorldPosition(upv).setY(upv.y + 3.6)); g.getWorldQuaternion(qA).invert(); vB.applyQuaternion(qA).normalize();
            yaw = Math.atan2(vB.x, vB.z); pitch = Math.asin(THREE.MathUtils.clamp(vB.y, -1, 1));
            if (Math.abs(yaw) > 2.2) { yaw = 0; pitch = -0.25; } // the camera is in front, looking back
          }
          L.yaw += (THREE.MathUtils.clamp(yaw, -LIGHT_YAW, LIGHT_YAW) - L.yaw) * Math.min(1, dt * 9); L.pitch += (THREE.MathUtils.clamp(pitch, -1.1, 1.1) - L.pitch) * Math.min(1, dt * 9);
          L.stance = pickStance({ speed: sp, pitch: L.pitch, crouched: low2 }, L.stance);
          const q = STANCES[L.stance], e = 1 - Math.exp(-dt * 7);
          L.at.lerp(vA.set(...q.at), fresh ? 1 : e); L.elbow.lerp(vA.set(...q.elbow), fresh ? 1 : e); L.over += (Number(q.over) - L.over) * (fresh ? 1 : 1 - Math.exp(-dt * 9)); L.w += (1 - L.w) * (fresh ? 1 : 1 - Math.exp(-dt * 8));
          // Chest and head turn with the light.
          turn(J.spine_01, whole, 0, 1, 0, L.yaw * 0.18); turn(J.spine_03, whole, 0, 1, 0, L.yaw * 0.22); turn(J.neck_01, whole, 0, 1, 0, L.yaw * 0.24); turn(J.Head, whole, 0, 1, 0, L.yaw * 0.24);
          turn(J.Head, whole, 1, 0, 0, -L.pitch * 0.32); turn(J.neck_01, whole, 1, 0, 0, -L.pitch * 0.2);
          if (L.stance === 'inspect') turn(J.spine_01, whole, 1, 0, 0, rad(10));
          g.updateWorldMatrix(true, true);
          const step = built.phase * Math.PI * 2, stride = going ? THREE.MathUtils.smoothstep(sp, 1, 11) : 0, pump = L.stance === 'run' ? Math.sin(step) * 0.34 : Math.sin(step) * 0.09 * stride;
          g.worldToLocal(gc.copy(bone('upperarm_r').getWorldPosition(vA)));
          const at: [number, number, number] = [gc.x - L.at.x + L.yaw * 0.35, gc.y + L.at.y + Math.abs(Math.cos(step)) * 0.05 * stride + L.pitch * 0.25 * Number(q.over), gc.z + L.at.z + pump];
          const py = L.pitch + Math.sin(step * 2) * 0.03 * stride + Math.sin(built.clock * 1.3) * 0.006, yy = L.yaw + Math.sin(step) * 0.05 * stride;
          dir.set(Math.sin(yy) * Math.cos(py), Math.sin(py), Math.cos(yy) * Math.cos(py));
          // Overhand, the thumb is at the tail. Between the two the hand rolls round the barrel through straight up.
          const t2 = L.over * Math.PI, ux = -dir.x * dir.y, uy = 1 - dir.y * dir.y, uz = -dir.z * dir.y, ul = Math.max(0.05, Math.hypot(ux, uy, uz)), ct = Math.cos(t2), st2 = Math.sin(t2) / ul;
          hang(-1, at, [dir.x * ct + ux * st2, dir.y * ct + uy * st2, dir.z * ct + uz * st2], [-L.elbow.x, L.elbow.y, L.elbow.z], L.w);
          if (L.stance === 'crouch' && !st?.isMoving) hang(1, [0.42, low + 0.18, 0.86], [-1, 0, 0.3], [0.8, 0.2, -0.6], L.w * 0.9);
        }
        else {
          const sway = Math.sin(performance.now() / 700) * 0.02;
          hx = -0.72; hy = low + 0.86; hz = 0.86; dir.set(-0.1 + sway, 1, 0.3);
          const strike = hold.act === 'light' ? S(t, 0, 0.45) * (1 - S(t, 1.75, 2.5)) : 0, dip = hold.act === 'snuff' ? S(t, 0, 0.7) * (1 - S(t, 1.75, 2.5)) : 0;
          if (strike) { hx += 0.26 * strike; hy -= 0.42 * strike; hz += 0.14 * strike; dir.lerp(vA.set(0.42, 0.8, 0.42), strike); }
          if (dip) { const dab = Math.abs(Math.sin(Math.max(0, t - 0.75) * 7.5)) * 0.12 * (t < 1.7 ? 1 : 0); hx += 0.22 * dip; hz += 0.16 * dip; hy += (1.62 + dab - hy) * dip; dir.lerp(vA.set(0.05, -1, 0.42), dip); turn(J.spine_01, whole, 1, 0, 0, rad(16) * dip); g.updateWorldMatrix(true, true); }
        }
        dir.normalize();
        const up = S(performance.now() - hold.held, 0, 1) && hold.act === 'carry' && hold.t < 0.3 ? S(t, 0, 0.3) : 1;
        if (hold.kind === 'torch') hang(-1, [hx, hy, hz + 0.2], [dir.x, dir.y, dir.z], [-0.55, -1, -0.45], hold.kind === 'torch' && hold.act !== 'carry' ? S(t, 0, 0.3) : up);
        if (hold.kind === 'torch' && hold.act === 'light') {
          // The other hand brings the lighter to the wrapped head and flicks it three times.
          const w = S(t, 0.1, 0.6) * (1 - S(t, 1.6, 2.1)), flick = t > 0.7 && t < 1.5 ? Math.max(0, Math.sin((t - 0.7) * 23)) * 0.05 : 0;
          arm(1, hx + dir.x * 1.25 + 0.2, hy + dir.y * 1.25 - 0.1 + flick, hz + dir.z * 1.25 - 0.1, [0.8, -0.7, -0.2], [-1, 0.2, 0], w);
          turn(J.Head, whole, 1, 0, 0, rad(7) * w);
        }
        J.hand_r.bone.localToWorld(hold.tip.copy(built.hold[1]));
        hold.root = g; hold.way.copy(dir); g.worldToLocal(hold.at.copy(hold.tip));
        dir.transformDirection(g.matrixWorld);
        hold.held = performance.now();
      }
      if (cups > 0) {
        // Both hands bring the headphones to the ears (or lift them off), palms in, elbows out.
        g.worldToLocal(J.Head.bone.getWorldPosition(gl)); const hx = gl.x, hy = gl.y + 0.36, hz = gl.z + 0.08;
        for (const k of [1, -1] as const) arm(k, hx + k * 0.6, hy - 0.2, hz + 0.04, [k, -0.55, 0.15], [-k, 0, 0], cups);
        turn(J.Head, whole, 1, 0, 0, rad(9) * cups);
      }
    }
    if (hold?.kind !== 'flashlight') built.light.w = 0;
    // Fingers close round whatever is held, and hang half open otherwise.
    const shut = (k: 1 | -1): number => act ? (act.kind === 'bars' || act.kind === 'ledge' || (act.kind === 'fence' && act.t / act.T < 0.6) ? 1 : act.kind === 'hero' ? (k < 0 ? 1 : 0.3) : 0.1)
      : drives || ride || climb || (task && !task.carry) || sweep !== undefined ? 1 : k < 0 && (hold?.kind || ladder) ? 1 : (k > 0 ? touch.l.w : touch.r.w) * Number(feels) > 0.2 ? 0 : want === 'run' ? 0.55 : want === 'walk' ? 0.28 : 0.16;
    if (built.hands?.morphTargetInfluences) for (const [i, k] of [[0, 1], [1, -1]] as const) { const m = built.hands.morphTargetInfluences; m[i] += (shut(k) - m[i]) * Math.min(1, dt * 11); if (built.hands?.morphTargetInfluences && built.hands.morphTargetInfluences.length > 2) built.hands.morphTargetInfluences[2] = ride || (!act && (want === 'sit' || want === 'drive')) ? 1 : 0; }
    if (seatHat) seatHat.visible = !!drives;
    if (car) { g.updateWorldMatrix(true, false); built.cab.fwd.copy(g.matrixWorld); built.cab.inv.copy(g.matrixWorld).invert(); if (!drives) built.cab.inv.makeTranslation(0, -100, 0); }
    // Hair last, on the finished pose. Far-off people get it every fourth frame.
    const far = camera.position.distanceToSquared(now) > 70 * 70;
    if (!far || s.tick % 8 === 0 || fresh) { const k = drives || move ? 0 : 1; built.swing.update(dt, open ? air.x * k : 0, open ? air.z * k : 0); }
  });
  return <group ref={root} userData={{ noGlow: true }}><primitive object={built.scene} />{seatHat && <primitive object={seatHat} />}</group>;
};
const gazeQ = new THREE.Quaternion(), gazeUp = new THREE.Vector3(0, 1, 0);
const ball = new THREE.Sphere(), sight = new THREE.Frustum(), eyeM = new THREE.Matrix4();
const gc = new THREE.Vector3(), gb = new THREE.Vector3(), gl = new THREE.Vector3(), gf = new THREE.Vector3(), gx = new THREE.Vector3(), ZERO = new THREE.Vector3(), gm = new THREE.Matrix4(), gq = new THREE.Quaternion();
type Bone = (n: (typeof JOINTS)[number]) => THREE.Object3D;
interface Limbs { hold: THREE.Vector3[]; k: number; rest: Record<string, THREE.Quaternion>; upright: THREE.Quaternion; joints: Joints }
const cq = new THREE.Quaternion();
/** One arm to a spot, shoulder and all. */
function armTo(b: Limbs, bone: Bone, k: 1 | -1, target: THREE.Vector3, elbow: THREE.Vector3) {
  const s = k > 0 ? 'l' : 'r';
  reachArm({ clavicle: bone(`clavicle_${s}`), upper: bone(`upperarm_${s}`), fore: bone(`lowerarm_${s}`), hand: bone(`hand_${s}`), restUpper: b.rest[`upperarm_${s}`] }, k, b.joints.spine_03.bone.getWorldQuaternion(cq).multiply(b.upright), target, elbow);
}
/** How far a handle may lie across the palm instead of square to the forearm (radians). A straight wrist beats a square grip. */
const SLANT = 0.62;
/** Closes one hand round a bar: the hole the fingers make goes over the middle of the bar, and the wrist turns no more than it has to. */
function grasp(built: Limbs, g: THREE.Object3D, bone: Bone, k: 1 | -1, at: THREE.Vector3, thumb: THREE.Vector3, elbow: THREE.Vector3, w: number, lead: THREE.Vector3) {
  const s = k > 0 ? 'l' : 'r', upper = bone(`upperarm_${s}`), fore = bone(`lowerarm_${s}`), hand = bone(`hand_${s}`);
  thumb.normalize(); ge.copy(elbow);
  hand.getWorldPosition(gx); const from = w < 1 ? gx.clone() : null;
  for (let i = 0; i < 3; i++) {
    // Fingers carry on from the forearm.
    if (i) gf.copy(hand.getWorldPosition(vA)).sub(fore.getWorldPosition(vB)); else gf.copy(at).sub(upper.getWorldPosition(vB));
    gf.normalize().add(lead).normalize(); gt.copy(thumb);
    // The bar lies slantwise in the fist when it points along the arm.
    const c = gf.dot(thumb), off = Math.PI / 2 - Math.acos(THREE.MathUtils.clamp(c, -1, 1));
    gx.crossVectors(gf, thumb);
    if (gx.lengthSq() < 1e-4) gx.crossVectors(gf, vA.set(0, 1, 0));
    gt.applyAxisAngle(gx.normalize(), THREE.MathUtils.clamp(off, -SLANT, SLANT));
    gf.addScaledVector(gt, -gf.dot(gt));
    if (gf.lengthSq() < 0.02) gf.set(0, 0, 1).transformDirection(g.matrixWorld).addScaledVector(gt, -gf.dot(gt));
    gf.normalize(); gx.crossVectors(gf, gt);
    gq.setFromRotationMatrix(gm.makeBasis(gx, gf, gt));
    vA.copy(built.hold[k > 0 ? 0 : 1]).multiplyScalar(built.k).applyQuaternion(gq); grip.copy(at).sub(vA);
    if (from) grip.lerp(from, 1 - w);
    armTo(built, bone, k, grip, down.copy(ge));
  }
  hand.getWorldQuaternion(qB); turnWorld(hand, qA.copy(gq).multiply(qB.invert()).slerp(ID, 1 - w));
  // Half of the turn of the wrist is made by the forearm, as in a real arm.
  spinFore(built, fore, hand, s);
}
/** Turns the forearm along with the hand, half way. */
function spinFore(b: Limbs, fore: THREE.Object3D, hand: THREE.Object3D, s: 'l' | 'r') {
  hand.getWorldQuaternion(cq);
  vA.set(0, 1, 0).applyQuaternion(b.rest[`hand_${s}`]); vB.set(0, 1, 0).applyQuaternion(hand.quaternion);
  qA.setFromUnitVectors(vA, vB).invert().multiply(hand.quaternion).multiply(qB.copy(b.rest[`hand_${s}`]).invert());
  const spin = 2 * Math.atan2(vA.dot(vB.set(qA.x, qA.y, qA.z)), qA.w), turn1 = Math.atan2(Math.sin(spin), Math.cos(spin)) * 0.5;
  fore.quaternion.multiply(qA.setFromAxisAngle(vA.set(0, 1, 0), turn1)); fore.updateWorldMatrix(false, true);
  hand.quaternion.copy(fore.getWorldQuaternion(qA).invert().multiply(cq)); hand.updateWorldMatrix(false, true);
}
const ge = new THREE.Vector3(), gt = new THREE.Vector3();
const pn = new THREE.Vector3(), pu = new THREE.Vector3(), pp = new THREE.Vector3(), pf = new THREE.Vector3(), ID = new THREE.Quaternion();
type Joints = Record<(typeof JOINTS)[number], Joint>;
type Arm = (k: 1 | -1, x: number, y: number, z: number, elbow: [number, number, number], palm: [number, number, number], w?: number) => void;
type Flat = (k: 1 | -1, at: THREE.Vector3, n: THREE.Vector3, up: THREE.Vector3, elbow: [number, number, number], w: number) => void;
type Hang = (k: 1 | -1, at: [number, number, number], thumb: [number, number, number], elbow: [number, number, number], w?: number) => void;
type Leg = (k: 1 | -1, x: number, y: number, z: number, knee: [number, number, number]) => void;
const SM = THREE.MathUtils.smoothstep;
/** Trunk, hips and legs of a stunt, in degrees about the body's own axes: +x bends forward, +z tips to the right. */
function stuntBody(a: Stunt, J: Joints, whole: THREE.Quaternion) {
  const k = Math.min(1, a.t / a.T), t = (j: keyof Joints, x: number, y: number, z: number) => { turn(J[j], whole, 1, 0, 0, rad(x)); turn(J[j], whole, 0, 1, 0, rad(y)); turn(J[j], whole, 0, 0, 1, rad(z)); };
  if (a.kind === 'vault') {
    // Weight on one hand, both legs swung out to the other side together.
    const on = SM(k, 0.05, 0.38) * (1 - SM(k, 0.66, 0.98)), q = a.side;
    t('pelvis', 14 * on, 0, 50 * q * on); t('spine_01', 10 * on, 0, -26 * q * on); t('spine_03', 0, 0, -14 * q * on); t('neck_01', -8 * on, 0, -12 * q * on);
  } else if (a.kind === 'slide_over') {
    const on = SM(k, 0.08, 0.3) * (1 - SM(k, 0.74, 0.97));
    t('pelvis', -24 * on, 0, 0); t('spine_01', 6 * on, 0, 0); t('neck_01', 12 * on, 0, 0);
  } else if (a.kind === 'slide_under') {
    const on = SM(k, 0, 0.2) * (1 - SM(k, 0.72, 1));
    t('pelvis', -52 * on, 0, 0); t('spine_01', -6 * on, 0, 0); t('neck_01', 30 * on, 0, 0); t('Head', 14 * on, 0, 0);
  } else if (a.kind === 'fall') {
    // Down on your bottom, hands behind, a shake of the head, then up.
    const on = SM(k, 0, 0.13) * (1 - SM(k, 0.66, 0.92)), dizzy = SM(k, 0.16, 0.22) * (1 - SM(k, 0.5, 0.6)) * Math.sin(a.t * 9) * 16, up = SM(k, 0.6, 0.76) * (1 - SM(k, 0.84, 1));
    t('pelvis', -24 * on + 34 * up, 0, 0); t('spine_01', 4 * on + 16 * up, 0, 0); t('neck_01', 14 * on, dizzy * 0.5, 0); t('Head', 0, dizzy, 0);
  } else if (a.kind === 'fence') {
    const over = SM(k, 0.42, 0.6) * (1 - SM(k, 0.72, 0.96));
    t('pelvis', 38 * over, 0, 28 * a.side * over); t('spine_01', 16 * over, 0, -14 * a.side * over); t('neck_01', -18 * SM(k, 0, 0.2) * (1 - SM(k, 0.4, 0.6)), 0, 0);
  } else if (a.kind === 'bars' || a.kind === 'ledge') {
    const sway = Math.sin(a.along * 2.7) * 5 * Math.min(1, Math.abs(a.going)), idle = Math.sin(a.t * 1.7) * 1.6;
    t('pelvis', idle, 0, sway); t('neck_01', -12, 0, -sway * 0.6);
  } else if (a.kind === 'squeeze') {
    const on = SM(a.t, 0, 0.35) * (1 - SM(a.along, a.len - 0.35, a.len));
    t('pelvis', 0, 90 * a.side * on, 0); t('neck_01', 0, -34 * a.side * on, 0); t('Head', 0, -34 * a.side * on, 0);
  } else if (a.kind === 'hero') {
    const on = SM(k, 0, 0.1) * (1 - SM(k, 0.62, 1));
    t('pelvis', 12 * on, 0, 0); t('spine_01', 20 * on, 0, 0); t('spine_03', 8 * on, -14 * on, 0); const up = SM(k, 0.28, 0.5) * on; t('neck_01', -20 * up, 0, 0); t('Head', -14 * up, 0, 0);
  }
}
/** Hands and feet of a stunt, on the real edges of the thing itself. Local heights are above the feet. */
function stuntLimbs(a: Stunt, g: THREE.Object3D, flat: Flat, arm: Arm, hang: Hang, leg: Leg, hip: number) {
  const k = Math.min(1, a.t / a.T), s = Math.sin(a.yaw), c = Math.cos(a.yaw);
  const on = (k2: 1 | -1, p: { x: number; y: number; z: number }, fwd: number, out: number, w: number, up: [number, number, number] = [0, 0, 1]) => { if (w > 0.01) flat(k2, pp.set(p.x + s * fwd + c * out, p.y, p.z + c * fwd - s * out), pn.set(0, 1, 0), pu.set(...up).transformDirection(g.matrixWorld), [k2 * 0.8, -0.2, -0.6], Math.min(1, w)); };
  if (a.kind === 'vault') {
    const q = a.side, mid = Math.min(0.5, Math.hypot(a.far.x - a.edge.x, a.far.z - a.edge.z) / 2), w = SM(k, 0.06, 0.26) * (1 - SM(k, 0.62, 0.8));
    on(q, a.edge, mid, q * 0.62, w); arm(-q as 1 | -1, -q * 1.5, hip + 1.5, 0.2, [-q, -0.4, -0.3], [0, -1, 0], w * 0.8);
    const f = SM(k, 0.1, 0.36) * (1 - SM(k, 0.7, 0.98)); if (f > 0.02) for (const e of [1, -1] as const) leg(e, -q * (1.5 * f) + e * 0.28, hip - 2.6 + 2.35 * f, 0.55 * f + (e === q ? 0.25 : -0.1), [-q * 0.3, 0.6, 1]);
  } else if (a.kind === 'slide_over') {
    const f = SM(k, 0.05, 0.3) * (1 - SM(k, 0.76, 0.98)), w = SM(k, 0.05, 0.22) * (1 - SM(k, 0.72, 0.86)); if (f > 0.02) { leg(1, 0.3, hip - 2.7 + 2.55 * f, 0.4 + 1.95 * f, [0.1, 1, 0.4]); leg(-1, -0.3, hip - 2.7 + 2.8 * f, 0.4 + 1.5 * f, [-0.1, 1, 0.3]); }
    for (const e of [1, -1] as const) { g.getWorldPosition(vA); on(e, { x: vA.x, y: a.edge.y, z: vA.z }, -0.62, e * 0.75, w, [e * 0.5, 0, -1]); }
  } else if (a.kind === 'slide_under') {
    const f = SM(k, 0, 0.2) * (1 - SM(k, 0.74, 1)); if (f > 0.02) { leg(1, 0.28, 0.32 + (hip - 2.6) * (1 - f), 0.3 + 2.25 * f, [0, 1, 0.2]); leg(-1, -0.3, 0.34 + (hip - 2.6) * (1 - f), 0.2 + 1.2 * f, [-0.25, 1, 0.3]); }
    if (f > 0.02) { g.getWorldPosition(vA); on(-1, { x: vA.x, y: vA.y + 0.02, z: vA.z }, -1.15, -0.85, f, [-0.4, 0, -1]); arm(1, 0.75, 1.15, 0.55, [1, -0.3, -0.4], [0, -1, 0], f * 0.9); }
  } else if (a.kind === 'fall') {
    const f = SM(k, 0, 0.13) * (1 - SM(k, 0.7, 0.94)); if (f > 0.02) { leg(1, 0.42, 0.34 + (hip - 2.6) * (1 - f), 0.2 + 1.75 * f, [0.3, 1, 0.2]); leg(-1, -0.4, 0.34 + (hip - 2.6) * (1 - f), 0.2 + 1.35 * f, [-0.35, 1, 0.3]); g.getWorldPosition(vA); const v = { x: vA.x, y: vA.y + 0.03, z: vA.z }; for (const e of [1, -1] as const) on(e, v, -0.85, e * 0.8, f, [e * 0.6, 0, -1]); }
  } else if (a.kind === 'fence') {
    const w = SM(k, 0.02, 0.16) * (1 - SM(k, 0.62, 0.76)); for (const e of [1, -1] as const) on(e, a.edge, 0.2, e * 0.66, w);
    const wall = SM(k, 0.14, 0.26) * (1 - SM(k, 0.44, 0.56)), step = Math.sin(k * 30) * 0.35, hop = SM(k, 0.44, 0.58) * (1 - SM(k, 0.7, 0.92));
    if (wall > 0.02) for (const e of [1, -1] as const) leg(e, e * 0.32, hip - 2.6 + (1.0 + e * step) * wall, 0.36 * wall, [e * 0.4, 0.5, 1]);
    if (hop > 0.02) for (const e of [1, -1] as const) leg(e, -a.side * 1.1 * hop + e * 0.3, hip - 2.5 + 2.3 * hop, -0.5 * hop + (e === a.side ? 0.3 : 0), [-a.side * 0.4, 0.4, 1]);
  } else if (a.kind === 'bars' || a.kind === 'ledge') {
    const w = SM(a.t, 0.03, 0.22), R = 2.2, bars = a.kind === 'bars';
    for (const e of [1, -1] as const) {
      // One hand holds while the other goes on to the next rung.
      const lead = a.along / R + (e > 0 ? 0 : 0.5), f = lead - Math.floor(lead), m = SM(f, 0.55, 1), at = (Math.floor(lead) + m - (e > 0 ? 0 : 0.5)) * R + (bars ? 0 : e * 0.5 * Math.sign(Math.sin(a.yaw - Math.atan2(a.dir.x, a.dir.z)) || 1) * -1), lift = Math.sin(m * Math.PI) * 0.16;
      const off = bars ? e * 0.5 : 0, x = a.edge.x + a.dir.x * at, z = a.edge.z + a.dir.z * at, p = pp2.set(x + (bars ? c * off : s * 0.55), a.edge.y + lift, z + (bars ? -s * off : c * 0.55)); g.worldToLocal(p);
      if (bars) hang(e, [p.x, p.y, p.z], [-e, 0, 0], [e * 0.9, -0.2, -0.3], w); else arm(e, p.x, p.y + 0.16, p.z - 0.02, [e * 0.9, -0.2, 0.4], [0, 0, 1], w);
      leg(e, e * 0.2, hip - 2.62 + (e > 0 ? 0.12 : 0), (bars ? -0.25 : 0.1) + Math.sin(a.along * 2.7 + e) * 0.22 * Math.min(1, Math.abs(a.going)), [e * 0.15, 0, 1]);
    }
  } else if (a.kind === 'squeeze') {
    const w = SM(a.t, 0.15, 0.45) * (1 - SM(a.along, a.len - 0.4, a.len)), q = a.side;
    // Facing one wall: palms on it at the shoulders, feet stepping sideways one after the other.
    const L = a.h / 2 + SLIM_FT; g.getWorldPosition(vA); const cx = vA.x, cy = vA.y, cz = vA.z;
    for (const e of [1, -1] as const) { const f = Math.sin(a.along * 2.4 + (e > 0 ? 0 : Math.PI)), along = -q * e * 0.62 + f * 0.16; flat(e, pp.set(cx + s * along + c * q * L, cy + 3.75 + Math.max(0, f) * 0.1, cz + c * along - s * q * L), pn.set(-c * q, 0, s * q), pu.set(0, 1, 0), [0, -1, 0.2], w); leg(e, 0, 0.32 + Math.max(0, Math.cos(a.along * 2.4 + (e > 0 ? 0 : Math.PI))) * 0.22 * Math.min(1, Math.abs(a.going)), -q * e * (0.36 + f * 0.2), [q, 0.1, 0]); }
  } else if (a.kind === 'hero') {
    const f = SM(k, 0, 0.08) * (1 - SM(k, 0.6, 0.85)); g.getWorldPosition(vA); const p = pp2.set(-0.42, 0.2, 0.95);
    if (f > 0.02) { leg(1, 0.5, 0.32, 0.2 + 0.75 * f, [0.45, 0.5, 1]); leg(-1, -0.42, 0.32 + 0.06 * f, -1.15 * f, [-0.3, -0.6, 1]); }
    arm(-1, p.x, p.y, p.z, [-1, 0.1, -0.5], [0.4, 0, -1], f); arm(1, 1.35, hip + 1.75, -0.95, [0.4, 0.2, -1], [0, 0, -1], f);
  }
}
const pp2 = new THREE.Vector3();
/** Half a body's thickness, as the gap finder uses it. */
const SLIM_FT = 0.5;
const box = new THREE.Box3();
/** How far a hat rises above the skull and reaches out from it, in feet on a standing person. */
export function hatSize(hat: THREE.Object3D, head: THREE.Object3D): HatSize {
  const skin = head.getObjectByName('Skin') as THREE.Mesh;
  box.setFromBufferAttribute(skin.geometry.getAttribute('position') as THREE.BufferAttribute);
  const top = box.max.y, FT = HEAD_FT / (box.max.y - box.min.y);
  box.makeEmpty();
  const one = new THREE.Box3();
  hat.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) box.union(one.setFromBufferAttribute(m.geometry.getAttribute('position') as THREE.BufferAttribute)); });
  return { rise: (box.max.y - top) * FT, reach: Math.max(box.max.x, -box.min.x, box.max.z, -box.min.z) * FT };
}
const pv = new THREE.Vector3();
/** Hip joint height above the avatar's root, without any lift already applied. */
function pelvisY(p: THREE.Object3D, g: THREE.Group): number {
  p.updateWorldMatrix(true, false);
  p.getWorldPosition(pv);
  g.worldToLocal(pv);
  const scene = g.children[0];
  return pv.y - scene.position.y;
}
function pelvisZ(p: THREE.Object3D, g: THREE.Group): number {
  p.updateWorldMatrix(true, false);
  p.getWorldPosition(pv);
  g.worldToLocal(pv);
  return pv.z - g.children[0].position.z;
}
for (const o of OUTFITS) for (const h of HEADS) useGLTF.preload(`/models/avatars/body_${bodyKey({ ...DEFAULT_LOOK, outfit: o.id, head: h.id })}.glb`);
for (const h of HEADS) useGLTF.preload(`/models/avatars/head_${h.id}.glb`);
for (const h of HAIRSTYLES) useGLTF.preload(`/models/avatars/hair_${h.id}.glb`);
for (const h of HEADS) for (const [k, xs] of [['glasses', GLASSES], ['earrings', EARRINGS], ['jewelry', JEWELRY]] as const) useGLTF.preload(`/models/avatars/${k}_${xs[0].id}_${h.id}.glb`);
useGLTF.preload(`/models/avatars/hat_${HATS[0].id}.glb`);
useGLTF.preload(CLIPS);
