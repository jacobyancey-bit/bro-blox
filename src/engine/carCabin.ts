/**
 * Room for heads in cars. Each approved car's roof and glass is measured from underneath (scripts/town_cars.mjs).
 * Hair is eased down below it, and a hat too big for the car rides on the passenger seat.
 */
import * as THREE from 'three';
import roofs from '../data/townRoofs.json';
import { townCar, type ApprovedVehicleId } from './vehicleRules';

interface Roof { x0: number; z0: number; step: number; nx: number; nz: number; h: number[] }
const ROOFS = roofs as unknown as Record<ApprovedVehicleId, Roof>;
/** Seat surface above the avatar's root (avatarPoseRig). */
export const SEAT_THIGH_FT = 1.905;
/** Gap always left under the roof, and the band in which hair is eased down. */
export const ROOF_GAP_FT = 0.04, ROOF_EASE_FT = 0.3;

/** Lowest point of roof or glass over a spot in the car (feet above the ground; 9.99 = open air). */
export function roofAt(id: ApprovedVehicleId, x: number, z: number): number {
  const r = ROOFS[id], i = Math.round((x - r.x0) / r.step), j = Math.round((z - r.z0) / r.step);
  return i < 0 || j < 0 || i >= r.nx || j >= r.nz ? 9.99 : r.h[j * r.nx + i] / 100;
}
/** Where a height ends up under a roof: unchanged well below it, never through it. */
export function underRoof(y: number, roof: number): number {
  const top = roof - ROOF_GAP_FT, from = top - ROOF_EASE_FT;
  return y <= from ? y : top - ROOF_EASE_FT * Math.exp(-(y - from) / ROOF_EASE_FT);
}
/** A hat's size on the head, in feet: how far it rises above the skull and how far out it reaches. */
export interface HatSize { rise: number; reach: number }
/** Close-fitting hats stay on. Anything tall or wide comes off and rides on the seat. */
export const hatStaysOn = (h: HatSize): boolean => h.rise <= 0.1 && h.reach <= 0.72;

const textures = new Map<ApprovedVehicleId, THREE.DataTexture>();
function roofTexture(id: ApprovedVehicleId): THREE.DataTexture {
  const hit = textures.get(id);
  if (hit) return hit;
  const r = ROOFS[id], t = new THREE.DataTexture(Float32Array.from(r.h, (v) => v / 100), r.nx, r.nz, THREE.RedFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  textures.set(id, t);
  return t;
}
/** Makes a material's points stay under the car's roof. `inv` and `fwd` follow the person's root each frame. */
export function keepUnderRoof(m: THREE.Material, id: ApprovedVehicleId, inv: THREE.Matrix4, fwd: THREE.Matrix4): void {
  const r = ROOFS[id], [sx, sy, sz] = townCar(id).driver, was = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = (s, gl) => {
    was.call(m, s, gl);
    Object.assign(s.uniforms, { uRoof: { value: roofTexture(id) }, uRoofBox: { value: new THREE.Vector4(r.x0, r.z0, r.nx * r.step, r.nz * r.step) }, uSeat: { value: new THREE.Vector3(sx, sy - SEAT_THIGH_FT, sz) }, uCabIn: { value: inv }, uCabOut: { value: fwd }, uRoofStep: { value: r.step } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform sampler2D uRoof; uniform vec4 uRoofBox; uniform vec3 uSeat; uniform mat4 uCabIn, uCabOut; uniform float uRoofStep;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        {
          vec3 c = (uCabIn * modelMatrix * vec4(transformed, 1.0)).xyz + uSeat;
          vec2 at = (c.xz - uRoofBox.xy + 0.5 * uRoofStep) / uRoofBox.zw;
          float top = 9.99;
          for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) top = min(top, texture2D(uRoof, at + vec2(float(i), float(j)) * uRoofStep * 0.6 / uRoofBox.zw).r);
          top -= ${ROOF_GAP_FT.toFixed(3)};
          float from = top - ${ROOF_EASE_FT.toFixed(3)};
          if (at.x > 0.0 && at.y > 0.0 && at.x < 1.0 && at.y < 1.0 && c.y > from) {
            c.y = top - ${ROOF_EASE_FT.toFixed(3)} * exp(-(c.y - from) / ${ROOF_EASE_FT.toFixed(3)});
            mvPosition = viewMatrix * uCabOut * vec4(c - uSeat, 1.0);
            gl_Position = projectionMatrix * mvPosition;
          }
        }`);
  };
  m.customProgramCacheKey = () => `${key}|roof`;
}
