import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import {
  Sparkles,
  User,
  X,
  Lock,
  ShoppingBag,
  Shuffle,
  Bookmark,
  Trash2,
  Star,
} from 'lucide-react';
import {
  ACCESSORIES,
  ANIMATED_CHARACTER_OPTIONS,
  BACK_ITEMS,
  CHEEK_DECALS,
  CharacterAppearance,
  EYE_COLORS,
  FABRIC_PATTERNS,
  HAIR_COLORS,
  HAIR_STYLES,
  LAYER_ITEMS,
  LIP_COLORS,
  MODULAR_BELTS,
  MODULAR_BOTTOMS,
  MODULAR_FACE_ITEMS,
  MODULAR_HEAD_TOPS,
  MODULAR_NECK_ITEMS,
  MODULAR_OUTERWEAR,
  MODULAR_SHOES,
  MODULAR_TOPS,
  OUTFIT_COLORS,
  OUTFIT_STYLES,
  SKIN_TONES,
  STUDIO_POSES,
  type ModularSlotKey,
  type StudioPoseId,
} from '../../types/character';
import { resolveModularLoadout } from '../../engine/avatarSockets';
import { WARDROBE_BY_ID, WardrobeCategory, wardrobeKey } from '../../data/wardrobeCatalog';
import { useGameStore } from '../../store/useGameStore';
import { useLifeStore } from '../../store/useLifeStore';
import { useWardrobeStore } from '../../store/useWardrobeStore';
import { CozyAvatar } from '../canvas/CozyAvatar';
import { AnimatedPackAvatar } from '../canvas/AnimatedPackAvatar';
import { isModularRigModelId } from '../../engine/appearanceMigration';
import { BROW_STYLES, EYE_STYLES, MOUTH_STYLES } from '../../types/appearanceV2';

type StudioTab =
  | 'face'
  | 'hair'
  | 'tops'
  | 'outerwear'
  | 'bottoms'
  | 'shoes'
  | 'accessories'
  | 'outfits'
  | 'colors'
  | 'saved';

interface TryOnItem {
  category: WardrobeCategory;
  value: string;
  label: string;
  price: number;
  icon: string;
}

/** Smoothly adjusts the preview camera between Full Body and Face Close-Up, and syncs viewport after modal open animation */
const PreviewCameraZoom: React.FC<{
  closeUp: boolean;
  containerRef: React.RefObject<HTMLDivElement | null>;
}> = ({ closeUp, containerRef }) => {
  const { camera, gl, setSize } = useThree();
  useEffect(() => {
    if (closeUp) {
      camera.position.set(0, 4.2, 2.9);
    } else {
      camera.position.set(0, 2.6, 7.6);
    }
  }, [closeUp, camera]);

  useEffect(() => {
    const syncSize = () => {
      const el = containerRef.current;
      if (!el) return;
      const w = Math.max(1, Math.round(el.clientWidth));
      const h = Math.max(1, Math.round(el.clientHeight));
      setSize(w, h);
      gl.setSize(w, h, false);
      if (camera instanceof THREE.PerspectiveCamera) {
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      }
    };

    syncSize();
    const t1 = window.setTimeout(syncSize, 120);
    const t2 = window.setTimeout(syncSize, 320);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && containerRef.current) {
      ro = new ResizeObserver(() => syncSize());
      ro.observe(containerRef.current);
    }

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      ro?.disconnect();
    };
  }, [camera, gl, setSize, containerRef]);

  return null;
};

