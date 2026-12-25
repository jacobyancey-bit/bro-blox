/** While someone is talking, the camera comes round to their face, and the player turns to them. It eases back after. */
import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { cameraHandoff } from '../../engine/cameraHandoff';
import type { DowntownSim } from '../../engine/downtown/sim';
import { surfaceY } from '../../engine/downtown/ground';
import { useDowntownStore } from '../../store/useDowntownStore';
import { useInteractiveAssetsStore } from '../../store/useInteractiveAssetsStore';

/** Feet from the face, how far to the side, and the heights of the eye and of what it looks at (the box of words covers the lower part). */
export const TALK_SHOT = { away: 3.5, side: 0.85, eye: 4.75, at: 4.3, secs: 0.55 };
const at = new THREE.Vector3(), to = new THREE.Vector3(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);

export const TalkCamera: React.FC<{ sim: DowntownSim }> = ({ sim }) => {
  const s = useRef({ w: 0, side: 1, who: null as string | null });
  useEffect(() => () => { cameraHandoff.faceTo = null; }, []);
  useFrame(({ camera }, dt) => {
    const c = s.current, talk = useDowntownStore.getState().talk, n = talk && !useInteractiveAssetsStore.getState().drivingVehicleUid ? sim.npcs.find((x) => x.id === talk.npc) : undefined, p = cameraHandoff.playerPos;
    c.w = Math.max(0, Math.min(1, c.w + (n ? dt : -dt) / TALK_SHOT.secs));
    cameraHandoff.faceTo = n ? Math.atan2(n.x - p.x, n.z - p.z) : null;
    if (n) {
      const dx = p.x - n.x, dz = p.z - n.z, d = Math.max(0.5, Math.hypot(dx, dz)), ux = dx / d, uz = dz / d;
      // The side the camera is already on, so it never swings across the two of them.
      if (c.who !== n.id) { c.who = n.id; c.side = (camera.position.x - n.x) * uz - (camera.position.z - n.z) * ux >= 0 ? 1 : -1; }
      const away = THREE.MathUtils.clamp(d - 0.4, 2.7, TALK_SHOT.away), y = surfaceY(n.x, n.z);
      at.set(n.x + ux * away + uz * c.side * TALK_SHOT.side, y + TALK_SHOT.eye, n.z + uz * away - ux * c.side * TALK_SHOT.side);
      to.set(n.x, y + TALK_SHOT.at, n.z);
    } else c.who = null;
    if (c.w <= 0) return;
    const e = c.w * c.w * (3 - 2 * c.w);
    camera.position.lerp(at, e);
    camera.quaternion.slerp(q.setFromRotationMatrix(m.lookAt(at, to, up)), e);
    camera.updateMatrixWorld();
  });
  return null;
};
