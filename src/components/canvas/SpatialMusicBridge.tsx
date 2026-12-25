import React, { useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { useGameStore } from '../../store/useGameStore';
import { useInteractiveAssetsStore } from '../../store/useInteractiveAssetsStore';
import { useMusicPlayerStore } from '../../store/useMusicPlayerStore';
import { musicPlayerEngine, type SpatialAudioMode } from '../../engine/musicPlayerEngine';
import { cameraHandoff } from '../../engine/cameraHandoff';

/**
 * Zero-allocation 3D Spatial Audio Bridge for the Pocket MP3 Player & Car Stereo.
 * - While driving a car ('pickup' or 'hatchback'): switches to warm 'car_inside' stereo soundstage.
 * - When stepping out of a car while music is playing & leaveCarStereoOn is true:
 *   anchors the music to the parked car in 3D space ('car_exterior') with live HRTF panning & rolloff!
 * - Walking far from the parked car (> 85 ft) or walking normally: switches back to 'headphones'.
 */
export const SpatialMusicBridge: React.FC = () => {
  const { camera } = useThree();
  const fwdRef = useRef(new THREE.Vector3());
  const parkedCarRef = useRef<{ x: number; y: number; z: number } | null>(null);
  const wasDrivingCarRef = useRef(false);
  const lastModeRef = useRef<SpatialAudioMode>('headphones');

  useFrame(() => {
    const drivingId = useGameStore.getState().drivingVehicleId;
    const isDrivingCar = drivingId === 'pickup' || drivingId === 'hatchback' || !!useInteractiveAssetsStore.getState().drivingVehicleUid;
    const mp3 = useMusicPlayerStore.getState();

    let desiredMode: SpatialAudioMode = 'headphones';

    if (isDrivingCar) {
      desiredMode = 'car_inside';
      wasDrivingCarRef.current = true;
      parkedCarRef.current = {
        x: cameraHandoff.playerPos.x,
        y: cameraHandoff.playerPos.y + 2.5,
        z: cameraHandoff.playerPos.z,
      };
    } else {
      if (wasDrivingCarRef.current && mp3.isPlaying && mp3.leaveCarStereoOn && !mp3.headphonesOn && parkedCarRef.current) {
        const dist = Math.hypot(
          camera.position.x - parkedCarRef.current.x,
          camera.position.z - parkedCarRef.current.z
        );
        if (dist <= 85) {
          desiredMode = 'car_exterior';
        } else {
          // Walked far away — smoothly hand back to pocket headphones
          wasDrivingCarRef.current = false;
          desiredMode = 'headphones';
        }
      } else {
        wasDrivingCarRef.current = false;
        desiredMode = 'headphones';
      }
    }

    if (desiredMode !== lastModeRef.current) {
      lastModeRef.current = desiredMode;
      const carPos: [number, number, number] | null =
        desiredMode === 'car_exterior' && parkedCarRef.current
          ? [parkedCarRef.current.x, parkedCarRef.current.y, parkedCarRef.current.z]
          : null;
      mp3.setSpatialState(desiredMode, carPos);
    }

    if (mp3.isPlaying) {
      camera.getWorldDirection(fwdRef.current);
      musicPlayerEngine.updateSpatialAudio(
        desiredMode,
        camera.position,
        fwdRef.current,
        parkedCarRef.current ?? undefined
      );
    }
  });

  return null;
};
