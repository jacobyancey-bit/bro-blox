/**
 * Character Creator camera: while the drawer is open it frames the live avatar (head or whole body),
 * left- or right-drag orbits around her (front / side / back) and the wheel zooms. Mount it after
 * BuilderController and any review camera so it has the last word on the camera each frame.
 */
import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { cameraHandoff, damp } from '../../engine/cameraHandoff';
import { AVATAR_RIG_DIMENSIONS } from '../../engine/avatarPoseRig';
import { useAvatarCreatorStore } from '../../store/useAvatarCreatorStore';

/** Look-at height above her feet (ft): head centre, or mid-body. */
export const CREATOR_TARGET_Y = { head: AVATAR_RIG_DIMENSIONS.headCenterY - 0.1, body: 2.45 } as const;
/** Drawer covers the left of the screen: aim a little to her left so she sits right of centre. */
const SCREEN_SHIFT_FT = { head: 0.55, body: 1.1 } as const;

/** Camera position for an orbit around a point, yaw 0 = in front of an avatar facing `avatarYaw`. */
export function creatorCameraPose(
  feet: { x: number; y: number; z: number },
  avatarYaw: number,
  orbit: { yaw: number; pitch: number; dist: number },
  focus: 'head' | 'body'
): { pos: THREE.Vector3; look: THREE.Vector3 } {
  const a = avatarYaw + orbit.yaw;
  const fx = Math.sin(a);
  const fz = Math.cos(a);
  // Screen-right of the camera, so shifting the look point left moves her right on screen.
  const rx = -fz;
  const rz = fx;
  const shift = SCREEN_SHIFT_FT[focus] * (orbit.dist / (focus === 'head' ? 4.4 : 8.5));
  const look = new THREE.Vector3(feet.x - rx * shift, feet.y + CREATOR_TARGET_Y[focus], feet.z - rz * shift);
  const flat = Math.cos(orbit.pitch) * orbit.dist;
  const pos = new THREE.Vector3(look.x + fx * flat, look.y + Math.sin(orbit.pitch) * orbit.dist, look.z + fz * flat);
  return { pos, look };
}

export const AvatarCreatorCamera: React.FC = () => {
  const open = useAvatarCreatorStore((s) => s.open);
  const { gl } = useThree();
  const look = useMemo(() => new THREE.Vector3(), []);
  const curLook = useRef<THREE.Vector3 | null>(null);
  const curPos = useRef<THREE.Vector3 | null>(null);
  const yawAtOpen = useRef(0);

  // Drag to orbit, wheel to zoom (only while open; BuilderController ignores these then).
  useEffect(() => {
    if (!open) {
      curLook.current = null;
      curPos.current = null;
      return;
    }
    // Freeze the frame of reference at open, so her idle sway never drags the camera around.
    yawAtOpen.current = cameraHandoff.avatarYaw;
    const dom = gl.domElement;
    let dragging = false;
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.button !== 2) return;
      if ((e.target as HTMLElement | null)?.closest?.('[data-hud]')) return;
      dragging = true;
      dom.setPointerCapture?.(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      useAvatarCreatorStore.getState().orbitBy(-e.movementX * 0.009, e.movementY * 0.006);
    };
    const onUp = (e: PointerEvent) => {
      dragging = false;
      if (dom.hasPointerCapture?.(e.pointerId)) dom.releasePointerCapture(e.pointerId);
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      useAvatarCreatorStore.getState().zoomBy(e.deltaY < 0 ? 0.9 : 1.11);
    };
    dom.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    dom.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      dom.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      dom.removeEventListener('wheel', onWheel);
    };
  }, [open, gl]);

  useFrame(({ camera }, delta) => {
    if (!open) return;
    const st = useAvatarCreatorStore.getState();
    const { pos, look: target } = creatorCameraPose(cameraHandoff.playerPos, yawAtOpen.current, st.orbit, st.focus);
    const k = damp(9, Math.min(delta, 0.05));
    // BuilderController rewrites the camera every frame, so the smoothed pose lives here, not on the camera.
    if (!curLook.current || !curPos.current) {
      // Glide in from wherever the play camera was.
      curPos.current = camera.position.clone();
      camera.getWorldDirection(look);
      curLook.current = camera.position.clone().addScaledVector(look, pos.distanceTo(camera.position));
    }
    curPos.current.lerp(pos, k);
    curLook.current.lerp(target, k);
    camera.position.copy(curPos.current);
    camera.up.set(0, 1, 0);
    camera.lookAt(curLook.current);
    camera.updateMatrixWorld();
  });
  return null;
};
