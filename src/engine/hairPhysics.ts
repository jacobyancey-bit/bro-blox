/**
 * Pure Nintendo-style hair physics & anti-clipping engine.
 *
 * Responsibilities:
 *   1. Multi-zone sub-stepped damped harmonic spring rig (back, left, right, front bangs, crown/bow)
 *      driven by real head velocity, acceleration follow-through, yaw centrifugal whip, jump float,
 *      snappy landing bounce, stride bob, and cozy ambient breeze.
 *   2. Body, outfit, accessory & world-obstacle collider representation in head-local space:
 *      - Head skull, ears, neck, collar/scarf, torso capsule (adapts to hoodies/coats/shawls)
 *      - Live dynamic left & right shoulder + arm capsules (tracks every arm pose & walk swing)
 *      - Backpack / toolpack collider when equipped
 *      - Hat interior crown tuck (keeps tall/spiky hair from poking through caps, beanies, hats)
 *      - Nearby world walls & solid tile/furniture boxes + floor plane
 *   3. Smooth rest-pose body draping (with neighbor Laplacian displacement relaxation so locks curve
 *      gracefully around shoulders & sleeves instead of flattening) + fast per-frame arc-preserving
 *      vertex deformation & live collision resolution for 3D GLB hair meshes.
 */
import * as THREE from 'three';
import { AVATAR_HEAD_SCALE, AVATAR_RIG, AVATAR_RIG_DIMENSIONS } from './avatarPoseRig';
import { COZY_AVATAR_HEAD } from './avatarFaceLayout';
import type { HairModelFit, LoadedHairModelId } from './hairModels';
import { HAT_HEAD_TOPS } from './avatarModularHair';

// ---------- Collider Primitives (Head-Local Space) ----------

export interface EllipsoidCollider {
  cx: number;
  cy: number;
  cz: number;
  rx: number;
  ry: number;
  rz: number;
  /** Optional minimum/maximum head-local Y region where this collider applies. */
  minY?: number;
}

export interface CapsuleCollider {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  r: number;
}

export interface ObbCollider {
  cx: number;
  cy: number;
  cz: number;
  /** Orthonormal box axes in head-local space (unit length). */
  ux: number; uy: number; uz: number;
  vx: number; vy: number; vz: number;
  wx: number; wy: number; wz: number;
  hx: number; hy: number; hz: number;
}

export interface PlaneCollider {
  /** Unit normal pointing into the allowed (air) half-space, in head-local space. */
  nx: number;
  ny: number;
  nz: number;
  /** Plane offset: valid points satisfy dot(n, p) >= d. */
  d: number;
}

export interface HatCrownConstraint {
  cx: number;
  cy: number;
  cz: number;
  rx: number;
  ry: number;
  rz: number;
  /** Head-local Y above which vertices are tucked inside the hat dome. */
  rimY: number;
}

export interface HairColliderSet {
  ellipsoids: EllipsoidCollider[];
  capsules: CapsuleCollider[];
  obbs: ObbCollider[];
  planes: PlaneCollider[];
  hatCrown: HatCrownConstraint | null;
}

export interface AvatarBodyPoseForHair {
  /** Current arm rotations (from shoulderPivot & elbowPivot) */
  lArmX: number;
  lArmZ: number;
  rArmX: number;
  rArmZ: number;
  lElbowX?: number;
  rElbowX?: number;
  /** Head tilt relative to torso (headRef.rotation) */
  headRotX?: number;
  headRotY?: number;
  headRotZ?: number;
  /** Active outfit / accessory items that expand or add colliders */
  outerItem?: string;
  neckItem?: string;
  backItem?: string;
  headTopItem?: string;
}

