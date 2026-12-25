/**
 * The music gear on a car's dash: the radio's screen, lit and showing what is on, a clip on the middle air vent, the
 * USB, AUX or 12-volt port the car was built with, and, while the player drives, their music player in the clip with the
 * cable and adapter that port needs.
 */
import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { box, can, rim, tint } from './shapes';
import { dashLook } from './dashParts';
import { useInteractiveAssetsStore } from '../../store/useInteractiveAssetsStore';
import { useMusicPlayerStore } from '../../store/useMusicPlayerStore';
import { useRadioStore } from '../../store/useRadioStore';
import { nightLevel } from '../../engine/downtown/nightLevel';
import { CAR_RADIO, CLIP_SECS, LINKS, carDash, dock, mountAt, panelAt } from '../../engine/carMusic';
import { joined, stepMusic } from '../../engine/musicDirector';
import { MP3_SOURCE, getRadioStation } from '../../engine/vehicleRadio';
import type { ApprovedVehicleId } from '../../engine/vehicleRules';
import type { TownCarState } from './TownCar';

export const MusicDirector: React.FC = () => { useFrame((_, dt) => stepMusic(dt)); return null; };

/** Seen from the driver, z- is toward the seats. Player 2.3 in wide, 4 in tall. */
const W = 0.19, H = 0.33, D = 0.05;
const clipShape = mergeGeometries([
  box(0.1, 0.1, 0.05, 0.02, 0, 0, 0.09, '#1b1d21'), // jaws on the vent
  tint(new THREE.CylinderGeometry(0.032, 0.04, 0.05, 20).rotateX(Math.PI / 2).translate(0, 0, 0.055), '#3a3e46'), // swivel
  tint(new THREE.TorusGeometry(0.037, 0.007, 8, 24).translate(0, 0, 0.044), '#8b919b'),
  box(W + 0.02, 0.2, 0.018, 0.008, 0, 0, 0.034, '#24272d'), // back plate
  box(0.022, 0.13, 0.055, 0.009, W / 2 + 0.011, 0.01, 0.006, '#1b1d21'), box(0.022, 0.13, 0.055, 0.009, -W / 2 - 0.011, 0.01, 0.006, '#1b1d21'), // side arms
  box(0.01, 0.1, 0.03, 0.004, W / 2 + 0.001, 0.01, -0.003, '#c8714e'), box(0.01, 0.1, 0.03, 0.004, -W / 2 - 0.001, 0.01, -0.003, '#c8714e'), // soft pads
  box(W * 0.8, 0.02, 0.06, 0.008, 0, -H / 2 - 0.008, 0.004, '#1b1d21'), // foot
]);
const playerShape = mergeGeometries([
  box(W, H, D, 0.022, 0, 0, 0, '#e9dfcf'), box(W * 0.97, H * 0.97, 0.012, 0.005, 0, 0, D / 2 - 0.003, '#b7bcc4'), // pale face, metal back
  box(W * 0.86, H * 0.4, 0.008, 0.004, 0, H * 0.23, -D / 2, '#17191d'), // screen surround
  tint(new THREE.TorusGeometry(0.05, 0.017, 10, 36).scale(1, 1, 0.42).translate(0, -H * 0.24, -D / 2), '#c8714e'), // wheel
  tint(new THREE.CylinderGeometry(0.026, 0.028, 0.012, 24).rotateX(Math.PI / 2).translate(0, -H * 0.24, -D / 2 - 0.001), '#f6efe2'),
]);
const plastic = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.05 });
const PW = W * 0.8, PH = H * 0.35;

/** A small canvas that is only drawn again when its words change. */
function useScreen(w: number, h: number) {
  return useMemo(() => {
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
    const mat = new THREE.MeshBasicMaterial({ map, toneMapped: false }); let had = '';
    return { mat, show: (key: string, draw: (c: CanvasRenderingContext2D) => void) => { if (key === had) return; had = key; const c = cv.getContext('2d')!; c.clearRect(0, 0, w, h); draw(c); map.needsUpdate = true; } };
  }, [w, h]);
}
const fit = (c: CanvasRenderingContext2D, t: string, x: number, y: number, max: number, font: (px: number) => string, px: number) => { let p = px; c.font = font(p); while (p > 14 && c.measureText(t).width > max) c.font = font(--p); if (c.measureText(t).width > max) { while (t.length > 3 && c.measureText(`${t}...`).width > max) t = t.slice(0, -1); t += '...'; } c.fillText(t, x, y); };
const sans = (px: number) => `700 ${px}px "Segoe UI", system-ui, sans-serif`;
const at = new THREE.Vector3();

