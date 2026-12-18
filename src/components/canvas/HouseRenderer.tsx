import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import { useGameStore } from '../../store/useGameStore';
import { useClockStore } from '../../store/useClockStore';
import { SEASON_CONFIGS } from '../../data/seasons';
import { WallAssembly } from './WallAssembly';
import { FurnitureGeometry } from './FurnitureGeometry';
import { BuildPlacementOverlay } from './BuildPlacementOverlay';
import { GlbModel } from './GlbModel';
import { textureLib } from '../../engine/proceduralTextures';
import { getModelOverride, getPbrSlot, subscribeAssets } from '../../engine/assetLoader';
import { FurnitureItem, PorchColumn, RoofSpec } from '../../types/architecture';
import { getFurnitureRule } from '../../data/furnitureRules';
import { FLAT_PADS } from '../../world/terrain';

const CozyRoof: React.FC<{ roof: RoofSpec; xrayLevel: number }> = ({ roof, xrayLevel }) => {
  const setHoveredPart = useGameStore((s) => s.setHoveredPart);
  const activeTool = useGameStore((s) => s.activeTool);
  const showShingles = xrayLevel >= 2 && roof.hasShingles;
  const shingleTex = useMemo(() => textureLib.getShingleTexture(), []);
  const shingleBump = useMemo(() => textureLib.getShingleBump(), []);
  const pbrShingles = getPbrSlot('shingles');
  const lumberTex = useMemo(() => textureLib.getLumberTexture(), []);
  const pbrLumber = getPbrSlot('lumber');
  const activeRafterTex = pbrLumber?.map ?? lumberTex;
  const halfW = roof.widthFt / 2;
  const peakH = roof.pitchRise;
  // Glass gable-end infill shape for A-Frames (kept above the flat-roof early return: rules of hooks)
  const gableShape = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-halfW + 0.6, 0);
    shape.lineTo(halfW - 0.6, 0);
    shape.lineTo(0, Math.max(0.5, peakH - 0.4));
    shape.closePath();
    return shape;
  }, [halfW, peakH]);

  // Full closed gable-end triangle for shingled non-A-Frame roofs (closes front porch & rear gable)
  const fullGableShape = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-halfW, 0);
    shape.lineTo(halfW, 0);
    shape.lineTo(0, Math.max(0.5, peakH));
    shape.closePath();
    return shape;
  }, [halfW, peakH]);

  if (roof.style === 'flat') {
    const joistCount = Math.floor(roof.widthFt / 2);
    return (
      <group position={[roof.center[0], roof.elevationFt, roof.center[1]]}>
        {/* Exposed Roof Joists */}
        {Array.from({ length: joistCount }).map((_, i) => {
          const x = -roof.widthFt / 2 + 1 + i * 2;
          return (
            <mesh
              key={`joist-${i}`}
              position={[x, 0.35, 0]}
              castShadow
              onPointerOver={(e) => {
                e.stopPropagation();
                setHoveredPart({
                  specId: 'roof_rafter',
                  detailNote: 'Engineered 2×10 flat-roof joist spanning the ceiling',
                });
              }}
            >
              <boxGeometry args={[0.16, 0.7, roof.depthFt]} />
              <meshStandardMaterial color="#d4ab73" roughness={0.82} />
            </mesh>
          );
        })}

        {/* Sleek Modern Fascia & Membrane */}
        {showShingles && (
          <mesh
            position={[0, 0.85, 0]}
            castShadow
            receiveShadow
            onPointerOver={(e) => {
              e.stopPropagation();
              setHoveredPart({
                specId: 'roof_shingles',
                detailNote: 'Weatherproof modern flat-roof membrane & fascia overhang',
              });
            }}
          >
            <boxGeometry args={[roof.widthFt + 0.6, 0.45, roof.depthFt + 0.6]} />
            <meshStandardMaterial color={roof.color} roughness={0.75} />
          </mesh>
        )}
      </group>
    );
  }

  // Gable Roof with real triangular rafters + optional shingles
  const slopeLen = Math.hypot(halfW, peakH);
  const slopeAngle = Math.atan2(peakH, halfW);
  const rafterCount = Math.max(4, Math.floor(roof.depthFt / 2));
  const isAFrame = roof.style === 'aframe';
  // Collar tie at ~62% of the rise; its span shrinks with the slope
  const collarY = peakH * 0.62;
  const collarSpan = Math.max(1, roof.widthFt * (1 - 0.62) - 0.4);

  return (
    <group position={[roof.center[0], roof.elevationFt, roof.center[1]]}>
      {/* Ridge Beam */}
      <mesh
        position={[0, peakH, 0]}
        castShadow
        onPointerOver={(e) => {
          e.stopPropagation();
          setHoveredPart({
            specId: 'roof_rafter',
            detailNote: 'Central 2×10 Ridge Board tying opposing roof rafters together',
          });
        }}
      >
        <boxGeometry args={[0.2, 0.65, roof.depthFt]} />
        <meshStandardMaterial color="#c4945a" roughness={0.8} />
      </mesh>

      {/* Paired 24" O.C. Triangular Roof Rafters & Collar Ties */}
      {Array.from({ length: rafterCount }).map((_, i) => {
        const z = -roof.depthFt / 2 + 0.8 + (i * (roof.depthFt - 1.6)) / Math.max(1, rafterCount - 1);
        return (
          <group key={`rafter-pair-${i}`} position={[0, 0, z]}>
            {/* Left Rafter */}
            <mesh
              position={[-halfW / 2, peakH / 2, 0]}
              rotation={[0, 0, slopeAngle]}
              castShadow
              onPointerOver={(e) => {
                e.stopPropagation();
                setHoveredPart({
                  specId: 'roof_rafter',
                  detailNote: 'Sloped 2×8 roof rafter carrying shingle & snow weight to outer walls',
                });
              }}
            >
              <boxGeometry args={[slopeLen + 0.8, 0.55, 0.15]} />
              <meshStandardMaterial map={activeRafterTex} normalMap={pbrLumber?.normalMap} color="#e6c496" roughness={0.82} />
            </mesh>
            {/* Right Rafter */}
            <mesh
              position={[halfW / 2, peakH / 2, 0]}
              rotation={[0, 0, -slopeAngle]}
              castShadow
              onPointerOver={(e) => {
                e.stopPropagation();
                setHoveredPart({
                  specId: 'roof_rafter',
                  detailNote: 'Sloped 2×8 roof rafter forming a rigid structural triangle',
                });
              }}
            >
              <boxGeometry args={[slopeLen + 0.8, 0.55, 0.15]} />
              <meshStandardMaterial map={activeRafterTex} normalMap={pbrLumber?.normalMap} color="#e6c496" roughness={0.82} />
            </mesh>
            {/* Ceiling Joist / Tie Beam — A-Frames use a raised collar tie so the great room stays open */}
            {isAFrame ? (
              <mesh position={[0, collarY, 0]} castShadow>
                <boxGeometry args={[collarSpan, 0.42, 0.2]} />
                <meshStandardMaterial map={activeRafterTex} normalMap={pbrLumber?.normalMap} color="#c4945a" roughness={0.82} />
              </mesh>
            ) : (
              <mesh position={[0, 0.18, 0]}>
                <boxGeometry args={[roof.widthFt - 1.5, 0.32, 0.14]} />
                <meshStandardMaterial color="#d4ab73" roughness={0.85} />
              </mesh>
            )}
          </group>
        );
      })}

      {/* A-Frame Glass Gable Ends with Exposed Timber Mullions */}
      {isAFrame &&
        [-1, 1].map((side) => (
          <group key={`gable-${side}`} position={[0, 0, side * (roof.depthFt / 2 - 0.4)]}>
            <mesh
              onPointerOver={(e) => {
                e.stopPropagation();
                setHoveredPart({
                  specId: 'window_unit',
                  detailNote: 'Floor-to-peak insulated glass gable wall framed by exposed timber mullions',
                });
              }}
            >
              <shapeGeometry args={[gableShape]} />
              <meshStandardMaterial
                color="#cfe6f0"
                transparent
                opacity={0.22}
                roughness={0.1}
                side={THREE.DoubleSide}
                depthWrite={false}
              />
            </mesh>
            {[-0.5, -0.25, 0, 0.25, 0.5].map((f, i) => {
              const x = f * (halfW - 0.6) * 2 * 0.9;
              const h = Math.max(0.5, (peakH - 0.4) * (1 - Math.abs(x) / (halfW - 0.6)));
              return (
                <mesh key={i} position={[x, h / 2, 0]} castShadow>
                  <boxGeometry args={[0.28, h, 0.28]} />
                  <meshStandardMaterial map={activeRafterTex} normalMap={pbrLumber?.normalMap} color="#a8784a" roughness={0.82} />
                </mesh>
              );
            })}
          </group>
        ))}

      {/* Clickable Roof Shingles Hit Planes when Shingles tool is active on open rafters */}
      {!showShingles && activeTool === 'shingles' && (
        <group>
          {([-1, 1] as const).map((side) => (
            <mesh
              key={`shingle-hit-${side}`}
              position={[(side * halfW) / 2, peakH / 2 + 0.35, 0]}
              rotation={[0, 0, -side * slopeAngle]}
              userData={{ roofShingleHit: true }}
              onPointerOver={(e) => {
                e.stopPropagation();
                setHoveredPart({
                  specId: 'roof_shingles',
                  detailNote: 'Open roof rafters — click with Shingles tool to seal the roof!',
                });
              }}
              onClick={(e) => {
                e.stopPropagation();
                useGameStore.getState().applyRoofShinglesTool();
              }}
            >
              <boxGeometry args={[slopeLen + 1.1, 0.3, roof.depthFt + 0.8]} />
              <meshStandardMaterial
                color="#f59e0b"
                emissive="#f59e0b"
                emissiveIntensity={0.85}
                transparent
                opacity={0.28}
                depthWrite={false}
              />
            </mesh>
          ))}
        </group>
      )}

      {/* Shingled Roof Planes */}
      {showShingles && (
        <group>
          <mesh
            position={[-halfW / 2, peakH / 2 + 0.35, 0]}
            rotation={[0, 0, slopeAngle]}
            castShadow
            receiveShadow
            onPointerOver={(e) => {
              e.stopPropagation();
              setHoveredPart({
                specId: 'roof_shingles',
                detailNote: 'Layered weatherproof shingles shedding rain off the gable roof',
              });
            }}
          >
            <boxGeometry args={[slopeLen + 1.1, 0.22, roof.depthFt + 0.8]} />
            <meshStandardMaterial
              map={pbrShingles?.map ?? shingleTex}
              normalMap={pbrShingles?.normalMap}
              roughnessMap={pbrShingles?.roughnessMap}
              bumpMap={pbrShingles?.normalMap ? undefined : shingleBump}
              bumpScale={0.07}
              color={roof.color}
              roughness={0.85}
            />
          </mesh>
          <mesh
            position={[halfW / 2, peakH / 2 + 0.35, 0]}
            rotation={[0, 0, -slopeAngle]}
            castShadow
            receiveShadow
            onPointerOver={(e) => {
              e.stopPropagation();
              setHoveredPart({
                specId: 'roof_shingles',
                detailNote: 'Layered weatherproof shingles shedding rain off the gable roof',
              });
            }}
          >
            <boxGeometry args={[slopeLen + 1.1, 0.22, roof.depthFt + 0.8]} />
            <meshStandardMaterial
              map={pbrShingles?.map ?? shingleTex}
              normalMap={pbrShingles?.normalMap}
              roughnessMap={pbrShingles?.roughnessMap}
              bumpMap={pbrShingles?.normalMap ? undefined : shingleBump}
              bumpScale={0.07}
              color={roof.color}
              roughness={0.85}
            />
          </mesh>

          {/* Closed Gable-End Siding & Finished Porch Soffit Ceiling (hides bare rafters once shingled) */}
          {!isAFrame && (
            <>
              {([-1, 1] as const).map((side) => (
                <mesh
                  key={`closed-gable-${side}`}
                  position={[0, 0, side * (roof.depthFt / 2 + 0.05)]}
                  castShadow
                  receiveShadow
                >
                  <shapeGeometry args={[fullGableShape]} />
                  <meshStandardMaterial
                    color="#efe6d8"
                    roughness={0.84}
                    side={THREE.DoubleSide}
                  />
                </mesh>
              ))}
              <mesh position={[0, 0.04, 0]} receiveShadow>
                <boxGeometry args={[roof.widthFt - 0.4, 0.14, roof.depthFt + 0.5]} />
                <meshStandardMaterial color="#f5efe6" roughness={0.85} />
              </mesh>
            </>
          )}
        </group>
      )}
    </group>
  );
};

