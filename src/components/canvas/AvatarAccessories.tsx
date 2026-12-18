import React from 'react';
import type { AccessoryId, BackItemId } from '../../types/character';
import { useAvatarTextures } from '../../engine/avatarTextures';
import { COZY_AVATAR_FACE } from '../../engine/avatarFaceLayout';

/**
 * Shared 3D headwear, glasses & crowns — rendered in head-local coordinates
 * so both the rigged Animated Character Pack (via Head bone portal) and CozyAvatar can wear them.
 */
export const AvatarHeadAccessory: React.FC<{ accessory: AccessoryId }> = ({ accessory }) => {
  const { fabricMap, fabricNormal } = useAvatarTextures();
  if (!accessory || accessory === 'none') return null;

  return (
    <group userData={{ noGlow: true }}>
      {accessory === 'hardhat' && (
        <group position={[0, 0.56, 0]}>
          <mesh castShadow>
            <sphereGeometry args={[0.64, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
            <meshStandardMaterial color="#f5b82e" roughness={0.35} />
          </mesh>
          <mesh position={[0, 0.02, 0.14]} castShadow>
            <cylinderGeometry args={[0.72, 0.72, 0.08, 18]} />
            <meshStandardMaterial color="#f5b82e" roughness={0.35} />
          </mesh>
        </group>
      )}

      {accessory === 'beret' && (
        <group position={[0.08, 0.62, -0.02]} rotation={[0.1, 0, -0.18]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.66, 0.58, 0.24, 16]} />
            <meshStandardMaterial
              color="#c85a5a"
              map={fabricMap ?? undefined}
              normalMap={fabricNormal ?? undefined}
              roughness={0.88}
            />
          </mesh>
          <mesh position={[0, 0.16, 0]}>
            <cylinderGeometry args={[0.05, 0.05, 0.14, 8]} />
            <meshStandardMaterial color="#c85a5a" map={fabricMap ?? undefined} roughness={0.88} />
          </mesh>
        </group>
      )}

      {accessory === 'bow' && (
        <group position={[0.38, 0.58, 0.22]} rotation={[0, 0.2, -0.25]}>
          <mesh position={[-0.18, 0, 0]}>
            <boxGeometry args={[0.26, 0.18, 0.1]} />
            <meshStandardMaterial color="#e87a90" map={fabricMap ?? undefined} roughness={0.7} />
          </mesh>
          <mesh position={[0.18, 0, 0]}>
            <boxGeometry args={[0.26, 0.18, 0.1]} />
            <meshStandardMaterial color="#e87a90" map={fabricMap ?? undefined} roughness={0.7} />
          </mesh>
          <mesh>
            <sphereGeometry args={[0.09, 8, 8]} />
            <meshStandardMaterial color="#d65c75" map={fabricMap ?? undefined} roughness={0.7} />
          </mesh>
        </group>
      )}

      {accessory === 'glasses' && (
        <group position={[0, 0.06, COZY_AVATAR_FACE.glassesZ]}>
          <mesh position={[-0.22, 0, 0]}>
            <torusGeometry args={[0.16, 0.03, 8, 18]} />
            <meshStandardMaterial color="#3c2f2f" metalness={0.5} roughness={0.3} />
          </mesh>
          <mesh position={[0.22, 0, 0]}>
            <torusGeometry args={[0.16, 0.03, 8, 18]} />
            <meshStandardMaterial color="#3c2f2f" metalness={0.5} roughness={0.3} />
          </mesh>
          <mesh position={[0, 0, 0]}>
            <boxGeometry args={[0.14, 0.03, 0.03]} />
            <meshStandardMaterial color="#3c2f2f" metalness={0.5} roughness={0.3} />
          </mesh>
        </group>
      )}

      {accessory === 'sunhat' && (
        <group position={[0, 0.56, 0]}>
          <mesh castShadow>
            <cylinderGeometry args={[1.18, 1.22, 0.08, 22]} />
            <meshStandardMaterial
              color="#e6c992"
              map={fabricMap ?? undefined}
              normalMap={fabricNormal ?? undefined}
              roughness={0.88}
            />
          </mesh>
          <mesh position={[0, 0.22, 0]} castShadow>
            <cylinderGeometry args={[0.55, 0.64, 0.42, 18]} />
            <meshStandardMaterial
              color="#e6c992"
              map={fabricMap ?? undefined}
              normalMap={fabricNormal ?? undefined}
              roughness={0.88}
            />
          </mesh>
          <mesh position={[0, 0.08, 0]}>
            <cylinderGeometry args={[0.65, 0.65, 0.1, 18]} />
            <meshStandardMaterial color="#e07a6b" map={fabricMap ?? undefined} roughness={0.7} />
          </mesh>
        </group>
      )}

      {accessory === 'catears' && (
        <group position={[0, 0.58, 0.05]}>
          <mesh position={[-0.36, 0.18, 0]} rotation={[0, 0, 0.22]} castShadow>
            <coneGeometry args={[0.22, 0.42, 4]} />
            <meshStandardMaterial color="#3c2f2f" roughness={0.75} />
          </mesh>
          <mesh position={[0.36, 0.18, 0]} rotation={[0, 0, -0.22]} castShadow>
            <coneGeometry args={[0.22, 0.42, 4]} />
            <meshStandardMaterial color="#3c2f2f" roughness={0.75} />
          </mesh>
          <mesh position={[-0.36, 0.16, 0.08]} rotation={[0, 0, 0.22]}>
            <coneGeometry args={[0.12, 0.26, 4]} />
            <meshStandardMaterial color="#f2a7b8" roughness={0.8} />
          </mesh>
          <mesh position={[0.36, 0.16, 0.08]} rotation={[0, 0, -0.22]}>
            <coneGeometry args={[0.12, 0.26, 4]} />
            <meshStandardMaterial color="#f2a7b8" roughness={0.8} />
          </mesh>
        </group>
      )}

      {accessory === 'flowercrown' && (
        <group position={[0, 0.56, 0]}>
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
            const a = (i / 8) * Math.PI * 2;
            const colors = ['#f2a7b8', '#f7d58b', '#c7b8d9', '#9fd4a3'];
            return (
              <mesh key={i} position={[Math.cos(a) * 0.58, 0.05, Math.sin(a) * 0.56]}>
                <sphereGeometry args={[0.13, 8, 8]} />
                <meshStandardMaterial color={colors[i % colors.length]} roughness={0.65} />
              </mesh>
            );
          })}
        </group>
      )}

      {accessory === 'crown' && (
        <group position={[0, 0.62, 0]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.52, 0.46, 0.26, 16]} />
            <meshStandardMaterial color="#f0c048" metalness={0.85} roughness={0.2} />
          </mesh>
          {[0, 1, 2, 3, 4, 5].map((i) => {
            const a = (i / 6) * Math.PI * 2;
            return (
              <mesh key={i} position={[Math.cos(a) * 0.46, 0.22, Math.sin(a) * 0.46]} castShadow>
                <coneGeometry args={[0.12, 0.28, 4]} />
                <meshStandardMaterial color="#f5c542" metalness={0.85} roughness={0.2} />
              </mesh>
            );
          })}
          <mesh position={[0, 0.04, 0.48]}>
            <octahedronGeometry args={[0.1, 0]} />
            <meshStandardMaterial color="#e11d48" emissive="#e11d48" emissiveIntensity={0.45} />
          </mesh>
        </group>
      )}
    </group>
  );
};

