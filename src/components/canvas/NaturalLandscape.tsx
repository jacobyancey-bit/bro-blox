import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useClockStore } from '../../store/useClockStore';
import { useGameStore } from '../../store/useGameStore';
import { SEASON_CONFIGS } from '../../data/seasons';
import { computeEmergentBiomes } from '../../engine/biomeEngine';
import { loadNormalizedGlb } from '../../engine/assetLoader';
import { applyWarmBrownKayKitBark } from '../../engine/kaykitBarkFix';
import { CREEK_WATER_Y, getCreekCenterZ, getGroundHeight, getSurface } from '../../world/terrain';

interface ExtractedMeshPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

/** Extracts baked world-space BufferGeometries + Materials from a normalized GLB/GLTF for InstancedMesh rendering */
function extractMeshParts(root: THREE.Object3D, modelUrl?: string): ExtractedMeshPart[] {
  const parts: ExtractedMeshPart[] = [];
  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const geo = mesh.geometry.clone();
    geo.applyMatrix4(mesh.matrixWorld);
    const rawMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const baseMat = rawMat ? rawMat.clone() : new THREE.MeshStandardMaterial({ color: '#7a8a68', roughness: 0.85 });
    const mat = applyWarmBrownKayKitBark(baseMat, modelUrl);
    parts.push({ geometry: geo, material: mat });
  });
  return parts;
}

/** Maple Creek water ribbon extent: from inside the cove basin to just past the east bend */
// Starts where the creek spills into the lower cove basin (its own water plane, 0.3 lower)
const CREEK_RIBBON_MIN_X = -60;
const CREEK_RIBBON_MAX_X = 40;
const CREEK_RIBBON_HALF_WIDTH = 8.5; // wider than the water edge (5.4); the 1:3 banks hide the excess
const CREEK_FOOTBRIDGE_Z = getCreekCenterZ(0);

