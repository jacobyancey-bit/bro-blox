/**
 * Phase 7 `?square=stream` roads: each loaded square draws its own straight surface strips.
 * - Authored squares: connectors present on both opposite edges (Maple St road + sidewalk).
 * - Unauthored squares: their authored neighbours' road / sidewalk / path connectors, continued across.
 * Centre-line dashes follow one world-wide 10 ft pattern, so they never jump at square borders.
 */
import React, { useMemo } from 'react';
import { squareWorldBounds, type WorldSquareCoord } from '../../world/worldSquare';
import { authoredThroughStrips, fallbackEdgeStrips, isAuthoredSquare, squareKeyOf, type StreamStrip } from '../../world/squareStream';
import { useSquareStreamStore } from '../../store/useSquareStreamStore';

const ROAD_Y = -0.46;
const DASH_Y = -0.43;
const SIDEWALK_Y = -0.4;
const PATH_Y = -0.455;
const DASH_LEN = 5.2;
const DASH_PERIOD = 10;

/** Dash centres (along the strip) inside [min, max], on the global 10 ft lattice (…, -5, 5, 15, …). */
export function dashCentres(min: number, max: number): number[] {
  const out: number[] = [];
  const first = Math.ceil((min + DASH_LEN / 2 - 5) / DASH_PERIOD) * DASH_PERIOD + 5;
  for (let c = first; c + DASH_LEN / 2 <= max + 1e-9; c += DASH_PERIOD) out.push(c);
  return out;
}

const Strip: React.FC<{ coord: WorldSquareCoord; strip: StreamStrip }> = ({ coord, strip }) => {
  const b = squareWorldBounds(coord);
  const alongX = strip.axis === 'x';
  const len = b.sizeFt;
  const cx = alongX ? b.cx : strip.centerFt;
  const cz = alongX ? strip.centerFt : b.cz;
  const w = alongX ? len : strip.widthFt;
  const d = alongX ? strip.widthFt : len;
  if (strip.kind === 'sidewalk') {
    return (
      <mesh position={[cx, SIDEWALK_Y, cz]} receiveShadow name={`stream-sidewalk-${strip.id}`}>
        <boxGeometry args={[w, 0.14, d]} />
        <meshStandardMaterial color="#d8d2c7" roughness={0.9} />
      </mesh>
    );
  }
  if (strip.kind === 'path') {
    return (
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[cx, PATH_Y, cz]} receiveShadow name={`stream-path-${strip.id}`}>
        <planeGeometry args={[w, d]} />
        <meshStandardMaterial color="#a98260" roughness={0.97} />
      </mesh>
    );
  }
  const dashes = alongX ? dashCentres(b.minX, b.maxX) : dashCentres(b.minZ, b.maxZ);
  return (
    <group name={`stream-road-${strip.id}`}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[cx, ROAD_Y, cz]} receiveShadow>
        <planeGeometry args={[w, d]} />
        <meshStandardMaterial color="#585d66" roughness={0.92} />
      </mesh>
      {dashes.map((c) => (
        <mesh key={c} rotation={[-Math.PI / 2, 0, 0]} position={alongX ? [c, DASH_Y, cz] : [cx, DASH_Y, c]}>
          <planeGeometry args={alongX ? [DASH_LEN, 0.45] : [0.45, DASH_LEN]} />
          <meshStandardMaterial color="#f4d35e" roughness={0.8} />
        </mesh>
      ))}
    </group>
  );
};

export const StreamRoads: React.FC = () => {
  const loaded = useSquareStreamStore((s) => s.loaded);
  const squares = useMemo(
    () => loaded.map((c) => ({ c, strips: isAuthoredSquare(c) ? authoredThroughStrips(c) : fallbackEdgeStrips(c) })),
    [loaded]
  );
  return (
    <group name="stream-roads" userData={{ noGlow: true }}>
      {squares.map(({ c, strips }) => (
        <group key={squareKeyOf(c)} name={`stream-roads-${c.sx}-${c.sz}`}>
          {strips.map((s) => (
            <Strip key={`${s.axis}:${s.id}:${s.centerFt}`} coord={c} strip={s} />
          ))}
        </group>
      ))}
    </group>
  );
};
