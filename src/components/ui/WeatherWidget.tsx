import React, { useMemo, useState } from 'react';
import { Car, ChevronDown, ChevronUp, Clock, CloudRain, ShieldCheck, TrendingUp, Trophy, Wrench } from 'lucide-react';
import {
  WEATHER_CONFIGS,
  WeatherMode,
  formatCountdown,
} from '../../data/weather';
import { SEASON_CONFIGS, SEASON_ORDER, formatGameTime } from '../../data/seasons';
import { computeEmergentBiomes } from '../../engine/biomeEngine';
import { useWeatherStore } from '../../store/useWeatherStore';
import { useGameStore } from '../../store/useGameStore';
import { useRepairCrewStore, getMinWallCondition } from '../../store/useRepairCrewStore';
import { useEconomyStore } from '../../store/useEconomyStore';
import { useEndGameStore } from '../../store/useEndGameStore';
import { useDealershipStore } from '../../store/useDealershipStore';
import { useClockStore } from '../../store/useClockStore';
import { useTutorialStore } from '../../store/useTutorialStore';

const MODE_BUTTONS: { id: WeatherMode; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'clear', label: '☀️ Clear' },
  { id: 'rain', label: '🌧️ Rain' },
  { id: 'storm', label: '⛈️ Storm' },
];

/**
 * Bottom-right cozy Weather & Forecast widget (Stage 3a).
 * Keeps TopBar untouched while offering live forecast countdown,
 * Auto / Clear / Rain / Storm picker, and Calm Weather toggle.
 */