export interface WorldBoxObstacle {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

const HEAD_SX = AVATAR_HEAD_SCALE[0];
const HEAD_SY = AVATAR_HEAD_SCALE[1];
const HEAD_SZ = AVATAR_HEAD_SCALE[2];
const HEAD_CY = AVATAR_RIG_DIMENSIONS.headCenterY;

/** Convert a torso-local point to head-local coordinates (undoing head position, rotation, and scale). */
function torsoPointToHeadLocal(
  tx: number,
  ty: number,
  tz: number,
  invHeadQuat: THREE.Quaternion | null
): [number, number, number] {
  let x = tx;
  let y = ty - HEAD_CY;
  let z = tz;
  if (invHeadQuat) {
    _tmpV.set(x, y, z).applyQuaternion(invHeadQuat);
    x = _tmpV.x;
    y = _tmpV.y;
    z = _tmpV.z;
  }
  return [x / HEAD_SX, y / HEAD_SY, z / HEAD_SZ];
}

const _tmpV = new THREE.Vector3();
const _tmpQ = new THREE.Quaternion();
const _tmpQ2 = new THREE.Quaternion();
const _tmpQ3 = new THREE.Quaternion();
const _tmpE = new THREE.Euler();
const _tmpE2 = new THREE.Euler();
const _invHeadQ = new THREE.Quaternion();

/** Extra radial thickness added to the torso when bulky outer layers are worn. */
function outerLayerPad(outerItem?: string): number {
  switch (outerItem) {
    case 'hoodie':
    case 'blazer':
      return 0.065;
    case 'raincoat':
    case 'capelet':
      return 0.095;
    case 'overalls':
    case 'vest':
    case 'shawl':
      return 0.05;
    default:
      return 0.025;
  }
}

/** Hat interior dome constraint so tall/spiky 3D hair never pokes through hats. */
function buildHatConstraint(headTopItem?: string): HatCrownConstraint | null {
  if (!headTopItem || !(HAT_HEAD_TOPS as readonly string[]).includes(headTopItem)) return null;
  switch (headTopItem) {
    case 'cap':
      return { cx: 0, cy: 0.2, cz: -0.02, rx: 0.64, ry: 0.57, rz: 0.63, rimY: 0.21 };
    case 'beanie':
      return { cx: 0, cy: 0.22, cz: -0.04, rx: 0.62, ry: 0.56, rz: 0.6, rimY: 0.23 };
    case 'hardhat':
      return { cx: 0, cy: 0.56, cz: 0, rx: 0.6, ry: 0.58, rz: 0.6, rimY: 0.3 };
    case 'beret':
      return { cx: 0.06, cy: 0.56, cz: -0.02, rx: 0.62, ry: 0.42, rz: 0.58, rimY: 0.36 };
    case 'sunhat':
      return { cx: 0, cy: 0.56, cz: 0, rx: 0.58, ry: 0.42, rz: 0.58, rimY: 0.36 };
    case 'crown':
      return { cx: 0, cy: 0.62, cz: 0, rx: 0.48, ry: 0.32, rz: 0.48, rimY: 0.48 };
    default:
      return null;
  }
}

/**
 * Builds the live head-local collider set for the avatar's head, neck, torso, dynamic shoulders/arms,
 * outfit extras, hat crown constraint, and optional nearby world obstacles.
 */
export function buildAvatarHairColliders(
  pose: AvatarBodyPoseForHair,
  worldObstacles?: readonly WorldBoxObstacle[],
  headWorldMatrix?: THREE.Matrix4 | null,
  groundWorldY?: number | null
): HairColliderSet {
  const hasHeadRot = !!(pose.headRotX || pose.headRotY || pose.headRotZ);
  let invQ: THREE.Quaternion | null = null;
  if (hasHeadRot) {
    _tmpE.set(pose.headRotX ?? 0, pose.headRotY ?? 0, pose.headRotZ ?? 0, 'XYZ');
    _invHeadQ.setFromEuler(_tmpE).invert();
    invQ = _invHeadQ;
  }

  const pad = outerLayerPad(pose.outerItem);
  const D = AVATAR_RIG_DIMENSIONS;

  const ellipsoids: EllipsoidCollider[] = [
    // 1. Head skull (matches CozyAvatar head sphere: radius 0.54, scale [1.06, 0.98, 1.0] + hair clearance)
    {
      cx: 0,
      cy: 0,
      cz: 0,
      rx: COZY_AVATAR_HEAD.radius * 1.06 + 0.016,
      ry: COZY_AVATAR_HEAD.radius * COZY_AVATAR_HEAD.scaleY + 0.014,
      rz: COZY_AVATAR_HEAD.radius + 0.016,
    },
    // 1b. Side ears (matches CozyAvatar ear spheres at ±0.55, -0.02, -0.02 so long hair flows over them cleanly)
    {
      cx: -0.53,
      cy: -0.02,
      cz: -0.02,
      rx: 0.125,
      ry: 0.155,
      rz: 0.12,
    },
    {
      cx: 0.53,
      cy: -0.02,
      cz: -0.02,
      rx: 0.125,
      ry: 0.155,
      rz: 0.12,
    },
    // 2. Neck & collar (prevents hair from cutting into the throat/turtleneck)
    {
      cx: 0,
      cy: (D.neckY - HEAD_CY) / HEAD_SY,
      cz: 0,
      rx: 0.21,
      ry: 0.2,
      rz: 0.21,
    },
    {
      cx: 0,
      cy: (D.collarY - HEAD_CY) / HEAD_SY,
      cz: 0,
      rx: pose.neckItem === 'scarf' ? 0.42 : 0.31,
      ry: pose.neckItem === 'scarf' ? 0.19 : 0.11,
      rz: pose.neckItem === 'scarf' ? 0.42 : 0.29,
    },
  ];

  // Upper chest / upper torso ellipsoid (transformed by head tilt)
  const [tcx, tcy, tcz] = torsoPointToHeadLocal(0, D.torsoCenterY + 0.14, 0, invQ);
  ellipsoids.push({
    cx: tcx,
    cy: tcy,
    cz: tcz,
    rx: (D.torsoRadius * D.torsoScaleX + pad + 0.04) / HEAD_SX,
    ry: (D.torsoCylLength * 0.5 + D.torsoRadius + 0.04) / HEAD_SY,
    rz: (D.torsoRadius * D.torsoScaleZ + pad + 0.05) / HEAD_SZ,
  });

  // Lower torso / hip capsule coverage (for very long styles)
  const [ltx, lty, ltz] = torsoPointToHeadLocal(0, D.torsoCenterY - 0.34, 0, invQ);
  ellipsoids.push({
    cx: ltx,
    cy: lty,
    cz: ltz,
    rx: (D.torsoRadius * D.torsoScaleX + pad + 0.05) / HEAD_SX,
    ry: (D.torsoRadius + 0.18) / HEAD_SY,
    rz: (D.torsoRadius * D.torsoScaleZ + pad + 0.055) / HEAD_SZ,
  });

  // Hoodie resting hood bump on upper back
  if (pose.outerItem === 'hoodie') {
    const [hx, hy, hz] = torsoPointToHeadLocal(0, D.collarY - 0.04, -0.26, invQ);
    ellipsoids.push({
      cx: hx,
      cy: hy,
      cz: hz,
      rx: 0.38,
      ry: 0.25,
      rz: 0.33,
    });
  }

  // 3. Dynamic Left & Right Articulated Upper-Arm + Forearm Capsules (live with shoulder & elbow bends!)
  const capsules: CapsuleCollider[] = [];
  const arms: [readonly [number, number, number], number, number, number, number][] = [
    [AVATAR_RIG.shoulderL, pose.lArmX, pose.lArmZ, pose.lElbowX ?? 0, -1],
    [AVATAR_RIG.shoulderR, pose.rArmX, pose.rArmZ, pose.rElbowX ?? 0, 1],
  ];
  for (const [shoulder, rotX, rotZ, elbowX, side] of arms) {
    _tmpE.set(rotX, 0, rotZ, 'XYZ');
    _tmpQ.setFromEuler(_tmpE);

    // Shoulder dome center tucked slightly inward toward torso so side hair drapes cleanly OVER the outside
    const shX = shoulder[0] - side * 0.06;
    const shY = shoulder[1] - 0.04;
    const shZ = shoulder[2];
    const [ax, ay, az] = torsoPointToHeadLocal(shX, shY, shZ, invQ);

    // Elbow pivot in torso-local space
    _tmpV.set(0, -AVATAR_RIG.upperArmLength, 0).applyQuaternion(_tmpQ);
    const elTx = shoulder[0] - side * 0.03 + _tmpV.x;
    const elTy = shoulder[1] + _tmpV.y;
    const elTz = shoulder[2] + _tmpV.z;
    const [ex, ey, ez] = torsoPointToHeadLocal(elTx, elTy, elTz, invQ);

    // Forearm vector rotated by shoulder * elbow
    _tmpE2.set(elbowX, 0, 0, 'XYZ');
    _tmpQ2.copy(_tmpQ).multiply(_tmpQ3.setFromEuler(_tmpE2));
    _tmpV.set(0, -AVATAR_RIG.forearmLength * 0.9, 0).applyQuaternion(_tmpQ2);
    const [wx, wy, wz] = torsoPointToHeadLocal(elTx + _tmpV.x, elTy + _tmpV.y, elTz + _tmpV.z, invQ);

    // Shoulder bulge ellipsoid
    ellipsoids.push({
      cx: ax,
      cy: ay,
      cz: az,
      rx: (AVATAR_RIG.shoulderRadius + 0.105) / HEAD_SX,
      ry: (AVATAR_RIG.shoulderRadius * 1.12 + 0.065) / HEAD_SY,
      rz: (AVATAR_RIG.shoulderRadius + 0.065) / HEAD_SZ,
    });

    const sleeveR = (AVATAR_RIG.sleeveRadius + 0.085) / HEAD_SX;
    // Upper arm capsule (shoulder -> elbow)
    capsules.push({ ax, ay, az, bx: ex, by: ey, bz: ez, r: sleeveR });
    // Forearm capsule (elbow -> wrist)
    capsules.push({ ax: ex, ay: ey, az: ez, bx: wx, by: wy, bz: wz, r: sleeveR * 0.94 });
  }

  // 4. Back accessory collider (backpack / toolpack)
  const obbs: ObbCollider[] = [];
  if (pose.backItem === 'backpack' || pose.backItem === 'toolpack') {
    const [bx, by, bz] = torsoPointToHeadLocal(0, D.torsoCenterY + 0.14, -(D.torsoRadius * D.torsoScaleZ + 0.24), invQ);
    obbs.push({
      cx: bx,
      cy: by,
      cz: bz,
      ux: 1, uy: 0, uz: 0,
      vx: 0, vy: 1, vz: 0,
      wx: 0, wy: 0, wz: 1,
      hx: 0.44 / HEAD_SX,
      hy: 0.5 / HEAD_SY,
      hz: 0.24 / HEAD_SZ,
    });
  }

  // 5. Nearby world walls / furniture / solid objects transformed into head-local OBBs
  const planes: PlaneCollider[] = [];
  if (headWorldMatrix) {
    const invHeadWorld = _invWorldMat.copy(headWorldMatrix).invert();

    // Extract head-local basis vectors of world axes (handles head scale cleanly)
    const e = invHeadWorld.elements;
    const axX = e[0], axY = e[1], axZ = e[2];
    const ayX = e[4], ayY = e[5], ayZ = e[6];
    const azX = e[8], azY = e[9], azZ = e[10];
    const lenX = Math.hypot(axX, axY, axZ) || 1;
    const lenY = Math.hypot(ayX, ayY, ayZ) || 1;
    const lenZ = Math.hypot(azX, azY, azZ) || 1;
    const ux = axX / lenX, uy = axY / lenX, uz = axZ / lenX;
    const vx = ayX / lenY, vy = ayY / lenY, vz = ayZ / lenY;
    const wx = azX / lenZ, wy = azY / lenZ, wz = azZ / lenZ;

    if (worldObstacles && worldObstacles.length > 0) {
      const margin = 0.08;
      for (let i = 0; i < worldObstacles.length; i++) {
        const b = worldObstacles[i];
        const wcx = (b.minX + b.maxX) * 0.5;
        const wcy = (b.minY + b.maxY) * 0.5;
        const wcz = (b.minZ + b.maxZ) * 0.5;
        _tmpV.set(wcx, wcy, wcz).applyMatrix4(invHeadWorld);
        const hx = ((b.maxX - b.minX) * 0.5 + margin) * lenX;
        const hy = ((b.maxY - b.minY) * 0.5 + margin) * lenY;
        const hz = ((b.maxZ - b.minZ) * 0.5 + margin) * lenZ;
        // Broad-phase reject anything far from the hair volume (radius ~2.4 head-local units)
        const maxExtent = Math.max(hx, hy, hz) + 2.4;
        if (Math.abs(_tmpV.x) > maxExtent || Math.abs(_tmpV.y) > maxExtent || Math.abs(_tmpV.z) > maxExtent) {
          continue;
        }
        obbs.push({
          cx: _tmpV.x,
          cy: _tmpV.y,
          cz: _tmpV.z,
          ux, uy, uz,
          vx, vy, vz,
          wx, wy, wz,
          hx, hy, hz,
        });
      }
    }

    // Ground plane (prevents hair dipping below floor when lying or floor-sitting)
    if (typeof groundWorldY === 'number' && Number.isFinite(groundWorldY)) {
      _tmpV.set(headWorldMatrix.elements[12], groundWorldY + 0.06, headWorldMatrix.elements[14]).applyMatrix4(invHeadWorld);
      planes.push({
        nx: vx,
        ny: vy,
        nz: vz,
        d: vx * _tmpV.x + vy * _tmpV.y + vz * _tmpV.z,
      });
    }
  }

  return {
    ellipsoids,
    capsules,
    obbs,
    planes,
    hatCrown: buildHatConstraint(pose.headTopItem),
  };
}

const _invWorldMat = new THREE.Matrix4();

// ---------- Single-Point Collision Resolution ----------

/**
 * Resolves a single head-local point against all body & world colliders.
 * Writes the resolved position back into `out` and returns true if any push-out occurred.
 */
export function resolvePointVsHairColliders(
  px: number,
  py: number,
  pz: number,
  colliders: HairColliderSet,
  out: [number, number, number],
  applyHatTuck = true
): boolean {
  let x = px;
  let y = py;
  let z = pz;
  let anyHit = false;

  const ells = colliders.ellipsoids;
  const caps = colliders.capsules;
  const obbs = colliders.obbs;
  const planes = colliders.planes;

  // Up to 3 fast solver passes to resolve multi-collider corners (e.g. raised arm meeting torso/shoulder)
  for (let iter = 0; iter < 3; iter++) {
    let iterHit = false;

    // 1. Ellipsoids (head, neck, collar, torso, shoulders)
    for (let i = 0; i < ells.length; i++) {
      const e = ells[i];
      if (e.minY !== undefined && y < e.minY) continue;
      const dx = (x - e.cx) / e.rx;
      const dy = (y - e.cy) / e.ry;
      const dz = (z - e.cz) / e.rz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < 1.0) {
        iterHit = true;
        const d = Math.sqrt(d2);
        if (d > 1e-5) {
          const inv = 1.0 / d;
          x = e.cx + dx * inv * e.rx;
          y = e.cy + dy * inv * e.ry;
          z = e.cz + dz * inv * e.rz;
        } else {
          const sx = x >= 0 ? 1 : -1;
          x = e.cx + sx * e.rx;
        }
      }
    }

    // 2. Dynamic arm capsules
    for (let i = 0; i < caps.length; i++) {
      const c = caps[i];
      const abx = c.bx - c.ax;
      const aby = c.by - c.ay;
      const abz = c.bz - c.az;
      const abLenSq = abx * abx + aby * aby + abz * abz;
      let t = 0;
      if (abLenSq > 1e-6) {
        t = ((x - c.ax) * abx + (y - c.ay) * aby + (z - c.az) * abz) / abLenSq;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
      }
      const qx = c.ax + abx * t;
      const qy = c.ay + aby * t;
      const qz = c.az + abz * t;
      const dx = x - qx;
      const dy = y - qy;
      const dz = z - qz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < c.r * c.r) {
        iterHit = true;
        const d = Math.sqrt(d2);
        if (d > 1e-5) {
          const push = c.r / d;
          x = qx + dx * push;
          y = qy + dy * push;
          z = qz + dz * push;
        } else {
          x = qx + (qx >= 0 ? c.r : -c.r);
        }
      }
    }