// ── Ports, plugs and adapters, at their real sizes (feet), each built facing +z out of the panel ──
const INCH = 1 / 12;
const A = { w: 0.49 * INCH, h: 0.2 * INCH }, C = { w: 0.33 * INCH, h: 0.1 * INCH };
/** Type A: a metal box with a tongue across its upper half. Type C: a small rounded slot with a tongue in the middle. */
const usbPort = (kind: 'usb-a' | 'usb-c', surround = true): THREE.BufferGeometry[] => {
  const t = kind === 'usb-a', w = t ? A.w : C.w, h = t ? A.h : C.h, r = t ? 0.0012 : h / 2, k = 0.013;
  return [
    ...(surround ? [rim(w + 0.034, h + 0.03, 0.009, w + 0.004, h + 0.004, r + 0.002, k, '#1a1c20')] : []),
    rim(w + 0.0045, h + 0.0045, r + 0.0022, w + 0.0006, h + 0.0006, r + 0.0003, k + 0.0008, '#aab0b8'),
    tint(new THREE.PlaneGeometry(w + 0.003, h + 0.003).translate(0, 0, 0.0012), '#060708'),
    box(w * 0.86, t ? h * 0.36 : h * 0.24, k * 0.72, 0.0008, 0, t ? h * 0.18 : 0, k * 0.36 + 0.001, t ? '#e8e8e6' : '#2b2e33'),
  ];
};
/** The plug pushed home: a sliver of its metal shell showing, then the molded grip and the collar the wire leaves by. */
const usbPlug = (kind: 'usb-a' | 'usb-c', c: string, z = 0.004): THREE.BufferGeometry[] => { const t = kind === 'usb-a', w = t ? A.w : C.w, h = t ? A.h : C.h; return [box(w * 0.97, h * 0.93, 0.018, t ? 0.001 : h * 0.44, 0, 0, z + 0.009, '#c3c8cf'), box(w + 0.011, h + 0.0105, 0.062, 0.006, 0, 0, z + 0.047, c), can(0.0095, 0.0125, 0.026, z + 0.076, c, 16)]; };
const PLUG_END = 0.104;
const auxPort = () => [can(0.0215, 0.023, 0.007, 0, '#1a1c20'), tint(new THREE.TorusGeometry(0.0125, 0.0035, 10, 28).translate(0, 0, 0.008), '#c9ced5'), can(0.0085, 0.0085, 0.0008, 0.0072, '#050506')];
const auxPlug = (c: string) => [can(0.0068, 0.0068, 0.012, 0.004, '#d9b45a', 16), can(0.0145, 0.013, 0.052, 0.014, c, 20), can(0.0085, 0.012, 0.024, 0.064, c, 16)];
/** A 12-volt socket is an inch-wide metal-lined well. */
const wellPort = () => [tint(new THREE.TorusGeometry(0.047, 0.008, 12, 40).translate(0, 0, 0.004), '#15171a'), tint(new THREE.TorusGeometry(0.0385, 0.0032, 10, 40).translate(0, 0, 0.009), '#aab0b8'), can(0.037, 0.037, 0.001, 0.0015, '#08090a', 36), can(0.008, 0.008, 0.004, 0.002, '#b9893c', 16)];
/** What goes in the well: a round body with a lit ring and a type A port in its face. The sender is taller, with its own little window. */
const ADAPTER_FACE = 0.07;
const adapter = (sender: boolean) => [can(0.036, 0.0345, 0.012, 0.004, '#b7bcc4', 36), can(0.043, 0.037, ADAPTER_FACE - 0.026, 0.014, '#202329', 40), can(0.0405, 0.043, 0.01, ADAPTER_FACE - 0.012, '#2b2f36', 40), tint(new THREE.TorusGeometry(0.0375, 0.0022, 8, 44).translate(0, 0, ADAPTER_FACE - 0.0015), sender ? '#ffb45c' : '#7fd0ff'), ...usbPort('usb-a', false).map((g) => g.translate(0, -0.012, ADAPTER_FACE - 0.0125)), ...(sender ? [box(0.05, 0.021, 0.006, 0.003, 0, 0.0155, ADAPTER_FACE - 0.001, '#0d2a33'), ...[-0.014, -0.005, 0.007].map((x) => box(0.0065, 0.012, 0.002, 0.0008, x, 0.0155, ADAPTER_FACE + 0.0024, '#ffcf8a')), box(0.0022, 0.0022, 0.002, 0.0006, 0.001, 0.0106, ADAPTER_FACE + 0.0024, '#ffcf8a')] : [])];
/** Everything fixed to the car (`ports`), and everything the player brings with them (`plugs`). */
function portsAndPlugs(id: ApprovedVehicleId): { ports: THREE.BufferGeometry; plugs: THREE.BufferGeometry } {
  const car = CAR_RADIO[id], n = new THREE.Vector3(...(carDash(id).screen.n as [number, number, number])), m = new THREE.Vector3(...mountAt(id)), up = new THREE.Vector3(0, -n.z, n.y), side = new THREE.Vector3().crossVectors(up, n), turn = new THREE.Matrix4().makeBasis(side, up, n);
  const put = (gs: THREE.BufferGeometry[], p: THREE.Vector3) => gs.map((g) => g.applyMatrix4(turn).translate(p.x, p.y, p.z)), ports: THREE.BufferGeometry[] = [], plugs: THREE.BufferGeometry[] = [];
  const spot = (x: number) => new THREE.Vector3(...panelAt(id, x, 0.605)), bottom = m.clone().add(new THREE.Vector3(0, -H / 2, 0));
  /** A wire from a plug in the player's underside, round the side of the panel, to a plug end standing out of the panel. */
  const wireTo = (p: THREE.Vector3, off: number, from: number, bow: number, c: string, thick: number) => {
    const a = bottom.clone().add(new THREE.Vector3(from, -0.062, 0)), e = p.clone().addScaledVector(n, off), mid = new THREE.Vector3(-0.47 - bow, (a.y + e.y) / 2 + 0.03, (a.z + e.z) / 2).addScaledVector(n, 0.05 + bow);
    plugs.push(tint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([a, a.clone().add(new THREE.Vector3(-0.012, -0.05, -0.004)), mid, e.clone().addScaledVector(n, 0.075).add(new THREE.Vector3(-0.045, -0.02, 0)), e.clone().addScaledVector(n, 0.03), e], false, 'centripetal'), 90, thick, 10), c));
  };
  /** Plugs under the player point straight up into it. */
  const under = (gs: THREE.BufferGeometry[], x: number) => gs.forEach((g) => plugs.push(g.rotateX(Math.PI / 2).translate(bottom.x + x, bottom.y + 0.028, bottom.z)));
  const white = '#ece9e2', black = '#24262c', charge = car.power === '12v' ? black : white, usb = spot(-0.2);
  if (car.power === '12v') { ports.push(...put(wellPort(), usb)); plugs.push(...put(adapter(car.link === 'fm'), usb)); const face = usb.clone().addScaledVector(n, ADAPTER_FACE - 0.0125).addScaledVector(up, -0.012); plugs.push(...put(usbPlug('usb-a', charge), face)); wireTo(face, PLUG_END, 0, 0.03, charge, 0.0065); }
  else { ports.push(...put(usbPort(car.power), usb)); plugs.push(...put(usbPlug(car.power, charge), usb)); wireTo(usb, PLUG_END, 0, 0.03, charge, 0.0065); }
  under(usbPlug('usb-c', charge).map((g) => g.translate(0, 0, -0.006)), 0);
  if (car.link === 'aux') { const j = spot(-0.075); ports.push(...put(auxPort(), j)); plugs.push(...put(auxPlug(black), j)); under(auxPlug(black), -0.055); wireTo(j, 0.088, -0.055, 0.075, black, 0.005); }
  return { ports: mergeGeometries(ports), plugs: mergeGeometries(plugs) };
}

