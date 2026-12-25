/** The player's own approved car in the world. Same part names and motion feed as every drivable vehicle. */
import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { ThreeEvent } from '@react-three/fiber';
import { liveAssetGroups, liveVehicleMotion, useInteractiveAssetsStore, type PlacedInteractiveAsset } from '../../store/useInteractiveAssetsStore';
import { townCar, type ApprovedVehicleId } from '../../engine/vehicleRules';
import { TownCar } from './TownCar';
import { garage } from '../../engine/downtown/garage';
import { air } from '../../engine/downtown/weather';

const RADIUS_FT = 1.08;
export const OwnedCar: React.FC<{ id: ApprovedVehicleId; uid: string; item: PlacedInteractiveAsset }> = ({ id, uid, item }) => {
  const root = useRef<THREE.Group>(null), [w, , l] = townCar(id).size;
  useEffect(() => {
    const g = root.current;
    liveAssetGroups[uid] = g;
    return () => { if (liveAssetGroups[uid] === g) delete liveAssetGroups[uid]; };
  }, [uid]);
  const state = () => {
    const m = liveVehicleMotion[uid], it = useInteractiveAssetsStore.getState().items.find((i) => i.uid === uid) ?? item;
    return { uid, off: garage.off, door: it.partStates.Door_Leaf_Driver ? 1 : 0, trunk: it.partStates.Trunk_Lid_Hinge ? 1 : 0, passengerDoor: it.partStates.Door_Leaf_Passenger ? 1 : 0, rearDoors: [it.partStates.Door_Leaf_Rear_L ? 1 : 0, it.partStates.Door_Leaf_Rear_R ? 1 : 0] as [number, number], rolled: (m?.wheelSpinRad ?? 0) * RADIUS_FT, steer: m?.steerAngleRad ?? 0, braking: m?.braking, reversing: m?.reversing, blinker: -(m?.turnSignal ?? 0) as -1 | 0 | 1, manned: useInteractiveAssetsStore.getState().drivingVehicleUid === uid, lights: !!it.partStates.Lamp_Bulb_Emissive || (air.rain > 0.1 && useInteractiveAssetsStore.getState().drivingVehicleUid === uid), rig: m?.rig };
  };
  const enter = (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); };
  return (
    <group ref={root} position={item.position} rotation={[0, item.rotationY, 0]} userData={{ noGlow: true, ownedCar: uid }} onClick={enter}>
      <TownCar id={id} state={state} />
      <mesh visible={false} position={[0, 2.2, 0]}><boxGeometry args={[w, 4.2, l]} /></mesh>
    </group>
  );
};
