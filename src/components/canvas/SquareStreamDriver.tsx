/**
 * Phase 7: feeds the avatar position into useSquareStreamStore every frame (`?square=stream` only), so
 * the 3 × 3 window of loaded squares follows her. Also exposes `window.__squareStream` for QA.
 */
import React, { useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { cameraHandoff } from '../../engine/cameraHandoff';
import { useSquareStreamStore } from '../../store/useSquareStreamStore';
import { isAuthoredSquare, squareAt, squareBadgeText, squareKeyOf } from '../../world/squareStream';
import { getGroundHeight, getWalkHeight } from '../../world/terrain';

declare global {
  interface Window {
    /** `?square=stream` QA: the live window, the square under the avatar and the ground there. */
    __squareStream?: {
      state: () => {
        center: { sx: number; sz: number };
        loaded: string[];
        authored: Record<string, boolean>;
        badge: string;
        seq: number;
        player: { x: number; y: number; z: number; square: { sx: number; sz: number } };
      };
      ground: (x: number, z: number) => { y: number; walk: number };
      /** What is mounted right now: terrain patches per square, home lot, road strips, props, draw stats. */
      scene: () => {
        patches: Record<string, 'authored' | 'unauthored'>;
        house: boolean;
        roads: Record<string, number>;
        propSquares: string[];
        drawCalls: number;
        triangles: number;
      };
    };
  }
}

export const SquareStreamDriver: React.FC = () => {
  const scene = useThree((s) => s.scene);
  const gl = useThree((s) => s.gl);
  useFrame(() => {
    const p = cameraHandoff.playerPos;
    useSquareStreamStore.getState().updateFromPosition(p.x, p.z);
  });

  useEffect(() => {
    window.__squareStream = {
      state: () => {
        const s = useSquareStreamStore.getState();
        const p = cameraHandoff.playerPos;
        return {
          center: { ...s.center },
          loaded: s.loaded.map(squareKeyOf),
          authored: Object.fromEntries(s.loaded.map((c) => [squareKeyOf(c), isAuthoredSquare(c)])),
          badge: squareBadgeText(s.center),
          seq: s.seq,
          player: { x: p.x, y: p.y, z: p.z, square: squareAt(p.x, p.z) },
        };
      },
      ground: (x, z) => ({ y: getGroundHeight(x, z), walk: getWalkHeight(x, z) }),
      scene: () => {
        const patches: Record<string, 'authored' | 'unauthored'> = {};
        const roads: Record<string, number> = {};
        const propSquares: string[] = [];
        let house = false;
        scene.traverse((o) => {
          let m = /^stream-square-(-?\d+)-(-?\d+)$/.exec(o.name);
          if (m) patches[`${m[1]},${m[2]}`] = o.userData.authored ? 'authored' : 'unauthored';
          m = /^stream-roads-(-?\d+)-(-?\d+)$/.exec(o.name);
          if (m) roads[`${m[1]},${m[2]}`] = (roads[`${m[1]},${m[2]}`] ?? 0) + o.children.length;
          m = /^square-props-(-?\d+)-(-?\d+)$/.exec(o.name);
          if (m) propSquares.push(`${m[1]},${m[2]}`);
          if (o.name === 'house-renderer-root') house = true;
        });
        return { patches, house, roads, propSquares: [...new Set(propSquares)], drawCalls: gl.info.render.calls, triangles: gl.info.render.triangles };
      },
    };
    return () => {
      delete window.__squareStream;
    };
  }, [scene, gl]);
  return null;
};
