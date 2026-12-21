import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  NintendoFabricSpringRig,
  buildAvatarFabricColliders,
  buildFabricMeshSkin,
  deformFabricGeometry,
  resolvePointVsFabricColliders,
  type FabricColliderSet,
  type FabricCollisionMask,
  type FabricSpringOutput,
} from '../fabricPhysics';
import {
  FABRIC_PRESET_PARAMS,
  createStylizedFabricMaterial,
  fabricPresetForGarment,
} from '../fabricMaterial';
import { buildSubdividedFabricShell, getShawlDrapeGeometry, SHAWL_DEPTH } from '../fashionLayerShapes';
import { AVATAR_RIG_DIMENSIONS, gamePoseTargets, studioPoseTargets } from '../avatarPoseRig';
import { collectNearbyWorldHairObstacles } from '../hairPhysics';

const ZERO_FABRIC: FabricSpringOutput = {
  shirtPitch: 0, shirtRoll: 0, shirtLift: 0, shirtFlare: 0,
  pantPitch: 0, pantRoll: 0, pantLift: 0,
  sleevePitch: 0, sleeveRoll: 0,
  skirtPitch: 0, skirtRoll: 0, skirtLift: 0, skirtFlare: 0,
  danglePitch: 0, dangleRoll: 0, dangleLift: 0,
};

function countFabricPenetrations(
  geo: THREE.BufferGeometry,
  offset: readonly [number, number, number],
  scale: readonly [number, number, number],
  flex: Float32Array,
  colliders: FabricColliderSet,
  mask: FabricCollisionMask
): number {
  const pos = geo.attributes.position.array as Float32Array;
  const res: [number, number, number] = [0, 0, 0];
  let violations = 0;
  for (let v = 0; v < pos.length / 3; v++) {
    if (flex[v] <= 1e-4) continue;
    const tx = pos[v * 3] * scale[0] + offset[0];
    const ty = pos[v * 3 + 1] * scale[1] + offset[1];
    const tz = pos[v * 3 + 2] * scale[2] + offset[2];
    if (resolvePointVsFabricColliders(tx, ty, tz, colliders, res, mask)) {
      const dist = Math.hypot(res[0] - tx, res[1] - ty, res[2] - tz);
      if (dist > 1e-3) violations++;
    }
  }
  return violations;
}

describe('NintendoFabricSpringRig feel & stability', () => {
  it('keeps shirts/pants more subtly damped than flowing skirts/gowns during sprints and stops', () => {
    const rig = new NintendoFabricSpringRig();
    const pos = new THREE.Vector3(0, 2.86, 0);
    const quat = new THREE.Quaternion();
    const dt = 1 / 60;
    rig.step({ torsoPos: pos, torsoQuat: quat, dt, time: 0 });

    let maxShirtPitch = 0;
    let maxSkirtPitch = 0;
    for (let i = 1; i <= 36; i++) {
      pos.z += 13 * dt;
      const out = rig.step({ torsoPos: pos, torsoQuat: quat, dt, time: i * dt, isMoving: true, isRunning: true, walkPhase: i * 0.25 });
      maxShirtPitch = Math.max(maxShirtPitch, out.shirtPitch);
      maxSkirtPitch = Math.max(maxSkirtPitch, out.skirtPitch);
    }
    // Shirt hem moves subtly; flowing skirt/coat trails much more expressively
    expect(maxShirtPitch).toBeGreaterThan(0.05);
    expect(maxShirtPitch).toBeLessThan(0.25);
    expect(maxSkirtPitch).toBeGreaterThan(maxShirtPitch * 1.8);
  });

  it('produces lively centrifugal twirl flare on skirts while keeping shirt flare subtle', () => {
    const rig = new NintendoFabricSpringRig();
    const pos = new THREE.Vector3(0, 2.86, 0);
    const quat = new THREE.Quaternion();
    const dt = 1 / 60;
    rig.step({ torsoPos: pos, torsoQuat: quat, dt, time: 0 });

    let maxSkirtFlare = 0;
    let maxShirtFlare = 0;
    for (let i = 1; i <= 30; i++) {
      quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), i * dt * 4.2);
      const out = rig.step({ torsoPos: pos, torsoQuat: quat, dt, time: i * dt });
      maxSkirtFlare = Math.max(maxSkirtFlare, out.skirtFlare);
      maxShirtFlare = Math.max(maxShirtFlare, out.shirtFlare);
    }
    expect(maxSkirtFlare).toBeGreaterThan(0.18);
    expect(maxShirtFlare).toBeLessThan(maxSkirtFlare * 0.5);
  });

  it('stays finite across teleports, frame hitches, landings, and frozen snapshots', () => {
    const rig = new NintendoFabricSpringRig();
    const pos = new THREE.Vector3(0, 10, 0);
    const quat = new THREE.Quaternion();
    const dt = 1 / 60;
    rig.step({ torsoPos: pos, torsoQuat: quat, dt, time: 0, isJumping: true });

    // Fall and land
    for (let i = 1; i <= 20; i++) {
      pos.y -= 12 * dt;
      rig.step({ torsoPos: pos, torsoQuat: quat, dt, time: i * dt, isJumping: true });
    }
    const landOut = rig.step({ torsoPos: pos, torsoQuat: quat, dt, time: 0.4, isJumping: false });
    for (const v of Object.values(landOut)) expect(Number.isFinite(v)).toBe(true);

    // Teleport + huge dt spike
    pos.set(150, 2.86, -90);
    const afterTeleport = rig.step({ torsoPos: pos, torsoQuat: quat, dt: 1.2, time: 1.6 });
    for (const v of Object.values(afterTeleport)) expect(Number.isFinite(v)).toBe(true);

    // Frozen snapshot mode snaps to exact zero
    const frozen = rig.step({ torsoPos: pos, torsoQuat: quat, dt, time: 2, frozen: true });
    expect(frozen.skirtPitch).toBe(0);
    expect(frozen.skirtFlare).toBe(0);
    expect(frozen.shirtPitch).toBe(0);
  });
});

