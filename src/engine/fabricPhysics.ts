/**
 * Pure Nintendo-style fabric physics & anti-clipping engine for CozyAvatar garments.
 *
 * Mirrors hairPhysics.ts in architecture and motion language, calibrated specifically for cloth:
 *   - Fitted/weighted garments (shirts, sweaters, pants, sleeve cuffs): heavier damping (ζ ≈ 0.56–0.58)
 *     for crisp hem/cuff follow-through without cartoonish bounce.
 *   - Flowing garments (skirts, gowns, raincoats, aprons, capelets, shawls, scarf/drawstring dangles):
 *     livelier Nintendo swing and centrifugal twirl flare (ζ ≈ 0.46–0.48).
 *   - Live torso-local colliders (torso core, left/right thigh + shin capsules, left/right arm capsules,
 *     hip belt tuck, nearby world walls/furniture, and floor plane) so legs never poke through skirts/coats
 *     while walking, running, or sitting, and hems never clip through belts, walls, or the ground.
 */
import * as THREE from 'three';
import { AVATAR_RIG, AVATAR_RIG_DIMENSIONS, LEG_MESH } from './avatarPoseRig';
import { AVATAR_LAYER_OFFSET } from './avatarSockets';
import type { CapsuleCollider, EllipsoidCollider, ObbCollider, PlaneCollider, WorldBoxObstacle } from './hairPhysics';

// ---------- Torso-Local Fabric Colliders ----------

export interface BeltTuckConstraint {
  yMin: number;
  yMax: number;
  rx: number;
  rz: number;
}

export interface FabricColliderSet {
  /** Torso / chest / hip ellipsoids */
  torsoEllipsoids: EllipsoidCollider[];
  /** Live thigh & shin capsules (left + right) */
  legCapsules: CapsuleCollider[];
  /** Live shoulder & arm capsules (left + right) */
  armCapsules: CapsuleCollider[];
  /** Nearby world walls / furniture in torso-local space */
  worldObbs: ObbCollider[];
  /** Floor plane in torso-local space */
  planes: PlaneCollider[];
  /** Optional waist belt tuck (keeps shirt/sweater hems inside the toolbelt/satchel) */
  beltTuck: BeltTuckConstraint | null;
}

export interface AvatarPoseForFabric {
  lLegX: number;
  rLegX: number;
  lKneeX: number;
  rKneeX: number;
  lAnkleX?: number;
  rAnkleX?: number;
  lArmX: number;
  lArmZ: number;
  rArmX: number;
  rArmZ: number;
  lElbowX?: number;
  rElbowX?: number;
  lWristX?: number;
  lWristZ?: number;
  rWristX?: number;
  rWristZ?: number;
  beltItem?: string;
  outerItem?: string;
}

const _v0 = new THREE.Vector3();
const _q0 = new THREE.Quaternion();
const _q1 = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _e0 = new THREE.Euler();
const _e1 = new THREE.Euler();
const _invTorsoMat = new THREE.Matrix4();

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Builds the live torso-local collider set for garments from the avatar's current limb rotations,
 * equipped belt/outer layer, and optional nearby world obstacles + floor plane.
 */