export const WeatherWidget: React.FC = () => {
  const weather = useWeatherStore((s) => s.weather);
  const mode = useWeatherStore((s) => s.mode);
  const nextWeather = useWeatherStore((s) => s.nextWeather);
  const secondsUntilNext = useWeatherStore((s) => s.secondsUntilNext);
  const calmWeather = useWeatherStore((s) => s.calmWeather);

  const setWeatherMode = useWeatherStore((s) => s.setWeatherMode);
  const toggleCalmWeather = useWeatherStore((s) => s.toggleCalmWeather);
  const wallHealth = useWeatherStore((s) => s.wallHealth);

  const blueprintId = useGameStore((s) => s.blueprint.id);
  const furniture = useGameStore((s) => s.blueprint.furniture);
  const unlockedStreets = useGameStore((s) => s.unlockedStreets);
  const activeJob = useRepairCrewStore((s) => s.activeJob);
  const setRepairModalOpen = useRepairCrewStore((s) => s.setModalOpen);
  const playerShiftIndustryId = useEconomyStore((s) => s.playerShiftIndustryId);
  const shiftSecondsLeft = useEconomyStore((s) => s.shiftSecondsLeft);
  const setEconomyModalOpen = useEconomyStore((s) => s.setModalOpen);
  const charterClaimed = useEndGameStore((s) => s.charterClaimed);
  const setCharterModalOpen = useEndGameStore((s) => s.setModalOpen);
  const setDealershipOpen = useDealershipStore((s) => s.setModalOpen);

  const clockMode = useClockStore((s) => s.clockMode);
  const currentHour = useClockStore((s) => s.currentHour);
  const dayNumber = useClockStore((s) => s.dayNumber);
  const season = useClockStore((s) => s.season);
  const setClockMode = useClockStore((s) => s.setClockMode);
  const setSeason = useClockStore((s) => s.setSeason);

  const seasonCfg = SEASON_CONFIGS[season];
  const biome = useMemo(
    () => computeEmergentBiomes(furniture, unlockedStreets, season),
    [furniture, unlockedStreets, season]
  );

  const damagedCount = Object.entries(wallHealth).filter(
    ([key, h]) => key.startsWith(`${blueprintId}::`) && getMinWallCondition(h) < 95
  ).length;

  const curCfg = WEATHER_CONFIGS[weather];
  const nextCfg = WEATHER_CONFIGS[nextWeather];
  const tutorialStep = useTutorialStore((s) => s.step);
  const tutorialDone = tutorialStep === 'done' || tutorialStep === 'free_play_ready';
  const showEconomy = tutorialDone || tutorialStep === 'meet_townsperson' || tutorialStep === 'unlock_shop_and_npc';
  // Collapsed to one clean icon line by default so new players aren't overwhelmed!
  const [expanded, setExpanded] = useState(false);

  if (!expanded) {
    return (
      <button
        onClick={() => setExpanded(true)}
        className="pointer-events-auto fixed bottom-3 right-3 z-30 flex items-center gap-2 bg-[#fffaf2]/95 hover:bg-[#fdf2e3] backdrop-blur-md border border-[#e5d5c0] rounded-2xl px-3 py-2 shadow-lg text-xs font-extrabold text-[#3c2f2f] cursor-pointer transition"
        title="Expand Weather, Clock, Seasons & Town Services"
      >
        <span>{curCfg.icon}</span>
        <span>{formatGameTime(currentHour)}</span>
        <span className="text-[#8c725e]">·</span>
        <span>
          {seasonCfg.icon} {seasonCfg.name}
        </span>
        {playerShiftIndustryId && shiftSecondsLeft > 0 && (
          <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px]">
            ⚡ {shiftSecondsLeft}s
          </span>
        )}
        {damagedCount > 0 && (
          <span className="bg-amber-200 text-amber-950 text-[10px] px-1.5 py-px rounded-full">
            {damagedCount}⚠️
          </span>
        )}
        <ChevronUp className="w-3.5 h-3.5 text-[#7c6655]" />
      </button>
    );
  }

  return (
    <div className="pointer-events-auto fixed bottom-3 right-3 z-30 bg-[#fffaf2]/94 backdrop-blur-md border border-[#e5d5c0] rounded-2xl p-2.5 shadow-lg w-[246px] text-xs">
      {/* Collapse header */}
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-[10px] font-black uppercase tracking-wide text-[#8c725e]">
          World &amp; Weather
        </span>
        <button
          onClick={() => setExpanded(false)}
          className="p-0.5 rounded-lg hover:bg-[#f2e8da] text-[#6e5645] cursor-pointer"
          title="Collapse to compact bar"
        >
          <ChevronDown className="w-3.5 h-3.5" />
        </button>
      </div>
      {/* Internal Clock, True-Time Toggle & Active Season/Biome */}
      <div className="pb-2 mb-2 border-b border-[#efe3d2]">
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1 font-extrabold text-[#3c2f2f]">
            <Clock className="w-3.5 h-3.5 text-[#c8714e]" />
            <span>{formatGameTime(currentHour)}</span>
            <span className="text-[10px] font-bold text-[#8c725e]">
              {clockMode === 'true_time' ? '· Live' : `· Day ${dayNumber}`}
            </span>
          </div>
          <button
            onClick={() => setClockMode(clockMode === 'true_time' ? 'game_time' : 'true_time')}
            title="Switch between True-Time (real PC clock & calendar) and Game-Time (24-min cycle)"
            className={`px-2 py-0.5 rounded-lg text-[9.5px] font-black cursor-pointer transition ${
              clockMode === 'true_time'
                ? 'bg-[#3b6ea5] text-white'
                : 'bg-[#f2e8da] text-[#5c4838] hover:bg-[#e5d4be]'
            }`}
          >
            {clockMode === 'true_time' ? '🕒 True-Time' : '⏩ Game-Time'}
          </button>
        </div>

        {/* 4-Season Picker & Emergent Biome Badge */}
        <div className="mt-1.5 grid grid-cols-4 gap-1">
          {SEASON_ORDER.map((sid) => {
            const sc = SEASON_CONFIGS[sid];
            const active = season === sid;
            return (
              <button
                key={sid}
                onClick={() => setSeason(sid)}
                title={`${sc.name}: + ${sc.advantage} / - ${sc.disadvantage}`}
                className={`py-0.5 rounded-lg text-[9.5px] font-extrabold transition cursor-pointer ${
                  active
                    ? 'bg-[#c8714e] text-white shadow-xs'
                    : 'bg-[#f8f1e6] text-[#6e5645] hover:bg-[#ebe0cf]'
                }`}
              >
                {sc.icon} {sc.name.slice(0, 3)}
              </button>
            );
          })}
        </div>
        <div
          className="mt-1.5 flex items-center justify-between text-[10px] font-bold text-[#5c4838] bg-[#f8f3eb] rounded-lg px-2 py-0.5"
          title={`Season Perk: ${seasonCfg.advantage} | Watch out: ${seasonCfg.disadvantage}`}
        >
          <span className="truncate">
            {biome.primaryBiomeIcon} {biome.primaryBiomeName}
          </span>
          <span className="text-[9px] text-[#8c6244] shrink-0 ml-1">
            Dry {seasonCfg.dryRateMult}×
          </span>
        </div>
      </div>

      {/* Header: Current Weather + Live Forecast */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-display font-bold text-[#3c2f2f]">
          <span className="text-base leading-none">{curCfg.icon}</span>
          <span>{curCfg.label}</span>
        </div>
        {mode === 'auto' ? (
          <div className="text-[11px] font-bold text-[#6e5645] bg-[#f4eadc] px-2 py-0.5 rounded-full whitespace-nowrap">
            {nextCfg.icon} {nextCfg.label} in {formatCountdown(secondsUntilNext)}
          </div>
        ) : (
          <div className="flex items-center gap-1 text-[10px] font-extrabold text-[#8c6244] bg-[#f4eadc] px-2 py-0.5 rounded-full">
            <CloudRain className="w-3 h-3" />
            <span>Manual</span>
          </div>
        )}
      </div>

      {/* Auto / Clear / Rain / Storm Picker */}
      <div className="mt-2 grid grid-cols-4 gap-1">
        {MODE_BUTTONS.map((btn) => {
          const active = mode === btn.id;
          return (
            <button
              key={btn.id}
              onClick={() => setWeatherMode(btn.id)}
              className={`py-1 px-1 rounded-xl text-[10px] font-extrabold transition cursor-pointer ${
                active
                  ? 'bg-[#5c7c66] text-white shadow-xs'
                  : 'bg-[#f2e8da] text-[#5c4838] hover:bg-[#e5d4be]'
              }`}
            >
              {btn.label}
            </button>
          );
        })}
      </div>

      {/* Calm Weather Switch */}
      <button
        onClick={toggleCalmWeather}
        className={`mt-2 w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition cursor-pointer ${
          calmWeather
            ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
            : 'bg-[#f8f1e6] text-[#6e5645] hover:bg-[#efe3d2]'
        }`}
      >
        <span className="flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>Calm Weather</span>
        </span>
        <span className="text-[10px] font-extrabold uppercase">
          {calmWeather ? 'ON' : 'OFF'}
        </span>
      </button>

      {/* Progressive Town Services (revealed after Day-1 tutorial so new players aren't overwhelmed!) */}
      {tutorialDone && (
        <button
          onClick={() => setRepairModalOpen(true)}
          className={`mt-1.5 w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold transition cursor-pointer ${
            activeJob
              ? 'bg-emerald-600 text-white shadow-xs'
              : damagedCount > 0
              ? 'bg-amber-100 text-amber-950 border border-amber-300 hover:bg-amber-200/80'
              : 'bg-[#f2e8da] text-[#5c4838] hover:bg-[#e5d4be]'
          }`}
        >
          <span className="flex items-center gap-1.5">
            <Wrench className="w-3.5 h-3.5" />
            <span>{activeJob ? 'Crew On-Site' : 'Call Repair Crew'}</span>
          </span>
          <span className="text-[10px] font-black uppercase">
            {activeJob
              ? `${activeJob.completedWallIds.length}/${activeJob.waypoints.length}`
              : damagedCount > 0
              ? `${damagedCount} ⚠️`
              : '🚐'}
          </span>
        </button>
      )}

      {/* Town Economy & Workforce Button */}
      {showEconomy && (
        <button
          onClick={() => setEconomyModalOpen(true)}
          className={`mt-1.5 w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold transition cursor-pointer ${
            playerShiftIndustryId
              ? 'bg-[#5c7c66] text-white shadow-xs'
              : 'bg-[#f2e8da] text-[#5c4838] hover:bg-[#e5d4be]'
          }`}
        >
          <span className="flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5" />
            <span>{playerShiftIndustryId ? 'On Shift (4×)' : 'Town Economy'}</span>
          </span>
          <span className="text-[10px] font-black uppercase">
            {playerShiftIndustryId ? '⚡' : '📊'}
          </span>
        </button>
      )}

      {/* End-Game: Maple Creek Grand Charter Button */}
      {tutorialDone && (
        <button
          onClick={() => setCharterModalOpen(true)}
          className={`mt-1.5 w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold transition cursor-pointer ${
            charterClaimed
              ? 'bg-amber-400 text-[#3c2f2f] shadow-xs'
              : 'bg-[#fdf2dc] text-[#7a5424] border border-amber-200 hover:bg-amber-100'
          }`}
        >
          <span className="flex items-center gap-1.5">
            <Trophy className="w-3.5 h-3.5" />
            <span>{charterClaimed ? 'Mayor Charter' : 'Grand Charter'}</span>
          </span>
          <span className="text-[10px] font-black uppercase">
            {charterClaimed ? '🏆' : '5★'}
          </span>
        </button>
      )}

      {/* Maple Creek Motors Car Dealership Button */}
      {tutorialDone && (
        <button
          onClick={() => setDealershipOpen(true)}
          className="mt-1.5 w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold transition cursor-pointer bg-[#f2e8da] text-[#5c4838] hover:bg-[#e5d4be]"
        >
          <span className="flex items-center gap-1.5">
            <Car className="w-3.5 h-3.5" />
            <span>Car Dealership</span>
          </span>
          <span className="text-[10px] font-black uppercase">🚗</span>
        </button>
      )}
    </div>
  );
};