    // 3. OBBs (backpack + nearby world walls/furniture)
    // Always push toward the avatar's head-facing side of thin walls/objects so hair never pops through to the far side!
    for (let i = 0; i < obbs.length; i++) {
      const o = obbs[i];
      const rx = x - o.cx;
      const ry = y - o.cy;
      const rz = z - o.cz;
      const lx = rx * o.ux + ry * o.uy + rz * o.uz;
      const ly = rx * o.vx + ry * o.vy + rz * o.vz;
      const lz = rx * o.wx + ry * o.wy + rz * o.wz;
      if (Math.abs(lx) >= o.hx || Math.abs(ly) >= o.hy || Math.abs(lz) >= o.hz) continue;

      iterHit = true;
      // Head origin (0,0,0) expressed in box-local coordinates determines which face faces the avatar
      const headLx = -(o.cx * o.ux + o.cy * o.uy + o.cz * o.uz);
      const headLy = -(o.cx * o.vx + o.cy * o.vy + o.cz * o.vz);
      const headLz = -(o.cx * o.wx + o.cy * o.wy + o.cz * o.wz);

      // Signed distance to the head-facing surface along each box axis
      const dirX = Math.abs(headLx) > o.hx * 0.5 ? (headLx >= 0 ? 1 : -1) : (lx >= 0 ? 1 : -1);
      const dirY = Math.abs(headLy) > o.hy * 0.5 ? (headLy >= 0 ? 1 : -1) : (ly >= 0 ? 1 : -1);
      const dirZ = Math.abs(headLz) > o.hz * 0.5 ? (headLz >= 0 ? 1 : -1) : (lz >= 0 ? 1 : -1);

      const pushX = dirX > 0 ? o.hx - lx : o.hx + lx;
      const pushY = dirY > 0 ? o.hy - ly : o.hy + ly;
      const pushZ = dirZ > 0 ? o.hz - lz : o.hz + lz;

      // Prefer pushing along the axis the head actually lies outside of (keeps wall deflections strictly on the avatar's side)
      const headOutX = Math.abs(headLx) > o.hx;
      const headOutZ = Math.abs(headLz) > o.hz;
      const headOutY = Math.abs(headLy) > o.hy;
      const scoreX = pushX + (headOutX ? 0 : 10);
      const scoreY = pushY + (headOutY ? 0 : 10);
      const scoreZ = pushZ + (headOutZ ? 0 : 10);

      if (scoreX <= scoreY && scoreX <= scoreZ) {
        const s = dirX * pushX;
        x += o.ux * s; y += o.uy * s; z += o.uz * s;
      } else if (scoreZ <= scoreX && scoreZ <= scoreY) {
        const s = dirZ * pushZ;
        x += o.wx * s; y += o.wy * s; z += o.wz * s;
      } else {
        const s = dirY * pushY;
        x += o.vx * s; y += o.vy * s; z += o.vz * s;
      }
    }

