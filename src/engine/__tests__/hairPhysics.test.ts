import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { HAIR_MODELS, type LoadedHairModelId } from '../hairModels';
import { createStylizedHairMaterial, smoothHairGeometryNormals } from '../hairMaterial';
import {
  NintendoHairSpringRig,
  buildAvatarHairColliders,
  buildHairMeshSkin,
  collectNearbyWorldHairObstacles,
  deformHairGeometry,
  resolvePointVsHairColliders,
  type HairColliderSet,
  type HairSpringOutput,
} from '../hairPhysics';
import { studioPoseTargets } from '../avatarPoseRig';

const ZERO_SPRING: HairSpringOutput = {
  backPitch: 0, backRoll: 0, backLift: 0,
  leftPitch: 0, leftRoll: 0, leftLift: 0,
  rightPitch: 0, rightRoll: 0, rightLift: 0,
  frontPitch: 0, frontRoll: 0, frontLift: 0,
  bowPitch: 0, bowRoll: 0, fluff: 0,
};

async function loadGlbAsBufferGeometry(id: LoadedHairModelId): Promise<THREE.BufferGeometry> {
  const io = new NodeIO();
  const doc = await io.read(path.join(process.cwd(), 'public', HAIR_MODELS[id].url.replace(/^\//, '')));
  const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
  const posArr = new Float32Array(prim.getAttribute('POSITION')!.getArray() as Float32Array);
  const idxRaw = prim.getIndices()!.getArray()!;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  geo.setIndex(new THREE.BufferAttribute(new Uint32Array(idxRaw as ArrayLike<number>), 1));
  geo.computeVertexNormals();
  return geo;
}

/** Counts non-interior vertices that still violate body/arm/world colliders (with tiny numerical epsilon). */
function countColliderPenetrations(
  geo: THREE.BufferGeometry,
  id: LoadedHairModelId,
  colliders: HairColliderSet,
  isScalpInterior: Uint8Array,
  checkHat = false
): number {
  const fit = HAIR_MODELS[id].fit;
  const pos = geo.attributes.position.array as Float32Array;
  const cosR = Math.cos(fit.rotY);
  const sinR = Math.sin(fit.rotY);
  const resolved: [number, number, number] = [0, 0, 0];
  let violations = 0;

  // Test against all colliders except head skull (index 0) for rest-lining consistency;
  // for non-interior vertices even head skull must be respected.
  for (let v = 0; v < pos.length / 3; v++) {
    if (isScalpInterior[v]) continue;
    const k = v * 3;
    const sx = pos[k] * fit.scale;
    const sy = pos[k + 1] * fit.scale * fit.stretchY;
    const sz = pos[k + 2] * fit.scale;
    const hx = sx * cosR + sz * sinR;
    const hy = sy + fit.offsetY;
    const hz = -sx * sinR + sz * cosR + fit.offsetZ;

    if (resolvePointVsHairColliders(hx, hy, hz, colliders, resolved, checkHat)) {
      const dist = Math.hypot(resolved[0] - hx, resolved[1] - hy, resolved[2] - hz);
      if (dist > 1e-3) violations++;
    }
  }
  return violations;
}

describe('NintendoHairSpringRig physics', () => {
  it('trails hair backward while running forward and bounces smoothly on sudden stop', () => {
    const rig = new NintendoHairSpringRig();
    const pos = new THREE.Vector3(0, 4.24, 0);
    const quat = new THREE.Quaternion(); // facing +Z
    const dt = 1 / 60;

    // Warm up at rest
    rig.step({ headPos: pos, headQuat: quat, dt, time: 0 });

    // Run forward along +Z at 13 ft/s for 0.6s
    let runPitch = 0;
    for (let i = 1; i <= 36; i++) {
      pos.z += 13 * dt;
      const out = rig.step({ headPos: pos, headQuat: quat, dt, time: i * dt, isMoving: true, isRunning: true, walkPhase: i * 0.25 });
      runPitch = out.backPitch;
    }
    expect(runPitch).toBeGreaterThan(0.25);

    // Sudden stop: hair should whip forward below steady run pitch and settle back near 0
    let minStopPitch = runPitch;
    for (let i = 1; i <= 45; i++) {
      const out = rig.step({ headPos: pos, headQuat: quat, dt, time: 0.6 + i * dt, isMoving: false });
      minStopPitch = Math.min(minStopPitch, out.backPitch);
    }
    expect(minStopPitch).toBeLessThan(0.05);
  });

  it('whips hair laterally and flares outward centrifugally during a spin/twirl', () => {
    const rig = new NintendoHairSpringRig();
    const pos = new THREE.Vector3(0, 4.24, 0);
    const quat = new THREE.Quaternion();
    const dt = 1 / 60;
    rig.step({ headPos: pos, headQuat: quat, dt, time: 0 });

    let maxFluff = 0;
    let maxRoll = 0;
    for (let i = 1; i <= 30; i++) {
      quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), i * dt * 4.5);
      const out = rig.step({ headPos: pos, headQuat: quat, dt, time: i * dt });
      maxFluff = Math.max(maxFluff, out.fluff);
      maxRoll = Math.max(maxRoll, Math.abs(out.backRoll));
    }
    expect(maxRoll).toBeGreaterThan(0.15);
    expect(maxFluff).toBeGreaterThan(0.1);
  });

  it('floats hair upward while falling and pops fluff on landing impact', () => {
    const rig = new NintendoHairSpringRig();
    const pos = new THREE.Vector3(0, 12, 0);
    const quat = new THREE.Quaternion();
    const dt = 1 / 60;
    rig.step({ headPos: pos, headQuat: quat, dt, time: 0, isJumping: true });

    // Fall downward rapidly
    let fallLift = 0;
    for (let i = 1; i <= 20; i++) {
      pos.y -= 12 * dt;
      const out = rig.step({ headPos: pos, headQuat: quat, dt, time: i * dt, isJumping: true });
      fallLift = Math.max(fallLift, out.backLift);
    }
    expect(fallLift).toBeGreaterThan(0.08);

    // Land abruptly on ground
    let maxLandFluff = 0;
    for (let i = 1; i <= 20; i++) {
      const out = rig.step({ headPos: pos, headQuat: quat, dt, time: 0.4 + i * dt, isJumping: false });
      maxLandFluff = Math.max(maxLandFluff, out.fluff);
    }
    expect(maxLandFluff).toBeGreaterThan(0.12);
  });

  it('stays finite across variable frame rates, tab-switch spikes, teleports, and frozen snapshots', () => {
    const rig = new NintendoHairSpringRig();
    const pos = new THREE.Vector3(0, 4.24, 0);
    const quat = new THREE.Quaternion();
    rig.step({ headPos: pos, headQuat: quat, dt: 1 / 60, time: 0 });

    // Huge teleport should reset without exploding
    pos.set(120, 4.24, -80);
    const afterTeleport = rig.step({ headPos: pos, headQuat: quat, dt: 1 / 60, time: 0.02 });
    expect(Number.isFinite(afterTeleport.backPitch)).toBe(true);
    expect(Math.abs(afterTeleport.backPitch)).toBeLessThan(0.05);

    // Huge frame hitch (1.5s) stays stable
    pos.z += 0.5;
    const afterHitch = rig.step({ headPos: pos, headQuat: quat, dt: 1.5, time: 1.52 });
    for (const v of Object.values(afterHitch)) expect(Number.isFinite(v)).toBe(true);

    // Frozen mode snaps cleanly to zero
    const frozen = rig.step({ headPos: pos, headQuat: quat, dt: 1 / 60, time: 2, frozen: true });
    expect(frozen.backPitch).toBe(0);
    expect(frozen.fluff).toBe(0);
  });
});

describe('3D hairstyle anti-clipping across all shipped GLBs', () => {
  const allIds = Object.keys(HAIR_MODELS) as LoadedHairModelId[];

  it('smoothly drapes every shipped 3D hairstyle with zero shoulder/torso/neck/arm clipping at rest', async () => {
    const colliders = buildAvatarHairColliders({ lArmX: 0, lArmZ: 0, rArmX: -0.35, rArmZ: 0 });

    for (const id of allIds) {
      const geo = await loadGlbAsBufferGeometry(id);
      const fit = HAIR_MODELS[id].fit;
      const skin = buildHairMeshSkin(geo, id, fit, colliders);
      deformHairGeometry(geo, skin, fit, ZERO_SPRING, colliders);
      const violations = countColliderPenetrations(geo, id, colliders, skin.isScalpInterior, false);
      expect(violations, `${id} should have zero body/shoulder/arm penetrations`).toBe(0);
      geo.dispose();
    }
  });

  it('deflects long layered hair cleanly around raised arms in Wave and Cheer poses', async () => {
    const geo = await loadGlbAsBufferGeometry('mint_long_layered');
    const fit = HAIR_MODELS.mint_long_layered.fit;
    const skin = buildHairMeshSkin(geo, 'mint_long_layered', fit);

    for (const poseId of ['wave', 'cheer'] as const) {
      const p = studioPoseTargets(poseId, 0.35);
      const colliders = buildAvatarHairColliders({
        lArmX: p.lArm,
        lArmZ: p.lArmZ,
        rArmX: p.rArm,
        rArmZ: p.rArmZ,
      });
      deformHairGeometry(geo, skin, fit, ZERO_SPRING, colliders);
      const violations = countColliderPenetrations(geo, 'mint_long_layered', colliders, skin.isScalpInterior, false);
      expect(violations, `mint_long_layered during ${poseId} should not clip raised arms`).toBe(0);
    }
    geo.dispose();
  });

  it('deflects hair cleanly off nearby world walls and objects', async () => {
    const geo = await loadGlbAsBufferGeometry('mint_long_layered');
    const fit = HAIR_MODELS.mint_long_layered.fit;
    const skin = buildHairMeshSkin(geo, 'mint_long_layered', fit);

    // Avatar standing at (0, 0, 0) facing +Z with a solid wall immediately behind her back at z = -0.35
    const headWorld = new THREE.Matrix4().compose(
      new THREE.Vector3(0, 4.24, 0),
      new THREE.Quaternion(),
      new THREE.Vector3(1.06, 1.04, 1.04)
    );
    const obstacles = collectNearbyWorldHairObstacles(
      0,
      0,
      0,
      [{ x0: -4, z0: -1.35, x1: 4, z1: -0.35, topY: 9, bottomY: 0 }]
    );
    expect(obstacles.length).toBe(1);

    const colliders = buildAvatarHairColliders(
      { lArmX: 0, lArmZ: 0, rArmX: -0.35, rArmZ: 0 },
      obstacles,
      headWorld,
      0
    );
    deformHairGeometry(geo, skin, fit, { ...ZERO_SPRING, backPitch: 0.45 }, colliders);

    // Check that no non-interior vertex crosses into the wall (world z < -0.35)
    const pos = geo.attributes.position.array as Float32Array;
    let wallClips = 0;
    for (let v = 0; v < pos.length / 3; v++) {
      if (skin.isScalpInterior[v]) continue;
      const hz = pos[v * 3 + 2] * fit.scale + fit.offsetZ;
      const wz = hz * 1.04;
      if (wz < -0.36) wallClips++;
    }
    expect(wallClips).toBe(0);
    geo.dispose();
  });

  it('tucks crown vertices neatly inside caps and beanies so spiky hair never pokes through hats', async () => {
    const geo = await loadGlbAsBufferGeometry('mint_spiky');
    const fit = HAIR_MODELS.mint_spiky.fit;
    const skin = buildHairMeshSkin(geo, 'mint_spiky', fit);

    for (const hat of ['cap', 'beanie'] as const) {
      const colliders = buildAvatarHairColliders({
        lArmX: 0, lArmZ: 0, rArmX: -0.35, rArmZ: 0,
        headTopItem: hat,
      });
      deformHairGeometry(geo, skin, fit, ZERO_SPRING, colliders);
      const violations = countColliderPenetrations(geo, 'mint_spiky', colliders, skin.isScalpInterior, true);
      expect(violations, `mint_spiky under ${hat} should stay inside hat crown`).toBe(0);
    }
    geo.dispose();
  });
});

describe('stylized hair material and normal smoothing', () => {
  it('creates a PBR MeshStandardMaterial with live color updates and smooth unit normals', () => {
    const mat = createStylizedHairMaterial({ color: '#c45228' });
    expect(mat).toBeInstanceOf(THREE.MeshStandardMaterial);
    expect(mat.userData.stylizedHair).toBe(true);
    mat.color.set('#3b2c22');
    expect(mat.color.getHexString()).toBe('3b2c22');
    mat.dispose();

    const sphere = new THREE.SphereGeometry(1, 10, 8);
    smoothHairGeometryNormals(sphere, 2);
    const nrm = sphere.attributes.normal.array as Float32Array;
    for (let i = 0; i < nrm.length; i += 3) {
      const len = Math.hypot(nrm[i], nrm[i + 1], nrm[i + 2]);
      expect(len).toBeCloseTo(1, 3);
    }
    sphere.dispose();
  });
});
