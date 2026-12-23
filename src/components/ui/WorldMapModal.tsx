import React, { useEffect, useState } from 'react';
import { useHudStore } from '../../store/useHudStore';
import { Compass, Lock, MapPin, Shield, Sparkles, Users, Wrench, X } from 'lucide-react';
import { getGroundHeight, TERRAIN_HALF, TERRAIN_SIZE } from '../../world/terrain';
import {
  BIOME_CATEGORIES,
  BIOME_LIST,
  BIOME_RESOURCES,
  BIOME_RULESETS,
  TRAVERSAL_GEAR,
  VEHICLE_TERRAIN_KITS,
  type BiomeRuleset,
  type TraversalGearId,
  type VehicleKitId,
} from '../../data/biomeRulesets';
import { BIOME_RESIDENTS } from '../../data/biomeResidents';
import { TERRAIN_RULESETS } from '../../data/terrainRulesets';
import { useGameStore } from '../../store/useGameStore';
import { useLifeStore } from '../../store/useLifeStore';
import { useTerrainEditStore } from '../../store/useTerrainEditStore';
import { useBiomeProgressionStore } from '../../store/useBiomeProgressionStore';
import { cameraHandoff } from '../../engine/cameraHandoff';

type AtlasTab = 'map' | 'biomes' | 'gear' | 'residents';

/**
 * Hyrule-Style 3,200 × 3,200 ft World Atlas, Biome Rulesets, Outpost Store & Residents Modal (Shortcut: M).
 * Also renders a compact live Terrain & Traction HUD pill when walking/driving on snow, rain, mud, sand, or rock.
 */