const PorchColumnMesh: React.FC<{ col: PorchColumn }> = ({ col }) => {
  const activeTool = useGameStore((s) => s.activeTool);
  const setHoveredPart = useGameStore((s) => s.setHoveredPart);
  const togglePorchColumn = useGameStore((s) => s.togglePorchColumn);
  const pbrStone = getPbrSlot('stoneFoundation');
  const pbrWoodTrim = getPbrSlot('woodTrim');

  if (col.removed) {
    return (
      <mesh
        position={[col.position[0], col.heightFt / 2, col.position[1]]}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHoveredPart({
            specId: 'porch_column',
            detailNote: 'WARNING: Porch column removed! Click with Hammer to restore.',
            isWarning: true,
          });
        }}
        onClick={(e) => {
          e.stopPropagation();
          if (activeTool === 'hammer') {
            togglePorchColumn(col.id, false);
          }
        }}
      >
        <boxGeometry args={[0.75, col.heightFt, 0.75]} />
        <meshStandardMaterial
          color="#f59e0b"
          emissive="#f59e0b"
          emissiveIntensity={0.5}
          transparent
          opacity={0.38}
        />
      </mesh>
    );
  }

  return (
    <group
      position={[col.position[0], 0, col.position[1]]}
      userData={{ glowGroup: true }}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHoveredPart({
          specId: 'porch_column',
          detailNote:
            col.style === 'craftsman'
              ? 'Tapered Craftsman column on stone pier supporting the porch roof'
              : 'Structural post supporting the cantilevered roof overhang',
        });
      }}
      onClick={(e) => {
        e.stopPropagation();
        if (activeTool === 'remove') {
          togglePorchColumn(col.id, true);
        }
      }}
    >
      {col.style === 'craftsman' ? (
        <>
          {/* Stone / brick lower pedestal */}
          <mesh position={[0, 1.6, 0]} castShadow receiveShadow>
            <boxGeometry args={[1.15, 3.2, 1.15]} />
            <meshStandardMaterial
              map={pbrStone?.map}
              normalMap={pbrStone?.normalMap}
              color="#c9bfb4"
              roughness={0.9}
            />
          </mesh>
          {/* Tapered crisp white upper column */}
          <mesh position={[0, 3.2 + (col.heightFt - 3.2) / 2, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.32, 0.44, col.heightFt - 3.2, 4]} />
            <meshStandardMaterial
              map={pbrWoodTrim?.map}
              normalMap={pbrWoodTrim?.normalMap}
              color="#faf6f0"
              roughness={0.5}
            />
          </mesh>
        </>
      ) : (
        <mesh position={[0, col.heightFt / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.55, col.heightFt, 0.55]} />
          <meshStandardMaterial
            map={pbrWoodTrim?.map}
            normalMap={pbrWoodTrim?.normalMap}
            color={col.style === 'modern' ? '#4a5568' : '#b8844c'}
            roughness={0.7}
          />
        </mesh>
      )}
    </group>
  );
};

