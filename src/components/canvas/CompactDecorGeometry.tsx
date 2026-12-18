import React from 'react';
import { FurnitureType } from '../../types/architecture';

interface CompactDecorProps {
  type: FurnitureType;
  color: string;
  ghost?: boolean;
  matProps: Record<string, unknown>;
}

/**
 * Crisp, cozy 3D geometry for all 26 Wall Fixtures, Tiny Tabletop Accents,
 * and Compact 1'-2' Nook Furniture pieces.
 */
export const CompactDecorGeometry: React.FC<CompactDecorProps> = ({
  type,
  color,
  ghost = false,
  matProps,
}) => {
  switch (type) {
    // =========================================================================
    // === WALL FIXTURES (back sits at z = -0.05, faces +Z into the room!) ===
    // =========================================================================
    case 'lightswitch':
      return (
        <group>
          {/* Wall cover plate */}
          <mesh position={[0, 0.32, 0]} castShadow={!ghost}>
            <boxGeometry args={[0.38, 0.56, 0.05]} />
            <meshStandardMaterial color="#faf6f0" roughness={0.45} {...matProps} />
          </mesh>
          {/* Inner bezel */}
          <mesh position={[0, 0.32, 0.03]}>
            <boxGeometry args={[0.14, 0.24, 0.03]} />
            <meshStandardMaterial color="#e8e2d8" roughness={0.5} {...matProps} />
          </mesh>
          {/* Toggle switch nub */}
          <mesh position={[0, 0.35, 0.06]} rotation={[-0.35, 0, 0]}>
            <boxGeometry args={[0.07, 0.14, 0.08]} />
            <meshStandardMaterial color="#f5efe6" roughness={0.35} {...matProps} />
          </mesh>
        </group>
      );

    case 'outlet':
      return (
        <group>
          <mesh position={[0, 0.3, 0]} castShadow={!ghost}>
            <boxGeometry args={[0.36, 0.54, 0.04]} />
            <meshStandardMaterial color="#faf6f0" roughness={0.45} {...matProps} />
          </mesh>
          {[0.41, 0.19].map((sy, i) => (
            <group key={i} position={[0, sy, 0.025]}>
              <mesh>
                <boxGeometry args={[0.18, 0.14, 0.02]} />
                <meshStandardMaterial color="#e8e2d8" roughness={0.5} {...matProps} />
              </mesh>
              <mesh position={[-0.04, 0.02, 0.015]}>
                <boxGeometry args={[0.02, 0.06, 0.01]} />
                <meshStandardMaterial color="#3c2f2f" {...matProps} />
              </mesh>
              <mesh position={[0.04, 0.02, 0.015]}>
                <boxGeometry args={[0.02, 0.06, 0.01]} />
                <meshStandardMaterial color="#3c2f2f" {...matProps} />
              </mesh>
              <mesh position={[0, -0.04, 0.015]}>
                <boxGeometry args={[0.03, 0.03, 0.01]} />
                <meshStandardMaterial color="#3c2f2f" {...matProps} />
              </mesh>
            </group>
          ))}
        </group>
      );

    case 'thermostat':
      return (
        <group>
          <mesh position={[0, 0.32, 0.02]} castShadow={!ghost}>
            <cylinderGeometry args={[0.28, 0.28, 0.12, 20]} />
            <meshStandardMaterial color="#d8d4ce" metalness={0.45} roughness={0.35} {...matProps} />
          </mesh>
          <mesh position={[0, 0.32, 0.07]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.22, 0.22, 0.04, 20]} />
            <meshStandardMaterial
              color="#1f2937"
              emissive="#38bdf8"
              emissiveIntensity={ghost ? 0.2 : 0.45}
              roughness={0.2}
              {...matProps}
            />
          </mesh>
        </group>
      );

    case 'wallclock':
      return (
        <group>
          <mesh position={[0, 0.65, 0.03]} rotation={[Math.PI / 2, 0, 0]} castShadow={!ghost}>
            <cylinderGeometry args={[0.62, 0.62, 0.12, 24]} />
            <meshStandardMaterial color="#c99b49" metalness={0.55} roughness={0.35} {...matProps} />
          </mesh>
          <mesh position={[0, 0.65, 0.08]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.54, 0.54, 0.04, 24]} />
            <meshStandardMaterial color="#fffaf2" roughness={0.6} {...matProps} />
          </mesh>
          {/* Clock hands */}
          <mesh position={[0, 0.78, 0.11]}>
            <boxGeometry args={[0.04, 0.32, 0.02]} />
            <meshStandardMaterial color="#3c2f2f" {...matProps} />
          </mesh>
          <mesh position={[0.14, 0.65, 0.11]}>
            <boxGeometry args={[0.28, 0.04, 0.02]} />
            <meshStandardMaterial color="#3c2f2f" {...matProps} />
          </mesh>
        </group>
      );

    case 'framedart':
      return (
        <group>
          <mesh position={[0, 0.8, 0.02]} castShadow={!ghost}>
            <boxGeometry args={[1.95, 1.5, 0.09]} />
            <meshStandardMaterial color="#8a5a3c" roughness={0.65} {...matProps} />
          </mesh>
          <mesh position={[0, 0.8, 0.06]}>
            <boxGeometry args={[1.7, 1.26, 0.03]} />
            <meshStandardMaterial color="#fdf7ed" roughness={0.85} {...matProps} />
          </mesh>
          {/* Painted cozy mountain/sun abstract */}
          <mesh position={[0, 0.8, 0.08]}>
            <boxGeometry args={[1.45, 1.0, 0.02]} />
            <meshStandardMaterial color={color} roughness={0.8} {...matProps} />
          </mesh>
          <mesh position={[0.35, 1.05, 0.095]}>
            <circleGeometry args={[0.18, 16]} />
            <meshStandardMaterial color="#f6d58e" roughness={0.7} {...matProps} />
          </mesh>
        </group>
      );

    case 'wallshelf':
      return (
        <group>
          {/* Solid oak floating shelf */}
          <mesh position={[0, 0.25, 0.32]} castShadow={!ghost} receiveShadow={!ghost}>
            <boxGeometry args={[2.55, 0.14, 0.72]} />
            <meshStandardMaterial color={color} roughness={0.72} {...matProps} />
          </mesh>
          {/* Twin brass brackets */}
          {[-0.9, 0.9].map((bx) => (
            <group key={bx} position={[bx, 0.12, 0.14]}>
              <mesh>
                <boxGeometry args={[0.08, 0.22, 0.06]} />
                <meshStandardMaterial color="#c99b49" metalness={0.6} roughness={0.35} {...matProps} />
              </mesh>
              <mesh position={[0, 0.04, 0.18]}>
                <boxGeometry args={[0.08, 0.06, 0.36]} />
                <meshStandardMaterial color="#c99b49" metalness={0.6} roughness={0.35} {...matProps} />
              </mesh>
            </group>
          ))}
        </group>
      );

    case 'wallsconce':
      return (
        <group>
          <mesh position={[0, 0.45, 0.04]} rotation={[Math.PI / 2, 0, 0]} castShadow={!ghost}>
            <cylinderGeometry args={[0.2, 0.2, 0.08, 16]} />
            <meshStandardMaterial color="#c99b49" metalness={0.65} roughness={0.3} {...matProps} />
          </mesh>
          <mesh position={[0, 0.45, 0.22]}>
            <boxGeometry args={[0.07, 0.07, 0.32]} />
            <meshStandardMaterial color="#c99b49" metalness={0.65} roughness={0.3} {...matProps} />
          </mesh>
          <mesh position={[0, 0.72, 0.34]} castShadow={!ghost}>
            <cylinderGeometry args={[0.18, 0.28, 0.44, 16]} />
            <meshStandardMaterial
              color="#fff5dd"
              emissive="#ffcf70"
              emissiveIntensity={ghost ? 0.25 : 0.75}
              roughness={0.5}
              {...matProps}
            />
          </mesh>
          {!ghost && <pointLight position={[0, 0.72, 0.5]} color="#ffdf9e" intensity={4.5} distance={10} decay={2} />}
        </group>
      );

    case 'coathooks':
      return (
        <group>
          <mesh position={[0, 0.26, 0.04]} castShadow={!ghost}>
            <boxGeometry args={[1.75, 0.3, 0.08]} />
            <meshStandardMaterial color={color} roughness={0.75} {...matProps} />
          </mesh>
          {[-0.65, -0.22, 0.22, 0.65].map((hx, i) => (
            <mesh key={i} position={[hx, 0.24, 0.16]} rotation={[0.45, 0, 0]}>
              <cylinderGeometry args={[0.035, 0.035, 0.22, 8]} />
              <meshStandardMaterial color="#c99b49" metalness={0.6} roughness={0.35} {...matProps} />
            </mesh>
          ))}
        </group>
      );

    case 'towelrack':
      return (
        <group>
          {[-0.75, 0.75].map((rx) => (
            <mesh key={rx} position={[rx, 0.35, 0.12]}>
              <boxGeometry args={[0.08, 0.08, 0.24]} />
              <meshStandardMaterial color="#c99b49" metalness={0.65} roughness={0.3} {...matProps} />
            </mesh>
          ))}
          <mesh position={[0, 0.35, 0.22]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.035, 0.035, 1.6, 10]} />
            <meshStandardMaterial color="#c99b49" metalness={0.65} roughness={0.3} {...matProps} />
          </mesh>
          {/* Folded cozy towel */}
          <mesh position={[0, 0.05, 0.22]} castShadow={!ghost}>
            <boxGeometry args={[1.05, 0.62, 0.1]} />
            <meshStandardMaterial color={color} roughness={0.92} {...matProps} />
          </mesh>
        </group>
      );

    case 'chalkboard':
      return (
        <group>
          <mesh position={[0, 0.8, 0.02]} castShadow={!ghost}>
            <boxGeometry args={[2.15, 1.52, 0.08]} />
            <meshStandardMaterial color="#a67c52" roughness={0.75} {...matProps} />
          </mesh>
          <mesh position={[0, 0.8, 0.065]}>
            <boxGeometry args={[1.9, 1.28, 0.03]} />
            <meshStandardMaterial color="#2b3330" roughness={0.9} {...matProps} />
          </mesh>
          <mesh position={[0, 0.05, 0.11]}>
            <boxGeometry args={[1.8, 0.06, 0.12]} />
            <meshStandardMaterial color="#a67c52" roughness={0.75} {...matProps} />
          </mesh>
        </group>
      );

    // =========================================================================
    // === TINY TABLETOP & COUNTER ACCENTS (sit on topHeight surfaces!) ===
    // =========================================================================
    case 'desklamp':
      return (
        <group>
          <mesh position={[0, 0.05, 0]} castShadow={!ghost}>
            <cylinderGeometry args={[0.24, 0.28, 0.1, 16]} />
            <meshStandardMaterial color="#c99b49" metalness={0.6} roughness={0.35} {...matProps} />
          </mesh>
          <mesh position={[0, 0.52, -0.06]} rotation={[0.18, 0, 0]}>
            <cylinderGeometry args={[0.03, 0.035, 0.92, 8]} />
            <meshStandardMaterial color="#c99b49" metalness={0.6} roughness={0.35} {...matProps} />
          </mesh>
          <mesh position={[0, 1.0, 0.1]} rotation={[0.35, 0, 0]} castShadow={!ghost}>
            <coneGeometry args={[0.26, 0.34, 14]} />
            <meshStandardMaterial
              color={color}
              emissive="#ffe3a3"
              emissiveIntensity={ghost ? 0.2 : 0.45}
              roughness={0.5}
              {...matProps}
            />
          </mesh>
        </group>
      );

    case 'succulent':
      return (
        <group>
          <mesh position={[0, 0.2, 0]} castShadow={!ghost}>
            <cylinderGeometry args={[0.24, 0.18, 0.4, 12]} />
            <meshStandardMaterial color="#c8714e" roughness={0.82} {...matProps} />
          </mesh>
          <mesh position={[0, 0.48, 0]} castShadow={!ghost}>
            <dodecahedronGeometry args={[0.24, 0]} />
            <meshStandardMaterial color="#6b9e78" roughness={0.75} {...matProps} />
          </mesh>
        </group>
      );

    case 'coffeemaker':
      return (
        <group>
          <mesh position={[0, 0.08, 0]} castShadow={!ghost}>
            <boxGeometry args={[0.82, 0.16, 0.72]} />
            <meshStandardMaterial color="#4a5568" roughness={0.45} {...matProps} />
          </mesh>
          <mesh position={[0, 0.56, -0.14]} castShadow={!ghost}>
            <boxGeometry args={[0.78, 0.92, 0.42]} />
            <meshStandardMaterial color={color} roughness={0.42} {...matProps} />
          </mesh>
          <mesh position={[0, 0.94, 0.12]} castShadow={!ghost}>
            <boxGeometry args={[0.74, 0.22, 0.38]} />
            <meshStandardMaterial color={color} roughness={0.42} {...matProps} />
          </mesh>
          {/* Glass carafe */}
          <mesh position={[0, 0.34, 0.16]}>
            <cylinderGeometry args={[0.18, 0.21, 0.38, 12]} />
            <meshStandardMaterial color="#3c2415" roughness={0.2} metalness={0.1} {...matProps} />
          </mesh>
        </group>
      );

    case 'toaster':
      return (
        <group>
          <mesh position={[0, 0.32, 0]} castShadow={!ghost}>
            <boxGeometry args={[0.78, 0.56, 0.52]} />
            <meshStandardMaterial color={color} roughness={0.35} metalness={0.25} {...matProps} />
          </mesh>
          {/* Twin toast slices peeking out */}
          {[-0.1, 0.1].map((tz, i) => (
            <mesh key={i} position={[0, 0.62, tz]}>
              <boxGeometry args={[0.48, 0.16, 0.08]} />
              <meshStandardMaterial color="#d49b57" roughness={0.9} {...matProps} />
            </mesh>
          ))}
        </group>
      );

    case 'bookstack':
      return (
        <group>
          {[
            [0.08, 0, '#c8714e'],
            [0.24, 0.14, '#5c7c66'],
            [0.4, -0.1, '#486581'],
          ].map(([by, rot, col], i) => (
            <mesh key={i} position={[0, by as number, 0]} rotation={[0, rot as number, 0]} castShadow={!ghost}>
              <boxGeometry args={[0.76, 0.15, 0.56]} />
              <meshStandardMaterial color={col as string} roughness={0.78} {...matProps} />
            </mesh>
          ))}
        </group>
      );

    case 'candle':
      return (
        <group>
          <mesh position={[0, 0.2, 0]} castShadow={!ghost}>
            <cylinderGeometry args={[0.16, 0.16, 0.4, 14]} />
            <meshStandardMaterial color={color} roughness={0.45} {...matProps} />
          </mesh>
          <mesh position={[0, 0.46, 0]}>
            <coneGeometry args={[0.045, 0.14, 8]} />
            <meshStandardMaterial
              color="#ffcf5c"
              emissive="#ff9e2c"
              emissiveIntensity={1.6}
              {...matProps}
            />
          </mesh>
        </group>
      );

    case 'flowervase':
      return (
        <group>
          <mesh position={[0, 0.34, 0]} castShadow={!ghost}>
            <cylinderGeometry args={[0.16, 0.22, 0.68, 14]} />
            <meshStandardMaterial color="#f5efe6" roughness={0.4} {...matProps} />
          </mesh>
          {[
            [-0.1, 0.85, 0.06, '#e894a6'],
            [0.1, 0.9, -0.04, '#f2d388'],
            [0, 0.95, 0.08, color],
          ].map(([fx, fy, fz, col], i) => (
            <mesh key={i} position={[fx as number, fy as number, fz as number]} castShadow={!ghost}>
              <sphereGeometry args={[0.13, 10, 10]} />
              <meshStandardMaterial color={col as string} roughness={0.75} {...matProps} />
            </mesh>
          ))}
        </group>
      );

    case 'alarmclock':
      return (
        <group>
          <mesh position={[0, 0.24, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow={!ghost}>
            <cylinderGeometry args={[0.22, 0.22, 0.16, 16]} />
            <meshStandardMaterial color={color} roughness={0.4} metalness={0.3} {...matProps} />
          </mesh>
          <mesh position={[0, 0.24, 0.08]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.17, 0.17, 0.02, 16]} />
            <meshStandardMaterial color="#fffaf2" {...matProps} />
          </mesh>
          {[-0.15, 0.15].map((bx) => (
            <mesh key={bx} position={[bx, 0.46, 0]}>
              <sphereGeometry args={[0.08, 10, 10]} />
              <meshStandardMaterial color="#c99b49" metalness={0.65} roughness={0.3} {...matProps} />
            </mesh>
          ))}
        </group>
      );

    // =========================================================================
    // === COMPACT 1'-2' FLOOR NOOK FURNITURE ===
    // =========================================================================
    case 'pouf':
      return (
        <group>
          <mesh position={[0, 0.56, 0]} castShadow={!ghost} receiveShadow={!ghost}>
            <cylinderGeometry args={[0.72, 0.68, 1.12, 18]} />
            <meshStandardMaterial color={color} roughness={0.94} {...matProps} />
          </mesh>
        </group>
      );

    case 'sidetable':
      return (
        <group>
          <mesh position={[0, 1.84, 0]} castShadow={!ghost} receiveShadow={!ghost}>
            <boxGeometry args={[1.45, 0.12, 1.45]} />
            <meshStandardMaterial color={color} roughness={0.7} {...matProps} />
          </mesh>
          {[
            [-0.58, -0.58],
            [0.58, -0.58],
            [-0.58, 0.58],
            [0.58, 0.58],
          ].map(([lx, lz], i) => (
            <mesh key={i} position={[lx, 0.9, lz]} castShadow={!ghost}>
              <boxGeometry args={[0.12, 1.8, 0.12]} />
              <meshStandardMaterial color="#7c553a" roughness={0.75} {...matProps} />
            </mesh>
          ))}
        </group>
      );

    case 'shoerack':
      return (
        <group>
          {/* Bench top */}
          <mesh position={[0, 1.52, 0]} castShadow={!ghost} receiveShadow={!ghost}>
            <boxGeometry args={[2.35, 0.14, 1.15]} />
            <meshStandardMaterial color={color} roughness={0.72} {...matProps} />
          </mesh>
          {/* Lower slatted shelf */}
          <mesh position={[0, 0.45, 0]} receiveShadow={!ghost}>
            <boxGeometry args={[2.15, 0.08, 1.0]} />
            <meshStandardMaterial color="#b08968" roughness={0.78} {...matProps} />
          </mesh>
          {[-1.08, 1.08].map((sx) => (
            <mesh key={sx} position={[sx, 0.75, 0]} castShadow={!ghost}>
              <boxGeometry args={[0.12, 1.5, 1.08]} />
              <meshStandardMaterial color="#7c553a" roughness={0.78} {...matProps} />
            </mesh>
          ))}
        </group>
      );

    case 'laundrybasket':
      return (
        <group>
          <mesh position={[0, 0.92, 0]} castShadow={!ghost} receiveShadow={!ghost}>
            <cylinderGeometry args={[0.66, 0.52, 1.84, 14]} />
            <meshStandardMaterial color={color} roughness={0.9} {...matProps} />
          </mesh>
          <mesh position={[0, 1.84, 0]}>
            <cylinderGeometry args={[0.6, 0.6, 0.08, 14]} />
            <meshStandardMaterial color="#f5efe6" roughness={0.92} {...matProps} />
          </mesh>
        </group>
      );

    case 'petbed':
      return (
        <group>
          <mesh position={[0, 0.24, 0]} castShadow={!ghost} receiveShadow={!ghost}>
            <cylinderGeometry args={[0.85, 0.9, 0.48, 18]} />
            <meshStandardMaterial color={color} roughness={0.92} {...matProps} />
          </mesh>
          <mesh position={[0, 0.34, 0]}>
            <cylinderGeometry args={[0.66, 0.66, 0.24, 16]} />
            <meshStandardMaterial color="#fff8ee" roughness={0.95} {...matProps} />
          </mesh>
        </group>
      );

    case 'coatstand':
      return (
        <group>
          <mesh position={[0, 0.08, 0]} castShadow={!ghost}>
            <cylinderGeometry args={[0.58, 0.62, 0.16, 14]} />
            <meshStandardMaterial color="#6b4c38" roughness={0.75} {...matProps} />
          </mesh>
          <mesh position={[0, 2.7, 0]} castShadow={!ghost}>
            <cylinderGeometry args={[0.09, 0.12, 5.2, 10]} />
            <meshStandardMaterial color={color} roughness={0.75} {...matProps} />
          </mesh>
          {[0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2].map((ang, i) => (
            <mesh
              key={i}
              position={[Math.cos(ang) * 0.24, 4.9, Math.sin(ang) * 0.24]}
              rotation={[Math.sin(ang) * 0.5, 0, -Math.cos(ang) * 0.5]}
            >
              <cylinderGeometry args={[0.035, 0.035, 0.55, 8]} />
              <meshStandardMaterial color="#c99b49" metalness={0.6} roughness={0.35} {...matProps} />
            </mesh>
          ))}
        </group>
      );

    case 'minifridge':
      return (
        <group>
          <mesh position={[0, 1.25, 0]} castShadow={!ghost} receiveShadow={!ghost}>
            <boxGeometry args={[1.55, 2.5, 1.55]} />
            <meshStandardMaterial color={color} roughness={0.35} metalness={0.18} {...matProps} />
          </mesh>
          {/* Chrome handle */}
          <mesh position={[0.55, 1.85, 0.82]}>
            <boxGeometry args={[0.08, 0.55, 0.1]} />
            <meshStandardMaterial color="#d8dde4" metalness={0.8} roughness={0.2} {...matProps} />
          </mesh>
        </group>
      );

    case 'stepstool':
      return (
        <group>
          <mesh position={[0, 1.04, 0]} castShadow={!ghost} receiveShadow={!ghost}>
            <boxGeometry args={[1.15, 0.12, 0.82]} />
            <meshStandardMaterial color={color} roughness={0.75} {...matProps} />
          </mesh>
          <mesh position={[0, 0.52, 0.28]} castShadow={!ghost}>
            <boxGeometry args={[1.05, 0.1, 0.42]} />
            <meshStandardMaterial color={color} roughness={0.75} {...matProps} />
          </mesh>
          {[-0.48, 0.48].map((sx) => (
            <mesh key={sx} position={[sx, 0.52, 0]} castShadow={!ghost}>
              <boxGeometry args={[0.1, 1.04, 0.8]} />
              <meshStandardMaterial color="#7c553a" roughness={0.78} {...matProps} />
            </mesh>
          ))}
        </group>
      );

    default:
      return null;
  }
};
