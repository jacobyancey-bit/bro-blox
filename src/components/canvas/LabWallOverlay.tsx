/**
 * Tile Lab wall-mask overlay: a coloured floor square under every wall tile showing its auto-tile role
 * (and whether the post rule gives it a post), plus a dark bar toward each neighbour in its mask.
 * Drawn on top of everything (no depth test) so it reads through garden walls and hedges from above.
 */
import React, { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useWorldTileStore } from '../../store/useWorldTileStore';
import { useTileLabStore } from '../../store/useTileLabStore';
import { WALL_ARM_ROT_Y, wallTileHasPost } from '../../engine/worldTiles/tileInstances';
import { wallRole, type WallRole } from '../../engine/worldTiles/wallPosts';
import { LAB_GROUND_Y } from '../../engine/tileLab';

/** Overlay colours (also the panel legend). */
export const WALL_ROLE_COLORS: Readonly<Record<WallRole | 'straight_post', string>> = {
  single: '#94a3b8',
  end: '#ef4444',
  corner: '#f59e0b',
  tee: '#a855f7',
  cross: '#ec4899',
  straight_post: '#2563eb',
  straight: '#bae6fd',
};

const SQUARE = new THREE.PlaneGeometry(0.72, 0.72).rotateX(-Math.PI / 2);
// A bar from the tile centre to its +Z edge; rotated per mask bit like a wall arm.
const BAR = new THREE.PlaneGeometry(0.14, 0.5).rotateX(-Math.PI / 2).translate(0, 0, 0.25);
const SQUARE_MAT = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, depthTest: false, depthWrite: false });
const BAR_MAT = new THREE.MeshBasicMaterial({ color: '#0f172a', transparent: true, opacity: 0.85, depthTest: false, depthWrite: false });
const MAX = 1024;
const Y = LAB_GROUND_Y + 0.11;

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3(1, 1, 1);
const _y = new THREE.Vector3(0, 1, 0);
const _c = new THREE.Color();

export const LabWallOverlay: React.FC = () => {
  const on = useTileLabStore((s) => s.wallOverlay);
  const world = useWorldTileStore((s) => s.world);
  const version = useWorldTileStore((s) => s.version);
  const squares = useRef<THREE.InstancedMesh>(null);
  const bars = useRef<THREE.InstancedMesh>(null);

  const data = useMemo(() => {
    const sq: { x: number; z: number; color: string }[] = [];
    const br: { x: number; z: number; rotY: number }[] = [];
    world.forEachFilledTile((t) => {
      if (!t.wallId) return;
      const [x, z] = world.tileCenter(t.ix, t.iz);
      const role = wallRole(t.wallMask);
      const key = role === 'straight' && wallTileHasPost(world, t.ix, t.iz) ? 'straight_post' : role;
      sq.push({ x, z, color: WALL_ROLE_COLORS[key] });
      for (const [bit, rotY] of WALL_ARM_ROT_Y) if (t.wallMask & bit) br.push({ x, z, rotY });
    });
    return { sq: sq.slice(0, MAX), br: br.slice(0, MAX) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world, version]);

  useLayoutEffect(() => {
    const a = squares.current;
    const b = bars.current;
    if (!a || !b) return;
    data.sq.forEach((d, i) => {
      a.setMatrixAt(i, _m.compose(_p.set(d.x, Y, d.z), _q.identity(), _s));
      a.setColorAt(i, _c.set(d.color));
    });
    a.count = data.sq.length;
    a.instanceMatrix.needsUpdate = true;
    if (a.instanceColor) a.instanceColor.needsUpdate = true;
    data.br.forEach((d, i) => b.setMatrixAt(i, _m.compose(_p.set(d.x, Y + 0.001, d.z), _q.setFromAxisAngle(_y, d.rotY), _s)));
    b.count = data.br.length;
    b.instanceMatrix.needsUpdate = true;
  }, [data]);

  return (
    <group visible={on} name="lab-wall-overlay">
      <instancedMesh ref={squares} args={[SQUARE, SQUARE_MAT, MAX]} frustumCulled={false} renderOrder={20} />
      <instancedMesh ref={bars} args={[BAR, BAR_MAT, MAX]} frustumCulled={false} renderOrder={21} />
    </group>
  );
};