/** Deterministic pseudo-random helper so hills & trees never jump on re-render */
function seeded(i: number): number {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Zelda-Inspired Soft Natural Landscape, Maple Creek Waterway & Emergent Biomes.
 * - Soft painterly rolling hills framing the horizon (season-tinted!)
 * - Winding natural Maple Creek waterway behind the 3× lot with animated water sheen,
 *   rounded river stones, cattail reeds, and an arched timber footbridge
 * - GPU-Instanced multi-tier forest ring that thickens & shifts biome based on what
 *   the player builds and plants in the area!
 */
export const NaturalLandscape: React.FC = () => {
  const season = useClockStore((s) => s.season);
  const furniture = useGameStore((s) => s.blueprint.furniture);
  const unlockedStreets = useGameStore((s) => s.unlockedStreets);

  const seasonCfg = SEASON_CONFIGS[season];
  const biome = useMemo(
    () => computeEmergentBiomes(furniture, unlockedStreets, season),
    [furniture, unlockedStreets, season]
  );

  const waterMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const trunkInstRef = useRef<THREE.InstancedMesh>(null);
  const canopy1InstRef = useRef<THREE.InstancedMesh>(null);
  const canopy2InstRef = useRef<THREE.InstancedMesh>(null);
  const rockInstRef = useRef<THREE.InstancedMesh>(null);
  const gltfTreeRefs = useRef<Record<string, THREE.InstancedMesh | null>>({});
  const gltfRockRefs = useRef<(THREE.InstancedMesh | null)[]>([]);
  const [treeVariants, setTreeVariants] = useState<ExtractedMeshPart[][] | null>(null);
  const [rockVariants, setRockVariants] = useState<ExtractedMeshPart[] | null>(null);
  const [waterNormalMap, setWaterNormalMap] = useState<THREE.Texture | null>(null);

  // Load 4 season-aware low-poly tree variants (normal brown trunks, 530-1,004 tris each)
  useEffect(() => {
    let active = true;
    const TREE_URLS =
      season === 'winter'
        ? [
            '/packs/flo-bit-nature/glb/pine_tree_1_snow.glb',
            '/packs/kaykit-forest/Tree_Bare_1_A_Color1.gltf',
            '/packs/kaykit-forest/Tree_2_A_Color1.gltf',
          ]
        : [
            '/packs/kaykit-forest/Tree_1_A_Color1.gltf',
            '/packs/kaykit-forest/Tree_1_B_Color1.gltf',
            '/packs/kaykit-forest/Tree_2_C_Color1.gltf',
            '/packs/flo-bit-nature/glb/pine_tree_3.glb',
          ];
    Promise.all(TREE_URLS.map((u) => loadNormalizedGlb(u, 13.0))).then((models) => {
      if (!active) return;
      const extracted = models
        .map((m, idx) => (m ? extractMeshParts(m, TREE_URLS[idx]) : []))
        .filter((parts) => parts.length > 0);
      if (extracted.length > 0) setTreeVariants(extracted);
    });
    return () => {
      active = false;
    };
  }, [season]);

  // Load 3 rounder river rock GLTF variants (all natural proportions, no flat slabs) + creek water normal map once
  useEffect(() => {
    let active = true;
    let loadedNormal: THREE.Texture | null = null;
    const ROCK_URLS = [
      '/packs/nature-megakit/Rock_Medium_1.gltf',
      '/packs/nature-megakit/Rock_Medium_2.gltf',
      '/packs/nature-megakit/Rock_Medium_3.gltf',
    ];
    Promise.all(ROCK_URLS.map((u) => loadNormalizedGlb(u, 0.85))).then((models) => {
      if (!active) return;
      const extracted = models
        .map((m) => (m ? extractMeshParts(m)[0] : null))
        .filter((p): p is ExtractedMeshPart => !!p);
      if (extracted.length > 0) setRockVariants(extracted);
    });
    const texLoader = new THREE.TextureLoader();
    texLoader.load(
      '/textures/atmosphere/creek_water_normal.png',
      (tex) => {
        if (!active) {
          tex.dispose();
          return;
        }
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(9, 2.2);
        loadedNormal = tex;
        setWaterNormalMap(tex);
      },
      undefined,
      () => {}
    );
    return () => {
      active = false;
      loadedNormal?.dispose();
    };
  }, []);

  // Subtle living shimmer + scrolling ripple normal map on Maple Creek water
  useFrame((state, delta) => {
    if (waterMatRef.current) {
      const t = state.clock.elapsedTime;
      waterMatRef.current.emissiveIntensity = 0.14 + Math.sin(t * 1.6) * 0.05;
    }
    if (waterNormalMap) {
      const dt = Math.min(delta, 0.05);
      waterNormalMap.offset.x = (waterNormalMap.offset.x + dt * 0.14) % 1;
      waterNormalMap.offset.y = (waterNormalMap.offset.y + dt * 0.04) % 1;
    }
  });

  // Soft distant Zelda-style rolling hills framing the valley (kept well clear of roads & lots)
  const hills = useMemo<
    { pos: [number, number, number]; scale: [number, number, number]; alt?: boolean }[]
  >(
    () => [
      { pos: [-85, -3, -95], scale: [62, 22, 46] },
      { pos: [-10, -4, -108], scale: [75, 26, 48], alt: true },
      { pos: [72, -3, -98], scale: [68, 24, 48] },
      { pos: [135, -3, -45], scale: [55, 20, 62], alt: true },
      { pos: [-128, -3, -20], scale: [52, 19, 66] },
      { pos: [-122, -3, 88], scale: [58, 21, 54], alt: true },
      { pos: [25, -4, 128], scale: [82, 22, 44] },
      { pos: [138, -3, 95], scale: [58, 20, 56], alt: true },
    ],
    []
  );

  // Forest ring coordinates (64 base trees + up to 24 emergent player-planted bonus trees)
  const totalTrees = 64 + biome.forestBonusTrees;
  const treeSpecs = useMemo(() => {
    const arr: { x: number; z: number; s: number; rot: number; isAlt: boolean }[] = [];
    for (let i = 0; i < totalTrees; i++) {
      // Place trees around the creek banks, northern hills, and far western/eastern meadows
      const zone = i % 4;
      let x = 0;
      let z = 0;
      if (zone === 0) {
        // North of Maple Creek
        x = -110 + seeded(i * 3 + 1) * 220;
        z = -68 - seeded(i * 3 + 2) * 34;
      } else if (zone === 1) {
        // Far West hills
        x = -96 - seeded(i * 3 + 1) * 34;
        z = -55 + seeded(i * 3 + 2) * 145;
      } else if (zone === 2) {
        // Far East hills
        x = 104 + seeded(i * 3 + 1) * 34;
        z = -60 + seeded(i * 3 + 2) * 120;
      } else {
        // Soft southern meadow edge beyond the clocktower plaza
        x = -95 + seeded(i * 3 + 1) * 190;
        z = 92 + seeded(i * 3 + 2) * 26;
      }
      // Never drop a tree into the creek, the cove basin or onto a road: nudge it deterministically
      for (let attempt = 1; attempt <= 12; attempt++) {
        const surf = getSurface(x, z);
        if (surf !== 'water' && surf !== 'road') break;
        x += (seeded(i * 13 + attempt) - 0.5) * 24;
        z -= 6 + seeded(i * 17 + attempt) * 6;
      }
      const s = 0.8 + seeded(i * 5 + 4) * 0.75;
      const rot = seeded(i * 7 + 2) * Math.PI * 2;
      const isAlt = seeded(i * 11 + 3) > (biome.blossomGladeActive ? 0.45 : 0.72);
      arr.push({ x, z, s, rot, isAlt });
    }
    return arr;
  }, [totalTrees, biome.blossomGladeActive]);

  // Scattered river stones (~0.6-1.9 ft) hugging the outer Maple Creek banks, keeping water & footbridge clear
  const riverRocks = useMemo(() => {
    const arr: { x: number; z: number; sx: number; sy: number; sz: number; rot: number; tiltX: number; variant: number }[] = [];
    for (let i = 0; i < 30; i++) {
      const x = -56 + (i / 29) * 92 + (seeded(i * 2) - 0.5) * 3.5;
      // Keep the arched footbridge span (x in [-6.5, 6.5]) completely clear of rocks
      if (Math.abs(x) < 6.5) continue;
      const side = i % 2 === 0 ? 1 : -1;
      arr.push({
        x,
        z: getCreekCenterZ(x) + side * (7.4 + seeded(i * 3) * 2.2),
        sx: 0.65 + seeded(i * 5) * 0.85,
        sy: 0.55 + seeded(i * 7) * 0.6,
        sz: 0.65 + seeded(i * 9) * 0.8,
        rot: seeded(i * 11) * Math.PI * 2,
        tiltX: (seeded(i * 13) - 0.5) * 0.18,
        variant: i % 3,
      });
    }
    return arr;
  }, []);

  // Shared GPU geometries (disposed cleanly on unmount)
  const geos = useMemo(
    () => ({
      trunk: new THREE.CylinderGeometry(0.42, 0.65, 4.8, 7),
      canopy1: new THREE.DodecahedronGeometry(3.2, 1),
      canopy2: new THREE.DodecahedronGeometry(2.2, 1),
      rock: new THREE.DodecahedronGeometry(1.0, 1),
    }),
    []
  );

  useEffect(() => {
    return () => {
      geos.trunk.dispose();
      geos.canopy1.dispose();
      geos.canopy2.dispose();
      geos.rock.dispose();
    };
  }, [geos]);

  // Populate instanced tree transforms & seasonal/biome colors (GLTF instanced meshes + code fallback)
  useEffect(() => {
    const dummy = new THREE.Object3D();
    const cPrimary = new THREE.Color(seasonCfg.foliagePrimary);
    const cSecondary = new THREE.Color(
      biome.blossomGladeActive && season !== 'winter' ? '#f2b5c4' : seasonCfg.foliageSecondary
    );

    if (treeVariants && treeVariants.length > 0) {
      treeVariants.forEach((parts, vIdx) => {
        const subset = treeSpecs.filter((_, idx) => idx % treeVariants.length === vIdx);
        parts.forEach((_, partIdx) => {
          const inst = gltfTreeRefs.current[`${vIdx}-${partIdx}`];
          if (!inst) return;
          subset.forEach((t, i) => {
            const gy = getGroundHeight(t.x, t.z) - 0.08;
            dummy.position.set(t.x, gy, t.z);
            dummy.rotation.set(0, t.rot, 0);
            dummy.scale.set(t.s, t.s, t.s);
            dummy.updateMatrix();
            inst.setMatrixAt(i, dummy.matrix);
          });
          inst.count = subset.length;
          inst.instanceMatrix.needsUpdate = true;
        });
      });
    } else if (trunkInstRef.current && canopy1InstRef.current && canopy2InstRef.current) {
      treeSpecs.forEach((t, i) => {
        const gy = getGroundHeight(t.x, t.z) + 0.03;
        dummy.position.set(t.x, gy + 2.4 * t.s, t.z);
        dummy.rotation.set(0, t.rot, 0);
        dummy.scale.set(t.s, t.s, t.s);
        dummy.updateMatrix();
        trunkInstRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(t.x, gy + 6.4 * t.s, t.z);
        dummy.scale.set(t.s * 1.1, t.s * 0.95, t.s * 1.1);
        dummy.updateMatrix();
        canopy1InstRef.current!.setMatrixAt(i, dummy.matrix);
        canopy1InstRef.current!.setColorAt(i, t.isAlt ? cSecondary : cPrimary);

        dummy.position.set(t.x + 0.5 * t.s, gy + 9.1 * t.s, t.z - 0.3 * t.s);
        dummy.scale.set(t.s * 0.95, t.s * 0.85, t.s * 0.95);
        dummy.updateMatrix();
        canopy2InstRef.current!.setMatrixAt(i, dummy.matrix);
        canopy2InstRef.current!.setColorAt(i, t.isAlt ? cSecondary : cPrimary);
      });

      trunkInstRef.current.instanceMatrix.needsUpdate = true;
      canopy1InstRef.current.instanceMatrix.needsUpdate = true;
      canopy2InstRef.current.instanceMatrix.needsUpdate = true;
      if (canopy1InstRef.current.instanceColor) canopy1InstRef.current.instanceColor.needsUpdate = true;
      if (canopy2InstRef.current.instanceColor) canopy2InstRef.current.instanceColor.needsUpdate = true;
    }

    if (rockVariants && rockVariants.length > 0) {
      rockVariants.forEach((_, vIdx) => {
        const inst = gltfRockRefs.current[vIdx];
        if (!inst) return;
        const subset = riverRocks.filter((r) => r.variant % rockVariants.length === vIdx);
        subset.forEach((r, i) => {
          dummy.position.set(r.x, getGroundHeight(r.x, r.z) - 0.12, r.z);
          dummy.rotation.set(r.tiltX, r.rot, 0);
          dummy.scale.set(r.sx, r.sy, r.sz);
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
        });
        inst.count = subset.length;
        inst.instanceMatrix.needsUpdate = true;
      });
    } else if (rockInstRef.current) {
      riverRocks.forEach((r, i) => {
        dummy.position.set(r.x, getGroundHeight(r.x, r.z) - 0.08, r.z);
        dummy.rotation.set(r.tiltX, r.rot, 0);
        dummy.scale.set(r.sx, r.sy, r.sz);
        dummy.updateMatrix();
        rockInstRef.current!.setMatrixAt(i, dummy.matrix);
      });
      rockInstRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [treeSpecs, riverRocks, seasonCfg, biome.blossomGladeActive, season, treeVariants, rockVariants]);

  // Maple Creek water: one ribbon following the same centreline the terrain carves and
  // isWaterPoint() tests, so the drawn water and the placement rules always agree.
  const creekRibbon = useMemo(() => {
    const steps = 54;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const x = CREEK_RIBBON_MIN_X + u * (CREEK_RIBBON_MAX_X - CREEK_RIBBON_MIN_X);
      const cz = getCreekCenterZ(x);
      positions.push(x, 0, cz - CREEK_RIBBON_HALF_WIDTH, x, 0, cz + CREEK_RIBBON_HALF_WIDTH);
      uvs.push(u, 0, u, 1);
      if (i < steps) {
        const a = i * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }, []);

  const waterNormalScale = useMemo(() => new THREE.Vector2(0.45, 0.45), []);

  useEffect(() => () => creekRibbon.dispose(), [creekRibbon]);

  return (
    <group userData={{ noGlow: true, noPick: true }}>
      {/* Seasonal Valley Meadow Base (subtle outer tint beneath the 3x home lot) */}
      {/* Sculpted 400x400 heightmap terrain & hills are now rendered by WorldTerrain.tsx! */}
      {/* Natural Winding Waterway: Maple Creek at the spec's -1.2 (pad-relative) over the -2 bed */}
      <mesh geometry={creekRibbon} position={[0, CREEK_WATER_Y, 0]}>
        <meshStandardMaterial
          ref={waterMatRef}
          color={seasonCfg.waterColor}
          emissive={seasonCfg.waterColor}
          emissiveIntensity={0.14}
          normalMap={waterNormalMap ?? undefined}
          normalScale={waterNormalScale}
          roughness={0.16}
          metalness={0.24}
          transparent
          opacity={0.88}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Cozy Arched Timber Footbridge spanning Maple Creek behind your backyard */}
      <group position={[0, -0.45, CREEK_FOOTBRIDGE_Z]}>
        <mesh position={[0, 1.05, 0]} castShadow receiveShadow>
          <boxGeometry args={[6.5, 0.35, 18]} />
          <meshStandardMaterial color="#9c7352" roughness={0.85} />
        </mesh>
        {[-3.0, 3.0].map((bx) => (
          <group key={`br-${bx}`}>
            <mesh position={[bx, 2.35, 0]} castShadow>
              <boxGeometry args={[0.24, 0.24, 18]} />
              <meshStandardMaterial color="#8a5a3c" roughness={0.85} />
            </mesh>
            {[-8.2, -2.8, 2.8, 8.2].map((bz) => (
              <mesh key={`bp-${bz}`} position={[bx, 1.65, bz]} castShadow>
                <boxGeometry args={[0.3, 1.8, 0.3]} />
                <meshStandardMaterial color="#8a5a3c" roughness={0.85} />
              </mesh>
            ))}
          </group>
        ))}
      </group>

      {/* Emergent Bamboo Sanctuary reeds along the creek when bamboo is planted! */}
      {biome.bambooSanctuaryActive &&
        [-22, -16, -12, 12, 18, 24].map((bx, i) => (
          <group
            key={`bam-${i}`}
            position={[bx, getGroundHeight(bx, getCreekCenterZ(bx) + 8), getCreekCenterZ(bx) + 8]}
          >
            {[-0.4, 0, 0.45].map((ox, j) => (
              <mesh key={j} position={[ox, 4.2 + j * 0.8, ox * 0.6]} castShadow>
                <cylinderGeometry args={[0.14, 0.17, 8.5 + j * 1.5, 7]} />
                <meshStandardMaterial color="#6ca364" roughness={0.65} />
              </mesh>
            ))}
          </group>
        ))}

      {/* GPU-Instanced Forest Trees (4 season-aware stylized GLTF variants with code fallback while loading) */}
      {treeVariants && treeVariants.length > 0 ? (
        treeVariants.flatMap((parts, vIdx) =>
          parts.map((part, partIdx) => (
            <instancedMesh
              key={`forest-tree-${season}-${vIdx}-${partIdx}-${totalTrees}`}
              ref={(el) => {
                gltfTreeRefs.current[`${vIdx}-${partIdx}`] = el;
              }}
              args={[part.geometry, part.material, totalTrees]}
              castShadow
              receiveShadow
            />
          ))
        )
      ) : (
        <>
          <instancedMesh
            ref={trunkInstRef}
            args={[geos.trunk, undefined, totalTrees]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial color="#8a6244" roughness={0.88} />
          </instancedMesh>
          <instancedMesh
            ref={canopy1InstRef}
            args={[geos.canopy1, undefined, totalTrees]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial roughness={0.82} />
          </instancedMesh>
          <instancedMesh
            ref={canopy2InstRef}
            args={[geos.canopy2, undefined, totalTrees]}
            castShadow
          >
            <meshStandardMaterial roughness={0.82} />
          </instancedMesh>
        </>
      )}

      {/* GPU-Instanced River Stones (4 rounder Stylized Nature MegaKit variants with dodecahedron fallback) */}
      {rockVariants && rockVariants.length > 0 ? (
        rockVariants.map((part, vIdx) => (
          <instancedMesh
            key={`river-rock-${vIdx}`}
            ref={(el) => {
              gltfRockRefs.current[vIdx] = el;
            }}
            args={[part.geometry, part.material, riverRocks.length]}
            receiveShadow
          />
        ))
      ) : (
        <instancedMesh
          ref={rockInstRef}
          args={[geos.rock, undefined, riverRocks.length]}
          receiveShadow
        >
          <meshStandardMaterial color="#9aa3ab" roughness={0.9} />
        </instancedMesh>
      )}
    </group>
  );
};
