/**
 * Live faces. Eyes, brows and mouth are drawn on patches that follow the skin, from a handful of numbers, while the jaw,
 * cheeks and lips move underneath as shape keys. Feelings, blinking, looking around and speech all feed the same numbers.
 */
import * as THREE from 'three';
import { mouthNow, type MouthShape } from './avatarVoice';

export interface FacePose {
  /** Eye opening, wearer's left and right: 0 shut, 1 normal, 1.35 wide. */
  open: [number, number];
  /** Lower lid pushed up by a smile, 0..1. */
  cheek: number;
  look: [number, number];
  /** Brow height, tilt (+ raises the inner end: worry, - lowers it: anger) and arch, left then right. */
  browY: [number, number]; browTilt: number; browArch: number;
  pupil: number;
  mouthOpen: number; mouthWide: number; mouthCurve: number; mouthRound: number;
  blush: number; tear: number; puff: number;
}
const base: FacePose = { open: [1, 1], cheek: 0, look: [0, 0], browY: [0, 0], browTilt: 0, browArch: 0.3, pupil: 1, mouthOpen: 0, mouthWide: 0, mouthCurve: 0.12, mouthRound: 0, blush: 0, tear: 0, puff: 0 };
const face = (p: Partial<FacePose>): FacePose => ({ ...base, ...p });
export const FEELINGS = {
  calm: face({}),
  happy: face({ cheek: 0.35, browY: [0.18, 0.18], browArch: 0.55, mouthCurve: 0.85, mouthWide: 0.45, blush: 0.35 }),
  laughing: face({ open: [0.12, 0.12], cheek: 0.9, browY: [0.35, 0.35], browArch: 0.8, mouthOpen: 0.75, mouthCurve: 1, mouthWide: 0.6, blush: 0.55 }),
  excited: face({ open: [1.25, 1.25], cheek: 0.2, browY: [0.55, 0.55], browArch: 0.7, pupil: 1.2, mouthOpen: 0.5, mouthCurve: 0.95, mouthWide: 0.5, blush: 0.45 }),
  love: face({ open: [0.85, 0.85], cheek: 0.45, browY: [0.3, 0.3], browTilt: 0.25, pupil: 1.35, mouthCurve: 0.8, mouthWide: 0.2, blush: 1 }),
  proud: face({ open: [0.62, 0.62], cheek: 0.4, look: [0, 0.15], browY: [0.3, 0.3], browArch: 0.5, mouthCurve: 0.7, mouthWide: 0.3 }),
  sad: face({ open: [0.72, 0.72], look: [0, -0.35], browY: [0.05, 0.05], browTilt: 0.85, browArch: 0, mouthCurve: -0.75, mouthWide: -0.15 }),
  crying: face({ open: [0.35, 0.35], cheek: 0.5, look: [0, -0.3], browTilt: 1, browArch: 0, mouthOpen: 0.4, mouthCurve: -0.95, mouthWide: 0.1, tear: 1, blush: 0.4 }),
  angry: face({ open: [0.8, 0.8], cheek: 0.25, browY: [-0.4, -0.4], browTilt: -0.95, browArch: 0, pupil: 0.85, mouthCurve: -0.6, mouthWide: 0.15 }),
  surprised: face({ open: [1.35, 1.35], browY: [0.85, 0.85], browArch: 0.8, pupil: 0.75, mouthOpen: 0.65, mouthRound: 0.8, mouthCurve: 0 }),
  scared: face({ open: [1.3, 1.3], look: [0.1, 0], browY: [0.5, 0.5], browTilt: 0.9, pupil: 0.6, mouthOpen: 0.25, mouthWide: 0.4, mouthCurve: -0.5 }),
  thinking: face({ open: [0.8, 0.95], look: [0.55, 0.5], browY: [-0.15, 0.5], browTilt: -0.15, mouthWide: -0.35, mouthCurve: -0.1 }),
  unsure: face({ open: [0.95, 0.8], browY: [0.45, -0.1], browTilt: 0.4, look: [-0.35, 0.05], mouthCurve: -0.3, mouthWide: -0.1 }),
  sleepy: face({ open: [0.38, 0.38], look: [0, -0.25], browY: [-0.05, -0.05], browArch: 0.4, mouthCurve: 0 }),
  wink: face({ open: [0.02, 1.05], cheek: 0.4, browY: [-0.1, 0.4], browArch: 0.6, mouthCurve: 0.9, mouthWide: 0.35, blush: 0.3 }),
  pouting: face({ open: [0.85, 0.85], browY: [-0.2, -0.2], browTilt: -0.35, mouthRound: 0.55, mouthCurve: -0.45, puff: 1, blush: 0.4 }),
  focused: face({ open: [0.78, 0.78], browY: [-0.25, -0.25], browTilt: -0.4, mouthCurve: 0, mouthWide: -0.1 }),
} as const satisfies Record<string, FacePose>;
export type Feeling = keyof typeof FEELINGS;
export const FEELING_NAMES: Record<Feeling, string> = {
  calm: 'Calm', happy: 'Happy', laughing: 'Laughing', excited: 'Excited', love: 'Loving', proud: 'Proud', sad: 'Sad', crying: 'Crying', angry: 'Angry', surprised: 'Surprised', scared: 'Scared', thinking: 'Thinking', unsure: 'Unsure', sleepy: 'Sleepy', wink: 'Wink', pouting: 'Pouting', focused: 'Focused',
};

