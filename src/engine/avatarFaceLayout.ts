import * as THREE from 'three';

/**
 * Single source of truth for CozyAvatar & AnimatedPackAvatar head-local face layout.
 * Convention: +Z is face forward; -Z is the back of the head (hair cap / ponytail).
 */
export const AVATAR_FACE_FORWARD_Z = 1 as const;

export const COZY_AVATAR_HEAD = {
  width: 1.05,
  height: 1.02,
  depth: 0.98,
  /** Front plane of the head box (+Z) */
  frontZ: 0.49,
  /** Back plane of the head box (-Z) */
  backZ: -0.49,
} as const;

export const COZY_AVATAR_FACE = {
  /** Left & right forward-facing iris circle positions (+Z, in front of head frontZ) */
  leftEye: [-0.22, 0.06, 0.504] as [number, number, number],
  rightEye: [0.22, 0.06, 0.504] as [number, number, number],
  /** CircleGeometry natively faces +Z with undistorted planar UVs at rotation [0, 0, 0] */
  eyeIrisRotation: [0, 0, 0] as [number, number, number],
  /** Soft rosy cheek blush positions (+Z, proud of head frontZ) */
  leftBlush: [-0.32, -0.09, 0.497] as [number, number, number],
  rightBlush: [0.32, -0.09, 0.497] as [number, number, number],
  /** Freckle dots (+Z, proud of head frontZ) */
  frecklesZ: 0.499,
  /** Glasses group Z (+Z, in front of eyes) */
  glassesZ: 0.53,
  /** Back hair block Z (-Z, behind head center) */
  backHairZ: -0.44,
  /** Ponytail Z (-Z, behind back hair) */
  ponytailZ: -0.68,
} as const;

export interface PackFaceOverlayLayout {
  faceFrontZ: number;
  leftEye: [number, number, number];
  rightEye: [number, number, number];
  eyeRadius: number;
  eyeIrisRotation: [number, number, number];
  leftBlush: [number, number, number];
  rightBlush: [number, number, number];
  blushRadius: number;
  frecklesY: number;
  frecklesZ: number;
  freckleXs: [number, number, number, number];
  freckleRadius: number;
}

/**
 * Derives iris, rosy blush, and freckle positions directly from a Head-bone-space
 * bounding box of the character's Face primitive(s) (and optional left/right eye halves).
 */
export function buildPackFaceOverlayFromBounds(
  faceBox: THREE.Box3,
  leftEyeBox?: THREE.Box3,
  rightEyeBox?: THREE.Box3
): PackFaceOverlayLayout {
  const faceW = Math.max(0.05, faceBox.max.x - faceBox.min.x);
  const faceH = Math.max(0.04, faceBox.max.y - faceBox.min.y);
  const faceMidY = (faceBox.min.y + faceBox.max.y) * 0.5;
  const frontZ = faceBox.max.z;

  const hasLeft = leftEyeBox && !leftEyeBox.isEmpty();
  const hasRight = rightEyeBox && !rightEyeBox.isEmpty();

  const leftX = hasLeft ? (leftEyeBox.min.x + leftEyeBox.max.x) * 0.5 : faceBox.min.x + faceW * 0.24;
  const rightX = hasRight ? (rightEyeBox.min.x + rightEyeBox.max.x) * 0.5 : faceBox.max.x - faceW * 0.24;
  const leftY = hasLeft ? (leftEyeBox.min.y + leftEyeBox.max.y) * 0.5 : faceMidY;
  const rightY = hasRight ? (rightEyeBox.min.y + rightEyeBox.max.y) * 0.5 : faceMidY;
  const eyeW = hasLeft
    ? Math.max(0.03, leftEyeBox.max.x - leftEyeBox.min.x)
    : faceW * 0.28;

  const eyeRadius = Math.max(0.025, Math.min(eyeW, faceH) * 0.42);
  const eyeZ = frontZ + Math.max(0.008, faceH * 0.045);

  // Blush sits clearly below the bottom edge of the eyes and slightly outside each eye
  const blushY = faceBox.min.y - faceH * 0.34;
  const blushZ = frontZ + Math.max(0.006, faceH * 0.03);
  const blushRadius = Math.max(0.024, faceH * 0.32);
  const blushOutX = eyeW * 0.3;

  // Freckles sit across the nose/upper cheeks just below the eyes
  const frecklesY = faceBox.min.y - faceH * 0.14;
  const frecklesZ = frontZ + Math.max(0.007, faceH * 0.035);
  const spanX = Math.max(0.08, (rightX - leftX) * 0.5);

  return {
    faceFrontZ: frontZ,
    leftEye: [leftX, leftY, eyeZ],
    rightEye: [rightX, rightY, eyeZ],
    eyeRadius,
    eyeIrisRotation: [0, 0, 0],
    leftBlush: [leftX - blushOutX, blushY, blushZ],
    rightBlush: [rightX + blushOutX, blushY, blushZ],
    blushRadius,
    frecklesY,
    frecklesZ,
    freckleXs: [
      leftX - spanX * 0.12,
      leftX + spanX * 0.28,
      rightX - spanX * 0.28,
      rightX + spanX * 0.12,
    ],
    freckleRadius: Math.max(0.01, faceH * 0.075),
  };
}

/**
 * Measures the real Face material primitive bounds of a loaded Quaternius pack character
 * transformed into `headBone`'s local space (`inverse(headBone.matrixWorld) * mesh.matrixWorld`).
 * Works across all humanoid pack characters regardless of head scale or proportion differences.
 */
export function computePackFaceOverlayLayout(
  root: THREE.Object3D,
  headBone: THREE.Object3D
): PackFaceOverlayLayout | null {
  root.updateMatrixWorld(true);
  const invHead = new THREE.Matrix4().copy(headBone.matrixWorld).invert();
  const meshToHead = new THREE.Matrix4();
  const pt = new THREE.Vector3();

  const faceBox = new THREE.Box3();
  const leftBox = new THREE.Box3();
  const rightBox = new THREE.Box3();

  const recordPoint = (v: THREE.Vector3) => {
    faceBox.expandByPoint(v);
    if (v.x < 0) leftBox.expandByPoint(v);
    else if (v.x > 0) rightBox.expandByPoint(v);
  };

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!pos) return;

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const faceMatIndices = new Set<number>();
    mats.forEach((m, idx) => {
      if (m && typeof m.name === 'string' && m.name.trim().toLowerCase() === 'face') {
        faceMatIndices.add(idx);
      }
    });
    if (faceMatIndices.size === 0) return;

    meshToHead.multiplyMatrices(invHead, mesh.matrixWorld);
    const index = mesh.geometry.getIndex();
    const groups = mesh.geometry.groups;

    if (groups && groups.length > 0) {
      for (const g of groups) {
        if (!faceMatIndices.has(g.materialIndex ?? 0)) continue;
        const end = g.start + g.count;
        for (let i = g.start; i < end; i++) {
          const vi = index ? index.getX(i) : i;
          pt.fromBufferAttribute(pos, vi).applyMatrix4(meshToHead);
          recordPoint(pt);
        }
      }
    } else {
      for (let i = 0; i < pos.count; i++) {
        pt.fromBufferAttribute(pos, i).applyMatrix4(meshToHead);
        recordPoint(pt);
      }
    }
  });

  if (faceBox.isEmpty()) return null;
  return buildPackFaceOverlayFromBounds(faceBox, leftBox, rightBox);
}
