import React from 'react';
import { Camera, Car, Compass, DoorOpen, Eye, Home, Map, MapPin, Trees } from 'lucide-react';
import { useGameStore } from '../../store/useGameStore';
import { useTutorialStore } from '../../store/useTutorialStore';

export const CameraNavBar: React.FC = () => {
  const mode = useGameStore((s) => s.mode);
  const cameraPerspective = useGameStore((s) => s.cameraPerspective);
  const requestCameraPreset = useGameStore((s) => s.requestCameraPreset);
  const requestBuilderWarp = useGameStore((s) => s.requestBuilderWarp);
  const toggleCameraPerspective = useGameStore((s) => s.toggleCameraPerspective);
  const drivingVehicleId = useGameStore((s) => s.drivingVehicleId);
  const setDrivingVehicleId = useGameStore((s) => s.setDrivingVehicleId);
  const unlockedStreets = useGameStore((s) => s.unlockedStreets);
  const toggleStreetExpansion = useGameStore((s) => s.toggleStreetExpansion);
  const tutorialDone = useTutorialStore((s) => s.step === 'done');

  return (
    <div className="pointer-events-auto fixed left-3 top-[116px] z-20 bg-[#fffaf2]/92 backdrop-blur-md border border-[#e5d5c0] rounded-2xl p-2 shadow-lg flex flex-col gap-1.5 w-[136px]">
      {mode === 'architect' ? (
        <>
          <div className="flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-[#8c705a] px-1">
            <Camera className="w-3 h-3" />
            <span>Quick Views</span>
          </div>
          <div className="grid grid-cols-2 gap-1">
            <button
              onClick={() => requestCameraPreset('exterior')}
              className="px-2 py-1 rounded-xl bg-[#f4eadc] hover:bg-[#e8d7c0] text-[#4a3728] text-[11px] font-bold cursor-pointer transition text-center"
            >
              Front
            </button>
            <button
              onClick={() => requestCameraPreset('east')}
              className="px-2 py-1 rounded-xl bg-[#f4eadc] hover:bg-[#e8d7c0] text-[#4a3728] text-[11px] font-bold cursor-pointer transition text-center"
            >
              East
            </button>
            <button
              onClick={() => requestCameraPreset('back')}
              className="px-2 py-1 rounded-xl bg-[#f4eadc] hover:bg-[#e8d7c0] text-[#4a3728] text-[11px] font-bold cursor-pointer transition text-center"
            >
              Back
            </button>
            <button
              onClick={() => requestCameraPreset('west')}
              className="px-2 py-1 rounded-xl bg-[#f4eadc] hover:bg-[#e8d7c0] text-[#4a3728] text-[11px] font-bold cursor-pointer transition text-center"
            >
              West
            </button>
          </div>
          <button
            onClick={() => requestCameraPreset('topdown')}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#f4eadc] hover:bg-[#e8d7c0] text-[#4a3728] text-xs font-bold cursor-pointer transition text-left"
          >
            <Compass className="w-3.5 h-3.5 text-[#5c7c66]" />
            <span>Floorplan</span>
          </button>
          <button
            onClick={() => requestCameraPreset('interior')}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#f4eadc] hover:bg-[#e8d7c0] text-[#4a3728] text-xs font-bold cursor-pointer transition text-left"
          >
            <Eye className="w-3.5 h-3.5 text-[#8a5a83]" />
            <span>Inside View</span>
          </button>
          <button
            onClick={() => requestCameraPreset('porch')}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#f4eadc] hover:bg-[#e8d7c0] text-[#4a3728] text-xs font-bold cursor-pointer transition text-left"
          >
            <DoorOpen className="w-3.5 h-3.5 text-[#c8714e]" />
            <span>Porch</span>
          </button>
        </>
      ) : (
        <>
          <div className="flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-[#8c705a] px-1">
            <MapPin className="w-3 h-3" />
            <span>View &amp; Warp</span>
          </div>
          <button
            onClick={toggleCameraPerspective}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#8a5a83] hover:bg-[#754a6f] text-white text-xs font-bold cursor-pointer transition text-left"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>{cameraPerspective === 'third' ? '3rd Person (V)' : '1st Person (V)'}</span>
          </button>
          <button
            onClick={() => requestBuilderWarp([-5, 0, 3], 0, 'Living Room')}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#f4eadc] hover:bg-[#e8d7c0] text-[#4a3728] text-xs font-bold cursor-pointer transition text-left"
          >
            <Home className="w-3.5 h-3.5 text-[#c8714e]" />
            <span>Living Room</span>
          </button>
          <button
            onClick={() => requestBuilderWarp([6, 0, 1], 0, 'Studio / Bed')}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#f4eadc] hover:bg-[#e8d7c0] text-[#4a3728] text-xs font-bold cursor-pointer transition text-left"
          >
            <Eye className="w-3.5 h-3.5 text-[#8a5a83]" />
            <span>East Room</span>
          </button>
          <button
            onClick={() => requestBuilderWarp([0, 0, 13], 0, 'Front Porch')}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#f4eadc] hover:bg-[#e8d7c0] text-[#4a3728] text-xs font-bold cursor-pointer transition text-left"
          >
            <DoorOpen className="w-3.5 h-3.5 text-[#5c7c66]" />
            <span>Front Porch</span>
          </button>
          <button
            onClick={() => requestBuilderWarp([0, 0, 22], 0, 'Sunny Yard')}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#f4eadc] hover:bg-[#e8d7c0] text-[#4a3728] text-xs font-bold cursor-pointer transition text-left"
          >
            <Trees className="w-3.5 h-3.5 text-[#5c7c66]" />
            <span>Outside Yard</span>
          </button>
          <button
            onClick={() => setDrivingVehicleId(drivingVehicleId ? null : 'pickup')}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#5c7c66] hover:bg-[#496652] text-white text-xs font-bold cursor-pointer transition text-left"
          >
            <Car className="w-3.5 h-3.5" />
            <span>{drivingVehicleId ? 'Exit Car (F)' : 'Drive Truck'}</span>
          </button>
        </>
      )}

      {/* === BUILD OUT CITY ONE STREET AT A TIME (shown after Day-1 tutorial) === */}
      {tutorialDone && (
        <div className="mt-1 pt-1.5 border-t border-[#e5d5c0] flex flex-col gap-1">
          <div className="flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-[#8c705a] px-1">
            <Map className="w-3 h-3" />
            <span>Grow Town</span>
          </div>
          {(
            [
              { key: 'west', label: '+ West St & Cafe' },
              { key: 'east', label: '+ East St & Lumber' },
              { key: 'south', label: '+ South & Garden' },
              { key: 'farm', label: '+ Meadow Farm' },
            ] as const
          ).map((st) => {
            const on = unlockedStreets[st.key];
            return (
              <button
                key={st.key}
                onClick={() => toggleStreetExpansion(st.key)}
                className={`px-2 py-1 rounded-xl text-[11px] font-bold cursor-pointer transition text-left ${
                  on
                    ? 'bg-[#5c7c66] text-white shadow-xs'
                    : 'bg-[#f4eadc] hover:bg-[#e8d7c0] text-[#5c4838]'
                }`}
              >
                {on ? `✓ ${st.label.slice(2)}` : st.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
