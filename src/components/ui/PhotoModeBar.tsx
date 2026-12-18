import React, { useState } from 'react';
import { Camera, X } from 'lucide-react';
import { useGameStore } from '../../store/useGameStore';
import { capturePostcard } from '../../utils/photoCapture';

/** Minimal Photo Mode bar: everything else in the HUD is hidden while this is shown */
export const PhotoModeBar: React.FC = () => {
  const setPhotoMode = useGameStore((s) => s.setPhotoMode);
  const houseName = useGameStore((s) => s.blueprint.name);
  const [flash, setFlash] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  const takePhoto = async () => {
    const ok = await capturePostcard(houseName);
    if (ok) {
      setFlash(true);
      setTimeout(() => setFlash(false), 180);
      setStatus('Postcard saved to your Downloads!');
    } else {
      setStatus('Could not capture the 3D view — try again.');
    }
    setTimeout(() => setStatus(null), 2600);
  };

  return (
    <>
      {flash && <div className="pointer-events-none fixed inset-0 z-50 bg-white/70" />}
      <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 flex flex-col items-center gap-2">
        {status && (
          <div className="bg-[#3c2f2f]/90 text-[#fff8ee] text-xs font-bold px-3 py-1.5 rounded-xl shadow-lg">
            {status}
          </div>
        )}
        <div className="flex items-center gap-2 bg-[#fffaf2]/85 backdrop-blur-md border border-[#e5d5c0] rounded-2xl px-2 py-1.5 shadow-lg">
          <button
            onClick={takePhoto}
            className="flex items-center gap-1.5 bg-[#c8714e] hover:bg-[#b15d3c] text-white font-bold text-sm px-4 py-2 rounded-xl cursor-pointer transition"
          >
            <Camera className="w-4 h-4" />
            Take Postcard Photo
          </button>
          <button
            onClick={() => setPhotoMode(false)}
            className="flex items-center gap-1.5 bg-[#efe3d2] hover:bg-[#e5d2b8] text-[#4a3728] font-bold text-sm px-3 py-2 rounded-xl cursor-pointer transition"
          >
            <X className="w-4 h-4" />
            Exit Photo Mode (Esc)
          </button>
        </div>
      </div>
    </>
  );
};