export function buildAvatarFabricColliders(
  pose: AvatarPoseForFabric,
  worldObstacles?: readonly WorldBoxObstacle[],
  torsoWorldMatrix?: THREE.Matrix4 | null,
  groundWorldY?: number | null
): FabricColliderSet {
  const D = AVATAR_RIG_DIMENSIONS;

  // 1. Torso core ellipsoids (upper chest + lower waist/hip)
  const torsoEllipsoids: EllipsoidCollider[] = [
    {
      cx: 0,
      cy: D.torsoCenterY + 0.14,
      cz: 0,
      rx: D.torsoRadius * D.torsoScaleX + AVATAR_LAYER_OFFSET.TORSO_INNER + 0.015,
      ry: D.torsoCylLength * 0.5 + D.torsoRadius * 0.7,
      rz: D.torsoRadius * D.torsoScaleZ + AVATAR_LAYER_OFFSET.TORSO_INNER + 0.015,
    },
    {
      cx: 0,
      cy: D.hipY + 0.14,
      cz: 0,
      rx: D.torsoRadius * D.torsoScaleX + AVATAR_LAYER_OFFSET.TORSO_INNER + 0.012,
      ry: 0.44,
      rz: D.torsoRadius * D.torsoScaleZ + AVATAR_LAYER_OFFSET.TORSO_INNER + 0.012,
    },
  ];

  // 2. Dynamic Left & Right Thigh + Shin Capsules (exact match to CozyAvatar leg hierarchy)
  const legCapsules: CapsuleCollider[] = [];
  const legDefs: [readonly [number, number, number], number, number][] = [
    [AVATAR_RIG.hipL, pose.lLegX, pose.lKneeX],
    [AVATAR_RIG.hipR, pose.rLegX, pose.rKneeX],
  ];
  const legClearR = LEG_MESH.radius + 0.048;

  for (const [hip, hipX, kneeX] of legDefs) {
    const sinH = Math.sin(hipX);
    const cosH = Math.cos(hipX);
    // Thigh vector along local -Y rotated by hipX around X: (0, -L*cosH, -L*sinH)
    const kx = hip[0];
    const ky = hip[1] - AVATAR_RIG.thighLength * cosH;
    const kz = hip[2] - AVATAR_RIG.thighLength * sinH;

    legCapsules.push({
      ax: hip[0],
      ay: hip[1] - 0.06 * cosH,
      az: hip[2] - 0.06 * sinH,
      bx: kx,
      by: ky,
      bz: kz,
      r: legClearR,
    });

    // Shin vector rotated by hipX + kneeX around X
    const totalX = hipX + kneeX;
    const sinS = Math.sin(totalX);
    const cosS = Math.cos(totalX);
    const shinReach = AVATAR_RIG.shinLength * 0.9;
    legCapsules.push({
      ax: kx,
      ay: ky,
      az: kz,
      bx: kx,
      by: ky - shinReach * cosS,
      bz: kz - shinReach * sinS,
      r: legClearR * 0.96,
    });
  }

  // 3. Dynamic Left & Right Articulated Upper-Arm + Forearm Capsules (shoulder -> elbow -> wrist)
  const armCapsules: CapsuleCollider[] = [];
  const armDefs: [readonly [number, number, number], number, number, number][] = [
    [AVATAR_RIG.shoulderL, pose.lArmX, pose.lArmZ, pose.lElbowX ?? 0],
    [AVATAR_RIG.shoulderR, pose.rArmX, pose.rArmZ, pose.rElbowX ?? 0],
  ];
  const armR = AVATAR_RIG.sleeveRadius + 0.055;
  for (const [shoulder, rotX, rotZ, elbowX] of armDefs) {
    _e0.set(rotX, 0, rotZ, 'XYZ');
    _q0.setFromEuler(_e0);
    _v0.set(0, -AVATAR_RIG.upperArmLength, 0).applyQuaternion(_q0);
    const elX = shoulder[0] + _v0.x;
    const elY = shoulder[1] + _v0.y;
    const elZ = shoulder[2] + _v0.z;
    armCapsules.push({
      ax: shoulder[0],
      ay: shoulder[1] - 0.04,
      az: shoulder[2],
      bx: elX,
      by: elY,
      bz: elZ,
      r: armR,
    });
    _e1.set(elbowX, 0, 0, 'XYZ');
    _q1.copy(_q0).multiply(_q2.setFromEuler(_e1));
    _v0.set(0, -AVATAR_RIG.forearmLength * 0.92, 0).applyQuaternion(_q1);
    armCapsules.push({
      ax: elX,
      ay: elY,
      az: elZ,
      bx: elX + _v0.x,
      by: elY + _v0.y,
      bz: elZ + _v0.z,
      r: armR * 0.94,
    });
  }

  // 4. Optional hip belt tuck constraint (keeps shirt/sweater hems tucked cleanly inside the belt)
  const beltTuck: BeltTuckConstraint | null =
    pose.beltItem && pose.beltItem !== 'none'
      ? {
          yMin: D.waistY - 0.14,
          yMax: D.waistY + 0.14,
          rx: (D.torsoRadius + AVATAR_LAYER_OFFSET.HIP_BELT - 0.025) * (D.torsoScaleX + 0.06),
          rz: (D.torsoRadius + AVATAR_LAYER_OFFSET.HIP_BELT - 0.025) * (D.torsoScaleZ + 0.09),
        }
      : null;

  // 5. Nearby world walls/furniture & ground plane transformed into torso-local space
  const worldObbs: ObbCollider[] = [];
  const planes: PlaneCollider[] = [];

  if (torsoWorldMatrix) {
    const invMat = _invTorsoMat.copy(torsoWorldMatrix).invert();
    const e = invMat.elements;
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
      const margin = 0.06;
      for (let i = 0; i < worldObstacles.length; i++) {
        const b = worldObstacles[i];
        _v0.set((b.minX + b.maxX) * 0.5, (b.minY + b.maxY) * 0.5, (b.minZ + b.maxZ) * 0.5).applyMatrix4(invMat);
        const hx = ((b.maxX - b.minX) * 0.5 + margin) * lenX;
        const hy = ((b.maxY - b.minY) * 0.5 + margin) * lenY;
        const hz = ((b.maxZ - b.minZ) * 0.5 + margin) * lenZ;
        const maxExt = Math.max(hx, hy, hz) + 2.5;
        if (Math.abs(_v0.x) > maxExt || Math.abs(_v0.z) > maxExt) continue;
        worldObbs.push({
          cx: _v0.x,
          cy: _v0.y,
          cz: _v0.z,
          ux, uy, uz,
          vx, vy, vz,
          wx, wy, wz,
          hx, hy, hz,
        });
      }
    }

    if (typeof groundWorldY === 'number' && Number.isFinite(groundWorldY)) {
      _v0.set(torsoWorldMatrix.elements[12], groundWorldY + 0.04, torsoWorldMatrix.elements[14]).applyMatrix4(invMat);
      planes.push({
        nx: vx,
        ny: vy,
        nz: vz,
        d: vx * _v0.x + vy * _v0.y + vz * _v0.z,
      });
    }
  }

  return {
    torsoEllipsoids,
    legCapsules,
    armCapsules,
    worldObbs,
    planes,
    beltTuck,
  };
}