const PARS = `
  uniform vec4 uEyeA; /* open L, open R, cheek, pupil */ uniform vec4 uEyeB; /* look x, y, female, tear */
  uniform vec4 uBrow; /* y L, y R, tilt, arch */ uniform vec4 uMouth; /* open, wide, curve, round */
  uniform vec3 uIris, uBrowColor, uSkinTone; uniform float uBlush;
  varying vec2 vF; varying float vEye;
  float edge(float d) { float w = fwidth(d) + 1e-4; return clamp(0.5 - d / w, 0.0, 1.0); }
  void lay(inout vec4 o, vec3 c, float a) { o.rgb = mix(o.rgb, c, a / max(a + o.a * (1.0 - a), 1e-4)); o.a = a + o.a * (1.0 - a); }
  vec4 drawEye() {
    vec4 o = vec4(0.0); vec2 p = vF; float fem = uEyeB.z, open = vEye > 0.0 ? uEyeA.x : uEyeA.y;
    float a = mix(13.0, 13.4, fem), h = mix(7.6, 9.6, fem), x = p.x / a, ax = min(abs(x), 1.0);
    float up = h * pow(1.0 - pow(ax, 2.3), 0.62) + x * mix(1.1, 1.8, fem), lo = -h * 0.66 * pow(1.0 - pow(ax, 2.6), 0.7) + x * mix(1.1, 1.8, fem) * 0.7;
    float shut = mix(lo, up, 0.16) - 0.6; float lid = mix(shut, up, min(open, 1.0)) + max(0.0, open - 1.0) * h * 0.55 * (1.0 - ax * ax);
    float low = mix(lo, mix(lo, up, 0.42), uEyeA.z * (1.0 - x * x * 0.6)); low = min(low, lid);
    float inside = edge(max(p.y - lid, low - p.y)) * step(abs(x), 1.0) * smoothstep(0.02, 0.09, open);
    // cheeks and tears sit under the eye
    float bl = uBlush * 0.55 * exp(-dot((p - vec2(6.0, -13.0)) / vec2(9.0, 5.0), (p - vec2(6.0, -13.0)) / vec2(9.0, 5.0)));
    lay(o, vec3(0.93, 0.32, 0.30), bl);
    vec3 white = mix(vec3(0.97, 0.98, 1.0), vec3(0.66, 0.70, 0.80), smoothstep(h * 0.1, -0.5, lid - p.y - 1.6));
    vec2 g = vec2(vEye > 0.0 ? uEyeB.x : -uEyeB.x, uEyeB.y) * vec2(4.4, 2.6), q = p - g - vec2(-0.4, 0.4);
    float r = length(q / vec2(5.9, mix(7.0, 7.9, fem)));
    vec3 iris = mix(uIris * 1.55 + 0.10, uIris * 0.32, smoothstep(-0.75, 0.75, q.y / 7.5));
    iris *= 0.88 + 0.12 * sin(atan(q.y, q.x) * 22.0) * smoothstep(0.35, 0.9, r); iris = mix(iris, uIris * 0.16, smoothstep(0.84, 0.95, r));
    iris = mix(iris, vec3(0.012, 0.012, 0.03), 1.0 - smoothstep(0.40, 0.48, r / uEyeA.w));
    vec3 e = mix(white, iris, edge((r - 1.0) * 6.0));
    e = mix(e, vec3(1.0), edge((length((q - vec2(vEye > 0.0 ? -2.0 : 2.0, 3.2)) / vec2(1.9, 2.3)) - 1.0) * 2.0)); e = mix(e, vec3(1.0), 0.75 * edge((length(q - vec2(vEye > 0.0 ? 2.2 : -2.2, -3.4)) - 1.0) * 1.0));
    lay(o, e, inside);
    // lashes, crease, lower lid
    float th = mix(1.1, 1.75, fem) * (0.55 + 0.75 * smoothstep(-1.0, 0.9, x)), wing = fem * smoothstep(0.62, 1.12, x) * 2.6;
    float xl = clamp(x, -1.0, 1.0), over = max(0.0, x - 1.0) * a, line = abs(p.y - lid - 0.25 * th - wing * 0.45) - th * (0.62 + 0.3 * wing * 0.3) * (1.0 - smoothstep(1.0, 1.20, x)) + over * 0.10;
    lay(o, vec3(0.055, 0.04, 0.05), edge(line) * step(-1.0, x) * step(x, mix(1.03, 1.20, fem)));
    lay(o, uSkinTone * 0.62, 0.55 * edge(abs(p.y - max(lid, mix(shut, up, 0.45)) - 3.0) - 0.28) * smoothstep(1.0, 0.7, ax));
    lay(o, uSkinTone * 0.42, 0.7 * edge(abs(p.y - low + 0.2) - 0.30) * smoothstep(1.0, 0.72, ax));
    float ty = clamp((low - p.y) / 9.0, 0.0, 1.0); lay(o, vec3(0.72, 0.88, 1.0), uEyeB.w * 0.85 * edge(abs(p.x - 4.0) - (0.9 + ty * 1.2)) * step(p.y, low) * step(-9.0, p.y - low));
    // brow
    float by = vEye > 0.0 ? uBrow.x : uBrow.y, bx = (p.x - 0.5) / mix(14.5, 13.5, fem), yb = mix(16.0, 17.6, fem) + by * 5.0 - uBrow.z * bx * 3.6 + uBrow.w * 2.6 * (1.0 - bx * bx) - 1.0;
    float bt = mix(1.75, 1.05, fem) * smoothstep(1.05, -0.2, bx) * smoothstep(-1.12, -0.86, bx) + 0.25;
    lay(o, uBrowColor * (0.85 + 0.25 * sin(p.x * 3.1 + p.y * 2.0)), edge(abs(p.y - yb) - bt) * step(abs(bx), 1.05));
    return o;
  }
  vec4 drawMouth() {
    vec4 o = vec4(0.0); vec2 p = vF; float fem = uEyeB.z, w = 11.4 * (1.0 + 0.36 * uMouth.y - 0.42 * uMouth.w) * mix(1.0, 0.9, fem), x = p.x / w, ax = min(abs(x), 1.0), k = sqrt(max(0.0, 1.0 - ax * ax));
    float cur = uMouth.z * 4.2 * (x * x - 0.45), op = uMouth.x * 10.5, up = cur + op * mix(0.30, 0.42, uMouth.w) * k, lo = cur - op * mix(0.86, 0.62, uMouth.w) * k;
    float d = max(p.y - up, lo - p.y), in_ = edge(max(d, (abs(x) - 1.0) * w)) * smoothstep(0.02, 0.08, uMouth.x);
    // soft lips
    float lipT = mix(1.3, 2.3, fem); vec3 lip = mix(uSkinTone * vec3(0.86, 0.66, 0.64), vec3(0.80, 0.34, 0.36) * (0.35 + uSkinTone), 0.4 + 0.35 * fem);
    lay(o, lip, 0.9 * edge(max(max(p.y - up - lipT * 0.75 * k, lo - lipT * 1.15 * k - p.y), (abs(x) - 1.0) * w)));
    lay(o, vec3(1.0), 0.16 * fem * edge(length((p - vec2(0.0, lo - 0.9)) / vec2(w * 0.32, 0.5)) - 1.0));
    vec3 m = mix(vec3(0.30, 0.045, 0.06), vec3(0.10, 0.01, 0.02), smoothstep(lo, up, p.y));
    m = mix(m, vec3(0.86, 0.36, 0.38), edge((length((p - vec2(0.0, lo - 0.2)) / vec2(w * 0.62, max(op * 0.42, 0.01))) - 1.0) * 3.0));
    m = mix(m, vec3(0.97, 0.96, 0.93), edge(up - p.y - min(2.3, op * 0.34)) * step(p.y, up) * smoothstep(0.98, 0.82, ax) * (1.0 - 0.75 * uMouth.w));
    lay(o, m, in_);
    float seam = abs(p.y - cur) - mix(0.78, 0.62, fem) * (0.55 + 0.45 * k); lay(o, uSkinTone * vec3(0.36, 0.20, 0.20), edge(max(seam, (abs(x) - 1.0) * w)) * (1.0 - smoothstep(0.03, 0.10, uMouth.x)));
    lay(o, uSkinTone * vec3(0.52, 0.34, 0.32), 0.7 * edge(length(vec2(abs(p.x) - w, (p.y - uMouth.z * 4.2 * 0.55) * 0.8)) - 0.75));
    lay(o, uSkinTone * 0.72, 0.35 * edge(abs(p.y - lo + 3.6) - 0.35) * smoothstep(w * 0.5, 0.0, abs(p.x)));
    return o;
  }`;
