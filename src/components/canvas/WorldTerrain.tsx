import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { CuboidCollider, HeightfieldCollider, RigidBody } from '@react-three/rapier';
import {
  BASE_GROUND_Y,
  buildColliderHeights,
  COVE_CENTER,
  COVE_WATER_Y,
  getGroundHeight,
  getGroundNormal,
  TERRAIN_COLLIDER_SEGMENTS,
  TERRAIN_SIZE,
  WEST_HILL_LIGHTHOUSE_POS,
} from '../../world/terrain';
import {
  ACTIVE_WORLD_SQUARES,
  IS_SQUARE_MODE,
  combinedSquareBounds,
} from '../../world/worldSquare';
import { TerrainChunks } from './TerrainChunks';
import { createTerrainSplatMaterial, setTerrainSeason } from '../../engine/terrainSplatMaterial';
import { useClockStore } from '../../store/useClockStore';
import { useGameStore } from '../../store/useGameStore';
import { useTerrainEditStore } from '../../store/useTerrainEditStore';
import { SEASON_CONFIGS } from '../../data/seasons';
import { computeAtmosphereForHour, horizonRingColors } from '../../engine/atmosphereLighting';
import { loadNormalizedGlb } from '../../engine/assetLoader';


/** Slow-drifting 3D stylized cloud from nature-pack-v6 */
const DriftingCloud: React.FC<{
  variant: 1 | 2 | 3;
  startX: number;
  y: number;
  z: number;
  speed: number;
  heightFt: number;
}> = ({ variant, startX, y, z, speed, heightFt }) => {
  const ref = useRef<THREE.Group>(null);
  const [obj, setObj] = useState<THREE.Object3D | null>(null);

  useEffect(() => {
    let active = true;
    loadNormalizedGlb(`/packs/flo-bit-nature/glb/cloud_${variant}.glb`, heightFt).then((m) => {
      if (!active || !m) return;
      m.traverse((n) => {
        const mesh = n as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.castShadow = false;
          mesh.receiveShadow = false;
        }
      });
      setObj(m);
    });
    return () => {
      active = false;
    };
  }, [variant, heightFt]);

  useFrame(({ clock }) => {
    if (!ref.current) return;
    const span = 420;
    const x = -210 + ((startX + 210 + clock.elapsedTime * speed) % span);
    ref.current.position.set(x, y, z);
  });

  if (!obj) return null;
  return (
    <group ref={ref} position={[startX, y, z]} userData={{ noGlow: true }}>
      <primitive object={obj} />
    </group>
  );
};

/**
 * Iconic 30-unit West Hill Lighthouse visible from every hilltop in Maple Creek!
 * Sweeps a warm volumetric light beam across the valley & Pirate Cove at dusk/night.
 */