describe('Garment anti-clipping across poses, belts, and world obstacles', () => {
  const D = AVATAR_RIG_DIMENSIONS;

  it('keeps legs & knees from poking through skirts, gowns, raincoats, and aprons in walk, run, sit, and twirl poses', () => {
    const garments = [
      {
        name: 'skirt',
        geo: buildSubdividedFabricShell({ radiusTop: 0.48, radiusBottom: 0.88, height: 1.06, heightSegments: 8 }),
        kind: 'skirt' as const,
        offset: [0, D.hipY - 0.34, 0] as const,
      },
      {
        name: 'gown',
        geo: buildSubdividedFabricShell({ radiusTop: 0.48, radiusBottom: 1.12, height: 1.94, heightSegments: 10 }),
        kind: 'skirt' as const,
        offset: [0, D.hipY - 0.82, 0] as const,
      },
      {
        name: 'raincoat',
        geo: buildSubdividedFabricShell({ radiusTop: 0.52, radiusBottom: 0.78, height: 1.38, heightSegments: 8 }),
        kind: 'coat' as const,
        offset: [0, D.torsoCenterY - 0.34, 0] as const,
      },
      {
        name: 'apron',
        geo: buildSubdividedFabricShell({
          radiusTop: 0.45, radiusBottom: 0.64, height: 0.78, heightSegments: 7,
          phiStart: -Math.PI * 0.42, phiLength: Math.PI * 0.84,
        }),
        kind: 'apron' as const,
        offset: [0, D.waistY - 0.36, 0.1] as const,
      },
    ];

    const poses = [
      { name: 'idle', p: studioPoseTargets('idle', 0) },
      { name: 'twirl', p: studioPoseTargets('twirl', 0.3) },
      { name: 'sit', p: gamePoseTargets('sit', 0, true, null) },
      { name: 'run', p: { ...studioPoseTargets('idle', 0), lLeg: 0.55, rLeg: -0.55, lKnee: 0.3, rKnee: 0.1 } },
    ];

    const mask: FabricCollisionMask = { torso: true, legs: true, arms: false, belt: false, world: true };
    for (const g of garments) {
      const skin = buildFabricMeshSkin(g.geo, g.kind, { offset: g.offset });
      for (const { name, p } of poses) {
        const colliders = buildAvatarFabricColliders({
          lLegX: p.lLeg, rLegX: p.rLeg, lKneeX: p.lKnee, rKneeX: p.rKnee,
          lArmX: p.lArm, lArmZ: p.lArmZ, rArmX: p.rArm, rArmZ: p.rArmZ,
        });
        deformFabricGeometry(g.geo, skin, { ...ZERO_FABRIC, skirtPitch: 0.25, skirtFlare: 0.2 }, colliders, mask);
        const violations = countFabricPenetrations(g.geo, g.offset, [1, 1, 1], skin.flex, colliders, mask);
        expect(violations, `${g.name} during ${name} should have zero leg/torso penetrations`).toBe(0);
      }
      g.geo.dispose();
    }
  });

  it('tucks shirt hem neatly inside toolbelt when equipped and keeps shawl clear of arms', () => {
    const shirtHem = buildSubdividedFabricShell({
      radiusTop: D.torsoRadius + 0.012,
      radiusBottom: D.torsoRadius + 0.044,
      height: 0.3,
      heightSegments: 5,
    });
    const shirtOffset = [0, D.waistY - 0.14, 0] as const;
    const shirtScale = [D.torsoScaleX, 1, D.torsoScaleZ] as const;
    const shirtSkin = buildFabricMeshSkin(shirtHem, 'shirtHem', { offset: shirtOffset, scale: shirtScale });

    const beltColliders = buildAvatarFabricColliders({
      lLegX: 0, rLegX: 0, lKneeX: 0, rKneeX: 0,
      lArmX: 0, lArmZ: 0, rArmX: -0.35, rArmZ: 0,
      beltItem: 'toolbelt',
    });
    const shirtMask: FabricCollisionMask = { torso: true, legs: false, arms: false, belt: true, world: true };
    deformFabricGeometry(shirtHem, shirtSkin, { ...ZERO_FABRIC, shirtFlare: 0.14 }, beltColliders, shirtMask);
    expect(countFabricPenetrations(shirtHem, shirtOffset, shirtScale, shirtSkin.flex, beltColliders, shirtMask)).toBe(0);
    shirtHem.dispose();

    // Shawl stays clear of raised arms
    const shawlGeo = getShawlDrapeGeometry().clone();
    const shawlScale = [1, 1, SHAWL_DEPTH] as const;
    const shawlSkin = buildFabricMeshSkin(shawlGeo, 'shawl', { scale: shawlScale });
    const wave = studioPoseTargets('wave', 0.4);
    const waveColliders = buildAvatarFabricColliders({
      lLegX: wave.lLeg, rLegX: wave.rLeg, lKneeX: wave.lKnee, rKneeX: wave.rKnee,
      lArmX: wave.lArm, lArmZ: wave.lArmZ, rArmX: wave.rArm, rArmZ: wave.rArmZ,
    });
    const shawlMask: FabricCollisionMask = { torso: true, legs: false, arms: true, belt: false, world: true };
    deformFabricGeometry(shawlGeo, shawlSkin, ZERO_FABRIC, waveColliders, shawlMask);
    expect(countFabricPenetrations(shawlGeo, [0, 0, 0], shawlScale, shawlSkin.flex, waveColliders, shawlMask)).toBe(0);
    shawlGeo.dispose();
  });

  it('deflects flowing gown hem off nearby walls and keeps it above the floor plane', () => {
    const gown = buildSubdividedFabricShell({ radiusTop: 0.48, radiusBottom: 1.12, height: 1.94, heightSegments: 10 });
    const offset = [0, D.hipY - 0.82, 0] as const;
    const skin = buildFabricMeshSkin(gown, 'skirt', { offset });

    const torsoWorld = new THREE.Matrix4().identity();
    const obstacles = collectNearbyWorldHairObstacles(
      0,
      0,
      0,
      [{ x0: -4, z0: -1.4, x1: 4, z1: -0.45, topY: 9, bottomY: 0 }]
    );
    const colliders = buildAvatarFabricColliders(
      { lLegX: 0, rLegX: 0, lKneeX: 0, rKneeX: 0, lArmX: 0, lArmZ: 0, rArmX: 0, rArmZ: 0 },
      obstacles,
      torsoWorld,
      0.5 // elevated floor plane test (e.g. crouching/sitting)
    );
    deformFabricGeometry(gown, skin, { ...ZERO_FABRIC, skirtPitch: 0.45, skirtFlare: 0.25 }, colliders);

    const pos = gown.attributes.position.array as Float32Array;
    let wallClips = 0;
    let floorClips = 0;
    for (let v = 0; v < pos.length / 3; v++) {
      if (skin.flex[v] <= 1e-4) continue;
      const wy = pos[v * 3 + 1] + offset[1];
      const wz = pos[v * 3 + 2] + offset[2];
      if (wz < -0.46) wallClips++;
      if (wy < 0.53) floorClips++;
    }
    expect(wallClips).toBe(0);
    expect(floorClips).toBe(0);
    gown.dispose();
  });
});

describe('Stylized fabric material presets', () => {
  it('maps garments to tactile presets and returns live-recolourable PBR materials', () => {
    expect(fabricPresetForGarment('sweater')).toBe('knit');
    expect(fabricPresetForGarment('hoodie')).toBe('knit');
    expect(fabricPresetForGarment('jeans')).toBe('denim');
    expect(fabricPresetForGarment('gown_skirt')).toBe('satin');
    expect(fabricPresetForGarment('raincoat')).toBe('vinyl');
    expect(fabricPresetForGarment('crewneck')).toBe('cotton');

    for (const preset of Object.keys(FABRIC_PRESET_PARAMS) as (keyof typeof FABRIC_PRESET_PARAMS)[]) {
      const mat = createStylizedFabricMaterial({ preset, color: '#4c7a57' });
      expect(mat).toBeInstanceOf(THREE.MeshStandardMaterial);
      expect(mat.userData.stylizedFabric).toBe(true);
      expect(mat.userData.fabricPreset).toBe(preset);
      mat.color.set('#3b6ea5');
      expect(mat.color.getHexString()).toBe('3b6ea5');
      mat.dispose();
    }
  });
});