const CozyFurnitureMesh: React.FC<{ item: FurnitureItem }> = ({ item }) => {
  const mode = useGameStore((s) => s.mode);
  const activeTool = useGameStore((s) => s.activeTool);
  const grabbedObject = useGameStore((s) => s.grabbedObject);
  const selectedFurnitureId = useGameStore((s) => s.selectedFurnitureId);
  const setHoveredPart = useGameStore((s) => s.setHoveredPart);
  const removeFurniture = useGameStore((s) => s.removeFurniture);
  const startGrabObject = useGameStore((s) => s.startGrabObject);
  const setSelectedFurnitureId = useGameStore((s) => s.setSelectedFurnitureId);

  const isSelected = selectedFurnitureId === item.id;
  const rule = getFurnitureRule(item.type);

  const onHover = (e: { stopPropagation: () => void }) => {
    e.stopPropagation();
    setHoveredPart({
      specId: 'interior_furniture',
      detailNote: `Cozy ${item.customName ?? item.type} — Click to select (Arrows nudge · R rotate · Del store · Click again to drag)`,
    });
  };

  return (
    <group
      position={item.position}
      rotation={[0, item.rotationY, 0]}
      userData={{ glowGroup: true, lifeFurnitureId: item.id }}
      onPointerOver={onHover}
      onClick={(e) => {
        if (mode === 'architect' && e.nativeEvent?.altKey && !grabbedObject) {
          e.stopPropagation();
          const store = useGameStore.getState();
          store.setActiveTool('furnish');
          store.setFurnishType(item.type);
          store.setFurnishColor(item.color);
          store.showToast(`✨ Cloned "${item.type}" into Decorate tool — click to place!`);
          return;
        }
        if (activeTool === 'remove') {
          e.stopPropagation();
          removeFurniture(item.id);
        } else if (mode === 'architect' && activeTool === 'inspect' && !grabbedObject) {
          e.stopPropagation();
          if (isSelected) {
            startGrabObject({ kind: 'furniture', id: item.id });
          } else {
            setSelectedFurnitureId(item.id);
          }
        }
      }}
    >
      {isSelected && mode === 'architect' && (
        <mesh position={[0, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry
            args={[
              Math.max(rule.footprint[0], rule.footprint[1]) * 0.48,
              Math.max(rule.footprint[0], rule.footprint[1]) * 0.56,
              32,
            ]}
          />
          <meshBasicMaterial color="#f59e0b" side={THREE.DoubleSide} />
        </mesh>
      )}
      <FurnitureGeometry
        type={item.type}
        color={item.color}
        customGlbUrl={item.customGlbUrl}
        customHeightFt={item.customHeightFt}
      />
    </group>
  );
};

/**
 * Hides a lot tree automatically when the Architect orbit camera is right inside its foliage
 * or looking straight through it toward the house, so trees never block building!
 */
const CameraAwareTree: React.FC<{
  position: [number, number, number];
  children: React.ReactNode;
}> = ({ position, children }) => {
  const ref = useRef<THREE.Group>(null);
  const { camera } = useThree();
  const mode = useGameStore((s) => s.mode);

  useFrame(() => {
    const g = ref.current;
    if (!g) return;
    if (mode !== 'architect') {
      g.visible = true;
      return;
    }
    const dx = camera.position.x - position[0];
    const dz = camera.position.z - position[2];
    const distSq = dx * dx + dz * dz;
    // Hide if camera is within 14 ft of the tree trunk/canopy
    if (distSq < 196) {
      g.visible = false;
      return;
    }
    // Also hide if tree sits right along the line from camera to house center (0, 0)
    const cx = camera.position.x;
    const cz = camera.position.z;
    const camDistSq = cx * cx + cz * cz;
    if (camDistSq > 1) {
      const t = ((position[0] - cx) * -cx + (position[2] - cz) * -cz) / camDistSq;
      if (t > 0.05 && t < 0.92) {
        const px = cx + -cx * t;
        const pz = cz + -cz * t;
        const perpSq = (position[0] - px) ** 2 + (position[2] - pz) ** 2;
        if (perpSq < 42) {
          g.visible = false;
          return;
        }
      }
    }
    g.visible = true;
  });

  return (
    <group ref={ref} position={position} userData={{ noGlow: true }}>
      {children}
    </group>
  );
};

export const HouseRenderer: React.FC = () => {
  const blueprint = useGameStore((s) => s.blueprint);
  const xrayLevel = useGameStore((s) => s.xrayLevel);
  const showRoof = useGameStore((s) => s.showRoof);
  const showLoadPath = useGameStore((s) => s.showLoadPath);
  const warnings = useGameStore((s) => s.warnings);
  const setHoveredPart = useGameStore((s) => s.setHoveredPart);
  const resolveWarning = useGameStore((s) => s.resolveWarning);

  const { foundation } = blueprint;
  const porchDepth = foundation.porchDepthFt ?? 0;

  const [, setAssetRev] = useState(0);
  useEffect(() => subscribeAssets(() => setAssetRev((r) => r + 1)), []);

  const lawnTex = useMemo(() => textureLib.getLawnTexture(), []);
  const concreteTex = useMemo(() => textureLib.getConcreteTexture(), []);
  const hardwoodTex = useMemo(() => textureLib.getHardwoodTexture(), []);
  const hardwoodBump = useMemo(() => textureLib.getHardwoodBump(), []);

  const pbrLawn = getPbrSlot('lawn');
  const pbrConcrete = getPbrSlot('concrete');
  const pbrStoneFoundation = getPbrSlot('stoneFoundation');
  const pbrHardwood = getPbrSlot('hardwood');
  const treeOverride = getModelOverride('tree');
  const season = useClockStore((s) => s.season);
  const seasonCfg = SEASON_CONFIGS[season];

  return (
    <group>
      {/* Interactive Grid & Ghost Previews for Wall Drawing & Furnishing */}
      <BuildPlacementOverlay />

      {/* Solid Rapier3D Perimeter Collider around House Footprint (stops cars from driving into house) */}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider
          args={[foundation.widthFt / 2 + 0.5, 4.5, foundation.depthFt / 2 + 0.5]}
          position={[foundation.center[0], 4.2, foundation.center[1]]}
        />
      </RigidBody>

      {/* Cozy Sunny Lawn under the flat town pad only. It used to be a 155 ft disc, which covered
          (and hid) the carved Maple Creek channel and the Pirate Cove water basin. */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[(FLAT_PADS.town.minX + FLAT_PADS.town.maxX) / 2, -0.52, (FLAT_PADS.town.minZ + FLAT_PADS.town.maxZ) / 2]}
        receiveShadow
        userData={{ noGlow: true }}
      >
        <planeGeometry args={[FLAT_PADS.town.maxX - FLAT_PADS.town.minX, FLAT_PADS.town.maxZ - FLAT_PADS.town.minZ]} />
        <meshStandardMaterial
          map={pbrLawn?.map ?? lawnTex}
          normalMap={pbrLawn?.normalMap}
          roughnessMap={pbrLawn?.roughnessMap}
          roughness={0.95}
        />
      </mesh>

      {/* Clean Back-Corner Lot Trees — season-aware (snow-dusted conifers in Winter!) */}
      {[
        [-19, -15, 14.5, '/packs/nature/MapleTree_1.gltf'],
        [19, -15, 15.5, '/packs/nature/BirchTree_1.gltf'],
      ].map(([tx, tz, heightFt, defaultUrl], i) => (
        <CameraAwareTree
          key={`tree-${i}`}
          position={[tx as number, -0.5, tz as number]}
        >
          {season === 'winter' ? (
            <group>
              {/* Stylized snow-dusted winter conifer */}
              <mesh position={[0, 2.2, 0]} castShadow>
                <cylinderGeometry args={[0.55, 0.85, 4.4, 8]} />
                <meshStandardMaterial color="#6b4c38" roughness={0.9} />
              </mesh>
              <mesh position={[0, 6.2, 0]} castShadow>
                <coneGeometry args={[4.2, 5.2, 10]} />
                <meshStandardMaterial color={seasonCfg.foliagePrimary} roughness={0.85} />
              </mesh>
              <mesh position={[0, 7.6, 0]}>
                <coneGeometry args={[3.3, 2.4, 10]} />
                <meshStandardMaterial color="#eef5fa" roughness={0.75} />
              </mesh>
              <mesh position={[0, 9.8, 0]} castShadow>
                <coneGeometry args={[3.1, 4.4, 10]} />
                <meshStandardMaterial color={seasonCfg.foliagePrimary} roughness={0.85} />
              </mesh>
              <mesh position={[0, 11.1, 0]}>
                <coneGeometry args={[2.2, 2.2, 10]} />
                <meshStandardMaterial color="#f4f9fc" roughness={0.72} />
              </mesh>
            </group>
          ) : (
            <GlbModel
              url={treeOverride ? treeOverride.url : (defaultUrl as string)}
              targetHeightFt={treeOverride ? (treeOverride.targetHeightFt ?? 15) : (heightFt as number)}
              rotationY={i * 1.15}
            />
          )}
        </CameraAwareTree>
      ))}

      {/* Concrete Foundation Slab */}
      <mesh
        position={[foundation.center[0], -0.26, foundation.center[1]]}
        receiveShadow
        castShadow
        onPointerOver={(e) => {
          e.stopPropagation();
          setHoveredPart({
            specId: 'foundation_slab',
            detailNote: `${foundation.widthFt}' × ${foundation.depthFt}' poured concrete foundation slab`,
          });
        }}
      >
        <boxGeometry args={[foundation.widthFt + 0.8, 0.52, foundation.depthFt + 0.8]} />
        <meshStandardMaterial
          map={pbrStoneFoundation?.map ?? pbrConcrete?.map ?? concreteTex}
          normalMap={pbrStoneFoundation?.normalMap ?? pbrConcrete?.normalMap}
          roughnessMap={pbrConcrete?.roughnessMap}
          roughness={0.92}
        />
      </mesh>

      {/* Warm Hardwood Interior Floor Deck */}
      <mesh position={[foundation.center[0], 0.01, foundation.center[1]]} receiveShadow>
        <boxGeometry args={[foundation.widthFt - 0.3, 0.04, foundation.depthFt - 0.3]} />
        <meshStandardMaterial
          map={pbrHardwood?.map ?? hardwoodTex}
          normalMap={pbrHardwood?.normalMap}
          bumpMap={pbrHardwood?.normalMap ? undefined : hardwoodBump}
          bumpScale={0.035}
          roughnessMap={pbrHardwood?.roughnessMap}
          roughness={0.64}
        />
      </mesh>

      {/* Front Porch Decking */}
      {porchDepth > 0 && (
        <mesh
          position={[
            foundation.center[0],
            -0.18,
            foundation.center[1] + foundation.depthFt / 2 + porchDepth / 2,
          ]}
          receiveShadow
          castShadow
          onPointerOver={(e) => {
            e.stopPropagation();
            setHoveredPart({
              specId: 'foundation_slab',
              detailNote: `Front porch deck (${foundation.widthFt}' × ${porchDepth}')`,
            });
          }}
        >
          <boxGeometry args={[foundation.widthFt + 0.4, 0.36, porchDepth]} />
          <meshStandardMaterial color="#c69c72" roughness={0.8} />
        </mesh>
      )}

      {/* Multi-Layer Walls */}
      {blueprint.walls.map((wall) => (
        <WallAssembly key={wall.id} wall={wall} />
      ))}

      {/* Structural Porch Columns */}
      {blueprint.columns.map((col) => (
        <PorchColumnMesh key={col.id} col={col} />
      ))}

      {/* Roof Assembly */}
      {blueprint.roof && showRoof && <CozyRoof roof={blueprint.roof} xrayLevel={xrayLevel} />}

      {/* Cozy Furnishings */}
      {blueprint.furniture.map((item) => (
        <CozyFurnitureMesh key={item.id} item={item} />
      ))}

      {/* Load Path X-Ray Visualizer (Gravity Flow Arrows) */}
      {showLoadPath &&
        blueprint.walls
          .filter((w) => w.isLoadBearing)
          .map((wall) => {
            const mx = (wall.start[0] + wall.end[0]) / 2;
            const mz = (wall.start[1] + wall.end[1]) / 2;
            return (
              <group key={`lp-${wall.id}`} position={[mx, wall.heightFt * 0.5, mz]}>
                <mesh>
                  <cylinderGeometry args={[0.14, 0.14, wall.heightFt * 0.72, 8]} />
                  <meshStandardMaterial
                    color="#f59e0b"
                    emissive="#f59e0b"
                    emissiveIntensity={0.8}
                    transparent
                    opacity={0.75}
                  />
                </mesh>
                <mesh position={[0, -wall.heightFt * 0.38, 0]} rotation={[Math.PI, 0, 0]}>
                  <coneGeometry args={[0.38, 0.85, 8]} />
                  <meshStandardMaterial
                    color="#f59e0b"
                    emissive="#f59e0b"
                    emissiveIntensity={0.9}
                  />
                </mesh>
              </group>
            );
          })}

      {/* Friendly Structural Warning Badges in 3D */}
      {warnings.map((w) => (
        <Html key={w.id} position={w.position} center distanceFactor={22} zIndexRange={[20, 0]}>
          <div className="bg-amber-50/95 border-2 border-amber-400 text-amber-950 rounded-2xl px-3 py-2 shadow-lg max-w-[230px] text-xs backdrop-blur-sm">
            <div className="font-bold flex items-center gap-1.5 text-amber-800">
              <span>⚠️</span>
              <span>{w.title}</span>
            </div>
            <p className="mt-1 text-[11px] leading-snug text-amber-900/90">{w.explanation}</p>
            <button
              onClick={() => resolveWarning(w)}
              className="mt-2 w-full bg-amber-500 hover:bg-amber-600 text-white font-bold py-1 px-2 rounded-xl text-[11px] cursor-pointer transition"
            >
              {w.fixActionLabel}
            </button>
          </div>
        </Html>
      ))}
    </group>
  );
};
