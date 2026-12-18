import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { CylinderCollider, RigidBody } from '@react-three/rapier';
import { loadNormalizedGlb } from '../../engine/assetLoader';
import { applyWarmBrownKayKitBark } from '../../engine/kaykitBarkFix';
import {
  generateSeededScatter,
  getScatterTreeColliders,
  SCATTER_CATEGORIES,
  ScatterCategoryConfig,
  ScatterInstance,
} from '../../world/scatter.config';
import { useClockStore } from '../../store/useClockStore';

interface MeshPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
  localMatrix: THREE.Matrix4;
  windUniforms?: Array<{ uWindTime: { value: number } }>;
}

const _dummy = new THREE.Object3D();
const _mat = new THREE.Matrix4();
const _tiltQ = new THREE.Quaternion();
const _yawQ = new THREE.Quaternion();
const _upAxis = new THREE.Vector3(0, 1, 0);

function applyWindSwayToMaterial(
  orig: THREE.Material,
  windUniforms: Array<{ uWindTime: { value: number } }>
): THREE.Material {
  const mat = orig.clone();
  const uWindTime = { value: 0 };
  windUniforms.push({ uWindTime });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = uWindTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uWindTime;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
float swayMask = clamp(position.y * 1.4, 0.0, 1.0);
float phase = instanceMatrix[3][0] * 0.35 + instanceMatrix[3][2] * 0.35;
transformed.x += sin(uWindTime * 2.1 + phase) * 0.09 * swayMask;
transformed.z += cos(uWindTime * 1.7 + phase * 1.3) * 0.06 * swayMask;`
      );
  };
  mat.customProgramCacheKey = () => 'hb-grass-wind-sway-v1';
  return mat;
}

function writeInstanceMatrix(
  instMesh: THREE.InstancedMesh,
  slot: number,
  it: ScatterInstance,
  partLocal: THREE.Matrix4
): void {
  _dummy.position.set(it.x, it.y, it.z);
  _tiltQ.set(it.tiltQuat[0], it.tiltQuat[1], it.tiltQuat[2], it.tiltQuat[3]);
  _yawQ.setFromAxisAngle(_upAxis, it.rotY);
  _dummy.quaternion.copy(_tiltQ).multiply(_yawQ);
  _dummy.scale.setScalar(it.scale);
  _dummy.updateMatrix();
  _mat.multiplyMatrices(_dummy.matrix, partLocal);
  instMesh.setMatrixAt(slot, _mat);
}

/**
 * Renders an entire scatter category using GPU InstancedMesh (1 draw call per sub-mesh of the GLB).
 * Supports <= 20° slope tilting, 40-ft camera-ring culling for grass, and vertex-shader wind sway!
 */
const InstancedScatterLayer: React.FC<{
  cfg: ScatterCategoryConfig;
  modelUrl: string;
  instances: ScatterInstance[];
}> = ({ cfg, modelUrl, instances }) => {
  const { camera } = useThree();
  const [parts, setParts] = useState<MeshPart[]>([]);
  const meshRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const lastCamRef = useRef<{ x: number; z: number; initialized: boolean }>({
    x: 0,
    z: 0,
    initialized: false,
  });

  useEffect(() => {
    let active = true;
    loadNormalizedGlb(modelUrl, 1).then((root) => {
      if (!active || !root) return;
      root.updateMatrixWorld(true);
      const collected: MeshPart[] = [];
      root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh || !mesh.geometry) return;
        const windUniforms: Array<{ uWindTime: { value: number } }> = [];
        let mat: THREE.Material | THREE.Material[] = Array.isArray(mesh.material)
          ? mesh.material.map((m) => applyWarmBrownKayKitBark(m, modelUrl))
          : applyWarmBrownKayKitBark(mesh.material, modelUrl);
        if (cfg.windSway) {
          mat = Array.isArray(mat)
            ? mat.map((m) => applyWindSwayToMaterial(m, windUniforms))
            : applyWindSwayToMaterial(mat, windUniforms);
        }
        collected.push({
          geometry: mesh.geometry,
          material: mat,
          localMatrix: mesh.matrixWorld.clone(),
          windUniforms: windUniforms.length > 0 ? windUniforms : undefined,
        });
      });
      setParts(collected);
      lastCamRef.current.initialized = false;
    });
    return () => {
      active = false;
    };
  }, [modelUrl, cfg.windSway]);

  // Populate static (non-camera-culled) layers once on load
  useEffect(() => {
    if (parts.length === 0 || instances.length === 0 || cfg.cameraCullRadiusFt) return;
    for (let p = 0; p < parts.length; p++) {
      const instMesh = meshRefs.current[p];
      if (!instMesh) continue;
      const partLocal = parts[p].localMatrix;
      for (let i = 0; i < instances.length; i++) {
        writeInstanceMatrix(instMesh, i, instances[i], partLocal);
      }
      instMesh.count = instances.length;
      instMesh.instanceMatrix.needsUpdate = true;
      instMesh.computeBoundingSphere();
    }
  }, [parts, instances, cfg.cameraCullRadiusFt]);

  // Update vertex-shader wind time + 40-ft camera-ring grass culling (only re-packs when camera moves > 4 ft)
  useFrame(({ clock }) => {
    if (parts.length === 0) return;

    if (cfg.windSway) {
      const t = clock.elapsedTime;
      for (let p = 0; p < parts.length; p++) {
        const uniforms = parts[p].windUniforms;
        if (!uniforms) continue;
        for (let u = 0; u < uniforms.length; u++) {
          uniforms[u].uWindTime.value = t;
        }
      }
    }

    if (!cfg.cameraCullRadiusFt) return;
    const cx = camera.position.x;
    const cz = camera.position.z;
    const last = lastCamRef.current;
    if (last.initialized && (cx - last.x) ** 2 + (cz - last.z) ** 2 < 16) return;

    last.x = cx;
    last.z = cz;
    last.initialized = true;

    const rSq = cfg.cameraCullRadiusFt * cfg.cameraCullRadiusFt;
    for (let p = 0; p < parts.length; p++) {
      const instMesh = meshRefs.current[p];
      if (!instMesh) continue;
      const partLocal = parts[p].localMatrix;
      let visible = 0;
      for (let i = 0; i < instances.length; i++) {
        const it = instances[i];
        const dx = it.x - cx;
        const dz = it.z - cz;
        if (dx * dx + dz * dz <= rSq) {
          writeInstanceMatrix(instMesh, visible, it, partLocal);
          visible++;
        }
      }
      instMesh.count = visible;
      instMesh.instanceMatrix.needsUpdate = true;
    }
  });

  if (parts.length === 0 || instances.length === 0) return null;

  return (
    <group userData={{ noGlow: true }}>
      {parts.map((part, pIdx) => (
        <instancedMesh
          key={`${modelUrl}-${pIdx}`}
          ref={(el) => {
            meshRefs.current[pIdx] = el;
          }}
          args={[part.geometry, undefined, instances.length]}
          material={part.material}
          castShadow={false}
          receiveShadow
          frustumCulled={false}
        />
      ))}
    </group>
  );
};

/**
 * Seeded Poisson-disc GPU-Instanced Vegetation Scatter (KayKit Forest + flo-bit-nature + Ultimate Stylized Nature).
 * Automatically swaps seasonal tree models while keeping every position 100% deterministic!
 */
export const VegetationScatter: React.FC = () => {
  const season = useClockStore((s) => s.season);

  const layers = useMemo(
    () =>
      SCATTER_CATEGORIES.map((cfg) => ({
        cfg,
        instances: generateSeededScatter(cfg).map((it) => ({
          ...it,
          scale: it.scale * cfg.heightFt,
        })),
      })),
    []
  );

  return (
    <group name="seeded-vegetation-scatter" userData={{ noGlow: true }}>
      {layers.flatMap(({ cfg, instances }) => {
        const variants = cfg.variantsBySeason?.[season];
        if (variants && variants.length > 1) {
          return variants.map((url, vIdx) => (
            <InstancedScatterLayer
              key={`${cfg.id}-v${vIdx}`}
              cfg={cfg}
              modelUrl={url}
              instances={instances.filter((_, idx) => idx % variants.length === vIdx)}
            />
          ));
        }
        return [
          <InstancedScatterLayer
            key={cfg.id}
            cfg={cfg}
            modelUrl={cfg.modelBySeason[season]}
            instances={instances}
          />,
        ];
      })}
    </group>
  );
};

/**
 * Lightweight fixed Rapier trunk colliders for scattered trees (mounted inside <Physics>).
 * Grass, bushes, and wildflowers intentionally have no colliders so walking feels smooth.
 */
export const VegetationTreeColliders: React.FC = () => {
  const trees = useMemo(() => getScatterTreeColliders(), []);
  return (
    <RigidBody type="fixed" colliders={false} name="scatter-tree-colliders">
      {trees.map((t) => (
        <CylinderCollider
          key={t.id}
          args={[t.halfHeight, t.radius]}
          position={[t.x, t.y + t.halfHeight, t.z]}
        />
      ))}
    </RigidBody>
  );
};
