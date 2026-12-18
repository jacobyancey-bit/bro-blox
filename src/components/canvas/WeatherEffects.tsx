import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { WEATHER_CONFIGS } from '../../data/weather';
import { useWeatherStore } from '../../store/useWeatherStore';
import { useGameStore } from '../../store/useGameStore';
import { isPointInsideHouse } from '../../engine/houseFootprint';
import { weatherAudio } from '../../engine/weatherAudio';
import { cameraHandoff } from '../../engine/cameraHandoff';

const RAIN_COUNT = 340;
const RAIN_BOX_XZ = 72;
const RAIN_HEIGHT = 42;

/**
 * Stage 3a 3D Weather Renderer:
 * - Ticks the weather cycle, wind gusts, lightning, and per-wall moisture/damage
 * - Renders GPU-instanced falling rain streaks slanted by wind
 * - Renders an overcast cloud dome, storm lightning flashes, fog dimming, and indoor-muffled audio
 */
export const WeatherEffects: React.FC = () => {
  const { camera, scene } = useThree();
  const weather = useWeatherStore((s) => s.weather);
  const lightningFlash = useWeatherStore((s) => s.lightningFlash);

  const rainRef = useRef<THREE.InstancedMesh>(null);
  const cloudRef = useRef<THREE.Mesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tmpColor = useMemo(() => new THREE.Color(), []);

  // Pre-allocated raindrop offsets relative to camera XZ (zero per-frame allocations!)
  const drops = useMemo(() => {
    const arr = new Float32Array(RAIN_COUNT * 4); // x, y, z, speed
    for (let i = 0; i < RAIN_COUNT; i++) {
      arr[i * 4 + 0] = (Math.random() - 0.5) * RAIN_BOX_XZ;
      arr[i * 4 + 1] = Math.random() * RAIN_HEIGHT;
      arr[i * 4 + 2] = (Math.random() - 0.5) * RAIN_BOX_XZ;
      arr[i * 4 + 3] = 36 + Math.random() * 18;
    }
    return arr;
  }, []);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const game = useGameStore.getState();
    const wStore = useWeatherStore.getState();

    // 1. Tick weather cycle & per-wall moisture/damage
    const { triggeredThunder } = wStore.tick(dt, game.blueprint, game.showRoof);

    // 2. Determine if player is indoors (roof closed + inside exterior wall footprint)
    const roofClosed = !!(game.showRoof && game.blueprint.roof && game.blueprint.roof.hasShingles);
    const px = game.mode === 'builder' ? cameraHandoff.playerPos.x : camera.position.x;
    const pz = game.mode === 'builder' ? cameraHandoff.playerPos.z : camera.position.z;
    const indoors =
      game.mode === 'builder' &&
      roofClosed &&
      isPointInsideHouse(px, pz, game.blueprint);

    const curWeather = useWeatherStore.getState().weather;
    const curWind = useWeatherStore.getState().windGust;
    const cfg = WEATHER_CONFIGS[curWeather];

    // 3. Procedural rain/wind/thunder audio
    weatherAudio.update(curWeather, curWind, indoors, game.isMuted);
    if (triggeredThunder) {
      weatherAudio.playThunder(indoors, game.isMuted);
    }

    // 4. Modulate fog tint gently during cloudy/rain/storm (only in day/sunset so night stays starry)
    if (scene.fog instanceof THREE.Fog && game.timeOfDay !== 'night') {
      if (curWeather !== 'clear') {
        tmpColor.set(cfg.fogTint);
        scene.fog.color.lerp(tmpColor, dt * 1.5);
      }
    }

    // 5. Animate cloud dome drift
    if (cloudRef.current) {
      cloudRef.current.rotation.y += dt * (0.015 + curWind * 0.04);
    }

    // 6. Update GPU-instanced rain streaks
    const inst = rainRef.current;
    if (inst) {
      const visibleCount = Math.floor(RAIN_COUNT * cfg.rainIntensity);
      inst.count = visibleCount;
      if (visibleCount > 0) {
        const windTilt = curWind * 0.24;
        const cx = camera.position.x;
        const cz = camera.position.z;

        for (let i = 0; i < visibleCount; i++) {
          const idx = i * 4;
          let rx = drops[idx + 0] - curWind * 14 * dt;
          let ry = drops[idx + 1] - drops[idx + 3] * dt;
          const rz = drops[idx + 2];

          if (ry < 0) {
            ry += RAIN_HEIGHT;
            rx = (Math.random() - 0.5) * RAIN_BOX_XZ;
          }
          if (rx < -RAIN_BOX_XZ / 2) rx += RAIN_BOX_XZ;

          drops[idx + 0] = rx;
          drops[idx + 1] = ry;

          dummy.position.set(cx + rx, ry, cz + rz);
          dummy.rotation.set(0, 0, windTilt);
          dummy.scale.set(1, 1 + curWind * 0.4, 1);
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
        }
        inst.instanceMatrix.needsUpdate = true;
      }
    }
  });

  const cfg = WEATHER_CONFIGS[weather];

  return (
    <group userData={{ noGlow: true }}>
      {/* Soft Overcast Cloud Dome */}
      {cfg.cloudOpacity > 0.02 && (
        <mesh ref={cloudRef} position={[0, 46, 0]}>
          <sphereGeometry args={[128, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.45]} />
          <meshBasicMaterial
            color={weather === 'storm' ? '#4a5568' : weather === 'rain' ? '#7b8a99' : '#c6d1dc'}
            transparent
            opacity={cfg.cloudOpacity * 0.65}
            side={THREE.BackSide}
            depthWrite={false}
          />
        </mesh>
      )}

      {/* GPU-Instanced Falling Rain Streaks */}
      <instancedMesh
        ref={rainRef}
        args={[undefined, undefined, RAIN_COUNT]}
        frustumCulled={false}
        visible={cfg.rainIntensity > 0}
      >
        <boxGeometry args={[0.045, 1.35, 0.045]} />
        <meshBasicMaterial
          color={weather === 'storm' ? '#c7d9eb' : '#d8eaf8'}
          transparent
          opacity={weather === 'storm' ? 0.58 : 0.42}
          depthWrite={false}
        />
      </instancedMesh>

      {/* Subtle Dimming / Lightning Flash Illumination */}
      {lightningFlash > 0.02 && (
        <directionalLight
          position={[-30, 50, -20]}
          intensity={lightningFlash * 3.8}
          color="#dcecff"
        />
      )}
    </group>
  );
};
