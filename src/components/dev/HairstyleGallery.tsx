import React from 'react';
import { Canvas } from '@react-three/fiber';
import { DEFAULT_CHARACTER, HAIR_STYLES, type HairStyleId } from '../../types/character';
import { RetiredDoll as CozyAvatar } from '../canvas/CozyAvatar';

const BASE_APPEARANCE = {
  ...DEFAULT_CHARACTER,
  animatedModelId: 'custom',
  outfitStyle: 'casual' as const,
  accessory: 'none' as const,
  hasToolbelt: false,
  eyeStyle: 'cozy_round' as const,
  browStyle: 'soft_arc' as const,
  mouthStyle: 'warm_smile' as const,
  eyeColor: '#3b6ea5',
  hasBlush: true,
  hasFreckles: false,
};

/**
 * Dev-only front portrait gallery of all 8 CozyAvatar hairstyles (`?hairGallery=1`).
 * Optionally pass `&style=<hairStyleId>` for a single full-frame front portrait.
 */
export const HairstyleGallery: React.FC = () => {
  const params = new URLSearchParams(window.location.search);
  const singleStyle = params.get('style') as HairStyleId | null;
  const styles = singleStyle
    ? HAIR_STYLES.filter((h) => h.id === singleStyle)
    : HAIR_STYLES;

  const isSingle = styles.length === 1;

  return (
    <div className="min-h-screen bg-[#f6efe5] p-6 font-sans text-[#3c2f2f]">
      {!isSingle && (
        <div className="max-w-6xl mx-auto mb-5 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-black">CozyAvatar v2 — All 8 Hairstyles (Front View)</h1>
            <p className="text-sm font-semibold text-[#6e5645]">
              Dev-only gallery (`?hairGallery=1`). Forehead coverage + temple framing with clear eye &amp; brow zone.
            </p>
          </div>
          <a
            href="/"
            className="px-3 py-1.5 rounded-xl bg-[#8a5a83] text-white text-xs font-extrabold"
          >
            Back to Game
          </a>
        </div>
      )}

      <div
        className={
          isSingle
            ? 'max-w-md mx-auto'
            : 'max-w-6xl mx-auto grid grid-cols-2 md:grid-cols-4 gap-4'
        }
      >
        {styles.map((hs) => (
          <div
            key={hs.id}
            className="bg-white border-2 border-[#e5d5c0] rounded-2xl overflow-hidden shadow-sm flex flex-col"
          >
            <div className={isSingle ? 'h-[440px] bg-gradient-to-b from-[#dbeefa] to-[#f4eadc]' : 'h-[260px] bg-gradient-to-b from-[#dbeefa] to-[#f4eadc]'}>
              <Canvas
                gl={{ preserveDrawingBuffer: true, antialias: true }}
                camera={{ position: [0, 0.05, 2.45], fov: 36 }}
              >
                <ambientLight intensity={0.85} color="#fff7eb" />
                <directionalLight position={[3, 6, 5]} intensity={1.15} />
                <group position={[0, -3.72, 0]}>
                  <CozyAvatar
                    appearance={{ ...BASE_APPEARANCE, hairStyle: hs.id }}
                    heldOverride="none"
                    previewSpin={false}
                  />
                </group>
              </Canvas>
            </div>
            <div className="px-3 py-2 bg-[#fdf8f0] border-t border-[#efe3d2] flex items-center justify-between">
              <span className="font-extrabold text-sm">{hs.label}</span>
              <span className="text-[11px] font-bold text-[#7a6352]">{hs.id}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default HairstyleGallery;