export interface FaceLook { female: boolean; eyes: string; brows: string; skin: string }
export function featureMaterial(look: FaceLook): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.42, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const u = {
    uEyeA: { value: new THREE.Vector4(1, 1, 0, 1) }, uEyeB: { value: new THREE.Vector4(0, 0, look.female ? 1 : 0, 0) }, uBrow: { value: new THREE.Vector4() }, uMouth: { value: new THREE.Vector4() },
    uIris: { value: new THREE.Color(look.eyes) }, uBrowColor: { value: new THREE.Color(look.brows).multiplyScalar(0.7) }, uSkinTone: { value: new THREE.Color(look.skin) }, uBlush: { value: 0 },
  };
  m.userData.u = u;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float _eye; varying vec2 vF; varying float vEye;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvF = uv; vEye = _eye;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>${PARS}`).replace('#include <map_fragment>', 'vec4 f = abs(vEye) > 0.5 ? drawEye() : drawMouth(); if (f.a < 0.004) discard; diffuseColor = f;');
  };
  m.customProgramCacheKey = () => 'hearth-face-v2';
  return m;
}

const near = (a: number, b: number, k: number) => a + (b - a) * k;
/** Feelings set by the story, by person, until a moment in time. */
const moods = new Map<string, { f: Feeling; until: number }>();
export const feel = (key: string, f: Feeling, seconds = 5): void => { moods.set(key, { f, until: performance.now() + seconds * 1000 }); };
export function moodOf(key: string): Feeling | null {
  const m = moods.get(key);
  if (m && m.until < performance.now()) { moods.delete(key); return null; }
  return m?.f ?? null;
}
/** The feeling a line of talk carries. */
export function feelingFor(text: string): Feeling {
  const t = text.toLowerCase();
  if (/sorry|sad|miss you|lost|lonely/.test(t)) return 'sad';
  if (/haha|hehe|funny|joke/.test(t)) return 'laughing';
  if (/\bwow\b|\bwhoa\b|surprise|no way/.test(t)) return 'surprised';
  if (/not yet|careful|missing|need/.test(t)) return 'unsure';
  if (/love|beautiful|perfect|gift/.test(t)) return 'love';
  if (/done|passed|well built|proud|nice work|great job/.test(t)) return 'proud';
  if (/party|!.*!/.test(t)) return 'excited';
  if (/hmm|let me|maybe|\bplan\b/.test(t)) return 'thinking';
  return 'happy';
}
/** One person's face over time. */
export class FaceRig {
  private p: FacePose = structuredClone(base);
  private blink = -1; private nextBlink = 1 + Math.random() * 3; private gaze: [number, number] = [0, 0]; private nextGaze = 1; private t = Math.random() * 20;
  /** Small head turns that go with the feeling and with speech, in radians: nod, turn, tilt. */
  readonly head = new THREE.Vector3();
  constructor(private mat: THREE.MeshStandardMaterial, private meshes: THREE.Mesh[]) {}

  update(dt: number, feeling: Feeling, voiceKey: string | null): void {
    const f = FEELINGS[feeling], p = this.p, k = Math.min(1, dt * 9), u = this.mat.userData.u as Record<string, { value: THREE.Vector4 & number }>;
    this.t += dt;
    const talk: MouthShape | null = voiceKey ? mouthNow(voiceKey) : null;
    // Eyes jump between points of rest, and lids fall in time.
    if ((this.nextGaze -= dt) < 0) { this.nextGaze = 0.7 + Math.random() * 2.6; const s = talk ? 0.18 : 0.42; this.gaze = Math.random() < 0.45 ? [0, 0] : [(Math.random() * 2 - 1) * s, (Math.random() * 2 - 1) * s * 0.5]; }
    if ((this.nextBlink -= dt) < 0) { this.nextBlink = Math.random() < 0.16 ? 0.28 : 2 + Math.random() * 3.6; this.blink = 0; }
    let lid = 1;
    if (this.blink >= 0) { this.blink += dt; lid = this.blink < 0.06 ? 1 - this.blink / 0.06 : Math.min(1, (this.blink - 0.08) / 0.11); lid = Math.max(0, lid); if (this.blink > 0.2) this.blink = -1; }
    for (const i of [0, 1] as const) {
      p.open[i] = near(p.open[i], f.open[i], k);
      p.browY[i] = near(p.browY[i], f.browY[i] + (talk ? talk.stress * 0.35 : 0) + Math.sin(this.t * 0.7 + i) * 0.03, k);
      p.look[i] = near(p.look[i], f.look[i] + this.gaze[i], Math.min(1, dt * 26));
    }
    for (const q of ['cheek', 'browTilt', 'browArch', 'pupil', 'blush', 'tear', 'puff'] as const) p[q] = near(p[q], f[q], k);
    // Speech shapes ride on the feeling, so a sad voice still looks sad.
    const mk = Math.min(1, dt * (talk ? 24 : 10));
    p.mouthOpen = near(p.mouthOpen, talk ? talk.open * (0.75 + 0.25 * Math.max(f.mouthOpen, 0.4)) : f.mouthOpen, mk);
    p.mouthWide = near(p.mouthWide, talk ? talk.wide * 0.8 + f.mouthWide * 0.35 : f.mouthWide, mk);
    p.mouthRound = near(p.mouthRound, talk ? talk.round : f.mouthRound, mk);
    p.mouthCurve = near(p.mouthCurve, talk ? f.mouthCurve * 0.7 : f.mouthCurve, k);
    u.uEyeA.value.set(p.open[0] * lid, p.open[1] * lid, p.cheek, p.pupil);
    u.uEyeB.value.x = p.look[0]; u.uEyeB.value.y = p.look[1]; u.uEyeB.value.w = p.tear;
    u.uBrow.value.set(p.browY[0], p.browY[1], p.browTilt, p.browArch);
    u.uMouth.value.set(p.mouthOpen, p.mouthWide, p.mouthCurve, p.mouthRound);
    (u.uBlush as { value: number }).value = p.blush;
    for (const m of this.meshes) { const w = m.morphTargetInfluences; if (!w) continue; w[0] = p.mouthOpen; w[1] = Math.max(0, p.mouthCurve) * 0.9 + p.cheek * 0.3; w[2] = Math.max(0, -p.mouthCurve); w[3] = p.mouthRound; w[4] = p.puff; }
    const s = talk ? talk.stress : 0, h = this.head;
    h.x = near(h.x, (feeling === 'sad' || feeling === 'crying' || feeling === 'sleepy' ? 0.16 : feeling === 'proud' ? -0.08 : 0) + s * 0.07 + Math.sin(this.t * 0.9) * 0.012 - p.look[1] * 0.06, k * 0.6);
    h.y = near(h.y, p.look[0] * 0.16 + Math.sin(this.t * 0.43) * 0.025 + (talk ? Math.sin(this.t * 1.9) * 0.05 : 0), k * 0.35);
    h.z = near(h.z, (feeling === 'thinking' || feeling === 'unsure' ? 0.10 : feeling === 'love' ? -0.09 : 0) + Math.sin(this.t * 0.61) * 0.014, k * 0.35);
  }
}