    // 4. Ground / half-space planes
    for (let i = 0; i < planes.length; i++) {
      const pl = planes[i];
      const dist = pl.nx * x + pl.ny * y + pl.nz * z - pl.d;
      if (dist < 0) {
        iterHit = true;
        x -= pl.nx * dist;
        y -= pl.ny * dist;
        z -= pl.nz * dist;
      }
    }

    // 5. Hat interior crown tuck (pulls tall/spiky crown hair neatly inside caps/beanies)
    if (applyHatTuck && colliders.hatCrown) {
      const h = colliders.hatCrown;
      if (y > h.rimY) {
        const dx = (x - h.cx) / h.rx;
        const dy = (y - h.cy) / h.ry;
        const dz = (z - h.cz) / h.rz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > 1.0) {
          iterHit = true;
          const inv = 1.0 / Math.sqrt(d2);
          x = h.cx + dx * inv * h.rx;
          y = h.cy + dy * inv * h.ry;
          z = h.cz + dz * inv * h.rz;
        }
      }
    }

    if (!iterHit) break;
    anyHit = true;
  }

  out[0] = x;
  out[1] = y;
  out[2] = z;
  return anyHit;
}

// ---------- Nintendo Spring-Damper Hair Rig ----------

interface Spring2D {
  /** Pitch/forward-back swing (radians) */
  x: number;
  vx: number;
  /** Roll/side-to-side swing (radians) */
  z: number;
  vz: number;
  /** Vertical bounce / float / fluff offset (head-local units) */
  y: number;
  vy: number;
  stiffness: number;
  damping: number;
  maxSwing: number;
}

export interface HairMotionInput {
  /** Head world position this frame */
  headPos: THREE.Vector3;
  /** Head world quaternion this frame */
  headQuat: THREE.Quaternion;
  /** Frame delta seconds */
  dt: number;
  /** Elapsed clock seconds (for gentle ambient breeze) */
  time: number;
  /** Optional gameplay animation hints (improves stride rhythm & jump/land crispness) */
  isMoving?: boolean;
  isRunning?: boolean;
  isJumping?: boolean;
  walkPhase?: number;
  /** Smooth 0..1 run blend (avoids boolean snaps in stride hair bounce) */
  runBlend?: number;
  /** Short hairstyles use a stiffer, faster-settling spring (~0.25s); long styles flow looser (~0.5s). */
  styleLength?: 'short' | 'long';
  /** Deterministic frozen mode (gallery snapshots): snaps all springs to 0 with no wind. */
  frozen?: boolean;
}

export interface HairSpringOutput {
  /** Back hair curtain / ponytail swing (pitchX, rollZ, verticalLiftY, outwardFlare) */
  backPitch: number;
  backRoll: number;
  backLift: number;
  /** Left side locks / left twin tail */
  leftPitch: number;
  leftRoll: number;
  leftLift: number;
  /** Right side locks / right twin tail */
  rightPitch: number;
  rightRoll: number;
  rightLift: number;
  /** Front bangs (stiffer, clamped so eyes stay 100% clear) */
  frontPitch: number;
  frontRoll: number;
  frontLift: number;
  /** Crown / bow playful bounce & outward fluff on landing/spin */
  bowPitch: number;
  bowRoll: number;
  fluff: number;
}

const SPRING_MAX_SUBSTEP = 1 / 180;
const SPRING_MAX_DT = 0.08;
const TELEPORT_RESET_DIST = 2.5;