/**
 * Shared 3D back slot items (Canvas Backpack, Builder Tool Pack, Cozy Fairy Wings)
 * centered at origin so they attach cleanly to a Torso bone.
 */
export const AvatarBackItem: React.FC<{ backItem?: BackItemId; accentColor?: string }> = ({
  backItem,
  accentColor = '#5b7fa6',
}) => {
  if (!backItem || backItem === 'none') return null;

  return (
    <group userData={{ noGlow: true }}>
      {backItem === 'backpack' && (
        <group>
          <mesh castShadow>
            <boxGeometry args={[0.84, 0.98, 0.36]} />
            <meshStandardMaterial color={accentColor} roughness={0.85} />
          </mesh>
          <mesh position={[0, -0.18, -0.2]} castShadow>
            <boxGeometry args={[0.66, 0.44, 0.14]} />
            <meshStandardMaterial color="#d4a373" roughness={0.82} />
          </mesh>
          <mesh position={[0, 0.12, -0.22]}>
            <boxGeometry args={[0.16, 0.14, 0.06]} />
            <meshStandardMaterial color="#d4a037" metalness={0.75} roughness={0.25} />
          </mesh>
        </group>
      )}

      {backItem === 'toolpack' && (
        <group>
          <mesh castShadow>
            <boxGeometry args={[0.82, 0.78, 0.32]} />
            <meshStandardMaterial color="#8c5830" roughness={0.78} />
          </mesh>
          <mesh position={[-0.22, 0.48, 0]} rotation={[0, 0, 0.2]}>
            <cylinderGeometry args={[0.04, 0.04, 0.55, 8]} />
            <meshStandardMaterial color="#d4a373" roughness={0.7} />
          </mesh>
          <mesh position={[0.22, 0.45, 0]} rotation={[0, 0, -0.2]}>
            <boxGeometry args={[0.14, 0.55, 0.04]} />
            <meshStandardMaterial color="#f5b82e" roughness={0.5} />
          </mesh>
        </group>
      )}

      {backItem === 'wings' && (
        <group position={[0, 0.16, 0.08]}>
          {[-1, 1].map((side) => (
            <group key={side} rotation={[0, side * 0.42, 0]}>
              <mesh position={[side * 0.72, 0.38, -0.15]} rotation={[0, 0, side * 0.25]}>
                <boxGeometry args={[1.15, 0.72, 0.05]} />
                <meshStandardMaterial
                  color="#f6d5f7"
                  emissive="#e8b4f8"
                  emissiveIntensity={0.35}
                  transparent
                  opacity={0.78}
                  roughness={0.2}
                />
              </mesh>
              <mesh position={[side * 0.52, -0.25, -0.15]} rotation={[0, 0, -side * 0.2]}>
                <boxGeometry args={[0.78, 0.52, 0.05]} />
                <meshStandardMaterial
                  color="#d6f0ff"
                  emissive="#bae6fd"
                  emissiveIntensity={0.35}
                  transparent
                  opacity={0.78}
                  roughness={0.2}
                />
              </mesh>
            </group>
          ))}
        </group>
      )}
    </group>
  );
};