export const WorldMapModal: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<AtlasTab>('map');
  const [playerPos, setPlayerPos] = useState<[number, number]>([0, 12]);

  const mode = useGameStore((s) => s.mode);
  const stars = useGameStore((s) => s.roleplayCoins);
  const creative = useLifeStore((s) => s.creative);
  const stamps = useTerrainEditStore((s) => s.stamps);

  const discoveredBiomes = useBiomeProgressionStore((s) => s.discoveredBiomes);
  const resources = useBiomeProgressionStore((s) => s.resources);
  const unlockedGear = useBiomeProgressionStore((s) => s.unlockedGear);
  const equippedGear = useBiomeProgressionStore((s) => s.equippedGear);
  const unlockedVehicleKits = useBiomeProgressionStore((s) => s.unlockedVehicleKits);
  const equippedVehicleKits = useBiomeProgressionStore((s) => s.equippedVehicleKits);
  const liveStatus = useBiomeProgressionStore((s) => s.liveStatus);

  const discoverBiome = useBiomeProgressionStore((s) => s.discoverBiome);
  const gatherResource = useBiomeProgressionStore((s) => s.gatherResource);
  const sellResource = useBiomeProgressionStore((s) => s.sellResource);
  const buyGear = useBiomeProgressionStore((s) => s.buyGear);
  const equipGear = useBiomeProgressionStore((s) => s.equipGear);
  const buyVehicleKit = useBiomeProgressionStore((s) => s.buyVehicleKit);
  const toggleVehicleKit = useBiomeProgressionStore((s) => s.toggleVehicleKit);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if ((e.key === 'm' || e.key === 'M') && !e.ctrlKey && !e.altKey && !e.metaKey) {
        e.preventDefault();
        setPlayerPos([cameraHandoff.playerPos.x, cameraHandoff.playerPos.z]);
        setOpen((prev) => !prev);
      } else if (e.key === 'Escape' && open) {
        setOpen(false);
      }
    };
    const onToggleEvent = () => {
      setPlayerPos([cameraHandoff.playerPos.x, cameraHandoff.playerPos.z]);
      setOpen((prev) => !prev);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('hb:toggle-world-map', onToggleEvent);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('hb:toggle-world-map', onToggleEvent);
    };
  }, [open]);

  const toPct = (v: number) => `${((v + TERRAIN_HALF) / TERRAIN_SIZE) * 100}%`;
  const farmPlots = stamps.filter((s) => s.kind === 'farm_plot');
  const discoveredCount = BIOME_LIST.filter((b) => creative || discoveredBiomes[b.id]).length;

  const warpToPoint = (x: number, z: number, label: string, biomeId?: BiomeRuleset['id']) => {
    const game = useGameStore.getState();
    const y = getGroundHeight(x, z) + 0.5;
    cameraHandoff.playerPos.set(x, y, z);
    cameraHandoff.hasPlayer = true;
    if (biomeId) discoverBiome(biomeId);
    game.setMode('builder');
    game.requestBuilderWarp([x, y, z], 0, label);
    setOpen(false);
  };

  const hudAll = useHudStore((st) => st.allPanels);
  if (!open && !hudAll) return null; // contextual HUD: M still opens it; the button lives in the radial menu
  if (!open) {
    // Compact live Terrain & Biome Traction Pill (only in Builder/Driving mode when liveStatus exists)
    if (mode !== 'builder' || !liveStatus) return null;
    const showHazard = !!liveStatus.hazardHint;
    if (!showHazard && !liveStatus.isDriving) return null;
    return (
      <div
        data-hud="true"
        className="fixed bottom-24 left-4 z-30 pointer-events-auto max-w-xs"
      >
        <button
          type="button"
          onClick={() => {
            setTab('gear');
            setOpen(true);
          }}
          className={`text-left px-3 py-2 rounded-2xl border shadow-lg backdrop-blur-md transition cursor-pointer ${
            showHazard
              ? 'bg-amber-950/85 border-amber-400/60 text-amber-50 hover:bg-amber-900/90'
              : 'bg-[#fffaf2]/90 border-[#d8c4aa] text-[#3c2f2f] hover:bg-[#fffaf2]'
          }`}
        >
          <div className="flex items-center gap-2 text-xs font-bold">
            <span>{liveStatus.biomeIcon} {liveStatus.biomeName}</span>
            <span className="opacity-60">·</span>
            <span>{liveStatus.terrainIcon} {liveStatus.terrainLabel}</span>
            <span className="ml-auto px-1.5 py-0.5 rounded-full text-[10px] bg-black/15">
              {liveStatus.speedPct}%
            </span>
          </div>
          {liveStatus.hazardHint && (
            <div className="text-[10px] font-semibold text-amber-200 mt-1 leading-snug">
              ⚠️ {liveStatus.hazardHint} (Click for Gear & Vehicle Kits)
            </div>
          )}
        </button>
      </div>
    );
  }

  const gearList = Object.values(TRAVERSAL_GEAR);
  const kitList = Object.values(VEHICLE_TERRAIN_KITS);

  return (
    <div
      data-hud="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
    >
      <div className="bg-[#fffaf2] border-2 border-[#e5d5c0] rounded-3xl shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#e9dcc9] bg-[#f8efe2] gap-3 flex-wrap">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-[#5c7c66] text-white flex items-center justify-center">
              <Compass className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display font-bold text-lg text-[#3c2f2f]">
                Maple Creek World Atlas & Biome Outposts
              </h2>
              <p className="text-xs font-semibold text-[#7a6352]">
                {discoveredCount}/{BIOME_LIST.length} Biomes Discovered · ⭐ {stars} Stars
                {equippedGear ? ` · Equipped: ${TRAVERSAL_GEAR[equippedGear].icon} ${TRAVERSAL_GEAR[equippedGear].name}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {(
              [
                ['map', '🗺️ World Map'],
                ['biomes', '🧭 Biomes & Rules'],
                ['gear', '🛠️ Gear & Vehicle Kits'],
                ['residents', '🦊 Residents (14)'],
              ] as [AtlasTab, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  tab === id
                    ? 'bg-[#5c7c66] text-white shadow-xs'
                    : 'bg-white/80 text-[#5c4838] hover:bg-[#efe3d2] border border-[#e5d5c0]'
                }`}
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="p-2 rounded-xl hover:bg-[#e8d8c3] text-[#5c4838] cursor-pointer ml-1"
              title="Close (Esc / M)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* TAB 1: INTERACTIVE WORLD MAP */}
        {tab === 'map' && (
          <div className="grid grid-cols-1 md:grid-cols-12 flex-1 min-h-0 overflow-hidden">
            <div className="md:col-span-7 p-4 bg-[#e8f0e4] flex items-center justify-center border-b md:border-b-0 md:border-r border-[#e9dcc9]">
              <div className="relative w-full max-w-[460px] aspect-square rounded-3xl overflow-hidden border-2 border-[#c9b79c] shadow-inner bg-gradient-to-b from-[#9fb7c2] via-[#8db580] to-[#98be86]">
                <div
                  className="absolute rounded-full bg-[#3b82a6]/85 border border-sky-200/60"
                  style={{ left: '28%', top: '31%', width: '16%', height: '11%' }}
                  title="Pirate Cove Harbor Basin"
                />
                <div
                  className="absolute h-2 bg-[#4a95b8]/75 rounded-full"
                  style={{ left: '38%', top: '47%', width: '24%' }}
                  title="Maple Creek River"
                />
                <div className="absolute top-2 left-1/2 -translate-x-1/2 text-[10px] font-black tracking-widest text-white/90 bg-slate-700/50 px-2 py-0.5 rounded-full">
                  N · FROSTPINE ALPS (+175 ft)
                </div>

                {farmPlots.map((fp) => (
                  <div
                    key={fp.id}
                    title="Tilled Farm Plot"
                    className="absolute w-3 h-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-900 border border-amber-300 shadow-xs"
                    style={{ left: toPct(fp.x), top: toPct(fp.z) }}
                  />
                ))}

                {BIOME_LIST.map((b) => {
                  const found = creative || !!discoveredBiomes[b.id];
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => warpToPoint(b.center[0], b.center[1], b.name, b.id)}
                      title={`Fast-Travel to ${b.name} (${BIOME_CATEGORIES[b.category].label})`}
                      style={{ left: toPct(b.center[0]), top: toPct(b.center[1]) }}
                      className={`group absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center cursor-pointer transition-transform hover:scale-110 z-10 ${
                        found ? '' : 'opacity-80'
                      }`}
                    >
                      <span
                        className="w-8 h-8 rounded-full flex items-center justify-center text-base shadow-md border-2 border-white"
                        style={{ backgroundColor: found ? b.accentColor : '#64748b' }}
                      >
                        {found ? b.icon : '❓'}
                      </span>
                      <span className="mt-0.5 px-1.5 py-0.5 rounded-md bg-[#fffaf2]/95 text-[10px] font-bold text-[#3c2f2f] shadow-xs whitespace-nowrap border border-[#d8c4aa]">
                        {b.name}
                      </span>
                    </button>
                  );
                })}

                <div
                  style={{ left: toPct(playerPos[0]), top: toPct(playerPos[1]) }}
                  title="Your Current Location"
                  className="absolute -translate-x-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-rose-500 border-2 border-white shadow-lg animate-pulse z-20"
                />
              </div>
            </div>

            <div className="md:col-span-5 p-4 overflow-y-auto space-y-2 bg-[#fffaf2]">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#8c735b] mb-2">
                Explore & Fast-Travel ({BIOME_LIST.length} Biomes)
              </div>
              {BIOME_LIST.map((b) => {
                const found = creative || !!discoveredBiomes[b.id];
                const cat = BIOME_CATEGORIES[b.category];
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => warpToPoint(b.center[0], b.center[1], b.name, b.id)}
                    className="w-full text-left p-3 rounded-2xl border border-[#e9dcc9] bg-white hover:border-[#5c7c66] hover:bg-[#f4f8f4] transition flex items-start gap-3 cursor-pointer"
                  >
                    <span
                      className="w-9 h-9 rounded-xl flex items-center justify-center text-lg shrink-0 text-white shadow-xs"
                      style={{ backgroundColor: b.accentColor }}
                    >
                      {b.icon}
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-sm text-[#3c2f2f] truncate">{b.name}</span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                            found ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {found ? '✓ Outpost Open' : 'Explore to Unlock'}
                        </span>
                      </div>
                      <div className="text-[10px] font-bold text-[#7a6352] mt-0.5">
                        {cat.icon} {cat.label} · {b.store.icon} {b.store.name}
                      </div>
                      <p className="text-[11px] text-[#6d594a] mt-0.5 leading-snug">{b.climateNote}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 2: BIOMES, TERRAIN RULESETS & SPECIALIZED RESOURCES */}
        {tab === 'biomes' && (
          <div className="p-5 overflow-y-auto space-y-5 flex-1">
            {/* Terrain Category Ruleset Legend */}
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#7a6352] mb-2">
                Terrain Category Rulesets (Live Weather & Surface Physics)
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {Object.values(TERRAIN_RULESETS).map((tr) => (
                  <div key={tr.id} className="p-2.5 rounded-2xl bg-white border border-[#e9dcc9] text-xs">
                    <div className="font-bold text-[#3c2f2f] flex items-center gap-1.5">
                      <span>{tr.icon}</span>
                      <span>{tr.label}</span>
                    </div>
                    <div className="text-[10px] text-[#7a6352] mt-1">
                      Foot: <strong>{Math.round(tr.baseWalkSpeedMult * 100)}%</strong> · Car:{' '}
                      <strong>{Math.round(tr.baseVehicleSpeedMult * 100)}%</strong>
                    </div>
                    {tr.recommendedVehicleKit && (
                      <div className="text-[10px] text-[#5c7c66] font-semibold mt-0.5">
                        Kit: {VEHICLE_TERRAIN_KITS[tr.recommendedVehicleKit].icon}{' '}
                        {VEHICLE_TERRAIN_KITS[tr.recommendedVehicleKit].name}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Per-Biome Categories, Outpost Stores & Resources */}
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#7a6352] mb-2">
                Biome Categories, Outpost Buildings & Specialized Resources
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {BIOME_LIST.map((b) => {
                  const found = creative || !!discoveredBiomes[b.id];
                  const cat = BIOME_CATEGORIES[b.category];
                  return (
                    <div key={b.id} className="p-3.5 rounded-2xl bg-white border border-[#e9dcc9] space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="w-9 h-9 rounded-xl flex items-center justify-center text-lg text-white"
                            style={{ backgroundColor: b.accentColor }}
                          >
                            {b.icon}
                          </span>
                          <div>
                            <div className="font-bold text-sm text-[#3c2f2f]">{b.name}</div>
                            <span
                              className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-full text-white"
                              style={{ backgroundColor: cat.badgeColor }}
                            >
                              {cat.icon} {cat.label}
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => warpToPoint(b.center[0], b.center[1], b.name, b.id)}
                          className="px-2.5 py-1 rounded-xl bg-[#f3eadc] hover:bg-[#e5d5c0] text-[11px] font-bold text-[#3c2f2f] flex items-center gap-1 cursor-pointer"
                        >
                          <MapPin className="w-3 h-3" /> Visit
                        </button>
                      </div>

                      <div className="p-2 rounded-xl bg-[#faf4ea] border border-[#eee1ce] text-[11px]">
                        <div className="font-bold text-[#3c2f2f] flex items-center justify-between">
                          <span>
                            {b.store.icon} {b.store.name}
                          </span>
                          <span className={found ? 'text-emerald-700' : 'text-amber-700'}>
                            {found ? '✓ Unlocked' : '🔒 Discover Biome'}
                          </span>
                        </div>
                        <div className="text-[#7a6352] text-[10px] mt-0.5">{b.store.description}</div>
                      </div>

                      <div className="space-y-1.5">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[#8c735b]">
                          Specialized Biome Resources
                        </div>
                        {b.resources.map((resId) => {
                          const res = BIOME_RESOURCES[resId];
                          const qty = resources[resId] ?? 0;
                          return (
                            <div
                              key={resId}
                              className="flex items-center justify-between gap-2 text-xs bg-[#fdfaf5] px-2.5 py-1.5 rounded-xl border border-[#eee4d4]"
                            >
                              <div>
                                <span className="font-bold text-[#3c2f2f]">
                                  {res.icon} {res.name}
                                </span>
                                <span className="ml-2 text-[10px] font-bold text-[#7a6352]">
                                  Owned: {qty} · +{res.sellStars} ⭐
                                </span>
                              </div>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={!found}
                                  onClick={() => gatherResource(resId, 1)}
                                  className="px-2 py-0.5 rounded-lg bg-[#5c7c66] text-white text-[10px] font-bold disabled:opacity-40 cursor-pointer"
                                >
                                  Gather
                                </button>
                                <button
                                  type="button"
                                  disabled={qty < 1}
                                  onClick={() => sellResource(resId, 1)}
                                  className="px-2 py-0.5 rounded-lg bg-amber-500 text-white text-[10px] font-bold disabled:opacity-40 cursor-pointer"
                                >
                                  Sell
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: TRAVERSAL WEAPONS/TOOLS/GADGETS & VEHICLE TERRAIN KITS */}
        {tab === 'gear' && (
          <div className="p-5 overflow-y-auto space-y-6 flex-1">
            {/* Vehicle Weather & Terrain Kits */}
            <div>
              <div className="flex items-center gap-2 mb-2.5">
                <Wrench className="w-4 h-4 text-[#5c7c66]" />
                <h3 className="font-bold text-sm text-[#3c2f2f]">
                  Vehicle Weather & Terrain Kits (Snow, Rain, Mud, Sand & Cliffs)
                </h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {kitList.map((kit) => {
                  const biome = BIOME_RULESETS[kit.unlockBiomeId];
                  const biomeFound = creative || !!discoveredBiomes[kit.unlockBiomeId];
                  const owned = creative || !!unlockedVehicleKits[kit.id];
                  const active = equippedVehicleKits.includes(kit.id);
                  return (
                    <div
                      key={kit.id}
                      className={`p-3.5 rounded-2xl border flex flex-col justify-between gap-2.5 ${
                        active ? 'bg-emerald-50/70 border-emerald-400' : 'bg-white border-[#e9dcc9]'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-sm text-[#3c2f2f]">
                            {kit.icon} {kit.name}
                          </span>
                          {!biomeFound && <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
                        </div>
                        <div className="text-[10px] font-bold text-[#7a6352] mt-0.5">
                          {biome.icon} {kit.storeName}
                        </div>
                        <p className="text-[11px] text-[#5c4838] mt-1.5 leading-snug">{kit.description}</p>
                        <div className="flex flex-wrap gap-1 mt-2">
                          {kit.countersTerrains.map((t) => (
                            <span
                              key={t}
                              className="text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-[#f3eadc] text-[#5c4838]"
                            >
                              {TERRAIN_RULESETS[t].icon} {TERRAIN_RULESETS[t].label}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="pt-1">
                        {owned ? (
                          <button
                            type="button"
                            onClick={() => toggleVehicleKit(kit.id as VehicleKitId)}
                            className={`w-full py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                              active
                                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                : 'bg-[#e8dcc8] text-[#3c2f2f] hover:bg-[#dccab0]'
                            }`}
                          >
                            {active ? '✓ Installed on Vehicles' : 'Install Kit'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={!biomeFound}
                            onClick={() => {
                              const res = buyVehicleKit(kit.id as VehicleKitId);
                              if (!res.ok) useGameStore.getState().showToast(res.message);
                            }}
                            className="w-full py-1.5 rounded-xl text-xs font-bold bg-[#5c7c66] text-white hover:bg-[#4c6955] disabled:bg-slate-200 disabled:text-slate-500 cursor-pointer"
                          >
                            {biomeFound ? `Unlock for ${kit.priceStars} ⭐` : `Discover ${biome.name} First`}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Weapons, Tools & Traversal Gadgets */}
            <div>
              <div className="flex items-center gap-2 mb-2.5">
                <Shield className="w-4 h-4 text-[#c8714e]" />
                <h3 className="font-bold text-sm text-[#3c2f2f]">
                  Exploration Weapons, Tools & Traversal Gadgets
                </h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                {gearList.map((gear) => {
                  const biome = BIOME_RULESETS[gear.unlockBiomeId];
                  const biomeFound = creative || !!discoveredBiomes[gear.unlockBiomeId];
                  const owned = creative || !!unlockedGear[gear.id];
                  const isEquipped = equippedGear === gear.id;
                  return (
                    <div
                      key={gear.id}
                      className={`p-3 rounded-2xl border flex flex-col justify-between gap-2 ${
                        isEquipped ? 'bg-amber-50/80 border-amber-400' : 'bg-white border-[#e9dcc9]'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded-md bg-[#f3eadc] text-[#7a6352]">
                            {gear.kind}
                          </span>
                          <span className="text-[10px] font-bold text-[#7a6352]">{biome.icon}</span>
                        </div>
                        <div className="font-bold text-sm text-[#3c2f2f] mt-1">
                          {gear.icon} {gear.name}
                        </div>
                        <div className="text-[10px] font-bold text-[#5c7c66] mt-0.5">{gear.perkSummary}</div>
                        <p className="text-[11px] text-[#6d594a] mt-1 leading-snug">{gear.description}</p>
                      </div>

                      <div>
                        {owned ? (
                          <button
                            type="button"
                            onClick={() => equipGear(isEquipped ? null : (gear.id as TraversalGearId))}
                            className={`w-full py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                              isEquipped
                                ? 'bg-amber-600 text-white hover:bg-amber-700'
                                : 'bg-[#e8dcc8] text-[#3c2f2f] hover:bg-[#dccab0]'
                            }`}
                          >
                            {isEquipped ? '✓ Equipped (Unequip)' : 'Equip'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={!biomeFound}
                            onClick={() => {
                              const res = buyGear(gear.id as TraversalGearId);
                              if (!res.ok) useGameStore.getState().showToast(res.message);
                            }}
                            className="w-full py-1.5 rounded-xl text-xs font-bold bg-[#c8714e] text-white hover:bg-[#b25f3e] disabled:bg-slate-200 disabled:text-slate-500 cursor-pointer"
                          >
                            {biomeFound ? `Unlock for ${gear.priceStars} ⭐` : `Find ${biome.name}`}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: HUMAN & ANTHROPOMORPHIC ANIMAL-FOLK BIOME RESIDENTS */}
        {tab === 'residents' && (
          <div className="p-5 overflow-y-auto flex-1">
            <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#5c7c66]" />
                <h3 className="font-bold text-sm text-[#3c2f2f]">
                  Biome Residents — Humans & Humanoid Animal-Folk ({BIOME_RESIDENTS.length})
                </h3>
              </div>
              <span className="text-xs font-semibold text-[#7a6352] flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                Visit any resident in 3D and click them to talk & gather their biome’s resource!
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {BIOME_RESIDENTS.map((res) => {
                const biome = BIOME_RULESETS[res.biomeId];
                const fav = BIOME_RESOURCES[res.favoriteResource];
                return (
                  <div
                    key={res.id}
                    className="p-3.5 rounded-2xl bg-white border border-[#e9dcc9] flex items-start justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-[#3c2f2f]">{res.name}</span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            res.speciesType === 'animal_folk'
                              ? 'bg-purple-100 text-purple-800'
                              : 'bg-sky-100 text-sky-800'
                          }`}
                        >
                          {res.speciesBadge}
                        </span>
                        <span className="text-[10px] font-bold text-[#7a6352]">{res.title}</span>
                      </div>
                      <div className="text-[11px] font-bold text-[#5c7c66]">
                        {biome.icon} {biome.name} · Specialty: {fav.icon} {fav.name}
                      </div>
                      <p className="text-[11px] text-[#5c4838] italic">“{res.greeting}”</p>
                      <p className="text-[10px] text-[#7a6352]">💡 {res.biomeTip}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => warpToPoint(res.homePos[0], res.homePos[1], `${res.name} (${biome.name})`, res.biomeId)}
                      className="px-2.5 py-1.5 rounded-xl bg-[#5c7c66] text-white text-[11px] font-bold hover:bg-[#4c6955] shrink-0 cursor-pointer"
                    >
                      Visit
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