function stepSpringAxis(
  val: number,
  vel: number,
  target: number,
  stiffness: number,
  damping: number,
  h: number
): [number, number] {
  const acc = -stiffness * (val - target) - damping * vel;
  const nv = vel + acc * h;
  const nx = val + nv * h;
  return [nx, nv];
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Stateful Nintendo-feel 5-zone spring physics rig.
 * One instance per live avatar; drives both 3D GLB hair deformation and procedural hair/bow groups.
 */
export class NintendoHairSpringRig {
  private initialized = false;
  private prevPos = new THREE.Vector3();
  private prevFwd = new THREE.Vector3(0, 0, 1);
  private prevVelLocal = new THREE.Vector3();
  private wasAirborne = false;
  private prevWorldVy = 0;

  // Underdamped Nintendo springs (ζ ≈ 0.36–0.44): snappy, bouncy follow-through with cute settle
  // Back maxSwing capped at 0.58 rad (~33°) so long hair trails gracefully instead of lifting horizontally
  private back: Spring2D = { x: 0, vx: 0, z: 0, vz: 0, y: 0, vy: 0, stiffness: 82, damping: 6.8, maxSwing: 0.58 };
  private left: Spring2D = { x: 0, vx: 0, z: 0, vz: 0, y: 0, vy: 0, stiffness: 96, damping: 7.4, maxSwing: 0.52 };
  private right: Spring2D = { x: 0, vx: 0, z: 0, vz: 0, y: 0, vy: 0, stiffness: 96, damping: 7.4, maxSwing: 0.52 };
  private front: Spring2D = { x: 0, vx: 0, z: 0, vz: 0, y: 0, vy: 0, stiffness: 190, damping: 15.0, maxSwing: 0.14 };
  private bow: Spring2D = { x: 0, vx: 0, z: 0, vz: 0, y: 0, vy: 0, stiffness: 145, damping: 8.6, maxSwing: 0.42 };
  private fluffVal = 0;
  private fluffVel = 0;

  private tmpVelW = new THREE.Vector3();
  private tmpVelL = new THREE.Vector3();
  private tmpInvQ = new THREE.Quaternion();
  private tmpFwd = new THREE.Vector3();

  reset(): void {
    this.initialized = false;
    this.prevVelLocal.set(0, 0, 0);
    this.wasAirborne = false;
    this.prevWorldVy = 0;
    for (const s of [this.back, this.left, this.right, this.front, this.bow]) {
      s.x = s.vx = s.z = s.vz = s.y = s.vy = 0;
    }
    this.fluffVal = 0;
    this.fluffVel = 0;
  }

  /** Inject an explicit impulse (useful for tests or special emotes/landings). */
  impulse(backPitchVel: number, sideRollVel: number, verticalVel: number, fluffVel = 0): void {
    this.back.vx += backPitchVel;
    this.back.vz += sideRollVel;
    this.back.vy += verticalVel;
    this.left.vx += backPitchVel * 0.85;
    this.left.vz += sideRollVel * 0.9 - fluffVel * 0.5;
    this.left.vy += verticalVel;
    this.right.vx += backPitchVel * 0.85;
    this.right.vz += sideRollVel * 0.9 + fluffVel * 0.5;
    this.right.vy += verticalVel;
    this.front.vx += backPitchVel * 0.28;
    this.front.vy += verticalVel * 0.35;
    this.bow.vx += backPitchVel * 1.15;
    this.bow.vz += sideRollVel * 1.15;
    this.fluffVel += fluffVel;
  }

  step(input: HairMotionInput): HairSpringOutput {
    if (input.frozen) {
      this.reset();
      return this.snapshot();
    }

    const dt = clamp(input.dt, 0, SPRING_MAX_DT);
    this.tmpFwd.set(0, 0, 1).applyQuaternion(input.headQuat);

    if (!this.initialized || dt <= 1e-6) {
      this.prevPos.copy(input.headPos);
      this.prevFwd.copy(this.tmpFwd);
      this.initialized = true;
      return this.snapshot();
    }

    // Detect teleports / warps so hair never explodes on spawn or teleport
    const moveDist = this.tmpVelW.subVectors(input.headPos, this.prevPos).length();
    if (moveDist > TELEPORT_RESET_DIST) {
      this.prevPos.copy(input.headPos);
      this.prevFwd.copy(this.tmpFwd);
      this.prevVelLocal.set(0, 0, 0);
      return this.snapshot();
    }

    // 1. Head linear velocity in world & head-local space (+Z = forward, +Y = up, +X = right)
    this.tmpVelW.divideScalar(dt);
    const worldVy = this.tmpVelW.y;
    this.tmpInvQ.copy(input.headQuat).invert();
    this.tmpVelL.copy(this.tmpVelW).applyQuaternion(this.tmpInvQ);

    // Clamp extreme velocities (e.g., collision push-outs)
    const vx = clamp(this.tmpVelL.x, -18, 18);
    const vy = clamp(this.tmpVelL.y, -24, 24);
    const vz = clamp(this.tmpVelL.z, -18, 18);

    // 2. Linear acceleration (follow-through impulse on sudden starts, stops, run bounce & jumps!)
    const ax = clamp((vx - this.prevVelLocal.x) / dt, -75, 75);
    const ay = clamp((vy - this.prevVelLocal.y) / dt, -85, 85);
    const az = clamp((vz - this.prevVelLocal.z) / dt, -75, 75);
    this.prevVelLocal.set(vx, vy, vz);

    // 3. Yaw angular velocity (turning / twirling whip + centrifugal flare!)
    const prevYaw = Math.atan2(this.prevFwd.x, this.prevFwd.z);
    const currYaw = Math.atan2(this.tmpFwd.x, this.tmpFwd.z);
    let dYaw = currYaw - prevYaw;
    if (dYaw > Math.PI) dYaw -= Math.PI * 2;
    if (dYaw < -Math.PI) dYaw += Math.PI * 2;
    const yawRate = clamp(dYaw / dt, -14, 14); // + = turning left (CCW), - = turning right (CW)

    this.prevPos.copy(input.headPos);
    this.prevFwd.copy(this.tmpFwd);

    // 4. Landing impact detection (juicy Nintendo squash-bounce + hair puff!)
    const airborne = !!input.isJumping || worldVy < -2.2 || worldVy > 2.8;
    const landedHard = (this.wasAirborne && !airborne && this.prevWorldVy < -2.0) || (this.prevWorldVy < -4.5 && worldVy >= -0.8);
    if (landedHard) {
      const strength = clamp(Math.abs(this.prevWorldVy) / 14, 0.35, 1.35);
      // Downward follow-through + cute outward Nintendo fluff pop!
      this.impulse(1.6 * strength, 0, -1.8 * strength, 2.2 * strength);
    }
    this.wasAirborne = airborne;
    this.prevWorldVy = worldVy;

    // 5. Compute Nintendo target deflections (blended continuously via runRatio, never boolean snaps)
    const horizSpeed = Math.hypot(vx, vz);
    const runRatio = input.runBlend !== undefined ? clamp(input.runBlend, 0, 1) : clamp(horizSpeed / 13.5, 0, 1);
    const phase = input.walkPhase ?? input.time * 7.5;
    const t = input.time;

    // Cozy ambient breeze (gentle layered sine waves so idle hair feels alive without jitter)
    const windZ = (Math.sin(t * 1.45) * 0.6 + Math.sin(t * 2.7 + 1.1) * 0.4) * 0.028;
    const windX = (Math.cos(t * 1.15 + 0.5) * 0.65 + Math.sin(t * 2.3) * 0.35) * 0.022;

    // Stride cadence bounce when walking / running (smoothly scaled by runRatio)
    const strideBob = input.isMoving
      ? Math.abs(Math.sin(phase - 0.35)) * (0.075 + 0.065 * runRatio)
      : 0;
    const strideSway = input.isMoving
      ? Math.sin(phase - 0.3) * (0.05 + 0.045 * runRatio)
      : 0;

    // Forward velocity trails hair backward (+pitch tilts hanging -Y locks toward -Z)
    // Sudden deceleration (az < 0) swings hair forward cleanly; capped <= 33° so long layers never flatten horizontally
    const dragPitch = clamp(vz * 0.032 + az * 0.006, -0.4, 0.44);
    // Side velocity + turn whip (turning left (+yawRate) whips hanging hair right (+X -> +roll))
    const sideWhip = clamp(-vx * 0.034 - ax * 0.0055 + yawRate * 0.095, -0.46, 0.46);
    // Centrifugal flare when spinning/twirling or falling fast!
    const centrifugal = clamp(Math.abs(yawRate) * 0.048, 0, 0.28);
    // Airborne float + vertical head acceleration follow-through (upward takeoff dips down, landing/bounce lifts)
    const accelBounceY = clamp(-ay * 0.0042, -0.1, 0.12);
    const fallFloat = vy < -0.5 ? clamp((-vy - 0.5) * 0.024, 0, 0.22) : clamp(-vy * 0.008, -0.09, 0.04);
    const vertLift = clamp(fallFloat + accelBounceY, -0.12, 0.24);
    const targetFluff = clamp(centrifugal * 0.9 + Math.max(0, vertLift) * 0.85 + runRatio * 0.05, 0, 0.3);

    // Zone targets:
    // Back curtain / ponytail: trails back (<= ~33°), lifts on run/fall, sways with stride & turn whip
    const backTargetX = clamp(dragPitch + strideBob * 0.7 + Math.max(0, vertLift) * 0.75 + windZ, -0.32, 0.52);
    const backTargetZ = clamp(sideWhip + strideSway + windX, -0.42, 0.42);
    const backTargetY = clamp(vertLift + strideBob * 0.3, -0.1, 0.2);

    // Left & Right side locks: sway together with drag/whip AND flare outward on spin/fall/run!
    const sideOutFlare = centrifugal + Math.max(0, vertLift) * 0.5 + runRatio * 0.05;
    const leftTargetX = clamp(dragPitch * 0.9 + strideBob * 0.65 + windZ * 0.9, -0.3, 0.46);
    const leftTargetZ = clamp(sideWhip - sideOutFlare + strideSway * 0.8 + windX, -0.48, 0.34);
    const leftTargetY = clamp(vertLift * 0.85 + strideBob * 0.25, -0.09, 0.18);

    const rightTargetX = clamp(dragPitch * 0.9 + strideBob * 0.65 + windZ * 0.9, -0.3, 0.46);
    const rightTargetZ = clamp(sideWhip + sideOutFlare + strideSway * 0.8 + windX, -0.34, 0.48);
    const rightTargetY = clamp(vertLift * 0.85 + strideBob * 0.25, -0.09, 0.18);

    // Front bangs: crisp subtle micro-bounce, clamped upward/backward so bangs NEVER drop into eyes
    const frontTargetX = clamp(dragPitch * 0.22 + Math.max(0, vertLift) * 0.35 + windZ * 0.35, -0.06, 0.14);
    const frontTargetZ = clamp(sideWhip * 0.24 + windX * 0.4, -0.11, 0.11);
    const frontTargetY = clamp(vertLift * 0.3 + strideBob * 0.14, -0.02, 0.07);

    // Bow / crown accessory: joyful extra springy Nintendo bounce
    const bowTargetX = clamp(dragPitch * 0.48 + strideBob * 0.8 + vertLift * 0.9 + windZ * 0.7, -0.22, 0.36);
    const bowTargetZ = clamp(sideWhip * 0.55 + strideSway * 0.8 + windX * 0.8, -0.32, 0.32);

    // 6. Fixed-substep semi-implicit Euler integration (short styles stiffer/faster settle ~0.24s; long ~0.5s)
    const isShort = input.styleLength === 'short';
    const stiffMult = isShort ? 2.6 : 1.0;
    const dampMult = isShort ? 3.1 : 1.0;
    let rem = dt;
    while (rem > 1e-7) {
      const h = Math.min(SPRING_MAX_SUBSTEP, rem);
      this.stepSpring(this.back, backTargetX, backTargetZ, backTargetY, h, stiffMult, dampMult);
      this.stepSpring(this.left, leftTargetX, leftTargetZ, leftTargetY, h, stiffMult, dampMult);
      this.stepSpring(this.right, rightTargetX, rightTargetZ, rightTargetY, h, stiffMult, dampMult);
      this.stepSpring(this.front, frontTargetX, frontTargetZ, frontTargetY, h, stiffMult, dampMult);
      this.stepSpring(this.bow, bowTargetX, bowTargetZ, 0, h, 1.0, 1.0);
      const [nf, nfv] = stepSpringAxis(this.fluffVal, this.fluffVel, targetFluff, 110 * stiffMult, 8.2 * dampMult, h);
      this.fluffVal = clamp(nf, -0.08, 0.38);
      this.fluffVel = nfv;
      rem -= h;
    }

    return this.snapshot();
  }

  private stepSpring(
    s: Spring2D,
    tx: number,
    tz: number,
    ty: number,
    h: number,
    stiffMult = 1,
    dampMult = 1
  ): void {
    const k = s.stiffness * stiffMult;
    const d = s.damping * dampMult;
    [s.x, s.vx] = stepSpringAxis(s.x, s.vx, tx, k, d, h);
    [s.z, s.vz] = stepSpringAxis(s.z, s.vz, tz, k, d, h);
    [s.y, s.vy] = stepSpringAxis(s.y, s.vy, ty, k * 1.15, d * 1.05, h);
    s.x = clamp(s.x, -s.maxSwing, s.maxSwing);
    s.z = clamp(s.z, -s.maxSwing, s.maxSwing);
    s.y = clamp(s.y, -0.14, 0.28);
  }

  snapshot(): HairSpringOutput {
    return {
      backPitch: this.back.x,
      backRoll: this.back.z,
      backLift: this.back.y,
      leftPitch: this.left.x,
      leftRoll: this.left.z,
      leftLift: this.left.y,
      rightPitch: this.right.x,
      rightRoll: this.right.z,
      rightLift: this.right.y,
      frontPitch: this.front.x,
      frontRoll: this.front.z,
      frontLift: this.front.y,
      bowPitch: this.bow.x,
      bowRoll: this.bow.z,
      fluff: this.fluffVal,
    };
  }
}

// ---------- 3D GLB Hair Mesh Skinning, Smooth Rest-Draping & Live Deformation ----------

export interface HairMeshSkinData {
  /** Number of vertices in this mesh */
  vertexCount: number;
  /** Original mesh-local rest positions */
  origLocalPos: Float32Array;
  /** Pre-draped head-local rest positions (smoothly cleared over standing neck/shoulders/torso/arms) */
  drapedHeadPos: Float32Array;
  /** 1 if this vertex originates inside the opaque head skull (inner cap lining — keep tucked, never pop out through face). */
  isScalpInterior: Uint8Array;
  /** Per-vertex flexibility [0..1] (0 = scalp root anchored to skull, 1 = free-flowing tips) */
  flex: Float32Array;
  /** Per-vertex smooth zone weights (sum to 1): [wBack, wLeft, wRight, wFront] packed as v*4 */
  zoneWeights: Float32Array;
  /** Swing pivot Y in head-local space for each vertex */
  pivotY: Float32Array;
  /** Fit parameters that `drapedHeadPos` was baked with */
  fitKey: string;
}

/** Per-model physics tuning (short styles stay snappy & structured; long & twin-tail styles flow freely). */
export const HAIR_MODEL_PHYSICS_PROFILE: Record<
  LoadedHairModelId,
  { flexScale: number; rootY: number; fullFlexY: number; tipBonus: number }
> = {
  mint_bob: { flexScale: 0.34, rootY: 0.28, fullFlexY: -0.4, tipBonus: 0.08 },
  mint_short_shag: { flexScale: 0.36, rootY: 0.36, fullFlexY: -0.22, tipBonus: 0.08 },
  mint_spiky: { flexScale: 0.42, rootY: 0.34, fullFlexY: -0.42, tipBonus: 0.12 },
  mint_long_layered: { flexScale: 1.0, rootY: 0.18, fullFlexY: -1.15, tipBonus: 0.15 },
  mint_long_anime: { flexScale: 1.05, rootY: 0.2, fullFlexY: -1.15, tipBonus: 0.15 },
  mint_twin_tails: { flexScale: 1.15, rootY: 0.24, fullFlexY: -1.05, tipBonus: 0.22 },
};

function fitCacheKey(fit: HairModelFit): string {
  return `${fit.scale.toFixed(4)}_${fit.stretchY.toFixed(4)}_${fit.offsetY.toFixed(4)}_${fit.offsetZ.toFixed(4)}_${fit.rotY.toFixed(4)}`;
}

function meshToHeadLocal(
  mx: number,
  my: number,
  mz: number,
  fit: HairModelFit,
  cosR: number,
  sinR: number,
  out: [number, number, number]
): void {
  const sx = mx * fit.scale;
  const sy = my * fit.scale * fit.stretchY;
  const sz = mz * fit.scale;
  out[0] = sx * cosR + sz * sinR;
  out[1] = sy + fit.offsetY;
  out[2] = -sx * sinR + sz * cosR + fit.offsetZ;
}

function headToMeshLocal(
  hx: number,
  hy: number,
  hz: number,
  fit: HairModelFit,
  cosR: number,
  sinR: number,
  out: [number, number, number]
): void {
  const dx = hx;
  const dy = hy - fit.offsetY;
  const dz = hz - fit.offsetZ;
  const rx = dx * cosR - dz * sinR;
  const rz = dx * sinR + dz * cosR;
  const invS = 1 / (fit.scale || 1);
  const invSY = 1 / (fit.scale * fit.stretchY || 1);
  out[0] = rx * invS;
  out[1] = dy * invSY;
  out[2] = rz * invS;
}

/**
 * Builds vertex adjacency lists for Laplacian smoothing of rest-pose draping displacements.
 */
function buildAdjacency(geometry: THREE.BufferGeometry): number[][] {
  const vCount = geometry.attributes.position.count;
  const adj: number[][] = Array.from({ length: vCount }, () => []);
  const index = geometry.getIndex();
  if (!index) return adj;
  const arr = index.array;
  const add = (a: number, b: number) => {
    const l = adj[a];
    if (l.length < 14 && !l.includes(b)) l.push(b);
  };
  for (let i = 0; i < arr.length; i += 3) {
    const a = arr[i], b = arr[i + 1], c = arr[i + 2];
    add(a, b); add(b, a);
    add(b, c); add(c, b);
    add(c, a); add(a, c);
  }
  return adj;
}

/**
 * Computes per-vertex skinning weights and smoothly draped rest positions for a 3D GLB hair mesh.
 * Smooth Laplacian displacement relaxation ensures locks curve naturally OVER shoulders and sleeves
 * without flattening or creasing, while guaranteeing zero body penetration at rest.
 */
export function buildHairMeshSkin(
  geometry: THREE.BufferGeometry,
  id: LoadedHairModelId,
  fit: HairModelFit,
  standingColliders?: HairColliderSet
): HairMeshSkinData {
  const posAttr = geometry.attributes.position;
  const vCount = posAttr.count;
  const origLocalPos = new Float32Array(posAttr.array as Float32Array);
  const headPos = new Float32Array(vCount * 3);
  const isScalpInterior = new Uint8Array(vCount);
  const flex = new Float32Array(vCount);
  const zoneWeights = new Float32Array(vCount * 4);
  const pivotY = new Float32Array(vCount);

  const profile = HAIR_MODEL_PHYSICS_PROFILE[id];
  const cosR = Math.cos(fit.rotY);
  const sinR = Math.sin(fit.rotY);
  const tmp: [number, number, number] = [0, 0, 0];

  const headRx = COZY_AVATAR_HEAD.radius * 1.06 + 0.012;
  const headRy = COZY_AVATAR_HEAD.radius * COZY_AVATAR_HEAD.scaleY + 0.01;
  const headRz = COZY_AVATAR_HEAD.radius + 0.012;

  for (let v = 0; v < vCount; v++) {
    const k = v * 3;
    meshToHeadLocal(origLocalPos[k], origLocalPos[k + 1], origLocalPos[k + 2], fit, cosR, sinR, tmp);
    const hx = tmp[0], hy = tmp[1], hz = tmp[2];
    headPos[k] = hx;
    headPos[k + 1] = hy;
    headPos[k + 2] = hz;

    // Mark inner-skull cap vertices so they stay tucked neatly inside the opaque head instead of popping out through the face
    const dHead2 = (hx / headRx) ** 2 + (hy / headRy) ** 2 + (hz / headRz) ** 2;
    if (dHead2 < 1.0 && hy > -0.45) {
      isScalpInterior[v] = 1;
    }

    // 1. Flexibility weight: 0 at crown scalp roots, smoothly increasing toward hanging tips
    const rawDrop = clamp((profile.rootY - hy) / Math.max(0.25, profile.rootY - profile.fullFlexY), 0, 1);
    // Outward radial distance from skull surface gives twin-tails & spiky tips extra bounce even high up
    const radialDist = Math.hypot(hx, Math.min(0, hy) * 0.35, hz);
    const radialFree = clamp((radialDist - 0.62) / 0.55, 0, 1) * profile.tipBonus;
    // Smooth quadratic ramp (roots stay rock-solid, mid-shaft bends gently, tips flow freely)
    let f = clamp(rawDrop * rawDrop * 0.85 + rawDrop * 0.15 + radialFree, 0, 1) * profile.flexScale;
    if (isScalpInterior[v]) f = 0;

    // 2. Smooth 4-zone angular weights (back, left, right, front)
    const azLen = Math.hypot(hx, hz) || 1;
    const nx = hx / azLen;
    const nz = hz / azLen;
    // Soft raised-cosine sector weights (zero seams between zones)
    const wFrontRaw = Math.pow(Math.max(0, nz), 2.0);
    const wBackRaw = Math.pow(Math.max(0, -nz), 1.6);
    const wLeftRaw = Math.pow(Math.max(0, -nx), 1.6);
    const wRightRaw = Math.pow(Math.max(0, nx), 1.6);
    const sum = wFrontRaw + wBackRaw + wLeftRaw + wRightRaw || 1;
    const wBack = wBackRaw / sum;
    const wLeft = wLeftRaw / sum;
    const wRight = wRightRaw / sum;
    const wFront = wFrontRaw / sum;

    // Protect front forehead bangs from swinging too wildly over the eyes
    if (wFront > 0.5 && hy > -0.15) {
      f *= 0.45;
    }

    flex[v] = clamp(f, 0, 1.2);
    const z4 = v * 4;
    zoneWeights[z4] = wBack;
    zoneWeights[z4 + 1] = wLeft;
    zoneWeights[z4 + 2] = wRight;
    zoneWeights[z4 + 3] = wFront;

    // Natural pendulum pivot height: higher for twin tails / crown tips, ear/nape level for long locks
    pivotY[v] = id === 'mint_twin_tails' && Math.abs(hx) > 0.55 ? 0.14 : 0.22;
  }

  // 3. Smooth Rest-Pose Draping against symmetric standing body colliders (eliminates shoulder/torso/ear/arm clipping!)
  const restColliders =
    standingColliders ??
    buildAvatarHairColliders({
      lArmX: 0,
      lArmZ: 0,
      rArmX: 0,
      rArmZ: 0,
    });
  // Body-only subset (skip index 0 = head skull during rest-pose drape so inner cap lining stays intact,
  // while ears, neck, collar, torso, shoulders & sleeves smoothly drape all hanging hair!)
  const bodyOnlyRest: HairColliderSet = {
    ...restColliders,
    ellipsoids: restColliders.ellipsoids.slice(1),
  };

  const disp = new Float32Array(vCount * 3);
  const adj = buildAdjacency(geometry);

  // Measure initial body penetration push-out per vertex
  for (let v = 0; v < vCount; v++) {
    if (isScalpInterior[v]) continue;
    const k = v * 3;
    const hx = headPos[k], hy = headPos[k + 1], hz = headPos[k + 2];
    if (resolvePointVsHairColliders(hx, hy, hz, bodyOnlyRest, tmp, false)) {
      disp[k] = tmp[0] - hx;
      disp[k + 1] = tmp[1] - hy;
      disp[k + 2] = tmp[2] - hz;
    }
  }

  // Propagate & smooth the draping displacement to nearby rings so hair curves smoothly OVER shoulders & ears
  const nextDisp = new Float32Array(vCount * 3);
  for (let pass = 0; pass < 8; pass++) {
    for (let v = 0; v < vCount; v++) {
      if (isScalpInterior[v]) continue;
      const k = v * 3;
      const neighbors = adj[v];
      let dx = disp[k], dy = disp[k + 1], dz = disp[k + 2];
      if (neighbors.length > 0) {
        let ax = 0, ay = 0, az = 0;
        for (let j = 0; j < neighbors.length; j++) {
          const nk = neighbors[j] * 3;
          ax += disp[nk]; ay += disp[nk + 1]; az += disp[nk + 2];
        }
        const inv = 1 / neighbors.length;
        // Blend smoothly with neighbors while keeping root crown vertices anchored
        const smoothK = headPos[k + 1] > 0.28 ? 0.12 : 0.62;
        dx = dx * (1 - smoothK) + ax * inv * smoothK;
        dy = dy * (1 - smoothK) + ay * inv * smoothK;
        dz = dz * (1 - smoothK) + az * inv * smoothK;
      }
      // Enforce hard non-penetration floor after each relaxation pass so zero vertices slip back inside
      const px = headPos[k] + dx;
      const py = headPos[k + 1] + dy;
      const pz = headPos[k + 2] + dz;
      if (resolvePointVsHairColliders(px, py, pz, bodyOnlyRest, tmp, false)) {
        dx = tmp[0] - headPos[k];
        dy = tmp[1] - headPos[k + 1];
        dz = tmp[2] - headPos[k + 2];
      }
      nextDisp[k] = dx;
      nextDisp[k + 1] = dy;
      nextDisp[k + 2] = dz;
    }
    disp.set(nextDisp);
  }

  const drapedHeadPos = new Float32Array(vCount * 3);
  for (let v = 0; v < vCount; v++) {
    const k = v * 3;
    drapedHeadPos[k] = headPos[k] + disp[k];
    drapedHeadPos[k + 1] = headPos[k + 1] + disp[k + 1];
    drapedHeadPos[k + 2] = headPos[k + 2] + disp[k + 2];
  }

  return {
    vertexCount: vCount,
    origLocalPos,
    drapedHeadPos,
    isScalpInterior,
    flex,
    zoneWeights,
    pivotY,
    fitKey: fitCacheKey(fit),
  };
}

/**
 * Applies Nintendo spring swing + fluff + live body/world collision resolution to a 3D hair BufferGeometry.
 * Arc-preserving rotation keeps strand lengths natural with zero rubbery stretching.
 */
export function deformHairGeometry(
  geometry: THREE.BufferGeometry,
  skin: HairMeshSkinData,
  fit: HairModelFit,
  spring: HairSpringOutput,
  colliders: HairColliderSet
): void {
  const posAttr = geometry.attributes.position;
  const outArr = posAttr.array as Float32Array;
  const draped = skin.drapedHeadPos;
  const interior = skin.isScalpInterior;
  const flex = skin.flex;
  const zw = skin.zoneWeights;
  const pivY = skin.pivotY;
  const vCount = skin.vertexCount;

  const cosR = Math.cos(fit.rotY);
  const sinR = Math.sin(fit.rotY);
  const tmpRes: [number, number, number] = [0, 0, 0];
  const tmpMesh: [number, number, number] = [0, 0, 0];
  const fluff = spring.fluff;

  for (let v = 0; v < vCount; v++) {
    const k = v * 3;
    if (interior[v]) {
      // Keep inner-skull lining tucked in place; only apply hat crown tuck if a hat is worn
      if (colliders.hatCrown && draped[k + 1] > colliders.hatCrown.rimY) {
        const hatOnly: HairColliderSet = {
          ellipsoids: [],
          capsules: [],
          obbs: [],
          planes: [],
          hatCrown: colliders.hatCrown,
        };
        resolvePointVsHairColliders(draped[k], draped[k + 1], draped[k + 2], hatOnly, tmpRes, true);
        headToMeshLocal(tmpRes[0], tmpRes[1], tmpRes[2], fit, cosR, sinR, tmpMesh);
      } else {
        headToMeshLocal(draped[k], draped[k + 1], draped[k + 2], fit, cosR, sinR, tmpMesh);
      }
      outArr[k] = tmpMesh[0];
      outArr[k + 1] = tmpMesh[1];
      outArr[k + 2] = tmpMesh[2];
      continue;
    }

    let hx = draped[k];
    let hy = draped[k + 1];
    let hz = draped[k + 2];

    const f = flex[v];
    if (f > 1e-4) {
      const z4 = v * 4;
      const wB = zw[z4];
      const wL = zw[z4 + 1];
      const wR = zw[z4 + 2];
      const wF = zw[z4 + 3];

      const pitch = (wB * spring.backPitch + wL * spring.leftPitch + wR * spring.rightPitch + wF * spring.frontPitch) * f;
      const roll = (wB * spring.backRoll + wL * spring.leftRoll + wR * spring.rightRoll + wF * spring.frontRoll) * f;
      const lift = (wB * spring.backLift + wL * spring.leftLift + wR * spring.rightLift + wF * spring.frontLift) * f;

      // Arc-preserving rotation around natural pendulum pivot (0, pivotY, 0)
      const py = pivY[v];
      let rx = hx;
      let ry = hy - py;
      let rz = hz;

      // Apply roll (Z rotation: +roll swings hanging -Y toward +X)
      if (Math.abs(roll) > 1e-5) {
        const cr = Math.cos(roll);
        const sr = Math.sin(roll);
        const nx = rx * cr - ry * sr;
        const ny = rx * sr + ry * cr;
        rx = nx;
        ry = ny;
      }

      // Apply pitch (X rotation: +pitch swings hanging -Y toward -Z, i.e., trailing behind when running forward)
      if (Math.abs(pitch) > 1e-5) {
        const cp = Math.cos(pitch);
        const sp = Math.sin(pitch);
        const ny = ry * cp - rz * sp;
        const nz = ry * sp + rz * cp;
        ry = ny;
        rz = nz;
      }

      // Subtle Nintendo outward fluff on landing bounce / twirl / jump apex
      if (Math.abs(fluff) > 1e-4) {
        const rad = Math.hypot(rx, rz);
        if (rad > 0.05) {
          const fl = (fluff * f * 0.24) / rad;
          rx += rx * fl;
          rz += rz * fl;
        }
      }

      hx = rx;
      hy = ry + py + lift * 0.65;
      hz = rz;
    }

    // Live anti-clipping resolution against body, moving arms, backpack, hat crown & nearby world obstacles
    resolvePointVsHairColliders(hx, hy, hz, colliders, tmpRes, true);
    headToMeshLocal(tmpRes[0], tmpRes[1], tmpRes[2], fit, cosR, sinR, tmpMesh);
    outArr[k] = tmpMesh[0];
    outArr[k + 1] = tmpMesh[1];
    outArr[k + 2] = tmpMesh[2];
  }

  posAttr.needsUpdate = true;
}

/**
 * Queries nearby world obstacles (tile walls, solid tile props, and house walls) as world-space AABBs
 * around `(wx, wy, wz)` so hair deflects smoothly off nearby walls and furniture.
 */
export function collectNearbyWorldHairObstacles(
  wx: number,
  wy: number,
  wz: number,
  tileRects: readonly { x0: number; z0: number; x1: number; z1: number; topY: number; bottomY?: number }[],
  houseWalls?: readonly { start: [number, number]; end: [number, number]; heightFt?: number; openDoors?: readonly { offsetFt: number; widthFt: number }[] }[],
  searchRadiusFt = 2.6
): WorldBoxObstacle[] {
  const out: WorldBoxObstacle[] = [];
  const headMinY = wy + 1.8;
  const headMaxY = wy + 5.6;

  // 1. Tile walls & tall furniture/props
  for (let i = 0; i < tileRects.length; i++) {
    const r = tileRects[i];
    const bottomY = r.bottomY ?? wy;
    if (r.topY < headMinY || bottomY > headMaxY) continue;
    const cx = clamp(wx, r.x0, r.x1);
    const cz = clamp(wz, r.z0, r.z1);
    if ((wx - cx) * (wx - cx) + (wz - cz) * (wz - cz) > searchRadiusFt * searchRadiusFt) continue;
    out.push({
      minX: r.x0,
      minY: bottomY,
      minZ: r.z0,
      maxX: r.x1,
      maxY: r.topY,
      maxZ: r.z1,
    });
  }

  // 2. House blueprint walls (axis-aligned segments or short bounding slabs)
  if (houseWalls) {
    const halfThick = 0.25;
    for (let i = 0; i < houseWalls.length; i++) {
      const w = houseWalls[i];
      const dx = w.end[0] - w.start[0];
      const dz = w.end[1] - w.start[1];
      const lenSq = dx * dx + dz * dz;
      if (lenSq < 0.01) continue;
      const t = clamp(((wx - w.start[0]) * dx + (wz - w.start[1]) * dz) / lenSq, 0, 1);
      const px = w.start[0] + t * dx;
      const pz = w.start[1] + t * dz;
      const distSq = (wx - px) * (wx - px) + (wz - pz) * (wz - pz);
      if (distSq > (searchRadiusFt + halfThick) * (searchRadiusFt + halfThick)) continue;

      // Skip if right inside an open doorway span
      const distAlong = t * Math.sqrt(lenSq);
      if (w.openDoors?.some((d) => distAlong > d.offsetFt + 0.25 && distAlong < d.offsetFt + d.widthFt - 0.25)) {
        continue;
      }

      const topY = wy + (w.heightFt ?? 9);
      out.push({
        minX: Math.min(w.start[0], w.end[0]) - halfThick,
        minY: wy,
        minZ: Math.min(w.start[1], w.end[1]) - halfThick,
        maxX: Math.max(w.start[0], w.end[0]) + halfThick,
        maxY: topY,
        maxZ: Math.max(w.start[1], w.end[1]) + halfThick,
      });
    }
  }

  return out;
}
