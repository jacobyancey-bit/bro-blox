/**
 * Tile Lab Step 6 ground-transition overlay:
 * - Amber bars along exposed cardinal edges (neighbour has lower priority)
 * - Emerald dots on outer corners
 * - Cyan dots on inner L-bend corners
 * Drawn on top (no depth test) so every border & corner rule reads clearly from above.
 */
import React, { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useWorldTileStore } from '../../store/useWorldTileStore';
import { useTileLabStore } from '../../store/useTileLabStore';
import {
  CORNER_NE,
  CORNER_NW,
  CORNER_SE,
  CORNER_SW,
  GROUND_EDGE_ROT_Y,
  computeGroundTransition,
  type GroundIdAt,
} from '../../engine/worldTiles/groundTransitions';
import { GROUND_LIFT_FT } from '../../engine/worldTiles/tileInstances';
import { LAB_GROUND_Y } from '../../engine/tileLab';

const EDGE_BAR = new THREE.PlaneGeometry(0.84, 0.14).rotateX(-Math.PI / 2).translate(0, 0, 0.41);
const CORNER_DOT = new THREE.CircleGeometry(0.11, 10).rotateX(-Math.PI / 2);

const EDGE_MAT = new THREE.MeshBasicMaterial({ color: '#f59e0b', transparent: true, opacity: 0.9, depthTest: false, depthWrite: false });
const OUTER_MAT = new THREE.MeshBasicMaterial({ color: '#10b981', transparent: true, opacity: 0.95, depthTest: false, depthWrite: false });
const INNER_MAT = new THREE.MeshBasicMaterial({ color: '#06b6d4', transparent: true, opacity: 0.95, depthTest: false, depthWrite: false });

const MAX = 4096;
const Y = LAB_GROUND_Y + 0.13;
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3(1, 1, 1);
const _up = new THREE.Vector3(0, 1, 0);

const CORNER_OFFSETS: ReadonlyArray<readonly [number, number, number]> = [
  [CORNER_NE, 0.4, -0.4],
  [CORNER_SE, 0.4, 0.4],
  [CORNER_SW, -0.4, 0.4],
  [CORNER_NW, -0.4, -0.4],
];

export const LabTransitionOverlay: React.FC = () => {
  const on = useTileLabStore((s) => s.transitionOverlay);
  const world = useWorldTileStore((s) => s.world);
  const version = useWorldTileStore((s) => s.version);
  const edgesRef = useRef<THREE.InstancedMesh>(null);
  const outerRef = useRef<THREE.InstancedMesh>(null);
  const innerRef = useRef<THREE.InstancedMesh>(null);

  const data = useMemo(() => {
    const edges: { x: number; z: number; rotY: number }[] = [];
    const outer: { x: number; z: number }[] = [];
    const inner: { x: number; z: number }[] = [];
    const groundAt: GroundIdAt = (ix, iz) => {
      const g = world.getTile(ix, iz)?.groundId;
      return g ? (world.registry.byNumber(g)?.id ?? null) : null;
    };
    world.forEachFilledTile((t) => {
      if (!t.groundId) return;
      const tr = computeGroundTransition(t.ix, t.iz, groundAt, GROUND_LIFT_FT);
      if (!tr) return;
      const [x, z] = world.tileCenter(t.ix, t.iz);
      for (const [bit, rotY] of GROUND_EDGE_ROT_Y) {
        if (tr.edgeMask & bit) edges.push({ x, z, rotY });
      }
      for (const [bit, dx, dz] of CORNER_OFFSETS) {
        if (tr.outerMask & bit) outer.push({ x: x + dx, z: z + dz });
        if (tr.innerMask & bit) inner.push({ x: x + dx, z: z + dz });
      }
    });
    return {
      edges: edges.slice(0, MAX),
      outer: outer.slice(0, MAX),
      inner: inner.slice(0, MAX),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world, version]);

  useLayoutEffect(() => {
    const eMesh = edgesRef.current;
    const oMesh = outerRef.current;
    const iMesh = innerRef.current;
    if (!eMesh || !oMesh || !iMesh) return;

    data.edges.forEach((d, i) => {
      _q.setFromAxisAngle(_up, d.rotY);
      eMesh.setMatrixAt(i, _m.compose(_p.set(d.x, Y, d.z), _q, _s));
    });
    eMesh.count = data.edges.length;
    eMesh.instanceMatrix.needsUpdate = true;

    _q.identity();
    data.outer.forEach((d, i) => oMesh.setMatrixAt(i, _m.compose(_p.set(d.x, Y + 0.002, d.z), _q, _s)));
    oMesh.count = data.outer.length;
    oMesh.instanceMatrix.needsUpdate = true;

    data.inner.forEach((d, i) => iMesh.setMatrixAt(i, _m.compose(_p.set(d.x, Y + 0.002, d.z), _q, _s)));
    iMesh.count = data.inner.length;
    iMesh.instanceMatrix.needsUpdate = true;
  }, [data]);

  return (
    <group visible={on} name="lab-transition-overlay">
      <instancedMesh ref={edgesRef} args={[EDGE_BAR, EDGE_MAT, MAX]} frustumCulled={false} renderOrder={22} />
      <instancedMesh ref={outerRef} args={[CORNER_DOT, OUTER_MAT, MAX]} frustumCulled={false} renderOrder={23} />
      <instancedMesh ref={innerRef} args={[CORNER_DOT, INNER_MAT, MAX]} frustumCulled={false} renderOrder={23} />
    </group>
  );
};
