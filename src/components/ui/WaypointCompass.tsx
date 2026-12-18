import React, { useEffect, useState } from 'react';
import { Compass } from 'lucide-react';
import { useGameStore } from '../../store/useGameStore';
import { cameraHandoff } from '../../engine/cameraHandoff';
import { WORLD_BIOMES } from '../../world/terrain';

interface LandmarkPoint {
  id: string;
  label: string;
  icon: string;
  x: number;
  z: number;
}

const LANDMARKS: LandmarkPoint[] = [
  { id: 'pallet', label: 'Pallet', icon: '📦', x: 30, z: 2 },
  { id: 'dealership', label: 'Motors', icon: '🚗', x: -34, z: 24 },
  ...WORLD_BIOMES.map((b) => ({ id: b.id, label: b.name.split(' ')[0], icon: b.icon, x: b.x, z: b.z })),
];

function cardinalDir(dx: number, dz: number): string {
  const angle = Math.atan2(dx, -dz) * (180 / Math.PI);
  const norm = ((angle % 360) + 360) % 360;
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(norm / 45) % 8];
}

/**
 * Compact Builder-Mode Waypoint Compass Pill showing nearest key landmarks
 * (Home, Supply Pallet, Dealership, Pirate Cove, Farmstead) so players never get lost!
 */
export const WaypointCompass: React.FC = () => {
  const mode = useGameStore((s) => s.mode);
  const [nearby, setNearby] = useState<Array<{ id: string; label: string; icon: string; dist: number; dir: string }>>([]);

  useEffect(() => {
    if (mode !== 'builder') return;
    const sample = () => {
      const px = cameraHandoff.playerPos.x;
      const pz = cameraHandoff.playerPos.z;
      const items = LANDMARKS.map((lm) => {
        const dx = lm.x - px;
        const dz = lm.z - pz;
        const dist = Math.round(Math.hypot(dx, dz));
        return { id: lm.id, label: lm.label, icon: lm.icon, dist, dir: cardinalDir(dx, dz) };
      })
        .sort((a, b) => a.dist - b.dist)
        .slice(0, 3);
      setNearby(items);
    };
    sample();
    const timer = window.setInterval(sample, 500);
    return () => window.clearInterval(timer);
  }, [mode]);

  if (mode !== 'builder' || nearby.length === 0) return null;

  return (
    <div
      data-hud="true"
      className="fixed bottom-16 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 bg-[#3c2f2f]/82 text-[#fff8ee] border border-[#6e5645]/80 rounded-full px-3 py-1 text-[11px] font-bold shadow-lg backdrop-blur-xs pointer-events-none"
    >
      <Compass className="w-3.5 h-3.5 text-amber-300 shrink-0" />
      {nearby.map((lm) => (
        <span key={lm.id} className="flex items-center gap-1 whitespace-nowrap">
          <span>{lm.icon}</span>
          <span>{lm.label}</span>
          <span className="text-amber-300 font-mono text-[10px]">
            {lm.dist}ft {lm.dir}
          </span>
        </span>
      ))}
    </div>
  );
};