export const CharacterCreatorModal: React.FC = () => {
  const open = useGameStore((s) => s.characterCreatorOpen);
  const character = useGameStore((s) => s.character);
  const activeTool = useGameStore((s) => s.activeTool);
  const paintColor = useGameStore((s) => s.paintColor);
  const coins = useGameStore((s) => s.roleplayCoins);
  const showToast = useGameStore((s) => s.showToast);

  const setOpen = useGameStore((s) => s.setCharacterCreatorOpen);
  const updateCharacter = useGameStore((s) => s.updateCharacter);
  const setLoadoutSlot = useGameStore((s) => s.setLoadoutSlot);
  const setMode = useGameStore((s) => s.setMode);
  const setCameraPerspective = useGameStore((s) => s.setCameraPerspective);

  const creative = useLifeStore((s) => s.creative);
  const ownedIds = useWardrobeStore((s) => s.ownedIds);
  const savedPresets = useWardrobeStore((s) => s.savedPresets);
  const isOwned = useWardrobeStore((s) => s.isOwned);
  const buyItem = useWardrobeStore((s) => s.buyItem);
  const savePreset = useWardrobeStore((s) => s.savePreset);
  const deletePreset = useWardrobeStore((s) => s.deletePreset);
  void ownedIds;

  const [tab, setTab] = useState<StudioTab>('face');
  const [closeUp, setCloseUp] = useState(false);
  const [studioPose, setStudioPose] = useState<StudioPoseId>('idle');
  const [tryOn, setTryOn] = useState<TryOnItem | null>(null);
  const [presetName, setPresetName] = useState('');
  const previewContainerRef = useRef<HTMLDivElement>(null);

  const handleTabChange = (next: StudioTab) => {
    setTab(next);
    if (next === 'face' || next === 'hair') {
      setCloseUp(true);
    } else {
      setCloseUp(false);
    }
  };

  useEffect(() => {
    if (!open) {
      setTryOn(null);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  if (!open) return null;

  // Build live preview appearance (merges any locked Boutique item currently being "Tried On")
  const previewAppearance: CharacterAppearance = { ...character };
  if (tryOn) {
    if (tryOn.category === 'hair') {
      previewAppearance.animatedModelId = 'custom';
      previewAppearance.hairStyle = tryOn.value as CharacterAppearance['hairStyle'];
    } else if (tryOn.category === 'outfit') {
      previewAppearance.animatedModelId = 'custom';
      previewAppearance.outfitStyle = tryOn.value as CharacterAppearance['outfitStyle'];
    } else if (tryOn.category === 'accessory') {
      previewAppearance.accessory = tryOn.value as CharacterAppearance['accessory'];
    } else if (tryOn.category === 'back') {
      previewAppearance.backItem = tryOn.value as CharacterAppearance['backItem'];
    } else if (tryOn.category === 'costume') {
      previewAppearance.animatedModelId = tryOn.value;
    }
  }

  const isPackCharacter = Boolean(
    previewAppearance.animatedModelId &&
      previewAppearance.animatedModelId !== 'custom' &&
      !isModularRigModelId(previewAppearance.animatedModelId)
  );

  const selectWardrobeItem = (category: WardrobeCategory, value: string) => {
    const owned = isOwned(category, value);
    if (owned) {
      setTryOn(null);
      if (category === 'hair') updateCharacter({ animatedModelId: 'custom', hairStyle: value as CharacterAppearance['hairStyle'] });
      else if (category === 'outfit') updateCharacter({ animatedModelId: 'custom', outfitStyle: value as CharacterAppearance['outfitStyle'] });
      else if (category === 'accessory') updateCharacter({ accessory: value as CharacterAppearance['accessory'] });
      else if (category === 'back') updateCharacter({ backItem: value as CharacterAppearance['backItem'] });
      else if (category === 'costume') updateCharacter({ animatedModelId: value });
    } else {
      const def = WARDROBE_BY_ID[wardrobeKey(category, value)];
      if (def) {
        setTryOn({
          category,
          value,
          label: def.label,
          price: def.price,
          icon: def.icon,
        });
      }
    }
  };

  const handleBuyTryOn = () => {
    if (!tryOn) return;
    const res = buyItem(tryOn.category, tryOn.value);
    if (!res.ok) {
      showToast(res.message);
      return;
    }
    // Equip immediately after purchase!
    const { category, value } = tryOn;
    setTryOn(null);
    if (category === 'hair') updateCharacter({ animatedModelId: 'custom', hairStyle: value as CharacterAppearance['hairStyle'] });
    else if (category === 'outfit') updateCharacter({ animatedModelId: 'custom', outfitStyle: value as CharacterAppearance['outfitStyle'] });
    else if (category === 'accessory') updateCharacter({ accessory: value as CharacterAppearance['accessory'] });
    else if (category === 'back') updateCharacter({ backItem: value as CharacterAppearance['backItem'] });
    else if (category === 'costume') updateCharacter({ animatedModelId: value });
  };

  const handleRandomize = () => {
    setTryOn(null);
    const pick = <T,>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)];
    const ownedPackModels = ANIMATED_CHARACTER_OPTIONS.filter(
      (opt) => opt.id !== 'custom' && opt.id !== 'Pug' && isOwned('costume', opt.id)
    );
    const ownedHairs = HAIR_STYLES.filter((h) => isOwned('hair', h.id));
    const ownedOutfits = OUTFIT_STYLES.filter((o) => isOwned('outfit', o.id));
    const ownedAcc = ACCESSORIES.filter((a) => isOwned('accessory', a.id));
    const ownedBack = BACK_ITEMS.filter((b) => isOwned('back', b.id));
    // Cozy Stylized is the default; only re-roll among Classic Blocky Costumes if one is worn
    const nextModelId =
      character.animatedModelId === 'custom' || ownedPackModels.length === 0
        ? 'custom'
        : pick(ownedPackModels).id;
    updateCharacter({
      animatedModelId: nextModelId,
      skinTone: pick(SKIN_TONES).hex,
      eyeColor: pick(EYE_COLORS).hex,
      eyeStyle: pick(EYE_STYLES).id,
      browStyle: pick(BROW_STYLES).id,
      mouthStyle: pick(MOUTH_STYLES).id,
      hasBlush: Math.random() > 0.25,
      hasFreckles: Math.random() > 0.65,
      hasLashes: Math.random() > 0.45,
      cheekDecal: pick(CHEEK_DECALS).id,
      lipColor: pick(LIP_COLORS).hex,
      hairStyle: pick(ownedHairs).id,
      hairColor: pick(HAIR_COLORS).hex,
      outfitStyle: pick(ownedOutfits).id,
      fabricPattern: pick(FABRIC_PATTERNS).id,
      layerItem: pick(LAYER_ITEMS).id,
      topColor: pick(OUTFIT_COLORS),
      bottomColor: pick(OUTFIT_COLORS),
      shoeColor: pick(OUTFIT_COLORS),
      accessory: pick(ownedAcc).id,
      backItem: pick(ownedBack).id,
    });
  };

  const handleDoneAndPlay = () => {
    setTryOn(null);
    setOpen(false);
    setCameraPerspective('third');
    setMode('builder');
  };

  const renderWardrobePill = (
    category: WardrobeCategory,
    value: string,
    label: string,
    isCurrent: boolean
  ) => {
    const owned = isOwned(category, value);
    const def = WARDROBE_BY_ID[wardrobeKey(category, value)];
    const isTrying = tryOn?.category === category && tryOn.value === value;
    return (
      <button
        key={value}
        onClick={() => selectWardrobeItem(category, value)}
        title={def?.tagline}
        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer transition border ${
          isTrying
            ? 'bg-amber-400 border-amber-500 text-[#3c2f2f] shadow-sm'
            : isCurrent
            ? 'bg-[#8a5a83] border-[#71456b] text-white shadow-sm'
            : owned
            ? 'bg-[#f4ebf3] border-[#e6d6e4] text-[#5c4838] hover:bg-[#ead9e8]'
            : 'bg-white border-[#e5d5c0] text-[#6e5645] hover:border-amber-400'
        }`}
      >
        <span>{label}</span>
        {!owned && def && def.price > 0 && (
          <span className="flex items-center gap-0.5 text-[10px] font-black px-1.5 py-px rounded-full bg-amber-100 text-amber-900">
            <Lock className="w-2.5 h-2.5" />
            {def.price}⭐
          </span>
        )}
      </button>
    );
  };

  const activeLoadout = resolveModularLoadout(character);

  const renderSlotPicker = (
    title: string,
    slot: ModularSlotKey,
    items: { id: string; label: string }[],
    showColors = true
  ) => {
    const equipped = activeLoadout[slot];
    return (
      <div className="space-y-2">
        <div className="text-xs font-extrabold text-[#5c4838] uppercase tracking-wide">{title}</div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
          {items.map((item) => {
            const active = equipped.itemId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setLoadoutSlot(slot, { itemId: item.id })}
                className={`px-2.5 py-2 rounded-xl text-xs font-bold border text-left transition cursor-pointer ${
                  active
                    ? 'bg-[#8a5a83] border-[#6f4469] text-white shadow-xs'
                    : 'bg-white border-[#e5d5c0] text-[#4a3728] hover:border-[#b99c7a]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
        {showColors && equipped.itemId !== 'none' && (
          <div className="pt-1">
            <div className="text-[11px] font-bold text-[#7a6352] mb-1">Color Tint</div>
            <div className="flex flex-wrap gap-1.5">
              {OUTFIT_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  title={hex}
                  onClick={() => setLoadoutSlot(slot, { color: hex })}
                  className={`w-6 h-6 rounded-full border-2 cursor-pointer transition ${
                    equipped.color === hex ? 'border-[#3c2f2f] scale-110' : 'border-white shadow-xs'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  const tabs: { id: StudioTab; label: string }[] = [
    { id: 'hair', label: '💇 Hair' },
    { id: 'tops', label: '👕 Tops' },
    { id: 'outerwear', label: '🧥 Outerwear' },
    { id: 'bottoms', label: '👖 Bottoms' },
    { id: 'shoes', label: '👟 Shoes' },
    { id: 'accessories', label: '👑 Accessories' },
    { id: 'face', label: '😊 Face' },
    { id: 'saved', label: `💾 Looks (${savedPresets.length})` },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
    >
      <div className="hb-pop bg-[#fffaf2] border-2 border-[#e5d5c0] rounded-3xl shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#e9dcc9] bg-[#f8efe2]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-[#8a5a83] text-white flex items-center justify-center shadow-xs">
              <User className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display font-bold text-lg text-[#3c2f2f]">
                Character Studio &amp; Thread &amp; Timber Boutique
              </h2>
              <p className="text-xs font-semibold text-[#7a6352]">
                Customize your look, Try On boutique outfits live in 3D, and save your favorite presets!
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 bg-amber-100 border border-amber-300 rounded-xl px-2.5 py-1 text-xs font-extrabold text-amber-900">
              <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
              <span>{creative ? '∞' : coins}</span>
            </div>
            <button
              onClick={() => setOpen(false)}
              className="p-2 rounded-xl hover:bg-[#e8d8c3] text-[#5c4838] cursor-pointer"
              title="Close (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body: Live 3D Turntable (Left) + 5-Tab Boutique Studio (Right) */}
        <div className="grid grid-cols-1 md:grid-cols-12 flex-1 min-h-0 overflow-hidden">
          {/* Left: 3D Dressing Room Turntable */}
          <div
            ref={previewContainerRef}
            className="md:col-span-5 bg-gradient-to-b from-[#dbeefa] to-[#f4eadc] relative min-h-[360px] h-full border-b md:border-b-0 md:border-r border-[#e9dcc9]"
          >
            {/* Top-left Camera Focus & Randomize controls */}
            <div className="absolute top-3 left-3 z-10 flex items-center gap-1.5">
              <button
                onClick={() => setCloseUp((c) => !c)}
                className="bg-[#fffaf2]/90 hover:bg-white border border-[#e5d5c0] text-[#3c2f2f] text-[11px] font-extrabold px-2.5 py-1 rounded-xl shadow-xs cursor-pointer transition"
              >
                {closeUp ? '🧍 Full Body' : '😊 Face Close-Up'}
              </button>
              <button
                onClick={handleRandomize}
                className="flex items-center gap-1 bg-[#fffaf2]/90 hover:bg-white border border-[#e5d5c0] text-[#3c2f2f] text-[11px] font-extrabold px-2.5 py-1 rounded-xl shadow-xs cursor-pointer transition"
                title="Randomize from your owned wardrobe"
              >
                <Shuffle className="w-3 h-3" />
                <span>Random</span>
              </button>
            </div>

            <Canvas
              className="w-full h-full block"
              style={{ width: '100%', height: '100%' }}
              shadows
              camera={{ position: [0, 3.1, 6.8], fov: 40 }}
            >
              <PreviewCameraZoom closeUp={closeUp} containerRef={previewContainerRef} />
              <ambientLight intensity={0.78} color="#fff7eb" />
              <directionalLight position={[5, 8, 6]} intensity={1.25} castShadow />
              <group position={[0, -0.35, 0]}>
                {previewAppearance.animatedModelId &&
                previewAppearance.animatedModelId !== 'custom' &&
                !isModularRigModelId(previewAppearance.animatedModelId) ? (
                  <AnimatedPackAvatar
                    modelId={previewAppearance.animatedModelId}
                    targetHeightFt={previewAppearance.animatedModelId === 'Pug' ? 2.8 : 4.6}
                    appearance={previewAppearance}
                    forcedClip="Idle"
                    previewSpin={!closeUp}
                  />
                ) : (
                  <CozyAvatar
                    appearance={previewAppearance}
                    activeTool={activeTool}
                    paintColor={paintColor}
                    previewSpin={!closeUp && studioPose === 'idle'}
                    studioPose={closeUp ? 'idle' : studioPose}
                  />
                )}
                {/* Cozy Runway Dressing-Room Pedestal with Soft Gold Rim */}
                <mesh position={[0, -0.18, 0]} receiveShadow>
                  <cylinderGeometry args={[1.65, 1.85, 0.32, 28]} />
                  <meshStandardMaterial color="#d9b487" roughness={0.72} />
                </mesh>
                <mesh position={[0, -0.02, 0]} rotation={[Math.PI / 2, 0, 0]}>
                  <torusGeometry args={[1.66, 0.045, 10, 32]} />
                  <meshStandardMaterial color="#f0c048" metalness={0.75} roughness={0.25} />
                </mesh>
              </group>
              <OrbitControls
                enableZoom={false}
                enablePan={false}
                target={[0, closeUp ? 3.3 : 2.0, 0]}
              />
            </Canvas>

            {/* Dress-to-Impress Live Runway Pose Bar */}
            {!tryOn && !isPackCharacter && !closeUp && (
              <div className="absolute bottom-11 left-2 right-2 z-10 flex flex-wrap justify-center gap-1">
                {STUDIO_POSES.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => setStudioPose(p.id)}
                    className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold cursor-pointer transition border ${
                      studioPose === p.id
                        ? 'bg-[#8a5a83] border-[#71456b] text-white shadow-xs'
                        : 'bg-[#fffaf2]/90 border-[#e5d5c0] text-[#4a3728] hover:bg-white'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            )}

            {/* Live "Try On" Boutique Purchase Banner */}
            {tryOn ? (
              <div className="absolute bottom-3 left-3 right-3 bg-[#fffaf2]/96 border-2 border-amber-400 rounded-2xl p-2.5 shadow-xl flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] font-black uppercase text-amber-700">
                    🛍️ Trying On Boutique Item
                  </div>
                  <div className="text-xs font-black text-[#3c2f2f] truncate">
                    {tryOn.icon} {tryOn.label}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => setTryOn(null)}
                    className="px-2 py-1.5 rounded-xl bg-[#f2e8da] hover:bg-[#e5d4be] text-[#5c4838] text-[11px] font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleBuyTryOn}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#c8714e] hover:bg-[#b55f3d] text-white text-[11px] font-extrabold shadow-xs cursor-pointer"
                  >
                    <ShoppingBag className="w-3.5 h-3.5" />
                    <span>Buy {tryOn.price} ⭐</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 bg-[#3c2f2f]/80 text-[#fff8ee] text-[11px] font-bold px-3 py-1 rounded-full whitespace-nowrap">
                Drag to rotate • {character.name || 'Architect'}
              </div>
            )}
          </div>

          {/* Right: 5-Tab Customization & Boutique Panel */}
          <div className="md:col-span-7 flex flex-col min-h-0 overflow-hidden">
            {/* Studio Tabs */}
            <div className="flex flex-wrap gap-1 px-4 pt-3 pb-2 border-b border-[#efe3d2] bg-[#fdf7ee]">
              {tabs.map((t) => (
                <button
                  key={t.id}
                  onClick={() => handleTabChange(t.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer transition ${
                    tab === t.id
                      ? 'bg-[#8a5a83] text-white shadow-xs'
                      : 'bg-[#f2e8da] text-[#5c4838] hover:bg-[#e5d4be]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="p-5 overflow-y-auto flex-1 space-y-4">
              {/* MODULAR SOCKET TABS: TOPS, OUTERWEAR, BOTTOMS, SHOES */}
              {tab === 'tops' && renderSlotPicker('Inner Top (TORSO_INNER)', 'top', MODULAR_TOPS, true)}
              {tab === 'outerwear' && (
                <div className="space-y-4">
                  {renderSlotPicker('Outerwear Layer (TORSO_OUTER)', 'outer', MODULAR_OUTERWEAR, true)}
                  {renderSlotPicker('Hip Belt & Pouches (HIP_BELT)', 'belt', MODULAR_BELTS, true)}
                </div>
              )}
              {tab === 'bottoms' && renderSlotPicker('Bottoms (BOTTOM)', 'bottom', MODULAR_BOTTOMS, true)}
              {tab === 'shoes' && renderSlotPicker('Footwear (SHOES)', 'shoes', MODULAR_SHOES, true)}
              {tab === 'accessories' && (
                <div className="space-y-4">
                  {renderSlotPicker('Head Top (HEAD_TOP)', 'headTop', MODULAR_HEAD_TOPS, true)}
                  {renderSlotPicker('Face (FACE)', 'face', MODULAR_FACE_ITEMS, true)}
                  {renderSlotPicker('Neck (NECK)', 'neck', MODULAR_NECK_ITEMS, true)}
                  {renderSlotPicker('Back (BACK)', 'back', BACK_ITEMS.map((b) => ({ id: b.id, label: b.label })), true)}
                </div>
              )}

              {/* TAB 1: FACE */}
              {tab === 'face' && (
                <>
                  <div>
                    <label className="text-xs font-extrabold text-[#5c4838] uppercase tracking-wide">
                      Character Name
                    </label>
                    <input
                      type="text"
                      value={character.name}
                      maxLength={20}
                      onChange={(e) => updateCharacter({ name: e.target.value })}
                      placeholder="Enter your name..."
                      className="mt-1 w-full bg-white border border-[#e5d5c0] rounded-xl px-3 py-1.5 text-sm font-bold text-[#3c2f2f] focus:outline-none focus:border-[#8a5a83]"
                    />
                  </div>

                  <div>
                    <div className="text-xs font-extrabold text-[#5c4838] uppercase tracking-wide mb-1.5">
                      Skin Tone
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {SKIN_TONES.map((st) => (
                        <button
                          key={st.hex}
                          title={st.name}
                          onClick={() => updateCharacter({ skinTone: st.hex })}
                          className={`w-7 h-7 rounded-full border-2 cursor-pointer transition ${
                            character.skinTone === st.hex
                              ? 'border-[#3c2f2f] scale-115 shadow-md'
                              : 'border-white hover:scale-110'
                          }`}
                          style={{ backgroundColor: st.hex }}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="space-y-3">
                    {isPackCharacter && (
                      <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-3 py-2 text-xs font-bold">
                        <span>Pick a Cozy Stylized outfit to customize your face.</span>
                        <button
                          onClick={() => updateCharacter({ animatedModelId: 'custom' })}
                          className="px-2.5 py-1 rounded-lg bg-[#8a5a83] hover:bg-[#71456b] text-white text-[11px] font-extrabold cursor-pointer transition"
                        >
                          Switch to Cozy Stylized
                        </button>
                      </div>
                    )}

                    <div
                      aria-disabled={isPackCharacter}
                      className={isPackCharacter ? 'opacity-45 pointer-events-none select-none space-y-3' : 'space-y-3'}
                    >
                      <div>
                        <div className="text-xs font-extrabold text-[#5c4838] uppercase tracking-wide mb-1.5">
                          Eye Color &amp; Details
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {EYE_COLORS.map((ec) => (
                            <button
                              key={ec.hex}
                              disabled={isPackCharacter}
                              title={ec.name}
                              onClick={() => updateCharacter({ animatedModelId: 'custom', eyeColor: ec.hex })}
                              className={`w-6 h-6 rounded-full border-2 cursor-pointer transition ${
                                (character.eyeColor ?? '#3b2c22') === ec.hex
                                  ? 'border-[#3c2f2f] scale-115 shadow-md'
                                  : 'border-white hover:scale-110'
                              }`}
                              style={{ backgroundColor: ec.hex }}
                            />
                          ))}
                          <button
                            disabled={isPackCharacter}
                            onClick={() =>
                              updateCharacter({ animatedModelId: 'custom', hasBlush: !(character.hasBlush ?? true) })
                            }
                            className={`ml-1 px-2.5 py-1 rounded-xl text-[11px] font-extrabold cursor-pointer transition ${
                              character.hasBlush ?? true
                                ? 'bg-rose-100 text-rose-800 border border-rose-300'
                                : 'bg-[#f2e8da] text-[#6e5645]'
                            }`}
                          >
                            😊 Rosy Blush
                          </button>
                          <button
                            disabled={isPackCharacter}
                            onClick={() =>
                              updateCharacter({ animatedModelId: 'custom', hasFreckles: !character.hasFreckles })
                            }
                            className={`px-2.5 py-1 rounded-xl text-[11px] font-extrabold cursor-pointer transition ${
                              character.hasFreckles
                                ? 'bg-amber-100 text-amber-900 border border-amber-300'
                                : 'bg-[#f2e8da] text-[#6e5645]'
                            }`}
                          >
                            ✨ Freckles
                          </button>
                          <button
                            disabled={isPackCharacter}
                            onClick={() =>
                              updateCharacter({ animatedModelId: 'custom', hasLashes: !character.hasLashes })
                            }
                            className={`px-2.5 py-1 rounded-xl text-[11px] font-extrabold cursor-pointer transition ${
                              character.hasLashes
                                ? 'bg-purple-100 text-purple-900 border border-purple-300'
                                : 'bg-[#f2e8da] text-[#6e5645]'
                            }`}
                          >
                            👁️ Soft Lashes
                          </button>
                        </div>
                      </div>

                      {/* Glam Cheek Stickers & Lip Tint */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-white/80 border border-[#efe3d2] rounded-2xl p-3">
                        <div>
                          <div className="text-[11px] font-extrabold text-[#5c4838] mb-1.5">Cheek Stickers</div>
                          <div className="flex flex-wrap gap-1">
                            {CHEEK_DECALS.map((cd) => (
                              <button
                                key={cd.id}
                                disabled={isPackCharacter}
                                onClick={() => updateCharacter({ animatedModelId: 'custom', cheekDecal: cd.id })}
                                className={`px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition ${
                                  (character.cheekDecal ?? 'none') === cd.id
                                    ? 'bg-[#8a5a83] text-white'
                                    : 'bg-[#f4ebf3] text-[#5c4838] hover:bg-[#ead9e8]'
                                }`}
                              >
                                {cd.label}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] font-extrabold text-[#5c4838] mb-1.5">Lip Tint</div>
                          <div className="flex flex-wrap gap-1.5 items-center">
                            {LIP_COLORS.map((lc) => (
                              <button
                                key={lc.hex}
                                disabled={isPackCharacter}
                                title={lc.name}
                                onClick={() => updateCharacter({ animatedModelId: 'custom', lipColor: lc.hex })}
                                className={`w-6 h-6 rounded-full border-2 cursor-pointer transition ${
                                  (character.lipColor ?? '#6e4234') === lc.hex
                                    ? 'border-[#3c2f2f] scale-115 shadow-sm'
                                    : 'border-white hover:scale-110'
                                }`}
                                style={{ backgroundColor: lc.hex }}
                              />
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* 2D Layered Face Expressions (Eyes, Brows, Mouth — live on Cozy Stylized avatar) */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-white/80 border border-[#efe3d2] rounded-2xl p-3">
                        <div>
                          <div className="text-[11px] font-extrabold text-[#5c4838] mb-1.5">Eye Style</div>
                          <div className="flex flex-wrap gap-1">
                            {EYE_STYLES.map((es) => (
                              <button
                                key={es.id}
                                disabled={isPackCharacter}
                                onClick={() => updateCharacter({ animatedModelId: 'custom', eyeStyle: es.id })}
                                className={`px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition ${
                                  (character.eyeStyle ?? 'cozy_round') === es.id
                                    ? 'bg-[#8a5a83] text-white'
                                    : 'bg-[#f4ebf3] text-[#5c4838] hover:bg-[#ead9e8]'
                                }`}
                              >
                                {es.label}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] font-extrabold text-[#5c4838] mb-1.5">Eyebrows</div>
                          <div className="flex flex-wrap gap-1">
                            {BROW_STYLES.map((bs) => (
                              <button
                                key={bs.id}
                                disabled={isPackCharacter}
                                onClick={() => updateCharacter({ animatedModelId: 'custom', browStyle: bs.id })}
                                className={`px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition ${
                                  (character.browStyle ?? 'soft_arc') === bs.id
                                    ? 'bg-[#8a5a83] text-white'
                                    : 'bg-[#f4ebf3] text-[#5c4838] hover:bg-[#ead9e8]'
                                }`}
                              >
                                {bs.label}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] font-extrabold text-[#5c4838] mb-1.5">Expression</div>
                          <div className="flex flex-wrap gap-1">
                            {MOUTH_STYLES.map((ms) => (
                              <button
                                key={ms.id}
                                disabled={isPackCharacter}
                                onClick={() => updateCharacter({ animatedModelId: 'custom', mouthStyle: ms.id })}
                                className={`px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition ${
                                  (character.mouthStyle ?? 'warm_smile') === ms.id
                                    ? 'bg-[#8a5a83] text-white'
                                    : 'bg-[#f4ebf3] text-[#5c4838] hover:bg-[#ead9e8]'
                                }`}
                              >
                                {ms.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </>
              )}

              {/* TAB 2: HAIR */}
              {tab === 'hair' && (
                <>
                  <div>
                    <div className="text-xs font-extrabold text-[#5c4838] uppercase tracking-wide mb-1.5">
                      Hair Color
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {HAIR_COLORS.map((hc) => (
                        <button
                          key={hc.hex}
                          title={hc.name}
                          onClick={() => updateCharacter({ hairColor: hc.hex })}
                          className={`w-7 h-7 rounded-full border-2 cursor-pointer transition ${
                            character.hairColor === hc.hex
                              ? 'border-[#3c2f2f] scale-115 shadow-md'
                              : 'border-white hover:scale-110'
                          }`}
                          style={{ backgroundColor: hc.hex }}
                        />
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs font-extrabold text-[#5c4838] uppercase tracking-wide mb-1.5">
                      Cozy Stylized Hairstyles (Full Custom 3D)
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {HAIR_STYLES.map((hs) =>
                        renderWardrobePill(
                          'hair',
                          hs.id,
                          hs.label,
                          character.animatedModelId === 'custom' && character.hairStyle === hs.id
                        )
                      )}
                    </div>
                  </div>
                </>
              )}

              {/* TAB 3: OUTFITS & COSTUMES */}
              {tab === 'outfits' && (
                <>
                  <div>
                    <div className="text-xs font-extrabold text-[#5c4838] uppercase tracking-wide mb-1.5">
                      Cozy Stylized Outfits (Full Custom Face, Hair &amp; Colors)
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {OUTFIT_STYLES.map((os) =>
                        renderWardrobePill(
                          'outfit',
                          os.id,
                          os.label,
                          character.animatedModelId === 'custom' && character.outfitStyle === os.id
                        )
                      )}
                    </div>
                  </div>

                  {/* Dress-to-Impress Fashion Layering & Fabric Prints */}
                  <div className="space-y-2.5">
                    {isPackCharacter && (
                      <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-3 py-2 text-xs font-bold">
                        <span>Pick a Cozy Stylized outfit to customize Fashion Layers &amp; Fabric Patterns.</span>
                        <button
                          onClick={() => updateCharacter({ animatedModelId: 'custom' })}
                          className="px-2.5 py-1 rounded-lg bg-[#8a5a83] hover:bg-[#71456b] text-white text-[11px] font-extrabold cursor-pointer transition"
                        >
                          Switch to Cozy Stylized
                        </button>
                      </div>
                    )}

                    <div
                      aria-disabled={isPackCharacter}
                      className={`grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-white/80 border border-[#efe3d2] rounded-2xl p-3 ${
                        isPackCharacter ? 'opacity-45 pointer-events-none select-none' : ''
                      }`}
                    >
                      <div>
                        <div className="text-[11px] font-extrabold text-[#5c4838] mb-1.5">
                          Fashion Layer (Stacks Over Any Outfit!)
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {LAYER_ITEMS.map((li) => (
                            <button
                              key={li.id}
                              disabled={isPackCharacter}
                              onClick={() => updateCharacter({ animatedModelId: 'custom', layerItem: li.id })}
                              className={`px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition ${
                                (character.layerItem ?? 'none') === li.id
                                  ? 'bg-[#8a5a83] text-white'
                                  : 'bg-[#f4ebf3] text-[#5c4838] hover:bg-[#ead9e8]'
                              }`}
                            >
                              {li.label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] font-extrabold text-[#5c4838] mb-1.5">Fabric Pattern</div>
                        <div className="flex flex-wrap gap-1">
                          {FABRIC_PATTERNS.map((fp) => (
                            <button
                              key={fp.id}
                              disabled={isPackCharacter}
                              onClick={() => updateCharacter({ animatedModelId: 'custom', fabricPattern: fp.id })}
                              className={`px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition ${
                                (character.fabricPattern ?? 'solid') === fp.id
                                  ? 'bg-[#8a5a83] text-white'
                                  : 'bg-[#f4ebf3] text-[#5c4838] hover:bg-[#ead9e8]'
                              }`}
                            >
                              {fp.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>

                  <label className="inline-flex items-center gap-2 bg-[#f8f1e6] border border-[#e5d5c0] px-3 py-2 rounded-xl cursor-pointer">
                    <input
                      type="checkbox"
                      checked={character.hasToolbelt}
                      onChange={(e) => updateCharacter({ hasToolbelt: e.target.checked })}
                      className="accent-[#c8714e] w-4 h-4"
                    />
                    <span className="text-xs font-extrabold text-[#4a3728]">
                      Wear Carpenter&apos;s Leather Toolbelt
                    </span>
                  </label>

                  <details
                    className="pt-2 border-t border-[#efe3d2] group"
                    open={character.animatedModelId !== 'custom' && !isModularRigModelId(character.animatedModelId)}
                  >
                    <summary className="cursor-pointer select-none text-[11px] font-extrabold text-[#7a6352] uppercase tracking-wide mb-1.5">
                      Classic Blocky Costumes (optional)
                    </summary>
                    <p className="text-[10.5px] font-semibold text-[#8a7362] mb-1.5">
                      Older rigged pack models. Face, fashion layers and patterns only work on Cozy Stylized.
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {ANIMATED_CHARACTER_OPTIONS.filter((opt) => opt.id !== 'custom').map((opt) =>
                        renderWardrobePill(
                          'costume',
                          opt.id,
                          opt.label,
                          character.animatedModelId === opt.id
                        )
                      )}
                    </div>
                  </details>
                </>
              )}

              {/* TAB 4: ACCESSORIES & BACK */}
              {tab === 'accessories' && (
                <>
                  <div>
                    <div className="text-xs font-extrabold text-[#5c4838] uppercase tracking-wide mb-1.5">
                      Headwear, Glasses &amp; Crowns
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {ACCESSORIES.map((acc) =>
                        renderWardrobePill(
                          'accessory',
                          acc.id,
                          acc.label,
                          character.accessory === acc.id
                        )
                      )}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs font-extrabold text-[#5c4838] uppercase tracking-wide mb-1.5">
                      Backpacks, Tool Packs &amp; Wings
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {BACK_ITEMS.map((bi) =>
                        renderWardrobePill(
                          'back',
                          bi.id,
                          bi.label,
                          (character.backItem ?? 'none') === bi.id
                        )
                      )}
                    </div>
                  </div>

                  <div className="text-[11px] font-semibold text-[#5c4838] bg-[#eef5ee] border border-[#d4e5d4] rounded-xl px-3 py-2">
                    👑 <strong>Bonus Unlock:</strong> Claiming the <strong>Maple Creek Grand Charter</strong>{' '}
                    automatically unlocks the <strong>Golden Mayor Crown</strong> for free!
                  </div>
                </>
              )}

              {/* TAB 5: COLORS (Unified Palette Studio) */}
              {tab === 'colors' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="bg-white border border-[#efe3d2] rounded-2xl p-3">
                    <div className="text-[11px] font-extrabold text-[#5c4838] mb-2">Skin Tone</div>
                    <div className="flex flex-wrap gap-1.5">
                      {SKIN_TONES.map((st) => (
                        <button
                          key={st.hex}
                          title={st.name}
                          onClick={() => updateCharacter({ skinTone: st.hex })}
                          className={`w-6 h-6 rounded-full border-2 cursor-pointer transition ${
                            character.skinTone === st.hex
                              ? 'border-[#3c2f2f] scale-115 shadow-sm'
                              : 'border-white hover:scale-110'
                          }`}
                          style={{ backgroundColor: st.hex }}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="bg-white border border-[#efe3d2] rounded-2xl p-3">
                    <div className="text-[11px] font-extrabold text-[#5c4838] mb-2">Hair Color</div>
                    <div className="flex flex-wrap gap-1.5">
                      {HAIR_COLORS.map((hc) => (
                        <button
                          key={hc.hex}
                          title={hc.name}
                          onClick={() => updateCharacter({ hairColor: hc.hex })}
                          className={`w-6 h-6 rounded-full border-2 cursor-pointer transition ${
                            character.hairColor === hc.hex
                              ? 'border-[#3c2f2f] scale-115 shadow-sm'
                              : 'border-white hover:scale-110'
                          }`}
                          style={{ backgroundColor: hc.hex }}
                        />
                      ))}
                    </div>
                  </div>

                  {(
                    [
                      ['Top / Jacket Color', 'topColor'],
                      ['Bottom / Pants Color', 'bottomColor'],
                      ['Shoes / Trim Color', 'shoeColor'],
                    ] as const
                  ).map(([label, field]) => (
                    <div key={field} className="bg-white border border-[#efe3d2] rounded-2xl p-3">
                      <div className="text-[11px] font-extrabold text-[#5c4838] mb-2">{label}</div>
                      <div className="flex flex-wrap gap-1.5">
                        {OUTFIT_COLORS.map((hex) => (
                          <button
                            key={hex}
                            onClick={() => updateCharacter({ [field]: hex })}
                            className={`w-6 h-6 rounded-full border-2 cursor-pointer transition ${
                              character[field] === hex
                                ? 'border-[#3c2f2f] scale-115 shadow-sm'
                                : 'border-white hover:scale-110'
                            }`}
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* TAB 5: SAVED LOOKS / CLOSET PRESETS */}
              {tab === 'saved' && (
                <div className="space-y-3">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={presetName}
                      maxLength={22}
                      onChange={(e) => setPresetName(e.target.value)}
                      placeholder="Name this outfit (e.g. Rainy Day, Gala)..."
                      className="flex-1 bg-white border border-[#e5d5c0] rounded-xl px-3 py-1.5 text-xs font-bold text-[#3c2f2f] focus:outline-none focus:border-[#8a5a83]"
                    />
                    <button
                      onClick={() => {
                        const res = savePreset(presetName, character);
                        showToast(res.message);
                        if (res.ok) setPresetName('');
                      }}
                      className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#5c7c66] hover:bg-[#4a6753] text-white text-xs font-extrabold cursor-pointer transition"
                    >
                      <Bookmark className="w-3.5 h-3.5" />
                      <span>Save Look</span>
                    </button>
                  </div>

                  {savedPresets.length === 0 ? (
                    <div className="text-center py-6 bg-[#f8f1e6] border border-dashed border-[#dfd0bc] rounded-2xl text-xs font-semibold text-[#7c6655]">
                      No saved outfits yet! Style your character and click <strong>Save Look</strong> to swap outfits in 1 click from any closet or vanity in your house.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {savedPresets.map((preset) => (
                        <div
                          key={preset.id}
                          className="flex items-center justify-between gap-2 bg-white border border-[#e8d9c5] rounded-2xl p-3"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-black text-[#3c2f2f] truncate">
                              👗 {preset.name}
                            </div>
                            <div className="text-[10.5px] font-semibold text-[#7c6655] truncate">
                              {preset.appearance.animatedModelId === 'custom'
                                ? `${preset.appearance.outfitStyle} · ${preset.appearance.hairStyle}`
                                : preset.appearance.animatedModelId}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              onClick={() => {
                                setTryOn(null);
                                updateCharacter(preset.appearance);
                                showToast(`👗 Switched to "${preset.name}"!`);
                              }}
                              className="px-2.5 py-1 rounded-xl bg-[#8a5a83] hover:bg-[#71456b] text-white text-[11px] font-extrabold cursor-pointer"
                            >
                              Wear
                            </button>
                            <button
                              onClick={() => deletePreset(preset.id)}
                              className="p-1.5 rounded-xl bg-[#f2e8da] hover:bg-rose-100 text-[#6e5645] hover:text-rose-700 cursor-pointer"
                              title="Delete preset"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Footer Action Bar */}
            <div className="px-5 py-3 border-t border-[#e9dcc9] bg-[#fdf7ee] flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[#7c6655]">
                💡 Tip: Click any Wardrobe, Dresser, or Gilded Vanity in your home to open your closet!
              </span>
              <button
                onClick={handleDoneAndPlay}
                className="flex items-center gap-1.5 px-4 py-2 rounded-2xl bg-[#5c7c66] hover:bg-[#4a6753] text-white text-xs font-extrabold shadow-sm cursor-pointer transition shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Done &amp; Play</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
