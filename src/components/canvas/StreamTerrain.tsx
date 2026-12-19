/**
 * Phase 7 `?square=stream` terrain: one patch per loaded square of the 3 × 3 window, each with its own
 * flat floor collider. Authored squares use the shared splat terrain material over the heightmap;
 * unauthored squares get the fallback meadow (squareStream.fallbackGroundHeight via getGroundHeight)
 * in a plain grass material with a faint border, so they read as "not built yet".
 */
import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import { BASE_GROUND_Y, getGroundHeight, getGroundNormal } from '../../world/terrain';
import { squareWorldBounds, type WorldSquareCoord } from '../../world/worldSquare';
import { isAuthoredSquare, squareKeyOf } from '../../world/squareStream';
import { useSquareStreamStore } from '../../store/useSquareStreamStore';

/** Maple St asphalt + sidewalk corridor: terrain is kept just under the road plane here. */
const MAPLE_CORRIDOR_Z: readonly [number, number] = [29, 60];

/**
 * Heightmap patch over a rectangle (2 ft grid, 1 draw call). Inside the Maple St corridor the ground is
 * capped just under the road plane (-0.46) so slight rises never graze through the asphalt.
 */
export function buildSquarePatchGeometry(minX: number, minZ: number, sizeX: number, sizeZ: number): THREE.BufferGeometry {
  const segsX = Math.max(64, Math.round(sizeX / 2));
  const segsZ = Math.max(64, Math.round(sizeZ / 2));
  const nx = segsX + 1;
  const nz = segsZ + 1;
  const stepX = sizeX / segsX;
  const stepZ = sizeZ / segsZ;
  const positions = new Float32Array(nx * nz * 3);
  const normals = new Float32Array(nx * nz * 3);
  const nrm = new THREE.Vector3();
  for (let j = 0; j < nz; j++) {
    const z = minZ + j * stepZ;
    const inMapleStCorridor = z >= MAPLE_CORRIDOR_Z[0] && z <= MAPLE_CORRIDOR_Z[1];
    for (let i = 0; i < nx; i++) {
      const x = minX + i * stepX;
      const v = j * nx + i;
      let y = getGroundHeight(x, z);
      if (inMapleStCorridor && y > BASE_GROUND_Y - 0.04) y = BASE_GROUND_Y - 0.04;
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
      const c = a + nx;
      indices.push(a, c, a + 1, a + 1, c, c + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}

const BORDER_W = 0.35;
const BORDER_MAT = new THREE.MeshBasicMaterial({ color: '#f3f0e2', transparent: true, opacity: 0.55, depthWrite: false });

const StreamSquarePatch: React.FC<{
  coord: WorldSquareCoord;
  terrainMaterial: THREE.Material;
  meadowMaterial: THREE.Material;
  editVersion: number;
}> = ({ coord, terrainMaterial, meadowMaterial, editVersion }) => {
  const b = squareWorldBounds(coord);
  const authored = isAuthoredSquare(coord);
  const geo = useMemo(
    () => buildSquarePatchGeometry(b.minX, b.minZ, b.sizeFt, b.sizeFt),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [coord.sx, coord.sz, editVersion]
  );
  useEffect(() => () => geo.dispose(), [geo]);
  const borderY = BASE_GROUND_Y + 0.05;
  return (
    <group name={`stream-square-${coord.sx}-${coord.sz}`} userData={{ squareKey: squareKeyOf(coord), authored }}>
      <mesh geometry={geo} material={authored ? terrainMaterial : meadowMaterial} receiveShadow name={authored ? 'stream-terrain-authored' : 'stream-terrain-unauthored'} />
      {!authored && (
        // Faint outline around unauthored land (flat ground, so a fixed height reads cleanly).
        <group name="unauthored-square-border">
          {[
            [b.cx, b.minZ, b.sizeFt, BORDER_W],
            [b.cx, b.maxZ, b.sizeFt, BORDER_W],
            [b.minX, b.cz, BORDER_W, b.sizeFt],
            [b.maxX, b.cz, BORDER_W, b.sizeFt],
          ].map(([x, z, w, d], i) => (
            <mesh key={i} position={[x, borderY, z]} rotation={[-Math.PI / 2, 0, 0]} material={BORDER_MAT} renderOrder={2}>
              <planeGeometry args={[w, d]} />
            </mesh>
          ))}
        </group>
      )}
      {/* Flat floor collider under this square (the controller walks on getWalkHeight; this is for physics props) */}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[b.sizeFt / 2, 0.5, b.sizeFt / 2]} position={[b.cx, BASE_GROUND_Y - 0.5, b.cz]} />
      </RigidBody>
    </group>
  );
};

export const StreamTerrain: React.FC<{ terrainMaterial: THREE.Material; grassColor: string; editVersion: number }> = ({
  terrainMaterial,
  grassColor,
  editVersion,
}) => {
  const loaded = useSquareStreamStore((s) => s.loaded);
  const center = useSquareStreamStore((s) => s.center);
  // Unauthored meadow: the season's grass, a touch lighter and flatter than the authored splat ground.
  const meadowMaterial = useMemo(() => new THREE.MeshStandardMaterial({ roughness: 0.97, metalness: 0 }), []);
  useEffect(() => {
    meadowMaterial.color.set(grassColor).offsetHSL(0, -0.08, 0.04);
  }, [meadowMaterial, grassColor]);
  useEffect(() => () => meadowMaterial.dispose(), [meadowMaterial]);
  const cb = squareWorldBounds(center);

  return (
    <group name="stream-terrain" userData={{ noGlow: true }}>
      {loaded.map((c) => (
        <StreamSquarePatch key={squareKeyOf(c)} coord={c} terrainMaterial={terrainMaterial} meadowMaterial={meadowMaterial} editVersion={editVersion} />
      ))}
      {/* Flat grass horizon skirt under and around the window (follows the current square) */}
      <mesh position={[cb.cx, BASE_GROUND_Y - 0.12, cb.cz]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow name="stream-horizon-skirt">
        <planeGeometry args={[4000, 4000]} />
        <meshStandardMaterial color={grassColor} roughness={0.96} polygonOffset polygonOffsetFactor={2} />
      </mesh>
    </group>
  );
};