// ---------- Single-Point Torso-Local Fabric Collision Resolution ----------

export interface FabricCollisionMask {
  torso?: boolean;
  legs?: boolean;
  arms?: boolean;
  belt?: boolean;
  world?: boolean;
}

const DEFAULT_FABRIC_MASK: FabricCollisionMask = {
  torso: true,
  legs: true,
  arms: false,
  belt: false,
  world: true,
};

/**
 * Resolves a torso-local fabric vertex against the selected body/limb/belt/world colliders.
 * Always pushes world OBBs toward the avatar's torso center `(0, torsoCenterY, 0)` so hems never
 * pop through thin walls to the far side.
 */
export function resolvePointVsFabricColliders(
  px: number,
  py: number,
  pz: number,
  colliders: FabricColliderSet,
  out: [number, number, number],
  mask: FabricCollisionMask = DEFAULT_FABRIC_MASK
): boolean {
  let x = px;
  let y = py;
  let z = pz;
  let anyHit = false;
  const torsoRefY = AVATAR_RIG_DIMENSIONS.torsoCenterY;

  for (let iter = 0; iter < 6; iter++) {
    let iterHit = false;

    if (mask.torso) {
      const ells = colliders.torsoEllipsoids;
      for (let i = 0; i < ells.length; i++) {
        const e = ells[i];
        const dx = (x - e.cx) / e.rx;
        const dy = (y - e.cy) / e.ry;
        const dz = (z - e.cz) / e.rz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < 1.0) {
          iterHit = true;
          const d = Math.sqrt(d2);
          if (d > 1e-5) {
            const inv = 1 / d;
            x = e.cx + dx * inv * e.rx;
            y = e.cy + dy * inv * e.ry;
            z = e.cz + dz * inv * e.rz;
          } else {
            z = e.cz + e.rz;
          }
        }
      }
    }

    if (mask.legs) {
      const caps = colliders.legCapsules;
      for (let i = 0; i < caps.length; i++) {
        const c = caps[i];
        const abx = c.bx - c.ax;
        const aby = c.by - c.ay;
        const abz = c.bz - c.az;
        const lenSq = abx * abx + aby * aby + abz * abz;
        let t = 0;
        if (lenSq > 1e-6) {
          t = clamp(((x - c.ax) * abx + (y - c.ay) * aby + (z - c.az) * abz) / lenSq, 0, 1);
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
            // When sitting, left & right horizontal thighs sit side-by-side (r slightly > hipHalfSpreadX).
            // For points in the center lap crease (|x| < 0.24), project in YZ so the two thighs never
            // bounce a vertex back and forth along X.
            const horizThigh = Math.abs(abz) > Math.abs(aby) * 0.8;
            if (horizThigh && Math.abs(x) < 0.24) {
              const effR = Math.sqrt(Math.max(0.01, c.r * c.r - (x - qx) * (x - qx))) + 1e-3;
              const dYZ = Math.hypot(dy, dz);
              if (dYZ > 1e-5) {
                y = qy + (dy / dYZ) * effR;
                z = qz + (dz / dYZ) * effR;
              } else {
                y = qy + effR;
              }
            } else {
              const push = (c.r + 1e-4) / d;
              x = qx + dx * push;
              y = qy + dy * push;
              z = qz + dz * push;
            }
          } else {
            z = qz + c.r;
          }
        }
      }
    }

    if (mask.arms) {
      const caps = colliders.armCapsules;
      for (let i = 0; i < caps.length; i++) {
        const c = caps[i];
        const abx = c.bx - c.ax;
        const aby = c.by - c.ay;
        const abz = c.bz - c.az;
        const lenSq = abx * abx + aby * aby + abz * abz;
        let t = 0;
        if (lenSq > 1e-6) {
          t = clamp(((x - c.ax) * abx + (y - c.ay) * aby + (z - c.az) * abz) / lenSq, 0, 1);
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
    }

    if (mask.belt && colliders.beltTuck) {
      const b = colliders.beltTuck;
      if (y >= b.yMin && y <= b.yMax) {
        const dx = x / b.rx;
        const dz = z / b.rz;
        const d2 = dx * dx + dz * dz;
        if (d2 > 1.0) {
          iterHit = true;
          const inv = 1 / Math.sqrt(d2);
          x = dx * inv * b.rx;
          z = dz * inv * b.rz;
        }
      }
    }

    if (mask.world) {
      const obbs = colliders.worldObbs;
      for (let i = 0; i < obbs.length; i++) {
        const o = obbs[i];
        const rx = x - o.cx;
        const ry = y - o.cy;
        const rz = z - o.cz;
        const lx = rx * o.ux + ry * o.uy + rz * o.uz;
        const ly = rx * o.vx + ry * o.vy + rz * o.vz;
        const lz = rx * o.wx + ry * o.wy + rz * o.wz;

        // Avatar torso reference point in box-local coords (keeps deflection on avatar's side of thin walls
        // AND catches wide hems that would otherwise tunnel completely past a thin wall!)
        const refDx = 0 - o.cx;
        const refDy = torsoRefY - o.cy;
        const refDz = 0 - o.cz;
        const refLx = refDx * o.ux + refDy * o.uy + refDz * o.uz;
        const refLy = refDx * o.vx + refDy * o.vy + refDz * o.vz;
        const refLz = refDx * o.wx + refDy * o.wy + refDz * o.wz;

        const inX = Math.abs(lx) < o.hx;
        const inY = Math.abs(ly) < o.hy;
        const inZ = Math.abs(lz) < o.hz;

        // Check direct containment OR tunneling across the wall's thin axis from the avatar's side
        const tunneledZ = inX && inY && ((refLz >= o.hz && lz < o.hz) || (refLz <= -o.hz && lz > -o.hz));
        const tunneledX = inZ && inY && ((refLx >= o.hx && lx < o.hx) || (refLx <= -o.hx && lx > -o.hx));
        if (!(inX && inY && inZ) && !tunneledZ && !tunneledX) continue;

        iterHit = true;
        if (tunneledZ && !inZ) {
          const s = refLz >= o.hz ? o.hz - lz : -o.hz - lz;
          x += o.wx * s; y += o.wy * s; z += o.wz * s;
          continue;
        }
        if (tunneledX && !inX) {
          const s = refLx >= o.hx ? o.hx - lx : -o.hx - lx;
          x += o.ux * s; y += o.uy * s; z += o.uz * s;
          continue;
        }

        const dirX = Math.abs(refLx) > o.hx * 0.5 ? (refLx >= 0 ? 1 : -1) : (lx >= 0 ? 1 : -1);
        const dirY = Math.abs(refLy) > o.hy * 0.5 ? (refLy >= 0 ? 1 : -1) : (ly >= 0 ? 1 : -1);
        const dirZ = Math.abs(refLz) > o.hz * 0.5 ? (refLz >= 0 ? 1 : -1) : (lz >= 0 ? 1 : -1);

        const pushX = dirX > 0 ? o.hx - lx : o.hx + lx;
        const pushY = dirY > 0 ? o.hy - ly : o.hy + ly;
        const pushZ = dirZ > 0 ? o.hz - lz : o.hz + lz;

        const scoreX = pushX + (Math.abs(refLx) > o.hx ? 0 : 10);
        const scoreY = pushY + (Math.abs(refLy) > o.hy ? 0 : 10);
        const scoreZ = pushZ + (Math.abs(refLz) > o.hz ? 0 : 10);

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

      const planes = colliders.planes;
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
    }

    if (!iterHit) break;
    anyHit = true;
  }

  out[0] = x;
  out[1] = y;
  out[2] = z;
  return anyHit;
}

// ---------- Nintendo Fabric Spring Rig ----------

interface FabricSpring3 {
  x: number; vx: number;
  z: number; vz: number;
  y: number; vy: number;
  stiffness: number;
  damping: number;
  maxSwing: number;
}

export interface FabricMotionInput {
  torsoPos: THREE.Vector3;
  torsoQuat: THREE.Quaternion;
  dt: number;
  time: number;
  isMoving?: boolean;
  isRunning?: boolean;
  isJumping?: boolean;
  walkPhase?: number;
  frozen?: boolean;
}

export interface FabricSpringOutput {
  /** Weighted shirts / sweaters / hoodies / blazers (ζ ≈ 0.58) */
  shirtPitch: number;
  shirtRoll: number;
  shirtLift: number;
  shirtFlare: number;
  /** Weighted pant cuffs & shorts hems (ζ ≈ 0.58) */
  pantPitch: number;
  pantRoll: number;
  pantLift: number;
  /** Weighted sleeve cuffs (ζ ≈ 0.58) */
  sleevePitch: number;
  sleeveRoll: number;
  /** Flowing skirts, gowns, raincoats, aprons, capelets, shawls (ζ ≈ 0.47) */
  skirtPitch: number;
  skirtRoll: number;
  skirtLift: number;
  skirtFlare: number;
  /** Expressive scarf tails & hoodie drawstrings (ζ ≈ 0.48) */
  danglePitch: number;
  dangleRoll: number;
  dangleLift: number;
}

const MAX_SUBSTEP = 1 / 180;
const MAX_DT = 0.08;
const TELEPORT_DIST = 2.5;

function stepAxis(val: number, vel: number, target: number, k: number, c: number, h: number): [number, number] {
  const acc = -k * (val - target) - c * vel;
  const nv = vel + acc * h;
  return [val + nv * h, nv];
}

/**
 * Stateful Nintendo fabric spring rig:
 *   - Weighted group (shirtHem, pantCuff, sleeveCuff): ζ ≈ 0.57–0.58 (crisp, subtle follow-through)
 *   - Flowing group (skirtCoat, dangle, skirtFlare):   ζ ≈ 0.47–0.48 (livelier Nintendo swing & twirl flare)
 */
export class NintendoFabricSpringRig {
  private initialized = false;
  private prevPos = new THREE.Vector3();
  private prevFwd = new THREE.Vector3(0, 0, 1);
  private prevVelLocal = new THREE.Vector3();
  private wasAirborne = false;
  private prevWorldVy = 0;

  // Weighted fabrics: ζ = c / (2*sqrt(k)) ≈ 0.57–0.58
  private shirt: FabricSpring3 = { x: 0, vx: 0, z: 0, vz: 0, y: 0, vy: 0, stiffness: 140, damping: 13.8, maxSwing: 0.26 };
  private pant: FabricSpring3 = { x: 0, vx: 0, z: 0, vz: 0, y: 0, vy: 0, stiffness: 165, damping: 14.8, maxSwing: 0.22 };
  private sleeve: FabricSpring3 = { x: 0, vx: 0, z: 0, vz: 0, y: 0, vy: 0, stiffness: 175, damping: 15.2, maxSwing: 0.24 };
  private shirtFlareVal = 0;
  private shirtFlareVel = 0;

  // Flowing fabrics: ζ = c / (2*sqrt(k)) ≈ 0.47–0.48
  private skirt: FabricSpring3 = { x: 0, vx: 0, z: 0, vz: 0, y: 0, vy: 0, stiffness: 96, damping: 9.2, maxSwing: 0.56 };
  private dangle: FabricSpring3 = { x: 0, vx: 0, z: 0, vz: 0, y: 0, vy: 0, stiffness: 115, damping: 10.2, maxSwing: 0.62 };
  private skirtFlareVal = 0;
  private skirtFlareVel = 0;

  private tmpVelW = new THREE.Vector3();
  private tmpVelL = new THREE.Vector3();
  private tmpInvQ = new THREE.Quaternion();
  private tmpFwd = new THREE.Vector3();

  reset(): void {
    this.initialized = false;
    this.prevVelLocal.set(0, 0, 0);
    this.wasAirborne = false;
    this.prevWorldVy = 0;
    for (const s of [this.shirt, this.pant, this.sleeve, this.skirt, this.dangle]) {
      s.x = s.vx = s.z = s.vz = s.y = s.vy = 0;
    }
    this.shirtFlareVal = this.shirtFlareVel = 0;
    this.skirtFlareVal = this.skirtFlareVel = 0;
  }

  step(input: FabricMotionInput): FabricSpringOutput {
    if (input.frozen) {
      this.reset();
      return this.snapshot();
    }

    const dt = clamp(input.dt, 0, MAX_DT);
    this.tmpFwd.set(0, 0, 1).applyQuaternion(input.torsoQuat);

    if (!this.initialized || dt <= 1e-6) {
      this.prevPos.copy(input.torsoPos);
      this.prevFwd.copy(this.tmpFwd);
      this.initialized = true;
      return this.snapshot();
    }

    const dist = this.tmpVelW.subVectors(input.torsoPos, this.prevPos).length();
    if (dist > TELEPORT_DIST) {
      this.prevPos.copy(input.torsoPos);
      this.prevFwd.copy(this.tmpFwd);
      this.prevVelLocal.set(0, 0, 0);
      return this.snapshot();
    }

    this.tmpVelW.divideScalar(dt);
    const worldVy = this.tmpVelW.y;
    this.tmpInvQ.copy(input.torsoQuat).invert();
    this.tmpVelL.copy(this.tmpVelW).applyQuaternion(this.tmpInvQ);

    const vx = clamp(this.tmpVelL.x, -18, 18);
    const vy = clamp(this.tmpVelL.y, -24, 24);
    const vz = clamp(this.tmpVelL.z, -18, 18);

    const ax = clamp((vx - this.prevVelLocal.x) / dt, -70, 70);
    const az = clamp((vz - this.prevVelLocal.z) / dt, -70, 70);
    this.prevVelLocal.set(vx, vy, vz);

    const prevYaw = Math.atan2(this.prevFwd.x, this.prevFwd.z);
    const currYaw = Math.atan2(this.tmpFwd.x, this.tmpFwd.z);
    let dYaw = currYaw - prevYaw;
    if (dYaw > Math.PI) dYaw -= Math.PI * 2;
    if (dYaw < -Math.PI) dYaw += Math.PI * 2;
    const yawRate = clamp(dYaw / dt, -14, 14);

    this.prevPos.copy(input.torsoPos);
    this.prevFwd.copy(this.tmpFwd);

    // Landing impact impulse: subtle weighted settle for shirts/pants, lively Nintendo puff for skirts/coats
    const airborne = !!input.isJumping || worldVy < -2.2 || worldVy > 2.8;
    const landed = (this.wasAirborne && !airborne && this.prevWorldVy < -2.0) || (this.prevWorldVy < -4.5 && worldVy >= -0.8);
    if (landed) {
      const strength = clamp(Math.abs(this.prevWorldVy) / 14, 0.3, 1.3);
      this.shirt.vy -= 0.55 * strength;
      this.shirtFlareVel += 0.65 * strength;
      this.skirt.vx += 0.85 * strength;
      this.skirt.vy -= 1.25 * strength;
      this.skirtFlareVel += 1.9 * strength;
      this.dangle.vx += 1.35 * strength;
      this.dangle.vy -= 1.1 * strength;
    }
    this.wasAirborne = airborne;
    this.prevWorldVy = worldVy;

    const horizSpeed = Math.hypot(vx, vz);
    const runRatio = clamp(horizSpeed / 13.5, 0, 1);
    const phase = input.walkPhase ?? input.time * 7.5;
    const t = input.time;

    // Gentle breeze (very subtle on weighted cotton/denim, livelier on flowing skirts & scarf tails)
    const windZ = (Math.sin(t * 1.35 + 0.4) * 0.6 + Math.sin(t * 2.5) * 0.4) * 0.022;
    const windX = (Math.cos(t * 1.05 + 1.1) * 0.65 + Math.sin(t * 2.1) * 0.35) * 0.018;

    const strideBob = input.isMoving ? Math.abs(Math.sin(phase - 0.3)) * (input.isRunning ? 0.09 : 0.045) : 0;
    const strideSway = input.isMoving ? Math.sin(phase - 0.25) * (input.isRunning ? 0.075 : 0.038) : 0;

    // Forward velocity trails fabric backward (+pitch swings -Y toward -Z); sharp stop creates follow-through
    const dragPitch = clamp(vz * 0.03 + az * 0.0038, -0.38, 0.48);
    const sideWhip = clamp(-vx * 0.028 - ax * 0.0035 + yawRate * 0.06, -0.44, 0.44);
    const centrifugal = clamp(Math.abs(yawRate) * 0.06, 0, 0.34);
    const fallFloat = vy < -0.5 ? clamp((-vy - 0.5) * 0.02, 0, 0.22) : clamp(-vy * 0.006, -0.06, 0.03);

    // Weighted targets (subtly weighted shirts, sweaters, pants, cuffs)
    const shirtTX = clamp(dragPitch * 0.42 + strideBob * 0.4 + Math.max(0, fallFloat) * 0.45 + windZ * 0.35, -0.18, 0.24);
    const shirtTZ = clamp(sideWhip * 0.42 + strideSway * 0.45 + windX * 0.35, -0.2, 0.2);
    const shirtTY = clamp(fallFloat * 0.45 + strideBob * 0.2, -0.04, 0.1);
    const shirtFlareT = clamp(centrifugal * 0.3 + Math.max(0, fallFloat) * 0.38 + runRatio * 0.03, 0, 0.14);

    const pantTX = clamp(dragPitch * 0.32 + strideBob * 0.5 + windZ * 0.2, -0.14, 0.18);
    const pantTZ = clamp(sideWhip * 0.32 + strideSway * 0.55 + windX * 0.2, -0.16, 0.16);
    const pantTY = clamp(fallFloat * 0.3, -0.03, 0.07);

    const sleeveTX = clamp(dragPitch * 0.36 + strideBob * 0.35 + windZ * 0.25, -0.16, 0.2);
    const sleeveTZ = clamp(sideWhip * 0.36 + strideSway * 0.4 + windX * 0.25, -0.18, 0.18);

    // Flowing targets (skirts, gowns, raincoats, aprons, capelets, shawls, scarf/drawstring dangles)
    const skirtTX = clamp(dragPitch * 0.92 + strideBob * 0.95 + Math.max(0, fallFloat) * 0.85 + windZ * 1.1, -0.32, 0.52);
    const skirtTZ = clamp(sideWhip * 0.92 + strideSway * 1.0 + windX * 1.1, -0.45, 0.45);
    const skirtTY = clamp(fallFloat * 0.95 + strideBob * 0.35, -0.08, 0.22);
    const skirtFlareT = clamp(centrifugal * 1.15 + Math.max(0, fallFloat) * 0.95 + runRatio * 0.08, 0, 0.38);

    const dangleTX = clamp(dragPitch * 1.05 + strideBob * 1.1 + Math.max(0, fallFloat) * 1.0 + windZ * 1.35, -0.36, 0.58);
    const dangleTZ = clamp(sideWhip * 1.05 + strideSway * 1.15 + windX * 1.35, -0.48, 0.48);
    const dangleTY = clamp(fallFloat * 0.9 + strideBob * 0.35, -0.08, 0.2);

    let rem = dt;
    while (rem > 1e-7) {
      const h = Math.min(MAX_SUBSTEP, rem);
      this.stepSpring(this.shirt, shirtTX, shirtTZ, shirtTY, h);
      this.stepSpring(this.pant, pantTX, pantTZ, pantTY, h);
      this.stepSpring(this.sleeve, sleeveTX, sleeveTZ, 0, h);
      this.stepSpring(this.skirt, skirtTX, skirtTZ, skirtTY, h);
      this.stepSpring(this.dangle, dangleTX, dangleTZ, dangleTY, h);

      const [sf, sfv] = stepAxis(this.shirtFlareVal, this.shirtFlareVel, shirtFlareT, 145, 14.0, h);
      this.shirtFlareVal = clamp(sf, -0.04, 0.18);
      this.shirtFlareVel = sfv;

      const [kf, kfv] = stepAxis(this.skirtFlareVal, this.skirtFlareVel, skirtFlareT, 105, 9.6, h);
      this.skirtFlareVal = clamp(kf, -0.06, 0.44);
      this.skirtFlareVel = kfv;

      rem -= h;
    }

    return this.snapshot();
  }

  private stepSpring(s: FabricSpring3, tx: number, tz: number, ty: number, h: number): void {
    [s.x, s.vx] = stepAxis(s.x, s.vx, tx, s.stiffness, s.damping, h);
    [s.z, s.vz] = stepAxis(s.z, s.vz, tz, s.stiffness, s.damping, h);
    [s.y, s.vy] = stepAxis(s.y, s.vy, ty, s.stiffness * 1.1, s.damping * 1.05, h);
    s.x = clamp(s.x, -s.maxSwing, s.maxSwing);
    s.z = clamp(s.z, -s.maxSwing, s.maxSwing);
    s.y = clamp(s.y, -0.1, 0.24);
  }

  snapshot(): FabricSpringOutput {
    return {
      shirtPitch: this.shirt.x,
      shirtRoll: this.shirt.z,
      shirtLift: this.shirt.y,
      shirtFlare: this.shirtFlareVal,
      pantPitch: this.pant.x,
      pantRoll: this.pant.z,
      pantLift: this.pant.y,
      sleevePitch: this.sleeve.x,
      sleeveRoll: this.sleeve.z,
      skirtPitch: this.skirt.x,
      skirtRoll: this.skirt.z,
      skirtLift: this.skirt.y,
      skirtFlare: this.skirtFlareVal,
      danglePitch: this.dangle.x,
      dangleRoll: this.dangle.z,
      dangleLift: this.dangle.y,
    };
  }
}

// ---------- Deformable Fabric Shell Skinning & Per-Frame Vertex Deformation ----------

export type FabricGarmentKind = 'shirtHem' | 'pantCuff' | 'skirt' | 'coat' | 'capelet' | 'apron' | 'shawl';

export interface FabricMeshSkinData {
  vertexCount: number;
  /** Rest positions in mesh-local space */
  restPos: Float32Array;
  /** Per-vertex flexibility [0..1] (0 = anchored top/waist/cuff root, 1 = free hem edge) */
  flex: Float32Array;
  /** Pivot Y in mesh-local space for arc-preserving pendulum swing */
  pivotY: number;
  /** Mesh-local -> torso-local offset & scale so colliders apply accurately */
  offset: readonly [number, number, number];
  scale: readonly [number, number, number];
  kind: FabricGarmentKind;
}

/**
 * Precomputes per-vertex flexibility weights for a subdivided procedural garment shell.
 * Vertices at the top/anchor edge stay strictly fixed (`flex = 0`) so garments never detach from
 * the waist, collar, or cuff; flexibility ramps smoothly quadratically toward the free hem.
 */
export function buildFabricMeshSkin(
  geometry: THREE.BufferGeometry,
  kind: FabricGarmentKind,
  options: {
    offset?: readonly [number, number, number];
    scale?: readonly [number, number, number];
    /** Optional anchor Y (defaults to geometry's max Y). */
    anchorY?: number;
    /** Optional bottom hem Y (defaults to geometry's min Y). */
    hemY?: number;
  } = {}
): FabricMeshSkinData {
  const posAttr = geometry.attributes.position;
  const vCount = posAttr.count;
  const restPos = new Float32Array(posAttr.array as Float32Array);
  const flex = new Float32Array(vCount);

  let minY = Infinity;
  let maxY = -Infinity;
  for (let v = 0; v < vCount; v++) {
    const y = restPos[v * 3 + 1];
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const topY = options.anchorY ?? maxY;
  const botY = options.hemY ?? minY;
  const span = Math.max(0.05, topY - botY);

  for (let v = 0; v < vCount; v++) {
    const y = restPos[v * 3 + 1];
    const t = clamp((topY - y) / span, 0, 1);
    // Smooth quadratic ramp: anchor ring is 0, mid-garment bends gently, free hem flows cleanly
    flex[v] = t * t * 0.8 + t * 0.2;
  }

  return {
    vertexCount: vCount,
    restPos,
    flex,
    pivotY: topY,
    offset: options.offset ?? [0, 0, 0],
    scale: options.scale ?? [1, 1, 1],
    kind,
  };
}

/**
 * Deforms a subdivided fabric shell in mesh-local space using Nintendo spring output and resolves
 * against live torso-local body/limb/belt/world colliders.
 */
export function deformFabricGeometry(
  geometry: THREE.BufferGeometry,
  skin: FabricMeshSkinData,
  spring: FabricSpringOutput,
  colliders?: FabricColliderSet | null,
  collisionMask?: FabricCollisionMask
): void {
  const posAttr = geometry.attributes.position;
  const out = posAttr.array as Float32Array;
  const rest = skin.restPos;
  const flex = skin.flex;
  const vCount = skin.vertexCount;
  const [ox, oy, oz] = skin.offset;
  const [sx, sy, sz] = skin.scale;
  const invSx = 1 / (sx || 1);
  const invSy = 1 / (sy || 1);
  const invSz = 1 / (sz || 1);

  // Pick weighted vs. flowing spring channels based on garment kind
  let pitch = 0;
  let roll = 0;
  let lift = 0;
  let flare = 0;

  switch (skin.kind) {
    case 'shirtHem':
      pitch = spring.shirtPitch;
      roll = spring.shirtRoll;
      lift = spring.shirtLift;
      flare = spring.shirtFlare;
      break;
    case 'pantCuff':
      pitch = spring.pantPitch;
      roll = spring.pantRoll;
      lift = spring.pantLift;
      flare = spring.shirtFlare * 0.55;
      break;
    case 'skirt':
    case 'coat':
      pitch = spring.skirtPitch;
      roll = spring.skirtRoll;
      lift = spring.skirtLift;
      flare = spring.skirtFlare;
      break;
    case 'apron':
      pitch = spring.skirtPitch * 0.88;
      roll = spring.skirtRoll * 0.82;
      lift = spring.skirtLift * 0.85;
      flare = spring.skirtFlare * 0.72;
      break;
    case 'capelet':
    case 'shawl':
      pitch = spring.skirtPitch * 0.72;
      roll = spring.skirtRoll * 0.68;
      lift = spring.skirtLift * 0.65;
      flare = spring.skirtFlare * 0.65;
      break;
  }

  const tmpRes: [number, number, number] = [0, 0, 0];
  const mask =
    collisionMask ??
    (skin.kind === 'shirtHem'
      ? { torso: true, legs: false, arms: false, belt: true, world: true }
      : skin.kind === 'capelet' || skin.kind === 'shawl'
      ? { torso: true, legs: false, arms: true, belt: false, world: true }
      : skin.kind === 'pantCuff'
      ? { torso: false, legs: false, arms: false, belt: false, world: false }
      : { torso: true, legs: true, arms: false, belt: false, world: true });

  for (let v = 0; v < vCount; v++) {
    const k = v * 3;
    const f = flex[v];
    // Convert mesh-local vertex to torso-local coordinates for uniform arc rotation & collision
    let tx = rest[k] * sx + ox;
    let ty = rest[k + 1] * sy + oy;
    let tz = rest[k + 2] * sz + oz;

    if (f > 1e-4) {
      const pivTy = skin.pivotY * sy + oy;
      let rx = tx - ox;
      let ry = ty - pivTy;
      let rz = tz - oz;

      const pAngle = pitch * f;
      const rAngle = roll * f;

      if (Math.abs(rAngle) > 1e-5) {
        const cr = Math.cos(rAngle);
        const sr = Math.sin(rAngle);
        const nx = rx * cr - ry * sr;
        const ny = rx * sr + ry * cr;
        rx = nx;
        ry = ny;
      }

      if (Math.abs(pAngle) > 1e-5) {
        const cp = Math.cos(pAngle);
        const sp = Math.sin(pAngle);
        const ny = ry * cp - rz * sp;
        const nz = ry * sp + rz * cp;
        ry = ny;
        rz = nz;
      }

      // Centrifugal twirl & jump-fall outward flare (preserves smooth circular bell silhouette)
      if (Math.abs(flare) > 1e-4) {
        const rad = Math.hypot(rx, rz);
        if (rad > 0.04) {
          const boost = (flare * f * 0.42) / rad;
          rx += rx * boost;
          rz += rz * boost;
        }
      }

      tx = rx + ox;
      ty = ry + pivTy + lift * f * 0.45;
      tz = rz + oz;

      if (colliders) {
        resolvePointVsFabricColliders(tx, ty, tz, colliders, tmpRes, mask);
        tx = tmpRes[0];
        ty = tmpRes[1];
        tz = tmpRes[2];
      }
    }

    out[k] = (tx - ox) * invSx;
    out[k + 1] = (ty - oy) * invSy;
    out[k + 2] = (tz - oz) * invSz;
  }

  posAttr.needsUpdate = true;
}
