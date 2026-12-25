import React, { useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { BIOME_RESIDENTS, type AnimalFolkSpecies, type BiomeResidentDef } from '../../data/biomeResidents';
import { BIOME_RESOURCES } from '../../data/biomeRulesets';
import { buildResidentAppearance } from '../../engine/residentAppearance';
import { getGroundHeight } from '../../world/terrain';
import { useBiomeProgressionStore } from '../../store/useBiomeProgressionStore';
import { useGameStore } from '../../store/useGameStore';
import { Person } from './Person';

/**
 * Sculpted anthropomorphic animal ears, snouts/beaks, antlers & tails anchored
 * in CozyAvatar v2 coordinates (head center y = 3.74, torso back y = 1.95)
 * so all 7 Animal-Folk residents share the exact same cozy stylized rig & clothing as humans.
 */
const AnimalFolkOverlay: React.FC<{
  species: AnimalFolkSpecies;
  furColor: string;
  muzzleColor: string;
}> = ({ species, furColor, muzzleColor }) => {
  return (
    <group userData={{ noGlow: true }}>
      {/* Head-mounted species ears / antlers / snout (head center = [0, 3.74, 0]) */}
      <group position={[0, 3.74, 0]}>
        {(species === 'bear' || species === 'otter') && (
          <>
            {[-1, 1].map((sx) => (
              <mesh key={`ear-${sx}`} position={[sx * 0.44, 0.48, -0.02]} castShadow>
                <sphereGeometry args={[species === 'bear' ? 0.2 : 0.14, 12, 10]} />
                <meshStandardMaterial color={furColor} roughness={0.78} />
              </mesh>
            ))}
            <mesh position={[0, -0.1, 0.52]} scale={[1.15, 0.78, 0.9]}>
              <sphereGeometry args={[0.16, 12, 10]} />
              <meshStandardMaterial color={muzzleColor} roughness={0.75} />
            </mesh>
            <mesh position={[0, -0.04, 0.65]}>
              <sphereGeometry args={[0.055, 10, 8]} />
              <meshStandardMaterial color="#1f1a18" roughness={0.5} />
            </mesh>
          </>
        )}

        {species === 'rabbit' && (
          <>
            {[-1, 1].map((sx) => (
              <group key={`ear-${sx}`} position={[sx * 0.24, 0.88, -0.04]} rotation={[0, 0, -sx * 0.14]}>
                <mesh castShadow>
                  <capsuleGeometry args={[0.1, 0.56, 8, 12]} />
                  <meshStandardMaterial color={furColor} roughness={0.78} />
                </mesh>
                <mesh position={[0, 0, 0.055]}>
                  <capsuleGeometry args={[0.055, 0.42, 6, 8]} />
                  <meshStandardMaterial color="#f4a7b9" roughness={0.75} />
                </mesh>
              </group>
            ))}
            <mesh position={[0, -0.06, 0.57]}>
              <sphereGeometry args={[0.05, 10, 8]} />
              <meshStandardMaterial color="#f4a7b9" roughness={0.65} />
            </mesh>
          </>
        )}

        {(species === 'wolf' || species === 'fox') && (
          <>
            {[-1, 1].map((sx) => (
              <mesh key={`ear-${sx}`} position={[sx * 0.36, 0.62, -0.02]} rotation={[0, 0, -sx * 0.24]} castShadow>
                <coneGeometry args={[0.18, 0.44, 8]} />
                <meshStandardMaterial color={furColor} roughness={0.78} />
              </mesh>
            ))}
            <mesh position={[0, -0.1, 0.56]} rotation={[Math.PI / 2, 0, 0]}>
              <coneGeometry args={[0.16, 0.34, 10]} />
              <meshStandardMaterial color={muzzleColor} roughness={0.75} />
            </mesh>
            <mesh position={[0, -0.09, 0.73]}>
              <sphereGeometry args={[0.05, 8, 8]} />
              <meshStandardMaterial color="#1f1a18" roughness={0.5} />
            </mesh>
          </>
        )}

        {species === 'owl' && (
          <>
            {[-1, 1].map((sx) => (
              <mesh key={`tuft-${sx}`} position={[sx * 0.4, 0.56, 0.04]} rotation={[0, 0, -sx * 0.38]} castShadow>
                <coneGeometry args={[0.12, 0.32, 6]} />
                <meshStandardMaterial color={furColor} roughness={0.78} />
              </mesh>
            ))}
            <mesh position={[0, -0.06, 0.58]} rotation={[Math.PI / 2 + 0.2, 0, 0]}>
              <coneGeometry args={[0.09, 0.22, 6]} />
              <meshStandardMaterial color={muzzleColor} roughness={0.65} />
            </mesh>
          </>
        )}

        {species === 'deer' && (
          <>
            {[-1, 1].map((sx) => (
              <group key={`antler-${sx}`}>
                <mesh position={[sx * 0.48, 0.4, -0.02]} scale={[1.4, 0.7, 0.6]}>
                  <sphereGeometry args={[0.14, 10, 8]} />
                  <meshStandardMaterial color={furColor} roughness={0.78} />
                </mesh>
                <mesh position={[sx * 0.24, 0.82, -0.02]} rotation={[0, 0, -sx * 0.3]} castShadow>
                  <cylinderGeometry args={[0.032, 0.048, 0.6, 8]} />
                  <meshStandardMaterial color="#c4a484" roughness={0.72} />
                </mesh>
                <mesh position={[sx * 0.38, 0.9, 0.06]} rotation={[0, 0, -sx * 0.7]} castShadow>
                  <cylinderGeometry args={[0.024, 0.034, 0.3, 6]} />
                  <meshStandardMaterial color="#c4a484" roughness={0.72} />
                </mesh>
              </group>
            ))}
            <mesh position={[0, -0.06, 0.56]}>
              <sphereGeometry args={[0.052, 8, 8]} />
              <meshStandardMaterial color="#1f1a18" roughness={0.5} />
            </mesh>
          </>
        )}
      </group>

      {/* Tail anchored to lower back (y = 1.9, -Z) */}
      <group position={[0, 1.9, -0.44]}>
        {(species === 'fox' || species === 'wolf' || species === 'otter') && (
          <>
            <mesh position={[0, -0.08, -0.18]} rotation={[-0.78, 0, 0]} castShadow>
              <capsuleGeometry args={[0.14, 0.62, 8, 10]} />
              <meshStandardMaterial color={furColor} roughness={0.78} />
            </mesh>
            {species === 'fox' && (
              <mesh position={[0, -0.32, -0.42]}>
                <sphereGeometry args={[0.15, 10, 8]} />
                <meshStandardMaterial color={muzzleColor} roughness={0.75} />
              </mesh>
            )}
          </>
        )}
        {(species === 'rabbit' || species === 'bear' || species === 'deer') && (
          <mesh position={[0, -0.04, -0.08]} castShadow>
            <sphereGeometry args={[0.18, 10, 10]} />
            <meshStandardMaterial color={species === 'rabbit' ? muzzleColor : furColor} roughness={0.8} />
          </mesh>
        )}
      </group>
    </group>
  );
};

const BiomeResidentActor: React.FC<{ resident: BiomeResidentDef }> = ({ resident }) => {
  const { camera } = useThree();
  const groupRef = useRef<THREE.Group>(null);
  const animStateRef = useRef({
    walkPhase: 0,
    isMoving: false,
    isCrouching: false,
    swing: 0,
  });
  const [hovered, setHovered] = useState(false);
  const [inRange, setInRange] = useState(false);
  const lastCheckRef = useRef(0);

  const appearance = useMemo(() => buildResidentAppearance(resident), [resident]);
  const baseY = useMemo(
    () => getGroundHeight(resident.homePos[0], resident.homePos[1]),
    [resident.homePos]
  );

  // Proximity-gate rendering so distant biomes cost 0 draw calls until approached
  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.05);
    const now = clock.elapsedTime;
    if (now - lastCheckRef.current > 0.6) {
      lastCheckRef.current = now;
      const dist = Math.hypot(
        camera.position.x - resident.homePos[0],
        camera.position.z - resident.homePos[1]
      );
      const shouldRender = dist < 340;
      if (shouldRender !== inRange) setInRange(shouldRender);
    }

    // Gentle idle patrol loop around homePos with smooth CozyAvatar walk cycle
    if (groupRef.current && inRange && resident.patrolRadiusFt > 0) {
      const t = now * 0.28 + resident.rotationY * 3;
      const x = resident.homePos[0] + Math.cos(t) * resident.patrolRadiusFt;
      const z = resident.homePos[1] + Math.sin(t) * resident.patrolRadiusFt;
      const y = getGroundHeight(x, z);
      groupRef.current.position.set(x, y, z);
      groupRef.current.rotation.y = Math.atan2(-Math.sin(t), Math.cos(t));
      animStateRef.current.isMoving = true;
      animStateRef.current.walkPhase += dt * 4.2;
    } else {
      animStateRef.current.isMoving = false;
    }
  });

  const handleInteract = (e: { stopPropagation?: () => void }) => {
    e.stopPropagation?.();
    const prog = useBiomeProgressionStore.getState();
    prog.discoverBiome(resident.biomeId);
    const resDef = BIOME_RESOURCES[resident.favoriteResource];
    prog.gatherResource(resident.favoriteResource, 1);
    useGameStore.getState().showToast(
      `${resident.speciesBadge} ${resident.name}: "${resident.greeting}" (+1 ${resDef.icon} ${resDef.name})`
    );
  };

  if (!inRange) return null;

  return (
    <group
      ref={groupRef}
      position={[resident.homePos[0], baseY, resident.homePos[1]]}
      rotation={[0, resident.rotationY, 0]}
      userData={{ noGlow: true, biomeResidentId: resident.id }}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHovered(true);
      }}
      onPointerOut={() => setHovered(false)}
      onClick={handleInteract}
    >
      <group scale={1.12}>
        <Person
          appearance={appearance}
          animStateRef={animStateRef}
          heldOverride="none"
        />
        {resident.speciesType === 'animal_folk' && resident.animalSpecies && (
          <group position={[0, 1, 0]}><AnimalFolkOverlay
            species={resident.animalSpecies}
            furColor={resident.palette.skinTone}
            muzzleColor={resident.muzzleColor ?? '#f5e6d3'}
          /></group>
        )}
      </group>
      {hovered && (
        <Html position={[0, 6.2, 0]} center distanceFactor={28} style={{ pointerEvents: 'none' }}>
          <div className="px-2.5 py-1.5 rounded-xl bg-[#fffaf2]/95 border border-[#d8c4aa] shadow-lg text-center whitespace-nowrap">
            <div className="text-[11px] font-bold text-[#3c2f2f]">
              {resident.speciesBadge} · {resident.name}
            </div>
            <div className="text-[10px] font-semibold text-[#7a6352]">{resident.title}</div>
            <div className="text-[9px] font-bold text-[#5c7c66] mt-0.5">
              Click to Talk & Gather {BIOME_RESOURCES[resident.favoriteResource].icon}
            </div>
          </div>
        </Html>
      )}
    </group>
  );
};

export const BiomeResidents3D: React.FC = () => {
  return (
    <group name="biome_residents_3d">
      {BIOME_RESIDENTS.map((resident) => (
        <BiomeResidentActor key={resident.id} resident={resident} />
      ))}
    </group>
  );
};