export const CarMusic: React.FC<{ id: ApprovedVehicleId; state: () => TownCarState }> = ({ id, state }) => {
  const dash = carDash(id), link = CAR_RADIO[id].link, m = useMemo(() => mountAt(id), [id]), root = useRef<THREE.Group>(null), player = useRef<THREE.Group>(null), wire = useRef<THREE.Mesh>(null), tick = useRef(Math.floor(Math.random() * 20));
  const radio = useScreen(580, 240), mine = useScreen(256, 176);
  const lean = Math.atan2(dash.screen.n[1], -dash.screen.n[2]);
  const look = useMemo(() => dashLook(id), [id]);
  const gear = useMemo(() => portsAndPlugs(id), [id]);
  useFrame(({ camera }) => {
    const g = root.current; if (!g) return;
    // Too small to see from down the street.
    if (++tick.current % 12 === 0) g.visible = g.parent!.getWorldPosition(at).distanceToSquared(camera.position) < 60 * 60;
    if (!g.visible) return;
    const uid = state().uid, here = !!uid && dock.uid === uid, p = player.current, w = wire.current;
    if (p) { p.visible = here && dock.t > CLIP_SECS * 0.45; const k = THREE.MathUtils.smoothstep(dock.t, CLIP_SECS * 0.45, CLIP_SECS * 0.62); p.position.z = -0.1 * (1 - k); }
    if (w) w.visible = here && dock.t > CLIP_SECS;
    if (tick.current % 6) return;
    const item = uid ? useInteractiveAssetsStore.getState().items.find((i) => i.uid === uid) : undefined, idx = here ? item?.radioStationIndex ?? 0 : 0, st = getRadioStation(idx), ok = here && joined(), now = useRadioStore.getState().now, mp = useMusicPlayerStore.getState(), song = mp.library.find((t) => t.id === mp.currentTrackId);
    const joining = here && !ok && dock.t > CLIP_SECS, title = idx === MP3_SOURCE ? (ok ? song?.title ?? 'No songs yet' : LINKS[link].joining) : idx ? now?.title ?? '' : joining ? LINKS[link].joining : ok ? 'Player ready' : '', by = idx === MP3_SOURCE ? (ok ? song?.artist ?? '' : '') : idx ? now?.artist ?? '' : ok ? 'R for the radio, P for your songs' : '', head = idx === MP3_SOURCE ? (ok ? LINKS[link].joined : 'MUSIC PLAYER') : idx ? st.freq : here ? 'RADIO OFF' : '', name = idx ? st.name : '';
    radio.show(`${head}|${name}|${title}|${by}`, (c) => {
      const G = c.createLinearGradient(0, 0, 0, 240); G.addColorStop(0, head ? '#12303a' : '#0b0d10'); G.addColorStop(1, head ? '#0a1a22' : '#08090b'); c.fillStyle = G; c.fillRect(0, 0, 580, 240); if (!head) return;
      c.fillStyle = '#ffcf8a'; fit(c, head, 24, 62, 300, sans, 52); c.fillStyle = '#9fd3dc'; c.textAlign = 'right'; fit(c, name, 556, 56, 220, sans, 26); c.textAlign = 'left';
      c.fillStyle = '#2c5561'; c.fillRect(24, 84, 532, 3); c.fillStyle = '#f4f8f8'; fit(c, title, 24, 142, 532, sans, 44); c.fillStyle = '#b5ccd1'; fit(c, by, 24, 192, 532, sans, 30);
    });
    radio.mat.color.setScalar(0.62 + 0.5 * nightLevel.now);
    mine.show(`${song?.title}|${mp.isPlaying}`, (c) => {
      c.fillStyle = '#16323a'; c.fillRect(0, 0, 256, 176); c.fillStyle = song?.accentColor ?? '#c8714e'; c.fillRect(14, 14, 74, 74); c.fillStyle = '#fff'; c.beginPath(); if (mp.isPlaying) { c.rect(38, 34, 9, 34); c.rect(55, 34, 9, 34); } else { c.moveTo(38, 32); c.lineTo(66, 51); c.lineTo(38, 70); } c.fill();
      c.fillStyle = '#f4f8f8'; fit(c, song?.title ?? 'No songs', 14, 122, 228, sans, 27); c.fillStyle = '#a9c3c8'; fit(c, song?.artist ?? '', 14, 154, 228, sans, 20);
    });
  });
  const s = dash.screen;
  return (
    <group ref={root}>
      <group position={s.at as [number, number, number]} quaternion={look.turn}><mesh geometry={look.stack} material={look.satin} receiveShadow raycast={() => {}} /><mesh material={look.words} position={[0, look.mid, 0.0176]} raycast={() => {}} renderOrder={2}><planeGeometry args={[look.w, look.h]} /></mesh></group>
      <mesh geometry={look.vents} material={look.satin} receiveShadow raycast={() => {}} />
      <mesh material={radio.mat} position={[s.at[0] + s.n[0] * 0.002, s.at[1] + s.n[1] * 0.002, s.at[2] + s.n[2] * 0.002]} rotation={[lean, Math.PI, 0]} raycast={() => {}}><planeGeometry args={[0.57, 0.236]} /></mesh>
      <group position={m} rotation={[0.12, 0.22, 0]}>
        <mesh geometry={clipShape} material={plastic} raycast={() => {}} />
        <group ref={player} visible={false}><mesh geometry={playerShape} material={plastic} raycast={() => {}} /><mesh material={mine.mat} position={[0, H * 0.23, -D / 2 - 0.0055]} rotation={[0, Math.PI, 0]} raycast={() => {}}><planeGeometry args={[PW, PH]} /></mesh></group>
      </group>
      <mesh geometry={gear.ports} material={look.satin} raycast={() => {}} />
      <mesh ref={wire} visible={false} geometry={gear.plugs} material={plastic} raycast={() => {}} />
    </group>
  );
};
