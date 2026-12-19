/**
 * Tile Lab footprint overlay: every 1 ft tile an object covers gets a square in the object's colour (so
 * its w × d can be counted), and its anchor tile (the one occupiedBy points at) gets a dark ring.
 * Drawn on top (no depth test) so it reads under benches and tables from above.
 */
import React, { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useWorldTileStore } from '../../store/useWorldTileStore';
import { useTileLabStore } from '../../store/useTileLabStore';
import { visualSpecOf } from '../../engine/worldTiles/tileVisualSpecs';
import { LAB_GROUND_Y } from '../../engine/tileLab';

const SQUARE = new THREE.PlaneGeometry(0.8, 0.8).rotateX(-Math.PI / 2);
const RING = new THREE.RingGeometry(0.22, 0.36, 4, 1, Math.PI / 4).rotateX(-Math.PI / 2);
const SQUARE_MAT = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.7, depthTest: false, depthWrite: false });
const RING_MAT = new THREE.MeshBasicMaterial({ color: '#0f172a', transparent: true, opacity: 0.9, depthTest: false, depthWrite: false });
const MAX = 2048;
const Y = LAB_GROUND_Y + 0.12;
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3(1, 1, 1);
const _c = new THREE.Color();

export const LabFootprintOverlay: React.FC = () => {
  const on = useTileLabStore((s) => s.footprintOverlay);
  const world = useWorldTileStore((s) => s.world);
  const version = useWorldTileStore((s) => s.version);
  const squares = useRef<THREE.InstancedMesh>(null);
  const rings = useRef<THREE.InstancedMesh>(null);

  const data = useMemo(() => {
    const sq: { x: number; z: number; color: string }[] = [];
    const an: { x: number; z: number }[] = [];
    world.forEachFilledTile((t) => {
      if (!t.objectId || !t.occupiedBy) return;
      const [x, z] = world.tileCenter(t.ix, t.iz);
      sq.push({ x, z, color: visualSpecOf(world.registry.byNumber(t.objectId)?.id).swatch });
      if (t.occupiedBy.ix === t.ix && t.occupiedBy.iz === t.iz) an.push({ x, z });
    });
    return { sq: sq.slice(0, MAX), an: an.slice(0, MAX) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world, version]);

  useLayoutEffect(() => {
    const a = squares.current;
    const b = rings.current;
    if (!a || !b) return;
    data.sq.forEach((d, i) => {
      a.setMatrixAt(i, _m.compose(_p.set(d.x, Y, d.z), _q.identity(), _s));
      a.setColorAt(i, _c.set(d.color));
    });
    a.count = data.sq.length;
    a.instanceMatrix.needsUpdate = true;
    if (a.instanceColor) a.instanceColor.needsUpdate = true;
    data.an.forEach((d, i) => b.setMatrixAt(i, _m.compose(_p.set(d.x, Y + 0.001, d.z), _q.identity(), _s)));
    b.count = data.an.length;
    b.instanceMatrix.needsUpdate = true;
  }, [data]);

  return (
    <group visible={on} name="lab-footprint-overlay">
      <instancedMesh ref={squares} args={[SQUARE, SQUARE_MAT, MAX]} frustumCulled={false} renderOrder={20} />
      <instancedMesh ref={rings} args={[RING, RING_MAT, MAX]} frustumCulled={false} renderOrder={21} />
    </group>
  );
};
