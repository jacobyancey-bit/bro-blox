import React, { Suspense } from 'react';
import { Environment, SoftShadows } from '@react-three/drei';
import { EffectComposer, Bloom, Vignette, ToneMapping, N8AO, SMAA } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import { useGameStore } from '../../store/useGameStore';
import { TERRAIN_ASSET_CATALOG } from '../../data/assetCatalog';

const hdri = (id: string) => `/${TERRAIN_ASSET_CATALOG.find((a) => a.id === id)!.path}`;
const SKY_HDRI = {
  day: hdri('sky-day'),
  sunset: hdri('sky-sunset'),
  night: hdri('sky-night'),
} as const;

/**
 * Cozy Graphics Pipeline:
 * - Soft PCSS shadows for daylight & porch overhangs
 * - HDRI image-based lighting per time-of-day preset (CC0, see CREDITS.md)
 * - Ultra: ambient occlusion (soft shading in corners, under furniture & eaves),
 *   anti-aliasing (smooth edges), warm bloom, ACES tone mapping, gentle vignette
 */
export const GraphicsPipeline: React.FC = () => {
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const timeOfDay = useGameStore((s) => s.timeOfDay);

  const isNight = timeOfDay === 'night';
  const isSunset = timeOfDay === 'sunset';

  return (
    <>
      {/* Soft Natural Daylight Shadows (8 samples: sharp look with ~33% lower GPU shadow cost) */}
      {graphicsQuality === 'ultra' && <SoftShadows size={14} samples={8} focus={0.6} />}

      {/* Image-based lighting from a CC0 1k HDRI per preset (asset catalog: sky-day / sky-sunset /
          sky-night). Lighting and reflections only: the visible sky is the gradient dome.
          Own Suspense so the HDR fetch never blanks the world while it loads. */}
      <Suspense fallback={null}>
        <Environment
          files={SKY_HDRI[timeOfDay]}
          environmentIntensity={isNight ? 0.32 : isSunset ? 0.6 : 0.72}
        />
      </Suspense>

      {/* Post-Processing (Ultra). The old setup had multisampling={0}, which turned OFF
          anti-aliasing — that's why edges looked jagged in Ultra but smooth in Fast. */}
      {graphicsQuality === 'ultra' && (
        <EffectComposer multisampling={0} enableNormalPass={false}>
          {/* Ambient occlusion: the "grounded" look — soft contact shading where things meet */}
          <N8AO
            halfRes
            aoRadius={2.2}
            distanceFalloff={1}
            intensity={isNight ? 1.6 : 2.4}
            color="#1a1410"
            quality="medium"
          />
          <Bloom
            mipmapBlur
            luminanceThreshold={1.05}
            intensity={isNight ? 0.72 : isSunset ? 0.55 : 0.32}
          />
          <Vignette eskil={false} offset={0.28} darkness={isNight ? 0.34 : 0.18} />
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
          {/* SMAA after tone mapping = crisp, smooth edges on siding, trim and railings */}
          <SMAA />
        </EffectComposer>
      )}
    </>
  );
};