const WestHillLighthouse: React.FC<{ windowGlow: number }> = ({ windowGlow }) => {
  const beamRef = useRef<THREE.Group>(null);
  const [lx, lz] = WEST_HILL_LIGHTHOUSE_POS;
  const baseY = useMemo(() => getGroundHeight(lx, lz) - 0.3, [lx, lz]);

  useFrame((_, delta) => {
    if (beamRef.current) {
      beamRef.current.rotation.y += Math.min(delta, 0.05) * 0.65;
    }
  });

  const nightActive = windowGlow > 0.2;

  return (
    <group name="west-hill-lighthouse" position={[lx, baseY, lz]} userData={{ noGlow: true }}>
      {/* Stone foundation plinth */}
      <mesh position={[0, 1.5, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[4.4, 5.2, 3.0, 10]} />
        <meshStandardMaterial color="#8b8a84" roughness={0.9} />
      </mesh>
      {/* Red-and-white banded lighthouse tower (26 ft tall) */}
      {[
        { y: 5.5, rTop: 3.7, rBot: 4.1, color: '#f8f5ee' },
        { y: 10.5, rTop: 3.3, rBot: 3.7, color: '#c84b31' },
        { y: 15.5, rTop: 2.9, rBot: 3.3, color: '#f8f5ee' },
        { y: 20.5, rTop: 2.5, rBot: 2.9, color: '#c84b31' },
        { y: 24.5, rTop: 2.2, rBot: 2.5, color: '#f8f5ee' },
      ].map((band, i) => (
        <mesh key={i} position={[0, band.y, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[band.rTop, band.rBot, 5.0, 12]} />
          <meshStandardMaterial color={band.color} roughness={0.72} />
        </mesh>
      ))}
      {/* Gallery deck & dark iron railing */}
      <mesh position={[0, 27.2, 0]} castShadow>
        <cylinderGeometry args={[3.1, 2.5, 0.7, 12]} />
        <meshStandardMaterial color="#374151" roughness={0.55} />
      </mesh>
      {/* Glowing glass lantern room */}
      <mesh position={[0, 29.3, 0]}>
        <cylinderGeometry args={[2.0, 2.0, 3.4, 12]} />
        <meshStandardMaterial
          color="#fff4c4"
          emissive="#ffcf6e"
          emissiveIntensity={nightActive ? 2.4 : 0.45}
          roughness={0.2}
        />
      </mesh>
      {/* Conical copper/red lantern roof */}
      <mesh position={[0, 32.3, 0]} castShadow>
        <coneGeometry args={[2.6, 2.8, 12]} />
        <meshStandardMaterial color="#a83b24" roughness={0.55} />
      </mesh>
      {/* Rotating beacon beam (visible at dusk & night!) */}
      <group ref={beamRef} position={[0, 29.3, 0]}>
        {nightActive && (
          <>
            <mesh position={[0, 0, 26]} rotation={[Math.PI / 2, 0, 0]}>
              <coneGeometry args={[6.5, 52, 16, 1, true]} />
              <meshBasicMaterial
                color="#ffe699"
                transparent
                opacity={0.14 * windowGlow}
                side={THREE.DoubleSide}
                depthWrite={false}
              />
            </mesh>
            <mesh position={[0, 0, -26]} rotation={[-Math.PI / 2, 0, 0]}>
              <coneGeometry args={[6.5, 52, 16, 1, true]} />
              <meshBasicMaterial
                color="#ffe699"
                transparent
                opacity={0.14 * windowGlow}
                side={THREE.DoubleSide}
                depthWrite={false}
              />
            </mesh>
          </>
        )}
        {/* Always mounted; faded by windowGlow to prevent Three.js shader recompilation hitches */}
        <pointLight color="#ffd885" intensity={nightActive ? 24 * windowGlow : 0} distance={60} decay={2} />
      </group>
    </group>
  );
};

/**
 * Horizon ring (terrain spec "Distance and atmosphere"): 8 large flat-shaded mountain
 * silhouettes in 2 layers at radius 200-260, 40-80 units tall. Each layer is ONE merged
 * geometry (2 draw calls total, down from 16 cones). Visual only: no collider, no shadows.
 * The far layer is lighter and bluer; the height fog adds distance haze on top.
 */
const HorizonMountainRing: React.FC<{ nearColor: string; farColor: string }> = ({ nearColor, farColor }) => {
  const [nearGeo, farGeo] = useMemo(
    () => [
      buildRidgeLayer({ seed: 11, startAngle: 0.18, radius: 206, depth: 26, minH: 40, maxH: 60 }),
      buildRidgeLayer({ seed: 29, startAngle: 0.18 + Math.PI / 4, radius: 244, depth: 30, minH: 55, maxH: 80 }),
    ],
    []
  );

  useEffect(
    () => () => {
      nearGeo.dispose();
      farGeo.dispose();
    },
    [nearGeo, farGeo]
  );

  return (
    <group name="horizon-mountain-ring" userData={{ noGlow: true }}>
      <mesh name="horizon-ring-near" geometry={nearGeo} castShadow={false} receiveShadow={false} raycast={() => null}>
        <meshStandardMaterial color={nearColor} roughness={1} flatShading />
      </mesh>
      <mesh name="horizon-ring-far" geometry={farGeo} castShadow={false} receiveShadow={false} raycast={() => null}>
        <meshStandardMaterial color={farColor} roughness={1} flatShading />
      </mesh>
    </group>
  );
};

/** Deterministic 0..1 PRNG (mulberry32) so the skyline is the same on every load. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * One layer of 4 mountain ranges, each spanning ~100 degrees so neighbours overlap and the
 * skyline has no gaps. Each range is a jagged ridge (a few triangle peaks, BotW-style) with a
 * front and back face, so it reads solid from the hilltops too.
 */
function buildRidgeLayer(opts: {
  seed: number;
  startAngle: number;
  radius: number;
  depth: number;
  minH: number;
  maxH: number;
}): THREE.BufferGeometry {
  const rand = mulberry32(opts.seed);
  const RANGES = 4;
  const COLUMNS = 28;
  const SPAN = (Math.PI * 2) / RANGES + 0.18;
  const BASE_Y = -8;
  const positions: number[] = [];

  for (let r = 0; r < RANGES; r++) {
    const a0 = opts.startAngle + (r / RANGES) * Math.PI * 2 - SPAN / 2;
    const radius = opts.radius + (rand() - 0.5) * 10;
    const peaks = Array.from({ length: 3 + Math.floor(rand() * 2) }, () => ({
      at: 0.15 + rand() * 0.7,
      h: opts.minH + rand() * (opts.maxH - opts.minH),
      slope: 1.6 + rand() * 1.4,
    }));
    const ridge: Array<{ front: THREE.Vector3; top: THREE.Vector3; back: THREE.Vector3 }> = [];
    for (let c = 0; c <= COLUMNS; c++) {
      const u = c / COLUMNS;
      const a = a0 + u * SPAN;
      // Tallest triangle peak wins; both range ends taper into the ground
      let h = 0;
      for (const p of peaks) h = Math.max(h, p.h * (1 - Math.abs(u - p.at) * p.slope));
      h *= Math.min(1, u * 6, (1 - u) * 6);
      h = Math.max(h, 0) + (c % 2 === 0 ? 0 : (rand() - 0.5) * 4);
      const cx = Math.cos(a);
      const cz = Math.sin(a);
      ridge.push({
        front: new THREE.Vector3(cx * radius, BASE_Y, cz * radius),
        top: new THREE.Vector3(cx * (radius + opts.depth * 0.45), BASE_Y + Math.max(h, 0.5), cz * (radius + opts.depth * 0.45)),
        back: new THREE.Vector3(cx * (radius + opts.depth), BASE_Y, cz * (radius + opts.depth)),
      });
    }
    const tri = (p: THREE.Vector3, q: THREE.Vector3, w: THREE.Vector3) => positions.push(p.x, p.y, p.z, q.x, q.y, q.z, w.x, w.y, w.z);
    for (let c = 0; c < COLUMNS; c++) {
      const A = ridge[c];
      const B = ridge[c + 1];
      // Front face (toward the town), wound to face inward
      tri(A.front, B.top, A.top);
      tri(A.front, B.front, B.top);
      // Back face
      tri(A.top, B.back, A.back);
      tri(A.top, B.top, B.back);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals(); // non-indexed: flat facet normals
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Heightmap terrain (chunked LOD mesh) + Splat-Map Shader + Rapier HeightfieldCollider +
 * Pirate Cove Water Basin + Horizon Ring + Drifting Clouds + West Hill Lighthouse.
 */
export const WorldTerrain: React.FC = () => {
  const mode = useGameStore((s) => s.mode);
  const season = useClockStore((s) => s.season);
  const currentHour = useClockStore((s) => s.currentHour);
  const brushMode = useTerrainEditStore((s) => s.brushMode);
  const brushRadius = useTerrainEditStore((s) => s.brushRadius);
  const stamps = useTerrainEditStore((s) => s.stamps);
  const editVersion = useTerrainEditStore((s) => s.editVersion);
  const applyStampAt = useTerrainEditStore((s) => s.applyStampAt);

  const [hoverPt, setHoverPt] = useState<[number, number, number] | null>(null);
  const [coveWaterNormal, setCoveWaterNormal] = useState<THREE.Texture | null>(null);
  const coveNormalScale = useMemo(() => new THREE.Vector2(0.4, 0.4), []);
  const sculptingActive = mode === 'architect' && brushMode !== 'off';

  useEffect(() => {
    let active = true;
    let loadedTex: THREE.Texture | null = null;
    new THREE.TextureLoader().load(
      '/textures/atmosphere/creek_water_normal.png',
      (tex) => {
        if (!active) {
          tex.dispose();
          return;
        }
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(12, 12);
        loadedTex = tex;
        setCoveWaterNormal(tex);
      },
      undefined,
      () => {}
    );
    return () => {
      active = false;
      loadedTex?.dispose();
    };
  }, []);

  useFrame((_, delta) => {
    if (coveWaterNormal) {
      const dt = Math.min(delta, 0.05);
      coveWaterNormal.offset.x = (coveWaterNormal.offset.x + dt * 0.06) % 1;
      coveWaterNormal.offset.y = (coveWaterNormal.offset.y + dt * 0.03) % 1;
    }
  });

  const seasonCfg = SEASON_CONFIGS[season];
  const atm = computeAtmosphereForHour(currentHour, 1);
  const ringColors = useMemo(() => horizonRingColors(atm.fogColor, atm.isNight), [atm.fogColor, atm.isNight]);

  // Splat shader (one material for all 64 chunks): seasons only change its uniforms
  const terrainMaterial = useMemo(() => createTerrainSplatMaterial(), []);
  useEffect(() => setTerrainSeason(terrainMaterial, seasonCfg.grassColor, season === 'winter'), [terrainMaterial, seasonCfg.grassColor, season]);
  useEffect(
    () => () => {
      terrainMaterial.userData.splat.uSplat.value.dispose();
      terrainMaterial.dispose();
    },
    [terrainMaterial]
  );

  // Rebuilds from the live edited heightmap whenever player stamps change (skipped in square/stream mode)
  const colliderHeights = useMemo(
    () => (IS_SQUARE_MODE ? null : buildColliderHeights(TERRAIN_COLLIDER_SEGMENTS)),
    [editVersion]
  );

  // Dedicated square/strip terrain patch geometry when ?square= is active (1 draw call, 2 ft grid, zero internal seams!)
  const squareGeo = useMemo(() => {
    if (!IS_SQUARE_MODE) return null;
    const b = combinedSquareBounds(ACTIVE_WORLD_SQUARES);
    const segsX = Math.max(64, Math.round(b.sizeX / 2));
    const segsZ = Math.max(64, Math.round(b.sizeZ / 2));
    const nx = segsX + 1;
    const nz = segsZ + 1;
    const stepX = b.sizeX / segsX;
    const stepZ = b.sizeZ / segsZ;
    const positions = new Float32Array(nx * nz * 3);
    const normals = new Float32Array(nx * nz * 3);
    const nrm = new THREE.Vector3();
    for (let j = 0; j < nz; j++) {
      const z = b.minZ + j * stepZ;
      // Keep the Maple St asphalt & sidewalk corridor (z: 29..60) flush below the road plane (-0.46)
      // so slight terrain heightmap rises outside the town pad never graze through the asphalt.
      const inMapleStCorridor = z >= 29 && z <= 60;
      for (let i = 0; i < nx; i++) {
        const x = b.minX + i * stepX;
        const v = j * nx + i;
        let y = getGroundHeight(x, z);
        if (inMapleStCorridor && y > BASE_GROUND_Y - 0.04) {
          y = BASE_GROUND_Y - 0.04;
        }
        positions[v * 3] = x;
        positions[v * 3 + 1] = y;
        positions[v * 3 + 2] = z;
        getGroundNormal(x, z, nrm);
        normals[v * 3] = nrm.x;
        normals[v * 3 + 1] = nrm.y;
        normals[v * 3 + 2] = nrm.z;
      }
    }
    const indices: number[] = [];
    for (let j = 0; j < segsZ; j++) {
      for (let i = 0; i < segsX; i++) {
        const a = j * nx + i;
        const bIdx = a + 1;
        const c = a + nx;
        const d = c + 1;
        indices.push(a, c, bIdx, bIdx, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.setIndex(indices);
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    return geo;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editVersion]);

  useEffect(() => () => squareGeo?.dispose(), [squareGeo]);

  const farmPlots = useMemo(() => stamps.filter((s) => s.kind === 'farm_plot'), [stamps]);

  const brushColor =
    brushMode === 'raise'
      ? '#10b981'
      : brushMode === 'lower'
      ? '#f59e0b'
      : brushMode === 'flatten'
      ? '#3b82f6'
      : '#92400e';

  if (IS_SQUARE_MODE && squareGeo) {
    const b = combinedSquareBounds(ACTIVE_WORLD_SQUARES);
    const borderY = BASE_GROUND_Y + 0.04;
    const borderW = 0.35;
    return (
      <group name="single-square-terrain" userData={{ noGlow: true }}>
        {/* Square / streamed-strip terrain mesh (1 draw call, continuous across borders) */}
        <mesh geometry={squareGeo} material={terrainMaterial} receiveShadow name="square-terrain-patch" />

        {/* Flat grass horizon skirt extending smoothly to the horizon (no void!) */}
        <mesh
          position={[b.cx, BASE_GROUND_Y - 0.12, b.cz]}
          rotation={[-Math.PI / 2, 0, 0]}
          receiveShadow
          name="square-horizon-skirt"
        >
          <planeGeometry args={[4000, 4000]} />
          <meshStandardMaterial
            color={seasonCfg.grassColor}
            roughness={0.96}
            polygonOffset
            polygonOffsetFactor={2}
          />
        </mesh>

        {/* Faint border right along the active square / strip outer edge */}
        <group name="square-edge-border">
          <mesh position={[b.cx, borderY, b.minZ]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[b.sizeX + borderW, borderW]} />
            <meshBasicMaterial color="#e8efe0" transparent opacity={0.48} depthWrite={false} />
          </mesh>
          <mesh position={[b.cx, borderY, b.maxZ]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[b.sizeX + borderW, borderW]} />
            <meshBasicMaterial color="#e8efe0" transparent opacity={0.48} depthWrite={false} />
          </mesh>
          <mesh position={[b.minX, borderY, b.cz]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[borderW, b.sizeZ]} />
            <meshBasicMaterial color="#e8efe0" transparent opacity={0.48} depthWrite={false} />
          </mesh>
          <mesh position={[b.maxX, borderY, b.cz]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[borderW, b.sizeZ]} />
            <meshBasicMaterial color="#e8efe0" transparent opacity={0.48} depthWrite={false} />
          </mesh>
        </group>

        {/* Lightweight physics floor collider for the active square / streamed strip */}
        <RigidBody type="fixed" colliders={false}>
          <CuboidCollider args={[b.sizeX / 2, 0.5, b.sizeZ / 2]} position={[b.cx, BASE_GROUND_Y - 0.5, b.cz]} />
        </RigidBody>
      </group>
    );
  }

  return (
    <group name="sculpted-world-terrain" userData={{ noGlow: true }}>
      {/* 8 × 8 chunked heightmap mesh, 3 levels of detail, skirted edges + live player sculpt edits */}
      <TerrainChunks
        material={terrainMaterial}
        editVersion={editVersion}
        onTerrainPointerMove={
          sculptingActive ? (pt) => setHoverPt([pt.x, pt.y + 0.14, pt.z]) : undefined
        }
        onTerrainClick={
          sculptingActive
            ? (pt) => {
                const res = applyStampAt(pt.x, pt.z);
                useGameStore.getState().showToast(res.message);
              }
            : undefined
        }
      />

      {/* Glowing Terrain Sculpt / Farm Brush Ring */}
      {sculptingActive && hoverPt && (
        <mesh position={hoverPt} rotation={[-Math.PI / 2, 0, 0]} renderOrder={10}>
          <ringGeometry args={[Math.max(0.5, brushRadius - 0.55), brushRadius, 36]} />
          <meshBasicMaterial color={brushColor} transparent opacity={0.85} side={THREE.DoubleSide} />
        </mesh>
      )}

      {/* Player-Tilled Fertile Farm Plots (flat terraces with raised garden soil rows!) */}
      {farmPlots.map((fp) => {
        const y = getGroundHeight(fp.x, fp.z) + 0.04;
        const innerR = fp.radius * 0.58;
        return (
          <group key={fp.id} position={[fp.x, y, fp.z]}>
            <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
              <circleGeometry args={[innerR, 24]} />
              <meshStandardMaterial color="#5c3d28" roughness={0.96} />
            </mesh>
            {[-0.6, -0.3, 0, 0.3, 0.6].map((frac, rIdx) => {
              const rowZ = frac * innerR;
              const rowLen = Math.sqrt(Math.max(1, innerR * innerR - rowZ * rowZ)) * 1.65;
              return (
                <mesh key={rIdx} position={[0, 0.09, rowZ]} receiveShadow castShadow>
                  <boxGeometry args={[rowLen, 0.16, 0.7]} />
                  <meshStandardMaterial color="#4a2f1d" roughness={0.95} />
                </mesh>
              );
            })}
          </group>
        );
      })}

      {/* One Rapier HeightfieldCollider from the same heightmap (updates cleanly when sculpted!) */}
      {colliderHeights && (
        <RigidBody key={`terrain-col-${editVersion}`} type="fixed" colliders={false}>
          <HeightfieldCollider
            args={[
              TERRAIN_COLLIDER_SEGMENTS,
              TERRAIN_COLLIDER_SEGMENTS,
              colliderHeights,
              { x: TERRAIN_SIZE, y: 1, z: TERRAIN_SIZE },
            ]}
          />
        </RigidBody>
      )}

      {/* Pirate Cove water plane at the spec's -1.5 (pad-relative) over the carved basin */}
      <mesh
        position={[COVE_CENTER[0], COVE_WATER_Y, COVE_CENTER[1]]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
      >
        <circleGeometry args={[94, 40]} />
        <meshStandardMaterial
          color={season === 'winter' ? '#6b9ab8' : '#3d8fa8'}
          emissive="#1e4e63"
          emissiveIntensity={0.18}
          normalMap={coveWaterNormal ?? undefined}
          normalScale={coveNormalScale}
          roughness={0.16}
          metalness={0.18}
          transparent
          opacity={0.88}
        />
      </mesh>

      {/* 2-Layer Distant Horizon Mountain Ring (scaled for 3,200 ft Hyrule valley!) */}
      <group scale={[7.6, 2.8, 7.6]}>
        <HorizonMountainRing nearColor={ringColors.near} farColor={ringColors.far} />
      </group>

      {/* Slow-Drifting Stylized 3D Clouds (flo-bit-nature) */}
      <DriftingCloud variant={1} startX={-520} y={135} z={-420} speed={2.2} heightFt={26} />
      <DriftingCloud variant={2} startX={-80} y={155} z={-640} speed={1.8} heightFt={32} />
      <DriftingCloud variant={3} startX={380} y={142} z={-360} speed={2.4} heightFt={24} />
      <DriftingCloud variant={1} startX={-340} y={148} z={320} speed={1.9} heightFt={28} />
      <DriftingCloud variant={2} startX={460} y={145} z={260} speed={2.1} heightFt={26} />

      {/* Iconic West Hill Lighthouse Landmark */}
      <WestHillLighthouse windowGlow={atm.windowGlow} />
    </group>
  );
};
