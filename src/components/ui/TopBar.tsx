import React, { useEffect, useRef } from 'react';
import {
  BookOpen,
  Briefcase,
  Camera,
  Compass,
  Eye,
  Home,
  Layers,
  Moon,
  Save,
  Sparkles,
  Star,
  Sun,
  Sunset,
  Undo2,
  Upload,
  User,
  Volume2,
  VolumeX,
  Zap,
  Smile,
} from 'lucide-react';
import { useAvatarCreatorStore } from '../../store/useAvatarCreatorStore';
import { useGameStore } from '../../store/useGameStore';
import { useClockStore } from '../../store/useClockStore';
import { registerRuntimeGlb } from '../../engine/assetLoader';
import { useWorldTileStore } from '../../store/useWorldTileStore';

const XRAY_LABELS = ['Bare Framing', '+Insulation', '+Drywall', 'Full Finish'];

export const TopBar: React.FC = () => {
  const blueprint = useGameStore((s) => s.blueprint);
  const mode = useGameStore((s) => s.mode);
  const xrayLevel = useGameStore((s) => s.xrayLevel);
  const showRoof = useGameStore((s) => s.showRoof);
  const showLoadPath = useGameStore((s) => s.showLoadPath);
  const realismAssist = useGameStore((s) => s.realismAssist);
  const timeOfDay = useGameStore((s) => s.timeOfDay);
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const showPhysicsDebug = useGameStore((s) => s.showPhysicsDebug);
  const isMuted = useGameStore((s) => s.isMuted);
  const historyLen = useGameStore((s) => s.history.length);
  const warningsCount = useGameStore((s) => s.warnings.length);

  const setMode = useGameStore((s) => s.setMode);
  const setXrayLevel = useGameStore((s) => s.setXrayLevel);
  const jumpToTimeOfDay = useClockStore((s) => s.jumpToTimeOfDay);
  const toggleGraphicsQuality = useGameStore((s) => s.toggleGraphicsQuality);
  const togglePhysicsDebug = useGameStore((s) => s.togglePhysicsDebug);
  const toggleRoof = useGameStore((s) => s.toggleRoof);
  const toggleLoadPath = useGameStore((s) => s.toggleLoadPath);
  const toggleRealismAssist = useGameStore((s) => s.toggleRealismAssist);
  const toggleMute = useGameStore((s) => s.toggleMute);
  const undo = useGameStore((s) => s.undo);
  const saveCurrentBuild = useGameStore((s) => s.saveCurrentBuild);
  const setPhotoMode = useGameStore((s) => s.setPhotoMode);
  const setHomesDrawerOpen = useGameStore((s) => s.setHomesDrawerOpen);
  const setFieldGuideOpen = useGameStore((s) => s.setFieldGuideOpen);
  const setCharacterCreatorOpen = useGameStore((s) => s.setCharacterCreatorOpen);
  const setJobsModalOpen = useGameStore((s) => s.setJobsModalOpen);
  const setFurnishCustomGlb = useGameStore((s) => s.setFurnishCustomGlb);
  const roleplayCoins = useGameStore((s) => s.roleplayCoins);
  const glbInputRef = useRef<HTMLInputElement>(null);

  // Ctrl+Z / Cmd+Z undoes the last blueprint change (skipped while typing in a field).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        const tiles = useWorldTileStore.getState();
        if (tiles.active && useGameStore.getState().mode === 'builder') tiles.undo();
        else undo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo]);

  const handleGlbFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const blobUrl = URL.createObjectURL(file);
    const spec = registerRuntimeGlb(file.name, blobUrl, 3.6);
    setFurnishCustomGlb({ url: spec.url, name: spec.name, heightFt: spec.targetHeightFt });
    e.target.value = '';
  };

  return (
    <header className="pointer-events-none fixed top-3 left-3 right-3 z-30 flex flex-wrap items-center justify-between gap-2">
      {/* Left: Brand & Free Showcase Homes Button */}
      <div className="pointer-events-auto flex items-center gap-2 bg-[#fffaf2]/92 backdrop-blur-md border border-[#e5d5c0] rounded-2xl px-3 py-1.5 shadow-md">
        <div className="flex items-center gap-2 pr-2 border-r border-[#e5d5c0]">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#d98a6c] to-[#b8674b] text-white flex items-center justify-center shadow-sm">
            <Home className="w-4 h-4" />
          </div>
          <div className="leading-tight">
            <div className="font-display font-bold text-sm text-[#3c2f2f]">Hearth &amp; Beam</div>
            <div className="text-[11px] text-[#7c6655] font-semibold truncate max-w-[140px]">
              {blueprint.name}
            </div>
          </div>
        </div>

        <button
          onClick={() => setHomesDrawerOpen(true)}
          className="flex items-center gap-1.5 bg-[#efe3d2] hover:bg-[#e5d2b8] text-[#4a3728] font-bold text-xs px-3 py-1.5 rounded-xl transition cursor-pointer"
        >
          <Sparkles className="w-3.5 h-3.5 text-[#c8714e]" />
          <span>Free Homes</span>
        </button>

        <button
          onClick={() => setFieldGuideOpen(true)}
          className="flex items-center gap-1.5 bg-[#e8f0e8] hover:bg-[#d7e6d7] text-[#2f5233] font-bold text-xs px-3 py-1.5 rounded-xl transition cursor-pointer"
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>Field Guide</span>
        </button>

        <button
          onClick={() => setCharacterCreatorOpen(true)}
          className="flex items-center gap-1.5 bg-[#f3e6f1] hover:bg-[#e7d0e4] text-[#6b4264] font-bold text-xs px-3 py-1.5 rounded-xl transition cursor-pointer"
        >
          <User className="w-3.5 h-3.5" />
          <span>My Avatar</span>
        </button>

        <button
          onClick={() => useAvatarCreatorStore.getState().toggle()}
          data-testid="avatar-creator-toggle"
          title="Quick avatar creator: face, hair, outfit and expressions on the live avatar"
          className="flex items-center gap-1.5 bg-[#fdf0e4] hover:bg-[#f6e0cb] text-[#8a4a2c] font-bold text-xs px-3 py-1.5 rounded-xl transition cursor-pointer"
        >
          <Smile className="w-3.5 h-3.5" />
          <span>Customize Avatar</span>
        </button>

        <button
          onClick={() => glbInputRef.current?.click()}
          title="Import any .glb 3D model from Kenney, Quaternius, or Poly Pizza!"
          className="flex items-center gap-1 bg-[#e8f0f6] hover:bg-[#d5e4f0] text-[#2c4e6b] font-bold text-xs px-2.5 py-1.5 rounded-xl transition cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5" />
          <span>Import .glb</span>
        </button>
        <input
          ref={glbInputRef}
          type="file"
          accept=".glb,.gltf"
          onChange={handleGlbFilePick}
          className="hidden"
        />

        <button
          onClick={() => setJobsModalOpen(true)}
          className="flex items-center gap-1.5 bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold text-xs px-3 py-1.5 rounded-xl transition cursor-pointer"
        >
          <Briefcase className="w-3.5 h-3.5 text-amber-700" />
          <span>Jobs</span>
          <span className="flex items-center gap-0.5 bg-white/80 px-1.5 py-0.2 rounded-full text-[10px] font-extrabold text-amber-800">
            <Star className="w-2.5 h-2.5 fill-amber-500 text-amber-500" />
            {roleplayCoins}
          </span>
        </button>
      </div>

      {/* Center: Mode Switcher (Architect vs Builder Character) */}
      <div className="pointer-events-auto flex items-center gap-1 bg-[#fffaf2]/92 backdrop-blur-md border border-[#e5d5c0] rounded-2xl p-1 shadow-md">
        <button
          onClick={() => setMode('architect')}
          className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
            mode === 'architect'
              ? 'bg-[#5c7c66] text-white shadow-sm'
              : 'text-[#5f4d3f] hover:bg-[#f2e8da]'
          }`}
        >
          <Compass className="w-3.5 h-3.5" />
          <span>Architect Mode</span>
        </button>
        <button
          onClick={() => setMode('builder')}
          className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
            mode === 'builder'
              ? 'bg-[#c8714e] text-white shadow-sm'
              : 'text-[#5f4d3f] hover:bg-[#f2e8da]'
          }`}
        >
          <User className="w-3.5 h-3.5" />
          <span>Builder Mode (Walk &amp; Paint)</span>
        </button>
      </div>

      {/* Right: Layer X-Ray, Roof, Load Path & Save */}
      <div className="pointer-events-auto flex items-center gap-2 bg-[#fffaf2]/92 backdrop-blur-md border border-[#e5d5c0] rounded-2xl px-3 py-1.5 shadow-md">
        {/* Layer X-Ray Slider */}
        <div className="flex items-center gap-2 pr-2 border-r border-[#e5d5c0]">
          <Layers className="w-4 h-4 text-[#8c6244]" />
          <div className="flex flex-col">
            <div className="flex items-center justify-between text-[10px] font-bold text-[#6e5645]">
              <span>X-Ray Layer</span>
              <span className="text-[#b8674b] ml-2">{XRAY_LABELS[xrayLevel]}</span>
            </div>
            <input
              type="range"
              min={0}
              max={3}
              step={1}
              value={xrayLevel}
              onChange={(e) => setXrayLevel(Number(e.target.value))}
              className="w-24 accent-[#c8714e] cursor-pointer h-1.5"
            />
          </div>
        </div>

        <button
          onClick={toggleRoof}
          title="Toggle Roof Visibility"
          className={`px-2.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
            showRoof ? 'bg-[#efe3d2] text-[#4a3728]' : 'bg-[#f8efe3] text-[#9b8572]'
          }`}
        >
          {showRoof ? 'Roof: On' : 'Roof: Off'}
        </button>

        <button
          onClick={toggleLoadPath}
          title="Visualize how roof weight travels to the foundation"
          className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
            showLoadPath
              ? 'bg-amber-500 text-white shadow-sm'
              : 'bg-[#efe3d2] hover:bg-[#e5d2b8] text-[#4a3728]'
          }`}
        >
          <Eye className="w-3.5 h-3.5" />
          <span>Load Path</span>
        </button>

        <button
          onClick={toggleRealismAssist}
          title="Toggle between sheet-by-sheet Carpentry and Quick-Build"
          className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
            realismAssist
              ? 'bg-[#5c7c66] text-white'
              : 'bg-[#efe3d2] hover:bg-[#e5d2b8] text-[#4a3728]'
          }`}
        >
          <Zap className="w-3.5 h-3.5" />
          <span>{realismAssist ? 'Quick-Build' : 'Hands-On'}</span>
        </button>

        {/* Day / Sunset / Night Switcher */}
        <div className="flex items-center gap-0.5 bg-[#f2e8da] rounded-xl p-0.5">
          <button
            onClick={() => jumpToTimeOfDay('day')}
            title="Bright Morning"
            className={`p-1.5 rounded-lg cursor-pointer transition ${
              timeOfDay === 'day' ? 'bg-amber-400 text-white shadow-xs' : 'text-[#6e5645] hover:bg-[#e5d5c0]'
            }`}
          >
            <Sun className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => jumpToTimeOfDay('sunset')}
            title="Golden Sunset"
            className={`p-1.5 rounded-lg cursor-pointer transition ${
              timeOfDay === 'sunset' ? 'bg-orange-500 text-white shadow-xs' : 'text-[#6e5645] hover:bg-[#e5d5c0]'
            }`}
          >
            <Sunset className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => jumpToTimeOfDay('night')}
            title="Cozy Night (Lamps & Fireplaces Glow!)"
            className={`p-1.5 rounded-lg cursor-pointer transition ${
              timeOfDay === 'night' ? 'bg-indigo-600 text-white shadow-xs' : 'text-[#6e5645] hover:bg-[#e5d5c0]'
            }`}
          >
            <Moon className="w-3.5 h-3.5" />
          </button>
        </div>

        <button
          onClick={togglePhysicsDebug}
          title="Show live Rapier3D physics hitboxes, lot parcel squares & road widths (F3)"
          className={`px-2 py-1 rounded-xl text-[11px] font-extrabold transition cursor-pointer ${
            showPhysicsDebug
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'bg-[#f2e8da] text-[#6e5645] hover:bg-[#e5d5c0]'
          }`}
        >
          Hitboxes (F3)
        </button>

        <button
          onClick={toggleGraphicsQuality}
          title="Toggle Ultra Post-Processing (Bloom, Soft Shadows, IBL) vs Fast Mode"
          className={`px-2 py-1 rounded-xl text-[11px] font-extrabold transition cursor-pointer ${
            graphicsQuality === 'ultra'
              ? 'bg-violet-100 text-violet-900 border border-violet-300'
              : 'bg-[#f2e8da] text-[#6e5645]'
          }`}
        >
          {graphicsQuality === 'ultra' ? 'GFX: Ultra' : 'GFX: Fast'}
        </button>

        <button
          onClick={undo}
          disabled={historyLen === 0}
          title="Undo last change"
          className="p-1.5 rounded-xl bg-[#efe3d2] hover:bg-[#e5d2b8] disabled:opacity-40 text-[#4a3728] transition cursor-pointer"
        >
          <Undo2 className="w-4 h-4" />
        </button>

        <button
          onClick={() => saveCurrentBuild()}
          title="Save house, town & painted walls permanently on your PC"
          className="p-1.5 rounded-xl bg-[#efe3d2] hover:bg-[#e5d2b8] text-[#4a3728] transition cursor-pointer"
        >
          <Save className="w-4 h-4" />
        </button>

        <button
          onClick={() => setPhotoMode(true)}
          title="Photo Mode — hide the HUD and take a postcard screenshot"
          className="p-1.5 rounded-xl bg-[#efe3d2] hover:bg-[#e5d2b8] text-[#4a3728] transition cursor-pointer"
        >
          <Camera className="w-4 h-4" />
        </button>

        <button
          onClick={toggleMute}
          title={isMuted ? 'Unmute sounds' : 'Mute sounds'}
          className="p-1.5 rounded-xl bg-[#efe3d2] hover:bg-[#e5d2b8] text-[#4a3728] transition cursor-pointer"
        >
          {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>

        {warningsCount > 0 && (
          <div className="bg-amber-100 border border-amber-400 text-amber-900 text-xs font-bold px-2.5 py-1 rounded-xl">
            ⚠️ {warningsCount}
          </div>
        )}
      </div>
    </header>
  );
};
